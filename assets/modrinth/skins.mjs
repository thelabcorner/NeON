// Named skins: the seven sources a skins.yml entry can use. For each one the panel shows the entry as written,
// what NeON resolves it to and whether it uploads. Lives apart from features.mjs so the two can change independently.
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { C, MC, doc, rect, card, inOut, outExpo, span, win } from './lib.mjs';
import { camera, SKIN_PNG } from './panels.mjs';

const DEG = Math.PI / 180;
const COUNT = 7, PER = 3.4, DUR = COUNT * PER; // each source holds for PER seconds; the loop is one pass through all seven
const SLOW = 1.1; // reveals run at this many times the clock, so each line lands in time to be read
const XF = 0.5; // seconds for one head to hand over to the next
const YAW = 35 * DEG; // every head sits in a three-quarter view. Still, so nothing flickers between poses.
const note = { family: 'inter', wght: 500, size: 24 };
const code = { family: 'inter', wght: 500, size: 26 };
const boxText = { family: 'inter', wght: 500, size: 24 };
const eyebrow = { family: 'inter', wght: 600, size: 28 };
const dim = '#a1a1aa', meta = '#71717a', brand = C.brand;

// Names and values follow docs/skins-and-heads.md and the skins.yml example block. Each source gets its own head,
// from the textures the user supplied (see skin/heads/); xhue is the player's own skin.
const SOURCES = [
  { id: 'username', name: 'xhue', rule: 'A Minecraft account name', shown: 'xHue', resolve: "xHue's skin", net: 'none', badge: 'No upload', note: 'Ready on first use', head: 'xhue' },
  { id: 'hash', name: 'rainbow', rule: '64 hex characters, a texture hash', shown: 'de3a7b31899bedac…615aa0b9', resolve: 'The Rainbow Dirt texture', net: 'none', badge: 'No upload', note: 'Ready on first use', head: 'rainbow' },
  { id: 'url', name: 'honey', rule: 'A textures.minecraft.net link', shown: 'textures.minecraft.net/…b8c47e83', resolve: 'The Honey Block texture', net: 'none', badge: 'No upload', note: 'Ready on first use', head: 'honey' },
  { id: 'textures', name: 'glass', rule: 'A base64 textures value, copied as is', shown: 'eyJ0ZXh0dXJlcyI6eyJT…', resolve: 'The Glass texture, as given', net: 'none', badge: 'No upload', note: 'Ready on first use', head: 'glass' },
  { id: 'pack', name: 'gauge', rule: 'A resource-pack key, namespace:path', shown: 'neon:heads/gauge', resolve: 'A pack texture, drawn as text', net: 'text', badge: 'Inline text only', note: 'Drawn in chat text, not in 3D', head: null },
  { id: 'file', name: 'piston', rule: 'A relative .png path in skins/', shown: 'piston.png', resolve: 'Your PNG, uploaded to MineSkin', net: 'upload', badge: 'Uploads once', note: null, head: 'piston' },
  { id: 'base64', name: 'embers', rule: 'PNG bytes, base64 encoded', shown: 'iVBORw0KGgoAAAANSUhEUg…', resolve: 'The PNG inside the value', net: 'upload', badge: 'Uploads once', note: null, head: 'embers' },
];

const headCache = {};
/** A head's 64×64 skin. xhue is the player's own skin; the rest are the textures in skin/heads/. */
const headPng = (name) => name === 'xhue' ? SKIN_PNG
  : (headCache[name] ??= PNG.sync.read(readFileSync(new URL(`./skin/heads/${name}.png`, import.meta.url))));

const square = (x, y, s, fill) => rect(x, y, s, s, fill, 0, 'shape-rendering="crispEdges"');
const ROBOT = ['gggggggg', 'gDDDDDDg', 'gDaDDaDg', 'gDDDDDDg', 'gggggggg', 'gDwwwwDg', 'gDDDDDDg', 'gggggggg'];
const ROBOT_COLOURS = { g: '#9ca3af', D: '#3f3f46', a: '#55ffff', w: '#e4e4e7' };
const robot = (x, y, s) => ROBOT.map((row, j) => [...row].map((c, i) => square(x + i * s, y + j * s, s, ROBOT_COLOURS[c])).join('')).join('');

// The classic skin layout, painted from any 64×64 PNG. Same method as panels.mjs: runs of same-colour texels, shaded per face.
const SHADE = { top: 1.12, front: 1, right: 0.82, left: 0.7, back: 0.62, bottom: 0.5 };
const shadeHex = ([r, g, b], k) => '#' + [r, g, b].map((v) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, '0')).join('');

function face(png, cam, turn, pts, [U, V, W, H], name) {
  const q = pts.map((v) => cam(turn(v)));
  const area = q.reduce((acc, v, i) => acc + v.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * v.y, 0);
  if (area >= 0) return ''; // back-facing
  const [TL, TR, BL] = [q[3], q[2], q[0]];
  const a = (TR.x - TL.x) / W, b = (TR.y - TL.y) / W, c = (BL.x - TL.x) / H, d = (BL.y - TL.y) / H;
  const at = (x, y) => `${(TL.x + a * (x - U) + c * (y - V)).toFixed(2)} ${(TL.y + b * (x - U) + d * (y - V)).toFixed(2)}`;
  const texel = (i, j) => { const k = ((V + j) * png.width + U + i) * 4; return [...png.data.subarray(k, k + 4)]; };
  const paint = new Map(), k = SHADE[name];
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W;) {
      const px = texel(i, j);
      if (px[3] === 0) { i++; continue; }
      let n = i + 1;
      while (n < W) { const nx = texel(n, j); if (nx[3] === 0 || nx.some((v, t) => v !== px[t])) break; n++; }
      const hex = shadeHex(px, k), run = `M${at(U + i, V + j)}L${at(U + n, V + j)}L${at(U + n, V + j + 1)}L${at(U + i, V + j + 1)}Z`;
      paint.set(hex, (paint.get(hex) ?? '') + run);
      i = n;
    }
  }
  return [...paint].map(([hex, path]) => `<path fill="${hex}" stroke="${hex}" stroke-width="0.6" d="${path}"/>`).join('');
}
function box(png, cam, turn, [x0, y0, z0], [x1, y1, z1], [u, v, w, h, dp], grow = 0) {
  [x0, y0, z0, x1, y1, z1] = [x0 - grow, y0 - grow, z0 - grow, x1 + grow, y1 + grow, z1 + grow];
  return [
    [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [u + dp, v + dp, w, h], 'front'],
    [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [u + 2 * dp + w, v + dp, w, h], 'back'],
    [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [u + dp + w, v + dp, dp, h], 'right'],
    [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [u, v + dp, dp, h], 'left'],
    [[[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [u + dp, v, w, dp], 'top'],
    [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [u + dp + w, v, w, dp], 'bottom'],
  ].map(([pts, uv, name]) => face(png, cam, turn, pts, uv, name)).join('');
}
/** The head cube with its hat layer, turned by yaw. */
function headCube(png, cam, side, yaw) {
  const h = side / 2;
  const turn = ([x, y, z]) => [x * Math.cos(yaw) + z * Math.sin(yaw), y, -x * Math.sin(yaw) + z * Math.cos(yaw)];
  return box(png, cam, turn, [-h, -h, -h], [h, h, h], [0, 0, 8, 8, 8])
    + box(png, cam, turn, [-h, -h, -h], [h, h, h], [32, 0, 8, 8, 8], side / 16);
}

function heading(d, title, sub, y) {
  d.add(d.text(title, d.w / 2, y, { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' }),
    d.text(sub, d.w / 2, y + 48, { ...note, size: 28, fill: meta, anchor: 'middle' }));
}

export function skins() {
  const W = 1600, H = 860;
  const d = doc(W, H, 'Seven ways to name a skin in skins.yml: a username, a texture hash, a URL, a textures value, a resource-pack key, a PNG file and inline PNG bytes. Each shows what NeON resolves it to and whether it uploads.', DUR);
  d.add(card(W, H));

  // Loop time, wrapped. Source i is on from PER·i to PER·(i+1). Its content runs on `a`, its own clock.
  const at = (t) => ((t % DUR) + DUR) % DUR;
  const age = (t, i) => (t - i * PER) / SLOW;
  const on = (i) => (t) => win(t, i * PER, i * PER + PER - 0.35, 0.35);

  // ── Index: the seven sources ─────────────────────────────────────────────
  const rowY = (i) => 92 + i * 78;
  SOURCES.forEach((s, i) => {
    const y = rowY(i);
    d.add(
      rect(48, y, 460, 70, '#ffffff', 14, `stroke="${C.border}" stroke-width="2"`),
      d.text(s.id, 72, y + 31, eyebrow),
      d.text(s.rule, 72, y + 58, { ...note, size: 22, fill: meta }),
      d.text(s.badge, 492, y + 31, { ...note, size: 20, wght: 600, fill: s.net === 'none' ? meta : brand, anchor: 'end' }),
      d.move(rect(48, y, 460, 70, 'none', 14, `stroke="${brand}" stroke-width="4"`), { opacity: on(i) }),
    );
  });
  // The indicator glides from row to row, then holds on its row.
  const indicator = (t) => {
    const u = at(t), i = Math.floor(u / PER), p = outExpo(span(u - i * PER, 0, 0.9)), prev = (i + COUNT - 1) % COUNT;
    return rowY(prev) + (rowY(i) - rowY(prev)) * p;
  };
  d.add(d.move(rect(0, 0, 6, 46, brand, 3), { pos: (t) => [36, indicator(t) + 12] }));

  // ── Stage: the entry on air ──────────────────────────────────────────────
  d.add(rect(548, 92, 1004, 546, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`));
  // The YAML well.
  const Y = [178, 222, 264, 306];
  d.add(rect(572, 116, 956, 224, C.game, 14), d.text('skins.yml', 1500, 146, { ...note, size: 22, fill: '#a1a1aa', anchor: 'end' }),
    d.text('skins:', 604, Y[0], { ...code, fill: dim }));
  // The head well. Each source's head fades up as the previous one fades down, over XF seconds. Every head is one
  // still image, so there are no pose steps to flicker.
  d.add(rect(572, 364, 428, 250, C.game, 14));
  const cam = camera({ cx: 786, cy: 489, f: 1500, yaw: 0, elev: 0.22, dist: 8, lift: 0 });
  // The fade is written out as its own SMIL track, sampled every 0.1 s. The shared sampler in lib.mjs tolerates 0.012 of
  // error, and six heads each leaking about 1% sum to a faint ghost cube in the chat window. Here the value is exactly 0 off-window.
  const N = Math.round(DUR * 10);
  SOURCES.forEach((s, i) => {
    if (!s.head) return;
    const head = headCube(headPng(s.head), cam, 0.9, YAW);
    const u = (t) => ((at(t) - (i * PER - XF)) % DUR + DUR) % DUR; // seconds since this head started to come in
    const inP = (t) => inOut(span(u(t), 0, XF)), outP = (t) => inOut(span(u(t), PER, XF));
    const keyTimes = [], values = [];
    for (let k = 0; k <= N; k++) {
      const t = (k / N) * DUR;
      keyTimes.push((k / N).toFixed(4));
      values.push((inP(t) * (1 - outP(t))).toFixed(4));
    }
    d.addAnimated(`<g opacity="0">${head}<animate attributeName="opacity" dur="${DUR}s" repeatCount="indefinite" calcMode="linear" keyTimes="${keyTimes.join(';')}" values="${values.join(';')}"/></g>`);
  });

  // Each source's own content. Its visibility follows its window, and its parts enter in sequence.
  SOURCES.forEach((s, i) => {
    const a = (t) => age(t, i);
    const seq = (k) => 0.05 + k * 0.12;
    const reveal = (k, spans, x, y) => d.move(d.text(spans, x, y, code), {
      pos: (t) => [14 * (1 - outExpo(span(a(t), seq(k), 0.5))), 0],
      opacity: (t) => span(a(t), seq(k), 0.4),
    });
    const fade = (start, text, x, y, size, fill) => d.move(d.text(text, x, y, { ...note, size, fill }), { opacity: (t) => span(a(t), start, 0.4) });
    const quoted = `"${s.shown}"`;
    const valueX = 652 + d.measure('value: ', code);
    const FX = 1024, FW = 504;
    let html = '';

    // YAML, typed in line by line. The value gets a highlight that wipes in behind it.
    html += reveal(0, [[`${s.name}:`, '#fafafa']], 628, Y[1]);
    html += reveal(1, [['source: ', dim], [s.id, MC.aqua]], 652, Y[2]);
    html += d.shape('rect', { x: valueX - 6, y: Y[3] - 28, height: 38, rx: 7, fill: brand, 'fill-opacity': 0.5 },
      { width: (t) => (d.measure(quoted, code) + 12) * outExpo(span(a(t), 0.6, 0.7)) });
    html += reveal(2, [['value: ', dim], [quoted, '#fafafa']], 652, Y[3]);

    // Flow: the value, then a dot travels down to what it resolves to.
    html += fade(0.3, 'Value', FX, 388, 24, meta);
    html += d.move(rect(FX, 396, FW, 52, '#ffffff', 12, `stroke="${C.border}" stroke-width="2"`) + d.text(s.shown, FX + 20, 430, { ...boxText, fill: C.ink }),
      { opacity: (t) => span(a(t), 0.4, 0.4), pos: (t) => [0, 10 * (1 - outExpo(span(a(t), 0.4, 0.6)))] });
    html += rect(FX + 24, 450, 2, 44, C.border);
    html += d.move(rect(-5, -5, 10, 10, brand, 5), { pos: (t) => [FX + 25, 452 + 40 * outExpo(span(a(t), 1.0, 0.9))], opacity: (t) => win(a(t), 1.0, 2.2, 0.3) });
    html += fade(1.2, 'Resolves to', FX, 514, 24, meta);
    html += d.move(rect(FX, 522, FW, 52, '#ffffff', 12, `stroke="${C.border}" stroke-width="2"`) + d.text(s.resolve, FX + 20, 556, { ...boxText, fill: C.ink }),
      { opacity: (t) => span(a(t), 1.3, 0.4), pos: (t) => [0, 10 * (1 - outExpo(span(a(t), 1.3, 0.6)))] });

    // Network: an upload fills a bar and then reads Cached. Other sources state their rule.
    if (s.net === 'upload') {
      html += d.move(d.text('Uploading to MineSkin', FX, 606, { ...note, size: 24, fill: meta }), { opacity: (t) => span(a(t), 0.7, 0.3) * (1 - span(a(t), 1.7, 0.3)) });
      html += d.move(d.text('Cached, so restarts skip the upload', FX, 606, { ...note, size: 24, fill: brand }), { opacity: (t) => span(a(t), 1.7, 0.4) });
      html += rect(FX, 618, FW, 4, '#e4e4e7', 2) + d.shape('rect', { x: FX, y: 618, height: 4, rx: 2, fill: brand }, { width: (t) => FW * outExpo(span(a(t), 0.7, 1.2)) });
    } else {
      html += fade(1.5, s.note, FX, 606, 24, s.net === 'none' ? meta : brand);
    }

    // A pack skin never draws in 3D: the head well shows the texture as an inline sprite in a chat line instead.
    if (s.net === 'text') {
      html += d.move(rect(600, 452, 372, 74, '#000000', 8, 'fill-opacity="0.45"') + robot(616, 461, 7)
        + d.mc([['Gauge ', MC.white], ['42 psi', MC.aqua]], 690, 477, { s: 3 }),
        { opacity: (t) => span(a(t), 0.3, 0.5) });
    }

    d.add(d.move(html, { opacity: on(i) }));
  });

  // ── Progress through the seven sources ───────────────────────────────────
  const segW = (W - 96 - (COUNT - 1) * 10) / COUNT;
  SOURCES.forEach((_, i) => {
    const x = 48 + i * (segW + 10);
    d.add(rect(x, 676, segW, 6, '#e4e4e7', 3), d.move(rect(x, 676, segW, 6, brand, 3), { opacity: on(i) }));
  });

  heading(d, 'NAMED SKINS', 'Seven ways to name a skin in skins.yml. Each one says what NeON needs and whether it uploads.', 782);
  return { name: 'skins', d, duration: DUR, start: 2.2, fps: 20, quality: 78 };
}
