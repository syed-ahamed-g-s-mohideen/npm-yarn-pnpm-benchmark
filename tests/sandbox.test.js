import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { TOOLS } from '../bench/config.js';
import { commandArguments } from '../bench/lib/commands.js';
import { buildEnv } from '../bench/lib/sandbox.js';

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
