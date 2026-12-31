/**
 * Tells whether a colour looks light or dark.
 * @param {number[]} rgb - Red, green and blue, each from 0 to 255.
 * @returns {'light' | 'dark'} The tone.
 */
export function toneOf([red, green, blue]) {
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 127 ? 'light' : 'dark';
}
