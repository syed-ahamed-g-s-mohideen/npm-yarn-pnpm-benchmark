/**
 * Stops a method on an option value it does not know.
 * @param {string} option - Name of the option.
 * @param {string | undefined} value - What was given. Left out is fine.
 * @param {readonly string[]} allowed - Values the method knows.
 * @throws {Error} When the value is not one of them.
 */
export function requireOneOf(option, value, allowed) {
    if (value !== undefined && !allowed.includes(value)) {
        throw new Error(`Invalid ${option} "${value}". Use one of: ${allowed.join(', ')}.`);
    }
}

/**
 * Hands on a value that has to be there, such as an entry looked up in a result file.
 * @template T
 * @param {T | undefined | null} value - What the lookup gave.
 * @param {string} what - What was looked for, for the error.
 * @returns {T} The value.
 * @throws {Error} When there is none.
 */
export function must(value, what) {
    if (value === undefined || value === null) {
        throw new Error(`Missing: ${what}.`);
    }
    return value;
}
