/**
 * Looks for the reason why npm is slow on Windows. It installs one project from a filled cache with npm as it is, with
 * npm and one thing changed, and with Yarn, in turns on the same machine. Then it writes small files with and without a
 * memory map, without any package manager. It prints Markdown tables.
 *
 * node bench/why/npm-on-windows.js [--set react-app] [--runs 5] [--other-drive D:\]
 */
import { constants, existsSync } from 'node:fs';
import { mkdir, open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { TOOLS } from '../config.js';
import { commandArguments, executable } from '../lib/commands.js';
import { timeCommand } from '../lib/measure.js';
import { buildEnv, createSandbox, remove, removeInstalled, writeProject } from '../lib/sandbox.js';
import { summarize } from '../lib/stats.js';

/**
 * @import { Sandbox, ToolSpec } from '../types.js'
 */

/**
 * One way to install.
 * @typedef {object} Case
 * @property {string} label - What is different.
 * @property {ToolSpec} tool - Package manager.
 * @property {Record<string, string>} [env] - Variables that make the difference.
 * @property {string} [parent] - Folder to work in.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILES = 2000;

/**
 * Finds a tool.
 * @param {string} id - Its id.
 * @returns {ToolSpec} The tool.
 */
function toolById(id) {
    return /** @type {ToolSpec} */ (TOOLS.find((tool) => tool.id === id));
}

/**
 * Installs once.
 * @param {Sandbox} sandbox - Where.
 * @param {Case} entry - How.
 * @param {'install' | 'installLocked'} action - With or without a lockfile.
 * @returns {Promise<number>} Milliseconds.
 */
function install(sandbox, { tool, env }, action) {
    const { file, prefix } = executable(tool);
    return timeCommand(file, [...prefix, ...commandArguments(tool, action)], {
        cwd: sandbox.project,
        env: { ...buildEnv(sandbox, tool, action === 'installLocked'), ...env },
    });
}

/**
 * Prints one table row.
 * @param {string} label - First cell.
 * @param {number[]} samples - Milliseconds of each run.
 */
function printRow(label, samples) {
    const { median } = summarize(samples);
    const runs = samples.map((sample) => (sample / 1000).toFixed(1)).join(', ');
    console.log(`| ${label} | ${(median / 1000).toFixed(1)} s | ${runs} |`);
}

/**
 * Times every case, one run of each per round.
 * @param {string} set - Dependency set id.
 * @param {number} runs - Rounds.
 * @param {Case[]} cases - What to compare.
 */
async function compareInstalls(set, runs, cases) {
    const manifest = JSON.parse(await readFile(path.join(HERE, '..', 'fixtures', set, 'package.json'), 'utf8'));
    const prepared = [];
    for (const entry of cases) {
        const sandbox = await createSandbox(entry.parent);
        await writeProject(sandbox, entry.tool, manifest);
        await install(sandbox, entry, 'install'); // fills the cache and writes the lockfile
        prepared.push({ entry, sandbox, samples: /** @type {number[]} */ ([]) });
    }
    for (let round = 0; round < runs; round += 1) {
        // Each round starts with another case, so none always comes first.
        for (let index = 0; index < prepared.length; index += 1) {
            const { entry, sandbox, samples } = prepared[(index + round) % prepared.length];
            await removeInstalled(sandbox);
            samples.push(await install(sandbox, entry, 'installLocked'));
        }
    }
    console.log(
        `\n### ${set}, filled cache and lockfile\n\n| Install | Median | Each run, in seconds |\n|---|---|---|`,
    );
    for (const { entry, sandbox, samples } of prepared) {
        printRow(entry.label, samples);
        await remove(sandbox.root);
    }
}

/**
 * Writes small files one after the other.
 * @param {string} folder - Where.
 * @param {number} extraFlag - Added to the flags for opening a new file.
 * @returns {Promise<number>} Milliseconds.
 */
async function writeFiles(folder, extraFlag) {
    await mkdir(folder);
    const content = Buffer.alloc(4096, 'x');
    const flags = constants.O_TRUNC | constants.O_CREAT | constants.O_WRONLY | extraFlag;
    const started = performance.now();
    for (let index = 0; index < FILES; index += 1) {
        const file = await open(path.join(folder, `${index}.txt`), flags);
        await file.write(content);
        await file.close();
    }
    const elapsed = performance.now() - started;
    await remove(folder);
    return elapsed;
}

/**
 * Times the two ways to write a file, without a package manager.
 * @param {number} runs - Rounds.
 */
async function compareWrites(runs) {
    const sandbox = await createSandbox();
    /** @type {number[][]} */
    const samples = [[], []];
    for (let round = 0; round < runs; round += 1) {
        samples[0].push(await writeFiles(path.join(sandbox.temp, 'map'), constants.UV_FS_O_FILEMAP));
        samples[1].push(await writeFiles(path.join(sandbox.temp, 'plain'), 0));
    }
    console.log(
        `\n### ${FILES} files of 4 kB, no package manager\n\n| Written | Median | Each run, in seconds |\n|---|---|---|`,
    );
    printRow('through a memory map (UV_FS_O_FILEMAP)', samples[0]);
    printRow('in the ordinary way', samples[1]);
    await remove(sandbox.root);
}

const { values } = parseArgs({
    options: {
        set: { type: 'string', default: 'react-app' },
        runs: { type: 'string', default: '5' },
        'other-drive': { type: 'string' },
    },
});
const runs = Number(values.runs);
const drive = values['other-drive'];
const npm = toolById('npm');
const noFileMap = path.join(HERE, 'no-file-map.cjs').replaceAll('\\', '/');

/** @type {Case[]} */
const cases = [
    { label: 'npm', tool: npm },
    { label: 'npm, files written without a memory map', tool: npm, env: { NODE_OPTIONS: `--require "${noFileMap}"` } },
    { label: 'npm, 16 threads for files in place of 4', tool: npm, env: { UV_THREADPOOL_SIZE: '16' } },
    { label: 'Yarn (node-modules)', tool: toolById('yarn-nm') },
];
if (drive && existsSync(drive)) {
    cases.splice(3, 0, { label: `npm, on drive ${drive}`, tool: npm, parent: drive });
}

await compareWrites(runs);
await compareInstalls(values.set, runs, cases);
