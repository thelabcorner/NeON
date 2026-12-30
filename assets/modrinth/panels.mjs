import { readFileSync } from 'node:fs';
// One function per published panel. All motion is a pure function of loop time, so every loop closes.
import {
  C, MC, doc, rect, card, clamp, inOut, outExpo, outBack, span, win, mcWidth, glyph, FPS, blueNoise,
  out,
} from './lib.mjs';

const TAU = Math.PI * 2;
// Mono is reserved for badges and literal code (config keys, sound keys, hex values). All other small text is Inter.
const badge = { family: 'mono', wght: 500, size: 24, track: 0.06 };
const code = { family: 'mono', wght: 500, size: 24 };
const eyebrow = { family: 'inter', wght: 600, size: 28 };
const note = { family: 'inter', wght: 500, size: 26 };
const caption = (d, str, y) => d.add(d.text(str, d.w / 2, y, { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' }));
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ── Dithering: SIEVE's blue-noise ranks decide which cells exist, so density replaces any gradient ──
const NOISE = blueNoise(64, 7);
const noise = (i, j) => (NOISE.ranks[(((j % 64) + 64) % 64) * 64 + (((i % 64) + 64) % 64)] + 0.5) / (64 * 64);
const square = (x, y, a) => `M${x} ${y}h${a}v${a}h${-a}z`;
/** One flat path of dithered cells; density(cx, cy) in 0..1. */
function dither(x, y, w, h, cell, density, color, size = cell) {
  let path = '';
  for (let j = 0; j * cell < h; j++) for (let i = 0; i * cell < w; i++) {
    const px = x + i * cell, py = y + j * cell;
    if (noise(i, j) < density(px + cell / 2, py + cell / 2)) path += square(px, py, size);
  }
  return `<path d="${path}" fill="${color}"/>`;
}

// ── Hero: the bold Minecraft wordmark as a neon sign, lit and dissolved in dithered pixels ──
function letterShape(ch) {
  const r = glyph(ch.codePointAt(0));
  const cells = new Map();
  let width = 0;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    if (!r.bits[y * r.w + x]) continue;
    for (const bx of [x, x + 1]) { cells.set(`${bx},${7 - r.ascent + y}`, [bx, 7 - r.ascent + y]); width = Math.max(width, bx + 1); } // bold = second pass, 1 px right
  }
  return { cells: [...cells.values()], width };
}
/** Brightness over time from [time, level] steps, with a very short ramp so strikes read as electrical. */
function steps(list, dur) {
  return (t) => {
    const u = ((t % dur) + dur) % dur;
    let prev = list[list.length - 1][1];
    for (const [at, level] of list) {
      if (u < at) break;
      if (u < at + 0.045) return prev + (level - prev) * ((u - at) / 0.045);
      prev = level;
    }
    return prev;
  };
}
export function hero() {
  const W = 1600, H = 870, dur = 8;
  const d = doc(W, H, 'NeON in the Minecraft font, lit as a dithered neon sign. Join and leave events for Paper servers, configured in YAML.', dur);
  d.add(card(W, H));
  d.add(d.text('Join and leave events for Paper', 48, 71, { ...eyebrow, fill: C.brand }));
  const items = ['PAPER 1.21–1.21.5', 'JAVA 21+', 'CC BY-NC-SA 4.0'];
  let bx = 1552;
  [...items].reverse().forEach((v) => {
    const w = d.measure(v, { ...badge, size: 22 }) + 32;
    bx -= w;
    d.add(rect(bx, 40, w, 42, C.panel, 10), d.text(v, bx + 16, 69, { ...badge, size: 22, fill: C.body }));
    bx -= 12;
  });
  const X = 48, Y = 92, WW = 1504, HH = 624;
  d.add(rect(X, Y, WW, HH, '#111114', 16));

  const S = 36, SUB = S / 4, y0 = 180;
  const letters = [...'NeON'].map(letterShape);
  let x = (W - letters.reduce((a, l) => a + l.width * S, 0) - 3 * 2 * S) / 2;
  const boxes = letters.map((l) => {
    const left = x;
    x += l.width * S + 2 * S;
    return { left, rects: l.cells.map(([cx, cy]) => [left + cx * S, y0 + cy * S]) };
  });

  // Power timeline: dark, "Ne" strikes, then "ON" switches on, a stutter, then the sign breaks into pixels.
  const timelines = [
    [[0, 0], [0.7, 0.9], [0.8, 0.05], [0.95, 1], [1.02, 0.15], [1.2, 1]],
    [[0, 0], [1.75, 0.7], [1.82, 0], [2.08, 1], [2.14, 0.1], [2.34, 1], [5.6, 0.12], [5.68, 1], [5.82, 0.3], [5.9, 1]],
    [[0, 0], [1.9, 0.5], [1.96, 0], [2.34, 1], [2.42, 0.3], [2.5, 1]],
  ];
  const power = timelines.map((tl) => steps(tl, dur));
  const group = [0, 0, 1, 2];
  /** 1 until the dissolve starts, then 0: everything that is lit erodes together. */
  const hold = (t) => 1 - span(t, 6.9, 0.85);
  const level = (g) => (t) => Math.min(power[g](t), hold(t));

  // Background: one slow dithered band drifting across the board.
  const CELL = 12, COLS = Math.floor(WW / CELL), STRIPE = 3;
  for (let c = 0; c < COLS; c += STRIPE) {
    const tiers = ['', '', '', ''];
    for (let i = c; i < Math.min(c + STRIPE, COLS); i++) for (let j = 0; j * CELL < HH - CELL; j++) {
      const n = noise(i + 11, j + 5);
      if (n < 0.24) tiers[Math.floor(n / 0.06)] += square(X + i * CELL + 3, Y + j * CELL + 6, 5);
    }
    const mid = (c + STRIPE / 2) * CELL;
    tiers.forEach((path, k) => {
      if (path) d.add(d.move(`<path d="${path}" fill="#2c2c36"/>`, { opacity: (t) => {
        const centre = -340 + (t / dur) * (WW + 680);
        return clamp((1 - Math.abs(mid - centre) / 340) * 4 - k);
      } }));
    });
  }

  // Halo: a dithered field whose density falls with distance, in six power tiers and three shimmer phases.
  const LEVELS = 6, halo = new Map();
  for (let j = 0; j * CELL < 470; j++) for (let i = 0; i * CELL < WW; i++) {
    const px = X + i * CELL + CELL / 2, py = Y + j * CELL + CELL / 2;
    let best = Infinity, who = 0;
    boxes.forEach((box, k) => box.rects.forEach(([rx, ry]) => {
      const dist = Math.hypot(Math.max(rx - px, 0, px - rx - S), Math.max(ry - py, 0, py - ry - S));
      if (dist < best) { best = dist; who = k; }
    }));
    if (best < 1 || best > 150 || py > 500) continue;
    const need = noise(i, j) / (1.05 * Math.exp(-best / 46) * clamp((500 - py) / 56));
    if (need >= 1) continue;
    const key = `${group[who]}|${Math.floor(need * LEVELS)}|${(i * 7 + j * 13) % 3}`;
    halo.set(key, (halo.get(key) ?? '') + square(X + i * CELL + 2, Y + j * CELL + 2, 8));
  }
  for (const [key, path] of [...halo].sort()) {
    const [g, k, phase] = key.split('|').map(Number);
    const color = g ? (k < 2 ? '#8b45ff' : '#4c1d95') : (k < 2 ? '#a9a6c4' : '#4a4858');
    d.add(d.move(`<path d="${path}" fill="${color}"/>`, { opacity: (t) => {
      const on = clamp(level(g)(t) * LEVELS - k);
      // Only the outer tiers shimmer, like gas moving in the tube.
      const shimmer = k >= 2 ? 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(TAU * (t * 1.5 + phase / 3 + k * 0.13))) : 1;
      return on * shimmer;
    } }));
  }

  // Letters: unlit glass stays; the lit face is built from blue-noise sub-pixels so it can erode.
  const BUCKETS = 8;
  boxes.forEach((box, i) => {
    // A solid black keyline separates the letters from the dithered glow.
    d.add(`<path d="${box.rects.map(([rx, ry]) => square(rx, ry, S)).join('')}" fill="#000000" stroke="#000000" stroke-width="24"/>`);
    d.add(`<path d="${box.rects.map(([rx, ry]) => square(rx, ry, S)).join('')}" fill="#2e2e37"/>`);
    const parts = Array(BUCKETS).fill('');
    box.rects.forEach(([rx, ry]) => {
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
        const px = rx + u * SUB, py = ry + v * SUB;
        parts[Math.floor(noise(Math.round(px / SUB), Math.round(py / SUB)) * BUCKETS)] += square(px, py, SUB);
      }
    });
    const fill = i < 2 ? '#fbfaff' : '#a66bff';
    parts.forEach((path, k) => d.add(d.move(`<path d="${path}" fill="${fill}" stroke="${fill}" stroke-width="0.6"/>`,
      { opacity: (t) => (hold(t) > k / BUCKETS ? power[group[i]](t) * clamp(hold(t) * BUCKETS - k) : 0) })));
  });

  // The thing the plugin does, in the game's own type.
  const chat = [
    [[['[', MC.dgray], ['+', MC.green], ['] ', MC.dgray], ['Alex ', MC.gray], ['joined for the first time!', MC.green]], 2.7],
    [[['[', MC.dgray], ['+', MC.green], ['] ', MC.dgray], ['Sam', MC.gray]], 3.5],
    [[['[', MC.dgray], ['-', MC.red], ['] ', MC.dgray], ['Alex', MC.pink]], 4.6],
  ];
  chat.forEach(([spans, at], i) => d.add(d.move(d.mc(spans, W / 2, 530 + i * 56, { s: 4, anchor: 'middle' }),
    { pos: (t) => [0, 20 * (1 - outExpo(span(t, at, 0.6)))], opacity: (t) => win(t, at, 6.9, 0.3) })));

  caption(d, 'CONFIGURED IN YAML', 786);
  d.add(d.text('Chat, titles, action bars, boss bars, holograms, particles, fireworks and sounds.', W / 2, 834, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  return { name: 'hero', d, duration: dur, start: 5 };
}

// ── Vanilla → NeON ──────────────────────────────────────────────────────────
// Both screens follow the client's chat layout: text on 50% black, 9 px lines, the grey bar that marks
// system messages, new lines pushing old ones up, and at most 10 lines while the chat is closed.
// Both boxes are crops of one forest screenshot at the same scale, so the comparison is like for like.
const PHOTO = readFileSync(out('photo/forest.jpg')).toString('base64');
const PHOTO_W = 1504, PHOTO_H = 809;
export function beforeAfter() {
  const W = 1600, H = 830, dur = 9, S = 3, LINE = 9 * S, TOP = 92, BOX_H = 640;
  const VAN = { x: 48, w: 376 }, NEON = { x: 448, w: 1104 };
  const d = doc(W, H, 'The same joins and leaves in Minecraft chat: plain yellow vanilla lines beside a centred, coloured NeON welcome.', dur);
  d.add(card(W, H));

  /** One chat line from [text, colour, { bold, strike }] runs, starting at the chat origin (GUI px). */
  const line = (runs, centred) => {
    const width = runs.reduce((a, [v, , o = {}]) => a + mcWidth(v, o.bold), 0);
    let x = centred ? Math.max(0, Math.floor(160 - (width - 1) / 2 + 0.5)) : 0, svg = '';
    const shade = (hex) => '#' + [1, 3, 5].map((i) => hex2(parseInt(hex.slice(i, i + 2), 16) >> 2)).join('');
    for (const [v, color, o = {}] of runs) {
      const w = mcWidth(v, o.bold);
      if (o.strike) svg += rect((x + 4) * S, 4.5 * S, (w + 1) * S, S, shade(color)) + rect((x + 3) * S, 3.5 * S, (w + 1) * S, S, color);
      svg += d.mc([[v, color]], (x + 4) * S, 0, { s: S, bold: o.bold });
      x += w;
    }
    return svg;
  };

  // The photo is a <use> of one <image> in defs, placed so that each box shows a different part of it.
  const photos = [];
  const screen = (box, photoX, messages) => {
    const id = 'clip' + box.x;
    let svg = '';
    messages.forEach(([at, body], i) => {
      const later = messages.slice(i + 1).map((m) => m[0]);
      const row = rect(0, 0, 332 * S, LINE, '#000000', 0, 'fill-opacity="0.5"') + rect(0, 0, 2 * S, LINE, '#d0d0d0') + `<g transform="translate(0 ${S})">${body}</g>`;
      svg += d.move(row, {
        pos: (t) => [box.x, TOP + BOX_H - 12 * S - LINE * (1 + later.filter((v) => t >= v).length)],
        opacity: (t) => (t >= at ? (1 - span(t, 8.2, 0.6)) ** 2 : 0),
      });
    });
    d.add(`<clipPath id="${id}"><rect x="${box.x}" y="${TOP}" width="${box.w}" height="${BOX_H}" rx="16"/></clipPath>`
      + `<g clip-path="url(#${id})"><rect id="photo${box.x}" width="1" height="1"/>${svg}</g>`);
    photos.push([`photo${box.x}`, box.x - photoX, TOP - 110]);
  };

  // Vanilla: three yellow lines, the same events the NeON side reacts to.
  d.add(d.text('Vanilla', VAN.x, 70, { ...eyebrow, fill: C.meta }));
  screen(VAN, 0, [[0.6, 'Alex joined the game'], [3.2, 'Sam joined the game'], [5.2, 'Sam left the game']]
    .map(([at, v]) => [at, line([[v, MC.yellow]])]));

  // NeON: a centred MOTD block built from the same rules as the auto-centering panel.
  const G = MC.dgray, st = { strike: true }, BLEND = ['#ff00ff', '#00ffff'];
  const blend = (v) => graded(v, BLEND).map(([ch, c]) => [ch, c, { bold: true }]);
  // Rules are struck-through spaces: 4 px each, 5 px when bold, so any width can be met exactly and the corners line up.
  const FRAME = 216;
  const rule = (px) => [[' '.repeat(Math.floor(px / 4) - px % 4), G, st], ...(px % 4 ? [[' '.repeat(px % 4), G, { ...st, bold: true }]] : [])];
  const top = (title) => {
    const free = FRAME - mcWidth('┏') - mcWidth('┓') - 8 - mcWidth(title, true);
    return [['┏', G], ...rule(free >> 1), [' ', G], ...blend(title), [' ', G], ...rule(free - (free >> 1)), ['┓', G]];
  };
  const bottom = [['┗', G], ...rule(FRAME - mcWidth('┗') - mcWidth('┛')), ['┛', G]];
  const mark = (sign, color) => [['[', G], [sign, color], ['] ', G]];
  const motd = [
    [...mark('+', MC.green), ['Alex ', MC.gray], ['joined for the first time!', MC.green]],
    [['✧ ', '#ff00ff'], ...blend('WELCOME TO NEON'), [' ✧', '#00ffff']],
    [],
    top('SERVER STATUS'),
    [['Players: ', MC.aqua], ['12', MC.pink], ['/', G], ['50', MC.pink], [' | ', G], ['Paper ', MC.aqua], ['1.21.5', MC.yellow]],
    bottom,
    [],
    top('CONNECTIONS'),
    [['Server IP: ', MC.aqua], ['play.example.net', MC.yellow]],
    bottom,
    [],
  ];
  d.add(d.text('NeON', NEON.x, 70, { ...eyebrow, fill: C.brand }));
  screen(NEON, 380, [
    ...motd.map((runs, i) => [0.6 + i * 0.07, line(runs, true)]),
    [3.2, line([...mark('+', MC.green), ['Sam', MC.gray]], true)],
    [5.2, line([...mark('-', MC.red), ['Sam', MC.pink]], true)],
  ]);
  caption(d, 'VANILLA → NEON', 778);

  // PHASOR refuses <image>, so the photo is added after compiling: one image in defs, then each placeholder becomes a <use>.
  const compile = d.toString;
  d.toString = () => photos.reduce((svg, [id, x, y]) => {
    const next = svg.replace(new RegExp(`<rect[^>]*id="${id}"[^>]*/>`), () => `<use href="#photo" x="${x}" y="${y}"/>`);
    if (next === svg) throw new Error('missing photo placeholder ' + id);
    return next;
  }, compile().replace('<defs>', () => `<defs><image id="photo" x="0" y="0" width="${PHOTO_W}" height="${PHOTO_H}" href="data:image/jpeg;base64,${PHOTO}"/>`));
  return { name: 'before-after', d, duration: dur, start: 6.5, fps: 20, quality: 90 };
}


// ── Premium auto-centering: centric's method, measured with the real glyph advances ──
// pad = round(target - ink / 2); spaces = pad / 4; the remainder is 1 px bold zero-width non-joiners.
const SPACE_C = '#38bdf8', JOIN_C = '#f59e0b', TARGET_C = '#a78bfa';
function measureLine(spans, bold) {
  const text = spans.map((x) => x[0]).join('');
  const ink = mcWidth(text, bold) - 1; // the last glyph's trailing gap is invisible
  const pad = Math.floor(160 - ink / 2 + 0.5);
  // The common approach: glyph widths without their gap, a 154 px centre and whole spaces only.
  const naiveWidth = [...text].reduce((t, ch) => t + (ch === ' ' ? 4 : glyph(ch.codePointAt(0)).advance - 1), 0);
  const naivePad = Math.floor((154 - Math.floor(naiveWidth / 2)) / 4) * 4;
  return { spans, bold, text, ink, pad, spaces: Math.floor(pad / 4), joiners: pad % 4, error: pad + ink / 2 - 160, naivePad, naiveError: naivePad + ink / 2 - 160 };
}
export function centering() {
  const W = 1600, H = 1300, dur = 9;
  const d = doc(W, H, 'Premium auto-centering: each line is measured with the game glyph widths, then padded with 4 pixel spaces and 1 pixel joiners until it is within half a pixel of the chat centre.', dur);
  d.add(card(W, H));
  const S = 4, X = 160, CW = 320 * S, MID = X + CW / 2;
  const rows = [
    measureLine([['[', MC.dgray], ['+', MC.green], ['] ', MC.dgray], ['Alex joined the game', MC.gray]], false),
    measureLine([['WELCOME TO NEON', MC.pink]], true),
    measureLine([['Players: ', MC.aqua], ['12/50', MC.pink], [' | ', MC.dgray], ['Paper ', MC.aqua], ['1.21.5', MC.yellow]], false),
  ];
  // Feature the line that needs the most 1 px joiners, so the zoom has something to show.
  const star = rows.reduce((best, r) => (r.joiners > best.joiners ? r : best), rows[0]);
  const back = (t) => 1 - inOut(span(t, 8.2, 0.7));

  d.add(d.text('Measure the line, then pad it to the pixel', 48, 70, { ...eyebrow, fill: C.brand }));
  [[1010, SPACE_C, '4 px space'], [1200, JOIN_C, '1 px joiner'], [1410, TARGET_C, 'Target']].forEach(([x, c, v]) => d.add(rect(x, 52, 18, 18, c, 3), d.text(v, x + 28, 70, { ...note, fill: C.body })));
  d.add(rect(48, 92, 1504, 500, C.game, 16));
  for (let px = 0; px <= 320; px += 8) d.add(rect(X + px * S - 1, 118, 2, px % 40 === 0 ? 20 : 9, px % 40 === 0 ? MC.gray : C.grid));
  d.add(`<path d="M${MID} 146V566" stroke="${TARGET_C}" stroke-width="2" stroke-dasharray="8 8"/>`);

  rows.forEach((row, i) => {
    const y = 190 + i * 140, at = 0.3 + i * 0.35;
    // 1) A cursor walks the line, lighting each glyph's advance.
    let px = 0;
    [...row.text].forEach((ch, k) => {
      const adv = glyph(ch.codePointAt(0)).advance + (row.bold ? 1 : 0);
      d.add(d.move(rect(X + px * S + 1, y - 8, adv * S - 2, 48, '#ffffff', 2),
        { opacity: (t) => 0.2 * win(t, at + k * 0.03, 2.0 + i * 0.35, 0.12) }));
      px += adv;
    });
    // 2) Padding arrives one space at a time, then the last 1-3 pixels as joiners. Nothing moves between pixels.
    const go = 2.3 + i * 0.5, step = 0.9 / row.spaces;
    const placed = (t) => clamp(Math.floor((t - go) / step), 0, row.spaces);
    const fine = (t) => clamp(Math.floor((t - go - 1.15) / 0.22), 0, row.joiners);
    const shift = (t) => (placed(t) * 4 + fine(t)) * S * (t > 8.2 ? back(t) : 1);
    for (let k = 0; k < row.spaces; k++) {
      d.add(d.move(rect(X + k * 4 * S + 1, y - 2, 4 * S - 2, 36, SPACE_C, 2),
        { opacity: (t) => (placed(t) > k ? 0.55 * back(t) : 0) }));
    }
    for (let k = 0; k < row.joiners; k++) {
      d.add(d.move(rect(X + (row.spaces * 4 + k) * S + 0.5, y - 8, S - 1, 48, JOIN_C),
        { opacity: (t) => (fine(t) > k ? back(t) : 0) }));
    }
    d.add(d.move(d.mc(row.spans, X, y, { s: S, bold: row.bold }), { pos: (t) => [shift(t), 0] }));
    // 3) Readout under the line, revealed as each step happens.
    const say = (v, color, on, off) => d.add(d.move(d.text(v, MID, y + 76, { ...note, fill: color, anchor: 'middle' }), { opacity: (t) => win(t, on, off, 0.18) }));
    say(`Ink width ${row.ink} px`, MC.gray, at + 0.5, go);
    say(`${row.spaces} spaces`, SPACE_C, go + 0.05, go + 1.1);
    say(`${row.spaces} spaces + ${row.joiners} joiner${row.joiners === 1 ? '' : 's'} = ${row.pad} px`, JOIN_C, go + 1.2, go + 2.5);
    say(row.error ? `Centred, ${Math.abs(row.error)} px from true centre` : 'Centred, exactly on the pixel', MC.green, go + 2.6, 8.1);
  });

  // Zoom on the seam between padding and the first letter.
  d.add(rect(48, 620, 904, 300, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`), d.text('The last few pixels, enlarged', 80, 668, { ...eyebrow, size: 26 }));
  const Z = 23, zx = 96, zy = 696;
  const first = glyph(star.text.codePointAt(0));
  const zoomGo = 2.3 + rows.indexOf(star) * 0.5;
  for (let k = 0; k < 3; k++) {
    const x = zx + k * 4 * Z;
    d.add(d.move(rect(x + 2, zy, 4 * Z - 4, 7 * Z, SPACE_C, 4) + d.text('space', x + 2 * Z, zy + 3.5 * Z + 9, { ...note, wght: 600, fill: '#082f49', anchor: 'middle' }),
      { opacity: (t) => win(t, zoomGo + 0.2 + k * 0.25, 8.2, 0.12) }));
  }
  for (let k = 0; k < star.joiners; k++) {
    const x = zx + 12 * Z + k * Z;
    d.add(d.move(rect(x + 2, zy, Z - 4, 7 * Z, JOIN_C, 3), { opacity: (t) => win(t, zoomGo + 1.37 + k * 0.22, 8.2, 0.08) }));
  }
  let letter = '';
  const lx = zx + 12 * Z + star.joiners * Z;
  for (let y = 0; y < first.h; y++) for (let x = 0; x < first.w; x++) {
    if (!first.bits[y * first.w + x]) continue;
    for (let b = 0; b <= (star.bold ? 1 : 0); b++) letter += rect(lx + (x + b) * Z + 1, zy + y * Z + 1, Z - 2, Z - 2, C.ink, 2);
  }
  d.add(letter);
  d.add(d.text('A bold zero-width non-joiner is exactly 1 px of nothing.', 80, 958 - 62, { ...note, size: 24, fill: C.meta }));

  // The formula, with this line's own numbers.
  d.add(rect(976, 620, 576, 300, C.game, 16), d.text(`For “${star.text}”`, 1008, 668, { ...note, wght: 600, fill: MC.gray }));
  [[`pad     = round(160 − ${star.ink} / 2)`, '#ffffff'], [`        = ${star.pad} px`, '#ffffff'], [`spaces  = ${star.pad} / 4  = ${star.spaces}`, SPACE_C], [`joiners = ${star.pad} % 4  = ${star.joiners}`, JOIN_C]]
    .forEach(([v, c], i) => d.add(d.move(d.text(v, 1008, 724 + i * 50, { ...code, size: 28, fill: c }), { opacity: (t) => 0.3 + 0.7 * win(t, zoomGo - 0.3 + i * 0.45, 8.2, 0.2) })));

  // Why it matters: the usual 154 px method against NeON, on the longest line.
  const long = rows.reduce((best, r) => (r.ink > best.ink ? r : best), rows[0]);
  const T = 3, bx = 800 - 160 * T;
  [[952, 'The usual 154 px method', long.naivePad, long.naiveError, '#dc2626'], [1052, 'NeON, powered by centric', long.pad, long.error, '#16a34a']].forEach(([y, name, pad, error, tone], i) => {
    d.add(rect(48, y, 1504, 84, C.game, 12), d.text(name, 72, y + 51, { ...note, wght: 600, fill: MC.white }));
    d.add(d.mc(long.spans, bx + pad * T, y + 30, { s: T }));
    const centre = bx + (pad + long.ink / 2) * T;
    d.add(`<path d="M800 ${y + 8}v68" stroke="${TARGET_C}" stroke-width="3" stroke-dasharray="6 5"/>`);
    d.add(d.move(`<path d="M${centre} ${y + 14}v56" stroke="${i ? '#4ade80' : '#f87171'}" stroke-width="3"/>`, { opacity: (t) => win(t, 5.0 + i * 0.4, 8.2) }));
    const off = Math.abs(error);
    d.add(d.move(rect(1330, y + 20, 198, 44, tone, 10) + d.text(off ? `${off} px off` : '0 px off', 1429, y + 50, { ...note, wght: 600, fill: '#ffffff', anchor: 'middle' }),
      { opacity: (t) => win(t, 5.0 + i * 0.4, 8.2) }));
  });

  caption(d, 'PREMIUM AUTO-CENTERING', 1212);
  d.add(d.text('Within half a pixel, with no resource pack. MiniMessage, hex, & codes and PlaceholderAPI.', W / 2, 1258, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  console.error(JSON.stringify(rows.map(({ text, ink, pad, spaces, joiners, error, naiveError }) => ({ text, ink, pad, spaces, joiners, error, naiveError }))));
  return { name: 'auto-center', d, duration: dur, start: 7 };
}

// ── A small perspective camera for the world scenes ─────────────────────────
function camera({ cx, cy, f, yaw = 0.6, elev = 0.32, dist = 8, lift = 1.2 }) {
  return ([x, y, z]) => {
    const x1 = x * Math.cos(yaw) - z * Math.sin(yaw), z1 = x * Math.sin(yaw) + z * Math.cos(yaw);
    const y1 = y - lift;
    const y2 = y1 * Math.cos(elev) - z1 * Math.sin(elev), z2 = y1 * Math.sin(elev) + z1 * Math.cos(elev);
    const k = f / (dist - z2);
    return { x: cx + x1 * k, y: cy - y2 * k, k, z: z2 };
  };
}
const P = (p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
const line3 = (cam, pts, stroke, width = 2, extra = '') =>
  `<path d="M${pts.map((p) => P(cam(p))).join('L')}" fill="none" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
const view = (x, y, w, h, s) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">${s}</svg>`;
function floor(cam, r = 4) {
  let s = '';
  for (let i = -r; i <= r; i++) s += line3(cam, [[i, 0, -r], [i, 0, r]], C.grid) + line3(cam, [[-r, 0, i], [r, 0, i]], C.grid);
  return s;
}
const EYE = 1.62, DEG = Math.PI / 180;
const SKIN = '#c98f6f', HAIR = '#5b3d2b', SHIRT = '#12a9a9', PANTS = '#463bc4';
const tone = (hex, k) => '#' + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('');
/** Turn a point about the player's axis; pitch (positive = up) tips it about the neck first. */
function place([x, y, z], yaw, pitch = 0, neck = 1.45) {
  const y1 = neck + (y - neck) * Math.cos(pitch) + z * Math.sin(pitch), z1 = z * Math.cos(pitch) - (y - neck) * Math.sin(pitch);
  return [x * Math.cos(yaw) + z1 * Math.sin(yaw), pitch ? y1 : y, -x * Math.sin(yaw) + z1 * Math.cos(yaw)];
}
/** One cuboid: back faces are culled, visible faces shaded by the side they are. */
function cuboid(cam, [x0, y0, z0], [x1, y1, z1], colors, turn, decals = {}) {
  const faces = {
    front: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], back: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
    right: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], left: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
    top: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
  };
  const light = { top: 1.12, front: 1, right: 0.82, left: 0.7, back: 0.62 };
  const poly = (pts, fill) => `<path d="M${pts.map((v) => P(cam(turn(v)))).join('L')}Z" fill="${fill}"/>`;
  return Object.entries(faces).map(([name, pts]) => {
    const q = pts.map((v) => cam(turn(v)));
    const area = q.reduce((a, v, i) => a + v.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * v.y, 0);
    if (area >= 0) return '';
    return poly(pts, tone(colors[name] ?? colors.all, light[name])) + (decals[name] ?? []).map(([quad, c]) => poly(quad, tone(c, light[name]))).join('');
  }).join('');
}
function torso(cam, yaw) {
  const turn = (v) => place(v, yaw);
  const parts = [
    [[-0.25, 0, -0.125], [-0.005, 0.75, 0.125], PANTS], [[0.005, 0, -0.125], [0.25, 0.75, 0.125], PANTS],
    [[-0.25, 0.75, -0.125], [0.25, 1.45, 0.125], SHIRT],
    [[-0.5, 0.75, -0.125], [-0.255, 1.45, 0.125], SKIN], [[0.255, 0.75, -0.125], [0.5, 1.45, 0.125], SKIN],
  ];
  const depth = ([a, b]) => cam(turn([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0])).z + (a[1] < 0.5 ? -10 : 0); // legs first
  return parts.sort((a, b) => depth(a) - depth(b)).map(([a, b, c]) => cuboid(cam, a, b, { all: c }, turn)).join('');
}
function head(cam, yaw, pitch) {
  const turn = (v) => place(v, yaw, pitch);
  const front = (x0, y0, x1, y1, c) => [[[x0, y0, 0.251], [x1, y0, 0.251], [x1, y1, 0.251], [x0, y1, 0.251]], c];
  const fringe = (x) => [[[x, 1.8, -0.25], [x, 1.8, 0.25], [x, 1.95, 0.25], [x, 1.95, -0.25]], HAIR];
  return cuboid(cam, [-0.25, 1.45, -0.25], [0.25, 1.95, 0.25], { all: SKIN, top: HAIR, back: HAIR }, turn, {
    front: [front(-0.25, 1.83, 0.25, 1.95, HAIR), front(-0.17, 1.68, -0.11, 1.74, '#ffffff'), front(-0.11, 1.68, -0.05, 1.74, '#31246b'),
      front(0.05, 1.68, 0.11, 1.74, '#31246b'), front(0.11, 1.68, 0.17, 1.74, '#ffffff'), front(-0.09, 1.54, 0.09, 1.59, '#8a5340')],
    right: [fringe(0.251)], left: [[[...fringe(-0.251)[0]].reverse(), HAIR]],
  });
}
const rig = (cam, bodyYaw, headYaw, pitch) => torso(cam, bodyYaw) + head(cam, headYaw, pitch);

/** Show whichever pre-drawn pose matches time t: a flipbook, since path data cannot be tweened. */
function flipbook(d, dur, keyAt, draw) {
  const keys = new Set(Array.from({ length: Math.round(dur * FPS) }, (_, i) => keyAt(i / FPS)));
  return [...keys].map((key) => d.move(draw(key), { opacity: (t) => (keyAt(t) === key ? 1 : 0) })).join('');
}
/**
 * Vanilla player rotation: the head follows the camera; the body stays put until the head is more than
 * 50 degrees off, then moves 30% of the way each tick and never falls further behind than 50.
 */
function rotation(sim, dur, speed) {
  const ticks = Math.round(dur * speed * 20), body = [];
  const wrap = (a) => ((a + 540) % 360) - 180;
  let yaw = sim.look(0)[0];
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k < ticks; k++) {
      const h = sim.look(k / 20 / speed)[0];
      if (Math.abs(wrap(h - yaw)) > 50) yaw += 0.3 * wrap(h - yaw);
      const off = wrap(h - yaw);
      if (Math.abs(off) > 50) yaw = h - Math.sign(off) * 50;
      if (pass === 2) body.push(yaw);
    }
  }
  return (t) => {
    const u = (((t * speed * 20) % ticks) + ticks) % ticks, i = Math.floor(u);
    return body[i] + wrap(body[(i + 1) % ticks] - body[i]) * (u - i);
  };
}
function playerAnimated(d, cam, sim, dur, speed) {
  const bodyYaw = rotation(sim, dur, speed);
  const snap = (v, q) => Math.round(v / q) * q;
  return flipbook(d, dur, (t) => snap(bodyYaw(t), 4), (yaw) => torso(cam, yaw * DEG))
    + flipbook(d, dur, (t) => `${snap(sim.look(t)[0], 4)},${snap(sim.look(t)[1], 5)}`, (key) => { const [y, p] = key.split(',').map(Number); return head(cam, y * DEG, p * DEG); });
}
/** A TextDisplay: centred lines on the translucent backing Minecraft draws, anchored at (0,0). */
function textDisplay(d, lines, s) {
  return lines.map((spans, i) => {
    const w = mcWidth(spans.map((x) => x[0]).join('')) * s;
    const y = (i - lines.length / 2) * 10 * s;
    return rect(-w / 2 - s * 2, y - s, w + s * 3, 10 * s, '#000000', 0, 'fill-opacity="0.45"') + d.mc(spans, 0, y, { s, anchor: 'middle' });
  }).join('');
}

// ── Join and leave in the world ─────────────────────────────────────────────
// BossBarUtils' own easing: the bar drains from 1 to 0 (RIGHT_TO_LEFT_CUBIC).
const drain = (t) => 1 - (3 * (1 - t) ** 2 * t * 0.4 + t ** 3);
export function holograms() {
  const W = 1600, H = 940, dur = 8;
  const d = doc(W, H, 'On join a bossbar appears and a hologram follows the crosshair around the player. On leave a hologram stays where they logged out.', dur);
  d.add(card(W, H));
  d.add(d.text('On join', 48, 70, { ...eyebrow, fill: C.brand }), d.text('join.hologram, join.player_bossbar', 1000, 70, { ...code, size: 22, fill: C.meta, anchor: 'end' }),
    d.text('On leave', 1024, 70, { ...eyebrow, fill: C.brand }), d.text('leave.hologram', 1552, 70, { ...code, size: 22, fill: C.meta, anchor: 'end' }));
  d.add(rect(48, 92, 952, 740, C.game, 16), rect(1024, 92, 528, 740, C.game, 16));

  // Join: the same tracking simulation, in real time.
  const sim = simulateTracking(dur, 1);
  const cam = camera({ cx: 524, cy: 540, f: 1230, yaw: 0.45, elev: 0.36, dist: 9.2, lift: EYE });
  const arrive = (t) => inOut(span(t, 0.3, 0.4)) * (1 - inOut(span(t, 7.4, 0.45)));
  d.add(view(48, 92, 952, 740, floor(cam, 3)));
  d.add(d.move(sphere(cam) + playerAnimated(d, cam, sim, dur, 1), { opacity: arrive }));
  const sparks = (project, at, mark, rise) => {
    for (let k = 0; k < 14; k++) {
      const life = (t) => span(t, at + hash(k + rise) * 0.35, 1.3);
      const ang = hash(k * 3 + 1) * TAU, rad = 0.4 + hash(k * 7 + 2) * 0.7, p = project([Math.cos(ang) * rad, 0.4 + hash(k * 11 + 3) * 1.5, Math.sin(ang) * rad]);
      d.add(d.move(mark, { pos: (t) => [p.x, p.y - outExpo(life(t)) * rise], opacity: (t) => Math.min(life(t) * 6, 1) * (1 - life(t)) }));
    }
  };
  sparks(cam, 0.45, `<path d="M-8 -3h5v-5h6v5h5v6h-5v5h-6v-5h-5z" fill="${MC.green}"/>`, 50);

  const holo = (t) => { const v = sim.at(t); return cam(onSphere(v.yaw, v.pitch, v.r)); };
  const centre = cam([0, EYE, 0]).k;
  const lines = [[['✧ NeON ✧', MC.pink]], [['WELCOME TO NEON!', MC.aqua]], [['Happy configging!', MC.pink]]];
  d.add(d.move(d.move(textDisplay(d, lines, 3), { scale: (t) => (0.7 + 0.3 * outBack(span(t, 0.7, 0.6))) * (holo(t).k / centre) }),
    { pos: (t) => [holo(t).x, holo(t).y], opacity: (t) => win(t, 0.7, 7.3, 0.3) }));

  // The bossbar, as the client draws it: title over a 182 px bar, here at 4 device px per GUI px.
  const BX = 524 - 364, BY = 176;
  const filled = (t) => 728 * drain(span(t, 0.5, 5));
  d.add(d.move(d.mc('Happy configging!', 524, BY - 44, { s: 4, anchor: 'middle' }) + rect(BX, BY, 728, 20, '#3f3f46')
    + d.shape('rect', { x: BX, y: BY, height: 20, fill: '#f4f4f5' }, { width: filled }) + rect(BX, BY + 14, 728, 6, '#000000', 0, 'fill-opacity="0.18"'),
    { opacity: (t) => win(t, 0.4, 5.4, 0.2) }));
  d.add(d.text('Bossbar: 5 s, draining. Hologram: 15 s, following the crosshair.', 524, 806, { ...note, fill: MC.gray, anchor: 'middle' }));

  // Leave: the player vanishes, the text stays at eye level.
  const cam2 = camera({ cx: 1288, cy: 530, f: 1150, yaw: 0.45, elev: 0.36, dist: 9.2, lift: EYE });
  d.add(view(1024, 92, 528, 740, floor(cam2, 2)));
  d.add(d.move(rig(cam2, 10 * DEG, 40 * DEG, 0), { opacity: (t) => 1 - inOut(span(t, 2.0, 0.6)) * (1 - inOut(span(t, 7.3, 0.6))) }));
  for (let k = 0; k < 16; k++) {
    const life = (t) => span(t, 2.1 + hash(k + 31) * 0.35, 2.4);
    const ang = hash(k * 3 + 1) * TAU, rad = 0.2 + hash(k * 7 + 2) * 0.5, p = cam2([Math.cos(ang) * rad, 0.4 + hash(k * 11 + 3) * 1.3, Math.sin(ang) * rad]);
    d.add(d.move(rect(-10, -10, 20, 20, '#d4d4d8') + rect(-2, -18, 14, 14, '#a1a1aa'), {
      pos: (t) => [p.x + Math.sin(life(t) * 5 + k) * 14, p.y - life(t) * 160], opacity: (t) => Math.min(life(t) * 6, 1) * (1 - life(t)) ** 1.4,
    }));
  }
  const anchor = cam2([0, 1.75, 0]);
  const left = [[['[', MC.dgray], ['-', MC.red], ['] ', MC.dgray], ['Alex', MC.pink]], [['Leave holograms can', MC.aqua]], [['be multiline!', MC.aqua]]];
  d.add(d.move(d.move(textDisplay(d, left, 3), { scale: (t) => 0.7 + 0.3 * outBack(span(t, 2.3, 0.6)) }), { pos: () => [1288, anchor.y], opacity: (t) => win(t, 2.3, 7.0, 0.35) }));
  d.add(d.text('5 s, where they logged out.', 1288, 806, { ...note, fill: MC.gray, anchor: 'middle' }));
  caption(d, 'JOIN AND LEAVE', 896);
  return { name: 'holograms', d, duration: dur, start: 3 };
}

// ── Tracking: HologramManager's loop, run for real ──────────────────────────
const RAD = Math.PI / 180;
const SPEED = 0.4; // the close-up is slowed so the chase is visible
const DIST = 2.15, THROB = 0.15, BASE_LERP = 0.6, PITCH_UP = 40, PITCH_DOWN = 25;
const onSphere = (yaw, pitch, r = DIST) => [Math.sin(yaw) * Math.cos(pitch) * r, EYE + Math.sin(pitch) * r, Math.cos(yaw) * Math.cos(pitch) * r];
/** Wireframe of the reachable band of the tracking sphere, far half dimmed. */
function sphere(cam) {
  const ring = (pts) => pts.slice(1).map((b, i) => {
    const front = cam(pts[i]).z > cam([0, EYE, 0]).z;
    return line3(cam, [pts[i], b], '#a78bfa', front ? 2.5 : 1.5, `stroke-opacity="${front ? 0.65 : 0.22}"`);
  }).join('');
  const circle = (pitch) => ring(Array.from({ length: 73 }, (_, i) => onSphere((i / 72) * TAU, pitch)));
  let s = '';
  for (let m = 0; m < 6; m++) s += ring(Array.from({ length: 41 }, (_, i) => onSphere((m / 6) * TAU, (-PITCH_DOWN + (i / 40) * (PITCH_DOWN + PITCH_UP)) * RAD)));
  return s + circle(-PITCH_DOWN * RAD) + circle(0) + circle(PITCH_UP * RAD);
}
function simulateTracking(dur, speed) {
  // Look keyframes [yaw°, pitch° (positive = up)], one flick every 2 s of animation time.
  // The third look is a small turn back: only the head moves.
  const looks = [[-60, 8], [75, 55], [38, -10], [-95, -45]];
  const look = (t) => {
    const i = Math.floor(t / 2) % 4, a = looks[(i + 3) % 4], b = looks[i];
    const k = inOut(span(t % 2, 0, 0.45));
    const dyaw = ((b[0] - a[0] + 540) % 360) - 180;
    return [a[0] + dyaw * k, a[1] + (b[1] - a[1]) * k];
  };
  const ticks = Math.round(dur * speed * 20); // a multiple of 32, the throb period, so the loop closes
  const states = [];
  let yaw = -55 * RAD, pitch = 0, r = DIST;
  for (let pass = 0; pass < 4; pass++) {
    for (let tick = 0; tick < ticks; tick++) {
      const [ly, lp] = look(tick / 20 / speed);
      const tYaw = ly * RAD, tPitch = clamp(lp, -PITCH_DOWN, PITCH_UP) * RAD;
      const tR = DIST + Math.sin((tick * 1.25 * Math.PI) / 20) * THROB;
      const dYaw = Math.atan2(Math.sin(tYaw - yaw), Math.cos(tYaw - yaw)), dPitch = tPitch - pitch;
      const lerp = BASE_LERP / (1 + Math.hypot(dYaw, dPitch) * 0.5);
      yaw += lerp * dYaw; pitch += lerp * dPitch; r += lerp * (tR - r);
      if (pass === 3) states.push({ yaw, pitch, r, tYaw, tPitch });
    }
  }
  const at = (t) => {
    const u = (((t * speed * 20) % ticks) + ticks) % ticks, i = Math.floor(u), k = u - i;
    const a = states[i], b = states[(i + 1) % ticks];
    const ang = (x, y) => x + Math.atan2(Math.sin(y - x), Math.cos(y - x)) * k;
    return { yaw: ang(a.yaw, b.yaw), pitch: a.pitch + (b.pitch - a.pitch) * k, r: a.r + (b.r - a.r) * k, tYaw: ang(a.tYaw, b.tYaw), tPitch: a.tPitch + (b.tPitch - a.tPitch) * k };
  };
  return { at, look };
}

export function orbit() {
  const W = 1600, H = 1000, dur = 8;
  const d = doc(W, H, 'The tracking hologram orbits a sphere around the player eye. The head turns first and the body follows past 50 degrees. Pitch is locked between 40 degrees up and 25 degrees down.', dur);
  d.add(card(W, H));
  const sim = simulateTracking(dur, SPEED);
  const cam = camera({ cx: 588, cy: 500, f: 1500, yaw: 0.45, elev: 0.38, dist: 9.5, lift: EYE });
  d.add(d.text('The tracking sphere', 48, 70, { ...eyebrow, fill: C.brand }), d.text('Shown at 0.4× speed', 1072, 70, { ...note, fill: C.meta, anchor: 'end' }));
  d.add(rect(48, 92, 1024, 800, C.game, 16), view(48, 92, 1024, 800, floor(cam, 3)));
  d.add(sphere(cam), playerAnimated(d, cam, sim, dur, SPEED));

  const eye = cam([0, EYE, 0]);
  const target = (t) => { const s = sim.at(t); return cam(onSphere(s.tYaw, s.tPitch)); };
  const holo = (t) => { const s = sim.at(t); return cam(onSphere(s.yaw, s.pitch, s.r)); };
  // Crosshair ray (dashed) to the target, and the radius line to the hologram.
  d.add(d.shape('line', { x1: eye.x, y1: eye.y, stroke: MC.yellow, 'stroke-width': 3, 'stroke-dasharray': '8 8' }, { x2: (t) => target(t).x, y2: (t) => target(t).y }));
  d.add(d.shape('line', { x1: eye.x, y1: eye.y, stroke: '#a78bfa', 'stroke-width': 3 }, { x2: (t) => holo(t).x, y2: (t) => holo(t).y }));
  d.add(d.move(`<circle r="13" fill="none" stroke="${MC.yellow}" stroke-width="4"/><path d="M-24 0h14M10 0h14M0 -24v14M0 10v14" stroke="${MC.yellow}" stroke-width="4"/>`, { pos: (t) => [target(t).x, target(t).y] }));
  // Arc trail: where the hologram has just been.
  for (let k = 8; k >= 1; k--) {
    d.add(d.move(`<circle r="${(9 - k * 0.7).toFixed(1)}" fill="#a78bfa"/>`, { pos: (t) => { const p = holo(t - k * 0.06); return [p.x, p.y]; }, opacity: () => 0.75 * (1 - k / 9) }));
  }
  d.add(d.move(d.move(textDisplay(d, [[['✧ NeON ✧', MC.pink]], [['Welcome, Alex', MC.aqua]]], 4), { scale: (t) => holo(t).k / cam([0, EYE, 0]).k }),
    { pos: (t) => [holo(t).x, holo(t).y] }));
  d.add(rect(80, 846, 16, 16, MC.yellow), d.text('Crosshair target', 108, 863, { ...note, fill: MC.gray }),
    rect(380, 846, 16, 16, '#a78bfa'), d.text('Hologram, easing along the arc', 408, 863, { ...note, fill: MC.gray }));

  // Side readouts: yaw from above, pitch from the side, radius over time.
  const panel = (y, h, title) => d.add(rect(1096, y, 456, h, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`), d.text(title, 1120, y + 42, { ...eyebrow, size: 26, fill: C.ink }));
  const needle = (cx, cy, len, angle, stroke, width, dash = '') => d.add(d.shape('line', { x1: cx, y1: cy, stroke, 'stroke-width': width, 'stroke-linecap': 'round', ...(dash && { 'stroke-dasharray': dash }) },
    { x2: (t) => cx + len * Math.cos(angle(t)), y2: (t) => cy + len * Math.sin(angle(t)) }));
  panel(92, 270, 'Yaw, seen from above');
  const bodyYaw = rotation(sim, dur, SPEED);
  d.add(`<circle cx="1324" cy="245" r="92" fill="none" stroke="${C.border}" stroke-width="3"/>`, rect(1310, 231, 28, 28, C.ink, 4));
  needle(1324, 245, 58, (t) => Math.PI / 2 - bodyYaw(t) * RAD, C.muted, 16);
  needle(1324, 245, 92, (t) => Math.PI / 2 - sim.at(t).tYaw, '#ca8a04', 3, '8 8');
  needle(1324, 245, 92, (t) => Math.PI / 2 - sim.at(t).yaw, C.brand, 7);
  d.add(d.text('Body follows past 50°', 1324, 350, { ...note, size: 23, fill: C.meta, anchor: 'middle' }));

  panel(378, 290, 'Pitch lock, seen from the side');
  const px = 1200, py = 540, PR = 190;
  const arc = (a) => `${px + PR * Math.cos(a * RAD)} ${py - PR * Math.sin(a * RAD) * 0.62}`;
  d.add(`<path d="M${px} ${py}L${arc(PITCH_UP)}Q${px + PR * 1.1} ${py - 30} ${arc(-PITCH_DOWN)}Z" fill="${C.brand}" fill-opacity="0.09"/>`,
    `<path d="M${px} ${py}L${arc(PITCH_UP)}M${px} ${py}L${arc(-PITCH_DOWN)}" stroke="${C.brand}" stroke-width="3" stroke-dasharray="6 6"/>`, rect(px - 16, py - 16, 32, 32, C.ink, 4),
    d.text(`${PITCH_UP}° up`, 1532, py - 70, { ...note, wght: 600, fill: C.brand, anchor: 'end' }), d.text(`${PITCH_DOWN}° down`, 1532, py + 66, { ...note, wght: 600, fill: C.brand, anchor: 'end' }));
  const tip = (a) => ({ x: (t) => px + PR * Math.cos(a(t)), y: (t) => py - PR * Math.sin(a(t)) * 0.62 });
  const lookTip = tip((t) => sim.look(t)[1] * RAD), holoTip = tip((t) => sim.at(t).pitch);
  d.add(d.shape('line', { x1: px, y1: py, stroke: '#ca8a04', 'stroke-width': 3, 'stroke-dasharray': '8 8' }, { x2: lookTip.x, y2: lookTip.y }));
  d.add(d.shape('line', { x1: px, y1: py, stroke: C.brand, 'stroke-width': 7, 'stroke-linecap': 'round' }, { x2: holoTip.x, y2: holoTip.y }));
  d.add(d.text('Look further and the text stays put.', 1324, 648, { ...note, size: 25, fill: C.body, anchor: 'middle' }));

  panel(684, 208, 'Radius: 2.15 blocks, throbbing');
  const gx = (r) => 1130 + ((r - (DIST - THROB)) / (2 * THROB)) * 388;
  d.add(rect(1130, 790, 388, 12, C.border, 6), rect(gx(DIST) - 2, 774, 4, 44, C.muted),
    d.text('2.00', 1130, 856, { ...note, size: 24, fill: C.meta }), d.text('2.15', gx(DIST), 856, { ...note, size: 24, fill: C.meta, anchor: 'middle' }),
    d.text('2.30', 1518, 856, { ...note, size: 24, fill: C.meta, anchor: 'end' }));
  d.add(d.move(`<circle r="18" fill="${C.brand}"/>`, { pos: (t) => [gx(sim.at(t).r), 796] }));
  caption(d, 'HOLOGRAMS THAT ORBIT THE PLAYER', 958);
  return { name: 'orbit', d, duration: dur, start: 1.2 };
}

// ── MiniMessage: what you write, and what the player can do with it ─────────
const hex2 = (v) => Math.round(v).toString(16).padStart(2, '0');
/** MiniMessage <gradient>: the client colours each character, so this is flat colour per glyph. */
function graded(text, stops) {
  const rgb = stops.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const chars = [...text];
  return chars.map((ch, i) => {
    const u = (i / Math.max(1, chars.length - 1)) * (rgb.length - 1), k = Math.min(Math.floor(u), rgb.length - 2);
    return [ch, '#' + rgb[k].map((v, c) => hex2(v + (rgb[k + 1][c] - v) * (u - k))).join('')];
  });
}
const rainbow = (text) => graded(text, ['#ff5555', '#ffff55', '#55ff55', '#55ffff', '#5555ff', '#ff55ff']);
const flat = (spans) => spans.map((x) => x[0]).join('');
/** Source text with tags, legacy codes and placeholders picked out. */
const syntax = (src) => src.split(/(<[^<>']*(?:'[^']*')?[^<>]*>|%[a-z_]+%|&[0-9a-fk-or])/).filter(Boolean)
  .map((part) => [part, part.startsWith('<') ? C.brand : /^[%&]/.test(part) ? '#15803d' : C.ink]);

export function minimessage() {
  const W = 1600, H = 1300, STEP = 2.8, dur = 15;
  const d = doc(W, H, 'MiniMessage in NeON: hover text, click to suggest or run a command, copy to clipboard and open a link, plus per character colour blends, rainbow, hex, legacy codes and styles.', dur);
  d.add(card(W, H));
  d.add(d.text('Rich chat, written straight into your config', 48, 71, { ...eyebrow, fill: C.brand }), d.text('MiniMessage  +  & codes  +  PlaceholderAPI', 1552, 71, { ...note, fill: C.meta, anchor: 'end' }));
  const X = 80, S = 4, TOP = 248, GAP = 56;
  d.add(rect(48, 92, 1504, 560, C.game, 16), view(48, 92, 1504, 548, world(48, 92, 1504, 560)));
  const at = (i) => 0.5 + i * STEP;
  const phase = (i, from, to, fade = 0.15) => (t) => win(t, at(i) + from, at(i) + to, fade);

  const rows = [
    { lead: [['[', MC.dgray], ['+', MC.green], ['] ', MC.dgray]], hot: [['Alex joined', MC.gray]], label: 'hover:show_text', tip: [[['» Ping: ', MC.aqua], ['23ms', MC.pink]], [['» First joined: ', MC.aqua], ['4 May 2026', MC.pink]]],
      src: ["<hover:show_text:'<aqua>Ping: <light_purple>%player_ping%ms'>", '<dark_gray>[&a+&8] <gray>%player% joined</hover>'] },
    { lead: graded('• Commands: ', ['#ff00ff', '#c060ff']), hot: graded('/neon help', ['#a080ff', '#00ffff']), underline: true, label: 'click:suggest_command', tip: [[['View all commands', MC.aqua]]],
      src: ["<click:suggest_command:/neon help><hover:show_text:'<aqua>View all commands'>", '<gradient:#FF00FF:#00FFFF>• Commands: <u>/neon help</u></gradient></hover></click>'] },
    { lead: [['• Teleport: ', MC.gray]], hot: [['[Go to spawn]', MC.green]], label: 'click:run_command', tip: [[['Runs /spawn', MC.gray]]],
      src: ["<click:run_command:/spawn><hover:show_text:'<gray>Runs /spawn'>", '<gray>• Teleport: <green>[Go to spawn]</green></hover></click>'] },
    { lead: [['Server IP: ', MC.aqua]], hot: [['play.example.net', MC.yellow]], label: 'click:copy_to_clipboard', tip: [[['Click to copy to clipboard!', MC.gray]]],
      src: ["<click:copy_to_clipboard:play.example.net><hover:show_text:'<gray>Click to copy to clipboard!'>", '<aqua>Server IP: <yellow>play.example.net</yellow></hover></click>'] },
    { lead: rainbow('• MiniMessage Guide: '), hot: [['Click Here', MC.aqua]], underline: true, label: 'click:open_url', tip: [[['Learn about MiniMessage formatting!', MC.white]]],
      src: ['<click:open_url:https://docs.advntr.dev/minimessage>', '<rainbow>• MiniMessage Guide:</rainbow> <aqua><u>Click Here</u></aqua></click>'] },
  ];
  const targets = rows.map((r, i) => {
    const lead = mcWidth(flat(r.lead)) * S, hot = mcWidth(flat(r.hot)) * S;
    return { x: X + lead, w: hot, y: TOP + i * GAP };
  });
  rows.forEach((r, i) => {
    const t_ = targets[i];
    d.add(d.move(rect(t_.x - 8, t_.y - 8, t_.w + 12, 48, '#ffffff', 6, 'fill-opacity="0.12"'), { opacity: phase(i, 0.6, 2.6) }));
    d.add(d.mc([...r.lead, ...r.hot], X, t_.y, { s: S }));
    if (r.underline) d.add(rect(t_.x, t_.y + 34, t_.w - S, S, r.hot.at(-1)[1]));
  });

  // The chat box is open, which is when Minecraft lets you hover and click.
  d.add(rect(64, 590, 1472, 46, '#09090b', 0, 'fill-opacity="0.8"'));
  d.add(d.move(d.mc('/neon help', X, 598, { s: 4 }) + rect(X + mcWidth('/neon help') * 4, 626, 20, 4, MC.white), { opacity: phase(1, 1.5, 2.65, 0.05) }));
  d.add(d.move(d.mc([['Teleporting to spawn...', MC.gold]], X, TOP + 5 * GAP, { s: 4 }), { opacity: phase(2, 1.6, 2.65) }));

  // Effects that happen off the chat line.
  const chip = (i, title, detail) => d.add(d.move(rect(1076, 560 - 90, 436, 100, '#fafafa', 12) + d.text(title, 1100, 508, { ...eyebrow, size: 26 }) + d.text(detail, 1100, 546, { ...code, size: 22, fill: C.meta }),
    { pos: (t) => [0, 18 * (1 - outExpo(span(t, at(i) + 1.5, 0.45)))], opacity: phase(i, 1.5, 2.65) }));
  chip(1, 'Typed, not sent', 'the player presses Enter');
  chip(2, 'Sent for them', '/spawn');
  chip(3, 'Copied', 'play.example.net');

  // open_url always asks first, as the client does.
  const url = 'https://docs.advntr.dev/minimessage';
  let dialog = rect(48, 92, 1504, 560, '#09090b', 16, 'fill-opacity="0.95"')
    + d.mc('Are you sure you want to open the following website?', 800, 250, { s: 4, anchor: 'middle' })
    + d.mc(url, 800, 310, { s: 4, anchor: 'middle', fill: MC.gray });
  [['Yes', 376], ['Copy to Clipboard', 660], ['No', 944]].forEach(([v, x]) => { dialog += rect(x, 400, 280, 68, '#52525b', 0, 'stroke="#a1a1aa" stroke-width="3"') + d.mc(v, x + 140, 420, { s: 3, anchor: 'middle' }); });
  d.add(d.move(dialog, { opacity: phase(4, 1.55, 2.65) }));

  // Tooltips, then the cursor on top of everything.
  rows.forEach((r, i) => {
    const w = Math.max(...r.tip.map((l) => mcWidth(flat(l)))) * 3 + 36, h = r.tip.length * 34 + 22;
    const x = targets[i].x + Math.min(targets[i].w, 160), y = targets[i].y - h - 14;
    d.add(d.move(rect(x, y, w, h, '#100318', 6, 'stroke="#3b0f70" stroke-width="4"') + r.tip.map((l, k) => d.mc(l, x + 18, y + 16 + k * 34, { s: 3 })).join(''), { opacity: phase(i, 0.65, 1.55, 0.12) }));
  });
  const rest = [1180, 200];
  const points = targets.map((t_) => [t_.x + Math.min(t_.w * 0.6, 150), t_.y + 16]);
  const cursorAt = (t) => {
    const i = Math.floor((t - 0.5) / STEP);
    if (t < 0.5) return rest;
    const from = i <= 0 ? rest : points[Math.min(i, 5) - 1], to = i >= 5 ? rest : points[i];
    const k = inOut(span(t, at(i), 0.6));
    return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
  };
  points.forEach(([x, y], i) => d.add(d.move(`<circle cx="${x}" cy="${y}" r="26" fill="none" stroke="#ffffff" stroke-width="4"/>`, { opacity: (t) => (t > at(i) + 1.4 && t < at(i) + 1.75 ? 1 - span(t, at(i) + 1.45, 0.3) : 0) })));
  d.add(d.move('<path d="M0 0v34l9-8 6 14 8-4-6-13h12z" fill="#ffffff" stroke="#09090b" stroke-width="3" stroke-linejoin="round"/>', { pos: cursorAt, opacity: (t) => 1 - phase(4, 1.55, 2.65)(t) }));

  // What you write, for whichever line is being used.
  d.add(rect(48, 668, 1504, 140, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`));
  rows.forEach((r, i) => {
    const on = (t) => (i === 0 && (t < at(1) || t >= at(5) - 0.2) ? 1 : i > 0 && t >= at(i) && t < (i === 4 ? at(5) - 0.2 : at(i + 1)) ? 1 : 0);
    d.add(d.move(d.text(r.label, 1520, 711, { ...code, size: 22, fill: C.brand, anchor: 'end' })
      + r.src.map((line, k) => d.text(syntax(line), 80, 736 + k * 44, { ...code, size: 24 })).join(''), { opacity: on }));
  });
  d.add(d.text('What you write', 80, 696, { ...note, size: 22, wght: 600, fill: C.meta }));

  // Formatting that works on every surface.
  const tiles = [
    { src: '<gradient:#FF00FF:#00FFFF>', spans: graded('Colour blends', ['#ff00ff', '#00ffff']) },
    { src: '<rainbow>', spans: rainbow('Every colour') },
    { src: '<#5A00FF>  or  &#5A00FF', spans: [['Any ', '#8b45ff'], ['hex ', '#00ffff'], ['colour', '#f63cb1']] },
    { src: '&a&lLegacy &ecodes', spans: [['Legacy ', MC.green], ['codes', MC.yellow]], bold: true },
    { src: '<i>  <u>  <st>', spans: [['Italic, under, struck', MC.white]], deco: true },
    { src: '<obf>', spans: null },
  ];
  tiles.forEach((tile, i) => {
    const x = 48 + (i % 3) * 504, y = 828 + Math.floor(i / 3) * 144, mid = x + 248;
    d.add(rect(x, y, 496, 132, C.game, 14));
    d.add(d.text(tile.src, mid, y + 108, { ...code, size: 22, fill: MC.gray, anchor: 'middle' }));
    if (tile.deco) {
      const words = [['Italic', { italic: true }], ['Under', { line: 34 }], ['Struck', { line: 14 }]];
      let px = mid - (words.reduce((a, [v]) => a + mcWidth(v) * 4, 0) + 56) / 2;
      for (const [v, o] of words) {
        d.add(d.mc(v, px, y + 34, { s: 4, italic: o.italic }));
        if (o.line) d.add(rect(px, y + 34 + o.line, mcWidth(v) * 4 - 4, 4, MC.white));
        px += mcWidth(v) * 4 + 28;
      }
    } else if (tile.spans) {
      d.add(d.mc(tile.spans, mid, y + 34, { s: 4, anchor: 'middle', bold: tile.bold }));
    } else {
      // Obfuscated text really does churn in game.
      const pool = 'abcdeghjmnopqrsuvwxyz023456789';
      d.add(flipbook(d, dur, (t) => Math.floor(t * 10) % 12, (key) => d.mc(Array.from({ length: 12 }, (_, k) => pool[Math.floor(hash(key * 31 + k) * pool.length)]).join(''), mid, y + 34, { s: 4, anchor: 'middle', fill: MC.pink })));
    }
  });

  caption(d, 'RICH, CLICKABLE MESSAGES', 1172);
  d.add(d.text('Hover and click work in chat messages and the MOTD.', W / 2, 1222, { ...note, size: 28, fill: C.meta, anchor: 'middle' }),
    d.text('Colours and styles also work in titles, action bars, boss bars and holograms.', W / 2, 1260, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  return { name: 'minimessage', d, duration: dur, start: 1.7 };
}

// ── Shared HUD pieces for the screen mock-ups ───────────────────────────────
/** A dithered world behind the HUD: two ridges and a thin sky, all flat cells. */
function world(x, y, w, h) {
  const ridge = (px, base, amp, f) => y + h * base + Math.sin((px - x) / f) * amp + Math.sin((px - x) / (f * 0.37)) * amp * 0.4;
  return dither(x, y, w, h * 0.5, 8, (_, py) => 0.09 * (1 - (py - y) / (h * 0.5)), '#3f3f46', 4)
    + dither(x, y, w, h, 8, (px, py) => clamp((py - ridge(px, 0.6, 22, 90)) / 90) * 0.5, '#2e2e37')
    + dither(x, y, w, h, 8, (px, py) => (py > ridge(px, 0.8, 16, 60) ? 0.55 : 0), '#3b3b45');
}
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
const sprite = (rows, x, y, s, fill) => `<path d="${rows.map((row, j) => [...row].map((c, i) => (c === '#' ? square(x + i * s, y + j * s, s) : '')).join('')).join('')}" fill="${fill}"/>`;
function hotbar(cx, y, s, full = false) {
  const x = cx - 91 * s;
  let out = rect(x, y, 182 * s, 22 * s, '#09090b', 0, 'fill-opacity="0.75"');
  for (let i = 0; i < 9; i++) out += rect(x + (1 + i * 20) * s, y + s, 20 * s, 20 * s, 'none', 0, `stroke="#52525b" stroke-width="${s}"`);
  out += rect(x - s / 2, y - s / 2, 23 * s, 23 * s, 'none', 0, `stroke="#e4e4e7" stroke-width="${1.5 * s}"`);
  if (full) {
    for (let i = 0; i < 10; i++) out += sprite(HEART, x + i * 8 * s, y - 17 * s, s, '#ff3b3b') + rect(x + 182 * s - (i + 1) * 8 * s, y - 16 * s, 6 * s, 5 * s, '#a16207', s);
    out += rect(x, y - 8 * s, 182 * s, 4 * s, '#27272a') + rect(x, y - 8 * s, 64 * s, 4 * s, '#80ff20');
  }
  return out;
}
const crosshair = (x, y) => rect(x - 14, y - 2, 28, 4, '#d4d4d8') + rect(x - 2, y - 14, 4, 28, '#d4d4d8');

// ── Titles and subtitles ────────────────────────────────────────────────────
const NEON_TITLE = [['✧ ', '#ff00ff'], ['N', '#00ffff'], ['e', '#ad00ff'], ['O', '#5a00ff'], ['N', '#0078ff'], [' ✧', '#ff00ff']];
/** Title.Times(1 s fade in, `stay`, 1 s fade out), as onPlayerJoin builds it. */
const titleAlpha = (t, at, stay) => (t < at || t > at + stay + 2 ? 0 : Math.min(1, t - at, at + stay + 2 - t));
export function titles() {
  const W = 1600, H = 900, dur = 10;
  const d = doc(W, H, 'Titles and subtitles: the joining player and everyone else can each get their own title, with a one second fade in and out and a configurable hold.', dur);
  d.add(card(W, H));
  const SW = 744, SH = 500;
  const screens = [{ x: 48, who: 'Alex, who just joined', key: 'join.player_title' }, { x: 808, who: 'Sam, already online', key: 'join / leave.global_title' }];
  for (const sc of screens) {
    d.add(d.text(sc.who, sc.x, 71, { ...eyebrow, fill: C.brand }), d.text(sc.key, sc.x + SW, 71, { ...code, size: 22, fill: C.meta, anchor: 'end' }));
    d.add(rect(sc.x, 92, SW, SH, C.game, 16), view(sc.x, 92, SW, SH - 12, world(sc.x, 92, SW, SH)));
    d.add(crosshair(sc.x + SW / 2, 342), hotbar(sc.x + SW / 2, 500, 3));
  }
  const show = (sc, title, sub, at, stay, opts = {}) => {
    const mid = sc.x + SW / 2, a = (t) => titleAlpha(t, at, stay);
    d.add(d.move(d.mc(title, mid, 220, { s: opts.s ?? 8, anchor: 'middle', bold: opts.bold }), { opacity: a }),
      d.move(d.mc(sub, mid, 382, { s: 4, anchor: 'middle', italic: opts.italic }), { opacity: a }));
  };
  show(screens[0], NEON_TITLE, [['dev.xhue.NeON', MC.gray]], 0.4, 3, { italic: true });
  show(screens[1], [['Alex ', MC.aqua], ['joined', MC.white]], [['Say hi, ', MC.gray], ['Sam', MC.pink], ['!', MC.gray]], 0.4, 3);
  show(screens[1], [['PLAYER LEFT', MC.red]], [['Alex', MC.gray]], 5.7, 2, { bold: true, s: 7 });
  // Alex's own screen goes away with them.
  d.add(d.move(rect(48, 92, SW, SH, '#09090b', 16, 'fill-opacity="0.92"') + d.text('Alex disconnected', 48 + SW / 2, 350, { ...note, fill: MC.gray, anchor: 'middle' }),
    { opacity: (t) => win(t, 5.5, 9.6, 0.35) }));

  // Timelines: the three phases, drawn to scale at 70 px per second.
  const timeline = (sc, at, stay, label, visible) => {
    const PX = 76, total = stay + 2, x0 = sc.x + (SW - total * PX) / 2;
    const seg = (from, len, color, text) => rect(x0 + from * PX + 2, 618, len * PX - 4, 40, color, 8)
      + d.text(text, x0 + (from + len / 2) * PX, 645, { ...note, size: 22, wght: 600, fill: color === C.brand ? '#ffffff' : C.body, anchor: 'middle' });
    const body = seg(0, 1, C.panel, '1 s in') + seg(1, stay, C.brand, `time: ${stay}`) + seg(1 + stay, 1, C.panel, '1 s out')
      + d.move(rect(x0 - 3, 662, 6, 12, C.ink, 3), { pos: (t) => [clamp(t - at, 0, total) * PX, 0] })
      + d.text(label, sc.x + SW / 2, 704, { ...code, size: 22, fill: C.meta, anchor: 'middle' });
    d.add(d.move(body, { opacity: visible }));
  };
  timeline(screens[0], 0.4, 3, 'subtitle: "<gray><italic>dev.xhue.NeON"', (t) => 1);
  timeline(screens[1], 0.4, 3, 'title: "<aqua>%joined_player% <white>joined"', (t) => 1 - win(t, 5.45, 9.7, 0.2));
  timeline(screens[1], 5.7, 2, 'title: "<red><bold>PLAYER LEFT"', (t) => win(t, 5.45, 9.7, 0.2));

  caption(d, 'TITLES AND SUBTITLES', 804);
  d.add(d.text('Separate titles for the player, for everyone else and for leaving, each with its own placeholders.', W / 2, 852, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  return { name: 'titles', d, duration: dur, start: 2.5 };
}

// ── Action bars ─────────────────────────────────────────────────────────────
export function actionbars() {
  const W = 1600, H = 800, dur = 12;
  const d = doc(W, H, 'Action bar messages above the hotbar for the joining player, for everyone else, and when someone leaves.', dur);
  d.add(card(W, H));
  const events = [
    { key: 'join.player_actionbar', who: 'Alex', to: 'The joining player', line: '"<aqua>Happy configging!"', spans: [['Happy configging!', MC.aqua]] },
    { key: 'join.global_actionbar', who: 'Sam', to: 'Everyone else', line: '"%joined_player% joined"', spans: [['Alex ', MC.pink], ['joined. Say hi!', MC.white]] },
    { key: 'leave.global_actionbar', who: 'Sam', to: 'Everyone still online', line: '"<red>%left_player% left!"', spans: [['Alex left!', MC.red]] },
  ];
  const at = (i) => 0.2 + i * 4;
  // time: 2 → sent at 0 s and 1 s; the client keeps the last one for 3 s and fades it out.
  const shown = (i) => (t) => Math.min(span(t, at(i), 0.05), 1 - span(t, at(i) + 3.4, 0.5));
  const active = (i) => (t) => win(t, at(i) - 0.15, at(i) + 3.7, 0.2);
  d.add(d.text('Above the hotbar', 48, 71, { ...eyebrow, fill: C.brand }), d.text('time: 2', 1000, 71, { ...code, size: 22, fill: C.meta, anchor: 'end' }));
  d.add(rect(48, 92, 952, 520, C.game, 16), view(48, 92, 952, 508, world(48, 92, 952, 520)), crosshair(524, 280), hotbar(524, 508, 4, true));
  events.forEach((e, i) => {
    d.add(d.move(d.text(`${e.who}'s screen`, 80, 140, { ...note, wght: 600, fill: MC.white }), { opacity: active(i) }));
    d.add(d.move(d.mc(e.spans, 524, 384, { s: 4, anchor: 'middle' }), { pos: (t) => [0, 14 * (1 - outExpo(span(t, at(i), 0.5)))], opacity: shown(i) }));
    const y = 92 + i * 176;
    d.add(rect(1024, y, 528, 160, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`));
    d.add(d.move(rect(1024, y, 528, 160, 'none', 16, `stroke="${C.brand}" stroke-width="4"`), { opacity: active(i) }));
    d.add(d.text(e.to, 1056, y + 48, { ...eyebrow, size: 26 }), d.text(e.key, 1056, y + 88, { ...code, size: 22, fill: C.brand }), d.text(e.line, 1056, y + 126, { ...code, size: 22, fill: C.meta }));
    // Each send, as a tick on the card.
    [0, 1].forEach((k) => d.add(d.move(rect(1448 + k * 40, y + 30, 24, 24, C.brand, 6), { opacity: (t) => 0.15 + 0.85 * active(i)(t) * span(t, at(i) + k, 0.08) })));
  });
  caption(d, 'ACTION BARS', 694);
  d.add(d.text('NeON re-sends the message every second for as long as you set.', W / 2, 744, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  return { name: 'actionbars', d, duration: dur, start: 2 };
}

// ── Join and leave particles ────────────────────────────────────────────────
// Original pixel sprites standing in for the game's particle textures.
const PARTICLES = [
  { type: 'happy_villager', color: MC.green, rows: ['..#..', '..#..', '##.##', '..#..', '..#..'] },
  { type: 'heart', color: '#ff4d6d', rows: ['.#.#.', '#####', '#####', '.###.', '..#..'] },
  { type: 'flame', color: '#ffaa00', rows: ['..#..', '.##..', '.###.', '##.##', '.###.'] },
  { type: 'note', color: MC.aqua, rows: ['..##.', '..#.#', '..#..', '###..', '###..'] },
];
const gauss = (k) => Math.sqrt(-2 * Math.log(hash(k) * 0.999 + 0.001)) * Math.cos(TAU * hash(k + 97.3));
export function particles() {
  const W = 1600, H = 940, dur = 8;
  const d = doc(W, H, 'Join particles appear one block in front of the joining player eyes and only that player sees them. Leave particles are visible to everyone where the player logged out.', dur);
  d.add(card(W, H));
  d.add(d.text('On join', 48, 71, { ...eyebrow, fill: C.brand }), d.text('join.particle', 1000, 71, { ...code, size: 22, fill: C.meta, anchor: 'end' }),
    d.text('On leave', 1024, 71, { ...eyebrow, fill: C.brand }), d.text('leave.particle', 1552, 71, { ...code, size: 22, fill: C.meta, anchor: 'end' }));
  d.add(rect(48, 92, 952, 640, C.game, 16), rect(1024, 92, 528, 640, C.game, 16));

  const looks = [[-35, 0], [50, 14], [5, -12], [-75, 8]];
  const sim = { look: (t) => {
    const i = Math.floor(t / 2) % 4, a = looks[(i + 3) % 4], b = looks[i], k = inOut(span(t % 2, 0, 0.5));
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  } };
  const cam = camera({ cx: 524, cy: 396, f: 1800, yaw: 0.55, elev: 0.3, dist: 9, lift: 1.25 });
  d.add(view(48, 92, 952, 640, floor(cam, 3)), playerAnimated(d, cam, sim, dur, 1));
  PARTICLES.forEach((kind, n) => {
    const [yaw, pitch] = looks[n].map((v) => v * DEG), born = n * 2 + 0.55;
    const eye = [0, EYE, 0], at = [Math.sin(yaw) * Math.cos(pitch), EYE + Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    d.add(d.move(line3(cam, [eye, at], kind.color, 3, 'stroke-dasharray="8 8"'), { opacity: (t) => win(t, born - 0.2, born + 1.1, 0.15) }));
    for (let k = 0; k < 10; k++) { // amount: 10
      const seed = n * 40 + k * 3;
      const off = [gauss(seed + 1) * 0.3, gauss(seed + 2) * 0.26, gauss(seed + 3) * 0.3];
      const p = cam([at[0] + off[0], at[1] + off[1], at[2] + off[2]]);
      const life = (t) => span(t, born + hash(seed) * 0.12, 1.25);
      d.add(d.move(sprite(kind.rows, -15, -15, 6, kind.color), {
        pos: (t) => [p.x + off[0] * outExpo(life(t)) * 60, p.y - outExpo(life(t)) * (30 + hash(seed + 5) * 40)],
        opacity: (t) => Math.min(life(t) * 12, 1) * (1 - inOut(span(life(t), 0.6, 0.4))),
      }));
    }
    d.add(d.move(d.text(`type: ${kind.type}`, 80, 140, { ...code, size: 26, fill: kind.color }), { opacity: (t) => win(t, n * 2 + 0.3, n * 2 + 2.05, 0.2) }));
  });
  d.add(d.text('amount: 10   radius: 1.25', 968, 140, { ...code, size: 24, fill: MC.gray, anchor: 'end' }));
  d.add(d.text('One block ahead of their eyes. Only the joining player sees them.', 524, 706, { ...note, fill: MC.gray, anchor: 'middle' }));

  // Leave: broadcast to the world, so every player sees it.
  const cam2 = camera({ cx: 1288, cy: 440, f: 1500, yaw: 0.45, elev: 0.3, dist: 9, lift: 1.25 });
  d.add(view(1024, 92, 528, 640, floor(cam2, 2)));
  const gone = (t) => inOut(span(t, 1.6, 0.5)) * (1 - inOut(span(t, 7.2, 0.6)));
  d.add(d.move(rig(cam2, 10 * DEG, 25 * DEG, 0), { opacity: (t) => 1 - gone(t) }));
  const from = cam2([0.35, 1.6, 0.9]);
  for (let k = 0; k < 10; k++) {
    for (const wave of [0, 1.4]) {
      const life = (t) => span(t, 1.75 + wave + hash(k + 61) * 0.9, 3);
      d.add(d.move(rect(-13, -13, 26, 26, '#d4d4d8') + rect(-3, -21, 16, 16, '#a1a1aa') + rect(-19, -4, 14, 14, '#71717a'), {
        pos: (t) => [from.x + (hash(k * 5 + wave) - 0.5) * 50 + Math.sin(life(t) * 5 + k) * 16, from.y - life(t) * 250],
        opacity: (t) => Math.min(life(t) * 8, 1) * (1 - life(t)) ** 1.2,
      }));
    }
  }
  d.add(d.text('type: campfire_cosy_smoke', 1056, 140, { ...code, size: 24, fill: '#d4d4d8' }));
  d.add(d.text('Everyone online sees it.', 1288, 706, { ...note, fill: MC.gray, anchor: 'middle' }));

  caption(d, 'JOIN AND LEAVE PARTICLES', 814);
  d.add(d.text('Choose the particle, how many, how far they spread and how fast.', W / 2, 862, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  return { name: 'particles', d, duration: dur, start: 1.2 };
}

// ── Fireworks ───────────────────────────────────────────────────────────────
const CYAN = '#00FFFF', PINK = '#F63CB1';
function shapePoints(type, count, seed) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const u = i / count, a = TAU * u;
    if (type === 'STAR') {
      const seg = u * 10, k = Math.floor(seg), f = seg - k;
      const v = (j) => { const r = j % 2 ? 0.42 : 1, th = -Math.PI / 2 + (j * Math.PI) / 5; return [r * Math.cos(th), r * Math.sin(th)]; };
      const p = v(k), q = v(k + 1);
      pts.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
    } else if (type === 'CREEPER') {
      const face = ['##..##', '##..##', '..##..', '.####.', '.####.', '.#..#.'];
      const cells = face.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? [(x - 2.5) / 3, (y - 2.5) / 3] : null))).filter(Boolean);
      pts.push(cells[i % cells.length]);
    } else if (type === 'BURST') {
      const th = -Math.PI / 2 + (hash(seed + i) - 0.5) * 2.4, r = 0.35 + hash(seed + i * 3) * 0.75;
      pts.push([r * Math.cos(th), r * Math.sin(th) + 0.3]);
    } else {
      const r = Math.sqrt(hash(seed + i * 5)) * 0.35 + 0.65;
      pts.push([r * Math.cos(a * 7 + hash(i)), r * Math.sin(a * 7 + hash(i))]);
    }
  }
  return pts;
}
// Minecraft's firework rocket item, the 16x16 texture from minecraft-fireworks.svg. '.' is transparent.
const ROCKET = [
  '................',
  '......k.........',
  '.....kRr........',
  '....kRkkr.......',
  '....kRkrr.......',
  '.....wgb........',
  '.....ggB........',
  '.....gwB........',
  '.....wwb........',
  '.....wgb........',
  '.....ggB........',
  '.....gwB........',
  '.....BBb..cc....',
  '......c..c......',
  '.......cc.......',
  '................',
];
const ROCKET_COLOURS = { k: '#843B1B', R: '#994B29', r: '#6D3117', w: '#F4F4F4', g: '#BE2828', b: '#AB1C1C', B: '#D2D2D2', c: '#2D1409' };
const ROCKET_SCALE = 3;
// Centred on texture pixel (8, 8) so the flight path runs through the middle of the rocket.
// Anchored on the middle of the striped body (texture x 6.5, y 7.5): that is the point the path and sparks are drawn from.
const rocketSprite = (s) => ROCKET.map((row, y) => [...row].map((c, x) => (c === '.' ? '' : rect(Math.round((x - 6.5) * s), Math.round((y - 7.5) * s), s, s, ROCKET_COLOURS[c], 0, 'shape-rendering="crispEdges"'))).join('')).join('');
const TPS = 20; // game ticks per second
const PX = 14; // panel pixels per block
const SPARK_LIFE = 24; // ticks a spark lives before it has faded out
const SPARK_GRAVITY = 0.012 * PX; // px per tick squared, approximate
// FireworkRocketEntity, checked against the 1.21.4 client bytecode (not a wiki summary):
// launch velocity (triangle(0, 0.002297), 0.05, triangle(0, 0.002297)); fuse = 10 * (flight + 1) + nextInt(6) + nextInt(7) ticks.
// Each tick: horizontal velocity * 1.15 (1.0 against a wall), vertical velocity + 0.04, then the position moves by the new velocity.
// The rocket detonates on tick fuse + 1 and spawns one firework spark per tick on its own position.
// Only x is kept for the 2D view; z drift is dropped.
function rocketFlight(flight, seed) {
  const boom = 10 * (flight + 1) + Math.floor(hash(seed + 11) * 6) + Math.floor(hash(seed + 13) * 7) + 1;
  let vx = 0.002297 * (hash(seed + 17) - hash(seed + 19)), vy = 0.05, x = 0, y = 0;
  const path = [[0, 0]], vys = [vy];
  for (let k = 1; k <= boom; k++) {
    vx *= 1.15;
    vy += 0.04;
    x += vx;
    y += vy;
    path.push([x * PX, -y * PX]);
    vys.push(vy);
  }
  return { path, vy: vys, boom };
}
export function fireworks() {
  const W = 1600, H = 940, dur = 9;
  const d = doc(W, H, 'Join fireworks in cyan and pink with trail and flicker, plus the five firework shapes.', dur);
  d.add(card(W, H), rect(48, 48, 1504, 752, C.game, 16));
  for (let i = 0; i < 70; i++) d.add(rect(70 + hash(i * 2) * 1460, 70 + hash(i * 2 + 1) * 470, 3, 3, C.grid));

  const burst = ({ x, from, at, type, count, radius, size, seed, life = 2.2, flight = 1 }) => {
    const fly = rocketFlight(flight, seed);
    const tickAt = (t) => (t - at) * TPS;
    const place = (tick) => {
      const i = Math.min(Math.floor(tick), fly.boom), j = Math.min(i + 1, fly.boom), f = i === j ? 0 : tick - i;
      const [ax, ay] = fly.path[i], [bx, by] = fly.path[j];
      return [x + ax + (bx - ax) * f, from + ay + (by - ay) * f];
    };
    // The rocket: the Minecraft firework item, moved along the simulated path.
    d.add(d.move(rocketSprite(ROCKET_SCALE), {
      pos: (t) => place(clamp(tickAt(t), 0, fly.boom)),
      opacity: (t) => (tickAt(t) >= 0 && tickAt(t) < fly.boom ? 1 : 0),
    }));
    // Exhaust: one spark per tick from the bottom of the stick (the nozzle), not the middle of the body.
    // Each spark drifts sideways, falls a little as it fades, and gets a slightly different size and grey.
    const nozzle = [(7.5 - 6.5) * ROCKET_SCALE, (14 - 7.5) * ROCKET_SCALE];
    const GREYS = ['#f4f4f5', '#d4d4d8', '#a1a1aa'];
    for (let k = 1; k <= fly.boom; k++) {
      const [px, py] = fly.path[k];
      const sideways = (hash(seed * 97 + k) - 0.5) * 0.12 * PX; // px per tick
      const rise = -0.5 * fly.vy[k] * PX; // px per tick, downwards
      const size = 5 + Math.floor(hash(seed * 53 + k) * 3);
      const grey = GREYS[Math.floor(hash(seed * 31 + k) * GREYS.length)];
      const age = (t) => tickAt(t) - k;
      const spark = (t) => {
        const a = clamp(age(t), 0, SPARK_LIFE);
        return [x + px + nozzle[0] + sideways * a, from + py + nozzle[1] + rise * a + 0.5 * SPARK_GRAVITY * a * a];
      };
      d.add(d.move(rect(-size / 2, -size / 2, size, size, grey, 0, 'shape-rendering="crispEdges"'), {
        pos: spark,
        opacity: (t) => (age(t) >= 0 && age(t) < SPARK_LIFE ? (1 - age(t) / SPARK_LIFE) ** 1.5 : 0),
      }));
    }
    const [bx, by] = fly.path[fly.boom];
    const boom = at + fly.boom / TPS;
    const cx = x + bx, cy = from + by;
    d.add(d.move(rect(-size * 2, -size * 2, size * 4, size * 4, '#ffffff'), { pos: () => [cx, cy], opacity: (t) => (t >= boom ? 1 - span(t, boom, 0.18) : 0) }));
    shapePoints(type, count, seed).forEach(([px, py], i) => {
      const first = i % 2 ? CYAN : PINK, fade = i % 2 ? PINK : CYAN;
      const age = (t) => (t - boom) / life;
      const where = (lag) => (t) => {
        const a = clamp(age(t - lag)), e = 1 - Math.exp(-6 * a);
        return [cx + px * radius * e, cy + py * radius * e + 0.55 * radius * a * a];
      };
      const flick = (t) => (age(t) > 0.55 && Math.floor(t * 15 + i) % 3 === 0 ? 0.2 : 1);
      const alive = (t) => (age(t) > 0 && age(t) < 1 ? (1 - age(t) ** 3) * flick(t) : 0);
      d.add(d.move(rect(-size / 2, -size / 2, size, size, first), { pos: where(0), opacity: (t) => alive(t) * (1 - span(age(t), 0.4, 0.3)) }));
      d.add(d.move(rect(-size / 2, -size / 2, size, size, fade), { pos: where(0), opacity: (t) => alive(t) * span(age(t), 0.4, 0.3) }));
      if (size > 9 && i % 2 === 0) d.add(d.move(rect(-size / 4, -size / 4, size / 2, size / 2, first), { pos: where(0.1), opacity: (t) => alive(t) * 0.5 }));
    });
  };
  burst({ x: 800, from: 620, at: 0.2, type: 'BALL_LARGE', count: 96, radius: 225, size: 12, seed: 3, life: 2.8 });
  const shapes = ['BALL', 'BALL_LARGE', 'BURST', 'CREEPER', 'STAR'];
  shapes.forEach((type, i) => {
    const x = 200 + i * 300;
    burst({ x, from: 752, at: 3.1 + i * 0.5, type, count: type === 'CREEPER' ? 20 : 30, radius: type === 'BALL' ? 55 : type === 'CREEPER' ? 80 : 90, size: type === 'CREEPER' ? 18 : 9, seed: 40 + i, life: 1.9 });
    d.add(d.move(d.mc(type, x, 760, { s: 3, anchor: 'middle', fill: MC.gray }), { opacity: (t) => 0.8 + 0.2 * win(t, 3.9 + i * 0.5, 5.0 + i * 0.5) }));
  });
  d.add(rect(76, 76, 330, 52, '#27272a', 10), d.text('NO SELF-DAMAGE', 241, 111, { ...badge, fill: MC.green, anchor: 'middle' }));
  ['CYAN', 'PINK'].forEach((_, i) => d.add(rect(1290, 76 + i * 46, 30, 30, i ? PINK : CYAN, 6), d.text(i ? PINK : CYAN, 1336, 100 + i * 46, { ...code, fill: '#e4e4e7' })));
  ['Colours swap as they fade.', 'Trail, flicker, power 1.'].forEach((v, i) => d.add(d.text(v, 1524, 200 + i * 34, { ...note, fill: MC.gray, anchor: 'end' })));
  caption(d, 'FIREWORKS ON JOIN', 868);
  d.add(d.text('Your colours and shape, or random', W / 2, 916, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  return { name: 'fireworks', d, duration: dur, start: 1.6 };
}

// ── Sounds, drawn as closed captions ────────────────────────────────────────
export function sounds() {
  const W = 1600, H = 720, dur = 6;
  const d = doc(W, H, 'Closed captions for the join and leave sounds: a bright note block pling on join, a low note block bass on leave.', dur);
  d.add(card(W, H));
  const sides = [
    { x: 48, title: 'On join', key: 'block.note_block.pling', says: '[ bright pling ]', color: MC.green, sign: '+', at: 0.4, cycles: 9, decay: 3.2, who: 'The player and everyone online' },
    { x: 816, title: 'On leave', key: 'block.note_block.bass', says: '[ low bass note ]', color: MC.red, sign: '-', at: 3.2, cycles: 3, decay: 2.0, who: 'Everyone online' },
  ];
  sides.forEach((s, i) => {
    const mid = s.x + 368, age = (t) => (t - s.at + dur) % dur;
    const level = (t) => Math.min(age(t) / 0.05, 1) * Math.exp(-s.decay * age(t));
    d.add(d.text(s.title, s.x, 70, { ...eyebrow, fill: C.brand }), d.text(`minecraft:${s.key}`, s.x + 736, 70, { ...code, size: 22, fill: C.meta, anchor: 'end' }));
    d.add(rect(s.x, 92, 736, 510, C.game, 16));
    d.add(d.move(d.mc([['[', MC.dgray], [s.sign, s.color], ['] ', MC.dgray], ['Alex', MC.gray]], mid, 128, { s: 4, anchor: 'middle' }),
      { opacity: (t) => win(age(t), 0, 2.4, 0.25) }));
    // Waveform: bar height follows the note's envelope; spacing follows its pitch.
    const N = 56, y = 300;
    for (let k = 0; k < N; k++) {
      const u = k / (N - 1);
      const h = (t) => 6 + 190 * level(t) * (0.2 + 0.8 * Math.abs(Math.sin(TAU * (u * s.cycles - age(t) * 2.2)))) * Math.sin(Math.PI * (0.06 + 0.88 * u));
      d.add(d.shape('rect', { x: s.x + 60 + k * 11.1, width: 7, rx: 3, fill: s.color }, { y: (t) => y - h(t) / 2, height: h }));
    }
    for (let k = 0; k < 4; k++) {
      const life = (t) => span(age(t), k * 0.1, 1.5);
      d.add(d.move(d.mc('♪', 0, 0, { s: 5, anchor: 'middle', fill: s.color }), {
        pos: (t) => [s.x + 120 + k * 165 + Math.sin(life(t) * 6 + k) * 18, 262 - life(t) * 80],
        opacity: (t) => Math.min(life(t) * 8, 1) * (1 - life(t)),
      }));
    }
    // The caption box, as Minecraft's subtitles draw it.
    const sub = 'Note Block plays', w = mcWidth(sub) * 4 + 120;
    d.add(d.move(rect(mid - w / 2, 410, w, 58, '#000000', 0, 'fill-opacity="0.8"') + d.mc(sub, mid, 423, { s: 4, anchor: 'middle' }),
      { opacity: (t) => win(age(t), 0, 2.2, 0.15), pos: (t) => [0, 16 * (1 - outExpo(span(age(t), 0, 0.4)))] }));
    // The descriptive caption types itself out.
    const chars = [...s.says];
    const total = mcWidth(s.says) * 4;
    let pen = mid - total / 2;
    chars.forEach((ch, k) => {
      if (ch !== ' ') d.add(d.move(d.mc(ch, pen, 500, { s: 4, fill: '#ffffff' }), { opacity: (t) => Math.min(span(age(t), 0.1 + k * 0.035, 0.06), 1 - span(age(t), 2.3, 0.3)) }));
      pen += mcWidth(ch) * 4;
    });
    d.add(d.text(`${s.who} · pitch 1.0 · volume 1.0`, mid, 576, { ...note, size: 25, fill: MC.gray, anchor: 'middle' }));
    void i;
  });
  caption(d, 'JOIN AND LEAVE SOUNDS', 668);
  return { name: 'sounds', d, duration: dur, start: 0.9 };
}
