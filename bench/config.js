/**
 * What gets measured. Package manager versions live in bench/tools/package.json.
 */

export const REGISTRY = 'https://registry.npmjs.org/';

/**
 * @type {import('./types.js').ToolSpec[]}
 */
export const TOOLS = [
    { id: 'npm', label: 'npm', family: 'npm', packageName: 'npm', linker: 'hoisted node_modules' },
    { id: 'pnpm', label: 'pnpm', family: 'pnpm', packageName: 'pnpm', linker: 'isolated, linked from a store' },
    {
        id: 'yarn-nm',
        label: 'Yarn (node-modules)',
        family: 'yarn',
        packageName: '@yarnpkg/cli-dist',
        linker: 'node-modules',
    },
    { id: 'yarn-pnp', label: 'Yarn (PnP)', family: 'yarn', packageName: '@yarnpkg/cli-dist', linker: 'pnp' },
];

/**
 * @type {Array<{id: string, label: string, description: string, action: import('./types.js').Action}>}
 */
export const SCENARIOS = [
    {
        id: 'cold',
        label: 'Cold cache, no lockfile',
        description: 'First install on a clean machine: empty cache, no lockfile, no installed packages.',
        action: 'install',
    },
    {
        id: 'cold-lock',
        label: 'Cold cache, lockfile',
        description: 'A CI job with no saved cache: the lockfile is present, the cache is empty.',
        action: 'installLocked',
    },
    {
        id: 'warm',
        label: 'Warm cache, no lockfile',
        description: 'Cache already filled by this project, lockfile and installed packages deleted.',
        action: 'install',
    },
    {
        id: 'warm-lock',
        label: 'Warm cache, lockfile',
        description: 'A CI job with a restored cache: cache and lockfile present, nothing installed.',
        action: 'installLocked',
    },
    {
        id: 'repeat',
        label: 'Nothing changed',
        description: 'Running install again while cache, lockfile and installed packages are all in place.',
        action: 'reinstall',
    },
    {
        id: 'add',
        label: 'Add one package',
        description: 'Adding a package that is not in the cache yet to an installed project.',
        action: 'add',
    },
];

/**
 * Finds a tool under test.
 * @param {string} id - Id of the tool, such as "yarn-pnp".
 * @returns {import('./types.js').ToolSpec} The tool.
 * @throws {Error} When no tool has that id.
 */
export function toolById(id) {
    const tool = TOOLS.find((candidate) => candidate.id === id);
    if (!tool) {
        throw new Error(`Unknown tool "${id}". Use one of: ${TOOLS.map((candidate) => candidate.id).join(', ')}.`);
    }
    return tool;
}

/**
 * Added to an installed project in the "add" scenario. It must not be part of any dependency set.
 */
export const ADDED_PACKAGE = { name: 'dayjs', version: '1.11.23' };

export const DEPENDENCY_SETS = [
    { id: 'express-api', label: 'Express API', description: 'A small HTTP service with validation and logging.' },
    { id: 'react-app', label: 'React app', description: 'A front end built with Vite, routing, data and styling.' },
    {
        id: 'web-tooling',
        label: 'Full web tooling',
        description: 'Next.js, Material UI and a lint, test and bundling toolchain.',
    },
];

export const FETCH_MODULES = [
    { name: 'ms', version: '2.1.3', note: 'tiny, no dependencies' },
    { name: 'lodash', version: '4.18.1', note: 'one package with many files' },
    { name: 'express', version: '5.3.0', note: 'many small dependencies' },
    { name: 'typescript', version: '7.1.2', note: 'large, includes a platform binary' },
];
