/**
 * Where the Moon, Mars and Saturn are right now and how they look from Earth:
 * which side is lit, which way they lean, and whether an eclipse is on.
 *
 * Short series after Paul Schlyter ("Computing planetary positions") and Jean
 * Meeus ("Astronomical Algorithms"). Good to a few arcminutes, far finer than
 * these pictures can show. Everything is in ecliptic coordinates, km for the
 * Moon and AU for the planets.
 */
import type { Vec3 } from './orbit';

const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);
const AU = 149597870.7;
const MOON_RADIUS = 1737.4;
const EARTH_RADIUS = 6378.1;
const SUN_RADIUS = 696000;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: Vec3) => scale(a, 1 / Math.hypot(...a));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const fromAngles = (lon: number, lat: number, r = 1): Vec3 => [r * cos(lon) * cos(lat), r * sin(lon) * cos(lat), r * sin(lat)];

/** Days since 1999-12-31 00:00 UT, the epoch of Schlyter's elements. */
const dayOf = (date: Date) => date.getTime() / 86400000 - 10956;

/** [node, inclination, perihelion, axis, eccentricity, anomaly] at the epoch, and change per day. */
type Elements = [number, number, number, number, number, number][];
const SUN: Elements = [[0, 0, 282.9404, 1, 0.016709, 356.047], [0, 0, 4.70935e-5, 0, -1.151e-9, 0.9856002585]];
const MARS: Elements = [[49.5574, 1.8497, 286.5016, 1.523688, 0.093405, 18.6021], [2.11081e-5, -1.78e-8, 2.92961e-5, 0, 2.516e-9, 0.5240207766]];
const SATURN: Elements = [[113.6634, 2.4886, 339.3939, 9.55475, 0.055546, 316.967], [2.3898e-5, -1.081e-7, 2.97661e-5, 0, -9.499e-9, 0.0334442282]];

function onOrbit([at, rate]: Elements, day: number): Vec3 {
    const [N, i, w, a, e, M] = at.map((v, k) => v + rate[k] * day);
    let E = M + (e / RAD) * sin(M) * (1 + e * cos(M));
    for (let k = 0; k < 4; k++) E -= (E - (e / RAD) * sin(E) - M) / (1 - e * cos(E));
    const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E);
    const r = Math.hypot(x, y), u = Math.atan2(y, x) / RAD + w;
    return [r * (cos(N) * cos(u) - sin(N) * sin(u) * cos(i)), r * (sin(N) * cos(u) + cos(N) * sin(u) * cos(i)), r * sin(u) * sin(i)];
}

/** The Moon from the Earth's centre, in km, and its mean longitude. */
function moonFromEarth(day: number) {
    const Ms = 356.047 + 0.9856002585 * day, Ls = Ms + 282.9404 + 4.70935e-5 * day;
    const N = 125.1228 - 0.0529538083 * day, w = 318.0634 + 0.1643573223 * day, Mm = 115.3654 + 13.0649929509 * day;
    const L = N + w + Mm, D = L - Ls, F = L - N;
    const p = onOrbit([[N, 5.1454, w, 60.2666, 0.0549, Mm], [0, 0, 0, 0, 0, 0]], 0);
    const lon = Math.atan2(p[1], p[0]) / RAD
        - 1.274 * sin(Mm - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms) - 0.059 * sin(2 * Mm - 2 * D) - 0.057 * sin(Mm - 2 * D + Ms)
        + 0.053 * sin(Mm + 2 * D) + 0.046 * sin(2 * D - Ms) + 0.041 * sin(Mm - Ms) - 0.035 * sin(D) - 0.031 * sin(Mm + Ms)
        - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(Mm - 4 * D);
    const r = Math.hypot(...p);
    const lat = Math.asin(p[2] / r) / RAD
        - 0.173 * sin(F - 2 * D) - 0.055 * sin(Mm - F - 2 * D) - 0.046 * sin(Mm + F - 2 * D) + 0.033 * sin(F + 2 * D) + 0.017 * sin(2 * Mm + F);
    const far = (r - 0.58 * cos(Mm - 2 * D) - 0.46 * cos(2 * D)) * EARTH_RADIUS;
    return { at: fromAngles(lon, lat, far), lon, mean: L };
}

/** Right, up and towards us, when looking at `body` with the north of the ecliptic up. */
function viewOf(body: Vec3) {
    const z = scale(unit(body), -1);
    const x = unit(cross(scale(z, -1), [0, 0, 1]));
    const y = cross(z, x);
    return (v: Vec3): Vec3 => [dot(v, x), dot(v, y), dot(v, z)];
}

export interface Look {
    /** Direction of the sunlight on screen: x right, y up, z towards us. */
    light: Vec3;
    /** The pole, as `axesFor` wants it. */
    tilt: number;
    lean: number;
    /** Share of the disc that is lit, 0 to 1. */
    lit: number;
}

function lookOf(body: Vec3, sun: Vec3, pole: Vec3): Look {
    const view = viewOf(body);
    const light = view(unit(sub(sun, body)));
    const p = view(pole);
    return { light, tilt: Math.atan2(-p[0], p[1]), lean: Math.asin(p[2]), lit: (1 + light[2]) / 2 };
}

export interface MoonLook extends Look {
    /** Longitude facing us, in turns: the Moon keeps one face to the Earth, but rocks a little. */
    facing: number;
    waxing: boolean;
    /** The Earth's shadow where the Moon is, in Moon radii from its centre. */
    shadow: { x: number; y: number; umbra: number; penumbra: number };
    lunarEclipse: 'none' | 'penumbral' | 'partial' | 'total';
    /** 0 to 1 as the Moon passes in front of the Sun, somewhere on Earth. */
    solarEclipse: number;
}

// Poles in ecliptic coordinates: Saturn's rings (Meeus ch. 45), Mars (ch. 42).
const SATURN_POLE = fromAngles(169.508 - 90, 90 - 28.075);
const MARS_POLE = fromAngles(352.9, 63.3);

export function skyAt(date: Date): { moon: MoonLook; mars: Look; saturn: Look } {
    const day = dayOf(date);
    const sunAU = onOrbit(SUN, day), sun = scale(sunAU, AU), sunFar = Math.hypot(...sun);
    const { at: moon, lon, mean } = moonFromEarth(day);
    const moonFar = Math.hypot(...moon);

    const look = lookOf(moon, sun, [0, 0, 1]);
    const behind = scale(unit(sun), -moonFar); // the middle of the Earth's shadow, out where the Moon is
    const [x, y] = scale(viewOf(moon)(sub(behind, moon)), 1 / MOON_RADIUS);
    const earth = EARTH_RADIUS * 1.02; // the air makes the shadow a little larger
    const umbra = (earth - moonFar * (SUN_RADIUS - EARTH_RADIUS) / sunFar) / MOON_RADIUS;
    const penumbra = (earth + moonFar * (SUN_RADIUS + EARTH_RADIUS) / sunFar) / MOON_RADIUS;
    const off = dot(moon, sun) < 0 ? Math.hypot(x, y) : Infinity;
    const apart = Math.acos(Math.min(1, dot(unit(moon), unit(sun)))) / RAD;

    // How close the two must be for the Moon's shadow to touch the Earth, less a little for the series' error.
    const touch = (Math.asin(EARTH_RADIUS / moonFar) - Math.asin(EARTH_RADIUS / sunFar) + Math.asin(MOON_RADIUS / moonFar) + Math.asin(SUN_RADIUS / sunFar)) / RAD - 0.01;

    return {
        moon: {
            ...look,
            facing: (lon - mean) / 360 - Math.round((lon - mean) / 360),
            waxing: look.light[0] > 0,
            shadow: off < 50 ? { x, y, umbra, penumbra } : { x: 99, y: 0, umbra, penumbra },
            lunarEclipse: off < umbra - 1 ? 'total' : off < umbra + 1 ? 'partial' : off < penumbra + 1 ? 'penumbral' : 'none',
            solarEclipse: Math.max(0, Math.min(1, (touch - apart) / 0.35)),
        },
        mars: lookOf(add(onOrbit(MARS, day), sunAU), sunAU, MARS_POLE),
        saturn: lookOf(add(onOrbit(SATURN, day), sunAU), sunAU, SATURN_POLE),
    };
}

function add(a: Vec3, b: Vec3): Vec3 {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** "Waxing gibbous", or the eclipse if there is one. */
export function phaseName({ lit, waxing, lunarEclipse, solarEclipse }: MoonLook): string {
    if (lunarEclipse === 'total') return 'Total lunar eclipse';
    if (lunarEclipse === 'partial') return 'Partial lunar eclipse';
    if (solarEclipse > 0) return 'Solar eclipse';
    if (lit > 0.985) return 'Full moon';
    if (lit < 0.015) return 'New moon';
    if (lit > 0.45 && lit < 0.55) return waxing ? 'First quarter' : 'Last quarter';
    return `${waxing ? 'Waxing' : 'Waning'} ${lit > 0.5 ? 'gibbous' : 'crescent'}`;
}

/** Sunlight on the world at the bottom of the page, from the visitor's own clock. */
export function daylight(date: Date): Vec3 {
    const a = ((date.getHours() + date.getMinutes() / 60 - 12) / 24) * Math.PI * 2;
    return [-Math.sin(a), 0.55 + 0.4 * Math.cos(a), -0.3 + 0.62 * Math.cos(a)];
}
