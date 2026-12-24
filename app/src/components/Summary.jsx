import { formatMs, formatRatio } from '../format.js';
import { countWins, findInstall, ratios } from '../select.js';

/**
 * One tile per tool: its time in the chosen scenario, or how often it was fastest across all of them.
 * @param {object} props - Component props.
 * @param {object} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {string} props.scenario - Scenario id or "all".
 * @param {object[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The tiles.
 */
export default function Summary({ result, set, scenario, tools }) {
    let tiles;
    if (scenario === 'all') {
        const wins = countWins(
            result,
            set,
            tools.map((tool) => tool.id),
        );
        tiles = tools.map((tool) => ({
            tool,
            value: `${wins[tool.id]} of ${result.scenarios.length}`,
            note: 'scenarios with the lowest median',
        }));
    } else {
        const stats = tools.map((tool) => findInstall(result, set, tool.id, scenario).stats);
        const relative = ratios(stats.map((entry) => entry.median));
        tiles = tools.map((tool, index) => ({
            tool,
            value: formatMs(stats[index].median),
            note: formatRatio(relative[index]),
        }));
    }
    return (
        <ul className="tiles">
            {tiles.map(({ tool, value, note }) => (
                <li key={tool.id} className={`tool-${tool.id}`}>
                    <span className="name">
                        <span className="swatch" />
                        {tool.label}
                    </span>
                    <strong>{value}</strong>
                    <span className="note">{note}</span>
                </li>
            ))}
        </ul>
    );
}
