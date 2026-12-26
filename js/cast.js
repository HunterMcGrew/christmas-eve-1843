// The cast: people assembled from shared parts (cast/kit.json), so ninety townsfolk reuse one set of clothes, heads and movements.
// The bodies, faces, hair and tailoring come from MakeHuman and its community (CC0), the cloaks and skirts were draped in Blender, and the walking comes from Quaternius (CC0).
import * as THREE from 'three';
import {
  attribute,
  cross,
  dot,
  float,
  floor,
  fract,
  int,
  ivec2,
  max,
  mix as blend,
  mod,
  normalView,
  normalWorld,
  positionGeometry,
  positionWorld,
  cameraPosition,
  pow,
  normalize,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { rng, pick, clamp, mix, smooth, rgb, Batch, lit, paint, lightAt, shift, U } from './geo.js';
import { LAYER, lay, layerOf, pack, roughOf, tip, weave } from './weave.js';
import { COLS, Drape, LAYERS, NET, Net, ROWS } from './drape.js';

const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 4, 6, 8, 10]; // hips, chest, head, left arm x2, right arm x2, left leg x2, right leg x2, hands, feet
const SKIN = ['#e8b796', '#dfa583', '#efc4a6', '#d9a07c', '#8a5a3c'],
  HAIR = ['#2a1a10', '#4a2c16', '#6e4420', '#a8742e', '#1a1412', '#7a3416'],
  EYES = ['#4a2c18', '#3f5a78', '#5a6b48', '#6a4a26', '#5d7486'];
export const MORPHS = ['open', 'round', 'smile', 'blink', 'up', 'down'];
let kit,
  moves,
  low = false;
const tex = {},
  mats = {},
  cache = new Map();
/** Decodes a base64 string into an ArrayBuffer. i16, u16, u8 and i8 below view the result as typed arrays. */
const bytes = (base64) => {
  const binary = atob(base64),
    buffer = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) buffer[i] = binary.charCodeAt(i);
  return buffer.buffer;
};
const i16 = (base64) => new Int16Array(bytes(base64)),
  u16 = (base64) => new Uint16Array(bytes(base64)),
  u8 = (base64) => new Uint8Array(bytes(base64)),
  i8 = (base64) => new Int8Array(bytes(base64));
/** Unpacks 16-bit integers into numbers, dividing each by unitsPerMetre. */
const metres = (base64, unitsPerMetre) => {
  const raw = i16(base64),
    scaled = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) scaled[i] = raw[i] / unitsPerMetre;
  return scaled;
};

/** Fetches the parts and pictures. Call once before anyone is dressed. */
export async function loadCast(isLow) {
  low = isLow;
  // Picture loader
  const loader = new THREE.TextureLoader(),
    get = async (textureName) => {
      const loaded = await loader.loadAsync(`cast/${textureName}.webp`);
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.flipY = false;
      loaded.anisotropy = low ? 2 : 8;
      tex[textureName] = loaded;
    };
  // The two data files, then the pictures
  [kit, moves] = await Promise.all(
    ['kit', 'moves'].map((fileName) =>
      fetch(`cast/${fileName}.json`).then((response) => {
        if (!response.ok) throw Error(`cast/${fileName}.json: ${response.status}`);
        return response.json();
      }),
    ),
  );
  await Promise.all(
    ['hair', ...Object.keys(kit.skins).map((skinName) => 'skin-' + skinName)].map(get),
  );
  // Unpack the base64 strings into typed arrays, starting with the movements
  for (const moveName in moves) {
    const move = moves[moveName];
    move.q = i16(move.q);
  }
  // The head
  const head = kit.head;
  Object.assign(head, {
    v: u16(head.v),
    uv: u16(head.uv),
    t: u16(head.t),
    kind: u8(head.kind),
    ao: u8(head.ao),
    neck: u8(head.neck),
    chin: u8(head.chin),
    tash: u8(head.tash),
    side: u8(head.side),
    l1: u16(head.l1),
    l2: u16(head.l2),
  });
  // Expressions, spread from the moved points only to every point of the head
  for (const morphName of MORPHS) {
    const morph = head.morphs[morphName],
      movedPoints = u16(morph.i),
      offsets = metres(morph.d, 24000),
      full = new Float32Array(head.n * 3);
    movedPoints.forEach((point, slot) => {
      for (let axis = 0; axis < 3; axis++) full[point * 3 + axis] = offsets[slot * 3 + axis];
    });
    head.morphs[morphName] = full;
  }
  // Lashes, hair and brows
  for (const strip of [head.lash, ...Object.values(head.hair), ...Object.values(head.brows)])
    Object.assign(strip, {
      uv: u16(strip.uv),
      t: u16(strip.t),
      m: i8(strip.m),
      I: u16(strip.I),
      K: u8(strip.K),
      o: metres(strip.o, 24000),
      off: strip.off && u8(strip.off),
    });
  // Skin and face data
  for (const skinData of Object.values(kit.skins)) skinData.c = u8(skinData.c);
  for (const faceData of Object.values(kit.faces)) faceData.p = metres(faceData.p, 24000);
  weave(low);
  materials();
}
/** One garment at one level of detail, unpacked the first time somebody wears it. */
function part(name, lod) {
  const key = name + lod;
  if (cache.has(key)) return cache.get(key);
  // n: point count, p: positions, m: normals, i: triangle indices, s: colour slot, a: shade, b: bone indices, w: bone weights
  const piece = kit.pieces[name][lod],
    unpacked = piece && {
      n: piece.n,
      p: metres(piece.p, 12000),
      m: i8(piece.m),
      i: u16(piece.i),
      s: u8(piece.s),
      a: u8(piece.a),
      b: u8(piece.b),
      w: u8(piece.w),
    };
  cache.set(key, unpacked);
  return unpacked;
}

/* ---------- Materials ---------- */
/** Makes a uniform that takes each object's value from its wearer, object.userData.rig[name]. */
const own = (name, make, type) => {
  const node = uniform(make, type);
  return node.onObjectUpdate(({ object }, self) => {
    const v = object.userData.rig?.[name];
    if (v !== undefined) v.isVector3 || v.isColor ? self.value.copy(v) : (self.value = v);
  });
};
/** Builds the shared materials for distant people, cloth, skin, eyes, hair, brows and beards. */
function materials() {
  const side = THREE.DoubleSide,
    SWAY = own('sway', new THREE.Vector3()),
    TINT = own('tint', new THREE.Color()),
    IRIS = own('iris', new THREE.Color()),
    OUT = own('out', 1),
    swayCoord = uv().x,
    ROUGHNESS = roughOf(uv().y);
  // cloth and hair lean by the wearer's own spring, then ripple along their length
  const SLOT = own('slot', -1),
    HANG = own('hang', new THREE.Vector4()),
    LOCKS = own('locks', new THREE.Vector4());
  const EXPRESSION_A = own('ea', new THREE.Vector3()),
    EXPRESSION_B = own('eb', new THREE.Vector3()),
    EXPRESSION = [
      EXPRESSION_A.x,
      EXPRESSION_A.y,
      EXPRESSION_A.z,
      EXPRESSION_B.x,
      EXPRESSION_B.y,
      EXPRESSION_B.z,
    ]
      .map((weight, index) => attribute('ex' + index, 'vec3').mul(weight))
      .reduce((a, b) => a.add(b)); // the expression on this face
  // Whole numbers of 4 in the first uv say which net a point hangs in (see drape.js). People too far off for a net lean by one spring instead.
  const lean = (netCoord, flutter, isHair, onFace = isHair) => {
    // netCoord carries the net and hang weight, flutter is the ripple strength, isHair uses the hair's own limits, onFace adds the expression
    const layer = isHair ? float(3) : floor(netCoord.div(4)),
      hangWeight = isHair ? netCoord : netCoord.sub(layer.mul(4)),
      swayLength = SWAY.length().toVar(),
      point = positionGeometry,
      ripple = sin(U.time.mul(9).add(point.y.mul(11)).add(point.x.mul(8)))
        .mul(0.6)
        .add(sin(U.time.mul(5.3).sub(point.z.mul(9)).add(point.y.mul(5))).mul(0.4));
    const drift = SWAY.mul(ripple.mul(flutter).add(1)).toVar(),
      outward = normalize(vec3(point.x, 0, point.z).add(1e-4)),
      pressing = dot(drift, outward).min(0),
      spring = drift
        .sub(outward.mul(pressing.mul(0.92)))
        .add(vec3(0, swayLength.mul(0.22), 0))
        .mul(hangWeight);
    const [hangTop, hangEnd] = isHair
        ? [LOCKS.x, LOCKS.y]
        : [
            select(layer.lessThan(1.5), HANG.x, HANG.z),
            select(layer.lessThan(1.5), HANG.y, HANG.w),
          ],
      row = hangTop
        .sub(point.y)
        .div(hangTop.sub(hangEnd).max(0.01))
        .clamp(0, 0.999)
        .mul(ROWS - 1)
        .toVar(),
      column = point.x.atan(point.z).div(6.28319).add(1).fract().mul(COLS).toVar(),
      i = floor(column),
      j = floor(row);
    const at = (a, b) =>
        texture(NET).load(
          ivec2(
            int(mod(i.add(a), COLS).add(j.add(b).mul(COLS))),
            int(SLOT.mul(LAYERS).add(layer).sub(1).max(0)),
          ),
        ).xyz,
      u = column.sub(i),
      v = row.sub(j),
      net = blend(blend(at(0, 0), at(1, 0), u), blend(at(0, 1), at(1, 1), u), v).mul(
        smoothstep(0, isHair ? 0.12 : 0.012, hangWeight),
      );
    const offset = select(SLOT.greaterThan(-0.5).and(layer.greaterThan(0.5)), net, spring);
    return shift(onFace ? EXPRESSION.add(offset) : offset);
  };
  // Shared shading: glow, grain and settled snow
  const glow =
      (strength) =>
      ({ base }) =>
        max(base.sub(1), 0).mul(strength),
    grain = U.noise.sample(positionGeometry.xz.mul(5.3).add(positionGeometry.y)).r,
    dust = ({ gN: geometryNormal }) =>
      OUT.mul(
        smoothstep(0.62, 1.12, geometryNormal.y.add(grain.sub(0.5).mul(0.8)))
          .mul(U.cover.mul(0.8).add(0.2))
          .mul(smoothstep(1.1, 1.3, positionGeometry.y))
          .mul(step(0.58, ROUGHNESS)),
      ); // cloth and hair only: skin is smoother than .58, and snow on a lip looks like a fault
  const fleck = U.noise
    .sample(positionGeometry.xy.add(positionGeometry.zx).mul(3.1))
    .r.mul(0.22)
    .add(U.noise.sample(positionGeometry.zy.add(positionGeometry.xx).mul(vec2(11, 9))).r.mul(0.26))
    .add(0.76); // uneven wool
  // Cloth weave, creases and dye
  const wool = lay(layerOf(uv().y)),
    creaseMap = low ? null : wool.crease(),
    dyeTint = wool.thread.b.sub(0.5).mul(wool.shade).mul(1.5).add(1),
    matte = step(0.58, ROUGHNESS),
    wornDye = creaseMap ? dyeTint.mul(creaseMap.b.sub(0.45).mul(0.45).add(1)) : dyeTint;
  // People in the distance
  mats.far = lit(
    { vertexColors: true, roughness: 0.88, side },
    {
      base: paint.mul(blend(1, dyeTint, matte)),
      snow: dust,
      rim: step(0.58, ROUGHNESS).add(step(0.5, ROUGHNESS).mul(0.3)).min(1),
      tame: 1.4,
      self: glow(1),
    },
  );
  mats.far.positionNode = lean(swayCoord, 0.25);
  // Cloth
  mats.cloth = lit(
    { vertexColors: true, roughness: 0.88, side },
    {
      base: paint.mul(fleck).mul(wornDye),
      rough: ROUGHNESS.add(wool.thread.a.sub(0.5).mul(-0.16)).clamp(0.08, 1),
      normal: tip(
        wool.st,
        wool.thread.rg
          .sub(0.5)
          .mul(wool.bump)
          .mul(1.5)
          .add(creaseMap ? creaseMap.rg.sub(0.5).mul(0.9) : 0),
      ),
      snow: dust,
      rim: 1,
      tame: 1.4,
      self: glow(1),
    },
  );
  mats.cloth.positionNode = lean(swayCoord, 0.3);
  // Skin: wrinkles read from its own picture, pores over them, an oily forehead and nose, wet lips, and cheeks, noses and ears nipped by the cold.
  const skin = (skinName) => {
    const skinMap = tex['skin-' + skinName],
      mean = vec3(...kit.skins[skinName].mean),
      point = positionGeometry,
      inMouth = step(1, uv().y),
      skinUv = vec2(uv().x, uv().y.sub(inMouth)),
      texel = texture(skinMap, skinUv).toVar(),
      blobAt = (x, y, z, radius) =>
        smoothstep(radius, radius * 0.25, point.sub(vec3(x, y, z)).length()),
      cheeks = blobAt(0.045, -0.004, 0.1, 0.042).add(blobAt(-0.045, -0.004, 0.1, 0.042)),
      nose = blobAt(0, 0, 0.148, 0.03),
      ears = smoothstep(0.062, 0.076, point.x.abs())
        .mul(smoothstep(0.075, 0.05, point.y))
        .mul(smoothstep(-0.03, -0.01, point.y)),
      cold = cheeks.mul(0.55).add(nose.mul(0.75)).add(ears.mul(0.6)).min(1);
    const pores = lay(float(LAYER.skin)),
      lips = smoothstep(0.34, 0.2, texel.g.div(texel.r.max(0.02)))
        .mul(smoothstep(0.035, 0.02, point.x.abs()))
        .mul(smoothstep(0.02, 0.008, point.y.add(0.032).abs())),
      oil = blobAt(0, 0.085, 0.12, 0.06).mul(0.7).add(nose),
      blotch = U.noise.sample(point.xy.mul(7).add(point.z.mul(3))).r.sub(0.5);
    const base = pow(texel.rgb.div(mean), 1.35)
      .mul(mean)
      .mul(TINT)
      .mul(paint)
      .mul(0.86)
      .mul(blend(vec3(1), vec3(1.12, 0.8, 0.76), cold.mul(0.8)))
      .mul(blend(vec3(1), vec3(1.05, 0.93, 0.9), blotch.mul(1.6)))
      .mul(pores.thread.b.sub(0.5).mul(0.3).add(1))
      .mul(inMouth.mul(-0.6).add(1)); // little light gets into a mouth
    const texelStep = 1.6,
      heightAt = low
        ? null
        : (x, y) =>
            texture(skinMap, skinUv.add(vec2((x / 728) * texelStep, (y / 1536) * texelStep))).g,
      slope = low ? null : vec2(texel.g.sub(heightAt(1, 0)), texel.g.sub(heightAt(0, 1))).mul(3.4),
      closeUp = smoothstep(5, 2.2, positionWorld.sub(cameraPosition).length());
    const material = lit(
      { vertexColors: true, roughness: 0.52 },
      {
        base,
        rough: blend(blend(float(0.56), 0.38, oil.min(1)), 0.42, lips)
          .sub(pores.thread.b.sub(0.5).mul(0.14))
          .clamp(0.2, 0.8)
          .max(inMouth),
        rim: smoothstep(0.3, 0.75, paint.r).mul(0.5),
        tame: 4,
        ...(low
          ? {}
          : {
              normal: normalize(
                tip(uv(), slope.mul(closeUp))
                  .add(tip(pores.st, pores.thread.rg.sub(0.5).mul(0.75).mul(closeUp)))
                  .mul(0.5),
              ),
            }),
        self: ({ base }) => {
          const viewDir = normalize(cameraPosition.sub(positionWorld)),
            lamp = lightAt(positionWorld.xz),
            edge = float(1).sub(max(dot(viewDir, normalWorld), 0));
          return base
            .mul(vec3(1, 0.28, 0.16))
            .mul(lamp.div(lamp.g.mul(2.4).add(1)))
            .mul(edge.mul(0.5).add(0.12).add(ears.mul(0.25)));
        },
      },
    ); // blood under the skin warms its edges, and light comes through the ears
    material.positionNode = shift(EXPRESSION);
    return material;
  };
  mats.skin = Object.fromEntries(Object.keys(kit.skins).map((n) => [n, skin(n)]));
  // Eyes
  const eyeDir = normalize(positionGeometry),
    radius = eyeDir.xy.length(),
    streak = fract(sin(floor(eyeDir.y.atan(eyeDir.x).mul(14)).mul(127.1)).mul(437.5)),
    iris = IRIS.mul(streak.mul(0.5).add(0.7))
      .mul(smoothstep(0.12, 0.4, radius).mul(0.7).add(0.6))
      .mul(smoothstep(0.36, 0.43, radius).oneMinus().mul(0.75).add(0.25)),
    sclera = vec3(0.46, 0.41, 0.38).mul(smoothstep(0.42, 0.85, radius).mul(-0.62).add(1));
  mats.eye = lit(
    { roughness: 0.12 },
    {
      base: blend(
        blend(vec3(0.006), iris, smoothstep(0.15, 0.19, radius)),
        sclera,
        smoothstep(0.42, 0.46, radius),
      ).mul(smoothstep(0.62, 0.1, eyeDir.y).mul(0.65).add(0.35)),
      rough: float(0.12),
      self: () => {
        const lamp = lightAt(positionWorld.xz),
          glintPoint = normalView.xy;
        return smoothstep(0.075, 0.035, glintPoint.sub(vec2(-0.2, 0.3)).length())
          .mul(lamp.mul(1.8).add(vec3(0.1, 0.12, 0.17)))
          .add(
            smoothstep(0.05, 0.02, glintPoint.sub(vec2(0.26, 0.12)).length()).mul(lamp.mul(0.9)),
          );
      },
    },
  ); // two lamplight glints
  // Hair
  const hairTexel = texture(tex.hair, uv());
  mats.hair = lit(
    { vertexColors: true, roughness: 0.55, side, alphaTest: 0.42 },
    {
      base: hairTexel.r.mul(hairTexel.r).mul(3.2).mul(paint),
      alpha: hairTexel.a,
      rough: float(0.52),
      rim: 0.8,
      tame: 1.6,
      snow: ({ gN: geometryNormal, n2 }) =>
        OUT.mul(smoothstep(0.8, 1, geometryNormal.y))
          .mul(n2)
          .mul(U.cover)
          .mul(0.5),
    },
  );
  mats.hair.positionNode = lean(attribute('sway', 'float'), 0.55, true);
  // Brows and lashes
  mats.fine = lit(
    {
      vertexColors: true,
      roughness: 0.6,
      side,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    },
    {
      base: hairTexel.r.mul(hairTexel.r).mul(3.2).mul(paint),
      alpha: smoothstep(0.08, 0.8, hairTexel.a),
    },
  );
  mats.fine.positionNode = shift(EXPRESSION); // brows and lashes are blended, too fine to cut out
  // Beard and whiskers
  const root = attribute('root', 'vec4'),
    cell = floor(root.xyz.mul(vec3(720, 340, 720))),
    strandHash = fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))).mul(43758.5));
  mats.beard = lit(
    { vertexColors: true, roughness: 0.8, side, alphaTest: 0.5 },
    {
      base: paint.mul(strandHash.mul(0.7).add(0.6)),
      alpha: step(root.w, strandHash),
      rough: float(0.75),
      rim: 0.6,
    },
  );
  mats.beard.positionNode = lean(uv().x, 0.22, false, true);
}

/* ---------- Dressing ---------- */
/** Writes colour r, g, b into four bytes of colours starting at offset. The fourth byte holds the brightness scale. */
export const enc = (colours, offset, r, g, b) => {
  const scaleByte = Math.min(255, Math.ceil((Math.max(1, r, g, b) / 16) * 255)),
    scale = (scaleByte / 255) * 16;
  colours[offset] = Math.sqrt(Math.max(0, r) / scale) * 255;
  colours[offset + 1] = Math.sqrt(Math.max(0, g) / scale) * 255;
  colours[offset + 2] = Math.sqrt(Math.max(0, b) / scale) * 255;
  colours[offset + 3] = scaleByte;
}; // the packed colour that geo.js calls paint
const GAIN = [1, 1.5, 1.3, 1.1, 1, 1.6, 1.3, 1.4, 1.2, 1, 1, 1.35, 1, 1, 1, 1]; // dark wool still has to read by lamplight, by slot
const ROUGH = {
  boots: 0.42,
  brass: 0.3,
  skin: 0.5,
  gloves: 0.62,
  cravat: 0.7,
  shirt: 0.75,
  dark: 0.5,
};
/** How far the wind can carry a point of each garment. */
const SWAY = {
  f_skirt: (y) => ((1 - y) / 1) ** 2 * 0.42,
  f_skirt_poor: (y) => ((1 - y) / 1) ** 2 * 0.42,
  f_skirt_child: (y) => ((1 - y) / 0.6) ** 2 * 0.3,
  f_apron: (y) => ((1 - y) / 1) ** 2 * 0.42,
  m_tails: (y) => (clamp(1.03 - y, 0, 1) / 0.5) ** 1.6 * 0.5,
  m_great: (y) => (clamp(1.03 - y, 0, 1) / 0.73) ** 1.6 * 0.62,
  m_cape: (y) => (clamp(1.36 - y, 0, 1) / 0.3) ** 1.5 * 0.42,
  f_shawl: (y) => (clamp(1.36 - y, 0, 1) / 0.36) ** 1.5 * 0.4,
  f_cloak: (y) => (clamp(1.3 - y, 0, 2) / 1.2) ** 1.4 * 0.85,
};
const NETS = {
    f_skirt: 1,
    f_skirt_poor: 1,
    f_skirt_child: 1,
    f_apron: 1,
    m_tails: 1,
    m_great: 1,
    m_cape: 2,
    f_shawl: 2,
    f_cloak: 2,
  },
  TOP = { f_shawl: 1.36, m_cape: 1.36, f_cloak: 1.3, m_tails: 1.03, m_great: 1.03 }; // which net each garment hangs in, and the height it hangs from
/** Joins several meshes (n, p, m, c, u, b, w, i) into one BufferGeometry. */
class Merge {
  parts = [];
  n = 0;
  t = 0;
  add(mesh) {
    this.parts.push(mesh);
    this.n += mesh.n;
    this.t += mesh.i.length;
  }
  geometry() {
    // n: point count, p: positions, m: normals, c: colours, u: uvs, b: bone indices, w: bone weights, i: triangle indices
    const count = this.n,
      positions = new Float32Array(count * 3),
      normals = new Int8Array(count * 4),
      colours = new Uint8Array(count * 4),
      uvs = new Float32Array(count * 2),
      boneIndex = new Uint8Array(count * 4),
      boneWeight = new Uint8Array(count * 4),
      triangles = new Uint16Array(this.t);
    if (count > 65535) throw Error('too many points on one person');
    let pointOffset = 0,
      indexOffset = 0;
    for (const mesh of this.parts) {
      positions.set(mesh.p, pointOffset * 3);
      normals.set(mesh.m, pointOffset * 4);
      colours.set(mesh.c, pointOffset * 4);
      uvs.set(mesh.u, pointOffset * 2);
      boneIndex.set(mesh.b, pointOffset * 4);
      boneWeight.set(mesh.w, pointOffset * 4);
      for (let e = 0; e < mesh.i.length; e++) triangles[indexOffset++] = mesh.i[e] + pointOffset;
      pointOffset += mesh.n;
    }
    const geometry = new THREE.BufferGeometry(),
      buffer = (array, itemSize, normalised) =>
        new THREE.BufferAttribute(array, itemSize, normalised);
    geometry.setAttribute('position', buffer(positions, 3));
    geometry.setAttribute('normal', buffer(normals, 4, true));
    geometry.setAttribute('color', buffer(colours, 4, true));
    geometry.setAttribute('uv', buffer(uvs, 2));
    geometry.setAttribute('skinIndex', buffer(boneIndex, 4));
    geometry.setAttribute('skinWeight', buffer(boneWeight, 4, true));
    geometry.setIndex(buffer(triangles, 1));
    return geometry;
  }
}
/** Works out who somebody is and what they wear. spec is a wardrobe entry. */
function designPerson(spec, seed) {
  // Who they are: skin, hair and face, then the face picture tinted towards the skin colour
  const random = rng(seed),
    sex = spec.f ? 'f' : 'm',
    dark = spec.skin === '#8a5a3c' || (!spec.skin && random() < 0.07);
  spec.skin ??= dark ? '#8a5a3c' : pick(random, SKIN.slice(0, 4));
  spec.hair ??= spec.old ? '#c4beb4' : dark ? '#1a1412' : pick(random, HAIR);
  const faceName =
      spec.face ||
      (dark && !spec.child
        ? spec.f
          ? 'f6'
          : 'm8'
        : spec.child
          ? pick(random, spec.f ? ['g1', 'g2'] : ['b1', 'b2'])
          : spec.old
            ? spec.f
              ? 'f5'
              : 'm7'
            : spec.fat > 1.1
              ? spec.f
                ? 'f4'
                : 'm5'
              : pick(
                  random,
                  spec.f ? ['f1', 'f2', 'f3', 'f1', 'f2', 'f4'] : ['m1', 'm2', 'm3', 'm4', 'm6'],
                )),
    faceData = kit.faces[faceName],
    skinData = kit.skins[faceData.skin],
    wantedSkin = rgb(spec.skin),
    tint = skinData.mean.map((average, i) =>
      clamp(mix(1, wantedSkin[i] / average, dark ? 0.35 : 0.55), 0.45, 1.5),
    ),
    flesh = skinData.mean.map((average, i) => average * tint[i]);
  // Colour for each slot
  const slotColours = Array(16).fill([0.2, 0.2, 0.2]),
    setColours = (bySlotName) => {
      for (const slotName in bySlotName)
        slotColours[kit.slots[slotName]] = Array.isArray(bySlotName[slotName])
          ? bySlotName[slotName]
          : rgb(bySlotName[slotName]);
    },
    poor = spec.poor,
    old = spec.old,
    great = spec.great && !spec.jacket,
    wear = [];
  setColours({
    skin: flesh,
    coat: spec.coat,
    vest: spec.vest || '#6a2a24',
    shirt: poor ? '#6b6152' : '#e4ddcd',
    cravat: spec.cravat || '#efe9dc',
    legs: spec.f ? '#cfc6b6' : spec.legs || '#2a2826',
    boots: spec.boots || '#17120f',
    skirt: spec.skirt || spec.coat,
    trim: spec.trim || rgb(spec.skirt || spec.coat, 1.9),
    hair: spec.hair,
    gloves: spec.gloves || flesh,
    shawl: spec.shawl || '#555',
    apron: '#d9d3c4',
    brass: '#d8b050',
    dark: '#0c0a0a',
  });
  // Which garments they wear
  if (spec.f) {
    wear.push('f_bodice', 'f_shirt', 'f_buttons');
    if (!poor) wear.push('f_cameo');
    const skirt = spec.child ? 'f_skirt_child' : poor ? 'f_skirt_poor' : 'f_skirt';
    wear.push(skirt);
    if (kit.pieces[skirt + '_band']) wear.push(skirt + '_band');
    if (spec.child) wear.push('m_legs');
    if (spec.apron) wear.push('f_apron');
    if (spec.shawl) wear.push(spec.cloak ? 'f_cloak' : 'f_shawl');
    wear.push('m_boots', 'f_hands');
  } else {
    const cut = great || random() < 0.4 ? 'db' : 'sb';
    wear.push(
      'm_coat_' + cut,
      'm_shirt_' + cut,
      'm_buttons_' + cut,
      'm_legs',
      'm_boots',
      'm_hands',
    );
    if (!spec.jacket) wear.push(great ? 'm_great' : 'm_tails');
    if (spec.cape) wear.push('m_cape');
    if (!spec.scarf && !poor) wear.push('m_cravat');
  }
  // Hair style
  const hairStyle = spec.bald
      ? null
      : spec.f
        ? spec.child
          ? 'long'
          : 'tied'
        : old || spec.sleek
          ? 'sleek'
          : pick(random, ['short', 'fringe', 'sleek']),
    head = kit.head;
  // Measure the head at ear and forehead height, so hats fit
  let earWidth = 0,
    foreheadWidth = 0,
    minZ = 9,
    maxZ = -9;
  for (let i = 0; i < head.n; i++) {
    const y = faceData.p[i * 3 + 1];
    if (y > -0.02 && y < 0.1 && !head.kind[i])
      earWidth = Math.max(earWidth, Math.abs(faceData.p[i * 3]));
    if (y > 0.1 && y < 0.14 && !head.kind[i]) {
      foreheadWidth = Math.max(foreheadWidth, Math.abs(faceData.p[i * 3]));
      minZ = Math.min(minZ, faceData.p[i * 3 + 2]);
      maxZ = Math.max(maxZ, faceData.p[i * 3 + 2]);
    }
  }
  return {
    s: spec,
    seed,
    sex,
    face: faceName,
    F: faceData,
    S: skinData,
    tint,
    flesh,
    col: slotColours,
    wear,
    style: hairStyle,
    rest: kit.rest[sex],
    fat: spec.fat || 1,
    brow: pick(random, ['001', '006', '009']),
    iris: spec.eye || pick(random, EYES),
    hat: { w: foreheadWidth, ear: earWidth, z: (minZ + maxZ) / 2, d: (maxZ - minZ) / 2 },
    beard: spec.beard > 1 ? 0.055 : spec.beard ? 0.02 : 0,
    whisk: spec.whiskers ? 0.013 : 0,
    props: rng(seed + 1),
  };
}
/** What each garment is cut from. Coats, trousers and skirts vary from person to person. */
function cloths(design) {
  const random = rng(design.seed + 3),
    fabric = LAYER,
    poor = design.s.poor,
    bySlot = {};
  const fabricFor = {
    skin: fabric.skin,
    coat: poor ? fabric.felt : pick(random, [fabric.herring, fabric.felt, fabric.herring]),
    vest: poor ? fabric.linen : pick(random, [fabric.brocade, fabric.check, fabric.brocade]),
    shirt: fabric.linen,
    cravat: fabric.linen,
    legs: design.s.f
      ? fabric.linen
      : poor
        ? fabric.felt
        : pick(random, [fabric.stripe, fabric.check, fabric.herring]),
    boots: fabric.leather,
    skirt: poor
      ? fabric.linen
      : pick(random, [fabric.check, fabric.brocade, fabric.stripe, fabric.check]),
    trim: fabric.linen,
    hair: fabric.felt,
    gloves: design.s.gloves ? fabric.leather : fabric.skin,
    shawl: fabric.knit,
    scarf: fabric.knit,
    apron: fabric.linen,
    brass: fabric.felt,
    dark: fabric.felt,
  };
  for (const slotName in kit.slots)
    bySlot[kit.slots[slotName]] = fabricFor[slotName] ?? fabric.felt;
  return bySlot;
}
/** How much wider than normal a body of this build is at height y. */
const bulge = (design, y) => 1 + (design.fat - 1) * Math.exp(-(((y - 1.12) / 0.24) ** 2));
/** One garment fitted to this person, with their colours, fabrics and sway. Null if the kit has no such piece. */
function garment(design, name, lod) {
  const piece = part(name, lod);
  if (!piece) return null;
  const { n: count } = piece,
    positions = new Float32Array(piece.p),
    normals = new Int8Array(count * 4),
    colours = new Uint8Array(count * 4),
    uvs = new Float32Array(count * 2),
    swayAt = SWAY[name.replace('_band', '')],
    slotNames = Object.keys(kit.slots),
    fabrics = (design.cut ??= cloths(design)),
    isGirl = design.s.child && design.s.f;
  // Build, hem and shoulder adjustments, then colour and fabric for each point
  for (let i = 0; i < count; i++) {
    if (design.fat !== 1 && Math.abs(positions[i * 3]) < 0.24) {
      let armWeight = 0;
      for (let influence = 0; influence < 4; influence++)
        if (piece.b[i * 4 + influence] > 2 && piece.b[i * 4 + influence] < 7)
          armWeight += piece.w[i * 4 + influence] / 255;
      const widen = 1 + (bulge(design, positions[i * 3 + 1]) - 1) * (1 - armWeight);
      positions[i * 3] *= widen;
      positions[i * 3 + 2] *= widen;
    }
    if (isGirl && name === 'm_legs') {
      const slim = 1 - 0.4 * clamp((positions[i * 3 + 1] - 0.42) / 0.1, 0, 1),
        legCentre = Math.sign(positions[i * 3]) * 0.104;
      positions[i * 3] = legCentre + (positions[i * 3] - legCentre) * slim;
      positions[i * 3 + 2] = 0.03 + (positions[i * 3 + 2] - 0.03) * slim;
    } // slimmer inside the hem
    if (name === 'f_shawl') {
      const push = (clamp((positions[i * 3 + 1] - 1.27) / 0.06, 0, 1) * 0.014) / 127;
      for (let e = 0; e < 3; e++) positions[i * 3 + e] += piece.m[i * 3 + e] * push;
    } // clear of the coat's shoulder
    normals[i * 4] = piece.m[i * 3];
    normals[i * 4 + 1] = piece.m[i * 3 + 1];
    normals[i * 4 + 2] = piece.m[i * 3 + 2];
    const slot = piece.s[i],
      colour = design.col[slot],
      shade = (piece.a[i] / 204) * GAIN[slot];
    enc(colours, i * 4, colour[0] * shade, colour[1] * shade, colour[2] * shade);
    uvs[i * 2] = swayAt ? swayAt(positions[i * 3 + 1]) + 4 * NETS[name.replace('_band', '')] : 0;
    uvs[i * 2 + 1] = pack(ROUGH[slotNames[slot]] || 0.9, fabrics[slot]);
  }
  const triangles =
    isGirl && name === 'm_legs'
      ? piece.i.filter((_, k) => {
          const first = k - (k % 3);
          return (
            Math.max(
              positions[piece.i[first] * 3 + 1],
              positions[piece.i[first + 1] * 3 + 1],
              positions[piece.i[first + 2] * 3 + 1],
            ) < 0.54
          );
        })
      : piece.i; // stockings stop inside the skirt, so they cannot come through it
  return {
    n: count,
    p: positions,
    m: normals,
    c: colours,
    u: uvs,
    b: piece.b,
    w: piece.w,
    i: triangles,
  };
}
/** Moves a point of a hat outside the wearer's own skin and hair. Points are measured from the head joint. */
function shell(design) {
  const head = kit.head,
    facePoints = design.F.p,
    mouthOpen = head.morphs[MORPHS[0]],
    centreY = 0.07,
    centreZ = design.hat.z,
    BINS_AROUND = 40,
    BINS_DOWN = 20,
    farthest = new Float32Array(BINS_AROUND * BINS_DOWN),
    binOf = (x, y, z, distance) => [
      Math.floor((Math.atan2(x, z) / 6.28319 + 0.5) * BINS_AROUND) % BINS_AROUND,
      Math.min(
        BINS_DOWN - 1,
        Math.floor((Math.acos(clamp(y / distance, -1, 1)) / 3.14159) * BINS_DOWN),
      ),
    ];
  const add = (x, y, z) => {
    if (y < -0.045) return;
    y -= centreY;
    z -= centreZ;
    const distance = Math.hypot(x, y, z),
      [u, v] = binOf(x, y, z, distance);
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++) {
        const row = v + b;
        if (row >= 0 && row < BINS_DOWN) {
          const cell = row * BINS_AROUND + ((u + a + BINS_AROUND) % BINS_AROUND);
          farthest[cell] = Math.max(farthest[cell], distance);
        }
      }
  };
  for (let i = 0; i < head.n; i++)
    if (!head.kind[i]) {
      add(facePoints[i * 3], facePoints[i * 3 + 1], facePoints[i * 3 + 2]);
      add(
        facePoints[i * 3] + mouthOpen[i * 3] * 0.8,
        facePoints[i * 3 + 1] + mouthOpen[i * 3 + 1] * 0.8,
        facePoints[i * 3 + 2] + mouthOpen[i * 3 + 2] * 0.8,
      );
    }
  if (design.style) {
    const hairGeometry = locks(design),
      hairPoints = hairGeometry.attributes.position.array;
    for (let i = 0; i < hairPoints.length; i += 3)
      add(hairPoints[i], hairPoints[i + 1], hairPoints[i + 2]);
    hairGeometry.dispose();
  }
  return (x, y, z) => {
    const relY = y - centreY,
      relZ = z - centreZ,
      distance = Math.hypot(x, relY, relZ);
    if (distance < 0.01) return [x, y, z];
    const [u, v] = binOf(x, relY, relZ, distance),
      scale = Math.max(
        1,
        Math.min(farthest[v * BINS_AROUND + u] + 0.005, distance + 0.06) / distance,
      );
    return [x * scale, relY * scale + centreY, relZ * scale + centreZ];
  };
}
/** Where the chin ends, and how wide the jaw and neck are at any height and depth, with the mouth open. */
function jaw(design) {
  const head = kit.head,
    facePoints = design.F.p,
    mouthOpen = head.morphs[MORPHS[0]],
    points = [];
  for (let i = 0; i < head.n; i++)
    if (!head.kind[i])
      points.push([
        facePoints[i * 3] + mouthOpen[i * 3] * 0.8,
        facePoints[i * 3 + 1] + mouthOpen[i * 3 + 1] * 0.8,
        facePoints[i * 3 + 2] + mouthOpen[i * 3 + 2] * 0.8,
      ]);
  let chin = null;
  for (const point of points)
    if (
      Math.abs(point[0]) < 0.012 &&
      point[1] < -0.02 &&
      (!chin || point[2] - point[1] > chin[2] - chin[1])
    )
      chin = point;
  return {
    y: chin[1],
    z: chin[2],
    wide: (y, z) => {
      let halfWidth = 0;
      for (const point of points)
        if (Math.abs(point[1] - y) < 0.012 && Math.abs(point[2] - z) < 0.014)
          halfWidth = Math.max(halfWidth, Math.abs(point[0]));
      return halfWidth;
    },
  };
}
/** For test-heads.html: the hat and the bare skin of the head as plain triangles. */
export function kitOf(design) {
  const extraParts = extras(design, 1),
    headJoint = design.rest[2],
    head = kit.head,
    headEnd = extraParts.head,
    hat = {
      p: extraParts.p.map((v, k) => v - headJoint[k % 3]),
      i: extraParts.i.filter((_, k) => {
        const first = k - (k % 3);
        return extraParts.i[first] < headEnd;
      }),
    },
    i = [];
  for (let t = 0; t < head.t.length; t += 3) {
    const corners = [0, 1, 2].map((corner) => head.v[head.t[t + corner]]);
    if (!head.kind[corners[0]]) i.push(...corners);
  }
  return { hat, skin: { p: design.F.p, i } };
}
/** Hats, scarves and things in the hands are still modelled in code. */
function extras(design, detail) {
  // mark() is the point count so far, fit() moves every point from a given index on
  const spec = design.s,
    random = rng(design.seed + 2),
    batch = Object.assign(new Batch(undefined, true), { q: detail }),
    headY = 1.608,
    restPose = design.rest,
    mark = () => batch.p.length / 3,
    fit = (from, move) => {
      for (let i = from; i < mark(); i++) {
        const moved = move(batch.p[i * 3], batch.p[i * 3 + 1], batch.p[i * 3 + 2]);
        batch.p[i * 3] = moved[0];
        batch.p[i * 3 + 1] = moved[1];
        batch.p[i * 3 + 2] = moved[2];
      }
    };
  // Hats: top hat, cap
  batch.bone = 2;
  const hatKind = spec.hat,
    brimY = headY + 0.062,
    hatColour = spec.hatC;
  if (hatKind === 'top')
    batch.lathe(
      0,
      -0.006,
      [
        [0.098, brimY - 0.012],
        [0.152, brimY + 0.01],
        [0.155, brimY + 0.016],
        [0.103, brimY + 0.012],
        [0.097, brimY + 0.05],
        [0.096, brimY + 0.13],
        [0.106, brimY + 0.2 * (spec.tall || 1)],
        [0.1, brimY + 0.206 * (spec.tall || 1)],
        [0, brimY + 0.206 * (spec.tall || 1)],
      ],
      (u, v) => (v > 0.42 && v < 0.55 ? rgb(spec.band || '#3a3030') : rgb(hatColour || '#121216')),
      24,
      { sz: 1.12 },
    );
  if (hatKind === 'cap') {
    batch.grid(
      20,
      7,
      (u, v) => {
        const angle = u * 6.28319,
          lift = v * 1.5708,
          puff = 1.2 + 0.14 * Math.sin(lift * 2);
        return [
          Math.sin(angle) * Math.cos(lift) * 0.084 * puff,
          brimY - 0.01 + Math.sin(lift) * 0.088,
          Math.cos(angle) * Math.cos(lift) * 0.098 * puff - 0.008,
        ];
      },
      hatColour || '#3a3228',
    );
    batch.loft(
      [
        [-0.06, brimY - 0.006, 0.085, 0.022, 0.006],
        [0, brimY - 0.006, 0.125, 0.024, 0.006],
        [0.06, brimY - 0.006, 0.085, 0.022, 0.006],
      ],
      hatColour || '#3a3228',
      8,
      { right: [0, 0, 1] },
    );
  }
  // Bonnet, as [z, radius] rings from back to front
  const brimProfile = [
    [-0.135, 0.004],
    [-0.132, 0.055],
    [-0.115, 0.088],
    [-0.07, 0.108],
    [0, 0.113],
    [0.05, 0.118],
    [0.09, 0.133],
    [0.125, 0.154],
  ];
  if (hatKind === 'bonnet') {
    const bonnetColour = hatColour || '#5a2430'; // a crown at the back and a brim that frames the face, straight down past the ears and open under the chin
    batch.grid(
      38,
      brimProfile.length - 1,
      (u, v) => {
        const angle = (u - 0.5) * 4.9,
          [z, radius] = brimProfile[Math.round(v * (brimProfile.length - 1))],
          turn = Math.min(Math.abs(angle), 1.571),
          droop = Math.max(0, Math.abs(angle) - 1.1);
        return [
          Math.sign(angle) * Math.sin(turn) * radius * 0.95,
          headY + 0.02 + (Math.cos(turn) - Math.max(0, Math.abs(angle) - 1.571)) * radius * 1.06,
          z - droop * 0.06 * Math.max(0, v - 0.3),
        ];
      },
      (u, v) =>
        v > 0.95 ? rgb(bonnetColour, 1.6) : rgb(bonnetColour, 0.85 + 0.25 * Math.sin(u * 60) ** 2),
      { open: true },
    );
  }
  // Mob cap, hood and nightcap
  if (hatKind === 'mob')
    batch.grid(
      24,
      8,
      (u, v) => {
        const angle = u * 6.28319,
          lift = v * 1.5708,
          flare = v < 0.15 ? 1.25 + 0.06 * Math.sin(angle * 14) : 1.17;
        return [
          Math.sin(angle) * Math.cos(lift) * 0.084 * flare,
          headY + 0.035 + Math.sin(lift) * 0.115 - (v < 0.1 ? 0.02 : 0),
          Math.cos(angle) * Math.cos(lift) * 0.1 * flare - 0.014,
        ];
      },
      '#e9e4d8',
    );
  if (hatKind === 'hood')
    batch.loft(
      [
        [0, headY - 0.13, -0.05, 0.11, 0.1],
        [0, headY - 0.04, -0.03, 0.112, 0.118],
        [0, headY + 0.06, -0.02, 0.108, 0.118],
        [0, headY + 0.13, -0.03, 0.06, 0.07],
        [0, headY + 0.15, -0.035, 0.001],
      ],
      hatColour,
      20,
      { arc: [0.62, 5.66] },
    );
  if (hatKind === 'night') {
    batch.grid(
      18,
      6,
      (u, v) => {
        const angle = u * 6.28319,
          lift = v * 1.4;
        return [
          Math.sin(angle) * Math.cos(lift) * 0.092,
          brimY - 0.02 + Math.sin(lift) * 0.1,
          Math.cos(angle) * Math.cos(lift) * 0.108 - 0.008,
        ];
      },
      hatColour,
    );
    batch.lathe(
      0,
      -0.008,
      [
        [0.094, brimY - 0.03],
        [0.102, brimY - 0.01],
        [0.096, brimY + 0.008],
      ],
      rgb(hatColour, 1.5),
      16,
      { sz: 1.15 },
    );
  }
  // Fit the hat to this head
  {
    const headSize = design.hat,
      wrapsEars = spec.hat === 'bonnet' || spec.hat === 'hood' || spec.hat === 'mob',
      scaleX = Math.max(headSize.w / 0.072, wrapsEars ? headSize.ear / 0.097 : 0),
      scaleZ = headSize.d / 0.088,
      crownY = restPose[2][1] + 0.172;
    const onHead = (x, y, z) => [
      x * scaleX,
      y - 1.72 + crownY + 0.004,
      z * scaleZ + headSize.z + restPose[2][2],
    ];
    fit(0, onHead);
    if (hatKind) {
      const clearHead = shell(design);
      fit(0, (x, y, z) => {
        const moved = clearHead(x, y - restPose[2][1], z - restPose[2][2]);
        return [moved[0], moved[1] + restPose[2][1], moved[2] + restPose[2][2]];
      });
    }
    // Bonnet ribbons, bow and flowers
    if (hatKind === 'bonnet') {
      const bonnetColour = hatColour || '#5a2430',
        jawLine = jaw(design),
        fromHead = (x, y, z) => [x, y + restPose[2][1], z + restPose[2][2]],
        strapPoints = [];
      for (let k = -8; k <= 8; k++) {
        const t = Math.abs(k) / 8,
          y = mix(jawLine.y - 0.012, 0.012, t ** 1.7),
          z = mix(jawLine.z - 0.02, 0.012, t);
        strapPoints.push([
          ...fromHead(
            Math.sign(k) * Math.max(jawLine.wide(y, z) + 0.007, Math.sin(t * 1.571) * 0.05),
            y,
            z,
          ),
          0.01,
          0.0025,
        ]);
      }
      batch.loft(strapPoints, rgb(bonnetColour, 1.7), 6, { right: [0, 0, 1] });
      for (const side of [-1, 1]) {
        batch.sph(
          ...fromHead(side * 0.026, jawLine.y - 0.022, jawLine.z - 0.004),
          0.026,
          0.014,
          0.011,
          rgb(bonnetColour, 1.7),
          12,
          8,
        );
        batch.box(
          ...fromHead(side * 0.014, jawLine.y - 0.1, jawLine.z - 0.002),
          0.014,
          0.076,
          0.005,
          rgb(bonnetColour, 1.6),
          '',
        );
      }
      for (const [angle, z, size, colour] of [
        [0.72, 0.0, 0.027, spec.trim || '#e8d8c0'],
        [1.12, 0.02, 0.021, '#8a1a24'],
      ]) {
        const radius = 0.121;
        batch.sph(
          ...onHead(
            Math.sin(angle) * (radius * 0.95 + size),
            headY + 0.02 + Math.cos(angle) * (radius * 1.06 + size),
            z,
          ),
          size,
          size,
          size,
          colour,
          16,
          10,
        );
      }
    }
  }
  // Hair bun
  if (
    spec.f &&
    !spec.child &&
    !spec.bald &&
    !(hatKind === 'bonnet' || hatKind === 'hood' || hatKind === 'mob')
  ) {
    batch.sph(
      0,
      restPose[2][1] + 0.085,
      restPose[2][2] + design.hat.z - design.hat.d - 0.012,
      0.046,
      0.042,
      0.034,
      (u, v) => rgb(spec.hair, 0.7 + 0.4 * Math.sin(u * 60) ** 2),
      14,
      9,
    );
  }
  // swayRanges: [start, end, sway at height y]. fabricRanges: [start, end, fabric layer]
  const swayRanges = [],
    headEnd = mark(),
    head = headEnd,
    fabricRanges = [
      [0, headEnd, hatKind === 'top' || hatKind === 'cap' ? LAYER.felt : LAYER.linen],
    ];
  // Scarf
  if (spec.scarf) {
    batch.bone = 1;
    const scarfColour = (u, v) => rgb(spec.scarf, 0.72 + 0.36 * Math.sin(v * 50) ** 2);
    batch.loft(
      [
        [0, 1.415, -0.004, 0.116, 0.1],
        [0, 1.45, 0, 0.124, 0.114],
        [0, 1.49, 0.002, 0.118, 0.11],
        [0, 1.522, 0.004, 0.098, 0.094],
      ],
      scarfColour,
      20,
      { wave: (angle) => 0.045 * Math.sin(angle * 7) },
    );
    const tailStart = mark();
    batch.loft(
      [
        [0.04, 1.46, 0.1, 0.036, 0.014],
        [0.055, 1.36, 0.137, 0.038, 0.012],
        [0.058, 1.2, 0.157, 0.04, 0.01],
        [0.058, 1.12, 0.16, 0.042, 0.008],
      ],
      scarfColour,
      8,
    );
    fit(tailStart, (x, y, z) => [x, y, z * bulge(design, y)]);
    fit(headEnd, (x, y, z) => [x, y, z + 0.034]);
    swayRanges.push([tailStart, mark(), (y) => clamp((1.36 - y) / 0.24, 0, 1) ** 1.4 * 0.7]);
    fabricRanges.push([headEnd, mark(), LAYER.knit]);
  }
  if (spec.f && spec.shawl) {
    // the shawl's top edge, turned over into a soft roll, open under the chin
    const from = mark();
    batch.bone = 1;
    batch.grid(
      26,
      8,
      (u, v) => {
        const angle = 0.62 + u * 5.04,
          around = v * 6.28319,
          thin = Math.min(1, Math.min(u, 1 - u) * 9 + 0.25),
          radius = 0.094 + Math.cos(around) * 0.03 * thin;
        return [
          Math.sin(angle) * radius,
          1.474 +
            Math.sin(around) * 0.02 * thin -
            Math.cos(around) * 0.013 +
            0.004 * Math.sin(angle * 9),
          Math.cos(angle) * radius * 0.98 - 0.006,
        ];
      },
      rgb(spec.shawl, 1.05),
      { open: true },
    );
    fabricRanges.push([from, mark(), LAYER.knit]);
  }
  // Muff
  if (spec.muff) {
    batch.bone = 1;
    batch.loft(
      [
        [-0.13, 1.08, 0.22, 0.05],
        [-0.11, 1.08, 0.22, 0.085],
        [0, 1.08, 0.235, 0.095],
        [0.11, 1.08, 0.22, 0.085],
        [0.13, 1.08, 0.22, 0.05],
      ],
      (u, v) => rgb('#6b5444', 0.7 + 0.5 * Math.abs(Math.sin(u * 91 + v * 70))),
      14,
      { right: [0, 0, 1], wave: (angle, v) => 0.05 * Math.sin(angle * 13 + v * 40) },
    );
  }
  if (spec.held === 'book') {
    batch.bone = 1;
    // One curved face of the book: the cover or the pages
    const leaf = (halfWidth, height, bow) => (u, v) => {
      const across = (u - 0.5) * 2,
        curve = bow(Math.abs(across));
      return [
        across * halfWidth,
        1.155 + v * height * 0.62 + curve * 0.78,
        0.285 + v * height * 0.78 - curve * 0.62,
      ];
    };
    batch.grid(
      12,
      1,
      leaf(0.155, 0.23, (a) => a * 0.02),
      '#5a1a1a',
      { open: true },
    );
    batch.grid(
      16,
      1,
      leaf(
        0.146,
        0.222,
        (a) => 0.006 + a * 0.02 + 0.02 * Math.sin(Math.min(1, a * 1.15) * Math.PI),
      ),
      (u, v) => rgb('#efe6cf', Math.abs(u - 0.5) < 0.03 ? 0.45 : 1),
      { open: true },
    );
  } // a carol book held open at the chest
  {
    const bookStart = fabricRanges.at(-1)[1];
    if (spec.held === 'book') fabricRanges.push([bookStart, mark(), LAYER.leather]);
  }
  // Props in the right hand
  const handStart = mark(),
    rightHandJoint = restPose[12],
    leftHandJoint = restPose[11];
  const prop = spec.prop,
    handX = -0.222;
  batch.bone = 6; // things in the right hand
  if (prop === 'cane') {
    batch.cyl(handX, 0.03, 0.05, 0.011, 0.011, 0.8, '#2a1a10', 6);
    batch.sph(handX, 0.84, 0.05, 0.022, 0.022, 0.022, '#d8b050', 7, 5);
  }
  if (prop === 'basket' || prop === 'goods') {
    batch.lathe(
      handX,
      0.06,
      [
        [0.1, 0.5],
        [0.14, 0.62],
        [0.15, 0.64],
        [0.13, 0.63],
        [0, 0.6],
      ],
      (u, v) => rgb('#8a5f32', 0.7 + 0.5 * Math.abs(Math.sin(u * 60 + v * 30))),
      16,
      { sz: 0.75 },
    );
    batch.loft(
      [
        [handX - 0.13, 0.63, 0.06, 0.009],
        [handX - 0.08, 0.77, 0.06, 0.009],
        [handX, 0.81, 0.06, 0.009],
        [handX + 0.08, 0.77, 0.06, 0.009],
        [handX + 0.13, 0.63, 0.06, 0.009],
      ],
      '#7a5228',
      5,
      { right: [0, 0, 1] },
    );
    for (let k = 0; k < 7; k++)
      batch.sph(
        handX + (random() - 0.5) * 0.17,
        0.65,
        0.06 + (random() - 0.5) * 0.1,
        0.035,
        0.035,
        0.035,
        pick(
          random,
          prop === 'goods'
            ? ['#1f4a26', '#2b5a2c', '#c01a1a']
            : ['#e07a14', '#e8e0d0', '#a8241c', '#b8752e'],
        ),
        7,
        5,
      );
  }
  if (prop === 'cup') {
    batch.lathe(
      handX,
      0.07,
      [
        [0.03, 0.77],
        [0.036, 0.86],
        [0.031, 0.86],
        [0.026, 0.78],
        [0, 0.78],
      ],
      '#a9adb4',
      12,
    );
  }
  if (prop === 'pole') {
    batch.bar([handX, 0.3, 0.05], [handX, 2.55, 0.05], 0.013, '#5a3a20', 6);
    batch.sph(handX, 2.57, 0.05, 0.022, 0.05, 0.022, '#c79a45', 7, 5);
    batch.sph(handX, 2.64, 0.05, 0.018, 0.04, 0.018, [6, 3.4, 1.1], 6, 5);
  }
  if (prop === 'lantern') {
    batch.loft(
      [
        [handX, 0.8, 0.04, 0.003],
        [handX, 0.74, 0.04, 0.003],
      ],
      '#222',
      4,
    );
    batch.box(handX, 0.56, 0.04, 0.1, 0.15, 0.1, [3.4, 2, 0.8], '');
    batch.box(handX, 0.54, 0.04, 0.13, 0.025, 0.13, '#1a1a1e', '');
    batch.box(handX, 0.71, 0.04, 0.13, 0.05, 0.13, '#1a1a1e', '', 0.04);
  }
  if (prop === 'paper') {
    batch.cyl(handX, 0.62, 0.07, 0.023, 0.021, 0.4, '#ddd5c0', 12);
    batch.cyl(handX, 0.9, 0.07, 0.0245, 0.0245, 0.012, '#8c2a24', 12);
  } // rolled and tied
  if (prop === 'whip') batch.bar([handX, 0.8, 0.03], [handX, 1.0, 1.1], 0.008, '#1a1210', 5);
  if (prop === 'brush') {
    batch.bar([handX, 0.4, 0.05], [handX, 1.75, 0.05], 0.012, '#5a3a20', 5);
    batch.sph(handX, 1.78, 0.05, 0.14, 0.04, 0.14, '#141214', 12, 5, {});
  }
  // into the palm, where the fingers close. Baskets, cups and papers turn to lie along the grip.
  if (prop === 'basket' || prop === 'goods')
    fit(handStart, (x, y, z) => [handX + z - 0.06, y, 0.06 - x + handX]);
  if (prop === 'cup' || prop === 'paper')
    fit(handStart, (x, y, z) => [x + 0.012, 0.815 - z + 0.07, 0.05 + y - 0.815]);
  fit(handStart, (x, y, z) => [x + 0.043, y, z - 0.025]);
  // Things under the left arm
  batch.bone = 4;
  const underArm = spec.held; // things under the left arm
  if (underArm === 'parcel')
    batch.at(0.225, 0.9, 0.09, () => {
      const parcelColour = pick(random, ['#a8844e', '#8c2a24', '#2c4a6a', '#a8844e']);
      batch.box(0, 0, 0, 0.17, 0.2, 0.28, parcelColour, '');
      batch.box(0, 0, 0, 0.175, 0.204, 0.02, '#d8c8a0', '');
      batch.box(0, 0.09, 0, 0.175, 0.02, 0.285, '#d8c8a0', '');
    });
  if (underArm === 'goose') {
    batch.loft(
      [
        [0.23, 0.74, 0.1, 0.02],
        [0.23, 0.84, 0.1, 0.07],
        [0.23, 0.97, 0.08, 0.085],
        [0.23, 1.06, 0.07, 0.03],
      ],
      '#eee6d6',
      10,
    );
    batch.loft(
      [
        [0.23, 0.76, 0.1, 0.02],
        [0.24, 0.62, 0.12, 0.018],
        [0.24, 0.57, 0.15, 0.025],
        [0.24, 0.55, 0.2, 0.006],
      ],
      '#eee6d6',
      7,
    );
  }
  if (underArm === 'horse') {
    batch.sph(0.24, 0.9, 0.1, 0.05, 0.06, 0.12, '#b87a3a', 9, 6);
    batch.loft(
      [
        [0.24, 0.94, 0.18, 0.03],
        [0.24, 1.04, 0.24, 0.025],
        [0.24, 1.02, 0.31, 0.015],
      ],
      '#b87a3a',
      7,
    );
    for (const z of [0.02, 0.18])
      for (const x of [0.215, 0.265]) batch.bar([x, 0.76, z], [x, 0.88, z], 0.011, '#b87a3a', 5);
  }
  // Move hand-held things to where this body's hands are
  for (let i = handStart; i < mark(); i++) {
    const joint = batch.p[i * 3] < 0 ? rightHandJoint : leftHandJoint,
      builtX = batch.p[i * 3] < 0 ? -0.222 : 0.222;
    batch.p[i * 3] += joint[0] - builtX;
    batch.p[i * 3 + 1] += joint[1] - 0.905;
    batch.p[i * 3 + 2] += joint[2] + 0.012 - 0.02;
  }
  // Convert the builder's arrays into the same form as a garment
  const count = mark(),
    normals = new Int8Array(count * 4),
    colours = new Uint8Array(count * 4),
    uvs = new Float32Array(count * 2),
    boneWeight = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let e = 0; e < 3; e++) normals[i * 4 + e] = batch.n[i * 3 + e] * 127;
    enc(colours, i * 4, batch.c[i * 3], batch.c[i * 3 + 1], batch.c[i * 3 + 2]);
    const swayRange = swayRanges.find(([start, end]) => i >= start && i < end);
    uvs[i * 2] = swayRange ? swayRange[2](batch.p[i * 3 + 1]) : 0;
    uvs[i * 2 + 1] = pack(
      i < handStart ? 0.82 : 0.6,
      fabricRanges.reduce(
        (found, [start, end, layer]) => (i >= start && i < end ? layer : found),
        LAYER.felt,
      ),
    );
    boneWeight[i * 4] = Math.round(batch.sw[i * 4] * 255);
    boneWeight[i * 4 + 1] = 255 - boneWeight[i * 4];
  }
  return {
    n: count,
    head,
    p: new Float32Array(batch.p),
    m: normals,
    c: colours,
    u: uvs,
    b: new Uint8Array(batch.si),
    w: boneWeight,
    i: batch.i,
  };
}
/** Hair pressed flat where a hat sits on it. x, y, z are measured from the head joint. */
const pressed = (hat, y, z) =>
  hat === 'top'
    ? y > 0.108
    : hat === 'cap' || hat === 'night'
      ? y > 0.1
      : hat === 'mob'
        ? y > 0.085 || (z < 0.02 && y > 0.03)
        : hat === 'bonnet'
          ? y > 0.12 || (z < 0.085 && y > -0.03)
          : hat === 'hood'
            ? z < 0.1 || y > 0.1
            : false;
/** How far whiskers stand out from point i of the head, in metres. */
function fuzz(design, i) {
  const head = kit.head,
    length = Math.max(
      (head.chin[i] / 255) * design.beard,
      (head.tash[i] / 255) * (design.beard ? 0.014 : 0),
      (head.side[i] / 255) * Math.max(design.whisk, design.beard ? 0.012 : 0),
    );
  return length;
}
/** A plainer head for people further off, with hair and beard pushed out from the skin. lod picks which reduced mesh. */
function simpleHead(design, lod) {
  const head = kit.head,
    source = lod > 1 ? head.l2 : head.l1,
    newIndex = new Map(),
    triangles = [];
  for (let t = 0; t < source.length; t += 3)
    if (!head.kind[source[t]])
      for (const v of source.slice(t, t + 3)) {
        if (!newIndex.has(v)) newIndex.set(v, newIndex.size);
        triangles.push(newIndex.get(v));
      } // these mouths never open, and the teeth would poke through the simpler lips
  // Room for the skin points, then an eye cap for each eye at the nearest level
  const skinCount = newIndex.size,
    eyeCount = lod > 1 ? 0 : 2,
    EYE_SEGMENTS = 9,
    EYE_RINGS = 5,
    pointsPerEye = (EYE_SEGMENTS + 1) * (EYE_RINGS + 1),
    count = skinCount + eyeCount * pointsPerEye,
    positions = new Float32Array(count * 3),
    normalSums = new Float32Array(count * 3),
    normals = new Int8Array(count * 4),
    colours = new Uint8Array(count * 4),
    uvs = new Float32Array(count * 2),
    boneIndex = new Uint8Array(count * 4),
    boneWeight = new Uint8Array(count * 4),
    facePoints = design.F.p,
    hairDepth = design.style && head.hair[design.style].off,
    headJoint = design.rest[2],
    hairColour = rgb(design.s.hair),
    skinColours = design.S.c;
  let next = 0;
  for (const v of newIndex.keys()) {
    positions[next * 3] = facePoints[v * 3];
    positions[next * 3 + 1] = facePoints[v * 3 + 1];
    positions[next * 3 + 2] = facePoints[v * 3 + 2];
    next++;
  }
  // Point normals summed from the triangles
  const smoothNormals = () => {
    normalSums.fill(0);
    for (let t = 0; t < triangles.length; t += 3) {
      const [first, second, third] = [triangles[t] * 3, triangles[t + 1] * 3, triangles[t + 2] * 3],
        x1 = positions[second] - positions[first],
        y1 = positions[second + 1] - positions[first + 1],
        z1 = positions[second + 2] - positions[first + 2],
        x2 = positions[third] - positions[first],
        y2 = positions[third + 1] - positions[first + 1],
        z2 = positions[third + 2] - positions[first + 2],
        nx = y1 * z2 - z1 * y2,
        ny = z1 * x2 - x1 * z2,
        nz = x1 * y2 - y1 * x2;
      for (const e of [first, second, third]) {
        normalSums[e] += nx;
        normalSums[e + 1] += ny;
        normalSums[e + 2] += nz;
      }
    }
    for (let e = 0; e < count; e++) {
      const length =
        Math.hypot(normalSums[e * 3], normalSums[e * 3 + 1], normalSums[e * 3 + 2]) || 1;
      normalSums[e * 3] /= length;
      normalSums[e * 3 + 1] /= length;
      normalSums[e * 3 + 2] /= length;
    }
  };
  smoothNormals();
  // Push out for hair and beard, colour each point and weight it to head and chest
  next = 0;
  for (const v of newIndex.keys()) {
    const y = facePoints[v * 3 + 1],
      z = facePoints[v * 3 + 2],
      flattened = pressed(design.s.hat, y, z),
      depth = hairDepth ? hairDepth[v] / 5000 : 0,
      whisker = fuzz(design, v),
      push = Math.max(flattened ? Math.min(depth, 0.002) : depth, whisker * 0.8),
      ao = (head.ao[v] / 255) * 0.75 + 0.25;
    for (let e = 0; e < 3; e++)
      positions[next * 3 + e] += normalSums[next * 3 + e] * push + headJoint[e];
    if (whisker) positions[next * 3 + 1] -= whisker * 0.4;
    const hairy = depth > 0 || whisker > 0.004,
      colour = hairy ? hairColour : design.flesh,
      shade = (channel) =>
        hairy ? 0.85 + 0.3 * (((v * 37) % 11) / 11) : (skinColours[v * 3 + channel] / 255) ** 2 * 2;
    let dim = 1;
    if (lod > 1)
      for (const eye of design.F.eye)
        if (Math.hypot(facePoints[v * 3] - eye[0], y - eye[1]) < 0.02 && z > 0.06) dim = 0.35;
    enc(colours, next * 4, ...[0, 1, 2].map((e) => colour[e] * shade(e) * ao * dim));
    uvs[next * 2 + 1] = hairy ? 0.7 : 0.55;
    const neckWeight = head.neck[v];
    boneIndex[next * 4] = 2;
    boneIndex[next * 4 + 1] = 1;
    boneWeight[next * 4] = 255 - neckWeight;
    boneWeight[next * 4 + 1] = neckWeight;
    next++;
  }
  // Smooth the shading around the mouth and chin
  smoothNormals();
  for (let e = 0; e < skinCount; e++)
    if (uvs[e * 2 + 1] < 0.6) {
      // rounder shading, or a lower lip catches the moon like a ledge
      const x = positions[e * 3] - headJoint[0],
        y = (positions[e * 3 + 1] - headJoint[1] - 0.05) * 0.5,
        z = positions[e * 3 + 2] - headJoint[2] - 0.01,
        length = Math.hypot(x, y, z) || 1;
      normalSums[e * 3] = mix(normalSums[e * 3], x / length, 0.4);
      normalSums[e * 3 + 1] = mix(Math.min(normalSums[e * 3 + 1], 0.25), y / length, 0.6);
      normalSums[e * 3 + 2] = mix(normalSums[e * 3 + 2], z / length, 0.4);
      const normalLength =
        Math.hypot(normalSums[e * 3], normalSums[e * 3 + 1], normalSums[e * 3 + 2]) || 1;
      for (let a = 0; a < 3; a++) normalSums[e * 3 + a] /= normalLength;
    }
  // Eyes
  const iris = rgb(design.iris);
  for (let e = 0; e < eyeCount; e++) {
    const [x, y, z, radius] = design.F.eye[e],
      firstPoint = next;
    for (let j = 0; j <= EYE_RINGS; j++)
      for (let a = 0; a <= EYE_SEGMENTS; a++) {
        const polar = (j / EYE_RINGS) * 1.5,
          around = (a / EYE_SEGMENTS) * 6.283,
          nx = Math.sin(polar) * Math.sin(around),
          ny = Math.sin(polar) * Math.cos(around),
          nz = Math.cos(polar),
          colour = j < 1 ? [0.01, 0.01, 0.01] : j < 2 ? iris : [0.24, 0.21, 0.19];
        positions[next * 3] = x + nx * radius + headJoint[0];
        positions[next * 3 + 1] = y + ny * radius + headJoint[1];
        positions[next * 3 + 2] = z + nz * radius + headJoint[2];
        normalSums[next * 3] = nx;
        normalSums[next * 3 + 1] = ny;
        normalSums[next * 3 + 2] = nz;
        enc(colours, next * 4, ...colour);
        uvs[next * 2 + 1] = 0.2;
        boneIndex[next * 4] = 2;
        boneWeight[next * 4] = 255;
        next++;
      }
    for (let j = 0; j < EYE_RINGS; j++)
      for (let a = 0; a < EYE_SEGMENTS; a++) {
        const corner = firstPoint + j * (EYE_SEGMENTS + 1) + a,
          below = corner + EYE_SEGMENTS + 1;
        triangles.push(corner, below, below + 1, corner, below + 1, corner + 1);
      }
  }
  for (let e = 0; e < count; e++)
    for (let a = 0; a < 3; a++) normals[e * 4 + a] = normalSums[e * 3 + a] * 127;
  return {
    n: count,
    p: positions,
    m: normals,
    c: colours,
    u: uvs,
    b: boneIndex,
    w: boneWeight,
    i: triangles,
  };
}

/* ---------- Faces close up ---------- */
// Expressions travel as ordinary point data, side by side in one buffer. three.js's own morph targets make a new shader for every face, which stuttered as people came near.
/** Stores several sets of per-point offsets on geometry as attributes ex0, ex1 and so on. */
const morphing = (geometry, offsetSets) => {
  const count = offsetSets[0].length / 3,
    stride = offsetSets.length * 3,
    packed = new Float32Array(count * stride);
  offsetSets.forEach((offsets, j) => {
    for (let i = 0; i < count; i++)
      for (let e = 0; e < 3; e++) packed[i * stride + j * 3 + e] = offsets[i * 3 + e];
  });
  const interleaved = new THREE.InterleavedBuffer(packed, stride);
  offsetSets.forEach((_, j) =>
    geometry.setAttribute('ex' + j, new THREE.InterleavedBufferAttribute(interleaved, 3, j * 3)),
  );
};
/** The close-up head geometry with its expressions. */
function face(design) {
  const head = kit.head,
    count = head.v.length,
    positions = new Float32Array(count * 3),
    uvs = new Float32Array(count * 2),
    colours = new Uint8Array(count * 4),
    geometry = new THREE.BufferGeometry(),
    offsetOf = (i) => head.v[i] * 3,
    mean = design.S.mean;
  // teeth and gums take the skin picture at one spot on the cheek, or its blank corners turn them blue
  let cheekPoint = 0,
    bestDistance = 9;
  for (let i = 0; i < count; i++) {
    const offset = head.v[i] * 3,
      distance = head.kind[head.v[i]]
        ? 9
        : Math.hypot(
            design.F.p[offset] - 0.04,
            design.F.p[offset + 1] - 0.01,
            design.F.p[offset + 2] - 0.08,
          );
    if (distance < bestDistance) {
      bestDistance = distance;
      cheekPoint = i;
    }
  }
  for (let i = 0; i < count; i++) {
    const vertex = head.v[i],
      kind = head.kind[vertex];
    for (let e = 0; e < 3; e++) positions[i * 3 + e] = design.F.p[vertex * 3 + e];
    const uvFrom = kind ? cheekPoint : i;
    uvs[i * 2] = head.uv[uvFrom * 2] / 65535;
    uvs[i * 2 + 1] = head.uv[uvFrom * 2 + 1] / 65535 + (kind ? 1 : 0);
    const shade = (head.ao[vertex] / 255) * 0.7 + 0.3,
      mouthColour = kind === 1 ? [0.2, 0.165, 0.11] : kind ? [0.13, 0.035, 0.03] : null;
    enc(
      colours,
      i * 4,
      ...[0, 1, 2].map((e) =>
        mouthColour ? (mouthColour[e] / mean[e] / design.tint[e]) * shade * 0.8 : shade,
      ),
    );
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(head.t, 1));
  // Normals and expression offsets
  const wholeNormals = wholeHeadNormals(design);
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++)
    for (let e = 0; e < 3; e++) normals[i * 3 + e] = wholeNormals[offsetOf(i) + e];
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  morphing(
    geometry,
    MORPHS.map((morphName) => {
      const offsets = new Float32Array(count * 3),
        morph = head.morphs[morphName];
      for (let i = 0; i < count; i++)
        for (let e = 0; e < 3; e++) offsets[i * 3 + e] = morph[offsetOf(i) + e];
      return offsets;
    }),
  );
  return geometry;
}
/** Normals over the whole head, ignoring the cuts in its picture. */
function wholeHeadNormals(design) {
  const head = kit.head,
    facePoints = design.F.p,
    normals = new Float32Array(head.n * 3);
  for (let t = 0; t < head.t.length; t += 3) {
    const [first, second, third] = [
        head.v[head.t[t]] * 3,
        head.v[head.t[t + 1]] * 3,
        head.v[head.t[t + 2]] * 3,
      ],
      x1 = facePoints[second] - facePoints[first],
      y1 = facePoints[second + 1] - facePoints[first + 1],
      z1 = facePoints[second + 2] - facePoints[first + 2],
      x2 = facePoints[third] - facePoints[first],
      y2 = facePoints[third + 1] - facePoints[first + 1],
      z2 = facePoints[third + 2] - facePoints[first + 2],
      nx = y1 * z2 - z1 * y2,
      ny = z1 * x2 - x1 * z2,
      nz = x1 * y2 - y1 * x2;
    for (const e of [first, second, third]) {
      normals[e] += nx;
      normals[e + 1] += ny;
      normals[e + 2] += nz;
    }
  }
  for (let e = 0; e < head.n; e++) {
    const length = Math.hypot(normals[e * 3], normals[e * 3 + 1], normals[e * 3 + 2]) || 1;
    for (let a = 0; a < 3; a++) normals[e * 3 + a] /= length;
  }
  return normals;
}
/** Hair, brows and lashes ride on the face, so they follow every expression. */
function locks(design, browsAndLashes) {
  const head = kit.head,
    facePoints = design.F.p,
    layers = browsAndLashes
      ? [
          [head.brows[design.brow], rgb(design.s.hair, design.s.old ? 0.9 : 0.6), 0],
          [head.lash, [0.02, 0.015, 0.012], 0],
        ]
      : [[head.hair[design.style], rgb(design.s.hair), 1]],
    count = layers.reduce((total, [layer]) => total + layer.n, 0),
    positions = new Float32Array(count * 3),
    normals = new Int8Array(count * 4),
    uvs = new Float32Array(count * 2),
    colours = new Uint8Array(count * 4),
    sway = new Float32Array(count),
    morphOffsets = MORPHS.map(() => new Float32Array(count * 3)),
    triangles = [];
  // Place each hair point on the face, and carry the expressions with it
  let base = 0;
  for (const [piece, tone, isHair] of layers) {
    for (let point = 0; point < piece.n; point++) {
      const vertex = base + point;
      let x = 0,
        y = 0,
        z = 0;
      const weightSum = piece.K[point * 3] + piece.K[point * 3 + 1] + piece.K[point * 3 + 2];
      for (let e = 0; e < 3; e++) {
        const from = piece.I[point * 3 + e] * 3,
          weight = piece.K[point * 3 + e] / weightSum;
        x += facePoints[from] * weight;
        y += facePoints[from + 1] * weight;
        z += facePoints[from + 2] * weight;
        if (!isHair || y > -0.02)
          MORPHS.forEach((morphName, j) => {
            const offsets = head.morphs[morphName];
            morphOffsets[j][vertex * 3] += offsets[from] * weight;
            morphOffsets[j][vertex * 3 + 1] += offsets[from + 1] * weight;
            morphOffsets[j][vertex * 3 + 2] += offsets[from + 2] * weight;
          });
      }
      let liftX = piece.o[point * 3],
        liftY = piece.o[point * 3 + 1],
        liftZ = piece.o[point * 3 + 2];
      const length = Math.hypot(liftX, liftY, liftZ),
        flattened = isHair && pressed(design.s.hat, y + liftY, z + liftZ);
      if (flattened && length > 0.005) {
        const squash = 0.005 / length;
        liftX *= squash;
        liftY *= squash;
        liftZ *= squash;
      }
      positions[vertex * 3] = x + liftX;
      positions[vertex * 3 + 1] = y + liftY;
      positions[vertex * 3 + 2] = z + liftZ;
      for (let e = 0; e < 3; e++) normals[vertex * 4 + e] = piece.m[point * 3 + e];
      uvs[vertex * 2] = piece.uv[point * 2] / 65535;
      uvs[vertex * 2 + 1] = piece.uv[point * 2 + 1] / 65535;
      sway[vertex] =
        isHair && !flattened
          ? clamp(length * 5 - 0.02, 0, 0.22) + clamp(-(y + liftY) - 0.02, 0, 0.3) * 1.5
          : 0;
      const shade = isHair ? clamp(0.45 + length * 22, 0.45, 1.1) : 1;
      enc(colours, vertex * 4, tone[0] * shade, tone[1] * shade, tone[2] * shade);
    }
    for (const index of piece.t) triangles.push(index + base);
    base += piece.n;
  }
  // Geometry
  const geometry = new THREE.BufferGeometry(),
    buffer = (array, itemSize, normalised) =>
      new THREE.BufferAttribute(array, itemSize, normalised);
  geometry.setAttribute('position', buffer(positions, 3));
  geometry.setAttribute('normal', buffer(normals, 4, true));
  geometry.setAttribute('uv', buffer(uvs, 2));
  geometry.setAttribute('color', buffer(colours, 4, true));
  geometry.setAttribute('sway', buffer(sway, 1));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(triangles), 1));
  morphing(geometry, morphOffsets);
  return geometry;
}
/** Whiskers grow as thin shells over the skin, thinning towards the tips. */
function whiskers(design) {
  const head = kit.head,
    facePoints = design.F.p,
    pointNormals = wholeHeadNormals(design),
    isLong = design.beard > 0.03,
    SHELLS = Math.round((isLong ? 20 : 9) * (low ? 0.55 : 1)),
    baseTriangles = [],
    newIndex = new Map();
  // Keep only the triangles that carry some hair
  for (let t = 0; t < head.t.length; t += 3) {
    const corners = [0, 1, 2].map((e) => head.v[head.t[t + e]]);
    if (corners.some((v) => fuzz(design, v) > 0.003))
      for (const v of corners) {
        if (!newIndex.has(v)) newIndex.set(v, newIndex.size);
        baseTriangles.push(newIndex.get(v));
      }
  }
  if (!baseTriangles.length) return null;
  // Stack SHELLS copies of those triangles, each a little further out
  const count = newIndex.size,
    sourcePoints = [...newIndex.keys()],
    positions = new Float32Array(count * SHELLS * 3),
    normals = new Float32Array(count * SHELLS * 3),
    root = new Float32Array(count * SHELLS * 4),
    colours = new Uint8Array(count * SHELLS * 4),
    uvs = new Float32Array(count * SHELLS * 2),
    morphOffsets = MORPHS.map(() => new Float32Array(count * SHELLS * 3)),
    triangles = [],
    hairColour = rgb(design.s.hair);
  for (let shell = 0; shell < SHELLS; shell++) {
    const depth = (shell + 0.4) / SHELLS;
    sourcePoints.forEach((v, j) => {
      const point = shell * count + j,
        whisker = fuzz(design, v),
        fullness = clamp(
          whisker / Math.max(0.004, Math.min(design.beard || design.whisk, 0.02)),
          0,
          1,
        ),
        outward = whisker * depth * (isLong ? 0.55 : 1),
        drop = whisker * depth * depth * (isLong ? 1.15 : 0.35);
      positions[point * 3] =
        facePoints[v * 3] * (1 - (isLong ? drop * 3.5 : 0)) + pointNormals[v * 3] * outward;
      positions[point * 3 + 1] = facePoints[v * 3 + 1] + pointNormals[v * 3 + 1] * outward - drop;
      positions[point * 3 + 2] =
        facePoints[v * 3 + 2] + pointNormals[v * 3 + 2] * outward + (isLong ? drop * 0.1 : 0);
      for (let e = 0; e < 3; e++) {
        normals[point * 3 + e] = pointNormals[v * 3 + e];
        root[point * 4 + e] = facePoints[v * 3 + e] + 1;
        MORPHS.forEach((morphName, a) => {
          morphOffsets[a][point * 3 + e] = head.morphs[morphName][v * 3 + e];
        });
      }
      root[point * 4 + 3] = 1 - fullness * (1 - depth * 0.8) * 0.95;
      const shade = 0.45 + 0.65 * depth;
      enc(colours, point * 4, hairColour[0] * shade, hairColour[1] * shade, hairColour[2] * shade);
      uvs[point * 2] = depth * depth * whisker * 7;
    });
    for (const t of baseTriangles) triangles.push(t + shell * count);
  }
  // Geometry
  const geometry = new THREE.BufferGeometry(),
    buffer = (array, itemSize, normalised) =>
      new THREE.BufferAttribute(array, itemSize, normalised);
  geometry.setAttribute('position', buffer(positions, 3));
  geometry.setAttribute('normal', buffer(normals, 3));
  geometry.setAttribute('root', buffer(root, 4));
  geometry.setAttribute('color', buffer(colours, 4, true));
  geometry.setAttribute('uv', buffer(uvs, 2));
  geometry.setIndex(
    count * SHELLS > 65535 ? triangles : new THREE.BufferAttribute(new Uint16Array(triangles), 1),
  );
  morphing(geometry, morphOffsets);
  return geometry;
}
let ball;

/* ---------- Bodies in motion ---------- */
const TEMP_QUAT = new THREE.Quaternion(),
  TEMP_QUAT_2 = new THREE.Quaternion(),
  TEMP_EULER = new THREE.Euler(),
  TEMP_VECTOR = new THREE.Vector3(),
  SPHERE = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5);
/** Blends a clip at this phase (0..1) into pose with this weight. */
function sample(clip, phase, pose, weight) {
  const move = moves[clip];
  phase = (phase - Math.floor(phase)) * move.n;
  const frame = Math.floor(phase) % move.n,
    nextFrame = (frame + 1) % move.n,
    t = phase - Math.floor(phase);
  for (let i = 0; i < 60; i += 4) {
    let dotProduct = 0;
    for (let e = 0; e < 4; e++) dotProduct += pose[i + e] * move.q[frame * 60 + i + e];
    const signedWeight = ((dotProduct < 0 ? -1 : 1) * weight) / 32767;
    for (let e = 0; e < 4; e++)
      pose[i + e] +=
        mix(move.q[frame * 60 + i + e], move.q[nextFrame * 60 + i + e], t) * signedWeight;
  }
  return mix(move.y[frame], move.y[nextFrame], t);
}

const X = new THREE.Vector3(1, 0, 0);
/** One person's skeleton, meshes and motion. */
export class Rig {
  ea = new THREE.Vector3();
  eb = new THREE.Vector3();
  slot = -1;
  hang = new THREE.Vector4(1, 0, 1.36, 1);
  locks = new THREE.Vector4(0.1, 0, 0, 0);
  out = 1;
  y = 0;
  sx = 0;
  bank = 0;
  ph = Math.random() * 9;
  w = Math.random();
  a = new Float32Array(60);
  g = new Float32Array(60);
  on = new Uint8Array(15);
  sway = new THREE.Vector3();
  swing = new THREE.Vector3();
  vel = new THREE.Vector3();
  was = null;
  level = -1;
  made = [];
  morph = MORPHS.map(() => 0);
  mood = 0;
  blinkT = Math.random() * 4;
  eye = [0, 0, 0, 0];
  dart = 0;
  /** spec is a wardrobe entry, seed fixes the random choices, scale sizes the whole body and headScale the head. */
  constructor(spec, seed, scale, headScale = 1) {
    const myDesign = (this.D = designPerson(spec, seed));
    this.s = scale;
    this.tint = new THREE.Color(...myDesign.tint);
    this.iris = new THREE.Color(...rgb(myDesign.iris));
    this.stoop = spec.old ? 0.13 : 0;
    for (let i = 3; i < 60; i += 4) this.a[i] = 1;
    // Skeleton: the design gives joint positions in body space, bones want them relative to their parent
    this.bones = myDesign.rest.map((joint, i) => {
      const bone = new THREE.Bone(),
        parentJoint = PARENT[i] < 0 ? [0, 0, 0] : myDesign.rest[PARENT[i]];
      bone.position.set(
        joint[0] - parentJoint[0],
        joint[1] - parentJoint[1],
        joint[2] - parentJoint[2],
      );
      return bone;
    });
    this.bones.forEach((bone, i) => PARENT[i] >= 0 && this.bones[PARENT[i]].add(bone));
    this.o = new THREE.Group();
    this.o.add(this.bones[0]);
    this.o.updateMatrixWorld(true);
    this.skel = new THREE.Skeleton(this.bones);
    this.o.scale.setScalar(scale);
    this.bones[2].scale.setScalar(headScale);
  }
  /** Makes a mesh, skinned if the geometry has skin weights, and hangs it on parent. */
  mesh(geometry, material, parent = this.o) {
    const skinned = geometry.attributes.skinIndex,
      mesh = skinned
        ? new THREE.SkinnedMesh(geometry, material)
        : new THREE.Mesh(geometry, material);
    mesh.userData.rig = this;
    mesh.castShadow = this.shadow;
    geometry.boundingSphere = SPHERE;
    if (skinned) {
      mesh.bind(this.skel, new THREE.Matrix4());
      mesh.boundingSphere = SPHERE;
    }
    parent.add(mesh);
    return mesh;
  }
  /** Builds the meshes for detail level lod. */
  build(lod) {
    const design = this.D,
      merge = new Merge(),
      meshes = [];
    // Clothes and small extras, merged into one mesh
    for (const garmentName of design.wear) {
      const garmentPart = garment(design, garmentName, lod);
      if (garmentPart) merge.add(garmentPart);
    }
    merge.add(extras(design, [1, 0.55, 0.32][lod] * (low ? 0.8 : 1)));
    if (lod) merge.add(simpleHead(design, lod));
    meshes.push(this.mesh(merge.geometry(), lod ? mats.far : mats.cloth));
    // Close up only: face, hair, beard and eyeballs on the head bone
    if (!lod) {
      const head = this.bones[2],
        share = (mesh) => {
          mesh.frustumCulled = false;
          meshes.push(mesh);
          return mesh;
        };
      share(this.mesh(face(design), mats.skin[design.F.skin], head));
      share(this.mesh(locks(design, true), mats.fine, head)).castShadow = false;
      if (design.style) share(this.mesh(locks(design), mats.hair, head)).castShadow = false;
      const beardGeometry = (design.beard || design.whisk) && whiskers(design);
      if (beardGeometry) share(this.mesh(beardGeometry, mats.beard, head)).castShadow = false;
      ball ??= new THREE.SphereGeometry(1, 20, 14).rotateX(Math.PI / 2);
      this.balls = design.F.eye.map(([x, y, z, radius]) => {
        const eyeball = new THREE.Mesh(ball, mats.eye);
        eyeball.userData.rig = this;
        eyeball.position.set(x, y, z);
        eyeball.scale.setScalar(radius);
        head.add(eyeball);
        meshes.push(eyeball);
        return eyeball;
      });
    }
    this.made[lod] = meshes;
    return meshes;
  }
  /** Shows detail level 0 (faces), 1 or 2. */
  show(lod) {
    if (lod === this.level) return;
    if (!this.made[lod]) this.build(lod);
    this.made.forEach((levelMeshes, i) =>
      levelMeshes?.forEach((mesh) => {
        mesh.visible = i === lod;
      }),
    );
    this.level = lod;
  }
  /** Frees the close-up model of somebody who has walked away. */
  drop() {
    if (!this.made[0] || this.level === 0) return;
    for (const mesh of this.made[0]) {
      mesh.parent.remove(mesh);
      if (mesh.geometry !== ball) mesh.geometry.dispose();
    }
    this.made[0] = this.balls = null;
  }
  /** Poses the body. speed in m/s, state names a pose, t is time. */
  pose(state, speed, t, dt) {
    // target holds a quaternion for each of 15 bones; posed marks the bones the current state sets itself
    const target = this.g,
      posed = this.on,
      wave = Math.sin,
      clock = t + this.ph,
      design = this.D,
      walking = speed > 0.08 && state !== 'skate';
    target.fill(0);
    posed.fill(0);
    this.gy = 0;
    let stiffness = 11,
      handBlend = 0,
      jogBlend = 0,
      hipShift = 0;
    // len: metres per pair of steps, matched to how far the feet really reach
    // Walking or idling, from the recorded clips
    if (walking) {
      jogBlend = smooth(2.1, 3.8, speed);
      handBlend = smooth(1.55, 1.95, speed);
      const skirt = design.s.f && !design.s.child,
        len = mix((1.32 + 0.4 * handBlend) / (skirt ? 1.25 : 1.1), 3.3, jogBlend) * this.s;
      this.w += (dt * speed) / len;
      const walkClip = design.s.f || design.s.old ? 'formal' : 'walk';
      this.gy = sample(walkClip, this.w, target, 1 - jogBlend) * (1 - jogBlend);
      if (jogBlend > 0.01) this.gy += sample('jog', this.w, target, jogBlend) * jogBlend * 0.5;
      stiffness = 20 + 12 * handBlend;
    } else
      this.gy =
        sample(
          state === 'talk' ? 'talk' : 'idle',
          clock / (state === 'talk' ? 3.1 : 3.4),
          target,
          1,
        ) * 0.35;
    // Helpers: setBone writes a quaternion, turnBone and bendBone pose a bone, leanBone adds to what is there
    const setBone = (i, quaternion) => {
        target[i * 4] = quaternion.x;
        target[i * 4 + 1] = quaternion.y;
        target[i * 4 + 2] = quaternion.z;
        target[i * 4 + 3] = quaternion.w;
      },
      turnBone = (i, x, y = 0, z = 0) => {
        setBone(i, TEMP_QUAT.setFromEuler(TEMP_EULER.set(x, y, z)));
        if (i === 4) setBone(11, TEMP_QUAT.identity());
        if (i === 6) setBone(12, TEMP_QUAT.identity());
        if (i === 8) setBone(13, TEMP_QUAT.identity());
        if (i === 10) setBone(14, TEMP_QUAT.identity());
        posed[i] = 1;
      },
      bendBone = (i, x) => turnBone(i, x),
      leanBone = (i, x, y = 0, z = 0) => {
        TEMP_QUAT_2.setFromEuler(TEMP_EULER.set(x, y, z));
        TEMP_QUAT.set(target[i * 4], target[i * 4 + 1], target[i * 4 + 2], target[i * 4 + 3])
          .normalize()
          .premultiply(TEMP_QUAT_2);
        setBone(i, TEMP_QUAT);
      };
    // What the person is doing
    switch (state) {
      case 'talk':
        break;
      case 'point':
        turnBone(5, -1.45 + wave(clock * 5) * 0.06, 0, -0.05);
        bendBone(6, -0.1);
        turnBone(2, -0.12, wave(clock * 1.3) * 0.15);
        this.gy += Math.abs(wave(clock * 4)) * 0.05 * (wave(clock * 0.7) > 0);
        break;
      case 'tug':
        turnBone(3, -2.0 + wave(clock * 6) * 0.1, 0, 0.4);
        bendBone(4, -0.2);
        turnBone(2, -0.35, 0.5);
        break;
      case 'beg':
        this.gy = -0.8;
        turnBone(1, 0.16 + wave(clock * 0.8) * 0.04);
        turnBone(2, -0.22, wave(clock * 0.5) * 0.25);
        turnBone(7, -1.5, 0, 0.16);
        turnBone(9, -1.5, 0, -0.16);
        bendBone(8, 1.2);
        bendBone(10, 1.35);
        turnBone(5, -0.85 + wave(clock * 13) * 0.06 * (wave(clock * 1.1) > -0.2), 0, -0.05);
        bendBone(6, -0.75 + wave(clock * 13) * 0.1 * (wave(clock * 1.1) > -0.2));
        turnBone(3, -0.5, 0, -0.12);
        bendBone(4, -1.3);
        break;
      case 'carry':
        turnBone(3, -0.2, 0, 0.12);
        bendBone(4, -1.25);
        break;
      case 'light':
        turnBone(5, -2.35 + wave(clock * 2) * 0.05, 0, -0.12);
        bendBone(6, -0.2);
        turnBone(2, -0.5);
        turnBone(1, -0.1);
        turnBone(3, -0.2, 0, 0.2);
        break;
      case 'pole':
        turnBone(5, -0.12, 0, -0.06);
        bendBone(6, -0.75);
        break;
      case 'sing':
        turnBone(3, -0.55, -0.35, 0.06);
        bendBone(4, -1.15);
        turnBone(5, -0.55, 0.35, -0.06);
        bendBone(6, -1.15);
        turnBone(2, -0.08 + wave(clock * 1.7) * 0.09, wave(clock * 0.8) * 0.1);
        turnBone(1, wave(clock * 1.7) * 0.03, wave(clock * 0.85) * 0.07);
        break;
      case 'muff':
        turnBone(3, -0.42, -0.55, -0.02);
        turnBone(4, -1.12, -0.35);
        turnBone(5, -0.42, 0.55, 0.02);
        turnBone(6, -1.12, 0.35);
        break;
      case 'crank':
        turnBone(5, -0.75 + wave(clock * 6) * 0.22, 0, -0.1 + Math.cos(clock * 6) * 0.16);
        bendBone(6, -0.95 + Math.cos(clock * 6) * 0.22);
        turnBone(3, -0.5, 0, 0.1);
        bendBone(4, -0.7);
        turnBone(2, 0.1, wave(clock) * 0.2);
        break;
      case 'sell':
        turnBone(5, -1.0 + wave(clock * 1.7) * 0.35, 0, -0.2);
        bendBone(6, -0.7 + wave(clock * 2.1) * 0.2);
        turnBone(3, -0.55, 0, 0.1);
        bendBone(4, -0.9);
        break;
      case 'warm':
        turnBone(3, -0.75, -0.1, 0.05);
        bendBone(4, -0.75 + wave(clock * 7) * 0.05);
        turnBone(5, -0.75, 0.1, -0.05);
        bendBone(6, -0.75 - wave(clock * 7) * 0.05);
        break;
      case 'skate': {
        const skateSwing = wave(clock * 2.1);
        turnBone(1, 0.3, skateSwing * 0.15);
        turnBone(2, -0.2);
        turnBone(
          7,
          skateSwing > 0 ? 0.55 * skateSwing : -0.15,
          0,
          0.1 + 0.2 * Math.max(0, skateSwing),
        );
        turnBone(
          9,
          skateSwing < 0 ? -0.55 * skateSwing : -0.15,
          0,
          -0.1 - 0.2 * Math.max(0, -skateSwing),
        );
        bendBone(8, 0.35);
        bendBone(10, 0.35);
        turnBone(3, 0.5 * skateSwing, 0, 0.6);
        turnBone(5, -0.5 * skateSwing, 0, -0.6);
        this.gy = -0.03;
        break;
      }
      case 'throw': {
        const throwTime = (clock * 0.9) % 2;
        if (throwTime < 0.8) {
          turnBone(5, -2.8 + smooth(0.5, 0.7, throwTime) * 2.3, 0, -0.3);
          bendBone(6, -1.1 + smooth(0.5, 0.7, throwTime));
          turnBone(
            1,
            -0.1 + smooth(0.5, 0.7, throwTime) * 0.4,
            -0.3 + smooth(0.5, 0.7, throwTime) * 0.6,
          );
        } else {
          turnBone(1, 0.7);
          turnBone(3, -1.1);
          turnBone(5, -1.1);
          turnBone(7, -0.5);
          turnBone(9, -0.5);
          bendBone(8, 1);
          bendBone(10, 1);
          this.gy = -0.16;
        }
        break;
      }
      case 'drive':
        this.gy = -0.42;
        turnBone(7, -1.42, 0, 0.12);
        turnBone(9, -1.42, 0, -0.12);
        bendBone(8, 1.2);
        bendBone(10, 1.2);
        turnBone(3, -0.72, -0.25, 0.02);
        bendBone(4, -0.75);
        turnBone(5, -0.72, 0.25, -0.02);
        bendBone(6, -0.75);
        turnBone(1, 0.08 + wave(clock * 6) * 0.015);
        break;
      case 'shoulder':
        this.gy = -0.4;
        turnBone(7, -1.45, 0, 0.25);
        turnBone(9, -1.45, 0, -0.25);
        bendBone(8, 1.4);
        bendBone(10, 1.4);
        turnBone(3, -0.8);
        turnBone(5, wave(clock * 0.5) > 0.3 ? -2.6 + wave(clock * 9) * 0.15 : -0.8, 0, -0.2);
        break;
      case 'hold':
        turnBone(3, -2.45, 0, -0.15);
        bendBone(4, -1.1);
        turnBone(5, -0.4, 0, -0.1);
        bendBone(6, -0.7);
        break;
      case 'police':
        turnBone(3, 0.35, 0, 0.12);
        bendBone(4, -0.75);
        break;
    }
    // Standing still: damp the leg motion
    if (!walking)
      for (const i of [7, 9, 8, 10, 13, 14])
        if (!posed[i]) {
          target[i * 4] *= 0.55;
          target[i * 4 + 1] *= 0.4;
          target[i * 4 + 2] *= 0.3;
        }
    // Skirts: keep arms out from the body and shorten the step
    if (design.s.f && !design.s.child) {
      const armDamp = design.s.cloak ? 0.25 : 0.7;
      for (const [i, side] of [
        [3, 1],
        [5, -1],
      ])
        if (!posed[i]) {
          target[i * 4] *= armDamp;
          target[i * 4 + 1] *= armDamp;
          target[i * 4 + 2] *= armDamp;
          TEMP_QUAT_2.setFromEuler(TEMP_EULER.set(0, 0, side * 0.17));
          TEMP_QUAT.set(target[i * 4], target[i * 4 + 1], target[i * 4 + 2], target[i * 4 + 3])
            .normalize()
            .premultiply(TEMP_QUAT_2);
          setBone(i, TEMP_QUAT);
        }
      if (walking)
        for (const i of [7, 9]) {
          target[i * 4] *= 0.72;
          target[i * 4 + 1] *= 0.72;
          target[i * 4 + 2] *= 0.72;
        }
    }
    // Posture: stoop, lean into speed, idle head movement
    if (!posed[1])
      leanBone(1, (walking ? -0.13 : -0.2) + this.stoop + clamp(speed - 2.4, 0, 2) * -0.08);
    if (!posed[2]) leanBone(2, 0.02 - this.stoop * 0.6, walking ? 0 : wave(clock * 0.27) * 0.12);
    if (!walking && !posed[7] && this.gy > -0.1) this.gy += 0.02;
    if (walking && !(design.s.f && !design.s.child))
      for (const i of [7, 9])
        for (let e = 0; e < 3; e++) target[i * 4 + e] *= 1 + 0.17 * (1 - jogBlend);
    if (walking) {
      target[2] *= 0.5;
      for (const i of [1, 2]) if (!posed[i]) target[i * 4 + 2] *= 0.25;
      for (const i of [7, 9])
        if (!posed[i]) {
          target[i * 4 + 1] *= 0.5;
          target[i * 4 + 2] *= 0.35;
        }
    } // the recorded walk rolls from side to side and throws the feet wide: too much for somebody in a hurry on Christmas Eve
    if (handBlend) {
      // above a stroll the clips hold the arms wide and the back rigid, so everything but the legs is worked out here
      const angle = 6.28318 * (this.w - mix(0.95, 0.87, jogBlend)),
        C = Math.cos(angle),
        R = wave(angle),
        trail = Math.cos(angle - 0.45),
        wide = design.s.f && !design.s.child ? 0.17 : 0; // C is 1 with the left leg and right arm forward, R is 1 with the weight on the left leg
      const blendTo = (i, x, y, z) => {
        if (posed[i]) return;
        const offset = i * 4;
        TEMP_QUAT.set(
          target[offset],
          target[offset + 1],
          target[offset + 2],
          target[offset + 3],
        ).normalize();
        TEMP_QUAT_2.setFromEuler(TEMP_EULER.set(x, y, z));
        setBone(i, TEMP_QUAT.slerp(TEMP_QUAT_2, handBlend));
      };
      // Arms swinging against the legs
      for (const [i, side] of [
        [3, 1],
        [5, -1],
      ]) {
        blendTo(
          i,
          mix(-0.06, 0.16, jogBlend) + mix(0.44, 0.66, jogBlend) * C * side,
          -side * mix(0.06, 0.3 - 0.12 * C * side, jogBlend),
          side * (mix(0.05, 0.09, jogBlend) + wide),
        );
        blendTo(
          i + 1,
          -mix(0.36 - 0.22 * trail * side, 1.42 - 0.26 * trail * side, jogBlend),
          0,
          0,
        );
      }
      // Hips, chest and head
      blendTo(0, 0.1 * jogBlend, -mix(0.09, 0.13, jogBlend) * C, 0.05 * R);
      blendTo(
        1,
        mix(0.09, 0.2, jogBlend) + this.stoop + 0.02 * Math.cos(2 * angle),
        mix(0.23, 0.34, jogBlend) * C,
        -0.055 * R,
      );
      blendTo(2, mix(-0.03, -0.2, jogBlend), -mix(0.13, 0.2, jogBlend) * C, 0.03 * R);
      hipShift = handBlend * mix(0.012, 0.009, jogBlend) * R;
      for (const i of [7, 9])
        for (let e = 0; e < 3; e++) target[i * 4 + e] *= 1 + 0.1 * handBlend * (1 - jogBlend);
    }
    // Banking and looking
    if (this.bank && !posed[1]) leanBone(1, 0, 0, -this.bank);
    if (this.look || this.lookP)
      turnBone(2, clamp(this.lookP || 0, -0.5, 0.5), clamp(this.look || 0, -1.05, 1.05));
    // Ease the bones towards the target pose
    const ease = 1 - Math.exp(-dt * stiffness),
      current = this.a;
    for (let i = 0; i < 15; i++) {
      const offset = i * 4;
      let dotProduct = 0,
        normaliser = 0;
      for (let e = 0; e < 4; e++) {
        dotProduct += current[offset + e] * target[offset + e];
        normaliser += target[offset + e] ** 2;
      }
      normaliser = (dotProduct < 0 ? -1 : 1) / (Math.sqrt(normaliser) || 1);
      let lengthSq = 0;
      for (let e = 0; e < 4; e++) {
        current[offset + e] += (target[offset + e] * normaliser - current[offset + e]) * ease;
        lengthSq += current[offset + e] ** 2;
      }
      lengthSq = 1 / Math.sqrt(lengthSq);
      this.bones[i].quaternion.set(
        (current[offset] *= lengthSq),
        (current[offset + 1] *= lengthSq),
        (current[offset + 2] *= lengthSq),
        (current[offset + 3] *= lengthSq),
      );
    }
    this.y += (this.gy - this.y) * ease;
    this.bones[0].position.y = design.rest[0][1] + this.y;
    this.sx += (hipShift - this.sx) * ease;
    this.bones[0].position.x = design.rest[0][0] + this.sx;
  }
  /** Builds the nets this person's clothes and hair hang in. */
  nets() {
    const design = this.D,
      hangingNets = [];
    // Skirts, coats and capes: layer 1 and 2
    for (const layer of [1, 2]) {
      const name = design.wear.find((garmentName) => NETS[garmentName] === layer),
        cloth = name && garment(design, name, 0);
      if (!cloth) continue;
      const top = TOP[name] || 1;
      let hemY = 9;
      for (let i = 0; i < cloth.n; i++) hemY = Math.min(hemY, cloth.p[i * 3 + 1]);
      if (layer === 1) {
        this.hang.x = top;
        this.hang.y = hemY;
      } else {
        this.hang.z = top;
        this.hang.w = hemY;
      }
      hangingNets.push(
        new Net(layer - 1, cloth, top, hemY, (i) => cloth.p[i * 3 + 1] < top + 0.04),
      );
    }
    // Hair
    if (design.style) {
      const hairGeometry = locks(design),
        positions = hairGeometry.attributes.position.array,
        swayWeights = hairGeometry.attributes.sway.array;
      let top = -9,
        lowest = 9;
      for (let i = 0; i < swayWeights.length; i++)
        if (swayWeights[i] > 0.03) {
          top = Math.max(top, positions[i * 3 + 1]);
          lowest = Math.min(lowest, positions[i * 3 + 1]);
        }
      if (top - lowest > 0.04) {
        this.locks.x = top;
        this.locks.y = lowest;
        hangingNets.push(
          new Net(
            2,
            { n: swayWeights.length, p: positions },
            top,
            lowest,
            (i) => swayWeights[i] > 0.03,
          ),
        );
      }
      hairGeometry.dispose();
    }
    return new Drape(hangingNets);
  }
  /** Holds each foot where it landed until it lifts again, so nobody skates. Call after placing the figure. */
  plant(dt, speed, enabled = true) {
    this.o.updateMatrixWorld(true);
    const bones = this.bones,
      groundY = this.o.position.y;
    this.feet ??= [7, 9].map((i) => ({
      // Per foot: i is the thigh bone, down whether planted, at where it landed, off the correction applied
      i,
      down: false,
      at: new THREE.Vector3(),
      off: new THREE.Vector3(),
    }));
    for (const footState of this.feet) {
      const thigh = bones[footState.i],
        shin = bones[footState.i + 1],
        foot = bones[footState.i === 7 ? 13 : 14],
        hipPos = thigh.getWorldPosition(new THREE.Vector3()),
        kneePos = shin.getWorldPosition(new THREE.Vector3()),
        anklePos = foot.getWorldPosition(new THREE.Vector3()),
        ankleHeight = this.D.rest[footState.i === 7 ? 13 : 14][1] * this.s,
        clearance = anklePos.y - groundY - ankleHeight,
        wasDown = footState.down;
      footState.down = enabled && speed > 0.08 && clearance < (wasDown ? 0.055 : 0.03);
      if (footState.down && !wasDown) footState.at.copy(anklePos).add(footState.off);
      if (footState.down)
        footState.off
          .set(footState.at.x - anklePos.x, 0, footState.at.z - anklePos.z)
          .clampLength(0, 0.24);
      else footState.off.multiplyScalar(Math.exp(-dt * 11));
      const target = anklePos.clone().add(footState.off);
      target.y = Math.max(target.y, groundY + ankleHeight);
      // Bend the knee, then swing the thigh so the ankle reaches the target
      if (target.distanceToSquared(anklePos) < 1e-6) continue;
      const thighLength = hipPos.distanceTo(kneePos),
        shinLength = kneePos.distanceTo(anklePos),
        reach = Math.min(target.distanceTo(hipPos), (thighLength + shinLength) * 0.9995),
        kneeBend = (distance) =>
          Math.PI -
          Math.acos(
            clamp(
              (thighLength * thighLength + shinLength * shinLength - distance * distance) /
                (2 * thighLength * shinLength),
              -1,
              1,
            ),
          ),
        footTurn = foot.getWorldQuaternion(new THREE.Quaternion()),
        parentTurn = thigh.parent.getWorldQuaternion(new THREE.Quaternion());
      shin.quaternion.multiply(
        TEMP_QUAT.setFromAxisAngle(X, kneeBend(reach) - kneeBend(anklePos.distanceTo(hipPos))),
      );
      thigh.updateMatrixWorld(true);
      foot.getWorldPosition(anklePos).sub(hipPos).normalize();
      TEMP_QUAT.setFromUnitVectors(anklePos, target.sub(hipPos).normalize());
      thigh.quaternion
        .premultiply(parentTurn)
        .premultiply(TEMP_QUAT)
        .premultiply(parentTurn.invert());
      thigh.updateMatrixWorld(true);
      foot.quaternion.copy(shin.getWorldQuaternion(TEMP_QUAT).invert().multiply(footTurn));
    }
  }
  /** Hair and cloth: a damped spring pulled by the wind and left behind by the body. Call after placing the figure. */
  blow(dt, heading) {
    if (!this.out) return;
    const position = this.o.position;
    this.was ??= position.clone();
    const jumped = position.distanceToSquared(this.was) > 4,
      stepTime = clamp(dt, 0.001, 0.05);
    if (jumped) this.was.copy(position);
    const vx = (position.x - this.was.x) / stepTime,
      vz = (position.z - this.was.z) / stepTime;
    this.was.copy(position);
    // Damped spring towards the push from wind and movement
    const gust = U.gust.value,
      pushX = clamp(gust.x * 0.05 - vx * 0.055, -0.42, 0.42),
      pushZ = clamp(gust.y * 0.05 - vz * 0.055, -0.42, 0.42),
      swing = this.swing,
      velocity = this.vel;
    velocity.x += ((pushX - swing.x) * 34 - velocity.x * 4.6) * stepTime;
    velocity.z += ((pushZ - swing.z) * 34 - velocity.z * 4.6) * stepTime;
    swing.x += velocity.x * stepTime;
    swing.z += velocity.z * stepTime;
    const cosHeading = Math.cos(heading),
      sinHeading = Math.sin(heading);
    this.sway
      .set(
        swing.x * cosHeading - swing.z * sinHeading,
        0,
        swing.x * sinHeading + swing.z * cosHeading,
      )
      .multiplyScalar(1 / this.s);
    if (this.slot >= 0) this.drape.step(this, stepTime);
  }
  /** Expressions, blinking and glances. at is a point to look at, voice is how open the mouth is (0..1). */
  live(dt, at, voice = 0, mood = 0) {
    const morph = this.morph,
      easeMorph = (index, goal, rate) => {
        morph[index] += (goal - morph[index]) * Math.min(1, dt * rate);
      };
    // Blinking and mouth shapes
    this.blinkT -= dt;
    if (this.blinkT < -0.16) this.blinkT = 1.6 + Math.random() * 4.2;
    morph[3] = this.blinkT < 0 ? Math.sin(clamp(-this.blinkT / 0.16, 0, 1) * Math.PI) : 0;
    this.mood += (mood - this.mood) * Math.min(1, dt * 2);
    const wobble = Math.sin(performance.now() * 0.013 + this.ph);
    easeMorph(0, voice * 0.75, 22);
    easeMorph(1, voice * (0.35 + 0.35 * wobble), 14);
    easeMorph(2, Math.max(0, this.mood) * 0.55, 4);
    easeMorph(5, Math.max(0, -this.mood) * 0.8, 4);
    easeMorph(4, voice > 0.5 ? 0.35 : Math.max(0, this.mood) * 0.15, 6);
    this.ea.set(morph[0], morph[1], morph[2]);
    this.eb.set(morph[3], morph[4], morph[5]);
    if (!this.balls) return;
    // Eyes: small random darts, turned towards lookTarget if there is one
    this.dart -= dt;
    if (this.dart < 0) {
      this.dart = 0.5 + Math.random() * 2.2;
      this.eye[2] = (Math.random() - 0.5) * (at ? 0.07 : 0.5);
      this.eye[3] = (Math.random() - 0.5) * (at ? 0.05 : 0.16);
    }
    let yaw = this.eye[2],
      pitch = this.eye[3];
    if (at) {
      this.bones[2].worldToLocal(TEMP_VECTOR.copy(at));
      TEMP_VECTOR.y -= 0.04;
      if (TEMP_VECTOR.z > 0) {
        yaw += Math.atan2(TEMP_VECTOR.x, TEMP_VECTOR.z);
        pitch -= Math.atan2(TEMP_VECTOR.y, Math.hypot(TEMP_VECTOR.x, TEMP_VECTOR.z));
      }
    }
    const eye = this.eye;
    eye[0] += (clamp(yaw, -0.5, 0.5) - eye[0]) * Math.min(1, dt * 26);
    eye[1] += (clamp(pitch, -0.3, 0.3) - eye[1]) * Math.min(1, dt * 26);
    for (const eyeball of this.balls) eyeball.rotation.set(eye[1], eye[0], 0, 'YXZ');
  }
}
