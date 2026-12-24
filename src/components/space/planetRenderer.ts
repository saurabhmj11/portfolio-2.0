/**
 * Live globes. One small WebGL context is shared by every planet on the page:
 * browsers only allow a handful, and the ships and 3D scenes need theirs. Each
 * visible planet is drawn there in turn and copied onto its own plain canvas.
 */
import iceMap from '../../assets/space/ice-map.webp';
import ringedMap from '../../assets/space/ringed-map.webp';
import rustMap from '../../assets/space/rust-map.webp';
import moonMap from '../../assets/space/moon-map.webp';
import blueMap from '../../assets/space/blue-map.webp';
import { axesFor, moonAt, unit, type Vec3 } from '../../utils/orbit';
import { daylight, skyAt } from '../../utils/sky';
import { FRAGMENT, ROCK_FRAGMENT, VERTEX } from './planetShader';

interface World {
    map: string;
    /** Turned in the screen plane, and tipped towards the viewer (radians). */
    tilt: number;
    lean: number;
    light: Vec3;
    /** The real body this is, lit and leaning as it looks from Earth now. */
    real?: 'moon' | 'mars' | 'saturn' | 'earth';
    air: Vec3;
    glow: number;
    /** Seconds for one turn. */
    day: number;
    bump: number;
    clouds?: boolean;
    grain?: number;
    flow?: number;
    ring?: boolean;
    /** The globe's radius as a share of half its box, as in the still picture. */
    share?: number;
    /** Little moons: distance and size in planet radii, seconds per lap. */
    moons?: { far: number; size: number; lap: number; start: number }[];
}

export const WORLDS = {
    // The two horizons turn over their top edge, so the ground rolls towards you.
    ice: { map: iceMap, tilt: -1.25, lean: 0, light: [0.15, 1, 0.32], air: [0.65, 0.71, 0.99], glow: 0.9, day: 260, bump: 1.6, grain: 0.35 },
    blue: { map: blueMap, real: 'earth', tilt: -1.2, lean: 0, light: [-0.35, 1, 0.3], air: [0.38, 0.65, 0.98], glow: 1, day: 280, bump: 1.1, grain: 0.3, clouds: true },
    ringed: {
        map: ringedMap, real: 'saturn', tilt: 0.38, lean: 0.27, light: [-0.8, 0.5, 0.55], air: [0.96, 0.82, 0.66], glow: 0.35, day: 46, bump: 0, flow: 0.004, ring: true, share: 0.5,
        moons: [{ far: 2.12, size: 0.085, lap: 34, start: 0.62 }, { far: 1.62, size: 0.05, lap: 21, start: 0.2 }],
    },
    rust: {
        map: rustMap, real: 'mars', tilt: 0.3, lean: 0.18, light: [-0.8, 0.55, 0.45], air: [0.99, 0.72, 0.45], glow: 0.55, day: 38, bump: 1.4,
        moons: [{ far: 1.42, size: 0.085, lap: 24, start: 0.55 }],
    },
    moon: { map: moonMap, real: 'moon', tilt: 0, lean: 0, light: [-0.85, 0.4, 0.4], air: [0.8, 0.84, 0.88], glow: 0, day: 90, bump: 2.4 },
} satisfies Record<string, World>;

/** How much of its box a globe fills, and how far its air or moons reach beyond that. */
export function reachOf(name: WorldName) {
    const world: World = WORLDS[name];
    const share = world.share ?? 0.86;
    // The Moon keeps room for the Sun's corona, for the days it covers the Sun.
    const far = Math.max(world.ring ? 2 : name === 'moon' ? 1.6 : 1.17, ...(world.moons ?? []).map(m => m.far + m.size + 0.02));
    return { share, reach: share * far };
}

export type WorldName = keyof typeof WORLDS;

/** Something the engine keeps drawing onto a plain canvas. */
interface Subject {
    canvas: HTMLCanvasElement;
    /** Wanted size in pixels. Applied together with the next frame, so a resize never shows an empty canvas. */
    width: number;
    height: number;
    /** Called after each frame that reached the canvas. */
    drawn?: () => void;
    /** Called when WebGL is gone for good: show something else. */
    gone?: () => void;
}

export interface Globe extends Subject {
    world: WorldName;
    /** Centre (from the top left) and radius, in canvas pixels. */
    x: number;
    y: number;
    radius: number;
    /** Extra turn from scrolling, in turns. */
    push: number;
}

export interface Rocks extends Subject {
    /** Centre and size as shares of the canvas height; `turn` in seconds. */
    rocks: { x: number; y: number; size: number; seed: number; turn: number }[];
}

const FRAME = 1000 / 30;

/** `?sky=2028-12-31T16:52Z` shows another moment, such as an eclipse. */
const asked = typeof window === 'undefined' ? NaN : Date.parse(new URLSearchParams(window.location.search).get('sky') ?? '');
export const skyDate = () => Number.isNaN(asked) ? new Date() : new Date(asked);

let seen = { minute: -1, sky: skyAt(new Date(0)), day: [0, 1, 0] as Vec3 };
/** The sky now. It changes slowly, so once a minute is plenty. */
export function skyNow() {
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== seen.minute) seen = { minute, sky: skyAt(skyDate()), day: daylight(skyDate()) };
    return seen;
}

/** How a world is lit and leans at the moment. */
function poseOf(world: World): { light: Vec3; tilt: number; lean: number } {
    const { sky, day } = skyNow();
    if (world.real === 'earth') return { light: day, tilt: world.tilt, lean: world.lean };
    if (!world.real) return world;
    const look = sky[world.real];
    // A ring seen exactly edge-on would vanish and divide by zero.
    return world.ring && Math.abs(look.lean) < 0.035 ? { ...look, lean: look.lean < 0 ? -0.035 : 0.035 } : look;
}

interface Engine {
    /** Draws everything in one pass. Returns what reached its canvas. */
    draw(subjects: Iterable<Globe | Rocks>, seconds: number): (Globe | Rocks)[];
    forget(world: WorldName): void;
    /** Lost its context, or its shaders turned out not to work here. */
    broken(): boolean;
    dispose(): void;
}

function createEngine(): Engine | null {
    const canvas = document.createElement('canvas');
    // Refuses slow software rendering: the still pictures look better than a slideshow.
    const gl = canvas.getContext('webgl2', {
        alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true,
    });
    if (!gl) return null;
    // Where possible, let the driver compile in the background instead of holding up the scroll.
    const background = gl.getExtension('KHR_parallel_shader_compile');
    const drop = () => gl.getExtension('WEBGL_lose_context')?.loseContext();

    const build = (fragment: string) => {
        const program = gl.createProgram()!;
        for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
        }
        gl.bindAttribLocation(program, 0, 'aPos');
        gl.linkProgram(program);
        const names = new Map<string, WebGLUniformLocation | null>();
        const at = (name: string) => {
            if (!names.has(name)) names.set(name, gl.getUniformLocation(program, name));
            return names.get(name)!;
        };
        let state: 'compiling' | 'ready' | 'failed' = 'compiling';
        return {
            state: () => {
                if (state !== 'compiling' || (background && !gl.getProgramParameter(program, background.COMPLETION_STATUS_KHR))) return state;
                state = gl.getProgramParameter(program, gl.LINK_STATUS) ? 'ready' : 'failed';
                if (import.meta.env.DEV && state === 'failed') console.warn('Space shader:', gl.getProgramInfoLog(program));
                return state;
            },
            use: () => gl.useProgram(program),
            one: (name: string, v: number) => gl.uniform1f(at(name), v),
            two: (name: string, x: number, y: number) => gl.uniform2f(at(name), x, y),
            four: (name: string, v: [number, number, number, number]) => gl.uniform4f(at(name), ...v),
            three: (name: string, v: readonly number[]) => gl.uniform3f(at(name), v[0], v[1], v[2]),
        };
    };
    const planet = build(FRAGMENT);
    const rock = build(ROCK_FRAGMENT);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const maps = new Map<WorldName, { texture: WebGLTexture | null; width: number }>();
    const load = (world: WorldName) => {
        const entry: { texture: WebGLTexture | null; width: number } = { texture: null, width: 1 };
        maps.set(world, entry);
        // Decoded off the main thread, so handing it to the GPU doesn't hold up the scroll.
        const bitmap = () => fetch(WORLDS[world].map).then(r => r.blob()).then(b => createImageBitmap(b));
        const image = async () => {
            const img = new Image();
            img.src = WORLDS[world].map;
            await img.decode();
            return img;
        };
        bitmap().catch(image).then(img => {
            const free = () => { if ('close' in img) img.close(); };
            if (maps.get(world) !== entry || gl.isContextLost()) return free();
            entry.texture = gl.createTexture();
            entry.width = img.width;
            gl.bindTexture(gl.TEXTURE_2D, entry.texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
            free();
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        }).catch(() => { /* the still picture stays */ });
    };
    const ready = (world: WorldName) => {
        if (!maps.has(world)) load(world);
        return maps.get(world)!.texture !== null;
    };

    /** The part of the canvas that belongs to what is being drawn. */
    let within = { base: 0, width: 0, height: 0 };
    /** Only touch the pixels around this circle, and never a neighbour's. */
    const clip = (x: number, y: number, reach: number) => {
        const x0 = Math.max(0, Math.floor(x - reach)), x1 = Math.min(within.width, Math.ceil(x + reach));
        const y0 = Math.max(within.base, Math.floor(y - reach)), y1 = Math.min(within.base + within.height, Math.ceil(y + reach));
        gl.scissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
    };

    const sphere = (name: WorldName, x: number, y: number, radius: number, pose: { light: Vec3; tilt: number; lean: number }, spin: number, seconds: number, ours = false) => {
        const w: World = WORLDS[name];
        const map = maps.get(name)!;
        const { X, Y, Z } = axesFor(pose.tilt, pose.lean);
        const moon = ours ? skyNow().sky.moon : null;
        const lod = Math.max(0, Math.log2(map.width / (Math.PI * 2 * radius)));
        planet.use();
        gl.bindTexture(gl.TEXTURE_2D, map.texture);
        clip(x, y, radius * (w.ring ? 2.05 : ours ? 1.62 : 1.2));
        planet.two('uCenter', x, y);
        planet.one('uRadius', radius);
        planet.three('uAxisX', X);
        planet.three('uAxisY', Y);
        planet.three('uAxisZ', Z);
        planet.three('uLight', unit(pose.light));
        planet.three('uAir', w.air);
        planet.one('uGlow', w.glow);
        planet.one('uSpin', spin % 1);
        planet.one('uCloudSpin', (seconds / 900) % 1);
        planet.one('uTime', seconds % 3600);
        planet.one('uBump', w.bump);
        planet.one('uClouds', w.clouds ? 1 : 0);
        planet.one('uGrain', w.grain ?? 0);
        planet.one('uFlow', w.flow ?? 0);
        planet.one('uRing', w.ring ? 1 : 0);
        planet.one('uAirless', w.glow ? 0 : 1);
        planet.one('uEarthshine', moon ? 1 - moon.lit : 0);
        planet.four('uShadow', moon ? [moon.shadow.x, moon.shadow.y, moon.shadow.umbra, moon.shadow.penumbra] : [99, 0, 1, 2]);
        planet.one('uCorona', moon ? moon.solarEclipse : 0);
        planet.one('uTexel', 2 ** lod / map.width);
        planet.one('uLod', lod);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const drawGlobe = (globe: Globe, base: number, seconds: number) => {
        const world: World = WORLDS[globe.world];
        const y = base + globe.height - globe.y;
        const pose = poseOf(world);
        const { X, Z } = axesFor(pose.tilt, pose.lean);
        // The Moon always shows us the same face; everything else turns.
        const ours = globe.world === 'moon';
        const spin = ours ? -skyNow().sky.moon.facing : seconds / world.day + globe.push;
        const moons = (world.moons ?? []).map(m => ({ m, p: moonAt(X, Z, m.far, seconds / m.lap + m.start) }));
        const moon = ({ m, p }: (typeof moons)[number]) =>
            sphere('moon', globe.x + p[0] * globe.radius, y + p[1] * globe.radius, m.size * globe.radius, pose, seconds / m.lap, seconds);
        moons.filter(({ p }) => p[2] < 0).forEach(moon);
        sphere(globe.world, globe.x, y, globe.radius, pose, spin, seconds, ours);
        moons.filter(({ p }) => p[2] >= 0).forEach(moon);
    };

    const drawRocks = (subject: Rocks, base: number, seconds: number) => {
        const h = subject.height;
        rock.use();
        rock.three('uLight', unit([-0.7, 0.6, 0.45]));
        for (const r of subject.rocks) {
            // Real asteroids tumble: the axis they turn round is itself turning.
            const a = (seconds / r.turn) * Math.PI * 2 + r.seed;
            const { X, Y, Z } = axesFor(a * 0.31 + r.seed, Math.sin(a * 0.17) * 0.8);
            const c = Math.cos(a), s = Math.sin(a);
            clip(r.x * h, base + h - r.y * h, r.size * h * 1.31);
            rock.two('uCenter', r.x * h, base + h - r.y * h);
            rock.one('uRadius', r.size * h);
            rock.three('uAxisX', X.map((v, i) => v * c + Z[i] * s));
            rock.three('uAxisY', Y);
            rock.three('uAxisZ', Z.map((v, i) => v * c - X[i] * s));
            rock.one('uSeed', r.seed * 7.3);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
    };

    const canDraw = (subject: Globe | Rocks) => {
        if (!subject.width || !subject.height) return false;
        if ('rocks' in subject) return rock.state() === 'ready';
        const moons = 'moons' in WORLDS[subject.world];
        const loaded = [ready(subject.world), !moons || ready('moon')];
        return !loaded.includes(false) && planet.state() === 'ready';
    };

    /** Frames in a row that would have fitted a canvas half the size. */
    let roomy = 0;
    const draw = (all: Iterable<Globe | Rocks>, seconds: number) => {
        // Stacked on top of each other, so that one copy of the WebGL canvas serves them all.
        let width = 0, height = 0;
        const stack: { subject: Globe | Rocks; base: number }[] = [];
        for (const subject of all) {
            if (!canDraw(subject)) continue;
            stack.push({ subject, base: height });
            width = Math.max(width, subject.width);
            height += subject.height;
        }
        if (!stack.length) return [];
        // Resizing is slow, so grow at once but shrink only when a big planet is long gone.
        roomy = width * height * 2 < canvas.width * canvas.height ? roomy + 1 : 0;
        const shrink = roomy > 45;
        if (shrink) roomy = 0;
        if (canvas.width < width || (shrink && canvas.width > width)) canvas.width = width;
        if (canvas.height < height || (shrink && canvas.height > height)) canvas.height = height;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.disable(gl.SCISSOR_TEST);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.SCISSOR_TEST);
        for (const { subject, base } of stack) {
            within = { base, width: subject.width, height: subject.height };
            if ('rocks' in subject) drawRocks(subject, base, seconds);
            else drawGlobe(subject, base, seconds);
        }
        return stack.filter(({ subject: { canvas: target, width: w, height: h }, base }) => {
            const ctx = target.getContext('2d');
            if (!ctx) return false;
            if (target.width !== w) target.width = w;
            if (target.height !== h) target.height = h;
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(canvas, 0, canvas.height - base - h, w, h, 0, 0, w, h);
            return true;
        }).map(({ subject }) => subject);
    };

    return {
        draw,
        forget(world) {
            const map = maps.get(world);
            maps.delete(world);
            if (map?.texture) gl.deleteTexture(map.texture);
        },
        broken: () => gl.isContextLost() || planet.state() === 'failed' || rock.state() === 'failed',
        dispose: drop,
    };
}

const subjects = new Set<Globe | Rocks>();
let engine: Engine | null = null;
let failed = 0;
let raf = 0;
let last = 0;
let closing = 0;

/** Rust and the ringed world borrow the moon's map for their own small moons. */
const uses = (subject: Globe | Rocks, world: WorldName) =>
    'world' in subject && (subject.world === world || (world === 'moon' && 'moons' in WORLDS[subject.world]));

/** After two failures, stop asking: this browser keeps the still pictures. */
function start() {
    if (engine || failed >= 2) return;
    engine = createEngine();
    if (!engine) failed++;
}

function tick(now: number) {
    raf = requestAnimationFrame(tick);
    if (now - last < FRAME - 4) return;
    last = now;
    if (engine?.broken()) {
        failed++;
        engine.dispose();
        engine = null;
        start();
    }
    if (!engine) {
        cancelAnimationFrame(raf);
        raf = 0;
        const left = [...subjects];
        subjects.clear();
        left.forEach(subject => subject.gone?.());
        return;
    }
    for (const subject of engine.draw(subjects, now / 1000)) subject.drawn?.();
}

/** Keep something moving until the returned function is called. Null: no WebGL here. */
export function animate(subject: Globe | Rocks): (() => void) | null {
    clearTimeout(closing);
    start();
    if (!engine) return null;
    subjects.add(subject);
    if (!raf) raf = requestAnimationFrame(tick);
    return () => {
        subjects.delete(subject);
        // Free the big maps once passed, but not straight away: people scroll back, and loading them again costs a frame.
        if ('world' in subject) window.setTimeout(() => {
            if (![...subjects].some(s => uses(s, subject.world))) engine?.forget(subject.world);
        }, 60000);
        if (subjects.size) return;
        cancelAnimationFrame(raf);
        raf = 0;
        // Give the context back if nothing comes along for a while.
        clearTimeout(closing);
        closing = window.setTimeout(() => {
            engine?.dispose();
            engine = null;
        }, 60000);
    };
}
