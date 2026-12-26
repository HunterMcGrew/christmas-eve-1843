// How the town is lit and drawn: bounced light traced through a voxel copy of the streets, lamp shadows,
// reflections in wet stone, fog that glows round the lamps, and sharpening over several frames.
import * as THREE from 'three';
import { Fn, Loop, clamp, convertToTexture, diffuseColor, dot, exp, float, fract, getViewPosition, interleavedGradientNoise, max, mix, mrt, normalView, normalize, output, packNormalToRGB, pass, pow, roughness, sample, screenCoordinate, screenUV, sin, smoothstep, step, storage, uniform, unpackRGBToNormal, vec2, vec3, vec4, velocity } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { taau } from 'three/addons/tsl/display/TAAUNode.js';
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { collectSceneTriangles, computeSolidVoxels } from 'three/addons/lighting/vxgi/VXGISceneCollector.js';
import { vxgi } from 'three/addons/lighting/vxgi/VXGINode.js';
import { U, lightAt, rgb } from './geo.js';

// see-through things add nothing to the surface buffers that light and reflections are worked out from
const skip = mrt({ normal: vec4(0), albedo: vec4(0), velocity: vec4(0) });
const WARM = new THREE.Color(1, .36, .055), REACH = 10.5, STEP = 8.5; // a whole number of voxels, so the light does not shimmer as its box moves with you
/** What each quality level draws. scale is how much of the screen is rendered before it is rebuilt to full size. */
export const LEVELS = {
  low: { name: 'Low' },
  medium: { name: 'Medium', post: true, scale: .72, fog: 6 },
  high: { name: 'High', post: true, scale: .77, fog: 10, gi: 96, cones: 2, mirror: .5, lamps: 1 },
  ultra: { name: 'Ultra', post: true, scale: .9, fog: 12, gi: 128, cones: 3, mirror: .6, lamps: 2 },
};

/** three.js rebuilds every light-grid shader each time the grid moves. This keeps them, with one triangle buffer of a fixed size. Written for three.js 0.187. */
function reuse(v) {
  const first = v._voxelize.bind(v); let buf;
  v._voxelize = (r, s) => {
    if (!v._allocated) first(r, s); const h = v.voxelSizeNode.value, min = v.boundsMinNode.value.copy(v.bounds.min).subScalar(h); v.worldBounds.min.copy(min); v.worldBounds.max.copy(min).add(v.volumeSizeNode.value);
    const { data, count } = collectSceneTriangles(s, { bounds: v.worldBounds, layers: v.layers, exclude: v._exclude, subVoxelSize: h * .5, maxEdge: 16, minOpacity: v.minOpacity });
    if (!buf || data.length > buf.array.length) { v._triangleAttribute?.dispose(); buf = v._triangleAttribute = new THREE.StorageBufferAttribute(new Float32Array(Math.max(327680, Math.ceil(data.length * 1.3 / 20) * 20)), 4); v._trianglesNode = storage(buf, 'vec4', buf.count).toReadOnly(); v._disposeKernels(); }
    buf.array.set(data); buf.needsUpdate = true; v._triangleCount = v._triangleCountNode.value = count; const solid = v._solidAttribute.array; solid.fill(0);
    computeSolidVoxels(s, { boundsMin: min, voxelSize: h, gridSize: v._gridSize, layers: v.layers, exclude: v._exclude }, new Uint8Array(solid.buffer)); v._solidAttribute.needsUpdate = true;
    const k = v._getKernels(); k.voxelize.count = count; for (const n of [k.clear, k.voxelize, k.resolve, ...k.opacityMips]) r.compute(n);
  };
}

export class Look {
  constructor(renderer, scene, camera, town) { Object.assign(this, { renderer, scene, camera, town, frame: 0, haze: uniform(.006), thick: uniform(.0105), focus: uniform(0), middle: uniform(new THREE.Vector2()) }); this.pool = [0, 1].map(() => this.lamp()); this.clear = new Set(); scene.traverse(o => { if (o.material?.transparent) this.clear.add(o.material); }); }
  /** A real light that takes over from the painted one for the nearest street lamps, so people cast shadows. */
  lamp() {
    const l = new THREE.SpotLight(WARM, 0, REACH * 1.3, 1.2, .55, 1.6); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = .5; l.shadow.bias = -.002; l.shadow.normalBias = .04; l.shadow.radius = 3; l.visible = false; this.scene.add(l, l.target); return { l, at: null, k: 0 };
  }
  set(level) {
    this.level = level; const q = this.q = LEVELS[level], { renderer, scene, camera, town } = this; this.pipe?.dispose(); this.pipe = null; this.gi = null; U.gain.value = q.gi ? 1.7 : 2.2; this.ambient = q.gi ? .62 : q.post ? .85 : 1; U.shine.value = q.mirror ? .35 : 1;
    for (const m of this.clear) { m.mrtNode = q.post ? skip : null; m.needsUpdate = true; }
    this.pool.forEach((p, i) => { p.l.visible = renderer.shadowMap.enabled && i < (q.lamps || 0); p.at = null; p.k = p.l.intensity = 0; U.took[i].value.z = 0; }); const { flakes } = town; (q.post ? this.air ??= new THREE.Scene() : scene).add(flakes); flakes.material.opacityNode = flakes.userData.alpha; flakes.material.needsUpdate = true; if (!q.post) return;
    const main = pass(scene, camera, { samples: 0 }); main.setResolutionScale(q.scale);
    const outs = mrt({ output, normal: vec4(packNormalToRGB(normalView), roughness), albedo: diffuseColor, velocity }); for (const k in skip.outputNodes) outs.setBlendMode(k, new THREE.BlendMode(THREE.MaterialBlending)); main.setMRT(outs);
    main.getTexture('normal').type = main.getTexture('albedo').type = THREE.UnsignedByteType;
    const color = main.getTextureNode('output'), depth = main.getTextureNode('depth'), nr = main.getTextureNode('normal'), albedo = main.getTextureNode('albedo'), normal = sample(p => unpackRGBToNormal(nr.sample(p).rgb));
    const inv = uniform(camera.projectionMatrixInverse), world = uniform(camera.matrixWorld), eye = uniform(new THREE.Vector3()); this.eye = eye;
    const veil = q.gi ? .5 : 0; let gi, ao, shine; if (q.gi) {
      const g = this.gi = vxgi(depth, normal, this.copy(), camera, q.gi); g.coneCount.value = q.cones; g.coneAngle.value = 50; g.giIntensity.value = .8; g.aoMinVisibility.value = .35; g.aoDistance.value = .7; g.bounces = 1; gi = g.getGINode(); ao = g.getAONode(); this.centre = null; reuse(g.volume);
      const size = g.setSize.bind(g); g.setSize = (w, h) => size(Math.floor(w * q.scale), Math.floor(h * q.scale)); // no finer than the picture it lights
    }
    if (q.mirror) { shine = ssr(color, depth, normal, { roughnessNode: nr.a, metalnessNode: smoothstep(.2, .6, nr.a).oneMinus(), camera }); shine.resolutionScale = q.mirror; shine.maxDistance.value = 24; shine.thickness.value = .25; shine.quality.value = .35; }
    const steps = q.fog, { haze, thick } = this, tick = this.tick = uniform(0);
    const lit = Fn(() => {
      const p = screenUV, z = depth.sample(p).r, view = getViewPosition(p, z, inv).toVar(), dist = view.length().min(500).toVar(), ray = world.mul(vec4(normalize(view), 0)).xyz.toVar(), c = color.sample(p).rgb.toVar(), solid = z.lessThan(.99999).select(1, 0), clear = exp(dist.mul(thick).mul(dist.mul(thick)).negate());
      const off = world.mul(vec4(view, 1)).xz.sub(this.middle).abs(), inside = smoothstep(29, 21, max(off.x, off.y)).mul(solid).toVar(); // bounced light fades out before its box ends, so it never pops in
      if (gi) c.assign(c.mul(mix(1, ao.sample(p).r, inside)).add(albedo.sample(p).rgb.mul(mix(vec3(dot(gi.sample(p).rgb, vec3(.35, .45, .2))).mul(vec3(1.25, .95, .7)), gi.sample(p).rgb, .3).div(dot(gi.sample(p).rgb, vec3(.35, .45, .2)).mul(2.2).add(1))).mul(inside).mul(clear)));
      if (shine) { const n = normal.sample(p), f = pow(float(1).sub(clamp(dot(n, normalize(view).negate()), 0, 1)), 3).mul(1.8).add(.16), s = shine.getTextureNode().sample(p); c.addAssign(s.rgb.mul(f).mul(solid).mul(clear)); }
      // walk along the view ray and gather lamplight caught by the falling snow and coal smoke
      const far = dist.min(46), jitter = interleavedGradientNoise(screenCoordinate.xy.add(tick.mul(5.588238))), sum = vec3(0).toVar();
      Loop(steps, ({ i }) => { const t = float(i).add(jitter).div(steps), d = far.mul(t.mul(t)), q3 = eye.add(ray.mul(d)); sum.addAssign(lightAt(q3.xz).mul(smoothstep(1.5, 6.5, q3.y).oneMinus()).mul(t.mul(2)).mul(exp(d.mul(-.03)))); });
      return vec4(c.add(sum.mul(far.div(steps)).mul(haze).mul(U.gain)), 1);
    })();
    const steady = taau(convertToTexture(lit, null, null, { resolutionScale: q.scale }), depth, main.getTextureNode('velocity'), camera); steady.maxVelocityLength = 20; steady.currentFrameWeight = .06; // lean on the newest frame when things move, or detail smears
    const sharp = sharpen(steady, .35, true), glow = bloom(sharp, .24, .55, 1), soft = this.soft = gaussianBlur(sharp, null, 5, { resolutionScale: .5 }), deep = depth.sample(screenUV).r, away = getViewPosition(screenUV, deep, inv).length(), far = smoothstep(34, 120, away).mul(deep.lessThan(.99999).select(veil, 0)); this.veil = veil;
    // falling snow is drawn at full size over the finished picture, since building a picture over several frames smears it
    flakes.material.mrtNode = null; flakes.material.opacityNode = flakes.userData.alpha.mul(step(getViewPosition(screenUV, deep, inv).z, flakes.userData.z)); const snow = pass(this.air, camera, { samples: 0 }).getTextureNode();
    this.pipe = new THREE.RenderPipeline(renderer); // graded like film: cool shadows, warm lamplight, darker corners, a little grain
    const shot = mix(sharp, soft, max(smoothstep(1.7, 6, away).mul(this.focus), far)).rgb.add(glow.rgb.mul(vec3(1.14, .97, .84))).mul(snow.a.oneMinus()).add(snow.rgb), l = dot(shot, vec3(.2126, .7152, .0722)), edge = screenUV.sub(.5).mul(vec2(1.05, .95)).length(), n = fract(sin(dot(screenCoordinate.xy.add(this.tick.mul(17)), vec2(12.9898, 78.233))).mul(43758.5));
    this.pipe.outputNode = vec4(pow(max(shot, 0).div(.18), vec3(1.06)).mul(.18).mul(mix(vec3(.86, .97, 1.2), vec3(1.07, 1, .91), smoothstep(.015, .45, l))).mul(smoothstep(.38, .82, edge).mul(-.5).add(1)).mul(n.sub(.5).mul(.07).add(1)), 1);
  }
  /** The plain copy of the town that light is traced through. */
  copy() {
    if (this.plain) return this.plain; const s = this.plain = new THREE.Scene(), { town } = this, cube = new THREE.BoxGeometry(1, 1, 1), mats = new Map(), mat = c => { const k = String(c); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: new THREE.Color(...rgb(c, .55)), side: THREE.DoubleSide })); return mats.get(k); };
    const ground = new THREE.Mesh(new THREE.BoxGeometry(70, 1, 70), new THREE.MeshStandardMaterial({ color: '#9aa0ae' })); ground.position.y = -.45; s.add(ground); this.ground = ground; this.near = []; // ground only under you: the whole town's would be cut into 280,000 pieces each time
    for (const { m, c } of town.solids) { const o = new THREE.Mesh(cube, mat(c)); o.matrixAutoUpdate = false; o.matrix.copy(m); s.add(o); this.near.push([o, m.elements[12], m.elements[14], 12]); }
    const glass = new THREE.MeshBasicMaterial({ map: town.glow, color: new THREE.Color(2.3, 1.45, .62), side: THREE.DoubleSide }); for (const g of town.panes) { const o = new THREE.Mesh(g, glass), b = g.boundingSphere; s.add(o); this.near.push([o, b.center.x, b.center.z, b.radius]); }
    const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, .74, .24) }), cool = new THREE.MeshBasicMaterial({ color: new THREE.Color(.7, 1.4, .9) });
    for (const h of town.shops) { const o = new THREE.Mesh(cube, h.type === 'apoth' ? cool : warm); o.scale.set(Math.max(1.5, h.w * .8), 1.5, .3); o.position.set(h.fx, 1.7, h.fz); o.rotation.y = h.ry; s.add(o); this.near.push([o, h.fx, h.fz, 3]); }
    this.bulbs = Array.from({ length: 8 }, () => { const l = new THREE.PointLight(WARM, 0, 14, 2); s.add(l); return l; }); return s;
  }
  update(pl) {
    const { q, camera } = this, d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); this.frame++; if (!q.post) return; this.eye.value.setFromMatrixPosition(camera.matrixWorld); this.tick.value = this.frame % 64; this.thick.value = this.scene.fog.density; this.haze.value = .0035 + this.scene.fog.density * .24;
    const lamps = this.town.lamps.filter(l => l.on > .05).sort((a, b) => d(a, pl) - d(b, pl));
    if (this.gi) {
      const x = Math.round(pl.x / STEP) * STEP, z = Math.round(pl.z / STEP) * STEP, v = this.gi.volume, eight = lamps.slice(0, 8).sort((a, b) => a.x - b.x || a.z - b.z), key = eight.map(l => l.x + ',' + l.z).join(); // in a fixed order, so the light is only worked out again when a lamp joins or leaves
      if (!this.centre || this.centre[0] !== x || this.centre[1] !== z) { this.centre = [x, z]; this.middle.value.set(x, z); this.ground.position.x = x; this.ground.position.z = z; const R = 34; v.bounds.set(new THREE.Vector3(x - R, -.6, z - R), new THREE.Vector3(x + R, 17, z + R)); for (const [o, a, b, r] of this.near) o.visible = Math.max(Math.abs(a - x), Math.abs(b - z)) < R + r; v.needsUpdate = true; }
      if (key !== this.key) { this.key = key; this.bulbs.forEach((b, i) => { const l = eight[i]; b.intensity = l ? 3.2 : 0; if (l) b.position.set(l.x, 3.3, l.z); }); v.lightingNeedsUpdate = true; }
    }
    // hand the nearest lamps from painted light to real light, fading so nothing pops
    const want = lamps.slice(0, q.lamps || 0); this.pool.forEach((p, i) => { const keep = want.includes(p.at) && this.pool.findIndex(o => o.at === p.at) === i; p.k = Math.max(0, Math.min(1, p.k + (keep ? .05 : -.05))); if (!p.k) { p.at = want.find(l => this.pool.every(o => o.at !== l)) || null; if (p.at) { p.l.position.set(p.at.x, 3.38, p.at.z); p.l.target.position.set(p.at.x, 0, p.at.z); } } p.l.intensity = p.k * 9; U.took[i].value.set(p.at?.x ?? 0, p.at?.z ?? 0, p.l.visible ? p.k : 0); });
  }
  /** k blurs whatever is behind the person you are talking to. The blur is only drawn while it shows. */
  blur(k) { this.focus.value = k; if (this.soft) this.soft.updateBeforeType = k > .001 || this.veil ? THREE.NodeUpdateType.FRAME : THREE.NodeUpdateType.NONE; }
  render() { this.pipe ? this.pipe.render() : this.renderer.render(this.scene, this.camera); }
}
