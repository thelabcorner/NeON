// Panels for the 1.3 features: toasts, announcements, inline heads, 3D hologram rows, named skins, join effects and
// the in-game editor. Each claim follows the plugin's code; the comments name the parts that are easy to get wrong.
import { C, MC, doc, rect, card, clamp, inOut, outExpo, outBack, span, win, mcWidth, texture, FPS } from './lib.mjs';
import { camera, skinBox, floor, view, world, hotbar, crosshair, flipbook, textDisplay, SKIN_PNG, solid, hidden } from './panels.mjs';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const code = { family: 'inter', wght: 500, size: 22 };
// Monospace only where digits must hold their columns: the timeline's ruler and timecode.
const digits = { family: 'mono', wght: 500 };
const eyebrow = { family: 'inter', wght: 600, size: 28 };
const note = { family: 'inter', wght: 500, size: 26 };

function heading(d, title, sub, y) {
  d.add(d.text(title, d.w / 2, y, { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' }),
    d.text(sub, d.w / 2, y + 48, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
}
const box = (x, y, w, h) => rect(x, y, w, h, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`);
const glow = (d, x, y, w, h, opacity) => d.move(rect(x, y, w, h, 'none', 16, `stroke="${C.brand}" stroke-width="4"`), { opacity });
const yaml = (d, lines, x, y, lh = 36) => lines.map((l, i) => d.text(l.replace(/^ +/, ''), x + (l.length - l.trimStart().length) * 13.2, y + i * lh, { ...code, fill: C.ink })).join('');

// ── Pixel art ───────────────────────────────────────────────────────────────
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.min(255, Math.round(v)).toString(16).padStart(2, '0')).join('');
const pixel = (png, x, y) => { const i = (y * png.width + x) * 4; return [...png.data.subarray(i, i + 4)]; };
/** A rectangle of a texture as flat runs, top left at (x, y), s device px per texel. */
export function flat(png, x, y, s, [u, v, w, h] = [0, 0, png.width, png.height]) {
  const paint = new Map();
  for (let j = 0; j < h; j++) for (let i = 0; i < w;) {
    const p = pixel(png, u + i, v + j);
    let n = i + 1;
    while (n < w && pixel(png, u + n, v + j).every((c, k) => c === p[k])) n++;
    if (p[3] > 0) {
      const key = hex(p[0], p[1], p[2]) + (p[3] < 255 ? ` fill-opacity="${(p[3] / 255).toFixed(2)}"` : '');
      paint.set(key, (paint.get(key) ?? '') + `M${x + i * s} ${y + j * s}h${(n - i) * s}v${s}h${-(n - i) * s}z`);
    }
    i = n;
  }
  return [...paint].map(([key, path]) => `<path fill="${key.slice(0, 7)}"${key.slice(7)} shape-rendering="crispEdges" d="${path}"/>`).join('');
}
const item = (name, x, y, s) => flat(texture('item/' + name), x, y, s, [0, 0, 16, 16]);
/** An 8 px head glyph: the face with the hat layer over it, as the client draws <head:...>. */
const face = (x, y, s) => flat(SKIN_PNG, x, y, s, [8, 8, 8, 8]) + flat(SKIN_PNG, x, y, s, [40, 8, 8, 8]);
const ROBOT = ['gggggggg', 'gDDDDDDg', 'gDaDDaDg', 'gDDDDDDg', 'gggggggg', 'gDwwwwDg', 'gDDDDDDg', 'gggggggg'];
const robot = (x, y, s) => ROBOT.map((row, j) => [...row].map((c, i) => rect(x + i * s, y + j * s, s, s, { g: '#9ca3af', D: '#3f3f46', a: '#55ffff', w: '#e4e4e7' }[c], 0, 'shape-rendering="crispEdges"')).join('')).join('');

/** A textured face as flat runs of texels, projected from its 3D corners [bottom left, bottom right, top right, top
 *  left]. A texel is left out when a solid in `occ` stands between the eye and it, so the rows depth-test against each
 *  other the way the game's depth buffer does. Back faces are culled unless twoSided. */
function texels(cam, pts, png, [U, V, W, H], { k = 1, tint = [255, 255, 255], occ = [], twoSided = false } = {}) {
  const q = pts.map((p) => cam(p));
  const area = q.reduce((acc, v, i) => acc + v.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * v.y, 0);
  if (!twoSided && area >= 0) return '';
  const [TL, TR, BL] = [q[3], q[2], q[0]], [A, B, D] = [pts[3], pts[2], pts[0]];
  const at = (i, j) => `${(TL.x + (TR.x - TL.x) * i / W + (BL.x - TL.x) * j / H).toFixed(1)} ${(TL.y + (TR.y - TL.y) * i / W + (BL.y - TL.y) * j / H).toFixed(1)}`;
  // The colour of texel (i, j), or null when it is clear or hidden. Equal neighbours merge into one run per row.
  const colour = (i, j) => {
    const p = pixel(png, U + i, V + j);
    if (!p[3]) return null;
    const point = [0, 1, 2].map((n) => A[n] + (B[n] - A[n]) * (i + 0.5) / W + (D[n] - A[n]) * (j + 0.5) / H);
    if (occ.some((planes) => hidden(cam.eye, point, planes))) return null;
    return hex(...[0, 1, 2].map((n) => p[n] * tint[n] / 255 * k));
  };
  const paint = new Map();
  for (let j = 0; j < H; j++) for (let i = 0; i < W;) {
    const c = colour(i, j);
    let n = i + 1;
    while (n < W && colour(n, j) === c) n++;
    if (c) paint.set(c, (paint.get(c) ?? '') + `M${at(i, j)}L${at(n, j)}L${at(n, j + 1)}L${at(i, j + 1)}Z`);
    i = n;
  }
  return [...paint].map(([c, path]) => `<path fill="${c}" stroke="${c}" stroke-width="0.6" d="${path}"/>`).join('');
}
/** The player's head as a display entity: cube plus hat layer, turned about its own centre. */
function headCube(cam, cy, side, yaw) {
  const h = side / 2, turn = ([x, y, z]) => [x * Math.cos(yaw) + z * Math.sin(yaw), y, -x * Math.sin(yaw) + z * Math.cos(yaw)];
  return skinBox(cam, turn, [-h, cy - h, -h], [h, cy + h, h], [0, 0, 8, 8, 8]) + skinBox(cam, turn, [-h, cy - h, -h], [h, cy + h, h], [32, 0, 8, 8, 8], side / 16);
}

// ── Achievement toasts ──────────────────────────────────────────────────────
// Vanilla's toast shows the frame's own header and the advancement title. It never shows the description. A title
// of two lines (<newline>) shows the header first, then fades to both lines.
export function toasts() {
  const W = 1600, H = 830, dur = 16, S = 4, GX = 48, GY = 92, GW = 1000, GH = 592;
  const d = doc(W, H, 'Achievement toasts: a private advancement popup with a task, goal or challenge header, your title and any item as the icon. A two line title shows both of your own lines.', dur);
  d.add(card(W, H));
  d.add(d.text('Top right of the screen', GX, 70, { ...eyebrow, fill: C.brand }), d.text('join.toast', GX + GW, 70, { ...code, fill: C.meta, anchor: 'end' }));
  d.add(rect(GX, GY, GW, GH, C.game, 16), view(GX, GY, GW, GH - 12, world(GX, GY, GW, GH)), crosshair(GX + GW / 2, 390), hotbar(GX + GW / 2, 580, 4, true));
  const bg = texture('gui/sprites/toast/advancement');
  const toast = (icon) => flat(bg, 0, 0, S) + item(icon, 8 * S, 8 * S, S);
  const line = (spans, y, opts = {}) => d.mc(spans, 30 * S, y * S, { s: S, shadow: false, ...opts });
  const rainbow = [...'This is a toast!'].map((c, i) => [c, ['#ff5555', '#ffaa00', '#ffff55', '#55ff55', '#55ffff', '#5599ff', '#aa66ff', '#ff55ff'][Math.floor(i / 2) % 8]]);
  const blend = [...'NeON'].map((c, i) => [c, ['#55ff55', '#55ffaa', '#55ccff', '#7788ff'][i]]);
  const kinds = [
    { frame: 'TASK', header: 'Advancement Made!', colour: MC.yellow, icon: 'diamond', title: 'Welcome, xHue!' },
    { frame: 'GOAL', header: 'Goal Reached!', colour: MC.yellow, icon: 'emerald', title: 'Daily reward ready' },
    { frame: 'CHALLENGE', header: 'Challenge Complete!', colour: '#ff88ff', icon: 'nether_star', title: 'Launch event live' },
    { frame: 'TASK', header: 'Advancement Made!', colour: MC.yellow, icon: 'netherite_ingot', two: true },
  ];
  kinds.forEach((k, i) => {
    const age = (t) => t - i * 4 - 0.2;
    // Slides in from the right edge of the game view and back out.
    const x = (t) => GX + GW - 160 * S * (inOut(span(age(t), 0, 0.6)) - inOut(span(age(t), 3.2, 0.6)));
    const header = line([[k.header, k.colour]], 7) + (k.two ? '' : line([[k.title, MC.white]], 18));
    const body = k.two
      ? d.move(header, { opacity: (t) => 1 - span(age(t), 1.3, 0.25) })
        + d.move(line(blend, 7, { bold: true, italic: true }) + line(rainbow, 18), { opacity: (t) => span(age(t), 1.55, 0.25) })
      : header;
    d.add(d.move(toast(k.icon) + body, { pos: (t) => [x(t), GY] }));
  });
  // The toast slides in from the edge of the game view; this covers the part still outside it. (A nested <svg>
  // would clip too, but it keeps its own animation clock.)
  d.add(rect(GX + GW, GY, W - GX - GW, GH, '#ffffff'), rect(W - 2, GY, 2, GH, C.border));
  kinds.forEach((k, i) => {
    const age = (t) => t - i * 4 - 0.2;
    const y = GY + i * 150, on = (t) => win(age(t), 0, 3.5, 0.25);
    d.add(box(1072, y, 480, 142), glow(d, 1072, y, 480, 142, on), item(k.icon, 1100, y + 39, 4));
    d.add(d.text(k.two ? 'Two lines of your own' : `"${k.header}"`, 1188, y + 58, { ...eyebrow, size: 26 }));
    d.add(d.text(k.two ? 'title: "NeON<newline>..."' : `frame: ${k.frame}`, 1188, y + 100, { ...code, fill: C.brand }));
  });
  heading(d, 'ACHIEVEMENT TOASTS', 'On join or from any announcement. Any item as the icon. Needs PacketEvents.', 750);
  return { name: 'toasts', d, duration: dur, start: 2.2 };
}

// ── Announcements ───────────────────────────────────────────────────────────
// Laid out like a video editor: a monitor that plays the server, an inspector for the entry on air, and a dock that
// is either the timeline or announcements.yml. The clips morph into their own blocks of the file and back, because
// they are the same data. Entry names and fields follow the bundled announcements.yml and the action parser.
const ACTIONS = ['chat', 'title', 'actionbar', 'bossbar', 'toast', 'hologram', 'sound', 'firework'];
const LANES = [['Sequential', 'in order'], ['Random', 'shuffled gap'], ['Scheduled', 'on the clock'], ['Rotations', 'own timers']];
// at/end are timeline seconds; the playhead covers two of them per second of the loop.
const CLIPS = [
  { at: 0.4, end: 3.2, lane: 0, key: 'tip-rotation', acts: ['chat', 'sound'], rule: 'every 00:05:00' },
  { at: 1.8, end: 3.4, lane: 3, key: 'server-tips', acts: ['chat'], rule: 'every 00:05:00', quiet: true },
  { at: 3.4, end: 6.4, lane: 0, key: 'motd-title', acts: ['title', 'bossbar'], rule: 'every 00:05:00' },
  { at: 6.4, end: 9.0, lane: 1, key: 'fortune-cookie', acts: ['actionbar', 'sound'], rule: '10 to 30 minutes' },
  { at: 9.0, end: 12.4, lane: 2, key: 'launch-event', acts: ['bossbar', 'hologram', 'sound', 'firework'], rule: 'DATETIME, once' },
  { at: 12.4, end: 15.6, lane: 3, key: 'vip-perks', acts: ['chat', 'toast', 'sound'], rule: 'permission: example.vip' },
  { at: 13.2, end: 15.0, lane: 1, key: 'random-fact', acts: ['chat'], rule: '10 to 30 minutes', quiet: true },
];
// announcements.yml. A line starting with @name opens that clip's block; @ alone closes it.
const FILE = `SEQUENTIAL:
  interval: "00:05:00"
  announcements:
@tip-rotation
    - key: "tip-rotation"
      actions:
        chat:
          value:
            - "&eTip » &7Use &a/rtp &7to explore."
        sound:
          value: "ui.toast.challenge_complete"
@motd-title
    - key: "motd-title"
      actions:
        title:
          title: "<gradient:#ff9900:#ffd500>Welcome to NeON</gradient>"
          subtitle: "&7Enjoy your stay!"
          durationTicks: 60
        bossbar:
          value: "&6Have fun!"
          color: "YELLOW"
@
RANDOM:
  minInterval: "00:10:00"
  maxInterval: "00:30:00"
  announcements:
@fortune-cookie
    - key: "fortune-cookie"
      actions:
        actionbar:
          value: "&dYour fortune » &fGood things ahead"
        sound:
          value: "entity.player.levelup"
@random-fact
    - key: "random-fact"
      actions:
        chat:
          value:
            - "&bDid you know? &fBeds set spawn."
@
SCHEDULE:
  announcements:
@launch-event
    - key: "launch-event"
      schedule:
        - type: DATETIME
          datetime: "2027-06-01T12:00:00"
      actions:
        bossbar:
          value: "&cLaunch Event Live!"
          color: "RED"
        hologram:
          value:
            - "&c&lLaunch Event"
            - "&7Right now!"
        sound:
          value: "entity.ender_dragon.growl"
        firework:
          colors: ["#FFD700", "#FF55FF"]
@
ROTATIONS:
@server-tips
  - name: "server-tips"
    interval: "00:05:00"
    announcements:
      - key: "welcome-tip"
        actions:
          chat:
            value: ["&6Welcome, %player%!"]
@vip-perks
  - name: "vip-perks"
    interval: "00:15:00"
    permission: "example.vip"
    announcements:
      - key: "vip-reminder"
        actions:
          chat:
            value: ["&dVIP » &fYour perks are ready."]
          toast:
            title: "VIP unlocked"
            icon: "minecraft:nether_star"
            frame: "CHALLENGE"
          sound:
            value: "ui.toast.challenge_complete"`;

export function announcements() {
  const W = 1600, H = 1304, dur = 20;
  const d = doc(W, H, 'An announcements timeline that turns into announcements.yml: each clip becomes its own block of the file, the editor scrolls through the entries while the game plays them, and the blocks become clips again.', dur);
  d.add(card(W, H));
  const MX = 48, MY = 92, MW = 1056, MH = 594, mid = MX + MW / 2;
  // The loop: the timeline plays (0 to 8), morphs into the file, the file scrolls, rewinds and morphs back.
  const OUT = 8, IN = 18.7, MORPH = 1.0;
  const editor = [['tip-rotation', 9.2], ['motd-title', 10.9], ['fortune-cookie', 12.6], ['launch-event', 14.3], ['vip-perks', 16.0]];
  const EDIT_END = 17.7;
  const clip = (key) => CLIPS.find((c) => c.key === key);
  const windows = (key) => {
    const c = clip(key), e = editor.findIndex(([k]) => k === key);
    return [[c.at / 2, c.end / 2], ...(e < 0 ? [] : [[editor[e][1], editor[e + 1]?.[1] ?? EDIT_END]])];
  };
  /** Opacity while an entry is on air, in either view. */
  const on = (key, fade = 0.2) => (t) => Math.max(...windows(key).map(([a, b]) => win(t, a, b - fade, fade)));
  /** The window an entry is in, or was last in. */
  const last = (key, t) => windows(key).filter(([a]) => a <= t).at(-1) ?? [1e9, 1e9];
  const since = (key, t) => t - last(key, t)[0];
  const rise = (key, px) => (t) => [0, px * (1 - outExpo(span(since(key, t), 0, 0.5)))];

  d.add(`<clipPath id="mon"><rect x="${MX}" y="${MY}" width="${MW}" height="${MH}" rx="14"/></clipPath>`);
  d.add(d.text('Announcements', MX, 68, { ...eyebrow, fill: C.brand }), d.text('One file. Two ways to see it.', W - MX, 68, { ...note, size: 22, fill: C.meta, anchor: 'end' }));

  // ── Monitor ──
  d.add(rect(MX, MY, MW, MH, C.game, 14), view(MX, MY, MW, MH - 14, world(MX, MY, MW, MH)));
  d.add(crosshair(mid, MY + 310), hotbar(mid, MY + MH - 78, 3.4, true));

  const chat = [
    ['tip-rotation', [['Tip » ', MC.yellow], ['Use ', MC.gray], ['/rtp ', MC.green], ['to explore.', MC.gray]]],
    ['server-tips', [['Welcome, xHue!', MC.gold]]],
    ['vip-perks', [['VIP » ', MC.pink], ['Your perks are ready.', MC.white]]],
    ['random-fact', [['Did you know? ', MC.aqua], ['Beds set spawn.', MC.white]]],
  ].flatMap(([key, spans]) => windows(key).map(([at], i) => ({ at, clear: i ? EDIT_END : OUT - 0.2, spans })));
  chat.forEach((line) => {
    const w = mcWidth(line.spans.map((s) => s[0]).join('')) * 3;
    const lift = (t) => chat.filter((o) => o.clear === line.clear && o.at > line.at).reduce((a, o) => a + outExpo(span(t, o.at, 0.5)), 0) * 30;
    d.add(d.move(rect(MX + 12, 0, w + 14, 30, '#000000', 0, 'fill-opacity="0.55"') + d.mc(line.spans, MX + 18, 3, { s: 3 }),
      { pos: (t) => [-24 * (1 - outExpo(span(t, line.at, 0.5))), MY + 372 - lift(t)], opacity: (t) => Math.min(span(t, line.at, 0.2), 1 - span(t, line.clear, 0.35)) }));
  });

  const blend = [...'Welcome to NeON'].map((ch, i) => [ch, ['#ff9900', '#ffa600', '#ffb300', '#ffc000', '#ffcd00', '#ffd500'][Math.floor(i / 2.6)]]);
  d.add(d.move(d.mc(blend, mid, MY + 176, { s: 6, anchor: 'middle' }) + d.mc([['Enjoy your stay!', MC.gray]], mid, MY + 254, { s: 3, anchor: 'middle' }),
    { opacity: on('motd-title', 0.3), pos: rise('motd-title', 18) }));

  const boss = (key, spans, colour) => {
    const bw = 182 * 3, x = mid - bw / 2, y = MY + 56;
    const left = (t) => { const [a, b] = last(key, t); return 1 - span(t, a + 0.15, b - a - 0.15); };
    d.add(d.move(d.mc(spans, mid, y - 32, { s: 3, anchor: 'middle' }) + rect(x, y, bw, 15, '#27272a')
      + d.shape('rect', { x, y, height: 15, fill: colour }, { width: (t) => Math.max(0.01, bw * left(t)) })
      + Array.from({ length: 5 }, (_, i) => rect(x + (i + 1) * bw / 6, y, 3, 15, '#000000', 0, 'fill-opacity="0.35"')).join(''),
      { opacity: on(key), pos: rise(key, -16) }));
  };
  boss('motd-title', [['Have fun!', MC.gold]], MC.yellow);
  boss('launch-event', [['Launch Event Live!', MC.red]], MC.red);

  d.add(d.move(d.mc([['Your fortune » ', MC.pink], ['Good things ahead', MC.white]], mid, MY + MH - 168, { s: 3, anchor: 'middle' }),
    { opacity: on('fortune-cookie'), pos: rise('fortune-cookie', 16) }));

  d.add(d.move(d.move(textDisplay(d, [[['Launch Event', MC.red]], [['Right now!', MC.gray]]], 4), { scale: (t) => 0.6 + 0.4 * outBack(span(since('launch-event', t), 0.05, 0.55)) }),
    { pos: (t) => [mid - 250, MY + 250 - 14 * span(since('launch-event', t), 0, 1.8)], opacity: on('launch-event') }));
  [[mid + 230, MY + 190, 0.1, '#ffd700'], [mid + 330, MY + 270, 0.4, '#ff55ff'], [mid + 170, MY + 290, 0.7, '#ffd700']].forEach(([cx, cy, delay, colour], b) => {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + b, reach = i % 2 ? 62 : 96;
      const life = (t) => span(since('launch-event', t), delay, 0.95);
      d.add(d.move(rect(-4, -4, 8, 8, colour), {
        pos: (t) => [cx + Math.cos(a) * reach * outExpo(life(t)), cy + Math.sin(a) * reach * outExpo(life(t)) + 34 * life(t) ** 2],
        opacity: (t) => Math.min(life(t) * 12, 1) * (1 - life(t) ** 2),
      }));
    }
  });

  const TS = 2.8;
  const slide = (t) => { const [a, b] = last('vip-perks', t); return inOut(span(t, a + 0.05, 0.45)) - inOut(span(t, b - 0.4, 0.4)); };
  d.add(`<g clip-path="url(#mon)">${d.move(flat(texture('gui/sprites/toast/advancement'), 0, 0, TS) + item('nether_star', 8 * TS, 8 * TS, TS)
    + d.mc([['Challenge Complete!', '#ff88ff']], 30 * TS, 7 * TS, { s: TS, shadow: false }) + d.mc([['VIP unlocked', MC.white]], 30 * TS, 18 * TS, { s: TS, shadow: false }),
    { pos: (t) => [MX + MW - 160 * TS * slide(t), MY], opacity: (t) => (slide(t) > 0.001 ? 1 : 0) })}</g>`);

  // ── Inspector ──
  const IX = 1120, IW = 432;
  d.add(box(IX, MY, IW, MH), d.text('ON AIR', IX + 28, MY + 38, { family: 'inter', wght: 600, size: 18, track: 0.1, fill: C.meta }));
  d.add(d.move(rect(IX + IW - 44, MY + 24, 14, 14, C.brand, 7), { opacity: (t) => 0.35 + 0.65 * Math.abs(Math.cos(Math.PI * t)) }));
  ACTIONS.forEach((a, i) => {
    const y = MY + 208 + i * 46;
    d.add(rect(IX + 28, y - 30, IW - 56, 1, C.border), d.text(a, IX + 28, y, { ...code, size: 20, fill: C.muted }), rect(IX + IW - 68, y - 16, 40, 20, C.border, 10), rect(IX + IW - 66, y - 14, 16, 16, '#ffffff', 8));
  });
  const busy = (t) => Math.max(...CLIPS.filter((c) => !c.quiet).map((c) => on(c.key)(t)));
  d.add(d.move(d.text('Idle', IX + 28, MY + 92, { family: 'tight', wght: 600, size: 40, track: -0.02, fill: C.muted }) + d.text('Waiting for the next entry', IX + 28, MY + 132, { ...note, size: 22, fill: C.muted }), { opacity: (t) => 1 - busy(t) }));
  CLIPS.filter((c) => !c.quiet).forEach((c) => {
    let s = d.text(c.key, IX + 28, MY + 92, { family: 'tight', wght: 600, size: 40, track: -0.02 })
      + d.text(LANES[c.lane][0], IX + 28, MY + 132, { ...note, size: 22, wght: 600, fill: C.brand })
      + d.text(c.rule, IX + IW - 28, MY + 132, { ...code, size: 19, fill: C.meta, anchor: 'end' });
    c.acts.forEach((a) => {
      const y = MY + 208 + ACTIONS.indexOf(a) * 46;
      s += rect(IX + 28, y - 22, 140, 30, '#fafafa') + d.text(a, IX + 28, y, { ...code, size: 20 }) + rect(IX + IW - 68, y - 16, 40, 20, C.brand, 10) + rect(IX + IW - 46, y - 14, 16, 16, '#ffffff', 8);
    });
    d.add(d.move(s, { opacity: on(c.key) }));
  });

  // ── Transport, with the view switch ──
  const TY = 706;
  d.add(rect(MX, TY, W - 2 * MX, 52, C.game, 12), `<path d="M${MX + 24} ${TY + 16}l18 10l-18 10z" fill="#ffffff"/>`);
  const tc = { ...digits, size: 24, fill: '#ffffff' };
  const tcw = d.measure('00:00:', tc);
  d.add(d.text('00:00:', MX + 68, TY + 34, tc));
  for (let k = 0; k < dur; k++) d.add(d.move(d.text(String(k).padStart(2, '0') + ':', MX + 68 + tcw, TY + 34, tc), { opacity: (t) => (Math.floor(t + 1e-6) % dur === k ? 1 : 0) }));
  for (let k = 0; k < FPS; k++) d.add(d.move(d.text(String(k).padStart(2, '0'), MX + 68 + tcw + d.measure('00:', tc), TY + 34, { ...tc, fill: C.muted }), { opacity: (t) => (Math.round(t * FPS) % FPS === k ? 1 : 0) }));
  const inFile = (t) => inOut(span(t, OUT, 0.45)) - inOut(span(t, IN, 0.45));
  const TAB = 230, TABX = 800 - TAB, tab = { ...note, size: 20, wght: 600, anchor: 'middle' };
  d.add(rect(TABX - 4, TY + 7, TAB * 2 + 8, 38, '#27272a', 10));
  d.add(d.move(rect(TABX, TY + 11, TAB, 30, '#ffffff', 7), { pos: (t) => [TAB * inFile(t), 0] }));
  ['Timeline', 'announcements.yml'].forEach((label, i) => {
    const active = (t) => (i ? inFile(t) : 1 - inFile(t));
    d.add(d.text(label, TABX + TAB * (i + 0.5), TY + 33, { ...tab, fill: C.muted }));
    d.add(d.move(d.text(label, TABX + TAB * (i + 0.5), TY + 33, { ...tab, fill: C.ink }), { opacity: active }));
  });
  const sounds = CLIPS.filter((c) => c.acts.includes('sound')).flatMap((c) => windows(c.key));
  const level = (t) => Math.max(0, ...sounds.map(([a]) => (t < a ? 0 : Math.exp(-3 * (t - a)))));
  for (let i = 0; i < 26; i++) {
    d.add(rect(1270 + i * 10, TY + 20, 6, 12, '#3f3f46'));
    d.add(d.move(rect(1270 + i * 10, TY + 20, 6, 12, i > 20 ? '#ff5555' : '#55ff55'), { opacity: (t) => (level(t) * (0.85 + 0.15 * Math.sin(t * 37 + i)) > (i + 1) / 27 ? 1 : 0) }));
  }

  // ── The dock ──
  const GX = 260, GW = W - MX - GX, RY = 772, LY = 806;
  const X = (T) => GX + (T / 16) * GW;
  const PAD = 10, BAR = 22, CHIP = 24, GAP = 6, AUDIO_H = 58;
  // Lucide icons (ISC licence), 24-unit grid, drawn at 15px. Each action gets its own glyph.
  const ICON = {
    chat: '<path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/>',
    title: '<path d="M12 4v16"/><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M9 20h6"/>',
    actionbar: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 15h18"/>',
    bossbar: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    toast: '<path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"/><path d="M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"/><path d="M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"/><path d="M4 22h16"/><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/><path d="M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"/>',
    hologram: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
    sound: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
    firework: '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/>',
  };
  const icon = (name, x, y, color) => `<g transform="translate(${x} ${y}) scale(${15 / 24})" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</g>`;
  // A chip is icon, full action name and padding, measured from the real text.
  const chipW = (a) => 10 + 15 + 6 + d.measure(a, { ...note, size: 16, wght: 600 }) + 10;
  // Actions run together when their clip starts (the plugin runs a clip's action list in one pass). Each clip lays its
  // chips out left to right and wraps to a second row only when it is too short for them.
  const placed = (c) => {
    const out = []; let row = 0, cx = X(c.at) + 2;
    c.acts.forEach((a) => {
      const w = chipW(a);
      if (cx > X(c.at) + 2 && cx + w > X(c.end) + 2) { row++; cx = X(c.at) + 2; }
      out.push({ a, x: cx, row, w }); cx += w + GAP;
    });
    return out;
  };
  const rows = [0, 1, 2, 3].map((lane) => Math.max(1, ...CLIPS.filter((c) => c.lane === lane).map((c) => Math.max(0, ...placed(c).map((p) => p.row)) + 1)));
  const LANE_H = [...rows.map((n) => PAD + BAR + GAP + n * CHIP + (n - 1) * GAP + PAD), AUDIO_H];
  const LANE_Y = LANE_H.map((_, i) => LY + LANE_H.slice(0, i).reduce((a, b) => a + b, 0));
  const DH = LY - RY + LANE_H.reduce((a, b) => a + b, 0);
  d.add(`<clipPath id="dock"><rect x="${MX + 2}" y="${RY + 2}" width="${W - 2 * MX - 4}" height="${DH - 4}" rx="11"/></clipPath>`);
  d.add(rect(MX, RY, W - 2 * MX, DH, '#fafafa', 12, `stroke="${C.border}" stroke-width="2"`));

  // The file, parsed into lines and clip blocks.
  const lines = [], blocks = {};
  let open = null;
  for (const raw of FILE.split('\n')) {
    if (raw.startsWith('@')) { open = raw.slice(1) || null; if (open) blocks[open] = [lines.length, 0]; continue; }
    if (open) blocks[open][1]++;
    lines.push(raw);
  }
  const EL = 33, TOP = RY + 14, EX = 150, EW = 1270;
  const lineY = (i) => TOP + i * EL;
  const maxScroll = lines.length * EL - (DH - 28);
  const stops = [[0, 0], ...editor.map(([key, at]) => [at, clamp((blocks[key][0] - 1) * EL, 0, maxScroll)]), [EDIT_END, 0]];
  const scroll = (t) => stops.reduce((from, [at, to], i) => (i ? from + (to - from) * inOut(span(t, at, i === stops.length - 1 ? 0.9 : 0.75)) : 0), 0);

  // Timeline chrome: steps back while the file is open.
  const chrome = (t) => 1 - inOut(span(t, OUT + 0.05, 0.4)) + inOut(span(t, IN + 0.55, 0.4));
  // Lit states cut hard, like Minecraft's own HUD, instead of fading.
  const playing = (c) => (t) => { const [s, e] = windows(c.key)[0]; return t >= s && t < e - 0.1 ? 1 : 0; };
  const totalActions = CLIPS.reduce((n, c) => n + c.acts.length, 0);

  let tl = rect(GX - 8, RY + 2, 1, DH - 4, C.border);
  tl += d.text(`${totalActions} actions · ${CLIPS.length} clips`, MX + 18, RY + 22, { ...note, size: 16, fill: C.meta });
  for (let k = 0; k <= 64; k++) {
    const x = X(k / 4), major = k % 8 === 0, mid = k % 4 === 0, h = major ? 12 : mid ? 8 : 4;
    tl += rect(Math.min(x, W - MX - 2), RY + 34 - h, 1.5, h, C.muted);
    if (major && k < 64) tl += d.text(`00:${String(k / 4).padStart(2, '0')}`, x + 6, RY + 20, { ...digits, size: 15, fill: C.meta });
  }
  // Track headers: a colour key, the lane's name and rule, and an LED that lights while one of its clips is on air.
  [...LANES, ['Audio', 'sound actions']].forEach(([name, rule], i) => {
    const y = LANE_Y[i];
    const members = CLIPS.filter((c) => (i < 4 ? c.lane === i : c.acts.includes('sound')));
    const active = (t) => Math.max(0, ...members.map((c) => playing(c)(t)));
    tl += rect(MX + 2, y, W - 2 * MX - 4, 1, C.border)
      + rect(MX + 18, y + 14, 14, 14, i === 4 ? C.ink : C.brand, 3)
      + d.text(name, MX + 44, y + 27, { ...note, size: 20, wght: 600 })
      + d.text(rule, MX + 44, y + 49, { ...note, size: 16, fill: C.meta })
      + rect(GX - 34, y + 14, 14, 14, C.border, 4)
      + d.move(rect(GX - 34, y + 14, 14, 14, C.brand, 4), { opacity: active });
  });
  // Clip bars, each with its action chips. Chips are white outlines until their clip is on air, then fill brand.
  CLIPS.forEach((c) => {
    const x = X(c.at) + 2, w = X(c.end) - X(c.at) - 4, y = LANE_Y[c.lane] + PAD;
    tl += rect(x, y, w, BAR, '#ede9fe', 5)
      + d.text(c.key, x + 8, y + 15.5, { ...note, size: 15, wght: 600, fill: C.ink })
      + d.move(rect(x, y, w, BAR, C.brand, 5) + d.text(c.key, x + 8, y + 15.5, { ...note, size: 15, wght: 600, fill: '#ffffff' }), { opacity: playing(c) });
    placed(c).forEach(({ a, x: cx, row, w: cw }) => {
      const cy = LANE_Y[c.lane] + PAD + BAR + GAP + row * (CHIP + GAP);
      const chip = (fill, iconC, textC, extra) => rect(0, 0, cw, CHIP, fill, CHIP / 2, extra)
        + icon(a, 10, 4.5, iconC)
        + d.text(a, 31, 18, { ...note, size: 16, wght: 600, fill: textC });
      tl += `<g transform="translate(${cx} ${cy})">`
        + d.move(chip('#ffffff', C.brand, C.ink, `stroke="${C.border}" stroke-width="1.5"`), { opacity: (t) => 1 - playing(c)(t) })
        + d.move(chip(C.brand, '#ffffff', '#ffffff', ''), { opacity: playing(c) })
        + '</g>';
    });
  });
  // Audio: each sound clip is a badge with a live waveform, and beneath it the sound key that announcements.yml plays.
  // The waveform starts when the clip does and decays with the sound it shows; the key lights while the clip is on air.
  const soundOf = (key) => FILE.slice(FILE.indexOf(`"${key}"`)).match(/sound:\s*\n\s*value: "([^"]+)"/)[1];
  const BADGE_W = 172, BADGE_H = 24, BARS = 20;
  CLIPS.filter((c) => c.acts.includes('sound')).forEach((c) => {
    const x = X(c.at) + 2, y = LANE_Y[4] + 6, fire = c.at / 2, on = playing(c), yc = y + BADGE_H / 2;
    const bx = x + 34, pitch = (BADGE_W - 46) / BARS, top = BADGE_H - 8;
    // Each bar rises to its own phase of the decay, then settles to a hairline.
    const level = (t, k) => {
      const tau = t - fire;
      if (tau < 0) return 0;
      const env = Math.exp(-tau / 0.4), wob = 0.5 + 0.5 * Math.sin(tau * 2 * Math.PI * (1.6 + (k % 5) * 0.37) + k * 1.3);
      return env * (0.2 + 0.8 * wob);
    };
    const flat = Array.from({ length: BARS }, (_, k) => rect(bx + k * pitch, yc - 1.5, 2.5, 3, C.muted, 1.25)).join('');
    const live = Array.from({ length: BARS }, (_, k) => {
      // Whole pixels: a bar only moves when it crosses a pixel, so still bars cost the encoder nothing.
      const hgt = (t) => Math.round(3 + (top - 3) * level(t, k));
      return d.shape('rect', { x: bx + k * pitch, width: 2.5, rx: 1.25, fill: '#ffffff' }, { y: (t) => Math.round(yc - hgt(t) / 2), height: hgt });
    }).join('');
    const badge = (fill, extra, iconC) => rect(x, y, BADGE_W, BADGE_H, fill, BADGE_H / 2, extra) + icon('sound', x + 9, y + 4.5, iconC);
    const key = soundOf(c.key), by = y + BADGE_H + 16;
    tl += d.move(badge('#ffffff', `stroke="${C.border}" stroke-width="1.5"`, C.brand) + flat, { opacity: (t) => 1 - on(t) })
      + d.move(badge(C.brand, '', '#ffffff') + live, { opacity: on })
      + d.move(d.text(key, x + 2, by, { ...note, size: 15, wght: 500, fill: C.meta }), { opacity: (t) => 1 - on(t) })
      + d.move(d.text(key, x + 2, by, { ...note, size: 15, wght: 600, fill: C.ink }), { opacity: on });
  });
  d.add(d.move(tl, { opacity: chrome, pos: (t) => [-28 * (1 - chrome(t)), 0] }));

  // The file's chrome: gutter, minimap and the code, which scrolls as one group.
  const shown = (t) => inOut(span(t, OUT + 0.35, 0.45)) - inOut(span(t, IN, 0.3));
  const indent = (l) => l.length - l.trimStart().length;
  const paint = (l) => {
    const text = l.trimStart(), size = { family: 'inter', wght: 500, size: 21 };
    const x = EX + indent(l) * 15;
    if (!indent(l)) return d.text(text, x, 0, { ...size, wght: 700 });
    const m = text.match(/^(- )?([A-Za-z]+:)(.*)$/);
    if (!m) return d.text(text, x, 0, { ...size, fill: C.body });
    return d.text([[(m[1] ?? '') + m[2], C.brand], [m[3], C.ink]], x, 0, size);
  };
  // A block's background takes over from the morphing clip once it lands, and hands back before the return.
  const landed = (t) => inOut(span(t, OUT + 1.05, 0.2)) - inOut(span(t, IN - 0.15, 0.15));
  let body = '';
  Object.entries(blocks).forEach(([key, [a, n]]) => {
    body += d.move(rect(EX + 14, lineY(a) - 1, EW - 14, n * EL - 4, '#f5f3ff', 9), { opacity: landed });
    if (editor.some(([k]) => k === key)) body += d.move(rect(EX + 14, lineY(a) - 1, EW - 14, n * EL - 4, '#ede9fe', 9) + rect(EX + 14, lineY(a) - 1, 5, n * EL - 4, C.brand, 2),
      { opacity: (t) => { const [s, e] = windows(key)[1]; return win(t, s, e - 0.2, 0.25); } });
  });
  lines.forEach((l, i) => {
    const row = d.text(String(i + 1), EX - 34, 0, { family: 'inter', wght: 400, size: 17, fill: C.muted, anchor: 'end' }) + (l ? paint(l) : '');
    const placed = `<g transform="translate(0 ${lineY(i) + 22})">${row}</g>`;
    // The first screenful cascades in; lines further down only appear by scrolling.
    body += i < 12 ? d.move(placed, { pos: (t) => [26 * (1 - outExpo(span(t, OUT + 0.75 + i * 0.035, 0.6))) * (t < IN ? 1 : 0), 0], opacity: (t) => inOut(span(t, OUT + 0.75 + i * 0.035, 0.3)) - inOut(span(t, IN, 0.25)) })
      : d.move(placed, { opacity: shown });
  });
  // Minimap: one dash per line, the clip blocks tinted, and the part on screen framed.
  const mx = W - MX - 108, my = RY + 16, mh = (DH - 32) / lines.length;
  let mini = '';
  Object.values(blocks).forEach(([a, n]) => { mini += rect(mx - 6, my + a * mh, 96, n * mh - 1, '#ede9fe', 2); });
  lines.forEach((l, i) => { mini += rect(mx + indent(l) * 3, my + i * mh + 1, Math.min(84 - indent(l) * 3, l.trim().length * 1.7), Math.max(2, mh - 2.4), indent(l) ? C.muted : C.ink, 1); });
  mini += d.shape('rect', { x: mx - 10, width: 104, height: (DH - 28) / EL * mh, rx: 4, fill: C.brand, 'fill-opacity': 0.1, stroke: C.brand, 'stroke-width': 2 }, { y: (t) => my + (scroll(t) / EL) * mh });
  const tidy = d.move(mini, { opacity: shown, pos: (t) => [24 * (1 - shown(t)), 0] });

  // Clips that become blocks. They are clipped to the dock, so those for lines further down fly off into the file.
  const stagger = (t, i) => inOut(span(t, OUT + i * 0.055, MORPH - 0.2)) - inOut(span(t, IN + i * 0.04, MORPH - 0.1));
  const order = [...CLIPS].sort((a, b) => blocks[a.key][0] - blocks[b.key][0]);
  let morph = '';
  order.forEach((c, i) => {
    const [a, n] = blocks[c.key];
    const from = { x: X(c.at) + 2, y: LANE_Y[c.lane] + PAD, w: X(c.end) - X(c.at) - 4, h: BAR };
    const to = { x: EX + 14, y: lineY(a) - 1, w: EW - 14, h: n * EL - 4 };
    const lerp = (k) => (t) => from[k] + (to[k] - from[k]) * stagger(t, i);
    // The morphing block hands over to the one in the file once it has landed.
    morph += d.move(d.shape('rect', { rx: 9, fill: '#ede9fe' }, { x: lerp('x'), y: lerp('y'), width: lerp('w'), height: lerp('h'), 'fill-opacity': (t) => 1 - 0.45 * stagger(t, i) }),
      { opacity: (t) => 1 - inOut(span(t, OUT + 1.05, 0.2)) + inOut(span(t, IN - 0.15, 0.15)) });
    const name = d.text(c.key, 8, 15, { ...note, size: 14, wght: 600, fill: C.ink });
    // The name rides to where the file spells it, growing to the code's size, and dissolves into the text there.
    const line = lines[a], grow = 21 / 14;
    const prefix = line.trimStart().split('"')[0] + '"';
    const land = { x: EX + indent(line) * 15 + d.measure(prefix, { family: 'inter', wght: 500, size: 21 }) - 8 * grow, y: lineY(a) + 22 - 15 * grow };
    const way = (from0, to0) => (t) => from0 + (to0 - from0) * stagger(t, i);
    const gone = (t) => inOut(span(t, OUT + 0.72 + i * 0.055, 0.25)) - inOut(span(t, IN + 0.05 + i * 0.04, 0.25));
    const at = { pos: (t) => [way(from.x, land.x)(t), way(from.y, land.y)(t)] };
    morph += d.move(d.move(rect(0, 0, from.w, from.h, C.brand, 5) + d.text(c.key, 8, 15, { ...note, size: 14, wght: 600, fill: '#ffffff' }), { opacity: playing(c) }), {
      pos: at.pos, opacity: (t) => 1 - inOut(span(t, OUT + 0.05, 0.3)) + inOut(span(t, IN + 0.6, 0.3)),
    });
    morph += d.move(d.move(name, { opacity: (t) => 1 - playing(c)(t), scale: (t) => 1 + (grow - 1) * stagger(t, i) }), { pos: at.pos, opacity: (t) => 1 - gone(t) });
    morph += d.move([0, 1].map((e) => `<path d="M${(from.x + e * from.w).toFixed(1)} ${from.y + from.h - 4}l5 5l-5 5l-5 -5z" fill="${C.ink}"/>`).join(''), { opacity: chrome });
  });
  d.add(`<g clip-path="url(#dock)">${morph}${d.move(body, { pos: (t) => [0, -scroll(t)] })}${tidy}</g>`);

  // Playhead: two timeline seconds per second, gone while the file is open, back at the start.
  d.add(d.move(rect(-1.5, RY + 6, 3, DH - 10, C.brand) + `<path d="M-10 ${RY + 2}h20v10l-10 10l-10 -10z" fill="${C.brand}"/>`,
    { pos: (t) => [X(t < IN ? Math.min(16, t * 2) : 0), 0], opacity: chrome }));

  // A pointer presses the switch before each change of view.
  const rest = [1180, 790], press = [[TABX + TAB * 1.55, TY + 30], [TABX + TAB * 0.55, TY + 30]];
  const move = (t) => {
    const [at, to] = t < 13 ? [OUT, press[0]] : [IN, press[1]];
    const k = inOut(span(t, at - 0.9, 0.8)) - inOut(span(t, at + 0.3, 0.7));
    return [rest[0] + (to[0] - rest[0]) * k, rest[1] + (to[1] - rest[1]) * k];
  };
  const visible = (t) => Math.max(win(t, OUT - 1.0, OUT + 0.6, 0.25), win(t, IN - 1.0, IN + 0.6, 0.25));
  [OUT, IN].forEach((at, i) => d.add(d.move(d.move(`<circle r="22" fill="none" stroke="#ffffff" stroke-width="3"/>`, { scale: (t) => 0.3 + 0.9 * outExpo(span(t, at - 0.08, 0.45)) }),
    { pos: (t) => [press[i][0], press[i][1]], opacity: (t) => (t < at - 0.08 ? 0 : 1 - span(t, at - 0.08, 0.45)) })));
  d.add(d.move(`<path d="M0 0v30l8 -7l6 13l7 -3l-6 -13h11z" fill="#ffffff" stroke="${C.ink}" stroke-width="2.5"/>`, { pos: move, opacity: visible }));

  heading(d, 'ANNOUNCEMENTS', 'Sequential, random, scheduled or rotating. Every entry mixes any of the eight actions.', 1228);
  // 17 fps and 5-bit colour: the flat UI keeps its edges and the file fits the budget (lossy WebP smears these edges).
  return { name: 'announcements', d, duration: dur, start: 4.9, fps: 17, bits: 5 };
}

// ── Heads and sprites in text ───────────────────────────────────────────────
export function heads() {
  const W = 1600, H = 790, dur = 8, S = 4;
  const d = doc(W, H, 'Player heads and resource pack sprites inside ordinary message text, with the config line beside the result in chat.', dur);
  d.add(card(W, H));
  d.add(d.text('You write', 48, 70, { ...eyebrow, fill: C.brand }), d.text('Players see', 760, 70, { ...eyebrow, fill: C.brand }));
  const diamond = texture('block/diamond_block');
  const rows = [
    { raw: '"%player_head% <green>%player% joined"', icon: (x, y) => face(x, y, S), spans: [['xHue joined', MC.green]] },
    { raw: '"<head:skin=mascot> <aqua>Tip: try /rtp"', icon: (x, y) => robot(x, y, S), spans: [['Tip: try /rtp', MC.aqua]] },
    { raw: '"<head:xHue> <gray>Say hi to our new player"', icon: (x, y) => face(x, y, S), spans: [['Say hi to our new player', MC.gray]] },
    { raw: `"<sprite:'minecraft:block/diamond_block'> <gold>Reward"`, icon: (x, y) => flat(diamond, x, y, 2, [0, 0, 16, 16]), spans: [['Reward', MC.gold]] },
  ];
  d.add(rect(760, 92, 792, 456, C.game, 16));
  rows.forEach((r, i) => {
    const y = 92 + i * 116, show = (t) => Math.min(inOut(span(t, 0.3 + i * 0.5, 0.3)), 1 - inOut(span(t, 7.3, 0.4)));
    d.add(box(48, y, 688, 100), d.text(r.raw, 72, y + 57, { ...code, size: 20 }), glow(d, 48, y, 688, 100, (t) => win(t, 0.3 + i * 0.5, 0.9 + i * 0.5, 0.2)));
    d.add(d.move(rect(776, y + 28, 760, 48, '#000000', 0, 'fill-opacity="0.5"') + r.icon(792, y + 36) + d.mc(r.spans, 792 + 11 * S, y + 36, { s: S }), { opacity: show, pos: (t) => [0, 14 * (1 - outExpo(span(t, 0.3 + i * 0.5, 0.6)))] }));
  });
  d.add(d.text('Chat, titles, action bars, announcements and holograms. A head can be a name, a hash, a URL or a skins.yml entry.', W / 2, 606, { ...note, fill: C.body, anchor: 'middle' }));
  d.add(rect(560, 628, 480, 46, C.panel, 23), d.text('NEEDS PAPER 1.21.9 OR NEWER', W / 2, 658, { family: 'inter', wght: 600, size: 22, track: 0.06, anchor: 'middle' }));
  heading(d, 'HEADS IN YOUR MESSAGES', 'On older servers the tag shows nothing and the rest of the line still sends.', 726);
  return { name: 'heads', d, duration: dur, start: 4 };
}

// ── 3D hologram rows ────────────────────────────────────────────────────────
// HologramLayout.place stacks the rows: a text line takes 0.25 blocks, a head, item or block takes its size, and the
// stack is centred on the anchor with the top row first. The camera gives 280 px per block at the anchor, so one
// Minecraft text pixel (the TextDisplay scale) is 0.025 blocks.
const LINE = 0.25, TURN_KEYS = 60;
const ROWS = [
  { text: [['» NeON «', MC.pink]] },
  { head: true, size: 0.4 },
  { text: [['Welcome, xHue', MC.aqua]] },
  { item: 'DIAMOND_SWORD', size: 0.4 },
  { block: 'GRASS_BLOCK', size: 0.3 },
];
const CONFIG = ['- "<light_purple>» NeON «"', '- "[head spin size=0.4]"', '- "Welcome, %player%"', '- "[item DIAMOND_SWORD spin size=0.4]"', '- "[block GRASS_BLOCK float size=0.3 speed=80]"'];
/** Each row's height and midline, in blocks above the anchor, top row first. */
function stack(rows) {
  const height = (r) => (r.text ? LINE : r.size), total = rows.reduce((a, r) => a + height(r), 0);
  let above = 0;
  return rows.map((r) => {
    const h = height(r), mid = total / 2 - above - h / 2;
    above += h;
    return { ...r, h, mid };
  });
}
/** Turns a figure point about the vertical axis, then lifts it to the row's midline. */
const turned = (a, mid) => ([x, y, z]) => [x * Math.cos(a) + z * Math.sin(a), y + mid, -x * Math.sin(a) + z * Math.cos(a)];
/** A text line on its backing, centred on its row. The backing sits one scale below its anchor, hence the + s. */
function plate(d, cam, row) {
  const p = cam([0, row.mid, 0]), s = 0.025 * p.k;
  return `<g transform="translate(${p.x.toFixed(1)} ${(p.y + s).toFixed(1)})">${textDisplay(d, [row.text], s)}</g>`;
}
export function rows() {
  const W = 1600, H = 900, dur = 8, X = 48, GW = 880, GY = 92, GH = 660, BX = 852;
  const d = doc(W, H, 'Hologram lines that hold only a head, item or block token become 3D rows that spin or float between the text lines.', dur);
  d.add(card(W, H));
  d.add(d.text('In the world', X, 70, { ...eyebrow, fill: C.brand }), rect(X, GY, GW, GH, C.game, 16));
  const cam = camera({ cx: X + GW / 2, cy: GY + GH / 2, f: 2240, yaw: 0, elev: 0.2, dist: 8, lift: 0 });
  const placed = stack(ROWS), [lineA, headRow, lineB, swordRow, blockRow] = placed;
  const swordTex = texture('item/diamond_sword'), grassSide = texture('block/grass_block_side'), grassTop = texture('block/grass_block_top');
  // Spin and float share one 4 s cycle (speed=80 ticks), so 60 keys cover it: a key every 6 degrees.
  const key = (t) => Math.round(((t % 4) / 4) * TURN_KEYS) % TURN_KEYS;
  const scene = (k) => {
    const a = (k / TURN_KEYS) * TAU, thick = swordRow.h / 16, hs = swordRow.h / 2, bs = blockRow.h / 2, b = bs;
    const turnSword = turned(a, swordRow.mid), turnBlock = turned(0.7, blockRow.mid + 0.1 * Math.sin(a));
    const swordSolid = solid(turnSword, [-hs, -hs, -thick / 2 - 0.003], [hs, hs, thick / 2 + 0.003]);
    const blockSolid = solid(turnBlock, [-bs, -bs, -bs], [bs, bs, bs]);
    // The item is a sprite a sixteenth of its size thick: four slices, painted far to near, shaded by the side they show.
    const blade = [0, 1, 2, 3].map((i) => {
      const z = (i / 3 - 0.5) * thick;
      return { depth: cam(turnSword([0, 0, z])).z, pts: [[-hs, -hs, z], [hs, -hs, z], [hs, hs, z], [-hs, hs, z]].map(turnSword), shade: 0.65 + 0.35 * i / 3 };
    }).sort((p, q) => p.depth - q.depth).map((s) => texels(cam, s.pts, swordTex, [0, 0, 16, 16], { k: s.shade, twoSided: true, occ: [blockSolid] })).join('');
    const planeFace = (pts, png, shade, tint) => texels(cam, pts.map(turnBlock), png, [0, 0, 16, 16], { k: shade, tint, occ: [swordSolid] });
    return headCube(cam, headRow.mid, headRow.h, a) + blade
      + planeFace([[-b, -b, b], [b, -b, b], [b, b, b], [-b, b, b]], grassSide, 0.85)
      + planeFace([[b, -b, b], [b, -b, -b], [b, b, -b], [b, b, b]], grassSide, 0.65)
      + planeFace([[-b, -b, -b], [-b, -b, b], [-b, b, b], [-b, b, -b]], grassSide, 0.65)
      + planeFace([[-b, b, b], [b, b, b], [b, b, -b], [-b, b, -b]], grassTop, 1, [145, 189, 89]);
  };
  d.add(flipbook(d, dur, key, scene));
  d.add(plate(d, cam, lineA), plate(d, cam, lineB));
  // The row being described lights up in turn: its band in the world, its bracket, and its config line.
  // Five rows of 1.6 s make the 8 s loop.
  const lit = (i) => (t) => win(t, i * 1.6, (i + 1) * 1.6 - 0.2, 0.2);
  placed.forEach((row, i) => {
    const top = cam([0, row.mid + row.h / 2, 0]).y, bot = cam([0, row.mid - row.h / 2, 0]).y;
    const bracket = (stroke, w) => `<path d="M${BX - 10} ${top.toFixed(1)}H${BX}V${bot.toFixed(1)}H${BX - 10}" fill="none" stroke="${stroke}" stroke-width="${w}"/>`;
    d.add(bracket(C.border, 2), d.move(bracket(C.brand, 4), { opacity: lit(i) }),
      d.text(String(row.h), BX + 18, (top + bot) / 2 + 8, { ...code, fill: C.meta }),
      d.move(`<rect x="${X + GW / 2 - 310}" y="${top.toFixed(1)}" width="620" height="${(bot - top).toFixed(1)}" rx="8" fill="none" stroke="${C.brand}" stroke-width="3" stroke-dasharray="10 8"/>`, { opacity: lit(i) }));
  });
  d.add(d.text('join.hologram.value', 952, 70, { ...code, fill: C.meta }), box(952, 92, 600, 372));
  CONFIG.forEach((line, i) => {
    const y = 122 + i * 66;
    d.add(d.move(rect(972, y, 560, 52, C.brand, 10, 'fill-opacity="0.1"'), { opacity: lit(i) }), d.text(line, 992, y + 34, code));
  });
  const facts = [['spin · float · none', 'how it moves'], ['size=0.1 to 3.0', 'height in blocks'], ['speed=10 to 400', 'ticks per cycle'], ['skin= · url= · textures=', 'whose head; default is theirs']];
  facts.forEach(([k2, v], i) => d.add(d.text(k2, 952, 524 + i * 66, { ...code, fill: C.brand }), d.text(v, 952, 554 + i * 66, { ...note, size: 22, fill: C.meta })));
  heading(d, '3D HOLOGRAM ROWS', 'Heads, items and blocks between your lines. Needs HologramLib and PacketEvents.', 814);
  return { name: 'rows', d, duration: dur, start: 0.6, quality: 92 };
}

// ── Named skins ─────────────────────────────────────────────────────────────
export function skins() {
  const W = 1600, H = 860, dur = 8;
  const d = doc(W, H, 'Name a skin once in skins.yml and use it for 3D hologram heads and for inline heads. PNG files upload to MineSkin once and are cached.', dur);
  d.add(card(W, H));
  d.add(d.text('1. Drop in a PNG', 48, 70, { ...eyebrow, fill: C.brand }), d.text('2. Name it', 560, 70, { ...eyebrow, fill: C.brand }), d.text('3. Use it anywhere', 1072, 70, { ...eyebrow, fill: C.brand }));
  d.add(rect(48, 92, 480, 460, C.game, 16), flat(SKIN_PNG, 96, 118, 6), d.text('plugins/NeON/skins/hero.png', 288, 530, { ...code, size: 20, fill: MC.gray, anchor: 'middle' }));
  d.add(box(560, 92, 480, 460), d.text('skins.yml', 592, 136, { ...code, fill: C.meta }));
  d.add(yaml(d, ['skins:', '  hero:', '    source: file', '    value: "hero.png"'], 592, 190, 42));
  d.add(d.text('Uploads once to MineSkin,', 800, 432, { ...note, size: 24, fill: C.body, anchor: 'middle' }), d.text('then comes from the cache.', 800, 466, { ...note, size: 24, fill: C.body, anchor: 'middle' }),
    d.text('API key optional, read from an env var.', 800, 514, { ...note, size: 21, fill: C.meta, anchor: 'middle' }));
  [528, 1040].forEach((x, i) => d.add(d.move(rect(-7, -7, 14, 14, C.brand, 7), { pos: (t) => [x + 32 * ((t + i * 0.5) % 1), 322], opacity: (t) => Math.sin(Math.PI * ((t + i * 0.5) % 1)) })));
  d.add(rect(1072, 92, 480, 460, C.game, 16));
  const cam = camera({ cx: 1312, cy: 250, f: 2000, yaw: 0, elev: 0.3, dist: 8, lift: 0 });
  const snap = (t) => Math.round((((t % 4) / 4) * 360) / 6) % 60;
  d.add(flipbook(d, dur, snap, (k) => headCube(cam, 0, 0.72, k * 6 * DEG)));
  d.add(d.text('[head skin=hero spin]', 1312, 398, { ...code, fill: MC.gray, anchor: 'middle' }));
  d.add(rect(1096, 424, 432, 48, '#000000', 0, 'fill-opacity="0.5"'), face(1112, 432, 4), d.mc([['Hosted by hero', MC.white]], 1156, 432, { s: 4 }));
  d.add(d.text('<head:skin=hero>', 1312, 520, { ...code, fill: MC.gray, anchor: 'middle' }));
  d.add(d.text('Or skip the file. Seven kinds of source:', 48, 620, { ...eyebrow, size: 26 }));
  const sources = ['username', 'hash', 'url', 'textures', 'pack', 'file', 'base64'];
  sources.forEach((s, i) => {
    const x = 48 + i * 216;
    d.add(box(x, 642, 204, 70), d.text(s, x + 102, 685, { ...code, anchor: 'middle' }), glow(d, x, 642, 204, 70, (t) => win((t - i + 8) % 8, 0.1, 0.9, 0.25)));
  });
  heading(d, 'NAMED SKINS', 'A pack skin works in text only. PNG files must be 64×64.', 782);
  return { name: 'skins', d, duration: dur, start: 1.2 };
}

// ── Join potion effects ─────────────────────────────────────────────────────
// Vanilla draws each visible effect as entity_effect particles in that effect's own colour; colours are not blended
// (wiki: "without blending the colors"). Sprites are the eight effect_N textures, tinted. particles: false draws none.
const EFFECT_RGB = { speed: [0x33, 0xeb, 0xff], jump_boost: [0xfd, 0xff, 0x84], night_vision: [0xc2, 0xff, 0x66] };
/** The sprite's colour multiplied by the tint; alpha is kept. */
function tint(png, rgb) {
  const data = Buffer.from(png.data);
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) data[i + k] = Math.round((data[i + k] * rgb[k]) / 255);
  return { width: png.width, height: png.height, data };
}
const rand = (k) => { const s = Math.sin(k * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Bubbles rise over one life of 2 or 4 s; both divide the 8 s loop, so it joins cleanly. Bubbles take each effect's colour in turn. */
function bubbles(d, sets) {
  let out = '';
  for (let i = 0; i < 18; i++) {
    const sprites = sets[i % sets.length];
    const period = i % 3 === 0 ? 4 : 2;
    const x0 = 48 + 1000 * rand(i * 3 + 1), y0 = 92 + 476 * (0.45 + 0.5 * rand(i * 3 + 2));
    const rise = 110 + 170 * rand(i * 3 + 3), phase = rand(i + 40) * period, size = rand(i + 80) > 0.6 ? 4 : 3;
    const life = (t) => ((((t + phase) % period) + period) % period) / period;
    const fade = (p) => Math.sin(Math.PI * p) ** 1.5 * 0.9;
    const frames = Array.from({ length: 8 }, (_, k) => d.move(flat(sprites[k], 0, 0, size), {
      opacity: (t) => { const p = life(t); return Math.floor(p * 8) === k ? fade(p) : 0; },
    })).join('');
    out += d.move(frames, { pos: (t) => { const p = life(t); return [x0 + 12 * Math.sin(TAU * p), y0 - rise * p]; } });
  }
  return out;
}

export function effects() {
  const W = 1600, H = 740, dur = 8, S = 4, GW = 1000;
  const sets = ['speed', 'jump_boost', 'night_vision'].map((name) => Array.from({ length: 8 }, (_, k) => tint(texture(`particle/effect_${k}`), EFFECT_RGB[name])));
  const d = doc(W, H, 'Join potion effects: configured effects such as speed appear in the joining player\'s HUD, with potion bubbles when particles are on.', dur);
  d.add(card(W, H));
  d.add(d.text("The joining player's screen", 48, 70, { ...eyebrow, fill: C.brand }), rect(48, 92, GW, 488, C.game, 16), '<defs><clipPath id="effects-view"><rect x="48" y="92" width="1000" height="476"/></clipPath></defs><g clip-path="url(#effects-view)">' + world(48, 92, GW, 488) + bubbles(d, sets) + '</g>', crosshair(548, 320), hotbar(548, 476, 4, true));
  const bg = texture('gui/sprites/hud/effect_background');
  ['speed', 'jump_boost', 'night_vision'].forEach((name, i) => {
    const x = 48 + GW - (i + 1) * 25 * S - 8, show = (t) => win(t, 0.6 + i * 0.5, 7.2, 0.25);
    d.add(d.move(flat(bg, x, 108, S) + flat(texture('mob_effect/' + name), x + 3 * S, 108 + 3 * S, S), { opacity: show }));
  });
  d.add(d.text('join.effects', 1072, 70, { ...code, fill: C.meta }), box(1072, 92, 480, 488));
  d.add(yaml(d, ['enabled: true', 'effects:', '  - type: SPEED', '    durationSeconds: 30', '    amplifier: 1', '    particles: true', '  - type: JUMP_BOOST', '    durationSeconds: 30', '    particles: true', '  - type: NIGHT_VISION', '    durationSeconds: 60', '    particles: true'], 1104, 144, 34));
  heading(d, 'JOIN POTION EFFECTS', 'Give a head start on every join: type, length, level, particles (off unless set) and icon.', 656);
  return { name: 'effects', d, duration: dur, start: 3 };
}

// ── The in-game editor ──────────────────────────────────────────────────────
export function editor() {
  const W = 1600, H = 790, dur = 10, S = 5, X = 48, Y = 92;
  const d = doc(W, H, 'The in-game editor: /neon config opens a chest menu to edit join and leave events, the welcome menu, announcements and chat settings, review changes and save.', dur);
  d.add(card(W, H));
  d.add(d.text('/neon config', X, 70, { ...code, size: 26, fill: C.brand }));
  const gui = { w: 176 * S, h: 98 * S };
  d.add(rect(X, Y, gui.w, gui.h, '#c6c6c6', 4 * S, `stroke="#000000" stroke-width="${S}"`), d.mc('NeON settings', X + 8 * S, Y + 6 * S, { s: S, shadow: false, fill: '#aa00aa' }));
  const slot = (n) => ({ x: X + (8 + (n % 9) * 18) * S, y: Y + (19 + Math.floor(n / 9) * 18) * S });
  const pane = texture('block/gray_stained_glass');
  const buttons = { 11: 'oak_door', 13: 'nether_star', 15: 'iron_door', 20: 'bell', 22: 'paper', 24: 'writable_book', 31: 'barrier' };
  for (let n = 0; n < 36; n++) {
    const { x, y } = slot(n), row = Math.floor(n / 9), col = n % 9;
    d.add(rect(x - S, y - S, 18 * S, 18 * S, '#373737'), rect(x, y, 17 * S, 17 * S, '#ffffff'), rect(x, y, 16 * S, 16 * S, '#8b8b8b'));
    if (buttons[n]) d.add(item(buttons[n], x, y, S));
    else if (row === 0 || row === 3 || col === 0 || col === 8) d.add(flat(pane, x, y, S, [0, 0, 16, 16]));
  }
  const stops = [
    { n: 11, name: 'Edit join events', lore: 'Messages, titles and effects' },
    { n: 20, name: 'Announcements', lore: 'View schedules' },
    { n: 24, name: 'Review changes', lore: 'Unsaved changes: 2' },
  ];
  stops.forEach((s, i) => {
    const { x, y } = slot(s.n), on = (t) => win((t - i * (dur / 3) + dur) % dur, 0.1, 3, 0.2);
    const w = Math.max(mcWidth(s.name), mcWidth(s.lore)) * 4 + 32;
    const tx = Math.min(x + 70, 952 - w);
    d.add(d.move(rect(x, y, 16 * S, 16 * S, '#ffffff', 0, 'fill-opacity="0.45"') + rect(tx, y - 40, w, 100, '#100010', 8, 'fill-opacity="0.95" stroke="#5000aa" stroke-width="3"')
      + d.mc([[s.name, i === 0 ? MC.aqua : MC.gold]], tx + 16, y - 24, { s: 4 }) + d.mc([[s.lore, MC.gray]], tx + 16, y + 20, { s: 4 }), { opacity: on }));
  });
  const steps = [['Edit a private draft', 'Nothing changes for players yet.'], ['Review every change', 'Undo one, or save them together.'], ['Save once', 'Your YAML comments are kept.'], ['Or edit the file', 'Valid saves reload by themselves.']];
  steps.forEach(([title, sub], i) => {
    const y = 92 + i * 124;
    d.add(box(976, y, 576, 112), glow(d, 976, y, 576, 112, (t) => win((t - i * 2.5 + dur) % dur, 0, 2.3, 0.25)));
    d.add(d.text(title, 1008, y + 48, { ...eyebrow, size: 27 }), d.text(sub, 1008, y + 86, { ...note, size: 23, fill: C.meta }));
  });
  heading(d, 'IN-GAME EDITOR', 'A bad file is rejected and the last good settings stay live.', 706);
  return { name: 'editor', d, duration: dur, start: 1.6 };
}
