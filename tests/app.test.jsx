// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../app/src/App.jsx';
import { loadResults } from '../app/src/data.js';
import { formatBytes, formatMs, formatRatio } from '../app/src/format.js';
import { countWins, toCsv } from '../app/src/select.js';
import { fakeResult } from './results.fixture.js';

afterEach(cleanup);

/**
 * The heading row labels of the install time chart.
 * @returns {string[]} Scenario names shown.
 */
function chartScenarios() {
    const chart = screen.getByRole('figure', { name: 'Install time by scenario' });
    return within(chart)
        .getAllByRole('heading')
        .map((heading) => heading.firstChild.textContent);
}

describe('App', () => {
    it('shows every scenario and how often each tool was fastest', () => {
        render(<App results={[fakeResult()]} />);
        expect(chartScenarios()).toEqual(['First scenario', 'Second scenario']);
        expect(screen.getByText('2 of 2')).toBeTruthy();
        expect(screen.getByText('0 of 2')).toBeTruthy();
    });

    it('names each tool in the charts built from a second lookup', () => {
        const { container } = render(<App results={[fakeResult()]} />);
        const disk = screen.getByRole('figure', { name: 'Disk space used' });
        const runs = screen.getByRole('figure', { name: 'Every run: First scenario' });
        expect(within(disk).getAllByText('pnpm', { selector: '.name' })).toHaveLength(3);
        expect(within(runs).getByText('pnpm', { selector: '.name' })).toBeTruthy();
        expect(container.querySelectorAll('[class$="undefined"]')).toHaveLength(0);
    });

    it('narrows the views to the chosen scenario', () => {
        render(<App results={[fakeResult()]} />);
        fireEvent.change(screen.getByLabelText('Scenario'), { target: { value: 'cold-lock' } });
        expect(chartScenarios()).toEqual(['Second scenario']);
        expect(screen.getByText('3.0x', { selector: '.note' })).toBeTruthy();
    });

    it('hides a tool that is switched off and keeps at least one', () => {
        render(<App results={[fakeResult()]} />);
        fireEvent.click(screen.getByRole('button', { name: 'npm' }));
        expect(screen.queryByRole('columnheader', { name: 'npm' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'pnpm' }));
        expect(screen.getByRole('columnheader', { name: 'pnpm' })).toBeTruthy();
    });

    it('switches between runners', () => {
        render(<App results={[fakeResult(), fakeResult('win32')]} />);
        fireEvent.change(screen.getByLabelText('Runner'), { target: { value: 'win32' } });
        expect(screen.getByLabelText('Runner').value).toBe('win32');
    });

    it('says so when nothing has been published', () => {
        render(<App results={[]} />);
        expect(screen.getByText(/No published results yet/)).toBeTruthy();
    });
});

describe('loadResults', () => {
    it('leaves out local runs', () => {
        const local = fakeResult();
        local.meta.source = 'local';
        const published = loadResults({ a: local, b: fakeResult('win32'), c: fakeResult() });
        expect(published.map((result) => result.meta.platform)).toEqual(['linux', 'win32']);
    });
});

describe('helpers', () => {
    it('formats durations, sizes and ratios', () => {
        expect([formatMs(840), formatMs(1234), formatMs(12345), formatMs(125000)]).toEqual([
            '840 ms',
            '1.23 s',
            '12.3 s',
            '2 min 05 s',
        ]);
        expect([formatBytes(512000), formatBytes(84200000)]).toEqual(['512 kB', '84.2 MB']);
        expect([formatRatio(1), formatRatio(2.44), formatRatio(14.6)]).toEqual(['fastest', '2.4x', '15x']);
    });

    it('gives a tie to both tools', () => {
        const result = fakeResult();
        result.installs.forEach((entry) => (entry.stats.median = 500));
        expect(countWins(result, 'small', ['npm', 'pnpm'])).toEqual({ npm: 2, pnpm: 2 });
    });

    it('quotes CSV cells', () => {
        expect(toCsv([['a "b"', 1]])).toBe('"a ""b""","1"');
    });
});
