# Alarms and notifications

Active contributors: Umberto Nocelli, REVANTH MEDA, Kiruthick-Roxx

FUXA watches tag values on the server, raises alarms when a value stays inside a configured range, keeps a history of every alarm, and sends email or webhook notifications when alarms of a given priority become active. Alarm "actions" reuse the same machinery to pop up views, show toasts, write tags or run scripts.

## Purpose

An engineer defines alarms in the editor, one alarm per tag with up to four priority levels (`highhigh`, `high`, `low`, `info`) plus a list of actions. The server checks them once a second, stores the current state and a chronicle in SQLite, and pushes a summary to every connected client. Operators see the counters in the header of the home screen, open the alarm page to acknowledge, and browse the history. Notifications subscribe to alarm priorities and to login and logout events.

For how the alarm panel and header look to an operator, see [Operator screens](operator-screens.md).

## Directory layout

```
client/src/app/alarms/
  alarm-list/          # editor list of configured alarms (route /messages), with import dialog
  alarm-property/      # dialog to edit one alarm: tag, levels, ack mode, actions
  alarm-view/          # runtime alarm table: current and history, ack (route /alarms)
client/src/app/notifications/
  notification-list/      # route /notifications
  notification-property/  # dialog: receiver, type, subscriptions, delay, interval
client/src/app/gauges/controls/html-table/table-alarms/   # alarm table as a view widget
client/src/app/_models/alarm.ts, notification.ts
server/api/alarms/index.js            # /api/alarms, /api/alarmsHistory, /api/alarmack, /api/alarmsClear
server/runtime/alarms/index.js        # AlarmsManager and Alarm state machine
server/runtime/alarms/alarmstorage.js # alarms.db: current alarms and chronicle (protected)
server/runtime/notificator/index.js   # NotificatorManager: mail and webhook sending
server/runtime/notificator/notifystorage.js
```

## Key abstractions

| Name | File | Description |
|---|---|---|
| `Alarm` (client model) | `client/src/app/_models/alarm.ts` | Project definition: `name`, `property.variableId` (the tag), `highhigh`/`high`/`low`/`info` sub-properties and `actions`. |
| `AlarmSubProperty` | `client/src/app/_models/alarm.ts` | One level: `enabled`, `min`, `max`, `timedelay`, `checkdelay`, `ackmode`, `text`, `group`. |
| `AlarmsManager` | `server/runtime/alarms/index.js` | Runs the INIT, LOAD, IDLE loop every `ALARMS_CHECK_STATUS_INTERVAL` (1000 ms), loads definitions from the project, checks values, writes changes. |
| `Alarm` (runtime) | `server/runtime/alarms/index.js` | One level of one alarm; id is `name^~^type`. `check()` moves it between the statuses below. |
| `AlarmStatusEnum` | `server/runtime/alarms/index.js` | `''` (void), `N` (active), `NF` (inactive, not acked), `NA` (active and acked). |
| `AlarmAckModeEnum` | `server/runtime/alarms/index.js` | `float` (no ack needed), `ackactive`, `ackpassive`. |
| `ActionsTypes` | `server/runtime/alarms/index.js` | `popup`, `setView`, `setValue`, `toastMessage`, `runScript` (and an unused `sendMsg`). |
| `NotificatorManager` | `server/runtime/notificator/index.js` | Same INIT, LOAD, IDLE pattern; sends mail through nodemailer with `settings.smtp`, or calls a URL when the receiver is not an email address. |
| `Notification` | `client/src/app/_models/notification.ts` | `receiver`, `delay`, `interval`, `subscriptions` (by alarm priority), type `alarms`, `trigger` or `access`. |

## How it works

```mermaid
graph LR
    DEV[runtime.devices tag values] --> AM[AlarmsManager check loop]
    PRJ[Project alarms definition] --> AM
    AM --> DB[(alarms.db current + chronicle)]
    AM -->|setValue / runScript actions| DEV
    AM -->|runScript| SM[scriptsMgr]
    AM -->|alarms-status:changed| EV[runtime events]
    EV --> RT[server/runtime/index.js]
    RT -->|alarms-status socket| HMI[hmi.service.ts]
    HMI --> HOME[home.component.ts header and actions]
    EV --> NM[NotificatorManager]
    NM -->|SMTP or HTTP GET| OUT[Mail or webhook]
    UI[alarm-view.component.ts] -->|REST /api/alarms...| API[server/api/alarms]
    API --> AM
```

### Evaluation loop

1. `AlarmsManager.start()` starts a 1 s timer. In INIT it opens the alarm database (`alarmstorage.init`). In LOAD it reads alarm definitions with `runtime.project.getAlarms()`, builds one runtime `Alarm` per enabled level (a level needs `enabled`, `checkdelay > 0` and a valid min/max range), groups them by tag, then restores saved status from the `alarms` table.
2. In IDLE, `_checkAlarms` reads each tag with `devices.getDeviceValue`, applies an optional `bitmask`, and calls `Alarm.check(time, ts, value)`. A level only checks again after `checkdelay` seconds. A value inside `[min, max]` for at least `timedelay` seconds turns the alarm on (`N`). Leaving the range moves it to `NF`, or removes it at once when the ack mode is `float` or it was already acknowledged. Acknowledging while active moves it to `NA`.
3. Changed alarms are written with `alarmstorage.setAlarms`, which updates the current `alarms` table and appends to the `chronicle` table (columns include `text`, `grp`, `ontime`, `offtime`, `acktime`, `userack`, `value`).
4. Action levels run their side effect when they turn on: `setValue` writes a tag through `devices.setDeviceValue`, `runScript` calls `runtime.scriptsMgr.runScript`. `popup`, `setView` and `toastMessage` are sent to clients in the status summary and handled in `client/src/app/home/home.component.ts`.
5. The manager emits `alarms-status:changed` on the runtime event bus. `server/runtime/index.js` answers by calling `getAlarmsStatus(permission)` for every socket and emitting `alarms-status` with counters `{ highhigh, high, low, info, actions }`, filtered by each user's permission on the alarm's tag property.

### Acknowledge, history and clear

- `GET /api/alarms` returns current alarms (`getAlarmsValues`, filterable by priority, text, group and tag ids).
- `GET /api/alarmsHistory` reads the chronicle for a time range (`getAlarmsHistory`).
- `POST /api/alarmack` acknowledges one alarm by name, or all when the name is null (`setAlarmAck`), recording the user.
- `POST /api/alarmsClear` (admin) clears current alarms or all, then resets the manager.
- History retention follows `settings.alarms.retention`; `server/runtime/jobs/cleaner.js` calls `alarmsMgr.checkRetention()` periodically.

### Notifications

`NotificatorManager` loads notifications from `runtime.project.getNotifications()` and groups them by subscription key. It runs on its own timer and also on every `alarms-status:changed`. For each priority it counts active alarms; when a priority becomes active, or its count grows, each subscribed notification is sent after its `delay`, and repeated every `interval` while still active. The body is `alarmsMgr.getAlarmsString(type)`. If `receiver` is a valid email the message goes through `sendMail` (SMTP from `settings.smtp`); otherwise `receiver` is treated as a URL, `${content}` is replaced with the text and the URL is called through axios. Notifications of type `access` fire on the `access:login` and `access:logout` events.

## Integration points

- **Devices**: tag values in, tag writes out; see [Device drivers](../server/devices/index.md).
- **Scripts**: `runScript` actions, and the script API (`server/runtime/scripts/index.js`) exposes `$getAlarms`, `$getAlarmsHistory` and `$ackAlarm` to server scripts. See [Scripts](scripts.md).
- **Project**: definitions are saved with `ProjectDataCmdType.SetAlarm`/`DelAlarm` and `SetNotification`/`DelNotification` in `server/runtime/project/index.js`; changing them resets the managers. See [Project store](../server/project.md).
- **Views**: the alarm table widget in `client/src/app/gauges/controls/html-table/table-alarms/`; see [Views and widgets](views-and-widgets.md).
- **Permissions**: see [Users and permissions](users-and-permissions.md).
- **Jobs**: retention cleanup in [Jobs](../server/jobs.md).

## Entry points for modification

- New alarm level fields or editor options: `client/src/app/_models/alarm.ts` and `client/src/app/alarms/alarm-property/alarm-property.component.ts`, then read them in `Alarm.check` in `server/runtime/alarms/index.js`.
- New action type: add it to `AlarmActionsType` in the client model, `ActionsTypes` and `_checkActions` (server-side effects) or `getAlarmsStatus` plus `client/src/app/home/home.component.ts` (client-side effects).
- New notification channel: `server/runtime/notificator/index.js` (`_checkNotifications`, `sendMail`, `postMessage`).
- `server/runtime/alarms/alarmstorage.js` is a protected path; change behavior in the manager, not the store.
- Tests: `server/test/alarms/` and `server/test/notificator/`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/alarms/index.js` | Alarm manager, state machine, actions, status summary |
| `server/runtime/alarms/alarmstorage.js` | `alarms` and `chronicle` tables (protected) |
| `server/runtime/notificator/index.js` | Notification manager, SMTP and webhook sending |
| `server/api/alarms/index.js` | REST endpoints for current alarms, history, ack, clear |
| `server/runtime/index.js` | Creates the managers, relays `alarms-status` over socket.io |
| `client/src/app/alarms/alarm-view/alarm-view.component.ts` | Runtime alarm and history table |
| `client/src/app/alarms/alarm-property/alarm-property.component.ts` | Alarm editor dialog |
| `client/src/app/notifications/notification-property/notification-property.component.ts` | Notification editor dialog |
| `client/src/app/_services/hmi.service.ts` | `alarms-status` socket listener, ack and history calls |
| `client/src/app/home/home.component.ts` | Alarm counters and popup, set-view and toast actions |
