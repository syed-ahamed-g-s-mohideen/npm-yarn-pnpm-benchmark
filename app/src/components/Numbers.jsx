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
 * @property {string} project - Dependency set label.
 * @property {string} scenario - Scenario label.
 * @property {string} tool - Tool label.
 * @property {number} median - Median milliseconds.
 * @property {number} min - Fastest run.
 * @property {number} max - Slowest run.
 * @property {number} stdev - Standard deviation.
 * @property {number[]} samples - Every run.
 */

/** @type {Array<{key: Exclude<keyof Row, 'id' | 'samples'>, label: string, numeric?: boolean}>} */
const COLUMNS = [
    { key: 'project', label: 'Project' },
    { key: 'scenario', label: 'Scenario' },
    { key: 'tool', label: 'Tool' },
    { key: 'median', label: 'Median', numeric: true },
    { key: 'min', label: 'Fastest', numeric: true },
    { key: 'max', label: 'Slowest', numeric: true },
    { key: 'stdev', label: 'Std dev', numeric: true },
];

/**
 * Sortable table of every install measurement that matches the filters, with each run and a CSV download.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {string} props.scenario - Scenario id or "all".
 * @param {Tool[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The table.
 */
export default function Numbers({ result, set, scenario, tools }) {
    const [sort, setSort] = useState(
        /** @type {{key: (typeof COLUMNS)[number]['key'] | null, direction: number}} */ ({ key: null, direction: 1 }),
    );
    const [everyProject, setEveryProject] = useState(false);
    const label = (/** @type {Array<{id: string, label: string}>} */ list, /** @type {string} */ id) =>
        list.find((entry) => entry.id === id)?.label ?? id;

    /** @type {Row[]} */
    const rows = result.installs
        .filter((entry) => everyProject || entry.set === set)
        .filter((entry) => scenario === 'all' || entry.scenario === scenario)
        .filter((entry) => tools.some((tool) => tool.id === entry.tool))
        .map((entry) => ({
            id: `${entry.set}-${entry.scenario}-${entry.tool}`,
            project: label(result.sets, entry.set),
            scenario: label(result.scenarios, entry.scenario),
            tool: label(result.meta.tools, entry.tool),
            median: entry.stats.median,
            min: entry.stats.min,
            max: entry.stats.max,
            stdev: entry.stats.stdev,
            samples: entry.samplesMs,
        }));
    const { key } = sort;
    if (key) {
        rows.sort((a, b) => {
            const [x, y] = [a[key], b[key]];
            return sort.direction * (typeof x === 'number' ? x - Number(y) : x.localeCompare(String(y)));
        });
    }

    /** Saves the rows in view, with times in milliseconds. */
    function download() {
        const csv = toCsv([
            [...COLUMNS.map((column) => column.label), 'Each run'],
            ...rows.map((row) => [...COLUMNS.map((column) => row[column.key]), row.samples.join(' ')]),
        ]);
        downloadCsv(`install-times-${platformName(result.meta.platform).toLowerCase()}.csv`, csv);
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
            <div className={styles.scroll} role="region" aria-label="All install numbers" tabIndex={0}>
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
