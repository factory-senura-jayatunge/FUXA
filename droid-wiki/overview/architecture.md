# Architecture

FUXA is one Node.js process plus a browser app. The server owns every connection to field devices and every database; the Angular client only talks to the server, over REST (`/api`) and socket.io.

## Components

```mermaid
graph LR
    subgraph Browser
        Editor[Editor screens<br/>client/src/app/editor]
        Operator[Operator screens<br/>home, alarms, recipes, reports]
        Hmi[HmiService<br/>socket.io client]
        Rcgi[rcgi resource services<br/>REST client]
    end
    subgraph Server["Node.js server (server/main.js)"]
        Api[REST API<br/>server/api]
        Runtime[Runtime<br/>server/runtime/index.js]
        Services[Runtime services<br/>alarms, recipes, scripts,<br/>scheduler, jobs, users]
        Devices[Device drivers<br/>server/runtime/devices]
        Storage[Storage<br/>server/runtime/storage<br/>+ SQLite stores]
    end
    PLC[(PLCs and field devices)]
    DB[(SQLite / InfluxDB /<br/>QuestDB / TDengine)]
    Editor --> Rcgi
    Operator --> Hmi
    Operator --> Rcgi
    Rcgi -->|HTTP /api| Api
    Hmi -->|socket.io| Runtime
    Api --> Services
    Runtime --> Services
    Services --> Devices
    Services --> Storage
    Devices --> PLC
    Storage --> DB
```

## Startup

`server/main.js` parses command-line options, loads `server/settings.default.js` merged with the user settings file, and creates the HTTP or HTTPS server. It mounts an Express app that serves the prebuilt client from `client/dist`, attaches socket.io at `<base path>/socket.io`, optionally mounts Swagger UI and Node-RED (`server/integrations/node-red`), and then initialises the runtime and the API. The server listens on `uiPort` (1881 by default, or the `PORT` environment variable).

`server/runtime/index.js` brings up the runtime services in this order: DAQ storage, scheduler storage and service, recipe storage and service, plugins, API keys, users, the project, then the alarm manager, notificator, scripts manager, jobs manager and the device drivers. It reports `init-runtime-ok` once plugins, users and the project are loaded. Details are in [Runtime core](../server/runtime-core.md).

## Layers

| Layer | Code | Notes |
| --- | --- | --- |
| Client | `client/src/app/` | Angular app with editor and operator screens. See [Client](../client/index.md). |
| Transport | `server/api/`, `server/runtime/index.js` | REST routers per domain; socket.io handlers for live values, device status, alarms, recipe progress. See [API](../api/index.md). |
| Runtime services | `server/runtime/alarms/`, `server/runtime/recipes/recipe-service.js`, `server/runtime/scripts/`, `server/runtime/scheduler/`, `server/runtime/jobs/`, `server/runtime/users/`, `server/runtime/project/index.js` | Business logic. The only code that calls the drivers and stores. |
| Device drivers (protected) | `server/runtime/devices/` | One folder per protocol. See [Device drivers](../server/devices/index.md). |
| Database (protected) | `server/runtime/storage/` and the `*storage.js` SQLite stores | Tag history and the project, user, alarm, recipe, API key and scheduler tables. See [Storage](../server/storage.md). |

## Data flows

**Live values.** A driver reads a tag, the device layer emits `device-value:changed` on the runtime event bus, and `server/runtime/index.js` pushes `device-values` to subscribed sockets. `client/src/app/_services/hmi.service.ts` receives it and updates bound widgets.

**Writes from a screen.** A widget calls `HmiService`, which emits `device-values` with `cmd: 'set'`. The runtime checks write authorization and tag permissions (`server/runtime/devices/tag-permission.js`) before calling `devices.setDeviceValue`.

**Configuration.** The editor saves the project through REST (`server/api/projects/`), which the project service (`server/runtime/project/index.js`) persists in SQLite and applies to the running drivers.

## Languages

Most server code is JavaScript (about 67k lines across the repo), with a few TypeScript files (reports) compiled into `server/dist` by `tsc`. The client is TypeScript (about 57k lines), HTML templates (about 17.5k lines) and SCSS. See [By the numbers](../by-the-numbers.md).
