/**
 * Paints the planets behind the page sections into src/assets/space.
 *   *-map.webp  what the live globes wear (see planetRenderer.ts): the top half is
 *               the surface colour, the bottom half holds height in red, clouds in
 *               green and city lights in blue. Both halves are world maps.
 *   *.webp      a still of each planet, for browsers without WebGL.
 * Run by hand after changing a recipe: node scripts/make-planets.mjs [name...]
 */
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const OUT = new URL('../src/assets/space/', import.meta.url);
const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/** Seeded 3D value noise and its fractal sum. */
function noiseFrom(seed) {
    const cell = (x, y, z) => {
        let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const at = (x, y, z) => {
        const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
        const f = [x - X, y - Y, z - Z].map(t => t * t * (3 - 2 * t));
        const row = (dy, dz) => mix(cell(X, Y + dy, Z + dz), cell(X + 1, Y + dy, Z + dz), f[0]);
        return mix(mix(row(0, 0), row(1, 0), f[1]), mix(row(0, 1), row(1, 1), f[1]), f[2]);
    };
    const fbm = (x, y, z, octaves = 6) => {
        let sum = 0, amp = 0.5, total = 0;
        for (let i = 0; i < octaves; i++) {
            sum += at(x, y, z) * amp; total += amp;
            x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; z = z * 2.03 + 4.3; amp *= 0.5;
        }
        return sum / total;
    };
    return { at, fbm, cell };
}

/** Colour along a list of [stop, hex]. */
function ramp(stops, t) {
    let i = 1;
    while (i < stops.length - 1 && t > stops[i][0]) i++;
    const [a, ca] = stops[i - 1], [b, cb] = stops[i];
    const k = clamp((t - a) / (b - a)), A = hex(ca), B = hex(cb);
    return A.map((v, j) => mix(v, B[j], k));
}

const SURFACES = {
    /** Pale ice world: violet seas under long white fractures. */
    ice: (n, [x, y, z]) => {
        const warp = n.fbm(x * 2, y * 2, z * 2);
        const crack = Math.abs(n.fbm(x * 3 + warp * 2, y * 3, z * 3 + warp) - 0.5) * 2;
        return ramp([[0, '#eef4ff'], [0.05, '#b9c8f5'], [0.22, '#6f7fd0'], [0.6, '#39418c'], [1, '#232659']], crack + warp * 0.25);
    },
    /** Banded gas giant. */
    bands: (n, [x, y, z]) => {
        const swirl = n.fbm(x * 2.2, y * 5, z * 2.2) - 0.5;
        const band = n.fbm(3.1, y * 7 + swirl * 1.3, 1.7, 4);
        return ramp([[0.2, '#5a3b52'], [0.38, '#a9786a'], [0.5, '#e2bd96'], [0.6, '#c58f78'], [0.8, '#f3dfc2']], band + swirl * 0.12);
    },
    /** Rust desert with dark plains and a small polar cap. */
    rust: (n, [x, y, z]) => {
        const h = n.fbm(x * 2.6, y * 2.6, z * 2.6), fine = n.fbm(x * 9, y * 9, z * 9);
        const c = ramp([[0.28, '#3c1712'], [0.45, '#8f3b22'], [0.58, '#c8683a'], [0.75, '#eaa56c']], h + (fine - 0.5) * 0.18);
        return c.map((v, i) => mix(v, [0.95, 0.92, 0.9][i], smooth(0.86, 0.93, -y + (fine - 0.5) * 0.2)));
    },
    /** Grey moon: dark maria, bright highlands, craters from bump(). */
    moon: (n, [x, y, z]) => {
        const sea = n.fbm(x * 1.5 + 5, y * 1.5, z * 1.5), fine = n.fbm(x * 12, y * 12, z * 12);
        return ramp([[0.32, '#4d5160'], [0.5, '#7f8494'], [0.62, '#b9bdc9'], [0.8, '#e6e8ee']], sea + (fine - 0.5) * 0.2);
    },
    /** Blue world: oceans, land and weather. */
    blue: (n, [x, y, z], bare = false) => {
        const h = n.fbm(x * 1.9 + 3, y * 1.9, z * 1.9, 7);
        const sea = ramp([[0.3, '#041a3d'], [0.52, '#0f4f8f']], h);
        const land = ramp([[0.52, '#2f6b4a'], [0.62, '#7a7a4d'], [0.75, '#b59f78']], h);
        const k = smooth(0.515, 0.535, h);
        const w = n.fbm(x * 2.4, y * 3.4, z * 2.4) * 2;
        const cloud = smooth(0.52, 0.72, n.fbm(x * 3 + w, y * 4.5, z * 3 + w, 7));
        return sea.map((v, i) => mix(mix(v, land[i], k), 0.96, bare ? 0 : cloud * 0.85));
    },
};

function craters(seed) {
    const { cell } = noiseFrom(seed);
    return Array.from({ length: 90 }, (_, i) => {
        const z = cell(i, 1, 0) * 2 - 1, a = cell(i, 2, 0) * Math.PI * 2, r = Math.sqrt(1 - z * z);
        return { c: [r * Math.cos(a), r * Math.sin(a), z], size: 0.03 + 0.15 * cell(i, 3, 0) ** 4 };
    });
}

function paint({ size, surface, seed, light, air, glow, rings, tilt = 0, pits }) {
    const px = Buffer.alloc(size * size * 4);
    const n = noiseFrom(seed);
    const holes = pits ? craters(seed) : [];
    const L = light.map(v => v / Math.hypot(...light));
    const air3 = hex(air);
    const R = rings ? 0.5 : 0.86; // share of the half-width
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const ringAt = r => {
        if (r < 1.32 || r > 1.98) return 0;
        const gap = smooth(0.012, 0.03, Math.abs(r - 1.7));
        return gap * (0.35 + 0.65 * n.fbm(r * 26, 0.5, 0.5, 4)) * smooth(1.32, 1.4, r) * (1 - smooth(1.9, 1.98, r));
    };
    const SS = 2; // samples per axis
    for (let py = 0; py < size; py++) for (let pxl = 0; pxl < size; pxl++) {
        const out = [0, 0, 0, 0];
        for (let s = 0; s < SS * SS; s++) {
            const u = (((pxl + ((s % SS) + 0.5) / SS) / size) * 2 - 1) / R;
            const v = (((py + (Math.floor(s / SS) + 0.5) / SS) / size) * 2 - 1) / R;
            const d2 = u * u + v * v;
            let col = [0, 0, 0], a = 0;
            if (d2 < 1) {
                let N = [u, v, Math.sqrt(1 - d2)];
                const P = [N[0] * ct + N[1] * st, -N[0] * st + N[1] * ct, N[2]];
                let base = SURFACES[surface](n, P);
                for (const h of holes) {
                    const dist = Math.acos(clamp(h.c[0] * P[0] + h.c[1] * P[1] + h.c[2] * P[2], -1, 1)) / h.size;
                    if (dist > 1.25) continue;
                    // Bowl: the floor tips towards its centre, the rim away from it.
                    const slope = (dist < 1 ? dist * 0.9 : -(1.25 - dist) * 2.2);
                    N = N.map((c, i) => c - (h.c[i] - P[i]) / h.size * -slope * 0.55);
                    base = base.map(c => c * (dist < 1 ? 0.88 : 1.06));
                }
                const lit = clamp(N[0] * L[0] + N[1] * L[1] + N[2] * L[2]);
                let day = smooth(-0.02, 0.75, lit) * 1.05;
                if (rings) {
                    // The ring's shadow, as a soft dark line across the globe.
                    day *= 1 - 0.55 * Math.exp(-(((P[1] - 0.16 - P[0] * P[0] * 0.05) / 0.07) ** 2));
                }
                const rim = (1 - Math.sqrt(1 - d2)) ** 3;
                col = base.map((c, i) => c * day + air3[i] * rim * smooth(-0.15, 0.6, u * L[0] + v * L[1] + 0.25) * 0.9 + c * 0.012);
                a = 1;
            } else if (glow) {
                const d = Math.sqrt(d2) - 1;
                const side = smooth(-0.35, 0.8, (u * L[0] + v * L[1]) / Math.sqrt(d2));
                a = Math.exp(-d * 26) * side * glow;
                col = air3.map(c => c * a);
            }
            if (rings) {
                // Ring plane seen at a slant, turned with the planet.
                const x = u * ct + v * st, y = (-u * st + v * ct) / 0.27;
                const r = Math.hypot(x, y), k = ringAt(r) * 0.8;
                const behind = y < 0 && d2 < 1;
                if (k > 0 && !behind) {
                    const shade = y < 0 && x * L[0] < 0 && Math.abs(x) < 1.1 ? 0.35 : 1;
                    const c = ramp([[1.32, '#6d5a78'], [1.6, '#d9b99a'], [1.98, '#8d7ca8']], r).map(q => q * shade);
                    col = col.map((q, i) => q * (1 - k) + c[i] * k);
                    a = a + k * (1 - a);
                }
            }
            for (let i = 0; i < 3; i++) out[i] += col[i];
            out[3] += a;
        }
        const i = (py * size + pxl) * 4, a = out[3] / (SS * SS);
        for (let c = 0; c < 3; c++) px[i + c] = a > 0 ? clamp(out[c] / (SS * SS) / a) * 255 : 0; // straight alpha
        px[i + 3] = a * 255;
    }
    return px;
}

const PLANETS = {
    ice: { size: 900, wide: true, surface: 'ice', seed: 11, light: [0.1, -1, 0.25], air: '#a5b4fc', glow: 0.9 },
    ringed: { size: 760, surface: 'bands', seed: 5, light: [-0.8, -0.5, 0.55], air: '#f5d0a9', rings: true, tilt: -0.38 },
    rust: { size: 360, surface: 'rust', seed: 23, light: [-0.8, -0.55, 0.45], air: '#fdba74', glow: 0.5, tilt: 0.3 },
    moon: { size: 640, surface: 'moon', seed: 7, light: [-0.85, -0.4, 0.4], air: '#cbd5e1', pits: true },
    blue: { size: 1100, wide: true, surface: 'blue', seed: 42, light: [0.05, -1, 0.3], air: '#60a5fa', glow: 1, tilt: 0.35 },
};

/** Height, clouds and lights at a point of the surface, each 0 to 1. */
function details(surface, n, holes, P) {
    const [x, y, z] = P;
    const fine = n.fbm(x * 9, y * 9, z * 9);
    if (surface === 'ice') {
        const warp = n.fbm(x * 2, y * 2, z * 2);
        const crack = Math.abs(n.fbm(x * 3 + warp * 2, y * 3, z * 3 + warp) - 0.5) * 2;
        return [0.35 + 0.5 * (1 - smooth(0, 0.16, crack)) + (fine - 0.5) * 0.25, 0, 0];
    }
    if (surface === 'bands') return [0.5, 0, 0];
    if (surface === 'rust') return [n.fbm(x * 2.6, y * 2.6, z * 2.6) * 0.7 + fine * 0.3, 0, 0];
    if (surface === 'moon') {
        let h = 0.5 + (fine - 0.5) * 0.22;
        for (const c of holes) {
            const d = Math.acos(clamp(c.c[0] * x + c.c[1] * y + c.c[2] * z, -1, 1)) / c.size;
            if (d > 1.5) continue;
            const deep = 0.35 * Math.sqrt(c.size / 0.18);
            h += d < 1 ? deep * (d * d * 1.35 - 1) : deep * 0.35 * (1 - smooth(1, 1.5, d));
        }
        return [h, 0, 0];
    }
    const h = n.fbm(x * 1.9 + 3, y * 1.9, z * 1.9, 7);
    const land = smooth(0.515, 0.535, h);
    const w = n.fbm(x * 2.4, y * 3.4, z * 2.4) * 2;
    const cloud = smooth(0.5, 0.72, n.fbm(x * 3 + w, y * 4.5, z * 3 + w, 7));
    // Cities crowd the coasts.
    const coast = land * (1 - smooth(0.55, 0.62, h));
    const town = smooth(0.6, 0.78, n.at(x * 70, y * 70, z * 70)) * smooth(0.45, 0.65, n.fbm(x * 7, y * 7, z * 7));
    return [land * (0.3 + 2.4 * (h - 0.52)), cloud, coast * town];
}

/** A world map (longitude across, latitude down) with its details underneath. */
function map({ surface, seed, pits }, width) {
    const n = noiseFrom(seed), holes = pits ? craters(seed) : [];
    const height = width / 2, px = Buffer.alloc(width * width * 3);
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
        const lon = ((i + 0.5) / width) * Math.PI * 2, lat = ((j + 0.5) / height) * Math.PI;
        // y points down in the surface recipes, so the ice cap (-y) is at the top.
        const P = [Math.sin(lat) * Math.sin(lon), -Math.cos(lat), Math.sin(lat) * Math.cos(lon)];
        let c = surface === 'blue' ? SURFACES.blue(n, P, true) : SURFACES[surface](n, P);
        for (const h of holes) {
            const d = Math.acos(clamp(h.c[0] * P[0] + h.c[1] * P[1] + h.c[2] * P[2], -1, 1)) / h.size;
            if (d < 1.25) c = c.map(v => v * (d < 1 ? 0.86 : 1.08));
        }
        const more = details(surface, n, holes, P);
        const a = (j * width + i) * 3, b = ((j + height) * width + i) * 3;
        for (let k = 0; k < 3; k++) { px[a + k] = clamp(c[k]) * 255; px[b + k] = clamp(more[k]) * 255; }
    }
    return px;
}

await mkdir(OUT, { recursive: true });
const only = process.argv.slice(2);
for (const [name, recipe] of Object.entries(PLANETS)) {
    if (only.length && !only.includes(name)) continue;
    const { size } = recipe;
    const at = file => decodeURIComponent(new URL(file, OUT).pathname).replace(/^\/([A-Z]:)/i, '$1');
    const still = await sharp(paint(recipe), { raw: { width: size, height: size, channels: 4 } })
        .webp({ quality: 78, alphaQuality: 90, effort: 6 }).toFile(at(`${name}.webp`));
    const width = recipe.wide ? 2048 : 1024;
    const world = await sharp(map(recipe, width), { raw: { width, height: width, channels: 3 } })
        .webp({ quality: 72, effort: 6 }).toFile(at(`${name}-map.webp`));
    console.log(name, `still ${Math.round(still.size / 1024)} KB, map ${Math.round(world.size / 1024)} KB`);
}
