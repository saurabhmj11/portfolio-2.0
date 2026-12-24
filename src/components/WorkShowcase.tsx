import { useEffect, useRef } from 'react';
import { ArrowUpRight, PlayCircle } from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import OptimizedImage from './OptimizedImage';
import type { Project } from '../data/projectsData';
import type { TopologyData } from '../data/topology';

gsap.registerPlugin(ScrollTrigger);

/** Same condition as the stacking rules for .work-panel in index.css. */
const STACKS = '(min-width: 1024px) and (min-height: 700px) and (prefers-reduced-motion: no-preference)';

/** Zero-width space: lets a long name like OneOfficeAutomation wrap between its words. */
const breakable = (title: string) => title.replace(/([a-z])([A-Z])/g, '$1\u200b$2');

const Tags = ({ project }: { project: Project }) => (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-gray-400">
        {project.category}
        {project.demoVideo && (
            <span className="inline-flex items-center gap-1.5 text-cyan-200">
                <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" /> Demo video
            </span>
        )}
        {project.status === 'concept' && <span className="text-amber-200">Concept</span>}
    </span>
);

/** The project's real architecture, drawn over its photo. The pop-up and case study have it in words. */
const SystemSketch = ({ data }: { data: TopologyData }) => {
    const at = (id: string) => data.nodes.find(n => n.id === id);
    return (
        <span className="absolute inset-[9%] hidden sm:block" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible">
                {data.edges.map(({ from, to }) => {
                    const a = at(from), b = at(to);
                    return a && b && <line key={from + to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="work-flow" vectorEffect="non-scaling-stroke" />;
                })}
            </svg>
            {data.nodes.map(n => (
                <span
                    key={n.id}
                    style={{ left: `${n.x}%`, top: `${n.y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-xl border border-cyan-300/50 bg-[#07070d]/90 px-3 py-2 text-[13px] text-white"
                >
                    {n.label}
                </span>
            ))}
        </span>
    );
};

interface WorkShowcaseProps {
    /** One large panel each. */
    featured: Project[];
    /** Listed by name underneath. */
    more: Project[];
    onOpen: (project: Project) => void;
}

/**
 * The strongest projects as large panels that stack over one another while
 * scrolling, then the rest as a list. On phones and short windows the panels
 * simply follow each other.
 */
const WorkShowcase = ({ featured, more, onOpen }: WorkShowcaseProps) => {
    const list = useRef<HTMLUListElement>(null);
    const shown = featured.map(p => p.id).join();

    // Each panel sinks back and dims as the next one slides over it.
    useEffect(() => {
        const mm = gsap.matchMedia();
        mm.add(STACKS, () => {
            const items = gsap.utils.toArray<HTMLElement>(':scope > li', list.current);
            items.slice(0, -1).forEach((item, i) => {
                gsap.timeline({
                    defaults: { ease: 'none' },
                    scrollTrigger: {
                        trigger: items[i + 1],
                        // From the moment they touch. On a tall screen the next one is in view well before that.
                        start: () => `top ${Math.min(window.innerHeight, parseFloat(getComputedStyle(item).top) + item.offsetHeight)}px`,
                        end: 'top 120px',
                        scrub: true,
                        invalidateOnRefresh: true,
                    },
                })
                    .to(item.querySelector('.work-panel'), { scale: 0.93 }, 0)
                    .to(item.querySelector('.work-shade'), { opacity: 0.6 }, 0);
            });
        });
        return () => mm.revert();
    }, [shown]);

    /** Tabbing back can land on a panel that lies under later ones: scroll to where it is on top. */
    const uncover = (e: React.FocusEvent<HTMLButtonElement>, i: number) => {
        const panel = e.currentTarget, item = panel.parentElement, next = item?.nextElementSibling;
        if (!item || !next || !list.current || !panel.matches(':focus-visible') || !window.matchMedia(STACKS).matches) return;
        const { top, height } = panel.getBoundingClientRect();
        if (next.getBoundingClientRect().top > top + height / 2) return;
        const style = getComputedStyle(item);
        const natural = list.current.getBoundingClientRect().top + window.scrollY + i * (item.offsetHeight + parseFloat(style.marginBottom));
        window.scrollTo(0, natural - parseFloat(style.top));
    };

    return (
        <>
            <ul ref={list} className="work-stack">
                {featured.map((project, i) => (
                    <li key={project.id} style={{ '--i': i } as React.CSSProperties}>
                        <button
                            type="button"
                            onClick={() => onOpen(project)}
                            onFocus={e => uncover(e, i)}
                            className="work-panel group relative w-full text-left overflow-hidden rounded-[32px] border border-white/10 hover:border-cyan-400/40 bg-[#0b0b14] transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 flex flex-col-reverse lg:grid lg:grid-cols-[1fr_1.15fr]"
                        >
                            <span className="flex flex-col gap-5 min-w-0 p-6 sm:p-8 xl:p-12">
                                <Tags project={project} />
                                <span className="flex items-start justify-between gap-4">
                                    <span className="min-w-0 text-[clamp(2.1rem,4.4vw,4.25rem)] font-display font-extrabold leading-[0.96] tracking-[-0.04em] text-white">{breakable(project.title)}</span>
                                    <ArrowUpRight className="w-7 h-7 mt-1 shrink-0 text-gray-500 group-hover:text-white group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-all" aria-hidden="true" />
                                </span>
                                <span className="text-base text-gray-300 leading-relaxed max-w-[52ch] line-clamp-4">{project.description}</span>
                                {project.metrics.length > 0 && (
                                    // The proof, visible without opening the project.
                                    <span className="mt-auto pt-2 flex flex-wrap gap-x-9 gap-y-4">
                                        {project.metrics.slice(0, 3).map(m => (
                                            <span key={m.label} className="flex flex-col">
                                                <span className="text-[clamp(1.6rem,2.4vw,2.25rem)] leading-tight font-display font-bold text-cyan-200 tabular-nums">{m.value}</span>
                                                <span className="text-[13px] text-gray-400">{m.label}</span>
                                            </span>
                                        ))}
                                    </span>
                                )}
                            </span>
                            <span className="relative block h-56 sm:h-80 lg:h-auto">
                                <span data-card-media={project.id} className="absolute inset-0 overflow-hidden rounded-t-[31px] lg:rounded-l-none lg:rounded-r-[31px]">
                                    <OptimizedImage
                                        src={project.image}
                                        alt=""
                                        width={1200}
                                        quality={65}
                                        className="w-full h-full object-cover grayscale contrast-125 brightness-75 group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700"
                                        wrapperClassName="w-full h-full"
                                    />
                                </span>
                                {project.topology && <span className="absolute inset-0 bg-black/45" />}
                                <span className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#0b0b14] to-transparent to-45%" />
                                {project.topology && <SystemSketch data={project.topology} />}
                            </span>
                            <span className="work-shade absolute inset-0 bg-black opacity-0 pointer-events-none" />
                        </button>
                    </li>
                ))}
            </ul>

            {more.length > 0 && (
                <>
                    {featured.length > 0 && <h3 className="pt-6 pb-5 text-2xl md:text-3xl font-display font-bold text-white">More projects</h3>}
                    <ul className="work-list">
                        {more.map(project => (
                            <li key={project.id} className="border-t border-white/10 last:border-b">
                                <button
                                    type="button"
                                    onClick={() => onOpen(project)}
                                    className="group w-full py-5 text-left flex flex-col gap-1.5 md:flex-row md:items-center md:justify-between md:gap-8 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                                >
                                    <span className="min-w-0 text-xl md:text-[1.7rem] font-display font-bold leading-tight tracking-tight text-white md:group-hover:translate-x-4 transition-transform duration-500">{breakable(project.title)}</span>
                                    <span className="flex items-center gap-5 shrink-0">
                                        <Tags project={project} />
                                        <ArrowUpRight className="hidden md:block w-5 h-5 text-gray-500 group-hover:text-white transition-colors" aria-hidden="true" />
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </>
    );
};

export default WorkShowcase;
