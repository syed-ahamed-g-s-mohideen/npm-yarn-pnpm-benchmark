import { expect, test } from '@playwright/test';

import { ComparisonPage } from './comparisonPage.js';
import { published } from './utils/results.js';

const { linux, windows } = published;
const [first, second, third] = linux.sets.map((set) => set.label);
const toolLabels = linux.meta.tools.map((tool) => tool.label);
/**
 * Orders that sort a column, turn it round and turn it back.
 * @type {Array<'ascending' | 'descending'>}
 */
const THERE_AND_BACK = ['ascending', 'descending', 'ascending'];

test('shows the published numbers of the chosen runner', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    await comparison.checkFilters({
        runner: 'Ubuntu',
        project: first,
        scenario: 'All scenarios',
        tools: toolLabels,
    });
    await comparison.checkPage({ result: linux });
    await comparison.checkViews({ result: linux });
});

// Each runner has a test of its own, as checking every view takes a slow browser a while
test('shows the published numbers of the other runner once it is chosen', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();

    await comparison.configureFilters({ runner: 'Windows' });

    await comparison.checkPage({ result: windows });
    await comparison.checkViews({ result: windows });
});

for (const project of [second, third]) {
    test(`shows every view of the ${project} project`, async ({ page }) => {
        const comparison = new ComparisonPage(page);
        await comparison.open();

        await comparison.configureFilters({ project });

        await comparison.checkViews({ result: linux, project });
    });
}

test('changes project with the arrow keys', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();

    await comparison.pressFilter({ group: 'Project', choice: first, key: 'ArrowRight' });

    await comparison.checkFilters({ project: second });
    await comparison.checkViews({ result: linux, project: second });

    await comparison.pressFilter({ group: 'Project', choice: second, key: 'ArrowLeft' });

    await comparison.checkFilters({ project: first });
    await comparison.checkMatrix({ result: linux, project: first });
});

test('narrows the charts to one scenario', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    await expect(comparison.installCharts).toHaveCount(linux.scenarios.length);
    const scenario = linux.scenarios[3].label;

    await comparison.configureFilters({ scenario });

    await comparison.checkViews({ result: linux, scenario });
    await comparison.configureDetails({ numbers: true });
    await comparison.checkNumbers({ result: linux, scenario });

    await comparison.configureFilters({ scenario: 'All scenarios' });

    await comparison.checkSummary({ result: linux });
    await comparison.checkNumbers({ result: linux });
});

test('leaves out a tool that is switched off, and keeps the last one', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    const [last] = toolLabels;

    await comparison.configureFilters({ tools: [last] });

    await comparison.checkViews({ result: linux, tools: [last] });
});

test('switches tools back on and keeps the order of the file', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    const [one, , three, four] = toolLabels;

    await comparison.configureFilters({ tools: [four] });
    await comparison.configureFilters({ tools: [one, three, four] });

    await comparison.checkViews({ result: linux, tools: [one, three, four] });
});

test('switches a tool off and on with the keyboard', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    const others = toolLabels.slice(1);

    await comparison.pressFilter({ group: 'Tools shown', choice: toolLabels[0], key: 'Enter' });

    await comparison.checkFilters({ tools: others });
    await comparison.checkMatrix({ result: linux, tools: others });

    await comparison.pressFilter({ group: 'Tools shown', choice: toolLabels[0], key: 'Space' });

    await comparison.checkFilters({ tools: toolLabels });
    await comparison.checkMatrix({ result: linux });
});

test('keeps the choices when the runner changes', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    const choices = { project: third, scenario: linux.scenarios[0].label, tools: toolLabels.slice(0, 2) };
    await comparison.configureFilters(choices);

    await comparison.configureFilters({ runner: 'Windows' });

    await comparison.checkFilters(choices);
    await comparison.checkViews({ result: windows, ...choices });
});

test('shows the fetch times with a filled cache', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    await comparison.checkFetches({ result: linux, cache: 'Empty cache' });

    await comparison.configureFilters({ cache: 'Filled cache' });

    await comparison.checkFetches({ result: linux, cache: 'Filled cache' });

    await comparison.pressFilter({ group: 'Cache state', choice: 'Filled cache', key: 'ArrowLeft' });

    await comparison.checkFetches({ result: linux, cache: 'Empty cache' });
});

test('saves the numbers in view as a CSV file', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    await comparison.configureNumbers();
    const here = linux.installs.filter((entry) => entry.set === linux.sets[0].id).length + linux.fetches.length;
    await expect(comparison.numberRows).toHaveCount(here);
    await comparison.checkNumbers({ result: linux });
    await comparison.configureNumbers({ everyProject: true });
    const every = linux.installs.length + linux.fetches.length;
    await expect(comparison.numberRows).toHaveCount(every);
    await comparison.checkNumbers({ result: linux, everyProject: true });

    const saved = await comparison.checkDownload({ result: linux, everyProject: true });

    expect(saved.name).toBe('timings-ubuntu.csv');
    expect(saved.rows).toHaveLength(every + 1);
    expect(saved.rows[1].at(-1)).toBe(linux.installs[0].samplesMs.join(' '));
});

test('saves only the filtered numbers of the chosen runner', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    const view = { scenario: windows.scenarios[4].label, tools: toolLabels.slice(1, 3) };
    await comparison.configureFilters({ runner: 'Windows', ...view });
    await comparison.configureNumbers();

    const saved = await comparison.checkDownload({ result: windows, ...view });

    expect(saved.name).toBe('timings-windows.csv');
    expect(saved.rows).toHaveLength(view.tools.length + 1);
});

for (const sortBy of ['Type', 'Project', 'Scenario', 'Tool', 'Median', 'Fastest', 'Slowest', 'Std dev']) {
    test(`sorts the table by ${sortBy} both ways`, async ({ page }) => {
        const comparison = new ComparisonPage(page);
        await comparison.open();

        for (const direction of THERE_AND_BACK) {
            await comparison.configureNumbers({ everyProject: true, sortBy, direction });
            await comparison.checkNumbers({ result: linux, everyProject: true, sortBy, direction });
        }
    });
}

test('explains how the numbers were measured, and closes again', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    await comparison.checkDetails({ numbers: false, method: false });

    await comparison.configureDetails({ method: true });

    await comparison.checkDetails({ numbers: false });
    await comparison.checkMethod({ result: linux });

    await comparison.configureFilters({ runner: 'Windows' });

    await comparison.checkMethod({ result: windows });
    await comparison.configureDetails({ numbers: true, method: false });
});
