# npm, Yarn and pnpm benchmark

Times installs and single package fetches with npm, pnpm and Yarn (node-modules and Plug'n'Play), measured on
GitHub Actions runners (Ubuntu and Windows), with a small React app to compare the results.

Live results: https://syed-ahamed-g-s-mohideen.github.io/npm-yarn-pnpm-benchmark/

The versions under test are pinned in [bench/tools/package.json](bench/tools/package.json). The published numbers,
with machine, operating system, versions and date, are in [results/](results).

## What is measured

| Scenario                | Cache                           | Lockfile | Installed packages |
| ----------------------- | ------------------------------- | -------- | ------------------ |
| Cold cache, no lockfile | empty                           | none     | none               |
| Cold cache, lockfile    | empty                           | present  | none               |
| Warm cache, no lockfile | filled                          | none     | none               |
| Warm cache, lockfile    | filled                          | present  | none               |
| Nothing changed         | filled                          | present  | present            |
| Add one package         | filled, without the new package | present  | present            |

Each scenario runs for three dependency sets ([bench/fixtures](bench/fixtures)): a small Express API, a React app and
a larger web toolchain. Separately, `ms`, `lodash`, `express` and `typescript` are each added to an empty project with
an empty cache and again with a filled one. Disk use is measured after the first install.

## How the comparison is kept even

- Every run gets its own temporary project, cache, store and home folder. The machine's own caches are not touched.
- The child environment is built from scratch, so user and CI configuration does not leak in.
- All tools use the same registry, with no minimum release age. Direct dependencies are pinned to exact versions.
- Install scripts are off, and npm's audit and funding checks are off.
- One untimed pass primes the registry cache, then the four tools run in a balanced Latin-square order (`ABDC`, `BCAD`,
  `CDBA`, `DACB`) so each tool takes every position and follows every other tool once across four rounds. Each machine
  goes on where the one before it stops, so in the default of 3 machines with 3 runs every tool takes every position at
  least twice. The exact order for each round is recorded in the result metadata.
- The median of all runs is shown with the fastest and slowest run. The Benchmark workflow runs 3 machines per operating
  system × 3 runs each by default. The results of 28 December 2026 are older than that and come from one machine per
  system with 5 runs. A failed run is repeated and counted in the results, never dropped silently.
- npm and Yarn are started with Node, pnpm 12 with its native binary, without npx, Corepack or shell shims.

## What the numbers can and cannot show

They show how the tools behave on the same runner, for these dependency sets, on that day. They are not a promise for
your project. Cloud runners vary from one job to the next: close tools have changed order between machines and weeks
(for example, on Ubuntu with identical versions, Full web tooling cold-with-lockfile had npm at 10.7 s vs Yarn
node-modules at 16.5 s on an AMD EPYC 9V74 runner, then npm at 11.2 s vs Yarn node-modules at 10.3 s on an Intel 8370C
runner). For results merged from several machines, each tool is compared with the leader on every machine: a tool that
is level with it or ahead of it on at least one of them counts as "about the same", and a tool that is behind on all of
them stays "slower". The public registry is part of every cold figure, skipped install scripts
hide native build time, and antivirus, disk type or a private registry can change the order. Compare tools within one
result file, not across operating systems or dates.

On the Windows runner npm is far behind the other tools in every scenario that installs the full tree, including
with a filled cache. It writes small files through a memory map, which is slow on the system drive of the runner:
[how that was found](docs/npm-on-windows.md). "Warm cache" means the cache was just filled in the same
sandbox; because npm's earlier steps on Windows can exceed the registry's ~5-minute metadata cache lifetime, npm may
revalidate package metadata during the later warm-without-lockfile step when faster tools do not.

## Run it

Needs Node 24.

```sh
npm ci
npm run bench:setup
npm run bench:smoke
```

`bench:smoke` checks that the scripts work: one run of the small set, written to `results/local/`, which the app
ignores. A full run is `npm run bench -- --runs 5 --out results/local/full.json` and takes a long time. Other options:
`--sets`, `--tools`, `--modules` and `--work-dir`.

Published results come from the Benchmark workflow (weekly on Monday, or started by hand), which runs `npm test` on
the merged files before committing `results/ubuntu.json` and `results/windows.json`. It commits only when run on `main`
with at least 3 runs per machine, and only for a system whose 3 machines all delivered a file. A system with a missing
machine keeps its old results, and the run shows a warning. Other runs stay as workflow artifacts. The Deploy site workflow runs CI before building and publishing
to GitHub Pages. CI also runs on pushes, pull requests and weekly.

```sh
npm run dev      # the app on http://localhost:4390
npm run check    # the checks that need no browser
npm run test:browser
```

`check` runs Prettier, ESLint (with JSDoc, accessibility and import order rules), Stylelint, a type check of the
JSDoc annotations, the unit tests and the build. `test:browser` runs Playwright on the built page in Chromium, Firefox,
WebKit and a phone size: the filters against the published result files, the CSV download, the themes, the keyboard, axe
(WCAG 2.2 A and AA) and sideways scrolling. It needs `npx playwright install` once. The site is not published unless all
of them pass. TypeScript stays on 6.0 until the lint tools support 7.

## In the app

A tool is called fastest only when each measurement has at least 3 runs and the gap to every other tool is at least 5%.
In results from one machine the middle halves (interquartile ranges, Q1 to Q3) must not overlap either, so a single
slow outlier cannot hide a clear gap. In results merged from several machines the gap must be at least 5% on each of
them. Otherwise it says "about the same". Every install and single-package fetch run, including outliers, is drawn as a dot and listed in the
full table (with a `Type` column), which can be downloaded as CSV when all scenarios are shown. Disk sizes are
measured once per project and tool and are stored in [results/ubuntu.json](results/ubuntu.json) and
[results/windows.json](results/windows.json).
