/**
 * @import { Verdict } from './compare.js'
 */

/**
 * The name of each platform a result file can give.
 * @type {Record<string, string>}
 */
const PLATFORMS = { linux: 'Ubuntu', win32: 'Windows', darwin: 'macOS' };

/**
 * A duration in the unit that reads best.
 * @param {number} ms - Milliseconds.
 * @returns {string} Such as "840 ms" or "12.3 s".
 */
export function formatMs(ms) {
    // Each limit is where rounding would reach the next unit
    if (ms < 999.5) {
        return `${Math.round(ms)} ms`;
    }
    if (ms < 59_950) {
        return `${(ms / 1000).toFixed(ms < 9950 ? 2 : 1)} s`;
    }
    const seconds = Math.round(ms / 1000);
    return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
}

/**
 * A size in decimal units.
 * @param {number} bytes - Byte count.
 * @returns {string} Such as "512 kB" or "84.2 MB".
 */
export function formatBytes(bytes) {
    if (bytes < 999_500) {
        return `${Math.round(bytes / 1e3)} kB`;
    }
    if (bytes >= 999_500_000) {
        return `${(bytes / 1e9).toFixed(2)} GB`;
    }
    return `${(bytes / 1e6).toFixed(bytes < 1e8 ? 1 : 0)} MB`;
}

/**
 * How one value compares with the best one.
 * @param {Verdict} verdict - Outcome from the comparison.
 * @param {{best: string, worse: string}} [words] - Words for winner and others.
 * @returns {string} Such as "fastest" or "12% slower".
 */
export function formatVerdict(verdict, words = { best: 'fastest', worse: 'slower' }) {
    if (verdict.kind === 'only') {
        return '';
    }
    if (verdict.kind === 'best') {
        return words.best;
    }
    if (verdict.kind === 'tie') {
        return 'about the same';
    }
    const { ratio } = verdict;
    if (ratio < 2) {
        return `${Math.max(1, Math.round((ratio - 1) * 100))}% ${words.worse}`;
    }
    return `${ratio.toFixed(ratio < 10 ? 1 : 0)}x ${words.worse}`;
}

/**
 * Runner name for a Node platform.
 * @param {string} platform - Value of process.platform.
 * @returns {string} Readable name.
 */
export function platformName(platform) {
    return PLATFORMS[platform] ?? platform;
}

/**
 * A date in words, in UTC.
 * @param {string} iso - ISO date.
 * @returns {string} For example "24 December 2026".
 */
export function formatDate(iso) {
    return new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
}
