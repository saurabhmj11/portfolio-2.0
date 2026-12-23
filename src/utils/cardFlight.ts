import gsap from 'gsap';

/**
 * Shared-element flight: a copy of a project's image flies between its card and
 * the project pop-up, so the card appears to open into the pop-up.
 *
 * The copy lives outside React in a fixed layer. The real card and pop-up are
 * never moved or restyled; the card's own image is only hidden while its copy
 * is in the air.
 */

export type Box = { left: number; top: number; width: number; height: number };

export interface Flight {
    /** Where the copy is right now (used to turn around mid-flight); null once it's gone. */
    box: () => Box | null;
    /** Fade the copy away once it has landed and the real image is ready. */
    release: () => void;
    /** Stop immediately and put everything back. */
    kill: () => void;
}

interface FlyOptions {
    src: string;
    from: Box;
    to: Box;
    fromRadius: string;
    toRadius: string;
    fromFilter: string;
    toFilter: string;
    duration: number;
    /** Real images to hide while the copy is in the air, so it's never seen twice. */
    hide?: HTMLElement[];
    /** Stay visible after landing until release() is called. */
    hold?: boolean;
}

/** Same filter functions in the same order, so GSAP can blend between them. */
export const CARD_FILTER = 'grayscale(1) contrast(1.25) brightness(0.75)';
export const CARD_HOVER_FILTER = 'grayscale(0) contrast(1.25) brightness(0.75)';
export const MODAL_FILTER = 'grayscale(1) contrast(1.2) brightness(0.8)';

/** Longest the copy waits for the large image before fading anyway. */
const MAX_HOLD = 2.5;

export const toBox = (el: Element): Box => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return { left, top, width, height };
};

/** Is enough of the box on screen for a flight to or from it to make sense? */
export const isOnScreen = (b: Box, vw = window.innerWidth, vh = window.innerHeight): boolean =>
    b.width > 0 && b.height > 0 &&
    b.top + b.height * 0.5 > 0 && b.top + b.height * 0.5 < vh &&
    b.left + b.width > 0 && b.left < vw;

export function flyImage(o: FlyOptions): Flight {
    const layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;z-index:1001;overflow:hidden;pointer-events:none;will-change:left,top,width,height;background:#000';
    const img = document.createElement('img');
    img.src = o.src;
    img.alt = '';
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block';
    layer.appendChild(img);
    document.body.appendChild(layer);
    const setHidden = (v: '' | 'hidden') => o.hide?.forEach(el => { el.style.visibility = v; });
    setHidden('hidden');

    let landed = false;
    let released = !o.hold;
    let done = false;

    const cleanup = () => {
        if (done) return;
        done = true;
        cancelAnimationFrame(frame);
        tl.kill();
        fallback.kill();
        gsap.killTweensOf(layer);
        layer.remove();
        setHidden('');
    };
    const fadeOut = () => {
        if (done || !landed || !released) return;
        // Bring the real image back underneath first, so nothing blinks.
        setHidden('');
        gsap.to(layer, { opacity: 0, duration: 0.35, ease: 'power1.out', onComplete: cleanup });
    };

    const tl = gsap.timeline({ paused: true, onComplete: () => { landed = true; fadeOut(); } });
    // Horizontal and vertical travel use different eases, which bends the path into a slight arc.
    tl.fromTo(layer,
        { left: o.from.left, width: o.from.width, borderRadius: o.fromRadius },
        { left: o.to.left, width: o.to.width, borderRadius: o.toRadius, duration: o.duration, ease: 'expo.inOut' }, 0)
        .fromTo(layer,
            { top: o.from.top, height: o.from.height },
            { top: o.to.top, height: o.to.height, duration: o.duration, ease: 'power3.inOut' }, 0)
        .fromTo(img,
            { filter: o.fromFilter, scale: 1.08 },
            { filter: o.toFilter, scale: 1, duration: o.duration, ease: 'power2.inOut' }, 0)
        .fromTo(layer,
            { boxShadow: '0 0 0px rgba(34,211,238,0)' },
            { boxShadow: '0 0 70px rgba(34,211,238,0.35)', duration: o.duration / 2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0);

    // Take off only after the pop-up has painted. GSAP's lag smoothing is off (Lenis
    // needs that), so time spent building the pop-up would otherwise skip the flight.
    let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => { tl.play(); });
    });

    const fallback = gsap.delayedCall(o.duration + MAX_HOLD, () => { released = true; fadeOut(); });

    return {
        box: () => (done ? null : toBox(layer)),
        release: () => { released = true; fadeOut(); },
        kill: cleanup,
    };
}
