# Getting started

This page covers what you need to build, run and test FUXA locally from this repository. The commands match `AGENTS.md` and the CI workflow in `.github/workflows/ci.yml`.

## Prerequisites

- Node.js 22 (the version upstream builds with; Node 24 also works).
- Build tools for native modules (Python 3, a C/C++ compiler). The server depends on `sqlite3` and some optional native drivers. The `Dockerfile` shows the full list for Debian (`python3 build-essential libsqlite3-dev`, plus `unixodbc-dev` for ODBC).
- Git.

## Run the server

```bash
cd server
npm ci
npx tsc        # builds the TypeScript sources (reports) into server/dist
npm start      # node main.js, http://localhost:1881
```

The server serves the prebuilt client from `client/dist`, so this alone gives you the full UI. Change the port with the `PORT` environment variable or `uiPort` in the settings (see [Configuration](../reference/configuration.md)). Data, logs and the user settings file are created in working folders such as `_db` and `_logs` on first start.

## Run the client in development

```bash
cd client
npm ci
npx ng serve --proxy-config proxy.conf.json   # http://localhost:4200
```

`client/proxy.conf.json` forwards `/api` and socket.io to the server on port 1881, so run the server at the same time. Do not commit `client/dist`; to check a production build without touching it, run:

```bash
npx ng build --configuration production --output-path /tmp/fuxa-client
```

## Run the tests

```bash
cd server && npm test                                  # mocha, about 1,300 tests
cd client && npx playwright install chromium           # once, for the SVG tests
cd client && ../.github/scripts/run-client-tests.sh    # node:test over client/test
```

See [Testing](../how-to-contribute/testing.md) for the layout and known failures.

## Run with Docker

The multi-stage `Dockerfile` builds the client and the server on `node:22-bookworm` and preinstalls Node-RED. `compose.yml` runs the image. See [Deployment](../deployment.md).

## First steps in the app

1. Open `http://localhost:1881/editor`.
2. Add a device under the devices page (`/device`) and its tags. See [Device drivers](../server/devices/index.md).
3. Draw a view and bind widgets to tags. See [Views and widgets](../features/views-and-widgets.md).
4. Open `/home` to see the operator screen.

`server/project.demo.fuxap` is a demo project you can load from the editor.
