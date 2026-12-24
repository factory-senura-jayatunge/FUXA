# Siemens S7

Active contributors: Umberto Nocelli, REVANTH MEDA

The S7 driver in `server/runtime/devices/s7/` talks to Siemens S7-300/400/1200/1500 and compatible PLCs. It uses the native `node-snap7` library by default and can switch per device to a pure-JavaScript driver based on `nodes7`. It is a protected path; see [Device drivers](index.md).

## Purpose

Read and write data block (DB) variables and the input, output and marker areas of a Siemens PLC.

## Directory layout

| File | Content |
|---|---|
| `server/runtime/devices/s7/index.js` | `S7client` on `node-snap7`, address parsing, `create()` that picks the driver |
| `server/runtime/devices/s7/nodes7.js` | `Nodes7S7` alternative driver on `nodes7` |
| `server/runtime/devices/s7/datatypes.js` | Codecs for `BOOL`, `BYTE`, `WORD`, `DWORD`, `CHAR`, `INT`, `DINT`, `REAL` |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `S7client` | `server/runtime/devices/s7/index.js` | snap7 driver. Connects with `ConnectTo(address, rack, slot)`. |
| `DbItem` / `DbItems` | `server/runtime/devices/s7/index.js` | One DB address (with a `BitMap` of bool tags) and the set of items of one DB. |
| `_getTagItem` | `server/runtime/devices/s7/index.js` | Parses a tag address into a DB item or a snap7 multi-var item. |
| `Nodes7S7` | `server/runtime/devices/s7/nodes7.js` | Same public interface, written in JavaScript, selected with `property.driver = "nodes7"`. |

## How it works

**Addresses.** `_getTagItem` uppercases the address and strips spaces:

| Address | Meaning |
|---|---|
| `DB10.DBX4.3` | DB 10, byte 4, bit 3 |
| `DB10.DBB4`, `DB10.DBW4`, `DB10.DBD4` | byte, word, double word in DB 10 |
| `IB0`, `EW2`, `ID4` | process inputs (`S7AreaPE`), German or English prefix |
| `QB0`, `AW2`, `QD4` | process outputs (`S7AreaPA`) |
| `MB0`, `MW2`, `MD4` | markers (`S7AreaMK`) |
| `I0.1`, `Q0.1`, `M10.0` | single bits in those areas |

Timers and counters (`T`, `Z`, `C`) return `null` and are not read.

**Rack and slot.** `connect()` parses `property.rack` and `property.slot` as non-negative integers (strings from a CSV import are accepted); if either is invalid the device reports `connect-failed`.

**Polling.** For each DB, `_readDB` issues one `DBRead` from the lowest start offset to the end of the highest item. Bool tags read the whole byte and extract their bit. Non-DB items go through `ReadMultiVars` in chunks of 20 (`MAX_MIX_ITEM`). All reads are awaited with `Promise.allSettled` so a native read is never still running when the driver disconnects. A snap7 error with TCP or ISO bits set (`err & 0x000FFFFF`) is treated as a lost connection: the driver disconnects, emits `connect-error` and clears values; other errors only log.

**Writing.** `setValue` runs `tagRawCalculator`, then `_writeVars` writes a DB item or a multi-var item. `toBoolean` converts values written to `BOOL` tags, so `true`, `'on'` and non-zero numbers set the bit.

```mermaid
graph TD
    A[create in s7/index.js] -->|property.driver = nodes7| B[Nodes7S7 in nodes7.js]
    A -->|default| C[S7client]
    C --> D[node-snap7 plugin]
    B --> E[nodes7 package.json dependency]
    C --> F[_readDB per DB]
    C --> G[_readVars chunks of 20]
    F --> H[device-utils tagValueCompose]
    G --> H
```

**nodes7 alternative.** The comment at the top of `server/runtime/devices/s7/nodes7.js` explains the reason: `node-snap7` is a native addon that can corrupt the heap and crash the whole server on repeated reconnects to an unstable PLC. The `nodes7` driver supports rack/slot or explicit TSAP (`tsapLocal`, `tsapRemote`, for LOGO!8), a `timeout`, and DB tags of types Bool, Byte, Int, Word, DInt, DWord, Real and Char. Non-DB areas are skipped with a warning. `nodes7` is a direct dependency in `server/package.json`, while `node-snap7` is a plugin in `server/runtime/plugins/index.js`.

## Integration points

- Created by `server/runtime/devices/device.js` for `SiemensS7`.
- The stale-read watchdog in `server/runtime/devices/device.js` was written with snap7 timeout loops in mind; enable it with `deviceStaleReadWatchdog`.
- Client tag editor: `client/src/app/device/tag-property/tag-property-edit-s7/tag-property-edit-s7.component.ts`.

## Entry points for modification

- Address syntax: `_getTagItem` in `server/runtime/devices/s7/index.js`.
- Error recovery: `_getReadErr` and `polling`. Tests: `server/test/devices/s7ReadRecovery.test.js`.
- Writes: `server/test/devices/s7Write.test.js`; connection parameters: `server/test/devices/s7ConnectionSettings.test.js`; nodes7: `server/test/devices/s7Nodes7.test.js`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/devices/s7/index.js` | snap7 driver and driver selection |
| `server/runtime/devices/s7/nodes7.js` | Pure-JS driver |
| `server/runtime/devices/s7/datatypes.js` | Type codecs bound to the snap7 client |
