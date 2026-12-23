# Project store

Active contributors: Umberto Nocelli, REVANTH MEDA, Maicon lima

A FUXA project (views, devices, alarms, recipes, scripts, reports and more) lives in one SQLite file and in an in-memory copy held by `server/runtime/project/index.js`. The editor reads and writes it through `server/api/projects/index.js`; each save is applied to the running devices, alarms, scripts and schedulers.

## Purpose

The project service is the single source of configuration for the runtime. Drivers, the alarm manager, the scripts manager and the jobs manager read their configuration from it (`getDevices`, `getAlarms`, `getScripts`, `getReports`...). It also filters the project per user before it reaches a browser. Terms such as view, device and tag are defined in the [Glossary](../overview/glossary.md).

## Directory layout

```
server/runtime/project/
  index.js        project manager: load, getProject, setProject, setProjectData, permission filtering
  prjstorage.js   SQLite access to <workDir>/project.fuxap.db (protected path)
server/api/projects/
  index.js        REST routes /api/project, /api/projectData, /api/device, /api/upload, ...
server/project.default.json   empty project template
server/project.demo.fuxap     demo project
```

## Key abstractions

| Name | File | Description |
| --- | --- | --- |
| `data` | `server/runtime/project/index.js` | In-memory project: `devices`, `server`, `hmi.views`, `hmi.layout`, `texts`, `alarms`, `recipes`, `notifications`, `scripts`, `reports`, `mapsLocations`, `ar`, `charts`, `graphs`, `languages`, `clientAccess`. |
| `ProjectDataCmdType` | `server/runtime/project/index.js` | Commands for single changes: `set-view`, `del-view`, `layout`, `set-device`, `del-device`, `charts`, `graphs`, `languages`, `client-access`, `set-text`, `set-alarm`, `set-recipe`, `set-notification`, `set-script`, `set-report`, `set-maps-location`, `set-ar-marker` and the matching `del-*`. |
| `TableType` | `server/runtime/project/prjstorage.js` | Allowed table names; `_ensureValidTable` rejects any other name before it reaches SQL. |
| `_filterProjectPermission` | `server/runtime/project/index.js` | Copies `data` and removes or disables what the user may not see. |
| `_sanitizeProjectForViewer` | `server/api/projects/index.js` | Second pass for non-admin requests that strips credentials, recipient addresses and server script code. |

## Database tables

`server/runtime/project/prjstorage.js` opens `<workDir>/project.fuxap.db` (by default `_appdata/project.fuxap.db`). Every table except `devices` is a key/value table `(name TEXT PRIMARY KEY, value TEXT)` holding JSON.

| Table | Key | Content |
| --- | --- | --- |
| `general` | setting name | `version`, `layout`, `charts`, `graphs`, `languages`, `client-access`, `ar` settings |
| `views` | view id | One HMI view including its SVG content |
| `devices` | device id (`server` for the FUXA server device) | Device with its tags; extra unused columns `connection`, `cntid`, `cntpwd` |
| `devicesSecurity` | device id | Device credentials, read and written only through `/api/device` |
| `texts` | text id or name | Translatable texts |
| `alarms` | alarm name | Alarm definitions |
| `recipes` | recipe id | Recipe templates. Recipe values are a separate store, see [Storage](storage.md). |
| `notifications` | id | Notification definitions |
| `scripts` | id | Script definitions |
| `reports` | id | Report definitions |
| `locations` | id | Map locations |
| `arMarkers` | id | AR markers |

On first start `setDefault()` writes `general.version = '1.00'` and a `devices` row `server` for the internal "FUXA Server" device. `clearAll()` empties every table except `devicesSecurity`, so device credentials survive a full project replace.

## How it works

```mermaid
sequenceDiagram
    participant Ed as Editor (reswebapi.service.ts)
    participant Api as server/api/projects/index.js
    participant Prj as server/runtime/project/index.js
    participant St as prjstorage.js
    participant Rt as server/runtime/index.js
    Ed->>Api: POST /api/projectData {cmd, data}
    Api->>Api: admin check (haveAdminPermission)
    Api->>Prj: setProjectData(cmd, data)
    Prj->>Prj: update in-memory data
    Prj->>St: setSection or deleteSection
    Api->>Rt: update(cmd, data)
    Rt->>Rt: devices.updateDevice / alarmsMgr.reset / ...
    Ed->>Api: POST /api/project (full project)
    Api->>Prj: setProject(project)
    Prj->>St: clearAll then setSections in one transaction
    Api->>Rt: restart(true)
```

### Load

`project.init` opens the database and writes defaults when the file is new. `project.load()` (called from `runtime.start()`) reads `general`, then `views`, then `devices`, then texts, alarms, recipes, notifications, scripts, reports, map locations and AR markers in series. The `server` device row goes to `data.server`; other rows to `data.devices`. `layout` goes to `data.hmi.layout` and `client-access` to `data.clientAccess`.

After loading, `_mergeDefaultConfig` reads the `DEVICES` environment variable (a JSON array of `{ id, name, type, configs }`) and adds or merges those devices, keeping existing tags. `server/envParams.js` is an example. The polling interval of these devices is always 1000 ms because the code reads `1000 || device.configs.requestIntervalMs`.

### Single change

`setProjectData(cmd, value)` maps the command to a table and key, updates `data`, then calls `prjstorage.setSection` or `deleteSection`. A `set-view` whose name matches another view with a different id is skipped with a warning. The router then calls `runtime.update(cmd, data)`:

| Command | Runtime effect |
| --- | --- |
| `set-device` | `devices.updateDevice(data)`, then `alarmsMgr.reset()` |
| `del-device` | `devices.removeDevice(data)`, then `alarmsMgr.reset()` |
| `set-alarm`, `del-alarm` | `alarmsMgr.reset()` and `notificatorMgr.reset()` |
| `set-notification`, `del-notification` | `notificatorMgr.reset()` |
| `set-script` / `del-script` | `scriptsMgr.updateScript` / `removeScript` |
| `set-view`, `del-view` | `schedulerService.reconcileProjectSchedulers()` |
| `set-report`, `del-report` | `jobsMgr.reset()` |
| others (texts, recipes, layout, charts...) | stored only; clients reload them |

### Full replace

`setProject(content)` handles a whole project, for example an imported `.fuxap` file. If some views arrive in lazy form (`lazy: true`, from a client that loaded views on demand), they are rebuilt from the saved views; a lazy view with no saved copy rejects with `lazy_view_not_found`. Then `prjstorage.clearAll()` runs and all sections are written with `setSections` inside one `BEGIN TRANSACTION`/`COMMIT`. The router then calls `runtime.restart(true)`, which stops and restarts devices and managers and clears alarm and notification state.

### Reading and filtering

`GET /api/project` calls `getProject(userId, permission, options)`. `_filterProjectPermission` deep-copies `data` and:

- removes recipes the user may not see (`checkPermission(..., recipe, false, true)`);
- for users without full permission, removes `server`, keeps only authorised scripts and drops their permission fields and the code of non-`CLIENT` scripts, removes navigation and header items the user cannot use, hides view items with `visibility="hidden"` in the SVG, and for items that are shown but not enabled clears their events and adds `disabled` to `select`, `input` and `button` elements;
- with `lazyViewLoading` on and `?views=lazy`, replaces each view with `{ id, name, type, profile, lazy: true }`. `GET /api/project/view/:id` then returns one full view.

For any request that is not from an admin, the router also runs `_sanitizeProjectForViewer`: it keeps only recipes referenced by a visible view item, deletes properties whose names look like credentials (user name, password, token, API key, certificate, SNMP community...), redacts token-like query string values, strips IoTHTTP headers, query and body templates, and removes notification and report receivers.

## REST routes in `server/api/projects/index.js`

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /api/project` | authenticated (`secureFnc`) | Filtered project |
| `GET /api/project/view/:id` | authenticated | One full view by id or name |
| `POST /api/project` | admin | Replace whole project, then `runtime.restart(true)` |
| `POST /api/projectData` | admin | One `ProjectDataCmdType` change, then `runtime.update` |
| `GET /api/projectdemo` | authenticated | Contents of `server/project.demo.fuxap` |
| `GET /api/device`, `POST /api/device` | admin | Read or write `devicesSecurity` (`query: 'security'` only) |
| `POST /api/upload` | admin | Save an uploaded file under the upload folder or `_<destination>`, with path checks from `server/api/path-helper.js` |
| `POST /api/iothttp/test` | admin | Run one IoTHTTP read using stored credentials |

The client calls these from `client/src/app/_services/rcgi/reswebapi.service.ts` and `client/src/app/_services/project.service.ts`. The full list of routes is in [REST endpoints](../api/rest-endpoints.md).

## Integration points

- [Runtime core](runtime-core.md): `runtime.update` and `runtime.restart`.
- [Device drivers](devices/index.md): `devices.updateDevice`, `removeDevice`, and `project.getDevices()` at start.
- [Alarms and notifications](../features/alarms-and-notifications.md), [Scripts](../features/scripts.md), [Scheduler](../features/scheduler.md), [Reports](../features/reports.md): reset or reconcile on change.
- [Editor](../client/editor.md) and [Client services](../client/services.md): the callers.

## Entry points for modification

- New project section: add a `ProjectDataCmdType` value, a branch in `setProjectData`, a loader step in `load`, a key in `setProject`, and, if it needs its own table, a `TableType` entry and `CREATE TABLE` in `server/runtime/project/prjstorage.js`. That last file is protected, so storing the section in `general` avoids a protected change.
- New live reaction to a change: add a branch to `update` in `server/runtime/index.js`.
- New field that must not reach operators: extend `_sanitizeProjectForViewer` in `server/api/projects/index.js`. Tests: `server/test/api/projectSensitiveData.test.js`, `server/test/api/projectViewerSanitize.test.js`, `server/test/api/projectLazyLoading.test.js`, `server/test/api/projectLazySave.test.js`.

## Key source files

| File | Role |
| --- | --- |
| `server/runtime/project/index.js` | Project manager and permission filter |
| `server/runtime/project/prjstorage.js` | SQLite tables for the project (protected) |
| `server/api/projects/index.js` | Project REST routes and viewer sanitizing |
| `server/api/path-helper.js` | Safe path resolution for uploads |
| `server/project.demo.fuxap` | Demo project |
| `server/project.default.json` | Empty project template |
| `client/src/app/_services/rcgi/reswebapi.service.ts` | Client calls to the project routes |
