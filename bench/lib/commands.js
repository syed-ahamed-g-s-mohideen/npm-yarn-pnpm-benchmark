import { chmodSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools');

/**
 * @import { Action, ToolSpec } from '../types.js'
 */

const ARGUMENTS = {
    npm: {
        install: ['install'],
        installLocked: ['ci'],
        reinstall: ['install'],
        add: ['install'],
        flags: ['--ignore-scripts', '--no-audit', '--no-fund'],
    },
    pnpm: {
        install: ['install', '--no-frozen-lockfile'],
        installLocked: ['install', '--frozen-lockfile'],
        reinstall: ['install', '--frozen-lockfile'],
        add: ['add'],
        flags: ['--ignore-scripts'],
    },
    yarn: {
        install: ['install'],
        installLocked: ['install', '--immutable'],
        reinstall: ['install', '--immutable'],
        add: ['add'],
        flags: ['--mode=skip-build'],
    },
};

/**
 * Arguments for one step of a scenario.
 * @param {ToolSpec} tool - The tool under test.
 * @param {Action} action - What to do.
 * @param {string} [spec] - Package to add, as name@version.
 * @returns {string[]} Command line arguments.
 */
export function commandArguments(tool, action, spec) {
    const table = ARGUMENTS[tool.family];
    return [...table[action], ...(spec ? [spec] : []), ...table.flags];
}

/**
 * The exact versions pinned in bench/tools/package.json.
 * @returns {Record<string, string>} Version by package name.
 */
export function toolVersions() {
    return JSON.parse(readFileSync(path.join(TOOLS_DIR, 'package.json'), 'utf8')).dependencies;
}

/**
 * How to start a tool without npx, Corepack or .cmd shims, which would add their own startup time. npm and
 * Yarn are JavaScript and run on Node; pnpm 12 ships a native binary per platform.
 * @param {ToolSpec} tool - The tool under test.
 * @returns {{file: string, prefix: string[]}} Executable and leading arguments.
 * @throws {Error} When the tools have not been installed.
 */
export function executable(tool) {
    const modules = path.join(TOOLS_DIR, 'node_modules');
    let file;
    /**
     * @type {string[]}
     */
    let prefix = [];
    if (tool.family === 'pnpm') {
        const suffix = process.platform === 'win32' ? '.exe' : '';
        file = path.join(modules, '@pnpm', `exe.${process.platform}-${process.arch}`, `pnpm${suffix}`);
    } else {
        const script =
            tool.family === 'npm' ? ['npm', 'bin', 'npm-cli.js'] : ['@yarnpkg', 'cli-dist', 'bin', 'yarn.js'];
        file = process.execPath;
        prefix = [path.join(modules, ...script)];
    }
    const target = prefix[0] ?? file;
    if (!existsSync(target)) {
        throw new Error(`${target} is missing. Run "npm run bench:setup" first.`);
    }
    if (tool.family === 'pnpm' && process.platform !== 'win32') {
        chmodSync(file, 0o755);
    }
    return { file, prefix };
}
