// Server-list MOTD. NeON answers every server-list ping for the viewer who sent it. The panel lays out what a server owner
// sets in server-list.yml: MiniMessage formatting, player-count rules, icons, rotation, virtual hosts, colour downsampling
// for older clients, and the per-viewer name from the opt-in IP cache. Rows are drawn the way the client draws them.
import { C, MC, doc, rect, card, texture, mcWidth } from './lib.mjs';
import { flat } from './features.mjs';
import { flipbook } from './panels.mjs';

const W = 1600, H = 2840, DUR = 8, REFRESH = 4; // one refresh per MOTD entry, two entries per loop
const GS = 4;          // device px per GUI px: list text stays legible at half the panel's size
const ROW_H = 36 * GS; // a server-list row is 36 GUI px tall
const OUTLINE = '#d4d4d8';
const TXT = {
  eyebrow: { family: 'inter', wght: 600, size: 26, track: 0.12, fill: C.brand },
  title: { family: 'tight', wght: 600, size: 64, track: -0.02 },
  head: { family: 'inter', wght: 600, size: 26 },
  label: { family: 'inter', wght: 600, size: 22, track: 0.12, fill: C.meta },
  name: { family: 'inter', wght: 600, size: 34 },
  note: { family: 'inter', wght: 500, size: 24, fill: C.meta },
  code: { family: 'inter', wght: 500, size: 24, fill: C.brand },
};
const entry = (t) => Math.floor(t / REFRESH) % 2;

// ── Textures from the client jar ──
const PING = texture('gui/sprites/server_list/ping_5');
const ICON = Object.fromEntries(
  ['diamond_block', 'amethyst_block', 'gold_block', 'emerald_block', 'lapis_block', 'redstone_block', 'iron_block', 'moss_block']
    .map((n) => [n, texture(`block/${n}`)]),
);

// ── Colour: MiniMessage gradients and rainbows per letter, and the legacy palette old clients get ──
const toRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const hsv = ([r, g, b]) => {
  const max = Math.max(r, g, b), span = max - Math.min(r, g, b);
  const h = !span ? 0 : max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return [h / 6, max ? span / max : 0, max / 255];
};
// Adventure's own measure (the hue wraps and weighs three times), so old clients see the colours the plugin really picks.
const dist = (a, b) => {
  const [h, s, v] = hsv(a), [h2, s2, v2] = hsv(b), dh = 3 * Math.min(Math.abs(h - h2), 1 - Math.abs(h - h2));
  return dh ** 2 + (s - s2) ** 2 + (v - v2) ** 2;
};
const LEGACY = ['#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#ffaa00', '#aaaaaa',
  '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff'].map(toRgb);
const nearestLegacy = (h) => {
  const c = toRgb(h);
  return toHex(LEGACY.reduce((best, p) => (dist(p, c) < dist(best, c) ? p : best)));
};
const gradient = (text, from, to, extra = {}) => {
  const chars = [...text], a = toRgb(from), b = toRgb(to), last = Math.max(1, chars.length - 1);
  return chars.map((t, i) => ({ t, c: toHex(a.map((v, k) => v + (b[k] - v) * (i / last))), ...extra }));
};
const hue = (h) => {
  const f = (n) => 1 - Math.max(0, Math.min(((n + h * 6) % 6), 4 - ((n + h * 6) % 6), 1));
  return toHex([f(5), f(3), f(1)].map((v) => v * 255));
};
const rainbow = (text) => [...text].map((t, i, all) => ({ t, c: hue(i / all.length) }));
const legacy = (lines) => lines.map((parts) => parts.map((p) => ({ ...p, c: nearestLegacy(p.c ?? MC.white) })));
const plain = (lines) => lines;

// ── Drawing: one decorated run of Minecraft text, lines of runs, and the server-list row ──
const scramble = (t) => [...t].map((c, i) => (c === ' ' ? ' ' : 'x#@%8Qz'[i % 7])).join(''); // obfuscated text swaps glyphs; spaces stay

/** One run of Minecraft text. Returns markup and its advance in device px. */
function run(d, p, x, y) {
  const color = p.c ?? MC.white, str = p.obf ? scramble(p.t) : p.t;
  const adv = mcWidth(str, !!p.b) * GS;
  let out = d.mc([[str, color]], x, y, { s: GS, bold: !!p.b, italic: !!p.i });
  if (p.u) out += rect(x, y + 8 * GS, adv, GS, color, 0);   // underline sits under the glyph row
  if (p.st) out += rect(x, y + 4 * GS, adv, GS, color, 0);  // strikethrough crosses the middle
  return { out, adv };
}

/** One line of runs. Throws if it would run past the row, so the panel can't silently clip a MOTD. */
function line(d, parts, x, y, max) {
  let pen = x, out = '';
  for (const p of parts) { const r = run(d, p, pen, y); out += r.out; pen += r.adv; }
  if (pen - x > max) throw new Error(`MOTD line too wide: ${pen - x} > ${max} device px`);
  return out;
}

/** A server-list row as the client draws one: icon, name and count on top, the two MOTD lines under. */
function listRow(d, x, y, w, icon, name, lines) {
  const tx = x + 152, budget = w - 152 - 12;
  let out = rect(x, y, w, ROW_H, '#000000', 10, 'fill-opacity="0.55"');
  out += flat(icon, x + 8, y + 8, 8); // 16 px texture at 8 device px each: a 32 GUI px icon
  out += d.mc([[name, MC.white]], tx, y + 6, { s: GS });
  out += d.mc([['12/50', MC.gray]], x + w - 64, y + 6, { s: GS, anchor: 'end' });
  out += flat(PING, x + w - 56, y + 8, 4);
  lines.forEach((parts, k) => { out += line(d, parts, tx, y + 50 + k * 36, budget); });
  return out;
}

/** Dark stage behind a row. */
const stage = (x, y, w) => rect(x, y, w, ROW_H + 16, C.game, 16);

/** Section eyebrow with a hairline under it. */
function section(d, label, x, y, w) {
  d.add(d.text(label, x, y, TXT.label));
  d.add(rect(x, y + 14, w, 2, C.border, 0));
}

// ── Content: each entry is what the server list shows, and the config it comes from ──
const FORMAT_TOP = [292, 478, 664, 850];
const FORMAT = [
  {
    name: 'Gradient', code: '<gradient:#ff7ab6:#7afcff>', notes: ['A colour blend, letter by letter.', 'Other tags nest inside it.'],
    icon: ICON.diamond_block, lines: [gradient('Welcome to NeON', '#ff7ab6', '#7afcff', { b: true }), [{ t: 'Explore the world', c: MC.gray }]],
  },
  {
    name: 'Rainbow', code: '<rainbow>', notes: ['One hue per letter.', 'Good for event names.'],
    icon: ICON.amethyst_block, lines: [rainbow('Rainbow Realm'), [{ t: 'Hop on and play', c: MC.gray }]],
  },
  {
    name: 'Hex and named', code: '<#ff9d00> <aqua> <gold>', notes: ['Hex codes and named colours', 'mix on the same line.'],
    icon: ICON.gold_block,
    lines: [[{ t: 'Hex', c: '#ff9d00' }, { t: ' and ', c: MC.white }, { t: 'named', c: MC.aqua }, { t: ' colours', c: MC.gold }],
      [{ t: 'Any mix, on any line', c: MC.gray }]],
  },
  {
    name: 'Decorations', code: '<bold> <italic> <underlined>', notes: ['<strikethrough> <obfuscated>', 'and <reset> work too.'],
    icon: ICON.emerald_block,
    lines: [[{ t: 'Bold ', b: 1 }, { t: 'italic ', i: 1, c: MC.aqua }, { t: 'underlined', u: 1, c: MC.gold }],
      [{ t: 'struck ', st: 1, c: MC.gray }, { t: 'secret ', obf: 1, c: MC.aqua }, { t: 'reset', c: MC.white }]],
  },
];

const COUNTS = [
  ['3', 'Add three', '15 / 50'],
  ['-3', 'Subtract three, never below zero', '9 / 50'],
  ['=42', 'Show exactly 42', '42 / 50'],
  ['20+', 'Show at least 20', '20 / 50'],
  ['25%', 'Add 25%, rounded up', '15 / 50'],
  ['3:6', 'Random add of 3, 4 or 5 each ping', '15–17 / 50'],
  ['max 100', 'Fixed maximum', '12 / 100'],
  ['relative 3', 'Maximum is online plus 3', '12 / 15'],
];

const GREET = gradient('Welcome to NeON', '#ff7ab6', '#7afcff');
const HEXLINE = [{ t: 'Orange ', c: '#ff9d00' }, { t: 'and ', c: MC.gray }, { t: 'aqua', c: '#7afcff' }];
const DOWN = [
  { label: '1.16 and newer · RGB', pick: plain, top: 1142 },
  { label: '1.15 and older · nearest legacy colour', pick: legacy, top: 1356 },
];

const ROUTES = [['play.example.com:25565', 'default'], ['pvp.example.com:25565', 'pvp'], ['*.example.com:25565', 'lobby']];

// What each viewer gets: the YAML lines behind each entry (key, value), and the lines as drawn.
// The known viewer's card is one static entry, so its PlaceholderAPI line is in the still too.
const VIEWERS = [
  {
    x: 48, cx: 420, head: 'Yes, it was xHue', ip: '203.0.113.42', icon: ICON.diamond_block,
    entries: [
      {
        // The second line is a PlaceholderAPI token: it resolves to the guessed player's balance, read at join.
        yaml: [['line1', '"<aqua>Welcome back, <username>!"'], ['line2', '"Balance: %vault_eco_balance_formatted%"']],
        lines: [[{ t: 'Welcome back, xHue!', c: MC.aqua }], [{ t: 'Balance: $1,200', c: MC.gray }]],
      },
    ],
  },
  {
    x: 808, cx: 1180, head: 'No, a new address', ip: '198.51.100.7', icon: ICON.moss_block,
    entries: [
      { yaml: [['unknown-line1', '"<aqua>Welcome to our server"']], lines: [[{ t: 'Welcome to our server', c: MC.aqua }], [{ t: 'Come and explore', c: MC.gray }]] },
      // No unknown line on this entry, so the normal line is used and <username> reads Guest.
      { yaml: [['line1', '"<gold>Good to see you, <username>"']], lines: [[{ t: 'Good to see you, Guest', c: MC.gold }], [{ t: 'Your adventure awaits', c: MC.gray }]] },
    ],
  },
];

/** The YAML lines behind one viewer's entry, centred under its row. */
function source(d, yaml, cx) {
  return yaml.map(([key, value], i) => {
    const spans = [[key + ': ', C.meta]];
    // <username> and %placeholder% tokens are the parts a server owner writes; they stand out from the surrounding text.
    for (const part of value.split(/(<username>|%[^%]+%)/)) {
      if (part !== '') spans.push([part, part === '<username>' || part.startsWith('%') ? C.brand : C.ink]);
    }
    return d.text(spans, cx, 2684 + i * 32, { ...TXT.note, size: 26, anchor: 'middle' });
  }).join('');
}

export function motd() {
  const d = doc(W, H, 'Server-list MOTD: MiniMessage formatting, player-count rules, icons, rotation, virtual hosts, colour downsampling for older clients, and per-viewer names for returning IPs.', DUR);
  d.add(card(W, H));

  // ── Header ──
  d.add(d.text('SERVER LIST MOTD', 48, 84, TXT.eyebrow));
  d.add(d.text('Every ping gets its own answer', 48, 156, TXT.title));
  d.add(d.text('Lines, counts, icons and virtual hosts in server-list.yml. Off until enabled; edits apply live.', 48, 206, { ...TXT.note, size: 26 }));

  // ── Format: one row per MiniMessage style, the tag beside it ──
  section(d, 'FORMAT', 48, 262, 1504);
  FORMAT.forEach((f, i) => {
    const y = FORMAT_TOP[i];
    d.add(d.text(f.name, 48, y + 34, TXT.name));
    d.add(d.text(f.code, 48, y + 74, TXT.code));
    f.notes.forEach((t, k) => d.add(d.text(t, 48, y + 108 + k * 28, TXT.note)));
    d.add(stage(456, y, 1096));
    d.add(listRow(d, 472, y + 8, 1064, f.icon, 'NeON', f.lines));
  });

  // ── Player count: every expression, with the result for 12 online of 50 ──
  section(d, 'PLAYER COUNT', 48, 1078, 744);
  d.add(d.text('VALUE', 48, 1126, TXT.label));
  d.add(d.text('EFFECT', 208, 1126, TXT.label));
  d.add(d.text('SHOWN', 792, 1126, { ...TXT.label, anchor: 'end' }));
  COUNTS.forEach(([value, effect, shown], k) => {
    const y = 1164 + k * 44;
    d.add(d.text(value, 48, y, TXT.head));
    d.add(d.text(effect, 208, y, TXT.note));
    d.add(d.text(shown, 792, y, { ...TXT.head, anchor: 'end' }));
    if (k < COUNTS.length - 1) d.add(rect(48, y + 14, 744, 1, '#f4f4f5', 0));
  });
  [
    [1516, 'Placeholders: <online_players> <max_players>'],
    [1544, '{onlinePlayers} {maxPlayers} and <username> (else Guest)'],
    [1572, 'MiniPlaceholders global tags work when installed.'],
    [1620, 'hide-count and hide-sample remove the count and sample.'],
    [1648, 'allow-exceeding-maximum lets online pass the maximum.'],
  ].forEach(([y, t]) => d.add(d.text(t, 48, y, TXT.note)));

  // ── Colour downsampling: the same line on a new client and an old one ──
  section(d, 'DOWNSAMPLING', 808, 1078, 744);
  DOWN.forEach((c) => {
    d.add(d.text(c.label, 808, c.top - 12, TXT.head));
    d.add(stage(808, c.top, 744));
    d.add(listRow(d, 820, c.top + 8, 720, ICON.lapis_block, 'NeON', c.pick([GREET, HEXLINE])));
  });
  d.add(d.text('Paper: per client. Spigot: per server version.', 808, 1544, TXT.note));

  // ── Icons and rotation (left) ──
  section(d, 'ICONS AND ROTATION', 48, 1720, 744);
  [[48, ICON.redstone_block], [168, ICON.iron_block], [288, ICON.gold_block]].forEach(([x, icon]) => {
    d.add(rect(x - 8, 1744, 112, 112, '#f4f4f5', 18));
    d.add(flat(icon, x, 1752, 6));
  });
  d.add(rect(472, 1744, 112, 112, '#f4f4f5', 18));
  d.add(`<rect x="472" y="1744" width="112" height="112" rx="18" fill="none" stroke="${C.brand}" stroke-width="4"/>`);
  d.add(flat(ICON.emerald_block, 480, 1752, 6));
  d.add(d.text('icon: random', 48, 1892, TXT.head));
  d.add(d.text('icon: lobby', 472, 1892, TXT.head));
  d.add(d.text('PNGs from server-list-icons/.', 48, 1924, TXT.note));
  d.add(d.text('Picks lobby.png.', 472, 1924, TXT.note));
  d.add(d.text('Invalid PNGs are skipped.', 48, 1954, TXT.note));
  d.add(d.text('motd-selection', 48, 2012, TXT.head));
  d.add(rect(48, 2026, 150, 44, '#f4f4f5', 22));
  d.add(d.text('random', 123, 2056, { ...TXT.head, size: 24, anchor: 'middle' }));
  d.add(rect(214, 2026, 200, 44, '#f4f4f5', 22));
  d.add(d.text('sequential', 314, 2056, { ...TXT.head, size: 24, anchor: 'middle' }));
  d.add(d.text('random: a fresh pick on every ping', 48, 2104, TXT.note));
  d.add(d.text('sequential: steps on each ping,', 48, 2132, TXT.note));
  d.add(d.text('with separate counts for known and unknown viewers.', 48, 2160, TXT.note));

  // ── Virtual hosts (right) ──
  section(d, 'VIRTUAL HOSTS', 808, 1720, 744);
  ROUTES.forEach(([host, profile], k) => {
    const y = 1780 + k * 52;
    d.add(d.text(host, 808, y, TXT.head));
    d.add(d.text('→', 1200, y, { ...TXT.head, fill: C.meta }));
    d.add(rect(1256, y - 28, 130, 40, '#f4f4f5', 20));
    d.add(d.text(profile, 1321, y, { ...TXT.head, size: 24, fill: C.brand, anchor: 'middle' }));
  });
  d.add(d.text('Each route names a host and port.', 808, 1944, TXT.note));
  d.add(d.text('Exact routes win over wildcards.', 808, 1974, TXT.note));
  d.add(d.text('A wildcard matches one hostname label.', 808, 2004, TXT.note));
  d.add(d.text('Paper and proxies only; Spigot cannot route by host.', 808, 2034, TXT.note));

  // ── Per viewer: the IP cache decides which branch a ping takes ──
  section(d, 'PER VIEWER', 48, 2224, 1504);
  d.add(d.text('Has this IP joined before?', 800, 2290, { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' }));
  d.add(d.text('Opt-in with ip-correlation-enabled. A best guess from the last player who joined from that address, kept in memory.', 800, 2328, { ...TXT.note, anchor: 'middle' }));
  d.add(d.text('New addresses can get unknown-line1 and unknown-line2, or their own unknown-motds pool.', 800, 2358, { ...TXT.note, anchor: 'middle' }));
  d.add(`<path d="M800 2374V2392H420V2402M800 2392H1180V2402" fill="none" stroke="${OUTLINE}" stroke-width="4" stroke-linecap="round"/>`);
  for (const v of VIEWERS) {
    // A viewer with one entry holds it: its keyframes are constant, so the still shows it.
    const pick = (t) => Math.min(entry(t), v.entries.length - 1);
    d.add(d.text(v.head, v.cx, 2440, { ...TXT.head, size: 30, fill: C.brand, anchor: 'middle' }));
    d.add(d.text(v.ip, v.cx, 2470, { ...TXT.note, anchor: 'middle' }));
    d.add(stage(v.x, 2484, 744));
    d.add(flipbook(d, DUR, pick, (k) => listRow(d, v.x + 12, 2492, 720, v.icon, 'NeON', v.entries[k].lines)));
    d.add(flipbook(d, DUR, pick, (k) => source(d, v.entries[k].yaml, v.cx)));
  }

  d.add(d.text('PlaceholderAPI: list a %token% under placeholderapi.placeholders, with enabled: true.', 800, 2776, { ...TXT.note, anchor: 'middle' }));
  d.add(d.text('Values come from the guessed player, read at join. Unknown addresses see empty text.', 800, 2806, { ...TXT.note, anchor: 'middle' }));

  return { name: 'motd', d, duration: DUR, start: 0.6 };
}
