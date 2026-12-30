// Browser side of the 3D scenes (hero + icons). Every frame is a pure function of time.
// Look: flat per-face light, per-block light levels and corner occlusion, like the game's own renderer.
// Textures come from the local Minecraft client jar (see build3d.mjs) and are tinted as the game tints them.
import * as THREE from './three.module.js';

const { glyphs, tex, mode } = window.NEON;
THREE.ColorManagement.enabled = false; // colours are authored and written as sRGB
const TAU = Math.PI * 2, DEG = Math.PI / 180;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const span = (t, start, len) => clamp((t - start) / len);
const inOut = (v) => { const k = clamp(v); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; };
const inOutQuint = (v) => { const k = clamp(v); return k < 0.5 ? 16 * k ** 5 : 1 - (-2 * k + 2) ** 5 / 2; };
const outCubic = (v) => 1 - (1 - clamp(v)) ** 3;
const outBack = (v) => { const k = clamp(v) - 1; return 1 + 2.2 * k ** 3 + 1.2 * k ** 2; };
const win = (t, on, off, f) => Math.min(inOut(span(t, on, f)), 1 - inOut(span(t, off, f)));
const hash = (...n) => { let h = 2166136261; for (const v of n) { h ^= Math.floor(v * 1000) | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } h = Math.imul(h ^ (h >>> 16), 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const SKY = '#0b0e22';

// ── Textures ────────────────────────────────────────────────────────────────
for (const t of Object.values(tex)) t.data = Uint8Array.from(atob(t.data), (c) => c.charCodeAt(0));
/** Texel as [r, g, b, a] in 0..1. */
const texel = (name, x, y) => { const t = tex[name], i = (y * t.w + x) * 4; return [0, 1, 2, 3].map((k) => t.data[i + k] / 255); };
const mul = (c, tint) => [...c.slice(0, 3).map((v, i) => v * tint[i]), c[3]];
const GRASS = rgb('#91bd59'), FOLIAGE = rgb('#77ab2f'), WATER_TINT = rgb('#3f76e4'); // plains biome
const plain = (name) => (x, y) => texel(name, x, y), small = (name) => (x, y) => texel(name, x >> 1, y >> 1); // particles are 8x8
const TILES = {
  white: () => [1, 1, 1, 1],
  grass: (x, y) => mul(texel('grass_block_top', x, y), GRASS),
  side: (x, y) => { const o = texel('grass_block_side_overlay', x, y); return o[3] > 0.5 ? mul(o, GRASS) : texel('grass_block_side', x, y); },
  dirt: plain('dirt'), stone: plain('stone'), sand: plain('sand'), log: plain('oak_log'),
  leaf: (x, y) => { const c = texel('oak_leaves', x, y); return c[3] > 0.5 ? mul(c, FOLIAGE) : [...FOLIAGE.map((v) => v * 0.2), 1]; }, // opaque, as on Fast graphics
  short_grass: (x, y) => mul(texel('short_grass', x, y), GRASS),
  poppy: plain('poppy'), dandelion: plain('dandelion'), cornflower: plain('cornflower'), glint: small('glint'),
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [['spark' + i, small('spark_' + i)], ['generic' + i, small('generic_' + i)]])),
  water: (x, y) => mul(texel('water_still', x, y), WATER_TINT.map((v) => v * 1.25)), // still: moving water would repaint a third of every frame
};
const LAYERS = Object.keys(TILES), tile = (name) => LAYERS.indexOf(name);
function atlas() {
  const N = 16, data = new Uint8Array(N * N * 4 * LAYERS.length);
  LAYERS.forEach((name, layer) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const [r, g, b, a] = TILES[name](x, N - 1 - y), i = (layer * N * N + y * N + x) * 4;
      [r, g, b].forEach((v, k) => { data[i + k] = clamp(v / 1.25) * 255; }); // headroom for lit rims
      data[i + 3] = a * 255;
    }
  });
  const t = new THREE.DataArrayTexture(data, N, N, LAYERS.length);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
}
const TEX = atlas();

// ── One shader for everything ───────────────────────────────────────────────
const lights = { // shared: firework colour x intensity
  uF: { value: new THREE.Vector3() },
};
function material({ moon = [0.66, 0.71, 0.86], glow = 0, opacity = 1, fog = 0 } = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: opacity < 1 || fog < 0, depthWrite: opacity === 1,
    uniforms: { ...lights, uTex: { value: TEX }, uMoon: { value: new THREE.Vector3(...moon) }, uGlow: { value: glow }, uOpacity: { value: opacity }, uSky: { value: new THREE.Vector3(...rgb(SKY)) } },
    vertexShader: `
      in vec3 tint; in float layer; in float ao; in vec3 lx;
      uniform vec3 uF; uniform vec3 uMoon;
      out vec3 vTint; out vec2 vUv; flat out float vLayer; out float vAo; flat out vec3 vLight; flat out float vShade; flat out float vFog;
      void main() {
        mat4 m = modelMatrix; vec3 col = tint;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        #ifdef USE_INSTANCING_COLOR
          col *= instanceColor;
        #endif
        vec3 n = normalize(mat3(m) * normal), q = n * n;
        vShade = q.x * (n.x > 0. ? .62 : .54) + q.y * (n.y > 0. ? 1. : .42) + q.z * .82;
        vTint = col; vUv = uv; vLayer = layer; vAo = ao; vFog = lx.z;
        vLight = uMoon * vShade * lx.y + uF * lx.x * (.45 + .55 * vShade);
        gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.);
      }`,
    fragmentShader: `
      precision highp float; precision highp sampler2DArray;
      uniform sampler2DArray uTex; uniform float uGlow, uOpacity; uniform vec3 uSky;
      in vec3 vTint; in vec2 vUv; flat in float vLayer; in float vAo; flat in vec3 vLight; flat in float vShade; flat in float vFog;
      out vec4 frag;
      void main() {
        vec4 s = texture(uTex, vec3(vUv, vLayer));
        if (s.a < .3) discard;
        vec3 c = s.rgb * 1.25 * vTint;
        vec3 lit = mix(vLight, vec3(mix(.34, 1.28, (vShade - .42) / .58)), uGlow) * vAo;
        frag = vec4(mix(c * lit, uSky, vFog), uOpacity);
      }`,
  });
}

// ── Quad builder ────────────────────────────────────────────────────────────
const DIRS = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
class Quads {
  constructor() { this.a = { position: [], normal: [], uv: [], tint: [], layer: [], ao: [], lx: [] }; this.idx = []; this.count = 0; }
  /** Face `dir` of the box centred at c with half-size h. */
  face(c, h, dir, { tint = [1, 1, 1], layer = 0, ao = [1, 1, 1, 1], lx = [0, 1, 0], turn = 0 } = {}) {
    const { n, u, v } = DIRS[dir], a = this.a;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([s, t], i) => {
      a.position.push(...[0, 1, 2].map((k) => c[k] + (n[k] + u[k] * s + v[k] * t) * h[k]));
      a.normal.push(...n); const [p, r] = [[s, t], [-t, s], [-s, -t], [t, -s]][turn]; a.uv.push((p + 1) / 2, (r + 1) / 2); a.tint.push(...tint); a.layer.push(layer); a.ao.push(ao[i]); a.lx.push(...lx);
    });
    const b = this.count * 4;
    this.idx.push(...(ao[0] + ao[2] > ao[1] + ao[3] ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b + 1, b + 2, b + 3, b + 1, b + 3, b]));
    this.count++;
  }
  /** Crossed plant quads standing on (x, y, z). */
  cross(x, y, z, layer, lx) {
    const a = this.a;
    for (const k of [1, -1]) {
      [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(([s, t]) => {
        a.position.push(x + s * 0.45, y + t, z + s * 0.45 * k); a.normal.push(0, 1, 0); a.uv.push((s + 1) / 2, t);
        a.tint.push(1, 1, 1); a.layer.push(layer); a.ao.push(t ? 1 : 0.8); a.lx.push(...lx);
      });
      const b = this.count++ * 4;
      this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  box(c, h, o) { for (let d = 0; d < 6; d++) this.face(c, h, d, typeof o === 'function' ? o(d) : o); }
  geometry() {
    const g = new THREE.BufferGeometry(), size = { position: 3, normal: 3, uv: 2, tint: 3, layer: 1, ao: 1, lx: 3 };
    for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, size[k]));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}
const mesh = (q, m) => { const o = new THREE.Mesh(q.geometry(), m); o.frustumCulled = false; return o; };

// ── Glyphs as blocks ────────────────────────────────────────────────────────
function cells(name, bold = true) {
  const g = glyphs[name], set = new Set();
  let w = 0, top = 99, bottom = 0;
  g.rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c !== '#') return;
    for (const px of bold ? [x, x + 1] : [x]) { set.add(px + ',' + y); w = Math.max(w, px + 1); }
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }));
  return { set, w, top, bottom, h: g.rows.length, base: g.ascent };
}
// ── Text displays: the entity NeON's holograms are made of ──────────────────
// Flat text that always faces the viewer: one see-through strip per line, a one-pixel shadow, no light of its own.
/** One entity: a line of [text, colour, { bold, strike }] runs. The mesh is one block per GUI pixel; scale it. */
function textDisplay(runs) {
  const lines = [{ runs }];
  const RES = 4, GAP = 10, adv = (ch, o) => glyphs[ch].advance + (o.bold ? (glyphs[ch].scale === 1 ? 1 : 0.5) : 0);
  const wide = lines.map(({ runs }) => runs.reduce((a, [v, , o = {}]) => a + [...v].reduce((n, ch) => n + adv(ch, o), 0), 0));
  const PW = Math.ceil(Math.max(...lines.map((l, i) => (wide[i] + 1) * (l.size ?? 1)))), PH = lines.reduce((a, l) => a + GAP * (l.size ?? 1), 0);
  const cv = document.createElement('canvas'); cv.width = PW * RES; cv.height = PH * RES;
  const g = cv.getContext('2d'), box = (x, y, bw, h, fill) => { g.fillStyle = fill; g.fillRect(Math.round(x * RES), Math.round(y * RES), Math.round((x + bw) * RES) - Math.round(x * RES), Math.round((y + h) * RES) - Math.round(y * RES)); };
  let top = 0;
  lines.forEach(({ runs, size: k = 1 }, i) => {
    const x0 = (PW - (wide[i] + 1) * k) / 2;
    box(x0, top, (wide[i] + 1) * k, GAP * k, 'rgba(0,0,0,0.25)'); // the client's default text background
    for (const shadow of [true, false]) {
      let x = 1;
      for (const [v, colour, o = {}] of runs) for (const ch of v) {
        const G = glyphs[ch], q = G.scale, off = shadow ? q : 0, a = adv(ch, o);
        const ink = shadow ? '#' + rgb(colour).map((c) => Math.floor(c * 255 / 4).toString(16).padStart(2, '0')).join('') : colour;
        G.rows.forEach((row, r) => [...row].forEach((c, n) => { if (c === '#') for (const d of o.bold ? [0, q === 1 ? 1 : 0.5] : [0]) box(x0 + (x + n * q + d + off) * k, top + (1 + 7 - G.ascent + r * q + off) * k, q * k, q * k, ink); }));
        if (o.strike) box(x0 + (x - 1 + off) * k, top + (1 + 3.5 + off) * k, (a + 1) * k, k, ink);
        x += a;
      }
    }
    top += GAP * k;
  });
  const map = new THREE.CanvasTexture(cv); map.magFilter = THREE.NearestFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.anisotropy = 16;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  m.renderOrder = 5;
  return m;
}
/** A stack of text displays. `set(px, grow)`: px = blocks per GUI pixel (0.025 in game), grow = 0 for equal lines, 1 for the enlarged title. */
function hologram(lines, cam) {
  const root = new THREE.Group(), rows = lines.map((l) => { const m = textDisplay(l.runs); root.add(m); return { m, size: l.size ?? 1 }; });
  root.quaternion.copy(cam.quaternion); // billboard: never turns away from the viewer
  return { root, set(px, grow) {
    const k = rows.map((r) => 1 + (r.size - 1) * grow), H = k.reduce((a, v) => a + v * 10, 0) * px;
    let y = H / 2;
    rows.forEach((r, i) => { const h = k[i] * 10 * px; r.m.position.y = y - h / 2; r.m.scale.setScalar(k[i] * px); y -= h; });
    this.w = Math.max(...rows.map((r, i) => r.m.geometry.parameters.width * k[i])) * px; this.h = H;
  } };
}
/** MiniMessage <gradient>: one flat colour per character. */
const graded = (text, stops, o) => [...text].map((ch, i, all) => {
  const u = (i / (all.length - 1)) * (stops.length - 1), k = Math.min(Math.floor(u), stops.length - 2), [a, c] = [rgb(stops[k]), rgb(stops[k + 1])];
  return [ch, '#' + a.map((v, n) => Math.round((v + (c[n] - v) * (u - k)) * 255).toString(16).padStart(2, '0')).join(''), o];
});
const DGRAY = '#555555', strike = { strike: true };
// NeON's own defaults, from ConfigKey.java. The title line is enlarged: here it is also the logo.
const JOIN_HOLOGRAM = [
  { size: 3, runs: [['✧ ', '#ff00ff'], ['N', '#00ffff'], ['e', '#ad00ff'], ['O', '#5a00ff'], ['N', '#0078ff'], [' ✧', '#ff00ff']] },
  { runs: [['┏', DGRAY], ['   ', DGRAY, strike], [' ', DGRAY], ...graded('WELCOME TO NEON! ', ['#ff00ff', '#00ffff'], { bold: true }), ['   ', DGRAY, strike], ['┓', DGRAY]] },
  { runs: graded('Happy configging!', ['#00ffff', '#ff00ff', '#00ffff']) },
  { runs: [['┗', DGRAY], [' '.repeat(34), DGRAY, strike], ['┛', DGRAY]] },
];
const LEAVE_HOLOGRAM = [
  { size: 2, runs: [['[', DGRAY], ['-', '#ff5555'], ['] ', DGRAY], ['xHue', '#ff55ff']] },
  { runs: graded('Leave holograms with NeON can be multiline!', ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff']) },
];

// ── The world ───────────────────────────────────────────────────────────────
const smooth = (x, z, s, seed) => {
  const fx = x / s, fz = z / s, ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
  const e = (k) => k * k * (3 - 2 * k), H = (a, b) => hash(a, b, seed);
  const top = H(ix, iz) + (H(ix + 1, iz) - H(ix, iz)) * e(u), bot = H(ix, iz + 1) + (H(ix + 1, iz + 1) - H(ix, iz + 1)) * e(u);
  return top + (bot - top) * e(v);
};
const bump = (x, z, cx, cz, rx, rz) => Math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));
const WATER = 1;
function height(x, z) {
  const d = Math.hypot(x * 0.94, z) + (smooth(x, z, 2.2, 8) - 0.5) * 1.5;
  if (d < 2.1) return 3;           // the island the player stands on
  if (d < 3.1) return 2;
  let h = 2.4 + smooth(x, z, 11, 1) * 3.2 + smooth(x, z, 5, 2) * 1.2 - 1.2;
  h += bump(x, z, 34, -44, 17, 16) * 10 + bump(x, z, -44, -56, 20, 14) * 9 + bump(x, z, 4, -92, 60, 10) * 9;
  h -= bump(x, z, 0, -4, 13, 13) * 9;
  if (z > 5) h = Math.min(h, 3);   // keep the near bank below the camera
  return Math.max(-2, Math.floor(h));
}
function terrain(sources, fogStart, fogEnd, cam) {
  const X0 = -78, X1 = 78, Z0 = -104, Z1 = 14, Y0 = -3, Y1 = 34;
  const W = X1 - X0, D = Z1 - Z0, HH = Y1 - Y0, grid = new Uint8Array(W * D * HH);
  const at = (x, y, z) => (x < X0 || x >= X1 || z < Z0 || z >= Z1 || y >= Y1 ? 0 : y < Y0 ? 1 : grid[(y - Y0) * W * D + (z - Z0) * W + (x - X0)]);
  const set = (x, y, z, v) => { if (x >= X0 && x < X1 && z >= Z0 && z < Z1 && y >= Y0 && y < Y1) grid[(y - Y0) * W * D + (z - Z0) * W + (x - X0)] = v; };
  const B = { ground: 1, stone: 2, log: 3, leaf: 4, sand: 5, flower: 6 };
  const top = new Map();
  for (let x = X0; x < X1; x++) for (let z = Z0; z < Z1; z++) {
    const h = height(x, z);
    top.set(x + ',' + z, h);
    for (let y = Y0; y <= h; y++) set(x, y, z, h <= WATER ? B.sand : y < h - 3 ? B.stone : B.ground);
  }
  // Trees gather on the hills and stay out of the middle, so the wordmark keeps clean sky behind it.
  for (let x = X0 + 3; x < X1 - 3; x += 1) for (let z = Z0 + 3; z < 4; z += 1) {
    const h = top.get(x + ',' + z), wood = smooth(x, z, 14, 5);
    if (h <= WATER + 1 || hash(x, z, 9) > (wood > 0.52 ? 0.045 : 0.006)) continue;
    if (Math.abs(x) < 17 && z > -46) continue;
    if (z > -10 && Math.abs(x) < 15) continue;
    const tall = 4 + Math.floor(hash(x, z, 3) * 3);
    for (let y = 1; y <= tall; y++) set(x, h + y, z, B.log);
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy < 0 ? 2 : 1;
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if (Math.abs(a) === r && Math.abs(b) === r && (dy === 1 || hash(x + a, z + b, dy + 9) > 0.45)) continue;
        if (!at(x + a, h + tall + dy, z + b)) set(x + a, h + tall + dy, z + b, B.leaf);
      }
    }
  }
  const q = new Quads(), water = new Quads(), MOON = [-0.5, 0.72, 0.42];
  const shadow = (x, y, z, n) => {
    if (n[0] * MOON[0] + n[1] * MOON[1] + n[2] * MOON[2] <= 0) return 0.62;
    let p = [x + 0.5 + n[0] * 0.6, y + 0.5 + n[1] * 0.6, z + 0.5 + n[2] * 0.6];
    for (let i = 0; i < 44; i++) { p = p.map((v, k) => v + MOON[k] * 0.5); if (at(...p.map(Math.floor))) return 0.62; }
    return 1;
  };
  /** Block light: whole levels out of 15, falling one step at a time with distance. */
  const level = (p, s, reach) => { const k = clamp(1 - Math.hypot(p[0] - s[0], (p[1] - s[1]) * 0.8, p[2] - s[2]) / reach); return (Math.round(k * 15) / 15) ** 1.7; };
  const lit = (p) => ({ fire: level(p, sources.fire, 38) });
  const layers = { 1: ['side', 'side', 'grass', 'dirt', 'side', 'side'], 2: Array(6).fill('stone'), 3: Array(6).fill('log'), 4: Array(6).fill('leaf'), 5: Array(6).fill('sand') };
  for (let y = Y0; y < Y1; y++) for (let z = Z0; z < Z1; z++) for (let x = X0; x < X1; x++) {
    const id = at(x, y, z);
    if (!id) continue;
    const c = [x + 0.5, y + 0.5, z + 0.5], dist = Math.hypot(c[0] - cam[0], c[2] - cam[2]);
    const fog = Math.round(clamp((dist - fogStart) / (fogEnd - fogStart)) * 12) / 12 * 0.86;
    let L = null;
    DIRS.forEach(({ n, u, v }, d) => {
      if (d === 5 || (d === 3 && y < 8)) return; // never seen
      if (at(x + n[0], y + n[1], z + n[2])) return;
      if ((d === 0 && c[0] > cam[0]) || (d === 1 && c[0] < cam[0])) return;
      L ??= lit(c);
      const s = [x + n[0], y + n[1], z + n[2]];
      const solid = (a, b) => (at(s[0] + u[0] * a + v[0] * b, s[1] + u[1] * a + v[1] * b, s[2] + u[2] * a + v[2] * b) ? 1 : 0);
      const ao = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const p1 = solid(a, 0), p2 = solid(0, b), k = p1 && p2 ? 3 : p1 + p2 + solid(a, b);
        return [1, 0.82, 0.68, 0.54][k];
      });
      // Dirt under a block above it, not a grassy lip.
      let layer = layers[id][d];
      if (id === 1 && layer === 'side' && at(x, y + 1, z) === 1) layer = 'dirt';
      const vary = 0.94 + hash(x, y, z) * 0.1;
      q.face(c, [0.5, 0.5, 0.5], d, { turn: d === 2 && id !== 3 ? Math.floor(hash(x, z, 77) * 4) : 0, layer: tile(layer), tint: [vary, vary, vary], ao, lx: [L.fire, shadow(x, y, z, n), fog] });
    });
  }
  const plants = new Quads();
  for (let x = X0; x < X1; x++) for (let z = -60; z < Z1; z++) {
    const y = top.get(x + ',' + z), r = hash(x, z, 91), patch = smooth(x, z, 6, 12);
    if (y <= WATER || at(x, y + 1, z) || (Math.abs(x) < 2.5 && z > -4 && z < 4)) continue;
    const kind = r < 0.05 + 0.34 * patch ? 'short_grass' : r > 0.985 ? 'poppy' : r > 0.97 ? 'dandelion' : r > 0.96 ? 'cornflower' : null;
    if (!kind) continue;
    const c = [x + 0.5 + (hash(x, z, 92) - 0.5) * 0.4, y + 1, z + 0.5 + (hash(x, z, 93) - 0.5) * 0.4], L = lit(c), dist = Math.hypot(c[0] - cam[0], c[2] - cam[2]);
    plants.cross(...c, tile(kind), [L.fire, shadow(x, y, z, [0, 1, 0]), Math.round(clamp((dist - fogStart) / (fogEnd - fogStart)) * 12) / 12 * 0.86]);
  }
  for (let x = X0; x < X1; x++) for (let z = Z0; z < Z1; z++) {
    if (top.get(x + ',' + z) > WATER - 1) continue;
    const c = [x + 0.5, WATER + 0.38, z + 0.5], L = lit(c), dist = Math.hypot(c[0] - cam[0], c[2] - cam[2]);
    water.face(c, [0.5, 0.5, 0.5], 2, { layer: tile('water'), lx: [L.fire * 1.3, 1, Math.round(clamp((dist - fogStart) / (fogEnd - fogStart)) * 12) / 12 * 0.86] });
  }
  const flora = mesh(plants, material()); flora.material.side = THREE.DoubleSide;
  return { land: mesh(q, material()), flora, water: mesh(water, material({ opacity: 0.86, moon: [0.5, 0.56, 0.72] })), top: (x, z) => top.get(Math.floor(x) + ',' + Math.floor(z)) + 1, level };
}

// ── The player, from the user's skin file (classic wide arms), one quad per skin pixel ──
function player(sources, pos, level) {
  const p = [pos.x, pos.y + 1, pos.z], u = 1 / 16, mat = material({ moon: [0.78, 0.8, 0.95] });
  const light = { lx: [level(p, sources.fire, 62), 1, 0] };
  /** Box w x h x d at skin offset (sx, sy); `pivot` is the joint, in pixels from the centre. */
  const box = (q, w, h, d, sx, sy, pivot, grow) => DIRS.forEach(({ n, u: U, v: V }, dir) => {
    const dims = [w, h, d], iu = U.findIndex(Boolean), iv = V.findIndex(Boolean), nn = n.findIndex(Boolean);
    const [ox, oy] = [[sx + d + w, sy + d], [sx, sy + d], [sx + d, sy], [sx + d + w, sy], [sx + d, sy + d], [sx + 2 * d + w, sy + d]][dir];
    const scale = dims.map((v) => (v + grow * 2) / v);
    for (let a = 0; a < dims[iu]; a++) for (let b = 0; b < dims[iv]; b++) {
      const c = texel('skin', ox + a, oy + dims[iv] - 1 - b);
      if (c[3] < 0.5) continue;
      const at = [0, 0, 0], half = [0, 0, 0];
      at[iu] = U[iu] * (a + 0.5 - dims[iu] / 2); at[iv] = V[iv] * (b + 0.5 - dims[iv] / 2);
      half[iu] = half[iv] = 0.5; half[nn] = dims[nn] / 2;
      q.face(at.map((v, k) => (v * scale[k] - pivot[k]) * u), half.map((v, k) => v * scale[k] * u), dir, { tint: c.slice(0, 3), ...light });
    }
  });
  const part = (w, h, d, base, over, pivot, grow = 0.25) => { const q = new Quads(); box(q, w, h, d, ...base, pivot, 0); box(q, w, h, d, ...over, pivot, grow); return mesh(q, mat); };
  const head = part(8, 8, 8, [0, 0], [32, 0], [0, -4, 0], 0.5), body = part(8, 12, 4, [16, 16], [16, 32], [0, 0, 0]);
  const ar = part(4, 12, 4, [40, 16], [40, 32], [0, 4, 0]), al = part(4, 12, 4, [32, 48], [48, 48], [0, 4, 0]);
  const lr = part(4, 12, 4, [0, 16], [0, 32], [0, 6, 0]), ll = part(4, 12, 4, [16, 48], [0, 48], [0, 6, 0]);
  const root = new THREE.Group(), torso = new THREE.Group();
  body.position.y = 18 * u; head.position.y = 24 * u;
  al.position.set(6 * u, 22 * u, 0); ar.position.set(-6 * u, 22 * u, 0); ll.position.set(1.95 * u, 12 * u, 0); lr.position.set(-1.95 * u, 12 * u, 0);
  torso.add(body, al, ar, ll, lr); root.add(torso, head);
  return { root, pose({ yaw, headYaw, pitch, swing }) { torso.rotation.y = yaw; head.rotation.set(-pitch, headYaw, 0, 'YXZ'); ll.rotation.x = swing; lr.rotation.x = -swing; al.rotation.x = -swing * 0.9; ar.rotation.x = swing * 0.9; al.rotation.z = 0.05; ar.rotation.z = -0.05; } };
}

// ── Particles: camera-facing sprites, each with its own texture frame ───────
function sprites(count, cam) {
  const q = new Quads(); q.face([0, 0, 0], [0.5, 0.5, 0], 4);
  const g = q.geometry(), layer = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  g.setAttribute('layer', layer);
  const m = new THREE.InstancedMesh(g, material({ glow: 1 }), count), o = new THREE.Object3D(), c = new THREE.Color(1, 1, 1);
  m.frustumCulled = false; o.quaternion.copy(cam.quaternion);
  for (let i = 0; i < count; i++) m.setColorAt(i, c);
  return { mesh: m, put(i, x, y, z, s, hex, name = 'white') { o.position.set(x, y, z); o.scale.setScalar(Math.max(s, 0.00001)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setRGB(...rgb(hex))); layer.setX(i, tile(name)); }, done() { m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = layer.needsUpdate = true; } };
}
function stars(scene, n, spread, size, seed, keep = () => true) {
  const q = new Quads();
  for (let i = 0; i < n; i++) {
    const x = (hash(i, seed) - 0.5) * spread[0], y = spread[2] + hash(i, seed + 1) * spread[1], b = 0.35 + Math.floor(hash(i, seed + 2) * 4) * 0.17;
    const s = size * (hash(i, seed + 3) > 0.86 ? 1.7 : 1);
    if (keep(x, y)) q.face([x, y, 0], [s, s, 0], 4, { tint: [b * 0.92, b * 0.95, b] });
  }
  const m = mesh(q, material({ glow: 1 })); scene.add(m);
  return m;
}

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('gl'), antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are authored and written as sRGB
const scene = new THREE.Scene();

// ── Hero: the player inside the tracking sphere, NeON's join hologram riding its surface ──
function hero() {
  const W = 1600, H = 800, dur = 10.2;
  renderer.setPixelRatio(2); renderer.setSize(W, H, false); renderer.setClearColor(SKY, 1);
  const EYE = 4 + 1.62, CAM = [0, EYE + 1.15, 12.9];
  const cam = new THREE.PerspectiveCamera(37, W / H, 0.1, 400);
  cam.position.set(...CAM); cam.lookAt(0, EYE + 0.86, 0);
  const R = 5.2, RIDE = 25 * DEG, LOW = -17 * DEG, HIGH = 46 * DEG;
  const on = (yaw, pitch, r = R) => [Math.sin(yaw) * Math.cos(pitch) * r, EYE + Math.sin(pitch) * r, Math.cos(yaw) * Math.cos(pitch) * r];

  const holo = hologram(JOIN_HOLOGRAM, cam), left = hologram(LEAVE_HOLOGRAM, cam);
  // Facing the reader the hologram is the logo. Once Alex starts to turn it becomes, and stays, what the plugin really spawns:
  // 0.025 blocks per pixel, equal lines, 2.15 blocks from the eyes (join.hologram.distance).
  const LOGO = { px: 0.0445, r: R }, REAL = { px: 0.025, r: 2.15 };
  left.set(0.031, 1); left.root.position.set(0, EYE + 1.55, 2.5);
  scene.add(holo.root, left.root);
  const sources = { fire: [18, 15.5, -25] };
  const world = terrain(sources, 26, 112, CAM);
  scene.add(world.land, world.flora, world.water);

  const sky = stars(scene, 330, [330, 130, 0], 0.3, 3); sky.position.set(0, -4, -206);
  const moon = new Quads(); // first phase of moon_phases.png, black left out as the game's additive blend does
  for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { const c = texel('moon_phases', i, j); if (Math.max(...c.slice(0, 3)) > 0.2) moon.face([i - 15.5, 15.5 - j, 0], [0.5, 0.5, 0], 4, { tint: c.slice(0, 3).map((v) => v * 1.3) }); }
  const moonMesh = mesh(moon, material({ glow: 1 })); moonMesh.scale.setScalar(1.75); moonMesh.position.set(-102, 42.5, -200); scene.add(moonMesh);
  // Clouds: a window of clouds.png, one slab per texel.
  const cq = new Quads(), CU = 64, CV = 96, cloud = (a, b) => texel('clouds', (CU + a + 256) % 256, (CV + b + 256) % 256)[3] > 0.5;
  for (let a = -16; a < 16; a++) for (let b = 0; b < 12; b++) if (cloud(a, b)) for (const [d, da, db] of [[0, 1, 0], [1, -1, 0], [3, 0, 0], [4, 0, 1]]) if (d === 3 || !cloud(a + da, b + db)) cq.face([a * 12 + 6, 50, -72 - (11 - b) * 12], [6, 2, 6], d, { tint: [0.25, 0.28, 0.46] });
  const clouds = mesh(cq, material({ glow: 1, opacity: 0.72 })); scene.add(clouds);

  const ground = world.top(0, 0);
  const who = player(sources, { x: 0, y: ground, z: 0 }, world.level);
  scene.add(who.root);

  // The sphere, drawn the way the game would: rows of small square particles.
  const dots = [], v3 = new THREE.Vector3();
  for (const [pitch, n, rail] of [[LOW, 120, 0], [4 * DEG, 132, 0], [RIDE, 120, 1], [HIGH, 92, 0]]) for (let i = 0; i < n; i++) dots.push({ yaw: ((i + 0.5) / n) * TAU, pitch, rail });
  for (let m = 0; m < 8; m++) for (let i = 1; i < 21; i++) dots.push({ yaw: ((m + 0.5) / 8) * TAU, pitch: LOW + (i / 21) * (HIGH - LOW), rail: 0 });
  const [net, burst, spark, smoke, rocket] = [dots.length, 220, 22, 18, 15].map((n) => sprites(n, cam));
  scene.add(net.mesh, burst.mesh, spark.mesh, smoke.mesh, rocket.mesh);
  const shell = Array.from({ length: 110 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 110, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });

  // Scene time starts just after the join, so frame 1 is the finished picture.
  const START = 1.5, JOIN = 0.45, FIRE = 2.8, POP = 3.7, TURN = 3.4, HALF_LAP = 1.35, BACK = 5.6, LEAVE = 8.3;
  const clock = (t) => (t + START) % dur;
  // Half a lap to look at the firework, a pause, then the other half.
  const look = (s) => (inOut(span(s, TURN, HALF_LAP)) + inOut(span(s, BACK, HALF_LAP))) * Math.PI;
  const logo = (s) => 1 - inOut(span(s, TURN, 0.8)); // 1 = logo, 0 = real size; one way, so the lap ends at real size
  const mix = (a, b, k) => '#' + [0, 1, 2].map((i) => Math.round((rgb(a)[i] + (rgb(b)[i] - rgb(a)[i]) * k) * 255).toString(16).padStart(2, '0')).join('');

  return { dur, chat(t) {
    const s = clock(t), end = 1 - inOut(span(s, dur - 0.4, 0.3)), push = 1 - 2 ** (-10 * span(s, LEAVE, 0.35));
    return { join: { o: Math.min(span(s, JOIN, 0.12), end), y: s < LEAVE ? 0 : -52 * push }, leave: { o: Math.min(span(s, LEAVE, 0.12), end), y: 0 } };
  }, draw(t) {
    const s = clock(t);
    // The hologram exists while the player does. It follows the look a beat behind, as one piece.
    const big = logo(s), px = REAL.px + (LOGO.px - REAL.px) * big, radius = REAL.r + (LOGO.r - REAL.r) * big;
    const here = outBack(span(s, JOIN + 0.15, 0.4)) * (1 - inOut(span(s, LEAVE, 0.18)));
    holo.set(px, big); holo.root.visible = here > 0.01; holo.root.scale.setScalar(Math.max(here, 0.001));
    holo.root.position.set(...on(look(s - 0.2), RIDE, radius * Math.min(here, 1)));
    const gone = outBack(span(s, LEAVE + 0.2, 0.3)) * (1 - inOut(span(s, dur - 0.25, 0.2)));
    left.root.visible = gone > 0.01; left.root.scale.setScalar(Math.max(gone, 0.001));

    // Head first; the body follows once the head is 50 degrees ahead, as in the game.
    who.root.visible = s >= JOIN && s < LEAVE;
    const head = look(s), body = Math.max(look(s - 0.45), head - 50 * DEG), step = clamp((head - body) / (50 * DEG));
    const up = Math.min(inOut(span(s, TURN - 0.3, 0.5)), 1 - inOut(span(s, BACK, 0.7)));
    who.root.position.set(0, ground, 0);
    who.root.scale.setScalar(0.9375 * Math.max(0.001, outBack(span(s, JOIN, 0.25))));
    who.pose({ yaw: body, headYaw: head, pitch: (6 + 16 * up) * DEG, swing: Math.sin(s * 11) * 0.3 * step });

    // The sphere opens out from the player's eye, and closes when they leave.
    const open = outCubic(span(s, JOIN + 0.05, 0.85)) * (1 - inOut(span(s, LEAVE, 0.7)));
    const front = look(s - 0.2), speed = clamp((look(s - 0.15) - look(s - 0.25)) / 0.1 / 4);
    // Dots behind the hologram would show through its see-through strips and muddy the text.
    const eye = (p) => { v3.set(...p).applyMatrix4(cam.matrixWorldInverse); return [v3.x / -v3.z, v3.y / -v3.z, -v3.z]; };
    const [hx, hy, hz] = eye(holo.root.position.toArray()), hw = (holo.w / 2 + 0.06) / hz, hh = (holo.h / 2 + 0.03) / hz, span0 = Math.asin(clamp(holo.w / 2 / (radius * Math.cos(RIDE)))), fine = 0.55 + 0.45 * big;
    dots.forEach((d, i) => {
      const at = on(d.yaw, d.pitch, radius * open), near = (Math.cos(d.yaw) + 1) / 2;
      const behind = (front - d.yaw + TAU * 2) % TAU;
      const [ex, ey] = eye(at), hidden = here > 0.5 && Math.abs(ex - hx) < hw && Math.abs(ey - hy) < hh;
      const wake = d.rail ? speed * Math.exp(-Math.max(0, behind - span0) / 0.9) : 0;
      net.put(i, ...at, open > 0.02 && !hidden ? (0.055 + 0.075 * wake) * fine * (0.4 + 0.6 * open) : 0, mix(mix('#3a3472', '#a78bfa', near ** 0.8), '#ffffff', wake));
    });
    net.done();

    for (let i = 0; i < 22; i++) {
      const k = span(s, JOIN + hash(i, 50) * 0.25, 0.95), a = hash(i, 51) * TAU, r = 0.5 + hash(i, 52) * 0.5;
      spark.put(i, Math.cos(a) * r, ground + 0.2 + hash(i, 53) * 1.6 + outCubic(k) * 0.7, Math.sin(a) * r, k > 0 && k < 1 ? 0.2 : 0, '#ffffff', 'glint');
    }
    spark.done();
    for (let i = 0; i < 18; i++) {
      const k = span(s, LEAVE + hash(i, 60) * 0.2, 1.3), a = hash(i, 61) * TAU, r = hash(i, 62) * 0.4;
      smoke.put(i, Math.cos(a) * r * (1 + k), ground + 0.2 + hash(i, 63) * 1.4 + k * 1.3, Math.sin(a) * r, k > 0 && k < 1 ? 0.42 : 0, ['#ffffff', '#dcdcdc', '#bdbdbd'][i % 3], 'generic' + Math.max(0, 7 - Math.floor(k * 8)));
    }
    smoke.done();

    // One firework in the two shipped colours, which swap as it fades.
    const [fx, fy, fz] = sources.fire, from = [9, 4, -9];
    for (let i = 0; i < 15; i++) {
      const k = (s - FIRE) / (POP - FIRE) - i * 0.022, c = clamp(k), e = 1 - (1 - c) ** 1.7;
      rocket.put(i, from[0] + (fx - from[0]) * c, from[1] + (fy - from[1]) * e, from[2] + (fz - from[2]) * c, k > 0 && k < 1 ? (i ? 0.7 : 0.9) : 0, '#ffffff', 'spark' + (i ? Math.max(0, 6 - (i >> 1)) : 7));
    }
    rocket.done();
    const age = s - POP, life = clamp(age / 2.5);
    for (let i = 0; i < 220; i++) {
      const v = shell[i % 110], late = i >= 110 ? 0.1 : 0, a = Math.max(0, age - late), r = 6.6 * (1 - Math.exp(-a * 2.6)) * (0.94 + hash(i % 110, 70) * 0.12), fall = 0.7 * a * a;
      const first = i % 2 ? '#00ffff' : '#f63cb1', second = i % 2 ? '#f63cb1' : '#00ffff';
      burst.put(i, fx + v[0] * r, fy + v[1] * r - fall, fz + v[2] * r, age > late && life < 1 ? (late ? (i % 3 ? 0 : 0.6) : 1) : 0, age < 0.1 ? '#ffffff' : life > 0.42 + hash(i % 110, 71) * 0.16 ? second : first, 'spark' + Math.max(0, 7 - Math.floor(life * 8) - (late ? 2 : 0)));
    }
    burst.done();
    const flash = age > 0 ? Math.round(7 * Math.exp(-age * 1.5) * clamp(age / 0.06)) / 7 : 0; // whole light levels
    lights.uF.value.set(0.95, 0.72, 1.0).multiplyScalar(flash * 1.3);
    renderer.render(scene, cam);
  } };
}
// ── Icon: square, full bleed, 576 px (6x the 96 px avatar) ─────────────────
function iconBase(clear, fov = 24) {
  renderer.setPixelRatio(2); renderer.setSize(576, 576, false); renderer.setClearColor(clear, 1);
  const cam = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
  lights.uF.value.set(0, 0, 0);
  return cam;
}
/** The project icon: Minecraft's chat. "Ne" as its periodic table tile, swapping cyan and pink with its field, then "[+]" (join), then "[-]" (leave); each new line pushes the last one up and recolours the field. */
function iconChat() {
  // "Ne" always wears the other colour of the pair, so cyan and pink are both on screen while they trade places.
  const CYAN = '#00f0ff', PINK = '#ff55ff', cyan = { mark: 'Ne', ink: CYAN, text: PINK, panel: '#0c0a1c', side: '#007c9e' }, pink = { mark: 'Ne', ink: PINK, text: CYAN, panel: '#0c0a1c', side: '#a0289f' };
  const FACES = [cyan, pink, cyan, pink, { mark: '+', ink: '#3dff5c', panel: '#08190c', side: '#0f8f3a' }, { mark: '-', ink: '#ff3b5c', panel: '#1d070c', side: '#9c1034' }];
  const cam = iconBase(FACES[0].ink), dur = 7.2, S = 0.19, D = 0.26, GW = 16, LINE = 13, BAR = 3; // S = one chat pixel
  cam.position.set(0, 0, 9); cam.lookAt(0, 0, 0);
  const row = (y) => (8.5 - y) * S, col = (x) => (x - GW / 2) * S, m = material({ glow: 1 });
  /** Glyph pixels as [x, y, ink, size]; `base` is the row under the baseline. */
  const type = (ch, x0, base, ink, { bold = false, size = 1 } = {}) => [...cells(ch, bold).set].map((k) => k.split(',').map(Number)).map(([x, y]) => [x0 + x * size, base + (y - glyphs[ch].ascent) * size, ink, size]);
  const GREY = '#8c8c94';
  const lines = FACES.map((F) => (F.mark !== 'Ne'
    ? [...type('[', 1, 10, GREY), ...type(F.mark, 5, 10, F.ink, { bold: true }), ...type(']', 12, 10, GREY)]
    : [...type('1', 1.5, 4.25, '#ffffff', { size: 0.5 }), ...type('0', 4.5, 4.25, '#ffffff', { size: 0.5 }), ...type('N', 1.5, 12, F.text, { bold: true }), ...type('e', 8.5, 12, F.text, { bold: true })])); // neon, element 10
  const quarter = (hex) => '#' + rgb(hex).map((v) => Math.floor(v * 255 / 4).toString(16).padStart(2, '0')).join(''); // the client's text shadow colour
  const mix = (a, c, k) => '#' + [0, 1, 2].map((n) => Math.round((rgb(a)[n] + (rgb(c)[n] - rgb(a)[n]) * k) * 255).toString(16).padStart(2, '0')).join('');

  const boxes = new Quads(); boxes.box([0, 0, 0], [0.5, 0.5, 0.5], {});
  const COUNT = 420, inst = new THREE.InstancedMesh(boxes.geometry(), m, COUNT), o = new THREE.Object3D(), c = new THREE.Color(1, 1, 1);
  inst.frustumCulled = false; for (let n = 0; n < COUNT; n++) inst.setColorAt(n, c);
  let used = 0;
  /** Box from chat-pixel rect (x, y, w, h), between depths z0 and z1. */
  const put = (x, y, bw, h, z0, z1, hex) => { o.position.set(col(x + bw / 2), row(y + h / 2), (z0 + z1) / 2); o.scale.set(bw * S, h * S, Math.max(z1 - z0, 0.001)); o.updateMatrix(); inst.setMatrixAt(used, o.matrix); inst.setColorAt(used++, c.setRGB(...rgb(hex))); };
  const chat = new THREE.Group(); chat.add(inst); scene.add(chat);

  // The field: square tiles that open outward from behind the chat.
  const N = 16, TILE = 5.4 / N, wipe = sprites(N * N, cam), flat = 0.9883; // flat = how the shader shades a front face
  scene.add(wipe.mesh);
  // The first three beats swap the colours in place; the rest are new chat lines. Swaps are 0.7 s apart and sweep
  // across as a dithered edge: the field never jumps at once, and stays far below three flashes a second (WCAG 2.3.1).
  const BEATS = [0.6, 1.3, 2.0, 2.8, 4.3, 5.8], LEN = 0.9, SWAPS = 3, SWEEP = 0.46;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], FINE = 24, DOT = 5.4 / FINE, dither = sprites(FINE * FINE, cam);
  scene.add(dither.mesh);
  /** Has the edge passed pixel (i, j) at (x, y)? k = progress, dir = 1 from the top left, -1 from the bottom right. */
  const passed = (i, j, x, y, k, dir) => k * 1.6 - (0.5 + dir * (x - y) / 9.4) > ((BAYER[(((j % 4) + 4) % 4) * 4 + (((i % 4) + 4) % 4)] + 0.5) / 16) * 0.6;
  return { dur, draw(t) {
    let from = 0, to = 0, k = 1, open = 1, land = -1;
    BEATS.forEach((at, n) => { if (t >= at) { from = n; to = (n + 1) % FACES.length; k = span(t, at, LEN); open = span(t, at + LEN * 0.36, 0.42); land = t - at - LEN * 0.72; } });
    const swap = to >= 1 && to <= SWAPS, sweep = swap ? inOut(span(t, BEATS[to - 1], SWEEP)) : 1, dir = to % 2 ? 1 : -1;
    if (swap) { k = open = 1; land = -1; }
    const dip = swap ? Math.sin(span(t, BEATS[to - 1], 0.6) * Math.PI) ** 2 : 0; // steps back so the sweep behind it shows
    const small = k < 1 ? Math.sin(k ** 0.85 * Math.PI) ** 1.5 : 0, push = inOut(span(k, 0.3, 0.42)), settle = land > 0 ? Math.exp(-land * 7.5) * Math.sin(land * 16) : 0;
    const blend = swap ? sweep : clamp(open * 6), panel = mix(FACES[from].panel, FACES[to].panel, blend), side = mix(FACES[from].side, FACES[to].side, blend);

    used = 0;
    // Two slabs, as on screen: the chat line and the input bar. A thin dark face sits on a body in the field's shade.
    for (const [y, h] of [[0, LINE], [LINE + 1, BAR]]) { put(0, y, GW, h, -D, D - 0.02, side); put(0, y, GW, h, D - 0.02, D, panel); }
    const drawLine = (cells, dy, old) => cells.forEach(([x, y, now, size], n) => {
      const ink = old && !passed(x - 0.5, y, col(x + 0.5), row(y + 0.5), sweep, dir) ? old[n][2] : now;
      for (const [off, z0, z1, hex] of [[size, D, D + 0.012, quarter(ink)], [0, D, D + 0.13, ink]]) { // shadow one pixel right and down
        const a = Math.max(0, y + dy + off), z = Math.min(LINE, y + dy + off + size);
        if (z - a > 0.01) put(x + off, a, size, z - a, z0, z1, hex);
      }
    });
    if (push < 1 && k < 1) drawLine(lines[from], -LINE * push);
    drawLine(lines[to], k < 1 ? LINE * (1 - push) : 0, sweep < 1 && lines[from]);
    if ((t * 2) % 2 < 1.2 || k < 1) { put(2, LINE + 3, 5, 1, D, D + 0.1, '#ffffff'); } // the "_" cursor
    for (let n = used; n < COUNT; n++) { o.scale.setScalar(0.00001); o.updateMatrix(); inst.setMatrixAt(n, o.matrix); }
    inst.instanceMatrix.needsUpdate = inst.instanceColor.needsUpdate = true;

    chat.rotation.set(0.1 + small * 0.22 - settle * 0.1, -0.16 + small * 0.5 + dip * dir * 0.16 + settle * 0.1, 0);
    chat.position.set(0.02, -settle * 0.05, 0);
    chat.scale.setScalar(1 - small * 0.27 - dip * 0.2 + settle * 0.04);

    renderer.setClearColor('#' + rgb(FACES[open >= 1 && sweep >= 1 ? to : from].ink).map((v) => Math.round(v * flat * 255).toString(16).padStart(2, '0')).join(''), 1);
    for (let n = 0; n < N * N; n++) {
      const x = (n % N) - (N - 1) / 2, y = Math.floor(n / N) - (N - 1) / 2, r = open > 0 && open < 1 ? clamp(outCubic(open) * 14.5 - Math.hypot(x, y)) : 0;
      wipe.put(n, x * TILE, y * TILE, -1.8, r * TILE * (r < 1 ? 1 : 1.03), FACES[to].ink);
    }
    wipe.done();
    for (let n = 0; n < FINE * FINE; n++) {
      const i = n % FINE, j = Math.floor(n / FINE), x = (i - (FINE - 1) / 2) * DOT, y = ((FINE - 1) / 2 - j) * DOT;
      dither.put(n, x, y, -1.8, sweep < 1 && passed(i, j, x, y, sweep, dir) ? DOT * 1.02 : 0, FACES[to].ink);
    }
    dither.done();
    renderer.render(scene, cam);
  } };
}

window.scene3d = { hero, icon: iconChat }[mode]();
