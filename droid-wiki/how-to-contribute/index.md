# How to contribute

This repository is a fork of [FUXA](https://github.com/frangoteam/FUXA) with its own intake process: change requests arrive as GitHub issues, become specs, and land as pull requests against this fork's `master` branch. The rules live in `AGENTS.md`; this section explains them and links to the practical pages.

## Pages in this section

| Page | What it covers |
|---|---|
| [Development workflow](development-workflow.md) | From issue to merged pull request: branch, run, test, protected-path check, CI |
| [Testing](testing.md) | Server mocha tests, client `node:test` tests, Playwright, known failures |
| [Debugging](debugging.md) | Server logs, the logs page, socket.io, Swagger, common errors |
| [Patterns and conventions](patterns-and-conventions.md) | How runtime modules, routers, events and Angular code are written |
| [Tooling](tooling.md) | npm scripts, TypeScript, Angular CLI, ESLint, docs site, packaging workflows |

For a first local build, start with [Getting started](../overview/getting-started.md). For how the pieces fit, see [Architecture](../overview/architecture.md).

## Where requests come from

Requests are GitHub issues. Two issue forms come from this fork, two from upstream:

| Template | Label it applies | Use it for |
|---|---|---|
| `.github/ISSUE_TEMPLATE/plant_request.yml` | `plant-request` | A process expert asks for a change on the line, in plain words. Fields: Today, Goal, Leave as is, Line and station |
| `.github/ISSUE_TEMPLATE/screen_migration.yml` | `screen-migration` | Moving an operator screen to an HTML page for line tablets. Fields: Today, Goal, Leave as is |
| `.github/ISSUE_TEMPLATE/bug_report.md` | none by default | Upstream bug template: steps, expected behavior, example project, environment |
| `.github/ISSUE_TEMPLATE/feature_request.md` | `type:feature` | Upstream feature template |

Other labels used during triage (from `AGENTS.md`):

- `bug` for defects.
- `triaged` once an issue has been looked at and is ready for work.
- `needs-info` when the requester has to make a decision before work can start.
- `protected-paths-approved`, which only a maintainer may add, lets a pull request that touches a protected path pass CI. After merge, the push to `master` passes too, because CI looks up the label on the merged pull request.

### Today / Goal / Leave as is

Every request is written in three parts. Both fork issue forms make them required fields, and the "Leave as is" field is prefilled with "Leave the PLC and database code as is."

- **Today**: how it works now and what goes wrong.
- **Goal**: what should be different, and for whom.
- **Leave as is**: what must not change.

Example from `AGENTS.md`: "Today: changeover runs from the desktop recipe list. Goal: the same steps as a page for line tablets. Leave the PLC and database code as is."

## Specs

Before code, a spec restates the request as:

- the problem, and who it is for;
- how we will know it worked;
- the files that will change;
- the protected paths that will not change.

## Protected paths

The PLC/fieldbus layer and the database layer are off limits. The list is `.github/protected-paths.txt`:

- `server/runtime/devices/**`
- `server/runtime/storage/**`
- `server/runtime/project/prjstorage.js`, `server/runtime/users/usrstorage.js`, `server/runtime/alarms/alarmstorage.js`, `server/runtime/recipes/recipe-storage.js`, `server/runtime/apikeys/apiKeysStorage.js`, `server/runtime/scheduler/scheduler-storage.js` and `server/runtime/notificator/notifystorage.js`

Reach PLCs and databases through the runtime services instead (for example `runtime.devices`, `server/runtime/recipes/recipe-service.js` and the alarm manager in `server/runtime/alarms/index.js`). If a request cannot be done without touching one of these files, stop and say in the issue or pull request which file would change and why; a maintainer decides. See [Development workflow](development-workflow.md#check-protected-paths) for the check script, and [Device drivers](../server/devices/index.md) and [Storage](../server/storage.md) for what lives behind the boundary.

`client/dist/` is the prebuilt client the server serves. Never commit changes to it; build to a temporary folder instead.

## Branches, commits and pull requests

- Branch names: `droid/<short-slug>`.
- Commit messages: Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`), the same style upstream uses. Recent history shows it, for example `fix: update every widget variable bound to the same tag (#2)` and `ci: pin runners to ubuntu-24.04 (#5)`.
- Target this fork's `master`. Never open pull requests against upstream `frangoteam/FUXA`.
- Link the issue with `Closes #<n>` in the description.

A pull request description says:

1. what changed;
2. what stays untouched (always the protected paths);
3. the tests that were run;
4. how to try it;
5. how to roll it back.

The repository also ships the upstream template `.github/pull_request_template.md`, with a change-type checklist, a build-artifacts check (no `/client/dist`, no generated Angular output) and a documentation checklist. Fill it in alongside the five points above.

## Definition of done

A change is done when:

- the issue's Goal is met and its "Leave as is" items are untouched;
- new behavior ships with tests: server logic in `server/test/<area>/`, client logic in `client/test/*.test.cjs` (see [Testing](testing.md));
- `.github/scripts/check-protected-paths.sh origin/master` passes locally;
- the three CI jobs in `.github/workflows/ci.yml` (build, unit-tests, protected-paths) are green on the pull request;
- if the change fixes a bug listed in `.github/client-tests-known-failing.txt`, that line is removed in the same pull request;
- `client/dist/` is not in the diff.

## Upstream contribution guide

`CONTRIBUTING.md` is the upstream guide and still applies for style: Node.js 22, indent with 4 spaces and no tabs, opening brace on the same line, closing brace on its own line, no build artifacts or `node_modules` in pull requests. It also explains how to run the MkDocs documentation site in `docs/` (see [Tooling](tooling.md#documentation-site)). Its pull request workflow (fork, `feature/...` branch, PR upstream) describes upstream; in this fork use the branch and target rules above.
