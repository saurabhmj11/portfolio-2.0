import { useCallback, useEffect, useRef } from 'react';
import { prefersReducedMotion } from './useIdleReady';
import {
    CARD_FILTER, CARD_HOVER_FILTER, MODAL_FILTER,
    flyImage, isOnScreen, toBox, type Box, type Flight,
} from '../utils/cardFlight';

const cardMedia = (id: string) =>
    document.querySelector<HTMLElement>(`[data-card-media="${CSS.escape(id)}"]`);
/** The newest pop-up: one that is still fading out may also be in the DOM. */
const modalMedia = () => [...document.querySelectorAll<HTMLElement>('[data-modal-media]')].pop();
/** All four values, so GSAP can blend them with the pop-up's. */
const corners = (media: HTMLElement) => {
    const s = getComputedStyle(media);
    return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].join(' ');
};
const inner = (media: HTMLElement) => media.firstElementChild as HTMLElement;

/**
 * Connects the project cards to the pop-up with a flying copy of the image.
 * Every method falls back to "no flight" (the pop-up's normal animation) when
 * the visitor prefers reduced motion, the card is off screen, or its image
 * hasn't loaded.
 */
export function useCardFlight() {
    const flight = useRef<Flight | null>(null);
    const origin = useRef<{ id: string; from: Box; src: string } | null>(null);

    const stop = useCallback(() => {
        flight.current?.kill();
        flight.current = null;
    }, []);

    useEffect(() => stop, [stop]);

    /** Call on click, before the pop-up opens. Returns whether a flight will follow. */
    const prepare = useCallback((id: string): boolean => {
        stop();
        origin.current = null;
        if (prefersReducedMotion()) return false;
        const media = cardMedia(id);
        const img = media?.querySelector('img');
        if (!media || !img?.complete || !img.naturalWidth) return false;
        const from = toBox(media);
        if (!isOnScreen(from)) return false;
        // Mostly under the next panel? Then its image would pop up on top of that one.
        const middle = document.elementFromPoint(from.left + from.width / 2, from.top + from.height / 2);
        if (!media.closest('button')?.contains(middle)) return false;
        origin.current = { id, from, src: img.currentSrc || img.src };
        return true;
    }, [stop]);

    /** Call once the pop-up is in the DOM. */
    const open = useCallback(() => {
        const o = origin.current;
        const target = modalMedia();
        const card = o && cardMedia(o.id);
        // Reopened while it was still closing: the same pop-up is reused, so undo the hiding below.
        if (target) target.style.visibility = '';
        if (!o || !target || !card) return;
        stop();
        flight.current = flyImage({
            src: o.src,
            from: o.from,
            to: toBox(target),
            fromRadius: corners(card),
            toRadius: window.innerWidth >= 768 ? '48px 0px 0px 48px' : '0px 0px 0px 0px',
            fromFilter: card.closest('button')?.matches(':hover') ? CARD_HOVER_FILTER : CARD_FILTER,
            toFilter: MODAL_FILTER,
            duration: 0.85,
            hide: [inner(card), inner(target)],
            hold: true,
        });
        // A reused pop-up has its image already, so no load event will come.
        const img = target.querySelector('img');
        if (img?.complete && img.naturalWidth) flight.current.release();
    }, [stop]);

    /** The pop-up's own image has loaded. */
    const imageReady = useCallback(() => flight.current?.release(), []);

    /** Call while the pop-up is still open; returns a function to run after it starts closing. */
    const prepareReturn = useCallback((): (() => void) | null => {
        const o = origin.current;
        const media = modalMedia();
        // Turned around mid-flight? Leave from wherever the copy is now.
        const from = flight.current?.box() ?? (media ? toBox(media) : null);
        stop();
        origin.current = null;
        if (!o || !from || prefersReducedMotion()) return null;
        return () => {
            const card = cardMedia(o.id);
            if (!card) return;
            const to = toBox(card);
            if (!isOnScreen(to)) return;
            flight.current = flyImage({
                src: o.src,
                from,
                to,
                fromRadius: window.innerWidth >= 768 ? '48px 0px 0px 48px' : '0px 0px 0px 0px',
                toRadius: corners(card),
                fromFilter: MODAL_FILTER,
                toFilter: CARD_FILTER,
                duration: 0.65,
                hide: [inner(card)],
            });
            if (media) media.style.visibility = 'hidden';
        };
    }, [stop]);

    return { prepare, open, imageReady, prepareReturn };
}
