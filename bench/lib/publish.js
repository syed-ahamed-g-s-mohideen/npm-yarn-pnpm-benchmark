import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';

import { mergeReplicates, writeJson } from './runner.js';

/**
 * Merges the files of each system's machines (name-r1.json, name-r2.json, ...) into name.json and removes them.
 * A system with a missing machine keeps its old file, so numbers from fewer machines never replace better ones.
 * @param {string} dir - Folder with the downloaded files.
 * @param {string[]} names - Systems, such as "ubuntu".
 * @param {number} machines - Machines measured per system.
 * @returns {Promise<string[]>} Systems whose results were replaced.
 */
export async function mergeMachineFiles(dir, names, machines) {
    /**
     * @type {string[]}
     */
    const merged = [];
    for (const name of names) {
        const expected = Array.from({ length: machines }, (_, index) => ({
            machine: index + 1,
            file: path.join(dir, `${name}-r${index + 1}.json`),
        }));
        const missing = expected.filter(({ file }) => !existsSync(file)).map(({ machine }) => machine);
        if (missing.length === 0) {
            const files = await Promise.all(expected.map(async ({ file }) => JSON.parse(await readFile(file, 'utf8'))));
            await writeJson(path.join(dir, `${name}.json`), mergeReplicates(files));
            merged.push(name);
        } else {
            console.log(
                `::warning::${name} keeps its old results: no file from machine ${missing.join(', ')} of ${machines}. See the measure jobs.`,
            );
        }
        await Promise.all(expected.map(({ file }) => rm(file, { force: true })));
    }
    return merged;
}
