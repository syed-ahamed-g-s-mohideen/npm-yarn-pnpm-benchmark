/**
 * @import { Page } from '@playwright/test'
 */

/**
 * Makes any use of site data throw from the next page load, as a browser that blocks it does.
 * @param {Page} page - The browser tab.
 * @returns {Promise<void>} Settles once the script is registered.
 */
export async function blockStorage(page) {
    await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {
            /**
             * Refuses to hand the store out.
             * @throws {DOMException} Every time.
             */
            get() {
                throw new DOMException('Site data is blocked', 'SecurityError');
            },
        });
    });
}

/**
 * Starts noting everything that goes wrong on a page: script errors, console errors, failed requests and bad
 * responses.
 * @param {Page} page - The browser tab.
 * @returns {string[]} A list that grows while the page is used.
 */
export function collectProblems(page) {
    /**
     * What has gone wrong so far.
     * @type {string[]}
     */
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') {
            problems.push(message.text());
        }
    });
    page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
    page.on('response', (response) => {
        if (response.status() >= 400) {
            problems.push(`${response.status()}: ${response.url()}`);
        }
    });
    return problems;
}
