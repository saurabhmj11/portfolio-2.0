import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followHistory, MOUNT_ALL_SECTIONS_EVENT, lockScroll, scrollToSection, setActiveLenis, setLanding } from '../scrollToSection';

const place = (id: string, top: number) => {
    const el = document.createElement('section');
    el.id = id;
    el.getBoundingClientRect = () => ({ top }) as DOMRect;
    document.body.appendChild(el);
    return (to: number) => { el.getBoundingClientRect = () => ({ top: to }) as DOMRect; };
};

describe('scrollToSection', () => {
    const scrollTo = vi.fn();
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
        scrollTo.mockClear();
        setActiveLenis({ scrollTo });
    });
    afterEach(() => {
        vi.advanceTimersByTime(4000);
        vi.useRealTimers();
        setActiveLenis(null);
        document.body.innerHTML = '';
    });

    it('aims again when a section above loads late', () => {
        const move = place('contact', 1000);
        scrollToSection('#contact');
        expect(scrollTo).toHaveBeenLastCalledWith(904);
        move(1500);
        vi.advanceTimersByTime(400);
        expect(scrollTo).toHaveBeenLastCalledWith(1404);
        expect(scrollTo).toHaveBeenCalledTimes(2);
    });

    it('leaves the page alone once the visitor scrolls', () => {
        const move = place('contact', 1000);
        scrollToSection('#contact');
        window.dispatchEvent(new Event('wheel'));
        move(1500);
        vi.advanceTimersByTime(1000);
        expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('asks for the sections and waits when the target is not there yet', () => {
        const asked = vi.fn();
        window.addEventListener(MOUNT_ALL_SECTIONS_EVENT, asked, { once: true });
        scrollToSection('#late');
        expect(asked).toHaveBeenCalled();
        place('late', 600);
        vi.advanceTimersByTime(400);
        expect(scrollTo).toHaveBeenCalledWith(504);
    });

    it.each(['#_=_', '#/about', '#a=b&c=1', '#%E0%A4%A'])('takes an address ending in %s without failing', hash => {
        expect(() => { scrollToSection(hash); vi.advanceTimersByTime(4000); }).not.toThrow();
        expect(scrollTo).not.toHaveBeenCalled();
    });

    it('goes back to where a link was followed from', () => {
        place('contact', 3000);
        window.history.replaceState({ key: 'a' }, '', '/');
        window.scrollY = 420;
        const push = vi.spyOn(window.history, 'pushState');
        const replace = vi.spyOn(window.history, 'replaceState');
        scrollToSection('#contact');
        const left = replace.mock.calls[0][0];
        expect(left).toEqual({ key: 'a', leftAt: 420 });
        expect(push.mock.calls[0][0]).toEqual({ key: 'a', leftAt: undefined });
        followHistory(left);
        expect(scrollTo).toHaveBeenLastCalledWith(420, { immediate: true, force: true });
        window.scrollY = 0;
        window.history.replaceState(null, '', '/');
    });

    it('stops where a section asks to be shown', () => {
        place('about', 1000);
        const drop = setLanding('#about', () => 2400);
        scrollToSection('#about');
        expect(scrollTo).toHaveBeenCalledWith(2400);
        drop();
    });

    it('holds the page still behind a pop-up and lets it go again', () => {
        const stop = vi.fn(), start = vi.fn();
        setActiveLenis({ scrollTo, stop, start });
        const unlock = lockScroll();
        expect(document.documentElement.style.overflow).toBe('hidden');
        expect(stop).toHaveBeenCalled();
        unlock();
        expect(document.documentElement.style.overflow).toBe('');
        expect(start).toHaveBeenCalled();
    });
});
