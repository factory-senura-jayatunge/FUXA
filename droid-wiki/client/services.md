# Client services

Active contributors: Umberto Nocelli, REVANTH MEDA, Josh K

The services in `client/src/app/_services/` are the only place where the Angular client talks to the FUXA server. `HmiService` holds the Socket.IO connection for live values and runtime events, `ProjectService` loads and saves the project through a pluggable resource backend in `client/src/app/_services/rcgi/`, and `AuthService` with `HeartbeatService` manages the JWT. The server side of these calls is described in [REST endpoints](../api/rest-endpoints.md) and [Socket.IO events](../api/socket-events.md).

## Purpose

Screens never call the server directly. They inject a service, which uses either `HttpClient` against `/api/...` or the shared socket in `HmiService`. On the server these calls land in `server/api/` and `server/runtime/`, which in turn reach PLCs and databases through the runtime services ([Runtime core](../server/runtime-core.md)).

## Directory layout

```
client/src/app/_services/
  hmi.service.ts               Socket.IO client, live tag values, runtime events
  project.service.ts           project load/save, views, devices, alarms, scripts...
  auth.service.ts              sign in/out, JWT storage and refresh
  heartbeat.service.ts         5-minute heartbeat, token renewal
  settings.service.ts          /api/settings, edit-mode lock
  app.service.ts               app type (demo/client/server), show mode, loading
  recipe.service.ts            /api/recipes/types and /instances
  script.service.ts            run CLIENT scripts in the browser, SERVER scripts via /api/runscript
  user.service.ts, apikeys.service.ts, plugin.service.ts, diagnose.service.ts,
  reports.service.ts, resources.service.ts, language.service.ts, command.service.ts,
  tag-unauthorized-notifier.service.ts, theme.service.ts, toast-notifier.service.ts,
  data-converter.service.ts, my-file.service.ts, maps-locations.service.ts
  rcgi/
    rcgi.service.ts            picks the resource backend
    resource-storage.service.ts abstract backend contract
    reswebapi.service.ts       REST backend (/api)
    resdemo.service.ts         demo backend (assets + localStorage)
    resclient.service.ts       client backend (host bridge or localStorage)
```

## Key abstractions

| Name | File | Description |
|---|---|---|
| `HmiService` | `client/src/app/_services/hmi.service.ts` | Opens the socket, keeps `variables` (last value per tag id), emits `onVariableChanged` and one `EventEmitter` per server event, writes values with `putSignalValue`. |
| `IoEventTypes` | `client/src/app/_services/hmi.service.ts` | Client copy of the socket event names (mirrors `server/runtime/events.js`). |
| `ViewSignalGaugeMap` | `client/src/app/_services/hmi.service.ts` | Map of view DOM id to tag id to bound `GaugeSettings`, used to re-emit values when a view opens. |
| `ProjectService` | `client/src/app/_services/project.service.ts` | Holds `projectData`, emits `onLoadHmi` when a project is loaded, and saves each entity with `setServerProjectData`. |
| `ResourceStorageService` | `client/src/app/_services/rcgi/resource-storage.service.ts` | Abstract backend: project, views, alarms, DAQ, scheduler, heartbeat, roles, API keys, reports. |
| `RcgiService` | `client/src/app/_services/rcgi/rcgi.service.ts` | Chooses `ResWebApiService`, `ResDemoService` or `ResClientService` from the environment. |
| `ProjectDataCmdType` | `client/src/app/_models/project.ts` | Commands for partial saves: `set-view`, `del-view`, `set-device`, `set-alarm`, `set-script`, `layout`, `charts`, and others. |
| `AuthService` | `client/src/app/_services/auth.service.ts` | Sign in and out, `currentUser$`, token in `sessionStorage`, optional refresh-cookie flow, `checkPermission`. |
| `HeartbeatService` | `client/src/app/_services/heartbeat.service.ts` | Posts `/api/heartbeat` every 5 minutes with an activity flag and applies a refreshed token. |
| `AuthInterceptor` | `client/src/app/_helpers/auth-interceptor.ts` | Adds `x-access-token` and `x-auth-user` headers; signs out and reloads the project on HTTP 401. |
| `TagUnauthorizedNotifierService` | `client/src/app/_services/tag-unauthorized-notifier.service.ts` | Collects tags the server refused to read or write (socket `unauthorized` field or `x-fuxa-unauthorized` header) and shows one snackbar. |

## How it works

### Choosing a backend

`RcgiService` and `ProjectService` both pick the backend at construction. `ResWebApiService` is the default. If `environment.serverEnabled` is false or `AppService.isDemoApp` is true (environment `type: 'demo'`), `ResDemoService` is used; if `AppService.isClientApp` is true (`type: 'client'`), `ResClientService` is used. The demo backend reads `./assets/project.demo.fuxap` and stores edits in `localStorage`. The client backend reads the project from a host `bridge` object passed to `ProjectService.init(bridge)`, falling back to `localStorage`. `UserService` and `ApiKeysService` make the same choice. Environments are listed in [Client](index.md).

### Project load and save

```mermaid
sequenceDiagram
    participant C as ProjectService
    participant B as ResWebApiService
    participant S as server /api
    participant H as HmiService and screens
    C->>B: checkServer()
    B->>S: GET /api/settings
    C->>B: getStorageProject(loadFull)
    B->>S: GET /api/project
    S-->>C: project (views may be lazy)
    C->>H: onLoadHmi.emit(true)
    H->>C: ensureViewLoaded(id)
    C->>B: getStorageView(id)
    B->>S: GET /api/project/view/:id
    H->>C: setView(view)
    C->>B: setServerProjectData(SetView, view)
    B->>S: POST /api/projectData
```

`ProjectService.load()` calls `getStorageProject` and keeps a copy in `projectOld`. A request counter (`projectLoadRequestId`) drops stale responses when loads overlap. Views returned without their content carry a `lazy` flag; `ensureViewLoaded(id)` fetches one view, merges it into `projectData.hmi.views` and deduplicates parallel requests through `loadingViews`. The editor calls `reload(true)` to get the full project when lazy views exist (see [Editor](editor.md)).

Saving is per entity: `setView`, `setDevice`, `setAlarm`, `setScript`, `setReport`, `setText`, `setArMarker` and others call `storage.setServerProjectData(cmd, data, projectData)`, which posts `{ cmd, data }` to `/api/projectData`. `save()` posts the whole project to `/api/project` and reloads. `saveAs()`, `exportDevices()` and `exportAlarms()` download JSON or CSV through `file-saver`. The server side is in [Project store](../server/project.md).

### Socket lifecycle in HmiService

`HmiService.initSocket(token)` runs in the constructor and again whenever `AuthService.currentUser$` emits. It returns early if `environment.serverEnabled` is false or if a connected socket already uses the same token. Otherwise it closes the old socket and opens `io(origin, { path: <base>/socket.io, query: { token } })`, so the server authorizes each socket with the current JWT.

- `connect`: sets `onServerConnection$` to true and sends `device-tags-subscribe` with the union of view and home tag ids (resolved through `DeviceAdapterService`).
- `disconnect`: sets `onServerConnection$` to false.
- `reconnect_failed`, `error`, and `connect_error` containing `CORS`: `safeReloadIfServerAlive()` calls `GET /api/version` and reloads the page only if the server answers.
- After registering handlers it sends `device-values {cmd:'get'}` and `alarms-status 'get'`.

Incoming events and what the service does with them:

| Event | Handling |
|---|---|
| `device-values` | Updates `variables[id]` (value, timestamp, quality), also for adapter ids, and emits `onVariableChanged`. `cmd: 'unauthorized'` reports refused reads; `cmd: 'set-unauthorized'` reports a refused write, re-requests all values and emits `onWriteUnauthorized`. |
| `device-status` | Emits `onDeviceChanged`; shows a toast on `connect-error` when `layout.show_connection_error` is set. |
| `daq-result` | Emits `onDaqResult` for charts and tables. |
| `alarms-status` | Emits `onAlarmsStatus`. |
| `script-console`, `script-command` | Console output; `SETVIEW` and `OPENCARD` commands become `onGoTo` and `onOpen`, which `HomeComponent` handles. |
| `heartbeat` | Sets `onServerConnection$` to true. |
| `scheduler:updated`, `scheduler:event-active`, `scheduler:remaining-time` | Emitted to scheduler widgets. |
| `recipe:download-*`, `recipe:upload-*`, `recipe:cancel-confirmed` | Emitted to the recipe screens; `cancelRecipeExecution` sends `recipe:cancel-execution`. |
| `device-browse`, `device-find-devices`, `device-node-attribute`, `device-property`, `device-webapi-request`, `device-tags-request`, `host-interfaces` | Replies to editor requests made with the matching `ask...` method. |

Writing a value: `putSignalValue(tagId, value, fnc)` resolves adapter ids, applies an optional add or remove function to the current value, then either updates an internal-device tag locally or emits `device-values {cmd:'set', var, fnc}`. The server checks write permission (`server/runtime/devices/tag-permission.js`) and answers with `set-unauthorized` when refused. See [Recipes](../features/recipes.md) for the recipe events.

### Authentication and token handling

```mermaid
graph LR
    L[Login dialog] -->|signIn| A[AuthService]
    A -->|POST /api/signin| S[Server]
    A -->|currentUser$| H[HmiService.initSocket]
    A -->|token| I[AuthInterceptor]
    I -->|x-access-token header| S
    HB[HeartbeatService] -->|POST /api/heartbeat every 5 min| S
    S -->|tokenRefresh + token| HB
    HB -->|setNewToken| A
```

- `signIn` posts to `/api/signin` with `Skip-Auth` and `Skip-Error` headers, stores the user profile and token in `sessionStorage` key `currentUser`, publishes the token on `window.fuxaAccessToken` and emits `currentUser$`. It then refreshes settings.
- On startup an expired stored token is dropped (guest users keep their profile without the token).
- When the server setting `enableRefreshCookieAuth` is on, the token is not persisted; `refreshAccessToken` posts `/api/refresh` with credentials to get a new one.
- `HeartbeatService` posts `/api/heartbeat` every 5 minutes. A `tokenRefresh` reply replaces the token; a `guest` reply signs the user out; 401 or 403 navigates to `/`.
- `signOut` posts `/api/signout`, clears the user and reloads the page.
- `checkPermission(context)` returns `{ show, enabled }` for a widget from the user's groups or roles; gauges use it to hide or disable controls. See [Users and permissions](../features/users-and-permissions.md).

## Integration points

- REST: every service builds URLs from `EndPointApi.getURL()` (`client/src/app/_helpers/endpointapi.ts`) plus `/api/...`. Routers are in `server/api/`.
- Socket.IO: `HmiService` is the only socket client. Gauges reach it through `GaugesManager` ([Gauges](gauges.md)).
- `ScriptService` (`client/src/app/_services/script.service.ts`) runs `CLIENT` mode scripts in the browser and posts `SERVER` mode scripts to `/api/runscript` ([Scripts](../features/scripts.md)).
- `RecipeService` (`client/src/app/_services/recipe.service.ts`) uses `/api/recipes/types` and `/api/recipes/instances`; execution progress arrives through `HmiService`.

## Entry points for modification

- New REST call for an existing domain: add a method to the matching service, or to `ResourceStorageService` plus all three backends if it must work in demo and client mode.
- New socket event: add it to `IoEventTypes` in `client/src/app/_services/hmi.service.ts`, add an `EventEmitter` and a handler in `initSocket`, and mirror the name in `server/runtime/events.js`.
- New project entity: add a `ProjectDataCmdType` value in `client/src/app/_models/project.ts`, a setter in `ProjectService`, and the server handler in `server/runtime/project/index.js`.

## Key source files

| File | Role |
|---|---|
| `client/src/app/_services/hmi.service.ts` | Socket.IO client and live tag cache. |
| `client/src/app/_services/project.service.ts` | Project state, lazy view loading, per-entity saves. |
| `client/src/app/_services/rcgi/rcgi.service.ts` | Backend selection. |
| `client/src/app/_services/rcgi/resource-storage.service.ts` | Backend contract and project (de)normalization helpers. |
| `client/src/app/_services/rcgi/reswebapi.service.ts` | REST implementation. |
| `client/src/app/_services/rcgi/resdemo.service.ts` | Demo implementation. |
| `client/src/app/_services/rcgi/resclient.service.ts` | Bridge/local implementation. |
| `client/src/app/_services/auth.service.ts` | Session and token handling. |
| `client/src/app/_services/heartbeat.service.ts` | Heartbeat and token renewal. |
| `client/src/app/_helpers/auth-interceptor.ts` | Auth headers and 401 handling. |
| `client/src/app/_services/tag-unauthorized-notifier.service.ts` | Refused tag access notice. |
