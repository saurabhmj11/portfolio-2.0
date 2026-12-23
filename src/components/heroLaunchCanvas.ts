import { BLAST_TRAVEL, clamp01, flightFor, glowBehind, holdUntilSeen, noise, shardPose, shatter, shipView, smooth, strikeScroll, type Point } from '../utils/heroLaunch';

/** Piece of the sprite sheet, in sheet pixels, and its centre relative to the letter's corner in CSS px. */
interface Piece { sx: number; sy: number; sw: number; sh: number; cx: number; cy: number }

interface Letter {
    /** Top-left corner in the hero with the parallax taken out, and size, in CSS px. */
    x: number; y: number; w: number; h: number;
    strike: number;
    away: number;
    /** Head start of the blast before it reaches this letter. */
    wait: number;
    /** How far apart it has flown: 0 or less is whole, 1 is gone. */
    broken: number;
    whole: Piece;
    shards: Piece[];
}

interface Line { el: HTMLElement; letters: Letter[]; strike: number }

/** A letter still to be drawn into the sheet. */
interface Job { line: Line; letter: Letter; tris: Point[][]; char: string; font: string; paint: string | CanvasGradient; outline: number; stroke: string; base: number; left: number }

export interface LaunchScene {
    w: number; h: number; viewH: number; dpr: number;
    /** Canvas and sheet pixels per CSS px. */
    scale: number; grain: number;
    /** Where the content block sits before its parallax. */
    rest: number;
    ship: { x: number; size: number };
    /** Scroll distance of the whole flight, in px. */
    flight: number;
    /** The introduction and buttons, parallax taken out. */
    intro: { top: number; bottom: number };
    lines: Line[];
    sheet: HTMLCanvasElement;
    jobs: Job[];
    /** Past this scroll the ship and its smoke are gone. */
    end: number;
}

const SHEET_W = 2048;
/** Pixel budgets: phones refuse canvases above about 16.7 million. */
const MAX_CANVAS = 12e6;
const MAX_SHEET = 14e6;
/** Room around a letter for its outline and overhang. */
const BLEED = 6;
const PUFFS = 44;
/** Bottom of the floating menu bar, roughly. */
const MENU = 100;
/** Distance over which the dimming around the introduction fades out, as a share of the screen height. */
const RAMP = 0.09;
/** How much of the fire and smoke is removed behind the introduction. */
const CLEAR = 0.86;

export const shipPixels = (w: number) => Math.round(Math.max(170, Math.min(320, w * 0.26)));

/** Gradient text paints its background through the letters; rebuild that gradient for the canvas. */
function textPaint(el: HTMLElement, root: HTMLElement, heroLeft: number, ctx: CanvasRenderingContext2D): string | CanvasGradient {
    const chain: HTMLElement[] = [];
    for (let n: HTMLElement | null = el; n && n !== root; n = n.parentElement) chain.push(n);
    for (const n of chain) {
        const s = getComputedStyle(n);
        const stops = s.backgroundImage.match(/rgba?\([^)]+\)/g);
        if (s.webkitBackgroundClip !== 'text' || !stops || stops.length < 2) continue;
        const box = n.getBoundingClientRect();
        const size = s.backgroundSize.includes('%') ? parseFloat(s.backgroundSize) / 100 : 1;
        const at = parseFloat(s.backgroundPosition) / 100 || 0;
        const left = box.left - heroLeft - at * (size - 1) * box.width;
        const g = ctx.createLinearGradient(left, 0, left + box.width * size, 0);
        stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
        return g;
    }
    return getComputedStyle(el).color;
}

/** Give every piece a place on the sheet, tallest first so little is wasted. Returns the sheet height. */
function pack(items: { piece: Piece; box: [number, number, number, number] }[], grain: number): number {
    for (const { piece: p, box: [x0, y0, x1, y1] } of items) {
        p.sw = Math.ceil((x1 - x0) * grain) + 2;
        p.sh = Math.ceil((y1 - y0) * grain) + 2;
        p.cx = x0 + p.sw / grain / 2;
        p.cy = y0 + p.sh / grain / 2;
    }
    let x = 0, y = 0, row = 0;
    for (const { piece: p } of [...items].sort((a, b) => b.piece.sh - a.piece.sh)) {
        if (x + p.sw > SHEET_W) { x = 0; y += row; row = 0; }
        p.sx = x;
        p.sy = y;
        x += p.sw;
        row = Math.max(row, p.sh);
    }
    return y + row;
}

/** Read the headline as it is on screen now. Its letters are drawn later, by paintLetters. */
export function buildScene(hero: HTMLElement, content: HTMLElement, headline: HTMLElement): LaunchScene | null {
    const box = hero.getBoundingClientRect();
    const w = hero.clientWidth;
    const h = hero.clientHeight;
    const viewH = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const sheet = document.createElement('canvas');
    const ctx = sheet.getContext('2d');
    if (!ctx || !w || !h) return null;
    const scale = Math.min(dpr, 3, Math.sqrt(MAX_CANVAS / (w * h)));

    // The content slides by half its own height over the hero's height; take out what it has slid so far.
    const drift = (content.offsetHeight * 0.5) / h;
    const slid = new DOMMatrix(getComputedStyle(content).transform).m42;
    const rest = content.getBoundingClientRect().top - box.top - slid;
    const ship = { x: w / 2, size: shipPixels(w) };
    const introBox = content.querySelector('.hero-desc')?.getBoundingClientRect();
    const intro = introBox
        ? { top: introBox.top - box.top - slid, bottom: introBox.bottom - box.top - slid }
        : { top: h, bottom: h };

    const blank = (): Piece => ({ sx: 0, sy: 0, sw: 0, sh: 0, cx: 0, cy: 0 });
    const jobs: Job[] = [];
    const lines: Line[] = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(headline, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        const text = node.nodeValue ?? '';
        if (!el || !text.trim()) continue;
        const s = getComputedStyle(el);
        const font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const paint = textPaint(el, headline, box.left, ctx);
        const outline = parseFloat(s.getPropertyValue('-webkit-text-stroke-width')) || 0;
        const stroke = s.getPropertyValue('-webkit-text-stroke-color');
        ctx.font = font;
        // Browsers lay text out with a whole-pixel ascent.
        const base = Math.round(ctx.measureText('H').fontBoundingBoxAscent ?? parseFloat(s.fontSize) * 0.8);
        const line: Line = { el, letters: [], strike: Infinity };
        for (let i = 0; i < text.length; i++) {
            if (!text[i].trim()) continue;
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const r = range.getBoundingClientRect();
            if (!r.width) continue;
            // Start on a whole canvas pixel, so the copy is as sharp as the text.
            const at = r.left - box.left;
            const x = Math.floor((at - BLEED) * scale) / scale;
            const letter: Letter = {
                x, y: r.top - box.top - slid, w: r.width + BLEED * 2 + 1, h: r.height,
                strike: 0, away: 0, wait: 0, broken: 0, whole: blank(), shards: [],
            };
            // Thrown outwards and up, the way the ship is going.
            letter.away = Math.atan2(-0.75, (x + letter.w / 2 - ship.x) / (w * 0.3));
            letter.wait = (Math.abs(x + letter.w / 2 - ship.x) / w) * BLAST_TRAVEL;
            letter.broken = -letter.wait;
            line.letters.push(letter);
            jobs.push({
                line, letter, font, paint, outline, stroke, base, left: at - x,
                char: s.textTransform === 'uppercase' ? text[i].toUpperCase() : text[i],
                tris: shatter(letter.w, letter.h, letter.w > 60 ? 3 : 2, letter.h > 90 ? 4 : 3, jobs.length + 1),
            });
        }
        if (line.letters.length) lines.push(line);
    }
    if (!jobs.length) return null;

    const nose = ship.size * 0.3;
    // Time it to the longest line: that one has to break while it is still in view.
    const main = lines.reduce((a, b) => (b.letters.length > a.letters.length ? b : a)).letters[0];
    const flight = flightFor(main.y + main.h / 2, drift, nose, viewH, MENU);
    for (const line of lines) {
        for (const l of line.letters) {
            l.strike = strikeScroll(l.y + l.h / 2, drift, nose, viewH, flight);
        }
    }
    // The big rows, top to bottom (a line that wraps is two rows).
    const tallest = Math.max(...jobs.map(j => j.letter.h));
    const rows = new Map<number, Letter[]>();
    for (const { letter: l } of jobs) {
        if (l.h < tallest * 0.6) continue;
        const key = Math.round(l.y);
        rows.set(key, [...(rows.get(key) ?? []), l]);
    }
    // By their middles: the text boxes of neighbouring rows overlap.
    const inOrder = [...rows.values()].sort(([a], [b]) => a.y + a.h / 2 - b.y - b.h / 2);
    // Capitals end about three quarters of the way down the text box.
    holdUntilSeen(inOrder.map(([l]) => ({ strike: l.strike, bottom: l.y + l.h * 0.78 })), drift, viewH)
        .forEach((strike, i) => inOrder[i].forEach(l => { l.strike = strike; }));
    for (const line of lines) line.strike = Math.min(...line.letters.map(l => l.strike));
    jobs.sort((a, b) => a.line.strike - b.line.strike);

    const items = jobs.flatMap(({ letter, tris }) => {
        letter.shards = tris.map(blank);
        return [
            { piece: letter.whole, box: [0, 0, letter.w, letter.h] as [number, number, number, number] },
            ...tris.map((t, i) => {
                const xs = t.map(p => p[0]), ys = t.map(p => p[1]);
                return { piece: letter.shards[i], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number] };
            }),
        ];
    });
    let grain = scale;
    let sheetH = pack(items, grain);
    while (sheetH * SHEET_W > MAX_SHEET) {
        grain *= 0.9;
        sheetH = pack(items, grain);
    }
    sheet.width = SHEET_W;
    sheet.height = sheetH;

    const lastHit = Math.max(...jobs.map(j => j.letter.strike));
    return { w, h, viewH, dpr, scale, grain, rest, ship, flight, intro, lines, sheet, jobs, end: Math.max(lastHit + 1, flight * 1.4) };
}

/** Draw waiting letters into the sheet: all of one line, or whatever fits in `ms`. Keeps the first scroll free of a hitch. */
export function paintLetters(scene: LaunchScene, scratch: HTMLCanvasElement, only: Line | null, ms = Infinity) {
    const ctx = scene.sheet.getContext('2d');
    const pen = scratch.getContext('2d');
    if (!ctx || !pen) return;
    const { grain } = scene;
    const until = performance.now() + ms;
    const later: Job[] = [];
    for (const job of scene.jobs) {
        if ((only && job.line !== only) || performance.now() > until) {
            later.push(job);
            continue;
        }
        const { letter } = job;
        const pw = letter.whole.sw, ph = letter.whole.sh;
        if (scratch.width < pw || scratch.height < ph) {
            scratch.width = Math.max(scratch.width, pw);
            scratch.height = Math.max(scratch.height, ph);
        }
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, scratch.width, scratch.height);
        // Gradients are in hero coordinates.
        pen.setTransform(grain, 0, 0, grain, -letter.x * grain, 0);
        pen.font = job.font;
        const x = letter.x + job.left;
        if (job.outline) {
            pen.lineWidth = job.outline;
            pen.strokeStyle = job.stroke;
            pen.strokeText(job.char, x, job.base);
        } else {
            pen.fillStyle = job.paint;
            pen.fillText(job.char, x, job.base);
        }
        ctx.drawImage(scratch, 0, 0, pw, ph, letter.whole.sx, letter.whole.sy, pw, ph);
        letter.shards.forEach((p, i) => {
            ctx.save();
            ctx.setTransform(grain, 0, 0, grain, p.sx - (p.cx * grain - p.sw / 2), p.sy - (p.cy * grain - p.sh / 2));
            ctx.beginPath();
            job.tris[i].forEach(([tx, ty]) => ctx.lineTo(tx, ty));
            ctx.closePath();
            ctx.clip();
            ctx.drawImage(scratch, 0, 0, pw, ph, 0, 0, pw / grain, ph / grain);
            ctx.restore();
        });
    }
    scene.jobs = later;
}

/** Whether a line's copy is standing in for the real text. */
export const lineBroken = (line: Line, head: number) => head >= line.strike || line.letters.some(l => l.broken > 0);

/** The ship, or the glow trailing below it, is still on screen. */
export const shipInView = (scene: LaunchScene, head: number) =>
    scene.viewH * shipView(head / scene.flight) + 1.85 * scene.ship.size > 0;

/** One moment of the launch. */
export interface Moment {
    /** Where the page is, and where the flight is (it trails the page slightly). */
    scroll: number; head: number;
    /** How far the hero's parallax has moved the content. */
    slid: number;
    time: number;
    /** Opacity of letters that haven't been hit yet. */
    whole: number;
}

/** How far the bottom edge of the hero has come into view, up to the size of its fade. */
const edgeFade = (scene: LaunchScene, scroll: number) =>
    Math.min(scene.viewH * 0.24, Math.max(0, scroll + scene.viewH - scene.h));

/** Brightness of the ship: low behind the introduction, and fading out towards the hero's bottom edge. */
export function shipLight(scene: LaunchScene, y: number, { scroll, slid }: Moment): number {
    const edge = edgeFade(scene, scroll);
    return glowBehind(y, { top: scene.intro.top + slid, bottom: scene.intro.bottom + slid }, scene.viewH * RAMP)
        * (edge < 1 ? 1 : clamp01((scene.h - y) / edge));
}

/** Soft round sprite, reused for smoke, fire and flashes. */
function softDot(rgb: string): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
        const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, `rgba(${rgb},1)`);
        g.addColorStop(0.35, `rgba(${rgb},0.5)`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
    }
    return c;
}

export const createDots = () => ({
    smoke: softDot('92,104,150'), fire: softDot('255,138,60'), hot: softDot('255,246,224'), blue: softDot('96,120,255'),
});
export type Dots = ReturnType<typeof createDots>;

/** Draw one frame. */
export function drawLaunch(ctx: CanvasRenderingContext2D, scene: LaunchScene, dots: Dots, now: Moment) {
    const { w, h, viewH, scale, grain, ship, flight, sheet } = scene;
    const { scroll, head, slid, time, whole } = now;
    const plain = () => ctx.setTransform(scale, 0, 0, scale, 0, 0);
    plain();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);

    const p = head / flight;
    const seenTop = scroll, seenBottom = Math.min(h, scroll + viewH);
    const dot = (img: HTMLCanvasElement, x: number, y: number, r: number, a: number) => {
        if (a <= 0.004 || y + r < seenTop || y - r > seenBottom) return;
        ctx.globalAlpha = Math.min(1, a);
        ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
    };

    // Exhaust: puffs left along the path. Each is born when the ship passes, then swells and thins out.
    const unit = ship.size;
    const fade = 1 - smooth((p - 0.85) / 0.5);
    for (let i = 0; i < PUFFS; i++) {
        const born = (i / PUFFS) * 1.02;
        const age = p - born;
        if (age < 0) break;
        const appear = Math.min(1, age / 0.03);
        const side = noise(i) - 0.5;
        // The first puffs hit the "ground" and roll outwards.
        const ground = Math.max(0, 1 - i / 14);
        const x = ship.x + side * unit * (0.25 + age * (1.1 + ground * 7)) + Math.sin(time * 0.7 + i) * 6;
        const y = scroll + viewH * Math.min(1.04, shipView(born) + 0.03) + unit * 0.35 - ground * age * unit * 0.5;
        const r = unit * (0.16 + Math.min(1, age * 1.6) * (0.5 + ground * 0.5)) * (1 + 0.06 * Math.sin(time * 0.9 + i * 1.7));
        ctx.globalCompositeOperation = 'source-over';
        dot(dots.smoke, x, y, r, 0.34 * appear * fade * Math.max(0, 1 - age * 0.75));
        ctx.globalCompositeOperation = 'lighter';
        dot(i % 3 ? dots.fire : dots.blue, x, y, r * 0.8, 0.5 * appear * Math.max(0, 1 - age * 4.5));
    }

    // Ignition: the bottom of the screen lights up before the ship clears it.
    const ignite = smooth(p * 7) * Math.max(0, 1 - p * 1.7);
    if (ignite > 0) {
        const y = scroll + viewH * 1.02;
        const shake = 1 + Math.sin(time * 37) * 0.05 + Math.sin(time * 23) * 0.05;
        ctx.globalCompositeOperation = 'lighter';
        dot(dots.blue, ship.x, y, Math.min(w * 0.6, unit * 2.4) * shake, ignite * 0.55);
        dot(dots.fire, ship.x, y, unit * 1.3 * shake, ignite * 0.7);
        dot(dots.hot, ship.x, y, unit * 0.45 * shake, ignite * 0.8);
    }

    // A live plume and the engine glow, both riding with the ship.
    if (p > 0 && shipInView(scene, head)) {
        const y = scroll + viewH * shipView(p) + unit * 0.42;
        const lit = Math.min(1, p * 9);
        ctx.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 10; i++) {
            const k = (time * 1.1 + i / 10) % 1;
            dot(dots.smoke, ship.x + (noise(i + 200) - 0.5) * unit * (0.15 + 0.7 * k), y + k * unit * 1.5,
                unit * (0.12 + 0.4 * k), 0.3 * lit * Math.min(1, k * 8) * (1 - k) * (1 - k));
        }
        const flick = 1 + Math.sin(time * 43) * 0.08 + Math.sin(time * 29) * 0.06;
        ctx.globalCompositeOperation = 'lighter';
        dot(dots.blue, ship.x, y + unit * 0.3, unit * 0.95 * flick, 0.5 * lit);
        dot(dots.fire, ship.x, y + unit * 0.12, unit * 0.5 * flick, 0.75 * lit);
        dot(dots.hot, ship.x, y - unit * 0.02, unit * 0.2 * flick, 0.95 * lit);
    }

    // Thin all of that out behind the introduction. Done once, on the sum: puffs overlap,
    // so dimming them one by one would still add up to a bright patch behind the text.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    const ramp = viewH * RAMP;
    const top = scene.intro.top + slid - ramp;
    const tall = scene.intro.bottom - scene.intro.top + ramp * 2;
    const mask = ctx.createLinearGradient(0, top, 0, top + tall);
    mask.addColorStop(0, 'rgba(0,0,0,0)');
    mask.addColorStop(ramp / tall, `rgba(0,0,0,${CLEAR})`);
    mask.addColorStop(1 - ramp / tall, `rgba(0,0,0,${CLEAR})`);
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, top, w, tall);
    // And melt it away at the bottom edge of the hero, instead of cutting it off in a line.
    const edge = edgeFade(scene, scroll);
    if (edge >= 1) {
        const g = ctx.createLinearGradient(0, h - edge, 0, h);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, 'rgba(0,0,0,0.5)');
        g.addColorStop(1, 'rgba(0,0,0,1)');
        ctx.fillStyle = g;
        ctx.fillRect(0, h - edge, w, edge);
    }

    // The headline, in three layers: flashes, then every letter, then sparks. The flashes
    // stay behind the letters, as they are behind the real text.
    const reach = Math.min(w * 0.42, viewH * 0.45);
    // Faded-out text mustn't flare up from nothing.
    const alive = Math.min(1, whole / 0.15);
    const hot = Math.max(whole, 0.9 * alive);
    const flying = scene.lines.filter(l => lineBroken(l, head));

    ctx.globalCompositeOperation = 'lighter';
    for (const line of flying) {
        for (const l of line.letters) {
            const q = l.broken;
            if (q <= 0 || q >= 0.25) continue;
            const flash = (1 - q * 4) * Math.min(1, q / 0.06) * alive;
            const cx = l.x + l.w / 2, cy = l.y + slid + l.h / 2;
            dot(dots.fire, cx, cy, l.h * (0.5 + q * 2), flash * 0.75);
            dot(dots.hot, cx, cy, l.h * 0.35, flash * 0.6);
        }
    }

    ctx.globalCompositeOperation = 'source-over';
    for (const line of flying) {
        for (const l of line.letters) {
            const q = l.broken;
            if (q >= 1) continue;
            const y = l.y + slid;
            if (q <= 0) {
                const g = l.whole;
                ctx.globalAlpha = whole;
                ctx.drawImage(sheet, g.sx, g.sy, g.sw, g.sh, l.x, y, g.sw / grain, g.sh / grain);
                continue;
            }
            // Starts exactly as bright as the letter it replaces, then heats up.
            const glow = whole + (hot - whole) * smooth(q / 0.15);
            const id = l.x * 7 + l.y;
            for (let i = 0; i < l.shards.length; i++) {
                const g = l.shards[i];
                const s = shardPose(q, l.away, id + i, reach);
                const alpha = s.alpha * glow;
                const gw = g.sw / grain, gh = g.sh / grain;
                const x = l.x + g.cx + s.x, sy = y + g.cy + s.y;
                const size = Math.max(gw, gh);
                if (alpha < 0.02 || sy < seenTop - size || sy > seenBottom + size || x < -size || x > w + size) continue;
                const cos = Math.cos(s.turn) * s.scale * scale, sin = Math.sin(s.turn) * s.scale * scale;
                ctx.setTransform(cos, sin, -sin, cos, x * scale, sy * scale);
                ctx.globalAlpha = alpha;
                ctx.drawImage(sheet, g.sx, g.sy, g.sw, g.sh, -gw / 2, -gh / 2, gw, gh);
            }
            plain();
        }
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const line of flying) {
        for (const l of line.letters) {
            const q = l.broken;
            if (q <= 0 || q >= 0.8) continue;
            const lit = Math.min(1, q / 0.06) * alive * 0.9;
            for (let i = 0; i < 4; i++) {
                const s = shardPose(q * 1.25, l.away, l.x * 7 + l.y + 50 + i, reach * 1.35);
                dot(i % 2 ? dots.hot : dots.fire, l.x + l.w / 2 + s.x, l.y + slid + l.h / 2 + s.y, 3 + 4 * s.scale, s.alpha * lit);
            }
        }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
}
