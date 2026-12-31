import { compareValues } from '../lib/compare.js';
import { formatBytes, formatVerdict } from '../lib/format.js';
import styles from './Grid.module.css';
import Bars from './ui/Bars.jsx';
import Section from './ui/Section.jsx';

/**
 * @import { Result, Tool } from '../types.js'
 */

/**
 * The size each bar chart draws, its title and its explanation.
 * @type {Array<['projectBytes' | 'cacheBytes' | 'totalBytes', string, string]>}
 */
const MEASURES = [
    ['projectBytes', 'Project folder', 'What sits next to your code.'],
    ['cacheBytes', 'Cache or store', 'What is kept for next time.'],
    ['totalBytes', 'Both together', 'Files shared by hard link are counted once.'],
];

/**
 * Disk use after a first install, all three measures on one scale.
 * @param {object} props - Component props.
 * @param {Result} props.result - The result file in view.
 * @param {string} props.set - Dependency set id.
 * @param {Tool[]} props.tools - Tools being compared.
 * @returns {import('react').ReactElement} The section.
 */
export default function Disk({ result, set, tools }) {
    const sizes = tools.map((tool) => {
        const found = result.sizes.find((entry) => entry.set === set && entry.tool === tool.id);
        if (!found) {
            throw new Error(`No size for ${set}, ${tool.id}`);
        }
        return found;
    });
    const scale = Math.max(...sizes.map((size) => size.totalBytes));
    return (
        <Section
            title="Disk space"
            lead="pnpm links project files from its store, and Yarn PnP reads packages from its cache."
        >
            <div className={styles.one}>
                {MEASURES.map(([key, title, note]) => {
                    const verdicts = compareValues(sizes.map((size) => size[key]));
                    return (
                        <article key={key}>
                            <h3 className={styles.title}>{title}</h3>
                            <p className={styles.note}>{note}</p>
                            <Bars
                                label={`Disk use: ${title}`}
                                scale={scale}
                                rows={tools.map((tool, index) => ({
                                    id: tool.id,
                                    label: tool.label,
                                    value: sizes[index][key],
                                    text: formatBytes(sizes[index][key]),
                                    note:
                                        verdicts[index].kind === 'only'
                                            ? undefined
                                            : formatVerdict(verdicts[index], { best: 'smallest', worse: 'larger' }),
                                    isBest: verdicts[index].kind === 'best',
                                }))}
                            />
                        </article>
                    );
                })}
            </div>
        </Section>
    );
}
