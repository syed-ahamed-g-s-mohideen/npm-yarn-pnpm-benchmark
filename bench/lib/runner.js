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
 * Callback that runs one package manager step inside a sandbox and returns elapsed milliseconds.
 * @typedef {(sandbox: Sandbox, tool: ToolSpec, action: Action, expected: Record<string, string>, spec?: string) => Promise<number>} StepFn
 */

/** How many times a failed run is repeated before the whole benchmark fails. Every retry is recorded. */
export const RETRIES = 2;

/**
 * Upper bound on runs per machine. A round on Windows has 28.5 minutes of timed work, and five runs took just under
 * three hours in all. Ten runs would pass the workflow's limit of 300 minutes; seven stay well inside it.
 */
export const MAX_RUNS = 7;

/**
 * Validates the requested run count against the safe range (1 to MAX_RUNS).
 * @param {string | number} value - Raw runs value from CLI or workflow input.
 * @returns {number} Validated integer run count.
 * @throws {Error} When the value is not a whole number between 1 and MAX_RUNS.
 */
export function parseRuns(value) {
    const runs = Number(value);
    if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) {
        throw new Error(`--runs must be a whole number between 1 and ${MAX_RUNS}`);
    }
    return runs;
}

/**
 * Creates parent directories if needed and writes formatted JSON with a trailing newline.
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
 * Williams balanced Latin square for 4 tools (ABDC, BCAD, CDBA, DACB): over four
 * rounds each tool takes every position once and follows every other tool once.
 */
const BALANCED_FOUR = [
    [0, 1, 3, 2],
    [1, 2, 0, 3],
    [2, 3, 1, 0],
    [3, 0, 2, 1],
];

/**
 * Returns the tool order for one run. Uses a balanced Latin square for four tools so
 * no tool consistently follows the same neighbour, and falls back to cyclic rotation
 * for other tool counts.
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
 * The round a machine starts with. Each machine goes on where the one before it stops, so three machines with three
 * runs cover rounds 0 to 8 and not three times rounds 0 to 2.
 * @param {number} replicate - Machine number, from 1.
 * @param {number} runs - Runs per machine.
 * @returns {number} Zero-based round number.
 */
export function firstRound(replicate, runs) {
    return (replicate - 1) * runs;
}

/**
 * Lists the tool ids in execution order for every round of a benchmark run.
 * @param {ToolSpec[]} tools - Tools under test.
 * @param {number} runs - Number of rounds.
 * @param {number} [startRound] - Zero-based round this machine starts with.
 * @returns {string[][]} Tool id order per round.
 */
export function roundOrders(tools, runs, startRound = 0) {
    return Array.from({ length: runs }, (_, run) => rotate(tools, startRound + run).map((tool) => tool.id));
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

/**
 * Runs the measurement rounds, saving a partial result file after every completed round.
 * @param {object} options - Execution options.
 * @param {number} options.runs - Total rounds to run.
 * @param {number} [options.startRound] - Zero-based round this machine starts with, for the tool order.
 * @param {ToolSpec[]} options.tools - Tools under test.
 * @param {Array<{id: string, label: string, description: string}>} options.sets - Dependency sets.
 * @param {Array<{name: string, version: string, note: string}>} options.modules - Fetch modules.
 * @param {string | undefined} options.workDir - Parent directory for sandboxes.
 * @param {Array<{label: string, reason: string}>} options.retries - Shared retry log.
 * @param {(id: string) => Manifest} options.manifestOf - Loads a dependency set manifest.
 * @param {StepFn} options.runStep - Executes and times one package manager action.
 * @param {(samples: Map<string, number[]>, sizes: object[], completed: number) => object} options.buildResults -
 *     Builds the result payload for the completed rounds.
 * @param {string} [options.partialPath] - Where to save partial results after each round.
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
    /** @type {Map<string, number[]>} */
    const samples = new Map();
    /**
     * Adds one timed run to the samples of a measurement, in whole milliseconds.
     * @param {string} key - Which measurement.
     * @param {number} value - Milliseconds of the run.
     * @returns {Map<string, number[]>} All samples so far.
     */
    const record = (/** @type {string} */ key, /** @type {number} */ value) =>
        samples.set(key, [...(samples.get(key) ?? []), Math.round(value)]);
    /** @type {object[]} */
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
 * @property {string} [set] - Fixture set id for install entries.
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
 * @property {string | null} runnerImage - Runner image identifier when available.
 */

/**
 * @typedef {object} ReplicateFile
 * @property {object} meta - Run metadata.
 * @property {string} meta.cpu - CPU model string.
 * @property {number} meta.cores - Logical CPU core count.
 * @property {number} meta.memoryGb - System memory in GB.
 * @property {string | null} [meta.runnerImage] - Runner image identifier when available.
 * @property {number} meta.runs - Number of rounds executed.
 * @property {string[][]} [meta.orders] - Per-round tool orderings.
 * @property {MachineMeta[]} [meta.machines] - Per-replicate machine metadata.
 * @property {ReplicateEntry[]} installs - Install benchmark entries.
 * @property {ReplicateEntry[]} fetches - Fetch benchmark entries.
 * @property {Array<object>} [retries] - Retry records from failed attempts.
 */

/**
 * Merges replicate result files from separate machines for the same platform into one result file,
 * keeping each machine's samples grouped under `replicates` so cross-machine flips stay visible.
 * @param {ReplicateFile[]} files - Replicate result objects, sorted in replicate order.
 * @returns {ReplicateFile & {
 *   meta: ReplicateFile['meta'] & { machines: MachineMeta[], orders: string[][] },
 *   installs: Array<ReplicateEntry & { stats: ReturnType<typeof summarize>, replicates: Array<{replicate: number, cpu: string, samplesMs: number[]}> }>,
 *   fetches: Array<ReplicateEntry & { stats: ReturnType<typeof summarize>, replicates: Array<{replicate: number, cpu: string, samplesMs: number[]}> }>,
 *   retries: Array<object>
 * }} Combined result object matching the schema.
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
     * Joins the entries of one kind across replicates and summarizes all their samples.
     * @param {'installs' | 'fetches'} field - Which list of the result files.
     * @param {(entry: ReplicateEntry) => string} keyOf - What makes two entries the same measurement.
     * @returns {ReturnType<typeof mergeReplicates>['installs']} The merged entries, in the order of the first file.
     * @throws {Error} When a replicate lacks one of them.
     */
    const mergeEntries = (
        /** @type {'installs' | 'fetches'} */ field,
        /** @type {(entry: ReplicateEntry) => string} */ keyOf,
    ) =>
        first[field].map((entry) => {
            const key = keyOf(entry);
            /** @type {Array<{replicate: number, cpu: string, samplesMs: number[]}>} */
            const replicates = [];
            /** @type {number[]} */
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
