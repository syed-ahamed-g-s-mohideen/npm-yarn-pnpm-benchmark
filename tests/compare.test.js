import { describe, expect, it } from 'vitest';

import { compareTimings, compareValues, countWins, describeLeader } from '../app/src/lib/compare.js';
import { toCsv } from '../app/src/lib/csv.js';
import { formatBytes, formatMs, formatVerdict } from '../app/src/lib/format.js';
import { fakeResult, timing } from './results.fixture.js';

describe('compareTimings', () => {
    it('names a winner only when its runs are clear of the others', () => {
        const verdicts = compareTimings([timing(1000, 50), timing(2500, 50)]);
        expect(verdicts).toEqual([
            { kind: 'best', ratio: 1 },
            { kind: 'slower', ratio: 2.5 },
        ]);
    });

    it('calls it level when the run ranges overlap', () => {
        const verdicts = compareTimings([timing(1024, 180), timing(1034, 450), timing(1700, 20)]);
        expect(verdicts.map((verdict) => verdict.kind)).toEqual(['tie', 'tie', 'slower']);
    });
});

describe('compareValues', () => {
    it('marks the smallest, or a tie for smallest', () => {
        expect(compareValues([2, 1]).map((verdict) => verdict.kind)).toEqual(['slower', 'best']);
        expect(compareValues([1, 1]).map((verdict) => verdict.kind)).toEqual(['tie', 'tie']);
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
});

describe('formatting', () => {
    it('formats durations, sizes and verdicts', () => {
        expect([840, 1234, 12345, 125000].map(formatMs)).toEqual(['840 ms', '1.23 s', '12.3 s', '2 min 05 s']);
        expect([512000, 84200000, 1.069e9].map(formatBytes)).toEqual(['512 kB', '84.2 MB', '1.07 GB']);
        expect(formatVerdict({ kind: 'slower', ratio: 1.12 })).toBe('12% slower');
        expect(formatVerdict({ kind: 'slower', ratio: 14.6 })).toBe('15x slower');
        expect(formatVerdict({ kind: 'tie', ratio: 1.01 })).toBe('about the same');
        expect(formatVerdict({ kind: 'best', ratio: 1 }, { best: 'smallest', worse: 'larger' })).toBe('smallest');
    });

    it('quotes CSV cells', () => {
        expect(toCsv([['a "b"', 1]])).toBe('"a ""b""","1"');
    });
});
