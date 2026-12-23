/**
 * How the career spaceship flies: turns the raw "how far along the line" value
 * from the scroll into a heading, a bank angle and engine thrust. Pure maths,
 * no three.js, so it can be tested.
 *
 * Angles are in screen space: 0 points right, positive turns clockwise (y is down).
 */

export interface ShipPose {
    /** Where the nose points. */
    heading: number;
    /** Roll into the turn. */
    bank: number;
    /** 0 = idling, 1 = full burn. */
    thrust: number;
}

export interface FlightState extends ShipPose {
    at: number;
    speed: number;
    /** 1 = flying down the line, -1 = flying back up it. */
    direction: 1 | -1;
}

const TURN_RATE = 9;
const BANK_RATE = 7;
const MAX_BANK = 1;
/** Radians of bank for each radian/second of turn. */
const BANK_PER_TURN = 0.2;
/** Speeds in px/s along the line. */
const FULL_THRUST_SPEED = 900;
const REVERSE_SPEED = 45;
/** A stalled tab must not turn into one giant step. */
const MAX_STEP = 0.05;

/** Canvas size for the ship, given the clear space (px) between the line and the screen edge. */
export function shipSize(room: number): number {
    // The leaning wingspan is about a third of the canvas, so half of it needs a sixth.
    return Math.round(Math.max(88, Math.min(150, room * 6)));
}

/** Frame-rate independent smoothing factor. */
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Signed shortest turn from one angle to another, within ±π. */
export function shortestTurn(from: number, to: number): number {
    const d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) return d - Math.PI * 2;
    if (d < -Math.PI) return d + Math.PI * 2;
    return d;
}

export const startFlight = (at: number, lineAngle: number): FlightState => ({
    at, heading: lineAngle, bank: 0, thrust: 0, speed: 0, direction: 1,
});

/** Advance one frame. `lineAngle` is the direction of the line at `at`. */
export function stepFlight(s: FlightState, at: number, lineAngle: number, seconds: number): FlightState {
    if (seconds <= 0) return s;
    const dt = Math.min(seconds, MAX_STEP);
    const speed = s.speed + ((at - s.at) / seconds - s.speed) * ease(12, dt);
    // Only turn around for a deliberate scroll back, not for a wobble.
    const direction = speed > REVERSE_SPEED ? 1 : speed < -REVERSE_SPEED ? -1 : s.direction;

    const target = direction === 1 ? lineAngle : lineAngle + Math.PI;
    const turn = shortestTurn(s.heading, target) * ease(TURN_RATE, dt);
    const wantedBank = Math.max(-MAX_BANK, Math.min(MAX_BANK, (turn / dt) * BANK_PER_TURN));
    const wantedThrust = Math.min(1, Math.abs(speed) / FULL_THRUST_SPEED);

    return {
        at,
        speed,
        direction,
        heading: shortestTurn(0, s.heading + turn),
        bank: s.bank + (wantedBank - s.bank) * ease(BANK_RATE, dt),
        // Engines light quickly and die down slowly.
        thrust: s.thrust + (wantedThrust - s.thrust) * ease(wantedThrust > s.thrust ? 10 : 3, dt),
    };
}
