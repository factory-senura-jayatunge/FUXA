# Device drivers

Active contributors: Umberto Nocelli, REVANTH MEDA, rikugun

The device layer in `server/runtime/devices/` connects FUXA to PLCs, fieldbuses, brokers, databases and local hardware. A small manager keeps one `Device` state machine per configured device, and each state machine drives one protocol driver that reads tags, writes values and reports connection status.

> Protected path. Every file under `server/runtime/devices/` matches `server/runtime/devices/**` in `.github/protected-paths.txt`. A pull request that touches any of them fails the protected-paths CI check unless a maintainer adds the `protected-paths-approved` label. Feature work should reach devices through `runtime.devices` (see `AGENTS.md`), not by editing drivers.

## Purpose

- Load the devices stored in the project and start, stop or restart them when the editor changes one.
- Read tag values by polling (or by subscription for OPC UA, MQTT, ADS, GPIO and SNMP traps), scale them, and publish them to the runtime as `device-value:changed` events.
- Write values coming from operator screens, scripts, recipes and the scheduler, after a read/write permission check.
- Report connection status to the client and to the internal FUXA server device.
- Expose browse helpers (OPC UA, BACnet, MQTT, ODBC, Redis, SNMP, generic EtherNet/IP) for the editor's tag pickers.

## Directory layout

```
server/runtime/devices/
├── index.js              # devices manager (runtime.devices)
├── device.js             # Device state machine + DeviceEnum + plugin loader
├── device-utils.js       # scaling, deadband, DAQ save decision, value parsing
├── tag-permission.js     # tag and device read/write authorization
├── template/index.js     # empty driver skeleton (not registered)
├── modbus/               # Modbus RTU/TCP (index.js, datatypes.js)
├── s7/                   # Siemens S7 (index.js snap7, nodes7.js pure JS, datatypes.js)
├── opcua/                # OPC UA client
├── ethernetip/           # Allen-Bradley PCCC
├── genericethernetip/    # generic EtherNet/IP (CIP symbolic, explicit, IO)
├── omron-ethernetip/     # Omron NJ/NX
├── mqtt/                 # MQTT client
├── melsec/  adsclient/  bacnet/  odbc/  redis/  snmp/
├── httprequest/  iothttp/  gpio/  webcam/  fuxaserver/
```

## Key abstractions

| Name | File | Description |
|---|---|---|
| devices manager | `server/runtime/devices/index.js` | Module exported as `runtime.devices`. Holds `activeDevices` and `failedDevices`, loads devices from `runtime.project`, routes reads, writes and browse requests to the right device, and wraps every public call in a tag-permission check. |
| `Device` | `server/runtime/devices/device.js` | Per-device state machine (`init`, `idle`) with a 5 s status check timer, a polling timer, reconnect backoff, an optional circuit breaker and stale-read watchdog. Wraps the driver object (`comm`). |
| `DeviceEnum` | `server/runtime/devices/device.js` | Server list of device type strings (`SiemensS7`, `OPCUA`, `ModbusRTU`, ...). Must match `DeviceType` in `client/src/app/_models/device.ts`. |
| driver (`comm`) | one `index.js` per driver folder | Protocol client created by the module's `create(data, logger, events, manager, runtime)`. Returns `null` when its npm library cannot be loaded. |
| device-utils | `server/runtime/devices/device-utils.js` | `tagValueCompose` (read path: scale script, deadband, linear or expression scaling, date and duration formatting, decimals), `tagRawCalculator` (write path inverse), `tagDaqToSave`, `parseValue`. |
| tag-permission | `server/runtime/devices/tag-permission.js` | Index of restricted tags and devices, `check`/`checkDevice`, cached denied-read sets per user permission, and an `AsyncLocalStorage` user context used by `canReadInContext` and `canWriteInContext`. |
| template | `server/runtime/devices/template/index.js` | Skeleton listing every method a driver must provide. |

## How it works

### Lifecycle

`server/runtime/index.js` calls `devices.init(runtime)` and later `devices.start()`. `load()` reads `runtime.project.getDevices()` and the FUXA server device (`runtime.project.getServer()`, id `'0'`), rebuilds tag permissions, resets DAQ storage and calls `loadDevice` for every enabled device. `loadDevice` calls `Device.create`; if the driver library is missing it records the device in `failedDevices` with status `connect-failed` and emits that status. With `settings.daqEnabled` it binds the DAQ save function from `runtime.daqStorage.addDaqNode` and the value-restore function from `runtime.daqStorage.getCurrentStorageFnc()`.

Enabled Modbus RTU devices that share a serial address are collected into `sharedDevices` before they load.

When the editor saves or deletes a device, `server/api/projects/index.js` calls `runtime.update(cmd, data)`, which calls `devices.updateDevice` or `devices.removeDevice` (`server/runtime/index.js`). `updateDevice` stops the old instance, reloads it and starts it again if enabled. Installing a plugin calls `runtime.devices.update()` (`server/api/plugins/index.js`) to restart everything.

```mermaid
stateDiagram-v2
    [*] --> init: start()
    init --> init: connect failed, backoff 5s to 30s
    init --> idle: comm.connect() resolved, restoreValues()
    idle --> idle: polling timer calls comm.polling()
    idle --> init: comm.isConnected() false
    idle --> init: stale reads (watchdog on)
    init --> [*]: stop()
    idle --> [*]: stop()
```

`Device.checkStatus` runs every 5 s (`DEVICE_CHECK_STATUS_INTERVAL`). In `init` it starts one connection attempt at a time, only after `nextReconnectTime` and outside any quarantine. A failed attempt doubles the backoff from 5 s up to 30 s. The backoff and the circuit breaker reset only when `comm.lastReadTimestamp()` advances, so a PLC that accepts the TCP connection but never answers keeps backing off. On successful connect the polling timer starts with the device's `polling` value (default 3000 ms, 1000 ms for the FUXA server device; `-1` disables polling).

Each status check also derives a numeric connection status from the last read time: `ON` (5) if within 2 polling periods, `WARNING` (3) within 5, otherwise `OFF` (0). The manager forwards it to the FUXA server device through `setDeviceConnectionStatus`, so it can be bound to a system tag.

The stale-read watchdog is off unless `deviceStaleReadWatchdog` is `true` in settings (default `false` in `server/settings.default.js`). When on, three consecutive `OFF` checks force a disconnect, and three such failure episodes open a circuit breaker with a quarantine that grows from 60 s to 5 min. OPC UA and MQTT are excluded because their libraries reconnect themselves.

### Reading values

```mermaid
sequenceDiagram
    participant T as Device polling timer
    participant D as driver comm
    participant U as device-utils
    participant R as runtime index.js
    participant S as daqStorage
    participant C as client hmi.service
    T->>D: polling()
    D->>D: read protocol, mark changed
    D->>U: tagValueCompose(raw, old, tag)
    D->>R: events.emit('device-value:changed', {id, values})
    D->>S: addDaq(changed, name, id) if tagDaqToSave
    R->>C: socket.io 'device-values' (subscribed and readable tags)
    R->>R: emit 'tag-value:changed' for subscribed tags
```

Every driver keeps a `working` flag so that a slow read does not overlap the next timer tick; a busy driver emits `connect-busy`. `tagDaqToSave` saves a tag when DAQ is enabled and either the value changed (and `daq.changed` is set) or `daq.interval` seconds have passed since the last save.

`updateDeviceValues` in `server/runtime/index.js` sends values to sockets. With `broadcastAll: false` (the default) each socket gets only its subscribed tags (`device-tags-subscribe`); with tag permissions active, only tags it may read. It also re-emits `tag-value:changed` for tags that other services subscribed to with `tag-change:subscription` (the scheduler and MQTT publish-by-reference use this).

Status changes go out as `device-status:changed` events and are broadcast as `device-status`. Status strings used by drivers: `connect-ok`, `connect-error`, `connect-off`, `connect-failed`, `connect-busy`.

### Writing values

1. The client calls `HmiService` in `client/src/app/_services/hmi.service.ts`, which emits `device-values` with `{ cmd: 'set', var, fnc }`.
2. `server/runtime/index.js` rejects the write if the socket's user may not write (`set-unauthorized`), or if `tagPermission.canWrite` denies the tag.
3. `devices.setDeviceValue(deviceId, tagId, value, fnc)` checks `canWriteInContext` and calls `Device.setValue`.
4. `Device.setValue` applies a relative function if given (`['add', n]` or `['remove', n]` on the current value) and calls `comm.setValue`.
5. The driver runs `deviceUtils.tagRawCalculator` (inverse linear or expression scaling, then the write scale script) and writes to the device.

Scripts use `devices.setTagValue` and `devices.getTagValue`, which look the device up from the tag id. Recipes go through the recipe service, which uses the same manager.

### Browse and helper requests

| Socket event | Manager function | Supported types |
|---|---|---|
| `device-browse` | `browseDevice` | OPCUA, BACnet, MQTTclient, ODBC, REDIS, SNMP, GenericEthernetIP |
| `device-find-devices` | `browseForDevices` | GenericEthernetIP (UDP discovery on port 51687) |
| `device-node-attribute` | `readNodeAttribute` | OPCUA |
| `device-property` | `getSupportedProperty` | OPCUA endpoints and security modes, ODBC tables |
| `device-webapi-request` | `getRequestResult` | WebAPI test GET |
| `device-tags-request` | `getDeviceTagsResult` | WebAPI (`getTagsProperty`) |
| `device-enable` | `enableDevice` | all |

### Tag permissions

`server/runtime/devices/tag-permission.js` evaluates the same fields that gauges use: a 16-bit `permission` mask (bits 0-7 write, bits 8-15 read) or `permissionRoles` (`show` = read, `enabled` = write), set on the device and on the tag. Empty means full access. A device rule applies to device operations (enable, property, `$getDevice`); with `device.permissionTags = true` it is also inherited by its tags. Only restricted tags are indexed, so checks return at once when nothing is restricted or secure mode is off. Server code started by a user (scripts from the client, recipes) runs inside `runAsUser`, so the `*InContext` checks see that user; code with no context (scheduler, alarm actions, Node-RED) runs as system and is not limited. See [Users and permissions](../../features/users-and-permissions.md).

### Plugins and npm libraries

Most protocol libraries are not in `server/package.json`. Each driver's `create()` first tries `require('<lib>')` and then `manager.require('<lib>')` from the plugin manager (`server/runtime/plugins/index.js`), which installs packages into the settings `packageDir`. `createDefaultPlugins()` there lists the installable device libraries and their pinned versions. `Device.loadPlugin` in `server/runtime/devices/device.js` re-requires a driver module after a plugin install.

## Driver table

| Folder | Client `DeviceType` | Protocol | npm library | Library source | Page |
|---|---|---|---|---|---|
| `server/runtime/devices/modbus/` | `ModbusRTU`, `ModbusTCP` | Modbus RTU, ASCII, TCP, UDP, RTU over TCP, Telnet | `modbus-serial`, `async-mutex` | plugin; `async-mutex` in package.json | [Modbus](modbus.md) |
| `server/runtime/devices/s7/` | `SiemensS7` | Siemens S7 (ISO on TCP) | `node-snap7` or `nodes7` | plugin; `nodes7` in package.json | [Siemens S7](siemens-s7.md) |
| `server/runtime/devices/opcua/` | `OPCUA` | OPC UA client | `node-opcua`, `async` | plugin; `async` in package.json | [OPC UA](opc-ua.md) |
| `server/runtime/devices/ethernetip/` | `EthernetIP` | Allen-Bradley PCCC over EtherNet/IP | `nodepccc` | plugin | [EtherNet/IP](ethernet-ip.md) |
| `server/runtime/devices/genericethernetip/` | `GenericEthernetIP` | CIP symbolic, explicit and implicit IO | `st-ethernet-ip` | plugin | [EtherNet/IP](ethernet-ip.md) |
| `server/runtime/devices/omron-ethernetip/` | `OmronEthernetIP` | Omron NJ/NX over CIP | `omron-ethernet-ip` | plugin | [EtherNet/IP](ethernet-ip.md) |
| `server/runtime/devices/mqtt/` | `MQTTclient` | MQTT client | `mqtt` | package.json | [MQTT](mqtt.md) |
| `server/runtime/devices/melsec/` | `MELSEC` | Mitsubishi MC protocol (SLMP) | `mcprotocol` | plugin | [Other drivers](other-drivers.md#melsec) |
| `server/runtime/devices/adsclient/` | `ADSclient` | Beckhoff TwinCAT ADS | `ads-client` | plugin | [Other drivers](other-drivers.md#beckhoff-ads) |
| `server/runtime/devices/bacnet/` | `BACnet` | BACnet/IP | `node-bacnet` | plugin | [Other drivers](other-drivers.md#bacnet) |
| `server/runtime/devices/odbc/` | `ODBC` | ODBC databases | `odbc` | plugin | [Other drivers](other-drivers.md#odbc) |
| `server/runtime/devices/redis/` | `REDIS` | Redis keys and hashes | `redis` | plugin | [Other drivers](other-drivers.md#redis) |
| `server/runtime/devices/snmp/` | `SNMP` | SNMP v1, v2c, v3 and traps | `net-snmp` | package.json and plugin | [Other drivers](other-drivers.md#snmp) |
| `server/runtime/devices/httprequest/` | `WebAPI` | HTTP REST polling | `axios` | package.json | [Other drivers](other-drivers.md#webapi) |
| `server/runtime/devices/iothttp/` | `IoTHTTP` | HTTP(S) for IoT boards, SSE | `axios` | package.json | [Other drivers](other-drivers.md#iot-http) |
| `server/runtime/devices/gpio/` | `GPIO` | Linux GPIO (Raspberry Pi) | `onoff` | plugin | [Other drivers](other-drivers.md#gpio) |
| `server/runtime/devices/webcam/` | `WebCam` | USB camera snapshots | `node-webcam` | plugin | [Other drivers](other-drivers.md#webcam) |
| `server/runtime/devices/fuxaserver/` | `FuxaServer` | internal tags of FUXA itself | none | built in | [Other drivers](other-drivers.md#fuxa-server) |
| `server/runtime/devices/template/` | (`Template`, commented out) | none | none | not registered | see below |

`DeviceType.internal` has no server driver: `Device.isInternal` marks it and the manager skips it without reporting a failure. Its tags live only in the client.

## Integration points

- **Runtime**: `server/runtime/index.js` owns the socket.io handlers for every `device-*` event and calls the manager. See [Runtime core](../runtime-core.md) and [Socket.IO events](../../api/socket-events.md).
- **Project store**: devices and tags come from `runtime.project`; credentials are kept apart in the `DEVICESSECURITY` table and read by drivers through `bindGetProperty` (`getDeviceProperty` in `server/runtime/project/index.js`). OPC UA, MQTT, ODBC, SNMP and IoT HTTP use it. See [Project store](../project.md).
- **DAQ storage**: values to historize go to `runtime.daqStorage`; restored values are written back on connect. See [Storage](../storage.md).
- **Scripts**: scale read and write functions run through `runtime.scriptsMgr.runScript`; scripts call `getTagValue`, `setTagValue`, `enableDevice`, `getDeviceProperty`, `setDeviceProperty`, `getDevice` and `getHistoricalTags`. See [Scripts](../../features/scripts.md).
- **Alarms, reports, recipes**: use `getDeviceValue`, `getTagFormat` and `setTagValue`. See [Recipes](../../features/recipes.md) and [Alarms and notifications](../../features/alarms-and-notifications.md).

## Client device configuration

The editor's devices page is `client/src/app/device/` (route `device`). `client/src/app/device/device.component.ts` switches between the map view (`client/src/app/device/device-map/device-map.component.ts`) and the list of tags (`client/src/app/device/device-list/device-list.component.ts`), and handles CSV/JSON import and export. `client/src/app/device/device-property/device-property.component.ts` is the connection dialog per type; for OPC UA it asks the server for endpoints and security policies (`askDeviceProperty`). Tag editors live in `client/src/app/device/tag-property/`, one `tag-property-edit-<type>` component per protocol, opened through `client/src/app/device/tag-property/tag-property.service.ts`. MQTT topics use `client/src/app/device/topic-property/topic-property.component.ts`, generic EtherNet/IP IO modules use `client/src/app/device/device-enipmodule/device-enipmodule.component.ts`, and `client/src/app/device/tag-options/tag-options.component.ts` edits scaling, deadband, DAQ and permissions shared by all tags. Models (`Device`, `Tag`, `DeviceType`, per-protocol enums) are in `client/src/app/_models/device.ts`. See [Client](../../client/index.md) and [Editor](../../client/editor.md).

## Entry points for modification

All of these are protected; plan the change with a maintainer first.

**Add a new driver**

1. Copy `server/runtime/devices/template/index.js` to a new folder and implement every method: `connect`, `disconnect`, `polling`, `load`, `getValues`, `getValue`, `getStatus`, `getTagProperty`, `setValue`, `isConnected`, `bindAddDaq`, `lastReadTimestamp`, `getTagDaqSettings`, `setTagDaqSettings`. Emit `device-status:changed` and `device-value:changed`, and call `deviceUtils.tagValueCompose` and `tagRawCalculator` like the other drivers.
2. In `server/runtime/devices/device.js`: require the module, add the type to `DeviceEnum`, add a branch in the `Device` constructor and in `loadPlugin`, and add `browse` or `bindGetProperty` branches if needed.
3. If it needs an npm library, add a `Plugin` entry to `createDefaultPlugins()` in `server/runtime/plugins/index.js`.
4. Add the type to `DeviceType` in `client/src/app/_models/device.ts`, a connection form in `device-property`, and a tag editor under `client/src/app/device/tag-property/`.
5. Add tests in `server/test/devices/` (46 files exist, for example `server/test/devices/deviceLifecycle.test.js` and `server/test/devices/missingPluginStatus.test.js`).

**Change reconnection behavior**: constants at the top of `server/runtime/devices/device.js`; covered by `server/test/devices/deviceReconnectBackoff.test.js`.

**Change scaling**: `server/runtime/devices/device-utils.js`.

**Change authorization**: `server/runtime/devices/tag-permission.js`; covered by `server/test/devices/tagPermission.test.js` and `server/test/devices/tagPermissionDevices.test.js`.

## Gotchas

- Event ids are not uniform: the ADS, BACnet, MQTT and FUXA server drivers emit `device-value:changed` with `data.name` as `id`, the others with `data.id`. `tagPermission.hasRestrictedTags` accepts either.
- Several drivers (Modbus, S7, PCCC, GPIO, webcam, FUXA server) keep values in a plain array (`varsValue = []`) keyed by tag id strings, so `getValues()` returns an array object with string keys.
- `DeviceStatusEnum.POLLING` and `DeviceCmdEnum.CONNECT` are declared in `server/runtime/devices/device.js` but never used.

## Key source files

| File | Role |
|---|---|
| `server/runtime/devices/index.js` | Devices manager exported as `runtime.devices` |
| `server/runtime/devices/device.js` | State machine, `DeviceEnum`, plugin loading, browse dispatch |
| `server/runtime/devices/device-utils.js` | Read and write value transformation, DAQ save rule |
| `server/runtime/devices/tag-permission.js` | Tag and device authorization |
| `server/runtime/devices/template/index.js` | Driver skeleton |
| `server/runtime/index.js` | Socket handlers and value broadcast |
| `server/runtime/plugins/index.js` | Installable driver libraries |
| `client/src/app/_models/device.ts` | Client device and tag models |
| `client/src/app/device/device.component.ts` | Devices page |
