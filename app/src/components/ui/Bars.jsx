import styles from './Bars.module.css';

/**
 * One bar in a chart.
 * @typedef {object} BarRow
 * @property {string} id - Tool id, which picks the colour.
 * @property {string} label - Tool name.
 * @property {number} value - Length of the bar.
 * @property {string} text - The value written out.
 * @property {string} [note] - How it compares.
 * @property {boolean} [isBest] - Emphasises the winner.
 * @property {number[]} [samples] - Single runs, drawn as dots.
 */

/**
 * Horizontal bars with their values written out.
 * @param {object} props - Component props.
 * @param {string} props.label - Accessible name of the list.
 * @param {BarRow[]} props.rows - Bars to draw.
 * @param {number} [props.scale] - Full width, default the largest.
 * @returns {import('react').ReactElement} The list.
 */
export default function Bars({ label, rows, scale }) {
    const full = scale ?? Math.max(...rows.flatMap((row) => [row.value, ...(row.samples ?? [])]));
    /**
     * Where a value falls along the track.
     * @param {number} value - Value in the unit of the rows.
     * @returns {string} CSS percentage.
     */
    const percent = (value) => `${(value / full) * 100}%`;
    return (
        <div className={styles.container}>
            <ul className={styles.list} aria-label={label}>
                {rows.map((row) => (
                    <li key={row.id} className={styles.row} style={{ '--series': `var(--tool-${row.id})` }}>
                        <span className={styles.name}>{row.label}</span>
                        <span className={styles.track} aria-hidden="true">
                            <span className={styles.bar} style={{ width: percent(row.value) }} />
                            {row.samples?.map((sample, index) => (
                                <span
                                    // A run is identified only by its position.
                                    key={index}
                                    className={styles.dot}
                                    style={{ left: percent(sample) }}
                                />
                            ))}
                        </span>
                        <span className={styles.value}>{row.text}</span>
                        <span className={row.isBest ? styles.best : styles.note}>{row.note}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
