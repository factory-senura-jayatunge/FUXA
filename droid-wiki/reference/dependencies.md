# Dependencies

The server declares 34 runtime and 6 dev packages in `server/package.json`; the client declares 42 runtime and 26 dev packages in `client/package.json`. Most PLC driver libraries are not in either list: the server installs them at runtime as plugins.

| Package file | Runtime deps | Dev deps |
| --- | --- | --- |
| `server/package.json` (`fuxa-server` 1.3.6-3133) | 34 | 6 |
| `client/package.json` (`fuxa` 1.3.7-3133) | 42 | 26 |
| `app/electron/package.json` | 1 (`sqlite3` 5.1.7) | 2 (`electron` 39.8.10, `electron-builder` 25.1.8) |
| `node-red/node-red-contrib-fuxa/package.json` | 0 | 0 |

Neither main package declares `optionalDependencies`. Version ranges below are copied from the package files; a caret (`^`) allows newer minor versions.

## Server runtime packages

| Purpose | Packages | Used in |
| --- | --- | --- |
| HTTP server and REST API | `express` ^4.22.2, `body-parser` ^1.20.5, `express-rate-limit` 5.5.1, `morgan` 1.12.1, `swagger-ui-express` ^5.0.1, `yamljs` ^0.3.0 | `server/main.js`, `server/api/index.js` |
| Real-time channel | `socket.io` ^4.8.3 | `server/main.js`, `server/runtime/index.js` |
| Authentication | `jsonwebtoken` ^9.0.3, `bcryptjs` 2.4.3 | `server/api/jwt-helper.js`, `server/api/auth/index.js`, `server/runtime/users/usrstorage.js` |
| Project, user and SQLite history storage | `sqlite3` ^5.1.7 | the `*storage.js` modules, `server/runtime/storage/sqlite/` |
| External history stores | `@influxdata/influxdb-client` 1.25.0 and `influx` 5.9.3 (InfluxDB 2.x and 1.8), `@questdb/nodejs-client` ^3.0.0 and `pg` ^8.18.0 (QuestDB write and query), `@tdengine/rest` 3.0.2 | `server/runtime/storage/influxdb/index.js`, `server/runtime/storage/questdb/index.js`, `server/runtime/storage/tdengine/index.js` |
| Bundled device protocols | `mqtt` 4.3.7, `nodes7` ^0.3.18 (pure JS S7), `net-snmp` 3.29.2, `axios` ^1.16.1 (WebAPI, IoT HTTP), `serialport` 12.0.0 (exposed to Node-RED flows) | `server/runtime/devices/mqtt/index.js`, `server/runtime/devices/s7/nodes7.js`, `server/runtime/devices/snmp/index.js`, `server/runtime/devices/httprequest/index.js`, `server/integrations/node-red/index.js` |
| Concurrency helpers | `async` 3.2.3, `async-mutex` 0.5.0, `bluebird` 3.7.2 | `server/runtime/project/index.js`, `server/runtime/devices/modbus/index.js`, `server/runtime/index.js` |
| Reports, scheduling, mail | `pdfmake` 0.2.5, `fontkit` ^2.0.2, `node-schedule` 2.1.1, `nodemailer` ^8.0.8, `dayjs` 1.11.9 | `server/runtime/jobs/report.js`, `server/api/resources/index.js`, `server/runtime/scheduler/scheduler-service.js`, `server/runtime/notificator/index.js` |
| Process and files | `nopt` 5.0.0, `fs-extra` 7.0.1, `winston` 3.7.2 | `server/main.js`, `server/paths.js`, `server/runtime/logger.js` |
| No reference outside tests | `app-root-path` 2.2.1, `csv-parser` 3.0.0, `ws` ^8.21.0 | `ws` appears only in `server/test/integration/` |

`server/package.json` also pins transitive packages through `overrides` (`brace-expansion`, `ip-address`, `picomatch`, `qs`, `tar`) and forces nested copies of `express` and `body-parser` to the top-level versions.

Dev packages: `mocha` ^10.8.2, `chai` ^5.1.2 and `sinon` ^19.0.2 for tests; `typescript` ^5.6.3 and `@types/express` 5.0.0 for the TypeScript build into `server/dist`; `@mapbox/node-pre-gyp` ^1.0.0 for native prebuilt binaries.

## Driver libraries installed as plugins

`createDefaultPlugins` in `server/runtime/plugins/index.js` lists packages that are installed with npm into `settings.packageDir` (`_pkg`) from the plugins page, then loaded with `loadPlugin` in `server/runtime/devices/device.js`.

| Package | Default version | Group | Driver folder |
| --- | --- | --- | --- |
| `node-opcua` | 2.149.0 | connection-device | `server/runtime/devices/opcua/` |
| `modbus-serial` | 8.0.19 | connection-device | `server/runtime/devices/modbus/` |
| `node-bacnet` | 0.2.4 | connection-device | `server/runtime/devices/bacnet/` |
| `node-snap7` | 1.0.9 | connection-device | `server/runtime/devices/s7/` |
| `ads-client` | 2.1.0 | connection-device | `server/runtime/devices/adsclient/` |
| `nodepccc` | 0.1.17 | connection-device | `server/runtime/devices/ethernetip/` |
| `st-ethernet-ip` | 2.7.5 | connection-device | `server/runtime/devices/genericethernetip/` |
| `omron-ethernet-ip` | 0.0.2 | connection-device | `server/runtime/devices/omron-ethernetip/` |
| `mcprotocol` | 0.1.2 | connection-device | `server/runtime/devices/melsec/` |
| `redis` | 5.8.2 | connection-device | `server/runtime/devices/redis/` |
| `net-snmp` | 3.29.2 | connection-device | `server/runtime/devices/snmp/` (also a direct dependency) |
| `onoff` | 6.0.3 | connection-device | `server/runtime/devices/gpio/` |
| `node-webcam` | 0.8.2 | connection-device | `server/runtime/devices/webcam/` |
| `odbc` | 2.4.9 | connection-database | `server/runtime/devices/odbc/` (see `odbc/` for driver setup) |
| `chart.js`, `chartjs-node-canvas` | 2.9.4, 3.2.0 | chart-report | chart images in reports |
| `node-red` | 4.1.18 | service | `server/integrations/node-red/` |

The `Dockerfile` preinstalls `node-red`, and `node-snap7` when the `NODE_SNAP` build argument is `true`.

Native code: `sqlite3` and `serialport` in the main list, and `node-snap7`, `odbc`, `onoff` and the canvas used by `chartjs-node-canvas` among the plugins, compile or download platform binaries. `server/runtime/jobs/report.js` notes that chart images from canvas are not supported on ARM.

## Client runtime packages

| Purpose | Packages |
| --- | --- |
| Angular framework (11 packages) | `@angular/animations`, `cdk`, `common`, `compiler`, `core`, `forms`, `material`, `material-moment-adapter`, `platform-browser`, `platform-browser-dynamic`, `router`, all 18.2.14; `rxjs` ^7.8.0, `zone.js` ~0.14.10, `tslib` ^2.5.0 |
| Layout and UI widgets | `angular-gridster2` ^18.0.1 (cards view), `angular2-draggable` ^16.0.0, `ngx-color-picker` ^13.0.0, `ngx-toastr` ^16.2.0, `material-icons` ^1.13.2, `panzoom` ^9.4.3 |
| Translation | `@ngx-translate/core` ^14.0.0, `@ngx-translate/http-loader` ^7.0.0 |
| Charts | `chart.js` ^3.9.1, `chartjs-plugin-datalabels` ^2.1.0, `ng2-charts` ^4.1.1, `uplot` 1.6.32 (loaded through `client/angular.json` scripts) |
| Script editor | `codemirror` ^5.65.12, `@ctrl/ngx-codemirror` ^5.1.1, `acorn` ^8.15.0 (linting in `client/src/app/scripts/script-editor/javascript-linter.ts`) |
| Maps, AR and QR | `leaflet` ^1.9.4, `html5-qrcode` ^2.3.8, `qrcode` ^1.5.4 |
| Video | `xgplayer`, `xgplayer-flv.js`, `xgplayer-hls.js`, all 3.0.13 |
| Files and PDF | `pdfmake` ^0.2.7, `file-saver` 2.0.5 |
| Dates | `moment` ^2.29.4, `fecha` ^4.2.3 |
| Server connection | `socket.io-client` 4.8.1 |
| No reference in `client/src` | `body-parser` ^1.20.3, `bcryptjs` ^2.4.3 |

## Client dev packages

| Purpose | Packages |
| --- | --- |
| Build (7) | `@angular-devkit/build-angular` 18.2.21, `@angular/cli` 18.2.21, `@angular/compiler-cli` 18.2.14, `@angular/language-service` 18.2.14, `typescript` ~5.4.5, `ts-node` ~10.9.1, `sass` ^1.36.0 |
| Lint (14) | five `@angular-eslint/*` 18.4.3 packages, four `@typescript-eslint/*` ^7.11.0 packages, `eslint` ^8.57.1, `eslint-plugin-import`, `eslint-plugin-jsdoc`, `eslint-plugin-prefer-arrow`, `eslint-plugin-unused-imports` |
| Types (4) | `@types/codemirror`, `@types/leaflet`, `@types/node` ^18.0.0, `@types/qrcode` |
| Browser tests (1) | `playwright` 1.56.1, used by some `client/test/*.test.cjs` files |

Outdated major lines and unused packages are listed in [Cleanup opportunities](../cleanup-opportunities.md). For the driver code that uses these libraries see [Device drivers](../server/devices/index.md); for the build commands see [Tooling](../how-to-contribute/tooling.md).
