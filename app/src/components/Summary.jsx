import { compareTimings, describeLeader, findInstall } from '../lib/compare.js';
import { formatMs, formatVerdict } from '../lib/format.js';
import styles from './Summary.module.css';

/**
 * @import { Result, Scenario, Tool } from '../types.js'
 */

/**
 * The headline: each tool's time in one scenario, and who leads across all of them.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {Scenario} props.scenario - Scenario the large numbers describe.
 * @param {Tool[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The summary.
 */
export default function Summary({ result, set, scenario, tools }) {
    const timings = tools.map((tool) => findInstall(result, set, tool.id, scenario.id));
    const verdicts = compareTimings(timings);
    return (
        <section className={styles.summary} aria-label="Summary">
            <p className={styles.headline}>{describeLeader(result, set, tools)}</p>
            <p className={styles.caption}>Median times for: {scenario.label.toLowerCase()}.</p>
            <ul className={styles.grid}>
                {tools.map((tool, index) => (
                    <li key={tool.id} style={{ '--series': `var(--tool-${tool.id})` }}>
                        <span className={styles.name}>{tool.label}</span>
                        <strong className={styles.value}>{formatMs(timings[index].stats.median)}</strong>
                        {verdicts[index].kind !== 'only' && (
                            <span className={styles.note}>{formatVerdict(verdicts[index])}</span>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
