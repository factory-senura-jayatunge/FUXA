# Debugging

Where to look when FUXA misbehaves during development: the server log files, the in-app logs page, the socket.io link between client and server, device status, the optional Swagger UI, and a handful of errors that come up often. For running the app first, see [Getting started](../overview/getting-started.md).

## Server logs

The logger is `server/runtime/logger.js`, a thin wrapper around winston. `server/main.js` sets the log folder from `logDir` in the settings (default `_logs`, see `server/settings.default.js`) and creates it if missing.

| File in the log folder | Written by | Content |
|---|---|---|
| `fuxa.log` | `server/runtime/logger.js` | `info` and above, rotated at 1 MB, 5 files kept |
| `fuxa-err.log` | `server/runtime/logger.js` | `error` only, rotated at 1 MB, 5 files kept |
| `api.log` | morgan in `server/main.js` | HTTP requests that ended with status 400 or higher, Apache combined format |

On the console every level is printed with a colour and a tag: `[DBG]` cyan, `[INF]` default, `[WAR]` yellow, `[ERR]` red, `[TRA]` grey. `debug` goes to the console only (the file transports start at `info`). Two arguments change where `logger.info` writes:

- `logger.info(msg, true)` writes to `fuxa.log` but not to the console. Many start-up messages use it, for example `logger.info('runtime init users successful!', true)` in `server/runtime/index.js`.
- `logger.info(msg, false, true)` is written to the file only when the setting `logFull` is true.

### HTTP request logging (`logApiLevel`)

`logApiLevel` in `server/settings.default.js` picks the morgan format for the `/api` app in `server/api/index.js`: `combined`, `common`, `dev`, `short` or `tiny` (default in the shipped settings). `none` turns request logging off, both for the API console output and for `api.log`. Use `dev` or `combined` while chasing a REST problem.

### Uncaught exceptions

`server/main.js` registers `process.on('uncaughtException', ...)` which logs the stack and keeps the process running. A crash in a timer or driver callback therefore shows up only as an `[ERR]` line, not as an exit. Search `fuxa-err.log` first.

## The logs page in the client

The routes `/logs` and `/events` in `client/src/app/app.routing.ts` both open `client/src/app/logs-view/logs-view.component.ts` (behind `AuthGuard`). The component calls `client/src/app/_services/diagnose.service.ts`, which hits two endpoints in `server/api/diagnose/index.js`:

- `GET /api/logsdir`: lists the files in the log folder.
- `GET /api/logs?file=...`: returns one file's text (default `fuxa.log`).

So you can read `fuxa.log`, `fuxa-err.log` and `api.log` from the browser without shell access to the server. With security enabled, the endpoints need an authorized user.

## Socket.io connection

Live tag values, device status and alarm status travel over socket.io, not REST (event list in [Socket.IO events](../api/socket-events.md)). The client side is `initSocket()` in `client/src/app/_services/hmi.service.ts`:

- It connects to `<endpoint>/socket.io`, passing the JWT as the `token` query parameter when the user is signed in.
- `onServerConnection$` (a `BehaviorSubject<boolean>`) flips to true on `connect` and false on `disconnect`; screens use it to show a connection overlay.
- On `reconnect_failed`, on a socket `error`, and on a `connect_error` that mentions CORS, it calls `safeReloadIfServerAlive()`, which requests `/api/version` and reloads the page only if the server answers.
- `console.log`/`console.warn` lines such as `socket disconnected:`, `socket.io try to reconnect...` and `socket.io connect_error:` appear in the browser console.

On the server, `server/runtime/index.js` logs `socket.io client connected <id>` for every connection and reads the token from `socket.handshake.query`. When no live values arrive:

1. Check the browser network tab for the `/socket.io` request and its status.
2. In development, make sure `ng serve` was started with `--proxy-config proxy.conf.json`; `client/proxy.conf.json` proxies `/socket.io` with `"ws": true`.
3. Check the server console for the "client connected" line.
4. With `secureEnabled`, an expired or missing token lets the socket connect but limits what it may do; writes from an unauthenticated socket are refused (`isSocketWriteAuthorized` in `server/runtime/index.js`).

## Device status

Each device reports its connection state on the `device-status` socket event. The client asks for the current state by emitting `device-status` with `'get'` and listens in `hmi.service.ts`; a status of `connect-error` shows a toast when the view layout enables `show_connection_error`. On the server, `server/runtime/index.js` answers `get` requests and logs a warning `device-status: rejected client status update from <user>` if a client tries to set a status. The device list page in the editor shows the same state. Driver internals are in [Device drivers](../server/devices/index.md); they are protected paths, so debug them by reading, not editing.

## Swagger UI

Set `swaggerEnabled: true` in the user settings (default `false` in `server/settings.default.js`). `server/main.js` then mounts `swagger-ui-express` at `/api-docs` with the spec from `server/docs/openapi.yaml`. If the optional packages are missing it logs `[Swagger] Enabled but optional dependencies are missing; skipping /api-docs.` and continues. See [REST endpoints](../api/rest-endpoints.md).

## Debugging in VS Code

`.vscode/launch.json` defines:

| Configuration | What it does |
|---|---|
| Server Process | Runs `server/main.js` under the Node debugger |
| Client Chrome localhost | Opens Chrome on `http://localhost:4200/#` with source maps from `client/` |
| Server & Client | Compound of the two above |
| Server Env-Process | Runs the server with `--env=test` |
| Debug Server Mocha Tests | Runs mocha over `server/test/**/*.test.js` with a very long timeout, for breakpoints in tests |

## Common errors

| Symptom | Cause | Fix |
|---|---|---|
| `npm ci` in `server/` fails building `sqlite3` (node-gyp errors) | No prebuilt binary for your Node version or platform, and no compiler | Use Node 22. Install Python 3 and a C/C++ toolchain; on Debian the `Dockerfile` uses `python3 build-essential libsqlite3-dev` (plus `unixodbc-dev` for ODBC) |
| Server prints `server.port-in-use` and exits with code 1 | Port 1881 (or `PORT`) is taken, often by another FUXA | Stop the other process or start with `PORT=1882 npm start` |
| `Cannot find module '../dist/reports.service'` at start | `server/dist` was not built | Run `npx tsc` in `server/` |
| Signed-in user suddenly acts like a guest, API returns 401 "Unauthorized guest" | JWT expired. `server/api/jwt-helper.js` defaults to 60 minutes (`tokenExpiresIn` setting); an invalid or expired token is downgraded to user `guest` rather than rejected | `client/src/app/_services/heartbeat.service.ts` polls `POST /api/heartbeat` (sent by `client/src/app/_services/rcgi/reswebapi.service.ts`) and stores the new token when the reply is `tokenRefresh`; a `guest` reply signs the user out. If heartbeats stopped, sign in again. Raise `tokenExpiresIn` for long dev sessions |
| Dev client loads but every `/api` call returns 404 or HTML | `ng serve` started without the proxy | Start it with `--proxy-config proxy.conf.json` |
| Recipe API calls fail with HTTP 304 in Angular | Browser revalidation of cached responses | Already handled: `server/api/recipes/index.js` sends `Cache-Control: no-store`. Do the same in new routers that Angular polls |
| `Utils.getHostInterfaces` test fails | Host has no 10.x, 172.x or 192.x address | Environment only; see [Testing](testing.md#the-utilsgethostinterfaces-caveat) |

## Related pages

- [Testing](testing.md)
- [Patterns and conventions](patterns-and-conventions.md)
- [Configuration](../reference/configuration.md)
