import { expect, test } from '@playwright/test';

import { ComparisonPage } from './comparisonPage.js';

test('follows the device until a theme is picked, and keeps the pick', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open({ colorScheme: 'light' });
    await comparison.checkTheme({ theme: 'light', picked: null, storedTheme: null });
    await page.emulateMedia({ colorScheme: 'dark' });
    await comparison.checkTheme({ theme: 'dark', picked: null, storedTheme: null });

    await comparison.configureTheme({ theme: 'light' });
    await comparison.checkTheme({ theme: 'light', picked: 'light', storedTheme: 'light' });

    await page.reload();
    await comparison.checkTheme({ theme: 'light', picked: 'light', storedTheme: 'light' });
});

test('switches back and forth with the keyboard and remembers the last pick', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open({ colorScheme: 'light' });

    await comparison.configureTheme({ theme: 'dark', via: 'Enter' });
    await comparison.checkTheme({ theme: 'dark', picked: 'dark', storedTheme: 'dark' });
    await comparison.configureTheme({ theme: 'light', via: 'Space' });
    await comparison.checkTheme({ theme: 'light', picked: 'light', storedTheme: 'light' });

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await comparison.checkTheme({ theme: 'light', picked: 'light', storedTheme: 'light' });
});

test('switches the theme even when nothing can be saved', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    await comparison.open({ colorScheme: 'light', isStorageBlocked: true });

    await comparison.configureTheme({ theme: 'dark' });
    await comparison.checkTheme({ theme: 'dark', picked: 'dark' });
    await comparison.configureTheme({ theme: 'light' });
    await comparison.checkTheme({ theme: 'light', picked: 'light' });
});

for (const isStorageBlocked of [false, true]) {
    test(`loads without an error, storage ${isStorageBlocked ? 'blocked' : 'allowed'}`, async ({ page }) => {
        const comparison = new ComparisonPage(page);

        await comparison.checkCleanLoad({ isStorageBlocked });
    });
}

test('sets a picked theme before anything is drawn', async ({ page }) => {
    // Without the app's own script, only what runs in the head can set the theme.
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.addInitScript(() => window.localStorage.setItem('theme', 'dark'));

    await page.goto('./');

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
