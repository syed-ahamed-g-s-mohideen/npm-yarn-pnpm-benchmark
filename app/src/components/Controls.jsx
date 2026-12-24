/**
 * The filter row that scopes every view below it.
 * @param {object} props - Component props.
 * @param {object[]} props.results - All result files.
 * @param {{platform: string, set: string, scenario: string, tools: string[]}} props.filters - Current choices.
 * @param {object} props.result - The result file in view.
 * @param {(change: object) => void} props.onChange - Receives the changed keys.
 * @returns {import('react').ReactElement} The controls.
 */
export default function Controls({ results, filters, result, onChange }) {
    const toggle = (id) => {
        const tools = filters.tools.includes(id) ? filters.tools.filter((tool) => tool !== id) : [...filters.tools, id];
        if (tools.length > 0) {
            onChange({ tools });
        }
    };
    const names = { linux: 'Ubuntu', win32: 'Windows', darwin: 'macOS' };
    return (
        <form className="controls" onSubmit={(event) => event.preventDefault()}>
            <label>
                Runner
                <select value={filters.platform} onChange={(event) => onChange({ platform: event.target.value })}>
                    {results.map(({ meta }) => (
                        <option key={meta.platform} value={meta.platform}>
                            {names[meta.platform] ?? meta.platform}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                Dependency set
                <select value={filters.set} onChange={(event) => onChange({ set: event.target.value })}>
                    {result.sets.map((set) => (
                        <option key={set.id} value={set.id}>
                            {set.label}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                Scenario
                <select value={filters.scenario} onChange={(event) => onChange({ scenario: event.target.value })}>
                    <option value="all">All scenarios</option>
                    {result.scenarios.map((scenario) => (
                        <option key={scenario.id} value={scenario.id}>
                            {scenario.label}
                        </option>
                    ))}
                </select>
            </label>
            <fieldset>
                <legend>Tools</legend>
                {result.meta.tools.map((tool) => (
                    <button
                        type="button"
                        key={tool.id}
                        className={`chip tool-${tool.id}`}
                        aria-pressed={filters.tools.includes(tool.id)}
                        onClick={() => toggle(tool.id)}
                    >
                        <span className="swatch" />
                        {tool.label}
                    </button>
                ))}
            </fieldset>
        </form>
    );
}
