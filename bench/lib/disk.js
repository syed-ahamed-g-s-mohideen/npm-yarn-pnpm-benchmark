import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';

/**
 * Size of directory trees, counting each file once.
 * @param {string[]} roots - Directories, missing ones empty.
 * @returns {Promise<{bytes: number, files: number}>} Bytes and file count.
 */
export async function diskUsage(roots) {
    const seen = new Set();
    let bytes = 0;
    const pending = [...roots];
    for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
        let info;
        try {
            info = await lstat(current, { bigint: true });
        } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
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
