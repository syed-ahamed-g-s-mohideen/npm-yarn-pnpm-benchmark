import { useState } from 'react';

/**
 * Horizontal bars, grouped, one bar per tool. Each bar is labeled with its value and can carry a range.
 * @param {object} props - Component props.
 * @param {string} props.name - Accessible name of the chart.
 * @param {Array<{id: string, label: string, note?: string, rows: Array<{tool: {id: string, label: string},
 *     value: number, min?: number, max?: number, details?: string[]}>}>} props.groups - Data to draw.
 * @param {(value: number) => string} props.format - Turns a value into text.
 * @returns {import('react').ReactElement} The chart.
 */
export default function BarGroups({ name, groups, format }) {
    const [ownScale, setOwnScale] = useState(false);
    const longest = (rows) => Math.max(...rows.map((row) => row.max ?? row.value));
    const overall = longest(groups.flatMap((group) => group.rows));
    return (
        <figure className="bars" aria-label={name}>
            {groups.length > 1 && (
                <label className="check">
                    <input type="checkbox" checked={ownScale} onChange={(event) => setOwnScale(event.target.checked)} />
                    Scale each group on its own
                </label>
            )}
            {groups.map((group) => {
                const scale = ownScale ? longest(group.rows) : overall;
                const percent = (value) => `${(value / scale) * 100}%`;
                return (
                    <div className="group" key={group.id}>
                        <h3>
                            {group.label}
                            {group.note && <span>{group.note}</span>}
                        </h3>
                        <ul>
                            {group.rows.map(({ tool, value, min, max, details }) => (
                                <li key={tool.id} className={`tool-${tool.id}`} tabIndex={0}>
                                    <span className="name">{tool.label}</span>
                                    <span className="track">
                                        <span className="bar" style={{ width: percent(value) }} />
                                        {max > min && (
                                            <span
                                                className="range"
                                                style={{ left: percent(min), width: percent(max - min) }}
                                            />
                                        )}
                                    </span>
                                    <span className="value">{format(value)}</span>
                                    {details && (
                                        <span className="tip" role="tooltip">
                                            <strong>{tool.label}</strong>
                                            {details.map((line) => (
                                                <span key={line}>{line}</span>
                                            ))}
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                );
            })}
        </figure>
    );
}
