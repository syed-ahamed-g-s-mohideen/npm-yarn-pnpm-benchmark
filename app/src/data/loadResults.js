/**
 * @import { Result } from '../types.js'
 */

/**
 * Committed result files by path, not yet checked.
 */
const FILES = import.meta.glob('../../../results/*.json', { eager: true, import: 'default' });

/**
 * Whether a file came from the benchmark workflow.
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
 * Result files the workflow committed.
 * @param {Record<string, unknown>} [files] - Parsed JSON by path.
 * @returns {Result[]} Published results, Linux first.
 */
export function loadResults(files = FILES) {
    return Object.values(files)
        .filter(isPublished)
        .sort((a, b) => a.meta.platform.localeCompare(b.meta.platform));
}
