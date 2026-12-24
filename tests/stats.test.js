import { describe, expect, it } from 'vitest';

import { quantile, summarize } from '../bench/lib/stats.js';

describe('quantile', () => {
    it('interpolates between neighbours', () => {
        expect(quantile([10, 20, 30, 40], 0.5)).toBe(25);
        expect(quantile([10, 20, 30, 40], 0.25)).toBe(17.5);
    });
});

describe('summarize', () => {
    it('reports the median, range and spread of unsorted samples', () => {
        expect(summarize([50, 10, 30, 20, 40])).toEqual({
            n: 5,
            median: 30,
            min: 10,
            max: 50,
            q1: 20,
            q3: 40,
            mean: 30,
            stdev: 16,
        });
    });

    it('gives a single sample no spread', () => {
        expect(summarize([7])).toMatchObject({ n: 1, median: 7, stdev: 0 });
    });

    it('rejects missing or unusable samples instead of reporting a number', () => {
        expect(() => summarize([])).toThrow('Cannot summarize');
        expect(() => summarize([1, NaN])).toThrow('Cannot summarize');
    });
});
