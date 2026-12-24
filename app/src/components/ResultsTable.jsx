import { useState } from 'react';
import { formatMs } from '../format.js';
import { toCsv } from '../select.js';

const COLUMNS = [
    { key: 'setLabel', label: 'Dependency set' },
    { key: 'scenarioLabel', label: 'Scenario' },
    { key: 'toolLabel', label: 'Tool' },
    { key: 'median', label: 'Median', numeric: true },
    { key: 'min', label: 'Fastest', numeric: true },
    { key: 'max', label: 'Slowest', numeric: true },
    { key: 'iqr', label: 'Middle half', numeric: true },
    { key: 'stdev', label: 'Std dev', numeric: true },
    { key: 'n', label: 'Runs', numeric: true, plain: true },
];

/**
 * Sortable table of every install measurement that matches the filters, with a CSV download.
 * @param {object} props - Component props.
 * @param {object} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {string} props.scenario - Scenario id or "all".
 * @param {object[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The table.
 */
export default function ResultsTable({ result, set, scenario, tools }) {
    const [sort, setSort] = useState({ key: null, direction: 1 });
    const [everySet, setEverySet] = useState(false);
    const label = (list, id) => list.find((entry) => entry.id === id).label;
    const rows = result.installs
        .filter((entry) => everySet || entry.set === set)
        .filter((entry) => scenario === 'all' || entry.scenario === scenario)
        .filter((entry) => tools.some((tool) => tool.id === entry.tool))
        .map((entry) => ({
            id: `${entry.set}-${entry.scenario}-${entry.tool}`,
            setLabel: label(result.sets, entry.set),
            scenarioLabel: label(result.scenarios, entry.scenario),
            toolLabel: label(result.meta.tools, entry.tool),
            ...entry.stats,
            iqr: entry.stats.q3 - entry.stats.q1,
        }));
    if (sort.key) {
        rows.sort((a, b) => {
            const [x, y] = [a[sort.key], b[sort.key]];
            return sort.direction * (typeof x === 'number' ? x - y : x.localeCompare(y));
        });
    }

    /** Saves the rows in view as a CSV file, with times in milliseconds. */
    function download() {
        const csv = toCsv([
            COLUMNS.map((column) => column.label),
            ...rows.map((row) => COLUMNS.map((column) => row[column.key])),
        ]);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        link.download = `install-times-${result.meta.platform}.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
    }

    const sortBy = (key) => setSort({ key, direction: sort.key === key ? -sort.direction : 1 });
    return (
        <>
            <div className="table-actions">
                <label className="check">
                    <input type="checkbox" checked={everySet} onChange={(event) => setEverySet(event.target.checked)} />
                    Every dependency set
                </label>
                <button type="button" onClick={download}>
                    Download CSV
                </button>
            </div>
            <div className="scroll">
                <table className="results">
                    <thead>
                        <tr>
                            {COLUMNS.map((column) => (
                                <th
                                    key={column.key}
                                    scope="col"
                                    className={column.numeric ? 'numeric' : undefined}
                                    aria-sort={
                                        sort.key === column.key
                                            ? sort.direction === 1
                                                ? 'ascending'
                                                : 'descending'
                                            : undefined
                                    }
                                >
                                    <button type="button" onClick={() => sortBy(column.key)}>
                                        {column.label}
                                    </button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.id}>
                                {COLUMNS.map((column) => (
                                    <td key={column.key} className={column.numeric ? 'numeric' : undefined}>
                                        {column.numeric && !column.plain ? formatMs(row[column.key]) : row[column.key]}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}
