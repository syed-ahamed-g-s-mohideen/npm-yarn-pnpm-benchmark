import { useState } from 'react';

import { downloadCsv, toCsv } from '../lib/csv.js';
import { formatMs, platformName } from '../lib/format.js';
import styles from './Numbers.module.css';

/**
 * @import { Result, Tool } from '../types.js'
 */

/**
 * One table row.
 * @typedef {object} Row
 * @property {string} id - Unique key.
 * @property {string} type - "Install" or "Fetch".
 * @property {string} project - Dependency set label, or package name for fetches.
 * @property {string} scenario - Scenario label, or cache state for fetches.
 * @property {string} tool - Tool label.
 * @property {number} median - Median milliseconds.
 * @property {number} min - Fastest run.
 * @property {number} max - Slowest run.
 * @property {number} stdev - Standard deviation.
 * @property {number[]} samples - Every run.
 */

/**
 * The words for each cache state of a fetch.
 * @type {Record<string, string>}
 */
const FETCH_STATES = {
    cold: 'Empty cache',
    warm: 'Filled cache',
};

/**
 * @type {Array<{key: Exclude<keyof Row, 'id' | 'samples'>, label: string, numeric?: boolean}>}
 */
const COLUMNS = [
    { key: 'type', label: 'Type' },
    { key: 'project', label: 'Project' },
    { key: 'scenario', label: 'Scenario' },
    { key: 'tool', label: 'Tool' },
    { key: 'median', label: 'Median', numeric: true },
    { key: 'min', label: 'Fastest', numeric: true },
    { key: 'max', label: 'Slowest', numeric: true },
    { key: 'stdev', label: 'Std dev', numeric: true },
];

/**
 * The column sorted by, none at first, and whether upwards (1) or downwards (-1).
 * @type {{key: (typeof COLUMNS)[number]['key'] | null, direction: number}}
 */
const UNSORTED = { key: null, direction: 1 };

/**
 * Sortable table of install and fetch measurements matching the filters, with each run and a CSV download.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {string} props.scenario - Scenario id or "all".
 * @param {Tool[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The table.
 */
export default function Numbers({ result, set, scenario, tools }) {
    const [sort, setSort] = useState(UNSORTED);
    const [everyProject, setEveryProject] = useState(false);
    /**
     * The name a reader knows an entry by.
     * @param {Array<{id: string, label: string}>} list - Entries with their names.
     * @param {string} id - Id to look up.
     * @returns {string} Its label, or the id when the list does not have it.
     */
    const label = (list, id) => list.find((entry) => entry.id === id)?.label ?? id;

    /**
     * @type {Row[]}
     */
    const installRows = result.installs
        .filter((entry) => everyProject || entry.set === set)
        .filter((entry) => scenario === 'all' || entry.scenario === scenario)
        .filter((entry) => tools.some((tool) => tool.id === entry.tool))
        .map((entry) => ({
            id: `install-${entry.set}-${entry.scenario}-${entry.tool}`,
            type: 'Install',
            project: label(result.sets, entry.set),
            scenario: label(result.scenarios, entry.scenario),
            tool: label(result.meta.tools, entry.tool),
            median: entry.stats.median,
            min: entry.stats.min,
            max: entry.stats.max,
            stdev: entry.stats.stdev,
            samples: entry.samplesMs,
        }));
    /**
     * @type {Row[]}
     */
    const fetchRows =
        scenario === 'all'
            ? result.fetches
                  .filter((entry) => tools.some((tool) => tool.id === entry.tool))
                  .map((entry) => ({
                      id: `fetch-${entry.module}-${entry.state}-${entry.tool}`,
                      type: 'Fetch',
                      project: entry.module,
                      scenario: FETCH_STATES[entry.state] ?? entry.state,
                      tool: label(result.meta.tools, entry.tool),
                      median: entry.stats.median,
                      min: entry.stats.min,
                      max: entry.stats.max,
                      stdev: entry.stats.stdev,
                      samples: entry.samplesMs,
                  }))
            : [];
    const rows = [...installRows, ...fetchRows];
    const { key } = sort;
    if (key) {
        rows.sort((a, b) => {
            const [x, y] = [a[key], b[key]];
            return sort.direction * (typeof x === 'number' ? x - Number(y) : x.localeCompare(String(y)));
        });
    }

    /**
     * Saves the rows in view, with times in milliseconds.
     */
    function download() {
        const csv = toCsv([
            [...COLUMNS.map((column) => column.label), 'Each run'],
            ...rows.map((row) => [...COLUMNS.map((column) => row[column.key]), row.samples.join(' ')]),
        ]);
        downloadCsv(`timings-${platformName(result.meta.platform).toLowerCase()}.csv`, csv);
    }

    return (
        <>
            <div className={styles.actions}>
                <label>
                    <input
                        type="checkbox"
                        checked={everyProject}
                        onChange={(event) => setEveryProject(event.target.checked)}
                    />
                    Every project
                </label>
                <button type="button" className={styles.button} onClick={download}>
                    Download CSV
                </button>
            </div>
            <div className={styles.scroll} role="region" aria-label="All timing numbers" tabIndex={0}>
                <table className={styles.table}>
                    <thead>
                        <tr>
                            {COLUMNS.map((column) => (
                                <th
                                    key={column.key}
                                    scope="col"
                                    className={column.numeric ? styles.numeric : undefined}
                                    aria-sort={
                                        sort.key === column.key
                                            ? sort.direction === 1
                                                ? 'ascending'
                                                : 'descending'
                                            : undefined
                                    }
                                >
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setSort({
                                                key: column.key,
                                                direction: sort.key === column.key ? -sort.direction : 1,
                                            })
                                        }
                                    >
                                        {column.label}
                                    </button>
                                </th>
                            ))}
                            <th scope="col">Each run</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.id}>
                                {COLUMNS.map((column) => (
                                    <td key={column.key} className={column.numeric ? styles.numeric : undefined}>
                                        {column.numeric ? formatMs(Number(row[column.key])) : row[column.key]}
                                    </td>
                                ))}
                                <td className={styles.runs}>{row.samples.map(formatMs).join(', ')}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}
