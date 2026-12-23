import { useId } from 'react';
import { motion, useMotionValue, useMotionValueEvent, useSpring, useTransform, useVelocity, type MotionValue } from 'framer-motion';

interface ScrollShipProps {
    /** Page progress, 0 to 1: the same smoothed value that sizes the bar. */
    progress: MotionValue<number>;
}

/** Ship size in px, and how far its tail overlaps the end of the bar. */
const WIDTH = 46;
const HEIGHT = 22;
const OVERLAP = 11;
/** Keeps the flame clear of the left edge of the screen. */
const FLAME_ROOM = 16;
/** The bar's gradient stretches with it, so its tip is always this pink. */
const TIP_COLOR = '#ec4899';

/** Page fractions per second: full burn, and the least that counts as a change of direction. */
const FULL_BURN = 0.12;
const TURN_AT = 0.004;

/**
 * A mini spaceship riding the tip of the scroll progress bar. It matches
 * the colour of the tip, burns harder the faster you scroll and turns
 * around when you scroll back up. Near the top, while the bar is too short to
 * carry it, it's hidden.
 */
const ScrollShip = ({ progress }: ScrollShipProps) => {
    const hullId = useId();
    const flameId = useId();

    // The rail is as wide as the bar, so % here means the same distance as the bar's tip.
    const transform = useTransform(progress, p =>
        `translateX(clamp(${FLAME_ROOM}px, ${(p * 100).toFixed(3)}% - ${OVERLAP}px, 100% - ${WIDTH}px))`);
    const opacity = useTransform(progress, [0.02, 0.035], [0, 1]);

    const velocity = useVelocity(progress);
    const burn = useSpring(useTransform(velocity, v => Math.min(1, Math.abs(v) / FULL_BURN)), { stiffness: 160, damping: 24 });
    const flame = useTransform(burn, [0, 1], [0.35, 1.5]);

    const facing = useMotionValue(0);
    const rotateY = useSpring(facing, { stiffness: 170, damping: 20 });
    useMotionValueEvent(velocity, 'change', v => {
        if (v > TURN_AT) facing.set(0);
        else if (v < -TURN_AT) facing.set(180);
    });

    return (
        <motion.div className="scroll-ship fixed top-0 left-0 right-0 z-[9999] h-0 pointer-events-none" style={{ transform, opacity }} aria-hidden="true">
            <motion.svg
                width={WIDTH}
                height={HEIGHT}
                viewBox="0 0 38 18"
                className="block overflow-visible"
                style={{ rotateY, color: TIP_COLOR, filter: 'drop-shadow(0 0 5px currentColor)' }}
            >
                <defs>
                    <linearGradient id={hullId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#ffffff" />
                        <stop offset="1" stopColor="#a9b6cc" />
                    </linearGradient>
                    <linearGradient id={flameId} x1="1" y1="0" x2="0" y2="0">
                        <stop offset="0" stopColor="#ffffff" />
                        <stop offset="0.35" stopColor="currentColor" />
                        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                    </linearGradient>
                </defs>
                {/* Engine flame, stretching back from the nozzle */}
                <motion.path d="M10 5.2 L-4 7.5 L10 9.8 Z" fill={`url(#${flameId})`} style={{ scaleX: flame, originX: 1, originY: 0.5 }} />
                {/* Far wing and tail fin */}
                <path d="M16 5 L10.5 0.8 L8.6 0.8 L11.5 5.6 Z" fill="#7f8ea9" />
                {/* Nozzle */}
                <rect x="8.6" y="5" width="3" height="5" rx="1" fill="#1b2334" />
                {/* Hull */}
                <path d="M11 4.3 C17 2.9 27 3.1 37.5 7.8 C28 10.9 18 11.4 11 10.6 Z" fill={`url(#${hullId})`} />
                {/* Cockpit */}
                <path d="M23 4.4 C26 3.9 29 4.8 31 6 C28.4 6.7 25 6.7 22.6 6.3 Z" fill="#07131f" stroke="currentColor" strokeWidth="0.6" />
                {/* Near wing with a light along its edge */}
                <path d="M23 8.6 L12.4 16.8 L8.8 16.8 L13 8.8 Z" fill="#8d9bb3" />
                <path d="M23 8.6 L12.4 16.8" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
            </motion.svg>
        </motion.div>
    );
};

export default ScrollShip;
