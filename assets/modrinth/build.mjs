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

function button(name, label, icon, primary) {
  const t = { family: 'inter', wght: 500, size: 28 };
  const W = Math.ceil((doc(1, 1, label).measure(label, t) + 100) / 2) * 2, H = 76;
  const d = doc(W, H, label);
  const fg = primary ? '#ffffff' : C.ink;
  d.add(rect(1, 1, W - 2, H - 2, primary ? C.game : '#ffffff', 16, `stroke="${primary ? '#52525b' : '#d4d4d8'}" stroke-width="2"`));
  d.add(`<g transform="translate(28 22) scale(${32 / 24})">${icon(fg)}</g>`, d.text(label, 72, 48, { ...t, fill: fg }));
  return { name, d, duration: 0 };
}
const brandIcon = (i) => (c) => `<path fill="${c}" d="${i.path}"/>`;
const issueIcon = (c) => `<g fill="none" stroke="${c}" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1.5" fill="${c}"/></g>`;

const builders = [
  () => button('btn-github', 'GitHub', brandIcon(siGithub), true),
  () => button('btn-issues', 'Issues', issueIcon, false),
  () => button('btn-kofi', 'Ko-fi', brandIcon(siKofi), false),
  panels.beforeAfter, panels.centering, panels.minimessage, panels.titles, panels.actionbars, panels.holograms, panels.orbit, panels.particles, panels.fireworks, panels.sounds,
];

for (const dir of ['src', 'webp', 'still', '.frames']) mkdirSync(out(dir), { recursive: true });
const only = process.env.ONLY?.split(',');
// One process per asset: a single long-lived run exits without an error part-way through.
if (!only) {
  const names = ['btn-github', 'btn-issues', 'btn-kofi', 'before-after', 'auto-center', 'minimessage', 'titles', 'actionbars', 'holograms', 'orbit', 'particles', 'fireworks', 'sounds'];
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
    execFileSync('python', ['-I', out('encode.py'), dir, target, String(fps), String(fps), String(a.quality ?? 'lossless')]);
  } else {
    ffmpeg(['-i', `"${out('still', a.name + '.png')}"`], ['-c:v', 'libwebp', '-lossless', '1']);
  }
  const bytes = statSync(target).size;
  report.push({ asset: a.name, size: `${a.d.w}x${a.d.h}`, frames, seam, svgKB: Math.round(svg.length / 1024), webpKB: Math.round(bytes / 1024), ok: bytes <= BUDGET });
}
await browser.close();
for (const r of report) console.log(JSON.stringify(r));
