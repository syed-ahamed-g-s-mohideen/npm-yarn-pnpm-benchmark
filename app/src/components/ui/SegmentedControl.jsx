import { useId } from 'react';

import styles from './SegmentedControl.module.css';

/**
 * Radio buttons drawn as segments.
 * @param {object} props - Component props.
 * @param {string} props.label - Group name for screen readers.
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
