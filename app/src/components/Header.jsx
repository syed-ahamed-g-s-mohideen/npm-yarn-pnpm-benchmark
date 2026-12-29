import { useTheme } from '../hooks/useTheme.js';
import { formatDate, platformName } from '../lib/format.js';
import styles from './Header.module.css';

/**
 * @import { Result } from '../types.js'
 */

/**
 * Title, when and where the numbers were measured, and the theme switch.
 * @param {object} props - Component props.
 * @param {Result} [props.result] - The result file in view, if there is one.
 * @returns {import('react').ReactElement} The header.
 */
export default function Header({ result }) {
    const { theme, toggle } = useTheme();
    const next = theme === 'dark' ? 'light' : 'dark';
    const repository = result?.meta.runUrl?.split('/actions/')[0];
    return (
        <header className={styles.header}>
            <div className={styles.top}>
                <h1 className={styles.title}>npm, Yarn and pnpm, timed</h1>
                <div className={styles.links}>
                    {repository && <a href={repository}>Source</a>}
                    <button type="button" className={styles.theme} onClick={toggle} aria-label={`Use ${next} theme`}>
                        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                            {theme === 'dark' ? (
                                <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-6v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1m0-15.6-2.1 2.1M6.3 17.7l-2.1 2.1" />
                            ) : (
                                <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
                            )}
                        </svg>
                    </button>
                </div>
            </div>
            {result && (
                <p className={styles.lead}>
                    Install and fetch times from a GitHub Actions {platformName(result.meta.platform)} runner on{' '}
                    {formatDate(result.meta.generatedAt)}.
                </p>
            )}
        </header>
    );
}
