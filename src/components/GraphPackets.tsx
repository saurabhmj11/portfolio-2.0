import { useRef } from 'react';
import gsap from 'gsap';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(MotionPathPlugin, useGSAP);

export interface PacketEdge {
    /** Same id the graph uses in activeEdges, e.g. "planner-searcher". */
    id: string;
    d: string;
    /** What this hop hands to the next agent. */
    payload: string;
    /** The self-correction loop travels in amber. */
    feedback?: boolean;
}

interface GraphPacketsProps {
    edges: PacketEdge[];
    activeEdges: string[];
}

const PACKETS = [0, 1, 2, 3];

/**
 * Data travelling through the graph. Each time an edge activates, a labelled
 * packet with a short tail runs along it and bursts at the next agent.
 * Rendered inside the graph's own <svg>, so it shares its coordinates.
 */
const GraphPackets = ({ edges, activeEdges }: GraphPacketsProps) => {
    const root = useRef<SVGGElement>(null);
    const seen = useRef<string[]>([]);

    const { contextSafe } = useGSAP({ scope: root });

    const send = contextSafe((edge: PacketEdge) => {
        const g = root.current?.querySelector<SVGGElement>(`[data-packet-edge="${edge.id}"]`);
        const track = g?.querySelector<SVGPathElement>('.packet-track');
        if (!g || !track) return;
        const dots = g.querySelectorAll('.packet-dot');
        const label = g.querySelector('.packet-label');
        const burst = g.querySelector('.packet-burst');
        const end = track.getPointAtLength(track.getTotalLength());
        const duration = edge.feedback ? 0.95 : 0.75;

        gsap.timeline()
            .set([dots, label], { opacity: 1 })
            .to(dots, { motionPath: { path: track }, duration, ease: 'power2.inOut', stagger: 0.05 }, 0)
            .to(label, { motionPath: { path: track }, duration, ease: 'power2.inOut' }, 0)
            .to(label, { opacity: 0, duration: 0.2 }, duration - 0.15)
            .to(dots, { opacity: 0, duration: 0.12, stagger: 0.05 }, duration)
            .fromTo(burst,
                { x: end.x, y: end.y, attr: { r: 4 }, opacity: 0.9 },
                { attr: { r: 34 }, opacity: 0, duration: 0.6, ease: 'power2.out' }, duration - 0.02);
    });

    useGSAP(() => {
        const fresh = activeEdges.filter(id => !seen.current.includes(id));
        seen.current = activeEdges;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        fresh.forEach(id => {
            const edge = edges.find(e => e.id === id);
            if (edge) send(edge);
        });
    }, { dependencies: [activeEdges] });

    return (
        <g ref={root} aria-hidden="true">
            {edges.map(edge => {
                const color = edge.feedback ? '#fbbf24' : '#67e8f9';
                return (
                    <g key={edge.id} data-packet-edge={edge.id}>
                        <path className="packet-track" d={edge.d} fill="none" stroke="none" />
                        <circle className="packet-burst" r="4" fill="none" stroke={color} strokeWidth="1.5" opacity="0" />
                        {PACKETS.map(i => (
                            <circle
                                key={i}
                                className="packet-dot"
                                r={5 - i}
                                fill={i === 0 ? '#ffffff' : color}
                                fillOpacity={1 - i * 0.2}
                                opacity="0"
                                filter={i === 0 ? 'url(#glow)' : undefined}
                            />
                        ))}
                        <g className="packet-label" opacity="0">
                            <text y="-14" textAnchor="middle" fill={color} className="font-mono" fontSize="11">{edge.payload}</text>
                        </g>
                    </g>
                );
            })}
        </g>
    );
};

export default GraphPackets;
