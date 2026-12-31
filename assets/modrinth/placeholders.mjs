// PlaceholderAPI: a join message typed in a YAML editor, and the chat line it produces for two different players.
import { C, MC, doc, rect, card, clamp, inOut, outExpo, span, win, mcWidth } from './lib.mjs';
import { crosshair, world } from './panels.mjs';

const eyebrow = { family: 'inter', wght: 600, size: 28 };
const note = { family: 'inter', wght: 500, size: 26 };
const code = { family: 'inter', wght: 500, size: 22 };
const value = { family: 'tight', wght: 600, size: 34 };
const ED = {
  bg: '#18181b', bar: '#27272a', line: '#3f3f46', gutter: '#52525b', text: '#e4e4e7', comment: '#71717a',
  key: '#c4b5fd', punct: '#a1a1aa', str: '#86efac', amber: '#fbbf24', ph: '#f63cb1', bool: '#fdba74', accent: '#a78bfa',
};

// The lines as typed. The value line is the shipped NeON key join.global_message.value.
const SRC = [
  '# join messages, resolved by PlaceholderAPI',
  'join:',
  '  global_message:',
  '    enabled: true',
  '    centered: true',
  '    value: "&e%player_name% &7joined (%server_online%)"',
];
const TOKENS = ['%player_name%', '%server_online%'];
// Completions for the Server expansion's placeholders, as the list shows them (both are in the shipped config).
const SUGGEST = ['%server_online%', '%server_max_players%'];

/** Colours one YAML line: comments, keys, booleans, and quoted text with &codes and %placeholders%. */
function yaml(src) {
  if (src.trimStart().startsWith('#')) return [[src, ED.comment]];
  const m = src.match(/^(\s*)([\w.]+)(:\s*)(.*)$/);
  if (!m) return [[src, ED.text]];
  const [, indent, key, sep, rest] = m;
  const spans = [[indent, ED.text], [key, ED.key], [sep, ED.punct]];
  if (/^(true|false)$/.test(rest)) spans.push([rest, ED.bool]);
  else for (const part of rest.split(/(%[a-z_]+%|&[0-9a-f])/)) {
    if (part) spans.push([part, /^%/.test(part) ? ED.ph : /^&/.test(part) ? ED.amber : ED.str]);
  }
  return spans.filter(([s]) => s.length);
}

export function placeholders() {
  const W = 1600, H = 1120, dur = 12, S = 3, PAD = 4, LINE = 9 * S;
  const d = doc(W, H, 'PlaceholderAPI in NeON: a join message is typed in a YAML editor, and the chat shows it resolved for each player, with live player and server values. The placeholder list is linked.', dur);
  d.add(card(W, H));
  d.add(d.text('PlaceholderAPI', 48, 70, { ...eyebrow, fill: C.brand }), d.text('placeholder list →', 1552, 70, { ...note, fill: C.brand, anchor: 'end' }));

  // ── Timing: typing at a steady rate, then the chat reacts after the reload ──
  const T0 = 0.9, CPS = 44, PAUSE = 0.12, OFF = 10.6;
  const starts = [];
  let at = T0;
  for (const s of SRC) { starts.push(at); at += s.length / CPS + PAUSE; }
  const E = starts.at(-1) + SRC.at(-1).length / CPS; // last character typed
  const A1 = E + 0.5, A2 = E + 2.8; // Alex joins, then Sam joins
  const fadeOut = (t) => 1 - inOut(span(t, OFF, 0.4));

  // ── Top: the joining player's screen with the chat, at GUI scale 3 ──
  const SCR = { x: 48, y: 92, w: 1504, h: 360 };
  // The world is drawn inside the rounded frame, so no square viewport clip is needed (it would show at the corners).
  d.add(rect(SCR.x, SCR.y, SCR.w, SCR.h, C.game, 16), world(SCR.x, SCR.y, SCR.w, SCR.h), crosshair(SCR.x + SCR.w / 2, SCR.y + SCR.h / 2));
  const CHAT_X = SCR.x + 36, CHAT_Y = SCR.y + SCR.h - 28 - LINE;
  const centred = (text) => Math.max(0, Math.floor(160 - (mcWidth(text) - 1) / 2 + 0.5));
  const message = (spans, lift, opacity) => {
    const text = spans.map(([v]) => v).join('');
    const x = CHAT_X + (PAD + centred(text)) * S;
    return d.move(rect(CHAT_X, CHAT_Y, (320 + 2 * PAD) * S, LINE, '#000000', 0, 'fill-opacity="0.5"') + d.mc(spans, x, CHAT_Y + S, { s: S }), { pos: lift, opacity });
  };
  // Alex joins: the line rises into the chat, then moves up when Sam's line arrives below it.
  const alexLift = (t) => [0, 14 * (1 - outExpo(span(t, A1, 0.6))) - LINE * inOut(span(t, A2, 0.35))];
  const samLift = (t) => [0, 14 * (1 - outExpo(span(t, A2, 0.6)))];
  d.add(message([['Alex ', MC.yellow], ['joined (12)', MC.gray]], alexLift, (t) => win(t, A1, OFF, 0.35))
    + message([['Sam ', MC.yellow], ['joined (13)', MC.gray]], samLift, (t) => win(t, A2, OFF, 0.35)));

  // ── Middle: the YAML editor ──
  const ED_BOX = { x: 48, y: 472, w: 1504, h: 392 }, RIGHT = ED_BOX.x + ED_BOX.w - 24;
  const LX = ED_BOX.x + 104, LH = 44, BASE0 = ED_BOX.y + 100;
  const typeface = { ...code, size: 28 };
  const base = (i) => BASE0 + i * LH;
  d.add(rect(ED_BOX.x, ED_BOX.y, ED_BOX.w, ED_BOX.h, ED.bg, 16, `stroke="${ED.bar}" stroke-width="2"`));
  // Tab bar: three dots, the open file, and the path to the line being edited.
  d.add(rect(ED_BOX.x, ED_BOX.y, ED_BOX.w, 56, ED.bar, 16), rect(ED_BOX.x, ED_BOX.y + 40, ED_BOX.w, 16, ED.bar));
  [ED_BOX.x + 28, ED_BOX.x + 48, ED_BOX.x + 68].forEach((cx) => d.add(`<circle cx="${cx}" cy="${ED_BOX.y + 28}" r="6" fill="${ED.line}"/>`));
  d.add(rect(ED_BOX.x + 96, ED_BOX.y + 12, 176, 44, ED.bg, 10), rect(ED_BOX.x + 106, ED_BOX.y + 12, 156, 2, ED.accent));
  d.add(d.text('config.yml', ED_BOX.x + 120, ED_BOX.y + 42, { ...code, fill: ED.text }));
  d.add(d.text('join › global_message', RIGHT, ED_BOX.y + 42, { ...code, size: 20, fill: ED.comment, anchor: 'end' }));

  // Typed text, a curtain in the editor colour that wipes it on, and the line numbers.
  const at_ = (i, n) => LX + d.measure(SRC[i].slice(0, n), typeface);
  const typed = (i) => (t) => clamp(Math.floor((t - starts[i]) * CPS), 0, SRC[i].length);
  let body = '';
  SRC.forEach((src, i) => {
    body += d.text(yaml(src), LX, base(i), typeface);
    body += d.shape('rect', { x: LX, y: base(i) - 34, width: RIGHT - LX, height: 46, fill: ED.bg }, {
      x: (t) => at_(i, typed(i)(t)),
      width: (t) => Math.max(0, RIGHT - at_(i, typed(i)(t))),
    });
    body += d.text(String(i + 1), LX - 32, base(i), { ...code, size: 20, fill: ED.gutter, anchor: 'end' });
  });

  // The caret: solid while typing, then blinks at the end of the last line until the loop closes.
  const head = (t) => {
    const i = Math.max(0, starts.findLastIndex((s) => s <= t));
    return [at_(i, typed(i)(t)), base(i) - 30];
  };
  const caret = (t) => {
    if (t < T0 - 0.2 || t >= OFF) return 0;
    if (t < E) return 1;
    return Math.floor((t - E) * 2.5) % 2 === 0 ? 1 : 0;
  };
  body += d.move(rect(0, 0, 3, 32, ED.accent), { pos: head, opacity: caret });

  // Once the reload lands, the two placeholders glow to show what the chat is about to resolve.
  const line5 = SRC[5];
  const glow = (t) => Math.max(win(t, A1, A1 + 1.2, 0.25), win(t, A2, A2 + 1.2, 0.25));
  TOKENS.forEach((tok) => {
    const idx = line5.indexOf(tok), x = at_(5, idx) - 6, w = d.measure(tok, typeface) + 12;
    body += d.move(rect(x, base(5) - 31, w, 40, ED.ph, 8, `fill-opacity="0.16" stroke="${ED.ph}" stroke-width="2"`), { opacity: glow });
  });
  body = d.move(body, { opacity: (t) => win(t, 0, OFF + 0.2, 0.5) });
  d.add(body);

  // The status line: saved and reloaded, after the last keystroke.
  const SB = ED_BOX.y + ED_BOX.h - 48;
  d.add(d.move(rect(ED_BOX.x, SB, ED_BOX.w, 48, ED.bar, 16) + rect(ED_BOX.x, SB, ED_BOX.w, 16, ED.bar)
    + `<circle cx="${ED_BOX.x + 28}" cy="${SB + 24}" r="5" fill="#4ade80"/>`
    + d.text('Saved and reloaded', ED_BOX.x + 44, SB + 30, { ...code, size: 20, fill: '#a1a1aa' })
    + d.text('YAML', RIGHT, SB + 30, { ...code, size: 20, fill: ED.comment, anchor: 'end' }),
  { opacity: (t) => win(t, E + 0.2, OFF, 0.35) }));

  // Autocomplete while the placeholder is typed: it lists the Server expansion's placeholders.
  // Drawn last so it sits over the status bar, as a dropdown does.
  const tokIdx = line5.indexOf(SUGGEST[0]);
  const tokStart = starts[5] + tokIdx / CPS, tokEnd = starts[5] + (tokIdx + SUGGEST[0].length) / CPS;
  const popX = at_(5, tokIdx) - 8, popY = base(5) + 14;
  const popup = rect(popX, popY, 380, SUGGEST.length * 34 + 14, ED.bar, 10, `stroke="${ED.line}" stroke-width="2"`)
    + rect(popX + 6, popY + 7, 368, 34, ED.line, 6)
    + SUGGEST.map((s, k) => d.text(s, popX + 22, popY + 31 + k * 34, { ...typeface, size: 24, fill: k === 0 ? ED.ph : '#d4d4d8' })).join('');
  // Long enough to read; it closes after the choice is made.
  d.add(d.move(popup, { opacity: (t) => win(t, tokStart, tokEnd + 0.9, 0.15) }));

  // ── Bottom: each placeholder with its live value, and the link to the list ──
  const CHIP_Y = 904, CHIP_H = 84, CHIP_W = 480, GAP = 32;
  const chipIn = (i) => (t) => inOut(span(t, 0.3 + i * 0.12, 0.5)) * fadeOut(t);
  const chipLift = (i) => (t) => [0, 18 * (1 - outExpo(span(t, 0.3 + i * 0.12, 0.8)))];
  const swap = (t) => inOut(span(t, A2, 0.35));
  const valueChip = (i, raw, from, to) => {
    const x = 48 + i * (CHIP_W + GAP), cy = CHIP_Y + 52;
    const ax = x + 28 + d.measure(raw, { ...code, size: 24 }) + 18;
    const inner = rect(x, CHIP_Y, CHIP_W, CHIP_H, '#fafafa', 16, `stroke="${C.border}" stroke-width="2"`)
      + d.text(raw, x + 28, cy, { ...code, size: 24, fill: '#be185d' })
      + d.text('→', ax, cy, { ...code, size: 24, fill: C.meta })
      + d.move(d.text(from, ax + 44, cy + 4, value), { opacity: (t) => 1 - swap(t) })
      + d.move(d.text(to, ax + 44, cy + 4, value), { opacity: swap, pos: (t) => [0, 12 * (1 - outExpo(span(t, A2, 0.5)))] });
    return d.move(inner, { pos: chipLift(i), opacity: chipIn(i) });
  };
  d.add(valueChip(0, '%player_name%', 'Alex', 'Sam'), valueChip(1, '%server_online%', '12', '13'));
  const cta = 48 + 2 * (CHIP_W + GAP);
  d.add(d.move(rect(cta, CHIP_Y, CHIP_W, CHIP_H, C.brand, 16)
    + d.text('Browse every placeholder', cta + 28, CHIP_Y + 52, { ...note, size: 26, wght: 600, fill: '#ffffff' })
    + d.text('→', cta + CHIP_W - 28, CHIP_Y + 52, { ...code, size: 28, fill: '#ffffff', anchor: 'end' }),
  { pos: chipLift(2), opacity: chipIn(2) }));

  d.add(d.text('PLACEHOLDERS, RESOLVED LIVE', W / 2, 1050, { family: 'tight', wght: 600, size: 44, track: -0.02, anchor: 'middle' }));
  d.add(d.text('Resolved before MiniMessage, so colours and clicks still work.', W / 2, 1098, { ...note, size: 28, fill: C.meta, anchor: 'middle' }));
  return { name: 'placeholders', d, duration: dur, start: 9.6, fps: 20, quality: 90 };
}
