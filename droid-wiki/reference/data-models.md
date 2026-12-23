# Data models

The project is one JSON document that the client edits and the server stores in SQLite, section by section. This page lists the TypeScript models that define it, the SQLite tables the server creates, and the shape of exported project files.

## Project model

`ProjectData` in `client/src/app/_models/project.ts` is the root object. The server keeps the same shape in memory (`data` in `server/runtime/project/index.js`) and sends it to the client.

| Field | Type | Model file |
| --- | --- | --- |
| `version` | string, `'1.01'` | `client/src/app/_models/project.ts` |
| `name` | string | |
| `server` | `Device` (the FUXA server device, id `'0'`) | `client/src/app/_models/device.ts` |
| `hmi` | `Hmi` (`layout` and `views`) | `client/src/app/_models/hmi.ts` |
| `devices` | map of device id to `Device` | `client/src/app/_models/device.ts` |
| `charts`, `graphs` | `Chart[]`, `Graph[]` | `client/src/app/_models/chart.ts`, `client/src/app/_models/graph.ts` |
| `alarms` | `Alarm[]` | `client/src/app/_models/alarm.ts` |
| `recipes` | `Recipe[]` (recipe types) | `client/src/app/_models/recipe.ts` |
| `notifications` | `Notification[]` | `client/src/app/_models/notification.ts` |
| `scripts` | `Script[]` | `client/src/app/_models/script.ts` |
| `reports` | `Report[]` | `client/src/app/_models/report.ts` |
| `texts`, `languages` | `LanguageText[]`, `Languages` | `client/src/app/_models/language.ts` |
| `plugin` | `Plugin[]` | `client/src/app/_models/plugin.ts` |
| `mapsLocations` | `MapsLocation[]` | `client/src/app/_models/maps.ts` |
| `clientAccess` | `ClientAccess` | `client/src/app/_models/client-access.ts` |
| `ar` | `ArSettings` (`enabled`, `markers`) | `client/src/app/_models/ar.ts` |

Each change in the editor is sent as one section with a `ProjectDataCmdType` command (`set-device`, `del-view`, `set-recipe`, `layout`, `set-ar-marker` and so on), so the server only rewrites the affected row. See [Project store](../server/project.md).

```mermaid
graph TD
    P[ProjectData] --> H[Hmi]
    H --> L[LayoutSettings]
    H --> V[View]
    V --> G[GaugeSettings]
    G --> GP[GaugeProperty]
    V --> VAR[Variable]
    P --> D[Device]
    D --> T[Tag]
    T --> DAQ[TagDaq]
    T --> SC[TagScale]
    P --> A[Alarm]
    P --> R[Recipe]
    R --> RE[RecipeEntry]
    P --> S[Script]
    P --> REP[Report]
```

## Views and widgets (hmi.ts)

| Name | Description |
| --- | --- |
| `Hmi` | `layout: LayoutSettings` (navigation menu, header bar, zoom, input and notification modes) and `views: View[]`. |
| `View` | `id`, `name`, `profile: DocProfile` (size, background), `items` (map of gauge id to `GaugeSettings`), `variables` (tags used), `svgcontent` (the SVG markup), `type: ViewType` and `property: ViewProperty` (open/close events, map start location). |
| `ViewType` | `svg`, `cards` or `maps`. |
| `GaugeSettings` | One drawn element: `id`, `type` (the gauge class), `name`, `label`, `hide`, `lock`, and `property`. |
| `GaugeProperty` | Binding and behavior: `variableId`, `bitmask`, `permission`/`permissionRoles`, `ranges`, `events`, `actions`, `options`, `readonly`, and button fields (`text`, `icon`, `image`, `buttonAction`). `WidgetProperty` adds the SVG widget's `scriptContent`, `svgContent` and `varsToBind`. |
| `GaugeEvent`, `GaugeAction` | Click/mouse events that open views, set values or run scripts, and tag-driven actions (`hide`, `show`, `blink`, `color`, `rotate`, `move`, `loadImage` and others in `GaugeActionsType`). |
| `CardWidget` | A card in a cards view: `type` is `view`, `alarms`, `iframe` or `table`, plus `data`, `zoom`, `scaleMode`. |
| `DaqQuery`, `DaqResult` | Requests and results for tag history. |

See [Views and widgets](../features/views-and-widgets.md) and [Gauges](../client/gauges.md).

## Devices and tags (device.ts)

| Name | Description |
| --- | --- |
| `Device` | `id` (prefix `d_`), `name`, `enabled`, `type: DeviceType`, `polling` (ms), `property` (connection settings, usually `DeviceNetProperty`), `tags` (map of tag id to `Tag`), optional EtherNet/IP `modules`, and `permission`, `permissionRoles`, `permissionTags`. |
| `DeviceType` | `FuxaServer`, `SiemensS7`, `OPCUA`, `BACnet`, `ModbusRTU`, `ModbusTCP`, `WebAPI`, `IoTHTTP`, `MQTTclient`, `internal`, `EthernetIP`, `GenericEthernetIP`, `OmronEthernetIP`, `ODBC`, `ADSclient`, `GPIO`, `WebCam`, `MELSEC`, `REDIS`, `SNMP`. |
| `DeviceNetProperty` | Address, port, S7 rack/slot and driver (`snap7` or `nodes7`), Modbus slave id, serial settings, delay, `forceFC16`, MELSEC frame, timeout. |
| `DeviceSecurity` | Credentials and certificates (OPC UA, MQTT, SNMP v3, IoT HTTP token or API key). Stored apart from the device in the `devicesSecurity` table. |
| `Tag` | `id` (prefix `t_`), `name`, `label`, `type`, `address`, `memaddress`, `divisor`, `format`, `init`, `options`, `daq: TagDaq`, `scale: TagScale`, read/write scale scripts, `deadband`, `unsPath`, `sysType`, GPIO `direction`/`edge`, `enipOptions`, `permission`, `permissionRoles`. |
| `TagType` and per-driver enums | Generic `Bool`, `Byte`, `Int`, `Word`, `DInt`, `DWord`, `Real`; `ModbusTagType`, `OpcUaTagType`, `MelsecTagType`, `SnmpTagType`, `RedisTagType`, `AdsClientTagType`, `ServerTagType`. |
| `TagDaq` | `enabled`, `interval` (seconds), `changed` (log on change), `restored` (restore last value on start). |
| `TagScale` | `mode` (`linear`, `expression`, date/tick conversion), raw and scaled ranges, expressions. |
| `DevicesUtils` | CSV import and export of devices and tags (`D@` and `T@` lines). |

Permission bitmasks use bits 0 to 7 for write and bits 8 to 15 for read. See [Device drivers](../server/devices/index.md).

## Alarms (alarm.ts)

| Name | Description |
| --- | --- |
| `Alarm` | `name`, `property: AlarmProperty` (tag `variableId` and permissions), one `AlarmSubProperty` per level (`highhigh`, `high`, `low`, `info`) and `actions: AlarmSubActions`. |
| `AlarmSubProperty` | `enabled`, `min`, `max`, `checkdelay`, `timedelay`, `text`, `group`, `ackmode`, colors. |
| `AlarmAction` | Range plus `type`: `popup`, `setView`, `setValue`, `runScript` or `toastMessage`. The server raises these as alarms of type `action`. |
| `AlarmStatusType` | `N` active, `NF` passive, `NA` active and acknowledged. |

See [Alarms and notifications](../features/alarms-and-notifications.md).

## Recipes (recipe.ts)

| Name | Description |
| --- | --- |
| `Recipe` | `id` (`r_` plus 12 hex characters), optional `typeId` (set when the recipe is an instance of a recipe type), `name` (up to 128 characters), `description` (up to 512), `entries` (1 to 1000), permissions, timestamps. |
| `RecipeEntry` | `id` (`e_` plus 8 hex characters), `tagId`, `tagName`, `tagType`, `value`. |
| `RecipeProgressEvent`, `RecipeCompleteEvent`, `RecipeCancelledEvent` | Payloads of the socket.io download/upload progress events. Entry `status` is `pending`, `writing`, `reading`, `success`, `error` or `skipped`. |

Recipe types live in the project (`recipes` table of `project.fuxap.db`); recipe instances live in `recipes.db`. See [Recipes](../features/recipes.md).

## Scripts (script.ts)

| Name | Description |
| --- | --- |
| `Script` | `id` (prefix `s_`), `name`, `code`, `sync`, `parameters: ScriptParam[]`, `scheduling`, `permission`, `permissionRoles`, `mode` (`SERVER` default or `CLIENT`). |
| `ScriptParam` | `name`, `type` (`tagid`, `value` or `chart`), `value`. |
| `ScriptScheduling` | `mode` (`interval`, `start`, `scheduling`), `interval`, `schedules` (weekly or date). |
| `SystemFunctions` | The `$` functions offered in the script editor, such as `$setTag`, `$getTag`, `$setView`, `$getHistoricalTags`, `$sendMessage`, `$getAlarms`, `$ackAlarm`; some are limited to one mode. |

See [Scripts](../features/scripts.md).

## Users (user.ts)

| Name | Description |
| --- | --- |
| `User` | `username`, `fullname`, `password` (bcrypt hash on the server), `groups` (bitmask), `info` (JSON text, for example the user's role ids). |
| `Role` | `id`, `name`, `index`, `description`; used when the `userRole` setting is on. |
| `UserGroups.Groups` | Bit values: 1 Viewer, 2 Operator, 4 Engineer, 8 Supervisor, 16 Manager, 32 F, 64 G, 128 Administrator. `ADMINMASK` is `[-1, 255]`. |

See [Users and permissions](../features/users-and-permissions.md).

## Reports (report.ts)

| Name | Description |
| --- | --- |
| `Report` | `id` (prefix `r_`), `name`, `receiver` (email), `scheduling` (`none`, `day`, `week`, `month`), `docproperty` (A4 portrait, margins, Helvetica by default), `content.items`. |
| `ReportItem` types | `text`, `table` (tag columns with `min`, `max`, `average` or `sum` over 5 min to 1 day intervals), `alarms`, `chart`. |
| `ReportFile` | A generated PDF in the reports folder. |

See [Reports](../features/reports.md).

## Other models

| File | Contents |
| --- | --- |
| `client/src/app/_models/notification.ts` | `Notification`: `receiver`, `delay`, `interval`, `enabled`, `type` (`alarms`, `trigger`, `access`), `subscriptions`, `mode`. |
| `client/src/app/_models/settings.ts` | `AppSettings`, `SmtpSettings`, `DaqStore`, retention enums. See [Configuration](configuration.md). |
| `client/src/app/_models/maps.ts` | `MapsLocation`: coordinates, linked `viewId`, `pageId` or `url`, marker styling. |
| `client/src/app/_models/ar.ts` | `ArSettings`, `ArMarker` (`id`, `label`, `viewId`, `ttlMs`). |
| `client/src/app/_models/plugin.ts` | `Plugin`: npm `name`, `type`, `version`, installed `current`, `group`. |
| `client/src/app/_models/apikey.ts` | API key records. |

## SQLite tables

Every store uses `sqlite3`. Files under `_appdata` come from `settings.workDir`; DAQ files under `_db` come from `settings.dbDir`. All of these modules are protected paths in this repository.

| File | Module | Tables |
| --- | --- | --- |
| `_appdata/project.fuxap.db` | `server/runtime/project/prjstorage.js` | `general`, `views`, `texts`, `alarms`, `recipes`, `notifications`, `scripts`, `reports`, `locations`, `arMarkers`, `devicesSecurity`: each `(name TEXT PRIMARY KEY, value TEXT)` with a JSON value. `devices (name TEXT PRIMARY KEY, value TEXT, connection TEXT, cntid TEXT, cntpwd TEXT)`. |
| `_appdata/users.fuxap.db` | `server/runtime/users/usrstorage.js` | `users (username TEXT PRIMARY KEY, fullname TEXT, password TEXT, groups INTEGER, info TEXT)`, `roles (name TEXT PRIMARY KEY, value TEXT)` |
| `_appdata/alarms.fuxap.db` | `server/runtime/alarms/alarmstorage.js` | `alarms (nametype TEXT PRIMARY KEY, type, status, ontime, offtime, acktime)` for active alarms; `chronicle (Sn INTEGER PK AUTOINCREMENT, nametype, type, status, text, grp, ontime, offtime, acktime, userack, value)` for history |
| `_appdata/apikeys.fuxap.db` | `server/runtime/apikeys/apiKeysStorage.js` | `apikeys (name TEXT PRIMARY KEY, value TEXT)` |
| `_appdata/recipes.db` | `server/runtime/recipes/recipe-storage.js` | `recipes (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at, updated_at)` holding recipe instances as JSON |
| `_appdata/scheduler.db` | `server/runtime/scheduler/scheduler-storage.js` | `schedulers (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at, updated_at)` |
| `_db/currentTagReadings.db` | `server/runtime/storage/sqlite/currentstorage.js` | `currentValues (tagId TEXT PRIMARY KEY, deviceId TEXT, value TEXT)`, last values for restore on start |
| `_db/daq-map_<deviceId>.db` | `server/runtime/storage/sqlite/index.js` | `data (mapid INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT, name TEXT, type TEXT)`, maps tag ids to integers |
| `_db/daq-data_<deviceId>_<suffix>.db` | `server/runtime/storage/sqlite/index.js` | `data (dt INTEGER, id INTEGER, value TEXT)`, one file per `daqTokenizer` period |

The `general` table holds project-level keys such as `version`, `name`, the HMI `layout`, `charts`, `graphs`, `languages`, `clientAccess` and AR settings. The `devices` row named `server` holds the FUXA server device. `server/runtime/notificator/notifystorage.js` defines a `chronicle` table in `notifications.fuxap.db`, but nothing loads that module (see [Cleanup opportunities](../cleanup-opportunities.md)).

When the history store is QuestDB, `server/runtime/storage/questdb/index.js` creates one table (default `meters`) with `timestamp`, `tag_id`, `number_value`, `string_value`, `device_id`, `device_name` and `uns_path` columns. See [Storage](../server/storage.md).

## Project files

- **Export.** The editor's save-as action (`saveAs` in `client/src/app/_services/project.service.ts`) downloads the whole `ProjectData` as JSON, named `<project name>.json` (or `fuxa-project.json`), with live tag values removed.
- **Demo project.** `server/project.demo.fuxap` is a JSON file with a UTF-8 byte order mark. Its top-level keys are `devices`, `hmi` (`views`, `layout`), `version`, `name`, `charts` and `server`; it holds 2 devices and 5 views. The server returns it from `getProjectDemo` in `server/runtime/project/index.js`, and the client resource services load `assets/project.demo.fuxap`.
- **Default project.** `server/project.default.json` has `version`, `devices`, `hmi` and `server`.
- **Device CSV.** `DevicesUtils.devicesToCsv` and `csvToDevices` export and import devices and tags as CSV, with commas inside values masked as `~`.
