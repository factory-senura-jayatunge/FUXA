# Modbus

Active contributors: Umberto Nocelli, rikugun, Greg Carter

The Modbus driver in `server/runtime/devices/modbus/` is a Modbus master for both `ModbusRTU` and `ModbusTCP` devices, built on the `modbus-serial` library. It groups tags into block reads per register area and supports serial, ASCII, UDP, RTU-over-TCP and Telnet transports plus shared sockets. It is a protected path; see [Device drivers](index.md).

## Purpose

Read coils, discrete inputs, input registers and holding registers from PLCs and meters, convert them to tag values, and write coils and holding registers.

## Directory layout

| File | Content |
|---|---|
| `server/runtime/devices/modbus/index.js` | `MODBUSclient` driver, `ModbusTypes`, memory grouping, transports |
| `server/runtime/devices/modbus/datatypes.js` | Parsers and formatters per data type, word swaps |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `MODBUSclient` | `server/runtime/devices/modbus/index.js` | Driver object created by `create()`. `init(type)` sets RTU (0) or TCP (1); `server/runtime/devices/device.js` calls it before each connect. |
| `ModbusMemoryAddress` | `server/runtime/devices/modbus/index.js` | Area bases: coils `0`, discrete inputs `100000`, input registers `300000`, holding registers `400000`. A tag stores the base in `memaddress` and a 1-based `address`. |
| `MemoryItems` / `MemoryItem` | `server/runtime/devices/modbus/index.js` | A read block (`Start`, `MaxSize`, `Items`) and one register position that can carry several tags. |
| `ModbusOptionType` | `server/runtime/devices/modbus/index.js` | `SerialPort`, `RTUBufferedPort`, `AsciiPort`, `TcpPort`, `UdpPort`, `TcpRTUBufferedPort`, `TelnetPort` |
| `ModbusReuseModeType` | `server/runtime/devices/modbus/index.js` | `Reuse` (share one socket) and `ReuseSerial` (share and serialize with a mutex) |
| datatypes | `server/runtime/devices/modbus/datatypes.js` | `Bool`, `Int16`, `UInt16`, `Int32`, `UInt32`, `Float32`, `Float64`, `Int64`, little-endian (`...LE`) and mid-little-endian (`...MLE`) variants, `String` |

## How it works

**Load.** `load()` turns each tag into a zero-based offset (`address - 1`). Default mode groups tags by area and by blocks of 100 registers (`TOKEN_LIMIT`), so each group is one read covering from the lowest to the highest offset. If `property.options` is set, a second map (`mixItemsMap`) is used instead: tags are sorted by absolute address and split into contiguous ranges, so gaps are not read.

**Connect.** RTU requires `baudrate`, `databits`, `stopbits` and `parity`; TCP takes `host:port` in `property.address` (port 502 by default). The unit id comes from `property.slaveid`, the request timeout from `property.timeout` (default 2000 ms).

**Poll.** For each block, `_readMemory` calls `readCoils`, `readDiscreteInputs`, `readInputRegisters` or `readHoldingRegisters`, then waits `property.delay` ms (default 10) before the next block. Raw values are divided by the tag's `divisor`, passed through `tagValueCompose`, emitted, and historized when `tagDaqToSave` says so. If a poll is still running when the next one starts, an overload counter grows; at 3 the client socket is closed so the device reconnects.

**Write.** `setValue` applies `tagRawCalculator`, multiplies by the divisor, then formats with the data type or, when the tag has `scaleWriteFunction`, runs that script; the script may return a number or an even-length byte array that is written as is. Coils use `writeCoil`. Holding registers use `writeRegister` (FC6) for one register and `writeRegisters` (FC16) for longer values or when `property.forceFC16` is set. Writes to discrete inputs and input registers are rejected.

```mermaid
graph LR
    A[Device polling timer] --> B[MODBUSclient.polling]
    B --> C{socketReuse?}
    C -- ReuseSerial --> D[runtime.socketMutex acquire]
    C -- no --> E[_polling]
    D --> E
    E --> F[_readMemory per block]
    F --> G[modbus-serial client]
    E --> H[_updateVarsValue]
    H --> I[device-utils tagValueCompose]
    H --> J[device-value:changed]
```

**Shared connections.** With `property.socketReuse`, TCP devices with the same `address` share a `net.Socket` from `runtime.socketPool`; with `ReuseSerial` they also share an `async-mutex` `Mutex` from `runtime.socketMutex`, acquired around every poll and write. Both maps are created in `server/runtime/index.js`. This lets several Modbus slave ids sit behind one gateway or one serial port.

## Integration points

- Created by `server/runtime/devices/device.js` for `ModbusRTU` and `ModbusTCP`; `modbus-serial` is a plugin (`server/runtime/plugins/index.js`).
- Write scale scripts run through `runtime.scriptsMgr` ([Scripts](../../features/scripts.md)).
- Client tag editor: `client/src/app/device/tag-property/tag-property-edit-modbus/tag-property-edit-modbus.component.ts`; `ModbusTagType`, `ModbusOptionType` and `ModbusReuseModeType` are mirrored in `client/src/app/_models/device.ts`.

## Entry points for modification

- New data type: add a generator entry in `server/runtime/devices/modbus/datatypes.js` and the matching value in `ModbusTagType` on the client. Tests: `server/test/devices/modbusDatatypes.test.js`.
- Write behavior: `setValue` and `_writeMemory`. Tests: `server/test/devices/modbusWrite.test.js`, `server/test/devices/modbusScriptBytes.test.js`.
- Read errors: `server/test/devices/modbusReadErrors.test.js`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/devices/modbus/index.js` | Driver |
| `server/runtime/devices/modbus/datatypes.js` | Type codecs |
| `server/runtime/devices/device.js` | Calls `init(ModbusTypes.RTU or TCP)` before connect |
| `server/runtime/index.js` | Owns `socketPool` and `socketMutex` |
