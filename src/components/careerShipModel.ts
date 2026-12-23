import * as THREE from 'three';
import type { ShipPose } from '../utils/shipFlight';

/**
 * The career spaceship: a small starfighter built from code (no model file) in
 * its own tiny transparent canvas. Nose along +X, roof towards the camera (+Z).
 */
export interface CareerShip {
    canvas: HTMLCanvasElement;
    /** Compile the shaders ahead of time. Don't dispose until this settles. */
    warmUp: () => Promise<void>;
    setAccent: (color: string) => void;
    resize: (size: number) => void;
    render: (pose: ShipPose, seconds: number) => void;
    /** The browser took the WebGL context away. */
    lost: () => boolean;
    dispose: () => void;
}

/** Extruded flat plate from a 2D outline, centred on its thickness. */
function plate(points: [number, number][], thickness: number, bevel = 0.02) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), {
        depth: thickness, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1,
    });
    g.translate(0, 0, -thickness / 2);
    return g;
}

/** Soft round glow for the engines. */
function glowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.3, 'rgba(255,255,255,0.45)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 64);
    }
    return new THREE.CanvasTexture(c);
}

/** Throws if WebGL isn't available; the caller keeps the glowing dot instead. */
export function createCareerShip(size: number, color: string): CareerShip {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    // Slightly behind and below, so you see the hull's depth rather than a flat top view.
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
    camera.position.set(0, -6.2, 12.6);
    camera.lookAt(0, 0, 0);

    const accent = new THREE.Color(color);
    const accentTarget = accent.clone();

    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x0a1022, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 3.2);
    key.position.set(-4, 5, 8);
    const rim = new THREE.DirectionalLight(accent, 2.4);
    rim.position.set(5, -6, 2);
    scene.add(key, rim);

    const hullMat = new THREE.MeshStandardMaterial({ color: 0xdbe4f0, metalness: 0.35, roughness: 0.38 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x8d9bb3, metalness: 0.45, roughness: 0.42, flatShading: true });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b2334, metalness: 0.6, roughness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x07131f, metalness: 0.2, roughness: 0.08, emissive: accent.clone(), emissiveIntensity: 0.35 });
    const lightMat = new THREE.MeshBasicMaterial({ color: accent.clone(), toneMapped: false });
    const flameMat = new THREE.MeshBasicMaterial({ color: accent.clone(), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const glowMap = glowTexture();
    const glowMat = new THREE.SpriteMaterial({ map: glowMap, color: accent.clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });

    // heading (screen plane) > body (bank and pitch)
    const heading = new THREE.Group();
    const body = new THREE.Group();
    body.rotation.order = 'XYZ';
    heading.add(body);
    scene.add(heading);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
        const mesh = new THREE.Mesh(g, m);
        mesh.position.set(x, y, z);
        body.add(mesh);
        return mesh;
    };

    // Fuselage: a smooth needle, flattened a little.
    const profile = new THREE.SplineCurve([
        [0.26, -1.45], [0.4, -1.1], [0.46, -0.4], [0.4, 0.4], [0.24, 1.2], [0.1, 1.8], [0.001, 2.1],
    ].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(28).map(p => new THREE.Vector2(Math.max(p.x, 0.001), p.y));
    const hull = new THREE.LatheGeometry(profile, 28);
    hull.rotateZ(-Math.PI / 2);
    hull.scale(1, 1, 0.72);
    add(hull, hullMat);
    const tail = new THREE.CylinderGeometry(0.27, 0.2, 0.16, 20);
    tail.rotateZ(-Math.PI / 2);
    add(tail, darkMat, -1.5);

    // Cockpit
    const glass = new THREE.SphereGeometry(0.3, 22, 14);
    glass.scale(1.75, 0.72, 0.62);
    add(glass, glassMat, 0.62, 0, 0.2);

    const flames: THREE.Group[] = [];
    const glows: THREE.Sprite[] = [];
    for (const side of [1, -1]) {
        const at = (pts: [number, number][]) => pts.map(([x, y]): [number, number] => [x, y * side]);

        // Swept main wing, with a light strip along its leading edge
        const wing = add(plate(at([[0.55, 0.25], [-0.62, 1.62], [-1.12, 1.7], [-1.0, 0.25]]), 0.05), wingMat);
        wing.rotation.x = side * 0.1;
        const strip = add(new THREE.BoxGeometry(1.5, 0.05, 0.05), lightMat, 0.02, side * 0.95, 0.12);
        strip.rotation.z = side * -0.865;
        // Small forward winglet
        add(plate(at([[1.25, 0.12], [0.86, 0.6], [0.66, 0.6], [0.8, 0.12]]), 0.03), darkMat);
        // Canted tail fin
        const fin = plate([[-0.62, 0], [-1.42, 0.62], [-1.62, 0.62], [-1.4, 0]], 0.04);
        fin.rotateX(Math.PI / 2 - side * 0.35);
        add(fin, wingMat, 0, side * 0.32, 0.18);

        // Engine pod, glowing ring and flame
        const pod = new THREE.CylinderGeometry(0.17, 0.21, 0.95, 18);
        pod.rotateZ(-Math.PI / 2);
        add(pod, darkMat, -0.95, side * 0.62, -0.02);
        const ring = new THREE.TorusGeometry(0.18, 0.035, 8, 22);
        ring.rotateY(Math.PI / 2);
        add(ring, lightMat, -1.43, side * 0.62, -0.02);

        const flame = new THREE.Group();
        flame.position.set(-1.45, side * 0.62, -0.02);
        // Unit length, base at the nozzle, so scale.x is the flame's length.
        for (const [radius, mat, length] of [[0.17, flameMat, 1], [0.09, coreMat, 0.62]] as const) {
            const cone = new THREE.ConeGeometry(radius, length, 16, 1, true);
            cone.rotateZ(Math.PI / 2);
            cone.translate(-length / 2, 0, 0);
            flame.add(new THREE.Mesh(cone, mat));
        }
        body.add(flame);
        flames.push(flame);
        const glow = new THREE.Sprite(glowMat);
        glow.position.set(-1.55, side * 0.62, 0);
        body.add(glow);
        glows.push(glow);
    }
    // Light along the spine
    add(new THREE.BoxGeometry(1.1, 0.06, 0.04), lightMat, -0.55, 0, 0.33);

    let time = 0;
    const tinted = [rim.color, glassMat.emissive, lightMat.color, flameMat.color, glowMat.color];

    return {
        canvas: renderer.domElement,
        warmUp: async () => {
            await renderer.compileAsync(scene, camera);
            // Drivers without parallel compile stall on first use, so take that hit here too.
            renderer.render(scene, camera);
        },
        setAccent: c => { accentTarget.set(c); },
        resize: s => {
            // The window may have moved to a screen with another density.
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.setSize(s, s);
        },
        render: (pose, seconds) => {
            time += seconds;
            accent.lerp(accentTarget, 1 - Math.exp(-5 * seconds));
            tinted.forEach(c => c.copy(accent));

            heading.rotation.z = -pose.heading;
            // Leans to show its side, more so on the narrow vertical runs, and sways while it hovers.
            const lean = 0.3 + 0.4 * Math.abs(Math.sin(pose.heading));
            // The lean fades in a turn; added to a full bank it would tip the ship edge-on.
            const roll = lean * (1 - Math.min(1, Math.abs(pose.bank))) + pose.bank * 0.7;
            body.rotation.x = roll + Math.sin(time * 1.3) * 0.12;
            body.rotation.y = Math.sin(time * 1.7 + 1) * 0.05 - pose.thrust * 0.08;
            body.position.z = Math.sin(time * 2.1) * 0.05;

            const flicker = 1 + Math.sin(time * 47) * 0.07 + Math.sin(time * 31) * 0.06;
            flames.forEach(f => {
                const width = 0.8 + pose.thrust * 0.35;
                f.scale.set((0.4 + pose.thrust * 1.5) * flicker, width, width);
            });
            glows.forEach(g => g.scale.setScalar((0.75 + pose.thrust * 0.75) * flicker));
            renderer.render(scene, camera);
        },
        lost: () => renderer.getContext().isContextLost(),
        dispose: () => {
            scene.traverse(o => { if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose(); });
            [hullMat, wingMat, darkMat, glassMat, lightMat, flameMat, coreMat, glowMat].forEach(m => m.dispose());
            glowMap.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            renderer.domElement.remove();
        },
    };
}
