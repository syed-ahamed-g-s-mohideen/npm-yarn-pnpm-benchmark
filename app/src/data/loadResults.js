/** @import { Result } from '../types.js' */

const FILES = /** @type {Record<string, Result>} */ (
    import.meta.glob('../../../results/*.json', { eager: true, import: 'default' })
);

/**
 * The result files committed by the benchmark workflow. Local smoke runs are never shown.
 * @param {Record<string, Result>} [files] - Parsed JSON by path.
 * @returns {Result[]} Published results, Linux first.
 */
export function loadResults(files = FILES) {
    return Object.values(files)
        .filter((result) => result.schema === 1 && result.meta.source === 'github-actions')
        .sort((a, b) => a.meta.platform.localeCompare(b.meta.platform));
}
