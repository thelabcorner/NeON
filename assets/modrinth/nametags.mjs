// Packet nametags: one player, two viewers, two stacks. The layout follows the tracking-sphere panel: a dark stage with a
// column of cards beside it. The stage holds the same player and camera twice, so the rows are the only difference; each
// card explains one row and is tied to it in the clanmate's view.
import { C, MC, doc, rect, card, mcWidth } from './lib.mjs';
import { camera, floor, view, rig, flipbook } from './panels.mjs';

const W = 1600, H = 1050, DUR = 8;
const LINK = '#a78bfa';
const eyebrow = { family: 'inter', wght: 600, size: 28 };
const note = { family: 'inter', wght: 500, size: 26 };
const title = { family: 'inter', wght: 600, size: 28 };
const body = { family: 'inter', wght: 500, size: 24 };
const caption = (d, str, y) => d.add(d.text(str, d.w / 2, y, { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' }));

// ── Health over the loop: four hits, a pause below the threshold, then regeneration ──
const HITS = [[0, 20], [1.8, 16], [2.2, 12], [2.6, 9], [3.0, 6], [5.0, 8], [5.4, 12], [5.8, 16], [6.2, 20]];
const healthAt = (t) => HITS.reduce((hp, [at, v]) => (t >= at ? v : hp), 20);
const showsHealth = (hp) => hp > 10; // `when: '%player_health% > 10'`

// ── Pixel art: the shield and heart are drawn in the stack like the game's glyphs, one square per texel ──
const SHIELD = ['.ooooooo.', 'oBBBwBBBo', 'oBBBwBBBo', 'oBBwwwBBo', 'oBBBwBBBo', 'oBBBwBBBo', '.oBBwBBo.', '..oBwBo..', '...ooo...'];
const SHIELD_PAL = { o: '#1d4ed8', B: '#60a5fa', w: '#ffffff' };
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
const HEART_PAL = { '#': '#ff4d4d' };

function pixelArt(art, pal, x, y, s) {
  const paths = new Map();
  art.forEach((row, j) => [...row].forEach((ch, i) => {
    if (!pal[ch]) return;
    const p = `M${+(x + i * s).toFixed(2)} ${+(y + j * s).toFixed(2)}h${+s.toFixed(2)}v${+s.toFixed(2)}h${+(-s).toFixed(2)}z`;
    paths.set(pal[ch], (paths.get(pal[ch]) ?? '') + p);
  }));
  return [...paths].map(([fill, p]) => `<path fill="${fill}" shape-rendering="crispEdges" d="${p}"/>`).join('');
}

// ── Minecraft's own text: one row is a box of 9 text pixels with its parts laid out left to right ──
const GUI = 0.025; // blocks per text pixel: a line is 10 of them, the 0.25-block line pitch of a display group
const PAD = 1; // text pixels of box beyond the first and last part
const mix = (a, b, t) => {
  const [x, y] = [a, b].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const gradient = (str, a, b) => [...str].map((ch, i, all) => [ch, mix(a, b, i / Math.max(1, all.length - 1))]);
const widthOf = (p) => (p.art ? p.art[0].length : p.gap ?? p.spans.reduce((a, [t]) => a + mcWidth(t), 0));

/** One row's box centred on cx; top is the box's top edge in device px. */
function row(d, parts, cx, top, s) {
  const total = parts.reduce((a, p) => a + widthOf(p), 0) + 2 * PAD;
  let markup = rect(cx - (total * s) / 2, top, total * s, 9 * s, '#000000', 0, 'fill-opacity="0.4"');
  let pen = -total / 2 + PAD;
  for (const p of parts) {
    const x = cx + pen * s;
    if (p.art) markup += pixelArt(p.art, p.pal, x, top + ((9 - p.art.length) / 2) * s, s);
    else if (p.spans) markup += d.mc(p.spans, x, top + s, { s });
    pen += widthOf(p);
  }
  return { markup, total };
}

const MUTED = '#a1a1aa';
/** The parts of each row, in the stack's own order: the name on top, the health row nearest the head. */
const nameParts = () => [{ spans: gradient('xHue', '#d8b4fe', '#7e22ce') }, { spans: [[' · ', MUTED]] }, { spans: [['0±', '#e8d5b5']] }];
const clanParts = () => [{ art: SHIELD, pal: SHIELD_PAL }, { gap: 1 }, { spans: [['Reapers', '#ffffff']] }];
const healthParts = (hp) => [{ spans: [[String(hp), '#ffffff']] }, { gap: 1 }, { art: HEART, pal: HEART_PAL }];

// ── Viewers: the same player from the same camera, so only the rows differ ──
const ANCHOR = 2.3; // blocks: the lowest row's edge, a little over the 1.95-block head
const S = 6, BASE_Y = 330, TOP = 92, VW = 504, VH = 800;
const VIEWERS = { stranger: { x0: 48, label: 'A stranger sees' }, clanmate: { x0: 568, label: 'A clanmate sees' } };

/** One viewer's rows, bottom row first, so a removed row lets those above it drop toward the head. */
function rowsFor(who, hp) {
  const up = [];
  if (showsHealth(hp)) up.push({ id: 'health', parts: healthParts(hp) });
  if (who === 'clanmate') up.push({ id: 'clan', parts: clanParts() });
  up.push({ id: 'name', parts: nameParts() });
  return up;
}
const rowTop = (i) => BASE_Y - 9 * S - i * 10 * S;

function viewer(d, who) {
  const { x0, label } = VIEWERS[who];
  const cx = x0 + VW / 2;
  const cam = camera({ cx, cy: BASE_Y, f: (S / GUI) * 6, yaw: 0.35, elev: 0.14, dist: 6, lift: ANCHOR });
  d.add(d.text(label, x0, 70, { ...eyebrow, fill: C.brand }));
  d.add(flipbook(d, DUR, (t) => rowsFor(who, healthAt(t)).length, (count) => d.text(`${count} ${count === 1 ? 'row' : 'rows'}`, x0 + VW, 70, { ...note, fill: C.meta, anchor: 'end' })));
  d.add(rect(x0, TOP, VW, VH, C.game, 16), view(x0, TOP, VW, VH, floor(cam, 3) + rig(cam, 0, 0, 0)));
  d.add(flipbook(d, DUR, healthAt, (hp) => rowsFor(who, hp).map((r, i) => row(d, r.parts, cx, rowTop(i), S).markup).join('')));
}

// ── Cards: one per row, top to bottom in the stack's order ──
const CX = 1096, CW = 456;
const CARDS = {
  name: { y: 92, h: 170, link: 170, bend: 1050 },
  clan: { y: 278, h: 222, link: 316, bend: 1080 },
  health: { y: 516, h: 376, link: 558, bend: 1064 },
};
function panel(d, id, heading, lines) {
  const { y, h } = CARDS[id];
  d.add(rect(CX, y, CW, h, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`), d.text(heading, CX + 28, y + 48, { ...title, fill: C.ink }));
  lines.forEach((line, i) => d.add(d.text(line, CX + 28, y + 92 + i * 34, { ...body, fill: C.body })));
}
/** Leader lines from the clanmate's rows to their cards; they follow the rows when the stack reflows. */
function links(d, hp) {
  const cx = VIEWERS.clanmate.x0 + VW / 2;
  return rowsFor('clanmate', hp).map((r, i) => {
    const { total } = row(d, r.parts, cx, 0, S);
    const x = cx + (total * S) / 2 + 10, y = rowTop(i) + 4.5 * S, c = CARDS[r.id];
    return `<path d="M${x} ${y}H${c.bend}V${c.link}H${CX}" fill="none" stroke="${LINK}" stroke-width="3"/>`
      + `<circle cx="${x}" cy="${y}" r="5" fill="${LINK}"/>`;
  }).join('');
}

export function nametags() {
  const d = doc(W, H, 'Packet nametags: the same player shows two rows to a stranger and three to a clanmate. The health row is removed at 10 health or below and the stack drops toward the head.', DUR);
  d.add(card(W, H));
  viewer(d, 'stranger');
  viewer(d, 'clanmate');

  panel(d, 'name', 'Name: every viewer', ['No condition on this row. The', 'gradient colours each letter.']);
  panel(d, 'clan', 'Clan: clanmates only', ['A relational placeholder compares', 'the viewer with the player.']);
  d.add(d.text('Relational checks do not run on Folia.', CX + 28, CARDS.clan.y + 188, { ...body, size: 22, fill: C.meta }));
  panel(d, 'health', 'Health: only above 10', ['At 10 or below the row is removed', 'and the stack drops to the head.']);

  // Health meter with the threshold marked, then the row's one line of config.
  const { y } = CARDS.health;
  const X0 = CX + 28, X1 = CX + CW - 28, BAR = y + 214;
  const hx = (hp) => X0 + (hp / 20) * (X1 - X0);
  d.add(flipbook(d, DUR, healthAt, (hp) => {
    const on = showsHealth(hp), fill = on ? C.brand : C.muted;
    return d.text(`Health ${hp}`, X0, BAR - 30, { ...title, fill: C.ink })
      + d.text(on ? 'Row shown' : 'Row hidden', X1, BAR - 30, { ...title, fill, anchor: 'end' })
      + rect(X0, BAR, X1 - X0, 12, C.border, 6) + rect(X0, BAR, hx(hp) - X0, 12, fill, 6)
      + `<circle cx="${hx(hp)}" cy="${BAR + 6}" r="16" fill="${fill}"/>`;
  }));
  d.add(rect(hx(10) - 2, BAR - 14, 4, 40, C.ink), d.text('10', hx(10), BAR + 58, { ...body, size: 22, fill: C.meta, anchor: 'middle' }));
  d.add(rect(X0, y + 296, X1 - X0, 56, '#ffffff', 12, `stroke="${C.border}" stroke-width="2"`));
  d.add(d.text([['when: ', C.brand], ["'%player_health% > 10'", C.ink]], X0 + 20, y + 332, body));

  d.add(flipbook(d, DUR, healthAt, (hp) => links(d, hp)));

  caption(d, 'EVERY VIEWER GETS THEIR OWN NAMETAG', 958);
  d.add(d.text('With glow, animations, and item or block rows. Needs PacketEvents and Minecraft 1.19.4 or newer.', d.w / 2, 1004, { ...note, fill: C.meta, anchor: 'middle' }));
  return { name: 'nametags', d, duration: DUR, start: 1 };
}
