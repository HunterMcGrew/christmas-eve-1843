// The carriage horses. The body is Lyndon Daniels' cart horse (rig by ChadM, OpenGameArt, CC0); town-assets/build/horse.py gave it this skeleton and cut the harness to fit.
// Hooves are placed on the road first and the legs are bent to reach them, so nothing slides.
import * as THREE from 'three';
import {
  dot,
  float,
  max,
  min,
  mix as blend,
  normalMap,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl';
import { U, clamp, lit, mix, paint, smooth } from './geo.js';
import { enc } from './cast.js';

let kit, geos, mats;
/** Decodes a base64 string into an ArrayBuffer. */
const raw = (encoded) => {
  const binary = atob(encoded),
    bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
};
/** Loads the horse model and pictures and builds the shared geometries and materials. low picks the small textures. */
export async function loadHorse(low) {
  const suffix = low ? '-s' : '',
    get = (file, srgb) =>
      new THREE.TextureLoader().loadAsync(`tex/${file}${suffix}.webp`).then((map) => {
        map.anisotropy = low ? 2 : 8;
        if (srgb) map.colorSpace = THREE.SRGBColorSpace;
        return map;
      });
  const [kitData, coat, bumps, hair] = await Promise.all([
    fetch('tex/horse.json').then((response) => {
      if (!response.ok) throw Error('tex/horse.json: ' + response.status);
      return response.json();
    }),
    get('horse-c', true),
    get('horse-n'),
    get('horse-h', true),
  ]);
  kit = kitData;
  const LOOK = [
    [[0.034, 0.019, 0.013], 0.42],
    [[0.055, 0.02, 0.014], 0.62],
    [[0.78, 0.47, 0.11], 0.24],
    [[0.4, 0.02, 0.02], 0.6],
    [[0.018, 0.01, 0.008], 0.07],
  ]; // leather, padding, brass, ribbon, eyes
  // Geometry. In the kit: p positions, b bones, w bone weights, i triangles, m normals, u uvs, c look index, n vertex count
  geos = ['body', 'hair', 'tack'].map((partName) => {
    const part = kit[partName],
      geometry = new THREE.BufferGeometry(),
      addAttribute = (attributeName, array, itemSize, normalised) =>
        geometry.setAttribute(
          attributeName,
          new THREE.BufferAttribute(array, itemSize, normalised),
        );
    addAttribute(
      'position',
      Float32Array.from(new Int16Array(raw(part.p)), (v) => v / 12000),
      3,
    );
    addAttribute('skinIndex', new Uint8Array(raw(part.b)), 4);
    addAttribute('skinWeight', new Uint8Array(raw(part.w)), 4, true);
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(raw(part.i)), 1));
    const normals = new Int8Array(raw(part.m)),
      paddedNormals = new Int8Array(part.n * 4);
    for (let i = 0; i < part.n; i++)
      for (let e = 0; e < 3; e++) paddedNormals[i * 4 + e] = normals[i * 3 + e];
    addAttribute('normal', paddedNormals, 4, true);
    if (part.u) addAttribute('uv', new Uint16Array(raw(part.u)), 2, true);
    else {
      const lookIndex = new Uint8Array(raw(part.c)),
        colours = new Uint8Array(part.n * 4),
        uvs = new Float32Array(part.n * 2);
      lookIndex.forEach((look, i) => {
        enc(colours, i * 4, ...LOOK[look][0]);
        uvs[i * 2 + 1] = LOOK[look][1];
      });
      addAttribute('color', colours, 4, true);
      addAttribute('uv', uvs, 2);
    }
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.05, 0.2), 2.1);
    return geometry;
  });
  // Materials: three coats and manes (bay, dark, grey) and the tack
  const coatColour = texture(coat, uv()).rgb,
    brightness = dot(coatColour, vec3(0.3, 0.5, 0.2)),
    pale = smoothstep(
      0.55,
      0.85,
      min(coatColour.r, min(coatColour.g, coatColour.b)).div(
        max(coatColour.r, max(coatColour.g, coatColour.b)).max(0.02),
      ),
    ).mul(smoothstep(0.12, 0.34, brightness)),
    dapple = smoothstep(0.3, 0.75, U.noise.sample(uv().mul(5)).r).oneMinus(),
    hairSample = texture(hair, uv());
  const snow = ({ gN, n2 }) =>
      smoothstep(0.72, 1.05, gN.y.add(n2.sub(0.5).mul(0.7)))
        .mul(U.cover.mul(0.5))
        .mul(0.75),
    sheen = { rim: 1.1, tame: 1.3 };
  const body = (base) =>
      lit(
        { roughness: 0.5 },
        { base, normal: normalMap(texture(bumps, uv())), rough: float(0.5), snow, ...sheen },
      ),
    mane = (base) =>
      lit(
        { roughness: 0.5, alphaTest: 0.4, side: THREE.DoubleSide },
        {
          base: base(dot(hairSample.rgb, vec3(0.3, 0.5, 0.2))),
          alpha: hairSample.a,
          rough: float(0.5),
          ...sheen,
        },
      );
  const bay = blend(coatColour.mul(vec3(0.62, 0.42, 0.32)), coatColour, pale),
    dark = blend(vec3(brightness.mul(0.3)).mul(vec3(1.15, 0.95, 0.85)), coatColour.mul(0.9), pale),
    grey = blend(
      vec3(brightness.mul(blend(1.0, 1.75, dapple)).add(0.02)).mul(vec3(0.95, 0.97, 1)),
      coatColour,
      pale.mul(0.6),
    );
  mats = {
    coats: [body(bay), body(dark), body(grey)],
    manes: [
      mane((brightness) => vec3(0.075, 0.055, 0.045).mul(brightness.mul(2.2).add(0.15))),
      mane((brightness) => vec3(0.06, 0.055, 0.055).mul(brightness.mul(2.2).add(0.15))),
      mane((brightness) => vec3(0.8, 0.8, 0.78).mul(brightness)),
    ],
    tack: lit({ vertexColors: true, roughness: 0.5 }, { base: paint, rough: uv().y, rim: 0.8 }),
  };
}
const LEGS = [
  ['BL', 9, 0, 0],
  ['FL', 3, 0.25, 0.5],
  ['BR', 12, 0.5, 0.5],
  ['FR', 6, 0.75, 1],
]; // name, first bone, when it lands at a walk, and at a trot
/** One horse: skeleton, meshes and gait. */
export class Horse {
  p = Math.random();
  seed = Math.random() * 9;
  sway = 0;
  /** variant picks the coat and mane. */
  constructor(variant) {
    const restPose = kit.bones;
    this.bones = restPose.map((joint, i) => {
      const bone = new THREE.Bone(),
        parentJoint = kit.parent[i] < 0 ? [0, 0, 0] : restPose[kit.parent[i]];
      bone.position.set(
        joint[0] - parentJoint[0],
        joint[1] - parentJoint[1],
        joint[2] - parentJoint[2],
      );
      return bone;
    });
    this.bones.forEach((bone, i) => kit.parent[i] >= 0 && this.bones[kit.parent[i]].add(bone));
    this.o = new THREE.Group();
    this.o.add(this.bones[0]);
    this.o.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    [mats.coats[variant % 3], mats.manes[variant % 3], mats.tack].forEach((material, i) => {
      const mesh = new THREE.SkinnedMesh(geos[i], material);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = geos[i].boundingSphere;
      this.o.add(mesh);
    });
    // Per leg: L1 and L2 are the bone lengths, a1 and a2 their rest angles, y and z the rest positions, was the last phase
    this.legs = LEGS.map(([legName, firstBone, walk, trot]) => {
      const [, y0, z0] = restPose[firstBone],
        [, y1, z1] = restPose[firstBone + 1],
        [, y2, z2] = restPose[firstBone + 2];
      return {
        b: firstBone,
        walk,
        trot,
        front: legName[0] === 'F',
        y0,
        z0,
        y2,
        z2,
        L1: Math.hypot(y1 - y0, z1 - z0),
        L2: Math.hypot(y2 - y1, z2 - z1),
        a1: Math.atan2(z1 - z0, y1 - y0),
        a2: Math.atan2(z2 - z1, y2 - y1),
        was: 0,
      };
    });
  }
  /** Moves the legs for speed v. Returns true when a hoof lands. */
  step(v, time, dt) {
    const pace = Math.abs(v),
      moving = smooth(0.05, 0.7, pace),
      trot = smooth(1.9, 2.8, pace),
      fast = smooth(5, 9, pace),
      bones = this.bones,
      wave = Math.sin,
      clock = time + this.seed,
      duty = mix(mix(0.62, 0.42, trot), 0.27, fast),
      halfStride = mix(0.38, 0.44, trot),
      strideLength = (2 * halfStride) / duty,
      lift = mix(0.13, 0.2, trot);
    let hoofLanded = false;
    // Body bob and pitch
    this.p = (this.p + (v * dt) / strideLength + 1) % 1;
    const cycle = this.p * 6.28318,
      bob =
        moving *
          mix(-0.012 + 0.012 * Math.cos(2 * cycle), -0.03 + 0.032 * wave(2 * cycle + 0.6), trot) -
        0.006 * (1 - moving),
      pitch = moving * mix(0.012, 0.016, trot) * wave(2 * cycle + 1),
      rest = (1 - moving) * smooth(0.2, 0.5, wave(clock * 0.11)); // resting horses tip a hind hoof
    bones[0].position.y = kit.bones[0][1] + bob;
    bones[0].rotation.x = pitch;
    // Legs: place each hoof, then bend the two bones to reach it
    for (const leg of this.legs) {
      const legPhase = (this.p + 1 - (mix(leg.walk, leg.trot, trot) % 1)) % 1;
      if (pace > 0.1 && legPhase < duty && leg.was >= duty) hoofLanded = true;
      leg.was = legPhase;
      let z, y, tip;
      if (legPhase < duty) {
        const u = legPhase / duty;
        z = halfStride * (1 - 2 * u);
        y = 0.05 * smooth(0.72, 1, u);
        tip = 0.55 * smooth(0.72, 1, u);
      } else {
        const u = (legPhase - duty) / (1 - duty),
          eased = u * u * (3 - 2 * u);
        z = halfStride * (2 * eased - 1);
        y =
          0.05 * (1 - smooth(0, 0.4, u)) + lift * wave(Math.PI * u) ** 1.3 * (leg.front ? 1 : 0.8);
        tip =
          mix(0.55, -0.12, smooth(0.35, 0.95, u)) + 0.75 * wave(Math.PI * Math.min(1, u * 1.35));
      }
      const nap = leg.b === 9 ? rest : 0;
      z = leg.z2 + (leg.front ? 0.1 : -0.02) * moving + z * moving + nap * 0.1;
      y = leg.y2 + y * moving + nap * 0.045;
      tip = tip * moving + nap * 0.62;
      const cosPitch = Math.cos(pitch),
        sinPitch = wave(pitch),
        hipOffsetY = leg.y0 - kit.bones[0][1],
        hipOffsetZ = leg.z0 - kit.bones[0][2],
        hipY = bones[0].position.y + hipOffsetY * cosPitch - hipOffsetZ * sinPitch,
        hipZ = kit.bones[0][2] + hipOffsetY * sinPitch + hipOffsetZ * cosPitch,
        dy = y - hipY,
        dz = z - hipZ,
        distance = Math.min(Math.hypot(dy, dz), (leg.L1 + leg.L2) * 0.9995),
        direction = Math.atan2(dz, dy),
        hipAngle = Math.acos(
          clamp((leg.L1 ** 2 + distance * distance - leg.L2 ** 2) / (2 * leg.L1 * distance), -1, 1),
        ),
        upperAngle =
          (direction < 0 ? direction + 6.28318 : direction) + (leg.front ? -hipAngle : hipAngle),
        kneeY = hipY + leg.L1 * Math.cos(upperAngle),
        kneeZ = hipZ + leg.L1 * wave(upperAngle),
        lowerAngle = Math.atan2(z - kneeZ, y - kneeY),
        wrapAngle = (angle) => Math.atan2(wave(angle), Math.cos(angle)),
        upperTurn = wrapAngle(upperAngle - leg.a1),
        lowerTurn = wrapAngle(lowerAngle - leg.a2),
        active = smooth(0, 0.3, Math.max(moving, nap));
      bones[leg.b].rotation.x = (upperTurn - pitch) * active;
      bones[leg.b + 1].rotation.x = wrapAngle(lowerTurn - upperTurn) * active;
      bones[leg.b + 2].rotation.x =
        tip - (bones[leg.b].rotation.x + bones[leg.b + 1].rotation.x + pitch);
    }
    // Head, neck and tail
    const toss = (1 - moving) * smooth(0.93, 1, wave(clock * 0.37)) * wave(clock * 7) * 0.16,
      graze = (1 - moving) * smooth(0.4, 0.8, wave(clock * 0.17 + 2)) * 0.22;
    bones[1].rotation.x =
      -0.05 * trot +
      mix(0.05, 0.02, trot) * moving * wave(2 * cycle + 2) +
      wave(clock * 0.5) * 0.025 +
      graze;
    bones[1].rotation.y = wave(clock * 0.23) * 0.07 * (1 - moving * 0.6);
    bones[2].rotation.x = 0.03 * moving * wave(2 * cycle + 1) + toss - graze * 0.3;
    bones[2].rotation.y = wave(clock * 0.31 + 1) * 0.1 * (1 - moving * 0.7);
    const gust = U.gust.value,
      side = (gust.x * Math.cos(this.ry || 0) - gust.y * wave(this.ry || 0)) * 0.035;
    this.sway += (clamp(side, -0.4, 0.4) - this.sway) * Math.min(1, dt * 3);
    const flick = smooth(0.75, 1, wave(clock * 0.6)) * wave(clock * 6) * 0.3 * (1 - moving);
    bones[15].rotation.set(
      0.16 * trot + 0.3 * fast,
      0,
      this.sway + wave(clock * 1.7) * 0.05 + flick,
    );
    bones[16].rotation.set(
      0.1 * trot + 0.15 * fast,
      0,
      this.sway * 0.8 + wave(clock * 1.7 - 0.8) * 0.09 + flick * 0.9,
    );
    return hoofLanded;
  }
}
