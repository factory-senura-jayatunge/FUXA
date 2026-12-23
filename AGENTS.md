# AGENTS.md

This fork of [FUXA](https://github.com/frangoteam/FUXA) is a demo repository for shop-floor change requests: process experts file plant requests as GitHub Issues, and agents turn them into specs and pull requests. FUXA is a web-based SCADA/HMI: a Node.js server talks to PLCs and stores data, and an Angular client draws the operator screens.

## Layout

| Path | What it is | Agents may change it? |
|---|---|---|
| `server/runtime/devices/` | **PLC / fieldbus connectors**: Modbus, Siemens S7, OPC UA, EtherNet/IP, Omron, MELSEC, Beckhoff ADS, BACnet, MQTT, ODBC, HTTP | **No, protected** |
| `server/runtime/storage/` and the `*storage.js` SQLite stores (listed below) | **Database layer**: tag history (SQLite, InfluxDB, QuestDB, TDengine) and the project, user, alarm, recipe, API key, scheduler and notification stores | **No, protected** |
| `server/runtime/recipes/recipe-service.js` | Recipe download and upload: writes a recipe's values to PLC tags, with progress and cancel (the changeover workflow) | Yes, but prefer using it as is |
| `server/runtime/` (other) | Alarms, scripts, scheduler, notifications, users, project runtime | Yes |
| `server/api/` | REST API (Express) used by the client | Yes |
| `server/test/` | Server tests (mocha, chai, sinon) | Yes |
| `client/src/app/` | Angular operator and editor screens: recipes, alarms, reports, devices, views, gauges and widgets | Yes: most stories happen here |
| `client/test/` | Client tests (`node:test`, some run in Chromium through Playwright) | Yes |
| `client/dist/` | Prebuilt client that the server serves | **Never commit changes to it** |

## Protected paths

The PLC layer and the database layer must not change. The list lives in `.github/protected-paths.txt`:

- `server/runtime/devices/**`
- `server/runtime/storage/**`
- `server/runtime/project/prjstorage.js`, `server/runtime/users/usrstorage.js`, `server/runtime/alarms/alarmstorage.js`, `server/runtime/recipes/recipe-storage.js`, `server/runtime/apikeys/apiKeysStorage.js`, `server/runtime/scheduler/scheduler-storage.js`, `server/runtime/notificator/notifystorage.js`

Rules:
- Reach the PLC and the database only through the existing runtime services (for example `runtime.devices`, the recipe service and the alarm manager), never by editing or bypassing the files above.
- If a request cannot be done without changing a protected path, stop. Say which file would change and why in the issue or the pull request, and leave the change to a maintainer.
- Check before you push: `.github/scripts/check-protected-paths.sh origin/master`. CI runs the same check on every pull request. Only a maintainer may add the label `protected-paths-approved`, which lets the check pass.

## Build and run

Use Node.js 22, the version upstream builds with (Node 24 also works).

```bash
# Server
cd server && npm ci
npx tsc                      # type-checks and builds the few TypeScript files into server/dist
npm start                    # http://localhost:1881 (port: env PORT), serves client/dist

# Client
cd client && npm ci
npx ng build --configuration production --output-path /tmp/fuxa-client   # build check; keeps client/dist untouched
npx ng serve --proxy-config proxy.conf.json                              # dev UI on http://localhost:4200, API proxied to :1881
```

To try a client change in the browser, run the server and `ng serve` together. Don't commit `client/dist`.

## Tests

```bash
cd server && npm test                                  # mocha, about 1,300 tests, under a minute
cd client && npx playwright install chromium           # once, for the SVG tests
cd client && ../.github/scripts/run-client-tests.sh    # node:test over client/test, minus the known failures
```

- `.github/client-tests-known-failing.txt` lists client test files that fail on master because of an open bug. When you fix that bug, remove the file from the list in the same pull request.
- The server test `Utils.getHostInterfaces` needs a 10.x, 172.x or 192.x network address. It fails on hosts with only a link-local address.
- New behavior ships with tests: server logic in `server/test/<area>/`, client logic in `client/test/*.test.cjs` (see `client/test/README.md` for how those tests load the shipped components).

## CI

`.github/workflows/ci.yml` runs on pull requests and on pushes to `master`:

- **build**: server `npm ci` and `tsc`, client `npm ci` and a production `ng build`.
- **unit-tests**: server mocha, then the client tests (with Chromium).
- **protected-paths**: fails a pull request that touches a protected path, unless it has the label `protected-paths-approved`. On a push to `master`, the label of the merged pull request counts.

## Intake: issues, specs and pull requests

- Plant requests and screen migrations arrive as issues, labelled `plant-request` or `screen-migration`. Bugs carry `bug`. Triaged issues get `triaged`; issues that need a decision from the requester get `needs-info`.
- A request is written as **Today / Goal / Leave as is**, for example: "Today: changeover runs from the desktop recipe list. Goal: the same steps as a page for line tablets. Leave the PLC and database code as is."
- A spec restates the request as the problem, who it is for, and how we will know it worked, and names the files that will change and the protected paths that will not.
- A pull request description says what changed, what stays untouched (always the protected paths), the tests run, how to try it, and how to roll it back. Link the issue with `Closes #<n>`.
- Branches: `droid/<short-slug>`. Commits: Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`), as upstream uses.
- Never open pull requests against upstream `frangoteam/FUXA`; this fork's default branch is `master`.
