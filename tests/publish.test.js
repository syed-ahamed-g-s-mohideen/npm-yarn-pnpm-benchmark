import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mergeMachineFiles } from '../bench/lib/publish.js';
import { writeJson } from '../bench/lib/runner.js';
import { remove } from '../bench/lib/sandbox.js';
import { summarize } from '../bench/lib/stats.js';

/**
 * A small result file from one machine.
 * @param {number} replicate - Machine number.
 * @param {number[]} samplesMs - Its samples.
 * @returns {object} Data in the shape bench/run.js writes.
 */
function machineFile(replicate, samplesMs) {
    const cpu = `CPU ${replicate}`;
    return {
        schema: 1,
        meta: {
            cpu,
            cores: 4,
            memoryGb: 16,
            runs: samplesMs.length,
            orders: samplesMs.map(() => ['npm']),
            machines: [{ replicate, cpu, cores: 4, memoryGb: 16, runnerImage: null }],
        },
        installs: [{ set: 'small', tool: 'npm', scenario: 'cold', samplesMs, stats: summarize(samplesMs) }],
        fetches: [],
        sizes: [],
        retries: [],
    };
}

describe('mergeMachineFiles', () => {
    /**
     * @type {string}
     */
    let dir;
    /**
     * @type {string[]}
     */
    let log;

    beforeEach(async () => {
        dir = await mkdtemp(path.join(os.tmpdir(), 'publish-'));
        log = [];
        vi.spyOn(console, 'log').mockImplementation((line) => {
            log.push(line);
        });
        await writeFile(path.join(dir, 'ubuntu.json'), 'old ubuntu');
        await writeFile(path.join(dir, 'windows.json'), 'old windows');
    });

    afterEach(async () => {
        vi.restoreAllMocks();
        await remove(dir);
    });

    it('merges a system whose machines all delivered, and removes the single files', async () => {
        for (const replicate of [1, 2, 3]) {
            await writeJson(path.join(dir, `ubuntu-r${replicate}.json`), machineFile(replicate, [100, 110, 120]));
            await writeJson(path.join(dir, `windows-r${replicate}.json`), machineFile(replicate, [200, 210, 220]));
        }
        expect(await mergeMachineFiles(dir, ['ubuntu', 'windows'], 3)).toEqual(['ubuntu', 'windows']);
        expect((await readdir(dir)).sort()).toEqual(['ubuntu.json', 'windows.json']);
        const merged = JSON.parse(await readFile(path.join(dir, 'windows.json'), 'utf8'));
        expect(merged.meta.runs).toBe(9);
        expect(merged.meta.machines).toHaveLength(3);
        expect(log).toEqual([]);
    });

    it('keeps the old results of a system with a missing machine, and names the machine in a warning', async () => {
        await writeJson(path.join(dir, 'windows-r1.json'), machineFile(1, [200, 210, 220]));
        for (const replicate of [1, 2, 3]) {
            await writeJson(path.join(dir, `ubuntu-r${replicate}.json`), machineFile(replicate, [100, 110, 120]));
        }
        expect(await mergeMachineFiles(dir, ['ubuntu', 'windows'], 3)).toEqual(['ubuntu']);
        expect(await readFile(path.join(dir, 'windows.json'), 'utf8')).toBe('old windows');
        expect((await readdir(dir)).sort()).toEqual(['ubuntu.json', 'windows.json']);
        expect(log).toEqual([
            '::warning::windows keeps its old results: no file from machine 2, 3 of 3. See the measure jobs.',
        ]);
    });

    it('warns when a system has no file at all', async () => {
        expect(await mergeMachineFiles(dir, ['ubuntu'], 3)).toEqual([]);
        expect(await readFile(path.join(dir, 'ubuntu.json'), 'utf8')).toBe('old ubuntu');
        expect(log).toEqual([
            '::warning::ubuntu keeps its old results: no file from machine 1, 2, 3 of 3. See the measure jobs.',
        ]);
    });
});

describe('benchmark workflow', () => {
    it('measures both systems on every machine that the merge step waits for', async () => {
        const workflow = await readFile(new URL('../.github/workflows/benchmark.yml', import.meta.url), 'utf8');
        // os has to be a key of its own: an include entry alone is overwritten by the next one.
        expect(workflow).toMatch(/^ {16}os: \[ubuntu-latest, windows-latest\]$/m);
        expect(workflow).toMatch(/^ {16}replicate: \[1, 2, 3\]$/m);
        expect(workflow).toContain('node bench/publish.js --machines 3');
    });
});
