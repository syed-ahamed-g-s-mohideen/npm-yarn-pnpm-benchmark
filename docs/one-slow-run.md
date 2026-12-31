# One slow run hid a tool that took twice as long

## What a person saw

On the Windows results, for "Full web tooling, Add one package", npm needed 2.98 seconds and pnpm 1.38. The page said
they were "about the same".

| Tool | Five runs, in ms                 | Median |
| ---- | -------------------------------- | -----: |
| pnpm | 1308, **2996**, 1249, 1376, 1549 |   1376 |
| npm  | 2934, 2843, 2976, 2991, 3339     |   2976 |

## Why

Timings on shared machines vary, so the page should not name a winner when two tools cannot be told apart. The rule for
that was: when the fastest run of the slower tool is within the range of the leader, the two are level.

pnpm had one slow run of 2996 ms. npm's fastest run, 2843 ms, was just below it. One run out of ten decided the result,
and more runs would have made it worse, because a range can only grow.

## Why no test noticed

The tests had made-up timings that lay close together, or far apart. None had an outlier, although the published files
did.

## The test

It has the real runs from the table:

```js
const pnpm = fromSamples([1308, 2996, 1249, 1376, 1549]);
const npm = fromSamples([2934, 2843, 2976, 2991, 3339]);
const verdicts = compareTimings([pnpm, npm]);
expect(verdicts[1].kind).toBe('slower');
expect(verdicts[1].ratio).toBeCloseTo(2976 / 1376, 2);
```

A second test goes through every published result and fails when a gap that is large and clear is shown as a tie.

## The fix, twice

The rule now compares the middle halves of the runs (Q1 to Q3), which one outlier cannot move, and calls a gap under 5%
level.

Later the benchmark began to measure on three machines, and the fault came back in another form. When two leading tools
changed places from one machine to the next, all tools were called level, even one that took 8 times as long. Each tool
is now compared with the leader on its own, machine by machine, and a test has that case too.

The slow run is still drawn as a dot and listed in the table. A rule should not be decided by an outlier, but a reader
should see it.
