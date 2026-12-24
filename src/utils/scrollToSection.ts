/** Event that asks the homepage to mount all of its deferred sections now. */
export const MOUNT_ALL_SECTIONS_EVENT = 'portfolio:mount-all-sections';

/** Minimal shape of the Lenis instance used for programmatic scrolling. */
export interface LenisScroller {
  scrollTo: (
    target: HTMLElement | number,
    opts?: { offset?: number; immediate?: boolean; force?: boolean },
  ) => void;
  /** Re-reads the page height, which Lenis otherwise only does a moment after it changes. */
  resize?: () => void;
  stop?: () => void;
  start?: () => void;
}

let activeLenis: LenisScroller | null = null;

/** Registered by SmoothScroll while Lenis owns the root scroll (null when off). */
export function setActiveLenis(lenis: LenisScroller | null): void {
  activeLenis = lenis;
}

/** Stops whatever is still steering the page towards an earlier target. */
let cancelPending: (() => void) | null = null;

/**
 * Runs `step` every `every` ms until it returns true or `limit` ms have passed.
 * The visitor always wins: a wheel, touch, key or click ends it at once.
 */
function steer(step: () => boolean, every: number, limit: number): void {
  cancelPending?.();
  const until = performance.now() + limit;
  const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
  const stop = () => {
    clearInterval(timer);
    events.forEach(e => window.removeEventListener(e, stop));
    if (cancelPending === stop) cancelPending = null;
  };
  const timer = setInterval(() => {
    if (step() || performance.now() > until) stop();
  }, every);
  events.forEach(e => window.addEventListener(e, stop, { passive: true }));
  cancelPending = stop;
}

function jumpTo(top: number): void {
  cancelPending?.();
  activeLenis?.scrollTo(top, { immediate: true, force: true });
  // Lenis does nothing when it already believes it is there.
  window.scrollTo(0, top);
}

/** Jump to the top instantly (used while the page-transition curtain covers the screen). */
export function scrollToTopImmediate(): void {
  jumpTo(0);
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

function glideTo(top: number): void {
  if (activeLenis) activeLenis.scrollTo(top);
  else window.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/** Glide back to the top. */
export function scrollToTopSmooth(): void {
  cancelPending?.();
  glideTo(0);
}

/**
 * Hold the page still behind a pop-up. Returns the way to release it.
 * `overflow: hidden` on <body> does nothing here, because <html> has its own overflow.
 */
export function lockScroll(): () => void {
  const lenis = activeLenis;
  lenis?.stop?.();
  document.documentElement.style.overflow = 'hidden';
  return () => {
    document.documentElement.style.overflow = '';
    lenis?.start?.();
  };
}

/** Clearance for the floating header (fixed top-6, ~80px tall). */
const HEADER_OFFSET = 96;

const landings = new Map<string, () => number | null>();

/**
 * Some sections only show their content part-way through their own scroll animation.
 * They say here where a link to them should stop. Returns the way to take it back.
 */
export function setLanding(href: string, where: () => number | null): () => void {
  landings.set(href, where);
  return () => { landings.delete(href); };
}

/** Where on the page a link to this element should stop, or null while there is no such element. */
function destinationOf(href: string): number | null {
  // By id, not as a selector: an address can end in anything (#_=_, #/about).
  let id = href.slice(1);
  try { id = decodeURIComponent(id); } catch { /* use it as it is */ }
  const el = document.getElementById(id);
  if (!el) return null;
  const landing = landings.get(href)?.();
  if (landing != null) return Math.round(landing);
  // Leave room for the header, unless the section asks for its own (e.g. scroll-mt-24).
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || HEADER_OFFSET;
  return Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - margin));
}

/**
 * Smoothly scrolls to a hash-identified section, waiting for it if it is still
 * loading, and correcting course if sections above it appear on the way.
 * Updates the browser URL bar once it sets off.
 *
 * @param href  Hash string, e.g. "#contact"
 */
export function scrollToSection(href: string): void {
  let aimed: number | null = null;
  let before: number | null = null;

  const aim = (to: number) => {
    // Don't stack duplicate history entries for the same hash; keep the router's own state.
    if (window.location.hash !== href) {
      const { state } = window.history;
      window.history.replaceState({ ...state, leftAt: Math.round(window.scrollY) }, '');
      window.history.pushState({ ...state, leftAt: undefined }, '', href);
    }
    activeLenis?.resize?.();
    glideTo(to);
    aimed = to;
  };

  const now = destinationOf(href);
  if (now !== null) aim(now);
  // Homepage sections mount progressively; make sure the target gets rendered.
  else window.dispatchEvent(new Event(MOUNT_ALL_SECTIONS_EVENT));

  steer(() => {
    const to = destinationOf(href);
    // Only trust a position that has stopped moving.
    if (to !== null && to === before && (aimed === null || Math.abs(to - aimed) > 4)) aim(to);
    before = to;
    return false;
  }, 120, 3500);
}

/** Back or Forward within one page: to where the visitor followed a link from, or else to the section. */
export function followHistory(state: { leftAt?: number } | null): void {
  const { hash } = window.location;
  if (hash === '#main-content') return; // skip link: native focus jump
  if (typeof state?.leftAt === 'number') jumpTo(state.leftAt);
  else if (hash) scrollToSection(hash);
  else jumpTo(0);
}

/** Return to where the visitor was on this page, as soon as it is tall enough again. */
export function restoreScroll(y: number): void {
  let settled = 0;
  steer(() => {
    window.dispatchEvent(new Event(MOUNT_ALL_SECTIONS_EVENT));
    if (document.documentElement.scrollHeight - window.innerHeight < y - 2) return false;
    if (Math.abs(window.scrollY - y) <= 2) return ++settled > 8;
    settled = 0;
    activeLenis?.resize?.();
    if (activeLenis) activeLenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo(0, y);
    return false;
  }, 60, 2500);
}
