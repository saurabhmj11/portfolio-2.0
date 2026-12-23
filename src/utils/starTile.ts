import { mulberry32 } from './random';

/** Star colours: mostly white, a few cool and a few warm, as in a real sky. */
const TINTS = ['#ffffff', '#ffffff', '#ffffff', '#c7d8ff', '#a9c4ff', '#ffe3c2'];

/**
 * A square of seeded stars as a CSS background. It repeats, so two tiles of
 * different sizes on top of each other never line up into a visible pattern.
 */
export function starTile(size: number, count: number, seed: number, largest: number): string {
    const rnd = mulberry32(seed);
    const stars = Array.from({ length: count }, () => {
        const edge = 3; // keep whole stars inside, or they'd be cut at the seams
        const at = () => (edge + rnd() * (size - edge * 2)).toFixed(1);
        const bright = rnd() ** 3; // few bright stars, many faint ones
        return `<circle cx="${at()}" cy="${at()}" r="${(0.4 + bright * (largest - 0.4)).toFixed(2)}" fill="${
            TINTS[Math.floor(rnd() * TINTS.length)]}" opacity="${(0.25 + bright * 0.65).toFixed(2)}"/>`;
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${stars}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
