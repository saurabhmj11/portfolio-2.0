/** Width of an average uppercase letter in the display font, in em. */
const LETTER = 0.74;

/**
 * Keep a big title inside its box: names too long for one line may wrap between
 * their words (One·Office·Automation), and the size drops just enough for the
 * longest word. Titles that already fit keep `max` (any CSS length).
 * The parent needs `container-type: inline-size`.
 */
export function fitTitle(title: string, max: string): { text: string; fontSize: string } {
    const text = title
        .split(' ')
        .map(w => (w.length > 12 ? w.replace(/([a-z])([A-Z])/g, '$1\u200b$2') : w))
        .join(' ');
    const longest = Math.max(1, ...text.split(/[ \u200b]/).map(w => w.length));
    return { text, fontSize: `min(${max}, ${(100 / (longest * LETTER)).toFixed(1)}cqi)` };
}
