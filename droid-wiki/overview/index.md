# FUXA overview

FUXA is a web-based SCADA and HMI. A Node.js server talks to PLCs and other field devices, keeps tag history, raises alarms and runs scripts, and an Angular client lets engineers draw process screens and lets operators run them in a browser.

## What it does

- **Connects to devices.** The server polls or subscribes to Modbus RTU/TCP, Siemens S7, OPC UA, EtherNet/IP (Allen-Bradley, Omron and generic), MELSEC, Beckhoff ADS, BACnet, MQTT, ODBC, Redis, SNMP, HTTP (WebAPI and IoT HTTP), Raspberry Pi GPIO and webcams. The drivers live in `server/runtime/devices/`. See [Device drivers](../server/devices/index.md).
- **Stores history.** Tag values can be logged (DAQ) to SQLite, InfluxDB, QuestDB or TDengine through `server/runtime/storage/`. See [Storage](../server/storage.md) and [Historical data and charts](../features/historical-data.md).
- **Draws operator screens.** Engineers build views in the editor (`client/src/app/editor/`) from shapes, controls and widgets (`client/src/app/gauges/`) and bind them to tags. At runtime the same views render in the browser through `client/src/app/fuxa-view/`. See [Views and widgets](../features/views-and-widgets.md) and [Operator screens](../features/operator-screens.md).
- **Runs plant logic.** Alarms (`server/runtime/alarms/`), notifications, recipes (`server/runtime/recipes/`), server-side scripts (`server/runtime/scripts/`), a scheduler and reports run inside the server runtime.

## Who uses it

- **Engineers** configure devices and tags, draw views, define alarms, recipes and scripts in the editor (`/editor`, `/device`, `/alarms`, `/recipes`, `/scripts` routes in `client/src/app/app.routing.ts`).
- **Operators** use the runtime screens (`/home` and `/home/:viewName`), acknowledge alarms, run recipe changeovers and read reports.
- **Integrators** use the REST API under `/api`, socket.io events, Node-RED (`node-red/node-red-contrib-fuxa/`) and plugins.

## About this fork

This repository is a fork of [frangoteam/FUXA](https://github.com/frangoteam/FUXA) used for shop-floor change requests: requests arrive as GitHub issues and become specs and pull requests. The fork adds `AGENTS.md`, a CI workflow (`.github/workflows/ci.yml`) and a protected-paths check (`.github/protected-paths.txt`, `.github/scripts/check-protected-paths.sh`). The PLC driver layer and the database layer are protected: screens and services reach them only through the runtime services. See [How to contribute](../how-to-contribute/index.md).

## Quick links

| Topic | Page |
| --- | --- |
| How the pieces fit | [Architecture](architecture.md) |
| Build, run and test | [Getting started](getting-started.md) |
| Terms | [Glossary](glossary.md) |
| Recipe, alarm and view screens and the code behind them | [Operator screens](../features/operator-screens.md) |
| Server internals | [Server](../server/index.md) |
| Angular app | [Client](../client/index.md) |
| REST and socket.io | [API](../api/index.md) |
| Settings | [Configuration](../reference/configuration.md) |
