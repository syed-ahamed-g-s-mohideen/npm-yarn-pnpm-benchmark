import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';

/**
 * Apparent size of one or more directory trees. A file reached through several hard links is counted once,
 * and symbolic links and junctions are not followed.
 * @param {string[]} roots - Directories to measure. Missing ones count as empty.
 * @returns {Promise<{bytes: number, files: number}>} Total size and number of distinct files.
 */
export async function diskUsage(roots) {
    const seen = new Set();
    let bytes = 0;
    const pending = [...roots];
    while (pending.length > 0) {
        const current = /** @type {string} */ (pending.pop());
        let info;
        try {
            info = await lstat(current, { bigint: true });
        } catch (error) {
            if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') {
                continue;
            }
            throw error;
        }
        if (info.isDirectory()) {
            const names = await readdir(current);
            pending.push(...names.map((name) => path.join(current, name)));
        } else if (info.isFile()) {
            const key = `${info.dev}:${info.ino}`;
            if (!seen.has(key)) {
                seen.add(key);
                bytes += Number(info.size);
            }
        }
    }
    return { bytes, files: seen.size };
}
