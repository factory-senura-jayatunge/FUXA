# Server

Active contributors: Umberto Nocelli, Matthew Reed, rikugun

The FUXA server is one Node.js process started from `server/main.js`. It loads settings, serves the prebuilt Angular client, opens socket.io for live data, mounts the REST API and optional extras (Swagger UI, Node-RED), and hands everything else to the runtime in `server/runtime/`.

## Purpose

The server owns every connection to field devices and every database. Browsers never talk to a PLC or a database directly; they call the REST API under `/api` or exchange socket.io messages with the runtime. See [Architecture](../overview/architecture.md) for the full picture and [Getting started](../overview/getting-started.md) for how to run it.

## Directory layout

```
server/
  main.js               process entry: CLI, settings, http/https, static files, socket.io, swagger, node-red
  fuxa.js               thin facade: init/start/stop of runtime + api, version, httpApi getter
  paths.js              per-OS app-data path helpers (required by main.js, not otherwise used there)
  envParams.js          sample DEVICES env variable, loaded with --env
  settings.default.js   default settings, copied to _appdata/settings.js on first start
  project.default.json  empty project template
  project.demo.fuxap    demo project returned by GET /api/projectdemo
  api/                  Express REST routers (one folder per domain)
  runtime/              runtime services, device drivers, storage
    devices/            PLC and fieldbus drivers (protected)
    storage/            tag history: SQLite, InfluxDB, QuestDB, TDengine (protected)
    project/ users/ alarms/ recipes/ apikeys/ scheduler/   services + SQLite stores
    notificator/ scripts/ jobs/ plugins/
    index.js events.js logger.js localization.js utils.js
  integrations/node-red/  optional Node-RED mount and the FUXA node set
  docs/openapi.yaml     OpenAPI document served by Swagger UI
  dist/                 reports service compiled from server/api/reports/reports.service.ts by tsc
  test/                 mocha tests, one folder per area
  _images/ _widgets/    static resources served at /_images and /_widgets
```

## Protected paths

This fork lists the PLC layer and the database layer in `.github/protected-paths.txt`. A pull request that touches them fails the protected-paths CI check unless a maintainer adds the label `protected-paths-approved`:

- `server/runtime/devices/**` (all drivers, see [Device drivers](devices/index.md))
- `server/runtime/storage/**` (see [Storage](storage.md))
- the SQLite stores `server/runtime/project/prjstorage.js`, `server/runtime/users/usrstorage.js`, `server/runtime/alarms/alarmstorage.js`, `server/runtime/recipes/recipe-storage.js`, `server/runtime/apikeys/apiKeysStorage.js`, `server/runtime/scheduler/scheduler-storage.js` and `server/runtime/notificator/notifystorage.js`

New features reach these layers through runtime services (`runtime.devices`, the recipe service, the alarm manager), as `AGENTS.md` requires.

## Key abstractions

| Name | File | Description |
| --- | --- | --- |
| `settings` object | `server/main.js` | Merged settings plus computed paths (`workDir`, `dbDir`, `logDir`, `uploadFileDir`...). Passed to every service. |
| `FUXA` facade | `server/fuxa.js` | `init` calls `runtime.init` then `api.init`; `start`/`stop` delegate to the runtime; `httpApi` returns the Express sub-app from `server/api/index.js`. |
| `runtime` | `server/runtime/index.js` | Service container and socket.io handler. See [Runtime core](runtime-core.md). |
| `apiApp` | `server/api/index.js` | Express app with rate limiters, JWT middleware and all domain routers. See [API](../api/index.md). |
| `events` | `server/runtime/events.js` | Node `EventEmitter` factory and the `IoEventTypes` socket event names. |
| `SHELL_ROUTES` | `server/main.js` | Client routes (`/`, `/home`, `/editor`, `/lab`, `/view`, `/ar`, ...) that serve the Angular `index.html`. |

## How it works

### Startup sequence

```mermaid
sequenceDiagram
    participant Main as server/main.js
    participant Fuxa as server/fuxa.js
    participant Rt as server/runtime/index.js
    participant Api as server/api/index.js
    participant NR as integrations/node-red
    Main->>Main: parse CLI, load settings, create dirs, logger.init
    Main->>Main: create http(s) server and socket.io
    Main->>Fuxa: init(server, io, settings, logger, events)
    Fuxa->>Rt: init(io, api, settings, logger, events)
    Fuxa->>Api: init(server, runtime)
    Rt-->>Main: init-runtime-ok (or 60 s timeout)
    Main->>Fuxa: start()
    Fuxa->>Rt: start() (project load, devices, alarms, scripts, jobs)
    Main->>NR: mountNodeRedIfInstalled (if nodeRedEnabled)
    Main->>Main: app.use(BASE_PATH + '/', apiApp), server.listen(uiPort, uiHost)
```

1. **CLI options.** `nopt` parses `--port/-p`, `--userDir/-u` and `--help/-?`. `--env` is not declared in `knownOpts`, but when present `server/main.js` requires `server/envParams.js`, which sets `process.env.DEVICES` to a sample WebAPI device. The project service merges `DEVICES` into the loaded project (see [Project store](project.md)).
2. **Directories.** `rootDir` is the `server/` folder unless `userDir` comes from the environment or the CLI. `workDir` is `<cwd>/_appdata` by default, or `<userDir>/_appdata`. The project and SQLite stores live in `workDir`; tag history lives in `dbDir` (`_db`).
3. **Settings.** If `_appdata/settings.js` is missing, `server/settings.default.js` is copied there. When the copy's `version` differs from the default (currently `1.4`), missing keys are merged in with `utils.deepMerge`. Then `_appdata/mysettings.json` (written by `POST /api/settings`) overrides a fixed list of keys: `language`, `uiPort`, `secureEnabled`, `secureOnlyEditor`, `tokenExpiresIn`, refresh-cookie options, `secretCode`, `smtp`, `daqstore`, `alarms`, `logs`, `broadcastAll`, `lazyViewLoading`, `logFull`, `userRole`, `nodeRedEnabled`, `nodeRedAuthMode`, `swaggerEnabled` and editor onboarding flags. Enabling Node-RED without an auth mode in `mysettings.json` sets `nodeRedAuthMode` to `legacy-open`.
4. **JWT secret.** With `secureEnabled` and no `secretCode`, a random secret is generated in memory, so tokens stop working after a restart until a secret is saved.
5. **Folders.** The log, db, `_pkg`, `_reports`, upload, `_images`, `_widgets` and webcam snapshot folders are created if missing.
6. **HTTP or HTTPS.** `settings.https` (key/cert options) selects `https.createServer`, otherwise `http.createServer`. The settings file marks HTTPS as not supported yet.
7. **Socket.IO.** Path `BASE_PATH + '/socket.io'`, ping every 60 s, timeout 120 s, `allowEIO3` for v2 clients, CORS `*`.
8. **Port.** `--port` wins, then `settings.uiPort` (env `PORT` or 1881 in the defaults). Host defaults to `0.0.0.0`.
9. **Runtime init.** `FUXA.init` runs; `main.js` waits for `init-runtime-ok` on its own event emitter and also fires it after 60 s so a stuck service does not block startup.
10. **Listen.** `startFuxa` calls `FUXA.start()`, mounts Node-RED if enabled, mounts the API when `settings.disableServer !== false` (so an unset value mounts it), and listens. If `httpStatic` is empty the server runs headless.

### Static files and base path

`settings.httpStatic` defaults to `client/dist`, or `server/dist` when that does not exist (Docker, npm and Electron packages). Each entry in `SHELL_ROUTES` is served with `express.static`. Uploads are served at `/resources`, plus `/_images`, `/_widgets` and `/snapshots`. Snapshots go through `snapshotAuth`, which requires a non-guest JWT when `secureEnabled` is on.

When the `BASE_PATH` environment variable is set (reverse proxy), `main.js` rewrites `<base href>` in `index.html` and injects `window.__BASE_PATH__`, and rewrites `/assets/` references in every `.js` and `.css` file in memory, so a read-only `client/dist` still works.

### CORS and logging

`allowCrossDomain` checks the request origin against `settings.allowedOrigins`, where `*` inside a pattern is a wildcard. Credentials are allowed when refresh cookies or Node-RED are enabled. `morgan` writes failed requests (status 400 and above) to `<logDir>/api.log` and to stderr, and other requests to stdout, unless `logApiLevel` is `none`.

### Swagger and Node-RED

`mountSwaggerIfEnabled` serves `server/docs/openapi.yaml` at `/api-docs` when `swagger` or `swaggerEnabled` is set and the optional packages `swagger-ui-express` and `yamljs` are installed. Node-RED (`server/integrations/node-red/index.js`) mounts its editor at `/nodered` and HTTP nodes at `/dashboard`; a failure there only logs a warning. See [Integrations](../features/integrations.md).

### Shutdown and housekeeping

On `SIGINT` the process calls `FUXA.stop()` but then calls `process.exit()` right away, so device disconnects may not finish. Uncaught exceptions are logged and do not stop the process. When `webcamSnapShotsCleanup` is true, a `node-schedule` job at 01:00 deletes snapshots older than `webcamSnapShotsRetain` days. Other periodic work (reports, DAQ and log retention) lives in [Jobs](jobs.md).

## Server pages

| Page | Covers |
| --- | --- |
| [Runtime core](runtime-core.md) | `server/runtime/index.js` init order, event bus, socket handlers and their authorization, restart, logger, localization, utils |
| [Project store](project.md) | `server/runtime/project/`, the project SQLite tables, how saves reach devices and alarms, `server/api/projects/` |
| [Device drivers](devices/index.md) | `server/runtime/devices/` and each protocol driver |
| [Storage](storage.md) | Tag history back ends and the SQLite stores |
| [Jobs](jobs.md) | Reports, retention cleaner and other scheduled jobs |

## Integration points

- **Client.** `client/dist` is served as static files; the client calls `/api` and connects to `/socket.io`. See [Client](../client/index.md).
- **REST.** Every router in `server/api/` gets the runtime object from `api.init`. See [REST endpoints](../api/rest-endpoints.md).
- **Socket.IO.** Handled in `server/runtime/index.js`. See [Socket.IO events](../api/socket-events.md).
- **Configuration.** All settings keys are listed in [Configuration](../reference/configuration.md).
- **Packaging.** Docker, Electron and headless builds start the same `server/main.js`. See [Deployment](../deployment.md).

## Entry points for modification

- New setting that users can change from the UI: add the key to `server/settings.default.js`, add it to the `mysettings` override list in `server/main.js` and handle it in `POST /api/settings` in `server/api/index.js`.
- New static route for a client page that users open by URL: add it to `SHELL_ROUTES` in `server/main.js`.
- New REST domain: add a router folder under `server/api/` and register it in `server/api/index.js`.
- New runtime service: wire it in `server/runtime/index.js` (see [Runtime core](runtime-core.md)).

## Key source files

| File | Role |
| --- | --- |
| `server/main.js` | Process entry, settings, HTTP server, static files, socket.io, Swagger, Node-RED |
| `server/fuxa.js` | Runtime and API lifecycle facade |
| `server/settings.default.js` | Default settings with comments |
| `server/paths.js` | `getAppDataPath`, `getDefaultUserDataPath`, `ensureDirs` |
| `server/envParams.js` | Sample `DEVICES` environment variable |
| `server/api/index.js` | REST app, rate limiters, `/api/settings`, `/api/version`, `/api/heartbeat` |
| `server/runtime/index.js` | Runtime services and socket handlers |
| `server/integrations/node-red/index.js` | Node-RED mount |
| `server/docs/openapi.yaml` | OpenAPI description of `/api` |
| `.github/protected-paths.txt` | Protected path list for CI |
