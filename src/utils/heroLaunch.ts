/**
 * The hero launch: a ship lifts off as the page scrolls and shatters the
 * headline on its way up. Scroll flies the ship and decides which letters are
 * hit; each break-up then plays on its own clock, forwards or backwards, so
 * nothing hangs in mid-air when scrolling stops and it all still reverses.
 *
 * "Scroll" is how far the hero has moved up, in px. Y values are measured from
 * the top of the hero unless they say "view" (from the top of the screen).
 */

/** Scroll distance of the whole flight as a share of the screen height: the longest, and the shortest it may be cut to. */
export const FLIGHT = 0.58;
export const MIN_FLIGHT = 0.4;
/** Seconds a letter takes to fly apart, and to come back together. */
const BREAK_TIME = 0.95;
const MEND_TIME = 0.5;
/** The ship never crosses the screen faster than this many seconds, however hard the page is flung. */
const FASTEST_FLIGHT = 0.45;
/** Past this share of the flight the ship finishes it alone, instead of hanging under the menu bar when scrolling stops. */
export const COMMIT = 0.6;
/** Seconds a whole flight would take at the speed it finishes with. */
const FINISH_FLIGHT = 1.1;
/** Seconds the blast takes to travel one screen-width along a line. */
export const BLAST_TRAVEL = 0.5;

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
export const smooth = (n: number) => { const t = clamp01(n); return t * t * (3 - 2 * t); };

/** Move the flight towards where the page is: soft on wheel notches, speed-limited on flings. */
export function follow(head: number, target: number, flight: number, dt: number): number {
    const gap = target - head;
    if (Math.abs(gap) < 0.3) return target;
    const most = (flight / FASTEST_FLIGHT) * dt;
    return head + Math.max(-most, Math.min(most, gap * (1 - Math.exp(-16 * dt))));
}

/** Where the flight is heading for a page at `scroll`: along with it, or all the way once committed. */
export const destination = (scroll: number, flight: number, end: number): number =>
    scroll >= flight * COMMIT ? end : scroll;

/** One frame of flight: follow the page, and once committed never slower than the finishing speed. */
export function fly(head: number, scroll: number, flight: number, end: number, dt: number): number {
    const next = follow(head, Math.min(scroll, end), flight, dt);
    if (destination(scroll, flight, end) !== end) return next;
    return Math.min(end, Math.max(next, head + (flight / FINISH_FLIGHT) * dt));
}

/**
 * Advance one letter's break-up (0 whole, 1 gone). Letters away from the ship start
 * below 0, by `wait`: a whole line is hit at once and the blast then runs along it.
 */
export const breakClock = (at: number, struck: boolean, dt: number, wait = 0): number =>
    Math.max(0 - wait, Math.min(1, at + (struck ? dt / BREAK_TIME : -dt / MEND_TIME)));

/** Ship centre on screen, 0 = top edge and 1 = bottom edge. It starts below the screen and keeps accelerating off the top. */
export const shipView = (p: number): number => 1.14 - 1.46 * Math.pow(Math.max(0, p), 1.4);

/** `flight` is the scroll distance of the whole flight, in px. */
export const shipY = (scroll: number, viewH: number, flight: number): number =>
    scroll + viewH * shipView(scroll / flight);

/**
 * On a short screen the lowest lines start below the fold. Hold their strike until
 * they have come into view, but never past the line above, so they still break in
 * order. `rows` run top to bottom; `bottom` is the foot of the letters.
 */
export function holdUntilSeen(rows: { strike: number; bottom: number }[], drift: number, viewH: number): number[] {
    return rows.map((row, i) => {
        const seen = Math.max(0, (row.bottom - viewH) / Math.max(0.1, 1 - drift));
        const above = rows.slice(0, i).reverse().find(r => r.strike > 0);
        return Math.max(row.strike, above ? Math.min(seen, above.strike) : 0);
    });
}

/** Longest flight that still reaches a line at `y` before it scrolls up to `top` (px from the top of the screen). */
export function flightFor(y: number, drift: number, nose: number, viewH: number, top: number): number {
    let share = FLIGHT;
    while (share > MIN_FLIGHT) {
        const flight = viewH * share;
        const hit = strikeScroll(y, drift, nose, viewH, flight);
        if (y + drift * hit - hit >= top) break;
        share -= 0.02;
    }
    return viewH * Math.max(share, MIN_FLIGHT);
}

/** Scroll distance at which the ship's nose reaches a line at `y`, on a flight that ends at `end`. */
export function strikeScroll(y: number, drift: number, nose: number, viewH: number, end: number): number {
    for (let s = 0; s < end; s += 2) {
        if (shipY(s, viewH, end) - nose <= y + drift * s) return s;
    }
    return end;
}

/**
 * How bright the ship may be at height `y`: turned down behind the introduction
 * so its text stays readable, full strength once clear of it.
 */
export function glowBehind(y: number, text: { top: number; bottom: number }, ramp: number): number {
    const outside = Math.max(text.top - y, y - text.bottom, 0);
    return 0.28 + 0.72 * clamp01(outside / ramp);
}

/** Repeatable "random" number, 0 to 1. */
export function noise(n: number): number {
    const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return x - Math.floor(x);
}

export type Point = [number, number];

/** Break a w×h box into triangles that cover it exactly. */
export function shatter(w: number, h: number, cols: number, rows: number, seed: number): Point[][] {
    const at = (c: number, r: number): Point => {
        const n = seed * 31 + r * (cols + 1) + c;
        // Edge points stay on the edge, so no part of the letter is lost.
        const jx = c === 0 || c === cols ? 0 : (noise(n) - 0.5) * 0.7;
        const jy = r === 0 || r === rows ? 0 : (noise(n + 0.5) - 0.5) * 0.7;
        return [((c + jx) / cols) * w, ((r + jy) / rows) * h];
    };
    const out: Point[][] = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const [a, b, d, e] = [at(c, r), at(c + 1, r), at(c, r + 1), at(c + 1, r + 1)];
            if (noise(seed + r * 7 + c * 13) > 0.5) out.push([a, b, e], [a, e, d]);
            else out.push([a, b, d], [b, e, d]);
        }
    }
    return out;
}

export interface ShardPose { x: number; y: number; turn: number; scale: number; alpha: number }

/** Where a shard is after a share `q` (0 to 1) of its break-up. `away` is the direction from the ship. */
export function shardPose(q: number, away: number, seed: number, reach: number): ShardPose {
    const t = clamp01(q);
    const burst = 1 - Math.pow(1 - t, 2.6);
    const angle = away + (noise(seed) - 0.5) * 1.9;
    const far = reach * (0.25 + noise(seed + 1) * 0.75) * burst;
    return {
        x: Math.cos(angle) * far,
        y: Math.sin(angle) * far + reach * 0.55 * t * t,
        turn: (noise(seed + 2) - 0.5) * 9 * burst,
        scale: 1 - 0.45 * t,
        alpha: 1 - Math.pow(t, 2.4),
    };
}
