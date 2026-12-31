import { useState, useSyncExternalStore } from 'react';

const QUERY = '(prefers-color-scheme: dark)';

/**
 * Listens for changes of the system colour scheme.
 * @param {() => void} onChange - Called when it changes.
 * @returns {() => void} Stops listening.
 */
function subscribe(onChange) {
    const media = window.matchMedia?.(QUERY);
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
}

/**
 * Theme that follows the system until the reader picks one.
 * @returns {{theme: 'light' | 'dark', toggle: () => void}} The theme in effect and a switch.
 */
export function useTheme() {
    const system = useSyncExternalStore(subscribe, () => (window.matchMedia?.(QUERY).matches ? 'dark' : 'light'));
    const [chosen, setChosen] = useState(readChoice);
    const theme = chosen ?? system;

    /**
     * Switches to the other theme and remembers it.
     */
    function toggle() {
        const next = theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try {
            window.localStorage?.setItem('theme', next);
        } catch {
            // Site data is blocked: the pick lasts for this visit
        }
        setChosen(next);
    }

    return { theme, toggle };
}

/**
 * The theme already set on the page, if any.
 * @returns {'light' | 'dark' | undefined} Stored theme, if any.
 */
function readChoice() {
    const { theme } = document.documentElement.dataset;
    return theme === 'light' || theme === 'dark' ? theme : undefined;
}
