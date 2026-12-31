import { defineConfig, devices } from '@playwright/test';

const CI = Boolean(process.env.CI);

export default defineConfig({
    testDir: 'tests/browser',
    fullyParallel: true,
    forbidOnly: CI,
    failOnFlakyTests: CI,
    retries: CI ? 1 : 0,
    reporter: CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
    use: { baseURL: 'http://localhost:4391', trace: 'retain-on-failure' },
    projects: [
        { name: 'chromium', use: devices['Desktop Chrome'] },
        { name: 'firefox', use: devices['Desktop Firefox'] },
        { name: 'webkit', use: devices['Desktop Safari'] },
        { name: 'phone', use: devices['Pixel 7'] },
    ],
    // The built page, as it is published.
    webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:4391', reuseExistingServer: !CI },
});
