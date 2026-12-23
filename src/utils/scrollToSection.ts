/**
 * scrollToSection
 *
 * Smoothly scrolls to a hash-identified section, retrying up to `maxAttempts`
 * times at 100 ms intervals to handle lazy-loaded sections that may not yet be
 * in the DOM when the user clicks. Updates the browser URL bar on success.
 *
 * @param href  Hash string, e.g. "#contact"
 */
/** Event that asks the homepage to mount all of its deferred sections now. */
export const MOUNT_ALL_SECTIONS_EVENT = 'portfolio:mount-all-sections';

/** Minimal shape of the Lenis instance used for programmatic scrolling. */
interface LenisScroller {
  scrollTo: (
    target: HTMLElement | number,
    opts?: { offset?: number; immediate?: boolean; force?: boolean },
  ) => void;
}

let activeLenis: LenisScroller | null = null;

/** Registered by SmoothScroll while Lenis owns the root scroll (null when off). */
export function setActiveLenis(lenis: LenisScroller | null): void {
  activeLenis = lenis;
}

/** Jump to the top instantly (used while the page-transition curtain covers the screen). */
export function scrollToTopImmediate(): void {
  if (activeLenis) {
    activeLenis.scrollTo(0, { immediate: true, force: true });
  } else {
    window.scrollTo(0, 0);
  }
}

/** Clearance for the floating header (fixed top-6, ~80px tall). */
const HEADER_OFFSET = -96;

export function scrollToSection(href: string): void {
  const MAX_ATTEMPTS = 30;
  const INTERVAL_MS  = 100;

  const tryScroll = (): boolean => {
    const el = document.querySelector<HTMLElement>(href);
    if (!el) return false;
    if (activeLenis) {
      // Same lerp/duration as the site's own Lenis scrolling. Lenis already
      // honours CSS scroll-margin-top (e.g. scroll-mt-24), so only add the
      // header offset when the target doesn't declare its own.
      const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      activeLenis.scrollTo(el, { offset: margin > 0 ? 0 : HEADER_OFFSET });
    } else {
      el.scrollIntoView({ behavior: 'smooth' });
    }
    // Don't stack duplicate history entries for the same hash.
    if (window.location.hash !== href) window.history.pushState(null, '', href);
    return true;
  };

  if (tryScroll()) return;

  // Homepage sections mount progressively; make sure the target gets rendered.
  window.dispatchEvent(new Event(MOUNT_ALL_SECTIONS_EVENT));

  let attempts = 0;
  const timer = setInterval(() => {
    attempts++;
    if (tryScroll() || attempts >= MAX_ATTEMPTS) {
      clearInterval(timer);
    }
  }, INTERVAL_MS);
}

