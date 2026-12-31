// Builds the Modrinth page assets except the hero and icons (see build3d.mjs): self-contained SVG sources -> animated WebP + stills.
// Usage: npm install && npm run build   (paths to SIEVE, PHASOR, glyphbook and a Minecraft client JAR are in package.json)
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { siGithub, siKofi } from 'simple-icons';
import { PNG } from 'pngjs';
import { C, doc, rect, out, FPS } from './lib.mjs';
import * as panels from './panels.mjs';
import * as features from './features.mjs';
import * as editor from './editor.mjs';
import * as skins from './skins.mjs';
import * as placeholders from './placeholders.mjs';
import * as bossbars from './bossbars.mjs';
import * as textanimations from './textanimations.mjs';
import * as whereitruns from './whereitruns.mjs';
import * as glyphbook from './glyphbook.mjs';

const brandIcon = (i) => (c) => `<path fill="${c}" d="${i.path}"/>`;
const issueIcon = (c) => `<g fill="none" stroke="${c}" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1.5" fill="${c}"/></g>`;

// The three project links as one white card, cut into five strips at the card's own coordinates. The description lays the
// strips out in a row (see description.md): each button's strip is a link, the two end caps are plain. Modrinth strips CSS
// positioning and browsers do not scale image maps, so one image with clickable regions cannot stay aligned at every width.
const LINK_TEXT = { family: 'inter', wght: 500, size: 28 };
const LINK_H = 76, LINK_PAD = 46, LINK_GAP = 24, LINK_W = 1600, LINK_CARD_H = LINK_H + 2 * LINK_PAD;
const LINKS = [
  { label: 'GitHub', icon: brandIcon(siGithub), primary: true },
  { label: 'Issues', icon: issueIcon, primary: false },
  { label: 'Ko-fi', icon: brandIcon(siKofi), primary: false },
];
/** Each button's box in card pixels, centred with the same measured widths as before. */
function linkLayout() {
  const widths = LINKS.map(({ label }) => Math.ceil((doc(1, 1, label).measure(label, LINK_TEXT) + 100) / 2) * 2);
  let x = (LINK_W - (widths.reduce((a, b) => a + b, 0) + LINK_GAP * (LINKS.length - 1))) / 2;
  return LINKS.map((link, i) => { const box = { ...link, x, w: widths[i] }; x += widths[i] + LINK_GAP; return box; });
}
function drawLinkCard(d, boxes) {
  d.add(rect(1, 1, LINK_W - 2, LINK_CARD_H - 2, '#ffffff', 24, `stroke="${C.border}" stroke-width="2"`));
  for (const { label, icon, primary, x, w } of boxes) {
    const fg = primary ? '#ffffff' : C.ink;
    d.add(rect(x + 1, LINK_PAD + 1, w - 2, LINK_H - 2, primary ? C.game : '#ffffff', 16, `stroke="${primary ? '#52525b' : '#d4d4d8'}" stroke-width="2"`));
    d.add(`<g transform="translate(${x + 28} ${LINK_PAD + 22}) scale(${32 / 24})">${icon(fg)}</g>`, d.text(label, x + 72, LINK_PAD + 48, { ...LINK_TEXT, fill: fg }));
  }
}
/** A strip of the whole card: the viewBox origin keeps the card's own coordinates, so strips join without seams. */
function linkStrip(name, span) {
  const boxes = linkLayout();
  const [x0, x1] = span(boxes);
  const d = doc(x1 - x0, LINK_CARD_H, name, 0, [x0, 0]);
  drawLinkCard(d, boxes);
  return { name, d, duration: 0 };
}
const linkStrips = [
  ['links-cap-left', (b) => [0, b[0].x]],
  ['links-github', (b) => [b[0].x, b[1].x]],
  ['links-issues', (b) => [b[1].x, b[2].x]],
  ['links-kofi', (b) => [b[2].x, b[2].x + b[2].w]],
  ['links-cap-right', (b) => [b[2].x + b[2].w, LINK_W]],
];

const builders = [
  ...linkStrips.map(([name, span]) => () => linkStrip(name, span)),
  panels.beforeAfter, panels.centering, panels.minimessage, placeholders.placeholders, panels.titles, panels.actionbars, panels.holograms, panels.orbit, panels.particles, panels.fireworks, panels.sounds,
  features.toasts, features.announcements, features.heads, features.rows, skins.skins, features.effects, editor.editor,
  bossbars.bossbars, textanimations.surfaces, textanimations.tokens1, textanimations.tokens2, textanimations.timing, whereitruns.whereitruns, glyphbook.glyphbook,
];

for (const dir of ['src', 'webp', 'still', '.frames']) mkdirSync(out(dir), { recursive: true });
const only = process.env.ONLY?.split(',');
// One process per asset: a single long-lived run exits without an error part-way through.
if (!only) {
  const names = ['links-cap-left', 'links-github', 'links-issues', 'links-kofi', 'links-cap-right', 'before-after', 'auto-center', 'minimessage', 'placeholders', 'titles', 'actionbars', 'holograms', 'orbit', 'particles', 'fireworks', 'sounds', 'toasts', 'announcements', 'heads', 'rows', 'skins', 'effects', 'editor', 'bossbars', 'textanimations-surfaces', 'textanimations-tokens-1', 'textanimations-tokens-2', 'textanimations-timing', 'whereitruns', 'glyphbook'];
  const run = (name) => spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, ONLY: name } }).status === 0;
  // A child occasionally dies without an error on this machine; retry before reporting it.
  const failed = names.filter((name) => ![1, 2, 3].some(() => run(name)));
  if (failed.length) console.error('FAILED:', failed.join(', '));
  process.exit(failed.length ? 1 : 0);
}
// Images linked from GitHub are not subject to Modrinth's 1 MiB upload cap; this keeps page weight in check.
const BUDGET = 2.5 * 1024 * 1024;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ deviceScaleFactor: 1 }); // sources are already authored at 2x
const report = [];
for (const make of builders) {
  const a = make();
  if (!only.includes(a.name)) continue;
  const svg = a.d.toString();
  if (/<(linear|radial|mesh)Gradient|-gradient\(/i.test(svg)) throw new Error('gradient in ' + a.name);
  writeFileSync(out('src', a.name + '.svg'), svg);
  await page.setViewportSize({ width: a.d.w, height: a.d.h });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`);
  const shot = async (t) => {
    await page.evaluate(async (t) => {
      const s = document.querySelector('svg');
      s.pauseAnimations(); s.setCurrentTime(t);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, t);
    return page.screenshot({ omitBackground: true });
  };
  const start = a.start ?? 0;
  const first = await shot(start);
  writeFileSync(out('still', a.name + '.png'), first);
  const target = out('webp', a.name + '.webp');
  const ffmpeg = (input, extra) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, ...extra, target], { shell: true });
  let frames = 1, seam = null;
  if (a.duration) {
    const dir = out('.frames', a.name);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
    const fps = a.fps ?? FPS;
    frames = Math.round(a.duration * fps);
    for (let i = 0; i < frames; i++) writeFileSync(join(dir, `f${String(i).padStart(3, '0')}.png`), i ? await shot(start + i / fps) : first);
    // Seam: pixels that differ visibly between t=0 and t=duration.
    const [p, q] = [first, await shot(start + a.duration)].map((b) => PNG.sync.read(b).data);
    seam = 0;
    for (let i = 0; i < p.length; i += 4) if (Math.max(...[0, 1, 2, 3].map((c) => Math.abs(p[i + c] - q[i + c]))) > 24) seam++;
    execFileSync('python', ['-I', out('encode.py'), dir, target, String(fps), String(fps), String(a.quality ?? 'lossless'), String(a.bits ?? 8)]);
  } else {
    ffmpeg(['-i', `"${out('still', a.name + '.png')}"`], ['-c:v', 'libwebp', '-lossless', '1']);
  }
  const bytes = statSync(target).size;
  report.push({ asset: a.name, size: `${a.d.w}x${a.d.h}`, frames, seam, svgKB: Math.round(svg.length / 1024), webpKB: Math.round(bytes / 1024), ok: bytes <= BUDGET });
}
await browser.close();
for (const r of report) console.log(JSON.stringify(r));
