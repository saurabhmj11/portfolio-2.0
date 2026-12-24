
import React, { useRef, Suspense, useEffect, useState } from 'react';
import { motion, useScroll, useTransform, MotionStyle } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useInView } from 'react-intersection-observer';
import { useAudioDirector } from '../context/AudioContext';
import TextReveal from './TextReveal';
import Magnetic from './Magnetic';
import { ArrowDown, Github, FileText } from 'lucide-react';
import HackerText from './HackerText';
import ErrorBoundary from './ErrorBoundary';
import HeroLaunch from './HeroLaunch';
import useIsMobile from '../hooks/useIsMobile';
import { prefersReducedMotion, useIdleReady } from '../hooks/useIdleReady';
import { scrollToSection } from '../utils/scrollToSection';
import { useIntroDone } from '../utils/introSignal';

const InteractiveCore = React.lazy(() => import('./InteractiveCore'));

gsap.registerPlugin(ScrollTrigger);

const Hero = () => {
    const isMobile = useIsMobile();
    // The 6 MB background video and the WebGL core are decoration: start them
    // only once the page is interactive so they never delay first paint.
    const idle = useIdleReady();
    const containerRef = useRef<HTMLElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const headlineRef = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ["start start", "end start"]
    });

    const { playSectionChime } = useAudioDirector();
    // Lower threshold so audio fires immediately on mobile
    const [inViewRef, inView] = useInView({ threshold: 0.1 });

    const [coreInViewRef, coreInView] = useInView({ threshold: 0, rootMargin: "200px" });
    // Mount the WebGL core once and keep it: InteractiveCore pauses its own
    // render loop off-screen, so unmounting only forces a costly rebuild.
    const [coreMounted, setCoreMounted] = useState(false);
    useEffect(() => {
        if (coreInView) setCoreMounted(true);
    }, [coreInView]);

    // Entrances wait for the preloader to lift so they're actually seen.
    const introDone = useIntroDone();

    // Don't keep decoding the background video while the hero is off screen.
    const videoRef = useRef<HTMLVideoElement>(null);
    useEffect(() => {
        const v = videoRef.current;
        if (!v) return;
        if (inView) {
            v.play().catch(() => { /* autoplay blocked: stays on first frame */ });
        } else {
            v.pause();
        }
    }, [inView, idle, isMobile]);

    // Merge refs for Framer Motion scroll and Intersection Observer
    const setRefs = React.useCallback(
        (node: HTMLElement | null) => {
            // @ts-expect-error -- containerRef is typed as RefObject<HTMLElement> but accepts null from callback ref
            containerRef.current = node;
            inViewRef(node);
            coreInViewRef(node);
        },
        [inViewRef, coreInViewRef]
    );

    useEffect(() => {
        if (inView) {
            playSectionChime('hero');
        }
    }, [inView, playSectionChime]);

    // Slight parallax for the text
    const y = useTransform(scrollYProgress, [0, 1], ["0%", "50%"]);
    const opacity = useTransform(scrollYProgress, [0, 0.5], [1, 0]);
    const videoOpacity = useTransform(scrollYProgress, [0, 0.6], [1, 0]);

    useEffect(() => {
        if (!introDone && !prefersReducedMotion()) return;
        const ctx = gsap.context(() => {
            if (prefersReducedMotion()) {
                gsap.set(['.hero-intro', '.hero-connector', '.hero-cta'], { opacity: 1, clearProps: 'transform' });
                return;
            }
            // Use a shorter delay on mobile to prevent perceived black screen
            const isMobileDevice = window.innerWidth < 768;
            const tl = gsap.timeline({ delay: isMobileDevice ? 0 : 0.1 });

            tl.fromTo('.hero-intro',
                { opacity: 0, x: isMobileDevice ? 0 : -50 },
                { opacity: 1, x: 0, duration: isMobileDevice ? 0.4 : 0.8, ease: 'power3.out' }
            )
                .fromTo('.hero-connector',
                    { opacity: 0, rotation: -20, scale: 0.8 },
                    { opacity: 1, rotation: 0, scale: 1, duration: 0.6, ease: 'back.out(1.7)' },
                    "-=0.3"
                )
                .fromTo('.hero-cta',
                    { opacity: 0, scale: 0.9 },
                    { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(1.5)' },
                    "-=0.3"
                );

        }, containerRef);

        return () => ctx.revert();
    }, [introDone]);

    return (
        <section
            id="home"
            ref={setRefs}
            data-ambient-hue="230"
            data-ambient-sat="20%"
            data-ambient-lit="3%"
            className="relative min-h-[100dvh] w-full flex flex-col items-center justify-start overflow-x-hidden bg-transparent text-white px-4 pt-32 pb-24"
        >
            {/* ── Background Video (desktop only) ── */}
            {!isMobile && idle && !prefersReducedMotion() && (
                <motion.div
                    className="absolute inset-0 z-0 overflow-hidden pointer-events-none"
                    style={{ opacity: videoOpacity }}
                >
                    <video
                        ref={videoRef}
                        src="/hero-video.webm"
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload="metadata"
                        className="absolute inset-0 w-full h-full object-cover scale-105"
                        style={{ filter: 'brightness(0.35) saturate(1.4)' }}
                        aria-hidden="true"
                    />
                    {/* Vignette so edges blend into the dark bg */}
                    <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,#020202_80%)]" />
                </motion.div>
            )}

            {/* Ambient glow — sits above video */}
            <div className="absolute inset-0 z-[1] flex items-center justify-center pointer-events-none">
                <div className="w-[80vw] h-[80vw] md:w-[40vw] md:h-[40vw] rounded-full bg-neon-purple/20 blur-[100px] animate-pulse-glow" />
            </div>

            {/* Gradient fade to bg at the bottom */}
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-background/90 z-[2]" />

            {/* 3D Components — Desktop only, behind text (z-20), text is z-40 */}
            {!isMobile && idle && coreMounted && !prefersReducedMotion() ? (
                <div className="absolute inset-0 z-[3] pointer-events-auto mix-blend-screen overflow-hidden">
                    <ErrorBoundary fallback={<div className="absolute inset-0 mobile-mesh-bg pointer-events-none" />}>
                        <Suspense fallback={null}>
                            <InteractiveCore />
                        </Suspense>
                    </ErrorBoundary>
                </div>
            ) : (
                <div className="absolute inset-0 z-[1] mobile-mesh-bg pointer-events-none" />
            )}

            {/* Scroll: a spaceship launches and blasts the headline apart */}
            <HeroLaunch hero={containerRef} content={contentRef} headline={headlineRef} ready={introDone} idle={idle} />

            {/* Main Content — always on top of 3D canvas, with isolation so blend modes don't bleed */}
            <motion.div
                ref={contentRef}
                style={{ y, opacity, isolation: 'isolate' } as MotionStyle}
                className="relative z-40 pointer-events-none flex flex-col items-center text-center w-full px-2 md:px-0 max-w-[90vw] my-auto"
            >
                {/* ── Open to Work badge ── */}
                <motion.div
                    initial={{ opacity: 0, y: -20 }}
                    animate={introDone ? { opacity: 1, y: 0 } : { opacity: 0, y: -20 }}
                    transition={{ delay: 0.2, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className="flex items-center gap-2.5 px-4 py-2 mb-6 rounded-full border border-green-500/30 bg-green-500/5 backdrop-blur-sm pointer-events-auto"
                >
                    <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500" />
                    </span>
                    <span className="text-green-400 text-xs font-mono tracking-widest uppercase">Open to Work — AI / LLM Roles</span>
                </motion.div>

                {/* One real heading for search engines and screen readers; the big
                    animated rows below are decorative (aria-hidden). */}
                <h1 className="sr-only">Saurabh Lokhande — Generative AI Engineer &amp; Software Developer</h1>

                {/* Extraordinary Typography Block */}
                <div ref={headlineRef} aria-hidden="true" className="flex flex-col w-full max-w-7xl mx-auto leading-[0.85] font-display font-bold tracking-tighter uppercase cursor-default relative text-white px-0 lg:px-12">

                    {/* Row 1: I'm a Generative AI */}
                    <div className="flex flex-col items-center md:items-start relative z-10 w-full md:pl-[10%] mb-4 md:-mb-6 animate-float">
                        <span className="hero-intro font-serif italic text-3xl md:text-5xl text-neon-cyan opacity-0 normal-case tracking-normal md:pl-16 mb-2 mix-blend-screen">
                            I'm a
                        </span>
                        <div className="text-[clamp(2rem,11.5vw,9rem)] text-center md:text-left leading-none bg-clip-text text-transparent bg-gradient-to-r from-neon-blue via-neon-cyan to-neon-purple animate-gradient-x drop-shadow-lg">
                            <HackerText text="Generative AI" speed={40} />
                        </div>
                    </div>

                    {/* Row 2: ENGINEER & (Outlined) */}
                    <div className="flex flex-col md:flex-row items-center justify-center md:justify-end relative z-0 w-full md:pr-[10%] mt-4 md:-mt-4">
                        <TextReveal fade={false} el="div" className="text-[clamp(3.5rem,11.5vw,12rem)] text-outline-strong mix-blend-screen text-center md:text-right leading-none" delay={0.15} play={introDone}>
                            ENGINEER
                        </TextReveal>
                        <span className="hero-connector font-serif italic text-4xl md:text-7xl text-blue-400 opacity-0 normal-case tracking-normal mt-2 md:mt-0 md:mb-6 md:ml-4">
                            &
                        </span>
                    </div>

                    {/* Row 3: SOFTWARE DEVELOPER */}
                    <div className="flex flex-col items-center md:items-start relative z-20 w-full md:pl-[20%] mt-4 md:-mt-8">
                        <TextReveal fade={false} el="div" className="text-[clamp(1.8rem,10vw,9rem)] text-center md:text-left leading-none" delay={0.25} play={introDone}>
                            SOFTWARE
                        </TextReveal>
                        <TextReveal fade={false} el="div" className="text-[clamp(1.8rem,10vw,9rem)] text-center md:text-left leading-[0.85]" delay={0.35} play={introDone}>
                            DEVELOPER
                        </TextReveal>
                    </div>

                </div>

                {/* Description & Buttons */}
                <div className="hero-desc mt-10 max-w-2xl flex flex-col items-center">
                    <p className="text-lg md:text-xl text-gray-300 mb-8 leading-relaxed font-light">
                        <span className="font-semibold text-white block mb-2">Hi, I'm Saurabh Lokhande</span>
                        I build retrieval and agent systems — and measure them. My Doc AI engine reaches Recall@3 97.5% on 4,584 pages.
                        <span className="block mt-3 text-sm font-mono text-gray-400">
                            Gen AI / LLM Engineer at OneOfficeAutomation · building AI since 2022 · India / Remote
                        </span>
                    </p>

                    <div className="hero-cta opacity-0 flex flex-col sm:flex-row gap-3 sm:gap-6 items-center pointer-events-auto">
                        <Magnetic>
                            <a href="#projects" onClick={(e) => { e.preventDefault(); scrollToSection('#projects'); }} className="px-6 sm:px-8 py-3.5 sm:py-4 bg-white/10 backdrop-blur-md border border-white/20 text-white font-medium rounded-full hover:bg-white/20 hover:shadow-[0_0_20px_rgba(168,85,247,0.4)] hover:border-neon-purple/50 transition-all duration-300 inline-block text-sm sm:text-base w-48 sm:w-auto text-center relative overflow-hidden group">
                                <span className="relative z-10">View Projects</span>
                                <div className="absolute inset-0 h-full w-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-[shine_1.5s_ease-in-out_infinite]" />
                            </a>
                        </Magnetic>
                        <Magnetic>
                            <a href="#contact" onClick={(e) => { e.preventDefault(); scrollToSection('#contact'); }} className="px-6 sm:px-8 py-3.5 sm:py-4 border border-white/10 bg-black/20 backdrop-blur-md text-gray-300 font-medium rounded-full hover:bg-white/10 hover:text-white hover:border-white/30 transition-all duration-300 inline-block text-sm sm:text-base w-48 sm:w-auto text-center">
                                Contact Me
                            </a>
                        </Magnetic>
                    </div>
                </div>

                {/* ── Quick links ── */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={introDone ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
                    transition={{ delay: 1.8, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className="mt-8 flex flex-wrap items-center justify-center gap-4 text-xs font-mono text-gray-500 pointer-events-auto"
                >
                    <a
                        href="https://github.com/saurabhmj11"
                        target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-1.5 hover:text-white transition-colors group"
                    >
                        <Github size={12} className="text-gray-600 group-hover:text-white transition-colors" aria-hidden="true" />
                        <span>GitHub</span>
                    </a>
                    <span className="text-gray-700" aria-hidden="true">·</span>
                    <a href="/Saurabh-Lokhande-AI-Engineer.pdf" target="_blank" rel="noopener" className="flex items-center gap-1.5 hover:text-white transition-colors group">
                        <FileText size={12} className="text-gray-600 group-hover:text-white transition-colors" aria-hidden="true" />
                        <span>Résumé (PDF)</span><span className="sr-only"> opens in a new tab</span>
                    </a>
                </motion.div>
            </motion.div>

            {/* Scroll Indicator */}
            <motion.div
                className="absolute bottom-10 left-1/2 z-20 text-white/50"
                style={{ x: '-50%' }}
                animate={{ y: [0, 10, 0] }}
                transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
            >
                <ArrowDown size={32} />
            </motion.div>

        </section>
    );
};

export default Hero;
