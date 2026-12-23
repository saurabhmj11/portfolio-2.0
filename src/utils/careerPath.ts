/**
 * Geometry for the career line: one continuous wire that runs down the outside
 * of the first job card, crosses over in the gap below it, runs down the other
 * side of the next card, and so on. Pure maths, so it can be tested.
 */

export interface CardBox { top: number; height: number }

export interface WireSegment {
    /** Length of this piece along the wire. */
    length: number;
    /** Share of the scroll it gets. Crossings get less than their length, so the
     *  glowing head stays near the middle of the screen. */
    weight: number;
}

export interface Wire {
    d: string;
    segments: WireSegment[];
    /** Distance along the wire at which each card is reached. */
    arrivals: number[];
}

const CROSSING_WEIGHT = 0.18;

export function buildWire(cards: CardBox[], width: number, height: number, gutter: number, radius = 14): Wire {
    if (!cards.length || width <= 0) return { d: '', segments: [], arrivals: [] };
    const xLeft = -gutter;
    const xRight = width + gutter;
    const arc = (Math.PI / 2) * radius;

    const segments: WireSegment[] = [];
    const arrivals: number[] = [];
    let y = cards[0].top;
    let travelled = 0;
    let d = `M ${xLeft} ${y}`;
    const add = (length: number, weight: number) => { segments.push({ length, weight }); travelled += length; };

    cards.forEach((card, i) => {
        // "Reached" a little way down the card, level with its title bar.
        arrivals.push(travelled + Math.max(0, card.top + 22 - y));

        const next = cards[i + 1];
        const goingRight = i % 2 === 0;
        if (!next) {
            d += ` L ${goingRight ? xLeft : xRight} ${height}`;
            add(height - y, height - y);
            return;
        }
        const x = goingRight ? xLeft : xRight;
        const nx = goingRight ? xRight : xLeft;
        const dir = goingRight ? 1 : -1;
        const mid = (card.top + card.height + next.top) / 2;
        const down = mid - radius - y;
        const across = Math.abs(nx - x) - radius * 2;

        d += ` L ${x} ${mid - radius}`
            + ` A ${radius} ${radius} 0 0 ${goingRight ? 0 : 1} ${x + dir * radius} ${mid}`
            + ` L ${nx - dir * radius} ${mid}`
            + ` A ${radius} ${radius} 0 0 ${goingRight ? 1 : 0} ${nx} ${mid + radius}`;
        add(down, down);
        add(arc * 2 + across, (arc * 2 + across) * CROSSING_WEIGHT);
        y = mid + radius;
    });

    return { d, segments, arrivals };
}
