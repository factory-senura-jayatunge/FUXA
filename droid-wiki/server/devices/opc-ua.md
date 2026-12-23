# OPC UA

Active contributors: Umberto Nocelli, REVANTH MEDA

The OPC UA driver in `server/runtime/devices/opcua/index.js` is a `node-opcua` client. Unlike the polled drivers it creates one subscription per session and monitors every tag, then publishes the latest values on each polling tick. It is a protected path; see [Device drivers](index.md).

## Purpose

Connect to an OPC UA server with optional security policy and user credentials, monitor variable nodes, write values, and let the editor browse the address space.

## Key abstractions

| Name | File | Description |
|---|---|---|
| `OpcUAclient` | `server/runtime/devices/opcua/index.js` | Driver object. Holds `client`, `the_session`, `the_subscription`, `activeTags`, `tagsIdMap`. |
| `getEndPoints` | `server/runtime/devices/opcua/index.js` | Lists `endpointUrl`, `securityMode`, `securityPolicy` of a server; used by the connection dialog through `device-property`. |
| `browse` / `readAttribute` | `server/runtime/devices/opcua/index.js` | Browse children of a node (from `RootFolder`, following continuation points) and read `DataType`, `AccessLevel`, `UserAccessLevel`. |
| `OpcNode` | `server/runtime/devices/opcua/index.js` | Browse result entry: name, id, class, type, value, timestamp. |

## How it works

```mermaid
sequenceDiagram
    participant D as Device state machine
    participant O as OpcUAclient
    participant P as project DEVICESSECURITY
    participant S as OPC UA server
    D->>O: connect()
    O->>P: getProperty security
    O->>S: connect(endpoint) with securityMode and securityPolicy
    O->>S: createSession(userName, password)
    O->>S: createSubscription2(publishing = data.polling or 500)
    D->>O: polling()
    O->>S: monitor each tag (samplingInterval = data.polling or 1000, queueSize 1)
    S-->>O: changed notifications store rawValue
    D->>O: polling()
    O->>D: emit device-value:changed, addDaq
```

1. **Security.** Before connecting, the driver reads the device's security entry through `bindGetProperty` (stored in the project `DEVICESSECURITY` table). `mode.securityMode` and `mode.securityPolicy` configure the client; `uid` and `pwd` become the session identity.
2. **Session.** `keepalive_failure` and `connection_lost` call `disconnect()`, so the device state machine reconnects. OPC UA is excluded from the stale-read watchdog for this reason.
3. **Monitoring.** On the first poll after connect, `_startMonitor` monitors every tag not yet in `activeTags`. A `monitor()` call that does not settle in 10 s (`MONITOR_TIMEOUT_MS`) counts as failed. Tags that fail are retried every 30 s (`MONITOR_RETRY_MS`) while the rest keep publishing. Errors that match session or channel failures (`BadSession`, `BadSecureChannel`, `BadConnection` and similar) drop the session so the device reconnects instead of retrying on a dead session.
4. **Publishing.** Notifications only store raw values. Each `polling()` runs `_checkVarsChanged`, which composes values with `tagValueCompose`, emits them all and sends changed ones to DAQ.
5. **Writing.** `setValue` uses the tag's `dataType` if the editor stored one from a read, else maps the FUXA type; it applies `tagRawCalculator`, writes the `Value` attribute and returns `false` unless every status code is good.

## Integration points

- Created by `server/runtime/devices/device.js` for `OPCUA`; `node-opcua` is a plugin (`server/runtime/plugins/index.js`).
- Browse and attribute requests come from the editor via `device-browse` and `device-node-attribute` in `server/runtime/index.js`.
- Client: connection security list in `client/src/app/device/device-property/device-property.component.ts`; tag picker in `client/src/app/device/tag-property/tag-property-edit-opcua/tag-property-edit-opcua.component.ts`.

## Entry points for modification

- Subscription parameters: `_createSubscription` and `_monitor`.
- Monitoring recovery: `_startMonitor`. Tests: `server/test/devices/opcuaMonitor.test.js`.
- Writes and arrays: `server/test/devices/opcuaWrite.test.js`, `server/test/devices/opcuaArrays.test.js`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/devices/opcua/index.js` | Driver, endpoint discovery, browse |
| `server/runtime/project/index.js` | `getDeviceProperty` for security settings |
| `client/src/app/device/tag-property/tag-property-edit-opcua/tag-property-edit-opcua.component.ts` | Node browser in the editor |
