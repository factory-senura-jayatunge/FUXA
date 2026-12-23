# Historical data and charts

Active contributors: Umberto Nocelli, REVANTH MEDA, ABykiev

FUXA records tag values over time (DAQ, data acquisition) and shows them in trend charts, bar and pie graphs and history tables placed on views. This page follows a value from the driver into the history store and back out to a chart. The storage engines themselves are covered in [Storage](../server/storage.md).

## Purpose

Each tag has a `daq` block in its device configuration that turns logging on and sets when to save. The server writes those samples into one of several backends, keeps the latest value for restore after a restart, deletes old data according to a retention setting, and answers time-range queries from views, reports and scripts.

## Directory layout

```
client/src/app/_models/device.ts                         # TagDaq: enabled, interval, changed, restored
client/src/app/_models/chart.ts, graph.ts, hmi.ts        # Chart, ChartLine, Graph, DaqQuery, DaqResult
client/src/app/editor/chart-config/                      # editor dialog for chart line sets
client/src/app/editor/graph-config/                      # editor dialog for bar and pie graphs
client/src/app/gauges/controls/html-chart/               # trend chart widget (uPlot)
  chart-uplot/ chart-property/
client/src/app/gauges/controls/html-graph/               # bar and pie widgets (chart.js via ng2-charts)
  graph-bar/ graph-pie/ graph-base/ graph-property/
client/src/app/gauges/controls/html-table/data-table/    # table widget, history mode uses DAQ
client/src/app/gui-helpers/ngx-uplot/                    # uPlot wrapper and state timeline
server/api/daq/index.js                                  # GET /api/daq
server/runtime/storage/daqstorage.js                     # backend selection and query fan-out (protected)
server/runtime/storage/calculator.js                     # aggregation functions for reports and graphs
server/runtime/storage/sqlite/ influxdb/ questdb/ tdengine/
```

## Key abstractions

| Name | File | Description |
|---|---|---|
| `TagDaq` | `client/src/app/_models/device.ts` | Per-tag logging options: `enabled`, `interval` (seconds), `changed` (save on change), `restored` (restore the last value when the device starts). |
| `tagDaqToSave` | `server/runtime/devices/device-utils.js` | Decides whether a polled value is saved: always on change when `changed` is set, otherwise once per `interval`. |
| `addDaqNode` | `server/runtime/storage/daqstorage.js` | Creates or reuses a storage node for a device and returns the save function the driver calls. SQLite gets one node per device; InfluxDB, TDengine and QuestDB share one node. |
| `getNodeValues`, `getNodesValues` | `server/runtime/storage/daqstorage.js` | Read samples for one tag or many; with `options` the values go through `calculator.js` functions and come back as rows for reports. |
| `DaqQuery` | `client/src/app/_models/hmi.ts` | `{ gid, from, to, sids, event, chunked }`; `gid` is the id of the widget that asked. |
| `Chart`, `ChartLine` | `client/src/app/_models/chart.ts` | Named line sets stored in the project (`charts`); a line can be a numeric `trend` or a discrete `state` line. |
| `Graph`, `GraphSource` | `client/src/app/_models/graph.ts` | Bar or pie definitions stored in the project (`graphs`); bar graphs can group by date with integral functions. |
| `ChartUplotComponent` | `client/src/app/gauges/controls/html-chart/chart-uplot/chart-uplot.component.ts` | Trend chart: view types `realtime1`, `history`, `custom`, range buttons, zoom, legend, CSV export. |

## How it works

```mermaid
graph LR
    DRV[Device driver poll] -->|tagDaqToSave| SAVE[addDaq callback]
    SAVE --> DS[daqstorage.js]
    DS --> SQL[(SQLite files in dbDir)]
    DS --> EXT[(InfluxDB / QuestDB / TDengine)]
    CH[Trend chart widget] -->|GET /api/daq in 12 h chunks| API[server/api/daq]
    GR[Bar and pie graphs] -->|GET /api/daq| API
    TB[History table widget] -->|daq-query socket| RT[server/runtime/index.js]
    API --> DS
    RT --> DS
    RT -->|daq-result per chunk| TB
    REP[Reports and scripts] --> DS
```

### Writing history

1. When a device starts and `settings.daqEnabled` is true (default in `server/settings.default.js`), `server/runtime/devices/index.js` calls `runtime.daqStorage.addDaqNode(device.id, getTagProperty)` and binds the returned function to the driver with `bindSaveDaqValue`. It also binds the current-value store so tags with `daq.restored` get their last value back on start.
2. On every poll the driver checks `deviceUtils.tagDaqToSave(tag, timestamp)` and passes the values to save to the bound callback.
3. `daqstorage.js` picks the backend from `settings.daqstore.type` (`SQlite` by default, or `influxDB`, `influxDB18`, `TDengine`, `QuestDB`). If QuestDB is selected but its packages are missing it logs a warning and falls back to SQLite. The backend is chosen in the editor settings dialog (`client/src/app/editor/app-settings/app-settings.component.ts`).
4. The SQLite backend writes `daq-data_<deviceId>_<suffix>.db` files plus a `daq-map_<deviceId>.db` tag map in `settings.dbDir`, starting a new data file every `daqTokenizer` hours (24 by default).
5. `server/runtime/jobs/cleaner.js` calls `daqStorage.checkRetention()`, which deletes SQLite data files older than `settings.daqstore.retention`.

### Reading history

There are two read paths, both limited to 100 tags and a 186-day range, and both return empty arrays (not errors) for tags the user may not read when tag permissions are active (`server/runtime/devices/tag-permission.js`):

- **REST `GET /api/daq?query={sids,from,to}`** in `server/api/daq/index.js`. When `from === to` it returns current values from `runtime.devices.getTagValue`. Otherwise it splits the range into 6-hour chunks and reads them one tag and one chunk at a time to keep SQLite result sets small. The trend chart (`ChartUplotComponent.onDaqQuery`) calls it through `HmiService.getDaqValues` in 12-hour chunks, newest first, and draws each chunk as it arrives. Bar and pie graphs reload through the same call from `client/src/app/gauges/gauges.component.ts`.
- **Socket `daq-query`** handled in `server/runtime/index.js`. The client sends a `DaqQuery`; the server answers with one `daq-result` message per chunk (`{ gid, result, chunk: { index, of } }`, 6-hour chunks when `chunked` is set) or `daq-error`. `GaugesManager` in `client/src/app/gauges/gauges.component.ts` routes each result by `gid` to the matching chart or data table. The history mode of the table widget (`client/src/app/gauges/controls/html-table/data-table/data-table.component.ts`) uses this path.

The realtime chart view does not query history for new points; it appends live values that arrive through the normal tag subscription. The `custom` view type gets its data from a script instead of DAQ.

### Aggregation

`getNodesValues(tagsid, from, to, options)` with `options.functions`, `options.interval` and `options.formats` runs `calculator.getFunctionValues` per tag and merges the results into rows of `[date, value1, value2, ...]`. Reports use this (`server/runtime/jobs/report.js`); see [Reports](reports.md). Server scripts read raw history with the `$getHistoricalTags` system function, which `server/runtime/scripts/index.js` maps to `runtime.devices.getHistoricalTags` in `server/runtime/devices/index.js`; client scripts go through `client/src/app/_services/script.service.ts`.

## Integration points

- **Devices**: drivers call the save callback; see [Device drivers](../server/devices/index.md).
- **Storage**: backend details, file layout and connection settings in [Storage](../server/storage.md) and [Configuration](../reference/configuration.md).
- **Views**: chart, graph and table widgets are gauges; see [Views and widgets](views-and-widgets.md) and [Gauges](../client/gauges.md).
- **Socket and REST contracts**: [Socket.IO events](../api/socket-events.md), [REST endpoints](../api/rest-endpoints.md).

## Entry points for modification

- Chart look and behavior: `client/src/app/gauges/controls/html-chart/chart-uplot/chart-uplot.component.ts` and its property panel `client/src/app/gauges/controls/html-chart/chart-property/chart-property.component.ts`.
- Line set and graph definitions: `client/src/app/editor/chart-config/chart-config.component.ts` and `client/src/app/editor/graph-config/`.
- Query limits or chunking: `server/api/daq/index.js` (REST) and the `DAQ_QUERY` handler in `server/runtime/index.js` (socket).
- Everything under `server/runtime/storage/` is a protected path. New behavior belongs in the API, the runtime handler or the client.
- Tests: `server/test/storage/` on the server, `client/test/chart-states.test.cjs`, `client/test/graph-background.test.cjs` and `client/test/graph-change-detection.test.cjs` on the client.

## Key source files

| File | Role |
|---|---|
| `server/runtime/storage/daqstorage.js` | Backend selection, node registry, multi-tag queries, retention |
| `server/runtime/storage/calculator.js` | Aggregation functions over samples |
| `server/runtime/devices/device-utils.js` | `tagDaqToSave` sampling rule |
| `server/runtime/devices/index.js` | Binds DAQ save and restore functions to each device |
| `server/api/daq/index.js` | `GET /api/daq` |
| `server/runtime/index.js` | `daq-query`, `daq-result`, `daq-error` socket handling |
| `client/src/app/_services/hmi.service.ts` | `queryDaqValues`, `getDaqValues`, `onDaqResult` |
| `client/src/app/gauges/gauges.component.ts` | Wires chart, graph and table widgets to DAQ queries |
| `client/src/app/gauges/controls/html-chart/chart-uplot/chart-uplot.component.ts` | Trend chart |
| `client/src/app/gauges/controls/html-graph/graph-bar/graph-bar.component.ts` | Bar graph |
