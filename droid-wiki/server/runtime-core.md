# Runtime core

Active contributors: Umberto Nocelli, REVANTH MEDA, Veikko Jääskeläinen

`server/runtime/index.js` builds the runtime: it starts every service in a fixed order, owns the internal event bus, and handles every socket.io message from browsers. This page also covers the shared helpers `server/runtime/events.js`, `server/runtime/logger.js`, `server/runtime/localization.js` and `server/runtime/utils.js`.

## Purpose

The runtime is the only layer that calls the device drivers and the stores. REST routers in `server/api/` and socket handlers both go through the `runtime` object exported by `server/runtime/index.js`. The process entry that creates it is described in [Server](index.md).

## Directory layout

```
server/runtime/
  index.js          init/start/stop/update/restart, socket.io handlers, permission helpers
  events.js         EventEmitter factory + IoEventTypes (socket event names)
  logger.js         winston file logger + colored console
  localization.js   server-side i18n from client/dist/assets/i18n/*.json
  utils.js          shared helpers (dates, retention, network, deepMerge, secrets)
  devices/ storage/ project/ users/ apikeys/ alarms/ notificator/ scripts/
  scheduler/ recipes/ jobs/ plugins/
```

## Key abstractions

| Name | File | Description |
| --- | --- | --- |
| `runtime` export | `server/runtime/index.js` | Object with `init`, `start`, `stop`, `update`, `restart`, getters for `io`, `settings`, `devices`, `daqStorage`, `recipeService`, `alarmsMgr`, `scriptsMgr`, `jobsMgr`, `apiKeys`, and `checkPermission`. |
| `events` | `server/runtime/index.js` | Module-level `EventEmitter` exposed as `runtime.events`. Drivers and services emit on it. |
| `IoEventTypes` | `server/runtime/events.js` | Socket event names (`device-values`, `daq-query`, `alarms-status`, `heartbeat`, `scheduler:*`, `recipe:*`). |
| `isSocketWriteAuthorized` | `server/runtime/index.js` | True when security is off, when `secureOnlyEditor` is set, or when the socket has a non-guest token. |
| `isSocketAdminAuthorized` | `server/runtime/index.js` | True when security is off, or the socket token has admin groups (`authJwt.haveAdminPermission`). |
| `getSocketPermission` | `server/runtime/index.js` | `-1` (admin) when security is off; the cached user from `users.getUserCache` when `userRole` is on; otherwise the token groups. |
| `checkPermission` | `server/runtime/index.js` | Returns `{ show, enabled }` for an item, using role lists (`permissionRoles`) or the 16-bit mask (`permission`: low byte enabled, high byte show). |
| `tagPermission` | `server/runtime/devices/tag-permission.js` | Per-tag read/write rules; used by socket handlers when `isActive()`. |
| logger | `server/runtime/logger.js` | `debug`, `info`, `warn`, `error`, `trace`; console plus `fuxa.log` and `fuxa-err.log`. |
| localization | `server/runtime/localization.js` | `translate(language, key, params)` reading the `server` namespace of the client catalogues. |

## How it works

### Init order

```mermaid
graph TD
    Init[runtime.init] --> Loc[localization.init]
    Init --> Daq[daqstorage.init]
    Init --> Sch[scheduler-storage then scheduler-service]
    Init --> Rec[recipe-storage then recipe-service]
    Init --> Plg[plugins.init]
    Init --> Key[apiKeys.init]
    Init --> Usr[users.init]
    Init --> Prj[project.init]
    Init --> Mgr[create alarms, notificator, scripts, jobs managers]
    Mgr --> Dev[devices.init]
    Plg --> Ok{all three done?}
    Usr --> Ok
    Prj --> Ok
    Ok --> Main[emit init-runtime-ok to main.js]
```

`init(io, api, settings, logger, eventsMain)` starts these steps without awaiting them, in this order: localization (catalogue path `<httpStatic>/assets/i18n`), DAQ storage, scheduler storage then scheduler service (kept in `schedulerInitPromise`), recipe storage then recipe service, plugins, API keys, users, project. It then creates the alarm, notificator, scripts and jobs managers and calls `devices.init(runtime)`. `checkInit` emits `init-runtime-ok` on the emitter from `server/main.js` once the `init-plugins-ok`, `init-users-ok` and `init-project-ok` listeners have all fired. Scheduler, recipe and API key failures are logged and do not block startup.

`start()` loads the project (`project.load()`), waits for the scheduler and loads schedulers, then starts devices, the alarm manager, notificator, scripts manager and jobs manager. The returned promise resolves as soon as the first of those starts.

`stop()` stops devices, managers and all schedulers in parallel. `restart(clear)` runs `stop()`, clears alarm and notification state when `clear` is true, then `start()`. `POST /api/project` calls `restart(true)` after saving a whole project.

`update(cmd, data)` applies one project change without a restart. See [Project store](project.md) for the command table.

### Event bus

There are two emitters. `server/main.js` creates one for `init-runtime-ok`. `server/runtime/index.js` creates its own at module load and exposes it as `runtime.events`; that is the bus the rest of the runtime uses.

| Event | Emitted by | Runtime reaction |
| --- | --- | --- |
| `device-value:changed` | drivers, for example `server/runtime/devices/s7/index.js` and `server/runtime/devices/opcua/index.js` | `updateDeviceValues` pushes `device-values` to sockets, then emits `tag-value:changed` for subscribed tags |
| `device-status:changed` | drivers | `io.emit('device-status', event)` to all sockets |
| `alarms-status:changed` | `server/runtime/alarms/index.js` | `updateAlarmsStatus()` sends each socket its own filtered alarm list |
| `tag-change:subscription` | MQTT driver, `server/runtime/scheduler/scheduler-service.js` | adds the tag id to `tagsSubscription` |
| `script-console` | `console.log` inside server scripts (`server/runtime/scripts/msm.js`) | `io.emit('script-console', output)` |
| `project-device:change` | no emitter in the server code | `updateDevice` only logs |

### Socket connection and authorization

On `connection` the handler reads `handshake.query.token`, falling back to the guest token from `api.authJwt.getGuestToken()`. With `secureEnabled`, the token is verified with `jwt.verify`; an invalid token disconnects the socket. `socket.isAuthenticated` is true for any id other than `guest`.

| Event (`IoEventTypes`) | Check | Action |
| --- | --- | --- |
| `device-status` | none; only `'get'` accepted | Sends the status of every device |
| `device-property` | admin | `devices.getSupportedProperty` |
| `device-values` `get` | none | Re-broadcasts all current values (filtered per socket) |
| `device-values` `set` | write auth, then `tagPermission.canWrite` | `devices.setDeviceValue`; refused writes reply `cmd: 'set-unauthorized'` |
| `device-browse`, `device-find-devices`, `device-node-attribute` | admin | Driver browse calls |
| `device-webapi-request`, `device-tags-request` | admin | WebAPI device helpers |
| `device-tags-subscribe` | read filter when tag permissions are active | Stores `tagsClientSubscriptions`; non-string ids are dropped; denied ids are reported with `cmd: 'unauthorized'` |
| `device-enable` | write auth, then device write permission | `devices.enableDevice` |
| `daq-query` | denied tags return empty arrays | Max 100 tags, max range 186 days, optional 6-hour chunks; replies `daq-result` or `daq-error` |
| `alarms-status` | `getSocketPermission` passed to the alarm manager | Sends filtered alarms |
| `host-interfaces` | admin | `utils.getHostInterfaces()` |
| `recipe:cancel-execution` | write auth | `runtime.recipeService.cancelRecipe` |

A `heartbeat` message goes to all sockets every `heartbeatIntervalSec` seconds (default 10).

### Value broadcast

`updateDeviceValues` has three paths. With `broadcastAll: false` (default) each socket gets only the tags it subscribed to, and only readable ones when tag permissions are active. With `broadcastAll: true` and restricted tags on that device, sockets are grouped by their shared denied set so each payload is encoded once per group. Otherwise one `io.emit` goes to everyone. Each tag is reduced to `{ id, value, timestamp, quality }`. A socket's read filter is cached in `socket.tagsReadFilter` and rebuilt only when `tagPermission.getVersion()` changes.

### Logger

`logger.init(settings)` creates a winston logger with two rotating files in `settings.logDir`: `fuxa.log` (info, 1 MB, 5 files) and `fuxa-err.log` (errors). Each method also prints a colored console line. `info(str, notConsoleLog, onlyFull)` skips the console when the second argument is true, and skips the file when `onlyFull` is set and `settings.logFull` is off. The file level is `debug` unless `NODE_ENV` is `production`.

### Localization

`server/runtime/localization.js` reads `<lang>.json` from the client i18n folder and uses only its `server` object. Unknown languages fall back to `en`, missing keys fall back to English and then to the key itself, and `{{name}}` placeholders are filled from `params`. The notificator uses it for notification text (`server/runtime/notificator/index.js`).

### Utils

`server/runtime/utils.js` holds helpers used across the server: SVG string editing used for permission filtering (`domStringSplitter`, `domStringSetAttribute`), `getHostInterfaces`, date formatting, `chunkTimeRange` (DAQ queries), `getRetentionLimit` (`day1` to `year5`), `parseValue`, `deepMerge` (settings upgrade) and `generateSecretCode`.

## Integration points

- [API](../api/index.md): routers receive the `runtime` object and call its services.
- [Socket.IO events](../api/socket-events.md): the client side of the handlers above, in `client/src/app/_services/hmi.service.ts`.
- [Device drivers](devices/index.md): `devices.init(runtime)` and the `device-value:changed` events.
- [Users and permissions](../features/users-and-permissions.md): `checkPermission` and tag permissions.
- [Jobs](jobs.md): the jobs manager created here.

## Entry points for modification

- New socket message: add the name to `IoEventTypes` in `server/runtime/events.js`, register a handler inside `io.on('connection')` in `server/runtime/index.js`, and pick `isSocketWriteAuthorized` or `isSocketAdminAuthorized` for it. Tests for socket authorization live in `server/test/authorization/` and `server/test/integration/`.
- New runtime service: require it in `server/runtime/index.js`, init it in `init`, start and stop it in `start`/`stop`, and add a getter to the export.
- Live project change without restart: add a branch to `update(cmd, data)`.
- `checkPermissionEnabled` reads an undeclared variable `st` when the user is neither admin nor role-based, so that path throws a `ReferenceError`. Fix it before relying on it.

## Key source files

| File | Role |
| --- | --- |
| `server/runtime/index.js` | Runtime lifecycle, socket handlers, permission helpers |
| `server/runtime/events.js` | Event emitter factory and socket event names |
| `server/runtime/logger.js` | Console and file logging |
| `server/runtime/localization.js` | Server-side translations |
| `server/runtime/utils.js` | Shared helpers |
| `server/runtime/devices/tag-permission.js` | Tag read/write permission checks (protected) |
| `server/api/jwt-helper.js` | Guest token, secret, admin group check used by the socket handler |
| `server/test/authorization/socketResponseScopeSecurity.test.js` | Socket authorization tests |
| `server/test/integration/deviceTagsSubscribe.test.js` | Subscription and broadcast tests |
