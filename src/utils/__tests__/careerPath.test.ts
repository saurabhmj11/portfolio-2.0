import { describe, expect, it } from 'vitest';
import { buildWire } from '../careerPath';
import { isOnScreen } from '../cardFlight';

const cards = [{ top: 0, height: 400 }, { top: 460, height: 380 }, { top: 900, height: 420 }];

describe('buildWire', () => {
    const wire = buildWire(cards, 900, 1320, 24);

    it('reaches every card in order, at its own title bar', () => {
        expect(wire.arrivals).toHaveLength(3);
        expect(wire.arrivals[0]).toBeCloseTo(22);
        expect([...wire.arrivals].sort((a, b) => a - b)).toEqual(wire.arrivals);
        const total = wire.segments.reduce((n, s) => n + s.length, 0);
        expect(wire.arrivals[2]).toBeLessThan(total);
    });

    it('starts on the left, crosses between cards, and ends at the bottom', () => {
        expect(wire.d.startsWith('M -24 0')).toBe(true);
        expect(wire.d).toContain('L 910 430'); // first crossing, halfway through the gap
        expect(wire.d.endsWith('L -24 1320')).toBe(true);
    });

    it('gives crossings less scroll than their length', () => {
        expect(wire.segments[1].weight).toBeLessThan(wire.segments[1].length);
        expect(wire.segments[0].weight).toBe(wire.segments[0].length);
    });

    it('handles missing cards and zero width', () => {
        expect(buildWire([], 900, 100, 24).d).toBe('');
        expect(buildWire(cards, 0, 100, 24).segments).toEqual([]);
    });
});

describe('isOnScreen', () => {
    it('needs the middle of the card in view', () => {
        const box = { left: 10, width: 300, height: 200 };
        expect(isOnScreen({ ...box, top: 100 }, 1000, 800)).toBe(true);
        expect(isOnScreen({ ...box, top: -150 }, 1000, 800)).toBe(false);
        expect(isOnScreen({ ...box, top: 750 }, 1000, 800)).toBe(false);
        expect(isOnScreen({ ...box, height: 0, top: 100 }, 1000, 800)).toBe(false);
    });
});
