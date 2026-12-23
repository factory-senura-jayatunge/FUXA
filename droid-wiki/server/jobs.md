# Jobs

Active contributors: Umberto Nocelli, REVANTH MEDA, Matthew Reed

The jobs manager is a small server state machine that runs periodic background work: building scheduled [reports](../features/reports.md) and a nightly cleaner that applies retention to tag history, alarm history and log files. This page also covers the reports REST router, the one part of the server written in TypeScript.

## Purpose

- Run report jobs once a day in a fixed early-morning window, or on demand from the client.
- Run the cleaner once a day to delete old DAQ data, old alarm history and old log files.
- Keep a failing job from blocking the others and from overlapping with the next check.

## Directory layout

| Path | What it holds |
|---|---|
| `server/runtime/jobs/index.js` | `JobsManager`: state machine, job list, forced runs |
| `server/runtime/jobs/report.js` | Report job: PDF via `pdfmake`, date ranges, mail |
| `server/runtime/jobs/cleaner.js` | Cleaner job: retention for DAQ, alarms and logs |
| `server/runtime/jobs/helper/image-generator.js` | Line chart to PNG with `chartjs-node-canvas` |
| `server/runtime/jobs/fonts/` | Roboto TTF files (with `LICENSE.txt`) used by `pdfmake` |
| `server/api/reports/reports.service.ts` | Reports REST router (TypeScript source) |
| `server/dist/reports.service.js` | Compiled router, committed and loaded by `server/api/index.js` |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `JobsManager` | `server/runtime/jobs/index.js` | Created by `jobs.create(runtime)`; `start`, `stop`, `reset`, `forceReport` |
| `JobsStatusEnum` | `server/runtime/jobs/index.js` | `INIT`, `LOAD`, `IDLE` |
| `Job` / `JobType` | `server/runtime/jobs/index.js` | Wrapper `{ job, type, force }`; types `Report = 1`, `Cleaner = 2` |
| `Report` | `server/runtime/jobs/report.js` | `execute(time, force)`, `getProperty()`; exports `ReportSchedulingType` (`none`, `day`, `week`, `month`) |
| `Cleaner` | `server/runtime/jobs/cleaner.js` | `execute(time, force)` calls `daqStorage.checkRetention`, `alarmsMgr.checkRetention` and `cleanupLogs` |
| `ReportsApiService` | `server/api/reports/reports.service.ts` | Express sub-app with `/api/reportsQuery`, `/api/reportBuild`, `/api/reportRemoveFile` |

## How it works

```mermaid
stateDiagram-v2
    [*] --> INIT: start() every 5 s tick
    INIT --> LOAD: _init()
    LOAD --> IDLE: _loadJobs() (cleaner + scheduled reports)
    IDLE --> IDLE: _checkJobs() when forced or 30 min passed
    IDLE --> LOAD: reset() on SetReport or DelReport
```

1. `server/runtime/index.js` creates the manager at init (`jobs.create(runtime)`), calls `start()` when the runtime starts, `stop()` when it stops, and `reset()` when the project command is `SetReport` or `DelReport`.
2. `start()` sets a 5-second interval that calls `_checkStatus`. A `working` flag skips a tick while the previous step is still running and logs `jobs working (check) overload!`.
3. `LOAD` builds the list: one `Cleaner`, plus one `Report` per project report whose `scheduling` is not `none`. A `loadRevision` counter discards a load that started before a newer `reset()` (covered by `server/test/jobs/jobsReportReload.test.js`).
4. `IDLE` runs `_checkJobs` when `forceCheck` is set or 30 minutes (`JOBS_CHECK_STATUS_INTERVAL`) have passed. Each job decides for itself whether to run:
   - `Report._isToExecute`: hour is 2 or 3, not yet run today, and the day matches (`day` every day, `week` on Monday, `month` on the 1st).
   - `Cleaner._isToExecute`: hour is 1 or 2 and not yet run today.
5. If one job rejects, `_checkJobs` waits for the rest with `Promise.allSettled` before it rejects, so the next batch cannot overlap (`server/test/jobs/jobsCheckDrain.test.js`).
6. `forceReport(report)` flags the matching report job and sets `forceCheck`, so it runs on the next tick regardless of time.

### Report job

`_createPdfBinary` builds the document definition from the report's `docproperty` and items, adds a small header and a page-number footer, and writes `<name>_<YYYY-MM-DD_HH-MM-SS>.pdf` (`utils.getDate`) into `settings.reportsDir`. Table items read `runtime.daqStorage.getNodesValues` with interval, functions and tag formats; alarm items read `runtime.alarmsMgr.getAlarmsHistory`; chart items render through `server/runtime/jobs/helper/image-generator.js`. A failed table or alarm query becomes an `ERROR` cell rather than a failed report. When `receiver` is set, the PDF is mailed with `runtime.notificatorMgr.sendMailMessage`. Date ranges are calendar-aligned: the previous day, the previous Monday-to-Sunday week, or the previous month, each ending at 23:59:59.999 (`server/test/runtime/reportDateRangeEnd.test.js`).

### Cleaner job

The cleaner calls the retention checks of the DAQ storage and the alarm manager, then deletes files in `settings.logDir` older than `settings.logs.retention` (skipped when retention is `none`).

### Reports router and TypeScript build

`server/api/reports/reports.service.ts` is compiled by `npx tsc` in `server/` (`server/tsconfig.json`, `outDir: ./dist`) to `server/dist/reports.service.js`, and `server/api/index.js` requires the compiled file. Its `require('../api/jwt-helper')` and `require('../api/path-helper')` paths are written relative to `server/dist/`, not to the source folder. After editing the `.ts` file, rebuild and commit the updated `server/dist/reports.service.js`, or the server keeps running the old code.

## Integration points

- Data sources: [Storage](storage.md) (`daqStorage`) and the alarm manager ([Alarms and notifications](../features/alarms-and-notifications.md)).
- Mail: notificator SMTP settings ([Configuration](../reference/configuration.md)).
- Project data: `runtime.project.getReports()` ([Project store](project.md)).
- Lifecycle: [Runtime core](runtime-core.md).
- Endpoints are listed on [REST endpoints](../api/rest-endpoints.md).

## Entry points for modification

- New periodic job: write a module with `execute(time, force)` and `getProperty()`, add a `JobType`, and push it in `_loadJobs` in `server/runtime/jobs/index.js`.
- Run windows: `inTimeToExecute` in `server/runtime/jobs/report.js` and `timeRange` in `server/runtime/jobs/cleaner.js`.
- Check frequency: `JOBS_CHECK_STATUS_INTERVAL` in `server/runtime/jobs/index.js`.

Two oddities to know: the comment in `start()` says 20 seconds but the interval is 5,000 ms, and `Cleaner.create(property, runtime)` passes its first argument to a constructor that names it `_runtime`; it works because `_loadJobs` calls `Cleaner.create(runtime)`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/jobs/index.js` | Jobs manager |
| `server/runtime/jobs/report.js` | Report builder |
| `server/runtime/jobs/cleaner.js` | Retention cleaner |
| `server/runtime/jobs/helper/image-generator.js` | Chart image |
| `server/api/reports/reports.service.ts` | Reports router source |
| `server/dist/reports.service.js` | Compiled router |
| `server/tsconfig.json` | TypeScript build settings |
| `server/test/jobs/jobsCheckDrain.test.js` | Batch drain on failure |
| `server/test/jobs/jobsReportReload.test.js` | Reload during report edits |
| `server/test/runtime/reportMailCompletion.test.js` | Mail after build |
