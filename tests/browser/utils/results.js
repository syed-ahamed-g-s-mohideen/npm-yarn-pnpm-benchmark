import { readFileSync } from 'node:fs';

import { formatMs } from '../../../app/src/lib/format.js';
import { must, requireOneOf } from './options.js';

/**
 * @import { Result, Tool } from '../../../app/src/types.js'
 */

/**
 * The filters in force, by the labels a visitor reads. A key left out means the page's own default.
 * @typedef {object} View
 * @property {Result} result - The published file of the runner in view.
 * @property {string} [project] - Label of the project.
 * @property {string} [scenario] - Label of the scenario, or "All scenarios".
 * @property {string[]} [tools] - Labels of the tools shown.
 */

/**
 * A view turned into the entries of its result file.
 * @typedef {object} Shown
 * @property {Result} result - The published file.
 * @property {Result['sets'][number]} set - The project.
 * @property {Result['scenarios']} scenarios - Scenarios the charts cover.
 * @property {Result['scenarios'][number]} headline - Scenario the summary and the project charts show.
 * @property {boolean} isNarrowed - Whether one scenario is chosen.
 * @property {Tool[]} tools - Tools shown, in the order of the file.
 */

/**
 * One time or size in a chart or table, with the number it was written from.
 * @typedef {object} Figure
 * @property {string} label - Tool name.
 * @property {number} value - Milliseconds or bytes.
 */

/**
 * One expected row of the table of all numbers.
 * @typedef {object} Row
 * @property {string[]} text - Type, project, scenario and tool.
 * @property {Record<string, number>} times - Median, fastest, slowest and standard deviation.
 * @property {number[]} samples - Time of each run.
 */

export const ALL_SCENARIOS = 'All scenarios';
/**
 * Shown in the summary and by project while every scenario is selected.
 */
const HEADLINE_SCENARIO = 'cold-lock';

/**
 * Names of the runners, by the platform a result file gives.
 * @type {Record<string, string>}
 */
export const RUNNERS = { linux: 'Ubuntu', win32: 'Windows' };

/**
 * State of the cache behind each choice of the fetch charts.
 * @type {Record<string, string>}
 */
export const CACHES = { 'Empty cache': 'cold', 'Filled cache': 'warm' };

export const COLUMNS = ['Type', 'Project', 'Scenario', 'Tool', 'Median', 'Fastest', 'Slowest', 'Std dev'];

/**
 * The statistic behind each column of times.
 * @type {Record<string, string>}
 */
export const TIME_COLUMNS = { Median: 'median', Fastest: 'min', Slowest: 'max', 'Std dev': 'stdev' };

/**
 * The three charts of disk use: the size each draws and its title.
 * @type {Array<['projectBytes' | 'cacheBytes' | 'totalBytes', string]>}
 */
export const MEASURES = [
    ['projectBytes', 'Project folder'],
    ['cacheBytes', 'Cache or store'],
    ['totalBytes', 'Both together'],
];

/**
 * Reads a published result file.
 * @param {string} name - File name without its ending.
 * @returns {Result} The numbers.
 */
function read(name) {
    return JSON.parse(readFileSync(new URL(`../../../results/${name}.json`, import.meta.url), 'utf8'));
}

/**
 * The published numbers. The tests compare the page with them, so new results need no new tests.
 */
export const published = { linux: read('ubuntu'), windows: read('windows') };

/**
 * The middle value of all runs, worked out here and not taken from the file.
 * @param {number[]} runs - Milliseconds of each run.
 * @returns {number} Their median.
 */
export function median(runs) {
    const sorted = [...runs].sort((a, b) => a - b);
    const half = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/**
 * Turns the labels of a view into the entries of its result file.
 * @param {View} view - The filters in force.
 * @returns {Shown} What the page should draw.
 * @throws {Error} When a label is not in the file.
 */
export function resolve({ result, project = result.sets[0].label, scenario = ALL_SCENARIOS, tools }) {
    const labels = result.meta.tools.map((tool) => tool.label);
    requireOneOf(
        'project',
        project,
        result.sets.map((set) => set.label),
    );
    requireOneOf('scenario', scenario, [ALL_SCENARIOS, ...result.scenarios.map((entry) => entry.label)]);
    for (const tool of tools ?? []) {
        requireOneOf('tools', tool, labels);
    }
    const isNarrowed = scenario !== ALL_SCENARIOS;
    const scenarios = result.scenarios.filter((entry) => !isNarrowed || entry.label === scenario);
    const headline = isNarrowed ? scenarios[0] : result.scenarios.find((entry) => entry.id === HEADLINE_SCENARIO);
    return {
        result,
        set: must(
            result.sets.find((entry) => entry.label === project),
            project,
        ),
        scenarios,
        headline: must(headline, HEADLINE_SCENARIO),
        isNarrowed,
        tools: result.meta.tools.filter((tool) => !tools || tools.includes(tool.label)),
    };
}

/**
 * The install times of some tools in one project and scenario.
 * @param {Result} result - A published file.
 * @param {string} set - Project id.
 * @param {string} scenario - Scenario id.
 * @param {Tool[]} tools - Tools, in display order.
 * @returns {Figure[]} The median of each.
 */
export function installTimes(result, set, scenario, tools) {
    return tools.map((tool) => {
        const found = result.installs.find(
            (entry) => entry.set === set && entry.tool === tool.id && entry.scenario === scenario,
        );
        return { label: tool.label, value: median(must(found, `install of ${tool.label}`).samplesMs) };
    });
}

/**
 * The fetch times of some tools for one package.
 * @param {Result} result - A published file.
 * @param {string} name - Package name.
 * @param {string} cache - Label of the cache state.
 * @param {Tool[]} tools - Tools, in display order.
 * @returns {Figure[]} The median of each.
 */
export function fetchTimes(result, name, cache, tools) {
    return tools.map((tool) => {
        const found = result.fetches.find(
            (entry) => entry.module === name && entry.tool === tool.id && entry.state === CACHES[cache],
        );
        return { label: tool.label, value: median(must(found, `fetch of ${name}`).samplesMs) };
    });
}

/**
 * The rows the table of all numbers should hold, in the order of the published file.
 * @param {Shown} shown - The filters in force.
 * @param {boolean} everyProject - Whether every project is listed.
 * @returns {Row[]} Each row.
 */
export function expectedRows({ result, set, scenarios, isNarrowed, tools }, everyProject) {
    const toolName = new Map(tools.map((tool) => [tool.id, tool.label]));
    /**
     * One row of the table.
     * @param {string} type - "Install" or "Fetch".
     * @param {string} project - Project or package.
     * @param {string} scenario - Scenario or cache state.
     * @param {Result['installs'][number] | Result['fetches'][number]} entry - The measurement.
     * @returns {Row} The row.
     */
    const row = (type, project, scenario, entry) => ({
        text: [type, project, scenario, must(toolName.get(entry.tool), entry.tool)],
        times: { median: entry.stats.median, min: entry.stats.min, max: entry.stats.max, stdev: entry.stats.stdev },
        samples: entry.samplesMs,
    });
    const installs = result.installs
        .filter((entry) => (everyProject || entry.set === set.id) && toolName.has(entry.tool))
        .filter((entry) => scenarios.some((scenario) => scenario.id === entry.scenario))
        .map((entry) =>
            row(
                'Install',
                result.sets.find((found) => found.id === entry.set)?.label ?? entry.set,
                result.scenarios.find((found) => found.id === entry.scenario)?.label ?? entry.scenario,
                entry,
            ),
        );
    const fetches = isNarrowed
        ? []
        : result.fetches
              .filter((entry) => toolName.has(entry.tool))
              .map((entry) =>
                  row('Fetch', entry.module, entry.state === 'cold' ? 'Empty cache' : 'Filled cache', entry),
              );
    return [...installs, ...fetches];
}

/**
 * The text of one row as the table writes it.
 * @param {Row} row - Expected row.
 * @returns {string} Its cells joined by bars.
 */
export function rowText({ text, times, samples }) {
    return [...text, ...Object.values(times).map(formatMs), samples.map(formatMs).join(', ')].join('|');
}
