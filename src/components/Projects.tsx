import { useCallback, useEffect, useState } from 'react';
import { useInView } from 'react-intersection-observer';
import { useAudioDirector } from '../context/AudioContext';
import useIsMobile from '../hooks/useIsMobile';
import { prefersReducedMotion } from '../hooks/useIdleReady';
import { useCardFlight } from '../hooks/useCardFlight';
import ScrollReveal from './ScrollReveal';
import ScrambleText from './ScrambleText';
import WorkShowcase from './WorkShowcase';
import ProjectModal from './ProjectModal';
import RagJourney from './journey/RagJourney';
import projectsData, { type Project } from '../data/projectsData';
import SpaceLayer, { Asteroids } from './space/SpaceLayer';

const PROJECT_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'ai', label: 'AI & Agents' },
    { id: 'web', label: 'Web & Platforms' },
    { id: 'rpa', label: 'RPA & Automation' },
] as const;

type FilterId = typeof PROJECT_FILTERS[number]['id'];

const matchesFilter = (project: Project, filter: FilterId): boolean => {
    if (filter === 'all') return true;
    const cat = project.category.toLowerCase();
    if (filter === 'ai') return /\b(ai|rag|data)\b|agent/.test(cat);
    if (filter === 'web') return cat.includes('web') || cat.includes('booking') || cat.includes('corporate');
    if (filter === 'rpa') return cat.includes('rpa') || cat.includes('automation');
    return true;
};

/** The strongest work, shown first and large. The rest is listed by name. */
const FEATURED = new Set(['doc-ai', 'multi-agent-research', 'oneoffice-automation', 'dataos', 'hire-me-os']);

/**
 * Selected Work.
 *
 * Desktop: a scroll-driven embedding space of the projects — a live RAG pass
 * (query → retrieve → generate) where every project node is clickable.
 * Everyone (and the only view on phones / reduced motion): large panels for the
 * strongest projects and a list of the rest (WorkShowcase). Both open the same project detail modal.
 */
const Projects = () => {
    const [selected, setSelected] = useState<Project | null>(null);
    const [activeFilter, setActiveFilter] = useState<FilterId>('all');
    const filteredProjects = projectsData.filter(p => matchesFilter(p, activeFilter));
    const isMobile = useIsMobile();
    const showJourney = !isMobile && !prefersReducedMotion();
    const [ref, inView] = useInView({ threshold: 0.05 });

    const { playSectionChime } = useAudioDirector();
    useEffect(() => {
        if (inView) playSectionChime('projects');
    }, [inView, playSectionChime]);

    // The card's image flies into the pop-up and back (see useCardFlight).
    const { prepare, open: startFlight, imageReady, prepareReturn } = useCardFlight();
    const [fromCard, setFromCard] = useState(false);

    // Opened from the 3D journey: no card to fly from, so the pop-up animates in as usual.
    const openById = useCallback((id: string) => {
        const p = projectsData.find(x => x.id === id);
        if (p) { setFromCard(false); setSelected(p); }
    }, []);
    const openFromCard = (project: Project) => {
        setFromCard(prepare(project.id));
        setSelected(project);
    };
    const close = useCallback(() => {
        const flyBack = prepareReturn();
        setSelected(null);
        // Next frame: the scroll lock is off again, so the card is measured where it will be.
        if (flyBack) requestAnimationFrame(flyBack);
    }, [prepareReturn]);

    return (
        <section ref={ref} id="projects" className="relative z-10 w-full bg-background">
            <SpaceLayer seed={1}><Asteroids seed={1} count={5} /></SpaceLayer>

            {/* Heading */}
            <div className="max-w-7xl mx-auto px-6 md:px-12 pt-24 md:pt-32 pb-10 md:pb-16">
                <ScrollReveal>
                    <span className="text-[11px] md:text-xs font-mono text-white/65 uppercase tracking-[0.3em] mb-4 block">// SELECTED WORK</span>
                    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
                        <h2 className="text-[clamp(2.75rem,8vw,6.5rem)] font-display font-black leading-[0.9] tracking-tighter uppercase text-white">
                            <ScrambleText text="Selected" />
                            <span className="text-gray-500 italic ml-4"><ScrambleText text="Works" /></span>
                        </h2>
                        <p className="max-w-sm text-gray-400 font-mono text-xs leading-relaxed border-l border-white/10 pl-4">
                            {showJourney
                                ? 'Scroll to watch retrieval search my work. Click any project to open it.'
                                : 'Tap a project to open the details.'}
                        </p>
                    </div>
                </ScrollReveal>
            </div>

            {showJourney && <RagJourney onSelect={openById} />}

            {/* All projects */}
            <div id="projects-grid" className="max-w-7xl mx-auto px-6 md:px-12 pb-24 md:pb-32 scroll-mt-24">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
                    {showJourney ? (
                        <h3 aria-live="polite" className="font-mono text-[11px] md:text-xs uppercase tracking-[0.3em] text-white/65">
                            Showing {filteredProjects.length} of {projectsData.length} projects
                        </h3>
                    ) : (
                        <span />
                    )}
                    <div role="group" aria-label="Filter projects" className="flex flex-wrap gap-2">
                        {PROJECT_FILTERS.map((filter) => (
                            <button
                                key={filter.id}
                                type="button"
                                aria-pressed={activeFilter === filter.id}
                                onClick={() => setActiveFilter(filter.id)}
                                className={`px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider border transition-colors cursor-pointer ${
                                    activeFilter === filter.id
                                        ? 'bg-white text-black border-white font-bold'
                                        : 'bg-white/[0.03] text-gray-400 border-white/10 hover:text-white hover:border-white/30'
                                }`}
                            >
                                {filter.label}
                            </button>
                        ))}
                    </div>
                </div>
                <WorkShowcase
                    featured={filteredProjects.filter(p => FEATURED.has(p.id))}
                    more={filteredProjects.filter(p => !FEATURED.has(p.id))}
                    onOpen={openFromCard}
                />
            </div>

            <ProjectModal
                project={selected}
                onClose={close}
                fromCard={fromCard}
                onOpened={startFlight}
                onImageReady={imageReady}
            />
        </section>
    );
};

export default Projects;
