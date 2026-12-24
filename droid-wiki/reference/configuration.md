# Configuration

The server reads its options from a JavaScript settings file, then applies overrides from a JSON file written by the Settings dialog, then from the command line. The Angular client is configured at build time through environment files.

## How settings are loaded

`server/main.js` builds the `settings` object in this order:

1. Pick the work directory: `_appdata` under the current directory, or under `userDir` if the `userDir` environment variable or the `--userDir` flag is set.
2. If `<workDir>/settings.js` does not exist, copy `server/settings.default.js` there. Then `require` it.
3. If its `version` differs from the one in `server/settings.default.js` (currently `1.4`), merge missing keys from the defaults with `utils.deepMerge` in `server/runtime/utils.js`. The merged result is kept in memory only.
4. Add derived paths (see [Derived values](#derived-values)).
5. Read `<workDir>/mysettings.json` if it exists and copy a fixed list of keys over the settings. The client's Settings dialog writes this file through `POST /api/settings` (`server/api/index.js`), which also applies the same keys to the running server with `mergeUserSettings`.
6. Apply `--port` over `uiPort`, and default `uiHost` to `0.0.0.0`.
7. If `secureEnabled` is on and `secretCode` is empty, generate a random secret in memory and log a warning.

```mermaid
graph LR
    A[server/settings.default.js] -->|copied on first run| B[_appdata/settings.js]
    A -->|deepMerge when version differs| B
    B --> S[settings object]
    C[_appdata/mysettings.json] -->|selected keys| S
    D[CLI --port] --> S
    E[env PORT, BASE_PATH, userDir] --> S
    UI[Settings dialog] -->|POST /api/settings| C
```

## Options in settings.default.js

| Key | Default | Meaning |
| --- | --- | --- |
| `version` | `1.4` | Settings file version. A mismatch with the user's `settings.js` triggers the merge of new keys. |
| `language` | `'en'` | Editor language. |
| `hideEditorOnboarding` | `false` | Hides the onboarding wizard shown when entering the editor. |
| `editorSectionMessages.hideDevicePluginsNotice` | `false` | Hides the drivers/plugins notice on the device page. The client model `EditorSectionMessagesSettings` in `client/src/app/_models/settings.ts` also has `hideArMarkersNotice`. |
| `uiPort` | `process.env.PORT \|\| 1881` | HTTP port of the web server, API and socket.io. |
| `logDir` | `'_logs'` | Log folder, resolved against the root directory. |
| `logApiLevel` | `'tiny'` | Morgan HTTP log format: `dev`, `combined`, `common`, `short`, `tiny`, or `none` to switch request logging off. Unknown values fall back to `combined` (`server/api/index.js`). |
| `dbDir` | `'_db'` | Folder for the DAQ databases (`daq-data_*.db`, `daq-map_*.db`, `currentTagReadings.db`). |
| `daqEnabled` | `true` | Turns tag history logging on or off (`server/runtime/devices/index.js`). |
| `daqTokenizer` | `24` | Hours covered by one SQLite DAQ data file before a new one is started. `0` keeps a single file. |
| `deviceStaleReadWatchdog` | `false` | Opt-in watchdog in `server/runtime/devices/device.js`: a device that stays connected while its reads stop advancing is reconnected with backoff and quarantined for up to 5 minutes. Not applied to OPC UA, MQTT, the FUXA server device or devices with polling disabled. |
| `logs.retention` | `'none'` | Retention for log files, cleaned by `server/runtime/jobs/cleaner.js`. Values are the `DaqStoreRetentionType` keys (`day1` ... `year5`). |
| `broadcastAll` | `false` | `true` sends every tag value to every client; `false` sends only tags bound to the views each client shows (`server/runtime/index.js`). |
| `lazyViewLoading` | `false` | `true` sends only view metadata at startup and loads each view when opened. |
| `allowedOrigins` | `localhost`, `127.0.0.1`, `192.168.*`, `10.*`, `localhost:4200` (all `http://`) | CORS allow list for HTTP requests; `*` wildcards become regular expressions (`server/main.js`). Socket.io itself accepts any origin. |
| `apiRateLimitWindowMs` | `300000` (5 min) | Window of the general API rate limiter. |
| `apiRateLimitMax` | `1000` | Requests allowed per window per client. `/api/version` is exempt. |
| `authRateLimitWindowMs` | `300000` (5 min) | Window of the limiter on `/api/signin` and `/api/refresh`. |
| `authRateLimitMax` | `100` | Sign-in and refresh requests allowed per window. |
| `heartbeatIntervalSec` | `10` | Interval of the socket.io heartbeat (1 to 20 seconds). |
| `webcamSnapShotsDir` | `'_webcam_snapshots'` | Folder where webcam devices save captures. |
| `webcamSnapShotsCleanup` | `false` | Delete old snapshots every day at 01:00 (`node-schedule` job in `server/main.js`). |
| `webcamSnapShotsRetain` | `7` | Days to keep snapshots when cleanup is on. |
| `swaggerEnabled` | `false` | Serves the Swagger UI for the REST API. `settings.swagger` is also accepted. |
| `nodeRedEnabled` | `false` | Mounts the embedded Node-RED editor (`server/integrations/node-red/`). |
| `nodeRedAuthMode` | `'secure'` | `secure` requires FUXA authentication for Node-RED; `legacy-open` does not. If `mysettings.json` turns Node-RED on without a mode, `server/main.js` picks `legacy-open`. |
| `nodeRedUnsafeModules` | `false` | Exposes Node.js modules such as `child_process` and `net` to Node-RED flows through `functionGlobalContext`. |

### Commented-out options

These keys are documented in `server/settings.default.js` but commented out, so the code falls back to its own defaults:

| Key | Fallback | Meaning |
| --- | --- | --- |
| `uiHost` | `'0.0.0.0'` | Interface to listen on; `'::'` for IPv6, `'127.0.0.1'` for local only. |
| `httpStatic` | `client/dist`, or `server/dist` if missing | Folder of the built client. |
| `apiMaxLength` | `'100mb'` | Body size limit for JSON and form requests. |
| `disableServer` | undefined (API on) | Setting it to `false` skips the REST API and the Node-RED mount; any other value keeps them. |
| `https` | none | Options passed to `https.createServer`. The comment says "NOT SUPPORTED NOW", but `server/main.js` does create an HTTPS server when the key is set. |
| `secureEnabled` | off | Turns on authentication and authorization. |
| `secretCode` | random at startup | Secret used to sign JWTs. |
| `tokenExpiresIn` | `'1h'` | Access token lifetime. |
| `enableRefreshCookieAuth` | `false` | Uses an HttpOnly refresh-token cookie. |
| `refreshTokenExpiresIn` | `'7d'` (per comment) | Refresh token lifetime. |

### Keys set only from the Settings dialog

These keys are not in `server/settings.default.js`. They come from `mysettings.json` and are shaped by `AppSettings` in `client/src/app/_models/settings.ts`:

| Key | Client default | Meaning |
| --- | --- | --- |
| `secureOnlyEditor` | `false` | Authentication applies to the editor only; runtime screens stay open. |
| `userRole` | `false` | Use roles instead of the group bitmask for permissions. |
| `logFull` | `false` | Log every value write. |
| `smtp` | host `''`, port `587` | `host`, `port`, `mailsender`, `username`, `password` for notification email (`server/runtime/notificator/index.js`). |
| `daqstore` | `type: 'SQlite'`, `retention: 'year1'` | History store: `SQlite`, `influxDB`, `influxDB 1.8`, `TDengine` or `questDB`, with `url`, `host`, `organization`, `bucket`, `database`, `tableName`, `configurationString` and `credentials` as each store needs. See [Storage](../server/storage.md). |
| `alarms.retention` | `'year1'` | How long alarm history is kept (`server/runtime/alarms/index.js`). |

`GET /api/settings` never returns `secretCode`, `https`, `smtp.password` or `daqstore.credentials`. Callers without admin permission also lose the SMTP host, port and user and the store URL, host and configuration string (`getSanitizedSettings` and `getPublicSettings` in `server/api/index.js`). `POST /api/settings` requires admin permission and keeps the stored SMTP password, store credentials and secret when the request leaves them empty.

## Derived values

`server/main.js` adds these keys at startup; they are not meant to be set by hand:

| Key | Value |
| --- | --- |
| `workDir` | `<root>/_appdata`, holds `settings.js`, `mysettings.json` and the `*.fuxap.db`, `recipes.db` and `scheduler.db` files |
| `appDir` | the `server/` folder |
| `packageDir` | `<root>/_pkg`, where plugins are installed |
| `reportsDir` | `<root>/_reports`, generated PDF reports |
| `imagesFileDir`, `widgetsFileDir` | `<root>/_images`, `<root>/_widgets` |
| `uploadFileDir` | `<workDir>/_upload_files`, served under `/resources` (`httpUploadFileStatic`) |
| `environment` | `process.env.NODE_ENV` or `'prod'` |
| `settingsFile`, `userSettingsFile` | paths of `settings.js` and `mysettings.json` |

## Environment variables

| Variable | Read in | Effect |
| --- | --- | --- |
| `PORT` | `server/settings.default.js` | Default for `uiPort`. Only used while the user's `settings.js` keeps the `process.env.PORT \|\| 1881` expression. |
| `BASE_PATH` | `server/main.js`, `server/api/auth/index.js`, `server/integrations/node-red/index.js` | URL prefix for running behind a reverse proxy. Trailing slashes are removed; the socket.io path becomes `<BASE_PATH>/socket.io`, and `index.html`, JS and CSS asset paths are rewritten in memory. |
| `userDir` | `server/main.js`, `server/api/projects/index.js`, `server/api/resources/index.js` | Root folder for `_appdata`, `_db`, `_logs`, `_pkg`, `_images`, `_widgets` and `_reports`. |
| `NODE_ENV` | `server/main.js`, `server/runtime/logger.js` | Stored as `settings.environment`; the logger uses `development` when unset. |
| `DEVICES` | `server/runtime/project/index.js` | JSON array of devices (`id`, `name`, `type`, `configs` required) merged into the project at load time; existing tags of a device with the same id are kept. `server/envParams.js` sets a sample WebAPI device. |
| `ComSpec` | `server/runtime/plugins/npm-runtime-service.js` | Windows shell used to run npm when installing plugins. |

## Command line

`server/main.js` parses arguments with `nopt`:

| Flag | Short | Effect |
| --- | --- | --- |
| `--port PORT` | `-p` | Overrides `uiPort`. |
| `--userDir DIR` | `-u` | Same as the `userDir` environment variable; wins over it. |
| `--help` | `-?` | Prints usage and exits. |
| `--env` | none | Not listed in the help text. Loads `server/envParams.js`, which sets `DEVICES`. |

## Client environments

Angular swaps the environment file per build configuration (`client/angular.json`). All four read `version` from `client/package.json`.

| File | Configurations | `production` | `apiPort` | `serverEnabled` | `type` |
| --- | --- | --- | --- | --- | --- |
| `client/src/environments/environment.ts` | default dev build | `false` | `1881` | `true` | `null` |
| `client/src/environments/environment.prod.ts` | `production` | `true` | `null` | `true` | `null` |
| `client/src/environments/environment.demo.ts` | `demo`, `demodebug` (`npm run demo`) | `true` | `1881` | `false` | `'demo'` |
| `client/src/environments/environment.client.ts` | `client`, `clientdebug` (`npm run client`) | `true` | `null` | `false` | `'client'` |

- `apiEndpoint` (always `null`) would fix the server URL. Otherwise `client/src/app/_helpers/endpointapi.ts` builds it from `location.origin`, replacing the port with `apiPort` when set, plus the base path.
- `serverEnabled: false` makes `client/src/app/_services/project.service.ts` use the in-browser demo resource service instead of the REST backend, and skips server calls in the auth, settings and plugin services.
- During `ng serve`, `client/proxy.conf.json` forwards `/api`, `/socket.io`, `/resources`, `/snapshots`, `/_images` and `/_resources` to `http://127.0.0.1:1881`.

## Related pages

- [Getting started](../overview/getting-started.md) for running the server and client.
- [Security](../security.md) for authentication, tokens and Node-RED access.
- [Deployment](../deployment.md) for Docker and reverse-proxy setups.
