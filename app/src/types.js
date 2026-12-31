/**
 * Shapes of the result files.
 */

/**
 * Summary of the samples behind one number, in milliseconds.
 * @typedef {object} Stats
 * @property {number} n - Sample count.
 * @property {number} median - Middle value.
 * @property {number} min - Fastest run.
 * @property {number} max - Slowest run.
 * @property {number} q1 - Lower quartile.
 * @property {number} q3 - Upper quartile.
 * @property {number} stdev - Sample standard deviation.
 */

/**
 * One machine replicate's samples inside a merged measurement.
 * @typedef {object} ReplicateSamples
 * @property {number} replicate - Replicate number (1-based).
 * @property {string} cpu - CPU model.
 * @property {number[]} samplesMs - Samples taken on this machine.
 */

/**
 * @typedef {object} Timing
 * @property {number[]} samplesMs - Every run, in run order.
 * @property {Stats} stats - Summary of the samples.
 * @property {ReplicateSamples[]} [replicates] - Samples per machine.
 */

/**
 * @typedef {Timing & {set: string, tool: string, scenario: string}} InstallEntry
 */

/**
 * @typedef {Timing & {module: string, tool: string, state: string}} FetchEntry
 */

/**
 * @typedef {object} Tool
 * @property {string} id - Stable identifier.
 * @property {string} label - Display name.
 * @property {string} version - Exact version measured.
 * @property {string} linker - Package layout.
 */

/**
 * @typedef {object} Scenario
 * @property {string} id - Stable identifier.
 * @property {string} label - Display name.
 * @property {string} description - State before the command.
 * @property {Record<string, string>} commands - Command line by tool id.
 */

/**
 * @typedef {object} DependencySet
 * @property {string} id - Stable identifier.
 * @property {string} label - Display name.
 * @property {string} description - Kind of project.
 * @property {Record<string, string>} dependencies - Direct dependencies and versions.
 */

/**
 * @typedef {object} FetchModule
 * @property {string} name - Package name.
 * @property {string} version - Exact version.
 * @property {string} note - What makes it interesting.
 */

/**
 * @typedef {object} SizeEntry
 * @property {string} set - Dependency set id.
 * @property {string} tool - Tool id.
 * @property {number} projectBytes - Project folder.
 * @property {number} cacheBytes - Cache or store.
 * @property {number} totalBytes - Total, shared files once.
 */

/**
 * One runner machine that contributed benchmark samples.
 * @typedef {object} MachineInfo
 * @property {number} replicate - Replicate number (1-based).
 * @property {string} cpu - Processor model.
 * @property {number} cores - Threads available.
 * @property {number} memoryGb - Installed memory.
 * @property {string | null} [runnerImage] - Runner image and version.
 */

/**
 * @typedef {object} Meta
 * @property {string} generatedAt - ISO date of the run.
 * @property {string} source - "github-actions" or "local".
 * @property {string | null} [runUrl] - Workflow run.
 * @property {string | null} [runnerImage] - Runner image and version.
 * @property {string} platform - Node platform name.
 * @property {string} os - Operating system and release.
 * @property {string} cpu - Processor model.
 * @property {number} cores - Threads available.
 * @property {number} memoryGb - Installed memory.
 * @property {string} node - Node.js version.
 * @property {string} registry - Registry URL.
 * @property {number} runs - Runs per number.
 * @property {MachineInfo[]} [machines] - Machines that contributed samples.
 * @property {Tool[]} tools - Tools measured.
 */

/**
 * @typedef {object} Result
 * @property {number} schema - Format version.
 * @property {Meta} meta - Machine and versions.
 * @property {Scenario[]} scenarios - Install scenarios.
 * @property {DependencySet[]} sets - Dependency sets.
 * @property {FetchModule[]} modules - Repeated runs.
 * @property {InstallEntry[]} installs - Install timings.
 * @property {FetchEntry[]} fetches - Single package timings.
 * @property {SizeEntry[]} sizes - Disk use.
 * @property {Array<{label: string, reason: string}>} retries - Runs that failed and were repeated.
 */

export {};
