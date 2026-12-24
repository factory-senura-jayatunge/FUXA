# Client

Active contributors: Umberto Nocelli, REVANTH MEDA, Mauro Alexandre

The client is an Angular 18 single-page application in `client/` (package `fuxa`, version 1.3.7-3133 in `client/package.json`). One bundle holds both the editor, where an engineer draws views and configures devices, alarms and scripts, and the runtime operator screens. The Node.js server serves the built bundle from `client/dist` and talks to it over REST and Socket.IO; see [Architecture](../overview/architecture.md).

## Purpose

- Draw and save views (SVG, cards and maps) with the [Editor](editor.md).
- Render views at runtime and animate widgets from live tag values with the [View renderer](fuxa-view.md) and [Gauges](gauges.md).
- Configure devices, tags, alarms, notifications, scripts, recipes, reports, users, languages, API keys and plugins through list and property dialogs.
- Reach the server only through the services in `client/src/app/_services/` (see [Client services](services.md)).

## Stack

| Item | Value | Source |
|---|---|---|
| Angular | 18.2.14 (`@angular/core`), CLI 18.2.21 | `client/package.json` |
| TypeScript | ~5.4.5 | `client/package.json` |
| RxJS | ^7.8.0 | `client/package.json` |
| Socket.IO client | 4.8.1 | `client/package.json` |
| UI kit | Angular Material (`client/src/app/material.module.ts`), ngx-toastr, ngx-translate, angular-gridster2, ng2-charts, uPlot | `client/src/app/app.module.ts`, `client/angular.json` |
| SVG editor | prebuilt svg-edit fork loaded by `<script>` tags | `client/src/index.html`, `client/src/assets/lib/svgeditor/` |

## Bootstrap

`client/src/app/app.module.ts` declares every component in one `AppModule` (no lazy-loaded feature modules) and bootstraps `AppComponent` (`client/src/app/app.component.ts`). It registers the shared singletons as module providers: `HmiService`, `ProjectService`, `RcgiService` and the three resource backends, `AuthService`, `SettingsService`, `ScriptService`, `GaugesManager`, `AuthGuard`, the HTTP interceptors from `client/src/app/_helpers/auth-interceptor.ts`, and others. `AppComponent.ngOnInit` starts the heartbeat polling from `client/src/app/_services/heartbeat.service.ts` and records user activity for it.

## Routes

Routes live in `client/src/app/app.routing.ts`. Routes marked guarded use `AuthGuard` (`client/src/app/auth.guard.ts`): when security is enabled on the server, a non-admin user gets a login dialog and is sent back to `/` unless the login yields an admin.

| Path | Component | Guarded | Feature page |
|---|---|---|---|
| `''`, `home`, `home/:viewName` | `HomeComponent` (`client/src/app/home/home.component.ts`) | No | [Operator screens](../features/operator-screens.md) |
| `editor` | `EditorComponent` | Yes | [Editor](editor.md) |
| `lab` | `LabComponent` (test run of the current project with the tester panel) | Yes | [Editor](editor.md) |
| `device`, `rodevice` (`DEVICE_READONLY` in `client/src/app/_models/hmi.ts`) | `DeviceComponent` | Yes | [Device drivers](../server/devices/index.md) |
| `users`, `userRoles` | `UsersComponent`, `UsersRolesComponent` | Yes | [Users and permissions](../features/users-and-permissions.md) |
| `alarms`, `messages` | `AlarmViewComponent`, `AlarmListComponent` | Yes | [Alarms and notifications](../features/alarms-and-notifications.md) |
| `notifications` | `NotificationListComponent` | Yes | [Alarms and notifications](../features/alarms-and-notifications.md) |
| `scripts` | `ScriptListComponent` | Yes | [Scripts](../features/scripts.md) |
| `recipes` | `RecipeListComponent` | Yes | [Recipes](../features/recipes.md) |
| `reports` | `ReportListComponent` | Yes | [Reports](../features/reports.md) |
| `language` | `LanguageTextListComponent` | Yes | |
| `logs`, `events` | `LogsViewComponent` | Yes | |
| `view` | `ViewComponent` (one view by `?name=`) | No | [View renderer](fuxa-view.md) |
| `mapsLocations` | `MapsLocationListComponent` | Yes | [AR markers and maps](../features/ar-and-maps.md) |
| `flows` | `NodeRedFlowsComponent` | Yes | [Integrations](../features/integrations.md) |
| `apikeys` | `ApiKeysListComponent` | Yes | [Security](../security.md) |
| `plugins` | `PluginsListComponent` | Yes | |
| `arMarkers` | `ArMarkerListComponent` | Yes | [AR markers and maps](../features/ar-and-maps.md) |
| `ar` | `ArViewComponent` | No | [AR markers and maps](../features/ar-and-maps.md) |
| `**` | redirect to `''` | | |

## Directory layout

One line per folder under `client/src/app/`:

| Folder | Contents |
|---|---|
| `_config/` | Theme configuration (`theme.config.ts`). |
| `_directives/` | Small directives: draggable dialogs, lazy `*ngFor`, number input, resize, stop input propagation. |
| `_helpers/` | Utilities and HTTP plumbing: `endpointapi.ts` (server URL), `auth-interceptor.ts`, `tag-unauthorized-interceptor.ts`, `svg-utils.ts`, `utils.ts`, `calc.ts`. |
| `_models/` | Shared types: `hmi.ts` (views, gauges, events), `device.ts`, `project.ts`, `alarm.ts`, `recipe.ts`, `script.ts`, `user.ts` and more. See [Data models](../reference/data-models.md). |
| `_services/` | Singletons that talk to the server; see [Client services](services.md). |
| `alarms/` | Alarm list, alarm property dialog and the live alarm view. |
| `apikeys/` | API key list and property dialog. |
| `ar/` | AR marker list, property dialog and AR view. |
| `cards-view/` | Grid (gridster) layout of card views that embeds `app-fuxa-view` per card. |
| `device/` | Device list, device map, device and tag property dialogs, tag selection. |
| `device-adapter/` | `DeviceAdapterService`, which maps adapter tag ids to real device tag ids. |
| `editor/` | View editor and its dialogs; see [Editor](editor.md). |
| `framework/` | `FrameworkModule`: file upload, icon selector, touch keyboard, shared directives. |
| `fuxa-view/` | Runtime view renderer and its dialog wrapper; see [View renderer](fuxa-view.md). |
| `gauges/` | Gauge manager, controls, shapes and property editors; see [Gauges](gauges.md). |
| `gui-helpers/` | Reusable UI pieces: confirm dialog, date range picker, ngx-gauge, ngx-uplot, ngx-scheduler, treetable, webcam player. |
| `header/` | Editor header bar and info dialog. |
| `help/` | Tutorial component. |
| `home/` | Operator home screen: navigation, header items, loads the start view. |
| `iframe/` | Iframe component. |
| `integrations/` | Node-RED flows page. |
| `lab/` | Lab page that runs the project with the tester. |
| `language/` | Translated texts and language definitions. |
| `login/` | Login dialog. |
| `logs-view/` | Server log and event viewer. |
| `maps/` | Maps locations, import, property dialog and the Leaflet maps view. |
| `notifications/` | Notification list and property dialog. |
| `paginator/` | Localized Material paginator labels. |
| `plugins/` | Plugin list. |
| `recipes/` | Recipe list, recipe editor and recipe progress dialog. |
| `reports/` | Report list and report editor. |
| `resources/` | Image library, SVG widget library (`lib-widgets`) and kiosk widgets. |
| `scripts/` | Script list, editor, mode, permission and scheduling dialogs. |
| `sidenav/` | Runtime side navigation. |
| `tester/` | Tester panel and `TesterService` for forcing tag values in the lab. |
| `users/` | User list, user edit, roles. |
| `view/` | `ViewComponent`, a single-view page used by the `view` route. |

## Environments

`client/src/environments/` holds four files, swapped in by `fileReplacements` in `client/angular.json`:

| File | `serverEnabled` | `type` | `apiPort` | Used by |
|---|---|---|---|---|
| `client/src/environments/environment.ts` | true | null | 1881 | `ng serve` (development) |
| `client/src/environments/environment.prod.ts` | true | null | null | `production` configuration |
| `client/src/environments/environment.demo.ts` | false | `demo` | 1881 | `demo`, `demodebug` configurations |
| `client/src/environments/environment.client.ts` | false | `client` | null | `client`, `clientdebug` configurations |

`serverEnabled: false` switches the client to the local resource backends (demo project or a host bridge) instead of the REST API; see [Client services](services.md). `apiPort` overrides the port the client uses to reach the server; with `null` the client uses the page's own origin. `EndPointApi.getURL()` in `client/src/app/_helpers/endpointapi.ts` also honours a `<base href>` so FUXA can run under a sub-path.

## Build output

`client/angular.json` sets `outputPath` to `dist`, so a build writes `client/dist`, which the server serves. The upstream project commits the built bundle: `client/.gitignore` un-ignores `dist/` and about 344 files under `client/dist` are tracked. This fork's `AGENTS.md` says never to commit changes to it; build checks write elsewhere with `npx ng build --configuration production --output-path /tmp/fuxa-client`. For development, `npx ng serve --proxy-config proxy.conf.json` serves on port 4200 and proxies `/api`, `/socket.io`, `/resources`, `/snapshots`, `/_images` and `/_resources` to port 1881 (`client/proxy.conf.json`). See [Development workflow](../how-to-contribute/development-workflow.md).

## Key source files

| File | Role |
|---|---|
| `client/src/app/app.module.ts` | Root module: declarations, imports, providers. |
| `client/src/app/app.routing.ts` | Route table. |
| `client/src/app/app.component.ts` | Shell component: header, sidenav, loading overlay, heartbeat start and activity tracking. |
| `client/src/app/auth.guard.ts` | Admin guard for configuration routes. |
| `client/src/index.html` | Loads jQuery, the svg-edit build, shapes, gauge and svg.js libraries as global scripts. |
| `client/angular.json` | Build configurations and file replacements. |
| `client/proxy.conf.json` | Dev server proxy to the FUXA server. |
