// How the town is lit and drawn: bounced light traced through a voxel copy of the streets, lamp shadows,
// reflections in wet stone, fog that glows round the lamps, and sharpening over several frames.
import * as THREE from 'three';
import {
  Fn,
  Loop,
  clamp,
  convertToTexture,
  diffuseColor,
  dot,
  exp,
  float,
  fract,
  getViewPosition,
  interleavedGradientNoise,
  max,
  mix,
  mrt,
  normalView,
  normalize,
  output,
  packNormalToRGB,
  pass,
  pow,
  roughness,
  sample,
  screenCoordinate,
  screenUV,
  sin,
  smoothstep,
  step,
  storage,
  uniform,
  unpackRGBToNormal,
  vec2,
  vec3,
  vec4,
  velocity,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { taau } from 'three/addons/tsl/display/TAAUNode.js';
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import {
  collectSceneTriangles,
  computeSolidVoxels,
} from 'three/addons/lighting/vxgi/VXGISceneCollector.js';
import { vxgi } from 'three/addons/lighting/vxgi/VXGINode.js';
import { U, lightAt, rgb } from './geo.js';

// see-through things add nothing to the surface buffers that light and reflections are worked out from
const skip = mrt({ normal: vec4(0), albedo: vec4(0), velocity: vec4(0) });
const WARM = new THREE.Color(1, 0.36, 0.055),
  REACH = 10.5,
  STEP = 8.5; // a whole number of voxels, so the light does not shimmer as its box moves with you
/** What each quality level draws. scale is how much of the screen is rendered before it is rebuilt to full size. */
export const LEVELS = {
  low: { name: 'Low' },
  medium: { name: 'Medium', post: true, scale: 0.72, fog: 6 },
  high: { name: 'High', post: true, scale: 0.77, fog: 10, gi: 96, cones: 2, mirror: 0.5, lamps: 1 },
  ultra: {
    name: 'Ultra',
    post: true,
    scale: 0.9,
    fog: 12,
    gi: 128,
    cones: 3,
    mirror: 0.6,
    lamps: 2,
  },
};

/** three.js rebuilds every light-grid shader each time the grid moves. This keeps them, with one triangle buffer of a fixed size. Written for three.js 0.187. */
function reuse(volume) {
  const voxelizeFirst = volume._voxelize.bind(volume);
  let triangleBuffer;
  volume._voxelize = (renderer, scene) => {
    if (!volume._allocated) voxelizeFirst(renderer, scene);
    const voxel = volume.voxelSizeNode.value,
      min = volume.boundsMinNode.value.copy(volume.bounds.min).subScalar(voxel);
    volume.worldBounds.min.copy(min);
    volume.worldBounds.max.copy(min).add(volume.volumeSizeNode.value);
    const { data, count } = collectSceneTriangles(scene, {
      bounds: volume.worldBounds,
      layers: volume.layers,
      exclude: volume._exclude,
      subVoxelSize: voxel * 0.5,
      maxEdge: 16,
      minOpacity: volume.minOpacity,
    });
    if (!triangleBuffer || data.length > triangleBuffer.array.length) {
      volume._triangleAttribute?.dispose();
      triangleBuffer = volume._triangleAttribute = new THREE.StorageBufferAttribute(
        new Float32Array(Math.max(327680, Math.ceil((data.length * 1.3) / 20) * 20)),
        4,
      );
      volume._trianglesNode = storage(triangleBuffer, 'vec4', triangleBuffer.count).toReadOnly();
      volume._disposeKernels();
    }
    triangleBuffer.array.set(data);
    triangleBuffer.needsUpdate = true;
    volume._triangleCount = volume._triangleCountNode.value = count;
    const solid = volume._solidAttribute.array;
    solid.fill(0);
    computeSolidVoxels(
      scene,
      {
        boundsMin: min,
        voxelSize: voxel,
        gridSize: volume._gridSize,
        layers: volume.layers,
        exclude: volume._exclude,
      },
      new Uint8Array(solid.buffer),
    );
    volume._solidAttribute.needsUpdate = true;
    const kernels = volume._getKernels();
    kernels.voxelize.count = count;
    for (const kernel of [kernels.clear, kernels.voxelize, kernels.resolve, ...kernels.opacityMips])
      renderer.compute(kernel);
  };
}

/** The renderer set-up for one scene: quality level, real lamp shadows, bounced light and post effects. */
export class Look {
  // town supplies flakes, lamps, solids, panes, shops and the glow texture
  constructor(renderer, scene, camera, town) {
    Object.assign(this, {
      renderer,
      scene,
      camera,
      town,
      frame: 0,
      haze: uniform(0.006),
      thick: uniform(0.0105),
      focus: uniform(0),
      middle: uniform(new THREE.Vector2()),
    });
    this.pool = [0, 1].map(() => this.lamp());
    this.clear = new Set();
    scene.traverse((o) => {
      if (o.material?.transparent) this.clear.add(o.material);
    });
  }
  /** A real light that takes over from the painted one for the nearest street lamps, so people cast shadows. */
  lamp() {
    // pool entry: l the spotlight, at the street lamp it stands in for, k its fade from 0 to 1
    const light = new THREE.SpotLight(WARM, 0, REACH * 1.3, 1.2, 0.55, 1.6);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.5;
    light.shadow.bias = -0.002;
    light.shadow.normalBias = 0.04;
    light.shadow.radius = 3;
    light.visible = false;
    this.scene.add(light, light.target);
    return { l: light, at: null, k: 0 };
  }
  /** Switches to a quality level from LEVELS and rebuilds the render pipeline. */
  set(level) {
    this.level = level;
    const quality = (this.q = LEVELS[level]),
      { renderer, scene, camera, town } = this;
    this.pipe?.dispose();
    this.pipe = null;
    this.gi = null;
    U.gain.value = quality.gi ? 1.7 : 2.2;
    this.ambient = quality.gi ? 0.62 : quality.post ? 0.85 : 1;
    U.shine.value = quality.mirror ? 0.35 : 1;
    for (const material of this.clear) {
      material.mrtNode = quality.post ? skip : null;
      material.needsUpdate = true;
    }
    // Real lamps and the painted light they replace
    this.pool.forEach((slot, i) => {
      slot.l.visible = renderer.shadowMap.enabled && i < (quality.lamps || 0);
      slot.at = null;
      slot.k = slot.l.intensity = 0;
      U.took[i].value.z = 0;
    });
    const { flakes } = town;
    (quality.post ? (this.air ??= new THREE.Scene()) : scene).add(flakes);
    flakes.material.opacityNode = flakes.userData.alpha;
    flakes.material.needsUpdate = true;
    if (!quality.post) return;
    // Main pass: picture, normals with roughness, plain colour and velocity
    const scenePass = pass(scene, camera, { samples: 0 });
    scenePass.setResolutionScale(quality.scale);
    const targets = mrt({
      output,
      normal: vec4(packNormalToRGB(normalView), roughness),
      albedo: diffuseColor,
      velocity,
    });
    for (const key in skip.outputNodes)
      targets.setBlendMode(key, new THREE.BlendMode(THREE.MaterialBlending));
    scenePass.setMRT(targets);
    scenePass.getTexture('normal').type = scenePass.getTexture('albedo').type =
      THREE.UnsignedByteType;
    const colourTexture = scenePass.getTextureNode('output'),
      depth = scenePass.getTextureNode('depth'),
      normalRough = scenePass.getTextureNode('normal'),
      albedo = scenePass.getTextureNode('albedo'),
      normal = sample((coord) => unpackRGBToNormal(normalRough.sample(coord).rgb));
    const projectionInverse = uniform(camera.projectionMatrixInverse),
      cameraWorld = uniform(camera.matrixWorld),
      eye = uniform(new THREE.Vector3());
    this.eye = eye;
    const veil = quality.gi ? 0.5 : 0;
    let gi, ao, reflections;
    if (quality.gi) {
      // Bounced light and ambient occlusion
      const giPass = (this.gi = vxgi(depth, normal, this.copy(), camera, quality.gi));
      giPass.coneCount.value = quality.cones;
      giPass.coneAngle.value = 50;
      giPass.giIntensity.value = 0.8;
      giPass.aoMinVisibility.value = 0.35;
      giPass.aoDistance.value = 0.7;
      giPass.bounces = 1;
      gi = giPass.getGINode();
      ao = giPass.getAONode();
      this.centre = null;
      reuse(giPass.volume);
      const setSize = giPass.setSize.bind(giPass);
      giPass.setSize = (w, h) =>
        setSize(Math.floor(w * quality.scale), Math.floor(h * quality.scale)); // no finer than the picture it lights
    }
    // Reflections
    if (quality.mirror) {
      reflections = ssr(colourTexture, depth, normal, {
        roughnessNode: normalRough.a,
        metalnessNode: smoothstep(0.2, 0.6, normalRough.a).oneMinus(),
        camera,
      });
      reflections.resolutionScale = quality.mirror;
      reflections.maxDistance.value = 24;
      reflections.thickness.value = 0.25;
      reflections.quality.value = 0.35;
    }
    const steps = quality.fog,
      { haze, thick } = this,
      frameTick = (this.tick = uniform(0));
    // Lighting added on top of the main pass
    const lit = Fn(() => {
      const coord = screenUV,
        rawDepth = depth.sample(coord).r,
        viewPos = getViewPosition(coord, rawDepth, projectionInverse).toVar(),
        dist = viewPos.length().min(500).toVar(),
        ray = cameraWorld.mul(vec4(normalize(viewPos), 0)).xyz.toVar(),
        colour = colourTexture.sample(coord).rgb.toVar(),
        solid = rawDepth.lessThan(0.99999).select(1, 0),
        transmission = exp(dist.mul(thick).mul(dist.mul(thick)).negate());
      // Bounced light
      const offCentre = cameraWorld.mul(vec4(viewPos, 1)).xz.sub(this.middle).abs(),
        inside = smoothstep(29, 21, max(offCentre.x, offCentre.y)).mul(solid).toVar(); // bounced light fades out before its box ends, so it never pops in
      if (gi)
        colour.assign(
          colour.mul(mix(1, ao.sample(coord).r, inside)).add(
            albedo
              .sample(coord)
              .rgb.mul(
                mix(
                  vec3(dot(gi.sample(coord).rgb, vec3(0.35, 0.45, 0.2))).mul(vec3(1.25, 0.95, 0.7)),
                  gi.sample(coord).rgb,
                  0.3,
                ).div(
                  dot(gi.sample(coord).rgb, vec3(0.35, 0.45, 0.2))
                    .mul(2.2)
                    .add(1),
                ),
              )
              .mul(inside)
              .mul(transmission),
          ),
        );
      // Reflections
      if (reflections) {
        const surfaceNormal = normal.sample(coord),
          fresnel = pow(
            float(1).sub(clamp(dot(surfaceNormal, normalize(viewPos).negate()), 0, 1)),
            3,
          )
            .mul(1.8)
            .add(0.16),
          reflection = reflections.getTextureNode().sample(coord);
        colour.addAssign(reflection.rgb.mul(fresnel).mul(solid).mul(transmission));
      }
      // walk along the view ray and gather lamplight caught by the falling snow and coal smoke
      const marchLength = dist.min(46),
        jitter = interleavedGradientNoise(screenCoordinate.xy.add(frameTick.mul(5.588238))),
        sum = vec3(0).toVar();
      Loop(steps, ({ i }) => {
        const t = float(i).add(jitter).div(steps),
          along = marchLength.mul(t.mul(t)),
          point = eye.add(ray.mul(along));
        sum.addAssign(
          lightAt(point.xz)
            .mul(smoothstep(1.5, 6.5, point.y).oneMinus())
            .mul(t.mul(2))
            .mul(exp(along.mul(-0.03))),
        );
      });
      return vec4(colour.add(sum.mul(marchLength.div(steps)).mul(haze).mul(U.gain)), 1);
    })();
    // Steadying over several frames, then sharpen, glow and distance blur
    const steady = taau(
      convertToTexture(lit, null, null, { resolutionScale: quality.scale }),
      depth,
      scenePass.getTextureNode('velocity'),
      camera,
    );
    steady.maxVelocityLength = 20;
    steady.currentFrameWeight = 0.06; // lean on the newest frame when things move, or detail smears
    const sharp = sharpen(steady, 0.35, true),
      glow = bloom(sharp, 0.24, 0.55, 1),
      soft = (this.soft = gaussianBlur(sharp, null, 5, { resolutionScale: 0.5 })),
      sceneDepth = depth.sample(screenUV).r,
      distance = getViewPosition(screenUV, sceneDepth, projectionInverse).length(),
      farBlur = smoothstep(34, 120, distance).mul(sceneDepth.lessThan(0.99999).select(veil, 0));
    this.veil = veil;
    // falling snow is drawn at full size over the finished picture, since building a picture over several frames smears it
    flakes.material.mrtNode = null;
    flakes.material.opacityNode = flakes.userData.alpha.mul(
      step(getViewPosition(screenUV, sceneDepth, projectionInverse).z, flakes.userData.z),
    );
    const snowPass = pass(this.air, camera, { samples: 0 }).getTextureNode();
    this.pipe = new THREE.RenderPipeline(renderer); // graded like film: cool shadows, warm lamplight, darker corners, a little grain
    const image = mix(sharp, soft, max(smoothstep(1.7, 6, distance).mul(this.focus), farBlur))
        .rgb.add(glow.rgb.mul(vec3(1.14, 0.97, 0.84)))
        .mul(snowPass.a.oneMinus())
        .add(snowPass.rgb),
      luma = dot(image, vec3(0.2126, 0.7152, 0.0722)),
      edgeDistance = screenUV.sub(0.5).mul(vec2(1.05, 0.95)).length(),
      grain = fract(
        sin(dot(screenCoordinate.xy.add(this.tick.mul(17)), vec2(12.9898, 78.233))).mul(43758.5),
      );
    this.pipe.outputNode = vec4(
      pow(max(image, 0).div(0.18), vec3(1.06))
        .mul(0.18)
        .mul(mix(vec3(0.86, 0.97, 1.2), vec3(1.07, 1, 0.91), smoothstep(0.015, 0.45, luma)))
        .mul(smoothstep(0.38, 0.82, edgeDistance).mul(-0.5).add(1))
        .mul(grain.sub(0.5).mul(0.07).add(1)),
      1,
    );
  }
  /** The plain copy of the town that light is traced through. */
  copy() {
    if (this.plain) return this.plain;
    const plainScene = (this.plain = new THREE.Scene()),
      { town } = this,
      cube = new THREE.BoxGeometry(1, 1, 1),
      materials = new Map(),
      materialFor = (colour) => {
        const key = String(colour);
        if (!materials.has(key))
          materials.set(
            key,
            new THREE.MeshStandardMaterial({
              color: new THREE.Color(...rgb(colour, 0.55)),
              side: THREE.DoubleSide,
            }),
          );
        return materials.get(key);
      };
    // Ground
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(70, 1, 70),
      new THREE.MeshStandardMaterial({ color: '#9aa0ae' }),
    );
    ground.position.y = -0.45;
    plainScene.add(ground);
    this.ground = ground;
    // Solid blocks. near holds [object, x, z, radius], solids are { m: matrix, c: colour }
    this.near = []; // ground only under you: the whole town's would be cut into 280,000 pieces each time
    for (const { m: matrix, c: colour } of town.solids) {
      const mesh = new THREE.Mesh(cube, materialFor(colour));
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(matrix);
      plainScene.add(mesh);
      this.near.push([mesh, matrix.elements[12], matrix.elements[14], 12]);
    }
    // Lit windows
    const glass = new THREE.MeshBasicMaterial({
      map: town.glow,
      color: new THREE.Color(2.3, 1.45, 0.62),
      side: THREE.DoubleSide,
    });
    for (const pane of town.panes) {
      const mesh = new THREE.Mesh(pane, glass),
        sphere = pane.boundingSphere;
      plainScene.add(mesh);
      this.near.push([mesh, sphere.center.x, sphere.center.z, sphere.radius]);
    }
    // Shop fronts: fx, fz is the front, w the width, ry the turn
    const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.74, 0.24) }),
      cool = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 1.4, 0.9) });
    for (const shop of town.shops) {
      const mesh = new THREE.Mesh(cube, shop.type === 'apoth' ? cool : warm);
      mesh.scale.set(Math.max(1.5, shop.w * 0.8), 1.5, 0.3);
      mesh.position.set(shop.fx, 1.7, shop.fz);
      mesh.rotation.y = shop.ry;
      plainScene.add(mesh);
      this.near.push([mesh, shop.fx, shop.fz, 3]);
    }
    this.bulbs = Array.from({ length: 8 }, () => {
      const bulb = new THREE.PointLight(WARM, 0, 14, 2);
      plainScene.add(bulb);
      return bulb;
    });
    return plainScene;
  }
  /** Per-frame update for the player position pl: haze, light volume and real lamps. */
  update(pl) {
    const { q, camera } = this,
      distanceTo = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    this.frame++;
    if (!q.post) return;
    this.eye.value.setFromMatrixPosition(camera.matrixWorld);
    this.tick.value = this.frame % 64;
    this.thick.value = this.scene.fog.density;
    this.haze.value = 0.0035 + this.scene.fog.density * 0.24;
    const lamps = this.town.lamps
      .filter((l) => l.on > 0.05)
      .sort((a, b) => distanceTo(a, pl) - distanceTo(b, pl));
    // Move the light volume and swap the bulbs when needed
    if (this.gi) {
      const x = Math.round(pl.x / STEP) * STEP,
        z = Math.round(pl.z / STEP) * STEP,
        volume = this.gi.volume,
        nearest = lamps.slice(0, 8).sort((a, b) => a.x - b.x || a.z - b.z),
        key = nearest.map((l) => l.x + ',' + l.z).join(); // in a fixed order, so the light is only worked out again when a lamp joins or leaves
      if (!this.centre || this.centre[0] !== x || this.centre[1] !== z) {
        this.centre = [x, z];
        this.middle.value.set(x, z);
        this.ground.position.x = x;
        this.ground.position.z = z;
        const HALF_SPAN = 34;
        volume.bounds.set(
          new THREE.Vector3(x - HALF_SPAN, -0.6, z - HALF_SPAN),
          new THREE.Vector3(x + HALF_SPAN, 17, z + HALF_SPAN),
        );
        for (const [mesh, meshX, meshZ, radius] of this.near)
          mesh.visible = Math.max(Math.abs(meshX - x), Math.abs(meshZ - z)) < HALF_SPAN + radius;
        volume.needsUpdate = true;
      }
      if (key !== this.key) {
        this.key = key;
        this.bulbs.forEach((bulb, i) => {
          const lamp = nearest[i];
          bulb.intensity = lamp ? 3.2 : 0;
          if (lamp) bulb.position.set(lamp.x, 3.3, lamp.z);
        });
        volume.lightingNeedsUpdate = true;
      }
    }
    // hand the nearest lamps from painted light to real light, fading so nothing pops
    const wanted = lamps.slice(0, q.lamps || 0);
    this.pool.forEach((slot, i) => {
      const keep =
        wanted.includes(slot.at) && this.pool.findIndex((other) => other.at === slot.at) === i;
      slot.k = Math.max(0, Math.min(1, slot.k + (keep ? 0.05 : -0.05)));
      if (!slot.k) {
        slot.at = wanted.find((l) => this.pool.every((o) => o.at !== l)) || null;
        if (slot.at) {
          slot.l.position.set(slot.at.x, 3.38, slot.at.z);
          slot.l.target.position.set(slot.at.x, 0, slot.at.z);
        }
      }
      slot.l.intensity = slot.k * 9;
      U.took[i].value.set(slot.at?.x ?? 0, slot.at?.z ?? 0, slot.l.visible ? slot.k : 0);
    });
  }
  /** amount blurs whatever is behind the person you are talking to. The blur is only drawn while it shows. */
  blur(amount) {
    this.focus.value = amount;
    if (this.soft)
      this.soft.updateBeforeType =
        amount > 0.001 || this.veil ? THREE.NodeUpdateType.FRAME : THREE.NodeUpdateType.NONE;
  }
  /** Draws one frame. */
  render() {
    this.pipe ? this.pipe.render() : this.renderer.render(this.scene, this.camera);
  }
}
