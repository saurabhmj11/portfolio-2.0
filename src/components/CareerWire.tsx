import { useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { buildWire, type CardBox } from '../utils/careerPath';
import CareerShip, { type ShipTrack } from './CareerShip';

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** How far either side of the ship to look for the line's direction, in px. */
const LOOK = 22;

interface CareerWireProps {
    /** One colour per job card, in the order they appear. */
    accents: string[];
}

interface Layout { width: number; height: number; gutter: number; cards: CardBox[] }

/**
 * A decorative layer over the job cards: a wire that draws itself around them as
 * you scroll, flown by a 3D spaceship that powers each card on as it arrives
 * (a glowing dot stands in until the ship has loaded). It measures the elements
 * marked [data-career-card] in its parent and never changes them.
 */
const CareerWire = ({ accents }: CareerWireProps) => {
    const root = useRef<HTMLDivElement>(null);
    const [layout, setLayout] = useState<Layout | null>(null);
    const track = useRef<ShipTrack | null>(null);
    const [shipActive, setShipActive] = useState(false);

    // offsetTop/offsetHeight ignore the cards' own entrance transforms.
    useLayoutEffect(() => {
        const parent = root.current?.parentElement;
        if (!parent) return;
        const measure = () => {
            const cards = [...parent.querySelectorAll<HTMLElement>('[data-career-card]')]
                .map(el => ({ top: el.offsetTop, height: el.offsetHeight }));
            const next: Layout = {
                width: parent.clientWidth,
                height: parent.clientHeight,
                gutter: window.innerWidth >= 768 ? 24 : 12,
                cards,
            };
            setLayout(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(parent);
        return () => ro.disconnect();
    }, []);

    const wire = layout && buildWire(layout.cards, layout.width, layout.height, layout.gutter);

    useGSAP(() => {
        const parent = root.current?.parentElement;
        const path = root.current?.querySelector<SVGPathElement>('.wire-live');
        const head = root.current?.querySelector<SVGGElement>('.wire-head');
        if (!parent || !path || !head || !wire?.segments.length) return;
        const glows = gsap.utils.toArray<HTMLElement>('.wire-glow', root.current);
        const total = path.getTotalLength();
        const mm = gsap.matchMedia();

        mm.add('(prefers-reduced-motion: no-preference)', () => {
            const state = { at: 0 };
            const lit = wire.arrivals.map(() => false);
            let accent = accents[0];
            // Until the line is first placed, cards already passed light up without the flash.
            let placed = false;
            const render = () => {
                path.style.strokeDashoffset = String(total - state.at);
                const p = path.getPointAtLength(state.at);
                head.setAttribute('transform', `translate(${p.x} ${p.y})`);
                // Looking a little behind and ahead rounds the corners off for the ship.
                const behind = path.getPointAtLength(Math.max(0, state.at - LOOK));
                const ahead = path.getPointAtLength(Math.min(total, state.at + LOOK));
                wire.arrivals.forEach((arrival, i) => {
                    const on = state.at > arrival;
                    if (on === lit[i]) return;
                    lit[i] = on;
                    if (on) accent = accents[i];
                    else if (i > 0) accent = accents[i - 1];
                    // Power-on flash that settles to a faint glow; fades when scrolled back.
                    if (on && !placed) gsap.set(glows[i], { opacity: 0.3, overwrite: true });
                    else if (on) gsap.fromTo(glows[i], { opacity: 1 }, { opacity: 0.3, duration: 1.2, ease: 'power2.out', overwrite: true });
                    else gsap.to(glows[i], { opacity: 0, duration: 0.4, overwrite: true });
                });
                head.style.color = accent;
                track.current = { at: state.at, x: p.x, y: p.y, angle: Math.atan2(ahead.y - behind.y, ahead.x - behind.x), accent };
            };
            path.style.strokeDasharray = `${total} ${total}`;

            const tl = gsap.timeline({
                defaults: { ease: 'none' },
                scrollTrigger: { trigger: parent, start: 'top 60%', end: 'bottom 60%', scrub: 0.5, onRefresh: () => render() },
                onUpdate: render,
            });
            let at = 0;
            wire.segments.forEach(s => {
                at += s.length;
                tl.to(state, { at: Math.min(at, total), duration: Math.max(s.weight, 1) });
            });
            // Catch up with the scroll position before the browser paints (after a resize, say).
            tl.scrollTrigger?.refresh();
            render();
            placed = true;
            gsap.set(head, { opacity: 1 });

            return () => {
                path.style.strokeDasharray = '';
                path.style.strokeDashoffset = '';
                gsap.killTweensOf(glows);
                gsap.set([head, ...glows], { clearProps: 'opacity' });
            };
        });

        // Reduced motion: the finished wire, no moving head.
        return () => mm.revert();
    }, { scope: root, dependencies: [layout], revertOnUpdate: true });

    return (
        <>
        <div ref={root} className="absolute inset-0 pointer-events-none" aria-hidden="true">
            {layout && wire && (
                <>
                    <svg className="absolute inset-0 w-full h-full overflow-visible">
                        <defs>
                            <linearGradient id="career-wire-gradient" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={layout.height}>
                                {layout.cards.map((c, i) => (
                                    <stop key={i} offset={(c.top + c.height / 2) / layout.height} stopColor={accents[i]} />
                                ))}
                            </linearGradient>
                        </defs>
                        <path d={wire.d} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
                        <path className="wire-live" d={wire.d} fill="none" stroke="url(#career-wire-gradient)" strokeWidth="1.5" strokeLinecap="round" />
                        <g className="wire-head" opacity="0" style={{ display: shipActive ? 'none' : undefined }}>
                            <circle r="11" fill="currentColor" opacity="0.18" />
                            <circle r="6" fill="currentColor" opacity="0.4" />
                            <circle r="2.5" fill="#fff" />
                        </g>
                    </svg>
                    {layout.cards.map((c, i) => (
                        <div
                            key={i}
                            className="wire-glow absolute left-0 right-0 rounded-xl opacity-0"
                            style={{
                                top: c.top,
                                height: c.height,
                                boxShadow: `0 0 0 1px ${accents[i]}90, 0 0 44px ${accents[i]}40`,
                            }}
                        />
                    ))}
                </>
            )}
        </div>
        {/* Outside the wire's layer so the ship passes in front of the cards. */}
        <CareerShip gutter={layout?.gutter ?? 24} track={track} onActive={setShipActive} />
        </>
    );
};

export default CareerWire;
