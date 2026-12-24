# Reference

Lookup pages for settings, data shapes and third-party packages, plus a list of cleanup candidates found in the code.

| Page | What it covers |
| --- | --- |
| [Configuration](configuration.md) | Every server setting in `server/settings.default.js`, the `mysettings.json` overrides, environment variables, CLI flags and the Angular build environments in `client/src/environments/` |
| [Data models](data-models.md) | The project model (`client/src/app/_models/`), the SQLite tables created by the `*storage.js` modules, and the `.fuxap` project file |
| [Dependencies](dependencies.md) | Server and client npm packages grouped by purpose, and the driver libraries that are installed at runtime as plugins |
| [Cleanup opportunities](../cleanup-opportunities.md) | TODO markers, large files, dead code and old dependency lines |

## Upstream user guides

The `docs/` folder holds the upstream user documentation, built with MkDocs (`mkdocs.yml`). These pages describe the product from the engineer's side and complement this wiki:

| Topic | File |
| --- | --- |
| Install and run | `docs/Installing-and-Running.md`, `docs/Getting-Started.md` |
| Devices and tags | `docs/HowTo-Devices-and-Tags.md`, `docs/HowTo-ODBC.md`, `docs/HowTo-SNMP.md` |
| Drawing views | `docs/HowTo-View.md`, `docs/HowTo-UI-Layout.md`, `docs/HowTo-use-same-view.md`, `docs/HowTo-define-Shapes.md`, `docs/HowTo-animate-Pipe.md` |
| Binding controls and widgets | `docs/HowTo-bind-Controls.md`, `docs/HowTo-bind-Shapes.md`, `docs/HowTo-Widgets.md`, `docs/HowTo-Chart-Control.md` |
| Alarms, events, scripts | `docs/HowTo-setup-Alarms.md`, `docs/HowTo-configure-events.md`, `docs/HowTo-configure-Script.md` |
| Recipes and scheduler | `docs/HowTo-Recipes.md`, `docs/HowTo-Scheduler.md` |
| Integrations | `docs/HowTo-Node-Red.md`, `docs/HowTo-WebSockets.md` |
| Projects and settings | `docs/HowTo-save-load-Project.md`, `docs/Settings.md`, `docs/Tips-and-Tricks.md` |
| AR mode | `docs/ar-mode.md` |

For terms used across these pages see the [Glossary](../overview/glossary.md).
