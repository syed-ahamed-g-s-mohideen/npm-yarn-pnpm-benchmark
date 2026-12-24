import { formatMs, formatRatio } from '../format.js';
import { findInstall, ratios } from '../select.js';

/**
 * Scenarios against tools. The darker a cell, the further it is from the fastest tool in that row.
 * @param {object} props - Component props.
 * @param {object} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {string} props.scenario - Selected scenario id or "all".
 * @param {object[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The matrix.
 */
export default function Heatmap({ result, set, scenario, tools }) {
    return (
        <div className="scroll">
            <table className="heatmap">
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
                    {result.scenarios.map((row) => {
                        const medians = tools.map((tool) => findInstall(result, set, tool.id, row.id).stats.median);
                        const relative = ratios(medians);
                        return (
                            <tr key={row.id} className={row.id === scenario ? 'selected' : undefined}>
                                <th scope="row">{row.label}</th>
                                {tools.map((tool, index) => (
                                    <td key={tool.id} style={{ '--heat': Math.min(1, (relative[index] - 1) / 3) }}>
                                        <strong>{formatRatio(relative[index])}</strong>
                                        <span>{formatMs(medians[index])}</span>
                                    </td>
                                ))}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
