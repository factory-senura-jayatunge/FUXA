# Patterns and conventions

How code in this repository is usually written, taken from the existing server and client sources. Follow these when adding code so a change reads like its neighbours. For the module map, see [Architecture](../overview/architecture.md).

## Style basics

From `CONTRIBUTING.md`: indent with 4 spaces, no tabs; opening brace on the same line as `if`, `for` or `function`; closing brace on its own line. Server code is CommonJS JavaScript (`require`, `module.exports`); the only server TypeScript file is `server/api/reports/reports.service.ts`, compiled by `tsc` into `server/dist`. Client code is Angular 18 TypeScript.

## Protected paths come first

Before choosing where code goes, check `.github/protected-paths.txt`. Drivers (`server/runtime/devices/**`), historian storage (`server/runtime/storage/**`) and the six SQLite store files are not edited. New behavior calls them through the runtime object instead: `runtime.devices` for tag reads and writes, `runtime.recipeService` for recipe download and upload, `runtime.alarmsMgr` for alarms, `runtime.daqStorage` for history. See [How to contribute](index.md#protected-paths).

## Server: runtime modules

There are two shapes of runtime module.

**Service modules with `init`.** Plain modules that keep state in module-level variables and export functions. `init` receives the settings, the logger and often the runtime, and returns a Promise:

| Module | Signature |
|---|---|
| `server/runtime/users/index.js` | `init(_settings, log)` |
| `server/runtime/apikeys/index.js` | `init(_settings, log)` |
| `server/runtime/plugins/index.js` | `init(_settings, log)` |
| `server/runtime/project/index.js` | `init(_settings, log, _runtime)` |
| `server/runtime/recipes/recipe-service.js` | `init(_settings, _log, _runtime)` |
| `server/runtime/scheduler/scheduler-service.js` | `init(settings, _logger, _runtime)` |

**Managers with `create`.** Modules that export `create(runtime)` returning a new instance of a constructor function. The constructor pulls what it needs off the runtime (`runtime.devices`, `runtime.events`, `runtime.settings`, `runtime.logger`) and defines `this.start` and `this.stop`, both returning Promises:

```js
function AlarmsManager(_runtime) {
    var runtime = _runtime;
    var devices = runtime.devices;
    var events = runtime.events;
    var logger = runtime.logger;
    this.start = function () { return new Promise(function (resolve, reject) { /* ... */ }); }
    this.stop = function () { /* ... */ }
}
module.exports = {
    create: function (runtime) {
        return new AlarmsManager(runtime);
    }
}
```

`server/runtime/alarms/index.js`, `server/runtime/notificator/index.js`, `server/runtime/scripts/index.js` and `server/runtime/jobs/index.js` follow it. `server/runtime/index.js` calls `init` on the services and `create` on the managers in its own `init`, then `start()` on each manager in `start()` and `stop()` in `stop()`.

**The runtime object.** `server/runtime/index.js` exports `runtime` with getters (`io`, `logger`, `settings`, `devices`, `daqStorage`, `recipeService`, `alarmsMgr`, `scriptsMgr`, `jobsMgr`, `apiKeys`, ...) plus `events`, `checkPermission` and `scriptSendCommand`. Pass this object around rather than requiring sibling modules, so tests can hand in a stub. Details on [Runtime core](../server/runtime-core.md).

## Server: Promises and async

`server/runtime/index.js` replaces the global `Promise` with bluebird (`var Promise = require('bluebird')`); it is the only file under `server/runtime/` and `server/api/` that does. Elsewhere code uses native Promises: older modules wrap work in `new Promise(function (resolve, reject) { ... })` with `.then()/.catch()` chains, newer code (for example `downloadRecipe` and `uploadRecipe` in `server/runtime/recipes/recipe-service.js`) uses `async`/`await`. Both are fine; match the file you are in. Start-up code catches and logs every init rejection instead of crashing, for example `.catch(err => { logger.error('runtime.failed-to-init recipes: ' + err); })`.

## Server: events

There are two event channels.

- **Internal bus.** `server/runtime/events.js` exports `create()`, which returns a Node `EventEmitter`; the runtime keeps one in `runtime.events`. Names are `<subject>:<change>` in kebab-case: `device-value:changed`, `device-status:changed`, `alarms-status:changed`, `project-device:change`, `tag-change:subscription`, `tag-value:changed`. Start-up readiness uses `init-<module>-ok` (`init-users-ok`, `init-project-ok`, `init-plugins-ok`, and `init-runtime-ok` towards `server/main.js`).
- **Socket.io events.** `IoEventTypes` in `server/runtime/events.js` lists every event name sent to or from the browser. Most are kebab-case (`device-values`, `daq-query`, `alarms-status`); newer feature groups use a `feature:action` prefix (`scheduler:updated`, `recipe:download-progress`, `recipe:cancel-confirmed`). The client keeps a matching `IoEventTypes` enum in `client/src/app/_services/hmi.service.ts`; add a new name to both. See [Socket.IO events](../api/socket-events.md).

## Server: REST routers

Each domain has `server/api/<domain>/index.js` that exports `init` and `app`:

```js
module.exports = {
    init: function (_runtime, _secureFnc, _checkGroupsFnc) {
        runtime = _runtime;
        secureFnc = _secureFnc;
        checkGroupsFnc = _checkGroupsFnc;
    },
    app: function () {
        var recipesApp = express();
        recipesApp.get("/api/recipes/types/:id?", secureFnc, function (req, res) { /* ... */ });
        return recipesApp;
    }
}
```

(`server/api/recipes/index.js`). `server/api/index.js` creates `authMiddleware = verifyApiOrToken(runtime)` from `server/api/apikeys/verify-api-or-token.js` and passes it with `verifyGroups` to every router, then mounts the router's sub-app. Conventions inside handlers:

- Routes spell out the full `/api/...` path; sub-apps are mounted at the root.
- `secureFnc` (the auth middleware) goes on every route that needs a user. It accepts an `x-api-key` header or a JWT in `x-access-token`; an invalid token becomes user `guest`.
- `checkGroupsFnc(req)` returns the caller's groups or permission; handlers compare it with `authJwt.haveAdminPermission(...)` or the feature's own rule and answer `401` with `{ error: "unauthorized_error", message: "Unauthorized!" }`.
- Failures answer `400` with `{ error: err.code, message: err.message }` when the error has a code, otherwise `{ error: "unexpected_error", message: err.toString() }` (47 occurrences under `server/api/`).
- Every failure path logs with `runtime.logger.error("api <verb> <thing>: " + detail)`, for example `"api get recipe types: Unauthorized guest"`.
- Routers that Angular polls set `Cache-Control: no-store`, as `server/api/recipes/index.js` does, because a 304 counts as an error in Angular's `HttpClient`.

Full endpoint list on [REST endpoints](../api/rest-endpoints.md).

## Server: logging

Use the logger handed to you (`runtime.logger` or the `logger`/`log` argument of `init`), not `console`. Levels: `error`, `warn`, `info`, `debug`. Pass `true` as the second argument of `info` for routine messages that should go to `fuxa.log` but not the console. Messages are short lower-case keys or sentences, often with a module prefix (`'alarms check start'`, `'runtime init users successful!'`, `'[Swagger] ...'`). See [Debugging](debugging.md#server-logs).

## Client: Angular

- **Feature folders.** Each feature is a folder under `client/src/app/` with one subfolder per component, for example `client/src/app/alarms/alarm-list/alarm-list.component.{ts,html,scss}`. File names are kebab-case with Angular suffixes (`.component.ts`, `.service.ts`, `.directive.ts`).
- **NgModule, not standalone.** Components are declared in `client/src/app/app.module.ts`; no component in `client/src/app/` uses `standalone: true`.
- **Services.** Domain services in `client/src/app/_services/` use `@Injectable({ providedIn: 'root' })`, inject `HttpClient`, and build URLs from `EndPointApi.getURL()` (`client/src/app/_helpers/endpointapi.ts`), for example `client/src/app/_services/recipe.service.ts`. Live data goes through `client/src/app/_services/hmi.service.ts` (socket.io); project data through `client/src/app/_services/project.service.ts`. See [Client services](../client/services.md).
- **Models.** Shared types live in `client/src/app/_models/*.ts` (`device.ts`, `alarm.ts`, `recipe.ts`, `hmi.ts`, ...). Reuse them before adding a new interface.
- **UI kit.** Angular Material 18 for tables, dialogs, forms and paginators (`MatTableDataSource`, `MatSort`, `MatPaginator` in `client/src/app/logs-view/logs-view.component.ts`), `ngx-toastr` for toasts.
- **Translations.** All user-visible text goes through ngx-translate. `TranslateHttpLoader` in `client/src/app/app.module.ts` loads `client/src/assets/i18n/<lang>.json` (13 languages, from `de.json` to `zh-tw.json`). Keys are flat, dotted and kebab-case: `"header.save-project"`, `"alarms.list-title"`. Templates use the pipe (`{{'alarms.list-title' | translate}}`), code uses `TranslateService`. Add every new key to `client/src/assets/i18n/en.json` at least, and to other language files when you can (`en.json` has about 2,170 keys, `de.json` about 2,070, so the others already lag).
- **Lint rules.** `client/.eslintrc.json` enforces unused-import removal, `curly: multi-line`, and `consistent-type-definitions`; see [Tooling](tooling.md#linting).

## Tests and file names

- Server tests: `server/test/<area>/<camelCaseName>.test.js` (for example `server/test/recipes/recipeProgressOwnership.test.js`).
- Client tests: `client/test/<kebab-case-name>.test.cjs` (for example `client/test/widget-shared-tag-bindings.test.cjs`).
- Server source names are mixed: kebab-case in newer code (`recipe-service.js`, `scheduler-storage.js`, `tag-permission.js`), camelCase in older code (`apiKeysStorage.js`, `alarmstorage.js`). Use kebab-case for new files.

## Related pages

- [Testing](testing.md)
- [Server](../server/index.md)
- [Client](../client/index.md)
