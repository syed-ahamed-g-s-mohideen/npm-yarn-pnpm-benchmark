/** @import { InstallEntry, Result, Timing, Tool } from '../types.js' */

const PRACTICAL_RATIO = 1.05;
const MIN_RUNS = 3;

/**
 * Where a value stands against the lowest one. "only" means there is nothing to compare with. A "tie" means
 * fewer than three runs were taken, the difference is under 5%, or the middle halves (interquartile ranges,
 * q1 to q3) overlap, so one outlier cannot hide a clear gap.
 * @typedef {{kind: 'best' | 'tie' | 'slower' | 'only', ratio: number}} Verdict
 */

/**
 * The install measurement for one tool, dependency set and scenario.
 * @param {Result} result - A result file.
 * @param {string} set - Dependency set id.
 * @param {string} tool - Tool id.
 * @param {string} scenario - Scenario id.
 * @returns {InstallEntry} The measurement.
 * @throws {Error} When the file has no such measurement.
 */
export function findInstall(result, set, tool, scenario) {
    const found = result.installs.find(
        (entry) => entry.set === set && entry.tool === tool && entry.scenario === scenario,
    );
    if (!found) {
        throw new Error(`No measurement for ${set}, ${tool}, ${scenario}`);
    }
    return found;
}

/**
 * True when measurements span multiple machine replicates whose per-replicate winners differ.
 * @param {Timing[]} timings - Measurements of the same thing by different tools.
 * @returns {boolean} Whether replicates disagree on the fastest tool.
 */
function replicatesDisagree(timings) {
    if (!timings.every((entry) => entry.replicates && entry.replicates.length > 1)) {
        return false;
    }
    const ids = (timings[0].replicates ?? []).map((rep) => rep.replicate);
    /** @type {Set<number>} */
    const winners = new Set();
    for (const replicateId of ids) {
        let bestIndex = -1;
        let bestMedian = Number.POSITIVE_INFINITY;
        for (let index = 0; index < timings.length; index += 1) {
            const match = timings[index].replicates?.find((rep) => rep.replicate === replicateId);
            if (!match || match.samplesMs.length === 0) {
                return false;
            }
            const sorted = [...match.samplesMs].sort((a, b) => a - b);
            const mid = Math.floor(sorted.length / 2);
            const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
            if (median < bestMedian) {
                bestMedian = median;
                bestIndex = index;
            }
        }
        winners.add(bestIndex);
    }
    return winners.size > 1;
}

/**
 * Compares timings by median. Requires at least three runs per measurement and consistent winners across
 * machine replicates when present; any within 5% of the leader, or whose middle half (q1 to q3) overlaps the
 * leader's middle half, counts as level with the leader so a single outlier cannot hide a large gap.
 * @param {Timing[]} timings - Measurements of the same thing by different tools.
 * @returns {Verdict[]} One verdict per timing, in the same order.
 */
export function compareTimings(timings) {
    if (timings.length === 1) {
        return [{ kind: 'only', ratio: 1 }];
    }
    const leader = timings.reduce((best, entry) => (entry.stats.median < best.stats.median ? entry : best));
    if (timings.some((entry) => entry.stats.n < MIN_RUNS) || replicatesDisagree(timings)) {
        return timings.map((entry) => ({ kind: 'tie', ratio: entry.stats.median / leader.stats.median }));
    }
    const level = timings.filter(
        (entry) => entry.stats.median / leader.stats.median < PRACTICAL_RATIO || entry.stats.q1 <= leader.stats.q3,
    );
    return timings.map((entry) => {
        const ratio = entry.stats.median / leader.stats.median;
        if (!level.includes(entry)) {
            return { kind: 'slower', ratio };
        }
        return { kind: level.length > 1 ? 'tie' : 'best', ratio };
    });
}

/**
 * Compares plain numbers that have no spread, such as sizes.
 * @param {number[]} values - Positive numbers.
 * @returns {Verdict[]} Smallest marked "best", or "tie" when shared.
 */
export function compareValues(values) {
    if (values.length === 1) {
        return [{ kind: 'only', ratio: 1 }];
    }
    const least = Math.min(...values);
    const shared = values.filter((value) => value === least).length > 1;
    return values.map((value) => {
        if (value === least) {
            return { kind: shared ? 'tie' : 'best', ratio: 1 };
        }
        return { kind: 'slower', ratio: value / least };
    });
}

/**
 * How many scenarios each tool is clearly fastest in, and how many have no clear winner.
 * @param {Result} result - A result file.
 * @param {string} set - Dependency set id.
 * @param {Tool[]} tools - Tools being compared.
 * @returns {{wins: Record<string, number>, close: number}} Clear wins by tool id, and close scenarios.
 */
export function countWins(result, set, tools) {
    const wins = Object.fromEntries(tools.map((tool) => [tool.id, 0]));
    let close = 0;
    for (const scenario of result.scenarios) {
        const verdicts = compareTimings(tools.map((tool) => findInstall(result, set, tool.id, scenario.id)));
        const winner = verdicts.findIndex((verdict) => verdict.kind === 'best');
        if (winner === -1) {
            close += 1;
        } else {
            wins[tools[winner].id] += 1;
        }
    }
    return { wins, close };
}

/**
 * One sentence on who leads, built from the data so it can never disagree with the charts.
 * @param {Result} result - A result file.
 * @param {string} set - Dependency set id.
 * @param {Tool[]} tools - Tools being compared.
 * @returns {string} The sentence, or an empty string with fewer than two tools.
 */
export function describeLeader(result, set, tools) {
    if (tools.length < 2) {
        return '';
    }
    const total = result.scenarios.length;
    const { wins, close } = countWins(result, set, tools);
    const top = Math.max(...tools.map((tool) => wins[tool.id]));
    if (top === 0) {
        return `No tool is clearly fastest in any of the ${total} scenarios.`;
    }
    const leaders = tools.filter((tool) => wins[tool.id] === top);
    const names = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(
        leaders.map((tool) => tool.label),
    );
    const sentence =
        leaders.length === 1
            ? `${names} is clearly fastest in ${top} of ${total} scenarios`
            : `${names} are each clearly fastest in ${top} of ${total} scenarios`;
    if (close === 0) {
        return `${sentence}.`;
    }
    return `${sentence}; ${close} ${close === 1 ? 'is' : 'are'} too close to call.`;
}
