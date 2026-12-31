// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import App from '../app/src/App.jsx';
import { loadResults } from '../app/src/data/loadResults.js';
import { summarize } from '../bench/lib/stats.js';
import { fakeResult } from './results.fixture.js';

afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.theme;
    window.localStorage?.clear();
    vi.restoreAllMocks();
});

/**
 * The lists of bars in the install time section.
 * @returns {(string | null)[]} Accessible name of each.
 */
function installCharts() {
    return screen.queryAllByRole('list', { name: /^Install time:/ }).map((list) => list.getAttribute('aria-label'));
}

describe('App', () => {
    it('shows a chart per scenario and says who leads', () => {
        render(<App results={[fakeResult()]} />);
        expect(installCharts()).toEqual(['Install time: First scenario', 'Install time: Second scenario']);
        expect(screen.getByText(/pnpm is clearly fastest in 2 of 2 scenarios/)).toBeTruthy();
    });

    it('narrows the views to the chosen scenario and project', () => {
        render(<App results={[fakeResult()]} />);
        const summary = screen.getByRole('region', { name: 'Summary' });
        expect(within(summary).getByText('5.00 s')).toBeTruthy();
        expect(within(summary).getByText('2.00 s')).toBeTruthy();
        expect(within(summary).getByText('2.5x slower')).toBeTruthy();

        fireEvent.change(screen.getByRole('combobox', { name: 'Scenario' }), { target: { value: 'cold' } });
        expect(installCharts()).toEqual(['Install time: First scenario']);
        expect(within(summary).getByText('4.00 s')).toBeTruthy();
        expect(within(summary).getByText('1.00 s')).toBeTruthy();
        expect(within(summary).getByText('4.0x slower')).toBeTruthy();

        fireEvent.click(screen.getByRole('radio', { name: 'Large set' }));
        expect(within(summary).getByText('8.00 s')).toBeTruthy();
        expect(within(summary).getByText('2.50 s')).toBeTruthy();
        expect(within(summary).getByText('3.2x slower')).toBeTruthy();
    });

    it('hides a tool that is switched off and will not switch off the last one', () => {
        render(<App results={[fakeResult()]} />);
        fireEvent.click(screen.getByRole('button', { name: 'npm' }));
        const matrix = screen.getByRole('region', { name: 'Comparison matrix' });
        expect(within(matrix).queryByRole('columnheader', { name: 'npm' })).toBeNull();
        expect(screen.getByRole('button', { name: 'pnpm' }).hasAttribute('disabled')).toBe(true);
    });

    it('shows no fastest or smallest label when only one tool is shown', () => {
        render(<App results={[fakeResult()]} />);
        fireEvent.click(screen.getByRole('button', { name: 'pnpm' }));
        expect(screen.queryAllByText(/^(fastest|smallest)$/)).toEqual([]);
        expect(within(screen.getByRole('region', { name: 'Summary' })).queryByText(/fastest/i)).toBeNull();
    });

    it('names each tool in every chart', () => {
        render(<App results={[fakeResult()]} />);
        for (const list of screen.getAllByRole('list', { name: /^(Install time|By project|Fetch|Disk use):/ })) {
            expect(within(list).getByText('pnpm')).toBeTruthy();
        }
    });

    it('switches between runners and updates displayed numbers', () => {
        render(<App results={[fakeResult(), fakeResult('win32')]} />);
        const summary = screen.getByRole('region', { name: 'Summary' });
        expect(within(summary).getByText('5.00 s')).toBeTruthy();

        fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
        expect(screen.getByText(/GitHub Actions Windows runner/)).toBeTruthy();
        expect(within(summary).getByText('50.0 s')).toBeTruthy();
        expect(within(summary).getByText('20.0 s')).toBeTruthy();
        const chart = screen.getByRole('list', { name: 'Install time: First scenario' });
        expect(within(chart).getByText('40.0 s')).toBeTruthy();
        expect(within(chart).getByText('10.0 s')).toBeTruthy();
    });

    it('switches fetch cache state', () => {
        render(<App results={[fakeResult()]} />);
        const fetchList = screen.getByRole('list', { name: 'Fetch: left' });
        expect(within(fetchList).getByText('1.20 s')).toBeTruthy();
        expect(within(fetchList).getByText('400 ms')).toBeTruthy();

        fireEvent.click(screen.getByRole('radio', { name: 'Filled cache' }));
        expect(within(fetchList).getByText('600 ms')).toBeTruthy();
        expect(within(fetchList).getByText('150 ms')).toBeTruthy();
    });

    it('sorts the numbers table, toggles every project, and exports CSV', async () => {
        /**
         * Every file the page asked to save.
         * @type {Blob[]}
         */
        const exported = [];
        const createObjectURL = vi.fn((blob) => {
            exported.push(blob);
            return 'blob:test';
        });
        const revokeObjectURL = vi.fn();
        Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
        Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });
        const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        render(<App results={[fakeResult()]} />);
        fireEvent.click(screen.getByText('All numbers'));
        const region = screen.getByRole('region', { name: 'All timing numbers' });
        /**
         * The rows of the table below its headings, as they are now.
         * @returns {HTMLElement[]} One element a row.
         */
        const dataRows = () => within(region).getAllByRole('row').slice(1);
        expect(dataRows()).toHaveLength(8);

        const medianHeader = within(region).getByRole('button', { name: 'Median' });
        fireEvent.click(medianHeader);
        expect(dataRows().map((row) => within(row).getAllByRole('cell')[4].textContent)).toEqual([
            '150 ms',
            '400 ms',
            '600 ms',
            '1.00 s',
            '1.20 s',
            '2.00 s',
            '4.00 s',
            '5.00 s',
        ]);

        fireEvent.click(medianHeader);
        expect(dataRows().map((row) => within(row).getAllByRole('cell')[4].textContent)).toEqual([
            '5.00 s',
            '4.00 s',
            '2.00 s',
            '1.20 s',
            '1.00 s',
            '600 ms',
            '400 ms',
            '150 ms',
        ]);

        fireEvent.click(screen.getByRole('checkbox', { name: 'Every project' }));
        expect(dataRows()).toHaveLength(12);
        expect(within(region).getAllByText('Large set').length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
        expect(createObjectURL).toHaveBeenCalledTimes(1);
        expect(clickSpy).toHaveBeenCalledTimes(1);
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
        const csv = await exported.at(-1)?.text();
        expect(csv).toContain('"Type","Project","Scenario","Tool","Median","Fastest","Slowest","Std dev","Each run"');
        expect(csv).toContain('"Install","Large set","Second scenario","npm","9000"');
        expect(csv).toContain('"Install","Small set","First scenario","pnpm","1000"');
        expect(csv).toContain('"Fetch","left","Empty cache","npm","1200"');
        expect(csv).toContain('"Fetch","left","Filled cache","pnpm","150"');

        fireEvent.change(screen.getByRole('combobox', { name: 'Scenario' }), { target: { value: 'cold' } });
        expect(within(region).queryByText('Fetch')).toBeNull();
    });

    it('includes lodash with an empty cache in the CSV for committed results', async () => {
        /**
         * Every file the page asked to save.
         * @type {Blob[]}
         */
        const exported = [];
        Object.defineProperty(URL, 'createObjectURL', {
            value: vi.fn((blob) => {
                exported.push(blob);
                return 'blob:test';
            }),
            configurable: true,
        });
        Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        render(<App results={[loadResults()[0]]} />);
        fireEvent.click(screen.getByText('All numbers'));
        fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
        const csv = await exported.at(-1)?.text();
        expect(csv).toContain('"Fetch","lodash","Empty cache","npm"');
    });

    it('toggles between light and dark theme', () => {
        render(<App results={[fakeResult()]} />);
        fireEvent.click(screen.getByRole('button', { name: 'Use dark theme' }));
        expect(document.documentElement.dataset.theme).toBe('dark');
        expect(window.localStorage.getItem('theme')).toBe('dark');

        fireEvent.click(screen.getByRole('button', { name: 'Use light theme' }));
        expect(document.documentElement.dataset.theme).toBe('light');
        expect(window.localStorage.getItem('theme')).toBe('light');
    });

    it('still switches the theme when the browser will not save the choice', () => {
        const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('Site data is blocked', 'SecurityError');
        });
        render(<App results={[fakeResult()]} />);

        fireEvent.click(screen.getByRole('button', { name: 'Use dark theme' }));
        expect(document.documentElement.dataset.theme).toBe('dark');

        fireEvent.click(screen.getByRole('button', { name: 'Use light theme' }));
        expect(document.documentElement.dataset.theme).toBe('light');
        expect(screen.getByRole('button', { name: 'Use dark theme' })).toBeTruthy();
        expect(save).toHaveBeenCalledTimes(2);
    });

    it('warns about npm timings only when viewing Windows results', () => {
        render(<App results={[fakeResult(), fakeResult('win32')]} />);
        expect(screen.queryByText(/npm is unusually slow/i)).toBeNull();
        fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
        expect(screen.getByText(/npm is unusually slow/i)).toBeTruthy();
        fireEvent.click(screen.getByRole('radio', { name: 'Ubuntu' }));
        expect(screen.queryByText(/npm is unusually slow/i)).toBeNull();
    });

    it('says so when nothing has been published', () => {
        render(<App results={[]} />);
        expect(screen.getByText(/No published results yet/)).toBeTruthy();
    });

    it('renders every committed result file', () => {
        const results = loadResults();
        expect(results.map((result) => result.meta.platform)).toEqual(['linux', 'win32']);
        for (const result of results) {
            const label = result.meta.platform;
            const tools = result.meta.tools.map((tool) => tool.id);
            const expectedInstalls = result.sets.length * tools.length * result.scenarios.length;
            expect(result.installs, `${label} install count`).toHaveLength(expectedInstalls);
            for (const set of result.sets) {
                for (const tool of tools) {
                    for (const scenario of result.scenarios) {
                        const matches = result.installs.filter(
                            (entry) => entry.set === set.id && entry.tool === tool && entry.scenario === scenario.id,
                        );
                        expect(matches, `${label} install ${set.id}/${tool}/${scenario.id}`).toHaveLength(1);
                        expect(matches[0].samplesMs).toHaveLength(result.meta.runs);
                        expect(matches[0].stats).toEqual(summarize(matches[0].samplesMs));
                    }
                    const sizes = result.sizes.filter((entry) => entry.set === set.id && entry.tool === tool);
                    expect(sizes, `${label} size ${set.id}/${tool}`).toHaveLength(1);
                }
            }
            const expectedFetches = result.modules.length * tools.length * 2;
            expect(result.fetches, `${label} fetch count`).toHaveLength(expectedFetches);
            for (const module of result.modules) {
                for (const tool of tools) {
                    for (const state of ['cold', 'warm']) {
                        const matches = result.fetches.filter(
                            (entry) => entry.module === module.name && entry.tool === tool && entry.state === state,
                        );
                        expect(matches, `${label} fetch ${module.name}/${tool}/${state}`).toHaveLength(1);
                        expect(matches[0].samplesMs).toHaveLength(result.meta.runs);
                        expect(matches[0].stats).toEqual(summarize(matches[0].samplesMs));
                    }
                }
            }
            render(<App results={[result]} />);
            expect(installCharts()).toHaveLength(result.scenarios.length);
            cleanup();
        }
    });
});

describe('loadResults', () => {
    it('leaves out local runs and puts Linux first', () => {
        const local = fakeResult();
        local.meta.source = 'local';
        const published = loadResults({ a: local, b: fakeResult('win32'), c: fakeResult() });
        expect(published.map((result) => result.meta.platform)).toEqual(['linux', 'win32']);
    });
});

/**
 * Relative WCAG luminance of a 3- or 6-digit hex colour.
 * @param {string} hex - CSS hex colour such as "#f4f4f4".
 * @returns {number} Luminance between 0 and 1.
 */
function luminance(hex) {
    const raw = hex.slice(1);
    const full = raw.length === 3 ? [...raw].map((char) => char + char).join('') : raw;
    const channels = [0, 2, 4].map((index) => {
        const value = parseInt(full.slice(index, index + 2), 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * WCAG contrast ratio between two hex colours.
 * @param {string} a - First hex colour.
 * @param {string} b - Second hex colour.
 * @returns {number} Ratio from 1 to 21.
 */
function contrastRatio(a, b) {
    const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (lighter + 0.05) / (darker + 0.05);
}

describe('accessibility styles', () => {
    it('gives light-mode pnpm bars at least 3:1 contrast against the track and background', () => {
        const tokens = readFileSync(path.resolve(process.cwd(), 'app/src/styles/tokens.css'), 'utf8');
        /**
         * The light theme value of a colour token.
         * @param {string} token - Custom property name.
         * @returns {string} Its hex colour.
         */
        const lightOf = (token) => {
            const match = tokens.match(new RegExp(`${token}:\\s*light-dark\\((#[0-9a-fA-F]{3,6}),`));
            expect(match, token).not.toBeNull();
            return match?.[1] ?? '';
        };
        const pnpm = lightOf('--tool-pnpm');
        const wash = lightOf('--wash');
        const bg = lightOf('--bg');
        expect(contrastRatio(pnpm, wash)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(pnpm, bg)).toBeGreaterThanOrEqual(3);
    });

    it('keeps selected segmented options and bars visible in forced colors mode', () => {
        const segmented = readFileSync(
            path.resolve(process.cwd(), 'app/src/components/ui/SegmentedControl.module.css'),
            'utf8',
        );
        expect(segmented).toContain('@media (forced-colors: active)');
        expect(segmented).toMatch(/forced-colors:\s*active[\s\S]*outline:\s*2px solid highlight/);
        expect(segmented).toMatch(/forced-colors:\s*active[\s\S]*forced-color-adjust:\s*none/);

        const bars = readFileSync(path.resolve(process.cwd(), 'app/src/components/ui/Bars.module.css'), 'utf8');
        expect(bars).toContain('@media (forced-colors: active)');
        expect(bars).toMatch(/forced-colors:\s*active[\s\S]*border:\s*1px solid canvastext/);
        expect(bars).toMatch(/forced-colors:\s*active[\s\S]*background:\s*highlight/);
        expect(bars).toMatch(/forced-colors:\s*active[\s\S]*forced-color-adjust:\s*none/);
    });
});
