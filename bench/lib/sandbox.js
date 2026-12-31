import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { REGISTRY } from '../config.js';

/**
 * @import { Manifest, Sandbox, ToolSpec } from '../types.js'
 */

/**
 * Host variables that are safe and needed to start a process or reach the network.
 */
const PASSED_THROUGH = [
    'SystemRoot',
    'SystemDrive',
    'windir',
    'ComSpec',
    'PATHEXT',
    'NUMBER_OF_PROCESSORS',
    'PROCESSOR_ARCHITECTURE',
    'CI',
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'NO_PROXY',
    'NODE_EXTRA_CA_CERTS',
];

/**
 * A throwaway directory that holds one run's project, cache and home folder. Keeping all of them on one
 * volume lets pnpm hard link from its store as it would on a normal machine.
 * @param {string} [parent] - Where to create it. Defaults to the system temp directory.
 * @returns {Promise<Sandbox>} Its paths.
 */
export async function createSandbox(parent = tmpdir()) {
    const root = await mkdtemp(path.join(await realpath(parent), 'pmb-'));
    const sandbox = {
        root,
        project: path.join(root, 'project'),
        cache: path.join(root, 'cache'),
        home: path.join(root, 'home'),
        temp: path.join(root, 'tmp'),
    };
    await Promise.all([sandbox.project, sandbox.home, sandbox.temp].map((dir) => mkdir(dir)));
    return sandbox;
}

/**
 * The environment for one package manager process, built from scratch so that no user or CI configuration
 * leaks in and nothing is written to the machine's own caches.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - The tool under test.
 * @param {boolean} immutable - Whether Yarn may not change the lockfile.
 * @param {Record<string, string | undefined>} [host] - Environment to copy the few safe variables from.
 * @returns {Record<string, string>} The child environment.
 */
export function buildEnv(sandbox, tool, immutable, host = process.env) {
    /**
     * @type {Record<string, string>}
     */
    const env = {};
    for (const name of PASSED_THROUGH) {
        if (host[name] !== undefined) {
            env[name] = host[name];
        }
    }
    const system = process.platform === 'win32' ? [`${host.SystemRoot}\\System32`] : ['/usr/bin', '/bin'];
    /**
     * A path inside the run's home directory.
     * @param {string} name - Entry name.
     * @returns {string} Full path.
     */
    const inHome = (name) => path.join(sandbox.home, name);
    /**
     * A path inside the run's cache directory.
     * @param {string} name - Entry name.
     * @returns {string} Full path.
     */
    const inCache = (name) => path.join(sandbox.cache, name);
    Object.assign(env, {
        PATH: [path.dirname(process.execPath), ...system].join(path.delimiter),
        HOME: sandbox.home,
        USERPROFILE: sandbox.home,
        APPDATA: inHome('appdata'),
        LOCALAPPDATA: inHome('localappdata'),
        XDG_CACHE_HOME: inHome('xdg-cache'),
        XDG_CONFIG_HOME: inHome('xdg-config'),
        XDG_DATA_HOME: inHome('xdg-data'),
        XDG_STATE_HOME: inHome('xdg-state'),
        TEMP: sandbox.temp,
        TMP: sandbox.temp,
        TMPDIR: sandbox.temp,
    });
    if (tool.family === 'npm') {
        Object.assign(env, {
            npm_config_cache: inCache('npm'),
            npm_config_userconfig: inHome('.npmrc'),
            npm_config_globalconfig: inHome('npmrc-global'),
            npm_config_registry: REGISTRY,
            npm_config_update_notifier: 'false',
        });
    } else if (tool.family === 'pnpm') {
        Object.assign(env, {
            PNPM_CONFIG_STORE_DIR: inCache('pnpm-store'),
            PNPM_CONFIG_CACHE_DIR: inCache('pnpm-cache'),
            PNPM_CONFIG_STATE_DIR: inCache('pnpm-state'),
            PNPM_CONFIG_REGISTRY: REGISTRY,
            PNPM_CONFIG_MINIMUM_RELEASE_AGE: '0',
            PNPM_CONFIG_UPDATE_NOTIFIER: 'false',
        });
    } else {
        Object.assign(env, {
            YARN_GLOBAL_FOLDER: inCache('yarn'),
            YARN_NPM_REGISTRY_SERVER: REGISTRY.replace(/\/$/, ''),
            YARN_NODE_LINKER: tool.linker,
            YARN_NPM_MINIMAL_AGE_GATE: '0',
            YARN_ENABLE_IMMUTABLE_INSTALLS: String(immutable),
            YARN_ENABLE_HARDENED_MODE: '0',
            YARN_ENABLE_SCRIPTS: 'false',
            YARN_ENABLE_TELEMETRY: '0',
        });
    }
    return env;
}

/**
 * Writes the project's package.json and, for Yarn, the empty lockfile that marks it as a project root.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - The tool under test.
 * @param {Manifest} manifest - package.json contents.
 * @returns {Promise<void>} Resolves once written.
 */
export async function writeProject(sandbox, tool, manifest) {
    await writeFile(path.join(sandbox.project, 'package.json'), `${JSON.stringify(manifest, null, 4)}\n`);
    if (tool.family === 'yarn') {
        await writeFile(path.join(sandbox.project, 'yarn.lock'), '', { flag: 'a' });
    }
}

/**
 * Name of the lockfile a tool writes.
 * @param {ToolSpec} tool - The tool under test.
 * @returns {string} File name.
 */
export function lockfileName(tool) {
    return { npm: 'package-lock.json', pnpm: 'pnpm-lock.yaml', yarn: 'yarn.lock' }[tool.family];
}

/**
 * Deletes installed packages (node_modules, or Yarn's PnP files) and leaves the manifest and lockfile.
 * @param {Sandbox} sandbox - The run's directories.
 * @returns {Promise<void>} Resolves once removed.
 */
export async function removeInstalled(sandbox) {
    const names = ['node_modules', '.pnp.cjs', '.pnp.loader.mjs', '.yarn'];
    await Promise.all(names.map((name) => remove(path.join(sandbox.project, name))));
}

/**
 * Deletes the lockfile. Yarn gets an empty one back so the folder is still its project root.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - The tool under test.
 * @returns {Promise<void>} Resolves once removed.
 */
export async function removeLockfile(sandbox, tool) {
    const file = path.join(sandbox.project, lockfileName(tool));
    await remove(file);
    if (tool.family === 'yarn') {
        await writeFile(file, '');
    }
}

/**
 * Empties the cache, store, home and temp folders.
 * @param {Sandbox} sandbox - The run's directories.
 * @returns {Promise<void>} Resolves once removed.
 */
export async function removeCache(sandbox) {
    await Promise.all([remove(sandbox.cache), remove(sandbox.home), remove(sandbox.temp)]);
    await Promise.all([mkdir(sandbox.home), mkdir(sandbox.temp)]);
}

/**
 * Deletes a file or tree, retrying while Windows still holds handles on it.
 * @param {string} target - Path to delete.
 * @returns {Promise<void>} Resolves once gone.
 */
export async function remove(target) {
    await rm(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

/**
 * Checks whether a package's own entry block in Yarn's .pnp.cjs contains the exact version.
 * @param {string} map - Contents of .pnp.cjs.
 * @param {string} name - Package name.
 * @param {string} version - Expected exact version.
 * @returns {boolean} True when the package entry itself resolves to that version.
 */
function hasPnpVersion(map, name, version) {
    const marker = `["${name}", [`;
    const start = map.indexOf(marker);
    if (start === -1) {
        return false;
    }
    const bodyStart = start + marker.length;
    let depth = 1;
    let index = bodyStart;
    while (index < map.length && depth > 0) {
        if (map[index] === '[') {
            depth += 1;
        } else if (map[index] === ']') {
            depth -= 1;
        }
        index += 1;
    }
    // Only a version that opens an entry counts. The same text further inside is a dependency of that entry.
    const opensEntry = /\["(?:virtual:[^"]*#)?npm:([^"]+)",\s*\{/g;
    return [...map.slice(bodyStart, index).matchAll(opensEntry)].some((match) => match[1] === version);
}

/**
 * Checks that an install really put the expected packages in place, so a silent no-op is never timed.
 * @param {Sandbox} sandbox - The run's directories.
 * @param {ToolSpec} tool - The tool under test.
 * @param {Record<string, string>} expected - Package names and exact versions.
 * @returns {Promise<void>} Resolves when everything is there.
 * @throws {Error} When a package is missing or has another version.
 */
export async function verifyInstalled(sandbox, tool, expected) {
    if (tool.linker === 'pnp') {
        const map = await readFile(path.join(sandbox.project, '.pnp.cjs'), 'utf8');
        for (const [name, version] of Object.entries(expected)) {
            if (!hasPnpVersion(map, name, version)) {
                throw new Error(`${name}@${version} is not in .pnp.cjs`);
            }
        }
        return;
    }
    for (const [name, version] of Object.entries(expected)) {
        const file = path.join(sandbox.project, 'node_modules', name, 'package.json');
        if (!existsSync(file)) {
            throw new Error(`${name} was not installed`);
        }
        /**
         * The manifest of the installed package.
         * @type {Manifest}
         */
        const installed = JSON.parse(await readFile(file, 'utf8'));
        if (installed.version !== version) {
            throw new Error(`Expected ${name}@${version}, found ${installed.version}`);
        }
    }
}
