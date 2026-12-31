import { link, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { diskUsage } from '../bench/lib/disk.js';

describe('diskUsage', () => {
    /**
     * @type {string}
     */
    let root;
    /**
     * @type {string}
     */
    let store;
    /**
     * @type {string}
     */
    let project;

    beforeEach(async () => {
        root = await mkdtemp(path.join(tmpdir(), 'pmb-test-'));
        store = path.join(root, 'store');
        project = path.join(root, 'project');
        await Promise.all([store, project].map((dir) => mkdir(dir)));
        await writeFile(path.join(store, 'file'), 'x'.repeat(100));
        await link(path.join(store, 'file'), path.join(project, 'file'));
    });

    afterEach(async () => {
        await rm(root, { recursive: true, force: true });
    });

    it('counts a hard-linked file in each tree on its own', async () => {
        expect(await diskUsage([store])).toEqual({ bytes: 100, files: 1 });
        expect(await diskUsage([project])).toEqual({ bytes: 100, files: 1 });
    });

    it('counts it once when both trees are measured together', async () => {
        expect(await diskUsage([store, project])).toEqual({ bytes: 100, files: 1 });
    });

    it('treats a missing directory as empty', async () => {
        expect(await diskUsage([path.join(root, 'nowhere')])).toEqual({ bytes: 0, files: 0 });
    });
});
