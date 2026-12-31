import { spawn } from 'node:child_process';

const TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Times one command.
 * @param {string} file - Executable.
 * @param {string[]} args - Arguments.
 * @param {{cwd: string, env: Record<string, string>, timeoutMs?: number}} options - Folder, environment, timeout.
 * @returns {Promise<number>} Wall-clock milliseconds.
 * @throws {Error} On failure or timeout.
 */
export function timeCommand(file, args, { cwd, env, timeoutMs = TIMEOUT_MS }) {
    return new Promise((resolve, reject) => {
        let output = '';
        /**
         * Keeps the end of the output.
         * @param {Buffer} chunk - New output.
         */
        const keep = (chunk) => {
            output = (output + chunk).slice(-4000);
        };
        const started = performance.now();
        const child = spawn(file, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: timeoutMs });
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
