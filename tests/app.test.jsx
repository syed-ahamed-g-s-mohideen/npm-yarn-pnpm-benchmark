// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import App from '../app/src/App.jsx';
import { loadResults } from '../app/src/data/loadResults.js';
import { summarize } from '../bench/lib/stats.js';
import { fakeResult } from './results.fixture.js';

afterEach(cleanup);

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

    it('narrows the views to the chosen scenario', () => {
        render(<App results={[fakeResult()]} />);
        fireEvent.change(screen.getByRole('combobox', { name: 'Scenario' }), { target: { value: 'cold' } });
        expect(installCharts()).toEqual(['Install time: First scenario']);
        const summary = screen.getByRole('region', { name: 'Summary' });
        expect(within(summary).getByText('3.0x slower')).toBeTruthy();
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

    it('switches between runners', () => {
        render(<App results={[fakeResult(), fakeResult('win32')]} />);
        fireEvent.click(screen.getByRole('radio', { name: 'Windows' }));
        expect(screen.getByText(/GitHub Actions Windows runner/)).toBeTruthy();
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
