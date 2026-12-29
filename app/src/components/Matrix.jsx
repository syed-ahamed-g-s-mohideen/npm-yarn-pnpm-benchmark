import { compareTimings, findInstall } from '../lib/compare.js';
import { formatMs, formatVerdict } from '../lib/format.js';
import styles from './Matrix.module.css';
import Section from './ui/Section.jsx';

/**
 * @import { Result, Tool } from '../types.js'
 */

/**
 * Every scenario against every tool. Shading grows with the gap to the leader, on a log scale so that both
 * small and very large gaps stay distinguishable.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {string} props.scenario - Selected scenario id or "all".
 * @param {Tool[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The section.
 */
export default function Matrix({ result, set, scenario, tools }) {
    const rows = result.scenarios.map((entry) => {
        const timings = tools.map((tool) => findInstall(result, set, tool.id, entry.id));
        return { scenario: entry, timings, verdicts: compareTimings(timings) };
    });
    const widest = Math.max(2, ...rows.flatMap((row) => row.verdicts.map((verdict) => verdict.ratio)));
    return (
        <Section title="At a glance" lead="Each row is compared with its own leader. Darker means further behind.">
            <div className={styles.scroll} role="region" aria-label="Comparison matrix" tabIndex={0}>
                <table className={styles.table}>
                    <thead>
                        <tr>
                            <th scope="col">Scenario</th>
                            {tools.map((tool) => (
                                <th scope="col" key={tool.id}>
                                    {tool.label}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.scenario.id} data-selected={row.scenario.id === scenario || undefined}>
                                <th scope="row">{row.scenario.label}</th>
                                {tools.map((tool, index) => {
                                    const verdict = row.verdicts[index];
                                    const heat =
                                        verdict.kind === 'slower' ? Math.log(verdict.ratio) / Math.log(widest) : 0;
                                    return (
                                        <td key={tool.id} style={{ '--heat': heat }}>
                                            {verdict.kind !== 'only' && (
                                                <span className={verdict.kind === 'best' ? styles.best : undefined}>
                                                    {formatVerdict(verdict)}
                                                </span>
                                            )}
                                            <small>{formatMs(row.timings[index].stats.median)}</small>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Section>
    );
}
