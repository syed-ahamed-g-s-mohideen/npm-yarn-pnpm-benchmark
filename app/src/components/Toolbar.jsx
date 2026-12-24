import { platformName } from '../lib/format.js';
import styles from './Toolbar.module.css';
import SegmentedControl from './ui/SegmentedControl.jsx';
import ToolToggles from './ui/ToolToggles.jsx';

/**
 * @import { Result } from '../types.js'
 */

/**
 * What the reader has chosen to look at.
 * @typedef {object} Filters
 * @property {string} platform - Runner platform.
 * @property {string} set - Dependency set id.
 * @property {string} scenario - Scenario id or "all".
 * @property {string[]} tools - Tool ids shown.
 */

/**
 * The filters that scope every view below them.
 * @param {object} props - Component props.
 * @param {Result[]} props.results - All result files.
 * @param {Result} props.result - The result file in view.
 * @param {Filters} props.filters - Current choices.
 * @param {(change: Partial<Filters>) => void} props.onChange - Receives the changed keys.
 * @returns {import('react').ReactElement} The toolbar.
 */
export default function Toolbar({ results, result, filters, onChange }) {
    return (
        <div className={styles.toolbar} role="search" aria-label="Filters">
            <div className={styles.line}>
                {results.length > 1 && (
                    <SegmentedControl
                        label="Runner"
                        value={filters.platform}
                        options={results.map(({ meta }) => ({
                            value: meta.platform,
                            label: platformName(meta.platform),
                        }))}
                        onChange={(platform) => onChange({ platform })}
                    />
                )}
                <SegmentedControl
                    label="Project"
                    value={filters.set}
                    options={result.sets.map((set) => ({ value: set.id, label: set.label }))}
                    onChange={(set) => onChange({ set })}
                />
                <select
                    className={styles.select}
                    aria-label="Scenario"
                    value={filters.scenario}
                    onChange={(event) => onChange({ scenario: event.target.value })}
                >
                    <option value="all">All scenarios</option>
                    {result.scenarios.map((scenario) => (
                        <option key={scenario.id} value={scenario.id}>
                            {scenario.label}
                        </option>
                    ))}
                </select>
            </div>
            <ToolToggles tools={result.meta.tools} selected={filters.tools} onChange={(tools) => onChange({ tools })} />
        </div>
    );
}
