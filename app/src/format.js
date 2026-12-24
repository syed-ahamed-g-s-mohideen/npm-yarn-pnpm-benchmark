/**
 * A duration in the unit that reads best.
 * @param {number} ms - Milliseconds.
 * @returns {string} For example "840 ms", "12.3 s" or "2 min 05 s".
 */
export function formatMs(ms) {
    if (ms < 1000) {
        return `${Math.round(ms)} ms`;
    }
    if (ms < 59950) {
        return `${(ms / 1000).toFixed(ms < 9950 ? 2 : 1)} s`;
    }
    const seconds = Math.round(ms / 1000);
    return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
}

/**
 * A size in decimal units.
 * @param {number} bytes - Byte count.
 * @returns {string} For example "512 kB" or "84.2 MB".
 */
export function formatBytes(bytes) {
    if (bytes < 1e6) {
        return `${Math.round(bytes / 1e3)} kB`;
    }
    return `${(bytes / 1e6).toFixed(bytes < 1e8 ? 1 : 0)} MB`;
}

/**
 * How many times larger than the best value.
 * @param {number} ratio - Value divided by the smallest value.
 * @returns {string} For example "fastest" or "2.4x".
 */
export function formatRatio(ratio) {
    return ratio <= 1 ? 'fastest' : `${ratio.toFixed(ratio < 10 ? 1 : 0)}x`;
}
