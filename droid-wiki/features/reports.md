# Reports

Active contributors: Umberto Nocelli, REVANTH MEDA, ABykiev

Reports are PDF documents that the server builds on a daily, weekly or monthly schedule from tag history and alarm history, stores in a reports folder, and can email. Engineers define them in the editor; operators list and download the files, either from the reports page or from a reports table on a view.

## Purpose

- Define a report as a list of items: free text, a table of tag values aggregated per interval, an alarm history table, or a line chart.
- Build it automatically (once a day, Mondays, or the 1st of the month) or on demand.
- Save the PDF as `<report name>_<YYYY-MM-DD_HH-MM-SS>.pdf` in `settings.reportsDir` and optionally email it to `receiver`.

The server-side engine is described in more depth on [Jobs](../server/jobs.md).

## Directory layout

| Path | What it holds |
|---|---|
| `client/src/app/reports/report-list/` | Editor list of report definitions, with build, download and delete of generated files |
| `client/src/app/reports/report-editor/` | Report editor dialog and one sub-component per item type (text, table, alarms, chart) in `client/src/app/reports/report-editor/report-item-*` folders |
| `client/src/app/gauges/controls/html-table/table-reports/` | Settings dialog for a table widget of type reports (column choice and name and count filter) |
| `client/src/app/_models/report.ts` | `Report`, item types, ranges, intervals, functions |
| `client/src/app/_services/reports.service.ts` | Client service over the resource backend |
| `server/api/reports/reports.service.ts` | TypeScript source of the reports router, compiled to `server/dist/reports.service.js` |
| `server/runtime/jobs/report.js` | PDF building with `pdfmake` |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `Report` | `client/src/app/_models/report.ts` | `id`, `name`, `receiver`, `scheduling`, `docproperty` (page size, orientation, margins), `content.items` |
| `ReportItemType` | `client/src/app/_models/report.ts` | `text`, `table`, `alarms`, `chart` |
| `ReportDateRangeType` / `ReportIntervalType` / `ReportFunctionType` | `client/src/app/_models/report.ts` | Range (previous day, week, month), table interval (5 min to 1 day), aggregate (min, max, average, sum) |
| `ReportsApiService` | `server/api/reports/reports.service.ts` | Routes `/api/reportsQuery`, `/api/reportBuild`, `/api/reportRemoveFile` |
| `Report` (server) | `server/runtime/jobs/report.js` | `execute(time, force)` builds and mails the PDF |

## How it works

```mermaid
graph LR
    ED[report-editor] -->|ProjectService.setReport| PRJ[project store]
    PRJ -->|SetReport / DelReport| JM[jobsMgr.reset]
    JM --> RJ[jobs/report.js]
    RJ -->|getNodesValues| DAQ[daqStorage]
    RJ -->|getAlarmsHistory| ALM[alarmsMgr]
    RJ -->|pdfmake| PDF[_reports/*.pdf]
    RJ -->|sendMailMessage| MAIL[notificatorMgr]
    LIST[report-list / data-table] -->|/api/reportsdir, /api/reportsQuery| PDF
    LIST -->|/api/download?cmd=reportDownload| PDF
```

1. Editing. The editor saves a report through `ProjectService.setReport`, which sends `ProjectDataCmdType.SetReport` to the server. `server/runtime/index.js` reacts to `SetReport` and `DelReport` with `jobsMgr.reset()`, which reloads the job list.
2. Scheduling. Reports with `scheduling` other than `none` become jobs. They run when the hour is 2 or 3 and the report has not already run that day: every day, on Mondays (`week`), or on the 1st (`month`).
3. Building. `server/runtime/jobs/report.js` maps each item to `pdfmake` content. Tables call `runtime.daqStorage.getNodesValues` with the interval and functions. Alarm tables call `runtime.alarmsMgr.getAlarmsHistory` and filter by priority and alarm name. Charts render a PNG through `server/runtime/jobs/helper/image-generator.js` (`chartjs-node-canvas`). Ranges cover the previous full day, week or month relative to the run time.
4. Delivery. The file is written to `settings.reportsDir` (`_reports` next to the server, set in `server/main.js`). If `receiver` is set, the job emails it through `runtime.notificatorMgr.sendMailMessage`.
5. On-demand build. The list's build button posts the report to `/api/reportBuild`, which marks the job as forced (`jobsMgr.forceReport`).
6. Listing and download. The report list shows files from `GET /api/reportsdir` (in `server/api/diagnose/index.js`). The view table widget uses `GET /api/reportsQuery` with a name and count filter. Downloads use `GET /api/download?cmd=reportDownload` (in `server/api/command/index.js`); removal uses `POST /api/reportRemoveFile`. Both download and removal resolve the file name with `resolveWithin` from `server/api/path-helper.js` so it cannot escape the folder.

`reportBuild`, `reportRemoveFile`, `reportsdir` and `download` require an admin group; `reportsQuery` only requires the normal auth middleware.

## Integration points

- Data comes from [Historical data and charts](historical-data.md) storage and [Alarms and notifications](alarms-and-notifications.md).
- Mail uses the SMTP settings of the notificator; see [Configuration](../reference/configuration.md).
- Report definitions live in the project (`reports` table of `server/runtime/project/prjstorage.js`); see [Project store](../server/project.md).

## Entry points for modification

- New item type: add it to `ReportItemType` in `client/src/app/_models/report.ts`, a sub-component under `client/src/app/reports/report-editor/`, and a branch in `_getPdfContent` in `server/runtime/jobs/report.js`.
- New schedule or run window: `_isToExecute` and `inTimeToExecute` in `server/runtime/jobs/report.js`.
- REST changes: edit `server/api/reports/reports.service.ts` and rebuild with `npx tsc` in `server/`; the server loads `server/dist/reports.service.js`, which is committed.

## Key source files

| File | Role |
|---|---|
| `server/runtime/jobs/report.js` | PDF content, ranges, mail |
| `server/runtime/jobs/helper/image-generator.js` | Chart PNG via `chartjs-node-canvas` |
| `server/api/reports/reports.service.ts` | Reports router source |
| `server/dist/reports.service.js` | Compiled router loaded by `server/api/index.js` |
| `server/api/command/index.js` | `/api/download` for report files |
| `server/api/diagnose/index.js` | `/api/reportsdir` |
| `client/src/app/reports/report-list/report-list.component.ts` | List, build, download, delete |
| `client/src/app/reports/report-editor/report-editor.component.ts` | Report editor |
| `client/src/app/_models/report.ts` | Client data model |
| `client/src/app/_services/rcgi/reswebapi.service.ts` | HTTP calls for reports |
