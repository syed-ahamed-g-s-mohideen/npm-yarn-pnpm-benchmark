import { formatDate } from '../lib/format.js';
import styles from './Method.module.css';

/**
 * @import { Result } from '../types.js'
 */

/**
 * The machine, versions, commands and packages behind the numbers.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @returns {import('react').ReactElement} The method notes.
 */
export default function Method({ result }) {
    const { meta } = result;
    const machineCount = meta.machines?.length ?? 1;
    const processor =
        meta.machines && meta.machines.length > 1
            ? `${[...new Set(meta.machines.map((machine) => machine.cpu))].join('; ')} (${machineCount} machines)`
            : `${meta.cpu}, ${meta.cores} threads`;
    const facts = [
        ['Measured', formatDate(meta.generatedAt)],
        ['Operating system', meta.os],
        ['Runner image', meta.runnerImage ?? 'unknown'],
        ['Machines', machineCount],
        ['Processor', processor],
        ['Memory', `${meta.memoryGb} GB`],
        ['Node.js', meta.node],
        ['Registry', meta.registry],
        ['Runs per number', meta.runs],
        ['Runs repeated after a failure', result.retries.length],
    ];
    return (
        <div className={styles.method}>
            <dl className={styles.facts}>
                {facts.map(([term, value]) => (
                    <div key={term}>
                        <dt>{term}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
            {meta.runUrl && (
                <p>
                    <a href={meta.runUrl}>The workflow run behind these numbers</a>
                </p>
            )}
            <h3>Versions and layout</h3>
            <ul>
                {meta.tools.map((tool) => (
                    <li key={tool.id}>
                        {tool.label} {tool.version}: {tool.linker}
                    </li>
                ))}
            </ul>
            <h3>Commands</h3>
            {result.scenarios.map((scenario) => (
                <div key={scenario.id}>
                    <h4>{scenario.label}</h4>
                    <ul>
                        {meta.tools.map((tool) => (
                            <li key={tool.id}>
                                <code>{scenario.commands[tool.id]}</code> <span>{tool.label}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
            <h3>Dependencies</h3>
            {result.sets.map((set) => (
                <div key={set.id}>
                    <h4>{set.label}</h4>
                    <p>
                        {Object.entries(set.dependencies).map(([name, version]) => (
                            <code key={name} className={styles.package}>
                                {name}@{version}
                            </code>
                        ))}
                    </p>
                </div>
            ))}
        </div>
    );
}
