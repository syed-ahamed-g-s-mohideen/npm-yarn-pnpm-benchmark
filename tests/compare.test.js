import { describe, expect, it } from 'vitest';

import { loadResults } from '../app/src/data/loadResults.js';
import { compareTimings, compareValues, countWins, describeLeader } from '../app/src/lib/compare.js';
import { toCsv } from '../app/src/lib/csv.js';
import { formatBytes, formatMs, formatVerdict } from '../app/src/lib/format.js';
import { mergeReplicates } from '../bench/lib/runner.js';
import { summarize } from '../bench/lib/stats.js';
import { fakeResult, timing } from './results.fixture.js';

/**
 * @import { FetchEntry, InstallEntry, Result, Timing } from '../app/src/types.js'
 */

/**
 * Timing built from raw millisecond samples.
 * @param {number[]} samplesMs - Sample durations.
 * @returns {{samplesMs: number[], stats: ReturnType<typeof summarize>}} A measurement.
 */
function fromSamples(samplesMs) {
    return { samplesMs, stats: summarize(samplesMs) };
}

/**
 * Timing with one group of samples per machine, as the merge step writes it.
 * @param {number[][]} machines - Sample durations by machine.
 * @returns {Timing} A merged measurement.
 */
function fromMachines(machines) {
    return {
        ...fromSamples(machines.flat()),
        replicates: machines.map((samplesMs, index) => ({
            replicate: index + 1,
            cpu: `CPU ${index + 1}`,
            samplesMs,
        })),
    };
}

/**
 * True when a tool is so far behind the leader that the app has to call it slower: over 1.5 times overall, and
 * over 1.5 times on every machine, or for files from one machine clear of four of the leader's five runs.
 * @param {Timing} leader - The measurement with the lowest median.
 * @param {Timing} entry - The measurement to judge.
 * @returns {boolean} Whether the gap is large and clear.
 */
function isLargeClearGap(leader, entry) {
    if (entry.stats.median / leader.stats.median <= 1.5) {
        return false;
    }
    if (entry.replicates && leader.replicates) {
        const leaderMedians = leader.replicates.map(({ samplesMs }) => summarize(samplesMs).median);
        return entry.replicates.every(
            ({ samplesMs }, index) => summarize(samplesMs).median > 1.5 * leaderMedians[index],
        );
    }
    const sortedLeader = [...leader.samplesMs].sort((a, b) => a - b);
    return sortedLeader[3] < Math.min(...entry.samplesMs);
}

/**
 * Large clear gaps that the app does not call slower.
 * @param {Result} result - A result file.
 * @returns {string[]} One line per wrong verdict.
 */
function hiddenGaps(result) {
    /**
     * @type {Map<string, (InstallEntry | FetchEntry)[]>}
     */
    const groups = new Map();
    for (const entry of result.installs) {
        const key = `install:${entry.set}:${entry.scenario}`;
        groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
    for (const entry of result.fetches) {
        const key = `fetch:${entry.module}:${entry.state}`;
        groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
    return [...groups].flatMap(([key, entries]) => {
        const leader = entries.reduce((best, entry) => (entry.stats.median < best.stats.median ? entry : best));
        const verdicts = compareTimings(entries);
        return entries
            .filter((entry, index) => isLargeClearGap(leader, entry) && verdicts[index].kind !== 'slower')
            .map((entry) => `${result.meta.platform} ${key} ${entry.tool}`);
    });
}

describe('compareTimings', () => {
    it('names a winner only when its runs are clear of the others', () => {
        const verdicts = compareTimings([timing(1000, 50), timing(2500, 50)]);
        expect(verdicts).toEqual([
            { kind: 'best', ratio: 1 },
            { kind: 'slower', ratio: 2.5 },
        ]);
    });

    it('calls it level when the middle halves overlap', () => {
        const verdicts = compareTimings([
            fromSamples([1000, 1100, 1200, 1300, 1400]),
            fromSamples([1100, 1200, 1250, 1350, 1500]),
            fromSamples([1700, 1710, 1720, 1730, 1740]),
        ]);
        expect(verdicts.map((verdict) => verdict.kind)).toEqual(['tie', 'tie', 'slower']);
    });

    it('calls a sub-5% gap a tie even when ranges are disjoint', () => {
        const verdicts = compareTimings([
            fromSamples([1000, 1000, 1000, 1000, 1000]),
            fromSamples([1030, 1030, 1030, 1030, 1030]),
        ]);
        expect(verdicts.map((verdict) => verdict.kind)).toEqual(['tie', 'tie']);
    });

    it('never calls a winner with fewer than three runs', () => {
        const single = compareTimings([fromSamples([100]), fromSamples([101])]);
        expect(single.map((verdict) => verdict.kind)).toEqual(['tie', 'tie']);
        const wideSingle = compareTimings([fromSamples([100]), fromSamples([500])]);
        expect(wideSingle.map((verdict) => verdict.kind)).toEqual(['tie', 'tie']);
        const twoRuns = compareTimings([fromSamples([100, 105]), fromSamples([500, 505])]);
        expect(twoRuns.map((verdict) => verdict.kind)).toEqual(['tie', 'tie']);
    });

    it('returns only when there is a single tool', () => {
        expect(compareTimings([fromSamples([100, 110, 120])])).toEqual([{ kind: 'only', ratio: 1 }]);
    });

    it('calls it a tie when machine replicates disagree on the winner', () => {
        const toolA = {
            ...fromSamples([100, 101, 102, 200, 201, 202]),
            replicates: [
                { replicate: 1, cpu: 'AMD EPYC 9V74', samplesMs: [100, 101, 102] },
                { replicate: 2, cpu: 'Intel 8370C', samplesMs: [200, 201, 202] },
            ],
        };
        const toolB = {
            ...fromSamples([300, 301, 302, 150, 151, 152]),
            replicates: [
                { replicate: 1, cpu: 'AMD EPYC 9V74', samplesMs: [300, 301, 302] },
                { replicate: 2, cpu: 'Intel 8370C', samplesMs: [150, 151, 152] },
            ],
        };
        const verdicts = compareTimings([toolA, toolB]);
        expect(verdicts.map((verdict) => verdict.kind)).toEqual(['tie', 'tie']);

        const multi = fakeResult();
        multi.installs = multi.installs.map((entry) => ({
            ...entry,
            ...(entry.tool === 'npm' ? toolA : toolB),
        }));
        expect(describeLeader(multi, 'small', multi.meta.tools)).toBe(
            'No tool is clearly fastest in any of the 2 scenarios.',
        );
    });

    it('keeps a tool slower on every machine out of a tie between two tools that swap places', () => {
        const verdicts = compareTimings([
            fromMachines([
                [100, 101, 102],
                [200, 201, 202],
            ]),
            fromMachines([
                [150, 151, 152],
                [120, 121, 122],
            ]),
            fromMachines([
                [800, 801, 802],
                [900, 901, 902],
            ]),
        ]);
        expect(verdicts.map((verdict) => verdict.kind)).toEqual(['tie', 'tie', 'slower']);
    });

    it('names a winner that leads on every machine, even when one machine is slow for all tools', () => {
        const verdicts = compareTimings([
            fromMachines([
                [100, 101, 102],
                [300, 301, 302],
            ]),
            fromMachines([
                [150, 151, 152],
                [450, 451, 452],
            ]),
        ]);
        expect(verdicts.map((verdict) => verdict.kind)).toEqual(['best', 'slower']);
    });

    it('does not let one slow outlier hide a 2.16x gap', () => {
        const pnpm = fromSamples([1308, 2996, 1249, 1376, 1549]);
        const npm = fromSamples([2934, 2843, 2976, 2991, 3339]);
        const verdicts = compareTimings([pnpm, npm]);
        expect(verdicts[0]).toEqual({ kind: 'best', ratio: 1 });
        expect(verdicts[1].kind).toBe('slower');
        expect(verdicts[1].ratio).toBeCloseTo(2976 / 1376, 2);
    });

    it('never marks a large clear gap in published results as a tie', () => {
        expect(loadResults().flatMap(hiddenGaps)).toEqual([]);
    });

    it('never marks a large clear gap as a tie after a merge in which two leading tools swap places', () => {
        const tools = ['npm', 'pnpm', 'yarn'];
        /**
         * One replicate in which each tool has its own three runs.
         * @param {number} replicate - Number of the machine.
         * @param {number[]} medians - Middle run of each tool.
         * @returns {import('../bench/lib/runner.js').ReplicateFile} Its result file.
         */
        const machine = (replicate, medians) => {
            const base = fakeResult();
            return {
                ...base,
                meta: {
                    ...base.meta,
                    machines: [{ replicate, cpu: `CPU ${replicate}`, cores: 4, memoryGb: 16, runnerImage: null }],
                },
                installs: tools.map((tool, index) => ({
                    set: 'small',
                    tool,
                    scenario: 'cold',
                    ...timing(medians[index]),
                })),
                fetches: tools.map((tool, index) => ({
                    module: 'left',
                    tool,
                    state: 'warm',
                    ...timing(medians[index]),
                })),
            };
        };
        // The page reads the merged file back from disk, so the test does too
        const merged = JSON.parse(
            JSON.stringify(mergeReplicates([machine(1, [9000, 1000, 1500]), machine(2, [8000, 2000, 1200])])),
        );
        expect(hiddenGaps(merged)).toEqual([]);
        expect(compareTimings(merged.installs).map((verdict) => verdict.kind)).toEqual(['slower', 'tie', 'tie']);
    });
});

describe('compareValues', () => {
    it('marks the smallest, or a tie for smallest', () => {
        expect(compareValues([2, 1]).map((verdict) => verdict.kind)).toEqual(['slower', 'best']);
        expect(compareValues([1, 1]).map((verdict) => verdict.kind)).toEqual(['tie', 'tie']);
        expect(compareValues([1])).toEqual([{ kind: 'only', ratio: 1 }]);
    });
});

describe('leader', () => {
    const result = fakeResult();
    const tools = result.meta.tools;

    it('counts clear wins and close calls', () => {
        expect(countWins(result, 'small', tools)).toEqual({ wins: { npm: 0, pnpm: 2 }, close: 0 });
    });

    it('does not claim a winner when nothing is clear', () => {
        const level = fakeResult();
        level.installs.forEach((entry) => Object.assign(entry, timing(500)));
        expect(describeLeader(level, 'small', tools)).toBe('No tool is clearly fastest in any of the 2 scenarios.');
    });

    it('says nothing when there is nobody to compare with', () => {
        expect(describeLeader(result, 'small', tools.slice(0, 1))).toBe('');
    });

    it('names all tools when two or three tie for the most wins', () => {
        const twoTied = fakeResult();
        twoTied.installs = [
            { set: 'small', tool: 'npm', scenario: 'cold', ...timing(1000) },
            { set: 'small', tool: 'pnpm', scenario: 'cold', ...timing(3000) },
            { set: 'small', tool: 'npm', scenario: 'cold-lock', ...timing(3000) },
            { set: 'small', tool: 'pnpm', scenario: 'cold-lock', ...timing(1000) },
        ];
        expect(describeLeader(twoTied, 'small', tools)).toBe(
            'npm and pnpm are each clearly fastest in 1 of 2 scenarios.',
        );

        const twoTiedWithClose = fakeResult();
        twoTiedWithClose.scenarios.push({
            id: 'warm',
            label: 'Third scenario',
            description: 'three',
            commands: { npm: 'npm c', pnpm: 'pnpm c' },
        });
        twoTiedWithClose.installs = [
            ...twoTied.installs,
            { set: 'small', tool: 'npm', scenario: 'warm', ...timing(1000) },
            { set: 'small', tool: 'pnpm', scenario: 'warm', ...timing(1000) },
        ];
        expect(describeLeader(twoTiedWithClose, 'small', tools)).toBe(
            'npm and pnpm are each clearly fastest in 1 of 3 scenarios; 1 is too close to call.',
        );

        const threeTools = [
            { id: 'npm', label: 'npm', version: '0.0.1', linker: 'test' },
            { id: 'pnpm', label: 'pnpm', version: '0.0.2', linker: 'test' },
            { id: 'yarn', label: 'Yarn', version: '0.0.3', linker: 'test' },
        ];
        const threeTied = fakeResult();
        threeTied.meta.tools = threeTools;
        threeTied.scenarios = [
            { id: 's1', label: 'One', description: 'one', commands: {} },
            { id: 's2', label: 'Two', description: 'two', commands: {} },
            { id: 's3', label: 'Three', description: 'three', commands: {} },
        ];
        threeTied.installs = [
            { set: 'small', tool: 'npm', scenario: 's1', ...timing(1000) },
            { set: 'small', tool: 'pnpm', scenario: 's1', ...timing(3000) },
            { set: 'small', tool: 'yarn', scenario: 's1', ...timing(3000) },
            { set: 'small', tool: 'npm', scenario: 's2', ...timing(3000) },
            { set: 'small', tool: 'pnpm', scenario: 's2', ...timing(1000) },
            { set: 'small', tool: 'yarn', scenario: 's2', ...timing(3000) },
            { set: 'small', tool: 'npm', scenario: 's3', ...timing(3000) },
            { set: 'small', tool: 'pnpm', scenario: 's3', ...timing(3000) },
            { set: 'small', tool: 'yarn', scenario: 's3', ...timing(1000) },
        ];
        expect(describeLeader(threeTied, 'small', threeTools)).toBe(
            'npm, pnpm, and Yarn are each clearly fastest in 1 of 3 scenarios.',
        );

        const threeTiedWithClose = structuredClone(threeTied);
        threeTiedWithClose.scenarios.push(
            { id: 's4', label: 'Four', description: 'four', commands: {} },
            { id: 's5', label: 'Five', description: 'five', commands: {} },
        );
        threeTiedWithClose.installs.push(
            { set: 'small', tool: 'npm', scenario: 's4', ...timing(1000) },
            { set: 'small', tool: 'pnpm', scenario: 's4', ...timing(1000) },
            { set: 'small', tool: 'yarn', scenario: 's4', ...timing(1000) },
            { set: 'small', tool: 'npm', scenario: 's5', ...timing(1000) },
            { set: 'small', tool: 'pnpm', scenario: 's5', ...timing(1000) },
            { set: 'small', tool: 'yarn', scenario: 's5', ...timing(1000) },
        );
        expect(describeLeader(threeTiedWithClose, 'small', threeTools)).toBe(
            'npm, pnpm, and Yarn are each clearly fastest in 1 of 5 scenarios; 2 are too close to call.',
        );
    });
});

describe('formatting', () => {
    it('formats durations, sizes and verdicts', () => {
        expect([840, 1234, 12345, 125000].map(formatMs)).toEqual(['840 ms', '1.23 s', '12.3 s', '2 min 05 s']);
        expect([512000, 84200000, 1.069e9].map(formatBytes)).toEqual(['512 kB', '84.2 MB', '1.07 GB']);
        expect(formatVerdict({ kind: 'slower', ratio: 1.12 })).toBe('12% slower');
        expect(formatVerdict({ kind: 'slower', ratio: 14.6 })).toBe('15x slower');
        expect(formatVerdict({ kind: 'tie', ratio: 1.01 })).toBe('about the same');
        expect(formatVerdict({ kind: 'only', ratio: 1 })).toBe('');
        expect(formatVerdict({ kind: 'best', ratio: 1 }, { best: 'smallest', worse: 'larger' })).toBe('smallest');
    });

    it('moves to the next unit instead of writing a thousand of the smaller one', () => {
        expect([999.4, 999.5, 999.9].map(formatMs)).toEqual(['999 ms', '1.00 s', '1.00 s']);
        expect([999_499, 999_500].map(formatBytes)).toEqual(['999 kB', '1.0 MB']);
        expect([999_499_999, 999_500_000].map(formatBytes)).toEqual(['999 MB', '1.00 GB']);
    });

    it('quotes CSV cells', () => {
        expect(toCsv([['a "b"', 1]])).toBe('"a ""b""","1"');
    });
});
