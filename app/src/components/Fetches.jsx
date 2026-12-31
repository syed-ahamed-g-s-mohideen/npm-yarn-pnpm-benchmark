import { useState } from 'react';

import styles from './Grid.module.css';
import { timingRows } from './rows.js';
import Bars from './ui/Bars.jsx';
import Section from './ui/Section.jsx';
import SegmentedControl from './ui/SegmentedControl.jsx';

/**
 * @import { Result, Tool } from '../types.js'
 */

/**
 * Time to add a single package to an empty project.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @param {Tool[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The section, with an empty or filled cache switch.
 */
export default function Fetches({ result, tools }) {
    const [state, setState] = useState('cold');
    /**
     * The measurement of one package and tool in the chosen cache state.
     * @param {string} module - Package name.
     * @param {string} tool - Tool id.
     * @returns {Result['fetches'][number]} The measurement.
     * @throws {Error} When the file has none.
     */
    const find = (/** @type {string} */ module, /** @type {string} */ tool) => {
        const found = result.fetches.find(
            (entry) => entry.module === module && entry.tool === tool && entry.state === state,
        );
        if (!found) {
            throw new Error(`No fetch measurement for ${module}, ${tool}, ${state}`);
        }
        return found;
    };
    return (
        <Section
            title="Fetching one package"
            lead="Adding a single package to an empty project."
            aside={
                <SegmentedControl
                    label="Cache state"
                    value={state}
                    options={[
                        { value: 'cold', label: 'Empty cache' },
                        { value: 'warm', label: 'Filled cache' },
                    ]}
                    onChange={setState}
                />
            }
        >
            <div className={styles.two}>
                {result.modules.map((module) => (
                    <article key={module.name}>
                        <h3 className={styles.title}>
                            {module.name} {module.version}
                        </h3>
                        <p className={styles.note}>{module.note}</p>
                        <Bars
                            label={`Fetch: ${module.name}`}
                            rows={timingRows(
                                tools,
                                tools.map((tool) => find(module.name, tool.id)),
                            )}
                        />
                    </article>
                ))}
            </div>
        </Section>
    );
}
