/**
 * Pure helpers that pull what a view needs out of a result file.
 */

/**
 * The install measurement for one tool, dependency set and scenario.
 * @param {object} result - A result file.
 * @param {string} set - Dependency set id.
 * @param {string} tool - Tool id.
 * @param {string} scenario - Scenario id.
 * @returns {object | undefined} The entry with samplesMs and stats.
 */
export function findInstall(result, set, tool, scenario) {
    return result.installs.find((entry) => entry.set === set && entry.tool === tool && entry.scenario === scenario);
}

/**
 * Each value divided by the smallest one.
 * @param {number[]} values - Positive numbers.
 * @returns {number[]} Ratios, 1 for the smallest.
 */
export function ratios(values) {
    const best = Math.min(...values);
    return values.map((value) => value / best);
}

/**
 * How many scenarios each tool has the lowest median in. A tie counts for every tool that shares it.
 * @param {object} result - A result file.
 * @param {string} set - Dependency set id.
 * @param {string[]} tools - Tool ids being compared.
 * @returns {Record<string, number>} Wins by tool id.
 */
export function countWins(result, set, tools) {
    const wins = Object.fromEntries(tools.map((tool) => [tool, 0]));
    for (const scenario of result.scenarios) {
        const medians = tools.map((tool) => findInstall(result, set, tool, scenario.id).stats.median);
        const best = Math.min(...medians);
        tools.filter((tool, index) => medians[index] === best).forEach((tool) => (wins[tool] += 1));
    }
    return wins;
}

/**
 * Turns table rows into CSV text.
 * @param {Array<Array<string | number>>} rows - Header row first.
 * @returns {string} CSV with quoted cells.
 */
export function toCsv(rows) {
    return rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
}
