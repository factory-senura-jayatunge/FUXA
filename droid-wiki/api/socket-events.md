# Socket.IO events

The live channel between the FUXA server and every browser. Tag values, device status, alarm counters, DAQ chart results, scheduler state and recipe progress travel here; configuration and most writes use [REST endpoints](rest-endpoints.md) instead. Event names come from `IoEventTypes` in `server/runtime/events.js` (server) and the matching `IoEventTypes` enum at the bottom of `client/src/app/_services/hmi.service.ts` (client).

## Connection and authentication

`server/main.js` creates the server with `socketIO(server, { path: BASE_PATH + '/socket.io', pingInterval: 60000, pingTimeout: 120000, allowEIO3: true, cors: { origin: '*' } })`. The client connects in `HmiService.initSocket(token)`, passing the JWT as the `token` query parameter and deriving the path from the API endpoint, so `BASE_PATH` deployments work.

On `connection` (`server/runtime/index.js`):

```mermaid
sequenceDiagram
    participant B as Browser (HmiService)
    participant S as Socket.IO server
    participant R as runtime/index.js
    B->>S: connect ?token=JWT
    S->>R: io.on('connection')
    R->>R: no token: use authJwt.getGuestToken()
    alt secureEnabled
        R->>R: jwt.verify(token, secret)
        R-->>B: disconnect on bad or expired token
        R->>R: socket.userId, userGroups, isAuthenticated = id != 'guest'
    else security off
        R->>R: isAuthenticated = true
    end
    B->>R: device-values {cmd:'get'}, alarms-status 'get'
    R-->>B: device-values, alarms-status
```

Unlike REST, an invalid or expired token on the socket handshake disconnects the socket instead of downgrading to guest. The client reconnects and reloads the page through `safeReloadIfServerAlive()` when reconnection fails.

Three helper checks guard the handlers:

| Helper | Passes when |
|---|---|
| `isSocketWriteAuthorized(socket)` | security off, or `secureOnlyEditor` is on, or the socket is authenticated (not guest) |
| `isSocketAdminAuthorized(socket)` | security off, or the socket is authenticated and its groups are admin (`-1` or `255`) |
| `getSocketPermission(socket)` | returns `-1` with security off, the cached user record in role mode, otherwise the token groups; passed to tag permission and the alarm manager |

Handlers that fail an admin or write check log a warning and drop the message without replying, except `device-values` writes, which answer with `cmd: 'set-unauthorized'`.

## Event catalogue

Direction: C to S is client to server, S to C is server to client. "Handler" is the server code that receives or emits the event.

### Devices and tags

| Event | Direction | Payload | Handler | Authorization | Client consumer |
|---|---|---|---|---|---|
| `device-status` | C to S | `'get'` | `server/runtime/index.js` replies one event per device | none; any other payload is rejected and logged | `HmiService.askDeviceStatus` |
| `device-status` | S to C | `{ id, status }` | `updateDeviceStatus` on `device-status:changed`, broadcast to all | none | `HmiService.onDeviceChanged`, used by `client/src/app/device/device.component.ts`; also shows a connection error toast when the layout enables it |
| `device-property` | both | C to S `{ endpoint, type }`; reply adds `result` or `error` | `devices.getSupportedProperty` | admin | `client/src/app/device/device-property/device-property.component.ts` |
| `device-values` | C to S | `{ cmd: 'get' }` or `'get'` | `devices.getDevicesValues()`, then `updateDeviceValues` per device | none (read filtering applies on send) | `HmiService.askDeviceValues` |
| `device-values` | C to S | `{ cmd: 'set', var: { id, source, value }, fnc }` | `devices.setDeviceValue(source, id, value, fnc)` | write check, then `tagPermission.canWrite`; failure replies `{ cmd: 'set-unauthorized', var, unauthorized? }` | `HmiService.putSignalValue` path (gauges writing values) |
| `device-values` | S to C | `{ id: deviceId, values: [{ id, value, timestamp, quality }] }` | `updateDeviceValues` on `device-value:changed` | per-socket read filter when tag permission is active | `HmiService` updates `variables` and emits `onVariableChanged` to gauges |
| `device-values` | S to C | `{ cmd: 'unauthorized', unauthorized: { read: [tagId] } }` | `device-tags-subscribe` handler | sent when subscribed tags are not readable | `TagUnauthorizedNotifierService` snackbar |
| `device-browse` | both | `{ device, node }`; replies with nodes and a final message with `result` or `error` | `devices.browseDevice` | admin | OPC UA, BACnet, Redis, SNMP, generic EtherNet/IP tag editors and `client/src/app/device/topic-property/topic-property.component.ts` |
| `device-find-devices` | both | `{ device, node }`; reply `{ ...message, result }` or `error` | `devices.browseForDevices` | admin | `device-property.component.ts` |
| `device-node-attribute` | both | `{ device, node }`; reply echoes message or adds `error` | `devices.readNodeAttribute` | admin | OPC UA and BACnet tag editors |
| `device-webapi-request` | both | `{ property }`; reply adds `result` or `error` | `devices.getRequestResult` | admin | `device-property.component.ts`, `tag-property-edit-webapi.component.ts` |
| `device-tags-request` | both | `{ deviceId }`; reply adds `result` or `error` | `devices.getDeviceTagsResult` | admin | `device-webapi-property-dialog.component.ts` |
| `device-tags-subscribe` | C to S | `{ tagsId: string[], sendLastValue? }` | stores `socket.tagsClientSubscriptions`, builds the read filter, optionally resends all values | none | `HmiService.viewsTagsSubscribe`, `homeTagsSubscribe` |
| `device-tags-unsubscribe` | C to S | `{ tagsId }` | empty handler (no effect) | none | `HmiService.tagsUnsubscribe` |
| `device-enable` | C to S | `{ deviceName, enable }` | `devices.enableDevice` | write check, then device write permission from `tagPermission.checkDevice` | `HmiService.deviceEnable` (script `$enableDevice` in client mode) |
| `host-interfaces` | both | C to S `'get'`; reply `{ result }` or `{ error }` | `utils.getHostInterfaces()` | admin | `device-property.component.ts` |

When `settings.broadcastAll` is `false` (the default), `device-values` is sent to each socket with only the tags it subscribed to. When it is `true`, all values go to everyone, except devices with restricted tags, whose values are grouped by each socket's denied set and sent with `io.to(socketIds)`.

### History (DAQ)

| Event | Direction | Payload | Handler | Authorization | Client consumer |
|---|---|---|---|---|---|
| `daq-query` | C to S | `{ gid, sids: string[], from, to, chunked? }` | `daqstorage.getNodeValues` per sid, per 6-hour chunk when `chunked` | none; denied sids return `[]`. Rejects more than 100 sids or ranges over 186 days | `HmiService.queryDaqValues` |
| `daq-result` | S to C | `{ gid, result: values[][], chunk: { index, of }, unauthorized? }` | same handler | as above | `client/src/app/gauges/gauges.component.ts` routes results to charts |
| `daq-error` | S to C | `{ gid, error }` | same handler | none | not subscribed in `HmiService` |

### Alarms, scripts and heartbeat

| Event | Direction | Payload | Handler | Authorization | Client consumer |
|---|---|---|---|---|---|
| `alarms-status` | C to S | `'get'` | `updateAlarmsStatus(socket)` | none | `HmiService.askAlarmsStatus` |
| `alarms-status` | S to C | `{ highhigh, high, low, info, actions: [] }` | `alarmsMgr.getAlarmsStatus(getSocketPermission(socket))`, per socket on `alarms-status:changed` | counts filtered by the socket's permission | `client/src/app/home/home.component.ts` (alarm badge and actions) |
| `script-console` | S to C | `{ msg, type: 'log', id }` | `scriptConsoleOutput` on runtime event `script-console`, broadcast | none | `client/src/app/scripts/script-editor/script-editor.component.ts` |
| `script-command` | S to C | `{ command: 'SETVIEW' or 'OPENCARD', params }` | `scriptSendCommand` in `server/runtime/index.js`, called by `server/runtime/scripts/index.js` and `server/integrations/node-red/index.js` | none | `HmiService.onScriptCommand` |
| `heartbeat` | S to C | `{ message: 'FUXA server is alive!' }` | `setInterval` every `heartbeatIntervalSec` (default 10 s), broadcast | none | `HmiService` sets `onServerConnection$` to true |

`script-command` is defined only in the client enum. It was removed from `server/runtime/events.js` in commit 2b03c9ff ("feat: script client mode sys functions", 2024-03-10), but `scriptSendCommand` still emits `Events.IoEventTypes.SCRIPT_COMMAND`, which is now `undefined` on the server. Server-side `$setView` and the Node-RED `setView`/`openCard` helpers therefore do not reach the client under the `script-command` name; client-mode scripts handle view changes in the browser instead.

### Scheduler

| Event | Direction | Payload | Handler | Client consumer |
|---|---|---|---|---|
| `scheduler:updated` | S to C | `{ id: schedulerId, data }` | `server/runtime/scheduler/scheduler-service.js` after a schedule changes (for example one-time events removed) | `client/src/app/gauges/controls/html-scheduler/scheduler/scheduler.component.ts` |
| `scheduler:event-active` | S to C | `{ schedulerId, deviceName, eventIndex, eventId, eventData, active }` | scheduler service when an event starts or stops | same component |
| `scheduler:remaining-time` | S to C | `{ schedulerId, deviceName, eventIndex, eventId, remaining }` (seconds) | scheduler service, once per second while an event runs | same component |

All scheduler events are broadcast with `runtime.io.emit` to every socket, without a permission filter. See [Scheduler](../features/scheduler.md).

### Recipes

Progress events are emitted by `_emitProgress` in `server/runtime/recipes/recipe-service.js` with `runtime.io.emit`, so every connected client sees them. A generation counter drops events from a canceled run once a newer run of the same recipe has started. See [Recipes](../features/recipes.md).

| Event | Direction | Payload | Client consumer |
|---|---|---|---|
| `recipe:download-progress` | S to C | `{ recipeId, entryId, tagId, tagName, index, total, status: 'writing' or 'success' or 'error', value?, error? }` | `client/src/app/recipes/recipe-progress/recipe-progress.component.ts`, `client/src/app/gauges/controls/html-recipe/html-recipe.component.ts` |
| `recipe:download-complete` | S to C | `{ recipeId, successCount, errorCount, errors }` | same |
| `recipe:download-error` | S to C | `{ recipeId, error }` | same |
| `recipe:upload-progress` | S to C | same shape as download progress | same |
| `recipe:upload-complete` | S to C | `{ recipeId, successCount, errorCount, errors }` | same |
| `recipe:upload-error` | S to C | `{ recipeId, error }` | same |
| `recipe:cancel-execution` | C to S | `{ recipeId }`; handled in `server/runtime/index.js` with `runtime.recipeService.cancelRecipe`; requires `isSocketWriteAuthorized` | sent by `HmiService.cancelRecipeExecution` |
| `recipe:cancel-confirmed` | S to C | `{ recipeId }` | same components as progress |

`recipe:cancel-execution` is a string literal on the server; it has no entry in `server/runtime/events.js`, while the client enum calls it `RECIPE_CANCEL`.

## Adding an event

1. Add the name to `IoEventTypes` in both `server/runtime/events.js` and `client/src/app/_services/hmi.service.ts`.
2. For a client request, add a `socket.on(...)` handler inside `io.on('connection')` in `server/runtime/index.js` and pick the right guard (`isSocketAdminAuthorized` for editor-only actions, `isSocketWriteAuthorized` plus tag permission for operator writes).
3. For a server push, emit from the owning runtime service through `runtime.io` and decide whether it should be broadcast or filtered per socket.
4. In `HmiService`, add an `EventEmitter` and a `socket.on` subscription in `initSocket`, and a method for client-to-server sends.

## Key source files

| File | Role |
|---|---|
| `server/runtime/events.js` | Server event names |
| `server/runtime/index.js` | Connection auth, all client-to-server handlers, value, status and alarm broadcasts |
| `server/runtime/devices/tag-permission.js` | Read and write filters used by the handlers (protected path) |
| `server/runtime/recipes/recipe-service.js` | Recipe progress events |
| `server/runtime/scheduler/scheduler-service.js` | Scheduler events |
| `client/src/app/_services/hmi.service.ts` | Client socket, event enum, emitters |
| `client/src/app/_services/tag-unauthorized-notifier.service.ts` | Shows denied-tag notices from sockets and HTTP headers |

See also: [API](index.md), [Runtime core](../server/runtime-core.md), [Client services](../client/services.md).
