# Development workflow

This page walks one change from issue to merge in this fork: pick up the issue, branch, run the app, write tests, check protected paths, open the pull request and get CI green. The intake rules themselves are on [How to contribute](index.md).

## The flow at a glance

```mermaid
graph TD
    A[Issue labelled plant-request, screen-migration or bug] --> B[Triage: triaged or needs-info]
    B --> C[Spec: problem, success check, files to change, protected paths kept]
    C --> D[Branch droid/short-slug from master]
    D --> E[Code and tests]
    E --> F[Run server and ng serve, try it]
    F --> G[npm test and run-client-tests.sh]
    G --> H[check-protected-paths.sh origin/master]
    H --> I[Pull request to master with Closes #n]
    I --> J[CI: build, unit-tests, protected-paths]
    J --> K[Review and merge]
```

## 1. Branch

```bash
git fetch origin
git switch -c droid/<short-slug> origin/master
```

Use Conventional Commit messages (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).

## 2. Run the server and the client together

Use Node.js 22 (the version CI and the `Dockerfile` use; Node 24 also works).

```bash
# terminal 1
cd server && npm ci
npx tsc          # builds server/dist (the reports service) and type-checks the .ts files
npm start        # http://localhost:1881, serves client/dist

# terminal 2
cd client && npm ci
npx ng serve --proxy-config proxy.conf.json   # http://localhost:4200
```

`client/proxy.conf.json` forwards `/api`, `/socket.io` (with WebSocket), `/resources`, `/snapshots`, `/_images` and `/_resources` to `http://127.0.0.1:1881`, so the dev client talks to the running server. The server picks its port from `PORT` or `uiPort` in `server/settings.default.js`; see [Configuration](../reference/configuration.md).

Server changes need a restart of `npm start`; there is no file watcher on the server. Changes under `server/api/reports/` or any other `.ts` file under `server/` also need `npx tsc` again, because `server/api/index.js` loads the compiled `server/dist/reports.service.js`.

To check a production client build without touching the committed `client/dist`:

```bash
cd client && npx ng build --configuration production --output-path /tmp/fuxa-client
```

`.vscode/launch.json` has a "Server & Client" compound that starts `server/main.js` under the Node debugger and opens Chrome on `http://localhost:4200`; see [Debugging](debugging.md).

## 3. Write tests

New behavior ships with tests. Server logic goes in `server/test/<area>/` (mocha, chai, sinon); client logic goes in `client/test/*.test.cjs` (`node:test`). Details, layouts and single-file commands are on [Testing](testing.md).

```bash
cd server && npm test
cd client && npx playwright install chromium        # once
cd client && ../.github/scripts/run-client-tests.sh
```

## 4. Check protected paths

Before every push:

```bash
.github/scripts/check-protected-paths.sh origin/master
```

The script (`.github/scripts/check-protected-paths.sh`) reads the globs in `.github/protected-paths.txt`, finds the merge base of your `HEAD` with the given base ref, and runs `git diff --name-only --no-renames` limited to those globs. `--no-renames` makes a file moved out of a protected folder still count as a change there. It prints the list and exits 1 if anything matched, 0 otherwise. With no arguments it compares against `origin/master`.

If it fails, move the change out of the protected path or stop and explain in the pull request which file would have to change and why. Only a maintainer may add the label `protected-paths-approved`.

## 5. Open the pull request

- Target `master` of this fork, never upstream `frangoteam/FUXA`.
- Put `Closes #<n>` in the description.
- Describe what changed, what stays untouched (the protected paths), which tests ran, how to try it and how to roll it back. The upstream template `.github/pull_request_template.md` adds a build-artifacts checklist.
- Make sure `client/dist/` is not in the diff.

## 6. CI

`.github/workflows/ci.yml` runs on `pull_request` (opened, synchronize, reopened, labeled, unlabeled), on pushes to `master`, and on manual dispatch. A newer run on the same ref cancels the older one (`concurrency: ci-${{ github.ref }}`).

| Job | Runner | Steps |
|---|---|---|
| `build` | `ubuntu-24.04`, 20 min | Node 22 with npm cache; server `npm ci --no-audit --no-fund` and `npx tsc`; client `npm ci` and `npx ng build --configuration production --output-path "$RUNNER_TEMP/fuxa-client"` |
| `unit-tests` | `ubuntu-24.04`, 20 min | server `npm ci` and `npm test`; client `npm ci`, `npx playwright install --with-deps chromium`, then `../.github/scripts/run-client-tests.sh` |
| `protected-paths` | `ubuntu-24.04`, 10 min | Blobless full-history checkout (`fetch-depth: 0`, `filter: blob:none`), then `check-protected-paths.sh "$base" HEAD`. On a pull request, `$base` is `origin/<base branch>`; on a push, the previous commit (`github.event.before`) or `HEAD~1`. If the check fails, the job passes with a warning when the change is approved (see below) |

Details worth knowing:

- Runners are pinned to `ubuntu-24.04` because Playwright 1.56 (from `client/package.json`) cannot install Chromium on newer Ubuntu images.
- Each job retries `actions/checkout` twice, after 45 and 90 second pauses, because runner network drops have failed checkouts.
- The protected-paths job reruns when a label is added or removed, so adding `protected-paths-approved` turns a failing check into a pass with a warning annotation.
- A push to `master` carries no labels, so on a push the job asks the GitHub API which merged pull request introduced the commit (`gh api repos/<repo>/commits/<sha>/pulls`, with `GH_TOKEN` set to `github.token`) and accepts the change if that pull request has `protected-paths-approved`. This is why the workflow grants `pull-requests: read` next to `contents: read`. Without it, an approved pull request would pass but the push that merges it would fail (PR #13).

## 7. Merge

Merge when the three jobs are green and the review is done. After merge, the push to `master` runs CI again. If the merged change fixed a bug that had a line in `.github/client-tests-known-failing.txt`, that line should already be gone in the same pull request.

## Related pages

- [Testing](testing.md)
- [Tooling](tooling.md)
- [Getting started](../overview/getting-started.md)
