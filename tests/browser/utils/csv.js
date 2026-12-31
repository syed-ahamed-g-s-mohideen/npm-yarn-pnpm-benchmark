/**
 * Cuts a file of quoted cells into its lines and cells.
 * @param {string} text - The file, one row a line, every cell in quotes.
 * @returns {string[][]} The cells of each line.
 */
export function parseCsv(text) {
    return text.split('\n').map((line) => line.slice(1, -1).split('","'));
}
