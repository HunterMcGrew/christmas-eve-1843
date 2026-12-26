// Townsfolk, horses and carriages: modelling, animation and behaviour.
import * as THREE from 'three';
import { rng, pick, clamp, mix, smooth, rgb, Batch, lit, cards, lightAt, windAt, U } from './geo.js';
import { cameraPosition, max, smoothstep, step, uv, varying, vec3 } from 'three/tsl';
import { loadCast, Rig } from './cast.js';
import { Horse, loadHorse } from './horse.js';
import { lampLit, varnish, N, P, HALF, WALK, EDGE, blockAt, streetAt, SPECIAL } from './town.js';

/* ---------- Horses and carriages ---------- */
function coachGeo(col) {
  const b = new Batch(), hi = rgb(col, 1.9), blk = '#121216', gold = '#c79a45';
  const slab = (z0, z1, y0, y1, w0, w1, c) => { for (const s of [-1, 1]) { const q = s > 0 ? [[w0, y0, z1], [w0, y0, z0], [w1, y1, z0], [w1, y1, z1]] : [[-w0, y0, z0], [-w0, y0, z1], [-w1, y1, z1], [-w1, y1, z0]]; b.quad(...q, c); } };
  slab(-1.25, .55, .62, 1.12, .52, .74, col); slab(-1.25, .55, 1.12, 1.24, .745, .745, gold); const at = y => .74 - .04 * (y - 1.24) / .78, side = (z0, z1, y0, y1) => slab(z0, z1, y0, y1, at(y0), at(y1), col); side(-1.25, .55, 1.24, 1.32); side(-1.25, .55, 1.9, 2.02); for (const [z0, z1] of [[-1.25, -1.03], [-.53, -.13], [.37, .55]]) side(z0, z1, 1.32, 1.9); // curved cabin with open windows
  b.quad([-.52, .62, .55], [.52, .62, .55], [.74, 1.12, .55], [-.74, 1.12, .55], col); b.quad([-.74, 1.12, .55], [.74, 1.12, .55], [.7, 2.02, .55], [-.7, 2.02, .55], col); b.quad([.52, .62, -1.25], [-.52, .62, -1.25], [-.74, 1.12, -1.25], [.74, 1.12, -1.25], col); b.quad([.74, 1.12, -1.25], [-.74, 1.12, -1.25], [-.7, 2.02, -1.25], [.7, 2.02, -1.25], col);
  b.loft([[0, 2.0, -1.34, .72, .02], [0, 2.02, -1.3, .8, .06], [0, 2.06, -.35, .82, .13], [0, 2.02, .6, .8, .06], [0, 2.0, .64, .72, .02]], blk, 18); b.quad([-.52, .62, -1.25], [.52, .62, -1.25], [.52, .62, .55], [-.52, .62, .55], blk);
  for (const s of [-1, 1]) { for (const [z, w] of [[-.78, .5], [.12, .5]]) { const x = s * .735; for (const e of [-1, 1]) b.box(x - s * .03, 1.32, z + e * w / 2, .06, .58, .03, gold, ''); b.box(x, 1.28, z, .04, .05, w + .08, gold, ''); b.box(x - s * .02, 1.9, z, .04, .05, w + .08, gold, ''); } b.box(s * .75, .7, -.33, .03, 1.28, .03, gold, ''); b.sph(s * .78, 1.2, -.22, .03, .03, .05, gold, 6, 5); b.box(s * .62, .5, -.33, .3, .04, .5, blk, ''); }
  b.box(0, .5, .1, .7, .12, 2.7, blk, ''); b.box(0, 1.0, .98, 1.0, .1, .62, blk, ''); b.box(0, 1.1, .92, 1.0, .1, .5, '#5a1a1e', ''); b.box(0, 1.15, .66, 1.0, .42, .08, '#5a1a1e', ''); for (const s of [-1, 1]) b.bar([s * .42, .55, .75], [s * .46, 1.02, .85], .03, blk); b.quad([-.52, .62, 1.62], [.52, .62, 1.62], [.52, .52, 1.2], [-.52, .52, 1.2], blk); b.quad([-.52, .62, 1.62], [.52, .62, 1.62], [.52, 1.05, 1.74], [-.52, 1.05, 1.74], col); b.quad([.52, .62, 1.62], [-.52, .62, 1.62], [-.52, 1.05, 1.74], [.52, 1.05, 1.74], blk);
  for (const s of [-1, 1]) { const x = s * .93, z = .7; b.bar([s * .72, 1.5, .5], [x, 1.5, z], .018, gold); b.bar([s * .74, 1.3, .52], [x, 1.32, z], .014, gold); // brass lanterns either side of the driver
    b.lathe(x, z, [[.004, 1.1], [.028, 1.16], [.03, 1.24], [.11, 1.29], [.115, 1.32], [.09, 1.335]], gold, 10); b.box(x, 1.335, z, .15, .25, .15, [2.6, 1.45, .5], ''); for (const q of [-1, 1]) for (const e of [-1, 1]) b.bar([x + q * .078, 1.33, z + e * .078], [x + q * .078, 1.59, z + e * .078], .011, gold, 4); b.lathe(x, z, [[.13, 1.585], [.12, 1.61], [.06, 1.68], [.05, 1.7], [.05, 1.75], [.068, 1.76], [.03, 1.8], [0, 1.81]], gold, 10); b.loft([[s * .6, .62, -1.6, .012, .05], [s * .6, .5, -1.1, .02, .05], [s * .6, .55, -.6, .012, .05]], blk, 6); b.loft([[s * .82, 1.02, -1.5, .11, .014], [s * .82, 1.12, -1.05, .11, .014], [s * .82, 1.0, -.55, .11, .014]], blk, 8); }
  b.bar([-.72, .5, -1.05], [.72, .5, -1.05], .035, blk); b.bar([-.72, .4, 1.15], [.72, .4, 1.15], .035, blk); for (const [x, y, z, w, h, d, c] of [[-.25, 2.16, -.7, .6, .28, .45, '#5a3418'], [.36, 2.16, -.55, .42, .24, .5, '#3a4a2c'], [-.1, 2.16, -.05, .7, .2, .4, '#6b4a20']]) { b.box(x, y, z, w, h, d, c, ''); b.box(x - w * .28, y, z, .04, h + .006, d + .01, '#1c130e', ''); b.box(x + w * .28, y, z, .04, h + .006, d + .01, '#1c130e', ''); }
  b.wreath(0, 1.55, -1.28, .2, rng(4)); b.swag([-.7, 2.04, -1.33], [.7, 2.04, -1.33], .16, rng(5), .05); return b.geometry();
}
/** Inside the coach: buttoned seats facing each other, blinds, and a small lamp. */
function cabinGeo() {
  const b = new Batch(), red = '#7a2226', deep = '#5a1a1e', wood = '#5a3620', lamp = [0, 1.82, -.35], K = .66;
  b.quad([-K, .66, .52], [K, .66, .52], [K, .66, -1.22], [-K, .66, -1.22], wood); b.quad([-K, 1.98, -1.22], [K, 1.98, -1.22], [K, 1.98, .52], [-K, 1.98, .52], '#b09a78');
  b.quad([-K, .66, -1.22], [K, .66, -1.22], [K, 1.98, -1.22], [-K, 1.98, -1.22], red); b.quad([K, .66, .52], [-K, .66, .52], [-K, 1.98, .52], [K, 1.98, .52], red);
  for (const s of [-1, 1]) for (const [z0, z1, y0, y1] of [[-1.22, .52, .66, 1.32], [-1.22, .52, 1.9, 1.98], [-1.22, -1.03, 1.32, 1.9], [-.53, -.13, 1.32, 1.9], [.37, .52, 1.32, 1.9]]) { const x = s * .69, q = [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]]; b.quad(...(s < 0 ? q : [q[1], q[0], q[3], q[2]]), deep); }
  for (const [z, f] of [[-1.0, 1], [.3, -1]]) { b.box(0, .66, z, 1.32, .4, .42, deep, 'b', .03); b.box(0, 1.06, z - f * .17, 1.32, .72, .1, red, '', .03); for (let k = 0; k < 7; k++) for (const y of [1.25, 1.42, 1.59]) b.sph(-.54 + k * .18 + (y === 1.42 ? .09 : 0), y, z - f * .115, .016, .016, .012, '#d8a83c', 6, 4); }
  for (const s of [-1, 1]) for (const z of [-.78, .12]) for (let k = 0; k < 6; k++) b.box(s * .67, 1.76 + (k % 2) * .012, z - .21 + k * .084, .02, .15, .08, k % 2 ? '#a8783a' : '#8a5e2a', '');
  b.box(.3, 1.06, -.98, .3, .16, .22, '#b8925a', ''); b.box(.3, 1.06, -.98, .31, .165, .03, '#a8242c', '');
  lampLit(b, [lamp], .16, 1.5); b.bar([0, 1.9, -.35], [0, 1.98, -.35], .012, '#c79a45', 5); b.sph(...lamp, .045, .06, .045, [4.2, 2.7, 1.2], 9, 7); return b.geometry();
}
function wheelGeo(R) { const b = new Batch(), c = '#7a1c1a'; b.grid(30, 8, (u, v) => { const a = u * 6.283, q = v * 6.283, k = R - .035 + Math.cos(q) * .035; return [Math.sin(q) * -.03, Math.sin(a) * k, Math.cos(a) * k]; }, (u, v) => v < .2 || v > .8 ? '#2a2a2e' : c); for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283; b.bar([0, Math.sin(a) * .06, Math.cos(a) * .06], [0, Math.sin(a) * (R - .04), Math.cos(a) * (R - .04)], .017, c, 5); } b.loft([[-.1, 0, 0, .04], [-.07, 0, 0, .075], [.07, 0, 0, .075], [.1, 0, 0, .04], [.105, 0, 0, 0]], '#c79a45', 10, { right: [0, 0, 1] }); return b.geometry(); }

const GLOW = Object.assign(new THREE.SpriteNodeMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }), { colorNode: vec3(1, .6, .25).mul(max(uv().sub(.5).length().mul(2).oneMinus(), 0).pow(2.6).mul(.6)) });
export class Carriage {
  v = 0; steer = 0; ry = 0; x = 0; z = 0; bump = 0;
  constructor(A, k) {
    this.o = new THREE.Group(); this.body = new THREE.Group(); this.o.add(this.body); const c = new THREE.Mesh(A.coach[k % 3], A.hard); this.body.add(c, new THREE.Mesh(A.cabin, A.goods)); this.wheels = []; for (const q of [-1, 1]) { const g = new THREE.Sprite(GLOW); g.position.set(q * .93, 1.46, .72); g.scale.setScalar(1.05); this.body.add(g); }
    for (const [z, g, y] of [[-1.05, A.wheelB, .56], [1.15, A.wheelF, .44]]) for (const s of [-1, 1]) { const w = new THREE.Mesh(g, A.hard); w.position.set(s * .8, y, z); this.o.add(w); this.wheels.push([w, y]); }
    this.team = new THREE.Group(); this.team.position.set(0, 0, 1.3); this.o.add(this.team); this.horses = [-.52, .52].map((x, i) => { const h = new Horse(k + (i ? Math.floor(k / 2) : 0)); h.o.position.set(x, 0, 1.75); this.team.add(h.o); return h; });
    this.team.add(new THREE.Mesh(A.tack, A.hard)); this.o.traverse(q => { q.castShadow = A.shadows && q.isMesh; });
  }
  place() { this.o.position.set(this.x, 0, this.z); this.o.rotation.y = this.ry; }
  /** Moves by v and steer, rolling and bouncing. Returns hoof beats this frame. */
  step(dt, t) {
    this.ry += this.v * Math.tan(this.steer) / 3.6 * dt; this.x += Math.sin(this.ry) * this.v * dt; this.z += Math.cos(this.ry) * this.v * dt; this.place(); this.team.rotation.y += (this.steer * .75 - this.team.rotation.y) * Math.min(1, dt * 5);
    for (const [w, r] of this.wheels) w.rotation.x += this.v * dt / r; const k = Math.min(1, Math.abs(this.v) / 5); this.body.position.y = Math.sin(t * 11 + this.x) * .012 * k; this.body.rotation.set(Math.sin(t * 7) * .006 * k, 0, Math.sin(t * 5.3) * .012 * k - this.steer * this.v * .006); let n = 0; for (const h of this.horses) { h.ry = this.ry; n += h.step(this.v, t, dt); } return n;
  }
}

/* ---------- Casting ---------- */
const COAT = ['#20242e', '#2b2320', '#1f2f2a', '#3a2530', '#33302a', '#26304a', '#4a3524'], GOWN = ['#6b1a24', '#24483c', '#2c3c70', '#5c2a56', '#7a5426', '#3a5a6a', '#7c3a4a', '#46502a'];
export function wardrobe(kind, r) {
  const c = pick(r, COAT), g = pick(r, GOWN), g2 = pick(r, GOWN);
  switch (kind) {
    case 'gent': return { coat: c, vest: pick(r, ['#6a2a24', '#2c4a3c', '#7a6030', '#3a3e5a']), legs: pick(r, ['#4a4640', '#2a2a30', '#5a5046']), hat: 'top', cape: r() < .35, great: r() < .45, gloves: '#3a2a20', prop: r() < .5 ? 'cane' : r() < .4 ? 'basket' : 0, held: r() < .45 ? 'parcel' : 0, whiskers: r() < .6, beard: r() < .25 ? 1 : 0, scarf: r() < .3 ? pick(r, ['#7a1c22', '#c8b890', '#2c4a3c']) : 0 };
    case 'father': return { coat: pick(r, ['#3a3228', '#2e3430', '#45372a']), vest: '#5a4a34', legs: '#3a342e', hat: r() < .6 ? 'cap' : 'top', hatC: r() < .6 ? '#38302a' : undefined, scarf: pick(r, ['#8a2024', '#2c5a44', '#b08a3a', '#3a4a7a']), held: pick(r, ['parcel', 'goose', 'horse', 'parcel']), jacket: r() < .5, beard: r() < .35 ? 1 : 0, whiskers: r() < .4 };
    case 'elder': return { old: 1, coat: c, vest: '#4a4438', legs: '#3a3834', hat: 'top', great: 1, cape: 1, whiskers: 1, beard: r() < .5 ? 2 : 0, prop: 'cane', fat: 1.12 };
    case 'lady': return { f: 1, coat: g, skirt: r() < .5 ? g : g2, hat: 'bonnet', hatC: g2, shawl: r() < .75 ? pick(r, ['#7a2a30', '#e0d6c2', '#2c4238', '#38446e', '#8a6a3a']) : 0, cloak: r() < .3, muff: r() < .45, prop: r() < .4 ? 'basket' : 0, gloves: '#e0d6c4' };
    case 'mum': return { f: 1, coat: g, skirt: g2, hat: 'bonnet', hatC: g, shawl: pick(r, ['#7a2a30', '#c8bca4', '#2c4238', '#5a4a6a']), prop: 'basket' };
    case 'worker': return { f: 1, coat: '#4a5260', skirt: '#3c4452', apron: 1, hat: 'mob', shawl: pick(r, ['#6a5a48', '#5a2a2c']), prop: 'basket' };
    case 'boy': return { child: 1, coat: pick(r, ['#4a3828', '#2c3a50', '#3a4a34']), jacket: 1, legs: '#4a4238', vest: '#7a5a2a', hat: r() < .7 ? 'cap' : 'night', hatC: pick(r, ['#5a4a38', '#8a2024', '#2c4a5a']), scarf: pick(r, ['#a8242a', '#d0a040', '#2c6a50', '#3a5a9a']) };
    case 'girl': return { f: 1, child: 1, coat: pick(r, ['#8a2430', '#2c5a4a', '#3a4a8a', '#8a5a9a']), hat: r() < .5 ? 'bonnet' : 'hood', hatC: pick(r, ['#a02430', '#2c4a7a', '#e0d4bc']), shawl: r() < .5 ? '#d8ccb4' : 0, trim: '#e8dcc4' };
    case 'beggar': return { coat: '#4a4036', poor: 1, legs: '#38322a', vest: '#3a3228', hat: 'cap', hatC: '#3e362c', beard: 2, scarf: '#5a4c3a', prop: 'cup', skin: '#c99274', hair: pick(r, ['#6b6258', '#4a3c30', '#8a8278']) };
    case 'beggarw': return { f: 1, poor: 1, coat: '#4e463e', skirt: '#453c36', shawl: '#5c5044', hat: 'hood', hatC: '#4c4238', prop: 'cup', old: r() < .5 };
    case 'lamp': return { coat: '#26303a', jacket: 1, vest: '#6a4a24', legs: '#2c2a28', hat: 'cap', hatC: '#20262c', scarf: '#b0402a', prop: 'pole', whiskers: 1 };
    case 'peeler': return { coat: '#141c34', great: 1, legs: '#141c34', hat: 'top', tall: 1.1, whiskers: 1, prop: 'lantern', cape: 1, open: false, hatC: '#0e1220' };
    case 'scrooge': return { old: 1, face: 'scrooge', sleek: 1, coat: '#1a1a1c', vest: '#26262a', legs: '#1c1c20', hat: 'top', great: 1, prop: 'cane', skin: '#d8b49c', cravat: '#c8c4bc', whiskers: 1 };
    case 'bob': return { coat: '#3e3a34', vest: '#5a5240', legs: '#4a463e', scarf: '#e2d8c2', hat: 'top', hatC: '#26231f', whiskers: 1, hair: '#6e4420', jacket: 1 };
    case 'tim': return { child: 1, coat: '#5a4632', jacket: 1, legs: '#3e382e', scarf: '#8a2a2a', hat: 'cap', hatC: '#4a3c2c', hair: '#a8742e' };
    case 'carol': return r() < .5 ? { ...wardrobe('gent', r), prop: 0, held: 'book', cape: 0 } : { ...wardrobe('lady', r), prop: 0, muff: 0, cloak: 0, held: 'book' };
    case 'chestnut': return { coat: '#4a3524', vest: '#6a5a3a', legs: '#33302a', hat: 'cap', scarf: '#c08a2e', beard: 1, fat: 1.18, jacket: 1 };
    case 'stall': return { f: 1, coat: '#5a3a2c', skirt: '#3c3a30', apron: 1, hat: r() < .5 ? 'mob' : 'bonnet', hatC: '#4a3a2c', shawl: pick(r, ['#7a2c2c', '#3c5040', '#6a5a34']) };
    case 'news': return { child: 1, coat: '#4e4234', jacket: 1, legs: '#3a342c', hat: 'cap', hatC: '#5a4c3a', scarf: '#3c5a7a', prop: 'paper', held: 'parcel' };
    case 'holly': return { f: 1, child: 1, coat: '#4a4034', skirt: '#5a3a30', hat: 'hood', hatC: '#7a2226', shawl: '#7a2226', prop: 'goods' };
    case 'sweep': return { child: 1, coat: '#1e1c1c', jacket: 1, legs: '#1a1818', vest: '#2a2624', hat: 'top', hatC: '#1a1816', skin: '#6a5042', prop: 'brush', boots: '#0e0c0c' };
    case 'organ': return { coat: '#3a4a34', vest: '#a03a24', legs: '#4a4034', hat: 'cap', hatC: '#6a2a20', beard: 1, hair: '#1a1412', skin: '#c98f6c', scarf: '#d0a040' };
    case 'vicar': return { old: 1, coat: '#101014', vest: '#101014', legs: '#101014', great: 1, hat: 0, cravat: '#f4f0e6', whiskers: 1 };
    case 'skater': return r() < .5 ? wardrobe('lady', r) : { ...wardrobe('gent', r), prop: 0, held: 0, cape: 0, great: 0 };
    case 'player': return { coat: '#23344a', vest: '#8a2a2c', legs: '#4a463e', scarf: '#9c2028', hat: 'top', hair: '#4a2c16', skin: '#e8b796', gloves: '#3a2a20', whiskers: 1 };
    case 'coachman': return { coat: '#2a2320', great: 1, cape: 1, hat: 'top', scarf: '#7a5a2a', fat: 1.15, whiskers: 1, prop: 'whip', gloves: '#2a1c14' };
  }
}
export const SIZE = { boy: .7, girl: .68, tim: .56, news: .78, holly: .76, sweep: .74 }, POSE = { gent: 'idle', father: 'carry', beggar: 'beg', beggarw: 'beg', lamp: 'pole', carol: 'sing', stall: 'sell', chestnut: 'sell', organ: 'crank', skater: 'skate', peeler: 'police', news: 'sell' };

const V = new THREE.Vector3();
export class People {
  all = []; bubbles = []; walkers = []; coaches = []; parked = [];
  constructor(scene, town, low) {
    this.scene = scene; this.town = town; this.low = low; this.r = rng(77); 
    const own = k => ({ base }) => max(base.sub(1), 0).mul(k), side = THREE.DoubleSide;
    this.A = { soft: lit({ vertexColors: true, roughness: .88, side }, { snow: ({ gN, n2, W }) => smoothstep(.78, 1.05, gN.y.add(n2.sub(.5).mul(.3))).mul(.55).mul(step(1.2, W.y)), rim: 1, self: own(1) }), hard: lit({ vertexColors: true, roughness: .35, metalness: .1, side }, { snow: ({ gN, n2 }) => smoothstep(.8, 1, gN.y).mul(smoothstep(.35, .6, n2)).mul(.8), rim: .6, self: g => own(1.2)(g).add(varnish(1)) }), shadows: !low };
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, 'rgba(6,8,20,.62)'); q.addColorStop(1, 'rgba(6,8,20,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64);
    this.blobs = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 240); this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; scene.add(this.blobs);
    this.breath = cards(Array(192).fill(-99), { born: [Array(64).fill(-9), 1], dir: [Array(192).fill(0), 3], big: [Array(64).fill(1), 1] }, ({ at, born, dir, big }, r) => { const t = U.time.sub(born).div(2.3).clamp(0, 1).toVar(), p = at.add(dir.mul(t.oneMinus().mul(t).add(t).mul(.42)).mul(big)).add(vec3(0, t.mul(.1), 0)).toVar(), w = windAt(p); return { center: p.add(vec3(w.x, 0, w.y).mul(t.mul(t).mul(.35))), size: t.sqrt().mul(.36).add(.05).mul(big), color: lightAt(p.xz).mul(1.5).add(vec3(.42, .45, .55)), alpha: smoothstep(1, 0, r).mul(smoothstep(0, .08, t)).mul(t.oneMinus().pow(1.4)).mul(varying(smoothstep(.35, 1.6, p.sub(cameraPosition).length()))).mul(.5) }; }); this.puffs = 0; scene.add(this.breath);
  }
  add(role, o = {}) {
    const r = this.r, w = { ...wardrobe(o.look || role, r), ...o.wear }; if (w.muff) w.prop = 0; const n = { role, x: 0, z: 0, y: .14, ry: 0, v: 0, state: o.state || (w.muff ? 'muff' : POSE[role]) || 'idle', mode: 'stay', pitch: .96 + r() * .08, near: 99, f: w.f, sp: 1.05 + r() * .55, mood: { scrooge: -.9, beggar: -.35, beggarw: -.35, peeler: -.2 }[role] ?? .15 + r() * .5, ...o };
    n.rig = new Rig(w, Math.floor(r() * 1e9), (SIZE[role] || 1) * (.96 + r() * .08) * (w.f && !w.child ? .95 : 1), w.child ? 1.22 : 1.04); n.o = n.rig.o; n.rig.shadow = !this.low; n.home = [n.x, n.z, n.ry]; this.scene.add(n.o); this.all.push(n); return n;
  }
  async populate(progress) {
    await Promise.all([loadCast(this.low), loadHorse(this.low)]);
    const T = this.town, r = this.r, D = Math.PI, at = (s, d, off = 0) => ({ x: s.fx + Math.sin(s.ry) * d + Math.cos(s.ry) * off, z: s.fz + Math.cos(s.ry) * d - Math.sin(s.ry) * off, ry: s.ry + D });
    const by = (k, n) => { const c = T.places.square, a = T.shops.filter(s => s.type === k).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z)), out = []; for (const s of a) if (out.length < n && out.every(q => Math.hypot(q.x - s.x, q.z - s.z) > 14)) out.push(s); return out; }; // spread the scenes out
    const scene = (key, i, who) => { const g = { key, i, who, t: 3 + r() * 6, step: -1 }; who.forEach(w => w.group = g); this.bubbles.push(g); };
    by('toy', 6).forEach((s, k) => { const i = k % 3, kid = [['boy', 'father'], ['girl', 'mum'], ['boy', 'mum']][i]; const a = this.add(kid[0], { ...at(s, .95, -.35), state: 'point', gift: 'toy' }), b = this.add(kid[1], { ...at(s, 1.15, .45), look: kid[1], state: 'idle' }); if (k % 2) this.add(r() < .5 ? 'girl' : 'boy', { ...at(s, .9, -1.05), state: 'point' }); b.ry -= .5; scene('toy', i, [a, b]); });
    by('dress', 5).forEach((s, k) => { const a = this.add('girl', { ...at(s, .95, -.3), state: 'point', gift: 'dress' }), b = this.add('mum', { ...at(s, 1.1, .5), state: 'idle' }); b.ry -= .5; scene('dress', k % 2, [a, b]); });
    by('poult', 2).forEach(s => scene('turkey', 0, [this.add('lady', { ...at(s, 1.1, -.4), state: 'idle' }), this.add('gent', { ...at(s, 1.15, .5), state: 'talk' })])); await progress(.88);
    for (const k of ['bake', 'book', 'sweet', 'clock', 'hat', 'candle']) by(k, 2).forEach(s => { if (r() < .8) this.add(pick(r, ['gent', 'lady', 'elder', 'lady']), { ...at(s, 1.2, (r() - .5) * 1.2), state: 'idle' }); }); await progress(.9);
    // beggars sit with their backs to the wall, near busy corners
    [[2, 2, 1, -1, 0], [3, 2, -1, 1, 1], [1, 2, 1, 1, 0], [2, 3, -1, -1, 1], [3, 1, -1, 1, 0], [2, 1, 1, 1, 1], [4, 3, -1, -1, 0], [1, 1, 1, 1, 0]].forEach(([i, j, sx, sz, w], k) => { if (i === 2 && j === 2) { this.add('beggar', { x: blockAt(2) + 15.5, z: blockAt(2) + 17.8, ry: 0, y: .14 }); return; } this.add(w ? 'beggarw' : 'beggar', { x: blockAt(i) + sx * (HALF + .55), z: blockAt(j) + sz * 11.5, ry: sx * D / 2 }); });
    const q = T.places.square, sq = (role, x, z, ry, o) => this.add(role, { x: q.x + x, z: q.z + z, ry, ...o });
    this.choir = [0, 1, 2, 3, 4].map(k => sq('carol', -4.4 + k * .85, 5.6 + Math.abs(k - 2) * .28, (2 - k) * -.12)); this.choir.forEach(n => n.mood = .8); this.choirAt = { x: q.x - 2.7, z: q.z + 5.6 }; [[-4.4, 9.6], [-3, 10.2], [-1.6, 9.8], [-.3, 10.3]].forEach(([x, z], k) => sq(['gent', 'lady', 'girl', 'mum'][k], x, z, D + (x + 2.7) * .2, { state: 'idle' })); await progress(.92);
    T.stalls.forEach((s, k) => { this.add('stall', { x: s.x, z: s.z, ry: s.ry }); if (k % 2 === 0) this.add(pick(r, ['lady', 'worker', 'gent']), { x: s.x + Math.sin(s.ry) * 2.1 + Math.cos(s.ry) * .4, z: s.z + Math.cos(s.ry) * 2.1 - Math.sin(s.ry) * .4, ry: s.ry + D, state: 'idle' }); });
    sq('chestnut', 8.5, 8.1, 0); sq('father', 9.4, 9.8, -2.2, { state: 'warm', wear: { held: 0 } }); sq('elder', 7.5, 10, 2.6, { state: 'warm', wear: { prop: 0 } }); sq('news', 12.5, 17.4, .4); sq('holly', -9.5, 16.8, .2);
    const boys = [[-13, 5.5, 1.2], [-9.2, 7, -1.9], [-12.6, 9.6, 2.4]].map(([x, z, ry], k) => sq(k === 1 ? 'girl' : 'boy', x + 1.5, z - 1, ry, { state: 'throw' })); this.snowballers = boys;
    const o = { x: blockAt(3) - HALF - 1.9, z: blockAt(3) - 6 }; this.organ = this.add('organ', { x: o.x, z: o.z, ry: -D / 2 }); this.organAt = o; { const b = new Batch(); b.box(0, .75, .42, .55, .5, .34, '#6e2a1c', ''); b.box(0, 1.25, .42, .6, .05, .38, '#c79a45', ''); for (let k = 0; k < 7; k++) b.cyl(-.2 + k * .066, .82, .6, .022, .022, .22 + Math.abs(3 - k) * .04, '#d8b050', 7); b.cyl(0, 0, .42, .03, .03, .75, '#3a2414', 6); b.bar([-.28, 1, .42], [-.4, 1, .42], .014, '#222'); const m = new THREE.Mesh(b.geometry(), this.A.hard); m.position.set(o.x, .14, o.z); m.rotation.y = -D / 2; this.scene.add(m); }
    const S = T.places.scrooge; if (S) { this.add('scrooge', { x: S.p.x + Math.cos(S.ry) * .9, z: S.p.z - Math.sin(S.ry) * .9, ry: S.ry }); }
    const C = T.places.church; this.add('vicar', { x: C.x + 1.4, z: C.z + 2.2, ry: 0 });
    const pond = T.places.pond; for (let k = 0; k < (this.low ? 5 : 8); k++) this.add(k > 5 ? 'girl' : 'skater', { mode: 'skate', state: 'skate', a: k * .9, rad: .45 + r() * .4, sp: 2 + r() * 1.6, y: .17 }); this.add('mum', { x: pond.x + 1.5, z: pond.z + 9.6, ry: D, state: 'idle' }); this.add('sweep', { x: blockAt(1) + 18.4, z: blockAt(3) - 9, ry: D / 2 }); await progress(.94);
    // lamplighters: each takes a few blocks and walks from lamp to lamp
    const order = [[2, 2], [3, 2], [2, 1], [2, 3], [3, 3], [1, 2], [3, 1], [1, 1], [1, 3], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [0, 2], [0, 1], [5, 2], [5, 3], [2, 0], [3, 0], [1, 0], [0, 3], [2, 5], [3, 5], [4, 0], [4, 1], [1, 4], [5, 1], [0, 4], [4, 5], [1, 5], [5, 4], [0, 0], [5, 0], [0, 5], [5, 5]], crew = this.low ? 4 : 6;
    T.lamps.forEach(l => { if (l.block < 0 || r() < .3) T.lightLamp(l, true); });
    for (let k = 0; k < crew; k++) { const l = this.add('lamp', { mode: 'lamps', round: order.filter((_, i) => i % crew === k).map(([i, j]) => i * N + j), sp: 1.5 }); this.nextLamp(l); if (l.job) { l.x = l.job.wx; l.z = l.job.wz; l.path = []; } }
    // a few shopkeepers, who are always behind the counters nearest to you
    this.keepers = Array.from({ length: this.low ? 4 : 8 }, (_, k) => { const n = this.add('keeper', { look: k % 3 === 1 ? 'worker' : 'gent', state: 'idle', wear: { hat: 0, scarf: 0, cape: 0, great: 0, shawl: 0, muff: 0, prop: 0, held: 0, jacket: 1, ...(k % 3 === 1 ? {} : { whiskers: k % 2, old: k % 4 === 0 }) } }); n.rig.out = 0; n.quiet = true; return n; });
    const B = this.add('bob', { mode: 'walk', state: 'hold', sp: 1.25 }), tim = this.add('tim', { mode: 'ride', on: B, state: 'shoulder' }); scene('bob', 0, [tim, B]); this.spawn(B, { x: 9, z: 4 }, 12, 30); this.add('peeler', { mode: 'walk', sp: .95 }); this.add('peeler', { mode: 'walk', sp: .95 });
    const kinds = ['gent', 'father', 'lady', 'father', 'gent', 'worker', 'lady', 'elder', 'father', 'mum', 'gent', 'lady']; for (let k = 0; k < (this.low ? 20 : 44); k++) { this.add(kinds[k % kinds.length], { mode: 'walk' }); if (k % 11 === 10) await progress(.94 + k * .0008); }
    this.walkers = this.all.filter(n => n.mode === 'walk'); for (const n of this.walkers) if (n !== B) this.spawn(n, q, 4, 75);
    for (const n of this.all) if (n.mode === 'stay') n.home = [n.x, n.z, n.ry];
    this.A.coach = [coachGeo('#4a1218'), coachGeo('#14283a'), coachGeo('#173324')]; this.A.cabin = cabinGeo(); this.A.goods = this.town.M.goods; this.A.wheelB = wheelGeo(.56); this.A.wheelF = wheelGeo(.44);
    { const b = new Batch(); b.bar([0, .62, -.1], [0, .95, 2.75], .035, '#2a1810'); b.bar([-.75, .62, .55], [.75, .62, .55], .03, '#2a1810'); for (const s of [-1, 1]) { b.bar([s * .78, .62, .55], [s * .95, 1.1, .97], .016, '#1c130e', 4); b.bar([s * .22, .62, .55], [s * .1, 1.1, .97], .016, '#1c130e', 4); b.loft([[s * .12, 1.35, -.3, .011], [s * .34, 1.66, .7, .011], [s * .5, 1.86, 1.9, .011], [s * .5, 1.74, 2.5, .011], [s * .42, 1.47, 3.24, .011]], '#1c130e', 4); } this.A.tack = b.geometry(); }
    const coach = (k, o) => { const c = new Carriage(this.A, k); Object.assign(c, o); c.place(); this.scene.add(c.o); return c; };
    this.parked = [[q.x + 6, q.z + 22.4, D / 2], [blockAt(3) - 22.3, blockAt(1) + 2, 0], [blockAt(4) - 4, blockAt(3) + 22.3, D / 2]].map(([x, z, ry], k) => coach(k, { x, z, ry, idle: true }));
    this.coaches = Array.from({ length: this.low ? 3 : 6 }, (_, k) => { const c = coach(k + 1, { ai: true, max: 3.2 + r() * 1.6 }); const d = this.add('coachman', { mode: 'driver', on: c, state: 'drive' }); c.driver = d; this.routeCoach(c, q, true); return c; });
    await progress(.98);
  }
  /** Puts a walker on a pavement corner between a and b metres from p. */
  spawn(n, p, a, b) {
    const r = this.r; for (let k = 0; k < 24; k++) { const i = Math.floor(r() * N), j = Math.floor(r() * N), sx = r() < .5 ? -1 : 1, sz = r() < .5 ? -1 : 1; n.at = [i, j, sx, sz]; n.lat = r() * 1.5; const A = this.corner(n, n.at); n.to = this.step(n, n.at); const B = this.corner(n, n.to), t = r(), x = mix(A[0], B[0], t), z = mix(A[1], B[1], t), d = Math.hypot(x - p.x, z - p.z); n.x = x; n.z = z; n.ry = Math.atan2(B[0] - A[0], B[1] - A[1]); if (d > a && d < b) return; }
  }
  corner(n, [i, j, sx, sz]) { const k = HALF + .85 + n.lat; return [blockAt(i) + sx * k, blockAt(j) + sz * k]; }
  step(n, [i, j, sx, sz]) { const r = this.r, o = []; o.push([i, j, -sx, sz], [i, j, sx, -sz], [i, j, -sx, sz], [i, j, sx, -sz]); if (i + sx >= 0 && i + sx < N) o.push([i + sx, j, -sx, sz]); if (j + sz >= 0 && j + sz < N) o.push([i, j + sz, sx, -sz]); const f = n.from, ok = o.filter(q => !f || q.some((x, k) => x !== f[k])); return pick(r, ok); }
  nextLamp(n) { // walk round the block past each lamp, lighting the dark ones
    while (n.round.length) { const b = n.round[0], ls = this.town.lamps.filter(l => l.block === b && !l.to && !l.taken); if (!ls.length) { n.round.shift(); continue; } const l = ls.sort((p, q) => Math.hypot(p.x - n.x, p.z - n.z) - Math.hypot(q.x - n.x, q.z - n.z))[0], cx = blockAt(Math.floor(b / N)), cz = blockAt(b % N), k = Math.abs(l.x - cx) > 19, wx = k ? l.x - Math.sign(l.x - cx) * .75 : l.x, wz = k ? l.z : l.z - Math.sign(l.z - cz) * .75; l.taken = true; n.job = { l, wx, wz }; n.act = 0; n.path = this.around(n, cx, cz, wx, wz); return; }
    n.job = null; n.mode = 'walk'; n.at = [Math.round((n.x / P) + 2.5), Math.round((n.z / P) + 2.5), 1, 1].map((v, i) => i < 2 ? clamp(v, 0, N - 1) : v); n.lat = .8; n.to = n.at; this.walkers.push(n);
  }
  around(n, cx, cz, x, z) { // waypoints along pavements so nobody walks through a house
    const k = WALK - 1.1, out = [], side = (a, b) => Math.abs(a - cx) > Math.abs(b - cz) ? [Math.sign(a - cx), 0] : [0, Math.sign(b - cz)], inside = Math.max(Math.abs(n.x - cx), Math.abs(n.z - cz)) < 21; let a = inside ? side(n.x, n.z) : null; const b = side(x, z);
    if (!a) { const sx = Math.sign(n.x - cx) || 1, sz = Math.sign(n.z - cz) || 1; const X = clamp(Math.round(n.x / P + 2.5), 0, N - 1), Z = clamp(Math.round(n.z / P + 2.5), 0, N - 1), ox = blockAt(X), oz = blockAt(Z); if (ox !== cx) out.push([ox - sx * k, oz + (oz === cz ? Math.sign(n.z - oz) || 1 : -sz) * k]); if (oz !== cz) { const lx = out.length ? cx + sx * k : ox + (Math.sign(n.x - ox) || 1) * k; if (ox !== cx) out.push([cx + sx * k, oz - sz * k]); else out.push([lx, oz - sz * k]); } const e = out.length ? out[out.length - 1] : [n.x, n.z]; const s2 = [clamp(e[0], cx - k, cx + k), clamp(e[1], cz - k, cz + k)]; out.push(s2); a = side(s2[0], s2[1]); if (Math.abs(Math.abs(s2[0] - cx) - k) < .1 && b[0] === Math.sign(s2[0] - cx)) a = b; if (Math.abs(Math.abs(s2[1] - cz) - k) < .1 && b[1] === Math.sign(s2[1] - cz)) a = b; }
    if (a[0] !== b[0] || a[1] !== b[1]) { if (a[0] === -b[0] && a[1] === -b[1]) { const q = a[0] ? Math.sign(z - cz) || 1 : Math.sign(x - cx) || 1; if (a[0]) out.push([cx + a[0] * k, cz + q * k], [cx + b[0] * k, cz + q * k]); else out.push([cx + q * k, cz + a[1] * k], [cx + q * k, cz + b[1] * k]); } else out.push([cx + (a[0] || b[0]) * k, cz + (a[1] || b[1]) * k]); }
    out.push([x, z]); return out;
  }
  routeCoach(c, p, fresh) {
    const r = this.r, V = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    if (fresh) for (let t = 0; t < 40; t++) { const k = 1 + Math.floor(r() * (N - 1)), l = 1 + Math.floor(r() * (N - 1)), d = Math.floor(r() * 4), [dx, dz] = V[d]; c.k = k; c.l = l; c.d = d; const s = 14 + r() * 24; c.x = streetAt(k) - dx * s + dz * 2; c.z = streetAt(l) - dz * s - dx * 2; c.ry = Math.atan2(dx, dz); const q = Math.hypot(c.x - p.x, c.z - p.z), clash = [...this.coaches, ...this.parked].some(o => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 12); if (q > (c.seen ? 60 : 24) && q < 110 && !clash) break; }
    else { const [dx, dz] = V[c.d]; let o = [c.d, c.d, (c.d + 1) % 4, (c.d + 3) % 4].filter(d => { const k = c.k + V[d][0], l = c.l + V[d][1]; return k > 0 && k < N && l > 0 && l < N; }); if (!o.length) o = [(c.d + 2) % 4]; const d = pick(r, o), [ex, ez] = V[d], X = streetAt(c.k), Z = streetAt(c.l); c.way.push([X + ex * 7 + ez * 2, Z + ez * 7 - ex * 2]); c.d = d; c.k += ex; c.l += ez; c.way.push([streetAt(c.k) - ex * 6.5 + ez * 2, streetAt(c.l) - ez * 6.5 - ex * 2]); return; }
    const [dx, dz] = V[c.d]; c.seen = true; c.v = c.max * .7; c.way = [[streetAt(c.k) - dx * 6.5 + dz * 2, streetAt(c.l) - dz * 6.5 - dx * 2]]; c.stuck = 0;
  }
  /** pl: player position and heading. Returns hoof beats as [x, z, strength]. */
  update(dt, t, pl, cam, talking) {
    const beats = [], { all } = this, m = new THREE.Matrix4(); let bl = 0; const blob = (x, y, z, s, l = 1, ry = 0) => { if (bl < 240) { m.makeRotationY(ry).scale(new THREE.Vector3(s, 1, s * l)).setPosition(x, y + .02, z); this.blobs.setMatrixAt(bl++, m); } };
    const veh = [...this.coaches, ...this.parked];
    for (const c of this.coaches) {
      const [wx, wz] = c.way[0], dx = wx - c.x, dz = wz - c.z, d = Math.hypot(dx, dz); if (d < 2.4) { c.way.shift(); if (c.way.length < 2) this.routeCoach(c); }
      let e = Math.atan2(dx, dz) - c.ry; e = Math.atan2(Math.sin(e), Math.cos(e)); c.steer += (clamp(e * 1.3, -.62, .62) - c.steer) * Math.min(1, dt * 5);
      let want = c.max * (Math.abs(e) > .35 ? .55 : 1); const fx = Math.sin(c.ry), fz = Math.cos(c.ry), ahead = (x, z, w, R) => { const a = (x - c.x) * fx + (z - c.z) * fz, s = Math.abs((x - c.x) * fz - (z - c.z) * fx); return a > 0 && a < R && s < w; };
      if (veh.some(o => o !== c && (ahead(o.x, o.z, 1.9, 10.5) || ahead(o.x + Math.sin(o.ry) * 3, o.z + Math.cos(o.ry) * 3, 1.7, 9))) || ahead(pl.x, pl.z, 1.7, 8.5)) want = 0; if (want && all.some(n => n.near < 60 && n.mode === 'walk' && ahead(n.x, n.z, 1.3, 7.5))) want = .8;
      c.stuck = c.v < .1 ? (c.stuck || 0) + dt : 0; if (c.stuck > 7) want = 1.4; c.v += clamp(want - c.v, -4 * dt, 1.4 * dt);
      const q = Math.hypot(c.x - pl.x, c.z - pl.z); if (q < 16) this.ruts(c); if (q > 125 || (c.stuck > 14 && q > 40)) this.routeCoach(c, pl, true); if (c.step(dt, t) && q < 40) beats.push([c.x, c.z, clamp(c.v / 5, .3, 1)]);
    }
    for (const c of this.parked) if (!c.driven) { c.v = 0; if (Math.hypot(c.x - pl.x, c.z - pl.z) < 90) c.step(dt, t); }
    if (!pl.riding) blob(pl.x, pl.y, pl.z, 1);
    for (const c of veh) { c.o.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < (this.low ? 115 : 170); if (c.o.visible) { blob(c.x, .0, c.z, 3, 1.5, c.ry); blob(c.x + Math.sin(c.ry) * 3, .0, c.z + Math.cos(c.ry) * 3, 2.4, 1.3, c.ry); } }
    for (const n of all) {
      if (n.mode === 'ride' || n.mode === 'driver') continue; n.near = Math.hypot(n.x - pl.x, n.z - pl.z); let vx = 0, vz = 0, go = 0; const busy = talking === n;
      if (busy) { n.ryT = Math.atan2(pl.x - n.x, pl.z - n.z); }
      else if (n.mode === 'walk') {
        if (n.near > (pl.riding ? 95 : 78)) { this.spawn(n, pl, 42, 76); n.near = 60; }
        if (n.pause > 0) { n.pause -= dt; n.ryT = n.face; } else { const [tx, tz] = this.corner(n, n.to), dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz); if (d < .5) { n.from = n.at; n.at = n.to; n.to = this.step(n, n.at); } else { vx = dx / d; vz = dz / d; go = n.sp; } if (this.r() < dt * .012 && n.role !== 'bob' && n.role !== 'peeler') { const i = clamp(Math.round(n.x / P + 2.5), 0, N - 1), j = clamp(Math.round(n.z / P + 2.5), 0, N - 1), ax = n.x - blockAt(i), az = n.z - blockAt(j); if (Math.max(Math.abs(ax), Math.abs(az)) < 20) { n.pause = 3 + this.r() * 6; n.face = Math.abs(ax) > Math.abs(az) ? (ax > 0 ? -Math.PI / 2 : Math.PI / 2) : (az > 0 ? Math.PI : 0); } } }
      } else if (n.mode === 'lamps') {
        const j = n.job; if (j && n.path.length) { const [tx, tz] = n.path[0], dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz); if (d < .3) n.path.shift(); else { vx = dx / d; vz = dz / d; go = n.sp; } n.state = 'pole'; } else if (j) { n.ryT = Math.atan2(j.l.x - n.x, j.l.z - n.z); n.state = 'light'; n.act += dt; if (n.act > 1.6 && !j.l.to) { this.town.lightLamp(j.l); n.lit = n.near < 22; } if (n.act > 3) this.nextLamp(n); }
      } else if (n.mode === 'skate') { const p = this.town.places.pond; n.a += dt * n.sp / (8 * n.rad + 1); const ox = n.x, oz = n.z, R = n.rad + .1 * Math.sin(t * .4 + n.a * 3); n.x = p.x + Math.cos(n.a) * p.rx * R; n.z = p.z + Math.sin(n.a) * p.rz * R; n.ry = Math.atan2(n.x - ox, n.z - oz); }
      if (n.dodge > 0) { n.dodge -= dt; vx = n.dx; vz = n.dz; go = 3.4; }
      if (go) { // steer round other people
        if (n.near < 45) for (const o of all) if (o !== n && o.near < 50 && o.mode !== 'driver' && o.mode !== 'ride') { const dx = n.x - o.x, dz = n.z - o.z, d = dx * dx + dz * dz; if (d < 1.1 && d > 1e-4) { const k = (1.1 - d) * .9, side = (dx * vz - dz * vx) > 0 ? 1 : -1; vx += dx / Math.sqrt(d) * k * .5 + vz * side * k; vz += dz / Math.sqrt(d) * k * .5 - vx * side * k; } }
        if (!pl.riding && n.near < 1.1) { const s = ((n.x - pl.x) * vz - (n.z - pl.z) * vx) > 0 ? 1 : -1; vx += vz * s; vz -= vx * s; if (n.near < .6) go *= .3; }
        const l = Math.hypot(vx, vz) || 1; n.x += vx / l * go * dt; n.z += vz / l * go * dt; n.ryT = Math.atan2(vx, vz);
        const i = clamp(Math.round(n.x / P + 2.5), 0, N - 1), j = clamp(Math.round(n.z / P + 2.5), 0, N - 1), ax = n.x - blockAt(i), az = n.z - blockAt(j); if (Math.abs(ax) < HALF + .4 && Math.abs(az) < HALF + .4 && !(i === 2 && j === 2)) { if (Math.abs(ax) > Math.abs(az)) n.x = blockAt(i) + Math.sign(ax) * (HALF + .4); else n.z = blockAt(j) + Math.sign(az) * (HALF + .4); }
        n.y += ((Math.max(Math.abs(ax), Math.abs(az)) < WALK ? .14 : 0) - n.y) * Math.min(1, dt * 12);
      } else if (n.mode === 'stay' && !busy) { const dx = n.home[0] - n.x, dz = n.home[1] - n.z, d = Math.hypot(dx, dz); if (d > .15) { n.x += dx / d * dt; n.z += dz / d * dt; go = 1; n.ryT = Math.atan2(dx, dz); } else n.ryT = n.home[2]; }
      if (n.ryT !== undefined) { const e = Math.atan2(Math.sin(n.ryT - n.ry), Math.cos(n.ryT - n.ry)); n.ry += e * Math.min(1, dt * 7); }
      const far = n.far = Math.hypot(n.x - cam.x, n.z - cam.z); n.o.visible = far < (this.low ? 82 : 130); if (!n.o.visible) continue; n.v += (go - n.v) * Math.min(1, dt * 9);
      let look = 0; if (n.near < 4 && !go && n.state !== 'light' && !busy) { const e = Math.atan2(pl.x - n.x, pl.z - n.z) - n.ry; look = Math.atan2(Math.sin(e), Math.cos(e)); if (Math.abs(look) > 1.5 || (n.state === 'point' && n.near > 2.2)) look = 0; } n.rig.look = look || (n.group && n.group.step >= 0 && n.near < 20 ? n.gaze || 0 : 0); n.eyes = !!look || busy;
      if (far < 40 || ((n.skip = (n.skip || 0) + 1) % 3 === 0)) n.rig.pose(busy && !['beg', 'sing', 'crank', 'pole', 'hold', 'muff'].includes(n.state) ? 'talk' : n.state === 'carry' && !n.o ? 'idle' : n.state, n.v, t, far < 40 ? dt : dt * 3);
      n.o.position.set(n.x, n.y, n.z); n.o.rotation.y = n.ry; if (far < 16 && n.mode !== 'skate' && !(n.f && !n.rig.D.s.child)) n.rig.plant(dt, n.v); if (far < 32) n.rig.blow(dt, n.ry); if (go && far < 12) { const h = Math.floor(n.rig.w * 2); if (h !== n.foot) { n.foot = h; const q = h % 2 ? .09 : -.09; this.town.track(n.x + Math.cos(n.ry) * q, n.z - Math.sin(n.ry) * q, n.ry, 'foot'); } } if (far < 55) blob(n.x, n.y, n.z, (n.state === 'beg' ? 1.5 : n.f ? 1.25 : .95) * n.rig.s);
    }
    for (const n of all) if (n.mode === 'ride') { const b = n.on, h = b.rig.s; n.near = b.near; n.o.visible = b.o.visible; if (!n.o.visible) continue; n.rig.pose('shoulder', 0, t, dt); n.x = b.x + Math.cos(b.ry) * .13; n.z = b.z - Math.sin(b.ry) * .13; n.y = b.y + 1.42 * h - .52 * n.rig.s + b.rig.y; n.ry = b.ry; n.o.position.set(n.x, n.y, n.z); n.o.rotation.y = n.ry; n.far = b.far; n.rig.blow(dt, n.ry); }
      else if (n.mode === 'driver') { const c = n.on; n.x = c.x; n.z = c.z; n.near = Math.hypot(c.x - pl.x, c.z - pl.z); n.o.visible = c.o.visible; if (!n.o.visible) continue; n.rig.pose('drive', 0, t, dt); this.seat(c, n.o); n.far = Math.hypot(c.x - cam.x, c.z - cam.z); if (n.far < 32) n.rig.blow(dt, c.ry); }
    if ((this.keepT = (this.keepT || 0) - dt) < 0) { this.keepT = .7; const d = s => Math.hypot(s.x - pl.x, s.z - pl.z), want = [...this.town.rooms].sort((a, b) => d(a) - d(b)).slice(0, this.keepers.length), free = this.keepers.filter(n => !want.includes(n.shop)); for (const s of want) if (!this.keepers.some(n => n.shop === s)) { const n = free.pop(); n.shop = s; n.x = s.x; n.z = s.z; n.y = s.y; n.ry = n.ryT = s.ry; n.home = [s.x, s.z, s.ry]; } }
    for (const c of [...this.parked, ...this.coaches]) for (const h of c.horses) if ((h.puffT = (h.puffT ?? Math.random() * 3) - dt) < 0) { h.puffT = Math.abs(c.v) > 1 ? 1.1 : 2.8 + Math.random(); if (Math.hypot(c.x - cam.x, c.z - cam.z) < 26) this.cloud(h.bones[2].localToWorld(V.set(0, -.42, .4)), c.ry + c.team.rotation.y, 1.9); }
    this.dress(dt, cam, talking); this.blobs.count = bl; this.blobs.instanceMatrix.needsUpdate = true; return beats;
  }
  /** A cloud of breath from somebody's mouth. */
  puff(rig, ry) { const p = rig.bones[2].getWorldPosition(V), s = rig.s; p.x += Math.sin(ry) * .15 * s; p.y -= .035 * s; p.z += Math.cos(ry) * .15 * s; this.cloud(p, ry, 1); }
  cloud(p, ry, big) { const g = this.breath.geometry.attributes, k = this.puffs++ % 64; g.at.setXYZ(k, p.x, p.y, p.z); g.dir.setXYZ(k, Math.sin(ry), -.15 * big, Math.cos(ry)); g.born.setX(k, U.time.value); g.big.setX(k, big); for (const a of [g.at, g.dir, g.born, g.big]) a.needsUpdate = true; }
  /** Picks a level of detail for everyone in sight. Close-up faces are built one a frame, except on the first call. */
  dress(dt, cam, talking) {
    const [face, body, most] = this.low ? [4.5, 17, 4] : [8.5, 30, 9], seen = this.all.filter(n => n.o.visible).sort((a, b) => (b === talking) - (a === talking) || a.far - b.far); let built = 0;
    seen.forEach((n, k) => { const R = n.rig, want = k < most && (n.far < face * (R.level === 0 ? 1.12 : 1) || n === talking) ? 0 : n.far < body * (R.level === 1 ? 1.08 : 1) ? 1 : 2; if (R.made[want] || built < 1 || !this.ready || R.level < 0) { if (!R.made[want]) built++; R.show(want); } if (!R.level) R.live(dt, n.eyes ? cam : null, n === talking ? this.voice || 0 : n.role === 'carol' ? (this.sung || 0) * (.8 + .2 * Math.sin(U.time.value * 2.6 + k)) : 0, n.mood ?? 0); });
    for (const n of seen) if (n.far < 20 && !n.quiet && (n.puffT = (n.puffT ?? Math.random() * 3) - dt) < 0) { n.puffT = n === talking && this.voice > .1 ? .8 : 2.4 + Math.random() * 1.6; this.puff(n.rig, n.ry + (n.rig.look || 0)); }
    for (const n of this.all) if (n.rig.made[0] && n.rig.level && !(n.far < face * 2.5)) n.rig.drop(); this.ready = true;
  }
  /** Two lines in the snow behind a coach. */
  ruts(c) { if (Math.hypot(c.x - (c.rx ?? 99), c.z - (c.rz ?? 99)) < .35) return; c.rx = c.x; c.rz = c.z; for (const s of [-.8, .8]) this.town.track(c.x + Math.cos(c.ry) * s - Math.sin(c.ry) * 1.05, c.z - Math.sin(c.ry) * s - Math.cos(c.ry) * 1.05, c.ry, 'wheel'); }
  seat(c, o) { o.position.set(c.x + Math.sin(c.ry) * .86, .72 + c.body.position.y, c.z + Math.cos(c.ry) * .86); o.rotation.y = c.ry; }
  /** People leap out of the way of a carriage at (x, z). Returns whoever shouts. */
  scatter(x, z, ry, v) { let loud = null; const fx = Math.sin(ry), fz = Math.cos(ry); for (const n of this.all) { if (n.mode === 'ride' || n.mode === 'driver' || n.near > 12 || n.dodge > 0) continue; const a = (n.x - x) * fx + (n.z - z) * fz, s = (n.x - x) * fz - (n.z - z) * fx; if (a > -2.5 && a < 3.6 + v * .75 && Math.abs(s) < 1.7) { const k = s >= 0 ? 1 : -1; n.dx = fz * k; n.dz = -fx * k; n.dodge = .55; if (!loud || n.near < loud.near) loud = n; } } return loud; }
}
