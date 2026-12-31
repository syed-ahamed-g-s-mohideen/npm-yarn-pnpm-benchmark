import { expect } from '@playwright/test';

/**
 * Checks the words that compare each figure with the lowest one. Only the lowest may be called the winner, it is never
 * called worse, and any figure called worse says by how much.
 * @param {string[]} notes - Words beside each figure, empty where there are none.
 * @param {number[]} values - The figures, in the same order.
 * @param {{best: string, worse: string}} [words] - Words for the winner and for the others.
 */
export function expectVerdicts(notes, values, words = { best: 'fastest', worse: 'slower' }) {
    if (values.length === 1) {
        expect(notes).toEqual(['']);
        return;
    }
    const least = Math.min(...values);
    notes.forEach((note, index) => {
        const ratio = values[index] / least;
        const percent = `${Math.max(1, Math.round((ratio - 1) * 100))}% ${words.worse}`;
        const times = `${ratio.toFixed(ratio < 10 ? 1 : 0)}x ${words.worse}`;
        const behind = ratio < 2 ? percent : times;
        const allowed = values[index] === least ? [words.best, 'about the same'] : ['about the same', behind];
        expect(allowed, `"${note}" for ${values[index]} against ${least}`).toContain(note);
    });
    expect(notes.filter((note) => note === words.best).length).toBeLessThanOrEqual(1);
}
