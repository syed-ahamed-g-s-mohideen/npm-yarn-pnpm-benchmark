import { spawn } from 'node:child_process';

const TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Runs a command and returns how long it took from start to exit.
 * @param {string} file - Executable.
 * @param {string[]} args - Arguments.
 * @param {{cwd: string, env: Record<string, string>}} options - Working directory and environment.
 * @returns {Promise<number>} Wall-clock milliseconds.
 * @throws {Error} With the end of the output when the command fails or runs too long.
 */
export function timeCommand(file, args, { cwd, env }) {
    return new Promise((resolve, reject) => {
        let output = '';
        const keep = (/** @type {Buffer} */ chunk) => {
            output = (output + chunk).slice(-4000);
        };
        const started = performance.now();
        const child = spawn(file, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: TIMEOUT_MS });
        child.stdout.on('data', keep);
        child.stderr.on('data', keep);
        child.on('error', reject);
        child.on('close', (code, signal) => {
            const elapsed = performance.now() - started;
            if (code === 0) {
                resolve(elapsed);
            } else {
                reject(new Error(`${args.join(' ')} failed (${signal ?? code})\n${output}`));
            }
        });
    });
}
