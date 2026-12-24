# Glossary

Terms used in the FUXA code and in this wiki, with the code that defines them.

| Term | Meaning | Where in code |
| --- | --- | --- |
| Project | Everything an engineer configures: devices, tags, views, alarms, texts, recipes, scripts. Saved in SQLite (`_appdata/project.fuxap.db`) and exported from the editor as a JSON file; the bundled demo is `server/project.demo.fuxap`. | `server/runtime/project/index.js`, `server/project.demo.fuxap` |
| View | One HMI screen: an SVG canvas with shapes and widgets bound to tags. | `client/src/app/_models/hmi.ts`, `client/src/app/fuxa-view/` |
| Card view | A view type (`cards`) that arranges cards in a resizable grid; each card shows a view, the alarm list, an iframe or a table. | `client/src/app/cards-view/`, `CardWidgetType` in `client/src/app/_models/hmi.ts` |
| Gauge, control, widget, shape | Drawable elements on a view. Controls are interactive (buttons, inputs, charts), shapes are SVG graphics, widgets are packaged SVG components. | `client/src/app/gauges/` |
| Device | A connection to a PLC or other data source, with a protocol type. | `server/runtime/devices/device.js`, `DeviceType` in `client/src/app/_models/device.ts` |
| Tag | One variable on a device (address, type, scaling). | `client/src/app/_models/device.ts` |
| FUXA server device | The built-in device that holds internal tags not tied to a PLC. | `server/runtime/devices/fuxaserver/` |
| DAQ | Data acquisition: logging tag values over time for charts and reports. | `server/runtime/storage/daqstorage.js` |
| Alarm | A condition on a tag. Levels are `highhigh`, `high`, `low` and `info`; `action` alarms run an action instead of showing a message. | `server/runtime/alarms/index.js` |
| Notification | An email (sent with nodemailer over the SMTP settings) for alarm changes, tag triggers or access events. | `server/runtime/notificator/`, `client/src/app/_models/notification.ts` |
| Recipe | A named set of tag values. Downloading writes the values to the PLC; uploading reads them back. Used for product changeover. | `server/runtime/recipes/recipe-service.js` |
| Changeover | Switching a line to another product by downloading a recipe. | `client/src/app/recipes/` |
| Script | JavaScript run on the server (`SERVER` mode) or in the browser (`CLIENT` mode). | `server/runtime/scripts/`, `ScriptMode` in `client/src/app/_models/script.ts` |
| Scheduler | Time-based events that set tags or run scripts. | `server/runtime/scheduler/scheduler-service.js` |
| Report | A scheduled PDF built from tag history and alarms. | `server/runtime/jobs/report.js`, `client/src/app/reports/` |
| Plugin | An optional npm package, mostly a device driver library such as `node-opcua` or `node-snap7`, or Node-RED, installed from the plugins page into the `_pkg` folder. | `server/runtime/plugins/` |
| Editor | The design-time UI for views and project settings. | `client/src/app/editor/` |
| Lab and tester | The lab page (`/lab`) shows the project views outside the editor. Its tester panel sets values of the bound tags in the browser only; nothing is written to devices. | `client/src/app/lab/`, `client/src/app/tester/` |
| AR marker | A marker that opens a view in the augmented-reality page. | `client/src/app/ar/` |
| Maps location | A marker on a map that can open a view, a page or a URL. | `client/src/app/maps/`, `client/src/app/_models/maps.ts` |
| rcgi | The client's resource layer that picks a backend (web API, demo, client-only) for project data. | `client/src/app/_services/rcgi/` |
| Settings | Server options (port, folders, security, DAQ store, SMTP). | `server/settings.default.js` |
| Protected paths | Files under the PLC driver and database layers that pull requests must not change without a maintainer label. | `.github/protected-paths.txt` |

See [Architecture](architecture.md) for how these pieces connect.
