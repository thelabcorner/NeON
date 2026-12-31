// Shared drawing kit: outlined UI type, Minecraft type (decoded with glyphbook), and PHASOR motion tracks.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as fontkit from 'fontkit';
import { PNG } from 'pngjs';

export const root = dirname(fileURLToPath(import.meta.url));
export const out = (...p) => join(root, ...p);
const [sieveDir, phasorDir, glyphbookDir, clientJar] = process.argv.slice(2).map((p) => resolve(p));
if (!clientJar) throw new Error('usage: node --import tsx build.mjs <SIEVE> <PHASOR> <glyphbook> <minecraft-1.21.4.jar>');
const load = (...p) => import(pathToFileURL(join(...p)).href);
export const { compile: sieveCompile, blueNoise } = await load(sieveDir, 'dist/index.js');
const { compileSvgAnimation } = await load(phasorDir, 'dist/index.js');
const { CatalogModel } = await load(glyphbookDir, 'src/lib/catalog.ts');
const { bitmapGrid, decodeBitmapCell, decodeUnihex, spaceRaster } = await load(glyphbookDir, 'src/lib/raster.ts');
const { readZip, extract } = await load(glyphbookDir, 'src/lib/zip.ts');

export const C = {
  ink: '#09090b', body: '#52525b', meta: '#71717a', muted: '#a1a1aa', border: '#e4e4e7', panel: '#f4f4f5',
  game: '#18181b', grid: '#3f3f46', brand: '#5a00ff',
};
// Minecraft's own chat colours, only used inside game surfaces.
export const MC = {
  white: '#ffffff', gray: '#aaaaaa', dgray: '#555555', green: '#55ff55', aqua: '#55ffff',
  pink: '#ff55ff', yellow: '#ffff55', red: '#ff5555', gold: '#ffaa00',
};

// ── UI type (OFL fonts, fetched once, emitted as outlines) ──────────────────
const GF = 'https://raw.githubusercontent.com/google/fonts/main/ofl/';
const FONT_FILES = {
  tight: 'intertight/InterTight%5Bwght%5D.ttf',
  inter: 'inter/Inter%5Bopsz%2Cwght%5D.ttf',
  mono: 'jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf',
};
mkdirSync(out('.fonts'), { recursive: true });
const base = {};
for (const [key, path] of Object.entries(FONT_FILES)) {
  const file = out('.fonts', key + '.ttf');
  if (!existsSync(file)) {
    const res = await fetch(GF + path);
    if (!res.ok) throw new Error('font download failed: ' + path);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  base[key] = fontkit.openSync(file);
}
const variations = {};
const font = (family, wght) => (variations[family + wght] ??= base[family].getVariation(
  family === 'inter' ? { wght, opsz: 14 } : { wght }));

// ── Minecraft type: the same decode path glyphbook's site uses ──────────────
const model = new CatalogModel(JSON.parse(readFileSync(join(glyphbookDir, 'src/data/catalog.json'), 'utf8')));
const VERSION = '1.21.4';
const providers = model.profile(VERSION).fonts.default.providers;
const jar = readFileSync(clientJar);
const entries = new Map(readZip(jar).map((e) => [e.name, e]));
/** A texture from the local client jar. Read at build time only; never copied into the repo. */
export const texture = (path) => PNG.sync.read(Buffer.from(extract(jar, entries.get(`assets/minecraft/textures/${path}.png`))));
const sheets = new Map();
const glyphCache = new Map();
export function glyph(cp) {
  if (glyphCache.has(cp)) return glyphCache.get(cp);
  const { mapping } = model.support(cp, VERSION, 'default');
  if (!mapping) throw new Error('no Minecraft glyph for U+' + cp.toString(16));
  const p = providers[mapping.provider];
  let raster;
  if (p.type === 'space') raster = spaceRaster(mapping.advance);
  else if (p.type === 'unihex') raster = decodeUnihex(model.unihexGlyph(p.set, cp), cp, p.overrides);
  else if (p.type === 'bitmap') {
    if (!sheets.has(p.file)) sheets.set(p.file, PNG.sync.read(Buffer.from(extract(jar, entries.get(p.file)))));
    let col, row;
    bitmapGrid(p.chars).rows.forEach((codes, r) => codes.forEach((code, c) => { if (code === cp) { col = c; row = r; } }));
    raster = decodeBitmapCell(sheets.get(p.file), bitmapGrid(p.chars.slice(0, 1)).cols, p.chars.length, col, row, p.height, p.ascent);
  } else throw new Error('unsupported provider ' + p.type);
  glyphCache.set(cp, raster);
  return raster;
}
// Pixel runs as an SVG path, in GUI pixels with the baseline at y = 7.
function pixelPath(r) {
  let d = '';
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    if (!r.bits[y * r.w + x]) continue;
    let len = 1;
    while (x + len < r.w && r.bits[y * r.w + x + len]) len++;
    d += `M${x * r.scale} ${7 - r.ascent + y * r.scale}h${len * r.scale}v${r.scale}h${-len * r.scale}z`;
    x += len;
  }
  return d;
}
export const mcWidth = (str, bold = false) => [...str].reduce((a, ch) => a + glyph(ch.codePointAt(0)).advance + (bold ? 1 : 0), 0);

const n = (v) => +v.toFixed(2);
const shade = (hex) => '#' + [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) >> 2).toString(16).padStart(2, '0')).join('');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export const rect = (x, y, w, h, fill, r = 0, extra = '') =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
export const card = (w, h) => rect(1, 4, w - 2, h - 5, C.ink, 24, 'fill-opacity="0.05"')
  + rect(1, 1, w - 2, h - 5, '#ffffff', 24, `stroke="${C.border}" stroke-width="2"`);

// ── Easing over a loop ──────────────────────────────────────────────────────
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const inOut = (v) => { const k = clamp(v); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; };
export const outExpo = (v) => (v >= 1 ? 1 : 1 - 2 ** (-10 * clamp(v)));
export const outBack = (v) => { const k = clamp(v) - 1; return 1 + 2.4 * k ** 3 + 1.4 * k ** 2; };
/** Progress of t through [start, start+len]. */
export const span = (t, start, len) => clamp((t - start) / len);
/** 0 → 1 → 0 window with soft edges. */
export const win = (t, on, off, fade = 0.3) => Math.min(inOut(span(t, on, fade)), 1 - inOut(span(t, off, fade)));

export const FPS = 30;

// ── Document ────────────────────────────────────────────────────────────────
/** `origin` is the layout point at the canvas's top left, so one piece of a larger layout keeps its coordinates. */
export function doc(w, h, label, duration = 0, origin = [0, 0]) {
  const defs = new Map();
  const parts = [];
  const tracks = [];
  const late = []; // already-animated markup (SIEVE), inserted after PHASOR runs
  let ids = 0;

  function measure(str, { family = 'inter', wght = 400, size = 26, track = 0 } = {}) {
    const f = font(family, wght);
    const run = f.layout(str);
    return (run.positions.reduce((a, p) => a + p.xAdvance, 0) * size) / f.unitsPerEm + track * size * Math.max(0, run.glyphs.length - 1);
  }
  function text(spans, x, y, opts = {}) {
    const { family = 'inter', wght = 400, size = 26, track = 0, fill = C.ink, anchor = 'start' } = opts;
    const list = typeof spans === 'string' ? [[spans, fill]] : spans;
    const f = font(family, wght);
    const s = size / f.unitsPerEm;
    const total = measure(list.map((l) => l[0]).join(''), opts);
    let cx = anchor === 'middle' ? x - total / 2 : anchor === 'end' ? x - total : x;
    return list.map(([str, color]) => {
      const run = f.layout(str);
      const uses = run.glyphs.map((g, i) => {
        if (g.id === 0) throw new Error(`missing glyph in ${family}: "${str}"`);
        const id = `${family[0]}${wght}-${g.id}`;
        const d = g.path.toSVG();
        const p = run.positions[i];
        let use = '';
        if (d) {
          defs.set(id, d);
          use = `<use href="#${id}" transform="translate(${n(cx + p.xOffset * s)} ${n(y - p.yOffset * s)}) scale(${+s.toFixed(5)} ${-+s.toFixed(5)})"/>`;
        }
        cx += p.xAdvance * s + track * size;
        return use;
      }).join('');
      return `<g fill="${color}">${uses}</g>`;
    }).join('');
  }
  /** Minecraft text. (x, y) is the top of the line; s is device px per GUI px. */
  function mc(spans, x, y, { s = 4, anchor = 'start', bold = false, italic = false, shadow = true, fill = MC.white } = {}) {
    const list = typeof spans === 'string' ? [[spans, fill]] : spans;
    const total = list.reduce((a, [str]) => a + (typeof str === 'number' ? str : mcWidth(str, bold)), 0);
    let pen = anchor === 'middle' ? -total / 2 : anchor === 'end' ? -total : 0;
    let back = '', front = '';
    for (const [str, color] of list) {
      if (typeof str === 'number') { pen += str; continue; } // a bare number span is an exact pixel offset
      let uses = '';
      for (const ch of str) {
        const cp = ch.codePointAt(0);
        const r = glyph(cp);
        const d = pixelPath(r);
        if (d) {
          const id = 'm' + cp.toString(16);
          defs.set(id, d);
          uses += `<use href="#${id}" x="${n(pen)}"/>` + (bold ? `<use href="#${id}" x="${n(pen + 1)}"/>` : '');
        }
        pen += r.advance + (bold ? 1 : 0);
      }
      front += `<g fill="${color}">${uses}</g>`;
      if (shadow) back += `<g fill="${shade(color)}">${uses}</g>`;
    }
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${s})${italic ? ' matrix(1 0 -0.2 1 1.4 0)' : ''}">${back ? `<g transform="translate(1 1)">${back}</g>` : ''}${front}</g>`;
  }

  // Sample fn over the loop, keep only the keyframes needed to stay within tolerance.
  function sample(fn, tol) {
    const N = Math.round(duration * FPS);
    const v = Array.from({ length: N + 1 }, (_, i) => [fn(i === N ? 0 : i / FPS)].flat());
    const keep = [0];
    let a = 0;
    for (let b = 2; b <= N; b++) {
      for (let k = a + 1; k < b; k++) {
        const u = (k - a) / (b - a);
        if (v[k].some((val, j) => Math.abs(val - (v[a][j] + (v[b][j] - v[a][j]) * u)) > tol)) {
          a = b - 1;
          keep.push(a);
          break;
        }
      }
    }
    keep.push(N);
    return { frames: keep.map((i) => ({ offset: i / N, v: v[i] })), still: keep.every((i) => v[i].every((x, j) => Math.abs(x - v[0][j]) <= tol)) };
  }
  function push(id, frames) {
    tracks.push({ target: { svgId: id }, keyframes: frames, timing: { duration: duration * 1000, iterations: Infinity } });
  }
  /** Wrap markup with animated position (pos → [x,y]), scale and opacity. */
  function move(inner, { pos, scale, opacity }) {
    let html = inner;
    // Position + opacity share one element and one PHASOR track.
    if (pos && opacity && !scale) {
      const K = 30; // weights opacity so one tolerance serves both
      const { frames, still } = sample((t) => [...pos(t), clamp(opacity(t)) * K], 0.35);
      const id = 'a' + ids++;
      const tf = (v) => `translate(${n(v[0])} ${n(v[1])})`;
      const op = (v) => +clamp(v[2] / K).toFixed(3);
      if (!still) push(id, frames.map((f) => ({ offset: f.offset, transform: `translate(${n(f.v[0])}px, ${n(f.v[1])}px)`, opacity: op(f.v) })));
      return `<g id="${id}" transform="${tf(frames[0].v)}" opacity="${op(frames[0].v)}">${html}</g>`;
    }
    if (scale) {
      const { frames, still } = sample(scale, 0.004);
      const first = +frames[0].v[0].toFixed(4);
      const id = 'a' + ids++;
      html = `<g id="${id}" transform="scale(${first})">${html}</g>`;
      if (!still) push(id, frames.map((f) => ({ offset: f.offset, transform: `scale(${+f.v[0].toFixed(4)})` })));
    }
    if (pos) {
      const { frames, still } = sample(pos, 0.35);
      const id = 'a' + ids++;
      html = `<g id="${id}" transform="translate(${n(frames[0].v[0])} ${n(frames[0].v[1])})">${html}</g>`;
      if (!still) push(id, frames.map((f) => ({ offset: f.offset, transform: `translate(${n(f.v[0])}px, ${n(f.v[1])}px)` })));
    }
    if (opacity) {
      const { frames, still } = sample(opacity, 0.012);
      const id = 'a' + ids++;
      const first = +clamp(frames[0].v[0]).toFixed(3);
      html = `<g id="${id}" opacity="${first}">${html}</g>`;
      if (!still) push(id, frames.map((f) => ({ offset: f.offset, opacity: +clamp(f.v[0]).toFixed(3) })));
    }
    return html;
  }
  /** A single element whose numeric attributes follow functions of time. */
  function shape(tag, attrs, anims) {
    const id = 'a' + ids++;
    const values = { ...attrs };
    for (const [name, fn] of Object.entries(anims)) {
      const { frames, still } = sample(fn, name.includes('opacity') ? 0.012 : 0.35);
      values[name] = n(frames[0].v[0]);
      if (!still) {
        tracks.push({
          target: { svgId: id + '-' + name.length + name[0] + name.at(-1) },
          name,
          owner: id,
          keyframes: frames.map((f) => ({ offset: f.offset, [name]: name.includes('opacity') ? +clamp(f.v[0]).toFixed(3) : n(f.v[0]) })),
          timing: { duration: duration * 1000, iterations: Infinity },
        });
      }
    }
    return `<${tag} id="${id}" ${Object.entries(values).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`;
  }

  function toString() {
    const finish = (s) => (late.length ? s.replace(/<\/svg>\s*$/, () => late.join('') + '</svg>\n') : s);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${origin[0]} ${origin[1]} ${w} ${h}" role="img" aria-label="${esc(label)}">`
      + `<title>${esc(label)}</title><defs>${[...defs].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join('')}</defs>${parts.join('')}</svg>\n`;
    if (!tracks.length) return finish(svg);
    // One PHASOR track per target: merge the per-attribute tracks that share an element.
    const merged = new Map();
    for (const t of tracks) {
      const id = t.owner ?? t.target.svgId;
      if (!merged.has(id)) merged.set(id, []);
      merged.get(id).push(t);
    }
    const final = [];
    for (const [id, list] of merged) {
      if (list.length === 1) { final.push({ target: { svgId: id }, keyframes: list[0].keyframes, timing: list[0].timing }); continue; }
      const props = {};
      const offsets = [...new Set(list.flatMap((t) => t.keyframes.map((k) => k.offset)))].sort((a, b) => a - b);
      for (const t of list) {
        props[t.name] = offsets.map((o) => {
          const k = t.keyframes;
          const i = Math.max(1, k.findIndex((f) => f.offset >= o));
          const a = k[i - 1], b = k[i];
          return +(a[t.name] + (b[t.name] - a[t.name]) * ((o - a.offset) / (b.offset - a.offset))).toFixed(3);
        });
      }
      final.push({ target: { svgId: id }, keyframes: offsets.map((offset, i) => ({ offset, ...Object.fromEntries(Object.entries(props).map(([k, v]) => [k, v[i]])) })), timing: list[0].timing });
    }
    return finish(compileSvgAnimation({ svg, tracks: final, options: { mode: 'exact-only', profile: 'svg-image', maxKeyframes: 2_000_000, maxBytes: 20_000_000 } }).svg);
  }

  return { w, h, text, measure, mc, move, shape, add: (...s) => parts.push(...s), addAnimated: (s) => late.push(s), toString };
}
