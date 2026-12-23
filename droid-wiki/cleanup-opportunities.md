# Cleanup opportunities

Candidates for tidying, found by searching the source (excluding `client/dist`, `server/dist`, `node_modules` and the vendored `client/src/assets/lib`). Items under protected paths (`server/runtime/devices/**`, `server/runtime/storage/**` and the `*storage.js` stores listed in `.github/protected-paths.txt`) need a maintainer; see [How to contribute](how-to-contribute/index.md).

## TODO markers

The code has 15 `TODO` comments and no `FIXME`, `HACK` or `XXX`. Dates come from `git blame`.

| Date | Location | Note |
| --- | --- | --- |
| 2021-02-07 | `server/main.js:42` | Empty `nopt.invalidHandler`, so invalid CLI flag values are dropped without a message. |
| 2021-04-23 | `client/src/app/gui-helpers/ngx-uplot/uPlot.d.ts:77` | Missing series style options in the type file. |
| 2022-04-03 | `client/src/app/gui-helpers/daterangepicker/daterangepicker.component.scss:310` | Hard-coded style value. |
| 2022-09-30 | `client/src/app/_models/hmi.ts:314` | "not sure if it is necessary" on `IPropertyVariable`. |
| 2022-10-14 | `client/src/app/app.component.ts:185` | Bare `//TODO!`. |
| 2022-10-27 | `client/src/app/home/home.component.ts:149` | Bare `// TODO`. |
| 2024-02-20 | `server/runtime/storage/tdengine/index.js:36` | TDengine has no retention cleanup (protected). |
| 2024-03-06 | `client/src/app/_services/script.service.ts:139` | `CLIENT` scripts ignore parameters and log a warning. |
| 2024-06-27 | `client/src/theme.scss:3` | Typography styles lost after the Angular Material legacy-core removal. |
| 2024-06-28 | `server/runtime/jobs/report.js:226`, `:234` | Chart images in reports wait for canvas support on ARM. |
| 2025-03-18 | `client/src/app/editor/editor.component.ts:1513` | Gauge property dialog handling to be refactored. |
| most recent | `server/runtime/devices/genericethernetip/index.js:121`, `:445`, `:489` | Map EtherNet/IP error codes to text (protected). |

## Largest source files

Line counts of hand-written source (tests and vendored libraries excluded):

| Lines | File |
| --- | --- |
| 2,243 | `client/src/app/_helpers/define.ts` |
| 2,230 | `client/src/app/gauges/controls/html-scheduler/scheduler/scheduler.component.ts` |
| 1,815 | `client/src/app/editor/editor.component.ts` |
| 1,703 | `server/runtime/scheduler/scheduler-service.js` |
| 1,560 | `client/src/app/_services/project.service.ts` |
| 1,385 | `client/src/app/fuxa-view/fuxa-view.component.ts` |
| 1,383 | `server/runtime/project/index.js` |
| 1,299 | `client/src/app/_models/device.ts` |
| 1,163 | `client/src/app/gui-helpers/daterangepicker/daterangepicker.component.ts` |
| 1,145 | `client/src/app/gui-helpers/ngx-uplot/ngx-uplot.component.ts` |

`client/src/app/_models/device.ts` mixes the model with about 600 lines of CSV conversion and placeholder helpers in `DevicesUtils`, which could move to a helper. The scheduler control's stylesheet (`scheduler.component.scss`, 2,032 lines) is as large as its component.

## Dead and commented-out code

| Location | Finding |
| --- | --- |
| `server/runtime/notificator/notifystorage.js` | Never loaded: its `require` is commented out at `server/runtime/notificator/index.js:8`, along with the calls at lines 70 and 132. |
| `server/runtime/notificator/index.js:211` | `_loadNotifications` resolves at once; the 25-line body below it is commented out. |
| `server/runtime/plugins/index.js:81` | 26 lines of an older `Promise.all` plugin init kept as comments. |
| `client/src/app/gauges/controls/html-chart/chart-uplot/chart-uplot.component.ts:216` | A 12-line commented block. |
| `// deviceCloseTimeout = settings.deviceCloseTimeout \|\| 15000;` | The same commented line in 8 files: `server/runtime/devices/device.js` and the `bacnet`, `s7`, `mqtt`, `modbus`, `odbc`, `opcua` and `httprequest` drivers (protected). `device.js` uses a fixed 1000 ms. |
| `server/runtime/devices/device.js:19` | Commented `require('./template')`. `server/runtime/devices/template/index.js` is a skeleton whose methods log "Not supported!"; keep it as a starting point or move it to docs. |
| `client/src/app/_helpers/endpointapi.ts:42` | `getRemoteURL` is marked deprecated since 1.3.3 and has no callers. |
| `client/src/app/_services/project.service.ts:57` | The `isClientApp` branch that picks `ResClientService` cannot be reached with the shipped environments, because `client/src/environments/environment.client.ts` sets `serverEnabled: false` and the first branch already picks the demo service. |
| `server/envParams.js` | Loaded only by the undocumented `--env` flag; it sets a sample WebAPI device with a fixed LAN address (`192.168.1.177`). |

## Small defects

These turned up while reading the code for this wiki. Each is small and local.

| Where | What |
| --- | --- |
| `server/runtime/index.js` | `checkPermissionEnabled` reads an undeclared variable `st` in its non-admin branch (around line 870), so it would throw if called. Nothing in `server/` calls it today. |
| `server/runtime/storage/calculator.js` | The export object sets `getSum: this.getSum`. At module scope `this` has no `getSum`, so the exported value is `undefined`; the module's own calls use the local function and still work. |
| `server/main.js` | The `SIGINT` handler calls `process.exit()` right after starting `FUXA.stop()`, so shutdown does not wait for devices and stores to close. |
| `client/src/app/sidenav/sidenav.component.ts`, `client/src/app/home/home.component.ts` | The side menu navigates to `/home/<viewName>`, but the home screen reads only the `viewName` query parameter, not the path parameter. |
| `server/runtime/index.js`, `server/runtime/events.js` | `scriptSendCommand` emits `Events.IoEventTypes.SCRIPT_COMMAND`, but `script-command` was removed from `server/runtime/events.js`, so the event name is `undefined`. Commands from server scripts (such as `$setView`) and the Node-RED `setView`/`openCard` nodes never reach the client, which still listens in `client/src/app/_services/hmi.service.ts`. |
| `node-red/node-red-contrib-fuxa/`, `server/integrations/node-red/node-red-contrib-fuxa/` | Two copies of the Node-RED nodes have drifted apart. The embedded Node-RED loads the copy under `server/integrations/`, which has a `fuxa-get-tag-change` node the other copy lacks. See [Integrations](features/integrations.md). |
## Settings comments that disagree with the code

- `server/settings.default.js` says the default `logApiLevel` is `'combined'` but sets `'tiny'`.
- The `https` block says "NOT SUPPORTED NOW", yet `server/main.js` creates an HTTPS server when `https` is set.
- `AppSettings.nodeRedEnabled` in `client/src/app/_models/settings.ts` defaults to `true`, while the server default is `false`.
- `editorSectionMessages.hideArMarkersNotice` exists in the client model but not in `server/settings.default.js`.

See [Configuration](reference/configuration.md) for what each key does.

## Unused dependencies

| Package | Declared in | Finding |
| --- | --- | --- |
| `app-root-path` 2.2.1 | `server/package.json` | No reference in the server. |
| `csv-parser` 3.0.0 | `server/package.json` | No reference in the server. |
| `ws` ^8.21.0 | `server/package.json` | Used only by `server/test/integration/`; could be a dev dependency. |
| `body-parser` ^1.20.3 | `client/package.json` | Server-side package, no reference in `client/src`. |
| `bcryptjs` ^2.4.3 | `client/package.json` | No reference in `client/src`. |

## Old major versions

Compared with the newest major lines published on npm at the time of writing (not checked with `npm outdated`):

| Package | Declared | Newer major line |
| --- | --- | --- |
| `express` | ^4.22.2 | 5.x (`@types/express` is already 5.0.0, which does not match express 4) |
| `body-parser` (server) | ^1.20.5 | 2.x |
| `express-rate-limit` | 5.5.1 | 7.x and later |
| `mqtt` | 4.3.7 | 5.x |
| `fs-extra` | 7.0.1 | 11.x |
| `nopt` | 5.0.0 | 7.x and later |
| `bcryptjs` | 2.4.3 | 3.x |
| `influx` | 5.9.3 | No newer release; the InfluxDB 1.x client is unmaintained |
| `mocha`, `sinon` | ^10.8.2, ^19.0.2 | 11.x, 20.x and later |
| `@angular/*` | 18.2.14 | 19.x and later |
| `@ngx-translate/core`, `@ngx-translate/http-loader` | ^14.0.0, ^7.0.0 | 15.x and later, 8.x and later |
| `chart.js`, `ng2-charts` | ^3.9.1, ^4.1.1 | 4.x, 5.x and later |
| `codemirror`, `@ctrl/ngx-codemirror` | ^5.65.12, ^5.1.1 | CodeMirror 6 is a rewrite; the Angular wrapper targets 5 |
| `eslint`, `@typescript-eslint/*` | ^8.57.1, ^7.11.0 | 9.x, 8.x |
| `@types/node` | ^18.0.0 | Builds run on Node 22 |
| `moment` | ^2.29.4 | In maintenance mode; the client also ships `fecha` for dates |

The server and client also pin different TypeScript lines (`^5.6.3` and `~5.4.5`).
