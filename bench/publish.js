/**
 * Merges the result files of the Benchmark workflow's machines into results/ubuntu.json and results/windows.json.
 *
 * node bench/publish.js [--machines 3]
 */
import { parseArgs } from 'node:util';

import { mergeMachineFiles } from './lib/publish.js';

const { values } = parseArgs({ options: { machines: { type: 'string', default: '3' } } });
const machines = Number(values.machines);
if (!Number.isInteger(machines) || machines < 1) {
    throw new Error('--machines must be a whole number of at least 1');
}
const merged = await mergeMachineFiles('results', ['ubuntu', 'windows'], machines);
console.log(`Merged: ${merged.join(', ') || 'nothing'}`);
