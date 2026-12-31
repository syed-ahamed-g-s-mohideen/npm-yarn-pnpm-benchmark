import styles from './ToolToggles.module.css';

/**
 * @import { Tool } from '../../types.js'
 */

/**
 * Legend that also switches tools on and off. The last one left cannot be switched off.
 * @param {object} props - Component props.
 * @param {Tool[]} props.tools - Every tool in the file.
 * @param {string[]} props.selected - Ids of the tools shown.
 * @param {(selected: string[]) => void} props.onChange - Receives the new selection.
 * @returns {import('react').ReactElement} The toggles.
 */
export default function ToolToggles({ tools, selected, onChange }) {
    /**
     * Switches one tool on or off and reports the new selection.
     * @param {string} id - Tool id.
     * @returns {void}
     */
    const toggle = (/** @type {string} */ id) =>
        onChange(selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id]);
    return (
        <div className={styles.group} role="group" aria-label="Tools shown">
            {tools.map((tool) => {
                const active = selected.includes(tool.id);
                return (
                    <button
                        type="button"
                        key={tool.id}
                        className={styles.chip}
                        style={{ '--series': `var(--tool-${tool.id})` }}
                        aria-pressed={active}
                        disabled={active && selected.length === 1}
                        onClick={() => toggle(tool.id)}
                    >
                        <span className={styles.swatch} aria-hidden="true" />
                        {tool.label}
                    </button>
                );
            })}
        </div>
    );
}
