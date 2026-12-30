import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { TOOLS } from '../bench/config.js';
import { timeCommand } from '../bench/lib/measure.js';
import { fetchModule, inSandbox, installScenarios, pick, roundOrders } from '../bench/lib/runner.js';
import { createSandbox, remove, removeCache, removeInstalled, removeLockfile } from '../bench/lib/sandbox.js';

const npm = /** @type {import('../bench/types.js').ToolSpec} */ (TOOLS.find((tool) => tool.id === 'npm'));
const yarn = /** @type {import('../bench/types.js').ToolSpec} */ (TOOLS.find((tool) => tool.id === 'yarn-nm'));

describe('pick', () => {
    it('returns all entries when nothing is specified and filters by key', () => {
        expect(pick(TOOLS, undefined, 'id')).toBe(TOOLS);
        expect(pick(TOOLS, 'npm,pnpm', 'id').map((tool) => tool.id)).toEqual(['npm', 'pnpm']);
    });

    it('throws a readable error on unknown values', () => {
        expect(() => pick(TOOLS, 'bogus', 'id')).toThrow(/Unknown value "bogus"/);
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
        /** @type {Array<{label: string, reason: string}>} */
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
        /** @type {Array<{label: string, reason: string}>} */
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
            /** @type {Array<{action: string, cacheExists: boolean, lockExists: boolean, installedExists: boolean}>} */
            const calls = [];
            const fakeStep = async (
                /** @type {import('../bench/types.js').Sandbox} */ box,
                /** @type {import('../bench/types.js').ToolSpec} */ _tool,
                /** @type {string} */ action,
            ) => {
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
            /** @type {boolean[]} */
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
