/**
 * Turns table rows into CSV text.
 * @param {Array<Array<string | number>>} rows - Header row first.
 * @returns {string} CSV with every cell quoted.
 */
export function toCsv(rows) {
    return rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
}

/**
 * Saves text as a file from the browser.
 * @param {string} name - File name.
 * @param {string} text - CSV content.
 * @returns {void}
 */
export function downloadCsv(name, text) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
}
