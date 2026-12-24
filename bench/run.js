/**
 * Times installs and single package fetches with npm, pnpm and Yarn, and writes the results as JSON.
 *
 * node bench/run.js [--runs 5] [--sets a,b] [--tools a,b] [--modules a,b] [--out file] [--work-dir dir]
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { ADDED_PACKAGE, DEPENDENCY_SETS, FETCH_MODULES, REGISTRY, SCENARIOS, TOOLS } from './config.js';
import { commandArguments, executable, toolVersions } from './lib/commands.js';
import { diskUsage } from './lib/disk.js';
import { timeCommand } from './lib/measure.js';
import {
    buildEnv,
    createSandbox,
    lockfileName,
    remove,
    removeCache,
    removeInstalled,
    removeLockfile,
    verifyInstalled,
    writeProject,
} from './lib/sandbox.js';
import { summarize } from './lib/stats.js';

/**
 * @import { Action, Manifest, Sandbox, ToolSpec } from './types.js'
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** How many times a failed run is repeated before the whole benchmark fails. Every retry is recorded. */
const RETRIES = 2;

/**
 * Keeps the entries named in a comma separated option.
 * @template {object} T
 * @param {T[]} all - Every known entry.
 * @param {string | undefined} wanted - Comma separated values, or nothing for all of them.
 * @param {keyof T} key - Property to match.
 * @returns {T[]} The selection.
 * @throws {Error} When a value matches nothing.
 */
function pick(all, wanted, key) {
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
function rotate(tools, run) {
    const start = run % tools.length;
    return [...tools.slice(start), ...tools.slice(0, start)];
}

/**
 * Runs one package manager step in a sandbox, times it and checks what it installed.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - Tool under test.
 * @param {Action} action - What to do.
 * @param {Record<string, string>} expected - Packages that must be present afterwards.
 * @param {string} [spec] - Package to add.
 * @returns {Promise<number>} Milliseconds.
 */
async function step(sandbox, tool, action, expected, spec) {
    const { file, prefix } = executable(tool);
    const immutable = action === 'installLocked' || action === 'reinstall';
    const elapsed = await timeCommand(file, [...prefix, ...commandArguments(tool, action, spec)], {
        cwd: sandbox.project,
        env: buildEnv(sandbox, tool, immutable),
    });
    await verifyInstalled(sandbox, tool, expected);
    return elapsed;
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
async function inSandbox(label, workDir, retries, task) {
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
 * @returns {Promise<{times: Record<string, number>, size: object}>} Milliseconds by scenario, and disk use.
 */
async function installScenarios(sandbox, tool, manifest) {
    const direct = { ...manifest.dependencies, ...manifest.devDependencies };
    const added = { ...direct, [ADDED_PACKAGE.name]: ADDED_PACKAGE.version };
    /** @type {Record<string, number>} */
    const times = {};
    await writeProject(sandbox, tool, manifest);

    times.cold = await step(sandbox, tool, 'install', direct);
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
    times['warm-lock'] = await step(sandbox, tool, 'installLocked', direct);
    times.repeat = await step(sandbox, tool, 'reinstall', direct);

    await removeInstalled(sandbox);
    await removeLockfile(sandbox, tool);
    times.warm = await step(sandbox, tool, 'install', direct);

    await removeInstalled(sandbox);
    await removeCache(sandbox);
    times['cold-lock'] = await step(sandbox, tool, 'installLocked', direct);

    times.add = await step(sandbox, tool, 'add', added, `${ADDED_PACKAGE.name}@${ADDED_PACKAGE.version}`);
    return { times, size };
}

/**
 * Adds one package to an empty project, first with an empty cache and then with a filled one.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - Tool under test.
 * @param {{name: string, version: string}} module - Package to fetch.
 * @returns {Promise<{cold: number, warm: number}>} Milliseconds.
 */
async function fetchModule(sandbox, tool, module) {
    const manifest = { name: 'fetch-one', version: '1.0.0', private: true };
    const expected = { [module.name]: module.version };
    const spec = `${module.name}@${module.version}`;
    await writeProject(sandbox, tool, manifest);
    const cold = await step(sandbox, tool, 'add', expected, spec);
    await removeInstalled(sandbox);
    await removeLockfile(sandbox, tool);
    await writeProject(sandbox, tool, manifest);
    const warm = await step(sandbox, tool, 'add', expected, spec);
    return { cold, warm };
}

/**
 * The machine and versions a result file belongs to. Host and user names are left out on purpose.
 * @param {number} runs - Runs per measurement.
 * @param {ToolSpec[]} tools - Tools under test.
 * @returns {object} The metadata block.
 */
function describeRun(runs, tools) {
    const env = process.env;
    const versions = toolVersions();
    const inActions = env.GITHUB_ACTIONS === 'true';
    const runUrl = inActions
        ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
        : null;
    return {
        generatedAt: new Date().toISOString(),
        source: inActions ? 'github-actions' : 'local',
        runUrl,
        commit: env.GITHUB_SHA ?? null,
        runnerImage: env.ImageOS ? `${env.ImageOS} ${env.ImageVersion}` : null,
        platform: process.platform,
        os: `${os.version()} (${os.release()})`,
        arch: process.arch,
        cpu: os.cpus()[0].model.trim(),
        cores: os.availableParallelism(),
        memoryGb: Math.round(os.totalmem() / 1024 ** 3),
        node: process.versions.node,
        registry: REGISTRY,
        runs,
        tools: tools.map(({ id, label, packageName, linker }) => ({
            id,
            label,
            linker,
            version: versions[packageName],
        })),
    };
}

/**
 * Runs the whole benchmark.
 * @returns {Promise<void>} Resolves once the result file is written.
 */
async function main() {
    const { values } = parseArgs({
        options: {
            runs: { type: 'string', default: '5' },
            sets: { type: 'string' },
            tools: { type: 'string' },
            modules: { type: 'string' },
            out: { type: 'string', default: path.join('results', 'local', `${process.platform}.json`) },
            'work-dir': { type: 'string' },
        },
    });
    const runs = Number(values.runs);
    if (!Number.isInteger(runs) || runs < 1) {
        throw new Error('--runs must be a whole number of at least 1');
    }
    const tools = pick(TOOLS, values.tools, 'id');
    const sets = pick(DEPENDENCY_SETS, values.sets, 'id');
    const modules = pick(FETCH_MODULES, values.modules, 'name');
    const workDir = values['work-dir'];
    if (workDir && !existsSync(workDir)) {
        throw new Error(`--work-dir ${workDir} does not exist`);
    }
    /** @type {Array<{label: string, reason: string}>} */
    const retries = [];
    /** @type {Map<string, number[]>} */
    const samples = new Map();
    const record = (/** @type {string} */ key, /** @type {number} */ value) =>
        samples.set(key, [...(samples.get(key) ?? []), Math.round(value)]);
    /** @type {object[]} */
    const sizes = [];
    /** @type {Map<string, Manifest>} */
    const manifests = new Map();
    const manifestOf = (/** @type {string} */ id) => /** @type {Manifest} */ (manifests.get(id));
    for (const set of sets) {
        const file = path.join(HERE, 'fixtures', set.id, 'package.json');
        manifests.set(set.id, JSON.parse(await readFile(file, 'utf8')));
    }

    // An untimed first pass, so the registry's edge cache is equally warm for every tool in run 1.
    for (const set of sets) {
        for (const tool of tools) {
            console.log(`Priming: ${set.id} with ${tool.id}`);
            await inSandbox(`priming ${set.id} ${tool.id}`, workDir, retries, async (sandbox) => {
                await writeProject(sandbox, tool, manifestOf(set.id));
                await step(sandbox, tool, 'install', {});
            });
        }
    }

    for (let run = 0; run < runs; run += 1) {
        for (const set of sets) {
            for (const tool of rotate(tools, run)) {
                const label = `run ${run + 1}/${runs} ${set.id} ${tool.id}`;
                const { times, size } = await inSandbox(label, workDir, retries, (sandbox) =>
                    installScenarios(sandbox, tool, manifestOf(set.id)),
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
            for (const tool of rotate(tools, run)) {
                const label = `run ${run + 1}/${runs} fetch ${module.name} ${tool.id}`;
                const times = await inSandbox(label, workDir, retries, (sandbox) => fetchModule(sandbox, tool, module));
                record(`fetch|${module.name}|${tool.id}|cold`, times.cold);
                record(`fetch|${module.name}|${tool.id}|warm`, times.warm);
                console.log(
                    `${label}: cold ${(times.cold / 1000).toFixed(1)}s, warm ${(times.warm / 1000).toFixed(1)}s`,
                );
            }
        }
    }

    const timing = (/** @type {string} */ key) => {
        const samplesMs = samples.get(key) ?? [];
        return { samplesMs, stats: summarize(samplesMs) };
    };
    const results = {
        schema: 1,
        meta: describeRun(runs, tools),
        scenarios: SCENARIOS.map(({ id, label, description, action }) => ({
            id,
            label,
            description,
            commands: Object.fromEntries(
                tools.map((tool) => {
                    const spec = action === 'add' ? `${ADDED_PACKAGE.name}@${ADDED_PACKAGE.version}` : undefined;
                    return [tool.id, `${tool.family} ${commandArguments(tool, action, spec).join(' ')}`];
                }),
            ),
        })),
        sets: sets.map(({ id, label, description }) => ({
            id,
            label,
            description,
            dependencies: { ...manifestOf(id).dependencies, ...manifestOf(id).devDependencies },
        })),
        modules,
        installs: sets.flatMap((set) =>
            tools.flatMap((tool) =>
                SCENARIOS.map((scenario) => ({
                    set: set.id,
                    tool: tool.id,
                    scenario: scenario.id,
                    ...timing(`install|${set.id}|${tool.id}|${scenario.id}`),
                })),
            ),
        ),
        fetches: modules.flatMap((module) =>
            tools.flatMap((tool) =>
                ['cold', 'warm'].map((state) => ({
                    module: module.name,
                    tool: tool.id,
                    state,
                    ...timing(`fetch|${module.name}|${tool.id}|${state}`),
                })),
            ),
        ),
        sizes,
        retries,
    };
    await mkdir(path.dirname(path.resolve(values.out)), { recursive: true });
    await writeFile(values.out, `${JSON.stringify(results, null, 2)}\n`);
    console.log(`Wrote ${values.out}`);
}

await main();
