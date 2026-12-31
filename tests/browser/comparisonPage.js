import { readFileSync } from 'node:fs';

import { expect } from '@playwright/test';

import { formatMs } from '../../app/src/lib/format.js';

/**
 * @import { Page } from '@playwright/test'
 * @import { Result } from '../../app/src/types.js'
 */

/**
 * Reads a published result file.
 * @param {string} name - File name without its ending.
 * @returns {Result} The numbers.
 */
function read(name) {
    return JSON.parse(readFileSync(new URL(`../../results/${name}.json`, import.meta.url), 'utf8'));
}

/** The published numbers. The tests compare the page with them, so new results need no new tests. */
export const published = { linux: read('ubuntu'), windows: read('windows') };

/**
 * The middle value of all runs, worked out here and not taken from the file.
 * @param {number[]} runs - Milliseconds of each run.
 * @returns {number} Their median.
 */
function median(runs) {
    const sorted = [...runs].sort((a, b) => a - b);
    const half = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/** The comparison page. */
export class ComparisonPage {
    /** @param {Page} page - The browser tab. */
    constructor(page) {
        this.page = page;
        this.summary = page.getByRole('region', { name: 'Summary' });
        this.matrix = page.getByRole('region', { name: 'Comparison matrix' });
        this.scenario = page.getByRole('combobox', { name: 'Scenario' });
        this.installCharts = page.getByRole('list', { name: /^Install time:/ });
        this.themeButton = page.getByRole('button', { name: /^Use (light|dark) theme$/ });
        this.numbers = page.getByRole('region', { name: 'All timing numbers' });
        this.numberRows = this.numbers.locator('tbody tr');
    }

    /** Opens the page and waits for the numbers. */
    async open() {
        await this.page.goto('./');
        await expect(this.summary).toBeVisible();
    }

    /**
     * One choice of a filter.
     * @param {string} group - Name of the filter.
     * @param {string} name - Label of the choice.
     * @returns {import('@playwright/test').Locator} The radio button.
     */
    choice(group, name) {
        return this.page.getByRole('group', { name: group }).getByRole('radio', { name, exact: true });
    }

    /**
     * Picks a filter by its label, as a person does. The radio button itself is hidden under it.
     * @param {string} group - Name of the filter.
     * @param {string} name - Label of the choice.
     */
    async choose(group, name) {
        await this.page.getByRole('group', { name: group }).getByText(name, { exact: true }).click();
        await expect(this.choice(group, name)).toBeChecked();
    }

    /**
     * The button that switches a tool on and off.
     * @param {string} name - Label of the tool.
     * @returns {import('@playwright/test').Locator} The button.
     */
    tool(name) {
        return this.page.getByRole('group', { name: 'Tools shown' }).getByRole('button', { name, exact: true });
    }

    /**
     * Opens one of the closed blocks at the end.
     * @param {string} title - Its heading.
     */
    async openDetails(title) {
        await this.page.getByRole('heading', { name: title }).click();
    }

    /**
     * Checks every time in the matrix against the runs in the published file.
     * @param {Result} result - The published file.
     * @param {string} set - Project id.
     * @param {string[]} [tools] - Tool ids that should be shown.
     */
    async verifyMatrix(result, set, tools = result.meta.tools.map((tool) => tool.id)) {
        const rows = result.scenarios.map((scenario) =>
            tools.map((tool) => {
                const found = result.installs.find(
                    (entry) => entry.set === set && entry.tool === tool && entry.scenario === scenario.id,
                );
                return formatMs(median(/** @type {{samplesMs: number[]}} */ (found).samplesMs));
            }),
        );
        await expect(this.matrix.locator('tbody small')).toHaveText(rows.flat());
    }

    /**
     * How far the page can be scrolled sideways.
     * @returns {Promise<number>} Pixels.
     */
    sidewaysScroll() {
        return this.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    }
}
