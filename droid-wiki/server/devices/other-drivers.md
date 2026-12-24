# Other drivers

Active contributors: Umberto Nocelli, REVANTH MEDA, Idris Saklou

This page covers the drivers in `server/runtime/devices/` that are not on their own page: MELSEC, Beckhoff ADS, BACnet, ODBC, Redis, SNMP, WebAPI, IoT HTTP, GPIO, webcam and the internal FUXA server device. They all follow the driver contract described in [Device drivers](index.md), and all are protected paths.

## Summary

| Folder | `DeviceType` | Library | Read model | Write | Browse |
|---|---|---|---|---|---|
| `server/runtime/devices/melsec/` | `MELSEC` | `mcprotocol` | polling `readAllItems` | `writeItems` | no |
| `server/runtime/devices/adsclient/` | `ADSclient` | `ads-client` | subscription | `writeValue` | no |
| `server/runtime/devices/bacnet/` | `BACnet` | `node-bacnet` | polling `readPropertyMultiple` | `writeProperty` | yes |
| `server/runtime/devices/odbc/` | `ODBC` | `odbc` | none (scripts only) | no | yes (tables) |
| `server/runtime/devices/redis/` | `REDIS` | `redis` | polling | yes | yes |
| `server/runtime/devices/snmp/` | `SNMP` | `net-snmp` | polling GET, traps | SET | yes |
| `server/runtime/devices/httprequest/` | `WebAPI` | `axios` | polling GET | POST to `postTags` | tags request |
| `server/runtime/devices/iothttp/` | `IoTHTTP` | `axios` | polling or SSE stream | POST/PUT/PATCH/DELETE | no |
| `server/runtime/devices/gpio/` | `GPIO` | `onoff` | polling and interrupts | yes | no |
| `server/runtime/devices/webcam/` | `WebCam` | `node-webcam` | polling snapshots | capture on write | no |
| `server/runtime/devices/fuxaserver/` | `FuxaServer` | none | in memory | yes | no |

## MELSEC

`server/runtime/devices/melsec/index.js` speaks the Mitsubishi MC protocol (SLMP) over TCP. `tryLoadMcprotocol` first tries a local mock module (`mok-mcprotocol`) under `_pkg` in the working directory, then `mcprotocol` from `node_modules`, then the plugin manager. `connect()` reads `host`, `port`, ASCII mode, octal IO numbering and the frame type from `property`, registers tags with `addItems` and translates tag ids to MC addresses with `setTranslationCB`. Tests: `server/test/devices/melsecFrame.test.js`, `server/test/devices/melsecBitWrite.test.js`, `server/test/devices/melsecDisconnect.test.js`.

## Beckhoff ADS

`server/runtime/devices/adsclient/index.js` (header comment says "ROS client", a leftover) creates an `ads-client` `Client` with `targetAmsNetId` from the address and `targetAdsPort` (default 30012). Optional `property.local` sets the local AMS Net ID and port (default 32750) and `property.router` the router address and port (default 48898). Tags are subscribed with `subscribeValue(address, onChange, 1000)` and written with `writeValue`. Test: `server/test/devices/adsDaqDeviceId.test.js`.

## BACnet

`server/runtime/devices/bacnet/index.js` discovers devices with `whoIs` (optionally to a broadcast address) and `iAm`, reads each device's object name, and polls tags with `readPropertyMultiple`. `browse()` lists devices and their objects for the editor. `_writeProperty` encodes analog and binary objects differently. Tests: `server/test/devices/bacnetObjectList.test.js`, `server/test/devices/bacnetWriteCompletion.test.js` and three more `bacnet*` files.

## ODBC

`server/runtime/devices/odbc/index.js` opens a connection and a pool from the connection string, adding `UID` and `PWD` from the device security entry. It reads no tags: `getValues`, `getValue`, `getTagProperty` and `setValue` log "Not supported". Scripts reach the connection with `$getDevice(name, true)`, which returns the driver object (see [Scripts](../../features/scripts.md)). `getTables` backs the `device-property` request and lists tables (schema `dbo` first). Install helpers for ODBC drivers are in `odbc/` at the repository root. Test: `server/test/devices/odbcSecurity.test.js`.

## Redis

`server/runtime/devices/redis/index.js` reads plain keys or hash fields. `property.connectionOption` selects the read mode (`simple` or `hash`); hash mode uses `HMGET`. A tag maps to `{ kind: 'key' | 'hash', key, field }`. `browse()` scans keys for the editor. Test: `server/test/devices/redisWriteErrors.test.js`.

## SNMP

`server/runtime/devices/snmp/index.js` supports v1, v2c and v3 through `net-snmp` (both a direct dependency and a plugin). On connect it probes `sysUpTime.0`. Polling GETs scalar OIDs; tags marked `trapOnly` are not polled. With `trapsEnabled`, the device registers with the shared receiver in `server/runtime/devices/snmp/trap-receiver.js`, which binds one UDP listener per port and transport (default port 162) and dispatches notifications by sender and credentials. `server/runtime/devices/snmp/mib-store.js` resolves MIB names from the base modules shipped with `net-snmp` plus `.mib`, `.txt` and `.my` files in the application's `_mibs` folder. `browse()` walks a subtree (default MIB-2, up to 2000 results). Tests: `server/test/devices/snmpDriver.test.js`, `server/test/devices/snmpTrapReceiver.test.js`, `server/test/devices/snmpMibStore.test.js`.

## WebAPI

`server/runtime/devices/httprequest/index.js` polls one URL with `axios` and flattens JSON responses with `dataToFlat` into keys such as `parent:child:[0]`, which become tag addresses. If no successful read happens for three polling periods, it aborts the pending request and reports `connect-error`. Writes post `[{ id, value }]` to `postTags` and work only when the API is marked as FUXA-owned (`ownFlag`). `getRequestResult` backs the editor's test request (`device-webapi-request`), and `getTagsProperty` backs `device-tags-request`. Request timeout defaults to 30 s; each connect attempt gets 2 s per address to avoid Node's short Happy Eyeballs timeout. Tests: the files in `server/test/devices/` whose names start with `http`.

## IoT HTTP

`server/runtime/devices/iothttp/index.js` targets boards such as ESP32. Tags are grouped per endpoint, values are taken with a JSON path, and an optional body is sent for POST reads. A streaming mode keeps one Server-Sent Events stream per group instead of polling. Auth modes are `none`, `bearer`, `basic`, `apiKey` and `login` (token or cookie from a login request, with refresh). Credentials live in the device security entry, and `{token}`, `{username}`, `{password}` placeholders are filled in headers, queries and bodies. Tests: the files in `server/test/devices/` whose names start with `iothttp`.

## GPIO

`server/runtime/devices/gpio/index.js` uses `onoff` (Linux only). Each tag creates a `Gpio(address, direction, edge)`; tags with an edge other than `none` use interrupts (`watch`) and update immediately. Test: `server/test/devices/gpioInterruptOwnership.test.js`.

## Webcam

`server/runtime/devices/webcam/index.js` uses `node-webcam`. `connect()` always succeeds. Each poll captures an image per tag; writing a truthy value to a tag takes a capture at once. Since it rewrites its own read timestamp, the stale-read watchdog only runs when polling is active.

## FUXA server

`server/runtime/devices/fuxaserver/index.js` is the internal device with id `'0'` that holds server-side tags for scripts and views. Tags start from their `init` value parsed by `deviceUtils.parseValue`, or `false`, `0`, `''` by type, unless DAQ restore is on. Tags with `sysType` device connection status get the numeric status (0, 3, 5) of another device through `setConnectionStatus`, fed by `setDeviceConnectionStatus` in `server/runtime/devices/index.js`. Polling interval defaults to 1000 ms. `isConnected()` is always true.

## Key source files

| File | Role |
|---|---|
| `server/runtime/devices/melsec/index.js` | MELSEC driver |
| `server/runtime/devices/adsclient/index.js` | Beckhoff ADS driver |
| `server/runtime/devices/bacnet/index.js` | BACnet driver |
| `server/runtime/devices/odbc/index.js` | ODBC connection holder |
| `server/runtime/devices/redis/index.js` | Redis driver |
| `server/runtime/devices/snmp/index.js` | SNMP driver |
| `server/runtime/devices/snmp/trap-receiver.js` | Shared trap listener |
| `server/runtime/devices/snmp/mib-store.js` | MIB name resolution |
| `server/runtime/devices/httprequest/index.js` | WebAPI driver |
| `server/runtime/devices/iothttp/index.js` | IoT HTTP driver |
| `server/runtime/devices/gpio/index.js` | GPIO driver |
| `server/runtime/devices/webcam/index.js` | Webcam driver |
| `server/runtime/devices/fuxaserver/index.js` | Internal server device |
