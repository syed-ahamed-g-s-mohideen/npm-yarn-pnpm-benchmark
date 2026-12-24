/**
 * Shapes shared by the benchmark scripts.
 */

/**
 * One package manager variant under test.
 * @typedef {object} ToolSpec
 * @property {string} id - Stable identifier.
 * @property {string} label - Display name.
 * @property {'npm' | 'pnpm' | 'yarn'} family - Which command line it speaks.
 * @property {string} packageName - npm package it is installed from.
 * @property {string} linker - How it lays out installed packages.
 */

/**
 * The throwaway directories of one run.
 * @typedef {object} Sandbox
 * @property {string} root - Parent of the rest.
 * @property {string} project - The project being installed.
 * @property {string} cache - Package cache and store.
 * @property {string} home - Fake home folder.
 * @property {string} temp - Temp folder.
 */

/**
 * What a package manager step does.
 * @typedef {'install' | 'installLocked' | 'reinstall' | 'add'} Action
 */

/**
 * The parts of a package.json the benchmark uses.
 * @typedef {object} Manifest
 * @property {string} name - Project name.
 * @property {string} version - Project version.
 * @property {boolean} private - Never published.
 * @property {Record<string, string>} [dependencies] - Runtime dependencies.
 * @property {Record<string, string>} [devDependencies] - Development dependencies.
 */

export {};
