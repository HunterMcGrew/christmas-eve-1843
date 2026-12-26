// Geometry builder, procedural textures, and the shader patch that lights the town.
import * as THREE from 'three';
import { Fn, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp as lim, dot, faceDirection, float, floor, fract, materialColor, max, mix as blend, normalMap, normalViewGeometry, normalWorld, normalWorldGeometry, normalize, parallaxDirection, positionGeometry, positionLocal, positionPrevious, positionWorld, pow, smoothstep, step, texture, texture3D, uniform, uniformArray, uv, varying, vec2, vec3, vec4, vertexColor } from 'three/tsl';

export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const pick = (r, a) => a[Math.floor(r() * a.length)];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

const colors = new Map();
/** '#hex' to linear [r, g, b], with an optional brightness. */
export const rgb = (c, k = 1) => { if (Array.isArray(c)) return k === 1 ? c : c.map(x => x * k); let v = colors.get(c); if (!v) { const q = new THREE.Color(c); colors.set(c, v = [q.r, q.g, q.b]); } return k === 1 ? v : v.map(x => x * k); };

/** A transform stack shared by several batches. */
export class Frame {
  m = new THREE.Matrix4();
  at(x, y, z, fn, ry = 0, rx = 0, rz = 0, s = 1) {
    const old = this.m;
    this.m = old.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)));
    fn(); this.m = old;
  }
}

export class Batch {
  p = []; n = []; t = []; c = []; i = []; si = []; sw = []; bone = 0; q = 1; // q thins out curved shapes on weaker devices
  constructor(frame = new Frame(), skin = false) { this.f = frame; this.skin = skin; }
  at(...a) { this.f.at(...a); }
  v(x, y, z, nx, ny, nz, u, v, c, w) {
    const e = this.f.m.elements;
    this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    const a = e[0] * nx + e[4] * ny + e[8] * nz, b = e[1] * nx + e[5] * ny + e[9] * nz, d = e[2] * nx + e[6] * ny + e[10] * nz, l = Math.hypot(a, b, d) || 1;
    this.n.push(a / l, b / l, d / l); this.t.push(u, v); this.c.push(c[0], c[1], c[2]);
    if (this.skin) { if (w) { this.si.push(w[0], w[1], 0, 0); this.sw.push(1 - w[2], w[2], 0, 0); } else { this.si.push(this.bone, 0, 0, 0); this.sw.push(1, 0, 0, 0); } }
    return this.p.length / 3 - 1;
  }
  /** Four corners, counter-clockwise from the front. uv is [u0, v0, u1, v1]. */
  quad(a, b, c, d, col, uv) {
    col = rgb(col);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    uv ??= [0, 0, Math.hypot(ux, uy, uz) / 2, Math.hypot(vx, vy, vz) / 2];
    const k = this.v(...a, ...n, uv[0], uv[1], col); this.v(...b, ...n, uv[2], uv[1], col); this.v(...c, ...n, uv[2], uv[3], col); this.v(...d, ...n, uv[0], uv[3], col);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  tri(a, b, c, col) { // UVs follow the wall plane
    col = rgb(col);
    const u = b.map((x, i) => x - a[i]), v = c.map((x, i) => x - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const k = this.v(...a, ...n, (a[0] + a[2]) / 2, a[1] / 2, col); this.v(...b, ...n, (b[0] + b[2]) / 2, b[1] / 2, col); this.v(...c, ...n, (c[0] + c[2]) / 2, c[1] / 2, col);
    this.i.push(k, k + 1, k + 2);
  }
  /** Box centred on x and z, standing on y. skip lists faces to leave out: f k l r t b. top insets the lid. */
  box(x, y, z, w, h, d, col, skip = 'b', top = 0) {
    const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, y1 = y + h, q = top, U = x / 2, Y = y / 2, Z = z / 2, W = w / 4, D = d / 4, H = h / 2;
    if (!skip.includes('f')) this.quad([a, y, f], [b, y, f], [b - q, y1, f - q], [a + q, y1, f - q], col, [U - W, Y, U + W, Y + H]);
    if (!skip.includes('k')) this.quad([b, y, e], [a, y, e], [a + q, y1, e + q], [b - q, y1, e + q], col, [U - W, Y, U + W, Y + H]);
    if (!skip.includes('r')) this.quad([b, y, f], [b, y, e], [b - q, y1, e + q], [b - q, y1, f - q], col, [Z - D, Y, Z + D, Y + H]);
    if (!skip.includes('l')) this.quad([a, y, e], [a, y, f], [a + q, y1, f - q], [a + q, y1, e + q], col, [Z - D, Y, Z + D, Y + H]);
    if (!skip.includes('t')) this.quad([a + q, y1, f - q], [b - q, y1, f - q], [b - q, y1, e + q], [a + q, y1, e + q], col, [U - W, Z - D, U + W, Z + D]);
    if (!skip.includes('b')) this.quad([a, y, e], [b, y, e], [b, y, f], [a, y, f], col, [U - W, Z - D, U + W, Z + D]);
  }
  /** A wall from a to b, with shading that changes up its height. */
  strips(a, b, z, ys, ks, col) { for (let q = 0; q + 1 < ys.length; q++) { this.quad([a, ys[q], z], [b, ys[q], z], [b, ys[q + 1], z], [a, ys[q + 1], z], col, [a / 2, ys[q] / 2, b / 2, ys[q + 1] / 2]); const o = this.c.length - 12; for (let k = 0; k < 12; k++) this.c[o + k] *= ks[k < 6 ? q : q + 1]; } }
  /** Smooth surface from fn(u, v) => [x, y, z], both 0..1. col may be a function of (u, v, p). w(u, v, p) gives [boneA, boneB, blend]. */
  grid(nu, nv, fn, col, { open = false, w, uv = [1, 1] } = {}) {
    if (nu > 5) nu = Math.max(5, Math.round(nu * this.q)); const P = [], cu = nu + 1, isFn = typeof col === 'function', base = isFn ? null : rgb(col);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    let cx = 0, cy = 0, cz = 0; for (const q of P) { cx += q[0]; cy += q[1]; cz += q[2]; } cx /= P.length; cy /= P.length; cz /= P.length;
    const k = this.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = P[j * cu + i], A = P[j * cu + (i ? i - 1 : open ? 0 : nu - 1)], B = P[j * cu + (i < nu ? i + 1 : open ? nu : 1)], D = P[Math.max(0, j - 1) * cu + i], E = P[Math.min(nv, j + 1) * cu + i];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = E[0] - D[0], vy = E[1] - D[1], vz = E[2] - D[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-14) { nx = q[0] - cx; ny = q[1] - cy; nz = q[2] - cz; }
      this.v(q[0], q[1], q[2], nx, ny, nz, i / nu * uv[0], j / nv * uv[1], isFn ? rgb(col(i / nu, j / nv, q)) : base, w && w(i / nu, j / nv, q));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k + j * cu + i, b = a + cu; this.i.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  sph(x, y, z, rx, ry, rz, col, nu = 10, nv = 7, o) { this.grid(nu, nv > 4 ? Math.max(4, Math.round(nv * this.q)) : nv, (u, v) => { const a = u * 6.28319, b = (v - .5) * 3.14159, c = Math.cos(b); return [x + Math.sin(a) * c * rx, y + Math.sin(b) * ry, z + Math.cos(a) * c * rz]; }, col, o); }
  /** Spun profile [[radius, y], ...] from bottom to top. */
  lathe(x, z, prof, col, seg = 12, { sx = 1, sz = 1, wave, ...o } = {}) {
    const n = prof.length - 1;
    this.grid(seg, n, (u, v) => { const a = u * 6.28319, [r, y] = prof[Math.round(v * n)], R = r * (wave ? 1 + wave(a, v) : 1); return [x + Math.sin(a) * R * sx, y, z + Math.cos(a) * R * sz]; }, col, o);
  }
  cyl(x, y, z, r0, r1, h, col, seg = 8, cap = true) { this.lathe(x, z, cap ? [[r0, y], [r1, y + h], [r1 * .98, y + h], [0, y + h]] : [[r0, y], [r1, y + h]], col, seg); }
  /** Smooth tube through [x, y, z, rx, rz]. Angle 0 points forward on upright tubes. */
  loft(pts, col, seg = 12, { sub = 3, wave, right = [1, 0, 0], arc, ...o } = {}) {
    if (arc && pts[0][1] > pts.at(-1)[1]) { // open garments must run upwards so the gap lands at the front
      const up = f => typeof f === 'function' ? (u, v, p) => f(u, 1 - v, p) : f; pts = [...pts].reverse(); col = up(col); wave &&= up(wave); if (o.w) o.w = up(o.w);
    }
    const n = (pts.length - 1) * sub, ring = [];
    const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let k = 0; k <= n; k++) { const s = Math.min(pts.length - 2, Math.floor(k / sub)), t = k / sub - s, g = i => pts[clamp(i, 0, pts.length - 1)]; ring.push([0, 1, 2, 3, 4].map(q => { const z = i => g(i)[q] ?? g(i)[3], v = cr(z(s - 1), z(s), z(s + 1), z(s + 2), t); return q > 2 ? Math.max(0, v) : v; })); }
    const F = ring.map((r, k) => { const a = ring[Math.max(0, k - 1)], b = ring[Math.min(n, k + 1)], T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...T) || 1, [x, y, z] = right; T.forEach((_, i) => T[i] /= l);
      let f = [y * T[2] - z * T[1], z * T[0] - x * T[2], x * T[1] - y * T[0]]; const m = Math.hypot(...f) || 1; f = f.map(q => q / m); return [[T[1] * f[2] - T[2] * f[1], T[2] * f[0] - T[0] * f[2], T[0] * f[1] - T[1] * f[0]], f]; });
    const [a0, a1] = arc || [0, 6.28319];
    this.grid(seg, n, (u, v) => { const k = Math.round(v * n), a = mix(a0, a1, u), q = ring[k], [R, f] = F[k], W = wave ? 1 + wave(a, v) : 1, s = Math.sin(a) * q[3] * W, c = Math.cos(a) * q[4] * W; return [q[0] + R[0] * s + f[0] * c, q[1] + R[1] * s + f[1] * c, q[2] + R[2] * s + f[2] * c]; }, col, { open: !!arc, ...o });
  }
  /** Straight bar between two points. */
  bar(a, b, r, col, seg = 6) { const vert = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) + Math.abs(b[2] - a[2]); this.loft([[...a, r, r], [...b, r, r]], col, seg, { sub: 1, right: vert ? [0, 0, 1] : [1, 0, 0] }); }
  /** Evergreen swag between two points, with berries. */
  swag(a, b, sag, r, size = .07) { if (this.fir) return this.garland(a, b, sag, r, size); const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(3, Math.round(l / (size * 1.5) * this.q)); for (let k = 0; k <= n; k++) { const t = k / n, s = size * (.8 + r() * .5) / this.q ** .7; this.sph(mix(a[0], b[0], t), mix(a[1], b[1], t) - sag * 4 * t * (1 - t), mix(a[2], b[2], t) + r() * .03, s, s * .8, s * .8, pick(r, ['#1f4a26', '#2b5a2c', '#173c20']), 5, 3); if (k % 3 === 1) this.sph(mix(a[0], b[0], t), mix(a[1], b[1], t) - sag * 4 * t * (1 - t) - .02, mix(a[2], b[2], t) + size, .024, .024, .024, '#c01a1a', 5, 3); } }
  wreath(x, y, z, R, r) { for (let k = 0; k < 14; k++) { const a = k / 14 * 6.28319; if (this.fir) { r(); for (const s of [-.38, .3]) { const e = a + 1.15 + s, X = x + Math.cos(a) * R, Y = y + Math.sin(a) * R, q = R * 1.05; this.fir.leaf([X - Math.cos(e) * q * .35, Y - Math.sin(e) * q * .35, z + .01], [X + Math.cos(e) * q * .65, Y + Math.sin(e) * q * .65, z + R * (.12 + s * .3)], [-Math.sin(e) * q * .32, Math.cos(e) * q * .32, s * R * .2], [Math.cos(a) * .4, Math.sin(a) * .4 + .25, .8]); } } else this.sph(x + Math.cos(a) * R, y + Math.sin(a) * R, z, R * .33, R * .33, R * .22, pick(r, ['#1f4a26', '#2b5a2c', '#173c20']), 5, 3); if (k % 3 === 0) this.sph(x + Math.cos(a + .2) * R, y + Math.sin(a + .2) * R, z + R * .22, .02, .02, .02, '#c01a1a', 5, 3); } this.box(x, y - R - .1, z + R * .2, .16, .12, .04, '#a31621', 'k'); this.box(x - .04, y - R - .28, z + R * .2, .04, .2, .02, '#a31621', 'k'); this.box(x + .04, y - R - .25, z + R * .2, .04, .17, .02, '#a31621', 'k'); }
  /** A swag of real fir sprigs. Draws the same random numbers as the plain one. */
  garland(a, b, sag, r, size) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), n = Math.max(3, Math.round(l / (size * 1.5) * this.q)), at = t => [a[0] + d[0] * t, a[1] + d[1] * t - sag * 4 * t * (1 - t), a[2] + d[2] * t], f = [-d[2] / l, 0, d[0] / l], L = size * 4.2;
    for (let k = 0; k <= n; k++) { const t = k / n, p = at(t), e = r(), z = r() * .03; r(); if (k % 2 === 0 || n < 8) for (let j = 0; j < 3; j++) { const g = k * 2.4 + j * 2.09 + e, c = Math.cos(g), s = Math.sin(g), v = [f[0] * c, s, f[2] * c], w = [f[0] * -s, c, f[2] * -s], k0 = .8 + e * .4; this.fir.leaf(p.map((q, i) => q - d[i] / l * L * .3), p.map((q, i) => q + d[i] / l * L * .7 * k0 + v[i] * size * 1.1), w.map(q => q * L * .3), [v[0] * .5 + f[0] * .5, v[1] * .5 + .35, v[2] * .5 + f[2] * .5]); } if (k % 3 === 1) this.sph(p[0], p[1] - .02, p[2] + size * .9 + z, .021, .021, .021, '#c01a1a', 6, 4); }
  }
  /** One sprig from the evergreen atlas. */
  leaf(a, c, s, n) { const k = this.p.length / 3, w = [1, 1, 1]; this.v(a[0] - s[0], a[1] - s[1], a[2] - s[2], ...n, .4375, 0, w); this.v(a[0] + s[0], a[1] + s[1], a[2] + s[2], ...n, .6875, 0, w); this.v(c[0] + s[0], c[1] + s[1], c[2] + s[2], ...n, .6875, .375, w); this.v(c[0] - s[0], c[1] - s[1], c[2] - s[2], ...n, .4375, .375, w); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  /** Packs to small types and frees the main-memory copy once uploaded. flat drops texture coordinates. */
  geometry(flat = this.skin) {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n), count = this.p.length / 3, nor = new Int8Array(count * 4), col = new Uint8Array(count * 4);
    for (let k = 0; k < count; k++) { const c = [0, 1, 2].map(q => this.c[k * 3 + q]), a = Math.ceil(Math.max(1, ...c) / 16 * 255), m = a / 255 * 16; for (let q = 0; q < 3; q++) { nor[k * 4 + q] = this.n[k * 3 + q] * 127; col[k * 4 + q] = Math.sqrt(Math.max(0, c[q]) / m) * 255; } col[k * 4 + 3] = a; } // colour is stored as a square root with its brightness in alpha: see paint
    g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); if (!flat) g.setAttribute('uv', F(this.t, 2));
    if (this.skin) { g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(this.si), 4)); g.setAttribute('skinWeight', F(this.sw, 4)); }
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    g.computeBoundingSphere(); this.p = this.n = this.t = this.c = this.i = this.si = this.sw = null; return g;
  }
}

/* ---------- Surfaces ---------- */
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Tiling value noise. n is the number of cells across. */
export const noise = (x, y, n) => { x *= n; y *= n; const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (a, b) => hash((a % n + n) % n, (b % n + n) % n + n); return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v); };
export const fbm = (x, y, n = 4, o = 5) => { let s = 0, a = .5, t = 0; for (let k = 0; k < o; k++) { s += a * noise(x, y, n << k); t += a; a /= 2; } return s / t; };

/** Scanned surfaces. size: pictures per 2 m. bump: strength of the slopes. depth: how far the surface sinks, in picture widths. */
const SCANS = { brick: { size: 1.9, bump: .9, depth: .02, wall: 1 }, cobble: { size: 1, bump: 1.15, depth: .03 }, flag: { size: 1, bump: 1, depth: .008 }, slate: { size: .85, bump: 1.1, depth: 0 }, plaster: { size: 1, bump: .8, depth: 0, wall: 1 }, wood: { size: 1.4, bump: 1, depth: 0, wall: 1 }, bark: { size: 1.1, bump: 1.6, depth: 0 } };
/** Loads every scan: c holds colour detail, n holds slope x, slope y and height. Phones get the small set. */
export async function loadScans() {
  const get = async (f, srgb) => { const t = await new THREE.TextureLoader().loadAsync(`tex/${f}${tier.low ? '-s' : ''}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = tier.low ? 4 : 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }, out = {};
  await Promise.all([get('snow-n').then(t => U.snowTex.value = t), ...Object.keys(SCANS).map(async k => { const [c, n] = await Promise.all([get(k + '-c', true), get(k + '-n')]); out[k] = { ...SCANS[k], c, n }; })]); return out;
}

/* ---------- Town light: one texture seen from above holds every lamp and shop window ---------- */
export const SPAN = 330;
export class LightMap {
  constructor(size) { this.c = document.createElement('canvas'); this.c.width = this.c.height = this.s = size; this.g = this.c.getContext('2d'); this.g.fillStyle = '#000'; this.g.fillRect(0, 0, size, size); this.g.globalCompositeOperation = 'lighter'; this.tex = new THREE.CanvasTexture(this.c); this.tex.flipY = false; }
  add(x, z, r, [R, G, B], k) {
    const s = this.s / SPAN, X = (x + SPAN / 2) * s, Y = (z + SPAN / 2) * s, q = r * s, d = this.g.createRadialGradient(X, Y, 0, X, Y, q);
    for (let i = 0; i <= 8; i++) { const t = i / 8, f = k * (1 - t) ** 2 / (1 + 5 * t * t); d.addColorStop(t, `rgb(${R * f},${G * f},${B * f})`); }
    this.g.fillStyle = d; this.g.fillRect(X - q, Y - q, 2 * q, 2 * q); this.tex.needsUpdate = true;
  }
}
/** Values every shader shares. Textures are placeholders until the town is built. */
export const tier = { low: false }; // set once, before anything is built
const blank = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };
const blank3 = () => { const t = new THREE.Data3DTexture(new Uint8Array([255, 255]), 1, 1, 1); t.format = THREE.RGFormat; t.needsUpdate = true; return t; };
const COACHES = [0, 1];
export const U = { rigs: uniformArray(COACHES.map(() => new THREE.Vector4())), light: texture(blank()), noise: texture(blank()), snowTex: texture(blank()), track: texture(blank()), shade: texture3D(blank3()), me: uniform(new THREE.Vector3()), time: uniform(0), gain: uniform(3.2), shine: uniform(1), took: [0, 1].map(() => uniform(new THREE.Vector3())), cover: uniform(.35), wind: uniform(.2), moon: uniform(0), moonDir: uniform(new THREE.Vector3(.5, .7, -.52).normalize()), moonlit: uniform(0), gust: uniform(new THREE.Vector2()), blown: uniform(new THREE.Vector2()) };
export const SHADE_TOP = 16, TRACK = 24, MOON = [.36, .5, .86]; // height of the baked shade, metres covered by the footprint picture, colour of moonlight
/** The colour painted on each vertex, which may be brighter than white. */
export const paint = varying(vertexColor().rgb.mul(vertexColor().rgb).mul(vertexColor().a).mul(16));
/** The one wind everything leans to, in metres a second along x and z at a world position. Stronger and weaker patches travel downwind, so a gust crosses the street. */
export const windAt = p => U.gust.mul(blend(.55, 1.35, smoothstep(.3, .7, U.noise.sample(p.xz.sub(U.blown).mul(.022)).level(0).r)));
const SNOW = new THREE.Color('#dfe6f5'), snowC = vec3(SNOW.r, SNOW.g, SNOW.b);
/** Town light at a ground position. */
export const lightAt = p => COACHES.reduce((sum, i) => { // the painted lamps, plus the lanterns of the two nearest carriages, thrown ahead of the horses
  const c = U.rigs.element(i), k = c.zw.length(), q = lim(p.sub(c.xy).sub(c.zw.mul(2.4)).length().div(7.5), 0, 1), f = q.oneMinus(); return sum.add(vec3(1, .62, .26).mul(f.mul(f).div(q.mul(q).mul(5).add(1)).mul(k).mul(.5)));
}, U.light.sample(p.div(SPAN).add(.5)).rgb);
/** Baked shade at a point: x is how open it is to the sky and street, y is whether the moon reaches it. */
export const shadeAt = p => U.shade.sample(vec3(p.x.div(SPAN).add(.5), p.z.div(SPAN).add(.5), p.y.div(SHADE_TOP))).rg;
const h21 = p => { const k = fract(vec3(p.x, p.y, p.x).mul(.1031)), q = k.add(dot(k, k.yzx.add(33.33))); return fract(q.x.add(q.y).mul(q.z)); };

/** Footprints and wheel ruts: x is how trodden the snow is, y and z tilt its edges. The picture repeats, so it is only read near the player. */
const tracks = (W, dist) => { const p = W.xz.div(TRACK), q = 1.4 / 512, at = d => U.track.sample(p.add(d)).r, near = smoothstep(8.5, 11, W.xz.sub(U.me.xz).length()).oneMinus(), a = at(vec2(0)); return tier.low ? vec3(a.mul(near), 0, 0) : vec3(a, at(vec2(q, 0)).sub(at(vec2(-q, 0))).mul(1.6), at(vec2(0, q)).sub(at(vec2(0, -q))).mul(1.6)).mul(near); };

/** Moves a vertex after its bones have. Last frame's place moves too, or steadying over several frames would take the shift for speed and speckle it. */
export const shift = by => Fn(builder => { const d = by.toVar(); if (builder.needsPreviousData()) positionPrevious.addAssign(d); return positionLocal.add(d); })();
/**
 * Builds a material that knows about town light, settled snow, wet stone and sparkle.
 * snow and self are functions of { gN, n1, n2, W, base } that return shader nodes.
 * scan is one of loadScans: its colour detail multiplies the painted colour.
 * tame holds back very bright town light, so faces by a shop window keep their colour.
 * base, normal, rough and alpha are ready-made nodes that replace the painted colour, the bumps (in view space), the roughness and the opacity.
 */
export function lit(o, { snow, self, window: pane, sparkle, wet, rim = 0, scan, base: ownBase, normal: ownNormal, rough: ownRough, alpha, tame = 0 } = {}) {
  const { vertexColors, ...rest } = o, mat = new THREE.MeshStandardNodeMaterial(rest), W = positionWorld, two = o.side === THREE.DoubleSide;
  const gN = two ? normalWorldGeometry.mul(faceDirection) : normalWorldGeometry, n1 = U.noise.sample(W.xz.mul(.045)).r.toVar(), n2 = U.noise.sample(W.xz.mul(.31).add(W.y.mul(.2))).r.toVar();
  let base = vec3(ownBase ?? (vertexColors ? materialColor.rgb.mul(paint) : materialColor.rgb)).toVar(), dist = cameraPosition.sub(W).length().toVar(), h = float(.5), bumps = ownNormal, rough = ownRough ?? float(o.roughness ?? 1);
  if (scan) {
    let at = uv().mul(scan.size);
    if (scan.depth && !tier.low) { // slide the picture against the view so stones stand proud of their joints, close up only
      const flat = at, v = parallaxDirection, slope = v.xy.div(max(v.z, .3)).mul(scan.depth).mul(smoothstep(9, 16, dist).oneMinus()).toVar();
      for (let k = 0; k < 3; k++) at = flat.sub(slope.mul(texture(scan.n, at).b.oneMinus())).toVar();
    }
    const n = texture(scan.n, at).toVar(), stain = scan.wall ? U.noise.sample(vec2(W.x.add(W.z), W.y.mul(1.3)).mul(.07)).r : n1; h = n.b;
    base = base.mul(texture(scan.c, at).rgb.mul(blend(.8, 1.28, stain))); if (scan.wall) base = base.mul(smoothstep(-.3, 1.3, W.y).mul(.28).add(.76)); base = base.toVar(); // soot and splashes low on the walls
    rough = lim(rough.add(h.oneMinus().sub(.4).mul(.4)), .05, 1); bumps = normalMap(vec3(n.rg.sub(.5).mul(scan.bump).add(.5), 1));
  }
  const g = { gN, n1, n2, W, base, h };
  const print = (sparkle && wet ? tracks(W, dist) : vec3(0)).toVar(), sK = (snow ? lim(snow(g), 0, 1).mul(print.x.mul(.45).oneMinus()) : float(0)).toVar();
  const pool = (wet ? smoothstep(.46, .57, U.noise.sample(W.xz.mul(.13).add(.37)).r.mul(.75).add(n2.mul(.25))).mul(sK.oneMinus()).mul(smoothstep(.9, .99, gN.y)).mul(wet) : float(0)).toVar(); // icy puddles
  const albedo = pane ? base.mul(.1) : snow ? blend(base.mul(pool.mul(-.6).add(1)), snowC.mul(n2.mul(.2).add(.86)).mul(print.x.mul(.4).oneMinus()), sK) : base;
  mat.colorNode = vec4(albedo.min(1), alpha ?? 1); if (snow || scan || ownRough) mat.roughnessNode = blend(blend(rough, .06, pool), .8, sK);
  if (o.normalMap || bumps) {
    let flat = two ? normalViewGeometry.mul(faceDirection) : normalViewGeometry;
    if (sparkle) { const q = U.snowTex.sample(W.xz.mul(.42)).rg.sub(.5).mul(1.1), f = smoothstep(10, 30, dist).oneMinus(); flat = blend(flat, cameraViewMatrix.mul(vec4(normalize(gN.add(vec3(q.x, 0, q.y.negate()).mul(f)).add(vec3(print.y, 0, print.z).mul(f))), 0)).xyz, sK); } // wind ripples and trodden edges
    mat.normalNode = normalize(blend(bumps ?? normalMap(texture(o.normalMap), o.normalScale ? vec2(o.normalScale.x, o.normalScale.y) : vec2(1)), flat, max(sK.mul(.93), pool.mul(.97))));
  }
  const shade = shadeAt(W.add(gN.mul(.8))).toVar(), open = shade.x.mul(.75).add(.25); mat.aoNode = open;
  const wN = normalWorld, at = W.xz.add(gN.xz.mul(.5)), bare = max(U.took.reduce((l, t) => { const q = lim(at.sub(t.xy).length().div(9), 0, 1), k = q.oneMinus(); return l.sub(vec3(.42, .26, .109).mul(k).mul(k).div(q.mul(q).mul(5).add(1)).mul(t.z)); }, lightAt(at)), 0).toVar(), calm = c => tame ? c.div(dot(c, vec3(.4, .4, .2)).mul(tame).add(1)) : c, L = calm(bare).toVar(), lum = q => dot(lightAt(q), vec3(.4, .4, .2));
  const gr = vec2(lum(at.add(vec2(1.1, 0))).sub(lum(at.sub(vec2(1.1, 0)))), lum(at.add(vec2(0, 1.1))).sub(lum(at.sub(vec2(0, 1.1))))).mul(5);
  const lD = normalize(vec3(gr.x, lim(float(3.3).sub(W.y).mul(.3), -.9, .8).add(.001), gr.y)), fall = float(1).div(pow(max(W.y.sub(3.4), 0).mul(.32), 2.5).add(1));
  let e = albedo.mul(L).mul(U.gain).mul(fall).mul(max(dot(wN, lD), 0).mul(.85).mul(open.mul(.4).add(.6)).add(open.mul(.36)));
  e = e.add(albedo.mul(calm(U.light.sample(at.add(gN.xz.mul(1.6)).div(SPAN).add(.5)).level(4).rgb)).mul(U.gain).mul(fall).mul(gN.y.mul(-.22).add(.3)).mul(open)); // lamplight thrown back up by the snow
  // Phones get their moonlight here, with the baked shadows. Elsewhere a real light casts it, and the baked shadows take over past its reach.
  if (tier.low) e = e.add(albedo.mul(vec3(...MOON)).mul(U.moon.mul(.55)).mul(shade.y).mul(max(dot(wN, U.moonDir), 0)));
  else mat.receivedShadowNode = Fn(([s]) => s.mul(blend(1, blend(smoothstep(0, .4, shade.y), shade.y, smoothstep(24, 32, W.xz.sub(U.me.xz).length())), U.moonlit)));
  const vD = normalize(cameraPosition.sub(W)).toVar();
  if (wet) e = e.add(float(1).sub(sK).mul(pow(float(1).sub(max(dot(vD, wN), 0)), 4)).mul(.9).mul(U.shine).mul(lightAt(W.xz.sub(vD.xz.mul(3)).add(wN.xz.mul(2))).add(lightAt(W.xz.sub(vD.xz.mul(7)).add(wN.xz.mul(4))))));
  if (sparkle) {
    const cell = W.xz.mul(26), r1 = h21(floor(cell).add(700)).toVar(), gF = fract(cell).sub(.5).add(vec2(fract(r1.mul(911)), fract(r1.mul(373))).sub(.5).mul(.5)), tw = fract(r1.mul(57).add(dot(vD, vec3(9, 5, 9))));
    e = e.add(sK.mul(step(.95, r1)).mul(smoothstep(.1, .26, gF.length()).oneMinus()).mul(smoothstep(.8, 1, tw)).mul(L.mul(11).add(vec3(.42, .54, .85).mul(shade.y.mul(U.moon).mul(.8).add(.2)))).mul(smoothstep(6, 26, dist).oneMinus()));
  }
  if (rim) e = e.add(pow(float(1).sub(max(dot(vD, wN), 0)), 3).mul(smoothstep(-.7, .3, wN.y)).mul(vec3(.16, .2, .34).add(L.mul(1.2))).mul(rim).mul(albedo.add(.3)));
  if (self) e = e.add(self(g)); mat.emissiveNode = e; return mat;
}

/**
 * Soft round cards that always face the camera: glows, smoke and snow.
 * at: flat [x, y, z] list. extra: { name: [values, size] }. draw(attributes) returns { center, size, color, alpha }.
 */
export function cards(at, extra, draw, blending = THREE.NormalBlending) {
  const g = new THREE.InstancedBufferGeometry(), I = (a, n) => new THREE.InstancedBufferAttribute(new Float32Array(a), n);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('at', I(at, 3)); const a = { at: attribute('at', 'vec3') }; for (const k in extra) { g.setAttribute(k, I(...extra[k])); a[k] = attribute(k, ['', 'float', 'vec2', 'vec3'][extra[k][1]]); } g.instanceCount = at.length / 3;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending, fog: false }), r = uv().sub(.5).length().mul(2), { center, size, color, alpha, lift = 0 } = draw(a, r), v = cameraViewMatrix.mul(vec4(center, 1));
  m.vertexNode = cameraProjectionMatrix.mul(vec4(v.xy.add(positionGeometry.xy.mul(size)), v.z.add(lift), 1)); m.colorNode = color; m.opacityNode = alpha;
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.userData = { z: varying(v.z), alpha }; return o;
}
