# Scripts

Active contributors: Umberto Nocelli, REVANTH MEDA, saeedganjei

Scripts are JavaScript functions written in the editor and stored in the project. A script runs either on the server (mode `SERVER`, the default) or in the operator's browser (mode `CLIENT`). Scripts can be started by a widget event, an alarm action, a timer or a calendar schedule, and they reach tags, devices and alarms through a fixed set of `$` system functions.

## Purpose

Scripts cover logic that a widget binding cannot express: computing a value from several tags, sequencing writes, switching views, sending a mail, or feeding a custom chart. Running them on the server keeps logic close to the devices and lets them run when no browser is open; running them on the client lets them drive the screen directly.

## Directory layout

```
client/src/app/scripts/
  script-list/         # /scripts page
  script-editor/       # code editor, parameters, test run with console (javascript-linter.ts)
  script-mode/         # choose SERVER or CLIENT
  script-permission/   # who may run it
  script-scheduling/   # interval, at start, or calendar schedules
client/src/app/editor/client-script-access/   # which system functions browser code may call on the server
client/src/app/_models/script.ts              # Script, ScriptParam, SystemFunctions, ScriptMode
client/src/app/_services/script.service.ts    # runs CLIENT scripts, forwards SERVER scripts
server/api/scripts/index.js                   # POST /api/runscript, POST /api/runSysFunction
server/runtime/scripts/index.js               # ScriptsManager: load, schedule, run, system functions
server/runtime/scripts/msm.js                 # compiles all scripts into one Node module
```

## Key abstractions

| Name | File | Description |
|---|---|---|
| `Script` | `client/src/app/_models/script.ts` | `id` (prefix `s_`), `name`, `code`, `sync`, `parameters`, `scheduling`, `permission`/`permissionRoles`, `mode`. |
| `ScriptParam`, `ScriptParamType` | `client/src/app/_models/script.ts` | Named parameters of type `tagid`, `value` or `chart`. |
| `SystemFunctions` | `client/src/app/_models/script.ts` | Catalog of `$` functions shown in the editor, filtered by mode. |
| `ScriptsManager` | `server/runtime/scripts/index.js` | INIT, LOAD, IDLE loop on a 1 s timer. Loads scripts from the project, runs interval and start-up scripts, registers calendar jobs with `node-schedule`. |
| `MyScriptsModule` | `server/runtime/scripts/msm.js` | Wraps each script in a function `name(params)` (async unless `sync`), validates it, then compiles all of them into one in-memory module with `Module._compile`. System functions are installed as globals. |
| `ScriptSchedule` | `server/runtime/scripts/index.js` | Scheduling modes `interval`, `start` (once after a delay) and `scheduling` (weekly rules or a fixed date). |
| `ScriptService` | `client/src/app/_services/script.service.ts` | Sends SERVER scripts to `/api/runscript`; evaluates CLIENT scripts with `eval` after rewriting `$` calls to its own methods. |

## How it works

```mermaid
sequenceDiagram
    participant W as Widget event / editor test
    participant CS as script.service.ts
    participant API as server/api/scripts
    participant SM as ScriptsManager
    participant MSM as msm.js module
    participant RT as runtime.devices / alarmsMgr
    participant IO as socket.io
    W->>CS: runScript(script)
    alt mode CLIENT
        CS->>CS: rewrite $ calls, eval in browser
    else mode SERVER
        CS->>API: POST /api/runscript {script}
        API->>SM: isAuthorised, then runScript inside tagPermission.runAsUser
        SM->>MSM: scriptsModule[name](...params)
        MSM->>RT: $getTag / $setTag / $getAlarms ...
        MSM-->>IO: console.log -> script-console (test runs)
        MSM-->>IO: $setView -> script-command
        API-->>CS: return value
    end
```

### Loading and scheduling (server)

1. Saving a script in the editor sends `ProjectDataCmdType.SetScript` (or `DelScript`); `server/runtime/index.js` calls `scriptsMgr.updateScript` or `removeScript`, which puts the manager back into LOAD.
2. In LOAD, `_loadProperty` reads `runtime.project.getScripts()`, compiles them through `scriptModule.loadScripts`, and sorts scheduled ones: scripts with `scheduling.interval` and mode not `CLIENT` go into a map checked every second; scripts in `scheduling` mode get one `node-schedule` job per rule.
3. Scheduled runs call `runScriptWithoutParameter`. A failure is logged once per script until it succeeds again.

CLIENT scripts with an interval are run by the browser instead: `client/src/app/home/home.component.ts` starts timers for them when the home screen loads.

### Running a SERVER script

`POST /api/runscript` requires a script `id` (or `test: true`, which needs an admin when security is on). `scriptsMgr.isAuthorised` checks the script's `permission` bitmask or, with `settings.userRole`, its `permissionRoles.enabled`. The call runs inside `tagPermission.runAsUser`, so `$getTag` and `$setTag` respect the caller's tag rights, and denied tags are reported in a response header. Parameters are passed positionally from `script.parameters[].value`.

A test run from the script editor compiles a temporary copy of all scripts with a console shim: `console.log` inside the script emits `script-console` on the runtime event bus, which `server/runtime/index.js` forwards to clients, and `client/src/app/scripts/script-editor/script-editor.component.ts` shows it.

### System functions

Server scripts get these globals from `_getSystemFunctions` in `server/runtime/scripts/index.js`: `$getTag`, `$setTag`, `$getTagId`, `$setView`, `$enableDevice`, `$getDevice`, `$getTagDaqSettings`, `$setTagDaqSettings`, `$getDeviceProperty`, `$setDeviceProperty`, `$getHistoricalTags`, `$sendMessage` (mail through the notificator), `$getAlarms`, `$getAlarmsHistory`, `$ackAlarm`. `$setView` sends a `script-command` socket message with `SETVIEW`; `HmiService.onScriptCommand` turns it (and `OPENCARD`) into navigation on every connected client.

Browser code can call a server system function directly through `POST /api/runSysFunction`. Admins may call any of them; other users only the ones listed in the project's client access settings (`client/src/app/editor/client-script-access/client-script-access.component.ts`). The same list controls which functions `ScriptService.loadScriptApi` exposes on `window.fuxaScriptAPI`.

### Running a CLIENT script

`ScriptService.runScript` first checks `authService.checkPermission(script)`. It then declares each parameter as a `let`, rewrites calls such as `$getTag(` to `await this.$getTagForScript(...)` and `$setView(` to `this.$setView(`, wraps the code in a function and runs it with `eval`. Client-only functions include `$openCard`, `$invokeObject`, `$getObject`, `$setAdapterToDevice` and `$runServerScript`.

## Integration points

- **Widgets**: views run scripts from gauge events in `client/src/app/fuxa-view/fuxa-view.component.ts`, from table row actions in `client/src/app/gauges/controls/html-table/data-table/data-table.component.ts`, and the `custom` chart type gets its data from a script. See [Views and widgets](views-and-widgets.md).
- **Alarms**: `runScript` alarm actions call `runtime.scriptsMgr.runScript`; see [Alarms and notifications](alarms-and-notifications.md).
- **Devices and history**: `$getTag`, `$setTag` and `$getHistoricalTags` go through `runtime.devices`; see [Device drivers](../server/devices/index.md) and [Historical data and charts](historical-data.md).
- **Scheduler**: the separate scheduler widget and service are described in [Scheduler](scheduler.md).
- **Permissions**: [Users and permissions](users-and-permissions.md) and [Security](../security.md). Server scripts run as Node code with full process access, so only trusted users should be able to edit them.

## Entry points for modification

- New server system function: add it to `_getSystemFunctions` in `server/runtime/scripts/index.js` and to `SystemFunctions.allFunctions` in `client/src/app/_models/script.ts` so the editor lists it.
- New client system function: add a `$` method to `client/src/app/_services/script.service.ts` and a rewrite rule in `addSysFunctions`.
- Run authorization: `isAuthorised` in `server/runtime/scripts/index.js` and `isSysFunctionAuthorised` in `server/api/scripts/index.js`.
- Tests: `client/test/script-authorization.test.cjs`, `client/test/script-test-console.test.cjs`, `client/test/home-scheduled-scripts.test.cjs`, `server/test/authorization/runscriptSecurity.test.js` and `server/test/authorization/scriptRoles.test.js`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/scripts/index.js` | Script manager, scheduling, authorization, system functions |
| `server/runtime/scripts/msm.js` | Compiles project scripts into a Node module |
| `server/api/scripts/index.js` | `/api/runscript` and `/api/runSysFunction` |
| `server/runtime/index.js` | Forwards `script-console` and `script-command` to clients |
| `client/src/app/_services/script.service.ts` | Client runner and `$` function implementations |
| `client/src/app/_models/script.ts` | Script model and system function catalog |
| `client/src/app/scripts/script-editor/script-editor.component.ts` | Editor and test console |
| `client/src/app/_services/hmi.service.ts` | `onScriptConsole`, `onScriptCommand` |
