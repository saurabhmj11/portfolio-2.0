import { describe, expect, it } from 'vitest';
import { breakClock, FLIGHT, flightFor, fly, follow, glowBehind, holdUntilSeen, MIN_FLIGHT, shardPose, shatter, shipView, shipY, strikeScroll } from '../heroLaunch';

const area = (t: [number, number][]) =>
    Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])) / 2;

describe('hero launch', () => {
    it('starts below the screen and leaves over the top', () => {
        expect(shipView(0)).toBeGreaterThan(1.1);
        expect(shipView(1)).toBeLessThan(-0.25);
        expect(shipY(0, 800, 464)).toBeGreaterThan(800);
    });

    it('hits lower lines first, all before the flight ends', () => {
        const hit = (y: number) => strikeScroll(y, 0.4, 60, 800, 464);
        expect(hit(700)).toBeGreaterThan(0);
        expect(hit(700)).toBeLessThan(hit(400));
        expect(hit(300)).toBeLessThan(464);
    });

    it('flies faster when the headline sits high, within limits', () => {
        const flight = (y: number) => flightFor(y, 0.4, 60, 800, 100);
        expect(flight(700)).toBeCloseTo(800 * FLIGHT);
        expect(flight(200)).toBeCloseTo(800 * MIN_FLIGHT);
        expect(flight(300)).toBeLessThanOrEqual(flight(400));
    });

    it('dims behind the introduction and is at full strength clear of it', () => {
        const text = { top: 500, bottom: 700 };
        expect(glowBehind(600, text, 80)).toBeCloseTo(0.28);
        expect(glowBehind(420, text, 80)).toBe(1);
        expect(glowBehind(460, text, 80)).toBeGreaterThan(0.28);
        expect(glowBehind(780, text, 80)).toBe(1);
    });

    it('catches up with the page smoothly, but never faster than the speed limit', () => {
        let head = 0;
        let frames = 0;
        while (head < 5000 && frames < 10000) {
            const next = follow(head, 5000, 400, 1 / 60);
            expect(next).toBeGreaterThan(head);
            expect(next - head).toBeLessThanOrEqual(400 / 0.45 / 60 + 0.3);
            head = next;
            frames++;
        }
        expect(head).toBe(5000);
        expect(follow(100, 100, 400, 1 / 60)).toBe(100);
    });

    it('plays a break-up both ways and stays within bounds', () => {
        expect(breakClock(0, true, 0.1)).toBeGreaterThan(0);
        expect(breakClock(0.5, false, 0.1)).toBeLessThan(0.5);
        expect(breakClock(0.99, true, 1)).toBe(1);
        expect(breakClock(0.01, false, 1)).toBe(0);
        // A letter far from the ship waits its turn.
        expect(breakClock(-0.2, true, 0.1, 0.2)).toBeLessThan(0);
        expect(breakClock(0.5, false, 5, 0.2)).toBe(-0.2);
    });

    it('finishes the flight alone once committed, and comes back when scrolled up', () => {
        const run = (head: number, scroll: number) => {
            for (let i = 0; i < 180; i++) head = fly(head, scroll, 500, 520, 1 / 60);
            return head;
        };
        expect(run(0, 200)).toBe(200); // stops early: hovers with the page
        expect(run(0, 310)).toBe(520); // stops late: flies off
        expect(run(520, 200)).toBe(200);
        expect(run(520, 0)).toBe(0);
    });

    it('waits for lines below the fold, without breaking them out of order', () => {
        const rows = [{ strike: 200, bottom: 400 }, { strike: 110, bottom: 580 }, { strike: 0, bottom: 710 }];
        expect(holdUntilSeen(rows, 0.4, 650)).toEqual([200, 110, 100]);
        // Very short screen: capped by the line above.
        expect(holdUntilSeen(rows, 0.4, 375)).toEqual([200, 200, 110]);
        // Everything visible: nothing changes.
        expect(holdUntilSeen(rows, 0.4, 900)).toEqual([200, 110, 0]);
    });

    it('shatters a letter without losing any of it', () => {
        const pieces = shatter(90, 140, 2, 3, 7);
        expect(pieces).toHaveLength(12);
        expect(pieces.reduce((sum, t) => sum + area(t as [number, number][]), 0)).toBeCloseTo(90 * 140, 3);
    });

    it('starts whole, ends invisible, and repeats exactly', () => {
        const start = shardPose(0, 1, 3, 200);
        expect([start.x, start.y, start.turn, start.scale, start.alpha].map(Math.abs)).toEqual([0, 0, 0, 1, 1]);
        expect(shardPose(1, 1, 3, 200).alpha).toBe(0);
        expect(shardPose(0.4, 1, 3, 200)).toEqual(shardPose(0.4, 1, 3, 200));
    });
});
