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
- One untimed pass primes the registry cache, then the order of the tools rotates on every run.
- The median of five runs is shown with the fastest and slowest run. A failed run is repeated and counted in the
  results, never dropped silently.
- npm and Yarn are started with Node, pnpm 12 with its native binary, without npx, Corepack or shell shims.

## What the numbers can and cannot show

They show how the tools behave on the same runner, for these dependency sets, on that day. They are not a promise for
your project. Cloud runners vary from one job to the next, the public registry is part of every cold figure, skipped
install scripts hide native build time, and antivirus, disk type or a private registry can change the order. Compare
tools within one result file, not across operating systems or dates.

npm is many times slower on the Windows runner than on Ubuntu, above all with a filled cache. A check on a Windows PC
(small set, one run each) found `npm ci` no faster with the machine's normal environment than in the benchmark's
isolated one, so the isolation does not explain it. The cause has not been investigated further.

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

Published results come from the Benchmark workflow (weekly on Monday, or started by hand), which commits
`results/ubuntu.json` and `results/windows.json`. CI also runs weekly, a few hours later, to check the new files.

```sh
npm run dev      # the app on http://localhost:4390
npm run check    # everything CI runs
```

`check` runs Prettier, ESLint (with JSDoc, accessibility and import order rules), Stylelint, a type check of the
JSDoc annotations, the tests and the build. TypeScript stays on 6.0 until the lint tools support 7.

## In the app

A tool is called fastest only when its slowest run beats the others' fastest. Where the run ranges overlap it says
"about the same". Every run is drawn as a dot and listed in the full table, which can be downloaded as CSV.
