# By the numbers

Data collected on 2026-12-24 from branch master. These figures describe the size, activity and shape of the FUXA repository; they come from `git ls-files`, `wc -l` and `git log` and are meant as orientation, not as a quality score. See [Lore](lore.md) for the history behind the numbers and [Architecture](overview/architecture.md) for what the directories contain.

## Size

The line counts cover 1,451 tracked files. Excluded from the count: the committed build output in `client/dist/` and `server/dist/` (345 tracked files), 32 minified `*.min.*` files, the three lock files (`client/package-lock.json`, `server/package-lock.json`, `app/electron/package-lock.json`), anything under node_modules, and this wiki.

| Language | Files | Lines |
|---|---|---|
| JavaScript (`.js`) | 272 | 67,079 |
| TypeScript (`.ts`) | 299 | 57,147 |
| JSON | 30 | 28,625 |
| HTML templates | 226 | 17,550 |
| SCSS | 126 | 13,359 |
| CSS | 58 | 3,353 |
| Markdown | 38 | 3,203 |
| CommonJS tests (`.cjs`) | 26 | 3,119 |
| YAML (`.yml`, `.yaml`) | 17 | 2,070 |
| Shell | 3 | 236 |

The JavaScript total includes vendored libraries under `client/src/assets/lib/` (for example `client/src/assets/lib/svg/svg.js` at 5,572 lines). Most of the JSON lines are translation files in `client/src/assets/i18n/` and the demo data in `server/project.demo.fuxap` is counted separately (4 `.fuxap` files, 438 lines). Image and font assets (215 SVG, 45 GIF, 34 PNG, fonts) are tracked but not counted as code.

```mermaid
xychart-beta horizontal
    title "Lines by language (thousands)"
    x-axis ["JavaScript", "TypeScript", "JSON", "HTML", "SCSS", "CSS", "Markdown", "CJS tests", "YAML"]
    y-axis "Lines (k)" 0 --> 70
    bar [67.1, 57.1, 28.6, 17.6, 13.4, 3.4, 3.2, 3.1, 2.1]
```

### Source, test and config files

| Kind | Files | Rule used |
|---|---|---|
| Source | 853 | `.js`, `.ts`, `.html`, `.scss`, `.css`, `.cjs`, `.sh` outside the test directories |
| Tests | 162 | everything under `server/test/` (134) and `client/test/` (28) |
| Config | 56 | `.json`, `.yml`/`.yaml`, `.ini`, `.txt`, `.gitignore`, `.editorconfig`, `Dockerfile` |
| Docs | 35 | Markdown outside the test directories |
| Assets and other | 345 | images, fonts, SVG shapes, `.fuxap` projects |

There are no Angular `*.spec.ts` files; client tests are `node --test` files in `client/test/`. See [Testing](how-to-contribute/testing.md).

## Activity

3,143 commits since the initial commit on 2019-03-09. The repository has no tags.

| Year | Commits |
|---|---|
| 2019 | 80 |
| 2020 | 161 |
| 2021 | 329 |
| 2022 | 446 |
| 2023 | 374 |
| 2024 | 741 |
| 2025 | 522 |
| 2026 (to 2026-12-24) | 490 |

```mermaid
xychart-beta
    title "Commits per month, last 12 months"
    x-axis ["2026-01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12*"]
    y-axis "Commits" 0 --> 120
    bar [29, 47, 44, 25, 40, 17, 26, 9, 22, 107, 91, 33]
```

December 2026 (`12*`) is partial, up to 2026-12-24. October and November 2026 were the busiest months of the year, when recipes, SNMP, generic EtherNet/IP and the client test suite landed.

### Churn hotspots, last 90 days

241 commits in the last 90 days (build output in `client/dist/` and this wiki are left out of the tables). A file counts once per commit that touched it.

| Directory | File changes |
|---|---|
| `client/src/app/device/` | 68 |
| `client/src/app/gauges/` | 62 |
| `server/runtime/devices/` | 60 |
| `server/test/devices/` | 52 |
| `client/test/` | 34 |
| `server/test/authorization/` | 31 |
| `server/integrations/node-red/` | 30 |
| `client/src/app/editor/` | 23 |
| `client/src/app/_models/` | 22 |
| `server/test/storage/` | 20 |

| File | Commits touching it |
|---|---|
| `client/package.json` | 39 |
| `server/package.json` | 28 |
| `client/src/assets/i18n/en.json` | 17 |
| `client/src/assets/i18n/pt.json` | 10 |
| `server/runtime/index.js` | 9 |
| `client/src/app/device/device-property/device-property.component.ts` | 9 |
| `client/src/app/_models/device.ts` | 9 |
| `server/runtime/devices/device.js` | 7 |
| `server/api/recipes/index.js` | 6 |

The build output in `client/dist/` was touched by 23 commits (138 file changes) in this window because production builds are committed (see [Fun facts](fun-facts.md)).

### Bot-attributed commits

78 of 3,143 commits (2.5%) are authored or co-authored by a bot account. 67 are authored by `dependabot[bot]` and 1 by `github-actions[bot]`; 38 commits carry a `Co-authored-by: dependabot[bot]` trailer, and 9 commits carry a `factory-droid[bot]` trailer, some of them on commits already counted. No commits name Copilot. This is a lower bound: commits made with a tool but without a bot author or trailer are not detectable from history.

## Complexity

Average lines per code file (`.js`, `.ts`, `.html`, `.scss`, `.css`, `.cjs`) by directory:

| Directory | Files | Lines | Average |
|---|---|---|---|
| `server/runtime/` | 63 | 27,213 | 432 |
| `app/electron/` | 5 | 1,348 | 270 |
| `server/api/` | 18 | 4,266 | 237 |
| `server/test/` | 133 | 21,266 | 160 |
| `client/src/` | 676 | 99,291 | 147 |
| `client/test/` | 24 | 2,899 | 121 |
| `server/integrations/` | 42 | 2,778 | 66 |
| `node-red/node-red-contrib-fuxa/` | 39 | 1,535 | 39 |

`server/main.js` alone is 683 lines. Server runtime files are about three times the size of a typical client file because each driver and service is one `index.js`, while Angular splits a component into `.ts`, `.html` and `.scss`.

Largest code files:

| File | Lines | Note |
|---|---|---|
| `client/src/assets/lib/svg/svg.js` | 5,572 | vendored |
| `client/src/assets/lib/nouislider/nouislider.js` | 2,402 | vendored |
| `client/src/app/_helpers/define.ts` | 2,243 | first-party constants and widget definitions |
| `client/src/app/gauges/controls/html-scheduler/scheduler/scheduler.component.ts` | 2,230 | |
| `client/src/app/gauges/controls/html-scheduler/scheduler/scheduler.component.scss` | 2,032 | |
| `client/src/app/editor/editor.component.ts` | 1,815 | |
| `server/runtime/scheduler/scheduler-service.js` | 1,703 | |
| `client/src/app/_services/project.service.ts` | 1,560 | |
| `client/src/app/fuxa-view/fuxa-view.component.ts` | 1,385 | |
| `server/runtime/project/index.js` | 1,383 | |
| `client/src/app/_models/device.ts` | 1,299 | |
