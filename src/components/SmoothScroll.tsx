import React from 'react';
import { ReactLenis } from 'lenis/react';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { setActiveLenis, type LenisScroller } from '../utils/scrollToSection';
import { prefersReducedMotion as asksForLessMotion } from '../hooks/useIdleReady';

gsap.registerPlugin(ScrollTrigger);
// PageTransition puts visitors back where they were; the browser doing it too would
// scroll the page being left. Set through GSAP, which rewrites it on every refresh.
ScrollTrigger.clearScrollMemory('manual');

interface SmoothScrollProps {
    children: React.ReactNode;
}

// Minimal shape of the Lenis instance we actually use.
// Named LenisHandle (not LenisRef) to avoid collision with the
// package's own exported LenisRef type.
interface LenisHandle extends LenisScroller {
    scroll: number;
    raf: (time: number) => void;
    on: (event: string, cb: () => void) => void;
    off: (event: string, cb: () => void) => void;
}

interface ReactLenisRef {
    lenis: LenisHandle | null;
}

const SmoothScroll: React.FC<SmoothScrollProps> = ({ children }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lenisRef = useRef<any>(null);  // `any` needed: ReactLenis generic ref type conflicts with our shape
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(asksForLessMotion);

    useEffect(() => {
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const listener = () => setPrefersReducedMotion(mediaQuery.matches);
        mediaQuery.addEventListener('change', listener);
        return () => mediaQuery.removeEventListener('change', listener);
    }, []);

    // Smooth Lenis scroll on both desktop and mobile.
    const useLenis = !prefersReducedMotion;

    // ── Lenis → GSAP ticker bridge (desktop only) ───────────────────────────
    useEffect(() => {
        if (!useLenis) return;

        const update = (time: number) => {
            (lenisRef.current as ReactLenisRef | null)?.lenis?.raf(time * 1000);
        };

        gsap.ticker.add(update);
        gsap.ticker.lagSmoothing(0);

        return () => {
            gsap.ticker.remove(update);
        };
    }, [useLenis]);

    // ── Lenis → ScrollTrigger sync ──────────────────────────────────────────
    // Lenis runs in `root` mode, so the real scroll position is native window
    // scroll. No scrollerProxy is needed: ScrollTrigger reads window directly
    // and pins with its default position:fixed (no transform lag on touch,
    // scrollbar drag or keyboard scrolling).
    useEffect(() => {
        if (!useLenis) {
            // Reduced motion: GSAP uses native window scroll
            ScrollTrigger.clearScrollMemory();
            ScrollTrigger.refresh();
            return;
        }

        let lenis: LenisHandle | null | undefined = null;
        const timeout = setTimeout(() => {
            lenis = (lenisRef.current as ReactLenisRef | null)?.lenis;
            if (!lenis) return;

            lenis.on('scroll', ScrollTrigger.update);
            setActiveLenis(lenis);
            ScrollTrigger.refresh();
        }, 100);

        // ── Debounced refreshes ─────────────────────────────────────────────
        // Window resize: only width changes need a manual refresh. Height-only
        // resizes (mobile URL bar showing/hiding) would make the pin jump, and
        // ScrollTrigger already handles real viewport resizes itself.
        let resizeTimer: ReturnType<typeof setTimeout>;
        let latest: ReturnType<typeof setTimeout>;
        const scheduleRefresh = (delay: number, whenStill = false) => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                if (!whenStill) {
                    ScrollTrigger.refresh();
                    return;
                }
                // Re-measuring mid-scroll shows as a hitch, so let GSAP wait for a
                // pause, but not so long that pins work from old positions.
                ScrollTrigger.refresh(true);
                clearTimeout(latest);
                latest = setTimeout(() => ScrollTrigger.refresh(), 1500);
            }, delay);
        };
        const onRefreshed = () => clearTimeout(latest);
        ScrollTrigger.addEventListener('refresh', onRefreshed);
        let lastWidth = window.innerWidth;
        const onResize = () => {
            if (window.innerWidth === lastWidth) return;
            lastWidth = window.innerWidth;
            scheduleRefresh(250);
        };
        window.addEventListener('resize', onResize, { passive: true });

        // Document height changes (lazy sections mounting one by one): wait
        // until the height settles so the mounts share a single refresh
        // instead of re-measuring every trigger after each section.
        let lastHeight = document.body.offsetHeight;
        const resizeObserver = new ResizeObserver(() => {
            const h = document.body.offsetHeight;
            if (h === lastHeight) return;
            lastHeight = h;
            scheduleRefresh(700, true);
        });
        resizeObserver.observe(document.body);

        // Web fonts change text metrics; refresh once they're ready.
        let cancelled = false;
        document.fonts?.ready.then(() => {
            if (!cancelled) scheduleRefresh(250, true);
        });

        return () => {
            cancelled = true;
            clearTimeout(timeout);
            clearTimeout(resizeTimer);
            clearTimeout(latest);
            ScrollTrigger.removeEventListener('refresh', onRefreshed);
            window.removeEventListener('resize', onResize);
            resizeObserver.disconnect();
            lenis?.off('scroll', ScrollTrigger.update);
            setActiveLenis(null);
        };
    }, [useLenis]);

    if (!useLenis) {
        // Mobile / reduced-motion: plain wrapper, GSAP ScrollTrigger still active
        return <div style={{ position: 'relative' }}>{children}</div>;
    }

    return (
        <ReactLenis
            root
            ref={lenisRef}
            autoRaf={false}
            options={{
                // 0.1 = snappier & more physical than 0.07 while still silky
                lerp: 0.1,
                duration: 1.2,
                smoothWheel: true,
                wheelMultiplier: 0.9,
                // syncTouch keeps finger-tracking 1:1; lerp only applies on release
                // Touch devices keep native scrolling: it's what phones are
                // tuned for, and it frees the main thread on slow CPUs.
                syncTouch: false,
            }}
        >
            <div style={{ position: 'relative' }}>
                {children}
            </div>
        </ReactLenis>
    );
};

export default SmoothScroll;
