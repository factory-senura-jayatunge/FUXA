# Storage

Active contributors: Umberto Nocelli, REVANTH MEDA, Kristjan Cuznar

FUXA stores tag history (DAQ) through `server/runtime/storage/daqstorage.js`, which writes to SQLite by default or to InfluxDB, QuestDB or TDengine. Configuration and operational data (project, users, alarms, recipes, API keys, schedulers) live in separate SQLite files, each behind its own `*storage.js` module.

## Purpose

This page describes the database layer. In this fork the whole layer is protected: `server/runtime/storage/**` and the files `server/runtime/project/prjstorage.js`, `server/runtime/users/usrstorage.js`, `server/runtime/alarms/alarmstorage.js`, `server/runtime/recipes/recipe-storage.js`, `server/runtime/apikeys/apiKeysStorage.js`, `server/runtime/scheduler/scheduler-storage.js` and `server/runtime/notificator/notifystorage.js` are listed in `.github/protected-paths.txt`. A pull request that changes them fails CI unless a maintainer labels it `protected-paths-approved`. Use them through the runtime services (`runtime.daqStorage`, `runtime.recipeService`, the alarm manager, `runtime.users`). See [Server](index.md) for the rule and [Historical data and charts](../features/historical-data.md) for the user-facing feature.

## Directory layout

```
server/runtime/storage/
  daqstorage.js          facade: picks the back end, routes writes and queries
  calculator.js          min/max/average/sum per interval for reports
  sqlite/index.js        DaqNode: one SQLite map + data file pair per device, archive and retention
  sqlite/currentstorage.js  last value of "restored" tags (currentTagReadings.db)
  influxdb/index.js      InfluxDB 2.x (Flux client) and 1.8 (influx client)
  questdb/index.js       QuestDB: ILP sender for writes, Postgres wire for reads
  tdengine/index.js      TDengine REST client
```

## Key abstractions

| Name | File | Description |
| --- | --- | --- |
| `daqstorage` | `server/runtime/storage/daqstorage.js` | `init`, `reset`, `addDaqNode`, `getNodeValues`, `getNodesValues`, `checkRetention`, `getCurrentStorageFnc`. Exposed as `runtime.daqStorage`. |
| `DaqStoreTypeEnum` | `server/runtime/storage/daqstorage.js` | `SQlite`, `influxDB`, `influxDB18`, `TDengine`, `questDB` (settings value `QuestDB` is mapped to `questDB`). |
| `DaqNode` | `server/runtime/storage/sqlite/index.js` | Per-device SQLite writer and reader. |
| `Influx`, `QuestDB`, `TDengine` | `server/runtime/storage/influxdb/index.js`, `server/runtime/storage/questdb/index.js`, `server/runtime/storage/tdengine/index.js` | One shared instance per back end; same `setCall`, `addDaqValues`, `getDaqValue`, `getDaqMap`, `close` shape. |
| `CurrentTagReadings` | `server/runtime/storage/sqlite/currentstorage.js` | Queue of last values flushed to SQLite, used to restore tag values after restart. |
| `calculator` | `server/runtime/storage/calculator.js` | `getFunctionValues(values, from, to, fnc, interval, format)` for `min`, `max`, `average`, `sum` over `min5` to `day` intervals. |

## How it works

```mermaid
graph LR
    Dev[server/runtime/devices/index.js] -->|addDaqNode per device| Daq[daqstorage.js]
    Daq --> Sql[sqlite DaqNode per device]
    Daq --> Inf[InfluxDB single instance]
    Daq --> Qdb[QuestDB single instance]
    Daq --> Tdg[TDengine single instance]
    Sql --> Cur[currentstorage.js]
    Inf --> Cur
    Qdb --> Cur
    Tdg --> Cur
    Sock[daq-query socket] --> Daq
    Rest[server/api/daq] --> Daq
    Rep[server/runtime/jobs/report.js] -->|getNodesValues + calculator| Daq
    Cln[server/runtime/jobs/cleaner.js] -->|checkRetention| Daq
```

### Choosing the back end

`_getDbType()` returns `settings.daqstore.type` or `SQlite`. `settings.daqstore` comes from `_appdata/mysettings.json` (see [Configuration](../reference/configuration.md)). When the device layer starts, it calls `runtime.daqStorage.reset()` and then, per device, `addDaqNode(device.id, getTagProperty)` (`server/runtime/devices/index.js`). For SQLite each device gets its own `DaqNode`; for the other back ends all devices share one instance keyed by the type. If QuestDB is selected but its packages (`pg`, `@questdb/nodejs-client`) fail to load, SQLite is used instead with a warning.

`addDaqNode` returns the back end's `addDaqValues(tags, deviceName, deviceId)`, which the driver calls with its changed tags. Every back end skips tags without `daq.enabled`, and sends tags with `daq.restored` to `currentstorage.js`.

### SQLite (default)

Files live in `settings.dbDir` (default `_db`):

- `daq-map_<deviceId>.db`, table `data (mapid INTEGER PRIMARY KEY AUTOINCREMENT, id, name, type)`: maps tag ids to small integers.
- `daq-data_<deviceId>_<yyyymmddHHMMSS>.db`, table `data (dt INTEGER, id INTEGER, value TEXT)`: values.

A tag seen for the first time is inserted into the map; its values are stored from the next change on. `daqTokenizer` (hours, default 24) splits data files: when a write passes the next token time, the current file is closed, a new one opened, and the old one renamed into `_db/archive/` with its last timestamp appended. `daqTokenizer: 0` keeps one file. Reads (`getDaqValue`) query the current file plus every archive file whose time range overlaps the request. If a data file exists without its map file, the data file is deleted at startup.

Retention: `checkRetention()` runs from `server/runtime/jobs/cleaner.js`. For SQLite with `daqstore.retention` other than `none`, it deletes archive files older than the limit from `utils.getRetentionLimit` (`day1`, `days2`, ... `year5`). Other back ends manage their own retention.

### Current values

`server/runtime/storage/sqlite/currentstorage.js` keeps a `Map` of pending values and writes them every 5 seconds into `_db/currentTagReadings.db`, table `currentValues (tagId TEXT PRIMARY KEY, deviceId TEXT, value TEXT)`. Drivers read it back through `getCurrentStorageFnc()` (`getValuesByDeviceId`) to restore tag values on start.

### InfluxDB

`server/runtime/storage/influxdb/index.js` supports InfluxDB 2.x (`url`, `organization`, `bucket`, `credentials.token`) and 1.8 (`influxDB18`: `url`, `database`, `credentials.username/password`). Each value is a point with measurement equal to the tag id, tags `id`, `name`, `type`, `device`, and field `value` (booleans as boolean field in 2.x, as 0/1 in 1.8). Queries use Flux for 2.x and InfluxQL for 1.8.

### QuestDB

`server/runtime/storage/questdb/index.js` writes through the ILP `Sender` (`daqstore.configurationString`, default `http::addr=localhost:9000;`) and reads through a `pg` pool on port 8812, database `qdb` (host from `daqstore.host`, default user `admin`/`quest`). It creates one table (`daqstore.tableName`, default `meters`) with `timestamp`, `tag_id`, `number_value`, `string_value`, `device_id`, `device_name`, `uns_path`, `tag_name`, partitioned by day, and adds `tag_name` to tables from older versions. Writes are queued so they run in order.

### TDengine

`server/runtime/storage/tdengine/index.js` connects with `@tdengine/rest`, creates database `daqstore.database` (default `fuxa`) and a super table `meters (dt, tag_id, tag_value) TAGS (device_id, device_name)`, and inserts one row per value into a sub-table per device, using the server time (`NOW`) rather than the tag timestamp. Identifiers and strings are escaped by `quoteTdIdentifier` and `escapeTdString`.

### Queries

`getNodeValues(tagId, from, to)` finds the node whose `getDaqMap` knows the tag and returns `[{ dt, value }]`, or an empty array. Callers: the `daq-query` socket handler in `server/runtime/index.js`, `server/api/daq/index.js`, and the device layer. `getNodesValues(ids, from, to, options)` returns chart series `{ tagId: [{ x, y }] }`, or, with `options.functions`, a table of rows `[date, value1, value2, ...]` computed with `calculator.js`; this is what [Reports](../features/reports.md) use via `server/runtime/jobs/report.js`.

## SQLite stores

Each store opens its own file in `settings.workDir` (default `_appdata`).

| Module | File | Tables |
| --- | --- | --- |
| `server/runtime/project/prjstorage.js` | `project.fuxap.db` | `general`, `views`, `devices`, `devicesSecurity`, `texts`, `alarms`, `recipes`, `notifications`, `scripts`, `reports`, `locations`, `arMarkers`. See [Project store](project.md). |
| `server/runtime/users/usrstorage.js` | `users.fuxap.db` | `users (username, fullname, password, groups, info)`, `roles (name, value)` |
| `server/runtime/alarms/alarmstorage.js` | `alarms.fuxap.db` | `alarms` (active state per `nametype`) and `chronicle` (history with ack user and value) |
| `server/runtime/recipes/recipe-storage.js` | `recipes.db` | recipe values `(id, data JSON, created_at, updated_at)` |
| `server/runtime/apikeys/apiKeysStorage.js` | `apikeys.fuxap.db` | `apikeys (name, value)` |
| `server/runtime/scheduler/scheduler-storage.js` | `scheduler.db` | schedulers `(id, data JSON, created_at, updated_at)` |
| `server/runtime/notificator/notifystorage.js` | `notifications.fuxap.db` | `chronicle` (sent notifications). Protected, although nothing loads it today (see [Cleanup opportunities](../cleanup-opportunities.md)). |

Notes:

- A new `users.fuxap.db` gets user `admin` with password `123456` (bcrypt hash) and groups `-1`. Change it on any real installation; see [Security](../security.md).
- `usrstorage.js` and `alarmstorage.js` add missing columns on start (`_checkUpdate`, `_ensureColumn`), which is how their schemas have been migrated.
- `alarmstorage.clearAlarmsHistory(dtlimit)` deletes `chronicle` rows older than `settings.alarms.retention`; the alarm manager's `checkRetention` calls it (`server/runtime/alarms/index.js`), and the cleaner job runs that.

## Integration points

- [Device drivers](devices/index.md): call `addDaqNode` and the returned writer; restore values from current storage.
- [Runtime core](runtime-core.md): initialises `daqstorage` first and answers `daq-query`.
- [Jobs](jobs.md): retention cleanup and report data.
- [Recipes](../features/recipes.md), [Users and permissions](../features/users-and-permissions.md), [Alarms and notifications](../features/alarms-and-notifications.md), [Scheduler](../features/scheduler.md): services on top of the SQLite stores.

## Entry points for modification

Everything on this page is a protected path. A change that truly needs a new column, table or back end must be described in the issue or pull request and left to a maintainer. Work that can stay outside the layer:

- New query shape or aggregation over history: build it in a service or API router on top of `runtime.daqStorage.getNodesValues`.
- New data that needs to persist: store it as JSON through an existing service (for example a project `general` entry via the project service) instead of a new table.
- Tests that describe storage behavior live in `server/test/storage/` (for example `server/test/storage/daqArchiveCleanup.test.js`, `server/test/storage/currentReadingsFlush.test.js`, `server/test/storage/questdb.test.js`) and in `server/test/recipes/recipeStorage.test.js`.

## Key source files

| File | Role |
| --- | --- |
| `server/runtime/storage/daqstorage.js` | DAQ facade and back-end selection |
| `server/runtime/storage/sqlite/index.js` | SQLite DAQ files, tokenizing, archive, retention |
| `server/runtime/storage/sqlite/currentstorage.js` | Last-value store for restored tags |
| `server/runtime/storage/influxdb/index.js` | InfluxDB 2.x and 1.8 |
| `server/runtime/storage/questdb/index.js` | QuestDB |
| `server/runtime/storage/tdengine/index.js` | TDengine |
| `server/runtime/storage/calculator.js` | Aggregations for reports |
| `server/runtime/users/usrstorage.js` | Users and roles |
| `server/runtime/alarms/alarmstorage.js` | Alarm state and history |
| `server/runtime/recipes/recipe-storage.js` | Recipe values |
| `server/runtime/apikeys/apiKeysStorage.js` | API keys |
| `server/runtime/scheduler/scheduler-storage.js` | Schedulers |
