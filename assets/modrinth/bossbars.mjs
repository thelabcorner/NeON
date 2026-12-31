// Boss bars: every colour and overlay, count-up and count-down with and without easing, and the replacement rules.
// Bars are the client's own boss_bar sprites, read from the local jar at build time. The timeline follows BossBarUtils:
// one bar per player, a new bar replaces the last, and progress is sent in 1/200 steps.
import { C, MC, doc, rect, card, clamp, texture } from './lib.mjs';
import { world, hotbar } from './panels.mjs';

const LOOP = 12;             // seconds
const S = 2;                 // device px per GUI px for every bar (vanilla bar: 182 x 5 GUI px)
const GAME_S = 3;            // the in-game preview is drawn larger, as a player's screen would show it
const BAR_W = 182, BAR_H = 5;
const CYCLE = 4;             // seconds per count in the direction demos

const ink = C.ink, meta = C.meta;
const eyebrow = { family: 'inter', wght: 600, size: 28 };
const body = { family: 'inter', wght: 500, size: 20 };
const small = { family: 'inter', wght: 500, size: 17 };
const ruleTitle = { family: 'inter', wght: 600, size: 20 };
const captionFont = { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' };
const note = { family: 'inter', wght: 500, size: 26, anchor: 'middle' };

// ── Easing, as CssEasing in the plugin: cubic-bezier solved for x, the CSS keywords, and steps ─────
function bezier(x, x1, y1, x2, y2) {
  const bx = (t) => 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3;
  const by = (t) => 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3;
  let lo = 0, hi = 1, p = x;
  for (let i = 0; i < 20; i++) {
    const sx = bx(p);
    if (Math.abs(sx - x) < 1e-5) break;
    if (sx < x) lo = p; else hi = p;
    p = (lo + hi) / 2;
  }
  return by(p);
}
const timing = (x1, y1, x2, y2) => (u) => bezier(clamp(u), x1, y1, x2, y2);
const steps = (n) => (u) => { const v = clamp(u); return v >= 1 ? 1 : Math.floor(v * n) / n; };
const LINEAR = (u) => u;
const LEGACY = timing(0.4, 0, 0.2, 1);   // the _CUBIC directions, and the shipped join default
const CSS = {
  'ease-out': timing(0, 0, 0.58, 1),
  'ease-in-out': timing(0.42, 0, 0.58, 1),
  'steps(4, jump-end)': steps(4),
};
const FILL = { RIGHT_TO_LEFT: (f) => 1 - f, LEFT_TO_RIGHT: (f) => f, SOLID: () => 1 };
/** Fraction of the bar shown at progress u (0..1 through the timer): the fill's side, shaped by a curve. */
const shown = (fill, curve) => (u) => FILL[fill](curve(u));
/** The server sends progress in 1/200 steps. */
const quant = (f) => Math.round(clamp(f) * 200) / 200;
const floorMod = (a, n) => ((a % n) + n) % n;

// ── Pixels ──────────────────────────────────────────────────────────────────
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.min(255, Math.round(v)).toString(16).padStart(2, '0')).join('');
const px = (png, x, y) => { const i = (y * png.width + x) * 4; return [...png.data.subarray(i, i + 4)]; };
/** A texture as flat runs of identical texels, scaled to s device px per texel. */
function flat(png, x, y, s) {
  const paint = new Map();
  for (let j = 0; j < png.height; j++) for (let i = 0; i < png.width;) {
    const p = px(png, i, j);
    let n = i + 1;
    while (n < png.width && px(png, n, j).every((c, k) => c === p[k])) n++;
    if (p[3] > 0) {
      const key = hex(p[0], p[1], p[2]) + (p[3] < 255 ? ` fill-opacity="${(p[3] / 255).toFixed(2)}"` : '');
      paint.set(key, (paint.get(key) ?? '') + `M${x + i * s} ${y + j * s}h${(n - i) * s}v${s}h${-(n - i) * s}z`);
    }
    i = n;
  }
  return [...paint].map(([key, path]) => `<path fill="${key.slice(0, 7)}"${key.slice(7)} shape-rendering="crispEdges" d="${path}"/>`).join('');
}
const sprite = (name) => texture(`gui/sprites/boss_bar/${name}`);

// ── The bar ─────────────────────────────────────────────────────────────────
// Vanilla draws: background (colour), notch background, progress (colour, cut at the fraction), notch progress.
// The notch sprites are colour-free masks, so they sit on top of whichever fill is showing.
let clips = 0;
/** One bar at (x, y). fraction(t) animates the fill; omit it for a full bar. Returns markup, not a group. */
export function bar(d, x, y, s, color, overlay, fraction) {
  const c = color.toLowerCase(), n = overlay === 'PROGRESS' ? null : overlay.toLowerCase();
  let svg = flat(sprite(`${c}_background`), x, y, s);
  if (n) svg += flat(sprite(`${n}_background`), x, y, s);
  const fill = flat(sprite(`${c}_progress`), x, y, s);
  if (fraction) {
    const id = `bossbar-clip-${clips++}`;
    const shown = d.shape('rect', { x, y, height: BAR_H * s }, { width: (t) => Math.round(quant(fraction(t)) * BAR_W * s) });
    svg += `<clipPath id="${id}">${shown}</clipPath><g clip-path="url(#${id})">${fill}</g>`;
  } else svg += fill;
  if (n) svg += flat(sprite(`${n}_progress`), x, y, s);
  return svg;
}

/** A title above a bar, centred, at the client's 9 GUI px offset. */
const titleAt = (d, cx, barY, s, spans) => d.mc(spans, cx, barY - 9 * s, { s, anchor: 'middle' });

// ── The panel ───────────────────────────────────────────────────────────────
// Three columns of 496 px, two cards of 1008 and 496 px, and a full-width tile grid. Measured against the other panels:
// eyebrow labels top left, the key or unit top right, dark game views, and a caption and sub-line at the foot.
export function bossbars() {
  const W = 1600, H = 1020;
  const d = doc(W, H, 'Boss bars: every colour and overlay, count-up and count-down with and without easing, and the replacement rules.', LOOP);
  d.add(card(W, H));
  const box = (x, y, w, h) => rect(x, y, w, h, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`);
  const head = (x, y, w, left, right) => d.add(
    d.text(left, x + 20, y + 34, { ...eyebrow, fill: C.brand }),
    d.text(right, x + w - 20, y + 34, { ...small, fill: meta, anchor: 'end' }));

  // ── Row A, column 1: in game ─────────────────────────────────────────────
  // Three bars in one player's life, replacing each other, with the timeline beneath. Times are seconds.
  box(40, 40, 920, 560);
  head(40, 40, 920, 'IN GAME', 'one bar per player');
  const gx = 60, gy = 92, gw = 880, gh = 420;
  d.add(`<clipPath id="bossbar-view"><rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" rx="12"/></clipPath>`
    + `<g clip-path="url(#bossbar-view)">${rect(gx, gy, gw, gh, C.game)}${world(gx, gy, gw, gh)}</g>`);
  d.add(hotbar(gx + gw / 2, gy + gh - 82, GAME_S));
  const cx = gx + gw / 2, barX = cx - (BAR_W * GAME_S) / 2, barY = gy + 64;
  // The join bar uses the shipped default, RIGHT_TO_LEFT with the legacy cubic curve. The others show the plain fills.
  const live = [
    { color: 'PINK', overlay: 'PROGRESS', fill: 'RIGHT_TO_LEFT', curve: LEGACY, on: 0.6, off: 2.8, dur: 5,
      title: [['Welcome, ', MC.white], ['xHue', MC.pink]] },
    { color: 'YELLOW', overlay: 'NOTCHED_10', fill: 'LEFT_TO_RIGHT', curve: LINEAR, on: 2.8, off: 7.6, dur: 4.8,
      title: [['Launch event live', MC.yellow]] },
    { color: 'RED', overlay: 'PROGRESS', fill: 'SOLID', curve: LINEAR, on: 9.0, off: 12.0, dur: 3,
      title: [['Server restart soon', MC.red]] },
  ];
  for (const b of live) {
    const fraction = (t) => shown(b.fill, b.curve)(clamp((t - b.on) / b.dur));
    d.add(d.move(titleAt(d, cx, barY, GAME_S, b.title) + bar(d, barX, barY, GAME_S, b.color, b.overlay, fraction),
      { opacity: (t) => (t >= b.on && t < b.off ? 1 : 0) }));
  }
  const at = (t) => gx + (gw * t) / LOOP;
  const SY = 528, SH = 36;
  const seg = (t0, t1, fill, text) => rect(at(t0), SY, at(t1) - at(t0), SH, fill, 8)
    + d.text(text, at(t0) + 12, SY + 24, { ...body, fill: ink });
  d.add(seg(0.6, 2.8, '#fbd5f9', 'join'), seg(2.8, 7.6, '#fef3c7', 'announce 4.8 s'), seg(9.0, 12, '#fecaca', 'restart'));
  d.add(d.move(rect(-1, -4, 2, SH + 8, C.brand), { pos: (t) => [at(t), SY - 4] }));

  // ── Row A, column 2: colour ──────────────────────────────────────────────
  box(976, 40, 584, 280);
  head(976, 40, 584, 'COLOUR', 'color');
  ['PINK', 'BLUE', 'RED', 'GREEN', 'YELLOW', 'PURPLE', 'WHITE'].forEach((name, i) => {
    const y = 96 + i * 30;
    d.add(d.text(name, 996, y + 19, { ...body, fill: ink }), bar(d, 1096, y + 9, S, name, 'PROGRESS', null));
  });

  // ── Row A, column 3: overlay ─────────────────────────────────────────────
  box(976, 336, 584, 264);
  head(976, 336, 584, 'OVERLAY', 'overlay (style on join bars)');
  // Name and note share one line; the bar sits beneath them, so a long name never runs into it.
  [['PROGRESS', 'continuous'], ['NOTCHED_6', '6 segments'], ['NOTCHED_10', '10 segments'],
    ['NOTCHED_12', '12 segments'], ['NOTCHED_20', '20 segments']].forEach(([name, note], i) => {
    const y = 392 + i * 40;
    d.add(d.text(name, 996, y + 16, { ...body, fill: ink }), d.text(note, 1544, y + 16, { ...small, fill: meta, anchor: 'end' }),
      bar(d, 996, y + 22, S, 'WHITE', name, null));
  });

  // ── Row B, left: each direction with a CSS easing, and the solid hold. Each row replays every 4 s. ──
  box(40, 616, 1008, 264);
  head(40, 616, 1008, 'DIRECTION', 'direction and easing, 4 s cycle');
  [['RIGHT_TO_LEFT', 'linear', LINEAR], ['LEFT_TO_RIGHT', 'linear', LINEAR],
    ['RIGHT_TO_LEFT', 'ease-out', CSS['ease-out']], ['LEFT_TO_RIGHT', 'ease-in-out', CSS['ease-in-out']],
    ['RIGHT_TO_LEFT', 'steps(4, jump-end)', CSS['steps(4, jump-end)']],
    ['SOLID', 'no motion', LINEAR]].forEach(([fill, easing, curve], i) => {
    const y = 672 + i * 32, top = y + 6, bot = y + 28;
    const px0 = 866, pw = 160;
    const u = (t) => floorMod(t, CYCLE) / CYCLE;
    const f = shown(fill, curve);
    const height = (v) => bot - v * (bot - top);
    d.add(d.text(fill, 60, y + 21, { ...body, fill: ink }), d.text(easing, 250, y + 21, { ...body, fill: meta }));
    d.add(bar(d, 480, y + 7, S, 'BLUE', 'PROGRESS', (t) => f(u(t))));
    const path = Array.from({ length: 41 }, (_, k) => `${(px0 + pw * (k / 40)).toFixed(1)} ${height(f(k / 40)).toFixed(1)}`);
    d.add(rect(px0, bot, pw, 1, C.border), `<path d="M${path.join('L')}" fill="none" stroke="${C.brand}" stroke-width="2"/>`);
    d.add(d.move(`<circle r="4" fill="${C.brand}"/>`, { pos: (t) => [px0 + pw * u(t), height(f(u(t)))] }));
  });

  // ── Row B, right: rules ──────────────────────────────────────────────────
  box(1064, 616, 496, 264);
  head(1064, 616, 496, 'RULES', 'announcements.yml');
  [['One bar per player', 'A new bar replaces the last one, so the newest wins.'],
    ['Ticks or seconds', 'Announcements use durationTicks, 20 per second.'],
    ['Zero clears at once', 'durationTicks: 0 removes the bar immediately.'],
    ['Progress caps the bar', 'progress: 0.5 caps the bar at half full.'],
    ['Steps of 0.5 %', 'Updated once a tick, and only when it changes.']].forEach(([title, text], i) => {
    const y = 668 + i * 40;
    d.add(d.text(title, 1084, y + 18, { ...ruleTitle, fill: ink }), d.text(text, 1084, y + 36, { ...small, fill: meta }));
  });

  // ── Caption ──
  d.add(d.text('BOSS BARS', W / 2, 952, captionFont));
  d.add(d.text('Colours, overlays and directions for join, leave and announcement bars.', W / 2, 992, { ...note, fill: meta }));

  return { name: 'bossbars', d, duration: LOOP, start: 0, fps: 30 };
}
