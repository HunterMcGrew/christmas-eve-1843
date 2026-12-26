// The carriage horses. The body is Lyndon Daniels' cart horse (rig by ChadM, OpenGameArt, CC0); town-assets/build/horse.py gave it this skeleton and cut the harness to fit.
// Hooves are placed on the road first and the legs are bent to reach them, so nothing slides.
import * as THREE from 'three';
import { dot, float, max, min, mix as blend, normalMap, smoothstep, texture, uv, vec3 } from 'three/tsl';
import { U, clamp, lit, mix, paint, smooth } from './geo.js';
import { enc } from './cast.js';

let kit, geos, mats;
const raw = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
export async function loadHorse(low) {
  const s = low ? '-s' : '', get = (f, srgb) => new THREE.TextureLoader().loadAsync(`tex/${f}${s}.webp`).then(t => { t.anisotropy = low ? 2 : 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const [k, coat, bumps, hair] = await Promise.all([fetch('tex/horse.json').then(r => { if (!r.ok) throw Error('tex/horse.json: ' + r.status); return r.json(); }), get('horse-c', true), get('horse-n'), get('horse-h', true)]); kit = k;
  const LOOK = [[[.034, .019, .013], .42], [[.055, .02, .014], .62], [[.78, .47, .11], .24], [[.4, .02, .02], .6], [[.018, .01, .008], .07]]; // leather, padding, brass, ribbon, eyes
  geos = ['body', 'hair', 'tack'].map(n => {
    const q = kit[n], g = new THREE.BufferGeometry(), A = (n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm)); A('position', Float32Array.from(new Int16Array(raw(q.p)), v => v / 12000), 3); A('skinIndex', new Uint8Array(raw(q.b)), 4); A('skinWeight', new Uint8Array(raw(q.w)), 4, true); g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw(q.i)), 1));
    const m = new Int8Array(raw(q.m)), m4 = new Int8Array(q.n * 4); for (let i = 0; i < q.n; i++) for (let e = 0; e < 3; e++) m4[i * 4 + e] = m[i * 3 + e]; A('normal', m4, 4, true);
    if (q.u) A('uv', new Uint16Array(raw(q.u)), 2, true); else { const c = new Uint8Array(raw(q.c)), col = new Uint8Array(q.n * 4), t = new Float32Array(q.n * 2); c.forEach((v, i) => { enc(col, i * 4, ...LOOK[v][0]); t[i * 2 + 1] = LOOK[v][1]; }); A('color', col, 4, true); A('uv', t, 2); }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.05, .2), 2.1); return g;
  });
  const T = texture(coat, uv()).rgb, l = dot(T, vec3(.3, .5, .2)), pale = smoothstep(.55, .85, min(T.r, min(T.g, T.b)).div(max(T.r, max(T.g, T.b)).max(.02))).mul(smoothstep(.12, .34, l)), dapple = smoothstep(.3, .75, U.noise.sample(uv().mul(5)).r).oneMinus(), H = texture(hair, uv());
  const snow = ({ gN, n2 }) => smoothstep(.72, 1.05, gN.y.add(n2.sub(.5).mul(.7))).mul(U.cover.mul(.5)).mul(.75), sheen = { rim: 1.1, tame: 1.3 };
  const body = base => lit({ roughness: .5 }, { base, normal: normalMap(texture(bumps, uv())), rough: float(.5), snow, ...sheen }), mane = base => lit({ roughness: .5, alphaTest: .4, side: THREE.DoubleSide }, { base: base(dot(H.rgb, vec3(.3, .5, .2))), alpha: H.a, rough: float(.5), ...sheen });
  const bay = blend(T.mul(vec3(.62, .42, .32)), T, pale), dark = blend(vec3(l.mul(.3)).mul(vec3(1.15, .95, .85)), T.mul(.9), pale), grey = blend(vec3(l.mul(blend(1.0, 1.75, dapple)).add(.02)).mul(vec3(.95, .97, 1)), T, pale.mul(.6));
  mats = { coats: [body(bay), body(dark), body(grey)], manes: [mane(l => vec3(.075, .055, .045).mul(l.mul(2.2).add(.15))), mane(l => vec3(.06, .055, .055).mul(l.mul(2.2).add(.15))), mane(l => vec3(.8, .8, .78).mul(l))], tack: lit({ vertexColors: true, roughness: .5 }, { base: paint, rough: uv().y, rim: .8 }) };
}
const LEGS = [['BL', 9, 0, 0], ['FL', 3, .25, .5], ['BR', 12, .5, .5], ['FR', 6, .75, 1]]; // name, first bone, when it lands at a walk, and at a trot
export class Horse {
  p = Math.random(); seed = Math.random() * 9; sway = 0;
  constructor(k) {
    const R = kit.bones; this.bones = R.map((q, i) => { const o = new THREE.Bone(), p = kit.parent[i] < 0 ? [0, 0, 0] : R[kit.parent[i]]; o.position.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); return o; }); this.bones.forEach((o, i) => kit.parent[i] >= 0 && this.bones[kit.parent[i]].add(o));
    this.o = new THREE.Group(); this.o.add(this.bones[0]); this.o.updateMatrixWorld(true); const skel = new THREE.Skeleton(this.bones); [mats.coats[k % 3], mats.manes[k % 3], mats.tack].forEach((m, i) => { const o = new THREE.SkinnedMesh(geos[i], m); o.bind(skel, new THREE.Matrix4()); o.boundingSphere = geos[i].boundingSphere; this.o.add(o); });
    this.legs = LEGS.map(([n, b, walk, trot]) => { const [, y0, z0] = R[b], [, y1, z1] = R[b + 1], [, y2, z2] = R[b + 2]; return { b, walk, trot, front: n[0] === 'F', y0, z0, y2, z2, L1: Math.hypot(y1 - y0, z1 - z0), L2: Math.hypot(y2 - y1, z2 - z1), a1: Math.atan2(z1 - z0, y1 - y0), a2: Math.atan2(z2 - z1, y2 - y1), was: 0 }; });
  }
  /** Moves the legs for speed v. Returns true when a hoof lands. */
  step(v, t, dt) {
    const s = Math.abs(v), k = smooth(.05, .7, s), trot = smooth(1.9, 2.8, s), fast = smooth(5, 9, s), B = this.bones, S = Math.sin, T = t + this.seed, duty = mix(mix(.62, .42, trot), .27, fast), E = mix(.38, .44, trot), stride = 2 * E / duty, lift = mix(.13, .2, trot); let beat = false;
    this.p = (this.p + v * dt / stride + 1) % 1; const w = this.p * 6.28318, bob = k * mix(-.012 + .012 * Math.cos(2 * w), -.03 + .032 * S(2 * w + .6), trot) - .006 * (1 - k), pitch = k * mix(.012, .016, trot) * S(2 * w + 1), rest = (1 - k) * smooth(.2, .5, S(T * .11)); // resting horses tip a hind hoof
    B[0].position.y = kit.bones[0][1] + bob; B[0].rotation.x = pitch;
    for (const g of this.legs) {
      const p = (this.p + 1 - (mix(g.walk, g.trot, trot) % 1)) % 1; if (s > .1 && p < duty && g.was >= duty) beat = true; g.was = p;
      let z, y, tip; if (p < duty) { const u = p / duty; z = E * (1 - 2 * u); y = .05 * smooth(.72, 1, u); tip = .55 * smooth(.72, 1, u); } else { const u = (p - duty) / (1 - duty), e = u * u * (3 - 2 * u); z = E * (2 * e - 1); y = .05 * (1 - smooth(0, .4, u)) + lift * S(Math.PI * u) ** 1.3 * (g.front ? 1 : .8); tip = mix(.55, -.12, smooth(.35, .95, u)) + .75 * S(Math.PI * Math.min(1, u * 1.35)); }
      const nap = g.b === 9 ? rest : 0; z = g.z2 + (g.front ? .1 : -.02) * k + z * k + nap * .1; y = g.y2 + y * k + nap * .045; tip = tip * k + nap * .62;
      const c = Math.cos(pitch), n = S(pitch), Y0 = g.y0 - kit.bones[0][1], Z0 = g.z0 - kit.bones[0][2], hy = B[0].position.y + Y0 * c - Z0 * n, hz = kit.bones[0][2] + Y0 * n + Z0 * c, dy = y - hy, dz = z - hz, d = Math.min(Math.hypot(dy, dz), (g.L1 + g.L2) * .9995), at = Math.atan2(dz, dy), A = Math.acos(clamp((g.L1 ** 2 + d * d - g.L2 ** 2) / (2 * g.L1 * d), -1, 1)), a1 = (at < 0 ? at + 6.28318 : at) + (g.front ? -A : A), ky = hy + g.L1 * Math.cos(a1), kz = hz + g.L1 * S(a1), a2 = Math.atan2(z - kz, y - ky), wrap = q => Math.atan2(S(q), Math.cos(q)), r1 = wrap(a1 - g.a1), r2 = wrap(a2 - g.a2), still = smooth(0, .3, Math.max(k, nap));
      B[g.b].rotation.x = (r1 - pitch) * still; B[g.b + 1].rotation.x = wrap(r2 - r1) * still; B[g.b + 2].rotation.x = tip - (B[g.b].rotation.x + B[g.b + 1].rotation.x + pitch);
    }
    const toss = (1 - k) * smooth(.93, 1, S(T * .37)) * S(T * 7) * .16, graze = (1 - k) * smooth(.4, .8, S(T * .17 + 2)) * .22; B[1].rotation.x = -.05 * trot + mix(.05, .02, trot) * k * S(2 * w + 2) + S(T * .5) * .025 + graze; B[1].rotation.y = S(T * .23) * .07 * (1 - k * .6); B[2].rotation.x = .03 * k * S(2 * w + 1) + toss - graze * .3; B[2].rotation.y = S(T * .31 + 1) * .1 * (1 - k * .7);
    const gust = U.gust.value, side = (gust.x * Math.cos(this.ry || 0) - gust.y * S(this.ry || 0)) * .035; this.sway += (clamp(side, -.4, .4) - this.sway) * Math.min(1, dt * 3); const flick = smooth(.75, 1, S(T * .6)) * S(T * 6) * .3 * (1 - k); B[15].rotation.set(.16 * trot + .3 * fast, 0, this.sway + S(T * 1.7) * .05 + flick); B[16].rotation.set(.1 * trot + .15 * fast, 0, this.sway * .8 + S(T * 1.7 - .8) * .09 + flick * .9); return beat;
  }
}
