import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { TOOLS } from '../bench/config.js';
import { commandArguments } from '../bench/lib/commands.js';
import { buildEnv, createSandbox, remove, removeCache, verifyInstalled } from '../bench/lib/sandbox.js';

/**
 * A path under the pretend run directory.
 * @param {string} name - Entry name.
 * @returns {string} Full path.
 */
const at = (/** @type {string} */ name) => path.join(path.sep, 'run', name);
const sandbox = { root: at(''), project: at('project'), cache: at('cache'), home: at('home'), temp: at('tmp') };
const host = {
    HOME: '/home/someone',
    PATH: '/opt/anything',
    SystemRoot: 'C:\\Windows',
    npm_config_cache: '/home/someone/.npm',
    YARN_GLOBAL_FOLDER: '/home/someone/.yarn',
    PNPM_HOME: '/home/someone/pnpm',
    SECRET_TOKEN: 'do-not-pass',
};

const SHARED_PATH_VARS = [
    'HOME',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'XDG_CACHE_HOME',
    'XDG_CONFIG_HOME',
    'XDG_DATA_HOME',
    'XDG_STATE_HOME',
    'TEMP',
    'TMP',
    'TMPDIR',
];
const TOOL_PATH_VARS = /** @type {Record<string, string[]>} */ ({
    npm: ['npm_config_cache', 'npm_config_globalconfig', 'npm_config_userconfig'],
    pnpm: ['PNPM_CONFIG_STORE_DIR', 'PNPM_CONFIG_CACHE_DIR', 'PNPM_CONFIG_STATE_DIR'],
    yarn: ['YARN_GLOBAL_FOLDER'],
});

describe('buildEnv', () => {
    it.each(TOOLS)('keeps every $id cache and home inside the run directory', (tool) => {
        const env = buildEnv(sandbox, tool, false, host);
        const expected = [...SHARED_PATH_VARS, ...TOOL_PATH_VARS[tool.family]];
        for (const name of expected) {
            expect(env[name], name).toBeDefined();
            expect(env[name].startsWith(at('') + path.sep) || env[name] === at(''), `${name}=${env[name]}`).toBe(true);
        }
    });

    it.each(TOOLS)('passes no host configuration or secrets to $id', (tool) => {
        const values = Object.values(buildEnv(sandbox, tool, false, host)).join('\n');
        expect(values).not.toContain('someone');
        expect(values).not.toContain('do-not-pass');
        expect(values).not.toContain('/opt/anything');
    });

    it('sets the Yarn linker and only freezes the lockfile when asked', () => {
        const pnp = TOOLS.find((tool) => tool.id === 'yarn-pnp');
        expect(buildEnv(sandbox, /** @type {import('../bench/types.js').ToolSpec} */ (pnp), true, host)).toMatchObject({
            YARN_NODE_LINKER: 'pnp',
            YARN_ENABLE_IMMUTABLE_INSTALLS: 'true',
        });
        expect(
            buildEnv(sandbox, /** @type {import('../bench/types.js').ToolSpec} */ (pnp), false, host)
                .YARN_ENABLE_IMMUTABLE_INSTALLS,
        ).toBe('false');
    });
});

describe('commandArguments', () => {
    it.each(TOOLS)('never lets $id run install scripts', (tool) => {
        const skip = tool.family === 'yarn' ? '--mode=skip-build' : '--ignore-scripts';
        for (const action of /** @type {const} */ (['install', 'installLocked', 'reinstall', 'add'])) {
            expect(commandArguments(tool, action)).toContain(skip);
        }
    });
});

describe('verifyInstalled', () => {
    const pnp = /** @type {import('../bench/types.js').ToolSpec} */ (TOOLS.find((tool) => tool.id === 'yarn-pnp'));

    it('rejects a Yarn PnP manifest where the expected version belongs to a different package', async () => {
        const dir = await createSandbox();
        try {
            await writeFile(
                path.join(dir.project, '.pnp.cjs'),
                '["react", [["npm:19.2.0", {}]]], ["react-dom", [["npm:19.3.1", {}]]]',
            );
            await expect(verifyInstalled(dir, pnp, { react: '19.3.1' })).rejects.toThrow('react@19.3.1');
        } finally {
            await remove(dir.root);
        }
    });

    it('rejects a wrong version of a package that depends on another package at the expected version', async () => {
        const dir = await createSandbox();
        try {
            await writeFile(
                path.join(dir.project, '.pnp.cjs'),
                [
                    '["react", [["npm:19.3.1", {"packageDependencies": [["react", "npm:19.3.1"]]}]]],',
                    '["react-dom", [["virtual:abc#npm:19.2.0", {"packageDependencies": [["react", "npm:19.3.1"]]}]]]',
                ].join('\n'),
            );
            await expect(verifyInstalled(dir, pnp, { 'react-dom': '19.3.1' })).rejects.toThrow(
                'react-dom@19.3.1 is not in .pnp.cjs',
            );
        } finally {
            await remove(dir.root);
        }
    });

    it('accepts a Yarn PnP manifest when each package entry matches its plain or virtual version', async () => {
        const dir = await createSandbox();
        try {
            await writeFile(
                path.join(dir.project, '.pnp.cjs'),
                '["react", [["npm:19.3.1", {}]]], ["react-dom", [["virtual:abc123#npm:19.3.1", {}]]]',
            );
            await expect(
                verifyInstalled(dir, pnp, { react: '19.3.1', 'react-dom': '19.3.1' }),
            ).resolves.toBeUndefined();
        } finally {
            await remove(dir.root);
        }
    });
});

describe('removeCache', () => {
    it('empties cache, home and temp folders and recreates home and temp', async () => {
        const dir = await createSandbox();
        try {
            await mkdir(dir.cache, { recursive: true });
            const cacheFile = path.join(dir.cache, 'c.txt');
            const homeFile = path.join(dir.home, 'h.txt');
            const tempFile = path.join(dir.temp, 't.txt');
            await Promise.all([writeFile(cacheFile, '1'), writeFile(homeFile, '2'), writeFile(tempFile, '3')]);

            await removeCache(dir);

            expect(existsSync(cacheFile)).toBe(false);
            expect(existsSync(homeFile)).toBe(false);
            expect(existsSync(tempFile)).toBe(false);
            expect(existsSync(dir.home)).toBe(true);
            expect(existsSync(dir.temp)).toBe(true);
        } finally {
            await remove(dir.root);
        }
    });
});
