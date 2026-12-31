import { useState } from 'react';

import styles from './App.module.css';
import Details from './components/Details.jsx';
import Disk from './components/Disk.jsx';
import Fetches from './components/Fetches.jsx';
import Header from './components/Header.jsx';
import Installs from './components/Installs.jsx';
import Matrix from './components/Matrix.jsx';
import Method from './components/Method.jsx';
import Numbers from './components/Numbers.jsx';
import Projects from './components/Projects.jsx';
import Summary from './components/Summary.jsx';
import Toolbar from './components/Toolbar.jsx';
import Section from './components/ui/Section.jsx';

/**
 * @import { Filters } from './components/Toolbar.jsx'
 * @import { Result } from './types.js'
 */

/**
 * Shown in the summary and project comparison while every scenario is selected: the usual CI install.
 */
const HEADLINE_SCENARIO = 'cold-lock';

/**
 * The filtered comparison. Rendered only when there is at least one result file.
 * @param {object} props - Component props.
 * @param {Result[]} props.results - Result files, one per runner.
 * @returns {import('react').ReactElement} The page.
 */
function Comparison({ results }) {
    const [filters, setFilters] = useState(
        /**
         * Starts on the first runner and project.
         * @returns {Filters} Those, with everything shown.
         */
        () => ({
            platform: results[0].meta.platform,
            set: results[0].sets[0].id,
            scenario: 'all',
            tools: results[0].meta.tools.map((tool) => tool.id),
        }),
    );
    const result = results.find((entry) => entry.meta.platform === filters.platform) ?? results[0];
    const repository = result.meta.runUrl?.split('/actions/')[0];
    const machineCount = result.meta.machines?.length ?? 1;
    const set = result.sets.some((entry) => entry.id === filters.set) ? filters.set : result.sets[0].id;
    const tools = result.meta.tools.filter((tool) => filters.tools.includes(tool.id));
    const scenarios = result.scenarios.filter((entry) => filters.scenario === 'all' || entry.id === filters.scenario);
    const headline =
        scenarios.length === 1
            ? scenarios[0]
            : (result.scenarios.find((entry) => entry.id === HEADLINE_SCENARIO) ?? result.scenarios[0]);

    return (
        <>
            <Header result={result} />
            <Toolbar
                results={results}
                result={result}
                filters={{ ...filters, set }}
                onChange={(change) => setFilters((current) => ({ ...current, ...change }))}
            />
            <Summary result={result} set={set} scenario={headline} tools={tools} />
            <Installs result={result} set={set} scenarios={scenarios} tools={tools} />
            <Matrix result={result} set={set} scenario={filters.scenario} tools={tools} />
            <Projects result={result} scenario={headline} tools={tools} />
            <Fetches result={result} tools={tools} />
            <Disk result={result} set={set} tools={tools} />
            <Section title="What these numbers cannot tell you">
                <ul className={styles.limits}>
                    {result.meta.platform === 'win32' && (
                        <li>
                            On this Windows runner, npm is unusually slow for full installs, including with a filled
                            cache. It writes small files through a memory map, which is slow on the runner’s system
                            drive;{' '}
                            {repository ? (
                                <a href={`${repository}/blob/main/docs/npm-on-windows.md`}>see how that was found</a>
                            ) : (
                                'see docs/npm-on-windows.md'
                            )}
                            .
                        </li>
                    )}
                    <li>
                        Measured on {machineCount} {machineCount === 1 ? 'runner machine' : 'runner machines'}. Close
                        tools have changed order from one machine or week to the next (for example, on Ubuntu, npm and
                        Yarn node-modules swapped places on Full web tooling cold-with-lockfile between an AMD EPYC 9V74
                        and an Intel 8370C runner).
                    </li>
                    <li>They come from shared cloud runners, so compare tools within one run, not across dates.</li>
                    <li>The public registry and network are part of every cold figure.</li>
                    <li>Install scripts are skipped, so native builds in postinstall are not counted.</li>
                    <li>Your dependency tree, disk, antivirus or private registry can change the order.</li>
                </ul>
            </Section>
            <Details title="All numbers">
                <Numbers result={result} set={set} scenario={filters.scenario} tools={tools} />
            </Details>
            <Details title="How it was measured">
                <Method result={result} />
            </Details>
        </>
    );
}

/**
 * The comparison page.
 * @param {object} props - Component props.
 * @param {Result[]} props.results - Result files, one per runner.
 * @returns {import('react').ReactElement} The page.
 */
export default function App({ results }) {
    return (
        <main className={styles.main}>
            {results.length > 0 ? (
                <Comparison results={results} />
            ) : (
                <>
                    <Header />
                    <p>No published results yet. Run the Benchmark workflow to create them.</p>
                </>
            )}
        </main>
    );
}
