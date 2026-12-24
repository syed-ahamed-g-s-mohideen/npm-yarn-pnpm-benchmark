import { useEffect, useState } from 'react';
import BarGroups from './components/BarGroups.jsx';
import Controls from './components/Controls.jsx';
import FetchChart from './components/FetchChart.jsx';
import Heatmap from './components/Heatmap.jsx';
import ResultsTable from './components/ResultsTable.jsx';
import RunDots from './components/RunDots.jsx';
import Setup from './components/Setup.jsx';
import Summary from './components/Summary.jsx';
import { formatBytes, formatMs } from './format.js';
import { findInstall } from './select.js';

/**
 * A titled block of the page.
 * @param {object} props - Component props.
 * @param {string} props.title - Heading.
 * @param {string} [props.lead] - One sentence under the heading.
 * @param {import('react').ReactNode} props.children - Content.
 * @returns {import('react').ReactElement} The section.
 */
function Section({ title, lead, children }) {
    return (
        <section>
            <h2>{title}</h2>
            {lead && <p className="lead">{lead}</p>}
            {children}
        </section>
    );
}

/**
 * One bar per tool from an install measurement.
 * @param {object} tool - Tool shown by the bar.
 * @param {{stats: object}} entry - Measurement.
 * @returns {object} A BarGroups row.
 */
function installRow(tool, entry) {
    const { stats } = entry;
    return {
        tool,
        value: stats.median,
        min: stats.min,
        max: stats.max,
        details: [
            `median ${formatMs(stats.median)}`,
            `${formatMs(stats.min)} to ${formatMs(stats.max)} over ${stats.n} runs`,
        ],
    };
}

/**
 * Light or dark, following the system until the reader picks one.
 * @returns {import('react').ReactElement} The switch.
 */
function ThemeButton() {
    const [theme, setTheme] = useState(() => {
        const saved = window.localStorage?.getItem('theme');
        return saved ?? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    });
    useEffect(() => {
        document.documentElement.dataset.theme = theme;
    }, [theme]);
    const next = theme === 'dark' ? 'light' : 'dark';
    return (
        <button
            type="button"
            className="theme"
            onClick={() => {
                window.localStorage?.setItem('theme', next);
                setTheme(next);
            }}
        >
            {next === 'dark' ? 'Dark' : 'Light'} theme
        </button>
    );
}

/**
 * The comparison page.
 * @param {object} props - Component props.
 * @param {object[]} props.results - Result files, one per runner.
 * @returns {import('react').ReactElement} The page.
 */
export default function App({ results }) {
    const [filters, setFilters] = useState(() => ({
        platform: results[0]?.meta.platform,
        set: results[0]?.sets[0].id,
        scenario: 'all',
        tools: results[0]?.meta.tools.map((tool) => tool.id),
    }));
    const header = (
        <header>
            <div>
                <h1>npm, Yarn and pnpm compared</h1>
                <p className="lead">Install and fetch times measured on GitHub Actions runners.</p>
            </div>
            <ThemeButton />
        </header>
    );
    if (results.length === 0) {
        return (
            <main>
                {header}
                <p>No published results yet. Run the Benchmark workflow to create them.</p>
            </main>
        );
    }

    const result = results.find((entry) => entry.meta.platform === filters.platform);
    const tools = result.meta.tools.filter((tool) => filters.tools.includes(tool.id));
    const set = result.sets.some((entry) => entry.id === filters.set) ? filters.set : result.sets[0].id;
    const scenarios = result.scenarios.filter((entry) => filters.scenario === 'all' || entry.id === filters.scenario);
    const across = scenarios.length === 1 ? scenarios[0] : result.scenarios.find((entry) => entry.id === 'cold-lock');
    const sizes = tools.map((tool) => ({
        ...result.sizes.find((entry) => entry.set === set && entry.tool === tool.id),
        tool,
    }));

    return (
        <main>
            {header}
            <Controls
                results={results}
                filters={{ ...filters, set }}
                result={result}
                onChange={(change) => setFilters((current) => ({ ...current, ...change }))}
            />
            <Summary result={result} set={set} scenario={filters.scenario} tools={tools} />
            <Section title="Install time" lead="Median of the runs. The thin line spans the fastest to slowest run.">
                <BarGroups
                    name="Install time by scenario"
                    format={formatMs}
                    groups={scenarios.map((scenario) => ({
                        id: scenario.id,
                        label: scenario.label,
                        note: scenario.description,
                        rows: tools.map((tool) => installRow(tool, findInstall(result, set, tool.id, scenario.id))),
                    }))}
                />
            </Section>
            <Section title="Relative to the fastest" lead="Each row is compared with its own fastest median.">
                <Heatmap result={result} set={set} scenario={filters.scenario} tools={tools} />
            </Section>
            <Section title="Every run" lead="One dot per run, with a tick at the median.">
                <RunDots result={result} set={set} scenarios={scenarios} tools={tools} />
            </Section>
            <Section title={`Across dependency sets: ${across.label.toLowerCase()}`}>
                <BarGroups
                    name="Install time by dependency set"
                    format={formatMs}
                    groups={result.sets.map((entry) => ({
                        id: entry.id,
                        label: entry.label,
                        note: `${Object.keys(entry.dependencies).length} direct dependencies`,
                        rows: tools.map((tool) => installRow(tool, findInstall(result, entry.id, tool.id, across.id))),
                    }))}
                />
            </Section>
            <Section title="Fetching one package" lead="Adding a single package to an empty project.">
                <FetchChart result={result} tools={tools} />
            </Section>
            <Section
                title="Disk space"
                lead="After a first install. pnpm links files from its store, and Yarn PnP reads packages from its cache."
            >
                <BarGroups
                    name="Disk space used"
                    format={formatBytes}
                    groups={[
                        ['projectBytes', 'Project folder'],
                        ['cacheBytes', 'Cache or store'],
                        ['totalBytes', 'Both together, shared files counted once'],
                    ].map(([key, label]) => ({
                        id: key,
                        label,
                        rows: sizes.map((size) => ({ tool: size.tool, value: size[key] })),
                    }))}
                />
            </Section>
            <Section title="All numbers">
                <ResultsTable result={result} set={set} scenario={filters.scenario} tools={tools} />
            </Section>
            <Section title="How it was measured">
                <Setup result={result} />
            </Section>
        </main>
    );
}
