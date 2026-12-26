// Real cloth and hair for the people nearest you. Each skirt, coat, cape and head of hair hangs in a net of 16 x 7 linked points:
// wind pushes on the faces it meets, weight and stiffness pull back to how the cloth hangs, links keep its length, and it cannot pass into the body.
// The net is worked out here, and the garment's own points follow it in the shader (see lean in cast.js).
import * as THREE from 'three';
import { U } from './geo.js';

export const COLS = 16, ROWS = 7, LAYERS = 3; const NP = COLS * ROWS, SLOTS = 7;
const data = new Float32Array(NP * SLOTS * LAYERS * 4); export const NET = new THREE.DataTexture(data, NP, SLOTS * LAYERS, THREE.RGBAFormat, THREE.FloatType); NET.needsUpdate = true;
/** pull: how strongly weight and stiffness bring it back (1/s2). drag: how much air it catches for its weight. give: how far it may press inwards, in metres. */
const KIND = [{ pull: 26, drag: 1.5, damp: 2.6, give: .012, max: .42 }, { pull: 17, drag: 1.9, damp: 2.2, give: .012, max: .4 }, { pull: 75, drag: 3.4, damp: 5, give: .004, max: .14 }];
const M = new THREE.Matrix4(), I = new THREE.Matrix4(), bone = Array.from({ length: 15 }, () => new THREE.Matrix4());

class Net {
  /** verts: { n, p, b, w } of the garment; top and bottom are the heights it hangs between. */
  constructor(layer, verts, top, bottom, use) {
    this.layer = layer; this.k = KIND[layer]; const near = new Int32Array(NP), { p } = verts;
    const list = []; for (let v = 0; v < verts.n; v++) if (use(v)) { const X = p[v * 3], Z = p[v * 3 + 2], R = Math.hypot(X, Z) || 1e-4; list.push(v, X / R, Z / R, p[v * 3 + 1], R * .004); } const from = new Float32Array(list), step = Math.max(1, Math.ceil(from.length / 5 / 1800)) * 5;
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const a = i / COLS * 6.28319, y = top + (bottom - top) * j / (ROWS - 1), sx = Math.sin(a), cz = Math.cos(a); let best = 1e9;
      for (let o = 0; o < from.length; o += step) { const h = from[o + 3] - y, d = (1 - from[o + 1] * sx - from[o + 2] * cz) * .12 + h * h - from[o + 4]; if (d < best) { best = d; near[j * COLS + i] = from[o]; } }
    }
    this.rest = new Float32Array(NP * 3); this.b = verts.b && new Uint8Array(NP * 4); this.w = verts.b && new Float32Array(NP * 4);
    near.forEach((v, q) => { for (let e = 0; e < 3; e++) this.rest[q * 3 + e] = p[v * 3 + e]; if (verts.b) for (let e = 0; e < 4; e++) { this.b[q * 4 + e] = verts.b[v * 4 + e]; this.w[q * 4 + e] = verts.w[v * 4 + e] / 255; } });
    const R = this.rest, len = (a, b) => Math.hypot(R[a * 3] - R[b * 3], R[a * 3 + 1] - R[b * 3 + 1], R[a * 3 + 2] - R[b * 3 + 2]), across = []; this.links = [];
    for (let j = 1; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const q = j * COLS + i, s = j * COLS + (i + 1) % COLS; this.links.push([q - COLS, q]); across.push([q, s, len(q, s)]); }
    const usual = across.map(l => l[2]).sort((a, b) => a - b)[across.length >> 1]; for (const l of across) if (l[2] < usual * 2.4) this.links.push(l); // an open front is left unjoined
    this.x = new Float32Array(NP * 3); this.v = new Float32Array(NP * 3); this.T = new Float32Array(NP * 3); this.O = new Float32Array(NP * 3); this.fresh = true;
  }
  aim(head) {
    const { rest, T, b, w } = this; for (let q = 0; q < NP; q++) { const X = rest[q * 3], Y = rest[q * 3 + 1], Z = rest[q * 3 + 2]; let x = 0, y = 0, z = 0; for (let e = 0; e < (b ? 4 : 1); e++) { const k = b ? w[q * 4 + e] : 1; if (!k) continue; const m = (b ? bone[b[q * 4 + e]] : head).elements; x += k * (m[0] * X + m[4] * Y + m[8] * Z + m[12]); y += k * (m[1] * X + m[5] * Y + m[9] * Z + m[13]); z += k * (m[2] * X + m[6] * Y + m[10] * Z + m[14]); } T[q * 3] = x; T[q * 3 + 1] = y; T[q * 3 + 2] = z; }
  }
  step(dt, head, floor, sitting) {
    const { T, O, x, v, k, links } = this; O.set(T); this.aim(head); if (this.fresh || Math.hypot(T[0] - O[0], T[1] - O[1], T[2] - O[2]) > .7) { this.fresh = false; x.set(T); v.fill(0); O.set(T); return; }
    const n = 2, h = dt / n, G = U.gust.value, t = U.time.value, pull = k.pull * (sitting ? 3 : 1);
    for (let s = 1; s <= n; s++) {
      const f = s / n;
      for (let q = COLS; q < NP; q++) { // the first row is sewn to the body
        const a = q * 3, i = q % COLS, r = q - i, l = (r + (i + COLS - 1) % COLS) * 3, m = (r + (i + 1) % COLS) * 3, u = a - COLS * 3;
        let ex = x[m] - x[l], ey = x[m + 1] - x[l + 1], ez = x[m + 2] - x[l + 2], dx = x[a] - x[u], dy = x[a + 1] - x[u + 1], dz = x[a + 2] - x[u + 2], nx = ey * dz - ez * dy, ny = ez * dx - ex * dz, nz = ex * dy - ey * dx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
        const eddy = 1 + .45 * Math.sin(t * 6.1 + x[a] * 5 + x[a + 1] * 7) + .3 * Math.sin(t * 13.7 - x[a + 2] * 9 + i), wx = G.x * eddy - v[a], wy = -v[a + 1], wz = G.y * eddy - v[a + 2], hit = wx * nx + wy * ny + wz * nz, P = k.drag * hit * Math.min(6, Math.abs(hit));
        for (let e = 0; e < 3; e++) { const to = O[a + e] + (T[a + e] - O[a + e]) * f, vT = (T[a + e] - O[a + e]) / dt; v[a + e] += h * (P * (e ? e > 1 ? nz : ny : nx) - pull * (x[a + e] - to) - k.damp * (v[a + e] - vT)); }
      }
      for (let q = 0; q < NP * 3; q++) { this.O[q] = O[q]; x[q] = q < COLS * 3 ? O[q] + (T[q] - O[q]) * f : x[q] + v[q] * h; }
      const was = this.was ??= new Float32Array(NP * 3); was.set(x);
      for (let it = 0; it < 2; it++) for (const [p, q] of links) { const a = p * 3, b = q * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], d = Math.hypot(dx, dy, dz) || 1e-5, L = Math.hypot(T[b] - T[a], T[b + 1] - T[a + 1], T[b + 2] - T[a + 2]), c = (d - L) / d * .5, fix = p < COLS ? 2 : 1; if (p >= COLS) { x[a] += dx * c; x[a + 1] += dy * c; x[a + 2] += dz * c; } x[b] -= dx * c * fix; x[b + 1] -= dy * c * fix; x[b + 2] -= dz * c * fix; }
      for (let j = 1; j < ROWS; j++) { // keep out of the body, off the ground and within reach
        let cx = 0, cz = 0; for (let i = 0; i < COLS; i++) { cx += T[(j * COLS + i) * 3]; cz += T[(j * COLS + i) * 3 + 2]; } cx /= COLS; cz /= COLS; const reach = k.max * (j / (ROWS - 1)) ** 1.6;
        for (let i = 0; i < COLS; i++) { const a = (j * COLS + i) * 3; let ox = T[a] - cx, oz = T[a + 2] - cz; const R = Math.hypot(ox, oz) || 1; ox /= R; oz /= R; let dx = x[a] - T[a], dy = x[a + 1] - T[a + 1], dz = x[a + 2] - T[a + 2]; const into = dx * ox + dz * oz + k.give; if (into < 0) { dx -= ox * into; dz -= oz * into; } const D = Math.hypot(dx, dy, dz); if (D > reach) { dx *= reach / D; dy *= reach / D; dz *= reach / D; } x[a] = T[a] + dx; x[a + 1] = Math.max(floor + .015, T[a + 1] + dy); x[a + 2] = T[a + 2] + dz; }
      }
      for (let q = COLS * 3; q < NP * 3; q++) v[q] += (x[q] - was[q]) / h * .6; // whatever the links and the body moved also changes its speed
    }
  }
  /** Writes how far each point has moved, in the wearer's own space. */
  write(slot, inverse) { const m = inverse.elements, { x, T } = this, o = (slot * LAYERS + this.layer) * NP * 4; for (let q = 0; q < NP; q++) { const X = x[q * 3] - T[q * 3], Y = x[q * 3 + 1] - T[q * 3 + 1], Z = x[q * 3 + 2] - T[q * 3 + 2]; data[o + q * 4] = m[0] * X + m[4] * Y + m[8] * Z; data[o + q * 4 + 1] = m[1] * X + m[5] * Y + m[9] * Z; data[o + q * 4 + 2] = m[2] * X + m[6] * Y + m[10] * Z; } }
}
/** Everything one person wears that hangs. */
export class Drape {
  constructor(nets) { this.nets = nets; }
  step(rig, dt) {
    rig.o.updateMatrixWorld(true); const { bones, boneInverses } = rig.skel, head = rig.bones[2].matrixWorld; bones.forEach((b, i) => bone[i].multiplyMatrices(b.matrixWorld, boneInverses[i]));
    M.copy(rig.o.matrixWorld).invert(); I.copy(head).invert(); for (const n of this.nets) { n.step(Math.max(.004, dt), head, rig.o.position.y, rig.y < -.3); n.write(rig.slot, n.layer === 2 ? I : M); } NET.needsUpdate = true;
  }
}
const worn = Array(SLOTS).fill(null);
/** Gives the nets to these people, nearest first, and takes them back from everyone else. */
export function share(rigs, many = SLOTS) {
  const want = rigs.slice(0, many); let made = 0; worn.forEach((r, i) => { if (r && !want.includes(r)) { r.slot = -1; worn[i] = null; } });
  for (const r of want) if (r.slot < 0) { if (!r.drape && ++made > 1) break; // one new net at a time keeps every frame short
    const i = worn.indexOf(null); worn[i] = r; r.slot = i; r.drape ??= r.nets(); for (const n of r.drape.nets) n.fresh = true; data.fill(0, i * LAYERS * NP * 4, (i + 1) * LAYERS * NP * 4); }
}
export { Net };
