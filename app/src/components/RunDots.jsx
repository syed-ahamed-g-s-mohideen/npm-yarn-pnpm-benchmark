import { formatMs } from '../format.js';
import { findInstall } from '../select.js';

/**
 * Every individual run as a dot, with a tick at the median, so the spread is visible.
 * @param {object} props - Component props.
 * @param {object} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {object[]} props.scenarios - Scenarios to draw.
 * @param {object[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} One strip per tool in each scenario.
 */
export default function RunDots({ result, set, scenarios, tools }) {
    return (
        <div className="dots">
            {scenarios.map((scenario) => {
                const entries = tools.map((tool) => ({ ...findInstall(result, set, tool.id, scenario.id), tool }));
                const scale = Math.max(...entries.map((entry) => entry.stats.max)) * 1.03;
                const left = (value) => `${(value / scale) * 100}%`;
                return (
                    <figure key={scenario.id} aria-label={`Every run: ${scenario.label}`}>
                        <figcaption>{scenario.label}</figcaption>
                        {entries.map(({ tool, samplesMs, stats }) => (
                            <div className={`strip tool-${tool.id}`} key={tool.id}>
                                <span className="name">{tool.label}</span>
                                <span className="track">
                                    <span className="median" style={{ left: left(stats.median) }} />
                                    {samplesMs.map((sample, index) => (
                                        <span
                                            // Samples have no identity beyond their position in the run order.
                                            key={index}
                                            className="dot"
                                            style={{ left: left(sample) }}
                                            title={`Run ${index + 1}: ${formatMs(sample)}`}
                                        />
                                    ))}
                                </span>
                            </div>
                        ))}
                        <div className="axis">
                            <span>0</span>
                            <span>{formatMs(scale / 2)}</span>
                            <span>{formatMs(scale)}</span>
                        </div>
                    </figure>
                );
            })}
        </div>
    );
}
