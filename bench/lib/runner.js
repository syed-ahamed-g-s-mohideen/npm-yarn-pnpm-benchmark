import { stat } from 'node:fs/promises';
import path from 'node:path';

import { ADDED_PACKAGE } from '../config.js';
import { diskUsage } from './disk.js';
import {
    createSandbox,
    lockfileName,
    remove,
    removeCache,
    removeInstalled,
    removeLockfile,
    writeProject,
} from './sandbox.js';

/**
 * @import { Action, Manifest, Sandbox, ToolSpec } from '../types.js'
 */

/**
 * Callback that runs one package manager step inside a sandbox and returns elapsed milliseconds.
 * @typedef {(sandbox: Sandbox, tool: ToolSpec, action: Action, expected: Record<string, string>, spec?: string) => Promise<number>} StepFn
 */

/** How many times a failed run is repeated before the whole benchmark fails. Every retry is recorded. */
export const RETRIES = 2;

/**
 * Keeps the entries named in a comma separated option.
 * @template {object} T
 * @param {T[]} all - Every known entry.
 * @param {string | undefined} wanted - Comma separated values, or nothing for all of them.
 * @param {keyof T} key - Property to match.
 * @returns {T[]} The selection.
 * @throws {Error} When a value matches nothing.
 */
export function pick(all, wanted, key) {
    if (!wanted) {
        return all;
    }
    return wanted.split(',').map((value) => {
        const found = all.find((entry) => entry[key] === value);
        if (!found) {
            throw new Error(`Unknown value "${value}". Choose from: ${all.map((entry) => entry[key]).join(', ')}`);
        }
        return found;
    });
}

/**
 * Starts the order at a different tool every run, so no tool always goes first or last.
 * @param {ToolSpec[]} tools - Tools under test.
 * @param {number} run - Run number.
 * @returns {ToolSpec[]} Rotated copy.
 */
export function rotate(tools, run) {
    const start = run % tools.length;
    return [...tools.slice(start), ...tools.slice(0, start)];
}

/**
 * Runs a task in a fresh sandbox and always cleans it up. Failures are retried and recorded.
 * @template T
 * @param {string} label - What is being measured, for logs.
 * @param {string | undefined} workDir - Parent for the sandbox.
 * @param {Array<{label: string, reason: string}>} retries - Receives a note for every failed attempt.
 * @param {(sandbox: Sandbox) => Promise<T>} task - Work to do.
 * @returns {Promise<T>} What the task returned.
 */
export async function inSandbox(label, workDir, retries, task) {
    for (let attempt = 0; ; attempt += 1) {
        const sandbox = await createSandbox(workDir);
        try {
            return await task(sandbox);
        } catch (error) {
            if (attempt >= RETRIES) {
                throw error;
            }
            const { message } = /** @type {Error} */ (error);
            const reason = message.split('\n')[0];
            console.warn(`Retrying ${label}: ${message}`);
            retries.push({ label, reason });
        } finally {
            await remove(sandbox.root).catch((error) => console.warn(`Could not delete ${sandbox.root}: ${error}`));
        }
    }
}

/**
 * Every install scenario once, for one tool and dependency set, sharing one sandbox.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - Tool under test.
 * @param {Manifest} manifest - The dependency set's package.json.
 * @param {StepFn} runStep - Executes and times one package manager action.
 * @returns {Promise<{times: Record<string, number>, size: object}>} Milliseconds by scenario, and disk use.
 */
export async function installScenarios(sandbox, tool, manifest, runStep) {
    const direct = { ...manifest.dependencies, ...manifest.devDependencies };
    const added = { ...direct, [ADDED_PACKAGE.name]: ADDED_PACKAGE.version };
    /** @type {Record<string, number>} */
    const times = {};
    await writeProject(sandbox, tool, manifest);

    times.cold = await runStep(sandbox, tool, 'install', direct);
    const cache = await diskUsage([sandbox.cache]);
    if (cache.bytes === 0) {
        throw new Error('Nothing was written to the run cache, so the tool is using a cache somewhere else');
    }
    const project = await diskUsage([sandbox.project]);
    const total = await diskUsage([sandbox.project, sandbox.cache]);
    const lockfile = await stat(path.join(sandbox.project, lockfileName(tool)));
    const size = {
        projectBytes: project.bytes,
        projectFiles: project.files,
        cacheBytes: cache.bytes,
        totalBytes: total.bytes,
        lockfileBytes: lockfile.size,
    };

    await removeInstalled(sandbox);
    times['warm-lock'] = await runStep(sandbox, tool, 'installLocked', direct);
    times.repeat = await runStep(sandbox, tool, 'reinstall', direct);

    await removeInstalled(sandbox);
    await removeLockfile(sandbox, tool);
    times.warm = await runStep(sandbox, tool, 'install', direct);

    await removeInstalled(sandbox);
    await removeCache(sandbox);
    times['cold-lock'] = await runStep(sandbox, tool, 'installLocked', direct);

    times.add = await runStep(sandbox, tool, 'add', added, `${ADDED_PACKAGE.name}@${ADDED_PACKAGE.version}`);
    return { times, size };
}

/**
 * Adds one package to an empty project, first with an empty cache and then with a filled one.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - Tool under test.
 * @param {{name: string, version: string}} module - Package to fetch.
 * @param {StepFn} runStep - Executes and times one package manager action.
 * @returns {Promise<{cold: number, warm: number}>} Milliseconds.
 */
export async function fetchModule(sandbox, tool, module, runStep) {
    const manifest = { name: 'fetch-one', version: '1.0.0', private: true };
    const expected = { [module.name]: module.version };
    const spec = `${module.name}@${module.version}`;
    await writeProject(sandbox, tool, manifest);
    const cold = await runStep(sandbox, tool, 'add', expected, spec);
    await removeInstalled(sandbox);
    await removeLockfile(sandbox, tool);
    await writeProject(sandbox, tool, manifest);
    const warm = await runStep(sandbox, tool, 'add', expected, spec);
    return { cold, warm };
}
