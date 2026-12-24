# Tooling

The build, lint, test, documentation and packaging tools in this repository, and the GitHub workflows that drive them. The day-to-day sequence is on [Development workflow](development-workflow.md).

## Node and npm

Node.js 22 is the reference version: `.github/workflows/ci.yml`, `.github/workflows/electron_latest.yml`, `.github/workflows/headless_packaging.yml` and the `Dockerfile` (`node:22-bookworm`) all use it. `server/` and `client/` are separate npm projects, each with its own `package-lock.json`; there is no root `package.json`. Use `npm ci` so the lock files decide versions.

## Server npm scripts

From `server/package.json`:

| Script | Command | Use |
|---|---|---|
| `npm start` | `node main.js` | Run the server on port 1881 |
| `npm test` | `mocha --recursive --ignore 'test/.simulator/**' --timeout 10000` | All server tests (see [Testing](testing.md)) |
| `npm run build` | `tsc` | Compile TypeScript into `server/dist` |

### TypeScript on the server

`server/tsconfig.json` compiles `**/*.ts` (excluding `node_modules`, `dist`, `_pkg`) to CommonJS ES2020 in `server/dist`, with `strict: true`. Today that is one file, `server/api/reports/reports.service.ts`, which `server/api/index.js` loads as `../dist/reports.service`. Run `npx tsc` after a fresh clone and after editing it; CI's build job runs it to type-check.

`server/main.js` also accepts command-line options parsed with `nopt` (for example `-p, --port`); run `node main.js --help` to see them.

## Client npm scripts

From `client/package.json`:

| Script | Command | Use |
|---|---|---|
| `npm start` | `ng serve` | Dev server on :4200 (add `--proxy-config proxy.conf.json` to reach a local server) |
| `npm run start:lan` | `ng serve --host 0.0.0.0 --disable-host-check` | Dev server reachable from other devices, for example a tablet |
| `npm run demo` | `ng serve -c demo` | Dev server with `client/src/environments/environment.demo.ts` |
| `npm run client` | `ng serve -c client` | Dev server with `client/src/environments/environment.client.ts` |
| `npm run build` | `ng build` | Build into `client/dist` (do not commit the result) |
| `npm run lint` | `ng lint` | ESLint through `@angular-eslint/builder` |
| `npm run test:*` | `node --test test/<file>.test.cjs` | 15 named client tests, for example `test:tag-paste`, `test:svg-colors`, `test:widget-bindings` |
| `npm run e2e` | `ng e2e` | Legacy Protractor target; not maintained (see [Testing](testing.md#the-cliente2e-folder)) |

## Angular CLI configuration

`client/angular.json` defines one project with these targets:

| Target | Builder | Notes |
|---|---|---|
| `build` | `@angular-devkit/build-angular:browser` | `outputPath: dist`. Configurations `production`, `demo` and `client` swap `client/src/environments/environment.ts` for `environment.prod.ts`, `environment.demo.ts` or `environment.client.ts` |
| `serve` | `@angular-devkit/build-angular:dev-server` | Configurations `production`, `client`, `demo` |
| `extract-i18n` | `@angular-devkit/build-angular:extract-i18n` | Not used for translations, which are ngx-translate JSON in `client/src/assets/i18n/` |
| `test` | `@angular-devkit/build-angular:karma` | No Karma or Jasmine packages in `client/package.json`; client tests use `node:test` instead |
| `lint` | `@angular-eslint/builder:lint` | Runs ESLint |
| `e2e` | `@angular-devkit/build-angular:protractor` | Legacy |

For a build check that leaves `client/dist` alone: `npx ng build --configuration production --output-path /tmp/fuxa-client`. CI does the same with `$RUNNER_TEMP/fuxa-client`.

## Linting

`client/.eslintrc.json` applies `plugin:@angular-eslint/recommended` to `*.ts` and `plugin:@angular-eslint/template/recommended` to `*.html`, with the plugins `unused-imports` and `@typescript-eslint`. Errors: `unused-imports/no-unused-imports`, `@typescript-eslint/consistent-type-definitions`, `curly: ["error", "multi-line"]`. Selector prefixes, naming convention, member ordering and `max-len` are turned off. There is no TSLint config and no ESLint config for the server. CI does not run lint, so run `npm run lint` in `client/` yourself on files you touched.

## Fork CI and scripts

| File | Purpose |
|---|---|
| `.github/workflows/ci.yml` | Jobs `build`, `unit-tests`, `protected-paths` on pull requests and pushes to `master` (details in [Development workflow](development-workflow.md#6-ci)) |
| `.github/scripts/check-protected-paths.sh` | `check-protected-paths.sh [BASE] [HEAD]`: fails if the diff from the merge base touches a glob in `.github/protected-paths.txt`. The base defaults to `origin/master` |
| `.github/protected-paths.txt` | The protected globs, one git pathspec per line |
| `.github/scripts/run-client-tests.sh` | Runs `node --test` over `client/test/*.test.cjs` minus the files in `.github/client-tests-known-failing.txt` |
| `.github/client-tests-known-failing.txt` | Client test files that fail on `master` because of an open bug (currently none) |
| `.github/ISSUE_TEMPLATE/plant_request.yml`, `.github/ISSUE_TEMPLATE/screen_migration.yml` | Issue forms (see [How to contribute](index.md)) |
| `.github/workflows/droid-wiki-refresh.yml` | Refreshes this wiki on every push to `master` (see [Wiki refresh](#wiki-refresh)) |

## Wiki refresh

`.github/workflows/droid-wiki-refresh.yml` ("Droid Wiki Refresh", added 2026-12-21 in PR #7) keeps this wiki current. It runs on every push to `master`, one run at a time for the whole repository (`concurrency: droid-wiki-refresh`, `cancel-in-progress: false`), so pushes that land during a run queue only the newest commit.

It has two jobs:

| Job | Permissions | Does |
|---|---|---|
| `wiki-refresh` | `contents: read` | Checks out the full history (`fetch-depth: 0`), restores `droid-wiki/` from the rolling branch `factory/droid-wiki` if it exists, installs Factory Droid, runs `/wiki` through `droid exec --auto high` with the `FACTORY_API_KEY` secret and tells it to upload to Factory only (`--upload-to factory`) and leave the GitHub wiki tab alone, and uploads `droid-wiki/` (without `video/` and `images/`, but with the hidden `.wiki-meta.json`) as an artifact |
| `wiki-publish` | `contents: write`, `pull-requests: write` | Downloads the artifact, installs Factory Droid, syncs the GitHub wiki tab with `droid wiki-upload --upload-to github` (see below), and uses `peter-evans/create-pull-request` (pinned to v8.1.1 by commit SHA) to commit it to `factory/droid-wiki` and open or update one pull request titled `docs: refresh wiki` with the label `droid-wiki` |

Restoring the previous pages and their `.wiki-meta.json` lets each run regenerate only the pages whose code changed since the recorded commit; on the first run, or when the rolling branch is missing, the whole wiki is generated. The publish step uses `FACTORY_WIKI_PR_TOKEN` when set and otherwise the built-in `GITHUB_TOKEN`; pull requests opened with the fallback token do not trigger other workflows, so `ci.yml` does not run on them. A failed push or pull request does not fail the run: the step is `continue-on-error` and a follow-up step turns the failure into a warning annotation.

The agent job is read-only on purpose: it reads the whole repository and the restored pages from an unmerged branch, so it cannot push. That is also why it does not sync the GitHub wiki tab. Since PR #12 the sync runs in `wiki-publish`, where no agent runs: the step "Sync the GitHub wiki tab" sets the `github-actions[bot]` Git identity globally (the sync clones `FUXA.wiki.git` and cannot commit without an author), adds a Git credential helper that reads `GITHUB_TOKEN` from the environment so the token is never written to disk, and runs `droid wiki-upload --wiki-dir ./droid-wiki --upload-to github`. The CLI also needs `FACTORY_API_KEY` there to read the organization's wiki settings. The wiki pull request only touches `droid-wiki/`, which is not a protected path.

## Documentation site

User documentation is Markdown in `docs/`, built with MkDocs and the Material theme. `mkdocs.yml` sets the site name, the light and dark palettes, and the navigation. To preview (from `CONTRIBUTING.md`):

```bash
pip install "mkdocs<2.0" mkdocs-material
mkdocs serve      # http://127.0.0.1:8000/FUXA/
```

`.github/workflows/docs.yml` builds with `mkdocs build` and deploys to GitHub Pages on pushes to `master`, but only when `github.repository == 'frangoteam/FUXA'`, so it does nothing in this fork. Add new pages to the `nav` in `mkdocs.yml`.

## Dependabot

`.github/dependabot.yml` opens grouped npm update pull requests, labelled `dependencies`, at most 5 open at a time:

| Directory | Interval | Group | Ignored |
|---|---|---|---|
| `/server` | weekly, direct dependencies only | `server-dependencies` | `jsonata`, `electron`, `electron-builder`; `webpack` major versions |
| `/client` | weekly | `client-dependencies` | `@angular/*`, `@angular-devkit/*`, `@angular/cli`, `typescript`, `rxjs`, `zone.js`, `electron`; `electron-builder` major versions |
| `/app/electron` | monthly, label `electron`, at most 2 | none | `electron-builder`; `electron` major versions |

Angular and TypeScript upgrades are therefore manual.

## Docker

The multi-stage `Dockerfile` builds the client (`npm run build -- --configuration production`) on `node:22-bookworm`, builds the server with `python3 build-essential libsqlite3-dev` (and `unixodbc-dev` when `INSTALL_ODBC=true`), and preinstalls Node-RED (`NODE_RED_VERSION`, default `4`). `compose.yml` runs `frangoteam/fuxa:latest` on port 1881 with `_appdata`, `_db`, `_logs` and `_images` mounted from the host. See [Deployment](../deployment.md).

| Workflow | Trigger | Does |
|---|---|---|
| `.github/workflows/docker_image.yml` | manual | Build and push `frangoteam/fuxa:latest` for `linux/amd64,linux/arm64,linux/arm/v7` |
| `.github/workflows/docker_rc.yml` | manual | Same, tag `rc1` |
| `.github/workflows/docker_release.yml` | manual | Same, tag `1.3.6` |
| `.github/workflows/docker_multiarch_check.yml` | manual | Multi-arch build without push |

The push workflows log in to the upstream Docker Hub account, so in this fork only the multi-arch check is useful.

## Electron and headless packages

| Workflow | Trigger | Does |
|---|---|---|
| `.github/workflows/electron_latest.yml` | manual | On Ubuntu x64, Ubuntu arm64, Windows x64 and macOS: builds the client, copies `server/` and `client/dist` into `app/electron/`, runs `electron-builder` (NSIS on Windows, AppImage on Linux, DMG on macOS) and uploads `app/electron/artifacts/*` |
| `.github/workflows/headless_packaging.yml` | manual | Copies `server/`, `client/dist` and `app/headless/headless-entry.js` (as `main.js`) into a `fuxa-headless` folder and packs it with `@yao-pkg/pkg` for `node22-linux-x64`, `node22-linux-arm64`, `node22-win-x64`, `node22-macos-x64` and `node22-macos-arm64` |

The Electron shell itself is `app/electron/main.js` with its own `app/electron/package.json` (`npm start` runs `electron .`, `npm run dist` runs `electron-builder`).

## Related pages

- [Testing](testing.md)
- [Deployment](../deployment.md)
- [Dependencies](../reference/dependencies.md)
