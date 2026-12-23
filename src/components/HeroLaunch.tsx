import { useEffect, useRef, type RefObject } from 'react';
import { cancelFrame, frame } from 'framer-motion';
import gsap from 'gsap';
import useIsMobile from '../hooks/useIsMobile';
import { breakClock, destination, fly, shipView, smooth } from '../utils/heroLaunch';
import {
    buildScene, createDots, drawLaunch, lineBroken, paintLetters, shipInView, shipLight, shipPixels,
    type Dots, type LaunchScene, type Moment,
} from './heroLaunchCanvas';
import type { CareerShip } from './careerShipModel';

interface HeroLaunchProps {
    hero: RefObject<HTMLElement | null>;
    content: RefObject<HTMLElement | null>;
    headline: RefObject<HTMLElement | null>;
    /** The headline has started its entrance (the preloader has lifted). */
    ready: boolean;
    /** The page has nothing better to do, so the 3D ship can load. */
    idle: boolean;
}

/** Scroll (px) before anything happens, so a nudge doesn't start the launch. */
const START = 4;
/** Screen height changes up to this many px are a phone's address bar coming and going. */
const ADDRESS_BAR = 120;
/** Longest wait (s) for the headline's own entrance to finish before measuring it. */
const ENTRANCE_WAIT = 0.35;
/** Milliseconds per frame for preparing letters. */
const PAINT_BUDGET = 3;
/** Reload the ship at most this often if the GPU drops it. */
const RETRIES = 2;
/** Nose up. */
const UP = -Math.PI / 2;

/** The headline's entrance animations; tweens inside a timeline are run through the timeline. */
function entrances(headline: HTMLElement): gsap.core.Animation[] {
    const roots = gsap.getTweensOf(headline.querySelectorAll('.word, .hero-intro, .hero-connector'))
        .map((t): gsap.core.Animation => (t.parent && t.parent !== gsap.globalTimeline ? t.parent : t));
    return [...new Set(roots)].filter(a => a.progress() < 1);
}

/**
 * Scrolling down the hero launches a spaceship behind the headline; its blast
 * breaks every letter apart, and scrolling back puts them together again.
 * The real text stays in the page: it is only hidden while its copy is flying.
 * With reduced motion none of this runs.
 */
const HeroLaunch = ({ hero, content, headline, ready, idle }: HeroLaunchProps) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const shipRef = useRef<HTMLDivElement>(null);
    const loadRef = useRef<(() => void) | null>(null);
    const wakeRef = useRef<(() => void) | null>(null);
    const readyRef = useRef(ready);
    const isMobile = useIsMobile();

    // The page may already be scrolled when the entrance starts.
    useEffect(() => {
        readyRef.current = ready;
        if (ready) wakeRef.current?.();
    }, [ready]);

    // Have the ship waiting before the first scroll. Phones get a pause first, to stay responsive.
    useEffect(() => {
        const net = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
        if (!idle || !ready || net?.saveData) return;
        const timer = setTimeout(() => loadRef.current?.(), isMobile ? 1500 : 0);
        return () => clearTimeout(timer);
    }, [idle, ready, isMobile]);

    useEffect(() => {
        const heroEl = hero.current, contentEl = content.current, textEl = headline.current;
        const canvas = canvasRef.current, holder = shipRef.current;
        const ctx = canvas?.getContext('2d');
        if (!heroEl || !contentEl || !textEl || !canvas || !holder || !ctx) return;
        const mm = gsap.matchMedia();

        mm.add('(prefers-reduced-motion: no-preference)', () => {
            const scratch = document.createElement('canvas');
            let dots: Dots = createDots();
            let scene: LaunchScene | null = null;
            let ship: CareerShip | null = null;
            let shipSize = 0, shipDpr = 0;
            /** 0 to 1: eases the ship in if it arrives while the launch is running. */
            let shipIn = 1;
            let requested = false, gone = false, running = false;
            let losses = 0;
            /** Where the flight is; it trails the page a little. */
            let head = 0;
            let waited = 0;
            let time = 0;
            let lastScroll = -1;
            /** Seconds without scrolling, and time not yet drawn. */
            let still = 0, owed = 0;
            /** The launch is over and nothing needs drawing until the page scrolls back. */
            let spent = false;

            const letters = () => scene?.lines.flatMap(l => l.letters) ?? [];
            const showText = () => scene?.lines.forEach(l => { l.el.style.visibility = ''; });
            const clear = () => {
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                holder.style.visibility = 'hidden';
            };
            /** Back to the untouched hero. */
            const reset = () => {
                clear();
                showText();
                if (scene) {
                    // Hand the memory back now; phones are slow to reclaim canvases.
                    scene.sheet.removeEventListener('contextrestored', restore);
                    scene.sheet.width = scene.sheet.height = 0;
                }
                scene = null;
                spent = false;
                waited = 0;
                shipIn = 1;
                textEl.classList.remove('hero-launching');
            };
            const fitShip = () => {
                const size = scene?.ship.size ?? shipPixels(heroEl.clientWidth);
                const dpr = window.devicePixelRatio || 1;
                if (!ship || (size === shipSize && dpr === shipDpr)) return;
                ship.resize(size);
                shipSize = size;
                shipDpr = dpr;
            };

            /** Run the headline's entrance out quickly. True once its letters are where they will stay. */
            const settled = (dt: number, now: boolean) => {
                const left = entrances(textEl);
                for (const a of left) {
                    // A line below the reveal point hasn't started; don't let it start later.
                    a.scrollTrigger?.kill(false, true);
                    if (now || waited > ENTRANCE_WAIT) a.progress(1);
                    else a.timeScale(6).play();
                }
                waited += dt;
                return now || !left.length || waited > ENTRANCE_WAIT + dt;
            };
            const build = (): LaunchScene | null => {
                // Hold the headline's idle float still, or the copies wouldn't line up.
                textEl.classList.add('hero-launching');
                scene = buildScene(heroEl, contentEl, textEl);
                if (!scene) {
                    textEl.classList.remove('hero-launching');
                    return null;
                }
                canvas.width = Math.round(scene.w * scene.scale);
                canvas.height = Math.round(scene.h * scene.scale);
                scene.sheet.addEventListener('contextrestored', restore);
                fitShip();
                return scene;
            };

            const step = (dt: number) => {
                const box = heroEl.getBoundingClientRect();
                const scroll = -box.top;
                if (!scene) {
                    if (scroll <= START) return stop();
                    if (!settled(dt, false)) return;
                    scene = build();
                    if (!scene) return stop();
                    head = scroll < scene.flight ? 0 : scroll;
                }
                // The browser may drop a canvas under memory pressure: fall back to the real text.
                if (ctx.isContextLost?.() || scene.sheet.getContext('2d')?.isContextLost?.()) return showText();

                const page = scroll <= START ? 0 : scroll;
                const target = Math.min(destination(page, scene.flight, scene.end), scene.end);
                const all = letters();
                const unseen = box.bottom <= 0;
                head = unseen ? scene.end : fly(head, page, scene.flight, scene.end, dt);
                for (const l of all) l.broken = unseen ? 1 : breakClock(l.broken, head > 0 && head >= l.strike, dt, l.wait);

                if (head <= 0 && all.every(l => l.broken <= 0)) {
                    reset();
                    return stop();
                }
                for (const line of scene.lines) {
                    const broken = lineBroken(line, head);
                    if (broken && !unseen) paintLetters(scene, scratch, line);
                    line.el.style.visibility = broken ? 'hidden' : '';
                }
                if (scene.jobs.length && !unseen) paintLetters(scene, scratch, null, PAINT_BUDGET);
                if (head >= scene.end && all.every(l => l.broken === 1)) {
                    clear();
                    spent = true;
                    return stop();
                }

                const flying = shipInView(scene, head);
                const moving = Math.abs(scroll - lastScroll) > 0.1 || head !== target
                    || scene.jobs.length > 0 || all.some(l => l.broken > -l.wait && l.broken < 1);
                lastScroll = scroll;
                still = moving ? 0 : still + dt;
                owed += dt;
                // Hovering: half the frames look the same. With the ship gone too, there is nothing left to animate.
                if (still > 1 && !flying) return stop();
                if (still > 1 && owed < 0.03) return;
                time += owed;

                const opacity = parseFloat(contentEl.style.opacity);
                const now: Moment = {
                    scroll, head, time,
                    slid: contentEl.getBoundingClientRect().top - box.top - scene.rest,
                    whole: Number.isNaN(opacity) ? 1 : opacity,
                };
                drawLaunch(ctx, scene, dots, now);

                holder.style.visibility = ship && flying && head > 0 ? 'visible' : 'hidden';
                if (ship && flying) {
                    shipIn = Math.min(1, shipIn + owed / 0.35);
                    const y = scroll + scene.viewH * shipView(head / scene.flight);
                    holder.style.opacity = String(shipLight(scene, y, now) * smooth(shipIn));
                    holder.style.transform = `translate3d(${scene.ship.x}px, ${y}px, 0) translate(-50%, -50%)`;
                    ship.render({ heading: UP, bank: Math.sin(time * 1.6) * 0.25, thrust: 1 }, owed);
                }
                owed = 0;
            };
            // After framer-motion has moved the content, so the copies never trail the real text by a frame.
            const tick = ({ delta }: { delta: number }) => step(Math.min(delta / 1000, 0.05));
            function stop() {
                if (running) cancelFrame(tick);
                running = false;
            }
            const start = () => {
                still = 0;
                if (!running) frame.postRender(tick, true);
                running = true;
            };

            /** Measure again, keeping the launch where it was. */
            function rebuild() {
                if (!scene) return;
                const share = head / scene.flight;
                const before = letters().map(l => l.broken);
                reset();
                settled(0, true);
                const next = build();
                if (!next) return;
                head = Math.min(share * next.flight, next.end);
                const after = letters();
                after.forEach((l, i) => {
                    l.broken = before.length === after.length ? before[i] : head > 0 && head >= l.strike ? 1 : -l.wait;
                });
                start();
                step(0); // now, so the whole headline doesn't flash up for a frame
            }
            function restore() {
                dots = createDots();
                rebuild();
            }
            const remeasure = () => {
                if (!scene) return;
                if (heroEl.clientWidth === scene.w && heroEl.clientHeight === scene.h
                    && Math.abs(window.innerHeight - scene.viewH) <= ADDRESS_BAR
                    && (window.devicePixelRatio || 1) === scene.dpr) return;
                rebuild();
            };

            const load = async () => {
                if (requested) return;
                requested = true;
                let built: CareerShip | null = null;
                const size = shipPixels(heroEl.clientWidth);
                try {
                    const { createCareerShip } = await import('./careerShipModel');
                    if (gone) return;
                    built = createCareerShip(size, '#60a5fa');
                    await built.warmUp();
                } catch {
                    built?.dispose();
                    return; // No WebGL: the launch still runs as a fireball.
                }
                if (gone) return built.dispose();
                if (built.lost()) {
                    built.dispose();
                    return retryLater();
                }
                ship = built;
                fitShip(); // the window may have changed while it was loading
                shipIn = scene ? 0 : 1;
                ship.canvas.addEventListener('webglcontextlost', onLost, { once: true });
                holder.appendChild(ship.canvas);
            };
            /** Let the next scroll load a new ship, unless this keeps happening. */
            function retryLater() {
                if (!gone && losses++ < RETRIES) requested = false;
            }
            function dropShip() {
                ship?.canvas.removeEventListener('webglcontextlost', onLost);
                ship?.dispose();
                ship = null;
            }
            function onLost() {
                dropShip();
                retryLater();
            }
            const loadNow = () => void load();
            loadRef.current = loadNow;

            const onScroll = () => {
                if (!readyRef.current) return;
                const { top, bottom } = heroEl.getBoundingClientRect();
                if (!scene && (bottom <= 0 || top >= -START)) return;
                if (scene && spent && destination(-top, scene.flight, scene.end) >= scene.end) return;
                spent = false;
                loadNow();
                start();
            };

            // Moving to a screen with another density changes nothing else.
            let density: MediaQueryList | null = null;
            const watchDensity = () => {
                density?.removeEventListener('change', watchDensity);
                density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
                density.addEventListener('change', watchDensity);
                remeasure();
            };
            watchDensity();
            const resized = new ResizeObserver(remeasure);
            resized.observe(heroEl);
            window.addEventListener('resize', remeasure);
            window.addEventListener('scroll', onScroll, { passive: true });
            heroEl.addEventListener('touchstart', loadNow, { passive: true, once: true });
            canvas.addEventListener('contextrestored', restore);
            document.fonts?.addEventListener('loadingdone', rebuild);
            wakeRef.current = onScroll;
            onScroll();

            return () => {
                gone = true;
                loadRef.current = null;
                wakeRef.current = null;
                density?.removeEventListener('change', watchDensity);
                resized.disconnect();
                window.removeEventListener('resize', remeasure);
                window.removeEventListener('scroll', onScroll);
                heroEl.removeEventListener('touchstart', loadNow);
                canvas.removeEventListener('contextrestored', restore);
                document.fonts?.removeEventListener('loadingdone', rebuild);
                stop();
                reset();
                dropShip();
            };
        });

        return () => mm.revert();
    }, [hero, content, headline]);

    return (
        <div className="hero-launch absolute inset-0 z-30 overflow-hidden pointer-events-none" aria-hidden="true">
            <div ref={shipRef} className="absolute left-0 top-0" style={{ visibility: 'hidden' }} />
            <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
        </div>
    );
};

export default HeroLaunch;
