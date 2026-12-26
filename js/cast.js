// The cast: people assembled from shared parts (cast/kit.json), so ninety townsfolk reuse one set of clothes, heads and movements.
// The bodies, faces, hair and tailoring come from MakeHuman and its community (CC0), the cloaks and skirts were draped in Blender, and the walking comes from Quaternius (CC0).
import * as THREE from 'three';
import { attribute, cross, dot, float, floor, fract, int, ivec2, max, mix as blend, mod, normalView, normalWorld, positionGeometry, positionWorld, cameraPosition, pow, normalize, select, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { rng, pick, clamp, mix, smooth, rgb, Batch, lit, paint, lightAt, shift, U } from './geo.js';
import { LAYER, lay, layerOf, pack, roughOf, tip, weave } from './weave.js';
import { COLS, Drape, LAYERS, NET, Net, ROWS } from './drape.js';

const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 4, 6, 8, 10]; // hips, chest, head, left arm x2, right arm x2, left leg x2, right leg x2, hands, feet
const SKIN = ['#e8b796', '#dfa583', '#efc4a6', '#d9a07c', '#8a5a3c'], HAIR = ['#2a1a10', '#4a2c16', '#6e4420', '#a8742e', '#1a1412', '#7a3416'], EYES = ['#4a2c18', '#3f5a78', '#5a6b48', '#6a4a26', '#5d7486'];
export const MORPHS = ['open', 'round', 'smile', 'blink', 'up', 'down'];
let kit, moves, low = false; const tex = {}, mats = {}, cache = new Map();
const bytes = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
const i16 = s => new Int16Array(bytes(s)), u16 = s => new Uint16Array(bytes(s)), u8 = s => new Uint8Array(bytes(s)), i8 = s => new Int8Array(bytes(s));
const metres = (s, k) => { const a = i16(s), o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] / k; return o; };

/** Fetches the parts and pictures. Call once before anyone is dressed. */
export async function loadCast(isLow) {
  low = isLow; const L = new THREE.TextureLoader(), get = async n => { const t = await L.loadAsync(`cast/${n}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = low ? 2 : 8; tex[n] = t; };
  [kit, moves] = await Promise.all(['kit', 'moves'].map(n => fetch(`cast/${n}.json`).then(r => { if (!r.ok) throw Error(`cast/${n}.json: ${r.status}`); return r.json(); }))); await Promise.all(['hair', ...Object.keys(kit.skins).map(n => 'skin-' + n)].map(get));
  for (const k in moves) { const m = moves[k]; m.q = i16(m.q); }
  const h = kit.head; Object.assign(h, { v: u16(h.v), uv: u16(h.uv), t: u16(h.t), kind: u8(h.kind), ao: u8(h.ao), neck: u8(h.neck), chin: u8(h.chin), tash: u8(h.tash), side: u8(h.side), l1: u16(h.l1), l2: u16(h.l2) });
  for (const n of MORPHS) { const m = h.morphs[n], i = u16(m.i), d = metres(m.d, 24000), full = new Float32Array(h.n * 3); i.forEach((v, k) => { for (let q = 0; q < 3; q++) full[v * 3 + q] = d[k * 3 + q]; }); h.morphs[n] = full; }
  for (const g of [h.lash, ...Object.values(h.hair), ...Object.values(h.brows)]) Object.assign(g, { uv: u16(g.uv), t: u16(g.t), m: i8(g.m), I: u16(g.I), K: u8(g.K), o: metres(g.o, 24000), off: g.off && u8(g.off) });
  for (const s of Object.values(kit.skins)) s.c = u8(s.c); for (const f of Object.values(kit.faces)) f.p = metres(f.p, 24000);
  weave(low); materials();
}
/** One garment at one level of detail, unpacked the first time somebody wears it. */
function part(name, lod) {
  const id = name + lod; if (cache.has(id)) return cache.get(id); const L = kit.pieces[name][lod], o = L && { n: L.n, p: metres(L.p, 12000), m: i8(L.m), i: u16(L.i), s: u8(L.s), a: u8(L.a), b: u8(L.b), w: u8(L.w) }; cache.set(id, o); return o;
}

/* ---------- Materials ---------- */
const own = (name, make, type) => { const u = uniform(make, type); return u.onObjectUpdate(({ object }, self) => { const v = object.userData.rig?.[name]; if (v !== undefined) v.isVector3 || v.isColor ? self.value.copy(v) : self.value = v; }); };
function materials() {
  const side = THREE.DoubleSide, SWAY = own('sway', new THREE.Vector3()), TINT = own('tint', new THREE.Color()), IRIS = own('iris', new THREE.Color()), OUT = own('out', 1), w = uv().x, ROUGHNESS = roughOf(uv().y);
  // cloth and hair lean by the wearer's own spring, then ripple along their length
  const SLOT = own('slot', -1), HANG = own('hang', new THREE.Vector4()), LOCKS = own('locks', new THREE.Vector4());
  const EA = own('ea', new THREE.Vector3()), EB = own('eb', new THREE.Vector3()), FACE = [EA.x, EA.y, EA.z, EB.x, EB.y, EB.z].map((k, j) => attribute('ex' + j, 'vec3').mul(k)).reduce((a, b) => a.add(b)); // the expression on this face
  // Whole numbers of 4 in the first uv say which net a point hangs in (see drape.js). People too far off for a net lean by one spring instead.
  const lean = (w0, wave, hair, face = hair) => {
    const layer = hair ? float(3) : floor(w0.div(4)), k = hair ? w0 : w0.sub(layer.mul(4)), l = SWAY.length().toVar(), p = positionGeometry, f = sin(U.time.mul(9).add(p.y.mul(11)).add(p.x.mul(8))).mul(.6).add(sin(U.time.mul(5.3).sub(p.z.mul(9)).add(p.y.mul(5))).mul(.4)); const go = SWAY.mul(f.mul(wave).add(1)).toVar(), out = normalize(vec3(p.x, 0, p.z).add(1e-4)), press = dot(go, out).min(0), spring = go.sub(out.mul(press.mul(.92))).add(vec3(0, l.mul(.22), 0)).mul(k);
    const [top, end] = hair ? [LOCKS.x, LOCKS.y] : [select(layer.lessThan(1.5), HANG.x, HANG.z), select(layer.lessThan(1.5), HANG.y, HANG.w)], down = top.sub(p.y).div(top.sub(end).max(.01)).clamp(0, .999).mul(ROWS - 1).toVar(), round = p.x.atan(p.z).div(6.28319).add(1).fract().mul(COLS).toVar(), i = floor(round), j = floor(down);
    const at = (a, b) => texture(NET).load(ivec2(int(mod(i.add(a), COLS).add(j.add(b).mul(COLS))), int(SLOT.mul(LAYERS).add(layer).sub(1).max(0)))).xyz, u = round.sub(i), v = down.sub(j), net = blend(blend(at(0, 0), at(1, 0), u), blend(at(0, 1), at(1, 1), u), v).mul(smoothstep(0, hair ? .12 : .012, k));
    const off = select(SLOT.greaterThan(-.5).and(layer.greaterThan(.5)), net, spring); return shift(face ? FACE.add(off) : off);
  };
  const glow = k => ({ base }) => max(base.sub(1), 0).mul(k), grain = U.noise.sample(positionGeometry.xz.mul(5.3).add(positionGeometry.y)).r, dust = ({ gN }) => OUT.mul(smoothstep(.62, 1.12, gN.y.add(grain.sub(.5).mul(.8))).mul(U.cover.mul(.8).add(.2)).mul(smoothstep(1.1, 1.3, positionGeometry.y)).mul(step(.58, ROUGHNESS))); // cloth and hair only: skin is smoother than .58, and snow on a lip looks like a fault
  const fleck = U.noise.sample(positionGeometry.xy.add(positionGeometry.zx).mul(3.1)).r.mul(.22).add(U.noise.sample(positionGeometry.zy.add(positionGeometry.xx).mul(vec2(11, 9))).r.mul(.26)).add(.76); // uneven wool
  const wool = lay(layerOf(uv().y)), fold = low ? null : wool.crease(), dye = wool.thread.b.sub(.5).mul(wool.shade).mul(1.5).add(1), plain = step(.58, ROUGHNESS), worn = fold ? dye.mul(fold.b.sub(.45).mul(.45).add(1)) : dye;
  mats.far = lit({ vertexColors: true, roughness: .88, side }, { base: paint.mul(blend(1, dye, plain)), snow: dust, rim: step(.58, ROUGHNESS).add(step(.5, ROUGHNESS).mul(.3)).min(1), tame: 1.4, self: glow(1) }); mats.far.positionNode = lean(w, .25);
  mats.cloth = lit({ vertexColors: true, roughness: .88, side }, { base: paint.mul(fleck).mul(worn), rough: ROUGHNESS.add(wool.thread.a.sub(.5).mul(-.16)).clamp(.08, 1), normal: tip(wool.st, wool.thread.rg.sub(.5).mul(wool.bump).mul(1.5).add(fold ? fold.rg.sub(.5).mul(.9) : 0)), snow: dust, rim: 1, tame: 1.4, self: glow(1) }); mats.cloth.positionNode = lean(w, .3);
  // Skin: wrinkles read from its own picture, pores over them, an oily forehead and nose, wet lips, and cheeks, noses and ears nipped by the cold.
  const skin = n => {
    const pic = tex['skin-' + n], mean = vec3(...kit.skins[n].mean), P = positionGeometry, inside = step(1, uv().y), spot = vec2(uv().x, uv().y.sub(inside)), raw = texture(pic, spot).toVar(), dot3 = (x, y, z, r) => smoothstep(r, r * .25, P.sub(vec3(x, y, z)).length()), cheeks = dot3(.045, -.004, .1, .042).add(dot3(-.045, -.004, .1, .042)), nose = dot3(0, 0, .148, .03), ears = smoothstep(.062, .076, P.x.abs()).mul(smoothstep(.075, .05, P.y)).mul(smoothstep(-.03, -.01, P.y)), cold = cheeks.mul(.55).add(nose.mul(.75)).add(ears.mul(.6)).min(1);
    const pores = lay(float(LAYER.skin)), lips = smoothstep(.34, .2, raw.g.div(raw.r.max(.02))).mul(smoothstep(.035, .02, P.x.abs())).mul(smoothstep(.02, .008, P.y.add(.032).abs())), oil = dot3(0, .085, .12, .06).mul(.7).add(nose), blotch = U.noise.sample(P.xy.mul(7).add(P.z.mul(3))).r.sub(.5);
    const base = pow(raw.rgb.div(mean), 1.35).mul(mean).mul(TINT).mul(paint).mul(.86).mul(blend(vec3(1), vec3(1.12, .80, .76), cold.mul(.8))).mul(blend(vec3(1), vec3(1.05, .93, .90), blotch.mul(1.6))).mul(pores.thread.b.sub(.5).mul(.3).add(1)).mul(inside.mul(-.6).add(1)); // little light gets into a mouth
    const px = 1.6, H = low ? null : (x, y) => texture(pic, spot.add(vec2(x / 728 * px, y / 1536 * px))).g, slope = low ? null : vec2(raw.g.sub(H(1, 0)), raw.g.sub(H(0, 1))).mul(3.4), near = smoothstep(5, 2.2, positionWorld.sub(cameraPosition).length());
    const m = lit({ vertexColors: true, roughness: .52 }, { base, rough: blend(blend(float(.56), .38, oil.min(1)), .42, lips).sub(pores.thread.b.sub(.5).mul(.14)).clamp(.2, .8).max(inside), rim: smoothstep(.3, .75, paint.r).mul(.5), tame: 4,
      ...low ? {} : { normal: normalize(tip(uv(), slope.mul(near)).add(tip(pores.st, pores.thread.rg.sub(.5).mul(.75).mul(near))).mul(.5)) },
      self: ({ base }) => { const v = normalize(cameraPosition.sub(positionWorld)), g = lightAt(positionWorld.xz), e = float(1).sub(max(dot(v, normalWorld), 0)); return base.mul(vec3(1, .28, .16)).mul(g.div(g.g.mul(2.4).add(1))).mul(e.mul(.5).add(.12).add(ears.mul(.25))); } }); // blood under the skin warms its edges, and light comes through the ears
    m.positionNode = shift(FACE); return m;
  };
  mats.skin = Object.fromEntries(Object.keys(kit.skins).map(n => [n, skin(n)]));
  const d = normalize(positionGeometry), r = d.xy.length(), ray = fract(sin(floor(d.y.atan(d.x).mul(14)).mul(127.1)).mul(437.5)), iris = IRIS.mul(ray.mul(.5).add(.7)).mul(smoothstep(.12, .4, r).mul(.7).add(.6)).mul(smoothstep(.36, .43, r).oneMinus().mul(.75).add(.25)), white = vec3(.46, .41, .38).mul(smoothstep(.42, .85, r).mul(-.62).add(1));
  mats.eye = lit({ roughness: .12 }, { base: blend(blend(vec3(.006), iris, smoothstep(.15, .19, r)), white, smoothstep(.42, .46, r)).mul(smoothstep(.62, .1, d.y).mul(.65).add(.35)), rough: float(.12), self: () => { const g = lightAt(positionWorld.xz), at = normalView.xy; return smoothstep(.075, .035, at.sub(vec2(-.2, .3)).length()).mul(g.mul(1.8).add(vec3(.10, .12, .17))).add(smoothstep(.05, .02, at.sub(vec2(.26, .12)).length()).mul(g.mul(.9))); } }); // two lamplight glints
  const T = texture(tex.hair, uv()); mats.hair = lit({ vertexColors: true, roughness: .55, side, alphaTest: .42 }, { base: T.r.mul(T.r).mul(3.2).mul(paint), alpha: T.a, rough: float(.52), rim: .8, tame: 1.6, snow: ({ gN, n2 }) => OUT.mul(smoothstep(.8, 1, gN.y)).mul(n2).mul(U.cover).mul(.5) }); mats.hair.positionNode = lean(attribute('sway', 'float'), .55, true);
  mats.fine = lit({ vertexColors: true, roughness: .6, side, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }, { base: T.r.mul(T.r).mul(3.2).mul(paint), alpha: smoothstep(.08, .8, T.a) }); mats.fine.positionNode = shift(FACE); // brows and lashes are blended, too fine to cut out
  const root = attribute('root', 'vec4'), c = floor(root.xyz.mul(vec3(720, 340, 720))), h = fract(sin(dot(c, vec3(12.99, 78.23, 37.72))).mul(43758.5)); mats.beard = lit({ vertexColors: true, roughness: .8, side, alphaTest: .5 }, { base: paint.mul(h.mul(.7).add(.6)), alpha: step(root.w, h), rough: float(.75), rim: .6 }); mats.beard.positionNode = lean(uv().x, .22, false, true);
}

/* ---------- Dressing ---------- */
export const enc = (c, k, r, g, b) => { const a = Math.min(255, Math.ceil(Math.max(1, r, g, b) / 16 * 255)), m = a / 255 * 16; c[k] = Math.sqrt(Math.max(0, r) / m) * 255; c[k + 1] = Math.sqrt(Math.max(0, g) / m) * 255; c[k + 2] = Math.sqrt(Math.max(0, b) / m) * 255; c[k + 3] = a; }; // the packed colour that geo.js calls paint
const GAIN = [1, 1.5, 1.3, 1.1, 1, 1.6, 1.3, 1.4, 1.2, 1, 1, 1.35, 1, 1, 1, 1]; // dark wool still has to read by lamplight, by slot
const ROUGH = { boots: .42, brass: .3, skin: .5, gloves: .62, cravat: .7, shirt: .75, dark: .5 };
/** How far the wind can carry a point of each garment. */
const SWAY = { f_skirt: y => ((1 - y) / 1) ** 2 * .42, f_skirt_poor: y => ((1 - y) / 1) ** 2 * .42, f_skirt_child: y => ((1 - y) / .6) ** 2 * .3, f_apron: y => ((1 - y) / 1) ** 2 * .42, m_tails: y => (clamp(1.03 - y, 0, 1) / .5) ** 1.6 * .5, m_great: y => (clamp(1.03 - y, 0, 1) / .73) ** 1.6 * .62, m_cape: y => (clamp(1.36 - y, 0, 1) / .3) ** 1.5 * .42, f_shawl: y => (clamp(1.36 - y, 0, 1) / .36) ** 1.5 * .4, f_cloak: y => (clamp(1.3 - y, 0, 2) / 1.2) ** 1.4 * .85 };
const NETS = { f_skirt: 1, f_skirt_poor: 1, f_skirt_child: 1, f_apron: 1, m_tails: 1, m_great: 1, m_cape: 2, f_shawl: 2, f_cloak: 2 }, TOP = { f_shawl: 1.36, m_cape: 1.36, f_cloak: 1.3, m_tails: 1.03, m_great: 1.03 }; // which net each garment hangs in, and the height it hangs from
class Merge {
  parts = []; n = 0; t = 0;
  add(q) { this.parts.push(q); this.n += q.n; this.t += q.i.length; }
  geometry() {
    const n = this.n, p = new Float32Array(n * 3), m = new Int8Array(n * 4), c = new Uint8Array(n * 4), u = new Float32Array(n * 2), b = new Uint8Array(n * 4), w = new Uint8Array(n * 4), i = new Uint16Array(this.t); if (n > 65535) throw Error('too many points on one person'); let o = 0, k = 0;
    for (const q of this.parts) { p.set(q.p, o * 3); m.set(q.m, o * 4); c.set(q.c, o * 4); u.set(q.u, o * 2); b.set(q.b, o * 4); w.set(q.w, o * 4); for (let e = 0; e < q.i.length; e++) i[k++] = q.i[e] + o; o += q.n; }
    const g = new THREE.BufferGeometry(), A = (a, s, z) => new THREE.BufferAttribute(a, s, z); g.setAttribute('position', A(p, 3)); g.setAttribute('normal', A(m, 4, true)); g.setAttribute('color', A(c, 4, true)); g.setAttribute('uv', A(u, 2)); g.setAttribute('skinIndex', A(b, 4)); g.setAttribute('skinWeight', A(w, 4, true)); g.setIndex(A(i, 1)); return g;
  }
}
/** Works out who somebody is and what they wear. s is a wardrobe entry. */
function design(s, seed) {
  const r = rng(seed), sex = s.f ? 'f' : 'm', dark = s.skin === '#8a5a3c' || (!s.skin && r() < .07); s.skin ??= dark ? '#8a5a3c' : pick(r, SKIN.slice(0, 4)); s.hair ??= s.old ? '#c4beb4' : dark ? '#1a1412' : pick(r, HAIR);
  const face = s.face || (dark && !s.child ? s.f ? 'f6' : 'm8' : s.child ? pick(r, s.f ? ['g1', 'g2'] : ['b1', 'b2']) : s.old ? s.f ? 'f5' : 'm7' : s.fat > 1.1 ? s.f ? 'f4' : 'm5' : pick(r, s.f ? ['f1', 'f2', 'f3', 'f1', 'f2', 'f4'] : ['m1', 'm2', 'm3', 'm4', 'm6'])), F = kit.faces[face], S = kit.skins[F.skin], want = rgb(s.skin), tint = S.mean.map((m, i) => clamp(mix(1, want[i] / m, dark ? .35 : .55), .45, 1.5)), flesh = S.mean.map((m, i) => m * tint[i]);
  const col = Array(16).fill([.2, .2, .2]), set = o => { for (const k in o) col[kit.slots[k]] = Array.isArray(o[k]) ? o[k] : rgb(o[k]); }, poor = s.poor, old = s.old, great = s.great && !s.jacket, wear = [];
  set({ skin: flesh, coat: s.coat, vest: s.vest || '#6a2a24', shirt: poor ? '#6b6152' : '#e4ddcd', cravat: s.cravat || '#efe9dc', legs: s.f ? '#cfc6b6' : s.legs || '#2a2826', boots: s.boots || '#17120f', skirt: s.skirt || s.coat, trim: s.trim || rgb(s.skirt || s.coat, 1.9), hair: s.hair, gloves: s.gloves || flesh, shawl: s.shawl || '#555', apron: '#d9d3c4', brass: '#d8b050', dark: '#0c0a0a' });
  if (s.f) { wear.push('f_bodice', 'f_shirt', 'f_buttons'); if (!poor) wear.push('f_cameo'); const k = s.child ? 'f_skirt_child' : poor ? 'f_skirt_poor' : 'f_skirt'; wear.push(k); if (kit.pieces[k + '_band']) wear.push(k + '_band'); if (s.child) wear.push('m_legs'); if (s.apron) wear.push('f_apron'); if (s.shawl) wear.push(s.cloak ? 'f_cloak' : 'f_shawl'); wear.push('m_boots', 'f_hands'); }
  else { const cut = great || r() < .4 ? 'db' : 'sb'; wear.push('m_coat_' + cut, 'm_shirt_' + cut, 'm_buttons_' + cut, 'm_legs', 'm_boots', 'm_hands'); if (!s.jacket) wear.push(great ? 'm_great' : 'm_tails'); if (s.cape) wear.push('m_cape'); if (!s.scarf && !poor) wear.push('m_cravat'); }
  const style = s.bald ? null : s.f ? s.child ? 'long' : 'tied' : old || s.sleek ? 'sleek' : pick(r, ['short', 'fringe', 'sleek']), H = kit.head; let ear = 0, wid = 0, z0 = 9, z1 = -9; for (let i = 0; i < H.n; i++) { const y = F.p[i * 3 + 1]; if (y > -.02 && y < .1 && !H.kind[i]) ear = Math.max(ear, Math.abs(F.p[i * 3])); if (y > .1 && y < .14 && !H.kind[i]) { wid = Math.max(wid, Math.abs(F.p[i * 3])); z0 = Math.min(z0, F.p[i * 3 + 2]); z1 = Math.max(z1, F.p[i * 3 + 2]); } }
  return { s, seed, sex, face, F, S, tint, flesh, col, wear, style, rest: kit.rest[sex], fat: s.fat || 1, brow: pick(r, ['001', '006', '009']), iris: s.eye || pick(r, EYES), hat: { w: wid, ear, z: (z0 + z1) / 2, d: (z1 - z0) / 2 }, beard: s.beard > 1 ? .055 : s.beard ? .02 : 0, whisk: s.whiskers ? .013 : 0, props: rng(seed + 1) };
}
/** What each garment is cut from. Coats, trousers and skirts vary from person to person. */
function cloths(D) { const r = rng(D.seed + 3), L = LAYER, poor = D.s.poor, out = {}; const set = { skin: L.skin, coat: poor ? L.felt : pick(r, [L.herring, L.felt, L.herring]), vest: poor ? L.linen : pick(r, [L.brocade, L.check, L.brocade]), shirt: L.linen, cravat: L.linen, legs: D.s.f ? L.linen : poor ? L.felt : pick(r, [L.stripe, L.check, L.herring]), boots: L.leather, skirt: poor ? L.linen : pick(r, [L.check, L.brocade, L.stripe, L.check]), trim: L.linen, hair: L.felt, gloves: D.s.gloves ? L.leather : L.skin, shawl: L.knit, scarf: L.knit, apron: L.linen, brass: L.felt, dark: L.felt }; for (const k in kit.slots) out[kit.slots[k]] = set[k] ?? L.felt; return out; }
const bulge = (D, y) => 1 + (D.fat - 1) * Math.exp(-(((y - 1.12) / .24) ** 2));
function garment(D, name, lod) {
  const L = part(name, lod); if (!L) return null; const { n } = L, p = new Float32Array(L.p), m = new Int8Array(n * 4), c = new Uint8Array(n * 4), u = new Float32Array(n * 2), f = SWAY[name.replace('_band', '')], names = Object.keys(kit.slots), cut = D.cut ??= cloths(D), kid = D.s.child && D.s.f;
  for (let i = 0; i < n; i++) {
    if (D.fat !== 1 && Math.abs(p[i * 3]) < .24) { let arm = 0; for (let q = 0; q < 4; q++) if (L.b[i * 4 + q] > 2 && L.b[i * 4 + q] < 7) arm += L.w[i * 4 + q] / 255; const k = 1 + (bulge(D, p[i * 3 + 1]) - 1) * (1 - arm); p[i * 3] *= k; p[i * 3 + 2] *= k; }
    if (kid && name === 'm_legs') { const k = 1 - .4 * clamp((p[i * 3 + 1] - .42) / .1, 0, 1), x = Math.sign(p[i * 3]) * .104; p[i * 3] = x + (p[i * 3] - x) * k; p[i * 3 + 2] = .03 + (p[i * 3 + 2] - .03) * k; } // slimmer inside the hem
    if (name === 'f_shawl') { const k = clamp((p[i * 3 + 1] - 1.27) / .06, 0, 1) * .014 / 127; for (let e = 0; e < 3; e++) p[i * 3 + e] += L.m[i * 3 + e] * k; } // clear of the coat's shoulder
    m[i * 4] = L.m[i * 3]; m[i * 4 + 1] = L.m[i * 3 + 1]; m[i * 4 + 2] = L.m[i * 3 + 2]; const s = L.s[i], C = D.col[s], a = L.a[i] / 204 * GAIN[s]; enc(c, i * 4, C[0] * a, C[1] * a, C[2] * a); u[i * 2] = f ? f(p[i * 3 + 1]) + 4 * NETS[name.replace('_band', '')] : 0; u[i * 2 + 1] = pack(ROUGH[names[s]] || .9, cut[s]);
  }
  const i = kid && name === 'm_legs' ? L.i.filter((_, k) => { const t = k - k % 3; return Math.max(p[L.i[t] * 3 + 1], p[L.i[t + 1] * 3 + 1], p[L.i[t + 2] * 3 + 1]) < .54; }) : L.i; // stockings stop inside the skirt, so they cannot come through it
  return { n, p, m, c, u, b: L.b, w: L.w, i };
}
/** Moves a point of a hat outside the wearer's own skin and hair. Points are measured from the head joint. */
function shell(D) {
  const H = kit.head, P = D.F.p, open = H.morphs[MORPHS[0]], cy = .07, cz = D.hat.z, NU = 40, NV = 20, far = new Float32Array(NU * NV), bin = (x, y, z, l) => [Math.floor((Math.atan2(x, z) / 6.28319 + .5) * NU) % NU, Math.min(NV - 1, Math.floor(Math.acos(clamp(y / l, -1, 1)) / 3.14159 * NV))];
  const add = (x, y, z) => { if (y < -.045) return; y -= cy; z -= cz; const l = Math.hypot(x, y, z), [u, v] = bin(x, y, z, l); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const w = v + b; if (w >= 0 && w < NV) { const k = w * NU + (u + a + NU) % NU; far[k] = Math.max(far[k], l); } } };
  for (let i = 0; i < H.n; i++) if (!H.kind[i]) { add(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); add(P[i * 3] + open[i * 3] * .8, P[i * 3 + 1] + open[i * 3 + 1] * .8, P[i * 3 + 2] + open[i * 3 + 2] * .8); }
  if (D.style) { const g = locks(D), q = g.attributes.position.array; for (let i = 0; i < q.length; i += 3) add(q[i], q[i + 1], q[i + 2]); g.dispose(); }
  return (x, y, z) => { const Y = y - cy, Z = z - cz, l = Math.hypot(x, Y, Z); if (l < .01) return [x, y, z]; const [u, v] = bin(x, Y, Z, l), k = Math.max(1, Math.min(far[v * NU + u] + .005, l + .06) / l); return [x * k, Y * k + cy, Z * k + cz]; };
}
/** Where the chin ends, and how wide the jaw and neck are at any height and depth, with the mouth open. */
function jaw(D) {
  const H = kit.head, P = D.F.p, open = H.morphs[MORPHS[0]], q = []; for (let i = 0; i < H.n; i++) if (!H.kind[i]) q.push([P[i * 3] + open[i * 3] * .8, P[i * 3 + 1] + open[i * 3 + 1] * .8, P[i * 3 + 2] + open[i * 3 + 2] * .8]);
  let tip = null; for (const o of q) if (Math.abs(o[0]) < .012 && o[1] < -.02 && (!tip || o[2] - o[1] > tip[2] - tip[1])) tip = o;
  return { y: tip[1], z: tip[2], wide: (y, z) => { let w = 0; for (const o of q) if (Math.abs(o[1] - y) < .012 && Math.abs(o[2] - z) < .014) w = Math.max(w, Math.abs(o[0])); return w; } };
}
/** For test-heads.html: the hat and the bare skin of the head as plain triangles. */
export function kitOf(D) {
  const e = extras(D, 1), y = D.rest[2], H = kit.head, last = e.head, hat = { p: e.p.map((v, k) => v - y[k % 3]), i: e.i.filter((_, k) => { const t = k - k % 3; return e.i[t] < last; }) }, i = []; for (let t = 0; t < H.t.length; t += 3) { const f = [0, 1, 2].map(a => H.v[H.t[t + a]]); if (!H.kind[f[0]]) i.push(...f); } return { hat, skin: { p: D.F.p, i } };
}
/** Hats, scarves and things in the hands are still modelled in code. */
function extras(D, q) {
  const s = D.s, r = rng(D.seed + 2), b = Object.assign(new Batch(undefined, true), { q }), y0 = 1.608, R = D.rest, mark = () => b.p.length / 3, fit = (from, fn) => { for (let i = from; i < mark(); i++) { const o = fn(b.p[i * 3], b.p[i * 3 + 1], b.p[i * 3 + 2]); b.p[i * 3] = o[0]; b.p[i * 3 + 1] = o[1]; b.p[i * 3 + 2] = o[2]; } };
  b.bone = 2;
  const H = s.hat, hy = y0 + .062, hcCol = s.hatC;
  if (H === 'top') b.lathe(0, -.006, [[.098, hy - .012], [.152, hy + .01], [.155, hy + .016], [.103, hy + .012], [.097, hy + .05], [.096, hy + .13], [.106, hy + .2 * (s.tall || 1)], [.1, hy + .206 * (s.tall || 1)], [0, hy + .206 * (s.tall || 1)]], (u, v) => v > .42 && v < .55 ? rgb(s.band || '#3a3030') : rgb(hcCol || '#121216'), 24, { sz: 1.12 });
  if (H === 'cap') { b.grid(20, 7, (u, v) => { const a = u * 6.28319, f = v * 1.5708, R = 1.2 + .14 * Math.sin(f * 2); return [Math.sin(a) * Math.cos(f) * .084 * R, hy - .01 + Math.sin(f) * .088, Math.cos(a) * Math.cos(f) * .098 * R - .008]; }, hcCol || '#3a3228'); b.loft([[-.06, hy - .006, .085, .022, .006], [0, hy - .006, .125, .024, .006], [.06, hy - .006, .085, .022, .006]], hcCol || '#3a3228', 8, { right: [0, 0, 1] }); }
  const brim = [[-.135, .004], [-.132, .055], [-.115, .088], [-.07, .108], [0, .113], [.05, .118], [.09, .133], [.125, .154]];
  if (H === 'bonnet') { const c = hcCol || '#5a2430'; // a crown at the back and a brim that frames the face, straight down past the ears and open under the chin
    b.grid(38, brim.length - 1, (u, v) => { const a = (u - .5) * 4.9, [z, r] = brim[Math.round(v * (brim.length - 1))], k = Math.min(Math.abs(a), 1.571), low = Math.max(0, Math.abs(a) - 1.1); return [Math.sign(a) * Math.sin(k) * r * .95, y0 + .02 + (Math.cos(k) - Math.max(0, Math.abs(a) - 1.571)) * r * 1.06, z - low * .06 * Math.max(0, v - .3)]; }, (u, v) => v > .95 ? rgb(c, 1.6) : rgb(c, .85 + .25 * Math.sin(u * 60) ** 2), { open: true }); }
  if (H === 'mob') b.grid(24, 8, (u, v) => { const a = u * 6.28319, f = v * 1.5708, fr = v < .15 ? 1.25 + .06 * Math.sin(a * 14) : 1.17; return [Math.sin(a) * Math.cos(f) * .084 * fr, y0 + .035 + Math.sin(f) * .115 - (v < .1 ? .02 : 0), Math.cos(a) * Math.cos(f) * .1 * fr - .014]; }, '#e9e4d8');
  if (H === 'hood') b.loft([[0, y0 - .13, -.05, .11, .1], [0, y0 - .04, -.03, .112, .118], [0, y0 + .06, -.02, .108, .118], [0, y0 + .13, -.03, .06, .07], [0, y0 + .15, -.035, .001]], hcCol, 20, { arc: [.62, 5.66] });
  if (H === 'night') { b.grid(18, 6, (u, v) => { const a = u * 6.28319, f = v * 1.4; return [Math.sin(a) * Math.cos(f) * .092, hy - .02 + Math.sin(f) * .1, Math.cos(a) * Math.cos(f) * .108 - .008]; }, hcCol); b.lathe(0, -.008, [[.094, hy - .03], [.102, hy - .01], [.096, hy + .008]], rgb(hcCol, 1.5), 16, { sz: 1.15 }); }
  { const h = D.hat, wrap = s.hat === 'bonnet' || s.hat === 'hood' || s.hat === 'mob', sx = Math.max(h.w / .072, wrap ? h.ear / .097 : 0), sz = h.d / .088, top = R[2][1] + .172; const put = (x, y, z) => [x * sx, y - 1.72 + top + .004, z * sz + h.z + R[2][2]]; fit(0, put); if (H) { const out = shell(D); fit(0, (x, y, z) => { const o = out(x, y - R[2][1], z - R[2][2]); return [o[0], o[1] + R[2][1], o[2] + R[2][2]]; }); }
    if (H === 'bonnet') { const c = hcCol || '#5a2430', J = jaw(D), at = (x, y, z) => [x, y + R[2][1], z + R[2][2]], arc = [];
      for (let k = -8; k <= 8; k++) { const t = Math.abs(k) / 8, y = mix(J.y - .012, .012, t ** 1.7), z = mix(J.z - .02, .012, t); arc.push([...at(Math.sign(k) * Math.max(J.wide(y, z) + .007, Math.sin(t * 1.571) * .05), y, z), .010, .0025]); }
      b.loft(arc, rgb(c, 1.7), 6, { right: [0, 0, 1] }); for (const q of [-1, 1]) { b.sph(...at(q * .026, J.y - .022, J.z - .004), .026, .014, .011, rgb(c, 1.7), 12, 8); b.box(...at(q * .014, J.y - .1, J.z - .002), .014, .076, .005, rgb(c, 1.6), ''); }
      for (const [a, z, e, C] of [[.72, .0, .027, s.trim || '#e8d8c0'], [1.12, .02, .021, '#8a1a24']]) { const r = .121; b.sph(...put(Math.sin(a) * (r * .95 + e), y0 + .02 + Math.cos(a) * (r * 1.06 + e), z), e, e, e, C, 16, 10); } } }
  if (s.f && !s.child && !s.bald && !(H === 'bonnet' || H === 'hood' || H === 'mob')) { b.sph(0, R[2][1] + .085, R[2][2] + D.hat.z - D.hat.d - .012, .046, .042, .034, (u, v) => rgb(s.hair, .7 + .4 * Math.sin(u * 60) ** 2), 14, 9); }
  const soft = [], top = mark(), head = top, wears = [[0, top, H === 'top' || H === 'cap' ? LAYER.felt : LAYER.linen]];
  if (s.scarf) { b.bone = 1; const c = (u, v) => rgb(s.scarf, .72 + .36 * Math.sin(v * 50) ** 2); b.loft([[0, 1.415, -.004, .116, .1], [0, 1.45, 0, .124, .114], [0, 1.49, .002, .118, .11], [0, 1.522, .004, .098, .094]], c, 20, { wave: a => .045 * Math.sin(a * 7) }); const k = mark(); b.loft([[.04, 1.46, .1, .036, .014], [.055, 1.36, .137, .038, .012], [.058, 1.2, .157, .04, .01], [.058, 1.12, .16, .042, .008]], c, 8); fit(k, (x, y, z) => [x, y, z * bulge(D, y)]); fit(top, (x, y, z) => [x, y, z + .034]); soft.push([k, mark(), y => clamp((1.36 - y) / .24, 0, 1) ** 1.4 * .7]); wears.push([top, mark(), LAYER.knit]); }
  if (s.f && s.shawl) { // the shawl's top edge, turned over into a soft roll, open under the chin
    const from = mark(); b.bone = 1; b.grid(26, 8, (u, v) => { const a = .62 + u * 5.04, t = v * 6.28319, thin = Math.min(1, Math.min(u, 1 - u) * 9 + .25), out = .094 + Math.cos(t) * .03 * thin; return [Math.sin(a) * out, 1.474 + Math.sin(t) * .02 * thin - Math.cos(t) * .013 + .004 * Math.sin(a * 9), Math.cos(a) * out * .98 - .006]; }, rgb(s.shawl, 1.05), { open: true }); wears.push([from, mark(), LAYER.knit]);
  }
  if (s.muff) { b.bone = 1; b.loft([[-.13, 1.08, .22, .05], [-.11, 1.08, .22, .085], [0, 1.08, .235, .095], [.11, 1.08, .22, .085], [.13, 1.08, .22, .05]], (u, v) => rgb('#6b5444', .7 + .5 * Math.abs(Math.sin(u * 91 + v * 70))), 14, { right: [0, 0, 1], wave: (a, v) => .05 * Math.sin(a * 13 + v * 40) }); }
  if (s.held === 'book') { b.bone = 1; const leaf = (w, h, out) => (u, v) => { const a = (u - .5) * 2, o = out(Math.abs(a)); return [a * w, 1.155 + v * h * .62 + o * .78, .285 + v * h * .78 - o * .62]; }; b.grid(12, 1, leaf(.155, .23, a => a * .02), '#5a1a1a', { open: true }); b.grid(16, 1, leaf(.146, .222, a => .006 + a * .02 + .02 * Math.sin(Math.min(1, a * 1.15) * Math.PI)), (u, v) => rgb('#efe6cf', Math.abs(u - .5) < .03 ? .45 : 1), { open: true }); } // a carol book held open at the chest
  { const a = wears.at(-1)[1]; if (s.held === 'book') wears.push([a, mark(), LAYER.leather]); }
  const hand = mark(), W = R[12], V = R[11];
  const p = s.prop, hx = -.222; b.bone = 6; // things in the right hand
  if (p === 'cane') { b.cyl(hx, .03, .05, .011, .011, .8, '#2a1a10', 6); b.sph(hx, .84, .05, .022, .022, .022, '#d8b050', 7, 5); }
  if (p === 'basket' || p === 'goods') { b.lathe(hx, .06, [[.1, .5], [.14, .62], [.15, .64], [.13, .63], [0, .6]], (u, v) => rgb('#8a5f32', .7 + .5 * Math.abs(Math.sin(u * 60 + v * 30))), 16, { sz: .75 }); b.loft([[hx - .13, .63, .06, .009], [hx - .08, .77, .06, .009], [hx, .81, .06, .009], [hx + .08, .77, .06, .009], [hx + .13, .63, .06, .009]], '#7a5228', 5, { right: [0, 0, 1] }); for (let k = 0; k < 7; k++) b.sph(hx + (r() - .5) * .17, .65, .06 + (r() - .5) * .1, .035, .035, .035, pick(r, p === 'goods' ? ['#1f4a26', '#2b5a2c', '#c01a1a'] : ['#e07a14', '#e8e0d0', '#a8241c', '#b8752e']), 7, 5); }
  if (p === 'cup') { b.lathe(hx, .07, [[.03, .77], [.036, .86], [.031, .86], [.026, .78], [0, .78]], '#a9adb4', 12); }
  if (p === 'pole') { b.bar([hx, .3, .05], [hx, 2.55, .05], .013, '#5a3a20', 6); b.sph(hx, 2.57, .05, .022, .05, .022, '#c79a45', 7, 5); b.sph(hx, 2.64, .05, .018, .04, .018, [6, 3.4, 1.1], 6, 5); }
  if (p === 'lantern') { b.loft([[hx, .8, .04, .003], [hx, .74, .04, .003]], '#222', 4); b.box(hx, .56, .04, .1, .15, .1, [3.4, 2, .8], ''); b.box(hx, .54, .04, .13, .025, .13, '#1a1a1e', ''); b.box(hx, .71, .04, .13, .05, .13, '#1a1a1e', '', .04); }
  if (p === 'paper') { b.cyl(hx, .62, .07, .023, .021, .4, '#ddd5c0', 12); b.cyl(hx, .9, .07, .0245, .0245, .012, '#8c2a24', 12); } // rolled and tied
  if (p === 'whip') b.bar([hx, .8, .03], [hx, 1.0, 1.1], .008, '#1a1210', 5);
  if (p === 'brush') { b.bar([hx, .4, .05], [hx, 1.75, .05], .012, '#5a3a20', 5); b.sph(hx, 1.78, .05, .14, .04, .14, '#141214', 12, 5, {}); }
  // into the palm, where the fingers close. Baskets, cups and papers turn to lie along the grip.
  if (p === 'basket' || p === 'goods') fit(hand, (x, y, z) => [hx + z - .06, y, .06 - x + hx]);
  if (p === 'cup' || p === 'paper') fit(hand, (x, y, z) => [x + .012, .815 - z + .07, .05 + y - .815]);
  fit(hand, (x, y, z) => [x + .043, y, z - .025]);
  b.bone = 4; const h = s.held; // things under the left arm
  if (h === 'parcel') b.at(.225, .9, .09, () => { const c = pick(r, ['#a8844e', '#8c2a24', '#2c4a6a', '#a8844e']); b.box(0, 0, 0, .17, .2, .28, c, ''); b.box(0, 0, 0, .175, .204, .02, '#d8c8a0', ''); b.box(0, .09, 0, .175, .02, .285, '#d8c8a0', ''); });
  if (h === 'goose') { b.loft([[.23, .74, .1, .02], [.23, .84, .1, .07], [.23, .97, .08, .085], [.23, 1.06, .07, .03]], '#eee6d6', 10); b.loft([[.23, .76, .1, .02], [.24, .62, .12, .018], [.24, .57, .15, .025], [.24, .55, .2, .006]], '#eee6d6', 7); }
  if (h === 'horse') { b.sph(.24, .9, .1, .05, .06, .12, '#b87a3a', 9, 6); b.loft([[.24, .94, .18, .03], [.24, 1.04, .24, .025], [.24, 1.02, .31, .015]], '#b87a3a', 7); for (const z of [.02, .18]) for (const x of [.215, .265]) b.bar([x, .76, z], [x, .88, z], .011, '#b87a3a', 5); }
  for (let i = hand; i < mark(); i++) { const o = b.p[i * 3] < 0 ? W : V, d = b.p[i * 3] < 0 ? -.222 : .222; b.p[i * 3] += o[0] - d; b.p[i * 3 + 1] += o[1] - .905; b.p[i * 3 + 2] += o[2] + .012 - .02; }
  const n = mark(), m = new Int8Array(n * 4), c = new Uint8Array(n * 4), u = new Float32Array(n * 2), w = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let e = 0; e < 3; e++) m[i * 4 + e] = b.n[i * 3 + e] * 127; enc(c, i * 4, b.c[i * 3], b.c[i * 3 + 1], b.c[i * 3 + 2]); const g = soft.find(([a, z]) => i >= a && i < z); u[i * 2] = g ? g[2](b.p[i * 3 + 1]) : 0; u[i * 2 + 1] = pack(i < hand ? .82 : .6, wears.reduce((q, [a, z, l]) => i >= a && i < z ? l : q, LAYER.felt)); w[i * 4] = Math.round(b.sw[i * 4] * 255); w[i * 4 + 1] = 255 - w[i * 4]; }
  return { n, head, p: new Float32Array(b.p), m, c, u, b: new Uint8Array(b.si), w, i: b.i };
}
/** Hair pressed flat where a hat sits on it. x, y, z are measured from the head joint. */
const pressed = (hat, y, z) => hat === 'top' ? y > .108 : hat === 'cap' || hat === 'night' ? y > .1 : hat === 'mob' ? y > .085 || z < .02 && y > .03 : hat === 'bonnet' ? y > .12 || (z < .085 && y > -.03) : hat === 'hood' ? z < .1 || y > .1 : false;
/** Where whiskers and hair sit on point i of the head: [how far they stand out, how much they cover]. */
function fuzz(D, i) { const H = kit.head, b = Math.max(H.chin[i] / 255 * D.beard, H.tash[i] / 255 * (D.beard ? .014 : 0), H.side[i] / 255 * Math.max(D.whisk, D.beard ? .012 : 0)); return b; }
function simpleHead(D, lod) {
  const H = kit.head, src = lod > 1 ? H.l2 : H.l1, ids = new Map(), i = []; for (let t = 0; t < src.length; t += 3) if (!H.kind[src[t]]) for (const v of src.slice(t, t + 3)) { if (!ids.has(v)) ids.set(v, ids.size); i.push(ids.get(v)); } // these mouths never open, and the teeth would poke through the simpler lips
  const n0 = ids.size, eyes = lod > 1 ? 0 : 2, U0 = 9, V0 = 5, en = (U0 + 1) * (V0 + 1), n = n0 + eyes * en, p = new Float32Array(n * 3), N = new Float32Array(n * 3), m = new Int8Array(n * 4), c = new Uint8Array(n * 4), u = new Float32Array(n * 2), b = new Uint8Array(n * 4), w = new Uint8Array(n * 4), P = D.F.p, off = D.style && H.hair[D.style].off, R = D.rest[2], hair = rgb(D.s.hair), rel = D.S.c;
  let k = 0; for (const v of ids.keys()) { p[k * 3] = P[v * 3]; p[k * 3 + 1] = P[v * 3 + 1]; p[k * 3 + 2] = P[v * 3 + 2]; k++; }
  const normal = () => { N.fill(0); for (let t = 0; t < i.length; t += 3) { const [a, q, z] = [i[t] * 3, i[t + 1] * 3, i[t + 2] * 3], x1 = p[q] - p[a], y1 = p[q + 1] - p[a + 1], z1 = p[q + 2] - p[a + 2], x2 = p[z] - p[a], y2 = p[z + 1] - p[a + 1], z2 = p[z + 2] - p[a + 2], nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; for (const e of [a, q, z]) { N[e] += nx; N[e + 1] += ny; N[e + 2] += nz; } } for (let e = 0; e < n; e++) { const l = Math.hypot(N[e * 3], N[e * 3 + 1], N[e * 3 + 2]) || 1; N[e * 3] /= l; N[e * 3 + 1] /= l; N[e * 3 + 2] /= l; } };
  normal(); k = 0; for (const v of ids.keys()) {
    const y = P[v * 3 + 1], z = P[v * 3 + 2], flat = pressed(D.s.hat, y, z), h = off ? off[v] / 5000 : 0, f = fuzz(D, v), o = Math.max(flat ? Math.min(h, .002) : h, f * .8), ao = H.ao[v] / 255 * .75 + .25; for (let e = 0; e < 3; e++) p[k * 3 + e] += N[k * 3 + e] * o + R[e]; if (f) p[k * 3 + 1] -= f * .4;
    const cover = h > 0 || f > .004, C = cover ? hair : D.flesh, q = a => cover ? .85 + .3 * ((v * 37 % 11) / 11) : (rel[v * 3 + a] / 255) ** 2 * 2; let dim = 1; if (lod > 1) for (const e of D.F.eye) if (Math.hypot(P[v * 3] - e[0], y - e[1]) < .02 && z > .06) dim = .35; enc(c, k * 4, ...[0, 1, 2].map(e => C[e] * q(e) * ao * dim)); u[k * 2 + 1] = cover ? .7 : .55; const t = H.neck[v]; b[k * 4] = 2; b[k * 4 + 1] = 1; w[k * 4] = 255 - t; w[k * 4 + 1] = t; k++;
  }
  normal(); for (let e = 0; e < n0; e++) if (u[e * 2 + 1] < .6) { // rounder shading, or a lower lip catches the moon like a ledge
    const x = p[e * 3] - R[0], y = (p[e * 3 + 1] - R[1] - .05) * .5, z = p[e * 3 + 2] - R[2] - .01, l = Math.hypot(x, y, z) || 1; N[e * 3] = mix(N[e * 3], x / l, .4); N[e * 3 + 1] = mix(Math.min(N[e * 3 + 1], .25), y / l, .6); N[e * 3 + 2] = mix(N[e * 3 + 2], z / l, .4); const q = Math.hypot(N[e * 3], N[e * 3 + 1], N[e * 3 + 2]) || 1; for (let a = 0; a < 3; a++) N[e * 3 + a] /= q;
  }
  const iris = rgb(D.iris); for (let e = 0; e < eyes; e++) { const [x, y, z, r] = D.F.eye[e], k0 = k; for (let j = 0; j <= V0; j++) for (let a = 0; a <= U0; a++) { const t = j / V0 * 1.5, h = a / U0 * 6.283, nx = Math.sin(t) * Math.sin(h), ny = Math.sin(t) * Math.cos(h), nz = Math.cos(t), C = j < 1 ? [.01, .01, .01] : j < 2 ? iris : [.24, .21, .19]; p[k * 3] = x + nx * r + R[0]; p[k * 3 + 1] = y + ny * r + R[1]; p[k * 3 + 2] = z + nz * r + R[2]; N[k * 3] = nx; N[k * 3 + 1] = ny; N[k * 3 + 2] = nz; enc(c, k * 4, ...C); u[k * 2 + 1] = .2; b[k * 4] = 2; w[k * 4] = 255; k++; } for (let j = 0; j < V0; j++) for (let a = 0; a < U0; a++) { const q = k0 + j * (U0 + 1) + a, s = q + U0 + 1; i.push(q, s, s + 1, q, s + 1, q + 1); } }
  for (let e = 0; e < n; e++) for (let a = 0; a < 3; a++) m[e * 4 + a] = N[e * 3 + a] * 127; return { n, p, m, c, u, b, w, i };
}

/* ---------- Faces close up ---------- */
// Expressions travel as ordinary point data, side by side in one buffer. three.js's own morph targets make a new shader for every face, which stuttered as people came near.
const morphing = (g, list) => { const n = list[0].length / 3, S = list.length * 3, d = new Float32Array(n * S); list.forEach((a, j) => { for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) d[i * S + j * 3 + e] = a[i * 3 + e]; }); const b = new THREE.InterleavedBuffer(d, S); list.forEach((_, j) => g.setAttribute('ex' + j, new THREE.InterleavedBufferAttribute(b, 3, j * 3))); };
function face(D) {
  const H = kit.head, n = H.v.length, p = new Float32Array(n * 3), u = new Float32Array(n * 2), c = new Uint8Array(n * 4), g = new THREE.BufferGeometry(), at = i => H.v[i] * 3, mean = D.S.mean;
  // teeth and gums take the skin picture at one spot on the cheek, or its blank corners turn them blue
  let cheek = 0, best = 9; for (let i = 0; i < n; i++) { const v = H.v[i] * 3, d = H.kind[H.v[i]] ? 9 : Math.hypot(D.F.p[v] - .04, D.F.p[v + 1] - .01, D.F.p[v + 2] - .08); if (d < best) { best = d; cheek = i; } }
  for (let i = 0; i < n; i++) { const v = H.v[i], k = H.kind[v]; for (let e = 0; e < 3; e++) p[i * 3 + e] = D.F.p[v * 3 + e]; const q = k ? cheek : i; u[i * 2] = H.uv[q * 2] / 65535; u[i * 2 + 1] = H.uv[q * 2 + 1] / 65535 + (k ? 1 : 0); const a = H.ao[v] / 255 * .7 + .3, C = k === 1 ? [.2, .165, .11] : k ? [.13, .035, .03] : null; enc(c, i * 4, ...[0, 1, 2].map(e => C ? C[e] / mean[e] / D.tint[e] * a * .8 : a)); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); g.setIndex(new THREE.BufferAttribute(H.t, 1));
  const whole = shared(D); const N = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) N[i * 3 + e] = whole[at(i) + e]; g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  morphing(g, MORPHS.map(m => { const d = new Float32Array(n * 3), M = H.morphs[m]; for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) d[i * 3 + e] = M[at(i) + e]; return d; })); return g;
}
/** Normals over the whole head, ignoring the cuts in its picture. */
function shared(D) {
  const H = kit.head, P = D.F.p, N = new Float32Array(H.n * 3); for (let t = 0; t < H.t.length; t += 3) { const [a, q, z] = [H.v[H.t[t]] * 3, H.v[H.t[t + 1]] * 3, H.v[H.t[t + 2]] * 3], x1 = P[q] - P[a], y1 = P[q + 1] - P[a + 1], z1 = P[q + 2] - P[a + 2], x2 = P[z] - P[a], y2 = P[z + 1] - P[a + 1], z2 = P[z + 2] - P[a + 2], nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; for (const e of [a, q, z]) { N[e] += nx; N[e + 1] += ny; N[e + 2] += nz; } }
  for (let e = 0; e < H.n; e++) { const l = Math.hypot(N[e * 3], N[e * 3 + 1], N[e * 3 + 2]) || 1; for (let a = 0; a < 3; a++) N[e * 3 + a] /= l; } return N;
}
/** Hair, brows and lashes ride on the face, so they follow every expression. */
function locks(D, fine) {
  const H = kit.head, P = D.F.p, list = fine ? [[H.brows[D.brow], rgb(D.s.hair, D.s.old ? .9 : .6), 0], [H.lash, [.02, .015, .012], 0]] : [[H.hair[D.style], rgb(D.s.hair), 1]], n = list.reduce((q, [g]) => q + g.n, 0), p = new Float32Array(n * 3), m = new Int8Array(n * 4), u = new Float32Array(n * 2), c = new Uint8Array(n * 4), sway = new Float32Array(n), M = MORPHS.map(() => new Float32Array(n * 3)), i = []; let o = 0;
  for (const [g, C, hair] of list) {
    for (let k = 0; k < g.n; k++) {
      const v = o + k; let x = 0, y = 0, z = 0; const s = g.K[k * 3] + g.K[k * 3 + 1] + g.K[k * 3 + 2]; for (let e = 0; e < 3; e++) { const a = g.I[k * 3 + e] * 3, w = g.K[k * 3 + e] / s; x += P[a] * w; y += P[a + 1] * w; z += P[a + 2] * w; if (!hair || y > -.02) MORPHS.forEach((q, j) => { const d = H.morphs[q]; M[j][v * 3] += d[a] * w; M[j][v * 3 + 1] += d[a + 1] * w; M[j][v * 3 + 2] += d[a + 2] * w; }); }
      let X = g.o[k * 3], Y = g.o[k * 3 + 1], Z = g.o[k * 3 + 2]; const l = Math.hypot(X, Y, Z), flat = hair && pressed(D.s.hat, y + Y, z + Z); if (flat && l > .005) { const q = .005 / l; X *= q; Y *= q; Z *= q; }
      p[v * 3] = x + X; p[v * 3 + 1] = y + Y; p[v * 3 + 2] = z + Z; for (let e = 0; e < 3; e++) m[v * 4 + e] = g.m[k * 3 + e]; u[v * 2] = g.uv[k * 2] / 65535; u[v * 2 + 1] = g.uv[k * 2 + 1] / 65535; sway[v] = hair && !flat ? clamp(l * 5 - .02, 0, .22) + clamp(-(y + Y) - .02, 0, .3) * 1.5 : 0; const a = hair ? clamp(.45 + l * 22, .45, 1.1) : 1; enc(c, v * 4, C[0] * a, C[1] * a, C[2] * a);
    }
    for (const t of g.t) i.push(t + o); o += g.n;
  }
  const g = new THREE.BufferGeometry(), A = (a, s, z) => new THREE.BufferAttribute(a, s, z); g.setAttribute('position', A(p, 3)); g.setAttribute('normal', A(m, 4, true)); g.setAttribute('uv', A(u, 2)); g.setAttribute('color', A(c, 4, true)); g.setAttribute('sway', A(sway, 1)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(i), 1)); morphing(g, M); return g;
}
/** Whiskers grow as thin shells over the skin, thinning towards the tips. */
function whiskers(D) {
  const H = kit.head, P = D.F.p, N = shared(D), long = D.beard > .03, K = Math.round((long ? 20 : 9) * (low ? .55 : 1)), tri = [], ids = new Map(); for (let t = 0; t < H.t.length; t += 3) { const f = [0, 1, 2].map(e => H.v[H.t[t + e]]); if (f.some(v => fuzz(D, v) > .003)) for (const v of f) { if (!ids.has(v)) ids.set(v, ids.size); tri.push(ids.get(v)); } } if (!tri.length) return null;
  const n = ids.size, V = [...ids.keys()], p = new Float32Array(n * K * 3), m = new Float32Array(n * K * 3), root = new Float32Array(n * K * 4), c = new Uint8Array(n * K * 4), u = new Float32Array(n * K * 2), M = MORPHS.map(() => new Float32Array(n * K * 3)), i = [], C = rgb(D.s.hair);
  for (let k = 0; k < K; k++) { const h = (k + .4) / K; V.forEach((v, j) => { const o = k * n + j, f = fuzz(D, v), full = clamp(f / Math.max(.004, Math.min(D.beard || D.whisk, .02)), 0, 1), out = f * h * (long ? .55 : 1), drop = f * h * h * (long ? 1.15 : .35); p[o * 3] = P[v * 3] * (1 - (long ? drop * 3.5 : 0)) + N[v * 3] * out; p[o * 3 + 1] = P[v * 3 + 1] + N[v * 3 + 1] * out - drop; p[o * 3 + 2] = P[v * 3 + 2] + N[v * 3 + 2] * out + (long ? drop * .1 : 0); for (let e = 0; e < 3; e++) { m[o * 3 + e] = N[v * 3 + e]; root[o * 4 + e] = P[v * 3 + e] + 1; MORPHS.forEach((q, a) => { M[a][o * 3 + e] = H.morphs[q][v * 3 + e]; }); } root[o * 4 + 3] = 1 - full * (1 - h * .8) * .95; const s = .45 + .65 * h; enc(c, o * 4, C[0] * s, C[1] * s, C[2] * s); u[o * 2] = h * h * f * 7; }); for (const t of tri) i.push(t + k * n); }
  const g = new THREE.BufferGeometry(), A = (a, s, z) => new THREE.BufferAttribute(a, s, z); g.setAttribute('position', A(p, 3)); g.setAttribute('normal', A(m, 3)); g.setAttribute('root', A(root, 4)); g.setAttribute('color', A(c, 4, true)); g.setAttribute('uv', A(u, 2)); g.setIndex(n * K > 65535 ? i : new THREE.BufferAttribute(new Uint16Array(i), 1)); morphing(g, M); return g;
}
let ball;

/* ---------- Bodies in motion ---------- */
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), A3 = new THREE.Vector3(), SPHERE = new THREE.Sphere(new THREE.Vector3(0, .95, 0), 1.5);
/** Blends clip c at phase f (0..1) into out with weight k. */
function sample(c, f, out, k) { const m = moves[c]; f = (f - Math.floor(f)) * m.n; const a = Math.floor(f) % m.n, b = (a + 1) % m.n, t = f - Math.floor(f); for (let i = 0; i < 60; i += 4) { let d = 0; for (let e = 0; e < 4; e++) d += out[i + e] * m.q[a * 60 + i + e]; const s = (d < 0 ? -1 : 1) * k / 32767; for (let e = 0; e < 4; e++) out[i + e] += mix(m.q[a * 60 + i + e], m.q[b * 60 + i + e], t) * s; } return mix(m.y[a], m.y[b], t); }

const X = new THREE.Vector3(1, 0, 0);
export class Rig {
  ea = new THREE.Vector3(); eb = new THREE.Vector3();
  slot = -1; hang = new THREE.Vector4(1, 0, 1.36, 1); locks = new THREE.Vector4(.1, 0, 0, 0);
  out = 1; y = 0; sx = 0; bank = 0; ph = Math.random() * 9; w = Math.random(); a = new Float32Array(60); g = new Float32Array(60); on = new Uint8Array(15); sway = new THREE.Vector3(); swing = new THREE.Vector3(); vel = new THREE.Vector3(); was = null; level = -1; made = []; morph = MORPHS.map(() => 0); mood = 0; blinkT = Math.random() * 4; eye = [0, 0, 0, 0]; dart = 0;
  constructor(s, seed, scale, headScale = 1) {
    const D = this.D = design(s, seed); this.s = scale; this.tint = new THREE.Color(...D.tint); this.iris = new THREE.Color(...rgb(D.iris)); this.stoop = s.old ? .13 : 0; for (let i = 3; i < 60; i += 4) this.a[i] = 1;
    this.bones = D.rest.map((q, i) => { const o = new THREE.Bone(), p = PARENT[i] < 0 ? [0, 0, 0] : D.rest[PARENT[i]]; o.position.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); return o; }); this.bones.forEach((o, i) => PARENT[i] >= 0 && this.bones[PARENT[i]].add(o));
    this.o = new THREE.Group(); this.o.add(this.bones[0]); this.o.updateMatrixWorld(true); this.skel = new THREE.Skeleton(this.bones); this.o.scale.setScalar(scale); this.bones[2].scale.setScalar(headScale);
  }
  mesh(g, mat, parent = this.o) { const skin = g.attributes.skinIndex, o = skin ? new THREE.SkinnedMesh(g, mat) : new THREE.Mesh(g, mat); o.userData.rig = this; o.castShadow = this.shadow; g.boundingSphere = SPHERE; if (skin) { o.bind(this.skel, new THREE.Matrix4()); o.boundingSphere = SPHERE; } parent.add(o); return o; }
  build(lod) {
    const D = this.D, M = new Merge(), out = []; for (const n of D.wear) { const q = garment(D, n, lod); if (q) M.add(q); } M.add(extras(D, [1, .55, .32][lod] * (low ? .8 : 1))); if (lod) M.add(simpleHead(D, lod)); out.push(this.mesh(M.geometry(), lod ? mats.far : mats.cloth));
    if (!lod) {
      const h = this.bones[2], share = o => { o.frustumCulled = false; out.push(o); return o; }; share(this.mesh(face(D), mats.skin[D.F.skin], h)); share(this.mesh(locks(D, true), mats.fine, h)).castShadow = false; if (D.style) share(this.mesh(locks(D), mats.hair, h)).castShadow = false; const b = (D.beard || D.whisk) && whiskers(D); if (b) share(this.mesh(b, mats.beard, h)).castShadow = false;
      ball ??= new THREE.SphereGeometry(1, 20, 14).rotateX(Math.PI / 2); this.balls = D.F.eye.map(([x, y, z, r]) => { const o = new THREE.Mesh(ball, mats.eye); o.userData.rig = this; o.position.set(x, y, z); o.scale.setScalar(r); h.add(o); out.push(o); return o; });
    } this.made[lod] = out; return out;
  }
  /** Shows detail level 0 (faces), 1 or 2. */
  show(lod) { if (lod === this.level) return; if (!this.made[lod]) this.build(lod); this.made.forEach((l, i) => l?.forEach(o => { o.visible = i === lod; })); this.level = lod; }
  /** Frees the close-up model of somebody who has walked away. */
  drop() { if (!this.made[0] || this.level === 0) return; for (const o of this.made[0]) { o.parent.remove(o); if (o.geometry !== ball) o.geometry.dispose(); } this.made[0] = this.balls = null; }
  /** Poses the body. speed in m/s, state names a pose, t is time. */
  pose(state, speed, t, dt) {
    const g = this.g, on = this.on, S = Math.sin, T = t + this.ph, D = this.D, walking = speed > .08 && state !== 'skate'; g.fill(0); on.fill(0); this.gy = 0; let k = 11, own = 0, b = 0, shift = 0;
    // len: metres per pair of steps, matched to how far the feet really reach
    if (walking) { b = smooth(2.1, 3.8, speed); own = smooth(1.55, 1.95, speed); const skirt = D.s.f && !D.s.child, len = mix((1.32 + .4 * own) / (skirt ? 1.25 : 1.1), 3.3, b) * this.s; this.w += dt * speed / len; const c = D.s.f || D.s.old ? 'formal' : 'walk'; this.gy = sample(c, this.w, g, 1 - b) * (1 - b); if (b > .01) this.gy += sample('jog', this.w, g, b) * b * .5; k = 20 + 12 * own; } else this.gy = sample(state === 'talk' ? 'talk' : 'idle', T / (state === 'talk' ? 3.1 : 3.4), g, 1) * .35;
    const set = (i, q) => { g[i * 4] = q.x; g[i * 4 + 1] = q.y; g[i * 4 + 2] = q.z; g[i * 4 + 3] = q.w; }, s = (i, x, y = 0, z = 0) => { set(i, Q.setFromEuler(E.set(x, y, z))); if (i === 4) set(11, Q.identity()); if (i === 6) set(12, Q.identity()); if (i === 8) set(13, Q.identity()); if (i === 10) set(14, Q.identity()); on[i] = 1; }, e = (i, x) => s(i, x), lean = (i, x, y = 0, z = 0) => { Q2.setFromEuler(E.set(x, y, z)); Q.set(g[i * 4], g[i * 4 + 1], g[i * 4 + 2], g[i * 4 + 3]).normalize().premultiply(Q2); set(i, Q); };
    switch (state) {
      case 'talk': break;
      case 'point': s(5, -1.45 + S(T * 5) * .06, 0, -.05); e(6, -.1); s(2, -.12, S(T * 1.3) * .15); this.gy += Math.abs(S(T * 4)) * .05 * (S(T * .7) > 0); break;
      case 'tug': s(3, -2.0 + S(T * 6) * .1, 0, .4); e(4, -.2); s(2, -.35, .5); break;
      case 'beg': this.gy = -.8; s(1, .16 + S(T * .8) * .04); s(2, -.22, S(T * .5) * .25); s(7, -1.5, 0, .16); s(9, -1.5, 0, -.16); e(8, 1.2); e(10, 1.35); s(5, -.85 + S(T * 13) * .06 * (S(T * 1.1) > -.2), 0, -.05); e(6, -.75 + S(T * 13) * .1 * (S(T * 1.1) > -.2)); s(3, -.5, 0, -.12); e(4, -1.3); break;
      case 'carry': s(3, -.2, 0, .12); e(4, -1.25); break;
      case 'light': s(5, -2.35 + S(T * 2) * .05, 0, -.12); e(6, -.2); s(2, -.5); s(1, -.1); s(3, -.2, 0, .2); break;
      case 'pole': s(5, -.12, 0, -.06); e(6, -.75); break;
      case 'sing': s(3, -.55, -.35, .06); e(4, -1.15); s(5, -.55, .35, -.06); e(6, -1.15); s(2, -.08 + S(T * 1.7) * .09, S(T * .8) * .1); s(1, S(T * 1.7) * .03, S(T * .85) * .07); break;
      case 'muff': s(3, -.42, -.55, -.02); s(4, -1.12, -.35); s(5, -.42, .55, .02); s(6, -1.12, .35); break;
      case 'crank': s(5, -.75 + S(T * 6) * .22, 0, -.1 + Math.cos(T * 6) * .16); e(6, -.95 + Math.cos(T * 6) * .22); s(3, -.5, 0, .1); e(4, -.7); s(2, .1, S(T) * .2); break;
      case 'sell': s(5, -1.0 + S(T * 1.7) * .35, 0, -.2); e(6, -.7 + S(T * 2.1) * .2); s(3, -.55, 0, .1); e(4, -.9); break;
      case 'warm': s(3, -.75, -.1, .05); e(4, -.75 + S(T * 7) * .05); s(5, -.75, .1, -.05); e(6, -.75 - S(T * 7) * .05); break;
      case 'skate': { const a = S(T * 2.1); s(1, .3, a * .15); s(2, -.2); s(7, a > 0 ? .55 * a : -.15, 0, .1 + .2 * Math.max(0, a)); s(9, a < 0 ? -.55 * a : -.15, 0, -.1 - .2 * Math.max(0, -a)); e(8, .35); e(10, .35); s(3, .5 * a, 0, .6); s(5, -.5 * a, 0, -.6); this.gy = -.03; break; }
      case 'throw': { const a = (T * .9) % 2; if (a < .8) { s(5, -2.8 + smooth(.5, .7, a) * 2.3, 0, -.3); e(6, -1.1 + smooth(.5, .7, a)); s(1, -.1 + smooth(.5, .7, a) * .4, -.3 + smooth(.5, .7, a) * .6); } else { s(1, .7); s(3, -1.1); s(5, -1.1); s(7, -.5); s(9, -.5); e(8, 1); e(10, 1); this.gy = -.16; } break; }
      case 'drive': this.gy = -.42; s(7, -1.42, 0, .12); s(9, -1.42, 0, -.12); e(8, 1.2); e(10, 1.2); s(3, -.72, -.25, .02); e(4, -.75); s(5, -.72, .25, -.02); e(6, -.75); s(1, .08 + S(T * 6) * .015); break;
      case 'shoulder': this.gy = -.4; s(7, -1.45, 0, .25); s(9, -1.45, 0, -.25); e(8, 1.4); e(10, 1.4); s(3, -.8); s(5, S(T * .5) > .3 ? -2.6 + S(T * 9) * .15 : -.8, 0, -.2); break;
      case 'hold': s(3, -2.45, 0, -.15); e(4, -1.1); s(5, -.4, 0, -.1); e(6, -.7); break;
      case 'police': s(3, .35, 0, .12); e(4, -.75); break;
    }
    if (!walking) for (const i of [7, 9, 8, 10, 13, 14]) if (!on[i]) { g[i * 4] *= .55; g[i * 4 + 1] *= .4; g[i * 4 + 2] *= .3; } if (D.s.f && !D.s.child) { const c = D.s.cloak ? .25 : .7; for (const [i, q] of [[3, 1], [5, -1]]) if (!on[i]) { g[i * 4] *= c; g[i * 4 + 1] *= c; g[i * 4 + 2] *= c; Q2.setFromEuler(E.set(0, 0, q * .17)); Q.set(g[i * 4], g[i * 4 + 1], g[i * 4 + 2], g[i * 4 + 3]).normalize().premultiply(Q2); set(i, Q); } if (walking) for (const i of [7, 9]) { g[i * 4] *= .72; g[i * 4 + 1] *= .72; g[i * 4 + 2] *= .72; } } if (!on[1]) lean(1, (walking ? -.13 : -.2) + this.stoop + clamp(speed - 2.4, 0, 2) * -.08); if (!on[2]) lean(2, .02 - this.stoop * .6, walking ? 0 : S(T * .27) * .12); if (!walking && !on[7] && this.gy > -.1) this.gy += .02;
    if (walking && !(D.s.f && !D.s.child)) for (const i of [7, 9]) for (let e = 0; e < 3; e++) g[i * 4 + e] *= 1 + .17 * (1 - b);
    if (walking) { g[2] *= .5; for (const i of [1, 2]) if (!on[i]) g[i * 4 + 2] *= .25; for (const i of [7, 9]) if (!on[i]) { g[i * 4 + 1] *= .5; g[i * 4 + 2] *= .35; } } // the recorded walk rolls from side to side and throws the feet wide: too much for somebody in a hurry on Christmas Eve
    if (own) { // above a stroll the clips hold the arms wide and the back rigid, so everything but the legs is worked out here
      const th = 6.28318 * (this.w - mix(.95, .87, b)), C = Math.cos(th), R = S(th), trail = Math.cos(th - .45), wide = D.s.f && !D.s.child ? .17 : 0; // C is 1 with the left leg and right arm forward, R is 1 with the weight on the left leg
      const to = (i, x, y, z) => { if (on[i]) return; const j = i * 4; Q.set(g[j], g[j + 1], g[j + 2], g[j + 3]).normalize(); Q2.setFromEuler(E.set(x, y, z)); set(i, Q.slerp(Q2, own)); };
      for (const [i, q] of [[3, 1], [5, -1]]) { to(i, mix(-.06, .16, b) + mix(.44, .66, b) * C * q, -q * mix(.06, .3 - .12 * C * q, b), q * (mix(.05, .09, b) + wide)); to(i + 1, -mix(.36 - .22 * trail * q, 1.42 - .26 * trail * q, b), 0, 0); }
      to(0, .1 * b, -mix(.09, .13, b) * C, .05 * R); to(1, mix(.09, .2, b) + this.stoop + .02 * Math.cos(2 * th), mix(.23, .34, b) * C, -.055 * R); to(2, mix(-.03, -.2, b), -mix(.13, .2, b) * C, .03 * R); shift = own * mix(.012, .009, b) * R;
      for (const i of [7, 9]) for (let e = 0; e < 3; e++) g[i * 4 + e] *= 1 + .1 * own * (1 - b);
    } if (this.bank && !on[1]) lean(1, 0, 0, -this.bank);
    if (this.look || this.lookP) s(2, clamp(this.lookP || 0, -.5, .5), clamp(this.look || 0, -1.05, 1.05));
    const q = 1 - Math.exp(-dt * k), a = this.a; for (let i = 0; i < 15; i++) { const j = i * 4; let d = 0, l = 0; for (let e = 0; e < 4; e++) { d += a[j + e] * g[j + e]; l += g[j + e] ** 2; } l = (d < 0 ? -1 : 1) / (Math.sqrt(l) || 1); let z = 0; for (let e = 0; e < 4; e++) { a[j + e] += (g[j + e] * l - a[j + e]) * q; z += a[j + e] ** 2; } z = 1 / Math.sqrt(z); this.bones[i].quaternion.set(a[j] *= z, a[j + 1] *= z, a[j + 2] *= z, a[j + 3] *= z); }
    this.y += (this.gy - this.y) * q; this.bones[0].position.y = D.rest[0][1] + this.y; this.sx += (shift - this.sx) * q; this.bones[0].position.x = D.rest[0][0] + this.sx;
  }
  /** Builds the nets this person's clothes and hair hang in. */
  nets() {
    const D = this.D, out = []; for (const layer of [1, 2]) { const name = D.wear.find(n => NETS[n] === layer), g = name && garment(D, name, 0); if (!g) continue; const top = TOP[name] || 1; let end = 9; for (let i = 0; i < g.n; i++) end = Math.min(end, g.p[i * 3 + 1]); if (layer === 1) { this.hang.x = top; this.hang.y = end; } else { this.hang.z = top; this.hang.w = end; } out.push(new Net(layer - 1, g, top, end, i => g.p[i * 3 + 1] < top + .04)); }
    if (D.style) { const g = locks(D), a = g.attributes.position.array, w = g.attributes.sway.array; let top = -9, end = 9; for (let i = 0; i < w.length; i++) if (w[i] > .03) { top = Math.max(top, a[i * 3 + 1]); end = Math.min(end, a[i * 3 + 1]); } if (top - end > .04) { this.locks.x = top; this.locks.y = end; out.push(new Net(2, { n: w.length, p: a }, top, end, i => w[i] > .03)); } g.dispose(); }
    return new Drape(out);
  }
  /** Holds each foot where it landed until it lifts again, so nobody skates. Call after placing the figure. */
  plant(dt, speed, on = true) {
    this.o.updateMatrixWorld(true); const B = this.bones, floor = this.o.position.y; this.feet ??= [7, 9].map(i => ({ i, down: false, at: new THREE.Vector3(), off: new THREE.Vector3() }));
    for (const f of this.feet) {
      const thigh = B[f.i], shin = B[f.i + 1], foot = B[f.i === 7 ? 13 : 14], H = thigh.getWorldPosition(new THREE.Vector3()), K = shin.getWorldPosition(new THREE.Vector3()), A = foot.getWorldPosition(new THREE.Vector3()), low = this.D.rest[f.i === 7 ? 13 : 14][1] * this.s, h = A.y - floor - low, was = f.down;
      f.down = on && speed > .08 && h < (was ? .055 : .03); if (f.down && !was) f.at.copy(A).add(f.off); if (f.down) f.off.set(f.at.x - A.x, 0, f.at.z - A.z).clampLength(0, .24); else f.off.multiplyScalar(Math.exp(-dt * 11));
      const T = A.clone().add(f.off); T.y = Math.max(T.y, floor + low); if (T.distanceToSquared(A) < 1e-6) continue;
      const a = H.distanceTo(K), b = K.distanceTo(A), d = Math.min(T.distanceTo(H), (a + b) * .9995), bend = q => Math.PI - Math.acos(clamp((a * a + b * b - q * q) / (2 * a * b), -1, 1)), qs = foot.getWorldQuaternion(new THREE.Quaternion()), P = thigh.parent.getWorldQuaternion(new THREE.Quaternion());
      shin.quaternion.multiply(Q.setFromAxisAngle(X, bend(d) - bend(A.distanceTo(H)))); thigh.updateMatrixWorld(true); foot.getWorldPosition(A).sub(H).normalize(); Q.setFromUnitVectors(A, T.sub(H).normalize()); thigh.quaternion.premultiply(P).premultiply(Q).premultiply(P.invert()); thigh.updateMatrixWorld(true); foot.quaternion.copy(shin.getWorldQuaternion(Q).invert().multiply(qs));
    }
  }
  /** Hair and cloth: a damped spring pulled by the wind and left behind by the body. Call after placing the figure. */
  blow(dt, ry) { if (!this.out) return;
    const p = this.o.position; this.was ??= p.clone(); const far = p.distanceToSquared(this.was) > 4, k = clamp(dt, .001, .05); if (far) this.was.copy(p); const vx = (p.x - this.was.x) / k, vz = (p.z - this.was.z) / k; this.was.copy(p); const G = U.gust.value, ax = clamp(G.x * .05 - vx * .055, -.42, .42), az = clamp(G.y * .05 - vz * .055, -.42, .42), w = this.swing, v = this.vel;
    v.x += ((ax - w.x) * 34 - v.x * 4.6) * k; v.z += ((az - w.z) * 34 - v.z * 4.6) * k; w.x += v.x * k; w.z += v.z * k; const c = Math.cos(ry), s = Math.sin(ry); this.sway.set(w.x * c - w.z * s, 0, w.x * s + w.z * c).multiplyScalar(1 / this.s); if (this.slot >= 0) this.drape.step(this, k);
  }
  /** Expressions, blinking and glances. at is a point to look at, voice is how open the mouth is (0..1). */
  live(dt, at, voice = 0, mood = 0) {
    const m = this.morph, ease = (i, v, r) => { m[i] += (v - m[i]) * Math.min(1, dt * r); }; this.blinkT -= dt; if (this.blinkT < -.16) this.blinkT = 1.6 + Math.random() * 4.2; m[3] = this.blinkT < 0 ? Math.sin(clamp(-this.blinkT / .16, 0, 1) * Math.PI) : 0;
    this.mood += (mood - this.mood) * Math.min(1, dt * 2); const wob = Math.sin(performance.now() * .013 + this.ph); ease(0, voice * .75, 22); ease(1, voice * (.35 + .35 * wob), 14); ease(2, Math.max(0, this.mood) * .55, 4); ease(5, Math.max(0, -this.mood) * .8, 4); ease(4, voice > .5 ? .35 : Math.max(0, this.mood) * .15, 6);
    this.ea.set(m[0], m[1], m[2]); this.eb.set(m[3], m[4], m[5]); if (!this.balls) return; this.dart -= dt; if (this.dart < 0) { this.dart = .5 + Math.random() * 2.2; this.eye[2] = (Math.random() - .5) * (at ? .07 : .5); this.eye[3] = (Math.random() - .5) * (at ? .05 : .16); }
    let yaw = this.eye[2], pitch = this.eye[3]; if (at) { this.bones[2].worldToLocal(A3.copy(at)); A3.y -= .04; if (A3.z > 0) { yaw += Math.atan2(A3.x, A3.z); pitch -= Math.atan2(A3.y, Math.hypot(A3.x, A3.z)); } } const e = this.eye; e[0] += (clamp(yaw, -.5, .5) - e[0]) * Math.min(1, dt * 26); e[1] += (clamp(pitch, -.3, .3) - e[1]) * Math.min(1, dt * 26); for (const b of this.balls) b.rotation.set(e[1], e[0], 0, 'YXZ');
  }
}
