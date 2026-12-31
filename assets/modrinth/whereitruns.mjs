// Where it runs: every NeON feature, in two tables that each answer one question.
// "Where it runs": the moments a feature fires (joins, leaves, announcements, broadcasts, other commands).
// "Set up in": the path to each setting in the in-game editor, or the file or command that controls it.
// Sources: Listeners (join and leave), Managers/Announcements (timers, rotations, broadcast), Commands/CommandCatalog,
// Gui (the editor menus) and Config/ConfigKey (the defaults). Static, like the button panels.
import { C, doc, rect, card } from './lib.mjs';

const W = 1600;
const BX = 40, BW = 1520, TOP = 40, GAP = 16;
const INNER = BW - 56;                // inside the 28px padding of each table
const LABEL_X = BX + 28;
const LABEL_W = 470;                  // the feature name column
const COL_W = (INNER - LABEL_W) / 6;  // six columns of marks
const colX = (i) => LABEL_X + LABEL_W + (i + 0.5) * COL_W;
const HEAD_H = 164, SECTION_H = 56, ROW_H = 64, DOT = 9;

const ink = C.ink, meta = C.meta, body = C.body;
const eyebrow = { family: 'inter', wght: 600, size: 30 };
const colHead = { family: 'inter', wght: 600, size: 21, anchor: 'middle' };
const colHeadLeft = { family: 'inter', wght: 600, size: 21 };
const sectionFont = { family: 'inter', wght: 600, size: 24 };
const rowFont = { family: 'inter', wght: 600, size: 26 };
const noteFont = { family: 'inter', wght: 500, size: 20 };
const pathFont = { family: 'inter', wght: 500, size: 24 };
const footFont = { family: 'inter', wght: 500, size: 22 };
const captionFont = { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' };
const subFont = { family: 'inter', wght: 500, size: 28, anchor: 'middle' };

// ── Table A: where it runs. Columns are moments; rows are features. ──────────────────
const COLUMNS = [
  ['Joining', 'player'],
  ['Everyone', 'on join'],
  ['Everyone', 'on leave'],
  ['Announcements'],
  ['/neon', 'broadcast'],
  ['Other', 'commands'],
];
const KEYS = ['self', 'join', 'leave', 'timers', 'broadcast', 'cmd'];

// o: runs · r: runs only when turned on (off by default) · x: a filter skips it
const SECTIONS = [
  { name: 'Messages', rows: [
    { label: 'Chat messages', marks: { self: 'o', join: 'o', leave: 'o', timers: 'o', broadcast: 'o' } },
    { label: 'Player MOTD', marks: { self: 'o' } },
    { label: 'Titles and subtitles', marks: { self: 'o', join: 'o', leave: 'o', timers: 'o', broadcast: 'o' } },
    { label: 'Action bars', marks: { self: 'o', join: 'o', leave: 'o', timers: 'o', broadcast: 'o' } },
    { label: 'Boss bars', marks: { self: 'o', join: 'o', leave: 'r', timers: 'o', broadcast: 'o' } },
    { label: 'Text animations', note: 'Title, action bar and boss bar only', marks: { self: 'o', join: 'o', leave: 'o', timers: 'o', broadcast: 'o', cmd: 'o' } },
    { label: 'PlaceholderAPI and MiniMessage', note: 'Includes inline heads and sprites', marks: { self: 'o', join: 'o', leave: 'o', timers: 'o', broadcast: 'o', cmd: 'o' } },
    { label: 'Chat centering', marks: { self: 'o', join: 'o', leave: 'o', timers: 'o', broadcast: 'o' } },
  ] },
  { name: 'Effects', rows: [
    { label: 'Holograms and head rows', marks: { self: 'o', leave: 'o', timers: 'o', broadcast: 'o' } },
    { label: 'Sounds', marks: { self: 'o', join: 'o', leave: 'o', timers: 'o', broadcast: 'o' } },
    { label: 'Particles', marks: { self: 'o', leave: 'o' } },
    { label: 'Fireworks', note: 'Never damage players', marks: { self: 'o', timers: 'o', broadcast: 'o', cmd: 'o' } },
    { label: 'Achievement toasts', marks: { self: 'r', timers: 'o', broadcast: 'o' } },
    { label: 'Potion effects', marks: { self: 'r' } },
  ] },
  { name: 'Prompts', rows: [
    { label: 'Welcome menu', note: 'Opens once per login', marks: { self: 'r', cmd: 'o' } },
    { label: 'Resource-pack prompt', marks: { self: 'r' } },
  ] },
  { name: 'Filters', rows: [
    { label: 'Vanish', note: 'Vanished players are skipped', marks: { self: 'x', join: 'x', leave: 'x', timers: 'x', broadcast: 'x' } },
    { label: 'Mute', note: 'Joins and leaves cannot be muted', marks: { timers: 'x', broadcast: 'x', cmd: 'o' } },
    { label: 'Worlds and permissions', note: 'Set per announcement', marks: { timers: 'x' } },
  ] },
];
const FOOT_A = [
  'Announcements: timers, rotations and /neon trigger.',
  'Other commands: /neon animation, /neon firework, /neon config preview, /neon mute and /neon unmute.',
];

// ── Table B: set up in. Each row is a path to the setting, or the file or command that controls it. ──
const SETUP = [
  ['Settings editor', '/neon config'],
  ['Join events and potion effects', '/neon config, then Edit join events'],
  ['Leave events', '/neon config, then Edit leave events'],
  ['Welcome menu', '/neon config, then Edit welcome menu'],
  ['Chat centering', '/neon config, then Edit chat settings'],
  ['Announcements', '/neon config, then Announcements'],
  ['Named skins', 'skins.yml, then /neon reload skins'],
  ['Editing files by hand', 'Saving config.yml or announcements.yml reloads it'],
  ['Config check', '/neon config check validates both files'],
  ['Help', '/neon help lists the commands you can use'],
];
const FOOT_B = ['Usage statistics: anonymous bStats counts, nothing shows in game.'];

// ── Geometry ─────────────────────────────────────────────────────────────────────────
const footHeight = (lines) => 76 + 32 * (lines.length - 1);
const rowCount = SECTIONS.reduce((n, s) => n + s.rows.length, 0);
const A_H = HEAD_H + SECTIONS.length * SECTION_H + rowCount * ROW_H + footHeight(FOOT_A);
const B_Y = TOP + A_H + GAP;
const B_H = HEAD_H + SETUP.length * ROW_H + footHeight(FOOT_B);
const H = B_Y + B_H + 160;

/** One mark: a filled dot, a ring (off by default), or a cross (a filter skips it). */
function mark(kind, cx, cy) {
  if (kind === 'o') return `<circle cx="${cx}" cy="${cy}" r="${DOT}" fill="${C.brand}"/>`;
  if (kind === 'r') return `<circle cx="${cx}" cy="${cy}" r="${DOT - 1.5}" fill="#ffffff" stroke="${C.brand}" stroke-width="3"/>`;
  return `<path d="M${cx - 7} ${cy - 7}L${cx + 7} ${cy + 7}M${cx + 7} ${cy - 7}L${cx - 7} ${cy + 7}" stroke="${meta}" stroke-width="3" stroke-linecap="round"/>`;
}

export function whereitruns() {
  const d = doc(W, H, 'Where it runs: every NeON feature, the moments it fires, and where each setting lives in the in-game editor.');
  d.add(card(W, H));

  // ── Table A ──────────────────────────────────────────────────────────────────────
  d.add(rect(BX, TOP, BW, A_H, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`));
  d.add(d.text('Where it runs', BX + 28, TOP + 52, { ...eyebrow, fill: C.brand }));

  // Legend, laid out right to left so each item sits after the one before it.
  const LEGEND = [['o', 'runs'], ['r', 'off by default'], ['x', 'skipped']];
  let edge = BX + BW - 28;
  for (const [kind, label] of [...LEGEND].reverse()) {
    const tw = d.measure(label, footFont);
    const tx = edge - tw;
    d.add(d.text(label, tx, TOP + 52, { ...footFont, fill: meta }));
    const cx = tx - 12 - DOT;
    d.add(mark(kind, cx, TOP + 44));
    edge = cx - DOT - 36;
  }

  COLUMNS.forEach(([a, b], i) => {
    if (b) {
      d.add(d.text(a, colX(i), TOP + 100, { ...colHead, fill: ink }));
      d.add(d.text(b, colX(i), TOP + 124, { ...colHead, fill: ink }));
    } else {
      d.add(d.text(a, colX(i), TOP + 112, { ...colHead, fill: ink }));
    }
  });
  d.add(rect(LABEL_X, TOP + 146, INNER, 1, C.border));

  let top = TOP + HEAD_H;
  SECTIONS.forEach((section) => {
    d.add(d.text(section.name, LABEL_X, top + 38, { ...sectionFont, fill: C.brand }));
    top += SECTION_H;
    section.rows.forEach((row, i) => {
      if (row.note) {
        d.add(d.text(row.label, LABEL_X, top + 27, { ...rowFont, fill: ink }));
        d.add(d.text(row.note, LABEL_X, top + 52, { ...noteFont, fill: meta }));
      } else {
        d.add(d.text(row.label, LABEL_X, top + 41, { ...rowFont, fill: ink }));
      }
      KEYS.forEach((key, c) => {
        const kind = row.marks[key];
        if (kind) d.add(mark(kind, colX(c), top + ROW_H / 2));
      });
      if (i < section.rows.length - 1) d.add(rect(LABEL_X, top + ROW_H - 1, INNER, 1, C.border));
      top += ROW_H;
    });
  });
  const rowsEndA = top;
  d.add(rect(LABEL_X, rowsEndA + 12, INNER, 1, C.border));
  FOOT_A.forEach((line, i) => d.add(d.text(line, LABEL_X, rowsEndA + 48 + 32 * i, { ...footFont, fill: meta })));

  // ── Table B ──────────────────────────────────────────────────────────────────────
  d.add(rect(BX, B_Y, BW, B_H, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`));
  d.add(d.text('Set up in', BX + 28, B_Y + 52, { ...eyebrow, fill: C.brand }));
  d.add(d.text('Feature', LABEL_X, B_Y + 112, { ...colHeadLeft, fill: ink }));
  d.add(d.text('How to reach it', LABEL_X + LABEL_W + 20, B_Y + 112, { ...colHeadLeft, fill: ink }));
  d.add(rect(LABEL_X, B_Y + 146, INNER, 1, C.border));

  let y = B_Y + HEAD_H;
  SETUP.forEach(([label, path], i) => {
    d.add(d.text(label, LABEL_X, y + 41, { ...rowFont, fill: ink }));
    d.add(d.text(path, LABEL_X + LABEL_W + 20, y + 40, { ...pathFont, fill: body }));
    if (i < SETUP.length - 1) d.add(rect(LABEL_X, y + ROW_H - 1, INNER, 1, C.border));
    y += ROW_H;
  });
  d.add(rect(LABEL_X, y + 12, INNER, 1, C.border));
  FOOT_B.forEach((line, i) => d.add(d.text(line, LABEL_X, y + 48 + 32 * i, { ...footFont, fill: meta })));

  // ── Caption ──
  const bottom = B_Y + B_H;
  d.add(d.text('EVERY FEATURE', W / 2, bottom + 76, captionFont));
  d.add(d.text('Where each one runs, and where you set it up.', W / 2, bottom + 120, { ...subFont, fill: meta }));

  return { name: 'whereitruns', d, duration: 0 };
}
