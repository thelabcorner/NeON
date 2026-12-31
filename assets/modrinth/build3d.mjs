// Renders the voxel scenes in world.js: the hero (animated WebP) and the project icon (GIF).
// Modrinth flattens WebP icons to one frame but serves GIFs untouched, so the icon must be GIF.
// Usage: npm run build:3d   ONLY=hero|icon   STILLS=0,2,3.2 (seconds) for a quick look
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import { C, MC, doc, glyph, mcWidth, out, rect, texture } from './lib.mjs';

const NAMES = ['hero', 'icon'];
const only = process.env.ONLY;
if (!only) {
  const run = (name) => spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, ONLY: name } }).status === 0;
  const failed = NAMES.filter((name) => ![1, 2, 3].some(() => run(name)));
  if (failed.length) console.error('FAILED:', failed.join(', '));
  process.exit(failed.length ? 1 : 0);
}

const glyphs = Object.fromEntries([...new Set('NeO✧[]+-10┏┓┗┛ WELCOME TO NEON!Happy configging!AlexLeave holograms with NeON can be multiline!xHue')].map((ch) => {
  const r = glyph(ch.codePointAt(0));
  return [ch, { ascent: r.ascent, scale: r.scale, advance: r.advance, rows: Array.from({ length: r.h }, (_, y) => Array.from({ length: r.w }, (_, x) => (r.bits[y * r.w + x] ? '#' : '.')).join('')) }];
}));

const tex = Object.fromEntries([
  ...['grass_block_top', 'grass_block_side', 'grass_block_side_overlay', 'dirt', 'stone', 'sand', 'oak_log', 'oak_leaves', 'water_still', 'short_grass', 'poppy', 'dandelion', 'cornflower'].map((n) => 'block/' + n),
  ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => ['particle/spark_' + i, 'particle/generic_' + i]),
  'particle/glint', 'environment/moon_phases', 'environment/clouds',
].map((path) => { const p = texture(path); return [path.split('/').pop(), { w: p.width, h: p.height, data: p.data.toString('base64') }]; }));

// The player's skin: the user's own file, read here and never copied into the repo.
const skin = PNG.sync.read(readFileSync(new URL('./skin/player.png', import.meta.url)));
tex.skin = { w: skin.width, h: skin.height, data: skin.data.toString('base64') };

const isHero = only === 'hero';
const W = isHero ? 1600 : 576, H = isHero ? 1008 : 576, SCENE = isHero ? 800 : 576; // the footer below the scene holds two rows
const FPS = isHero ? 25 : 100 / 3; // GIF timing is in 10 ms steps: 30 ms per frame

// The platforms NeON runs on, from docs/platform-compatibility.md. Each logo is the project's own mark; see logos/README.md.
const PLATFORMS = [
  { logo: 'papermc', name: 'Paper', note: 'Holograms and toasts' },
  { logo: 'purpur', name: 'Purpur', note: 'Paper-family build' },
  { logo: 'folia', name: 'Folia', note: 'Region-threaded' },
  { logo: 'spigot', name: 'Spigot', note: 'No holograms or toasts', colour: '#ED8106' },
];

/** A logo's markup, embedded unchanged. Its ids are prefixed so several logos can share the page. */
function logo(file, x, y, size, colour) {
  const raw = readFileSync(out('logos', `${file}.svg`), 'utf8');
  const viewBox = /viewBox="([^"]+)"/.exec(raw)[1];
  let body = raw.slice(raw.indexOf('>', raw.indexOf('<svg')) + 1, raw.lastIndexOf('</svg>'));
  for (const m of raw.matchAll(/\bid="([^"]+)"/g)) {
    const id = m[1];
    body = body.split(`id="${id}"`).join(`id="${file}-${id}"`).split(`url(#${id})`).join(`url(#${file}-${id})`);
  }
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${viewBox}"${colour ? ` fill="${colour}"` : ''}>${body}</svg>`;
}

/** Everything drawn over the scene: the footer, and the two chat lines the plugin sends. */
function overlay() {
  if (!isHero) return '';
  const d = doc(W, H, 'NeON, built from blocks and floating over a night landscape. A player joins, a firework goes up, the player leaves.');
  // Row one: the headline, and the facts as chips.
  // NeON takes the logo's four letter colours. The cyan is darkened to 3:1 on white (AA for large text), keeping its hue; the full stop stays black.
  const NEON = ['#05A5A9', '#AF00FB', '#5900FF', '#0178FF'];
  const headline = [['Make every join and leave ', C.ink], ...'NeON'.split('').map((ch, i) => [ch, NEON[i]]), ['.', C.ink]];
  d.add(d.text(headline, 56, 860, { family: 'tight', wght: 600, size: 40, track: -0.015, fill: C.ink }));
  let x = W - 56;
  for (const v of ['CC BY-NC-SA 4.0', 'JAVA 21+', 'MINECRAFT 1.21.4+']) {
    const t = { family: 'inter', wght: 600, size: 22, track: 0.06 }, w = d.measure(v, t) + 32;
    x -= w;
    d.add(rect(x, 823, w, 46, C.panel, 10), d.text(v, x + 16, 854, { ...t, fill: C.body }));
    x -= 12;
  }
  // Row two: every platform NeON runs on, each with its logo and what it changes.
  d.add(rect(56, 896, W - 112, 2, C.border));
  const ROW = 920, ROW_H = 64, cy = ROW + ROW_H / 2;
  const lead = { family: 'inter', wght: 600, size: 18, track: 0.12, fill: C.meta };
  d.add(d.text('RUNS ON', 56, cy + 6, lead));
  // The chips share the row's width equally, so the row meets both margins.
  const GAP = 12, first = 56 + d.measure('RUNS ON', lead) + 28, cell = (W - 56 - first - GAP * (PLATFORMS.length - 1)) / PLATFORMS.length;
  PLATFORMS.forEach((p, i) => {
    const px = first + i * (cell + GAP);
    const name = { family: 'inter', wght: 600, size: 24, fill: C.ink }, note = { family: 'inter', wght: 500, size: 18, fill: C.meta };
    d.add(rect(px, ROW, cell, ROW_H, C.panel, 14), logo(p.logo, px + 14, cy - 20, 40, p.colour), d.text(p.name, px + 68, ROW + 28, name), d.text(p.note, px + 68, ROW + 50, note));
  });
  const line = (id, spans) => { const w = mcWidth(spans.map((s) => s[0]).join('')) * 4; return `<g id="${id}" opacity="0">${rect(0, 716, w + 72, 48, '#000000', 0, 'fill-opacity="0.45"')}${d.mc(spans, 48, 724, { s: 4 })}</g>`; };
  d.add(line('join', [['[', MC.dgray], ['+', MC.green], ['] ', MC.dgray], ['xHue', MC.white]]), line('leave', [['[', MC.dgray], ['-', MC.red], ['] ', MC.dgray], ['xHue', MC.white]]));
  return d.toString();
}
const html = `<!doctype html><style>html,body{margin:0;background:transparent}#card{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#fff;border-radius:${isHero ? 24 : 0}px}canvas{display:block;width:${W}px;height:${SCENE}px}svg{position:absolute;inset:0}</style>
<div id="card"><canvas id="gl"></canvas>${overlay()}</div><script>window.NEON=${JSON.stringify({ glyphs, tex, mode: only })}</script><script type="module" src="/world.js"></script>`;
const files = { '/': ['text/html; charset=utf-8', () => html], '/world.js': ['text/javascript; charset=utf-8', () => readFileSync(out('world.js'))] };
for (const f of ['three.module.js', 'three.core.js']) files['/' + f] = ['text/javascript; charset=utf-8', () => readFileSync(out('node_modules/three/build', f))];

async function open() {
const browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) console.error(m.text()); });
page.on('pageerror', (e) => { console.error(String(e.stack ?? e)); process.exit(2); });
await page.route('**/*', (route) => { const f = files[new URL(route.request().url()).pathname]; return f ? route.fulfill({ contentType: f[0], body: f[1]() }) : route.fulfill({ status: 404, body: '' }); });
await page.goto('http://neon.localhost/');
await page.waitForFunction(() => window.scene3d, null, { timeout: 120000 });
const shot = async (t) => {
  await page.evaluate(async (t) => {
    window.scene3d.draw(t);
    for (const [id, v] of Object.entries(window.scene3d.chat?.(t) ?? {})) { const g = document.getElementById(id); g.setAttribute('opacity', v.o); g.setAttribute('transform', `translate(0 ${v.y})`); }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, t);
  return page.screenshot({ omitBackground: true });
};
return { browser, page, shot };
}
const { browser, page, shot } = await open();
const dur = await page.evaluate(() => window.scene3d.dur);

const dir = out('.frames', only);
rmSync(dir, { recursive: true, force: true });
for (const d of [dir, out('still'), out('webp'), out('icon')]) mkdirSync(d, { recursive: true });
if (process.env.STILLS) {
  for (const t of process.env.STILLS.split(',')) writeFileSync(join(dir, `t${t}.png`), await shot(+t));
  await browser.close();
  console.log('stills in', dir);
  process.exit(0);
}
const frames = Math.round(dur * FPS);
const first = await shot(0);
// Frames are independent, so a few browsers share them.
const team = [{ shot }, ...(await Promise.all([1, 2, 3].map(open)))];
await Promise.all(team.map(async (w, k) => {
  for (let i = k; i < frames; i += team.length) writeFileSync(join(dir, `f${String(i).padStart(3, '0')}.png`), await w.shot(i / FPS));
  await w.browser?.close();
}));
const last = await shot(dur);
await browser.close();
const [p, q] = [first, last].map((b) => PNG.sync.read(b).data);
let seam = 0;
for (let i = 0; i < p.length; i += 4) if (Math.max(...[0, 1, 2].map((c) => Math.abs(p[i + c] - q[i + c]))) > 24) seam++;
writeFileSync(isHero ? out('still/hero.png') : out('icon', only + '.png'), first);

const target = isHero ? out('webp/hero.webp') : out('icon', only + '.gif');
if (isHero) execFileSync('python', ['-I', out('encode.py'), dir, target, '25', '25', process.env.QUALITY ?? '68']);
else execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '100/3', '-i', join(dir, 'f%03d.png'), '-filter_complex', '"split[a][b];[a]palettegen=max_colors=96:stats_mode=full:reserve_transparent=1[p];[b][p]paletteuse=dither=none:diff_mode=rectangle"', '-loop', '0', target], { shell: true }); // ffmpeg is a .cmd shim here
console.log(JSON.stringify({ asset: only, size: `${W}x${H}`, frames, seam, KB: Math.round(statSync(target).size / 1024) }));
