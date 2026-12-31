// Builds the Modrinth page assets except the hero and icons (see build3d.mjs): self-contained SVG sources -> animated WebP + stills.
// Usage: npm install && npm run build   (paths to SIEVE, PHASOR, glyphbook and a Minecraft client JAR are in package.json)
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { siGithub, siKofi, siModrinth } from 'simple-icons';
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
import * as nametags from './nametags.mjs';
import * as motd from './motd.mjs';
import * as welcome from './welcome.mjs';

const brandIcon = (i) => (c) => `<path fill="${c}" d="${i.path}"/>`;
// The Issues icon is link-icons/issues.svg (24-unit viewBox, currentColor), inlined in whatever colour the pill asks for.
const ISSUES_INNER = readFileSync(new URL('./link-icons/issues.svg', import.meta.url), 'utf8').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const issueIcon = (c) => ISSUES_INNER.replaceAll('currentColor', c);

// The project links as one white card, cut into strips at the card's own coordinates (see description.md for the row):
// [GitHub | latest Modrinth release] [Issues] [Ko-fi], each a link, plus two plain end caps. Modrinth strips CSS positioning
// and browsers do not scale image maps, so one image with clickable regions cannot stay aligned at every width.
const LINK_TEXT = { family: 'inter', wght: 500, size: 28 };
const LINK_H = 76, LINK_PAD = 46, LINK_GAP = 24, LINK_W = 1600, LINK_CARD_H = LINK_H + 2 * LINK_PAD;
const SEG_PAD = 28, ICON = 32, ICON_GAP = 12, CONTENT = ICON + ICON_GAP, DIVIDER = 2;
const OUTLINE = '#d4d4d8'; // one outline for every pill in the row, so the four controls read as one family

// The newest Modrinth release, written by update-links-release.mjs. Its version fills the right half of the GitHub pill, and
// that half links to the release. The image shows the release it was built from, so rebuild the links after each new release.
let RELEASE;
try { RELEASE = JSON.parse(readFileSync(new URL('./links-release.json', import.meta.url), 'utf8')); }
catch { throw new Error('links-release.json is missing: run `node update-links-release.mjs` first'); }
const releaseLabel = /^\d/.test(RELEASE.version) ? `v${RELEASE.version}` : RELEASE.version;

const textWidth = (label) => doc(1, 1, label).measure(label, LINK_TEXT);
/** A plain button's width: its label with the same padding on both sides as before. */
const buttonWidth = (label) => Math.ceil((textWidth(label) + 2 * SEG_PAD + CONTENT) / 2) * 2;
// Fixed width, sized for a version like v1.10-SNAPSHOT, so a new release does not move the footer or the description's percentages.
const RELEASE_HALF = Math.ceil((textWidth('v1.10-SNAPSHOT') + 2 * SEG_PAD + CONTENT + DIVIDER) / 2) * 2;
if (textWidth(releaseLabel) + 2 * SEG_PAD + CONTENT + DIVIDER > RELEASE_HALF) throw new Error(`"${releaseLabel}" does not fit the release half`);

/** Boxes in card pixels: the GitHub | release pill, then Issues and Ko-fi, centred as one row. */
function linkLayout() {
  const github = buttonWidth('GitHub');
  const widths = [github + RELEASE_HALF, buttonWidth('Issues'), buttonWidth('Ko-fi')];
  let x = (LINK_W - (widths.reduce((a, b) => a + b, 0) + LINK_GAP * (widths.length - 1))) / 2;
  const [pill, issues, kofi] = widths.map((w) => { const box = { x, w }; x += w + LINK_GAP; return box; });
  return { pill: { ...pill, github }, issues, kofi };
}
function drawLinkCard(d, { pill, issues, kofi }) {
  d.add(rect(1, 1, LINK_W - 2, LINK_CARD_H - 2, '#ffffff', 24, `stroke="${C.border}" stroke-width="2"`));
  // The split: a GitHub half and a light version half, both outlined like the other pills. Both halves' edges meet on the seam,
  // where the version half's outline is the single 2px divider.
  const top = LINK_PAD + 1, bottom = LINK_PAD + LINK_H - 1, left = pill.x + 1, right = pill.x + pill.w - 1, seam = pill.x + pill.github, r = 16;
  d.add(`<path fill="#ffffff" stroke="${OUTLINE}" stroke-width="2" d="M${seam + 1} ${top}H${left + r}A${r} ${r} 0 0 0 ${left} ${top + r}V${bottom - r}A${r} ${r} 0 0 0 ${left + r} ${bottom}H${seam + 1}Z"/>`);
  d.add(`<path fill="${C.panel}" stroke="${OUTLINE}" stroke-width="2" d="M${seam + 1} ${top}H${right - r}A${r} ${r} 0 0 1 ${right} ${top + r}V${bottom - r}A${r} ${r} 0 0 1 ${right - r} ${bottom}H${seam + 1}Z"/>`);
  const iconAt = (x, icon, fill) => `<g transform="translate(${x} ${LINK_PAD + 22}) scale(${ICON / 24})">${icon(fill)}</g>`;
  const labelAt = (x, label, fill) => d.text(label, x, LINK_PAD + 48, { ...LINK_TEXT, fill });
  d.add(iconAt(pill.x + SEG_PAD, brandIcon(siGithub), C.ink), labelAt(pill.x + SEG_PAD + CONTENT, 'GitHub', C.ink));
  // The release half: its icon (darker grey) and version (grey) are centred in the light segment, after the seam.
  const tw = textWidth(releaseLabel);
  const x = seam + DIVIDER + (RELEASE_HALF - DIVIDER - CONTENT - tw) / 2;
  d.add(iconAt(x, brandIcon(siModrinth), C.body), labelAt(x + CONTENT, releaseLabel, C.meta));
  for (const [box, label, icon] of [[issues, 'Issues', issueIcon], [kofi, 'Ko-fi', brandIcon(siKofi)]]) {
    d.add(rect(box.x + 1, LINK_PAD + 1, box.w - 2, LINK_H - 2, '#ffffff', 16, `stroke="${OUTLINE}" stroke-width="2"`));
    d.add(iconAt(box.x + SEG_PAD, icon, C.ink), labelAt(box.x + SEG_PAD + CONTENT, label, C.ink));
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
  ['links-cap-left', (b) => [0, b.pill.x]],
  ['links-github', (b) => [b.pill.x, b.pill.x + b.pill.github]],
  ['links-release', (b) => [b.pill.x + b.pill.github, b.issues.x]], // starts with the seam
  ['links-issues', (b) => [b.issues.x, b.kofi.x]],
  ['links-kofi', (b) => [b.kofi.x, b.kofi.x + b.kofi.w]],
  ['links-cap-right', (b) => [b.kofi.x + b.kofi.w, LINK_W]],
];

const builders = [
  ...linkStrips.map(([name, span]) => () => linkStrip(name, span)),
  panels.beforeAfter, panels.centering, panels.minimessage, placeholders.placeholders, motd.motd, panels.titles, panels.actionbars, panels.holograms, panels.orbit, panels.particles, panels.fireworks, panels.sounds,
  features.toasts, features.announcements, welcome.welcome, features.heads, features.rows, nametags.nametags, skins.skins, features.effects, editor.editor,
  bossbars.bossbars, textanimations.surfaces, textanimations.tokens1, textanimations.tokens2, textanimations.timing, whereitruns.whereitruns, glyphbook.glyphbook,
];

for (const dir of ['src', 'webp', 'still', '.frames']) mkdirSync(out(dir), { recursive: true });
const only = process.env.ONLY?.split(',');
// One process per asset: a single long-lived run exits without an error part-way through.
if (!only) {
  const names = ['links-cap-left', 'links-github', 'links-release', 'links-issues', 'links-kofi', 'links-cap-right', 'before-after', 'auto-center', 'minimessage', 'placeholders', 'motd', 'titles', 'actionbars', 'holograms', 'orbit', 'particles', 'fireworks', 'sounds', 'toasts', 'announcements', 'welcome', 'heads', 'rows', 'nametags', 'skins', 'effects', 'editor', 'bossbars', 'textanimations-surfaces', 'textanimations-tokens-1', 'textanimations-tokens-2', 'textanimations-timing', 'whereitruns', 'glyphbook'];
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
