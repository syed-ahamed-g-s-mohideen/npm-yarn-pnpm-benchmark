/**
 * @import { InstallEntry, Result, Timing, Tool } from '../types.js'
 */

const PRACTICAL_RATIO = 1.05;
const MIN_RUNS = 3;

/**
 * Where a value stands against the lowest one. "only" means there is nothing to compare with. A "tie" means
 * fewer than three runs were taken, or the tool cannot be told apart from the leader: see isLevel.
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
 * The middle value of a list of samples.
 * @param {number[]} samples - At least one number.
 * @returns {number} The median.
 */
function median(samples) {
    const sorted = [...samples].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * True when a tool cannot be told apart from the leader. For timings merged from several machines that means a gap
 * under 5% overall or on at least one machine, because the middle halves of pooled samples only show how much the
 * machines differ. For timings from one machine it means a gap under 5%, or middle halves that overlap.
 * @param {Timing} leader - The measurement with the lowest median.
 * @param {Timing} entry - The measurement to judge.
 * @returns {boolean} Whether the two count as level.
 */
function isLevel(leader, entry) {
    if (entry.stats.median < leader.stats.median * PRACTICAL_RATIO) {
        return true;
    }
    if (!leader.replicates || !entry.replicates || leader.replicates.length < 2) {
        return entry.stats.q1 <= leader.stats.q3;
    }
    const leaderSamples = new Map(leader.replicates.map(({ replicate, samplesMs }) => [replicate, samplesMs]));
    return entry.replicates.some(({ replicate, samplesMs }) => {
        const onSameMachine = leaderSamples.get(replicate);
        return !onSameMachine || median(samplesMs) < median(onSameMachine) * PRACTICAL_RATIO;
    });
}

/**
 * Compares timings by median, one tool at a time against the leader, so two tools that swap places do not hide that
 * a third is far behind. Requires at least three runs per measurement.
 * @param {Timing[]} timings - Measurements of the same thing by different tools.
 * @returns {Verdict[]} One verdict per timing, in the same order.
 */
export function compareTimings(timings) {
    if (timings.length === 1) {
        return [{ kind: 'only', ratio: 1 }];
    }
    const leader = timings.reduce((best, entry) => (entry.stats.median < best.stats.median ? entry : best));
    const tooFewRuns = timings.some((entry) => entry.stats.n < MIN_RUNS);
    const level = timings.filter((entry) => tooFewRuns || entry === leader || isLevel(leader, entry));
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
