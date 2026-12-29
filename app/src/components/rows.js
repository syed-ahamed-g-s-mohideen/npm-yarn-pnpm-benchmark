import { compareTimings } from '../lib/compare.js';
import { formatMs, formatVerdict } from '../lib/format.js';

/**
 * @import { Timing, Tool } from '../types.js'
 * @import { BarRow } from './ui/Bars.jsx'
 */

/**
 * Bar rows for one set of timings.
 * @param {Tool[]} tools - Tools, in display order.
 * @param {Timing[]} timings - Their measurements, in the same order.
 * @returns {BarRow[]} Rows with each run as a dot.
 */
export function timingRows(tools, timings) {
    const verdicts = compareTimings(timings);
    return tools.map((tool, index) => ({
        id: tool.id,
        label: tool.label,
        value: timings[index].stats.median,
        text: formatMs(timings[index].stats.median),
        note: verdicts[index].kind === 'only' ? undefined : formatVerdict(verdicts[index]),
        isBest: verdicts[index].kind === 'best',
        samples: timings[index].samplesMs,
    }));
}
