# Operator screens

Active contributors: Umberto Nocelli, REVANTH MEDA, Veikko Jääskeläinen

This page covers the screens people use while a plant runs: the recipe list with its download and upload progress, the alarm panel and alarm history, and the HMI views drawn in the editor. For each screen it names the route, the Angular components, the client services, the transport and the server runtime service that does the work.

## Purpose

An engineer builds a project in the editor; operators then use the runtime screens. Those screens never talk to a PLC or a database themselves. They call client services, which send REST requests to `server/api/` or socket.io messages to the runtime socket handler in `server/runtime/index.js`, and the runtime services (`runtime.devices`, `runtime.recipeService`, `runtime.alarmsMgr`) talk to the drivers and stores. The [Architecture](../overview/architecture.md) page shows the whole system; this page follows one screen at a time.

## Directory layout

```
client/src/app/
  app.routing.ts            routes for every screen
  home/                     home and home/:viewName (runtime shell)
  fuxa-view/                SVG view renderer, plus fuxa-view-dialog/ for popups
  cards-view/               grid of views (cards layout)
  sidenav/, header/         navigation menu and top bar
  view/                     bare single-view page (route "view")
  alarms/alarm-view/        active alarms panel and history
  alarms/alarm-list/        alarm definitions list (route "messages")
  recipes/recipe-list/      recipe list, download/upload/export/import
  recipes/recipe-editor/    recipe editor dialog
  recipes/recipe-progress/  progress dialog with cancel
  reports/report-list/      report list (route "reports")
  _services/                hmi.service.ts, recipe.service.ts, project.service.ts, rcgi/
server/
  api/recipes/index.js      /api/recipes/*
  api/alarms/index.js       /api/alarms, /api/alarmsHistory, /api/alarmack, /api/alarmsClear
  runtime/index.js          socket.io handlers, exposes runtime.devices, recipeService, alarmsMgr
  runtime/recipes/          recipe-service.js (download/upload/cancel)
  runtime/alarms/index.js   alarm manager
  runtime/devices/          drivers and tag-permission.js (protected)
```

## Key abstractions

| Name | File | Description |
|---|---|---|
| `HomeComponent` | `client/src/app/home/home.component.ts` | Runtime shell. Loads the project, picks the start view, hosts the sidenav, `app-fuxa-view` or `app-cards-view`, and the alarm panel. |
| `FuxaViewComponent` | `client/src/app/fuxa-view/fuxa-view.component.ts` | Renders one view's SVG, binds gauges to tags through `GaugesManager`, handles click events, cards and dialogs. |
| `CardsViewComponent` | `client/src/app/cards-view/cards-view.component.ts` | Lays out several views as cards on an `angular-gridster2` grid. |
| `SidenavComponent` | `client/src/app/sidenav/sidenav.component.ts` | Navigation menu; emits `goToPage` or `goToLink`, and on `/home/...` URLs navigates to `['/home', view.name]`. |
| `HeaderComponent` | `client/src/app/header/header.component.ts` | Top bar. Its `editorModeRouteKey` list marks `/recipes`, `/messages`, `/reports` and other routes as editor-mode pages. |
| `AlarmViewComponent` | `client/src/app/alarms/alarm-view/alarm-view.component.ts` | Active alarms table with acknowledge and acknowledge-all, plus a history mode. Route `alarms` and the panel inside home. |
| `AlarmListComponent` | `client/src/app/alarms/alarm-list/alarm-list.component.ts` | List of alarm definitions with import and export (route `messages`). |
| `RecipeListComponent` | `client/src/app/recipes/recipe-list/recipe-list.component.ts` | Recipe list: create, edit, delete, download to PLC, upload from PLC, export, import. |
| `RecipeEditorComponent` | `client/src/app/recipes/recipe-editor/recipe-editor.component.ts` | Dialog to edit a recipe's entries (tag plus value); picks tags with `DeviceTagSelectionComponent`. |
| `RecipeProgressComponent` | `client/src/app/recipes/recipe-progress/recipe-progress.component.ts` | Dialog showing progress events and a cancel button. |
| `HmiService` | `client/src/app/_services/hmi.service.ts` | Owns the socket.io connection: tag values, device status, alarm status, recipe progress events, cancel. |
| `RecipeService` | `client/src/app/_services/recipe.service.ts` | REST calls to `/api/recipes/*`. |
| `ResWebApiService` | `client/src/app/_services/rcgi/reswebapi.service.ts` | REST backend behind `ProjectService`; alarm values, history and acknowledge go through it. |
| Recipe service | `server/runtime/recipes/recipe-service.js` | `downloadRecipe`, `uploadRecipe`, `cancelRecipe`, `isRecipeRunning`; emits progress over socket.io. |
| Alarm manager | `server/runtime/alarms/index.js` | `getAlarmsValues`, `getAlarmsHistory`, `setAlarmAck`, `clearAlarms`, `getAlarmsStatus`. |
| Tag permission | `server/runtime/devices/tag-permission.js` | Per-tag read and write rules by user role; `canWrite`, `runAsUser`, `canWriteInContext`. |

## Screens at a glance

| Screen | Route (`client/src/app/app.routing.ts`) | Components | Client service | Transport | Runtime service |
|---|---|---|---|---|---|
| Home and HMI views | `''`, `home`, `home/:viewName` (no guard) | `HomeComponent`, `FuxaViewComponent`, `CardsViewComponent`, `SidenavComponent` | `HmiService`, `ProjectService` | socket.io `device-values`, `device-status`, `device-tags-subscribe`, `alarms-status` | `runtime.devices` (`server/runtime/devices/index.js`) |
| Single view | `view?name=<view>` (no guard) | `client/src/app/view/view.component.ts` with `app-fuxa-view` | `ProjectService`, `HmiService` | socket.io | `runtime.devices` |
| Active alarms | `alarms` (AuthGuard), also the panel in home | `AlarmViewComponent` | `HmiService` -> `ProjectService` -> `ResWebApiService` | REST `GET /api/alarms`, `POST /api/alarmack`, `GET /api/alarmsHistory`; socket.io `alarms-status` | `runtime.alarmsMgr` |
| Alarm definitions | `messages` (AuthGuard) | `AlarmListComponent`, `AlarmPropertyComponent` | `ProjectService` | REST project save | project runtime (`server/runtime/project/index.js`) |
| Recipes | `recipes` (AuthGuard) | `RecipeListComponent`, `RecipeEditorComponent`, `RecipeProgressComponent` | `RecipeService`, `HmiService` | REST `/api/recipes/*`; socket.io `recipe:*` | `runtime.recipeService` |
| Reports | `reports` (AuthGuard) | `client/src/app/reports/report-list/report-list.component.ts` | `ReportsService`, `CommandService` | REST `/api/reportBuild`, `/api/reportRemoveFile` | `server/runtime/jobs/report.js` |

The `lab` route (`client/src/app/lab/lab.component.ts`, AuthGuard) is a test page for a view in the editor context; it is not an operator screen. See [Reports](reports.md) for the report pipeline.

## How it works

### HMI views (home, home/:viewName)

`HomeComponent.loadHmi()` reads the project from `ProjectService`, then chooses the start view: the user's start view if one is set, else the view named in the `viewName` query parameter, else the first view. Views of type cards render through `app-cards-view`, others through `app-fuxa-view` (`client/src/app/home/home.component.html`). The `home/:viewName` path parameter is set by `SidenavComponent.onGoTo()` so the URL shows the current view, but `HomeComponent` itself only reads the `viewName` query parameter, and switches views through `onGoToPage()`.

`FuxaViewComponent.loadHmi()` draws the SVG, calls `GaugesManager.bindGauge()` for each element, and subscribes the bound tags with `HmiService.viewsTagsSubscribe()`. Incoming `device-values` messages update gauges through `GaugesManager.processValue()`. When an operator presses a button or types a value, `GaugesManager.putSignalValue()` calls `HmiService.putSignalValue()`, which emits `device-values` with `{ cmd: 'set', var, fnc }`. On the server, the `DEVICE_VALUES` handler in `server/runtime/index.js` checks `isSocketWriteAuthorized(socket)` and `tagPermission.canWrite(...)`, replies `set-unauthorized` when either fails, and otherwise calls `devices.setDeviceValue()`, which checks `canWriteInContext` again and calls the active driver's `setValue`. See [View renderer](../client/fuxa-view.md) and [Views and widgets](views-and-widgets.md).

### Alarms

`AlarmViewComponent` polls `HmiService.getAlarmsValues()` on a timer; that delegates to `ProjectService.getAlarmsValues()` and `ResWebApiService`, which calls `GET /api/alarms`. The router in `server/api/alarms/index.js` calls `runtime.alarmsMgr.getAlarmsValues(filter, permission)`. Acknowledge (`onAckAlarm`, `onAckAllAlarm` with a null name) posts to `/api/alarmack`, which calls `runtime.alarmsMgr.setAlarmAck(name, userId, permission)`. History mode sends a start and end time as query parameters to `GET /api/alarmsHistory`, handled by `runtime.alarmsMgr.getAlarmsHistory()`. `POST /api/alarmsClear` needs admin permission. The alarm counter in the home header comes from the socket.io `alarms-status` event, answered by `updateAlarmsStatus()` in `server/runtime/index.js` with `alarmsMgr.getAlarmsStatus(permission)`. The alarm manager is the only code that calls `server/runtime/alarms/alarmstorage.js`. More in [Alarms and notifications](alarms-and-notifications.md).

### Recipes and changeover

A changeover is a recipe download: the recipe's values are written to PLC tags one entry at a time.

```mermaid
sequenceDiagram
    participant L as RecipeListComponent
    participant P as RecipeProgressComponent
    participant RS as RecipeService
    participant H as HmiService
    participant API as server/api/recipes
    participant SVC as recipe-service.js
    participant DEV as runtime.devices
    L->>P: open progress dialog
    L->>RS: downloadRecipe(id)
    RS->>API: POST /api/recipes/download
    API->>SVC: tagPermission.runAsUser(perm, downloadRecipe(id))
    API-->>RS: 202 started (409 if already running)
    loop each entry
        SVC->>DEV: setTagValue(tagId, value)
        SVC-->>H: recipe:download-progress
        H-->>P: onRecipeDownloadProgress
    end
    SVC-->>H: recipe:download-complete
    P->>H: cancelRecipeExecution(id) (optional)
    H->>SVC: recipe:cancel-execution -> cancelRecipe
```

`POST /api/recipes/download` and `/upload` in `server/api/recipes/index.js` load the recipe through `runtime.recipeStorage`, check that the caller may use the recipe type, reject a recipe that is already running, and start `runtime.recipeService.downloadRecipe(id)` or `uploadRecipe(id)` inside `tagPermission.runAsUser()`. `downloadRecipe` writes with `runtime.devices.setTagValue()`; `uploadRecipe` reads with `runtime.devices.getTagValue()` and saves the values. Both check tag permission in that user context (`server/runtime/devices/index.js`). Progress, complete, error and cancel-confirmed events are emitted on socket.io (names in `server/runtime/events.js`) and re-emitted by `HmiService` as `onRecipeDownloadProgress`, `onRecipeUploadComplete`, `onRecipeCanceled` and so on. Cancel is the socket.io message `recipe:cancel-execution`, handled in `server/runtime/index.js`. Details in [Recipes](recipes.md).

## How screens reach the PLC and the database

Screens reach the PLC drivers (`server/runtime/devices/`) and the database (`server/runtime/storage/` and the SQLite `*storage.js` stores) only through the runtime services, never directly.

```mermaid
graph LR
    S[Screen component] --> CS[Client service: HmiService, RecipeService, ProjectService]
    CS -->|REST /api| API[server/api routers]
    CS -->|socket.io| SOCK[socket handler in server/runtime/index.js]
    API --> RT[Runtime services: recipeService, alarmsMgr, devices]
    SOCK --> RT
    RT --> TP[tag-permission.js checks]
    TP --> DRV[Drivers in server/runtime/devices]
    RT --> ST[SQLite stores and server/runtime/storage]
```

What the code shows:

- Client code does not import server code. A search of `client/src/app` for imports from `server` finds only client-side names such as `TagPropertyEditServerComponent`. All traffic goes through `HttpClient` calls in `client/src/app/_services/` and the socket.io client in `client/src/app/_services/hmi.service.ts`.
- `server/api/alarms/index.js` calls only `runtime.alarmsMgr` methods (`getAlarmsValues`, `getAlarmsHistory`, `setAlarmAck`, `clearAlarms`, `reset`).
- `server/api/recipes/index.js` calls `runtime.recipeService` for download and upload, and reads and writes recipe data through `runtime.recipeStorage`, the store instance the runtime opened. It imports `server/runtime/recipes/recipe-utils.js`, `server/runtime/recipes/recipe-service.js` (for constants) and `server/runtime/devices/tag-permission.js`, but no driver module.
- Socket writes go through the `DEVICE_VALUES` handler, which calls `devices.setDeviceValue()` in `server/runtime/devices/index.js`; that module chooses the driver.

Write authorization on writes from screens happens at two levels:

1. Session level: `isSocketWriteAuthorized(socket)` in `server/runtime/index.js` refuses writes from unauthenticated sockets when `secureEnabled` is on (unless `secureOnlyEditor`). The REST routers refuse guests in the same case.
2. Tag level: `server/runtime/devices/tag-permission.js` holds per-tag rules by role. The socket handler calls `canWrite(permission, tagId)` before writing; REST paths wrap the work in `runAsUser(permission, fn)` so that `setTagValue`, `getTagValue` and `setDeviceValue` can call `canWriteInContext` and `canReadInContext`. Denied socket writes come back as `set-unauthorized`, which `HmiService` passes to `client/src/app/_services/tag-unauthorized-notifier.service.ts`; denied REST reads are reported in a response header that `client/src/app/_helpers/tag-unauthorized-interceptor.ts` forwards to the same service.

The same rules apply to [scripts](scripts.md) and commands (`server/api/scripts/index.js`, `server/api/command/index.js` also use `tag-permission.js`). See [Users and permissions](users-and-permissions.md), [Socket.IO events](../api/socket-events.md) and [REST endpoints](../api/rest-endpoints.md).

## Integration points

- Drivers: [Device drivers](../server/devices/index.md), reached through `runtime.devices`.
- Stores and history: [Storage](../server/storage.md); recipe and alarm stores are opened by the runtime in `server/runtime/index.js`.
- Project data (views, alarm definitions, recipe types) comes from `ProjectService` and the project runtime, see [Project store](../server/project.md).
- Real-time transport: socket.io at `<base>/socket.io`, set up in `server/main.js`.

## Changing an operator screen

Safe to change:

- `client/src/app/**`: components, templates and client services (most screen requests land here).
- `server/api/**`: REST routers.
- `server/runtime/**` outside the protected list, such as `server/runtime/index.js`, `server/runtime/alarms/index.js` and `server/runtime/recipes/recipe-service.js` (prefer using the recipe service as is).

Protected, listed in `.github/protected-paths.txt`:

- `server/runtime/devices/**` (includes `tag-permission.js`)
- `server/runtime/storage/**`
- `server/runtime/project/prjstorage.js`
- `server/runtime/users/usrstorage.js`
- `server/runtime/alarms/alarmstorage.js`
- `server/runtime/recipes/recipe-storage.js`
- `server/runtime/apikeys/apiKeysStorage.js`
- `server/runtime/scheduler/scheduler-storage.js`
- `server/runtime/notificator/notifystorage.js`

`.github/scripts/check-protected-paths.sh` diffs the branch against its merge base with the base ref and fails if any of these paths changed; the protected-paths job in `.github/workflows/ci.yml` runs it on every pull request, and only the label `protected-paths-approved` lets it pass. Run it locally with `.github/scripts/check-protected-paths.sh origin/master`. If a screen change seems to need a protected file, add the logic to a runtime service or API router instead, or leave it to a maintainer. See [Development workflow](../how-to-contribute/development-workflow.md).

## Entry points for modification

- New operator page: add a component under `client/src/app/`, a route in `client/src/app/app.routing.ts`, and if it should show the editor header, its path in `editorModeRouteKey` in `client/src/app/header/header.component.ts`.
- New recipe action: a method in `client/src/app/_services/recipe.service.ts`, a route in `server/api/recipes/index.js` that calls `runtime.recipeService`.
- New progress or status event: add the name to `IoEventTypes` in `server/runtime/events.js` and to the client enum in `client/src/app/_services/hmi.service.ts`, then re-emit it from `HmiService`.
- Alarm panel behavior: `client/src/app/alarms/alarm-view/alarm-view.component.ts` and the `alarms` handling in `client/src/app/home/home.component.ts`.

## Key source files

| File | Role |
|---|---|
| `client/src/app/app.routing.ts` | Routes and guards |
| `client/src/app/home/home.component.ts` | Runtime shell, start view, alarm panel |
| `client/src/app/fuxa-view/fuxa-view.component.ts` | View renderer and gauge binding |
| `client/src/app/cards-view/cards-view.component.ts` | Cards layout |
| `client/src/app/sidenav/sidenav.component.ts` | Navigation menu |
| `client/src/app/alarms/alarm-view/alarm-view.component.ts` | Active alarms, acknowledge, history |
| `client/src/app/recipes/recipe-list/recipe-list.component.ts` | Recipe list and changeover start |
| `client/src/app/recipes/recipe-progress/recipe-progress.component.ts` | Progress and cancel |
| `client/src/app/_services/hmi.service.ts` | socket.io client |
| `client/src/app/_services/recipe.service.ts` | Recipe REST client |
| `client/src/app/_services/rcgi/reswebapi.service.ts` | Alarm REST client |
| `server/api/recipes/index.js` | Recipe REST router |
| `server/api/alarms/index.js` | Alarm REST router |
| `server/runtime/index.js` | Socket handlers and runtime getters |
| `server/runtime/events.js` | `IoEventTypes` |
| `server/runtime/recipes/recipe-service.js` | Recipe download and upload |
| `server/runtime/alarms/index.js` | Alarm manager |
| `server/runtime/devices/index.js` | Device manager (protected) |
| `server/runtime/devices/tag-permission.js` | Tag permission rules (protected) |
| `.github/protected-paths.txt` | Protected path list |
