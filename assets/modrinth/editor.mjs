// The in-game editor. Each screen is a real chest GUI from src/main/java/dev/xhue/neon/Gui: the titles, slots, icons and
// lore are copied from the code. A cursor makes one edit end to end. Screens swap on hard cuts, as containers do in the
// game, and the side column shows the draft growing until it is saved.
import { C, MC, doc, rect, card, clamp, inOut, win, mcWidth, texture } from './lib.mjs';
import { flipbook } from './panels.mjs';

const W = 1600, H = 1120;
const S = 3;                                   // device px per GUI px: a chest is 176 GUI px wide
const STAGE = { x: 48, y: 104, w: 684, h: 876 };
const X = 764, RIGHT_W = 788;                  // side column
const STEP = 1.7, STEPS = 11, DUR = STEP * STEPS;
const GX = STAGE.x + (STAGE.w - 176 * S) / 2;
const n = (v) => +v.toFixed(2);
/** Top of a chest with `rows` rows, centred in the stage's screen area. */
const top = (rows) => 160 + (760 - (114 + 18 * rows) * S) / 2;
const ROWS = { home: 4, join: 6, value: 4, ann: 4, seq: 6, entry: 5, action: 4, review: 5 };

// ── Pixel art: texture regions as flat runs (the same encoding the other panels use) ─────────────────────────
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.min(255, Math.round(v)).toString(16).padStart(2, '0')).join('');
const px = (png, x, y) => { const i = (y * png.width + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]]; };
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
function runs(png, x, y, s, [u, v, w, h] = [0, 0, png.width, png.height]) {
  const paint = new Map();
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w;) {
      const p = px(png, u + i, v + j);
      let k = i + 1;
      while (k < w && same(px(png, u + k, v + j), p)) k++;
      if (p[3] > 0) {
        const key = hex(p[0], p[1], p[2]) + (p[3] < 255 ? ` fill-opacity="${(p[3] / 255).toFixed(2)}"` : '');
        paint.set(key, (paint.get(key) ?? '') + `M${n(x + i * s)} ${n(y + j * s)}h${n((k - i) * s)}v${n(s)}h${n(-(k - i) * s)}z`);
      }
      i = k;
    }
  }
  return [...paint].map(([key, d]) => `<path fill="${key.slice(0, 7)}"${key.slice(7)} shape-rendering="crispEdges" d="${d}"/>`).join('');
}

// Reusable pieces live in <defs>, so each screen only places references.
const defs = new Map();
const def = (id, build) => { if (!defs.has(id)) defs.set(id, build()); return id; };
const use = (id, x, y) => `<use href="#${id}" transform="translate(${n(x)} ${n(y)}) scale(${S})"/>`;

const ITEM = {
  OAK_DOOR: 'item/oak_door', IRON_DOOR: 'item/iron_door', NETHER_STAR: 'item/nether_star', BELL: 'item/bell',
  PAPER: 'item/paper', WRITABLE_BOOK: 'item/writable_book', BOOK: 'item/book', BARRIER: 'item/barrier',
  REPEATER: 'item/repeater', CLOCK: 'item/clock_00', DAYLIGHT_DETECTOR: 'block/daylight_detector_side',
  COMPARATOR: 'item/comparator', NAME_TAG: 'item/name_tag', LIME_DYE: 'item/lime_dye', RED_DYE: 'item/red_dye',
  STRUCTURE_VOID: 'item/structure_void', ARROW: 'item/arrow', TRIPWIRE_HOOK: 'block/tripwire_hook', TNT: 'block/tnt_side',
  MAP: 'item/map', NOTE_BLOCK: 'block/note_block', FIREWORK_ROCKET: 'item/firework_rocket',
  GLOW_ITEM_FRAME: 'item/glow_item_frame', ENCHANTED_BOOK: 'item/enchanted_book',
  // A pane's inventory icon is the glass texture itself (item/gray_stained_glass_pane is generated from it), not the pane's top edge.
  GRAY_PANE: 'block/gray_stained_glass',
};
const icon = (mat) => def(`it-${mat.toLowerCase()}`, () => runs(texture(ITEM[mat]), 0, 0, 1));
/** The chest GUI: title bar, one band per row, then the player inventory. */
const chest = (rows) => def(`chest-${rows}`, () => {
  const t = texture('gui/container/generic_54');
  return runs(t, 0, 0, 1, [0, 0, 176, 17])
    + Array.from({ length: rows }, (_, r) => runs(t, 0, 17 + 18 * r, 1, [0, 17, 176, 18])).join('')
    + runs(t, 0, 17 + 18 * rows, 1, [0, 125, 176, 97]);
});

// Slot n sits at column n % 9 and row n / 9; item top left is at (8 + 18c, 18 + 18r) in GUI px.
const slotXY = (rows, slot) => [GX + (8 + 18 * (slot % 9)) * S, top(rows) + (18 + 18 * Math.floor(slot / 9)) * S];
const slotMid = (rows, slot) => { const [x, y] = slotXY(rows, slot); return [x + 8 * S, y + 8 * S]; };
const onBorder = (rows, slot) => { const r = Math.floor(slot / 9), c = slot % 9; return r === 0 || r === rows - 1 || c === 0 || c === 8; };

// ── What the plugin shows, per screen ───────────────────────────────────────────────────────────────────────
const COUNT = { 0: 0, 1: 1, 2: 1, 3: 2, 4: 3, 5: 3, 6: 0 };   // unsaved changes in the draft, by draft state
const COLOR = { aqua: MC.aqua, gold: MC.gold, gray: MC.gray, green: MC.green, red: MC.red, pink: MC.pink };
const I = (slot, mat, color, name, lore = []) => ({ slot, mat, color, name, lore: Array.isArray(lore) ? lore : [lore] });

// Join section, first page: 28 entries in ConfigKey order, shown as their last path segment.
const JOIN_SLOTS = [10, 11, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 24, 25, 28, 29, 30, 31, 32, 33, 34, 37, 38, 39, 40, 41, 42, 43];
const JOIN_FIRST = [
  ['LIME_DYE', 'enabled'], ['WRITABLE_BOOK', 'value'], ['LIME_DYE', 'enabled'], ['WRITABLE_BOOK', 'value'],
  ['LIME_DYE', 'centered'], ['LIME_DYE', 'enabled'], ['LIME_DYE', 'centered'], ['WRITABLE_BOOK', 'value'],
  ['LIME_DYE', 'enabled'], ['LIME_DYE', 'enabled'], ['WRITABLE_BOOK', 'value'], ['WRITABLE_BOOK', 'value'],
  ['CLOCK', 'duration'], ['CLOCK', 'distance'], ['LIME_DYE', 'enabled'], ['LIME_DYE', 'throb'],
  ['LIME_DYE', 'enabled'], ['LIME_DYE', 'enabled'], ['WRITABLE_BOOK', 'value'], ['LIME_DYE', 'enabled'],
  ['PAPER', 'title'], ['PAPER', 'subtitle'], ['CLOCK', 'time'], ['LIME_DYE', 'enabled'],
  ['PAPER', 'title'], ['PAPER', 'subtitle'], ['CLOCK', 'time'], ['LIME_DYE', 'enabled'],
];
const TYPES = [['chat', 'WRITABLE_BOOK'], ['title', 'NAME_TAG'], ['actionbar', 'PAPER'], ['bossbar', 'BELL'],
  ['sound', 'NOTE_BLOCK'], ['firework', 'FIREWORK_ROCKET'], ['hologram', 'GLOW_ITEM_FRAME'], ['toast', 'ENCHANTED_BOOK']];
const ACTION_SLOTS = [10, 11, 12, 13, 14, 15, 16, 19];
const VALUE = { 0: 15, 1: 16, 2: 17 };          // join.hologram.duration: saved 15, draft steps up by one

const SCREENS = {
  home: (s) => ({ rows: 4, title: 'NeON settings', items: [
    I(11, 'OAK_DOOR', 'aqua', 'Edit join events', 'Messages, titles and effects'),
    I(13, 'NETHER_STAR', 'pink', 'Edit welcome menu', 'Choose when the menu opens'),
    I(15, 'IRON_DOOR', 'aqua', 'Edit leave events', 'Farewells, sounds and effects'),
    I(20, 'BELL', 'gold', 'Announcements', 'View schedules and reload announcements.yml'),
    I(22, 'PAPER', 'aqua', 'Edit chat settings', 'Centering target and chat layout'),
    I(24, 'WRITABLE_BOOK', 'gold', 'Review changes', `Unsaved changes: ${COUNT[s]}`),
    I(31, 'BARRIER', 'gray', 'Close', 'Close the editor'),
  ] }),
  join: () => ({ rows: 6, title: 'NeON · join', items: [
    ...JOIN_FIRST.map(([mat, name], i) => I(JOIN_SLOTS[i], mat, 'aqua', name,
      name === 'duration' ? ['15 · PLAYER JOIN HOLOGRAM DURATION'] : [])),
    I(45, 'ARROW', 'aqua', 'Back', 'Return to categories'),
    I(49, 'PAPER', 'pink', 'Page 1 / 4'),
    I(52, 'ARROW', 'aqua', 'Next page', 'Page 2 of 4'),
    I(53, 'BARRIER', 'gray', 'Close', 'Keep draft for this session'),
  ] }),
  value: (s) => ({ rows: 4, title: 'Edit setting', items: [
    I(11, 'RED_DYE', 'aqua', 'Decrease by 1', `Current ${VALUE[s]}`),
    I(13, 'CLOCK', 'aqua', 'duration', [`Saved 15 · Draft ${VALUE[s]}`]),
    I(15, 'LIME_DYE', 'aqua', 'Increase by 1', `Current ${VALUE[s]}`),
    I(20, 'STRUCTURE_VOID', 'gold', 'Undo change', 'Restore the value from when this draft opened'),
    I(22, 'NAME_TAG', 'aqua', 'Enter exact value', 'Type the value in chat'),
    I(24, 'CLOCK', 'gold', 'Reset to default', '15'),
    I(27, 'ARROW', 'aqua', 'Back', 'Return to settings'),
    I(31, 'BARRIER', 'gray', 'Close', 'Keep draft for this session'),
  ] }),
  ann: (s) => ({ rows: 4, title: 'Announcement settings', items: [
    I(11, 'REPEATER', 'aqua', 'Sequential', `${s >= 3 ? 3 : 2} entries · ordered rotation`),
    I(13, 'CLOCK', 'aqua', 'Random', '2 entries · random rotation'),
    I(15, 'DAYLIGHT_DETECTOR', 'aqua', 'Scheduled'),
    I(21, 'COMPARATOR', 'aqua', 'Named rotations', 'Independent announcement lists with their own timing and order'),
    I(22, 'PAPER', 'gold', 'Draft status'),
    I(24, s >= 1 ? 'WRITABLE_BOOK' : 'BOOK', 'gold', 'Review and save',
      s >= 1 ? 'Validate and apply this draft safely.' : 'Review the current announcement file.'),
    I(18, 'ARROW', 'aqua', 'Back', 'Return to NeON settings'),
    I(20, 'LIME_DYE', 'green', 'Reload file'),
    I(26, 'BARRIER', 'gray', 'Close', 'Keep this draft for this session'),
  ] }),
  seq: (s) => ({ rows: 6, title: 'Announcements · sequential', items: [
    I(10, 'REPEATER', 'aqua', 'tip-rotation', ['2 actions', 'Click to edit this entry']),
    I(11, 'REPEATER', 'aqua', 'motd-title', ['2 actions', 'Click to edit this entry']),
    ...(s >= 3 ? [I(12, 'REPEATER', 'aqua', 'welcome-note')] : []),
    I(45, 'ARROW', 'aqua', 'Back', 'Return to announcement categories'),
    I(47, 'REPEATER', 'aqua', 'Category timing', 'Set the rotation interval'),
    I(48, 'LIME_DYE', 'green', 'Add announcement', 'Create a starter entry then edit its message'),
    I(49, 'PAPER', 'pink', 'Page 1 / 1'),
    I(50, 'WRITABLE_BOOK', 'gold', 'Review draft', 'Validate and safely apply changes'),
    I(53, 'BARRIER', 'gray', 'Close', 'Keep this draft for this session'),
  ] }),
  entry: () => ({ rows: 5, title: 'Edit announcement', items: [
    I(11, 'NAME_TAG', 'aqua', 'Announcement key', ['welcome-note', 'Click to rename']),
    I(13, 'WRITABLE_BOOK', 'aqua', 'Actions', ['0 action types', 'Edit text, sound, title, bar and hologram options']),
    I(19, 'LIME_DYE', 'aqua', 'Enabled'),
    I(20, 'ARROW', 'aqua', 'Move earlier', 'Move this entry earlier in the sequence'),
    I(21, 'ARROW', 'aqua', 'Move later', 'Move this entry later in the sequence'),
    I(23, 'TNT', 'red', 'Delete announcement', 'Type DELETE to confirm'),
    I(24, 'TRIPWIRE_HOOK', 'aqua', 'Recipient permission'),
    I(25, 'MAP', 'aqua', 'Recipient worlds'),
    I(27, 'ARROW', 'aqua', 'Back', 'Return to this category'),
    I(31, 'WRITABLE_BOOK', 'gold', 'Review draft', 'Validate and save all announcement edits'),
    I(35, 'BARRIER', 'gray', 'Close', 'Keep this draft for this session'),
  ] }),
  action: () => ({ rows: 4, title: 'Add announcement action', items: [
    ...TYPES.map(([type, mat], i) => I(ACTION_SLOTS[i], mat, 'aqua', type)),
    I(27, 'ARROW', 'aqua', 'Back', 'Return to actions'),
    I(35, 'BARRIER', 'gray', 'Close', 'Keep this draft for this session'),
  ] }),
  review: (s) => ({ rows: 5, title: 'Review changes', items: [
    ...(s >= 1 ? [I(10, 'CLOCK', 'aqua', 'join.hologram.duration', [`Saved 15`, `Draft ${VALUE[Math.min(s, 2)]}`, 'Click to undo'])] : []),
    ...(s >= 3 ? [I(11, 'WRITABLE_BOOK', 'aqua', 'announcements · SEQUENTIAL · welcome-note', ['Draft added', 'Click to undo'])] : []),
    ...(s >= 4 ? [I(12, 'WRITABLE_BOOK', 'aqua', 'announcements · welcome-note · chat', ['Draft added', 'Click to undo'])] : []),
    I(27, 'STRUCTURE_VOID', 'gold', 'Discard draft'),
    I(31, 'LIME_DYE', 'green', 'Save all changes', `${COUNT[s]} settings · update config.yml`),
    I(36, 'ARROW', 'aqua', 'Back', 'Continue editing'),
    I(40, 'BARRIER', 'gray', 'Close', 'Keep draft for this session'),
  ] }),
};

// ── The walkthrough: one step per screen, each with a hover and a click ──────────────────────────────────────
// `state` is the draft: 0 nothing, 1-2 duration edited, 3 new announcement entry, 4 plus a chat action, 5 saving, 6 saved.
const STEP_DATA = [
  { screen: 'home', s0: 0, hover: 11, target: 11, title: 'Home', crumb: 'NeON settings',
    desc: 'The entry point for /neon config. Each section opens from here, and unsaved work is counted on Review changes.',
    caption: 'Opened from /neon config. Pick a section.' },
  { screen: 'join', s0: 0, hover: 24, target: 24, title: 'Join events', crumb: 'NeON settings › Join events',
    desc: 'Each item is one setting and shows its value. A draft only changes when you edit it.',
    caption: 'Each item shows its saved value.' },
  { screen: 'value', s0: 0, hover: 15, target: 15, title: 'Edit setting', crumb: 'NeON › Join events › duration',
    desc: 'Numbers step up or down by one, or take an exact value typed in chat. Undo returns to the value the draft opened with.',
    caption: 'Saved duration is 15 seconds.',
    clicks: [{ at: 1.0, state: 1, caption: 'Increased by 1. Draft is now 16.' },
      { at: 1.35, state: 2, caption: 'Increased by 1. Draft is now 17.' }] },
  { screen: 'home', s0: 2, hover: 20, target: 20, title: 'Home', crumb: 'NeON settings',
    desc: 'Back home, Review changes now counts the draft. Announcements opens the timing settings.',
    caption: 'Back home. Review changes counts 1.' },
  { screen: 'ann', s0: 2, hover: 11, target: 11, title: 'Announcement settings', crumb: 'NeON › Announcements',
    desc: 'Sequential, random and scheduled lists, plus named rotations. Each one has its own timing and entries.',
    caption: 'Pick how announcements are timed.' },
  { screen: 'seq', s0: 2, hover: 48, target: 48, title: 'Sequential', crumb: 'NeON › Announcements › Sequential',
    desc: 'Entries play in order. Add creates a starter entry, then you edit its message before saving.',
    caption: 'Sequential plays entries in order.',
    clicks: [{ at: 1.0, state: 3, caption: 'Added welcome-note to the draft.' }] },
  { screen: 'entry', s0: 3, hover: 13, target: 13, title: 'Edit announcement', crumb: 'Sequential › welcome-note',
    desc: 'Key, actions, enabled state and recipients. Delete asks you to type DELETE first.',
    caption: 'Open its actions to add one.' },
  { screen: 'action', s0: 3, hover: 10, target: 10, title: 'Add announcement action', crumb: 'welcome-note › Add action',
    desc: 'Eight action types: chat, title, actionbar, bossbar, sound, firework, hologram and toast.',
    caption: 'Pick chat for the message.',
    clicks: [{ at: 1.0, state: 4, caption: 'Added a chat action to welcome-note.' }] },
  { screen: 'home', s0: 4, hover: 24, target: 24, title: 'Home', crumb: 'NeON settings',
    desc: 'Nothing reaches players until you save. Review shows every change first.',
    caption: 'Three unsaved changes. Review them.' },
  { screen: 'review', s0: 4, hover: 31, target: 31, title: 'Review changes', crumb: 'NeON › Review changes',
    desc: 'Every change lists its saved and draft values. Click one to undo it, or save them all together.',
    caption: 'Save all applies the draft.',
    clicks: [{ at: 1.0, state: 5, caption: 'Saving 3 changes.' }] },
  { screen: 'home', s0: 6, hover: null, target: 24, title: 'Home', crumb: 'NeON settings',
    desc: 'Saved settings apply to future joins. Your YAML comments stay in place.',
    caption: 'Saved. New settings apply to future joins.' },
];

const DRAFT = {
  0: [],
  1: [['join.hologram.duration', '15 → 16']],
  2: [['join.hologram.duration', '15 → 17']],
  3: [['join.hologram.duration', '15 → 17'], ['announcements · SEQUENTIAL · welcome-note', 'new entry']],
  4: [['join.hologram.duration', '15 → 17'], ['announcements · SEQUENTIAL · welcome-note', 'new entry'],
    ['announcements · welcome-note · chat', 'new action']],
  5: [['join.hologram.duration', '15 → 17'], ['announcements · SEQUENTIAL · welcome-note', 'new entry'],
    ['announcements · welcome-note · chat', 'new action']],
  6: [],
};
const LABEL = { 0: 'No unsaved changes', 1: '1 unsaved change', 2: '1 unsaved change', 3: '2 unsaved changes',
  4: '3 unsaved changes', 5: 'Saving 3 changes', 6: 'Saved' };
const CHIPS = [['home', 'Home'], ['join', 'Join events'], ['value', 'Edit setting'], ['ann', 'Announcements'],
  ['seq', 'Sequential'], ['entry', 'Edit entry'], ['action', 'Add action'], ['review', 'Review changes']];
const chipBox = (i) => ({ x: X + (i % 4) * 198, y: 696 + Math.floor(i / 4) * 72, w: 190, h: 60 });
const CHIP_TEXT = { family: 'inter', wght: 500, size: 22 };

// The cursor: a classic arrow, 2 px per cell, tip at the origin.
const CURSOR = [
  'k..........', 'kk.........', 'kwk........', 'kwwk.......', 'kwwwk......', 'kwwwwk.....', 'kwwwwwk....',
  'kwwwwwwk...', 'kwwwwwwwk..', 'kwwwwwkkkk.', 'kwwkwwk....', 'kwk.kwwk...', 'kk...kwwk..', 'k.....kwwk.',
  '......kwwk.', '.......kk..',
];
const CS = 2;
const cursorShape = (() => {
  const paint = { k: '', w: '' };
  CURSOR.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === 'k' || ch === 'w') paint[ch] += `M${i * CS} ${j * CS}h${CS}v${CS}h${-CS}z`;
  }));
  return `<path fill="#000000" d="${paint.k}"/><path fill="#ffffff" d="${paint.w}"/>`;
})();

// ── Timing ───────────────────────────────────────────────────────────────────────────────────────────────────
const beats = [];
STEP_DATA.forEach((st, i) => {
  const base = { step: i + 1, screen: st.screen, title: st.title, crumb: st.crumb, desc: st.desc };
  beats.push({ ...base, at: i * STEP, state: st.s0, caption: st.caption });
  for (const c of st.clicks ?? []) beats.push({ ...base, at: i * STEP + c.at, state: c.state, caption: c.caption });
});
const beatIndex = (t) => { let k = 0; for (let j = 0; j < beats.length; j++) if (beats[j].at <= t + 1e-9) k = j; return k; };
const stateAt = (t) => beats[beatIndex(t)].state;

const cursorTarget = (i) => {
  const st = STEP_DATA[((i % STEPS) + STEPS) % STEPS];
  return slotMid(ROWS[st.screen], st.target);
};
/** Cursor glides to the next target during the first part of each step, then rests on it. */
const cursorPos = (t) => {
  const i = Math.min(STEPS - 1, Math.floor(t / STEP));
  const local = t - i * STEP;
  const from = cursorTarget(i - 1), to = cursorTarget(i);
  if (local <= 0.22) return from;
  if (local >= 0.7) return to;
  const k = inOut((local - 0.22) / 0.48);
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
};

function wrap(d, text, width, style) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && d.measure(next, style) > width) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function editor() {
  defs.clear();
  const d = doc(W, H, 'The in-game editor: /neon config opens real chest menus for join events, announcements and the welcome menu. A cursor makes one edit, the draft counts up, and Save all applies it.', DUR);
  d.add(card(W, H));
  d.add(rect(STAGE.x, STAGE.y, STAGE.w, STAGE.h, C.game, 16));

  // Screens swap on the frame of each step, as containers do in the game. Each screen is keyed by the draft it shows.
  const screen = (id, state) => {
    const { rows, title, items } = SCREENS[id](state);
    const gy = top(rows);
    const bySlot = new Map(items.map((it) => [it.slot, it]));
    let out = use(chest(rows), GX, gy) + d.mc([[title, '#aa00aa']], GX + 8 * S, gy + 6 * S, { s: S, shadow: false });
    for (let slot = 0; slot < rows * 9; slot++) {
      const [x, y] = slotXY(rows, slot);
      const it = bySlot.get(slot);
      if (it) out += use(icon(it.mat), x, y);
      else if (onBorder(rows, slot)) out += use(icon('GRAY_PANE'), x, y);
    }
    return out;
  };
  d.add(flipbook(d, DUR, (t) => { const b = beats[beatIndex(t)]; return `${b.screen}|${b.state}`; },
    (key) => { const [id, state] = key.split('|'); return screen(id, +state); }));

  // Stage text and side column change on the same frame as the screen.
  const body = { family: 'inter', wght: 500, size: 26, fill: C.body };
  const pill = { family: 'inter', wght: 600, size: 22 };
  const beatText = (j) => {
    const b = beats[j];
    let out = d.text(b.crumb, STAGE.x + 28, 146, { family: 'inter', wght: 600, size: 24, fill: '#fafafa' });
    out += rect(STAGE.x + 28, 942, 8, 8, '#c4a2ff', 4) + d.text(b.caption, STAGE.x + 48, 952, { family: 'inter', wght: 500, size: 24, fill: '#f4f4f5' });
    out += d.text(`STEP ${b.step} OF ${STEPS}`, X, 138, { family: 'inter', wght: 600, size: 26, fill: C.brand });
    out += d.text(b.title, X, 196, { family: 'tight', wght: 600, size: 52, track: -0.02, fill: C.ink });
    wrap(d, b.desc, RIGHT_W, body).forEach((line, i) => { out += d.text(line, X, 246 + i * 34, body); });
    const label = LABEL[b.state], pw = d.measure(label, pill) + 32, px0 = X + RIGHT_W - pw;
    out += rect(px0, 372, pw, 40, C.brand, 20) + d.text(label, px0 + pw / 2, 399, { ...pill, fill: '#ffffff', anchor: 'middle' });
    out += d.text('Draft', X + 28, 400, { family: 'inter', wght: 600, size: 30, fill: C.ink });
    const rowsNow = DRAFT[b.state];
    if (!rowsNow.length) out += d.text('Nothing changed yet. Edits stay private until you save.', X + 28, 446, { ...body, size: 24, fill: C.meta });
    rowsNow.forEach(([key, value], k) => {
      const y = 446 + k * 56, dim = b.state === 5 ? C.meta : C.ink;
      out += rect(X + 28, y - 18, 6, 32, b.state === 5 ? C.meta : C.brand, 3);
      out += d.text(key, X + 50, y + 4, { family: 'inter', wght: 500, size: 24, fill: dim });
      out += d.text(value, X + RIGHT_W - 28, y + 4, { family: 'inter', wght: 600, size: 24, fill: b.state === 5 ? C.meta : C.brand, anchor: 'end' });
    });
    return out;
  };
  d.add(flipbook(d, DUR, beatIndex, beatText));

  // Walkthrough overlays: the slot highlight and tooltip, which the game shows at once when the cursor lands.
  STEP_DATA.forEach((st, i) => {
    if (st.hover == null) return;
    const rows = ROWS[st.screen];
    const [hx, hy] = slotXY(rows, st.hover);
    const t0 = i * STEP, on = t0 + 0.72, off = t0 + STEP - 0.35;   // gone before the wipe starts at the cut
    d.add(d.move(rect(hx, hy, 16 * S, 16 * S, '#ffffff', 0, 'fill-opacity="0.5"'), { opacity: (t) => win(t, on, off, 0.02) }));
    const cx = hx + 8 * S, cy = hy + 8 * S;
    const tip = flipbook(d, DUR, stateAt, (state) => {
      const item = SCREENS[st.screen](state).items.find((it) => it.slot === st.hover);
      const lines = item.lore;
      const w = Math.max(mcWidth(item.name), ...lines.map((l) => mcWidth(l)), 0) + 6;   // GUI px
      const h = lines.length ? 16 + 10 * lines.length : 14;
      const x = clamp(cx + 12, STAGE.x + 6, STAGE.x + STAGE.w - 6 - w * S);
      const y = clamp(cy + 12, STAGE.y + 6, STAGE.y + STAGE.h - 6 - h * S);
      const bw = w * S, bh = h * S;
      let out = rect(x, y, bw, bh, '#100010', 0, 'fill-opacity="0.94"')
        + rect(x, y, bw, S, '#5000ff') + rect(x, y, S, bh, '#5000ff')
        + rect(x, y + bh - S, bw, S, '#28007f') + rect(x + bw - S, y, S, bh, '#28007f');
      out += d.mc([[item.name, COLOR[item.color] ?? MC.white]], x + 3 * S, y + 3 * S, { s: S });
      lines.forEach((l, k) => { out += d.mc([[l, MC.gray]], x + 3 * S, y + (13 + 10 * k) * S, { s: S }); });
      return out;
    });
    d.add(d.move(tip, { opacity: (t) => win(t, on + 0.05, off, 0.02) }));
  });

  // Cursor, last so it sits on top of everything.
  d.add(d.move(`<g>${cursorShape}</g>`, { pos: cursorPos }));

  // Screen map: the active screen lights up.
  d.add(d.text('SCREENS', X, 682, { family: 'inter', wght: 600, size: 22, track: 0.06, fill: C.meta }));
  CHIPS.forEach(([, label], i) => {
    const b = chipBox(i);
    d.add(rect(b.x, b.y, b.w, b.h, '#ffffff', 12, `stroke="${C.border}" stroke-width="2"`),
      d.text(label, b.x + b.w / 2, b.y + 37, { ...CHIP_TEXT, fill: C.body, anchor: 'middle' }));
  });
  d.add(flipbook(d, DUR, (t) => beats[beatIndex(t)].screen, (id) => {
    const i = CHIPS.findIndex(([key]) => key === id), b = chipBox(i);
    return rect(b.x, b.y, b.w, b.h, C.brand, 12) + d.text(CHIPS[i][1], b.x + b.w / 2, b.y + 37, { ...CHIP_TEXT, wght: 600, fill: '#ffffff', anchor: 'middle' });
  }));

  const foot = { family: 'inter', wght: 500, size: 24, fill: C.meta };
  wrap(d, 'Saves check the file revision, keep your comments, and write atomically. A bad file is rejected and the last good settings stay live.', RIGHT_W, foot)
    .forEach((line, i) => d.add(d.text(line, X, 900 + i * 32, foot)));

  // Heading.
  d.add(d.text('IN-GAME EDITOR', W / 2, 1026, { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' }),
    d.text('Edit a private draft. Nothing changes for players until you save.', W / 2, 1074, { family: 'inter', wght: 500, size: 28, fill: C.meta, anchor: 'middle' }));

  d.add(`<defs>${[...defs].map(([id, body]) => `<g id="${id}">${body}</g>`).join('')}</defs>`);
  return { name: 'editor', d, duration: DUR, start: 2 * STEP + 1.0 };
}
