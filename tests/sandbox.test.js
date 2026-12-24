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

describe('buildEnv', () => {
    it.each(TOOLS)('keeps every $id cache and home inside the run directory', (tool) => {
        const env = buildEnv(sandbox, tool, false, host);
        const paths = Object.entries(env).filter(([name]) =>
            /HOME|CACHE|STORE|STATE|FOLDER|userconfig|DATA/.test(name),
        );
        expect(paths.length).toBeGreaterThan(5);
        for (const [, value] of paths) {
            expect(value.startsWith(at(''))).toBe(true);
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
