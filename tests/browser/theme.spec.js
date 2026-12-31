import { expect, test } from '@playwright/test';

import { ComparisonPage } from './comparisonPage.js';

test('follows the device until a theme is picked, and keeps the pick', async ({ page }) => {
    const comparison = new ComparisonPage(page);
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.emulateMedia({ colorScheme: 'light' });
    await comparison.open();
    const light = await background();
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(comparison.themeButton).toHaveAccessibleName('Use light theme');
    await expect.poll(background).not.toBe(light);

    await comparison.themeButton.click();
    await expect.poll(background).toBe(light);

    await page.reload();
    await expect(comparison.themeButton).toHaveAccessibleName('Use dark theme');
    expect(await background()).toBe(light);
});

test('sets a picked theme before anything is drawn', async ({ page }) => {
    // Without the app's own script, only what runs in the head can set the theme.
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.addInitScript(() => window.localStorage.setItem('theme', 'dark'));

    await page.goto('./');

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
