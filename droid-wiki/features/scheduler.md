# Scheduler

Active contributors: Umberto Nocelli, Matthew Reed, REVANTH MEDA

The scheduler is a view widget plus a server service that switches tags on and off by calendar. An engineer places a scheduler control on a view, lists the "devices" (each one a tag) it drives, and operators add weekly or monthly time slots; the server runs them with `node-schedule` whether or not a browser is open.

## Purpose

- Turn a boolean tag on at a start time and off at an end time on selected weekdays (timer mode), or on selected days of selected months (month mode).
- Pulse a tag for a fixed number of seconds (event mode), with a live countdown on every open screen.
- Run extra server-side actions when a slot starts or ends: set a value, toggle a value, or run a server script.
- Keep the tag in the scheduled state even if something else writes it ("master control").

The scheduler control is distinct from script scheduling (periodic or calendar runs of a script), which lives in `server/runtime/scripts/index.js` and is covered on [Scripts](scripts.md).

## Directory layout

| Path | What it holds |
|---|---|
| `client/src/app/gauges/controls/html-scheduler/` | The gauge (`html-scheduler.component.ts`, type `svg-ext-own_ctrl-scheduler`), its editor property dialog (`client/src/app/gauges/controls/html-scheduler/scheduler-property/`), the operator UI (`client/src/app/gauges/controls/html-scheduler/scheduler/scheduler.component.ts`, about 2,200 lines) and a confirm dialog |
| `client/src/app/gui-helpers/ngx-scheduler/` | A separate, generic weekly scheduler UI helper |
| `server/api/scheduler/index.js` | REST: `GET`, `POST`, `DELETE /api/scheduler` with permission checks and validation |
| `server/runtime/scheduler/scheduler-service.js` | Job building, tag writes, device actions, master control, project reconciliation |
| `server/runtime/scheduler/scheduler-storage.js` | SQLite store `scheduler.db` in the work directory (protected path) |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `HtmlSchedulerComponent.TypeTag` | `client/src/app/gauges/controls/html-scheduler/html-scheduler.component.ts` | Gauge type id `svg-ext-own_ctrl-scheduler`; the item id doubles as the scheduler id on the server |
| `SchedulerComponent` | `client/src/app/gauges/controls/html-scheduler/scheduler/scheduler.component.ts` | Operator UI: loads, edits, saves and deletes the schedule and listens to scheduler socket events |
| Scheduler data | `server/api/scheduler/index.js` (`validateSchedulerData`) | `{ schedules: { [deviceName]: Event[] }, settings: { devices: [{ name, variableId }], deviceActions, eventMode } }`; each event needs `startTime` and a 7-entry `days` array |
| `activeJobs` | `server/runtime/scheduler/scheduler-service.js` | Map of `node-schedule` jobs keyed by scheduler and event |
| `activeEventModeSchedules` | `server/runtime/scheduler/scheduler-service.js` | Running event-mode pulses with end time, interval and timeout handles |
| `schedulerWriting` | `server/runtime/scheduler/scheduler-service.js` | Tags the scheduler just wrote (cleared after 1 s) so its own writes do not trigger master control |
| `reconcileProjectSchedulers` | `server/runtime/scheduler/scheduler-service.js` | Drops stored schedulers whose gauge is gone and syncs devices and actions from the gauge properties |

## How it works

```mermaid
sequenceDiagram
    participant UI as SchedulerComponent
    participant API as /api/scheduler
    participant ST as scheduler-storage
    participant SVC as scheduler-service
    participant DEV as runtime.devices
    participant IO as socket.io
    UI->>API: POST {id, data}
    API->>API: permission check, validateSchedulerData
    API->>ST: setSchedulerData(id, data)
    API->>SVC: updateScheduler(id, data, oldData)
    SVC->>SVC: build RecurrenceRule start/end jobs
    Note over SVC: at start time
    SVC->>DEV: setTagValue(variableId, 1)
    SVC->>SVC: executeDeviceActions(on)
    SVC->>IO: scheduler:event-active
    Note over SVC: at end time or after duration
    SVC->>DEV: setTagValue(variableId, 0)
    SVC->>IO: scheduler:event-active (active false)
```

1. Startup. `server/runtime/index.js` initialises `scheduler-storage` and then `scheduler-service`. After the project has loaded it calls `schedulerService.loadSchedulers()`, which stops all jobs, reconciles stored schedulers against the scheduler gauges in the project, and builds the jobs.
2. Job building. For each event the service builds a `schedule.RecurrenceRule` with `dayOfWeek` (timer mode) or `month` and `date` (month mode, `event.monthMode`), plus hour and minute from `startTime`. Timer mode adds an end job from `endTime`. Event mode (`event.eventMode`) instead starts a `setTimeout` of `duration` seconds and a 1-second interval that emits `scheduler:remaining-time`.
3. Tag writes go through `writeTagFromEvent`, which calls `runtime.devices.setTagValue` and emits `device-value:changed` so screens update.
4. Device actions. `executeDeviceActions` filters `settings.deviceActions` by device and trigger (`on` or `off`) and handles `onSetValue` (with optional add or remove of the current value), `onToggleValue` (with optional bitmask) and `onRunScript` (via `runtime.scriptsMgr.runScript`). After each action it broadcasts `device-values` to all clients.
5. One-time events. An event with `recurring === false` is deleted by `removeOneTimeEvent` after its last scheduled day of the week, and the service emits `scheduler:updated` so the UI reloads.
6. Master control. The service listens to `tag-value:changed`. If a scheduled tag changes and the value does not match what the active slots say (1 when any slot or pulse is active, else 0), it writes the expected value back.
7. On every new socket connection the service resends the current state of all schedulers (`setAllInitialStates`).
8. Project edits. When a view is saved or deleted (`SetView`, `DelView`), `server/runtime/index.js` calls `reconcileProjectSchedulers()`, which removes orphaned schedulers and resets their tags to 0.

### Permissions

With `secureEnabled`, `server/api/scheduler/index.js` checks the gauge's own permission and each device entry's permission through `runtime.checkPermission`. `GET` hides devices the user may not see. Guests cannot `POST` or `DELETE`. A non-admin `POST` keeps the stored settings (devices and actions) and only accepts schedule changes for devices the user may both see and use. `DELETE` by a non-admin requires access to the gauge and every device. Tests: `server/test/authorization/schedulerAdminSecurity.test.js`, `server/test/runtime/schedulerReconciliation.test.js`, `client/test/scheduler-device-sync.test.cjs`.

## Integration points

- Tags are written only through `runtime.devices.setTagValue`, so the scheduler works with any [device driver](../server/devices/index.md).
- Socket events `scheduler:updated`, `scheduler:event-active`, `scheduler:remaining-time` are defined in `server/runtime/events.js` and mirrored in `client/src/app/_services/hmi.service.ts`; see [Socket.IO events](../api/socket-events.md).
- Client calls go `SchedulerComponent` to `HmiService.getSchedulerData/setSchedulerData/deleteSchedulerData` to `ProjectService` to `client/src/app/_services/rcgi/reswebapi.service.ts`.
- The scheduler gauge is one of the HTML controls described on [Views and widgets](views-and-widgets.md) and [Gauges](../client/gauges.md).

## Entry points for modification

- New action type on slot start or end: add a `case` in `executeDeviceActions` in `server/runtime/scheduler/scheduler-service.js` and the matching option in `client/src/app/gauges/controls/html-scheduler/scheduler-property/scheduler-property.component.ts`.
- New schedule field: extend `validateSchedulerData` in `server/api/scheduler/index.js` and the rule building in `server/runtime/scheduler/scheduler-service.js`. Do not change the table in `server/runtime/scheduler/scheduler-storage.js`: it is a protected path, and it already stores the whole object as JSON.
- Permission behaviour: `getResourcePermission` in `server/api/scheduler/index.js`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/scheduler/scheduler-service.js` | Job engine, master control, device actions, reconciliation |
| `server/runtime/scheduler/scheduler-storage.js` | `schedulers` table in `scheduler.db` (id, JSON data, timestamps) |
| `server/api/scheduler/index.js` | REST endpoints, permission filtering, validation |
| `server/runtime/index.js` | Init, load after project load, reconcile on view save, stop on runtime stop |
| `server/runtime/events.js` | `SCHEDULER_UPDATED`, `SCHEDULER_ACTIVE`, `SCHEDULER_REMAINING` |
| `client/src/app/gauges/controls/html-scheduler/scheduler/scheduler.component.ts` | Operator UI |
| `client/src/app/gauges/controls/html-scheduler/scheduler-property/scheduler-property.component.ts` | Editor settings: devices and actions |
| `client/src/app/_services/hmi.service.ts` | Scheduler socket subjects and REST pass-through |
