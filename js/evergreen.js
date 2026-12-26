// Fir boughs, bare twigs and market goods, cut from Poly Haven scans (CC0). The pictures come from town-assets/tools/fir.html.
import * as THREE from 'three';
import { Batch, U, lit, mix, smooth, rng, shift, tier, windAt, paint } from './geo.js';
import { attribute, cameraPosition, dot, float, max, normalize, pow, normalViewGeometry, normalWorldGeometry, positionLocal, positionWorld, select, sin, smoothstep, step, texture, uv, vec2, vec3 } from 'three/tsl';

/** Where each picture sits in the atlas: u0, v0 (stem end), u1, v1 (tip). */
const TILE = { bough: [0, 0, .4375, 1], slim: [.4375, .375, .75, 1], sprig: [.4375, 0, .6875, .375], twigs: [.6875, 0, 1, .375], tall: [.75, .375, 1, 1] };
let colour, mask, shapes, props;
export async function loadEvergreen(low) {
  const s = low ? '-s' : '', get = (f, srgb) => new THREE.TextureLoader().loadAsync(`tex/${f}${s}.webp`).then(t => { t.anisotropy = low ? 2 : 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  [colour, mask, props, shapes] = await Promise.all([get('fir-c', true), get('fir-m'), get('props', true), fetch('tex/props.json').then(r => { if (!r.ok) throw Error('tex/props.json: ' + r.status); return r.json(); })]);
}
/** Needles, with snow lying on whatever faces up. Whole numbers added to u mark the layers that give the snow its thickness. */
export function firMaterial(tree) {
  const layer = uv().x.floor(), at = vec2(uv().x.fract(), uv().y), C = texture(colour, at).rgb, M = texture(mask, at), up = normalWorldGeometry.y, far = cameraPosition.sub(positionWorld).length();
  const snow = smoothstep(0, .13, M.g.add(up.sub(.75).mul(.5)).add(U.cover.sub(.5).mul(.16)).sub(layer.mul(.075)).sub(.53)).mul(smoothstep(.1, .4, up)).toVar(), needles = M.r.mul(far.mul(.045).add(1)), warm = tree ? attribute('extra', 'vec2') : null;
  const m = lit({ vertexColors: true, roughness: .72, alphaTest: .42 }, { base: C.mul(vec3(.74, 1.12, 1.08)).mul(paint), alpha: select(layer.greaterThan(.5), snow, max(needles, snow.mul(step(.5, up)))), normal: normalViewGeometry, snow: () => snow,
    self: tree && (({ base }) => mix3(base, vec3(.34, .36, .42), snow).mul(vec3(1, .5, .17)).mul(warm.x).mul(sin(U.time.mul(7).add(positionWorld.x.mul(3)).add(positionWorld.y.mul(5))).mul(.08).add(1)).mul(1.5)) });
  m.side = THREE.DoubleSide; // set here, not above, so the soft outward normals are not flipped on the back of a bough
  if (tree) { const w = windAt(positionWorld), k = warm.y; m.positionNode = shift(vec3(w.x, sin(U.time.mul(1.6).add(positionLocal.x.mul(2)).add(positionLocal.z)).mul(w.length()).mul(.35), w.y).mul(k.mul(k)).mul(.012)); }
  return m;
}
const mix3 = (a, b, t) => a.add(b.sub(a).mul(t));
/** Blown glass and gilt: dark in the body, bright where it catches the sky, the lamps or the hundred flames around it. */
export function shinyMaterial(varnish) {
  return lit({ vertexColors: true, roughness: .12, metalness: .85 }, { self: ({ base }) => { const I = normalize(positionWorld.sub(cameraPosition)), N = normalWorldGeometry, R = I.sub(N.mul(dot(I, N).mul(2))).toVar(), rim = pow(float(1).sub(dot(I, N).abs()), 3), k = base.min(1), f = R.mul(vec3(4, 5, 4)).add(sin(R.yzx.mul(3).add(positionWorld.mul(2.3)))), flames = smoothstep(.9, 1, sin(f.x).mul(sin(f.y)).mul(sin(f.z)).abs());
    return max(base.sub(1), 0).add(varnish.mul(k.mul(.7).add(.3))).add(k.mul(vec3(.30, .2, .12)).mul(N.y.mul(.35).add(.5))).add(vec3(1.1, .6, .24).mul(flames).mul(k.mul(.75).add(.12))).add(vec3(.16, .17, .3).mul(rim)); } });
}
export const propMaterial = () => lit({ vertexColors: true, roughness: .6 }, { base: texture(props, uv()).rgb.mul(paint) });
/** Adds a scanned prop. Its size is real, so s is usually 1. s may be [x, y, z]. */
export function prop(b, name, x, y, z, ry = 0, s = 1, col = [1, 1, 1], tilt = 0) {
  const g = shapes[name], k = b.p.length / 3, [sx, sy, sz] = Array.isArray(s) ? s : [s, s, s];
  b.at(x, y, z, () => { for (let i = 0; i < g.p.length; i += 3) b.v(g.p[i] / 1000 * sx, g.p[i + 1] / 1000 * sy, g.p[i + 2] / 1000 * sz, g.n[i] / sx, g.n[i + 1] / sy, g.n[i + 2] / sz, g.t[i / 3 * 2], g.t[i / 3 * 2 + 1], col); }, ry, tilt); for (const i of g.i) b.i.push(k + i);
}
/** One flat card from a to b. side is half its width, as a vector; n is the way it faces for lighting. */
export function sprig(b, tile, a, c, side, n, col = [1, 1, 1]) {
  const [u0, v0, u1, v1] = TILE[tile], k = b.v(a[0] - side[0], a[1] - side[1], a[2] - side[2], ...n, u0, v0, col); b.v(a[0] + side[0], a[1] + side[1], a[2] + side[2], ...n, u1, v0, col); b.v(c[0] + side[0], c[1] + side[1], c[2] + side[2], ...n, u1, v1, col); b.v(c[0] - side[0], c[1] - side[1], c[2] - side[2], ...n, u0, v1, col); b.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
}

/** The tree in the square: spruce boughs in whorls, wax candles, blown glass, gilt beads and a star. Returns the meshes, standing at the origin, and where the flames are. */
export function christmasTree(h, shiny) {
  const r = rng(1848), low = tier.low, b = new Batch(), S = new Batch(), N = low ? 4 : 6, shells = low ? 1 : 3, rad = t => (1 - t) ** .9 * h * .325 + .12, tips = [], flames = [], bend = [], Y0 = 1.7, TOP = h - .55;
  const bough = (y, a, L, pitch, droop, roll, tile, snowy) => {
    const ca = Math.cos(a), sa = Math.sin(a), [u0, v0, u1, v1] = TILE[tile], W = L * (tile === 'bough' ? .60 : .66), curve = s => [L * s * Math.cos(pitch * .6), y + L * (Math.sin(pitch) * s - droop * s * s + .17 * s * s * s)];
    const at = (s, x, lift) => { const [q, Y] = curve(s), sag = x * x * W * .2 * (1 - s * .4); return [sa * q + ca * x * W / 2, Y - sag + x * roll * W / 2 + lift, ca * q - sa * x * W / 2]; }, put = (s, x, lift, n, u, v, c) => { b.v(...at(s, x, lift), ...n, u, v, [c, c, c]); bend.push(s * Math.min(1, L / 2)); };
    const sheet = (lift, layer) => { const k = b.p.length / 3; for (let j = 0; j <= N; j++) for (const x of [-1, 0, 1]) { const s = j / N, n = [sa * .5 * s + ca * x * .42, .85, ca * .5 * s - sa * x * .42]; put(s, x, lift * Math.sin(Math.PI * Math.min(1, s * 1.15 + .02)) , n, mix(u0, u1, x / 2 + .5) + layer, mix(v0, v1, s), layer ? 1 : .3 + .7 * smooth(.1, .75, s)); } for (let j = 0; j < N; j++) for (let i = 0; i < 2; i++) { const q = k + j * 3 + i; b.i.push(q, q + 1, q + 4, q, q + 4, q + 3); } };
    sheet(0, 0); if (snowy) for (let l = 1; l <= shells; l++) sheet(.028 * l * (low ? 2 : 1), l);
    for (const s of low ? [.45, .8] : [.3, .48, .64, .79, .92]) for (const e of [-1, 1]) { // sprigs hang below, facing out, so there is no gap to see through
      const x = e * (.18 + r() * .42), l = Math.min(.42, .14 + L * .14) * (.8 + r() * .5) * (low ? 1.5 : 1), p = at(s, x, .02), lean = e * (.1 + r() * .35), w = l * .36, c = (.34 + .5 * s) * (.8 + r() * .3); sprig(b, r() < .5 ? 'sprig' : 'slim', p, [p[0] + sa * l * .3 + ca * lean * l, p[1] - l, p[2] + ca * l * .3 - sa * lean * l], [ca * w, lean * w, -sa * w], [sa * .9, .1, ca * .9], [c, c, c]); bend.push(s * .6, s * .6, s, s);
    }
    return s => at(s, 0, 0);
  };
  const rows = low ? 19 : 27; for (let i = 0; i < rows; i++) { const t = (i / (rows - 1)) ** 1.04 * .965, R = rad(t), n = Math.max(5, Math.round(R * 6.283 / (low ? 1.05 : .82))), off = i * 2.4; for (let k = 0; k < n; k++) { const L = R * (i % 2 ? .9 : 1) * (.8 + r() * .32), a = off + (k + (r() - .5) * .55) / n * 6.283, y = Y0 + t * (TOP - Y0) + (r() - .5) * .2; const f = bough(y, a, L, mix(.02, .75, t ** 1.4) + (r() - .5) * .16, mix(.24, .1, t), (r() - .5) * .5, r() < .6 ? 'bough' : 'slim', r() < .78); tips.push({ f, a, t, L, y }); } }
  for (let k = 0; k < 3; k++) { const a = k * 1.047; sprig(b, 'slim', [0, h - 1.5, 0], [0, h + .02, 0], [Math.cos(a) * .3, 0, Math.sin(a) * .3], [Math.sin(a) * .5, .5, Math.cos(a) * .5]); bend.push(0, 0, .1, .1); }
  // candles stand on the boughs; glass and gilt hang from their ends
  const GLASS = [[.62, .02, .035], [.72, .42, .07], [.05, .2, .09], [.62, .02, .035], [.75, .72, .66], [.07, .12, .32]], gold = [.8, .5, .12]; let q = 0;
  for (const T of tips) { q = (q + .618034) % 1; if (T.t > .93) continue; if (q < .34) { const [x, y, z] = T.f(.92), Y = y + .03; S.lathe(x, z, [[.012, Y - .05], [.05, Y], [.056, Y + .014], [0, Y + .012]], gold, 8); S.cyl(x, Y + .01, z, .0155, .013, .13, [.86, .8, .66], 7); S.sph(x, Y + .172, z, .011, .032, .011, [5.5, 2.9, .9], 6, 5); flames.push([x, Y + .175, z]); }
    else if (q < .68) { const [x, y, z] = T.f(.98), R = .055 + r() * .04, c = GLASS[Math.floor(r() * 6)], Y = y - R - .07; S.sph(x, Y, z, R, R * (r() < .25 ? 1.5 : 1), R, c, low ? 9 : 16, low ? 6 : 11); S.cyl(x, Y + R * .92, z, .016, .014, .026, gold, 6); S.bar([x, Y + R, z], [x, y, z], .002, gold, 3); }
    else if (q < .78) { const [x, y, z] = T.f(.97); S.at(x, y + .02, z, () => { for (const s of [-1, 1]) { S.loft([[0, 0, 0, .012, .004], [s * .06, .035, .01, .03, .005], [s * .1, 0, .012, .02, .004], [s * .05, -.02, .01, .012, .004], [0, 0, .004, .01, .004]], [.55, .02, .04], 6, { sub: 2, right: [0, 0, 1] }); S.quad([s * .01, 0, .01], [s * .03, 0, .01], [s * .07, -.16, .03], [s * .035, -.17, .03], [.5, .02, .035]); } }, T.a); } }
  const turns = 8, beads = low ? 300 : 640; for (let k = 0; k < beads; k++) { const t = 1 - Math.sqrt(1 - k / beads * .985), a = t * turns * 6.283, R = rad(t) * .99, y = Y0 + t * (TOP - Y0) - R * .13 - Math.abs(Math.sin(a * 3.5)) * .11 * (1 - t * .6); S.sph(Math.sin(a) * R, y, Math.cos(a) * R, .019, .019, .019, k % 6 === 5 ? [.6, .02, .03] : gold, 5, 4); }
  S.at(0, h + .3, 0, () => { for (let k = 0; k < 16; k++) { const p = i => { const a = i / 16 * 6.283, R = i % 2 ? .13 : i % 4 ? .3 : .46; return [Math.sin(a) * R, Math.cos(a) * R, 0]; }; S.tri(p(k), [0, 0, .085], p(k + 1), [2.5, 1.65, .55]); S.tri(p(k + 1), [0, 0, -.085], p(k), [2.5, 1.65, .55]); } }, .5); S.cyl(0, h - .1, 0, .03, .015, .3, gold, 6);
  // each flame lights the needles round it
  const n = b.p.length / 3, extra = new Float32Array(n * 2), P = b.p; for (let i = 0; i < n; i++) { let w = 0; for (const f of flames) { const y = P[i * 3 + 1] - f[1]; if (y > 1.1 || y < -1.1) continue; const x = P[i * 3] - f[0], z = P[i * 3 + 2] - f[2]; w += .035 / (x * x + y * y + z * z + .035); } extra[i * 2] = Math.min(1.1, w); extra[i * 2 + 1] = bend[i]; }
  const g = b.geometry(); g.setAttribute('extra', new THREE.BufferAttribute(extra, 2)); const green = new THREE.Mesh(g, firMaterial(true)), trim = new THREE.Mesh(S.geometry(true), shiny); green.castShadow = !low; green.receiveShadow = !low; return { green, trim, flames };
}
