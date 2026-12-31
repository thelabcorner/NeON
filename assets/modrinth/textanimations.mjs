// Text animations: where {animate:...} runs, the fourteen tokens (plus :smooth and custom YAML animations), how often each surface sends a frame, and the rules.
// The tokens port TextAnimation.java. Each distinct frame is its own group, shown only on the tick the server would show it.
// The build samples at 30 fps, a multiple of 20 ticks a second, so every change lands on a tick.
import { C, MC, doc, rect, card } from './lib.mjs';
import { world, hotbar } from './panels.mjs';
import { bar } from './bossbars.mjs';

const W = 1680;                      // 40 px margins; bands and tiles take their widths from it
const LOOP = 12;                     // seconds. A multiple of every token's period, so the loop closes.
const TICKS = LOOP * 20;
const GAP = 16;
const ink = C.ink, meta = C.meta, body = C.body;

const eyebrow = { family: 'inter', wght: 600, size: 30 };
const heading = { family: 'inter', wght: 600, size: 26 };
const tileName = { family: 'inter', wght: 600, size: 34 };
const text = { family: 'inter', wght: 500, size: 22 };
const captionFont = { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' };
const note = { family: 'inter', wght: 500, size: 28, anchor: 'middle' };

// ── Layout ─────────────────────────────────────────────────────────────────────
const TOP = 40;
const SURF_W = (W - 80 - GAP) / 2, SURF_H = 490;    // two columns of surface screens
const SURF_ROW = [TOP, TOP + SURF_H + GAP];
// Tokens: three across, except scrolltext and bounce, which get a full-width frame so their windows can run wide.
const TOKEN_X = 68;                                 // the token grid's inset from the band edge
const TILE_W = (W - 2 * TOKEN_X - 2 * GAP) / 3, TILE_H = 279, WIDE_W = 3 * TILE_W + 2 * GAP, WIDE_H = 300, NOTE_H = 80;
const TOKEN_HEAD = 84, TOKENS_PAD = 24;
const TOKEN_ROWS = [['flash', 'pulse', 'scroll'], ['scrolltext'], ['type', 'randomcolor', 'rainbow'], ['bounce'], ['wave', 'shimmer', 'scramble'], ['randompick', 'randomnumber', 'randomtext']];
const WIDE = new Set(['scrolltext', 'bounce']);
const Y_TOKENS = SURF_ROW[1] + SURF_H + GAP;
const TOKENS_H = TOKEN_HEAD + 4 * TILE_H + 2 * WIDE_H + 6 * GAP + NOTE_H + TOKENS_PAD;
const Y_BOTTOM = Y_TOKENS + TOKENS_H + GAP, BOTTOM_H = 560;
const H = Y_BOTTOM + BOTTOM_H + 160;

// Top of each token row, and the note's top as the last entry.
const ROW_Y = (() => {
  const ys = [];
  let y = Y_TOKENS + TOKEN_HEAD;
  for (const names of TOKEN_ROWS) { ys.push(y); y += (names.length === 1 && WIDE.has(names[0]) ? WIDE_H : TILE_H) + GAP; }
  return [...ys, y];
})();

// The panel ships as four images. Each is a card cut from the layout above: `top`..`bottom` is its content, and the card
// adds PAD on each side. Surfaces and tokens animate at the server's 20 ticks a second, one frame per tick. The timing and
// rules card is still: its playhead was the only motion in it, and a 760 px frame at 30 fps cost more than the rest of the panel.
const PAD = 40, CARD_GAP = 16;
const PIECES = {
  surfaces: { top: SURF_ROW[0], bottom: SURF_ROW[1] + SURF_H, fps: 20 },
  'tokens-1': { top: Y_TOKENS, bottom: ROW_Y[3] - GAP + TOKENS_PAD, fps: 20 },
  'tokens-2': { top: ROW_Y[3] - TOKENS_PAD, bottom: Y_TOKENS + TOKENS_H, fps: 20 },
  timing: { top: Y_BOTTOM, bottom: H - PAD, fps: 0 },
};
const LABELS = {
  surfaces: 'Text animations: the title, action bar, boss bar and /neon animation surfaces, playing live.',
  'tokens-1': 'Text animations: the flash, pulse, scroll, scrolltext, type, randomcolor and rainbow tokens, playing live.',
  'tokens-2': 'Text animations: the bounce, wave, shimmer, scramble and random tokens, playing live, and the tokens that do nothing.',
  timing: 'Text animations: how often each surface sends a frame, and the rules.',
};

// ── Colour and maths, as TextAnimation.java ────────────────────────────────
const parse = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
/** TextColor.color(...) mixing, as interpolate(). */
const mixHex = (a, b, f) => { const A = parse(a), B = parse(b); return rgb(...A.map((v, i) => v + (B[i] - v) * f)); };
/** java.awt.Color.HSBtoRGB(h, 1, 1). */
function hue(h) {
  const x = (h - Math.floor(h)) * 6, i = Math.floor(x), f = x - i;
  const [r, g, b] = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][i % 6];
  return rgb(r * 255, g * 255, b * 255);
}
const floorMod = (a, n) => ((a % n) + n) % n;
/** TextAnimation's mix(): an int hash, so random colours and letters repeat from run to run. */
function mix(x) { x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); return x ^ (x >>> 16); }
const SEED = 0x5eed;
const randomHex = (index) => `#${(mix((SEED + Math.imul(index, 0x9e3779b9)) | 0) & 0xffffff).toString(16).padStart(6, '0')}`;
/** Adjacent characters with the same colour become one span. */
const runs = (chars) => chars.reduce((out, [ch, c]) => {
  const last = out[out.length - 1];
  if (last && last[1] === c) last[0] += ch; else out.push([ch, c]);
  return out;
}, []);
const RAINBOW = Array.from({ length: 120 }, (_, i) => hue(i / 120));
const wavePalette = (a, b) => Array.from({ length: 12 }, (_, j) => mixHex(a, b, (Math.sin((j * Math.PI) / 6) + 1) / 2));
const shimmerPalette = (a, b) => Array.from({ length: 4 }, (_, j) => mixHex(a, b, j / 3));
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// ── Tokens: each returns at(k), the spans shown on server tick k ─────────────
const flash = (values, colour, delay) => (k) => [[values[Math.floor(k / delay) % values.length], colour]];
const type = (value, colour, delay) => {
  const chars = [...value];
  return (k) => [[chars.slice(0, Math.floor(k / delay) % (chars.length + 1)).join('') + (Math.floor(k / 5) % 2 === 0 ? '_' : ' '), colour]];
};
const pulse = (value, a, b, delay) => (k) => {
  const idx = Math.floor(k / delay) % 2;
  const from = idx ? b : a, to = idx ? a : b;
  return [[value, mixHex(from, to, (k % delay) / delay)]];
};
/** scroll:0.05 moves the gradient one step a tick and wraps every 40 ticks. The colour mapping is an illustration. */
const scroll = (value) => (k) => {
  const p = k === 0 ? -1 : -1 + (((k - 1) % 40) + 1) * 0.05;
  const chars = [...value], n = chars.length;
  return runs(chars.map((ch, i) => {
    const m = i / Math.max(1, n - 1) + (p + 1) / 2;
    const tri = 1 - Math.abs(2 * (m - Math.floor(m)) - 1);
    return [ch, mixHex(MC.red, MC.gold, tri)];
  }));
};
const scrolltext = (value, w, delay, colour) => { // legacy character window, still used by the boss-bar surface demo
  const padded = ' '.repeat(w) + value + ' '.repeat(w);
  return (k) => {
    const index = Math.floor(k / delay) % (padded.length - w + 1);
    return [[padded.slice(index, index + w), colour]];
  };
};
// Smooth pixel windows, as AnimationEngine does them: vanilla advances for the demo characters
// (Centric FontMetrics: most glyphs 6px, t and space 4px, i 2px). A bare number span in mc() is
// an exact pixel offset — the asset-side stand-in for the 1px Centric spaces the server sends.
const mcPx = (ch) => ch === 'i' ? 2 : ch === 't' || ch === ' ' ? 4 : 6;
const pixelLayout = (value) => {
  const chars = [...value], starts = [], ends = [];
  let x = 0;
  chars.forEach((ch) => { starts.push(x); x += mcPx(ch); ends.push(x); });
  return { chars, starts, ends, textPx: x };
};
const pixelFrame = (layout, prefix, offset, windowPx, colour) => {
  const { chars, starts, ends } = layout;
  const windowEnd = offset + windowPx;
  const spans = [];
  let text = '', pos = offset;
  const flush = () => { if (text) { spans.push([text, colour]); text = ''; } };
  const pad = (n) => { if (n > 0) { flush(); spans.push([Math.round(n), colour]); } };
  if (pos < prefix) {
    const blank = Math.min(prefix, windowEnd) - pos;
    pad(blank); pos += blank;
    if (pos >= windowEnd) return spans;
  }
  chars.forEach((ch, i) => {
    const gs = prefix + starts[i], ge = prefix + ends[i];
    if (ge <= pos || gs >= windowEnd) return;
    if (gs < pos) { pad(Math.min(ge, windowEnd) - pos); pos = ge; return; }
    text += ch; pos = ge;
  });
  flush();
  return spans.length ? spans : [[0, colour]];
};
const smoothScrolltext = (value, windowPx, delay, colour) => {
  const layout = pixelLayout(value), prefix = windowPx;
  const positions = layout.textPx + windowPx + 1;
  return (k) => pixelFrame(layout, prefix, Math.floor(k / delay) % positions, windowPx, colour);
};
const smoothBounce = (value, windowPx, delay, colour) => {
  const layout = pixelLayout(value);
  const maxPx = Math.max(0, layout.textPx - windowPx);
  return (k) => {
    if (maxPx === 0) return [[value, colour]];
    const cycle = 2 * maxPx, step = Math.floor(k / delay) % cycle;
    return pixelFrame(layout, 0, step <= maxPx ? step : cycle - step, windowPx, colour);
  };
};
const randomFlash = (value, delay) => (k) => [[value, randomHex(Math.floor(k / delay) % 24)]];
const rainbow = (value, delay) => (k) => {
  const step = Math.floor(k / delay);
  return runs([...value].map((ch, i) => [ch, RAINBOW[floorMod(step + i * 4, 120)]]));
};
const wave = (value, a, b, delay) => {
  const pal = wavePalette(a, b);
  return (k) => {
    const step = Math.floor(k / delay);
    return runs([...value].map((ch, i) => [ch, pal[floorMod(i - step, 12)]]));
  };
};
const shimmer = (value, a, b, delay) => {
  const pal = shimmerPalette(a, b), n = [...value].length;
  return (k) => {
    const pos = floorMod(Math.floor(k / delay), n + 6) - 3;
    return runs([...value].map((ch, i) => [ch, pal[Math.max(0, 3 - Math.abs(i - pos))]]));
  };
};
const randompick = (values, delay, colour) => (k) => [[values[floorMod(mix((SEED ^ Math.imul(Math.floor(k / delay), 0x9e3779b9)) | 0), values.length)], colour]];
const randomnumber = (min, max, delay, colour) => (k) => {
  const step = Math.floor(k / delay);
  return [[String(min + floorMod(mix((SEED + Math.imul(step, 0x9e3779b9)) | 0), max - min + 1)), colour]];
};
const randomtext = (pool, length, delay, colour) => (k) => {
  const chars = [...pool], step = Math.floor(k / delay);
  return [[Array.from({ length }, (_, i) => chars[floorMod(mix((SEED + Math.imul(i, 31) + Math.imul(step, 0x9e3779b9)) | 0), chars.length)]).join(''), colour]];
};
const scramble = (value, delay, hold, colour) => {
  const chars = [...value], cycle = chars.length * delay + hold;
  return (k) => {
    const revealed = Math.min(chars.length, Math.floor((k % cycle) / delay));
    const shown = chars.map((ch, i) => (i < revealed || /\s/.test(ch) ? ch
      : ALPHABET[floorMod(mix((SEED + Math.imul(i, 31) + Math.floor(k / delay)) | 0), 36)])).join('');
    return [[shown, colour]];
  };
};

/** A line of game text, sampled at each server tick. Identical lines share one group. */
function animatedLine(d, cx, top, s, at) {
  const keys = Array.from({ length: TICKS }, (_, k) => JSON.stringify(at(k)));
  const tickOf = (t) => floorMod(Math.floor(t * 20 + 1e-7), TICKS);
  let out = '';
  for (const key of new Set(keys)) {
    out += d.move(d.mc(JSON.parse(key), cx, top, { s, anchor: 'middle' }), { opacity: (t) => (keys[tickOf(t)] === key ? 1 : 0) });
  }
  return out;
}

/** Shrinks text until it fits the width. */
function fit(d, str, base, maxW) {
  let size = base.size;
  while (size > 12 && d.measure(str, { ...base, size }) > maxW) size -= 0.5;
  return { ...base, size };
}

const box = (x, y, w, h) => rect(x, y, w, h, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`);
let screens = 0;
/** A dark game view with rounded corners, the backdrop the other panels use. */
function screen(x, y, w, h) {
  const id = `text-screen-${screens++}`;
  return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16"/></clipPath>`
    + `<g clip-path="url(#${id})">${rect(x, y, w, h, C.game)}${world(x, y, w, h)}</g>`;
}

// ── Surfaces: one live screen each ─────────────────────────────────────────
const SURFACES = [
  { name: 'Title and subtitle', draw(d, x, y, w, h) {
    const cx = x + w / 2;
    d.add(animatedLine(d, cx, y + 110, 6, rainbow('Welcome, xHue', 2)));
    d.add(animatedLine(d, cx, y + 182, 3, type('Enjoy your stay!', MC.gray, 4)));
    d.add(hotbar(cx, y + h - 92, 3));
  } },
  { name: 'Action bar', draw(d, x, y, w, h) {
    const cx = x + w / 2;
    d.add(animatedLine(d, cx, y + h - 156, 4, wave('Happy configging!', MC.aqua, MC.white, 2)));
    d.add(hotbar(cx, y + h - 92, 3));
  } },
  { name: 'Boss bar', draw(d, x, y, w, h) {
    // Vanilla draws the name at the bar's own GUI scale, centred, 9 GUI px above the bar's top edge.
    const cx = x + w / 2, barY = y + 130, S = 3;
    d.add(animatedLine(d, cx, barY - 9 * S, S, scrolltext('Restart soon', 17, 4, MC.gold)));
    d.add(bar(d, cx - (182 * S) / 2, barY, S, 'PURPLE', 'NOTCHED_10', null));
    d.add(hotbar(cx, y + h - 92, 3));
  } },
  { name: '/neon animation', draw(d, x, y, w, h) {
    const cx = x + w / 2, cmd = '/neon animation {animate:rainbow:Hey:2}';
    d.add(animatedLine(d, cx, y + 110, 8, rainbow('Hey', 2)));
    // The typed command in Minecraft's chat font, white with its shadow, on a dark chat field.
    d.add(rect(x + 24, y + h - 84, w - 48, 60, '#09090b', 12, 'fill-opacity="0.85"'));
    d.add(d.mc(cmd, x + 48, y + h - 66, { s: 3 }));
  } },
];

// ── Timing: which ticks each surface sends on, for flash:10 (a new value every 10 ticks). ──
// Simulated from the rules in AnimatedTitle, ActionBarUtils and BossBarUtils.
const sendsWhen = (rule) => {
  const out = [];
  let last = 0;
  for (let t = 1; t <= 20; t++) {
    if (rule(t % 10 === 0, t - last)) { out.push(t); last = t; }
  }
  return out;
};
const TIMING = [
  { name: 'Title and subtitle', note: 'Every 3 ticks, changed or not', sends: sendsWhen((changed, since) => changed || since >= 3) },
  { name: 'Action bar', note: 'On change, and every 20 ticks', sends: sendsWhen((changed, since) => changed || since >= 20) },
  { name: 'Boss bar', note: 'On change only', sends: sendsWhen((changed) => changed) },
];

const RULES = [
  ['Colons separate arguments', 'A text argument cannot contain a colon.'],
  ['Delays are whole ticks', 'One or more. A malformed token stays visible.'],
  ['A trailing number is a delay', 'flash:1:2 shows only 1, because 2 is the delay.'],
  ['Rainbow, wave, shimmer and scramble', 'Plain text only, 1024 characters at most.'],
  ['Matching tokens stay in step', 'Different tokens each keep their own state.'],
  ['A new display replaces it', 'Quitting or shutdown stops it. Zero duration hides it.'],
  ['Smooth scrolling', 'Append :smooth — 1px steps, and the window is pixels.'],
];

// ── Tokens, in the order of the docs table. The last slot says where they do nothing. ──
const TOKENS = [
  { name: 'flash', syntax: '{animate:flash:Live:Event:Now:10}', at: flash(['Live', 'Event', 'Now'], MC.aqua, 10) },
  { name: 'pulse', syntax: '<{animate:pulse:red:white:10}>Server news', at: pulse('Server news', MC.red, MC.white, 10) },
  { name: 'scroll', syntax: '<gradient:red:gold:{animate:scroll:0.05}>', at: scroll('Gradient') },
  // Smooth 53px window over 66px of text: 66 + 53 + 1 = 120 pixel positions at 2 ticks = one 240-tick lap.
  { name: 'scrolltext', syntax: '{animate:scrolltext:Restart soon:53:2:smooth}', at: smoothScrolltext('Restart soon', 53, 2, MC.gold) },
  { name: 'type', syntax: '{animate:type:Good luck:4}', at: type('Good luck', MC.green, 4) },
  { name: 'randomcolor', syntax: '<{animate:randomcolor:flash:10}>Random', at: randomFlash('Random', 10) },
  // Smooth 48px window over 96px of text: 48px each way at 2 ticks/pixel = 192 ticks, which divides the loop.
  { name: 'bounce', syntax: '{animate:bounce:Bouncing text here:48:2:smooth}', at: smoothBounce('Bouncing text here', 48, 2, MC.aqua) },
  { name: 'rainbow', syntax: '{animate:rainbow:Rainbow:2}', at: rainbow('Rainbow', 2) },
  { name: 'wave', syntax: '{animate:wave:Wave text:red:blue:2}', at: wave('Wave text', MC.red, '#5555ff', 2) },
  { name: 'shimmer', syntax: '{animate:shimmer:Shimmer:gray:white:2}', at: shimmer('Shimmer', MC.gray, MC.white, 2) },
  { name: 'scramble', syntax: '{animate:scramble:Scrambled!:2:20}', at: scramble('Scrambled!', 2, 20, MC.green) },
  { name: 'randompick', syntax: '{animate:randompick:apple:banana:10}', at: randompick(['apple', 'banana', 'cherry'], 10, MC.aqua) },
  { name: 'randomnumber', syntax: '{animate:randomnumber:0:100:2}', at: randomnumber(0, 100, 2, MC.gold) },
  { name: 'randomtext', syntax: '{animate:randomtext:ABC123:8:2}', at: randomtext('ABC123', 8, 2, MC.pink) },
];

/** One card of the panel, drawn at its own origin. A piece adds only the bands it owns, at their layout positions. */
function drawPiece(part) {
  const { top, bottom, fps } = PIECES[part];
  const still = !fps;
  const y0 = top - PAD, cardH = bottom - top + 2 * PAD;
  const d = doc(W, cardH + (still ? 0 : CARD_GAP), LABELS[part], still ? 0 : LOOP, [0, y0]);
  d.add(`<g transform="translate(0 ${y0})">${card(W, cardH)}</g>`);
  const head = (x, y, w, label, right) => {
    d.add(d.text(label, x + 28, y + 52, { ...eyebrow, fill: C.brand }));
    if (right) d.add(d.text(right, x + w - 28, y + 52, { ...text, fill: meta, anchor: 'end' }));
  };

  // ── Band 1: the four surfaces, two by two ───────────────────────────────
  if (part === 'surfaces') SURFACES.forEach((s, i) => {
    const x = 40 + (i % 2) * (SURF_W + GAP), y = SURF_ROW[Math.floor(i / 2)];
    d.add(box(x, y, SURF_W, SURF_H));
    head(x, y, SURF_W, s.name);
    const sx = x + 24, sy = y + 80, sw = SURF_W - 48, sh = SURF_H - 104;
    d.add(screen(sx, sy, sw, sh));
    s.draw(d, sx, sy, sw, sh);
  });

  // ── Band 2: the tokens, three across, in two cards ──────────────────────
  const TX = 40, TX_W = W - 80, tokens = part.startsWith('tokens');
  if (tokens) {
    d.add(box(TX, PIECES[part].top, TX_W, PIECES[part].bottom - PIECES[part].top));
    if (part === 'tokens-1') head(TX, PIECES[part].top, TX_W, 'Tokens');
  }
  const byName = Object.fromEntries(TOKENS.map((tk) => [tk.name, tk]));
  // A tile: name, syntax, then the game view the token plays in. Wide tiles play at a larger scale in a longer frame.
  const tile = (tk, x, y, w, h, wide) => {
    const s = wide ? 8 : 5, GAME_H = h - 116, vy = y + 92;
    d.add(rect(x, y, w, h, '#ffffff', 14, `stroke="${C.border}" stroke-width="2"`));
    d.add(d.text(tk.name, x + 28, y + 46, { ...tileName, fill: ink }));
    d.add(d.text(tk.syntax, x + 28, y + 80, fit(d, tk.syntax, { ...text, fill: meta }, w - 56)));
    d.add(rect(x + 16, vy, w - 32, GAME_H, C.game, 10), animatedLine(d, x + w / 2, vy + GAME_H / 2 - 4 * s, s, tk.at));
  };
  const rowsHere = part === 'tokens-1' ? [0, 1, 2] : part === 'tokens-2' ? [3, 4, 5] : [];
  rowsHere.forEach((r) => {
    const names = TOKEN_ROWS[r], wide = names.length === 1 && WIDE.has(names[0]), h = wide ? WIDE_H : TILE_H;
    names.forEach((name, col) => tile(byName[name], TOKEN_X + (wide ? 0 : col * (TILE_W + GAP)), ROW_Y[r], wide ? WIDE_W : TILE_W, h, wide));
  });
  if (part === 'tokens-2') {
    // Where the tokens do nothing, on one line.
    const x = TOKEN_X, w = WIDE_W, ry = ROW_Y[6];
    d.add(rect(x, ry, w, NOTE_H, '#fafafa', 14, `stroke="${C.muted}" stroke-width="2" stroke-dasharray="8 8"`));
    d.add(d.text('Not animated', x + 28, ry + 50, { ...tileName, fill: meta }));
    d.add(d.text('Chat, holograms and toasts show the token as typed', x + w - 28, ry + 50, { ...text, fill: body, anchor: 'end' }));
  }

  if (part === 'timing') {
  // ── Band 3, left: how often each surface sends ──────────────────────────
  const BX = 40, BY = Y_BOTTOM, BW = SURF_W;
  d.add(box(BX, BY, BW, BOTTOM_H));
  head(BX, BY, BW, 'How often it sends', 'for flash:10');
  const RX0 = BX + 28, RLEN = BW - 56, TICK = RLEN / 20;
  TIMING.forEach((row, i) => {
    const top = BY + 96 + i * 120, base = top + 86;
    d.add(d.text(row.name, RX0, top + 30, { ...heading, fill: ink }),
      d.text(`${row.sends.length} a second`, RX0 + RLEN, top + 30, { ...heading, fill: ink, anchor: 'end' }));
    d.add(d.text(row.note, RX0, top + 58, { ...text, fill: meta }));
    d.add(rect(RX0, base, RLEN, 2, C.border));
    for (let t = 0; t <= 20; t++) d.add(rect(RX0 + t * TICK - 0.75, base - 7, 1.5, 16, C.muted));
    d.add(row.sends.map((t) => `<circle cx="${RX0 + t * TICK}" cy="${base + 1}" r="8" fill="${C.brand}"/>`).join(''));
  });
  const axis = BY + 96 + 2 * 120 + 86 + 44;
  d.add(d.text('0', RX0, axis, { ...text, fill: meta }), d.text('10', RX0 + 10 * TICK, axis, { ...text, fill: meta, anchor: 'middle' }),
    d.text('20 ticks', RX0 + RLEN, axis, { ...text, fill: meta, anchor: 'end' }));

  // ── Band 3, right: rules ────────────────────────────────────────────────
  const RUX = BX + BW + GAP;
  d.add(box(RUX, BY, BW, BOTTOM_H));
  head(RUX, BY, BW, 'Rules');
  RULES.forEach(([title, detail], i) => {
    const top = BY + 96 + i * 64;
    if (i) d.add(rect(RUX + 28, top + 2, BW - 56, 1, C.border));
    d.add(d.text(String(i + 1).padStart(2, '0'), RUX + 28, top + 30, { ...heading, fill: C.brand }));
    d.add(d.text(title, RUX + 92, top + 30, { ...heading, fill: ink }));
    d.add(d.text(detail, RUX + 92, top + 56, { ...text, fill: meta }));
  });

  // ── Caption ──
  d.add(d.text('TEXT ANIMATIONS', W / 2, Y_BOTTOM + BOTTOM_H + 76, captionFont));
  d.add(d.text('Fourteen tokens, one server tick at a time.', W / 2, Y_BOTTOM + BOTTOM_H + 120, { ...note, fill: meta }));
  }

  return { name: 'textanimations-' + part, d, duration: still ? 0 : LOOP, start: 0, fps: still ? 30 : fps };
}

export const surfaces = () => drawPiece('surfaces');
export const tokens1 = () => drawPiece('tokens-1');
export const tokens2 = () => drawPiece('tokens-2');
export const timing = () => drawPiece('timing');
