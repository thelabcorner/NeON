// Glyphbook: an advertisement for thelabcorner.github.io/glyphbook, in the light style of the NeON panels.
// The story: the pointer presses "Open Glyphbook" and the app rises out of the card as skeleton blocks. Each region
// then loads in turn with a hard cut while a sweep runs over the skeleton and a progress line fills. Four glyphs are
// picked and typed, one is copied, then the pointer goes back to "Open Glyphbook" and the app drops away.
// The window is a working copy of the app's own layout in its light theme (glyphbook/src/index.css, :root).
// The glyphs are the game's own bitmaps (lib.mjs glyph()).
import { C, doc, rect, card, glyph, outExpo, inOut, span } from './lib.mjs';

const W = 1600, H = 880;
const LOOP = 15.5;                     // seconds. Everything is at rest at both ends, so the loop closes.
const CELL = 8;                        // grid glyphs: 64 px tall at full scale
const CELL_TYPED = 4;                  // string field: 32 px tall
const CELL_PREVIEW = 10;               // inspector preview: 80 px tall

// The app's light theme, as the site defines it. The skeleton and its sweep are flat tints of it.
const TH = {
  bg: '#ffffff', panel: '#fafafa', muted: '#f4f4f5', fg: '#09090b', meta: '#63636b', primary: '#18181b',
  border: '#e4e4e7', ring: '#2563eb', ok: '#15803d', skel: '#eeeef1', sweep: '#fbfbfc',
};
const INK = TH.fg, BODY = C.body, META = TH.meta;
const BRAND_HOVER = '#4e00e6', BRAND_PRESS = '#4500c0';
const ui = (size, wght = 400, fill = INK) => ({ family: 'inter', size, wght, fill });
const hex4 = (cp) => cp.toString(16).toUpperCase().padStart(4, '0');
const utf8 = (cp) => Array.from(new TextEncoder().encode(String.fromCodePoint(cp)), (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');

// ── Content ─────────────────────────────────────────────────────────────────
// Stars & sparkles, in code point order as the app sorts them. The first four are the ones typed below.
const CPS = [0x2605, 0x2606, 0x2726, 0x2727, 0x2728, 0x2729, 0x272A, 0x272B, 0x272C, 0x272D, 0x272E, 0x2736, 0x2737, 0x2738, 0x2739, 0x273A, 0x2742, 0x2743];
const TYPED = [0x2605, 0x2726, 0x2727, 0x2728];
const INFO = {
  0x2605: { name: 'BLACK STAR', block: 'Miscellaneous Symbols' },
  0x2726: { name: 'BLACK FOUR POINTED STAR', block: 'Dingbats' },
  0x2727: { name: 'WHITE FOUR POINTED STAR', block: 'Dingbats' },
  0x2728: { name: 'SPARKLES', block: 'Dingbats' },
};

// ── Timeline (seconds) ──────────────────────────────────────────────────────
const PRESS = 0.6, PRESS_END = 1.0;               // the first click on "Open Glyphbook"
const RISE = [0.75, 1.65];                        // the window rises out of the bottom of the card
const LOAD = {                                    // each region swaps from skeleton to content with a hard cut, in this order
  top: 1.9, side: 2.1, sideStep: 0.06, head: 2.3, tiles: 2.5, tileStep: 0.05,
  insp: 2.9, btns: 3.05, rows: 3.1, rowStep: 0.04, str: 3.2, status: 3.4, done: 3.9,
};
const SWEEP = [LOAD.top, LOAD.done];              // the shimmer runs while the skeleton is up
const PROGRESS_END = 4.2;                         // the progress line leaves once everything is in
const RING_ON = 2.95;                             // the selection ring appears after the last tile
const GLIDE = [4.3, 6.1, 7.9, 9.7];               // the pointer leaves for tile k
const LAND = GLIDE.map((g) => g + 0.5);           // it lands: the selection and inspector switch
const CLICK = GLIDE.map((g) => g + 1.1);          // "+ String" click: glyph k is typed
const COPY = { glide: 11.2, click: 11.7 };
const END = { glide: 13.2, press: 13.7, pressEnd: 14.1 };
const SINK = [14.3, 15.1];                        // the window drops back into the card

// ── Geometry (canvas px) ────────────────────────────────────────────────────
const WIN = { x: 72, y: 256, w: 1456, h: 556 };
const WR = WIN.x + WIN.w, WB = WIN.y + WIN.h;     // 1528, 812
const TOP_H = 56, STATUS_H = 36;
const STATUS_Y = WB - STATUS_H;                   // 776
const SB_Y = STATUS_Y + STATUS_H / 2;
const PANE = { y: WIN.y + TOP_H, h: STATUS_Y - (WIN.y + TOP_H) }; // 312, 464
const SIDE = { x: WIN.x, w: 240 };
const INSP = { w: 360, x: WR - 360 };             // 1168
const MAIN = { x: SIDE.x + SIDE.w, w: INSP.x - (SIDE.x + SIDE.w) };
const PAD = 24;
const CONTENT = { x: MAIN.x + PAD, w: MAIN.w - 2 * PAD };      // 336, 808
const LAYOUT = { cols: 6, gap: 12, y0: 416, h: 88 };
const TILE_W = (CONTENT.w - (LAYOUT.cols - 1) * LAYOUT.gap) / LAYOUT.cols;
const tileAt = (cp) => {
  const i = CPS.indexOf(cp), c = i % LAYOUT.cols, r = Math.floor(i / LAYOUT.cols);
  return { x: CONTENT.x + c * (TILE_W + LAYOUT.gap), y: LAYOUT.y0 + r * (LAYOUT.h + LAYOUT.gap) };
};
const STR = { x: CONTENT.x, y: 720, w: CONTENT.w, h: 48 };
const INPUT = { x: STR.x + 88, y: STR.y + 6, w: 368, h: 36 };
const SLOT = 40;
const IW = INSP.w - 48, IX = INSP.x + 24;         // inspector content column
const BTN = { y: 500, h: 40 };
const COPY_BTN = { x: IX, w: 160 }, ADD_BTN = { x: IX + 172, w: 96 }, STAR_BTN = { x: IX + 280, w: 32 };
const OFF = 640;                                  // how far below the card the window waits

// Pointer rest points, in canvas px: the tip sits on each target's top-right corner so no label is covered.
const COPY_PT = [COPY_BTN.x + COPY_BTN.w - 12, BTN.y + 8];
const ADD_PT = [ADD_BTN.x + ADD_BTN.w - 12, BTN.y + 8];
const CTA_PT = [WR - 30, 104];
const REST_PT = [WIN.x + 620, WIN.y + 330];       // where the pointer waits while the app loads
const tileCentre = (cp) => { const p = tileAt(cp); return [p.x + TILE_W - 16, p.y + 14]; };

// ── Helpers ─────────────────────────────────────────────────────────────────
/** Shown from a to the end of the loop. */
const on = (a) => (t) => (t >= a && t < LOOP ? 1 : 0);
/** Shown from a to b. */
const during = (a, b) => (t) => (t >= a && t < b ? 1 : 0);

/** The selected glyph at time t: the last landing. */
function selectedAt(t) {
  let k = 0;
  LAND.forEach((s, i) => { if (t >= s) k = i; });
  return TYPED[k];
}
/** How many glyphs are in the string at time t. */
const typedAt = (t) => CLICK.filter((c) => t >= c).length;

/** Window height: up from the card's bottom edge, down again at the end. */
function windowY(t) {
  if (t < RISE[0]) return OFF;
  if (t < RISE[1]) return OFF * (1 - outExpo(span(t, RISE[0], RISE[1] - RISE[0])));
  if (t < SINK[0]) return 0;
  if (t < SINK[1]) return OFF * inOut(span(t, SINK[0], SINK[1] - SINK[0]));
  return OFF;
}

/** The sweep: one slanted band crosses the skeleton every second while it is up. Off the window otherwise. */
const bandX = (t) => (t < SWEEP[0] || t >= SWEEP[1] ? -4000 : WIN.x - 260 + inOut((t - SWEEP[0]) % 1) * (WIN.w + 520));

// The pointer's path: each segment eases from one point to the next, with holds between.
const SEGS = [{ a: 1.0, b: 1.6, from: CTA_PT, to: REST_PT }];
TYPED.forEach((cp, k) => {
  SEGS.push({ a: GLIDE[k], b: LAND[k], from: k === 0 ? REST_PT : ADD_PT, to: tileCentre(cp) });
  SEGS.push({ a: GLIDE[k] + 0.7, b: CLICK[k], from: tileCentre(cp), to: ADD_PT });
});
SEGS.push({ a: COPY.glide, b: COPY.click, from: ADD_PT, to: COPY_PT });
SEGS.push({ a: END.glide, b: END.press, from: COPY_PT, to: CTA_PT });
function pointerAt(t) {
  let p = CTA_PT;
  for (const s of SEGS) {
    if (t < s.a) break;
    const k = outExpo(span(t, s.a, s.b - s.a));
    p = [s.from[0] + (s.to[0] - s.from[0]) * k, s.from[1] + (s.to[1] - s.from[1]) * k];
  }
  return p;
}

/**
 * A glyph's lit bitmap pixels as one path, centred on (cx, cy). Half-scale glyphs draw at half cells, so every glyph
 * has the same height. One path, not a rect per pixel: separate abutting rects leave anti-aliased seams between
 * rows once the window sits in a composited layer.
 */
function glyphAt(cp, cx, cy, color, cell = CELL) {
  const r = glyph(cp);
  const c = cell * r.scale;
  const gw = r.w * c, gh = r.h * c;
  let d = '';
  for (let j = 0; j < r.h; j++) {
    for (let i = 0; i < r.w;) {
      if (!r.bits[j * r.w + i]) { i++; continue; }
      let len = 1;
      while (i + len < r.w && r.bits[j * r.w + i + len]) len++;
      d += `M${i * c} ${j * c}h${len * c}v${c}h${-len * c}z`;
      i += len;
    }
  }
  // Whole-pixel origin: a half-pixel offset leaves hairline seams between the cells.
  return `<path transform="translate(${Math.round(cx - gw / 2)} ${Math.round(cy - gh / 2)})" d="${d}" fill="${color}"/>`;
}

const box = (x, y, w, h, r = 10, fill = TH.bg) => rect(x, y, w, h, fill, r, `stroke="${TH.border}" stroke-width="2"`);
const block = (x, y, w, h, bg, r = 6) => ({ x, y, w, h, bg, r });
const chevron = (x, y) => `<path d="M${x} ${y}l4 4 4-4" fill="none" stroke="${META}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const star = (cx, cy, R, r) => {
  let p = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? r : R;
    p += (i ? 'L' : 'M') + (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy + rad * Math.sin(a)).toFixed(2);
  }
  return p + 'Z';
};
/** The "Copy as" rows, as the app formats them (src/lib/formats.ts). */
const copyRows = (cp) => [
  ['Code point', 'U+' + hex4(cp)],
  ['Java / JSON', '\\u' + hex4(cp)],
  ['ES / Rust', '\\u{' + hex4(cp) + '}'],
  ['Python / YAML', '\\u' + hex4(cp)],
  ['HTML', '&#x' + hex4(cp) + ';'],
  ['UTF-8 bytes', utf8(cp)],
];

export function glyphbook() {
  const d = doc(W, H, 'Glyphbook: Minecraft Unicode Emoji Database. Open it, pick a glyph, build a string, copy it.', LOOP);
  d.add(card(W, H));

  // Every region is a skeleton (grey blocks) until its load time, then its content covers the blocks with a hard cut.
  const skel = [];     // every skeleton block, drawn grey under the content
  const content = [];  // each region's covers and content, shown from its load time
  const region = (blocks, load, markup) => {
    skel.push(...blocks);
    const covers = blocks.map((b) => rect(b.x - 1, b.y - 1, b.w + 2, b.h + 2, b.bg, b.r + 1)).join('');
    content.push(d.move(covers + markup, { opacity: on(load) }));
  };

  // ── Left: the pitch (always on the card) ──────────────────────────────────
  d.add(d.text('You may find this handy', 72, 84, ui(26, 600, C.brand)));
  d.add(d.text('Minecraft Unicode Emoji Database', 72, 150, { family: 'tight', wght: 600, size: 64, track: -0.02, fill: INK }));
  d.add(d.text('Every supported unicode glyph and emoji that Minecraft supports, copy-pastable into chat.', 72, 190, ui(22, 400, BODY)));
  d.add(d.text('Search, copy, and paste where you need it!', 72, 218, ui(22, 400, BODY)));
  d.add(d.text('thelabcorner.github.io/glyphbook', WR, 184, { ...ui(16, 500, META), anchor: 'end' }));
  d.add(rect(WR - 300, 96, 300, 60, C.brand, 12));
  d.add(d.move(rect(WR - 300, 96, 300, 60, BRAND_HOVER, 12), { opacity: (t) => (t < PRESS || t >= END.pressEnd ? 1 : 0) }));
  d.add(d.move(rect(WR - 300, 96, 300, 60, BRAND_PRESS, 12), {
    opacity: (t) => ((t >= PRESS && t < PRESS_END) || (t >= END.press && t < END.pressEnd) ? 1 : 0),
  }));
  d.add(d.text('Open Glyphbook →', WR - 150, 134, { ...ui(22, 600, '#ffffff'), anchor: 'middle' }));

  // ── The window: the window's base, then the regions, all in the app's coordinates ───────────
  const base = [];
  base.push(rect(WIN.x, WIN.y, WIN.w, WIN.h, TH.bg, 16));
  base.push(rect(SIDE.x, PANE.y, SIDE.w, PANE.h, TH.panel));
  base.push(rect(INSP.x, PANE.y, INSP.w, PANE.h, TH.panel));
  base.push(rect(SIDE.x + SIDE.w - 2, PANE.y, 2, PANE.h, TH.border));
  base.push(rect(INSP.x, PANE.y, 2, PANE.h, TH.border));
  base.push(`<path d="M${WIN.x} ${STATUS_Y} H${WR} V${WB - 16} A16 16 0 0 1 ${WR - 16} ${WB} H${WIN.x + 16} A16 16 0 0 1 ${WIN.x} ${WB - 16} Z" fill="${TH.panel}"/>`);
  base.push(rect(WIN.x, WIN.y + TOP_H - 2, WIN.w, 2, TH.border));
  base.push(rect(WIN.x, STATUS_Y - 1, WIN.w, 2, TH.border));

  // ── Top bar: wordmark, search, and the version and view controls, laid out from the right ──
  const wordW = d.measure('Glyphbook', ui(22, 600));
  const forW = d.measure('for Minecraft', ui(17, 400));
  let rx = WR - 24;
  const place = (w) => { rx -= w; const x = rx; rx -= 8; return x; };
  const tools = [];
  tools.push({ kind: 'theme', w: 36, x: place(36) });
  tools.push({ kind: 'info', w: 36, x: place(36) });
  tools.push({ kind: 'button', label: 'Compare', w: 96, x: place(96) });
  for (const label of ['Java 1.21.4', 'Default']) {
    const w = d.measure(label, ui(15, 500)) + 44;
    tools.push({ kind: 'select', label, w, x: place(w) });
  }
  let tb = d.text('Glyphbook', WIN.x + 24, 291, ui(22, 600)) + d.text('for Minecraft', WIN.x + 24 + wordW + 8, 290, ui(17, 400, META));
  tb += box(440, 266, 480, 36, 8);
  tb += `<g fill="none" stroke="${META}" stroke-width="2" stroke-linecap="round"><circle cx="458" cy="284" r="6"/><path d="M463 289l5 5"/></g>`;
  tb += d.text('Name, character, U+2603, \\u2603, 2500-257F…', 486, 289, ui(16, 400, META));
  for (const t of tools) {
    tb += box(t.x, 266, t.w, 36, 8);
    if (t.kind === 'theme') tb += `<circle cx="${t.x + 18}" cy="284" r="6" fill="none" stroke="${META}" stroke-width="2"/>`;
    if (t.kind === 'info') tb += `<g fill="none" stroke="${META}" stroke-width="2" stroke-linecap="round"><circle cx="${t.x + 18}" cy="284" r="8"/><path d="M${t.x + 18} 280v5M${t.x + 18} 288v0.5"/></g>`;
    if (t.kind === 'button') tb += d.text(t.label, t.x + t.w / 2, 289, { ...ui(15, 500), anchor: 'middle' });
    if (t.kind === 'select') tb += d.text(t.label, t.x + 14, 289, ui(15, 500)) + chevron(t.x + t.w - 20, 281);
  }
  region([
    block(WIN.x + 24, 277, wordW, 22, TH.bg, 6),
    block(WIN.x + 24 + wordW + 8, 280, forW, 16, TH.bg, 5),
    block(440, 266, 480, 36, TH.bg, 8),
    ...tools.map((t) => block(t.x, 266, t.w, 36, TH.bg, 8)),
  ], LOAD.top, tb);

  // ── Sidebar: the category list. The selected category is the one shown. ──────────────────
  const side = [
    ['item', 'All characters', 344],
    ['item', 'Favorites', 374, '0'],
    ['section', 'Minecraft & layout', 420],
    ['child', 'Minecraft pixel glyphs', 446],
    ['child', 'Box drawing & frames', 474],
    ['item', 'Arrows & direction', 520],
    ['section', 'Shapes', 566],
    ['child', 'Geometric shapes', 592],
    ['child', 'Triangles & pointers', 620],
    ['selected', 'Stars & sparkles', 648, '134'],
    ['section', 'Symbols & signs', 694],
    ['child', 'Hearts & love', 720],
    ['child', 'Music & audio', 748],
  ];
  side.forEach(([kind, label, y, count], i) => {
    const load = LOAD.side + i * LOAD.sideStep;
    if (kind === 'section') {
      const sw = d.measure(label, ui(14, 600));
      region([block(WIN.x + 24, y - 11, sw, 13, TH.panel, 4)], load, d.text(label, WIN.x + 24, y, ui(14, 600, META)));
      return;
    }
    const x = kind === 'child' ? WIN.x + 40 : WIN.x + 24;
    const weight = kind === 'selected' ? 600 : 500;
    const lw = d.measure(label, ui(17, weight));
    let mk = '';
    if (kind === 'selected') mk += rect(WIN.x + 8, y - 21, SIDE.w - 16, 30, TH.muted, 8);
    mk += d.text(label, x, y, ui(17, weight, kind === 'child' ? BODY : INK));
    if (count !== undefined) mk += d.text(count, WIN.x + SIDE.w - 24, y, { ...ui(14, 500, META), anchor: 'end' });
    region([block(x, y - 13, lw, 16, TH.panel, 5)], load, mk);
  });

  // ── Main header: the category, its count, and the filters ─────────────────────────────────
  const titleW = d.measure('Stars & sparkles', ui(24, 600));
  const countW = d.measure('134', ui(18, 500));
  const linkW = d.measure('+2 hidden · show all', ui(16, 500));
  const countX = CONTENT.x + titleW + 12, linkX = countX + countW + 16;
  const SEG = ['Supported 134', 'Unsupported 2', 'Any 136'];
  const segW = SEG.map((s) => d.measure(s, ui(15, 500)) + 28);
  const segTotal = segW.reduce((a, b) => a + b, 0) + 6;
  const sortW = d.measure('Sort  Default order', ui(15, 500)) + 44;
  const sortX = CONTENT.x + CONTENT.w - sortW;
  const filtersX = sortX - 8 - 96;
  let hm = d.text('Stars & sparkles', CONTENT.x, 346, ui(24, 600)) + d.text('134', countX, 346, ui(18, 500, META));
  hm += d.text([['+2 hidden · ', META], ['show all', TH.ring]], linkX, 346, ui(16, 500));
  hm += rect(CONTENT.x, 364, segTotal, 36, TH.muted, 10);
  let sx = CONTENT.x + 3;
  SEG.forEach((s, i) => {
    const selected = i === 0;
    if (selected) hm += rect(sx, 367, segW[i], 30, TH.bg, 8, `stroke="${TH.border}" stroke-width="2"`);
    hm += d.text(s, sx + segW[i] / 2, 387, { ...ui(15, selected ? 600 : 500, selected ? INK : META), anchor: 'middle' });
    sx += segW[i];
  });
  hm += box(sortX, 364, sortW, 36, 10) + d.text([['Sort  ', META], ['Default order', INK]], sortX + 14, 387, ui(15, 500)) + chevron(sortX + sortW - 20, 381);
  hm += box(filtersX, 364, 96, 36, 10) + d.text('Filters', filtersX + 48, 387, { ...ui(15, 500), anchor: 'middle' });
  region([
    block(CONTENT.x, 327, titleW, 22, TH.bg, 6),
    block(countX, 329, countW, 16, TH.bg, 5),
    block(linkX, 331, linkW, 14, TH.bg, 5),
    block(CONTENT.x, 364, segTotal, 36, TH.bg, 10),
    block(filtersX, 364, 96, 36, TH.bg, 10),
    block(sortX, 364, sortW, 36, TH.bg, 10),
  ], LOAD.head, hm);

  // ── The glyph grid: each tile loads on a diagonal wave from the top left ────────────────────
  CPS.forEach((cp, i) => {
    const { x, y } = tileAt(cp);
    const col = i % LAYOUT.cols, row = Math.floor(i / LAYOUT.cols);
    const markup = box(x, y, TILE_W, LAYOUT.h, 10)
      + glyphAt(cp, x + TILE_W / 2, y + 36, INK)
      + d.text(hex4(cp), x + TILE_W / 2, y + 80, { ...ui(14, 500, META), anchor: 'middle' });
    region([block(x, y, TILE_W, LAYOUT.h, TH.bg, 10)], LOAD.tiles + (col + row) * LOAD.tileStep, markup);
  });
  // The selection ring moves between tiles with a hard cut.
  content.push(d.move(rect(0, 0, TILE_W, LAYOUT.h, 'none', 10, `stroke="${TH.ring}" stroke-width="3"`), {
    pos: (t) => { const p = tileAt(selectedAt(t)); return [p.x, p.y]; },
    opacity: on(RING_ON),
  }));

  // ── Inspector: the selected glyph's name, preview, actions, and copy formats ────────────────
  const insp = TYPED.map((cp) => d.move(
    d.text(INFO[cp].name, IX, 350, ui(22, 600))
      + d.text(`U+${hex4(cp)} · ${INFO[cp].block}`, IX, 376, ui(16, 500, META))
      + box(IX, 388, IW, 96, 12)
      + glyphAt(cp, IX + IW / 2, 436, INK, CELL_PREVIEW),
    { opacity: (t) => (selectedAt(t) === cp ? 1 : 0) },
  )).join('');
  region([block(IX, 332, 210, 22, TH.panel, 6), block(IX, 363, 200, 14, TH.panel, 5), block(IX, 388, IW, 96, TH.bg, 12)], LOAD.insp, insp);
  region([block(IX, 575, 74, 14, TH.panel, 4)], LOAD.insp,
    rect(IX, 556, IW, 2, TH.border) + d.text('Copy as', IX, 584, ui(15, 600)));
  copyRows(TYPED[0]).forEach(([label], r) => {
    const y = 614 + r * 30;
    const lw = d.measure(label, ui(16, 500));
    const values = TYPED.map((cp) => d.move(d.text(copyRows(cp)[r][1], IX + 132, y, ui(17, 500, INK)), {
      opacity: (t) => (selectedAt(t) === cp ? 1 : 0),
    })).join('');
    region([block(IX, y - 12, lw, 14, TH.panel, 4), block(IX + 132, y - 13, 110, 16, TH.panel, 5)],
      LOAD.rows + r * LOAD.rowStep, d.text(label, IX, y, ui(16, 500, META)) + values);
  });

  // Buttons: "Copy character" flips to "Copied"; "+ String" is where the pointer adds each glyph.
  region([
    block(COPY_BTN.x, BTN.y, COPY_BTN.w, BTN.h, TH.panel, 10),
    block(ADD_BTN.x, BTN.y, ADD_BTN.w, BTN.h, TH.panel, 10),
    block(STAR_BTN.x, BTN.y, STAR_BTN.w, BTN.h, TH.panel, 10),
  ], LOAD.btns,
  d.move(rect(COPY_BTN.x, BTN.y, COPY_BTN.w, BTN.h, TH.primary, 10)
    + d.text('Copy character', COPY_BTN.x + COPY_BTN.w / 2, 525, { ...ui(16, 600, '#ffffff'), anchor: 'middle' }), { opacity: (t) => (t < COPY.click ? 1 : 0) })
  + d.move(rect(COPY_BTN.x, BTN.y, COPY_BTN.w, BTN.h, TH.ok, 10)
    + d.text('Copied', COPY_BTN.x + COPY_BTN.w / 2, 525, { ...ui(16, 600, '#ffffff'), anchor: 'middle' }), { opacity: (t) => (t >= COPY.click ? 1 : 0) })
  + box(ADD_BTN.x, BTN.y, ADD_BTN.w, BTN.h, 10) + d.text('+ String', ADD_BTN.x + ADD_BTN.w / 2, 525, { ...ui(16, 600), anchor: 'middle' })
  + box(STAR_BTN.x, BTN.y, STAR_BTN.w, BTN.h, 10)
  + `<path d="${star(STAR_BTN.x + STAR_BTN.w / 2, 520, 9, 4)}" fill="none" stroke="${META}" stroke-width="2" stroke-linejoin="round"/>`);

  // ── String builder: typed glyphs, a caret, a placeholder, and the counter ───────────────────
  let strMk = box(STR.x, STR.y, STR.w, STR.h, 10, TH.panel)
    + d.text('String', STR.x + 16, STR.y + 30, ui(15, 600, META))
    + box(INPUT.x, INPUT.y, INPUT.w, INPUT.h, 8)
    + d.move(d.text('Type, paste, or add characters with A', INPUT.x + 14, STR.y + 30, ui(15, 400, META)), { opacity: during(LOAD.str, CLICK[0]) });
  TYPED.forEach((cp, k) => {
    strMk += d.move(glyphAt(cp, INPUT.x + 14 + k * SLOT + SLOT / 2, STR.y + 24, INK, CELL_TYPED), { opacity: on(CLICK[k]) });
  });
  strMk += d.move(rect(0, 0, 2, 22, INK, 1), {
    pos: (t) => [INPUT.x + 14 + typedAt(t) * SLOT - 2, STR.y + 13],
    opacity: (t) => (t >= LOAD.str && t % 1 < 0.5 ? 1 : 0),
  });
  const counter = (n) => `${n} character${n === 1 ? '' : 's'} · ${n} UTF-16 unit${n === 1 ? '' : 's'} · ${n * 8} px wide`;
  for (let n = 0; n <= TYPED.length; n++) {
    const a = n === 0 ? LOAD.str : CLICK[n - 1], b = n === TYPED.length ? LOOP : CLICK[n];
    strMk += d.move(d.text(counter(n), STR.x + STR.w - 16, STR.y + 30, { ...ui(15, 500, META), anchor: 'end' }), { opacity: during(a, b) });
  }
  region([block(STR.x, STR.y, STR.w, STR.h, TH.panel, 10)], LOAD.str, strMk);

  // ── Status bar: the texture check (loading, then verified), and the keyboard hints ─────────
  const hints = [['Enter', 'copy'], ['U', 'code'], ['E', 'escape'], ['A', 'add'], ['F', 'favorite'], ['/', 'String builder']];
  let statusMk = '';
  let hx = WR - 24;
  for (const [key, label] of hints.slice().reverse()) {
    const lw = d.measure(label, ui(14, 500));
    statusMk += d.text(label, hx, SB_Y + 5, { ...ui(14, 500, META), anchor: 'end' });
    hx -= lw + 8;
    const kw = d.measure(key, ui(12, 600)) + 12;
    statusMk += rect(hx - kw, SB_Y - 9, kw, 18, TH.bg, 5, `stroke="${TH.border}" stroke-width="2"`)
      + d.text(key, hx - kw / 2, SB_Y + 4, { ...ui(12, 600), anchor: 'middle' });
    hx -= kw + 16;
  }
  statusMk += d.move(`<circle cx="${WIN.x + 28}" cy="${SB_Y}" r="4" fill="#a1a1aa"/>`, { opacity: during(LOAD.status, LOAD.done) });
  statusMk += d.move(`<circle cx="${WIN.x + 28}" cy="${SB_Y}" r="4" fill="${TH.ok}"/>`, { opacity: on(LOAD.done) });
  statusMk += d.move(d.text('Loading textures…', WIN.x + 40, SB_Y + 5, ui(14, 500, META)), { opacity: during(LOAD.status, LOAD.done) });
  statusMk += d.move(d.text('Textures verified 1.21.4', WIN.x + 40, SB_Y + 5, ui(14, 500, BODY)), { opacity: on(LOAD.done) });
  region([block(WR - 24 - 560, SB_Y - 9, 560, 18, TH.panel, 5)], LOAD.status, statusMk);

  // ── Assemble the window: base, skeleton, sweep, content, progress, outline ────────────────
  const skelGrey = skel.map((b) => rect(b.x, b.y, b.w, b.h, TH.skel, b.r)).join('');
  const bandPath = `<path d="M0 0H150L80 ${WIN.h}H-70Z" fill="${TH.sweep}"/>`;
  const sweep = `<g clip-path="url(#gbSkel)">${d.move(bandPath, { pos: (t) => [bandX(t), WIN.y] })}</g>`;
  const progress = d.move(d.shape('rect', { x: WIN.x, y: WIN.y + TOP_H - 2, width: 0, height: 2, fill: TH.ring }, {
    width: (t) => WIN.w * inOut(span(t, SWEEP[0], SWEEP[1] - SWEEP[0])),
  }), { opacity: during(SWEEP[0], PROGRESS_END) });
  const outline = rect(WIN.x + 1, WIN.y + 1, WIN.w - 2, WIN.h - 2, 'none', 15, `stroke="${TH.border}" stroke-width="2"`);
  const windowMarkup = [...base, skelGrey, sweep, ...content, progress, outline].join('');

  // ── Footer: the disclaimer, and where the glyph data comes from. Drawn under the window, which rises over it. ──
  d.add(d.text('Unofficial. Not affiliated with Mojang or Microsoft.', WIN.x, 850, ui(16, 500, META)));
  d.add(d.text('Glyph data from the Minecraft Java client.', WR, 850, { ...ui(16, 500, META), anchor: 'end' }));

  d.add(`<clipPath id="gbCard"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="24"/></clipPath>`);
  d.add(`<clipPath id="gbSkel">${skel.map((b) => rect(b.x, b.y, b.w, b.h, '#000000', b.r)).join('')}</clipPath>`);
  d.add(`<g clip-path="url(#gbCard)">${d.move(windowMarkup, { pos: (t) => [0, windowY(t)] })}</g>`);

  // The pointer last: it presses "Open Glyphbook", picks four glyphs, copies one, and presses "Open Glyphbook" again.
  d.add(d.move(`<g transform="scale(1.4)"><path d="M0 0V17.5L4.3 13.6L7.2 20.1L10.3 18.8L7.5 12.4H13.2Z" fill="${INK}" stroke="#ffffff" stroke-width="1.2" stroke-linejoin="round"/></g>`, {
    pos: pointerAt,
  }));

  return { name: 'glyphbook', d, duration: LOOP, start: 0, fps: 20 };
}
