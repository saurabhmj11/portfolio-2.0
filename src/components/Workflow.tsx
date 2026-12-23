import { useRef } from 'react';
import { motion, useScroll, useTransform, useInView, MotionValue } from 'framer-motion';
import SpaceLayer, { Planet } from './space/SpaceLayer';

interface Step {
    num: string;
    title: string;
    tag: string;
    desc: string;
    accent: string;
    gradient: string;
    icon: string;
}

const steps = [
    {
        num: '01',
        title: 'Deep Discovery',
        tag: 'PROBLEM FRAMING',
        desc: 'Framing the problem before writing code: mapping the data, listing the ways it can fail, and deciding up front how success will be measured.',
        accent: '#3b82f6', // blue-500
        gradient: 'from-blue-500/20 to-transparent',
        icon: '◈',
    },
    {
        num: '02',
        title: 'System Design',
        tag: 'ARCHITECTURE',
        desc: 'Choosing components that fit the data, not the hype — for example hybrid BM25 + vector search when exact identifiers matter — and drawing explicit boundaries between services.',
        accent: '#8b5cf6', // violet-500
        gradient: 'from-violet-500/20 to-transparent',
        icon: '⬡',
    },
    {
        num: '03',
        title: 'Build & Evaluate',
        tag: 'MEASURE EVERY CHANGE',
        desc: 'Measuring as I build: re-timing after each change took the Doc AI engine from ~31 s to 6.7 s per answer (p50, CPU laptop), and retrieval and citation quality are scored on a 40-question eval.',
        accent: '#10b981', // emerald-500
        gradient: 'from-emerald-500/20 to-transparent',
        icon: '◎',
    },
    {
        num: '04',
        title: 'Deployment',
        tag: 'SHIP & DOCUMENT',
        desc: 'Shipping in Docker with a fallback path for when the model is down, then writing up what was measured, what failed, and what is still open.',
        accent: '#f59e0b', // amber-500
        gradient: 'from-amber-500/20 to-transparent',
        icon: '⊕',
    },
];

const StackedCard = ({ step, index, progress, active }: { step: Step; index: number; progress: MotionValue<number>; active: boolean }) => {
    // We want the card to slightly scale down and darken as the next cards stack on top of it.
    // progress is 0 to 1 for the whole section.
    // Each card starts receding when the NEXT card arrives; the last card has
    // nothing landing on it, so it stays at full scale and opacity.
    const isLast = index === steps.length - 1;
    const startRange = Math.min((index + 1) * 0.25, 0.99);
    const endRange = 1;

    // Scale and opacity effects for when the NEXT card scrolls over
    const scale = useTransform(progress, [startRange, endRange], isLast ? [1, 1] : [1, 0.9]);
    const opacity = useTransform(progress, [startRange, endRange], isLast ? [1, 1] : [1, 0.4]);
    const playState = active ? 'running' : 'paused';

    return (
        <motion.div
            className="sticky w-full max-w-5xl mx-auto rounded-[2rem] overflow-hidden flex flex-col md:flex-row items-center p-8 md:p-16 gap-8 md:gap-16 bg-white/5 backdrop-blur-lg border border-white/10 h-auto min-h-[65vh] md:h-[65vh]"
            style={{
                top: `calc(15vh + ${index * 40}px)`,
                marginBottom: '10vh',
                willChange: active ? 'transform, opacity' : 'auto',
                borderColor: `${step.accent}50`,
                boxShadow: `0 0 30px ${step.accent}15`,
                scale,
                opacity,
                transformOrigin: 'top center'
            }}
        >
            {/* Massive Background Number */}
            <div 
                className="absolute -bottom-10 -right-10 text-[15rem] md:text-[25rem] font-display font-black leading-none pointer-events-none z-0"
                style={{ color: `${step.accent}0A` }}
            >
                {step.num}
            </div>

            {/* Glowing Gradient Overlay */}
            <div className={`absolute inset-0 bg-gradient-to-br ${step.gradient} opacity-50 pointer-events-none z-0`} />

            {/* Content Left */}
            <div className="relative z-10 flex-1 w-full h-full flex flex-col justify-center">
                <div className="flex items-center gap-3 mb-6">
                    <span 
                        className="flex items-center justify-center w-10 h-10 rounded-full border text-lg"
                        style={{ borderColor: `${step.accent}50`, color: step.accent, backgroundColor: `${step.accent}10` }}
                    >
                        {step.icon}
                    </span>
                    <span className="font-mono text-xs tracking-[0.2em] uppercase" style={{ color: step.accent }}>
                        {step.tag}
                    </span>
                </div>
                
                <h3 className="text-4xl md:text-5xl font-display font-bold tracking-tight text-white mb-6">
                    {step.title}
                </h3>
                
                <p className="text-lg text-white/60 leading-relaxed font-light">
                    {step.desc}
                </p>
            </div>

            {/* Content Right (Visuals) */}
            <div className="relative z-10 hidden md:flex flex-1 w-full h-full items-center justify-center">
                {/* Abstract visualization representation of the step */}
                <div 
                    className="w-full aspect-square rounded-full border border-dashed opacity-20 relative flex items-center justify-center pointer-events-none"
                    style={{ borderColor: step.accent, animation: `spin 30s linear infinite ${playState}` }}
                >
                    <div 
                        className="w-2/3 aspect-square rounded-full border border-dotted opacity-40 absolute"
                        style={{ borderColor: step.accent, animation: `spin 20s linear infinite reverse ${playState}` }}
                    />
                    <div 
                        className="w-1/3 aspect-square rounded-full border opacity-80 absolute blur-md"
                        style={{ borderColor: step.accent, backgroundColor: step.accent, animation: `pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite ${playState}` }}
                    />
                </div>
            </div>
        </motion.div>
    );
};

const Workflow = () => {
    const containerRef = useRef<HTMLElement>(null);
    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ["start start", "end end"]
    });
    // Pause spinners / drop will-change while the section is off screen
    const sectionInView = useInView(containerRef, { margin: "200px" });

    return (
        <section
            ref={containerRef}
            id="workflow"
            className="w-full relative isolate pt-32 pb-48 px-4 bg-transparent"
        >
            <SpaceLayer seed={6}>
                <Planet name="rust" className="-left-10 top-10 w-32 md:left-[6%] md:top-24 md:w-44 opacity-90" />
            </SpaceLayer>
            {/* Header */}
            <div className="text-center mb-24 max-w-3xl mx-auto relative z-20">
                <p className="font-mono text-[11px] md:text-xs uppercase tracking-[0.3em] text-white/65 mb-4">
                    My Process
                </p>
                <h2 className="font-display font-black text-white tracking-tighter leading-none text-5xl md:text-7xl">
                    How I Build
                </h2>
                <p className="mt-6 text-white/50 text-lg md:text-xl max-w-xl mx-auto font-light">
                    A deterministic engineering loop transforming complex requirements into resilient, production-grade AI systems.
                </p>
            </div>

            {/* Sticky Cards Container */}
            <div className="relative w-full pb-[20vh]">
                {steps.map((step, index) => (
                    <StackedCard 
                        key={step.num} 
                        step={step} 
                        index={index} 
                        progress={scrollYProgress}
                        active={sectionInView}
                    />
                ))}
            </div>

            {/* Scanlines */}
            <div
                className="absolute inset-0 pointer-events-none opacity-[0.015] z-0"
                style={{
                    backgroundImage:
                        'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(255,255,255,0.4) 2px, rgba(255,255,255,0.4) 3px)',
                    backgroundSize: '100% 3px',
                }}
            />
        </section>
    );
};

export default Workflow;

