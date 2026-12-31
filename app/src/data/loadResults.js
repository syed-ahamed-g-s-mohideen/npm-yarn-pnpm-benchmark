/**
 * @import { Result } from '../types.js'
 */

/**
 * Each committed result file by its path. What is in them is only known once they are looked at.
 */
const FILES = import.meta.glob('../../../results/*.json', { eager: true, import: 'default' });

/**
 * Tells a result of the benchmark workflow from a local smoke run and from anything else.
 * @param {unknown} file - Parsed JSON of one file.
 * @returns {file is Result} Whether the page may show it.
 */
function isPublished(file) {
    if (typeof file !== 'object' || file === null || !('schema' in file) || file.schema !== 1) {
        return false;
    }
    const meta = 'meta' in file ? file.meta : undefined;
    return typeof meta === 'object' && meta !== null && 'source' in meta && meta.source === 'github-actions';
}

/**
 * The result files committed by the benchmark workflow. Local smoke runs are never shown.
 * @param {Record<string, unknown>} [files] - Parsed JSON by path.
 * @returns {Result[]} Published results, Linux first.
 */
export function loadResults(files = FILES) {
    return Object.values(files)
        .filter(isPublished)
        .sort((a, b) => a.meta.platform.localeCompare(b.meta.platform));
}
