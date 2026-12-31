import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import { ComparisonPage, published } from './comparisonPage.js';

const { linux, windows } = published;

test('shows the published numbers of the chosen runner', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    await comparison.verifyMatrix(linux, linux.sets[0].id);

    await comparison.choose('Runner', 'Windows');

    await comparison.verifyMatrix(windows, windows.sets[0].id);
    await expect(page.getByText(/^Install and fetch times from a GitHub Actions Windows runner/)).toBeVisible();
});

test('changes project with the arrow keys', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    const [first, second] = linux.sets;

    await comparison.choice('Project', first.label).focus();
    await page.keyboard.press('ArrowRight');

    await expect(comparison.choice('Project', second.label)).toBeChecked();
    await comparison.verifyMatrix(linux, second.id);
});

test('narrows the charts to one scenario', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    await expect(comparison.installCharts).toHaveCount(linux.scenarios.length);
    const { label } = linux.scenarios[3];

    await comparison.scenario.selectOption({ label });

    await expect(comparison.installCharts).toHaveCount(1);
    await expect(page.getByRole('list', { name: `Install time: ${label}` })).toBeVisible();
    await expect(comparison.summary).toContainText(`Median times for: ${label.toLowerCase()}.`);
});

test('leaves out a tool that is switched off, and keeps the last one', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    const [last, ...others] = linux.meta.tools;

    for (const { label } of others) {
        await comparison.toolButtons.filter({ hasText: label }).click();
    }

    await comparison.verifyMatrix(linux, linux.sets[0].id, [last.id]);
    await expect(comparison.toolButtons.filter({ hasText: last.label })).toBeDisabled();
});

test('saves the numbers in view as a CSV file', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open();
    await comparison.openDetails('All numbers');
    const here = linux.installs.filter((entry) => entry.set === linux.sets[0].id).length + linux.fetches.length;
    await expect(comparison.numberRows).toHaveCount(here);
    await page.getByRole('checkbox', { name: 'Every project' }).check();
    const every = linux.installs.length + linux.fetches.length;
    await expect(comparison.numberRows).toHaveCount(every);

    const saving = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download CSV' }).click();
    const file = await saving;

    expect(file.suggestedFilename()).toBe('timings-ubuntu.csv');
    const lines = (await readFile(await file.path(), 'utf8')).split('\n');
    expect(lines).toHaveLength(every + 1);
    expect(lines[1].endsWith(`"${linux.installs[0].samplesMs.join(' ')}"`)).toBe(true);
});
