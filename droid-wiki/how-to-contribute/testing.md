# Testing

FUXA has two test suites: server tests with mocha, chai and sinon in `server/test/`, and client tests with Node's built-in `node:test` runner in `client/test/`. CI runs both on every pull request (see [Development workflow](development-workflow.md#6-ci)). New behavior in this fork ships with tests.

## Quick reference

| What | Command (from repo root) |
|---|---|
| All server tests | `cd server && npm test` |
| One server file | `cd server && npx mocha --timeout 10000 test/recipes/recipeService.test.js` |
| Server tests by name | `cd server && npx mocha --recursive --ignore 'test/.simulator/**' --timeout 10000 --grep "coerceValue"` |
| All client tests, minus known failures | `cd client && ../.github/scripts/run-client-tests.sh` |
| One client file | `cd client && node --test test/input-confirm.test.cjs` |
| Named client test | `cd client && npm run test:tag-paste` (other `test:*` scripts are in `client/package.json`) |
| Browser for the SVG tests (once) | `cd client && npx playwright install chromium` |

## Server tests

`server/package.json` defines:

```json
"test": "mocha --recursive --ignore 'test/.simulator/**' --timeout 10000"
```

Mocha runs every test file under `server/test/` recursively with a 10 second timeout per test, skipping `server/test/.simulator/`, which holds device simulators (BACnet, Redis, SNMP, IoT HTTP, WebAPI) rather than tests. `AGENTS.md` counts about 1,300 tests, finishing in under a minute.

### Layout

Tests are grouped by area in `server/test/<area>/`:

| Folder | What it covers | Example |
|---|---|---|
| `server/test/alarms/` | Alarm acknowledge permissions, history, status authorization | `server/test/alarms/alarmAckPermissions.test.js` |
| `server/test/api/` | REST routers started on a throwaway Express app | `server/test/api/daqApi.test.js` |
| `server/test/authorization/` | Security regressions: JWT lifecycle, rate limiter order, Node-RED access, script roles | `server/test/authorization/jwtLifecycleSecurity.test.js` |
| `server/test/devices/` | Driver behavior (Modbus, S7, OPC UA, BACnet, MELSEC, HTTP, SNMP...) and tag permissions | `server/test/devices/modbusWrite.test.js` |
| `server/test/help/` | `server/runtime/utils.js` helpers | `server/test/help/runtimeUtils.test.js` |
| `server/test/helpers/` | Shared test helpers, not tests | `server/test/helpers/node-red-util.js` |
| `server/test/integration/` | Socket sessions and subscriptions across modules | `server/test/integration/deviceTagsSubscribe.test.js` |
| `server/test/jobs/` | Report and cleaner jobs | `server/test/jobs/jobsReportReload.test.js` |
| `server/test/localization/` | Server-side i18n | `server/test/localization/localization.test.js` |
| `server/test/notificator/` | SMTP and alarm notification | `server/test/notificator/smtpAuth.test.js` |
| `server/test/plugins/` | Plugin install service | `server/test/plugins/npmRuntimeService.test.js` |
| `server/test/recipes/` | Recipe service, storage, API, tag permissions | `server/test/recipes/recipeService.test.js` |
| `server/test/runtime/` | Scheduler, scripts, report runtime | `server/test/runtime/schedulerReconciliation.test.js` |
| `server/test/storage/` | DAQ storage backends (SQLite archive, InfluxDB, QuestDB, TDengine) | `server/test/storage/daqArchiveCleanup.test.js` |

Driver and storage code is protected (see [How to contribute](index.md#protected-paths)), but the tests in `server/test/devices/` and `server/test/storage/` are not, and they are a good place to pin down behavior you rely on from the runtime side.

### How a server test looks

Tests require the module under test directly and load chai through a dynamic import, because chai 5 is ESM-only:

```js
const sinon = require('sinon');
const recipeService = require('../../runtime/recipes/recipe-service');

describe('recipe-service', () => {
    let expect;
    before(async () => {
        const chai = await import('chai');
        expect = chai.expect;
    });
    // ...
});
```

API tests (for example `server/test/api/daqApi.test.js`) build a small `express()` app, mount the router with a stub runtime, and listen on port 0 on `127.0.0.1`, so they need no fixed port and no running FUXA server. Some files use `node:assert` instead of chai. Replace the runtime pieces (`runtime.devices`, `runtime.project`, `runtime.logger`) with sinon stubs or plain objects instead of real devices.

### The `Utils.getHostInterfaces` caveat

`server/test/help/runtimeUtils.test.js` checks that `Utils.getHostInterfaces()` in `server/runtime/utils.js` returns at least one IPv4 address starting with `10.`, `172.` or `192.`. On a host with only loopback or link-local addresses (some containers and sandboxes) this one test fails. It is an environment issue, not a regression; CI runners have a normal address.

## Client tests

Client tests are CommonJS files named `client/test/*.test.cjs`, run by `node --test`. They do not boot Angular or a browser by default. Instead each test transpiles a shipped source file from `client/src/app/` with the `typescript` package, runs it in a `vm` context with stubbed imports (Angular decorators become no-ops) and calls the real component or service methods. `client/test/input-confirm.test.cjs` is a short example: it loads `client/src/app/fuxa-view/fuxa-view.component.ts`, stubs `@angular/core` and the gauge imports, and asserts on what `onBindHtmlEvent` writes. `client/test/README.md` describes each test group and what it deliberately leaves out.

Fixtures live in `client/test/fixtures/` (for example `client/test/fixtures/multicolor-widget.svg` and `client/test/fixtures/script-authorization.fuxap`).

### Playwright tests

`client/test/svg-widget-colors.test.cjs` needs a real browser: it launches Chromium through the `playwright` package (version 1.56.1 in `client/package.json`) and drives the shipped SVG canvas, `EditorComponent`, `GaugesManager` and `SvgUtils`. Install the browser once with `npx playwright install chromium`. Environment variables from `client/test/README.md`:

| Variable | Effect |
|---|---|
| `FUXA_TEST_BROWSER` | `chrome` or `msedge` to use an installed browser instead of Playwright's Chromium |
| `FUXA_SCREENSHOT_DIR` | Save screenshots from the background-edit tests |
| `FUXA_ISSUE_FIXTURE` | Absolute path to the `Test.json` from upstream issue #2472 to run the extra regression |

### run-client-tests.sh and known failures

`.github/scripts/run-client-tests.sh` changes to `client/`, reads `.github/client-tests-known-failing.txt`, and runs `node --test` over every `test/*.test.cjs` that is not listed. Each skipped file is printed as `Skipping known failing: <file>`.

`.github/client-tests-known-failing.txt` holds one path per line relative to `client/` (for example `test/chart-states.test.cjs`), with `#` comments. It lists files that fail on `master` because of an open bug. When you fix that bug, delete the line in the same pull request so CI starts running the test again. The list is currently empty.

`npm run test:*` scripts in `client/package.json` cover only some files; the script above runs all of them.

## The client/e2e folder

`client/e2e/app.e2e-spec.ts` and `client/e2e/tsconfig.json` are a leftover Protractor "QuickStart" spec that expects an `h1` with "Hello Angular". `angular.json` still wires `ng e2e` to the Protractor builder, but Protractor is not in `client/package.json` and nothing in CI runs it. Do not add tests there; use `client/test/`.

## Writing a new test

- Server logic: add `server/test/<area>/<camelCaseName>.test.js` next to related tests. Pick the existing area folder that matches the runtime module.
- Client logic: add `client/test/<kebab-case-name>.test.cjs`. Copy the loader pattern from a nearby test, keep stubs narrow, and add a line to `client/test/README.md` saying what the test covers and what it does not. Optionally add a `test:<name>` script in `client/package.json`.
- Run the single file, then the whole suite, before pushing.

## Related pages

- [Debugging](debugging.md)
- [Tooling](tooling.md)
- [Patterns and conventions](patterns-and-conventions.md)
