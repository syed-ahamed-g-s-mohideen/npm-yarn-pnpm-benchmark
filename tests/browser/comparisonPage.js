import { readFile } from 'node:fs/promises';

import { expect } from '@playwright/test';

import { formatBytes, formatDate, formatMs } from '../../app/src/lib/format.js';
import { blockStorage, collectProblems } from './utils/browser.js';
import { toneOf } from './utils/colour.js';
import { parseCsv } from './utils/csv.js';
import { must, requireOneOf } from './utils/options.js';
import {
    CACHES,
    COLUMNS,
    expectedRows,
    fetchTimes,
    installTimes,
    MEASURES,
    resolve,
    rowText,
    RUNNERS,
    TIME_COLUMNS,
} from './utils/results.js';
import { expectVerdicts } from './utils/verdicts.js';

/**
 * @import { Locator, Page } from '@playwright/test'
 * @import { Result } from '../../app/src/types.js'
 * @import { Figure, View } from './utils/results.js'
 */

const THEMES = ['light', 'dark'];
const DIRECTIONS = ['ascending', 'descending'];
const FILTERS = ['Runner', 'Project', 'Cache state', 'Tools shown'];

/**
 * The comparison page.
 */
export class ComparisonPage {
    /**
     * Keeps the browser tab and finds the parts of the page.
     * @param {Page} page - The browser tab.
     */
    constructor(page) {
        this.page = page;
        this.summary = page.getByRole('region', { name: 'Summary' });
        this.matrix = page.getByRole('region', { name: 'Comparison matrix' });
        this.scenario = page.getByRole('combobox', { name: 'Scenario' });
        this.installCharts = page.getByRole('list', { name: /^Install time:/ });
        this.themeButton = page.getByRole('button', { name: /^Use (light|dark) theme$/ });
        this.numbers = page.getByRole('region', { name: 'All timing numbers' });
        this.numberRows = this.numbers.locator('tbody tr');
        this.everyProject = page.getByRole('checkbox', { name: 'Every project' });
        this.details = {
            numbers: page.locator('details').filter({ has: page.getByRole('heading', { name: 'All numbers' }) }),
            method: page.locator('details').filter({ has: page.getByRole('heading', { name: 'How it was measured' }) }),
        };
    }

    /**
     * Opens the page and waits for the numbers.
     * @param {object} [config] - How the visitor arrives.
     * @param {'light' | 'dark'} [config.colorScheme] - Theme of the device.
     * @param {'reduce' | 'no-preference'} [config.reducedMotion] - What the device asks about motion.
     * @param {{width: number, height: number}} [config.viewport] - Window size.
     * @param {boolean} [config.isStorageBlocked] - Site data throws.
     * @returns {Promise<void>} Settles once the summary is shown.
     * @example
     * await comparison.open({ colorScheme: 'dark', viewport: { width: 320, height: 800 } });
     */
    async open({ colorScheme, reducedMotion, viewport, isStorageBlocked = false } = {}) {
        requireOneOf('colorScheme', colorScheme, THEMES);
        await this.page.emulateMedia({ colorScheme, reducedMotion });
        if (viewport) {
            await this.page.setViewportSize(viewport);
        }
        if (isStorageBlocked) {
            await blockStorage(this.page);
        }
        await this.page.goto('./');
        await expect(this.summary).toBeVisible();
    }

    /**
     * Sets the filters by their labels.
     * @param {object} [config] - Choices to make.
     * @param {string} [config.runner] - "Ubuntu" or "Windows".
     * @param {string} [config.project] - Label of the project.
     * @param {string} [config.scenario] - Scenario label.
     * @param {string[]} [config.tools] - Tools to show, at least one.
     * @param {string} [config.cache] - Fetch cache.
     * @returns {Promise<void>} Settles when shown.
     * @throws {Error} On an unknown or empty choice.
     * @example
     * await comparison.configureFilters({ runner: 'Windows', tools: ['npm', 'pnpm'] });
     */
    async configureFilters({ runner, project, scenario, tools, cache } = {}) {
        if (runner !== undefined) {
            await this.#chooseSegment('Runner', runner);
        }
        if (project !== undefined) {
            await this.#chooseSegment('Project', project);
        }
        if (scenario !== undefined) {
            requireOneOf('scenario', scenario, await this.scenario.locator('option').allInnerTexts());
            await this.scenario.selectOption({ label: scenario });
        }
        if (tools !== undefined) {
            await this.#configureTools(tools);
        }
        if (cache !== undefined) {
            await this.#chooseSegment('Cache state', cache);
        }
        await this.checkFilters({ runner, project, scenario, tools, cache });
    }

    /**
     * Checks what the filters show as chosen.
     * @param {object} [expected] - Expected choices.
     * @param {string} [expected.runner] - "Ubuntu" or "Windows".
     * @param {string} [expected.project] - Label of the project.
     * @param {string} [expected.scenario] - Scenario label.
     * @param {string[]} [expected.tools] - Tools switched on.
     * @param {string} [expected.cache] - "Empty cache" or "Filled cache".
     * @returns {Promise<void>} Settles when the filters match.
     */
    async checkFilters({ runner, project, scenario, tools, cache } = {}) {
        for (const [group, name] of [
            ['Runner', runner],
            ['Project', project],
            ['Cache state', cache],
        ]) {
            if (group !== undefined && name !== undefined) {
                await expect(this.#choice(group, name)).toBeChecked();
            }
        }
        if (scenario !== undefined) {
            await expect(this.scenario.locator('option:checked')).toHaveText(scenario);
        }
        if (tools !== undefined) {
            const group = this.page.getByRole('group', { name: 'Tools shown' });
            await expect(group.locator('button[aria-pressed="true"]')).toHaveText(tools);
            if (tools.length === 1) {
                await expect(this.#choice('Tools shown', tools[0])).toBeDisabled();
            } else {
                await expect(group.locator('button:disabled')).toHaveCount(0);
            }
        }
    }

    /**
     * Works a filter from the keyboard.
     * @param {object} config - Where and what.
     * @param {'Runner' | 'Project' | 'Cache state' | 'Tools shown'} config.group - Name of the filter.
     * @param {string} config.choice - Choice to focus.
     * @param {string} config.key - Key to press.
     * @returns {Promise<void>} Settles when answered.
     * @throws {Error} When the filter is unknown.
     * @example
     * await comparison.pressFilter({ group: 'Project', choice: 'React app', key: 'ArrowRight' });
     */
    async pressFilter({ group, choice, key }) {
        requireOneOf('group', group, FILTERS);
        const control = this.#choice(group, choice);
        if (group !== 'Tools shown') {
            await control.focus();
            await this.page.keyboard.press(key);
            const chosen = this.page.getByRole('group', { name: group }).getByRole('radio', { checked: true });
            await expect(chosen).toBeFocused();
            return;
        }
        const wasPressed = await control.getAttribute('aria-pressed');
        await control.press(key);
        await expect(control).toHaveAttribute('aria-pressed', String(wasPressed !== 'true'));
    }

    /**
     * Checks the page around the numbers.
     * @param {object} [expected] - Expected state.
     * @param {Result} [expected.result] - Result file in view.
     * @param {boolean} [expected.hasSidewaysScroll] - Sideways scrolling.
     * @returns {Promise<void>} Settles when all of them match.
     * @example
     * await comparison.checkPage({ result: published.windows });
     */
    async checkPage({ result, hasSidewaysScroll } = {}) {
        if (result !== undefined) {
            await this.#checkHeader(result);
            await this.#checkLimits(result);
        }
        if (hasSidewaysScroll !== undefined) {
            /**
             * Asks the page whether it is wider than the window.
             * @returns {Promise<boolean>} Whether it is.
             */
            const overflow = () =>
                this.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth > 0);
            await expect.poll(overflow).toBe(hasSidewaysScroll);
        }
    }

    /**
     * Checks the headline figures against the published file.
     * @param {View} view - The filters in force.
     * @returns {Promise<void>} Settles when the summary matches.
     */
    async checkSummary(view) {
        const { result, set, headline, tools } = resolve(view);
        const figures = installTimes(result, set.id, headline.id, tools);
        const items = this.summary.locator('li');
        await expect(items.locator('span:first-child')).toHaveText(tools.map((tool) => tool.label));
        await expect(items.locator('strong')).toHaveText(figures.map((figure) => formatMs(figure.value)));
        await expect(this.summary).toContainText(`Median times for: ${headline.label.toLowerCase()}.`);

        const notes = await items.evaluateAll((entries) =>
            entries.map((entry) => entry.querySelector('strong + span')?.textContent ?? ''),
        );
        expectVerdicts(
            notes,
            figures.map((figure) => figure.value),
        );
        const leader = this.summary.locator('p').first();
        if (tools.length < 2) {
            await expect(leader).toHaveText('');
        } else {
            const total = result.scenarios.length;
            const clear = `clearly fastest in \\d+ of ${total} scenarios`;
            const unclear = `^No tool is clearly fastest in any of the ${total}`;
            await expect(leader).toHaveText(new RegExp(`(${clear}|${unclear})`));
        }
    }

    /**
     * Checks the matrix against the file.
     * @param {View} view - The filters in force.
     * @returns {Promise<void>} Settles when the matrix matches.
     */
    async checkMatrix(view) {
        const { result, set, scenarios, isNarrowed, tools } = resolve(view);
        const labels = tools.map((tool) => tool.label);
        await expect(this.matrix.locator('thead th')).toHaveText(['Scenario', ...labels]);
        await expect(this.matrix.locator('tbody th')).toHaveText(result.scenarios.map((entry) => entry.label));
        const rows = result.scenarios.map((entry) => installTimes(result, set.id, entry.id, tools));
        await expect(this.matrix.locator('tbody small')).toHaveText(
            rows.flat().map((figure) => formatMs(figure.value)),
        );
        await expect(this.matrix.locator('tbody tr[data-selected] th')).toHaveText(
            isNarrowed ? [scenarios[0].label] : [],
        );
        const notes = await this.matrix
            .locator('tbody td')
            .evaluateAll((cells) => cells.map((cell) => cell.querySelector('span')?.textContent ?? ''));
        rows.forEach((row, index) =>
            expectVerdicts(
                notes.slice(index * tools.length, (index + 1) * tools.length),
                row.map((figure) => figure.value),
            ),
        );
    }

    /**
     * Checks the install charts.
     * @param {View} view - The filters in force.
     * @returns {Promise<void>} Settles when the charts match.
     */
    async #checkInstallCharts(view) {
        const { result, set, scenarios, tools } = resolve(view);
        await expect(this.installCharts).toHaveCount(scenarios.length);
        for (const scenario of scenarios) {
            const chart = this.page.getByRole('list', { name: `Install time: ${scenario.label}`, exact: true });
            await this.#checkTimeChart(chart, installTimes(result, set.id, scenario.id, tools));
            const runs = tools.length * result.meta.runs * (result.meta.machines?.length ?? 1);
            await expect(chart.locator('[aria-hidden="true"] > span:not(:first-child)')).toHaveCount(runs);
        }
    }

    /**
     * Checks the charts that set the three projects side by side.
     * @param {View} view - Filters in force.
     * @returns {Promise<void>} Settles when the charts match.
     */
    async #checkProjectCharts(view) {
        const { result, headline, tools } = resolve(view);
        await expect(this.page.getByText(`${headline.label}, all three projects on one scale.`)).toBeVisible();
        for (const set of result.sets) {
            const chart = this.page.getByRole('list', { name: `By project: ${set.label}`, exact: true });
            await this.#checkTimeChart(chart, installTimes(result, set.id, headline.id, tools));
        }
    }

    /**
     * Checks one chart of fetch times for each package.
     * @param {View & {cache?: string}} expected - Filters and cache.
     * @returns {Promise<void>} Settles when the charts match.
     */
    async checkFetches({ cache = 'Empty cache', ...view }) {
        requireOneOf('cache', cache, Object.keys(CACHES));
        const { result, tools } = resolve(view);
        await this.checkFilters({ cache });
        for (const { name } of result.modules) {
            const chart = this.page.getByRole('list', { name: `Fetch: ${name}`, exact: true });
            await this.#checkTimeChart(chart, fetchTimes(result, name, cache, tools));
        }
    }

    /**
     * Checks the disk use charts.
     * @param {View} view - The filters in force.
     * @returns {Promise<void>} Settles when the charts match.
     */
    async #checkDiskUse(view) {
        const { result, set, tools } = resolve(view);
        const sizes = tools.map((tool) =>
            must(
                result.sizes.find((entry) => entry.set === set.id && entry.tool === tool.id),
                `size of ${tool.label}`,
            ),
        );
        for (const [key, title] of MEASURES) {
            const rows = this.page.getByRole('list', { name: `Disk use: ${title}`, exact: true }).locator('li');
            await expect(rows.locator('> span:first-child')).toHaveText(tools.map((tool) => tool.label));
            await expect(rows.locator('> span:nth-child(3)')).toHaveText(sizes.map((size) => formatBytes(size[key])));
            const notes = await rows.locator('> span:nth-child(4)').allTextContents();
            expectVerdicts(
                notes,
                sizes.map((size) => size[key]),
                { best: 'smallest', worse: 'larger' },
            );
        }
    }

    /**
     * Checks every filtered view.
     * @param {View} view - The filters in force.
     * @returns {Promise<void>} Settles when all of them match.
     */
    async checkViews(view) {
        await this.checkSummary(view);
        await this.#checkInstallCharts(view);
        await this.checkMatrix(view);
        await this.#checkProjectCharts(view);
        await this.checkFetches(view);
        await this.#checkDiskUse(view);
    }

    /**
     * Opens or closes the closing blocks.
     * @param {object} [config] - Blocks to set.
     * @param {boolean} [config.numbers] - "All numbers".
     * @param {boolean} [config.method] - "How it was measured".
     * @returns {Promise<void>} Settles once each is as asked.
     * @example
     * await comparison.configureDetails({ numbers: true, method: false });
     */
    async configureDetails({ numbers, method } = {}) {
        await this.#setOpen(this.details.numbers, numbers);
        await this.#setOpen(this.details.method, method);
        await this.checkDetails({ numbers, method });
    }

    /**
     * Checks which of the blocks at the end are open.
     * @param {object} [expected] - Expected state.
     * @param {boolean} [expected.numbers] - "All numbers" is open.
     * @param {boolean} [expected.method] - "How it was measured" is open.
     * @returns {Promise<void>} Settles when both match.
     */
    async checkDetails({ numbers, method } = {}) {
        if (numbers !== undefined) {
            await expect(this.numbers).toBeVisible({ visible: numbers });
        }
        if (method !== undefined) {
            await expect(this.details.method.getByRole('heading', { name: 'Commands' })).toBeVisible({
                visible: method,
            });
        }
    }

    /**
     * Opens and arranges the table of all numbers.
     * @param {object} [config] - What to show.
     * @param {boolean} [config.everyProject] - List every project.
     * @param {string} [config.sortBy] - Heading of the column to sort by.
     * @param {'ascending' | 'descending'} [config.direction] - Order of that column.
     * @returns {Promise<void>} Settles when arranged.
     * @throws {Error} On an unknown column or order.
     * @example
     * await comparison.configureNumbers({ everyProject: true, sortBy: 'Median', direction: 'descending' });
     */
    async configureNumbers({ everyProject, sortBy, direction = 'ascending' } = {}) {
        requireOneOf('sortBy', sortBy, COLUMNS);
        requireOneOf('direction', direction, DIRECTIONS);
        await this.configureDetails({ numbers: true });
        if (everyProject !== undefined) {
            await this.everyProject.setChecked(everyProject);
        }
        if (sortBy !== undefined) {
            const heading = this.#columnHeading(sortBy);
            // Presses start upwards, then alternate.
            for (let presses = 0; presses < 2; presses += 1) {
                if ((await heading.getAttribute('aria-sort')) === direction) {
                    break;
                }
                await heading.getByRole('button').click();
            }
            await expect(heading).toHaveAttribute('aria-sort', direction);
        }
    }

    /**
     * Checks the table rows.
     * @param {View & {everyProject?: boolean, sortBy?: string, direction?: 'ascending' | 'descending'}} expected -
     * Filters and sorting.
     * @returns {Promise<void>} Settles when the table matches.
     */
    async checkNumbers({ everyProject = false, sortBy, direction = 'ascending', ...view }) {
        requireOneOf('sortBy', sortBy, COLUMNS);
        requireOneOf('direction', direction, DIRECTIONS);
        const rows = expectedRows(resolve(view), everyProject);
        await expect(this.everyProject).toBeChecked({ checked: everyProject });
        await expect(this.numberRows).toHaveCount(rows.length);
        await expect(this.numbers.locator('thead th')).toHaveText([...COLUMNS, 'Each run']);
        const sorted = this.numbers.locator('thead th[aria-sort]');
        if (sortBy === undefined) {
            await expect(sorted).toHaveCount(0);
            const shown = await this.numberRows.evaluateAll((list) =>
                list.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent).join('|')),
            );
            expect(shown).toEqual(rows.map(rowText));
            return;
        }
        await expect(sorted).toHaveText([sortBy]);
        await expect(sorted).toHaveAttribute('aria-sort', direction);
        const key = TIME_COLUMNS[sortBy];
        const sign = direction === 'ascending' ? 1 : -1;
        const wanted = rows
            .map((row) => (key ? row.times[key] : row.text[COLUMNS.indexOf(sortBy)]))
            .sort((a, b) => sign * (typeof a === 'number' ? a - Number(b) : a.localeCompare(String(b))))
            .map((value) => (typeof value === 'number' ? formatMs(value) : value));
        const column = this.numberRows.locator(`td:nth-child(${COLUMNS.indexOf(sortBy) + 1})`);
        await expect(column).toHaveText(wanted);
    }

    /**
     * Checks the CSV download of an unsorted table.
     * @param {View & {everyProject?: boolean}} expected - Filters and projects.
     * @returns {Promise<{name: string, rows: string[][]}>} Name and cells.
     */
    async checkDownload({ everyProject = false, ...view }) {
        const saving = this.page.waitForEvent('download');
        await this.page.getByRole('button', { name: 'Download CSV' }).click();
        const file = await saving;
        const saved = { name: file.suggestedFilename(), rows: parseCsv(await readFile(await file.path(), 'utf8')) };

        const shown = resolve(view);
        expect(saved.name).toBe(`timings-${RUNNERS[shown.result.meta.platform].toLowerCase()}.csv`);
        const [headings, ...lines] = saved.rows;
        expect(headings).toEqual([...COLUMNS, 'Each run']);
        const wanted = expectedRows(shown, everyProject).map((row) => [
            ...row.text.slice(0, 4),
            ...Object.values(row.times).map(String),
            row.samples.join(' '),
        ]);
        expect(lines).toEqual(wanted);
        return saved;
    }

    /**
     * Checks the measurement notes.
     * @param {object} expected - What should be true.
     * @param {Result} expected.result - The published file in view.
     * @returns {Promise<void>} Settles when the notes match.
     */
    async checkMethod({ result }) {
        const { meta } = result;
        const notes = this.details.method;
        const facts = notes.locator('dl dd');
        await expect(facts.nth(0)).toHaveText(formatDate(meta.generatedAt));
        await expect(facts.nth(1)).toHaveText(meta.os);
        await expect(facts.nth(3)).toHaveText(String(meta.machines?.length ?? 1));
        await expect(facts.nth(6)).toHaveText(meta.node);
        await expect(facts.nth(7)).toHaveText(meta.registry);
        await expect(facts.nth(8)).toHaveText(String(meta.runs));
        await expect(facts.nth(9)).toHaveText(String(result.retries.length));
        await expect(notes.getByRole('link', { name: 'The workflow run behind these numbers' })).toHaveAttribute(
            'href',
            must(meta.runUrl, 'run address'),
        );
        for (const tool of meta.tools) {
            await expect(notes.getByText(`${tool.label} ${tool.version}: ${tool.linker}`)).toBeVisible();
        }
        const commands = result.scenarios.flatMap((scenario) => {
            /**
             * The command of each tool, by tool id.
             * @type {Record<string, string>}
             */
            const byTool = scenario.commands;
            return meta.tools.map((tool) => byTool[tool.id]);
        });
        await expect(notes.locator('li code')).toHaveText(commands);
        await expect(notes.locator('p code')).toHaveText(
            result.sets.flatMap((set) =>
                Object.entries(set.dependencies).map(([name, version]) => `${name}@${version}`),
            ),
        );
    }

    /**
     * Picks a theme with the header switch.
     * @param {object} [config] - What the page should wear.
     * @param {'light' | 'dark'} [config.theme] - Left out changes nothing.
     * @param {'mouse' | 'Enter' | 'Space'} [config.via] - How the switch is pressed.
     * @returns {Promise<void>} Settles once the theme is on.
     * @example
     * await comparison.configureTheme({ theme: 'dark', via: 'Space' });
     */
    async configureTheme({ theme, via = 'mouse' } = {}) {
        requireOneOf('theme', theme, THEMES);
        requireOneOf('via', via, ['mouse', 'Enter', 'Space']);
        if (theme === undefined) {
            return;
        }
        if ((await this.themeButton.getAttribute('aria-label')) === `Use ${theme} theme`) {
            if (via === 'mouse') {
                await this.themeButton.click();
            } else {
                await this.themeButton.press(via);
            }
        }
        await this.checkTheme({ theme });
    }

    /**
     * Checks the theme shown and saved.
     * @param {object} [expected] - Expected state.
     * @param {'light' | 'dark'} [expected.theme] - Theme shown.
     * @param {'light' | 'dark' | null} [expected.picked] - Theme set by choice, or null.
     * @param {'light' | 'dark' | null} [expected.storedTheme] - Saved theme, or null.
     * @returns {Promise<void>} Settles when all of them match.
     */
    async checkTheme({ theme, picked, storedTheme } = {}) {
        if (theme !== undefined) {
            const other = theme === 'dark' ? 'light' : 'dark';
            await expect(this.themeButton).toHaveAccessibleName(`Use ${other} theme`);
            await expect.poll(async () => toneOf(await this.#backgroundColour())).toBe(theme);
        }
        switch (picked) {
            case undefined:
                break;
            case null:
                await expect(this.page.locator('html')).not.toHaveAttribute('data-theme');
                break;
            default:
                await expect(this.page.locator('html')).toHaveAttribute('data-theme', picked);
        }
        if (storedTheme !== undefined) {
            await expect.poll(() => this.page.evaluate(() => window.localStorage.getItem('theme'))).toBe(storedTheme);
        }
    }

    /**
     * Opens the page and checks that nothing fails while it loads.
     * @param {object} [config] - The same settings as `open`.
     * @param {boolean} [config.isStorageBlocked] - Site data throws.
     * @returns {Promise<void>} Settles with nothing gone wrong.
     */
    async checkCleanLoad(config) {
        const problems = collectProblems(this.page);
        await this.open(config);
        expect(problems).toEqual([]);
    }

    /**
     * One choice of a filter.
     * @param {string} group - Name of the filter.
     * @param {string} name - Label of the choice.
     * @returns {Locator} The control.
     */
    #choice(group, name) {
        const role = group === 'Tools shown' ? 'button' : 'radio';
        return this.page.getByRole('group', { name: group }).getByRole(role, { name, exact: true });
    }

    /**
     * Clicks a choice's label.
     * @param {string} group - Name of the filter.
     * @param {string} name - Label of the choice.
     * @returns {Promise<void>} Settles once it is chosen.
     * @throws {Error} When the filter does not offer it.
     */
    async #chooseSegment(group, name) {
        const choices = this.page.getByRole('group', { name: group }).locator('label');
        await expect(choices.first()).toBeVisible();
        requireOneOf(group, name, await choices.allInnerTexts());
        await this.page.getByRole('group', { name: group }).getByText(name, { exact: true }).click();
        await expect(this.#choice(group, name)).toBeChecked();
    }

    /**
     * Leaves only these tools on.
     * @param {string[]} wanted - Labels of the tools.
     * @returns {Promise<void>} Settles when pressed.
     * @throws {Error} On an empty or unknown label.
     */
    async #configureTools(wanted) {
        const buttons = this.page.getByRole('group', { name: 'Tools shown' }).getByRole('button');
        await expect(buttons.first()).toBeVisible();
        const labels = (await buttons.allInnerTexts()).map((label) => label.trim());
        if (!wanted.length) {
            throw new Error('At least one tool must be shown.');
        }
        for (const label of wanted) {
            requireOneOf('tools', label, labels);
        }
        for (const isWanted of [true, false]) {
            for (const label of labels.filter((entry) => wanted.includes(entry) === isWanted)) {
                const button = this.#choice('Tools shown', label);
                if ((await button.getAttribute('aria-pressed')) !== String(isWanted)) {
                    await button.click();
                }
            }
        }
    }

    /**
     * Opens or closes one block.
     * @param {Locator} block - The block.
     * @param {boolean} [isOpen] - Left out changes nothing.
     * @returns {Promise<void>} Settles once clicked.
     */
    async #setOpen(block, isOpen) {
        if (isOpen !== undefined && (await block.evaluate((element) => element.hasAttribute('open'))) !== isOpen) {
            await block.locator('summary').click();
        }
    }

    /**
     * Checks the title block.
     * @param {Result} result - The published file in view.
     * @returns {Promise<void>} Settles when the header matches.
     */
    async #checkHeader(result) {
        const runner = RUNNERS[result.meta.platform];
        await expect(this.page.locator('header p')).toHaveText(
            `Install and fetch times from a GitHub Actions ${runner} runner on ${formatDate(result.meta.generatedAt)}.`,
        );
        await expect(this.page.getByRole('link', { name: 'Source' })).toHaveAttribute(
            'href',
            must(result.meta.runUrl, 'run address').split('/actions/')[0],
        );
    }

    /**
     * Checks the runner's caveats.
     * @param {Result} result - The published file in view.
     * @returns {Promise<void>} Settles when the list matches.
     */
    async #checkLimits(result) {
        const limits = this.page.getByRole('region', { name: 'What these numbers cannot tell you' });
        const machines = result.meta.machines?.length ?? 1;
        await expect(limits).toContainText(`Measured on ${machines} runner machine${machines === 1 ? '' : 's'}.`);
        const note = limits.getByRole('link', { name: 'see how that was found' });
        if (result.meta.platform === 'win32') {
            await expect(note).toHaveAttribute('href', /\/blob\/main\/docs\/npm-on-windows\.md$/);
        } else {
            await expect(note).toHaveCount(0);
        }
    }

    /**
     * Checks one chart of times.
     * @param {Locator} chart - The list.
     * @param {Figure[]} figures - What it should show, in order.
     * @returns {Promise<void>} Settles when the chart matches.
     */
    async #checkTimeChart(chart, figures) {
        const rows = chart.locator('li');
        await expect(rows.locator('> span:first-child')).toHaveText(figures.map((figure) => figure.label));
        await expect(rows.locator('> span:nth-child(3)')).toHaveText(figures.map((figure) => formatMs(figure.value)));
        const notes = await rows.locator('> span:nth-child(4)').allTextContents();
        expectVerdicts(
            notes,
            figures.map((figure) => figure.value),
        );
    }

    /**
     * Table heading found by position, as sorting changes its name.
     * @param {string} name - Its text.
     * @returns {Locator} The header cell.
     */
    #columnHeading(name) {
        return this.numbers.locator('thead th').nth(COLUMNS.indexOf(name));
    }

    /**
     * Reads the colour the page is painted in.
     * @returns {Promise<number[]>} Background colour.
     * @throws {Error} When no canvas is available.
     */
    #backgroundColour() {
        return this.page.evaluate(() => {
            const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
            if (!canvas) {
                throw new Error('No canvas to read the colour with.');
            }
            // A painted pixel reads any colour syntax.
            canvas.fillStyle = getComputedStyle(document.body).backgroundColor;
            canvas.fillRect(0, 0, 1, 1);
            return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        });
    }
}
