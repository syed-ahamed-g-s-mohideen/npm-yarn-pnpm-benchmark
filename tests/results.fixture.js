/** @import { Result, Timing } from '../app/src/types.js' */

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
    const tools = [
        { id: 'npm', label: 'npm', version: '0.0.1', linker: 'test', base: 3000 },
        { id: 'pnpm', label: 'pnpm', version: '0.0.2', linker: 'test', base: 1000 },
    ];
    const scenarios = [
        { id: 'cold', label: 'First scenario', description: 'one', commands: { npm: 'npm a', pnpm: 'pnpm a' } },
        { id: 'cold-lock', label: 'Second scenario', description: 'two', commands: { npm: 'npm b', pnpm: 'pnpm b' } },
    ];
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
            tools: tools.map(({ id, label, version, linker }) => ({ id, label, version, linker })),
        },
        scenarios,
        sets: [{ id: 'small', label: 'Small set', description: 'test', dependencies: { a: '1.0.0' } }],
        modules: [{ name: 'left', version: '1.0.0', note: 'test' }],
        installs: tools.flatMap((tool) =>
            scenarios.map((scenario) => ({ set: 'small', tool: tool.id, scenario: scenario.id, ...timing(tool.base) })),
        ),
        fetches: tools.flatMap((tool) =>
            ['cold', 'warm'].map((state) => ({ module: 'left', tool: tool.id, state, ...timing(tool.base / 2) })),
        ),
        sizes: tools.map((tool) => ({
            set: 'small',
            tool: tool.id,
            projectBytes: 2e6,
            cacheBytes: 3e6,
            totalBytes: 4e6,
        })),
        retries: [],
    };
}
