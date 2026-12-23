# EtherNet/IP

Active contributors: Umberto Nocelli, REVANTH MEDA, Greg Carter

FUXA has three EtherNet/IP drivers, each on a different npm library: Allen-Bradley PCCC (`EthernetIP`), generic CIP (`GenericEthernetIP`) and Omron NJ/NX (`OmronEthernetIP`). All default to TCP port 44818 and are protected paths; see [Device drivers](index.md).

## Purpose

Read and write tags on Rockwell and Omron controllers and on generic EtherNet/IP adapters, including implicit IO assemblies.

## Directory layout

| Folder | `DeviceType` | Library | Lines |
|---|---|---|---|
| `server/runtime/devices/ethernetip/` | `EthernetIP` | `nodepccc` | 391 |
| `server/runtime/devices/genericethernetip/` | `GenericEthernetIP` | `st-ethernet-ip` | 1,039 |
| `server/runtime/devices/omron-ethernetip/` | `OmronEthernetIP` | `omron-ethernet-ip` | 310 |

All three libraries are plugins listed in `server/runtime/plugins/index.js`.

## Key abstractions

| Name | File | Description |
|---|---|---|
| `EthernetIPclient` | `server/runtime/devices/ethernetip/index.js` | PCCC driver for SLC 500, MicroLogix and ControlLogix/CompactLogix (per the file header). Tags are mapped by `address` in `itemsMap` and registered with `conn.addItems`. |
| `GenericEthernetIPclient` | `server/runtime/devices/genericethernetip/index.js` | CIP driver with three tag sources (`EnipTagType`): `symbolic` (0), `explicit` (1), `assemblyIO` (2). |
| `globalIOScanner` | `server/runtime/devices/genericethernetip/index.js` | One IO scanner shared by every generic EtherNet/IP device for implicit (UDP) IO connections. |
| `EnipTypes` | `server/runtime/devices/genericethernetip/index.js` | CIP type codes (`BOOL` 0xc1 ... `STRUCT` 0x02a0), mirrored by `EnipTypes` in `client/src/app/_models/device.ts`. |
| `OmronEthernetIPClient` | `server/runtime/devices/omron-ethernetip/index.js` | Wraps `OmronEipClient`; reads each tag with `readTag(address)`. |

## How it works

**Allen-Bradley PCCC.** `connect()` parses `host:port`; with `property.options` it adds a routing path `[0x01, 0x00, rack, slot]` for ControlLogix backplanes. `polling()` calls `_readValues()` (`readAllItems` in `nodepccc`) and composes each value with `tagValueCompose`.

**Generic CIP.** Each poll reads, in order:
1. IO input tags, copied from the in-memory values of their IO connection (no network request; the IO scanner receives them over UDP).
2. Explicit tags with `getOrSend` true, through `getAttributeSingle(class, instance, attribute, sendBuffer)`.
3. Symbolic tags, as a tag group first; if the controller rejects group reads, it falls back to one read per tag (`connSupportsTagGroup`).

With no tags and no IO connections, it reads controller properties to keep the session open. A read error starting with `TIMEOUT` marks the connection closed so the state machine reconnects. Writes go to `setAttributeSingle` for explicit tags (hex string payload), to the IO output buffer for assembly tags, and to `writeTag` for symbolic tags.

`browse()` opens a separate connection and returns `getControllerTagList`. `browseForDevices` listens for EtherNet/IP list-identity broadcasts on UDP port 51687 for 6.5 s; the manager can run it without an existing device through `Device.browseEthernetIPDevices`.

**Omron NJ/NX.** Reads tags one by one, tracking a `connectionVersion` so a poll that outlives a reconnect drops its results. The file header refers to an integration guide that is not in this repository.

```mermaid
graph TD
    E[Editor tag dialogs] -->|device-browse, device-find-devices| R[server/runtime/index.js]
    R --> M[devices manager]
    M --> G[GenericEthernetIPclient]
    G --> S[symbolic tags: readTagGroup or readTag]
    G --> X[explicit tags: getAttributeSingle]
    G --> I[assemblyIO tags: globalIOScanner UDP]
    M --> A[EthernetIPclient: nodepccc]
    M --> O[OmronEthernetIPClient: omron-ethernet-ip]
```

## Integration points

- Client tag editors: `client/src/app/device/tag-property/tag-property-edit-ethernetip/tag-property-edit-ethernetip.component.ts` and `client/src/app/device/tag-property/tag-property-edit-generic-ethernetip/tag-property-edit-generic-ethernetip.component.ts`; IO modules: `client/src/app/device/device-enipmodule/device-enipmodule.component.ts`.
- Socket events `device-browse` and `device-find-devices` in `server/runtime/index.js`.

## Entry points for modification

- Generic CIP: `_readValues`, `setValue` and `_connect` in `server/runtime/devices/genericethernetip/index.js`. Tests: `server/test/devices/genericEthernetIp.test.js`.
- PCCC write completion: `server/test/devices/pcccWriteCompletion.test.js`.
- Omron: `server/test/devices/omronEthernetip.test.js`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/devices/ethernetip/index.js` | Allen-Bradley PCCC driver |
| `server/runtime/devices/genericethernetip/index.js` | Generic CIP driver, IO scanner, discovery |
| `server/runtime/devices/omron-ethernetip/index.js` | Omron NJ/NX driver |
| `client/src/app/_models/device.ts` | `EnipTypes`, `EnipTagDataSourceType`, `EthernetIPModule` |
