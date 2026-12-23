# Lore

FUXA has been developed in public since 2019-03-09 and has grown from an Angular 5 editor with two PLC drivers into a SCADA/HMI with more than fifteen drivers, recipes, a scheduler, reports, AR markers and desktop packaging. This page dates the main eras from git history; the numbers behind it are in [By the numbers](by-the-numbers.md).

## Eras

### 2019 to 2020: first publication

- 2019-03-09: "Initial commit", "Starting project publication" and "Added angular dist folder". The first client was Angular 5.2 (`client/package.json`). Day-one code already included the editor (`client/src/app/editor/`), the view renderer (`client/src/app/fuxa-view/`), the lab (`client/src/app/lab/`), the device map and the S7 and OPC UA drivers (`server/runtime/devices/s7/`, `server/runtime/devices/opcua/`).
- 2020-01-15: JWT authentication added, configured through `secureEnabled` in the server settings.
- 2020-04-24: upgrade to Angular 6.
- 2020-05-16: Modbus driver (`server/runtime/devices/modbus/`).
- 2020-07-17 and 2020-07-28: alarms UI (`client/src/app/alarms/`) and the alarm manager (`server/runtime/alarms/`).
- 2020-10-09: BACnet driver. 2020-12-17: plugin loader (`server/runtime/plugins/`).

### 2021 to 2022: protocols and automation

- 2021-01-12: WebAPI driver (`server/runtime/devices/httprequest/`). 2021-02-27: MQTT. 2021-10-17: EtherNet/IP.
- 2021-05-11: first `Dockerfile`. 2021-12-10: first GitHub workflow in `.github/workflows/`.
- 2021-06-22: card views (`client/src/app/cards-view/`).
- 2022-01-03: notifications (`server/runtime/notificator/`). 2022-01-30 and 2022-02-17: scripts in the client and server (`client/src/app/scripts/`, `server/runtime/scripts/`).
- 2022-05-26: InfluxDB storage. 2022-06-22: reports UI. 2022-08-02: jobs (`server/runtime/jobs/`), which generate the reports.
- 2021-09-26 to 2022-11-09: Angular climbed from 7 to 11.

### 2023 to 2024: framework catch-up and databases

- 2023-02-23 to 2023-03-08: Angular 12, 13 and 14 in two weeks.
- 2024-01-04: ODBC driver, followed by ODBC install helpers in `odbc/` on 2024-04-05. 2024-02-20: TDengine storage.
- 2024-06-27: Angular 15.
- 2024-11-09: the report service is rewritten in TypeScript (`server/api/reports/reports.service.ts`, compiled into `server/dist/`).
- 2024-11-19: the mocha suite in `server/test/` starts.
- 2024 is the busiest year on record with 741 commits.

### 2025: hardware, scheduling and packaging

- 2025-01-31: maps and locations (`client/src/app/maps/`).
- 2025-03-02, 2025-03-09, 2025-03-20: GPIO, webcam and ADS (Beckhoff) drivers. 2025-08-13: MELSEC.
- 2025-06-09: Angular 16.
- 2025-10-14: scheduler service (`server/runtime/scheduler/`).
- 2025-10-26: Node-RED integration (`server/integrations/node-red/`, `node-red/`).
- 2025-11-14: Electron app (`app/electron/`). 2025-12-13: API keys (`server/runtime/apikeys/`). 2025-12-30: Redis driver.

### 2026: Angular 18, recipes and tests

- 2026-01-08 and 2026-02-08: Angular 17 and 18.
- 2026-02-21: mkdocs user documentation in `docs/`. 2026-03-03: QuestDB storage. 2026-03-15: headless packaging (`app/headless/`).
- 2026-05-21: AR markers (`client/src/app/ar/`). 2026-06-05: Omron EtherNet/IP driver.
- 2026-09-23: recipes, with download to and upload from the PLC (`server/runtime/recipes/`, `client/src/app/recipes/`). See [Recipes](features/recipes.md).
- 2026-09-30: client tests in `client/test/`.
- 2026-10-08: generic EtherNet/IP. 2026-10-25: SNMP. 2026-12-05: IoT HTTP driver (`server/runtime/devices/iothttp/`).
- 2026-12-06: Node-RED becomes an optional plugin. 2026-12-13: read/write permissions on tags and devices (`server/runtime/devices/tag-permission.js`).

### 2026-12-18: this fork

This fork added `AGENTS.md`, the CI workflow `.github/workflows/ci.yml` and the protected-paths check (`.github/protected-paths.txt`, `.github/scripts/check-protected-paths.sh`) on 2026-12-18 (PR #1), then pinned runners to ubuntu-24.04 (#5) and made checkout retry with a blobless fetch (#6) the same day. The same day, #8 added the notification store (`server/runtime/notificator/notifystorage.js`) to the protected paths and made the check default to `origin/master`. On 2026-12-21, #7 added `.github/workflows/droid-wiki-refresh.yml`, which regenerates this wiki on every push to `master` (see [Tooling](how-to-contribute/tooling.md#wiki-refresh)). Its first run uploaded to Factory but failed the GitHub wiki sync for lack of a Git author, so #11 added a step that sets the `github-actions[bot]` identity the same day. Later that day #12 moved the GitHub wiki sync out of the read-only agent job into the `wiki-publish` job, which holds write access and pushes with `GITHUB_TOKEN`; the agent job now uploads to Factory only. On 2026-12-23, #13 fixed the protected-paths job for pushes to `master`: a push has no labels, so an approved change passed on its pull request and then failed after merge. The job now looks up the merged pull request through the GitHub API and accepts its `protected-paths-approved` label. See [Development workflow](how-to-contribute/development-workflow.md).

## Longest-standing features

These areas exist since 2019-03-09 and are still in the tree: the SVG editor, the view renderer, the lab, the device list and map (`client/src/app/device/`), the socket.io client in `client/src/app/_services/hmi.service.ts`, and the S7 and OPC UA drivers. Modbus (2020-05-16) and alarms (2020-07) are the next oldest.

## Removed and replaced

| Removed | Dates | What happened |
|---|---|---|
| client/src/app/dynamic | 2019-03-09 to 2020-01-15 | removed in the JWT authentication commit |
| 68 gauge files in `client/src/app/gauges/` | 2020-02-21 | replaced by user shapes under `client/src/assets/lib/svgeditor/shapes`; the commit notes it broke compatibility with project version 1.0.3 |
| client/src/app/events-view | 2021-12-08 | replaced by the logs view (`client/src/app/logs-view/`) |
| server/_widgets (94 dynamic SVG widgets) | 2024-10-04 to 2025-04-13 | replaced by a widgets kiosk that loads widgets from frangoteam.org |
| Unused Angular unit tests | 2025-04-17 | "refactor: remove unit test (not used)" |
| server/runtime/devices/adapter | 2025-05-09 | "WIP remove device adapter" |

## Major rewrites

The client went through thirteen Angular major upgrades. Dates are the first commit that set each version in `client/package.json`:

| Angular | First set | Angular | First set |
|---|---|---|---|
| 5 | 2019-03-09 | 12 | 2023-02-23 |
| 6 | 2020-04-24 | 13 | 2023-02-26 |
| 7 | 2021-09-26 | 14 | 2023-03-08 |
| 8 | 2022-08-31 | 15 | 2024-06-27 |
| 9 | 2022-09-08 | 16 | 2025-06-09 |
| 10 | 2022-11-02 | 17 | 2026-01-08 |
| 11 | 2022-11-09 | 18 | 2026-02-08 |

Several upgrades were done on branches and merged back, so `client/package.json` history shows the version moving back and forth (for example between 14 and 15 from June 2024 to May 2025) before it settled.

## Growth trajectory

Commits per year rose from 80 in 2019 to 446 in 2022, dipped to 374 in 2023, peaked at 741 in 2024 and stayed near 500 in 2025 and 2026. New drivers arrive at a steady pace of one to four a year, and since 2024 the project has added test suites (server in 2024, client in 2026) alongside features.
