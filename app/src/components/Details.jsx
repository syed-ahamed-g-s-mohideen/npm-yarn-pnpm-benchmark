import styles from './Details.module.css';

/**
 * A block that stays closed until asked for.
 * @param {object} props - Component props.
 * @param {string} props.title - Heading shown when closed.
 * @param {import('react').ReactNode} props.children - Content.
 * @returns {import('react').ReactElement} The disclosure.
 */
export default function Details({ title, children }) {
    return (
        <details className={styles.details}>
            <summary>
                <h2>{title}</h2>
            </summary>
            <div className={styles.body}>{children}</div>
        </details>
    );
}
