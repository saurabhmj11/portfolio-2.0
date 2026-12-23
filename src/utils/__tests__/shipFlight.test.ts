import { describe, expect, it } from 'vitest';
import { shipSize, shortestTurn, startFlight, stepFlight, type FlightState } from '../shipFlight';

const DOWN = Math.PI / 2;
const fly = (s: FlightState, frames: number, pxPerFrame: number, angle: number, dt = 1 / 60) => {
    for (let i = 0; i < frames; i++) s = stepFlight(s, s.at + pxPerFrame, angle, dt);
    return s;
};

describe('shortestTurn', () => {
    it('never goes the long way round', () => {
        expect(shortestTurn(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(-0.2);
        expect(shortestTurn(-3, 3)).toBeCloseTo(6 - Math.PI * 2);
        expect(Math.abs(shortestTurn(12, -9))).toBeLessThanOrEqual(Math.PI);
    });
});

describe('shipSize', () => {
    it('shrinks to fit beside the cards, within limits', () => {
        expect(shipSize(200)).toBe(150);
        expect(shipSize(20)).toBe(120);
        expect(shipSize(12)).toBe(88);
        expect(shipSize(-5)).toBe(88);
    });
});

describe('stepFlight', () => {
    it('follows the line, banks through the corner, then levels out', () => {
        let s = fly(startFlight(0, DOWN), 60, 6, DOWN);
        expect(s.heading).toBeCloseTo(DOWN);
        expect(s.bank).toBeCloseTo(0);
        s = fly(s, 8, 6, 0);
        expect(s.bank).toBeLessThan(-0.2); // turning from down to right
        s = fly(s, 120, 6, 0);
        expect(s.heading).toBeCloseTo(0, 2);
        expect(s.bank).toBeCloseTo(0, 2);
    });

    it('turns around when flying back, but not for a wobble', () => {
        const s = fly(startFlight(0, DOWN), 60, 6, DOWN);
        expect(fly(s, 120, 0, DOWN).direction).toBe(1);
        expect(fly(fly(s, 120, 0, DOWN), 60, -0.2, DOWN).direction).toBe(1);
        const back = fly(s, 120, -6, DOWN);
        expect(back.direction).toBe(-1);
        expect(back.heading).toBeCloseTo(-DOWN, 2);
    });

    it('burns with speed and idles when parked', () => {
        const fast = fly(startFlight(0, 0), 60, 20, 0);
        expect(fast.thrust).toBeGreaterThan(0.9);
        expect(fly(fast, 240, 0, 0).thrust).toBeLessThan(0.02);
    });

    it('survives stalled frames and zero time', () => {
        const s = startFlight(0, 0);
        expect(stepFlight(s, 50, 1, 0)).toBe(s);
        const late = stepFlight(s, 4000, DOWN, 8);
        expect(Math.abs(late.bank)).toBeLessThanOrEqual(1);
        expect(late.heading).toBeLessThan(DOWN);
    });

    it('settles the same way at 30 and 120 fps', () => {
        const a = fly(startFlight(0, 0), 15, 0, 1, 1 / 30);
        const b = fly(startFlight(0, 0), 60, 0, 1, 1 / 120);
        expect(a.heading).toBeCloseTo(b.heading, 5);
    });
});
