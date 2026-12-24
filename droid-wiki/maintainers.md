# Maintainers

Who has recently worked on each part of FUXA, from `git log master`. The repository has no `CODEOWNERS` file, so this table is the closest thing to an ownership map; changes to protected paths also follow the rules in `AGENTS.md` (see [How to contribute](how-to-contribute/index.md)).

Contributors are the top committers to each path since 2025-06-01, most active first. Bot accounts are excluded and aliases are merged ("unocelli" and "Umberto Nocelli" are one person, as are "Matthew Reed", "MatthewReed303" and "matt303"). Last activity is the latest non-bot commit to the path, relative to 2026-12-18.

| Subsystem | Paths | Recent contributors | Last activity |
|---|---|---|---|
| Device drivers | `server/runtime/devices/` | Umberto Nocelli, REVANTH MEDA, Matthew Reed, Sined216 | 5 days ago (2026-12-13) |
| Tag history storage | `server/runtime/storage/` | REVANTH MEDA, Umberto Nocelli, Veikko Jääskeläinen | 19 days ago (2026-11-29) |
| Alarm manager | `server/runtime/alarms/` | Umberto Nocelli, REVANTH MEDA | 47 days ago (2026-11-01) |
| Recipe service | `server/runtime/recipes/` | Jordi, REVANTH MEDA, Ali Assar, Umberto Nocelli | 5 days ago (2026-12-13) |
| Scheduler | `server/runtime/scheduler/` | Umberto Nocelli | 31 days ago (2026-11-17) |
| Scripts | `server/runtime/scripts/` | Umberto Nocelli, REVANTH MEDA | 38 days ago (2026-11-10) |
| Jobs and reports | `server/runtime/jobs/` | REVANTH MEDA, Umberto Nocelli, Matthew Reed | 43 days ago (2026-11-05) |
| Users | `server/runtime/users/` | Umberto Nocelli | 44 days ago (2026-11-04) |
| REST API | `server/api/` | Umberto Nocelli, Matthew Reed | 5 days ago (2026-12-13) |
| Editor | `client/src/app/editor/` | Umberto Nocelli, timmpo, Veikko Jääskeläinen, Josh K | 2 days ago (2026-12-16) |
| Gauges and widgets | `client/src/app/gauges/` | Umberto Nocelli, REVANTH MEDA, Veikko Jääskeläinen, Matthew Reed | today (2026-12-18) |
| Alarms UI | `client/src/app/alarms/` | Umberto Nocelli, VectorPeak, prashantmavani0706, Matthew Reed | 48 days ago (2026-10-31) |
| Recipes UI | `client/src/app/recipes/` | Jordi, Ali Assar | 19 days ago (2026-11-29) |
| Reports UI | `client/src/app/reports/` | Umberto Nocelli | 10 months ago (2026-02-18) |
| Device UI | `client/src/app/device/` | Umberto Nocelli, REVANTH MEDA, Rodrigo Vieira Batista, Maicon lima | 5 days ago (2026-12-13) |
| Electron app | `app/electron/` | Matthew Reed, Umberto Nocelli | 101 days ago (2026-09-08) |
| Docker and workflows | `Dockerfile`, `.github/workflows/` | Umberto Nocelli, Matthew Reed, factory-senura-jayatunge | 2026-12-21 |
| User docs | `docs/` | Umberto Nocelli, Andrew Hathaway | 21 days ago (2026-11-27) |

## Notes

- Umberto Nocelli is the original author and appears in every subsystem except the recipes UI.
- The recipe feature is the youngest server subsystem (added 2026-09-23 by Jordi), so few people have worked on it yet; see [Recipes](features/recipes.md).
- The commits on 2026-12-18 to `client/src/app/gauges/` and `.github/workflows/` come from this fork (the `AGENTS.md`, CI and widget-binding changes described in [Lore](lore.md)).
- Dependabot also updates `app/electron/` (last on 2026-10-11) and the package manifests; those commits are excluded above. See [By the numbers](by-the-numbers.md) for the bot share.
