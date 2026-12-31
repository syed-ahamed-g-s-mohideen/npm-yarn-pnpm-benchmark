import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { toolById, TOOLS } from '../bench/config.js';
import { timeCommand } from '../bench/lib/measure.js';
import {
    fetchModule,
    firstRound,
    inSandbox,
    installScenarios,
    mergeReplicates,
    parseRuns,
    pick,
    roundOrders,
    runRounds,
} from '../bench/lib/runner.js';
import { createSandbox, remove, removeCache, removeInstalled, removeLockfile } from '../bench/lib/sandbox.js';
import { summarize } from '../bench/lib/stats.js';

const npm = toolById('npm');
const yarn = toolById('yarn-nm');

describe('toolById', () => {
    it.each(TOOLS)('finds $id', (tool) => {
        expect(toolById(tool.id)).toBe(tool);
    });

    it('names the tools it knows when asked for another', () => {
        expect(() => toolById('yarn')).toThrow('Unknown tool "yarn". Use one of: npm, pnpm, yarn-nm, yarn-pnp.');
    });
});

describe('pick', () => {
    it('returns all entries when nothing is specified and filters by key', () => {
        expect(pick(TOOLS, undefined, 'id')).toBe(TOOLS);
        expect(pick(TOOLS, 'npm,pnpm', 'id').map((tool) => tool.id)).toEqual(['npm', 'pnpm']);
    });

    it('throws a readable error on unknown values', () => {
        expect(() => pick(TOOLS, 'bogus', 'id')).toThrow(/Unknown value "bogus"/);
    });
});

describe('parseRuns', () => {
    it('accepts whole numbers from 1 to 7', () => {
        expect(parseRuns('1')).toBe(1);
        expect(parseRuns(5)).toBe(5);
        expect(parseRuns('7')).toBe(7);
    });

    it('rejects non-positive, fractional, non-numeric, and excessive values', () => {
        for (const bad of ['0', '-1', '1.5', 'abc', '8']) {
            expect(() => parseRuns(bad), bad).toThrow(/between 1 and 7/);
        }
    });
});

describe('runRounds', () => {
    it('writes a valid partial file after round 2 when round 3 fails', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const dir = await createSandbox();
        const partialPath = path.join(dir.root, 'partial.json');
        const sets = [{ id: 'small', label: 'Small', description: 'test' }];
        const modules = [{ name: 'ms', version: '2.1.3', note: 'test' }];
        const manifest = { name: 'fixture', version: '1.0.0', private: true, dependencies: { ms: '2.1.3' } };
        const scenarioIds = ['cold', 'warm-lock', 'repeat', 'warm', 'cold-lock', 'add'];
        let calls = 0;

        try {
            await expect(
                runRounds({
                    runs: 3,
                    tools: [npm],
                    sets,
                    modules,
                    workDir: dir.root,
                    retries: [],
                    /**
                     * Hands every set the same manifest.
                     * @returns {typeof manifest} The fixture package.json.
                     */
                    manifestOf: () => manifest,
                    partialPath,
                    /**
                     * Stands in for a timed command, leaves what an install would and fails in the third round.
                     * @param {import('../bench/types.js').Sandbox} box - Directories of the run.
                     * @param {unknown} _tool - Not needed.
                     * @param {string} action - What the step would run.
                     * @returns {Promise<number>} A time that grows with each call.
                     */
                    runStep: async (box, _tool, action) => {
                        calls += 1;
                        if (calls > 16) {
                            throw new Error('boom in round 3');
                        }
                        if (action === 'install') {
                            await mkdir(box.cache, { recursive: true });
                            await writeFile(path.join(box.cache, 'entry'), 'cached');
                            await writeFile(path.join(box.project, 'package-lock.json'), '{}');
                        }
                        await mkdir(path.join(box.project, 'node_modules'), { recursive: true });
                        return calls * 10;
                    },
                    /**
                     * A small result file made from what was gathered.
                     * @param {Map<string, number[]>} samples - Times by measurement.
                     * @param {object[]} sizes - Disk use.
                     * @param {number} completed - Rounds finished.
                     * @returns {object} The result file.
                     */
                    buildResults: (samples, sizes, completed) => ({
                        schema: 1,
                        meta: { runs: completed, partial: completed < 3 },
                        installs: scenarioIds.map((scenario) => {
                            const samplesMs = samples.get(`install|small|npm|${scenario}`) ?? [];
                            return { set: 'small', tool: 'npm', scenario, samplesMs, stats: summarize(samplesMs) };
                        }),
                        fetches: ['cold', 'warm'].map((state) => {
                            const samplesMs = samples.get(`fetch|ms|npm|${state}`) ?? [];
                            return { module: 'ms', tool: 'npm', state, samplesMs, stats: summarize(samplesMs) };
                        }),
                        sizes,
                    }),
                }),
            ).rejects.toThrow('boom in round 3');

            const partial = JSON.parse(await readFile(partialPath, 'utf8'));
            expect(partial.meta).toEqual({ runs: 2, partial: true });
            expect(partial.installs).toHaveLength(6);
            for (const entry of partial.installs) {
                expect(entry.samplesMs).toHaveLength(2);
                expect(entry.stats).toEqual(summarize(entry.samplesMs));
            }
            expect(partial.fetches).toHaveLength(2);
            for (const entry of partial.fetches) {
                expect(entry.samplesMs).toHaveLength(2);
                expect(entry.stats).toEqual(summarize(entry.samplesMs));
            }
        } finally {
            await remove(dir.root);
        }
    });
});

describe('runRounds order', () => {
    it('starts at the given round, so a second machine continues the order of the first', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        /**
         * @type {string[]}
         */
        const used = [];
        await runRounds({
            runs: 1,
            startRound: 3,
            tools: TOOLS,
            sets: [],
            modules: [{ name: 'ms', version: '2.1.3', note: 'test' }],
            workDir: undefined,
            retries: [],
            /**
             * A manifest without dependencies.
             * @returns {{name: string, version: string, private: boolean}} The package.json.
             */
            manifestOf: () => ({ name: 'fixture', version: '1.0.0', private: true }),
            /**
             * Notes which tool was asked to run.
             * @param {unknown} _box - Not needed.
             * @param {import('../bench/types.js').ToolSpec} tool - The tool.
             * @returns {Promise<number>} A fixed time.
             */
            runStep: async (_box, tool) => {
                used.push(tool.id);
                return 10;
            },
            /**
             * An empty result file.
             * @returns {object} Nothing in it.
             */
            buildResults: () => ({}),
        });
        expect([...new Set(used)]).toEqual(roundOrders(TOOLS, 1, 3)[0]);
    });
});

describe('mergeReplicates', () => {
    it('combines samples and machine metadata across replicates', () => {
        /**
         * A result file of one replicate with a single measurement of each kind.
         * @param {number} replicate - Number of the machine.
         * @param {string} cpu - Its processor.
         * @param {number[]} ms - Times of its runs.
         * @returns {import('../bench/lib/runner.js').ReplicateFile & Record<string, unknown> & Record<'installs' | 'fetches',
         * Array<Record<string, unknown>>>} The result file.
         */
        const make = (replicate, cpu, ms) => ({
            schema: 1,
            meta: {
                cpu,
                cores: 4,
                memoryGb: 16,
                runs: ms.length,
                orders: [['npm']],
                machines: [{ replicate, cpu, cores: 4, memoryGb: 16, runnerImage: null }],
            },
            installs: [{ set: 'small', tool: 'npm', scenario: 'cold', samplesMs: ms, stats: summarize(ms) }],
            fetches: [{ module: 'ms', tool: 'npm', state: 'cold', samplesMs: ms, stats: summarize(ms) }],
            sizes: [],
            retries: [{ label: `r${replicate}`, reason: 'retry' }],
        });
        const merged = mergeReplicates([make(1, 'AMD EPYC 9V74', [100, 110]), make(2, 'Intel 8370C', [200, 210])]);
        expect(merged.meta.runs).toBe(4);
        expect(merged.meta.machines).toHaveLength(2);
        expect(merged.installs[0].samplesMs).toEqual([100, 110, 200, 210]);
        expect(merged.installs[0].stats).toEqual(summarize([100, 110, 200, 210]));
        expect(merged.installs[0].replicates).toEqual([
            { replicate: 1, cpu: 'AMD EPYC 9V74', samplesMs: [100, 110] },
            { replicate: 2, cpu: 'Intel 8370C', samplesMs: [200, 210] },
        ]);
        expect(merged.retries).toHaveLength(2);
    });
});

describe('rotate', () => {
    it('gives each of four tools every position and every predecessor once across four rounds', () => {
        const orders = roundOrders(TOOLS, 4);
        expect(orders).toEqual([
            ['npm', 'pnpm', 'yarn-pnp', 'yarn-nm'],
            ['pnpm', 'yarn-nm', 'npm', 'yarn-pnp'],
            ['yarn-nm', 'yarn-pnp', 'pnpm', 'npm'],
            ['yarn-pnp', 'npm', 'yarn-nm', 'pnpm'],
        ]);
        expect(TOOLS[0].id).toBe('npm');

        const toolIds = TOOLS.map((tool) => tool.id);
        for (let pos = 0; pos < 4; pos += 1) {
            expect(new Set(orders.map((order) => order[pos]))).toEqual(new Set(toolIds));
        }

        const transitions = new Set();
        for (const order of orders) {
            for (let i = 1; i < order.length; i += 1) {
                transitions.add(`${order[i - 1]}->${order[i]}`);
            }
        }
        expect(transitions.size).toBe(12);
    });

    it('gives every tool every position at least twice over the default of 3 machines with 3 runs', () => {
        const orders = [1, 2, 3].flatMap((replicate) => roundOrders(TOOLS, 3, firstRound(replicate, 3)));
        expect(orders).toHaveLength(9);
        for (const tool of TOOLS) {
            for (let position = 0; position < TOOLS.length; position += 1) {
                const times = orders.filter((order) => order[position] === tool.id).length;
                expect(times, `${tool.id} at position ${position + 1}`).toBeGreaterThanOrEqual(2);
            }
        }
    });

    it('falls back to cyclic rotation when fewer than four tools are selected', () => {
        const two = [npm, yarn];
        expect(roundOrders(two, 2)).toEqual([
            ['npm', 'yarn-nm'],
            ['yarn-nm', 'npm'],
        ]);
    });
});

describe('inSandbox', () => {
    it('records failed attempts and returns when a retry succeeds', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        /**
         * @type {Array<{label: string, reason: string}>}
         */
        const retries = [];
        let calls = 0;
        const result = await inSandbox('test task', undefined, retries, async () => {
            calls += 1;
            if (calls < 3) {
                throw new Error(`boom ${calls}\nsecond line`);
            }
            return 'ok';
        });
        expect(result).toBe('ok');
        expect(retries).toEqual([
            { label: 'test task', reason: 'boom 1' },
            { label: 'test task', reason: 'boom 2' },
        ]);
    });

    it('throws on the third failure', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        /**
         * @type {Array<{label: string, reason: string}>}
         */
        const retries = [];
        let calls = 0;
        await expect(
            inSandbox('always fails', undefined, retries, async () => {
                calls += 1;
                throw new Error(`fail ${calls}`);
            }),
        ).rejects.toThrow('fail 3');
        expect(calls).toBe(3);
        expect(retries).toHaveLength(2);
    });
});

describe('installScenarios', () => {
    const manifest = { name: 'fixture', version: '1.0.0', private: true, dependencies: { ms: '2.1.3' } };

    it('runs actions in order and clears the cache before cold-lock', async () => {
        const sandbox = await createSandbox();
        try {
            /**
             * @type {Array<{action: string, cacheExists: boolean, lockExists: boolean, installedExists: boolean}>}
             */
            const calls = [];
            /**
             * Stands in for a timed command: records what was on disk and leaves what the action would.
             * @param {import('../bench/types.js').Sandbox} box - Directories of the run.
             * @param {import('../bench/types.js').ToolSpec} _tool - Not needed.
             * @param {string} action - What the step would run.
             * @returns {Promise<number>} A time.
             */
            const fakeStep = async (box, _tool, action) => {
                const cacheExists = existsSync(path.join(box.cache, 'entry'));
                const lockExists = existsSync(path.join(box.project, 'package-lock.json'));
                const installedExists = existsSync(path.join(box.project, 'node_modules'));
                calls.push({ action, cacheExists, lockExists, installedExists });
                if (action === 'install') {
                    await mkdir(box.cache, { recursive: true });
                    await writeFile(path.join(box.cache, 'entry'), 'cached');
                    await writeFile(path.join(box.project, 'package-lock.json'), '{}');
                }
                await mkdir(path.join(box.project, 'node_modules'), { recursive: true });
                return calls.length * 100;
            };
            const { times, size } = await installScenarios(sandbox, npm, manifest, fakeStep);
            expect(Object.keys(times)).toEqual(['cold', 'warm-lock', 'repeat', 'warm', 'cold-lock', 'add']);
            expect(calls).toEqual([
                { action: 'install', cacheExists: false, lockExists: false, installedExists: false },
                { action: 'installLocked', cacheExists: true, lockExists: true, installedExists: false },
                { action: 'reinstall', cacheExists: true, lockExists: true, installedExists: true },
                { action: 'install', cacheExists: true, lockExists: false, installedExists: false },
                { action: 'installLocked', cacheExists: false, lockExists: true, installedExists: false },
                { action: 'add', cacheExists: false, lockExists: true, installedExists: true },
            ]);
            expect(size).toMatchObject({ cacheBytes: 6, lockfileBytes: 2 });
        } finally {
            await remove(sandbox.root);
        }
    });

    it('throws when the cold install writes nothing to the run cache', async () => {
        const sandbox = await createSandbox();
        try {
            await expect(installScenarios(sandbox, npm, manifest, async () => 10)).rejects.toThrow(
                /Nothing was written to the run cache/,
            );
        } finally {
            await remove(sandbox.root);
        }
    });
});

describe('fetchModule', () => {
    it('removes installed packages and lockfile between cold and warm fetches', async () => {
        const sandbox = await createSandbox();
        try {
            /**
             * @type {boolean[]}
             */
            const lockStates = [];
            const times = await fetchModule(sandbox, npm, { name: 'ms', version: '2.1.3' }, async (box) => {
                lockStates.push(existsSync(path.join(box.project, 'package-lock.json')));
                await mkdir(path.join(box.project, 'node_modules'), { recursive: true });
                await writeFile(path.join(box.project, 'package-lock.json'), '{}');
                return lockStates.length * 50;
            });
            expect(times).toEqual({ cold: 50, warm: 100 });
            expect(lockStates).toEqual([false, false]);
        } finally {
            await remove(sandbox.root);
        }
    });
});

describe('timeCommand', () => {
    const opts = { cwd: process.cwd(), env: {} };

    it('returns elapsed milliseconds when a command succeeds', async () => {
        const elapsed = await timeCommand(process.execPath, ['-e', 'process.exit(0)'], opts);
        expect(elapsed).toBeGreaterThanOrEqual(0);
    });

    it('rejects with exit code and stderr when a command fails', async () => {
        await expect(
            timeCommand(process.execPath, ['-e', 'console.error("bad"); process.exit(3)'], opts),
        ).rejects.toThrow(/failed \(3\)[\s\S]*bad/);
    });

    it('rejects when a command hangs past timeoutMs', async () => {
        await expect(
            timeCommand(process.execPath, ['-e', 'setTimeout(() => {}, 10_000)'], { ...opts, timeoutMs: 100 }),
        ).rejects.toThrow(/failed \(/);
    });
});

describe('sandbox cleanup', () => {
    it('removes installed packages, lockfiles and cache cleanly', async () => {
        const sandbox = await createSandbox();
        try {
            await mkdir(path.join(sandbox.project, 'node_modules'), { recursive: true });
            await mkdir(path.join(sandbox.project, '.yarn'), { recursive: true });
            await writeFile(path.join(sandbox.project, '.pnp.cjs'), '');
            await writeFile(path.join(sandbox.project, 'package-lock.json'), '{}');
            await writeFile(path.join(sandbox.project, 'yarn.lock'), 'data');
            await mkdir(sandbox.cache, { recursive: true });
            await writeFile(path.join(sandbox.cache, 'pkg'), '1');
            await writeFile(path.join(sandbox.home, 'rc'), '2');

            await removeInstalled(sandbox);
            expect(existsSync(path.join(sandbox.project, 'node_modules'))).toBe(false);
            expect(existsSync(path.join(sandbox.project, '.yarn'))).toBe(false);
            expect(existsSync(path.join(sandbox.project, '.pnp.cjs'))).toBe(false);

            await removeLockfile(sandbox, npm);
            expect(existsSync(path.join(sandbox.project, 'package-lock.json'))).toBe(false);

            await removeLockfile(sandbox, yarn);
            expect(await readFile(path.join(sandbox.project, 'yarn.lock'), 'utf8')).toBe('');

            await removeCache(sandbox);
            expect(existsSync(sandbox.cache)).toBe(false);
            expect(existsSync(path.join(sandbox.home, 'rc'))).toBe(false);
            expect(existsSync(sandbox.home)).toBe(true);
        } finally {
            await remove(sandbox.root);
        }
    });
});
