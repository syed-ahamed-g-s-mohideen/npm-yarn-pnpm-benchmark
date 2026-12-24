/**
 * The machine, versions, commands and packages behind the numbers, and what they cannot tell you.
 * @param {object} props - Component props.
 * @param {object} props.result - The result file in view.
 * @returns {import('react').ReactElement} The method notes.
 */
export default function Setup({ result }) {
    const { meta } = result;
    const facts = [
        ['Measured', new Date(meta.generatedAt).toISOString().slice(0, 10)],
        ['Operating system', meta.os],
        ['Runner image', meta.runnerImage ?? 'unknown'],
        ['Processor', `${meta.cpu}, ${meta.cores} threads`],
        ['Memory', `${meta.memoryGb} GB`],
        ['Node.js', meta.node],
        ['Registry', meta.registry],
        ['Runs per number', meta.runs],
        ['Runs that had to be repeated', result.retries.length],
    ];
    return (
        <>
            <dl className="facts">
                {facts.map(([term, value]) => (
                    <div key={term}>
                        <dt>{term}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
            {meta.runUrl && (
                <p>
                    <a href={meta.runUrl}>The workflow run that produced these numbers</a>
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
            <h3>Scenarios and commands</h3>
            {result.scenarios.map((scenario) => (
                <details key={scenario.id}>
                    <summary>{scenario.label}</summary>
                    <p>{scenario.description}</p>
                    <ul>
                        {meta.tools.map((tool) => (
                            <li key={tool.id}>
                                {tool.label}: <code>{scenario.commands[tool.id]}</code>
                            </li>
                        ))}
                    </ul>
                </details>
            ))}
            <h3>Dependency sets</h3>
            {result.sets.map((set) => (
                <details key={set.id}>
                    <summary>{set.label}</summary>
                    <p>{set.description}</p>
                    <p>
                        {Object.entries(set.dependencies).map(([name, version]) => (
                            <code key={name}>
                                {name}@{version}
                            </code>
                        ))}
                    </p>
                </details>
            ))}
            <h3>What these numbers cannot tell you</h3>
            <ul>
                <li>They are from shared cloud runners, so compare tools within one run, not across dates.</li>
                <li>The public registry and network are part of every cold figure.</li>
                <li>Install scripts are skipped, so native builds and downloads in postinstall are not counted.</li>
                <li>Your dependency tree, disk, antivirus and private registry can change the order.</li>
                <li>Sizes are file sizes, with a hard-linked file counted once, not blocks used on disk.</li>
            </ul>
        </>
    );
}
