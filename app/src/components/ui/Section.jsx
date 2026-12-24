import { useId } from 'react';

import styles from './Section.module.css';

/**
 * A titled block of the page, separated by space and a hairline rather than a box.
 * @param {object} props - Component props.
 * @param {string} props.title - Heading.
 * @param {string} [props.lead] - One sentence under the heading.
 * @param {import('react').ReactNode} [props.aside] - Control shown beside the heading.
 * @param {import('react').ReactNode} props.children - Content.
 * @returns {import('react').ReactElement} The section.
 */
export default function Section({ title, lead, aside, children }) {
    const id = useId();
    return (
        <section className={styles.section} aria-labelledby={id}>
            <div className={styles.head}>
                <div>
                    <h2 id={id} className={styles.title}>
                        {title}
                    </h2>
                    {lead && <p className={styles.lead}>{lead}</p>}
                </div>
                {aside}
            </div>
            {children}
        </section>
    );
}
