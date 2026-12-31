/**
 * @import { Page } from '@playwright/test'
 */

/**
 * Makes site data throw from the next load.
 * @param {Page} page - The browser tab.
 * @returns {Promise<void>} Settles when registered.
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
 * Collects the page's errors.
 * @param {Page} page - The browser tab.
 * @returns {string[]} List that fills later.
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
