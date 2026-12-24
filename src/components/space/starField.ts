/**
 * The blinking stars. As separate elements every star was its own graphics layer,
 * dozens per section, which made scrolling heavy. Here they are painted onto a few
 * canvases stacked down the section, and only those on screen are touched.
 */
import { mulberry32 } from '../../utils/random';

/** Height of one canvas, in px. */
const BAND = 600;
const FRAME = 1000 / 30;

/** Hot blue, white and cool orange stars. */
const TINTS = ['255 255 255', '255 255 255', '191 212 255', '157 189 255', '255 217 174'];

type Kind = 'twinkle' | 'flicker' | 'flare';

interface Star { x: number; y: number; scale: number; tint: number; kind: Kind; pace: number; wait: number }

/** [moment, brightness] through one blink. */
const BLINKS: Record<Kind, [number, number][]> = {
    twinkle: [[0, 0.12], [0.5, 1], [1, 0.12]],
    // A star that flickers unevenly reads as alive.
    flicker: [[0, 0.9], [0.12, 0.25], [0.2, 1], [0.46, 0.55], [0.55, 0.05], [0.63, 0.95], [0.82, 0.4], [1, 0.9]],
    flare: [[0, 0.2], [0.5, 1], [1, 0.2]],
};

export function brightness(kind: Kind, phase: number): number {
    const keys = BLINKS[kind];
    let i = 1;
    while (i < keys.length - 1 && phase > keys[i][0]) i++;
    const [t0, a] = keys[i - 1], [t1, b] = keys[i];
    const t = Math.min(1, Math.max(0, (phase - t0) / (t1 - t0)));
    return a + (b - a) * (0.5 - 0.5 * Math.cos(t * Math.PI));
}

/** The same sky for the same seed, whatever the size: more room only adds stars. */
export function starsFor(seed: number, width: number, height: number): Star[] {
    const rnd = mulberry32(seed);
    const count = Math.round(Math.min(56, Math.max(10, (width * height) / 48000)));
    return Array.from({ length: count }, (_, i) => {
        const [x, y, wait, size, pace, tint] = Array.from({ length: 6 }, rnd);
        return {
            x: (0.02 + x * 0.96) * width + 3,
            y: (0.01 + y * 0.98) * height + 3,
            scale: 0.55 + size * 0.75,
            tint: Math.floor(tint * TINTS.length),
            kind: i % 9 === 4 ? 'flare' : i % 3 === 0 ? 'flicker' : 'twinkle',
            pace: 2.4 + pace * 4.5,
            wait: wait * 7,
        };
    });
}

/** Box size of a star, in px, before its own scale. */
const boxOf = (kind: Kind) => (kind === 'flare' ? 22 : 6);

const sprites = new Map<string, HTMLCanvasElement>();
function spriteOf({ kind, tint }: Star): HTMLCanvasElement {
    const flare = kind === 'flare', key = `${flare}${tint}`;
    const known = sprites.get(key);
    if (known) return known;
    const size = boxOf(kind), sharp = 4;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size * sharp;
    const ctx = canvas.getContext('2d');
    sprites.set(key, canvas);
    if (!ctx) return canvas;
    ctx.scale(sharp, sharp);
    ctx.translate(size / 2, size / 2);
    const colour = `rgb(${TINTS[tint]})`, clear = `rgb(${TINTS[tint]} / 0)`;
    const blob = (rx: number, ry: number, stops: [number, string][]) => {
        ctx.save();
        ctx.scale(rx, ry);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        stops.forEach(([at, c]) => g.addColorStop(at, c));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    };
    const half = size / 2;
    if (flare) {
        // Four points, and a small bright middle.
        blob(half, half * 0.07, [[0, colour], [1, clear]]);
        blob(half * 0.07, half, [[0, colour], [1, clear]]);
        blob(3.74, 3.74, [[0, '#fff'], [0.21, '#fff'], [0.375, colour], [1, clear]]);
    } else {
        blob(half, half, [[0, '#fff'], [0.2, '#fff'], [0.37, colour], [0.99, clear]]);
    }
    return canvas;
}

interface Band { canvas: HTMLCanvasElement; top: number; stars: Star[]; paint(seconds: number | null): void }

const showing = new Set<Band>();
let raf = 0;
let last = 0;

function tick(now: number) {
    raf = requestAnimationFrame(tick);
    if (now - last < FRAME - 4) return;
    last = now;
    for (const band of showing) band.paint(now / 1000);
}

function show(band: Band, on: boolean) {
    if (on) showing.add(band);
    else showing.delete(band);
    if (showing.size && !raf) raf = requestAnimationFrame(tick);
    if (!showing.size && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
    }
}

/** How close to the screen, in px, a canvas has to be to get painted. */
const NEAR = 150;

/** Fill `host` with blinking stars until the returned function is called. `still` paints them once, all lit. */
export function mountStars(host: HTMLElement, seed: number, still: boolean): () => void {
    let bands: Band[] = [];
    let width = 0, height = 0;

    const light = (band: Band, on: boolean) => {
        const { canvas } = band, k = Math.min(window.devicePixelRatio || 1, 2);
        // No memory for canvases that are off screen.
        canvas.width = on ? Math.round(canvas.offsetWidth * k) : 0;
        canvas.height = on ? Math.round(canvas.offsetHeight * k) : 0;
        if (on) band.paint(still ? null : performance.now() / 1000);
        if (!still) show(band, on);
    };
    const seen = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
            const band = bands.find(b => b.canvas === target);
            if (band) light(band, isIntersecting);
        }
    }, { rootMargin: `${NEAR}px 0px` });

    const clear = () => {
        seen.disconnect();
        bands.forEach(band => {
            show(band, false);
            band.canvas.remove();
        });
        bands = [];
    };

    const lay = () => {
        const w = host.offsetWidth, h = host.offsetHeight;
        if (w === width && h === height) return;
        width = w;
        height = h;
        clear();
        if (!w || !h) return;
        const stars = starsFor(seed, w, h);
        for (let top = 0; top < h; top += BAND) {
            const tall = Math.min(BAND, h - top);
            const canvas = document.createElement('canvas');
            canvas.style.cssText = `position:absolute;left:0;top:${top}px;width:${w}px;height:${tall}px`;
            const ctx = canvas.getContext('2d');
            const band: Band = {
                canvas, top,
                // A flare reaches 17px at most, so one near an edge belongs to both canvases.
                stars: stars.filter(s => s.y > top - 17 && s.y < top + tall + 17),
                paint(seconds) {
                    if (!ctx || !canvas.width) return;
                    const k = canvas.width / w;
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                    for (const s of this.stars) {
                        const light = seconds === null ? 1 : brightness(s.kind, ((seconds + s.wait) / s.pace) % 1);
                        // Flares also grow as they brighten.
                        const grow = s.kind === 'flare' && seconds !== null ? 0.5 + ((light - 0.2) / 0.8) * 0.65 : 1;
                        const size = boxOf(s.kind) * s.scale * grow;
                        ctx.globalAlpha = light;
                        ctx.drawImage(spriteOf(s), (s.x - size / 2) * k, (s.y - top - size / 2) * k, size * k, size * k);
                    }
                },
            };
            bands.push(band);
            host.append(canvas);
            // Now rather than when the observer reports, a frame later: resizing must not blink the stars out.
            const { top: y, bottom } = canvas.getBoundingClientRect();
            if (bottom > -NEAR && y < window.innerHeight + NEAR) light(band, true);
            seen.observe(canvas);
        }
    };

    const sizes = new ResizeObserver(lay);
    sizes.observe(host);
    return () => {
        sizes.disconnect();
        clear();
    };
}
