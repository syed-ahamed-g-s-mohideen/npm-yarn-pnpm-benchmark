import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { ComparisonPage } from './comparisonPage.js';
import { published } from './utils/results.js';

/**
 * Scans the open page against WCAG 2.0, 2.1 and 2.2 A and AA.
 * @param {import('@playwright/test').Page} page - The browser tab.
 * @returns {Promise<{id: string, at: string[]}[]>} Each broken rule and where it breaks.
 */
async function violationsOn(page) {
    const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
    return violations.map(({ id, nodes }) => ({
        id,
        at: nodes.map((node) => `${node.target} ${node.failureSummary}`),
    }));
}

/**
 * @type {Array<'light' | 'dark'>}
 */
const SCHEMES = ['light', 'dark'];

for (const colorScheme of SCHEMES) {
    test(`has no WCAG A or AA violation in the ${colorScheme} theme`, async ({ page }) => {
        const comparison = new ComparisonPage(page);
        await comparison.open({ colorScheme, reducedMotion: 'reduce' });
        await comparison.configureDetails({ numbers: true, method: true });

        expect(await violationsOn(page)).toEqual([]);
    });

    test(`has no violation with one tool and one scenario in the ${colorScheme} theme`, async ({ page }) => {
        const comparison = new ComparisonPage(page);
        const { windows } = published;
        await comparison.open({ colorScheme, reducedMotion: 'reduce' });
        const view = { scenario: windows.scenarios[1].label, tools: [windows.meta.tools[0].label] };
        await comparison.configureFilters({ runner: 'Windows', ...view });
        await comparison.configureNumbers({ sortBy: 'Median' });

        expect(await violationsOn(page)).toEqual([]);
    });
}

for (const width of [320, 768, 1280]) {
    test(`does not scroll sideways at ${width} pixels`, async ({ page }) => {
        const comparison = new ComparisonPage(page);
        await comparison.open({ viewport: { width, height: 800 } });
        await comparison.configureDetails({ numbers: true, method: true });
        await comparison.checkPage({ hasSidewaysScroll: false });

        await comparison.configureFilters({ runner: 'Windows' });

        await comparison.checkPage({ hasSidewaysScroll: false });
    });
}
