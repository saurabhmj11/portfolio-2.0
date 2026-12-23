import { useCallback, useEffect, useRef, type RefObject } from 'react';
import gsap from 'gsap';
import { shipSize, startFlight, stepFlight, type FlightState } from '../utils/shipFlight';
import type { CareerShip as Ship } from './careerShipModel';

/** Where the ship should be right now; CareerWire writes it as the page scrolls. */
export interface ShipTrack {
    at: number;
    x: number;
    y: number;
    /** Direction of the line at this point, in screen space. */
    angle: number;
    accent: string;
}

interface CareerShipProps {
    /** Distance from the cards' edge to the line, in px. */
    gutter: number;
    track: RefObject<ShipTrack | null>;
    /** True while the ship is flying, false when it can't (the glowing dot shows instead). */
    onActive: (active: boolean) => void;
}

/**
 * A 3D spaceship that flies the career line. three.js loads only when the
 * section is close, and nothing is drawn while it is off screen. Without WebGL,
 * or with reduced motion, it never appears.
 */
const CareerShip = ({ gutter, track, onActive }: CareerShipProps) => {
    const holder = useRef<HTMLDivElement>(null);
    const shipRef = useRef<Ship | null>(null);
    const gutterRef = useRef(gutter);
    gutterRef.current = gutter;

    const measure = useCallback(() => {
        const area = holder.current?.parentElement;
        return shipSize((area?.getBoundingClientRect().left ?? 0) - gutterRef.current);
    }, []);

    useEffect(() => {
        let last = 0;
        const onResize = () => {
            const size = measure();
            if (size !== last) shipRef.current?.resize(size);
            last = size;
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, [measure]);

    useEffect(() => {
        const el = holder.current;
        const area = el?.parentElement;
        if (!el || !area) return;
        const mm = gsap.matchMedia();

        mm.add('(prefers-reduced-motion: no-preference)', () => {
            let ship: Ship | null = null;
            let flight: FlightState | null = null;
            let requested = false;
            let visible = false;
            let ticking = false;
            let gone = false;

            const tick = (_time: number, deltaMs: number) => {
                const t = track.current;
                if (!ship || !t) return;
                const dt = deltaMs / 1000;
                flight = flight ? stepFlight(flight, t.at, t.angle, dt) : startFlight(t.at, t.angle);
                el.style.transform = `translate3d(${t.x}px, ${t.y}px, 0) translate(-50%, -50%)`;
                ship.setAccent(t.accent);
                ship.render(flight, Math.min(dt, 0.05));
            };
            const update = () => {
                const run = visible && !!ship;
                if (run === ticking) return;
                ticking = run;
                if (run) gsap.ticker.add(tick);
                else gsap.ticker.remove(tick);
            };
            const retire = () => {
                visible = false;
                update();
                ship?.dispose();
                ship = null;
                shipRef.current = null;
                onActive(false);
            };
            const load = async () => {
                requested = true;
                let built: Ship | null = null;
                try {
                    const { createCareerShip } = await import('./careerShipModel');
                    if (gone) return;
                    built = createCareerShip(measure(), track.current?.accent ?? '#60a5fa');
                    await built.warmUp();
                } catch {
                    built?.dispose();
                    return; // No WebGL, or the chunk didn't load: keep the dot.
                }
                // The section may have gone, or the GPU given up, while the shaders compiled.
                if (gone || built.lost()) {
                    built.dispose();
                    return;
                }
                ship = built;
                shipRef.current = ship;
                ship.resize(measure());
                ship.canvas.addEventListener('webglcontextlost', retire, { once: true });
                el.appendChild(ship.canvas);
                gsap.fromTo(ship.canvas, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.7, ease: 'back.out(1.6)' });
                onActive(true);
                update();
            };

            const near = new IntersectionObserver(([e]) => {
                if (e.isIntersecting && !requested) void load();
            }, { rootMargin: '800px 0px' });
            const seen = new IntersectionObserver(([e]) => {
                visible = e.isIntersecting;
                update();
            }, { rootMargin: '80px 0px' });
            near.observe(area);
            seen.observe(area);

            return () => {
                gone = true;
                near.disconnect();
                seen.disconnect();
                ship?.canvas.removeEventListener('webglcontextlost', retire);
                if (ship) gsap.killTweensOf(ship.canvas);
                retire();
            };
        });

        return () => mm.revert();
    }, [track, onActive, measure]);

    return <div ref={holder} className="career-ship absolute left-0 top-0 z-20 pointer-events-none" aria-hidden="true" />;
};

export default CareerShip;
