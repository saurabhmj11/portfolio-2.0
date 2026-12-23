import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, Briefcase, Zap, User, Mail } from 'lucide-react';
import { scrollToSection, MOUNT_ALL_SECTIONS_EVENT } from '../utils/scrollToSection';

// ---------------------------------------------------------------------------
// Types & Constants
// ---------------------------------------------------------------------------

interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  href: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home',     label: 'Home',     icon: <Home      size={18} strokeWidth={1.8} />, href: '#home'     },
  { id: 'projects', label: 'Work',     icon: <Briefcase size={18} strokeWidth={1.8} />, href: '#projects' },
  { id: 'services', label: 'Services', icon: <Zap       size={18} strokeWidth={1.8} />, href: '#services' },
  { id: 'about',    label: 'About',    icon: <User      size={18} strokeWidth={1.8} />, href: '#about'    },
  { id: 'contact',  label: 'Contact',  icon: <Mail      size={18} strokeWidth={1.8} />, href: '#contact'  },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * MobileBottomNav
 *
 * Native-feeling bottom navigation bar for mobile viewports.
 *
 * Features:
 * - Auto-hides when scrolling down; reappears when scrolling up
 * - Highlights the active section via IntersectionObserver
 * - Animated indicator pill slides between tabs (Framer Motion layoutId)
 * - Haptic feedback via the Vibration API when available
 * - Cross-route navigation: pushes `/#hash` and lets App.tsx resolve the scroll
 */
const MobileBottomNav: React.FC = () => {
  const location     = useLocation();
  const navigate     = useNavigate();
  const [activeId,  setActiveId]  = useState('home');
  const [visible,   setVisible]   = useState(true);
  const lastScrollY  = useRef(0);
  const ticking      = useRef(false);

  // ── Active section detection ─────────────────────────────────────────────
  // One observer on a band across the middle of the viewport, so a section of
  // any height becomes active while it crosses the centre line. Sections mount
  // progressively (and per route), so watch the DOM and observe late arrivals.
  useEffect(() => {
    const observed = new Set<Element>();

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveId(entry.target.id);
        });
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: 0 },
    );

    const observeSections = () => {
      NAV_ITEMS.forEach(({ id }) => {
        const el = document.getElementById(id);
        if (el && !observed.has(el)) {
          observed.add(el);
          io.observe(el);
        }
      });
    };

    observeSections();
    const mo = new MutationObserver(observeSections);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener(MOUNT_ALL_SECTIONS_EVENT, observeSections);

    return () => {
      io.disconnect();
      mo.disconnect();
      window.removeEventListener(MOUNT_ALL_SECTIONS_EVENT, observeSections);
    };
  }, [location.pathname]);

  // ── Auto-hide on scroll down ──────────────────────────────────────────────
  useEffect(() => {
    const handleScroll = () => {
      if (ticking.current) return;
      ticking.current = true;

      requestAnimationFrame(() => {
        const currentY = window.scrollY;
        const delta    = currentY - lastScrollY.current;

        if (Math.abs(delta) > 10) {
          setVisible(delta < 0 || currentY < 60);
        }

        lastScrollY.current = currentY;
        ticking.current     = false;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // ── Navigation handler ───────────────────────────────────────────────────
  const handleNavClick = useCallback(
    (e: React.MouseEvent, href: string, id: string) => {
      e.preventDefault();
      if (navigator.vibrate) navigator.vibrate(15);
      setActiveId(id);

      if (location.pathname !== '/') {
        navigate(`/${href}`);
        return;
      }

      scrollToSection(href);
    },
    [location.pathname, navigate],
  );

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <AnimatePresence>
      {visible && (
        <motion.nav
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0,   opacity: 1 }}
          exit={{ y: 100,    opacity: 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 40, mass: 1 }}
          className="fixed bottom-0 left-0 right-0 z-[200] md:hidden"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          aria-label="Mobile navigation"
        >
          {/* Glassmorphic pill container */}
          <div
            className="mx-3 mb-3 flex items-center justify-around rounded-2xl px-2 py-2"
            style={{
              background:           'rgba(10, 10, 10, 0.85)',
              backdropFilter:       'blur(20px)',
              WebkitBackdropFilter: 'blur(20px)',
              border:               '1px solid rgba(255, 255, 255, 0.08)',
              boxShadow:            '0 -4px 32px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.04)',
            }}
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeId === item.id;

              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item.href, item.id)}
                  className="relative flex flex-col items-center justify-center flex-1 py-1.5 min-h-[52px] rounded-xl transition-colors duration-200 no-underline"
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {/* Sliding active background pill */}
                  <AnimatePresence>
                    {isActive && (
                      <motion.div
                        layoutId="nav-active-pill"
                        className="absolute inset-[2px] rounded-xl"
                        style={{
                          background: 'rgba(255,255,255,0.07)',
                          border:     '1px solid rgba(255,255,255,0.1)',
                        }}
                        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      />
                    )}
                  </AnimatePresence>

                  {/* Icon */}
                  <span
                    className="relative z-10 transition-all duration-300"
                    style={{
                      color:     isActive ? '#ffffff' : 'rgba(255,255,255,0.6)',
                      transform: isActive ? 'scale(1.1)' : 'scale(1)',
                    }}
                  >
                    {item.icon}
                  </span>

                  {/* Label */}
                  <span
                    className="relative z-10 text-[10px] font-mono uppercase tracking-widest mt-0.5 transition-all duration-300"
                    style={{
                      color:         isActive ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.5)',
                      letterSpacing: '0.08em',
                    }}
                  >
                    {item.label}
                  </span>

                  {/* Active accent dot */}
                  <AnimatePresence>
                    {isActive && (
                      <motion.div
                        layoutId="nav-dot"
                        className="absolute bottom-1 w-1 h-1 rounded-full"
                        style={{ background: 'linear-gradient(90deg, #3b82f6, #8b5cf6)' }}
                        transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                      />
                    )}
                  </AnimatePresence>
                </a>
              );
            })}
          </div>
        </motion.nav>
      )}
    </AnimatePresence>
  );
};

export default MobileBottomNav;
