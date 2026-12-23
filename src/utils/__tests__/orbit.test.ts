import { describe, expect, it } from 'vitest';
import { axesFor, moonAt, type Vec3 } from '../orbit';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('orbit', () => {
    it.each([[0, 0], [0.38, 0.27], [-1.25, 0], [2.4, -0.8]])('gives three square axes for tilt %f, lean %f', (tilt, lean) => {
        const { X, Y, Z } = axesFor(tilt, lean);
        for (const v of [X, Y, Z]) expect(dot(v, v)).toBeCloseTo(1);
        expect(dot(X, Y)).toBeCloseTo(0);
        expect(dot(Y, Z)).toBeCloseTo(0);
        expect(dot(X, Z)).toBeCloseTo(0);
    });

    it('starts an untilted planet facing the viewer', () => {
        const { X, Y, Z } = axesFor(0, 0);
        [[X, [1, 0, 0]], [Y, [0, 1, 0]], [Z, [0, 0, 1]]].forEach(([a, b]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i])));
    });

    it('takes a moon in front, round, and behind at a steady distance', () => {
        const { X, Y, Z } = axesFor(0.3, 0.2);
        for (const lap of [0, 0.2, 0.5, 0.9]) {
            const p = moonAt(X, Z, 1.4, lap);
            expect(Math.hypot(...p)).toBeCloseTo(1.4);
            expect(dot(p, Y)).toBeCloseTo(0);
        }
        expect(moonAt(X, Z, 1.4, 0)[2]).toBeGreaterThan(0);
        expect(moonAt(X, Z, 1.4, 0.5)[2]).toBeLessThan(0);
    });
});
