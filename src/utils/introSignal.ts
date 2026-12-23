import { useEffect, useState } from 'react';

/**
 * Tiny "preloader finished" signal so above-the-fold entrances (header, hero)
 * play when the preloader lifts instead of running hidden underneath it.
 *
 * The Preloader calls beginIntro() in a layout effect (before any passive
 * effect runs) and markIntroDone() when its exit starts. If no preloader ever
 * mounted, the intro counts as done, so components rendered on their own
 * (tests, later routes) animate straight away.
 */
type IntroState = 'idle' | 'pending' | 'done';

let state: IntroState = 'idle';
const listeners = new Set<() => void>();

export function beginIntro(): void {
    if (state === 'idle') state = 'pending';
}

export function markIntroDone(): void {
    if (state === 'done') return;
    state = 'done';
    listeners.forEach((cb) => cb());
    listeners.clear();
}

export function isIntroDone(): boolean {
    return state !== 'pending';
}

export function onIntroDone(cb: () => void): () => void {
    if (isIntroDone()) {
        cb();
        return () => {};
    }
    listeners.add(cb);
    return () => {
        listeners.delete(cb);
    };
}

/**
 * Returns true once the preloader has started its exit. Read inside an effect,
 * so it is false for the first render and flips on the first effect pass.
 */
export function useIntroDone(): boolean {
    const [done, setDone] = useState(false);
    useEffect(() => onIntroDone(() => setDone(true)), []);
    return done;
}
