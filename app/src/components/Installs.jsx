import { findInstall } from '../lib/compare.js';
import styles from './Grid.module.css';
import { timingRows } from './rows.js';
import Bars from './ui/Bars.jsx';
import Section from './ui/Section.jsx';

/**
 * @import { Result, Scenario, Tool } from '../types.js'
 */

/**
 * Install time, one small chart per scenario, each on its own scale.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {Scenario[]} props.scenarios - Scenarios to show.
 * @param {Tool[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The section.
 */
export default function Installs({ result, set, scenarios, tools }) {
    return (
        <Section
            title="Install time"
            lead="The bar is the median and each dot is one run. Every chart has its own scale."
        >
            <div className={scenarios.length > 1 ? styles.two : styles.one}>
                {scenarios.map((scenario) => (
                    <article key={scenario.id}>
                        <h3 className={styles.title}>{scenario.label}</h3>
                        <p className={styles.note}>{scenario.description}</p>
                        <Bars
                            label={`Install time: ${scenario.label}`}
                            rows={timingRows(
                                tools,
                                tools.map((tool) => findInstall(result, set, tool.id, scenario.id)),
                            )}
                        />
                    </article>
                ))}
            </div>
        </Section>
    );
}
