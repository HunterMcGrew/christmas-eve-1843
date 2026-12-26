// What clothes and skin are made of. Small repeating pictures, drawn once in code, that add thread, grain and pores without adding a single point to anybody.
import * as THREE from 'three';
import { Fn, abs, cross, faceDirection, float, floor, fract, normalGeometry, normalViewGeometry, normalize, positionGeometry, positionView, select, texture, vec2, vec3 } from 'three/tsl';
import { rng } from './geo.js';

/** Each cloth: metres one picture covers, how strongly it catches the light, how strongly it colours, and its height and shade at a point. */
const TAU = Math.PI * 2, wave = v => .5 + .5 * Math.cos(v * TAU), tri = v => 1 - Math.abs((v - Math.floor(v)) * 2 - 1);
const CLOTH = {
  felt: [.09, .5, .5, (u, v, n) => [n(u, v, 24) * .6 + n(u, v, 60) * .4, n(u, v, 12)]],
  herring: [.1, .9, .55, (u, v, n) => { const c = u * 8, f = c - Math.floor(c), k = v * 16 + (Math.floor(c) % 2 ? f : 1 - f) * 2, h = wave(k) * (f < .06 ? .3 : 1); return [h * .8 + n(u, v, 64) * .2, .2 + h * .6 + n(u, v, 16) * .2]; }],
  linen: [.045, .8, .3, (u, v, n) => { const a = u * 24, b = v * 24, over = (Math.floor(a) + Math.floor(b)) % 2; return [(over ? tri(a) * .6 + tri(b) * .4 : tri(b) * .6 + tri(a) * .4) * (.7 + n(u, v, 24) * .5), .3 + n(u, v, 24) * .4]; }],
  knit: [.062, 1.5, .8, (u, v) => { const a = u * 8, f = a - Math.floor(a), s = Math.abs(f - .5) * 2, k = wave(v * 10 - s * .8 + .1); return [Math.sqrt(Math.max(0, 1 - (s * 2 - 1) ** 2)) * (.45 + k * .55), .15 + (1 - Math.abs(s * 2 - 1)) * .45 + k * .4]; }],
  leather: [.05, .7, .4, (u, v, n, cell) => { const [a, b] = cell(u, v, 18), e = Math.min(1, (b - a) * 3.2); return [e * .8 + n(u, v, 40) * .2, .25 + e * .5]; }],
  brocade: [.075, .7, 1, (u, v, n) => { const x = (u * 2 + (Math.floor(v * 2) % 2) * .5) % 1 - .5, y = (v * 2) % 1 - .5, r = Math.hypot(x, y * .8), a = Math.atan2(y, x), leaf = Math.cos(a * 4) * .09 + .22, on = r < leaf && r > .05 || Math.abs(r - .4) < .022 ? 1 : 0; return [on * .7 + wave((u + v) * 32) * .25, on * .75 + .12]; }],
  check: [.17, .6, .85, (u, v, n) => { const t = q => { q = q * 2 % 1; return q < .28 ? 1 : q > .58 && q < .64 ? .75 : q > .7 && q < .73 ? .4 : 0; }, k = Math.floor((u + v) * 48) % 2; return [wave((u + v) * 48) * .7 + n(u, v, 64) * .3, .68 - (k ? t(u) : t(v)) * .33 - (t(u) + t(v)) * .13]; }],
  stripe: [.09, .6, .8, (u, v, n) => { const f = u * 6 % 1; return [wave((u + v) * 40) * .7 + n(u, v, 64) * .3, f < .12 ? .95 : f < .2 ? .2 : .45 + n(u, v, 30) * .1]; }],
  skin: [.034, .55, .35, (u, v, n, cell) => { const [a, b] = cell(u, v, 20), pore = Math.max(0, 1 - a * 3.4), line = Math.min(1, (b - a) * 2.6); return [line * .65 - pore * .5 + n(u, v, 30) * .3, .5 + line * .12 - pore * .3 + (n(u, v, 6) - .5) * .5]; }],
  crease: [.55, 1, .5, (u, v, n) => { const x = u + n(u, v, 3) * .5 + n(u, v, 7) * .16, y = v + n(v, u, 3) * .5 + n(v, u, 8) * .16, a = n(x, y, 5) * .65 + n(y, x, 11) * .35; return [a, .3 + a * .4]; }],
};
export const LAYER = Object.fromEntries(Object.keys(CLOTH).map((k, i) => [k, i]));
let sheet;
export function weave(low) {
  const S = low ? 128 : 256, list = Object.values(CLOTH), d = new Uint8Array(S * S * 4 * list.length), h = new Float32Array(S * S);
  list.forEach(([size, , , draw], L) => {
    const r = rng(L + 3), grids = {}, soft = t => t * t * (3 - 2 * t), at = (g, k, x, y) => g[((y % k) + k) % k * k + ((x % k) + k) % k];
    const n = (u, v, k) => { const g = grids[k] ??= Float32Array.from({ length: k * k }, r), x = u * k, y = v * k, i = Math.floor(x), j = Math.floor(y), a = soft(x - i), b = soft(y - j); return (at(g, k, i, j) * (1 - a) + at(g, k, i + 1, j) * a) * (1 - b) + (at(g, k, i, j + 1) * (1 - a) + at(g, k, i + 1, j + 1) * a) * b; };
    const cell = (u, v, k) => { const g = grids['c' + k] ??= Float32Array.from({ length: k * k }, r), q = grids['d' + k] ??= Float32Array.from({ length: k * k }, r), i = Math.floor(u * k), j = Math.floor(v * k); let a = 9, b = 9; for (let y = j - 1; y < j + 2; y++) for (let x = i - 1; x < i + 2; x++) { const l = Math.hypot(x + .15 + at(g, k, x, y) * .7 - u * k, y + .15 + at(q, k, x, y) * .7 - v * k); if (l < a) { b = a; a = l; } else if (l < b) b = l; } return [a, b]; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const [a, b] = draw(x / S, y / S, n, cell), i = y * S + x; h[i] = a; d[(L * S * S + i) * 4 + 2] = Math.max(0, Math.min(1, b)) * 255; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = S / 256 * 3, dx = (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * k, dy = (h[(y + 1) % S * S + x] - h[(y + S - 1) % S * S + x]) * k, l = Math.hypot(dx, dy, 1), o = (L * S * S + y * S + x) * 4; d[o] = (.5 - dx / l * .5) * 255; d[o + 1] = (.5 - dy / l * .5) * 255; d[o + 3] = Math.max(0, Math.min(1, h[y * S + x])) * 255; }
  });
  sheet = new THREE.DataArrayTexture(d, S, S, list.length); sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping; sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.generateMipmaps = true; sheet.anisotropy = low ? 2 : 8; sheet.needsUpdate = true; return sheet;
}
/** Tips the surface by a bump measured along st, wherever its bones have carried it. */
export const tip = (st, bump) => Fn(() => {
  const N = normalViewGeometry.mul(faceDirection).toVar(), a = positionView.dFdx(), b = positionView.dFdy(), p = cross(b, N), q = cross(N, a), s = st.dFdx(), t = st.dFdy(), T = p.mul(s.x).add(q.mul(t.x)).toVar(), B = p.mul(s.y).add(q.mul(t.y)).toVar(), k = T.dot(T).max(B.dot(B)).max(1e-20).inverseSqrt();
  return normalize(N.add(T.mul(k).mul(bump.x).add(B.mul(k).mul(bump.y)).mul(faceDirection)));
})();
/** Cloth laid on from the front or the side, whichever the surface faces. Returns the thread and where it was laid. */
export function lay(layer) {
  const pick = q => list.map((l, i) => [l[q], i]).slice(1).reduce((e, [v, i]) => select(layer.lessThan(i - .5), e, float(v)), float(list[0][q])), list = Object.values(CLOTH), side = abs(normalGeometry.x).greaterThan(abs(normalGeometry.z)), top = abs(normalGeometry.y).greaterThan(.85), flat = p => select(top, p.xz, select(side, p.zy, p.xy)), p = positionGeometry, st = flat(p).toVar();
  const get = (l, size) => texture(sheet, st.div(size)).depth(l).grad(flat(p.dFdx()).div(size), flat(p.dFdy()).div(size));
  return { st, thread: get(layer, pick(0)).toVar(), bump: pick(1), shade: pick(2), crease: () => get(float(LAYER.crease), float(CLOTH.crease[0])).toVar() };
}
/** The cloth and roughness packed into one number on each point. */
export const pack = (rough, layer) => rough + layer, roughOf = v => fract(v.add(1e-3)), layerOf = v => floor(v.add(1e-3));
