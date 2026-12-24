import { findInstall } from '../lib/compare.js';
import styles from './Grid.module.css';
import { timingRows } from './rows.js';
import Bars from './ui/Bars.jsx';
import Section from './ui/Section.jsx';

/**
 * @import { Result, Scenario, Tool } from '../types.js'
 */

/**
 * The same scenario across all projects on one scale, to show how time grows with size.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @param {Scenario} props.scenario - Scenario compared.
 * @param {Tool[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The section.
 */
export default function Projects({ result, scenario, tools }) {
    const groups = result.sets.map((set) => ({
        set,
        timings: tools.map((tool) => findInstall(result, set.id, tool.id, scenario.id)),
    }));
    const scale = Math.max(...groups.flatMap((group) => group.timings.map((timing) => timing.stats.max)));
    return (
        <Section title="As projects grow" lead={`${scenario.label}, all three projects on one scale.`}>
            <div className={styles.one}>
                {groups.map(({ set, timings }) => (
                    <article key={set.id}>
                        <h3 className={styles.title}>{set.label}</h3>
                        <p className={styles.note}>
                            {set.description} {Object.keys(set.dependencies).length} direct dependencies.
                        </p>
                        <Bars label={`By project: ${set.label}`} scale={scale} rows={timingRows(tools, timings)} />
                    </article>
                ))}
            </div>
        </Section>
    );
}
