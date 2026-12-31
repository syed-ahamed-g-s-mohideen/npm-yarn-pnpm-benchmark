import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { ComparisonPage } from './comparisonPage.js';

for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    test(`has no WCAG A or AA violation in the ${colorScheme} theme`, async ({ page }) => {
        const comparison = new ComparisonPage(page);
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await comparison.open();
        await comparison.openDetails('All numbers');
        await comparison.openDetails('How it was measured');
        await expect(comparison.numbers).toBeVisible();

        const { violations } = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
            .analyze();

        expect(
            violations.map(({ id, nodes }) => ({
                id,
                at: nodes.map((node) => `${node.target} ${node.failureSummary}`),
            })),
        ).toEqual([]);
    });
}

for (const width of [320, 768, 1280]) {
    test(`does not scroll sideways at ${width} pixels`, async ({ page }) => {
        const comparison = new ComparisonPage(page);
        await page.setViewportSize({ width, height: 800 });
        await comparison.open();
        await comparison.openDetails('All numbers');
        await comparison.openDetails('How it was measured');
        await expect(comparison.numbers).toBeVisible();

        expect(await comparison.sidewaysScroll()).toBeLessThanOrEqual(0);
    });
}
