# Deployment

FUXA runs as one Node.js process (`server/main.js`) that serves the prebuilt Angular client, the REST API and Socket.IO on one port (1881 by default). It ships five ways: from source, from npm, as a Docker image, as an Electron desktop app, and as a headless single-file binary. All of them start the same `server/main.js`; they differ in where the data folder lives.

For a first local run see [Getting started](overview/getting-started.md). For hardening (secret, HTTPS, Node-RED auth) see [Security](security.md).

## Requirements

- Node.js 22 (the Dockerfile, the packaging workflows and the repository instructions all use it; Node 24 also works).
- Native modules are built at install time: `sqlite3`, and optionally `node-snap7` (Siemens S7) and `odbc`. On Linux this needs `python3` and `build-essential`; ODBC needs `unixodbc-dev`. The README suggests removing `node-snap7` or `odbc` from `server/package.json` if those drivers are not needed.

## Option 1: from source

```bash
cd server && npm install && npm start      # http://localhost:1881
```

`npm start` runs `node main.js`. The server serves `client/dist` (prebuilt and committed); `server/main.js` falls back to `server/dist` when `client/dist` is missing, which is how the Docker, npm and Electron layouts work. The few TypeScript files (the reports router) are compiled with `npx tsc` into `server/dist`.

Command line options parsed with `nopt` in `server/main.js`:

| Option | Meaning |
|---|---|
| `-p`, `--port PORT` | Listen port (overrides `uiPort`) |
| `-u`, `--userDir DIR` | Root for all data folders |
| `--env` | Loads `server/envParams.js`, which sets `process.env.DEVICES` to a sample WebAPI device |
| `-?`, `--help` | Usage |

## Option 2: npm package

The README installs the published package globally and runs the `fuxa` command:

```bash
npm install -g --unsafe-perm @frangoteam/fuxa
fuxa
```

`@frangoteam/fuxa-min` is the variant without `node-snap7`. The package name and its `bin` entry are not defined in this repository (`server/package.json` is named `fuxa-server` with `main: main.js` and no `bin`); the npm package is published separately by the upstream maintainers.

## Option 3: Docker

### Dockerfile stages

The root `Dockerfile` is a three-stage build:

| Stage | Base image | What it does |
|---|---|---|
| `client-builder` | `node:22-bookworm` | `npm install` and `npm run build -- --configuration production` in `client/` |
| `server-builder` | `node:22-bookworm` | Installs build tools, `npm install` then `npm prune --production` in `server/`, optional `node-snap7`, preinstalls `node-red@${NODE_RED_VERSION}`, rebuilds `sqlite3` from source, optionally runs `odbc/install_odbc_drivers.sh`, copies `server/`, deletes `test/`, runs `npm run build` (tsc) |
| runner | `node:22-bookworm-slim` | Installs only runtime libraries (`sqlite3`, and ODBC drivers when enabled), copies the server, `client/dist`, `odbc/` and `node-red/`, sets `NODE_ENV=production`, `EXPOSE 1881`, `CMD ["node", "main.js"]` with working directory `/usr/src/app/FUXA/server` |

Build arguments:

| Argument | Default | Effect |
|---|---|---|
| `NODE_SNAP` | `false` | `true` installs `node-snap7` for Siemens S7 |
| `INSTALL_ODBC` | `true` | Installs unixODBC, MariaDB, PostgreSQL, SQLite and FreeTDS drivers, runs the MySQL and MSSQL installer script, and copies `odbc/odbcinst.ini` to `/etc/odbcinst.ini` |
| `NODE_RED_VERSION` | `4` | Node-RED version preinstalled in the image (latest 4.x) |

```bash
docker build --build-arg NODE_SNAP=true --build-arg INSTALL_ODBC=false -t fuxa:local .
```

### Compose

`compose.yml` runs `frangoteam/fuxa:latest` with `restart: unless-stopped`, maps port `1881:1881`, and mounts four host folders:

| Host | Container |
|---|---|
| `./appdata` | `/usr/src/app/FUXA/server/_appdata` |
| `./db` | `/usr/src/app/FUXA/server/_db` |
| `./logs` | `/usr/src/app/FUXA/server/_logs` |
| `./images` | `/usr/src/app/FUXA/server/_images` |

`_widgets`, `_reports`, `_pkg` (installed plugins) and `_webcam_snapshots` are not mounted by `compose.yml`, so their contents are lost when the container is recreated. Add volumes for them if you use custom widgets, reports, plugins or webcam snapshots.

### Image workflows

All Docker workflows are manual (`workflow_dispatch`) and build the root `Dockerfile` for `linux/amd64`, `linux/arm64` and `linux/arm/v7` with QEMU and Buildx.

| Workflow | Pushes | Tag |
|---|---|---|
| `.github/workflows/docker_image.yml` ("Build and Publish DHI latest") | yes, Docker Hub | `frangoteam/fuxa:latest` |
| `.github/workflows/docker_release.yml` ("Build and Publish DHI release") | yes | `frangoteam/fuxa:1.3.6` (version hard-coded in the file) |
| `.github/workflows/docker_rc.yml` ("Build and Publish DHI RC") | yes | `frangoteam/fuxa:rc1` |
| `.github/workflows/docker_multiarch_check.yml` | no (`push: false`, GitHub Actions cache) | none; build check only |

The three publishing workflows need the `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` secrets and use older action versions (`actions/checkout@v2`, `docker/build-push-action@v2`). A release bump means editing `version` in `docker_release.yml`.

## Option 4: Electron desktop app

`app/electron/` wraps the server in an Electron shell. `app/electron/main.js`:

- shows a project selection window (`app/electron/project-selection.html`); a project is a folder whose `data` subfolder becomes the server's `userDir`;
- keeps recent projects and an optional auto-start project in `config.json` under `%APPDATA%/fuxa-app`, `~/Library/Application Support/fuxa-app` or `~/.local/share/fuxa-app`;
- accepts `--dataDir=<path>` to skip the selector;
- forks `server/main.js` with `userDir` and `PORT=1881` in the environment and loads `http://localhost:1881` in the window.

`app/electron/package.json` uses Electron 39 and electron-builder 25 with `asar: false`, packaging `server/**`, `client/dist/**` and the icons, and copying the server `node_modules` folder as an extra resource. Targets: NSIS installer (Windows x64), AppImage (Linux x64 and arm64), DMG (macOS x64 and arm64).

`.github/workflows/electron_latest.yml` (manual) builds these on a matrix of `ubuntu-latest`, `ubuntu-24.04-arm`, `windows-latest` and `macos-latest`: it installs server and client dependencies, builds the client, copies `server/` and `client/dist/` into `app/electron/`, runs `electron-builder install-app-deps` and the platform target, and uploads artifacts named like `FUXA-windows-x64.exe` and `FUXA-linux-arm64.AppImage`.

## Option 5: headless binary

`app/headless/headless-entry.js` is the entry point of a standalone executable. It creates `~/fuxa-headless-data` if needed and forks `server/main.js` with `userDir` set to that folder, forwarding SIGINT and SIGTERM.

`.github/workflows/headless_packaging.yml` (manual) builds the client, copies `server/`, `client/dist/` and the entry file into `fuxa-headless/`, writes a `package.json` with a `pkg` section (assets `server/**`, `client/dist/**`, `_reports/**`, Brotli compression), and packs it with `@yao-pkg/pkg` for `node22-linux-x64`, `node22-linux-arm64`, `node22-win-x64`, `node22-macos-x64` and `node22-macos-arm64`.

## Data folders to persist

`server/main.js` resolves two roots. `rootDir` is `userDir` (environment variable or `--userDir`) or else the `server/` folder. `workDir` is `<userDir>/_appdata` when `userDir` is set, or else `_appdata` under the current working directory.

| Folder | Root | Contents |
|---|---|---|
| `_appdata` | workDir | `settings.js`, `mysettings.json`, SQLite stores `project.fuxap.db`, `users.fuxap.db`, `alarms.fuxap.db`, `apikeys.fuxap.db`, `notifications.fuxap.db`, `recipes.db`, `scheduler.db`; uploads in `_upload_files`; Node-RED user dir `node-red/` |
| `_db` | rootDir (`dbDir`) | Tag history (DAQ) SQLite files and `currentTagReadings.db` |
| `_logs` | rootDir (`logDir`) | `fuxa.log` and `api.log` |
| `_images` | rootDir | Image resources served at `/_images` |
| `_widgets` | rootDir | Custom SVG widgets served at `/_widgets` |
| `_reports` | rootDir | Generated PDF reports |
| `_pkg` | rootDir | Plugins installed at runtime |
| `_webcam_snapshots` | rootDir | Webcam captures (`webcamSnapShotsDir`) |

Back up `_appdata` and `_db` at minimum: they hold the project, users, alarm history, recipes and tag history. See [Storage](server/storage.md) and [Project store](server/project.md).

## Environment variables

| Variable | Read in | Effect |
|---|---|---|
| `PORT` | `server/settings.default.js` | Default for `uiPort` (1881). A copied `_appdata/settings.js` keeps reading it because the file contains `process.env.PORT \|\| 1881` |
| `userDir` | `server/main.js`, `server/api/projects/index.js`, `server/api/resources/index.js` | Data root, as above |
| `BASE_PATH` | `server/main.js`, `server/api/auth/index.js`, `server/integrations/node-red/index.js` | Sub-path for reverse proxies, see [API](api/index.md#base-path-and-reverse-proxies) |
| `NODE_ENV` | `server/main.js`, `server/runtime/logger.js` | Stored as `settings.environment`; the Docker image sets `production` |
| `DEVICES` | `server/runtime/project/index.js` | JSON array of devices (`id`, `name`, `type`, `configs`) merged into the project at load; `server/envParams.js` shows the format |

Other settings (`uiHost`, `https`, `allowedOrigins`, rate limits, `secureEnabled`) are set in `_appdata/settings.js` or through the editor, which writes `_appdata/mysettings.json`. When `settings.default.js` gains a newer `version` than the copied file, missing fields are merged from defaults at start. See [Configuration](reference/configuration.md).

## Reverse proxy checklist

- Set `BASE_PATH` when serving under a sub-path; the server rewrites `<base href>` and asset URLs in memory, so a read-only `client/dist` is fine.
- Forward WebSocket upgrades for `BASE_PATH/socket.io` (and `/nodered/` if Node-RED is enabled).
- Swagger UI stays at `/api-docs` without the base path.
- Add the public origin to `allowedOrigins` if browsers call the API cross-origin.

## Key source files

| File | Role |
|---|---|
| `server/main.js` | Arguments, data folders, settings merge, HTTP or HTTPS server, static routes, `BASE_PATH` |
| `server/settings.default.js` | Default settings copied to `_appdata/settings.js` |
| `server/envParams.js` | Sample `DEVICES` environment value |
| `Dockerfile` | Multi-stage image |
| `compose.yml` | Compose service with volumes |
| `app/electron/main.js` | Desktop wrapper |
| `app/headless/headless-entry.js` | Headless binary entry |
| `.github/workflows/docker_image.yml` | Publish `latest` image |
| `.github/workflows/electron_latest.yml` | Desktop builds |
| `.github/workflows/headless_packaging.yml` | Headless builds |
