// /welcome: the sender greets the most recent joiner, and the line goes out as normal chat.
// Scenes are hard cuts: each chat line, typed command and strip row switches on or off at once. The chat log
// clears at END, so the loop closes on an empty box.
import { C, MC, doc, rect, card, win, mcWidth } from './lib.mjs';

const W = 1600, H = 1330, DUR = 15, END = 14.6;
const S = 4, X = 80;               // chat text: 4 device px per GUI px, left edge of the log
const SLOT = (k) => 136 + k * 60;  // chat log rows, oldest at the top
const eyebrow = { family: 'inter', wght: 600, size: 28 };
const note = { family: 'inter', wght: 500, size: 26 };
const code = { family: 'inter', wght: 500, size: 24 };
const label = { family: 'inter', wght: 600, size: 22, track: 0.04 };
const caption = (d, str, y) => d.add(d.text(str, W / 2, y, { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' }));
/** Source text with placeholders picked out, as in the MiniMessage panel. */
const syntax = (src) => src.split(/(%[a-z_]+%)/).filter(Boolean).map((part) => [part, /^%/.test(part) ? '#15803d' : C.ink]);

// Vanilla join and leave lines, and the replies the command prints.
const JOIN = (name) => [['[', MC.dgray], ['+', MC.green], ['] ', MC.dgray], [`${name} joined the game`, MC.gray]];
const SAM = (text) => [['<Sam> ', MC.white], [text, MC.white]];
const NEON = (text) => [['[NeON] ', MC.aqua], [text, MC.gray]];

// Chat lines in arrival order: [slot, time, spans].
const LINES = [
  [0, 0.6, JOIN('Alex')],
  [1, 3.0, SAM('A warm welcome to Alex!')],
  [2, 5.3, NEON('Your personal welcome-back message was saved.')],
  [3, 6.2, JOIN('Jordan')],
  [4, 8.1, SAM('Good to see you again, Jordan!')],
  [5, 9.2, [['[-] Jordan left the game', MC.yellow]]],
  [6, 10.7, NEON('The most recent joiner is no longer online.')],
];

// What the sender types in the input bar: [from, to, text].
const TYPED = [
  [2.0, 3.0, '/welcome'],
  [3.6, 5.2, '/welcome set Good to see you again, %p%!'],
  [7.2, 8.1, '/welcome'],
  [9.8, 10.7, '/welcome'],
];

// The rule behind each moment: [from, to, label, line that applies].
const STRIP = [
  [0.6, 3.0, 'messages.first_time', '"A warm welcome to %p%!"'],
  [3.6, 6.0, '/welcome set', '/welcome set Good to see you again, %p%!'],
  [6.2, 9.1, 'returning, personal set', '"Good to see you again, %p%!"'],
  [9.2, END, 'joiner left', 'no greeting; the sender is told'],
];

// Rules that always apply: [title, two lines of body].
const TILES = [
  ['messages.first_time', ['Used when the joiner has', 'never played here.']],
  ['messages.returning', ['Used for anyone who has played', 'before, unless the sender set one.']],
  ['/welcome set <message>', ['Replaces returning for the sender.', 'Saved to them, follows their UUID.']],
  ['Five-minute rotation', ['A line is not reused for five', 'minutes, counted per list.']],
  ['Guards', ['Joiner offline or hidden: nothing', 'is sent, and the sender is told.']],
  ['Aliases /w and /wb', ['Free by default. EssentialsX keeps', 'them unless replace_existing: true.']],
];

export function welcome() {
  const d = doc(W, H, 'The /welcome command: the sender greets the most recent joiner. First joins and returning joins have their own lists, a personal message overrides the returning list, lines do not repeat for five minutes, and offline or hidden joiners get no greeting.', DUR);
  d.add(card(W, H));

  d.add(d.text('Greet the newest player, as yourself', 48, 71, { ...eyebrow, fill: C.brand }));
  d.add(d.text('/welcome  ·  /welcomeback  ·  /w  ·  /wb', 1552, 71, { ...note, fill: C.meta, anchor: 'end' }));

  // Chat box: the log, then the input bar that the typed command appears in.
  d.add(rect(48, 92, 1504, 560, C.game, 16));
  for (const [slot, at, spans] of LINES) d.add(d.move(d.mc(spans, X, SLOT(slot), { s: S }), { opacity: (t) => win(t, at, END, 0.02) }));
  d.add(rect(64, 588, 1472, 48, '#09090b', 0, 'fill-opacity="0.8"'));
  for (const [from, to, text] of TYPED) {
    const cursor = rect(X + mcWidth(text) * S + 4, 598, 4, 32, MC.white);
    d.add(d.move(d.mc(text, X, 598, { s: S }) + cursor, { opacity: (t) => win(t, from, to, 0.02) }));
  }

  // What the sender types, and what goes out, for the moment on screen.
  d.add(rect(48, 668, 1504, 140, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`));
  d.add(d.text('What the sender types, and what goes out', 80, 696, { ...note, size: 22, wght: 600, fill: C.meta }));
  for (const [from, to, lbl, line] of STRIP) {
    d.add(d.move(d.text(lbl, 1520, 711, { ...label, fill: C.brand, anchor: 'end' }) + d.text(syntax(line), 80, 736, code), { opacity: (t) => win(t, from, to, 0.02) }));
  }

  // Rules, two rows of three.
  TILES.forEach(([title, body], i) => {
    const x = 48 + (i % 3) * 504, y = 828 + Math.floor(i / 3) * 164;
    d.add(rect(x, y, 496, 150, C.game, 14));
    d.add(d.text(title, x + 26, y + 48, { ...eyebrow, fill: MC.white }));
    body.forEach((t, k) => d.add(d.text(t, x + 26, y + 90 + k * 30, { ...note, size: 24, fill: MC.gray })));
  });

  caption(d, 'GREET THE MOST RECENT JOINER', 1206);
  d.add(d.text('The sender posts the line, so chat plugins format it.', W / 2, 1254, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  d.add(d.text('First joins and returning joins use their own lists.', W / 2, 1288, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));

  return { name: 'welcome', d, duration: DUR, start: 11 };
}
