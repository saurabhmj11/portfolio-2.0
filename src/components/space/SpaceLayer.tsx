import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useInView, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { starTile } from '../../utils/starTile';
import { mulberry32 } from '../../utils/random';
import { phaseName } from '../../utils/sky';
import { animate, reachOf, skyNow, type Globe, type Rocks, type WorldName } from './planetRenderer';
import ice from '../../assets/space/ice.webp';
import ringed from '../../assets/space/ringed.webp';
import rust from '../../assets/space/rust.webp';
import moon from '../../assets/space/moon.webp';
import blue from '../../assets/space/blue.webp';

const PLANETS: Record<WorldName, string> = { ice, ringed, rust, moon, blue };

const STARS = `${starTile(613, 46, 3, 1.5)}, ${starTile(421, 40, 8, 0.8)}`;

/** Hot blue, white and cool orange stars. */
const STAR_TINTS = ['#ffffff', '#ffffff', '#bfd4ff', '#9dbdff', '#ffd9ae'];

interface SpaceLayerProps {
    /** Changes which part of the sky shows, so neighbouring sections differ. */
    seed: number;
    /** Overall strength of the stars. Lower it behind long text. */
    stars?: number;
    /** What the journey passes here: planets, a comet and so on. */
    children?: ReactNode;
}

/**
 * The sky behind a section. The hero's rocket leaves home and the rest of the
 * page is the trip, so every section shares these stars and passes one thing
 * of its own. Purely decorative: it sits under the content (the section needs
 * `relative isolate` or its own z-index) and never takes clicks.
 */
const SpaceLayer = ({ seed, stars = 0.8, children }: SpaceLayerProps) => {
    const ref = useRef<HTMLDivElement>(null);
    const near = useInView(ref, { margin: '100px' });
    const [count, setCount] = useState(10);
    const rnd = mulberry32(seed);

    // As many blinking stars as the section has room for.
    useEffect(() => {
        const layer = ref.current;
        if (!layer || typeof ResizeObserver === 'undefined') return;
        const sizes = new ResizeObserver(() => setCount(Math.round(Math.min(56, Math.max(10, layer.offsetWidth * layer.offsetHeight / 48000)))));
        sizes.observe(layer);
        return () => sizes.disconnect();
    }, []);

    return (
        <div ref={ref} aria-hidden="true" data-near={near} className="space-layer absolute inset-0 -z-10 overflow-hidden pointer-events-none">
            <div
                className="absolute inset-0"
                style={{ backgroundImage: STARS, backgroundPosition: `${seed * 97}px ${seed * 61}px, ${seed * 53}px ${seed * 139}px`, opacity: stars }}
            />
            <div style={{ opacity: Math.min(1, stars + 0.15) }}>
                {Array.from({ length: count }, (_, i) => {
                    const kind = i % 9 === 4 ? 'space-star-flare' : i % 3 === 0 ? 'space-star-flicker' : '';
                    const [x, y, wait, size, pace, tint] = Array.from({ length: 6 }, rnd);
                    return (
                        <span
                            key={i}
                            className={`space-star ${kind}`}
                            style={{
                                left: `${(2 + x * 96).toFixed(1)}%`, top: `${(1 + y * 98).toFixed(2)}%`, scale: (0.55 + size * 0.75).toFixed(2),
                                color: STAR_TINTS[Math.floor(tint * STAR_TINTS.length)],
                                animationDuration: `${(2.4 + pace * 4.5).toFixed(1)}s`, animationDelay: `${(-wait * 7).toFixed(1)}s`,
                            }}
                        />
                    );
                })}
            </div>
            <span className="space-shooting" style={{ left: `${(35 + rnd() * 55).toFixed(0)}%`, top: `${(4 + rnd() * 40).toFixed(0)}%`, animationDelay: `${(3 + rnd() * 7).toFixed(1)}s` }} />
            {children}
        </div>
    );
};

/** Canvas pixels per CSS pixel: sharp, but never more than a million to fill. */
const density = (width: number, height: number) => Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(1e6 / Math.max(1, width * height)));

/** What the real one looks like at the moment. */
const today = (name: WorldName) => {
    const { moon, mars } = skyNow().sky;
    if (name === 'moon') {
        const phase = phaseName(moon);
        return `The Moon today: ${phase.toLowerCase()}${phase.includes('eclipse') ? '' : `, ${Math.round(moon.lit * 100)}% lit`}`;
    }
    if (name === 'rust') return `Mars today: ${Math.round(mars.lit * 100)}% lit`;
    return null;
};

/**
 * A globe turning on its axis, drifting slower than the page. Size and place it
 * with `className`. A still picture holds its place until the live one is ready,
 * and stays where there is no WebGL.
 */
export const Planet = ({ name, className, drift = 70, caption = false }: { name: WorldName; className: string; drift?: number; caption?: boolean }) => {
    const box = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const reduced = useReducedMotion();
    const near = useInView(box, { margin: '120px' });
    const [live, setLive] = useState(false);
    const { scrollYProgress } = useScroll({ target: box, offset: ['start end', 'end start'] });
    const y = useTransform(scrollYProgress, [0, 1], [-drift, drift]);

    useEffect(() => {
        const el = box.current, canvas = canvasRef.current, layer = el?.closest<HTMLElement>('.space-layer');
        if (!near || !el || !canvas || !layer) return;
        let stop: (() => void) | null = null;
        let place = {};
        const halt = () => {
            stop?.();
            stop = null;
        };
        const globe: Globe = {
            canvas, width: 0, height: 0, world: name, x: 0, y: 0, radius: 0, push: 0,
            drawn: () => {
                Object.assign(canvas.style, place);
                setLive(true);
                if (reduced) halt(); // one frame is enough
            },
            gone: () => {
                stop = null;
                setLive(false);
            },
        };

        // The horizons are far wider than the screen: only cover what can be seen.
        const fit = () => {
            const a = el.getBoundingClientRect(), b = layer.getBoundingClientRect();
            const zoom = a.width / (el.offsetWidth || 1) || 1;
            const size = el.offsetWidth, { share, reach } = reachOf(name);
            const left = (a.left - b.left) / zoom, top = (a.top - b.top) / zoom, spare = (reach - 1) * size / 2;
            const x0 = Math.max(-spare, -left), x1 = Math.min(size + spare, layer.offsetWidth - left);
            const y0 = Math.max(-spare, -top - drift), y1 = Math.min(size + spare, layer.offsetHeight - top + drift);
            const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), k = density(w, h);
            place = { left: `${x0}px`, top: `${y0}px`, width: `${w}px`, height: `${h}px` };
            globe.width = Math.round(w * k);
            globe.height = Math.round(h * k);
            globe.x = (size / 2 - x0) * k;
            globe.y = (size / 2 - y0) * k;
            globe.radius = (size / 2) * share * k;
            stop ??= animate(globe);
            if (!stop) setLive(false);
        };
        const sizes = new ResizeObserver(fit);
        sizes.observe(el);
        sizes.observe(layer);
        // Scrolling gives it a gentle push.
        const turn = scrollYProgress.on('change', v => { globe.push = reduced ? 0 : v * 0.12; });
        globe.push = reduced ? 0 : scrollYProgress.get() * 0.12;
        return () => {
            turn();
            sizes.disconnect();
            halt();
        };
    }, [near, name, drift, reduced, scrollYProgress]);

    return (
        <div ref={box} className={`absolute aspect-square ${className}`}>
            <motion.div className="relative w-full h-full" style={reduced || !drift ? undefined : { y }}>
                <img src={PLANETS[name]} alt="" loading="lazy" decoding="async" draggable={false} className={`w-full h-full transition-opacity duration-700 ${live ? 'opacity-0' : ''}`} />
                <canvas ref={canvasRef} className={`absolute max-w-none transition-opacity duration-700 ${live ? '' : 'opacity-0'}`} />
                {/* The still has a fixed phase, so only the live globe gets a caption. */}
                {caption && live && <p className="hidden md:block absolute top-full inset-x-0 text-center text-xs text-white/60 whitespace-nowrap">{today(name)}</p>}
            </motion.div>
        </div>
    );
};

/** A big rock and the smaller ones travelling with it, tumbling across the section. */
const Drifters = ({ seed, top, seconds, size, back }: { seed: number; top: number; seconds: number; size: number; back: boolean }) => {
    const ref = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const near = useInView(ref, { margin: '60px' });

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!near || !canvas) return;
        const k = Math.min(window.devicePixelRatio || 1, 2);
        const rnd = mulberry32(seed);
        const subject: Rocks = {
            canvas,
            width: Math.round(size * 2.4 * k),
            height: Math.round(size * k),
            rocks: [
                { x: 0.55, y: 0.52, size: 0.34, seed: rnd() * 9, turn: 7 + rnd() * 6 },
                { x: 1.25 + rnd() * 0.2, y: 0.24 + rnd() * 0.1, size: 0.11, seed: rnd() * 9, turn: 3 + rnd() * 3 },
                { x: 1.5 + rnd() * 0.2, y: 0.68 + rnd() * 0.1, size: 0.15, seed: rnd() * 9, turn: 4 + rnd() * 4 },
                { x: 2.1 + rnd() * 0.15, y: 0.42 + rnd() * 0.2, size: 0.07, seed: rnd() * 9, turn: 2 + rnd() * 2 },
            ].map(r => back ? r : { ...r, x: 2.4 - r.x }), // the big one leads, whichever way they go
        };
        return animate(subject) ?? undefined;
    }, [near, seed, size, back]);

    return (
        <div ref={ref} className="space-drift" style={{ top: `${top}%`, animationDuration: `${seconds}s`, animationDelay: `${(-((seed * 0.37) % 1) * seconds).toFixed(1)}s`, animationDirection: back ? 'reverse' : 'normal' }}>
            <canvas ref={canvasRef} style={{ width: size * 2.4, height: size }} />
        </div>
    );
};

/** Asteroids passing through. `count` lanes, spread down the section. */
export const Asteroids = ({ seed, count = 2 }: { seed: number; count?: number }) => {
    const reduced = useReducedMotion();
    const rnd = mulberry32(seed * 31);
    if (reduced) return null;
    return (
        <>
            {Array.from({ length: count }, (_, i) => (
                <Drifters key={i} seed={seed * 10 + i} top={((i + 0.15 + rnd() * 0.6) / count) * 92} seconds={26 + rnd() * 22} size={34 + rnd() * 42} back={i % 2 === 1} />
            ))}
        </>
    );
};

/** The Plough, star by star: [x, y, size]. */
const PLOUGH = [[8, 40, 2.6], [74, 22, 2.2], [122, 46, 2.3], [178, 66, 1.8], [196, 116, 2.4], [284, 124, 2.4], [300, 58, 3]];
const PLOUGH_LINES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]];

/** A constellation that draws itself when it comes into view. */
export const Constellation = ({ className }: { className: string }) => (
    <motion.svg viewBox="0 0 310 134" fill="none" className={`absolute overflow-visible ${className}`} initial="off" whileInView="on" viewport={{ once: true, amount: 0.6 }}>
        {PLOUGH_LINES.map(([a, b], i) => (
            <motion.path
                key={i}
                d={`M${PLOUGH[a][0]} ${PLOUGH[a][1]} L${PLOUGH[b][0]} ${PLOUGH[b][1]}`}
                stroke="#93c5fd" strokeOpacity="0.4" strokeWidth="0.8"
                variants={{ off: { pathLength: 0, opacity: 0 }, on: { pathLength: 1, opacity: 1, transition: { delay: 0.2 + i * 0.22, duration: 0.4 } } }}
            />
        ))}
        {PLOUGH.map(([x, y, r], i) => (
            <g key={i} className="space-plough" style={{ animationDelay: `${-i * 0.9}s` }}>
                <circle cx={x} cy={y} r={r * 3.2} fill="#93c5fd" opacity="0.14" />
                <circle cx={x} cy={y} r={r} fill="#eff6ff" />
            </g>
        ))}
    </motion.svg>
);

/** Crosses the sky once each time its section comes into view. */
export const Comet = ({ className }: { className: string }) => <span className={`space-comet absolute ${className}`} />;

/** A small satellite crossing slowly, with a blinking beacon. */
export const Satellite = ({ className }: { className: string }) => (
    <div className={`space-satellite absolute ${className}`}>
        <svg viewBox="0 0 92 44" width="92" height="44" fill="none">
            <defs>
                <linearGradient id="space-panel" x1="0" y1="0" x2="1" y2="1">
                    <stop stopColor="#3b82f6" /><stop offset="1" stopColor="#1e2f6b" />
                </linearGradient>
            </defs>
            {[2, 62].map(x => (
                <g key={x}>
                    <rect x={x} y="12" width="28" height="16" rx="1" fill="url(#space-panel)" stroke="#8fb4ff" strokeWidth="0.6" />
                    <path d={`M${x + 7} 12v16M${x + 14} 12v16M${x + 21} 12v16M${x} 20h28`} stroke="#8fb4ff" strokeOpacity="0.5" strokeWidth="0.5" />
                </g>
            ))}
            <path d="M30 20h32" stroke="#cbd5e1" strokeWidth="1.4" />
            <rect x="38" y="11" width="16" height="18" rx="2" fill="#cbd5e1" />
            <rect x="38" y="11" width="6" height="18" rx="2" fill="#f1f5f9" />
            <path d="M46 29v4M39 33q7 7 14 0z" stroke="#e2e8f0" strokeWidth="1" fill="#94a3b8" />
            <circle className="space-beacon" cx="46" cy="8" r="1.8" fill="#f472b6" />
        </svg>
    </div>
);

export default SpaceLayer;
