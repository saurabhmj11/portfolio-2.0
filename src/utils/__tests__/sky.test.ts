import { describe, expect, it } from 'vitest';
import { daylight, phaseName, skyAt } from '../sky';

const moon = (iso: string) => skyAt(new Date(iso)).moon;
const degrees = (r: number) => (r * 180) / Math.PI;

describe('the Moon', () => {
    it.each(['2024-01-25T17:54Z', '2025-11-05T13:19Z', '2026-12-24T01:28Z'])('is full on %s', iso => {
        expect(moon(iso).lit).toBeGreaterThan(0.995);
        expect(phaseName(moon(iso))).toBe('Full moon');
    });

    it.each(['2024-01-11T11:57Z', '2026-12-09T00:52Z'])('is new on %s', iso => expect(moon(iso).lit).toBeLessThan(0.005));

    it('is half lit at the quarters, on the right while it grows and the left while it shrinks', () => {
        const first = moon('2026-12-17T05:43Z'), last = moon('2027-01-29T10:55Z');
        for (const m of [first, last]) expect(m.lit).toBeCloseTo(0.5, 1);
        expect(first.light[0]).toBeGreaterThan(0.9);
        expect(last.light[0]).toBeLessThan(-0.9);
        expect(phaseName(first)).toBe('First quarter');
        expect(phaseName(last)).toBe('Last quarter');
    });

    it.each([
        ['2025-03-14T06:59Z', 'total'], ['2025-09-07T18:12Z', 'total'], ['2026-03-03T11:34Z', 'total'], ['2028-12-31T16:52Z', 'total'],
        ['2024-09-18T02:44Z', 'partial'], ['2026-08-28T04:13Z', 'partial'], ['2024-03-25T07:13Z', 'penumbral'],
        ['2026-12-24T01:28Z', 'none'], ['2026-12-09T00:52Z', 'none'],
    ])('on %s has a lunar eclipse: %s', (iso, kind) => expect(moon(iso).lunarEclipse).toBe(kind));

    it.each(['2024-04-08T18:17Z', '2026-08-12T17:46Z', '2027-08-02T10:07Z'])('covers the Sun on %s', iso => {
        expect(moon(iso).solarEclipse).toBeGreaterThan(0.5);
        expect(phaseName(moon(iso))).toBe('Solar eclipse');
    });

    it.each(['2026-12-09T00:52Z', '2022-05-30T11:10Z', '2040-06-09T17:50Z'])('misses the Sun on %s', iso => expect(moon(iso).solarEclipse).toBe(0));

    it('always keeps nearly the same face to us', () => {
        for (let d = 0; d < 60; d++) expect(Math.abs(moon(new Date(Date.UTC(2026, 11, 1 + d)).toISOString()).facing * 360)).toBeLessThan(9);
    });
});

describe('the planets', () => {
    it('Mars is full at opposition and gibbous in between, never a crescent', () => {
        expect(skyAt(new Date('2027-02-19T16:00Z')).mars.lit).toBeGreaterThan(0.99);
        expect(skyAt(new Date('2025-01-16T02:00Z')).mars.lit).toBeGreaterThan(0.99);
        const year = Array.from({ length: 78 }, (_, i) => skyAt(new Date(Date.UTC(2025, 0, 1 + i * 10))).mars.lit);
        expect(Math.min(...year)).toBeGreaterThan(0.83);
        expect(Math.min(...year)).toBeLessThan(0.93);
    });

    it("Saturn's rings close in March 2025 and were wide open, north side up, in 2017", () => {
        expect(degrees(skyAt(new Date('2025-03-23T12:00Z')).saturn.lean)).toBeCloseTo(0, 0);
        expect(degrees(skyAt(new Date('2017-10-15T00:00Z')).saturn.lean)).toBeCloseTo(27, 0);
        expect(skyAt(new Date('2027-01-01T00:00Z')).saturn.lit).toBeGreaterThan(0.99);
    });
});

it('lights the Earth from above at noon and from behind at midnight', () => {
    expect(daylight(new Date(2026, 0, 1, 12))[2]).toBeGreaterThan(0.3);
    expect(daylight(new Date(2026, 0, 1, 0))[2]).toBeLessThan(-0.8);
});
