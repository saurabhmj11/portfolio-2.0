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
import { FRAGMENT, ROCK_FRAGMENT, VERTEX } from './planetShader';

interface World {
    map: string;
    /** Turned in the screen plane, and tipped towards the viewer (radians). */
    tilt: number;
    lean: number;
    light: Vec3;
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
    blue: { map: blueMap, tilt: -1.2, lean: 0, light: [-0.35, 1, 0.3], air: [0.38, 0.65, 0.98], glow: 1, day: 280, bump: 1.1, grain: 0.3, clouds: true },
    ringed: {
        map: ringedMap, tilt: 0.38, lean: 0.27, light: [-0.8, 0.5, 0.55], air: [0.96, 0.82, 0.66], glow: 0.35, day: 46, bump: 0, flow: 0.004, ring: true, share: 0.5,
        moons: [{ far: 2.12, size: 0.085, lap: 34, start: 0.62 }, { far: 1.62, size: 0.05, lap: 21, start: 0.2 }],
    },
    rust: {
        map: rustMap, tilt: 0.3, lean: 0.18, light: [-0.8, 0.55, 0.45], air: [0.99, 0.72, 0.45], glow: 0.55, day: 38, bump: 1.4,
        moons: [{ far: 1.42, size: 0.085, lap: 24, start: 0.55 }],
    },
    moon: { map: moonMap, tilt: 0.12, lean: 0.08, light: [-0.85, 0.4, 0.4], air: [0.8, 0.84, 0.88], glow: 0, day: 90, bump: 2.4 },
} satisfies Record<string, World>;

/** How much of its box a globe fills, and how far its air or moons reach beyond that. */
export function reachOf(name: WorldName) {
    const world: World = WORLDS[name];
    const share = world.share ?? 0.86;
    const far = Math.max(world.ring ? 2 : 1.17, ...(world.moons ?? []).map(m => m.far + m.size + 0.02));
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

interface Engine {
    draw(subject: Globe | Rocks, seconds: number): boolean;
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
        const img = new Image();
        img.src = WORLDS[world].map;
        img.decode().then(() => {
            if (maps.get(world) !== entry || gl.isContextLost()) return;
            entry.texture = gl.createTexture();
            entry.width = img.naturalWidth;
            gl.bindTexture(gl.TEXTURE_2D, entry.texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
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

    /** Draw into the lower left w by h pixels, then copy them to the subject. */
    const onto = ({ canvas: target, width: w, height: h }: Subject, paint: (h: number) => void) => {
        const ctx = target.getContext('2d');
        if (!w || !h || !ctx) return false;
        // Only ever grow: resizing throws the drawing buffer away.
        if (canvas.width < w) canvas.width = w;
        if (canvas.height < h) canvas.height = h;
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        paint(h);
        if (target.width !== w) target.width = w;
        if (target.height !== h) target.height = h;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
        return true;
    };

    const sphere = (name: WorldName, x: number, y: number, radius: number, light: Vec3, spin: number, seconds: number) => {
        const w: World = WORLDS[name];
        const map = maps.get(name)!;
        const { X, Y, Z } = axesFor(w.tilt, w.lean);
        const lod = Math.max(0, Math.log2(map.width / (Math.PI * 2 * radius)));
        planet.use();
        gl.bindTexture(gl.TEXTURE_2D, map.texture);
        planet.two('uCenter', x, y);
        planet.one('uRadius', radius);
        planet.three('uAxisX', X);
        planet.three('uAxisY', Y);
        planet.three('uAxisZ', Z);
        planet.three('uLight', unit(light));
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
        planet.one('uTexel', 2 ** lod / map.width);
        planet.one('uLod', lod);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const drawGlobe = (globe: Globe, seconds: number) => {
        const world: World = WORLDS[globe.world];
        const needed: WorldName[] = world.moons ? [globe.world, 'moon'] : [globe.world];
        if (needed.map(ready).includes(false) || planet.state() !== 'ready') return false;
        return onto(globe, h => {
            const y = h - globe.y;
            const { X, Z } = axesFor(world.tilt, world.lean);
            const moons = (world.moons ?? []).map(m => ({ m, p: moonAt(X, Z, m.far, seconds / m.lap + m.start) }));
            const moon = ({ m, p }: (typeof moons)[number]) =>
                sphere('moon', globe.x + p[0] * globe.radius, y + p[1] * globe.radius, m.size * globe.radius, world.light, seconds / m.lap, seconds);
            moons.filter(({ p }) => p[2] < 0).forEach(moon);
            sphere(globe.world, globe.x, y, globe.radius, world.light, seconds / world.day + globe.push, seconds);
            moons.filter(({ p }) => p[2] >= 0).forEach(moon);
        });
    };

    const drawRocks = (subject: Rocks, seconds: number) => rock.state() === 'ready' && onto(subject, h => {
        rock.use();
        rock.three('uLight', unit([-0.7, 0.6, 0.45]));
        for (const r of subject.rocks) {
            // Real asteroids tumble: the axis they turn round is itself turning.
            const a = (seconds / r.turn) * Math.PI * 2 + r.seed;
            const { X, Y, Z } = axesFor(a * 0.31 + r.seed, Math.sin(a * 0.17) * 0.8);
            const c = Math.cos(a), s = Math.sin(a);
            rock.two('uCenter', r.x * h, h - r.y * h);
            rock.one('uRadius', r.size * h);
            rock.three('uAxisX', X.map((v, i) => v * c + Z[i] * s));
            rock.three('uAxisY', Y);
            rock.three('uAxisZ', Z.map((v, i) => v * c - X[i] * s));
            rock.one('uSeed', r.seed * 7.3);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
    });

    return {
        draw: (subject, seconds) => 'rocks' in subject ? drawRocks(subject, seconds) : drawGlobe(subject, seconds),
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
    for (const subject of subjects) if (engine.draw(subject, now / 1000)) subject.drawn?.();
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
        // Free the big maps once passed, but not straight away: it may only have been resized.
        if ('world' in subject) window.setTimeout(() => {
            if (![...subjects].some(s => uses(s, subject.world))) engine?.forget(subject.world);
        }, 5000);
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
