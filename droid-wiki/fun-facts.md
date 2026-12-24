# Fun facts

A few things found while digging through the FUXA history and source. Dates and counts are as of 2026-12-18; see [By the numbers](by-the-numbers.md) and [Lore](lore.md) for the wider context.

## Day-one code is still running

`git blame -w` attributes 5,668 lines in 79 current files to the first two days of the repository (2019-03-09 and 2019-03-10). The editor template `client/src/app/editor/editor.component.html` still has 647 of its 1,151 lines from then, `client/src/app/editor/editor.component.ts` 517 of 1,815, and the S7 driver `server/runtime/devices/s7/index.js` 317 of 773. `client/src/app/gui-helpers/mat-select-search/mat-select-search.component.ts` is 336 of 364 lines unchanged.

## More than a quarter of commits rebuild the client

The compiled Angular client is committed in `client/dist/` so the server can serve it without a build step. 882 of the 3,137 commits touch `client/dist/`, and 235 commit subjects are some form of "build for production". The repository has no tags; these build commits play the role of releases. See [Deployment](deployment.md).

## The biggest first-party file is a list of definitions

Leaving out vendored libraries such as `client/src/assets/lib/svg/svg.js` (5,572 lines), the longest file is `client/src/app/_helpers/define.ts` at 2,243 lines. The scheduler widget comes next: `client/src/app/gauges/controls/html-scheduler/scheduler/scheduler.component.ts` (2,230 lines) and its stylesheet (2,032 lines) together are larger than any server file.

## Only 13 TODOs and no FIXMEs

First-party `.js`, `.ts`, `.html` and `.cjs` files contain 13 `TODO` comments and no `FIXME`, `HACK` or `XXX`. The oldest is `// TODO: console.log(k,v,t);` in `server/main.js` from 2021-02-07. The most candid is in `server/runtime/jobs/report.js`, from 2024-06-28: `reject('TODO node create image from canvas is not supported!')`, next to "TODO wait compatibility with arm". Three of the 13 are the same "add error lookup to string" note in `server/runtime/devices/genericethernetip/index.js`.

## Angular 12 to 14 in two weeks

The client sat on Angular 11 from November 2022 until 2023-02-23, then reached 12, 13 and 14 by 2023-03-08. The next major, 15, took until 2024-06-27. In total the client has moved from Angular 5.2 to 18.2 (`client/package.json`).
