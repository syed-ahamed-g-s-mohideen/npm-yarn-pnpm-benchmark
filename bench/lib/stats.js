/**
 * Summary statistics for timing samples.
 */

/**
 * Linear-interpolated quantile of an ascending list.
 * @param {number[]} sorted - Values in ascending order.
 * @param {number} q - Quantile between 0 and 1.
 * @returns {number} The value at that quantile.
 */
export function quantile(sorted, q) {
    const position = (sorted.length - 1) * q;
    const low = Math.floor(position);
    const high = Math.ceil(position);
    return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

/**
 * Median, range and spread of a set of samples.
 * @param {number[]} samples - At least one finite number.
 * @returns {{n: number, median: number, min: number, max: number, q1: number, q3: number, mean: number,
 *     stdev: number}} Values rounded to whole units; stdev is the sample standard deviation.
 * @throws {Error} When there are no samples or one is not a finite number.
 */
export function summarize(samples) {
    if (samples.length === 0 || !samples.every(Number.isFinite)) {
        throw new Error(`Cannot summarize samples: ${JSON.stringify(samples)}`);
    }
    const sorted = [...samples].sort((a, b) => a - b);
    const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
    const squares = sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0);
    const stdev = sorted.length > 1 ? Math.sqrt(squares / (sorted.length - 1)) : 0;
    return {
        n: sorted.length,
        median: Math.round(quantile(sorted, 0.5)),
        min: Math.round(sorted[0]),
        max: Math.round(sorted[sorted.length - 1]),
        q1: Math.round(quantile(sorted, 0.25)),
        q3: Math.round(quantile(sorted, 0.75)),
        mean: Math.round(mean),
        stdev: Math.round(stdev),
    };
}
