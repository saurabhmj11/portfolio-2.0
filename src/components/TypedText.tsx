import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';

interface TypedTextProps {
    text: string;
    /** Earliest start, in seconds after mounting, so neighbouring blocks type one after another. */
    delay?: number;
}

const CHARS_PER_SECOND = 95;
/** Long paragraphs type faster rather than keeping the reader waiting. */
const MAX_SECONDS = 1.5;

/**
 * Types its text out, terminal style, the first time it scrolls into view.
 * The untyped part is transparent rather than missing: the layout never moves,
 * and screen readers get the whole text at once. With reduced motion (or
 * without JavaScript effects) it is simply the text.
 */
const TypedText = ({ text, delay = 0 }: TypedTextProps) => {
    const root = useRef<HTMLSpanElement>(null);

    useLayoutEffect(() => {
        const el = root.current;
        const typed = el?.querySelector<HTMLElement>('[data-typed]');
        const rest = el?.querySelector<HTMLElement>('[data-rest]');
        const caret = el?.querySelector<HTMLElement>('[data-caret]');
        if (!el || !typed || !rest || !caret) return;
        const mm = gsap.matchMedia();

        mm.add('(prefers-reduced-motion: no-preference)', () => {
            const chars = Array.from(text);
            const mounted = performance.now();
            const state = { n: 0 };
            let shown = -1;
            const show = () => {
                const n = Math.round(state.n);
                if (n === shown) return;
                shown = n;
                typed.textContent = chars.slice(0, n).join('');
                rest.textContent = chars.slice(n).join('');
            };
            show();

            const tl = gsap.timeline({ paused: true })
                .set(caret, { opacity: 1 })
                .to(state, {
                    n: chars.length,
                    duration: Math.min(MAX_SECONDS, chars.length / CHARS_PER_SECOND),
                    ease: 'none',
                    onUpdate: show,
                })
                // A couple of blinks, then the cursor moves on.
                .to(caret, { opacity: 0, duration: 0.01, delay: 0.25 })
                .to(caret, { opacity: 1, duration: 0.01, delay: 0.25 })
                .to(caret, { opacity: 0, duration: 0.01, delay: 0.25 });

            let wait: gsap.core.Tween | undefined;
            const seen = new IntersectionObserver(([entry]) => {
                if (!entry.isIntersecting) return;
                seen.disconnect();
                const elapsed = (performance.now() - mounted) / 1000;
                wait = gsap.delayedCall(Math.max(0, delay - elapsed), () => tl.play());
            });
            seen.observe(el);

            return () => {
                seen.disconnect();
                wait?.kill();
                tl.kill();
                typed.textContent = text;
                rest.textContent = '';
                caret.style.opacity = '0';
            };
        });

        return () => mm.revert();
    }, [text, delay]);

    // The caret is absolutely positioned so it can't split a word or shift the line.
    return (
        <span key={text} ref={root} className="relative block">
            <span data-typed>{text}</span>
            <span data-caret aria-hidden="true" className="absolute ml-[0.08em] mt-[0.15em] h-[0.8em] w-[0.45em] bg-cyan-300" style={{ opacity: 0 }} />
            <span data-rest className="opacity-0" />
        </span>
    );
};

export default TypedText;
