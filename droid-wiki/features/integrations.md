# Integrations

Active contributors: Umberto Nocelli, Matthew Reed, REVANTH MEDA

FUXA connects to other software in five ways: an embedded Node-RED with FUXA nodes, a plugin manager that installs optional npm packages at runtime, API keys for machine access to the REST API, HTTP device drivers for web APIs and IoT boards, and helper files for ODBC database drivers.

## Purpose

- Let users build Node-RED flows that read and write tags, query history, handle alarms, run scripts and change the operator view, all inside the FUXA process.
- Install protocol libraries (OPC UA, S7, BACnet and others) and Node-RED on demand instead of shipping them all.
- Give external systems a stable credential (`x-api-key`) for the REST API.
- Read and write values over HTTP from REST services and boards such as ESP32.

## Directory layout

| Path | What it holds |
|---|---|
| `server/integrations/node-red/index.js` | Mounts Node-RED into the FUXA HTTP server, auth middleware, `fuxa` global context |
| `server/integrations/node-red/node-red-contrib-fuxa/` | The FUXA node set that the embedded Node-RED loads (`nodesDir`) |
| `node-red/node-red-contrib-fuxa/` | A standalone copy of the node set for an external Node-RED; its files have drifted from the server copy and it lacks `fuxa-get-tag-change` |
| `client/src/app/integrations/node-red/node-red-flows/` | Route `flows`: an iframe on `/nodered/` |
| `server/runtime/plugins/index.js`, `server/runtime/plugins/npm-runtime-service.js` | Plugin registry and isolated npm installs |
| `server/api/plugins/index.js`, `client/src/app/plugins/plugins-list/`, `client/src/app/_services/plugin.service.ts` | Plugins REST and page |
| `server/runtime/apikeys/`, `server/api/apikeys/`, `client/src/app/apikeys/` | API key manager and SQLite store, REST, list and edit dialogs |
| `server/runtime/devices/httprequest/`, `server/runtime/devices/iothttp/` | WebAPI and IoT HTTP drivers (protected path) |
| `odbc/install_odbc_drivers.sh`, `odbc/odbcinst.ini` | ODBC driver install script and driver registry used by the `Dockerfile` |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `mountNodeRedIfInstalled` | `server/integrations/node-red/index.js` | Loads `node-red` from `node_modules` or the plugin runtime, starts it on the FUXA server |
| `functionGlobalContext.fuxa` | `server/integrations/node-red/index.js` | Helpers for flows: `getTag`, `setTag`, `getTagId`, `getDaq`, `getHistoricalTags`, `getAlarms`, `getHistoryAlarms`, `ackAlarm`, `runScript`, `setView`, `openCard`, `enableDevice`, `getDevice`, device property and DAQ settings get and set, `emit`, `on`, `sendMessage` |
| `createNodeRedAuthMiddleware` | `server/integrations/node-red/index.js` | Guards `/nodered` (editor); `/dashboard` stays public |
| `PluginGroupType` | `server/runtime/plugins/index.js` | `connection-device`, `connection-database`, `chart-report`, `service` |
| `createDefaultPlugins` | `server/runtime/plugins/index.js` | Known packages with pinned versions, for example `node-opcua` 2.149.0, `node-snap7` 1.0.9, `node-red` 4.1.18 |
| `createRuntimeService` | `server/runtime/plugins/npm-runtime-service.js` | Runs `npm install` and `npm uninstall` in an isolated folder under `settings.packageDir` (`_pkg`) |
| API key record | `client/src/app/apikeys/api-key-property/api-key-property.component.ts` | `key` (40 random characters from `crypto.getRandomValues`), `enabled`, `expires` |

## How it works

### Node-RED

```mermaid
graph LR
    MAIN[server/main.js] -->|nodeRedEnabled| MOUNT[mountNodeRedIfInstalled]
    MOUNT --> RED[Node-RED runtime]
    RED -->|nodesDir| NODES[node-red-contrib-fuxa nodes]
    NODES -->|functionGlobalContext.fuxa| RT[runtime: devices, alarmsMgr, scriptsMgr, daq]
    UI[NodeRedFlowsComponent iframe] -->|/nodered/?token=| AUTH[auth middleware]
    AUTH --> RED
    RED -->|/dashboard| DASH[HTTP nodes and dashboard]
```

1. `server/main.js` requires the integration only when `settings.nodeRedEnabled` is true, and mounts it before `server.listen`. A failure logs a warning and FUXA starts without Node-RED.
2. The editor is at `/nodered/` and HTTP nodes at `/dashboard`. Flows are kept in `<workDir>/node-red/flows.json`.
3. With `secureEnabled` and `nodeRedAuthMode` `secure` (the default for new installs), the editor and its websocket require an admin JWT or a valid API key. A `?token=` query is turned into an HttpOnly `nodered_auth` cookie and the URL is redirected without the token. `legacy-open` turns the checks off.
4. Each FUXA node reads `RED.settings.functionGlobalContext.fuxa` and calls the helpers, for example `server/integrations/node-red/node-red-contrib-fuxa/nodes/fuxa-set-tag.js` resolves the tag id and calls `fuxa.setTag`. The node editor fills its pick lists from `/nodered/fuxa/devices`, `/scripts`, `/views` and `/alarms`.
5. `child_process` and `net` are added to the flow context only with `settings.nodeRedUnsafeModules`.

### Plugins

`GET /api/plugins` returns the registry with the installed version of each package, found in the server `node_modules` or the isolated runtime. `POST /api/plugins` calls `addPlugin`, which installs the package with npm if needed and, for device plugins, calls `device.loadPlugin(type, module)` so the driver can be used without a restart. `DELETE` uninstalls only packages that the isolated runtime manages. All three are admin-only.

### API keys

The API keys page creates keys in the browser and saves them with `POST /api/apikeys` (admin-only); `server/runtime/apikeys/apiKeysStorage.js` stores each key as JSON in an `apikeys` table. When security is on, `server/api/apikeys/verify-api-or-token.js` checks an `x-api-key` header against the stored keys (`enabled !== false` and `expires` in the future) and grants the admin group. Without security, the middleware lets every request through and keys are not needed.

### HTTP devices

The WebAPI driver (`server/runtime/devices/httprequest/index.js`) polls a JSON endpoint. The IoT HTTP driver (`server/runtime/devices/iothttp/index.js`) groups reads per endpoint, extracts values by JSON path, writes with POST, PUT, PATCH or DELETE, and supports bearer, basic, API key and login-token authentication. External systems can also call FUXA's `GET /api/getTagValue` and `POST /api/setTagValue` (`server/api/command/index.js`). See [Device drivers](../server/devices/index.md).

### ODBC

The ODBC device uses the `odbc` npm package (a `connection-database` plugin). The `Dockerfile` runs `odbc/install_odbc_drivers.sh` when the build argument `INSTALL_ODBC` is `true` (the default); the script installs unixODBC plus PostgreSQL, MariaDB, SQLite, FreeTDS and Microsoft SQL Server drivers, and `odbc/odbcinst.ini` registers their library paths. See [Deployment](../deployment.md).

## Integration points

- Node-RED flows run as system code: tag writes from flows are not limited by user tag permissions ([Users and permissions](users-and-permissions.md)).
- `setView` and `openCard` reach the browser through `runtime.scriptSendCommand`, the same channel scripts use ([Scripts](scripts.md)).
- Server tests: the `nodeRed` tests in `server/test/authorization/`, `server/test/plugins/npmRuntimeService.test.js`, `server/test/devices/missingPluginStatus.test.js`.

## Entry points for modification

- New Node-RED node: add `fuxa-<name>.js` and `.html` under `server/integrations/node-red/node-red-contrib-fuxa/nodes/`, register it in that folder's `package.json`, and add any helper to `createNodeRedRuntimeHelpers` in `server/integrations/node-red/index.js`. Copy it to `node-red/node-red-contrib-fuxa/` if the standalone package should have it.
- New optional package: add a `Plugin` entry in `createDefaultPlugins` in `server/runtime/plugins/index.js`.
- API key rules (scopes, expiry): `server/api/apikeys/verify-api-or-token.js` and the Node-RED copy `verifyApiKey` in `server/integrations/node-red/index.js`.

## Key source files

| File | Role |
|---|---|
| `server/integrations/node-red/index.js` | Node-RED mount, auth, global context |
| `server/integrations/node-red/node-red-contrib-fuxa/package.json` | Node list loaded by the embedded Node-RED |
| `node-red/node-red-contrib-fuxa/package.json` | Standalone node package |
| `client/src/app/integrations/node-red/node-red-flows/node-red-flows.component.ts` | Flows page iframe with token |
| `server/runtime/plugins/index.js` | Plugin registry, add and remove |
| `server/runtime/plugins/npm-runtime-service.js` | Isolated npm runtime |
| `server/api/plugins/index.js` | Plugins REST |
| `server/runtime/apikeys/index.js` | API key manager |
| `server/api/apikeys/index.js` | API keys REST |
| `server/api/apikeys/verify-api-or-token.js` | API key or JWT middleware |
| `client/src/app/apikeys/api-keys-list/api-keys-list.component.ts` | API keys page |
| `odbc/install_odbc_drivers.sh` | ODBC driver install |
