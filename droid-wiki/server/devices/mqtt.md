# MQTT

Active contributors: Umberto Nocelli, Greg Carter

The MQTT driver in `server/runtime/devices/mqtt/index.js` connects FUXA to a broker as a client. Tags are topics: subscribed topics become tag values, and publish topics send values written by FUXA or values of other tags. The `mqtt` package is a direct dependency in `server/package.json`, so this driver needs no plugin. It is a protected path; see [Device drivers](index.md).

## Purpose

Subscribe to broker topics as tags, publish values on write, and publish JSON payloads assembled from other devices' tags.

## Key abstractions

| Name | File | Description |
|---|---|---|
| `MQTTclient` | `server/runtime/devices/mqtt/index.js` | Driver with a main `client` and a separate `browser` client for topic discovery. |
| `topicsMap` | `server/runtime/devices/mqtt/index.js` | Topic string to list of tags; several tags can read one topic. |
| `refTagToTopics` / `memoryTagToPublish` | `server/runtime/devices/mqtt/index.js` | Publish topics whose payload references other tags, and the last value of each referenced tag. |
| `getConnectionOptions` | `server/runtime/devices/mqtt/index.js` | Builds `mqtt.connect` options: `url` from `property.address`, keepalive 60 s, `reconnectPeriod: 0`. |
| `MAX_MQTT_PAYLOAD_SIZE` | `server/runtime/devices/mqtt/index.js` | 2 MiB; larger messages are ignored. |

## How it works

**Connect.** Options come from `property`; `connectTimeout` from `property.timeout` (default 10 s). The security entry from the project (`bindGetProperty`) adds `clientId`, `username`, `password` and TLS files `cert`, `pkey`, `caCert`, read from `<appDir>/_certificates` (set as `certificatesDir` by `server/runtime/devices/device.js`). On `connect`, the driver subscribes to every tag `address` and registers a `tag-value:changed` listener for publish-by-reference.

**Receive.** Each message sets `rawValue`, `timestamp` and `changed` on every tag of that topic. For a `json` tag with `options.subs` and a `memaddress`, the driver parses the payload and takes that one field. Values are not emitted per message: the next `polling()` composes all tags with `tagValueCompose`, emits them and sends changed values to DAQ.

**Publish.** A tag with `options.pubs` lists payload items. Items of type `value` hold the value written to this tag; items of type `tag` reference another tag id. During `load()`, each referenced id is announced with `tag-change:subscription`, so `server/runtime/index.js` re-emits `tag-value:changed` for it; when that value changes, the driver republishes the topics that reference it. `setValue` applies `tagRawCalculator` and publishes. The retain flag comes from `tag.options.retain` and defaults to `true`.

```mermaid
graph LR
    B[Broker] -->|message| M[MQTTclient topicsMap]
    M -->|polling| E[device-value:changed]
    E --> R[server/runtime/index.js]
    R -->|tag-value:changed| M
    W[setValue from client or script] --> M
    M -->|publish retain| B
    O[Other device tags] --> E
```

**Browse.** `browse(topic, callback)` opens a second client with the same credentials, subscribes to the requested topic (for example `#`) and streams each `{ topic, msg }` back through the socket callback to the editor's topic dialog.

Because `reconnectPeriod` is 0, the library does not reconnect on its own; the device state machine sees `isConnected()` false and reconnects. MQTT is still listed in `STALE_READ_SELF_MANAGED` in `server/runtime/devices/device.js`, so the stale-read watchdog leaves it alone, since a quiet topic is not a broken link.

## Integration points

- Client: `client/src/app/device/topic-property/topic-property.component.ts` edits subscribe and publish topics.
- `tag-change:subscription` and `tag-value:changed` events in `server/runtime/index.js`.
- See [Integrations](../../features/integrations.md) for other ways data leaves FUXA.

## Entry points for modification

- Payload parsing and publish: `_createSubscription`, `_publishValues`, `_createRefPublishReceiver`.
- Payload size: `server/test/devices/mqttPayloadLimit.test.js`.

## Key source files

| File | Role |
|---|---|
| `server/runtime/devices/mqtt/index.js` | Driver |
| `server/runtime/devices/device.js` | Sets `certificatesDir`, excludes MQTT from the watchdog |
| `client/src/app/device/topic-property/topic-property.component.ts` | Topic editor |
