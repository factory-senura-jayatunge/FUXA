# REST endpoints

Every HTTP route the FUXA server defines under `/api`, grouped by the router file that registers it. There are 67 routes in 15 files. For mounting, authentication headers and rate limits see [API](index.md); for the meaning of groups, roles and tag permissions see [Security](../security.md).

## How to read the tables

- All routes except `/api/version`, `/api/signin`, `/api/refresh` and `/api/signout` run the `verifyApiOrToken` middleware (`server/api/apikeys/verify-api-or-token.js`).
- **Permission** describes the check made when `secureEnabled` is true. With security off every caller is treated as admin (`verifyGroups` returns `-1`).
- **Admin** means `authJwt.haveAdminPermission(verifyGroups(req))`, true for group values `-1` and `255` and for any valid API key. Failing requests get `401 unauthorized_error`.
- **Any** means no admin check; a guest (no token or an expired token) can call it. The runtime may still filter the result by the caller's permission.
- **Non-guest** means the router rejects guests explicitly (`authJwt.isGuestUser`).
- Paths are shown without `BASE_PATH`.

## Core (`server/api/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/version` | none (no middleware, not rate limited) | returns the constant `'1.0.0'` |
| GET | `/api/settings` | Any; admins get `getSanitizedSettings`, others get `getPublicSettings` | `runtime.settings` |
| POST | `/api/settings` | Admin | writes `settings.userSettingsFile` (`_appdata/mysettings.json`), `mergeUserSettings`, re-inits JWT and auth if auth settings changed, then `runtime.restart(true)` |
| POST | `/api/heartbeat` | Any; returns a new token only for authenticated users when `params` is set, and a fresh guest token for guests | `authJwt.getNewTokenFromRequest`, `runtime.users.getUsers` |

## Auth (`server/api/auth/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| POST | `/api/signin` | none (rate limited by `authLimiter`) | `runtime.users.findOne`, bcrypt compare, signs JWT, sets `fuxa_refresh` cookie if `enableRefreshCookieAuth`, emits `access:login` |
| POST | `/api/refresh` | refresh cookie; returns 204 when security or refresh cookies are off | verifies `fuxa_refresh`, `runtime.users.getUsers`, rotates both tokens |
| POST | `/api/signout` | none | clears `fuxa_refresh` and `nodered_auth` cookies, emits `access:logout` |

## Users and roles (`server/api/users/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/users` | Admin | `runtime.users.getUsers`; `password` is stripped from each record |
| POST | `/api/users` | Admin | `runtime.users.setUsers(req.body.params)` |
| DELETE | `/api/users` | Admin | `runtime.users.removeUsers(req.query.param)` |
| GET | `/api/roles` | Admin | `runtime.users.getRoles` |
| POST | `/api/roles` | Admin | `runtime.users.setRoles` |
| DELETE | `/api/roles` | Admin | `runtime.users.removeRoles(JSON.parse(req.query.roles))` |

## API keys (`server/api/apikeys/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/apikeys` | Admin | `runtime.apiKeys.getApiKeys` |
| POST | `/api/apikeys` | Admin | `runtime.apiKeys.setApiKeys(req.body.params)` |
| DELETE | `/api/apikeys` | Admin | `runtime.apiKeys.removeApiKeys(JSON.parse(req.query.apikeys))` |

## Project and devices (`server/api/projects/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/project` | Any; non-admins get `_sanitizeProjectForViewer` (recipes and scripts filtered by permission) | `runtime.project.getProject(userId, permission, options)` |
| GET | `/api/project/view/:id` | Any; sanitized for non-admins | `runtime.project.getProjectView` (used with `lazyViewLoading`) |
| POST | `/api/project` | Admin | `runtime.project.setProject` |
| POST | `/api/projectData` | Admin | `runtime.project.setProjectData(cmd, data)` |
| GET | `/api/projectdemo` | Any | `runtime.project.getProjectDemo` |
| GET | `/api/device` | Admin | `runtime.project.getDeviceProperty` |
| POST | `/api/device` | Admin | `runtime.project.setDeviceProperty` |
| POST | `/api/upload` | Admin | writes an uploaded file (base64 or SVG text) into `settings.uploadFileDir` (`_appdata/_upload_files`) or a requested destination; path checked with `normalizeRelativePath` and `resolveWithin` |
| POST | `/api/iothttp/test` | Admin | `server/runtime/devices/iothttp` `testRequest` with the stored device security |

## Alarms (`server/api/alarms/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/alarms` | Any; filtered by permission | `runtime.alarmsMgr.getAlarmsValues(filter, permission)` |
| GET | `/api/alarmsHistory` | Any; filtered by permission | `runtime.alarmsMgr.getAlarmsHistory(query, permission)` |
| POST | `/api/alarmack` | Any; `setAlarmAck` checks each alarm's permission | `runtime.alarmsMgr.setAlarmAck(params, userId, permission)` |
| POST | `/api/alarmsClear` | Admin | `runtime.alarmsMgr.clearAlarms`, then `reset()` |

## Plugins (`server/api/plugins/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/plugins` | Admin | `runtime.plugins.getPlugins` |
| POST | `/api/plugins` | Admin | `runtime.plugins.addPlugin(params, true)`, then `runtime.devices.update()` |
| DELETE | `/api/plugins` | Admin | `runtime.plugins.removePlugin` |

## Diagnose (`server/api/diagnose/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/logsdir` | Admin | lists files in `runtime.logger.logDir()` |
| GET | `/api/logs` | Admin | downloads a log file (default `fuxa.log`) resolved inside the log folder |
| GET | `/api/reportsdir` | Admin | lists the reports folder |
| POST | `/api/sendmail` | Admin | `runtime.notificatorMgr.sendMail(msg, smtp)` (SMTP test) |

## DAQ (`server/api/daq/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/daq` | Any; tags denied by tag permission return `[]` and are listed in the `x-fuxa-unauthorized` response header | `runtime.devices.getTagValue` when `from === to`, otherwise `runtime.daqStorage.getNodeValues` in time chunks. At most 100 `sids` and 186 days per query |

## Scheduler (`server/api/scheduler/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/scheduler` | Any; 403 when the scheduler control is not visible, devices filtered by `runtime.checkPermission` | `runtime.schedulerStorage.getSchedulerData` |
| POST | `/api/scheduler` | Non-guest; 403 when the control or a changed device is not enabled for the user | validates, `runtime.schedulerStorage.setSchedulerData`, `runtime.schedulerService.updateScheduler` |
| DELETE | `/api/scheduler` | Non-guest; same control and device checks | `runtime.schedulerService.removeScheduler`, `runtime.schedulerStorage.deleteSchedulerData` |

## Recipes (`server/api/recipes/index.js`)

Recipe types live in the project (`runtime.project` with `ProjectDataCmdType.SetRecipe`/`DelRecipe`); recipe instances live in `runtime.recipeStorage`. "Type permission" means `runtime.checkPermission` against the recipe type through `_authorizeRecipeTypeForData` or `_isRecipeTypeVisible`. See [Recipes](../features/recipes.md).

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/recipes/types/:id?` | Non-guest; only visible types returned | `recipeUtils.getRecipeTypes`, `runtime.project.getRecipe` |
| POST | `/api/recipes/types` | Admin | `_saveRecipeType` to project data |
| DELETE | `/api/recipes/types` | Admin | `_deleteRecipeType`: removes the type and all its instances |
| GET | `/api/recipes/instances/:id?` | Non-guest; filtered by type permission | `runtime.recipeStorage.getRecipeData`, merged with the type template |
| POST | `/api/recipes/instances` | Non-guest plus type permission (on the new and the existing record) | `_saveRecipeInstance` to `runtime.recipeStorage.setRecipeData` |
| DELETE | `/api/recipes/instances` | Non-guest plus type permission | `runtime.recipeStorage.deleteRecipeData` |
| POST | `/api/recipes/download` | Non-guest plus type permission | `runtime.recipeService.downloadRecipe(id)` inside `tagPermission.runAsUser`; returns before completion, progress arrives over Socket.IO |
| POST | `/api/recipes/upload` | Non-guest plus type permission | `runtime.recipeService.uploadRecipe(id)` inside `tagPermission.runAsUser` |
| POST | `/api/recipes/export` | Admin | returns the instance as JSON or CSV |
| POST | `/api/recipes/types/import` | Admin | parses and stores an imported recipe type |

## Scripts (`server/api/scripts/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| POST | `/api/runscript` | Any caller authorised by `runtime.scriptsMgr.isAuthorised(script, permission)`; test runs (`script.test`) need an authenticated admin | `runtime.scriptsMgr.runScript` inside `tagPermission.runAsUser` |
| POST | `/api/runSysFunction` | Admin, or a function named in the project's `clientAccess.scriptSystemFunctions` list; rejections use status 400 | `runtime.scriptsMgr.runSysFunction` |

## Resources (`server/api/resources/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/resources/images` | Admin | lists image and video files per subfolder of `_images` |
| GET | `/api/resources/resources` | Any | lists `settings.resourcesFileDir` files (images, PDF, fonts, video) |
| POST | `/api/resources/remove` | Admin | deletes a resource file |
| GET | `/api/resources/generateImage` | Admin | renders a chart image through the report job's `getChartImage` and returns it base64 encoded |
| GET | `/api/resources/templates` | Admin | `runtime.resourcesMgr.getTemplates` |
| POST | `/api/resources/template` | Admin | `runtime.resourcesMgr.setTemplate` |
| DELETE | `/api/resources/templates` | Admin | `runtime.resourcesMgr.removeTemplates` |
| GET | `/api/resources/widgets` | Admin | lists files in `_widgets` |
| POST | `/api/resources/removeWidget` | Admin | deletes a widget file; path checked with `resolveWithin`, 403 `security_violation` on escape |

## Commands (`server/api/command/index.js`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/download` | Admin | with `cmd=reportDownload` sends a report file resolved inside `reportsDir` |
| GET | `/api/getTagValue` | Admin, or a script named in `sourceScriptName` that the caller may run; tags denied by tag permission are reported, not returned | `runtime.devices.getTagValue(id, true)` for each id in `ids` (JSON array) |
| POST | `/api/setTagValue` | Admin | `runtime.devices.setTagValue(tag.id, tag.value)` for each entry in `tags` |

## Reports (`server/api/reports/reports.service.ts`)

| Method | Path | Permission | Calls |
|---|---|---|---|
| GET | `/api/reportsQuery` | Any | lists files in `settings.reportsDir`, filtered by name |
| POST | `/api/reportBuild` | Admin (checked against `authJwt.adminGroups`) | `runtime.jobsMgr.forceReport(params)` |
| POST | `/api/reportRemoveFile` | Admin | deletes a generated report file |

## Router conventions

Each router file follows the same shape, so a new route is usually a copy of a neighbour:

```js
module.exports = {
    init: function (_runtime, _secureFnc, _checkGroupsFnc) { /* keep references */ },
    app: function () {
        var app = express();
        app.use((req, res, next) => runtime.project ? next() : res.status(404).end());
        app.get('/api/thing', secureFnc, function (req, res) {
            const permission = checkGroupsFnc(req);
            if (!authJwt.haveAdminPermission(permission)) { /* 401 */ }
            runtime.someService.get(req.query).then(r => res.json(r));
        });
        return app;
    }
};
```

Every router answers 404 to all its routes until `runtime.project` exists. To add a router, create `server/api/<area>/index.js`, then `require`, `init` and `apiApp.use` it in `server/api/index.js`. Server tests for routes live in `server/test/api/`. Per the repository rules, a route must reach PLCs and databases through runtime services (`runtime.devices`, `runtime.recipeService`, `runtime.alarmsMgr` and so on), never by touching the protected driver or storage files.

## Client callers

The Angular client calls these routes from `client/src/app/_services/` (for example `client/src/app/_services/recipe.service.ts`, `client/src/app/_services/project.service.ts`, `client/src/app/_services/auth.service.ts`) and from the resource backend `client/src/app/_services/rcgi/reswebapi.service.ts`. See [Client services](../client/services.md).
