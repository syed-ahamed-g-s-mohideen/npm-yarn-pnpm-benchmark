import { mkdir, stat, writeFile } from 'node:fs/promises';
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
import { summarize } from './stats.js';

/**
 * @import { Action, Manifest, Sandbox, ToolSpec } from '../types.js'
 */

/**
 * Runs one step and returns milliseconds.
 * @typedef {(sandbox: Sandbox, tool: ToolSpec, action: Action, expected: Record<string, string>, spec?: string) => Promise<number>} StepFn
 */

/**
 * Retries before the benchmark fails.
 */
export const RETRIES = 2;

/**
 * Most runs that fit the workflow's time limit.
 */
export const MAX_RUNS = 7;

/**
 * Checks the requested run count.
 * @param {string | number} value - Raw input value.
 * @returns {number} Validated integer run count.
 * @throws {Error} When outside 1 to MAX_RUNS.
 */
export function parseRuns(value) {
    const runs = Number(value);
    if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) {
        throw new Error(`--runs must be a whole number between 1 and ${MAX_RUNS}`);
    }
    return runs;
}

/**
 * Writes JSON, creating folders.
 * @param {string} file - Destination path.
 * @param {object} data - Serializable result object.
 * @returns {Promise<void>} Resolves once written.
 */
export async function writeJson(file, data) {
    await mkdir(path.dirname(path.resolve(file)), { recursive: true });
    await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

/**
 * Keeps the entries named in a comma separated option.
 * @template {object} T
 * @param {T[]} all - Every known entry.
 * @param {string | undefined} wanted - Comma separated, or all.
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
 * Balanced Latin square for four tools.
 */
const BALANCED_FOUR = [
    [0, 1, 3, 2],
    [1, 2, 0, 3],
    [2, 3, 1, 0],
    [3, 0, 2, 1],
];

/**
 * Tool order for one run.
 * @param {ToolSpec[]} tools - Tools under test.
 * @param {number} run - Zero-based run number.
 * @returns {ToolSpec[]} Ordered copy of the tools.
 */
export function rotate(tools, run) {
    if (tools.length === BALANCED_FOUR.length) {
        return BALANCED_FOUR[run % BALANCED_FOUR.length].map((index) => tools[index]);
    }
    const start = run % tools.length;
    return [...tools.slice(start), ...tools.slice(0, start)];
}

/**
 * First round of a machine.
 * @param {number} replicate - Machine number, from 1.
 * @param {number} runs - Runs per machine.
 * @returns {number} Zero-based round number.
 */
export function firstRound(replicate, runs) {
    return (replicate - 1) * runs;
}

/**
 * Tool order of every round.
 * @param {ToolSpec[]} tools - Tools under test.
 * @param {number} runs - Number of rounds.
 * @param {number} [startRound] - First round.
 * @returns {string[][]} Tool id order per round.
 */
export function roundOrders(tools, runs, startRound = 0) {
    return Array.from({ length: runs }, (_, run) => rotate(tools, startRound + run).map((tool) => tool.id));
}

/**
 * Runs a task in a fresh sandbox, with retries.
 * @template T
 * @param {string} label - What is being measured, for logs.
 * @param {string | undefined} workDir - Parent for the sandbox.
 * @param {Array<{label: string, reason: string}>} retries - Notes each failure.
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
            const message = error instanceof Error ? error.message : String(error);
            const reason = message.split('\n')[0];
            console.warn(`Retrying ${label}: ${message}`);
            retries.push({ label, reason });
        } finally {
            await remove(sandbox.root).catch((error) => console.warn(`Could not delete ${sandbox.root}: ${error}`));
        }
    }
}

/**
 * Runs the install scenarios in one sandbox.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - Tool under test.
 * @param {Manifest} manifest - The dependency set's package.json.
 * @param {StepFn} runStep - Times one action.
 * @returns {Promise<{times: Record<string, number>, size: object}>} Times and disk use.
 */
export async function installScenarios(sandbox, tool, manifest, runStep) {
    const direct = { ...manifest.dependencies, ...manifest.devDependencies };
    const added = { ...direct, [ADDED_PACKAGE.name]: ADDED_PACKAGE.version };
    /**
     * @type {Record<string, number>}
     */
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
 * Adds a package with an empty, then filled, cache.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - Tool under test.
 * @param {{name: string, version: string}} module - Package to fetch.
 * @param {StepFn} runStep - Times one action.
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

/**
 * Runs the rounds, saving after each.
 * @param {object} options - Execution options.
 * @param {number} options.runs - Total rounds to run.
 * @param {number} [options.startRound] - First round.
 * @param {ToolSpec[]} options.tools - Tools under test.
 * @param {Array<{id: string, label: string, description: string}>} options.sets - Dependency sets.
 * @param {Array<{name: string, version: string, note: string}>} options.modules - Fetch modules.
 * @param {string | undefined} options.workDir - Parent directory for sandboxes.
 * @param {Array<{label: string, reason: string}>} options.retries - Shared retry log.
 * @param {(id: string) => Manifest} options.manifestOf - Loads a dependency set manifest.
 * @param {StepFn} options.runStep - Times one action.
 * @param {(samples: Map<string, number[]>, sizes: object[], completed: number) => object} options.buildResults -
 * Builds the result file.
 * @param {string} [options.partialPath] - Partial result path.
 * @returns {Promise<{samples: Map<string, number[]>, sizes: object[]}>} All collected samples and sizes.
 */
export async function runRounds({
    runs,
    startRound = 0,
    tools,
    sets,
    modules,
    workDir,
    retries,
    manifestOf,
    runStep,
    buildResults,
    partialPath,
}) {
    /**
     * @type {Map<string, number[]>}
     */
    const samples = new Map();
    /**
     * Adds one sample in milliseconds.
     * @param {string} key - Which measurement.
     * @param {number} value - Milliseconds of the run.
     * @returns {Map<string, number[]>} All samples so far.
     */
    const record = (key, value) => samples.set(key, [...(samples.get(key) ?? []), Math.round(value)]);
    /**
     * @type {object[]}
     */
    const sizes = [];

    for (let run = 0; run < runs; run += 1) {
        for (const set of sets) {
            for (const tool of rotate(tools, startRound + run)) {
                const label = `run ${run + 1}/${runs} ${set.id} ${tool.id}`;
                const { times, size } = await inSandbox(label, workDir, retries, (sandbox) =>
                    installScenarios(sandbox, tool, manifestOf(set.id), runStep),
                );
                for (const [scenario, value] of Object.entries(times)) {
                    record(`install|${set.id}|${tool.id}|${scenario}`, value);
                }
                if (run === 0) {
                    sizes.push({ set: set.id, tool: tool.id, ...size });
                }
                const line = Object.entries(times).map(([name, value]) => `${name} ${(value / 1000).toFixed(1)}s`);
                console.log(`${label}: ${line.join(', ')}`);
            }
        }
        for (const module of modules) {
            for (const tool of rotate(tools, startRound + run)) {
                const label = `run ${run + 1}/${runs} fetch ${module.name} ${tool.id}`;
                const times = await inSandbox(label, workDir, retries, (sandbox) =>
                    fetchModule(sandbox, tool, module, runStep),
                );
                record(`fetch|${module.name}|${tool.id}|cold`, times.cold);
                record(`fetch|${module.name}|${tool.id}|warm`, times.warm);
                console.log(
                    `${label}: cold ${(times.cold / 1000).toFixed(1)}s, warm ${(times.warm / 1000).toFixed(1)}s`,
                );
            }
        }
        if (partialPath) {
            await writeJson(partialPath, buildResults(samples, sizes, run + 1));
        }
    }
    return { samples, sizes };
}

/**
 * @typedef {object} ReplicateEntry
 * @property {string} [set] - Set id of installs.
 * @property {string} [module] - Package name for fetch entries.
 * @property {string} tool - Package manager id.
 * @property {string} [scenario] - Install scenario name.
 * @property {string} [state] - Fetch cache state.
 * @property {number[]} samplesMs - Sample durations in milliseconds.
 */

/**
 * @typedef {object} MachineMeta
 * @property {number} replicate - Replicate index starting at 1.
 * @property {string} cpu - CPU model string.
 * @property {number} cores - Logical CPU core count.
 * @property {number} memoryGb - System memory in GB.
 * @property {string | null} runnerImage - Runner image.
 */

/**
 * @typedef {object} ReplicateFile
 * @property {object} meta - Run metadata.
 * @property {string} meta.cpu - CPU model string.
 * @property {number} meta.cores - Logical CPU core count.
 * @property {number} meta.memoryGb - System memory in GB.
 * @property {string | null} [meta.runnerImage] - Runner image.
 * @property {number} meta.runs - Number of rounds executed.
 * @property {string[][]} [meta.orders] - Per-round tool orderings.
 * @property {MachineMeta[]} [meta.machines] - Per-replicate machine metadata.
 * @property {ReplicateEntry[]} installs - Install benchmark entries.
 * @property {ReplicateEntry[]} fetches - Fetch benchmark entries.
 * @property {Array<object>} [retries] - Failed attempts.
 */

/**
 * Merges the result files of several machines.
 * @param {ReplicateFile[]} files - Files in replicate order.
 * @returns {ReplicateFile & { meta: ReplicateFile['meta'] & { machines: MachineMeta[], orders: string[][] }, installs:
 * Array<ReplicateEntry & { stats: ReturnType<typeof summarize>, replicates: Array<{replicate: number, cpu: string,
 * samplesMs: number[]}> }>, fetches: Array<ReplicateEntry & { stats: ReturnType<typeof summarize>, replicates:
 * Array<{replicate: number, cpu: string, samplesMs: number[]}> }>, retries: Array<object> }} Merged result.
 * @throws {Error} When no files are supplied.
 */
export function mergeReplicates(files) {
    if (files.length === 0) {
        throw new Error('Cannot merge zero replicate result files');
    }
    const first = files[0];
    const machines = files.flatMap((file, index) =>
        Array.isArray(file.meta.machines) && file.meta.machines.length > 0
            ? file.meta.machines
            : [
                  {
                      replicate: index + 1,
                      cpu: file.meta.cpu,
                      cores: file.meta.cores,
                      memoryGb: file.meta.memoryGb,
                      runnerImage: file.meta.runnerImage ?? null,
                  },
              ],
    );
    /**
     * Merges one kind of entry.
     * @param {'installs' | 'fetches'} field - Which list of the result files.
     * @param {(entry: ReplicateEntry) => string} keyOf - Entry key.
     * @returns {ReturnType<typeof mergeReplicates>['installs']} Merged entries.
     * @throws {Error} When a replicate lacks one.
     */
    const mergeEntries = (field, keyOf) =>
        first[field].map((entry) => {
            const key = keyOf(entry);
            /**
             * @type {Array<{replicate: number, cpu: string, samplesMs: number[]}>}
             */
            const replicates = [];
            /**
             * @type {number[]}
             */
            const samplesMs = [];
            for (let index = 0; index < files.length; index += 1) {
                const file = files[index];
                const match = file[field].find((candidate) => keyOf(candidate) === key);
                if (!match) {
                    throw new Error(`Missing ${field} entry for "${key}" in replicate ${index + 1}`);
                }
                const replicate = file.meta.machines?.[0]?.replicate ?? index + 1;
                replicates.push({ replicate, cpu: file.meta.cpu, samplesMs: match.samplesMs });
                samplesMs.push(...match.samplesMs);
            }
            return { ...entry, samplesMs, stats: summarize(samplesMs), replicates };
        });
    const installs = mergeEntries('installs', (entry) => `${entry.set}|${entry.tool}|${entry.scenario}`);
    const fetches = mergeEntries('fetches', (entry) => `${entry.module}|${entry.tool}|${entry.state}`);
    return {
        ...first,
        meta: {
            ...first.meta,
            runs: installs[0]?.samplesMs.length ?? first.meta.runs,
            orders: files.flatMap((file) => file.meta.orders ?? []),
            machines,
        },
        installs,
        fetches,
        retries: files.flatMap((file) => file.retries ?? []),
    };
}
