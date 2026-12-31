/**
 * @import { Result, Timing } from '../app/src/types.js'
 */

/**
 * Timing with a narrow run range, so that different values never count as level.
 * @param {number} value - Median milliseconds.
 * @param {number} [spread] - Distance from the fastest to the slowest run.
 * @returns {Timing} A made-up measurement.
 */
export function timing(value, spread = 100) {
    const half = spread / 2;
    return {
        samplesMs: [value - half, value, value + half],
        stats: {
            n: 3,
            median: value,
            min: value - half,
            max: value + half,
            q1: value - half / 2,
            q3: value + half / 2,
            stdev: half,
        },
    };
}

/**
 * A made-up result file with round numbers, for tests only. The app never loads it.
 * @param {'linux' | 'win32'} [platform] - Runner the fake file claims to be from.
 * @returns {Result} Data in the shape bench/run.js writes.
 */
export function fakeResult(platform = 'linux') {
    const scale = platform === 'win32' ? 10 : 1;
    const tools = [
        { id: 'npm', label: 'npm', version: '0.0.1', linker: 'test' },
        { id: 'pnpm', label: 'pnpm', version: '0.0.2', linker: 'test' },
    ];
    /**
     * @type {import('../app/src/types.js').DependencySet[]}
     */
    const sets = [
        { id: 'small', label: 'Small set', description: 'test small', dependencies: { a: '1.0.0' } },
        { id: 'large', label: 'Large set', description: 'test large', dependencies: { a: '1.0.0', b: '2.0.0' } },
    ];
    const scenarios = [
        { id: 'cold', label: 'First scenario', description: 'one', commands: { npm: 'npm a', pnpm: 'pnpm a' } },
        { id: 'cold-lock', label: 'Second scenario', description: 'two', commands: { npm: 'npm b', pnpm: 'pnpm b' } },
    ];
    /**
     * @type {Record<string, Record<string, Record<string, number>>>}
     */
    const installMs = {
        small: {
            cold: { npm: 4000, pnpm: 1000 },
            'cold-lock': { npm: 5000, pnpm: 2000 },
        },
        large: {
            cold: { npm: 8000, pnpm: 2500 },
            'cold-lock': { npm: 9000, pnpm: 3500 },
        },
    };
    /**
     * @type {Record<string, Record<string, number>>}
     */
    const fetchMs = {
        cold: { npm: 1200, pnpm: 400 },
        warm: { npm: 600, pnpm: 150 },
    };
    /**
     * @type {Record<string, Record<string, {projectBytes: number, cacheBytes: number, totalBytes: number}>>}
     */
    const sizeMap = {
        small: {
            npm: { projectBytes: 3e6, cacheBytes: 5e6, totalBytes: 8e6 },
            pnpm: { projectBytes: 1e6, cacheBytes: 2e6, totalBytes: 2.5e6 },
        },
        large: {
            npm: { projectBytes: 6e6, cacheBytes: 10e6, totalBytes: 16e6 },
            pnpm: { projectBytes: 2e6, cacheBytes: 4e6, totalBytes: 5e6 },
        },
    };
    return {
        schema: 1,
        meta: {
            generatedAt: '2000-01-01T00:00:00Z',
            source: 'github-actions',
            platform,
            os: 'Test OS',
            cpu: 'Test CPU',
            cores: 1,
            memoryGb: 1,
            node: '0.0.0',
            registry: 'https://example.invalid/',
            runs: 3,
            tools,
        },
        scenarios,
        sets,
        modules: [{ name: 'left', version: '1.0.0', note: 'test' }],
        installs: sets.flatMap((set) =>
            tools.flatMap((tool) =>
                scenarios.map((scenario) => ({
                    set: set.id,
                    tool: tool.id,
                    scenario: scenario.id,
                    ...timing(installMs[set.id][scenario.id][tool.id] * scale),
                })),
            ),
        ),
        fetches: tools.flatMap((tool) =>
            ['cold', 'warm'].map((state) => ({
                module: 'left',
                tool: tool.id,
                state,
                ...timing(fetchMs[state][tool.id] * scale),
            })),
        ),
        sizes: sets.flatMap((set) =>
            tools.map((tool) => ({
                set: set.id,
                tool: tool.id,
                projectBytes: sizeMap[set.id][tool.id].projectBytes * scale,
                cacheBytes: sizeMap[set.id][tool.id].cacheBytes * scale,
                totalBytes: sizeMap[set.id][tool.id].totalBytes * scale,
            })),
        ),
        retries: [],
    };
}
