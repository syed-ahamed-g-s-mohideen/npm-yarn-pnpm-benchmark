import { useState } from 'react';
import { formatMs } from '../format.js';
import BarGroups from './BarGroups.jsx';

/**
 * Time to add a single package to an empty project.
 * @param {object} props - Component props.
 * @param {object} props.result - The result file in view.
 * @param {object[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} A chart with a cold or warm cache switch.
 */
export default function FetchChart({ result, tools }) {
    const [state, setState] = useState('cold');
    const groups = result.modules.map((module) => ({
        id: module.name,
        label: `${module.name} ${module.version}`,
        note: module.note,
        rows: tools.map((tool) => {
            const { stats } = result.fetches.find(
                (entry) => entry.module === module.name && entry.tool === tool.id && entry.state === state,
            );
            return {
                tool,
                value: stats.median,
                min: stats.min,
                max: stats.max,
                details: [`median ${formatMs(stats.median)}`, `${formatMs(stats.min)} to ${formatMs(stats.max)}`],
            };
        }),
    }));
    return (
        <>
            <div className="segmented" role="group" aria-label="Cache state">
                {['cold', 'warm'].map((value) => (
                    <button type="button" key={value} aria-pressed={state === value} onClick={() => setState(value)}>
                        {value === 'cold' ? 'Empty cache' : 'Filled cache'}
                    </button>
                ))}
            </div>
            <BarGroups name="Single package fetch time" groups={groups} format={formatMs} />
        </>
    );
}
