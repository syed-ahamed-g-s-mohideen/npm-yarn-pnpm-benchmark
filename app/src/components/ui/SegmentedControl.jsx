import { useId } from 'react';

import styles from './SegmentedControl.module.css';

/**
 * A row of mutually exclusive choices, built on native radio buttons so arrow keys work.
 * @param {object} props - Component props.
 * @param {string} props.label - Name of the group, read by screen readers.
 * @param {string} props.value - Selected value.
 * @param {Array<{value: string, label: string}>} props.options - Choices.
 * @param {(value: string) => void} props.onChange - Receives the new value.
 * @returns {import('react').ReactElement} The control.
 */
export default function SegmentedControl({ label, value, options, onChange }) {
    const name = useId();
    return (
        <fieldset className={styles.group}>
            <legend className="visually-hidden">{label}</legend>
            {options.map((option) => (
                <label key={option.value} className={styles.option}>
                    <input
                        className="visually-hidden"
                        type="radio"
                        name={name}
                        checked={option.value === value}
                        onChange={() => onChange(option.value)}
                    />
                    <span>{option.label}</span>
                </label>
            ))}
        </fieldset>
    );
}
