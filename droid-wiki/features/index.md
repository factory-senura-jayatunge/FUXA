# Features

These pages follow each user-facing feature of FUXA from the Angular screen in `client/src/app/`, through the REST router in `server/api/` and the socket.io handlers in `server/runtime/index.js`, down to the runtime service in `server/runtime/` that does the work. Start with operator screens for what an operator sees, then open the feature you need. For the overall structure see [Architecture](../overview/architecture.md), and for terms see the [Glossary](../overview/glossary.md).

| Page | What it covers |
|---|---|
| [Operator screens](operator-screens.md) | The screens used while a plant runs: recipe list with download and upload progress, alarm panel and history, and HMI views. |
| [Views and widgets](views-and-widgets.md) | How views are drawn in the editor and rendered at runtime, and how widgets bind to tags, animate and write values. |
| [Recipes](recipes.md) | Recipe types and instances, download to and upload from the PLC with progress and cancel, import and export. |
| [Alarms and notifications](alarms-and-notifications.md) | Alarm levels and state machine, acknowledge and history, alarm actions, mail and webhook notifications. |
| [Historical data and charts](historical-data.md) | DAQ logging of tag values, history queries over REST and `daq-query`, trend charts, bar and pie graphs. |
| [Scripts](scripts.md) | Server and client scripts, scheduling, system functions such as `$getTag` and `$setTag`, run authorization. |
| [Scheduler](scheduler.md) | A view widget and server service that switch tags on and off by weekly or monthly calendar slots. |
| [Reports](reports.md) | Daily, weekly or monthly PDF reports built from tag and alarm history, stored and optionally emailed. |
| [Users and permissions](users-and-permissions.md) | Optional security: JWT sign-in, guest access, and group bits or roles that limit views, devices, tags, scripts and schedulers. |
| [Integrations](integrations.md) | Embedded Node-RED, runtime plugins, API keys, HTTP device drivers and ODBC driver helpers. |
| [AR markers and maps](ar-and-maps.md) | QR-code AR markers scanned with the camera, and map views whose locations open cards, pages or URLs. |
