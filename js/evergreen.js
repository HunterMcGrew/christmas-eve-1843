// Fir boughs, bare twigs and market goods, cut from Poly Haven scans (CC0). The pictures come from town-assets/tools/fir.html.
import * as THREE from 'three';
import { Batch, U, lit, mix, smooth, rng, shift, tier, windAt, paint } from './geo.js';
import {
  attribute,
  cameraPosition,
  dot,
  float,
  max,
  normalize,
  pow,
  normalViewGeometry,
  normalWorldGeometry,
  positionLocal,
  positionWorld,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

/** Where each picture sits in the atlas: u0, v0 (stem end), u1, v1 (tip). */
const TILE = {
  bough: [0, 0, 0.4375, 1],
  slim: [0.4375, 0.375, 0.75, 1],
  sprig: [0.4375, 0, 0.6875, 0.375],
  twigs: [0.6875, 0, 1, 0.375],
  tall: [0.75, 0.375, 1, 1],
};
let colour, mask, shapes, props;
/** Loads the needle atlas and the scanned props. low picks the small textures. */
export async function loadEvergreen(low) {
  const suffix = low ? '-s' : '',
    get = (file, srgb) =>
      new THREE.TextureLoader().loadAsync(`tex/${file}${suffix}.webp`).then((map) => {
        map.anisotropy = low ? 2 : 8;
        if (srgb) map.colorSpace = THREE.SRGBColorSpace;
        return map;
      });
  [colour, mask, props, shapes] = await Promise.all([
    get('fir-c', true),
    get('fir-m'),
    get('props', true),
    fetch('tex/props.json').then((response) => {
      if (!response.ok) throw Error('tex/props.json: ' + response.status);
      return response.json();
    }),
  ]);
}
/** Needles, with snow lying on whatever faces up. Whole numbers added to u mark the layers that give the snow its thickness. */
export function firMaterial(tree) {
  const layer = uv().x.floor(),
    atlasUv = vec2(uv().x.fract(), uv().y),
    needleColour = texture(colour, atlasUv).rgb,
    maskSample = texture(mask, atlasUv),
    up = normalWorldGeometry.y,
    distance = cameraPosition.sub(positionWorld).length();
  const snow = smoothstep(
      0,
      0.13,
      maskSample.g
        .add(up.sub(0.75).mul(0.5))
        .add(U.cover.sub(0.5).mul(0.16))
        .sub(layer.mul(0.075))
        .sub(0.53),
    )
      .mul(smoothstep(0.1, 0.4, up))
      .toVar(),
    needles = maskSample.r.mul(distance.mul(0.045).add(1)),
    extra = tree ? attribute('extra', 'vec2') : null;
  const material = lit(
    { vertexColors: true, roughness: 0.72, alphaTest: 0.42 },
    {
      base: needleColour.mul(vec3(0.74, 1.12, 1.08)).mul(paint),
      alpha: select(layer.greaterThan(0.5), snow, max(needles, snow.mul(step(0.5, up)))),
      normal: normalViewGeometry,
      snow: () => snow,
      self:
        tree &&
        (({ base }) =>
          mix3(base, vec3(0.34, 0.36, 0.42), snow)
            .mul(vec3(1, 0.5, 0.17))
            .mul(extra.x)
            .mul(
              sin(U.time.mul(7).add(positionWorld.x.mul(3)).add(positionWorld.y.mul(5)))
                .mul(0.08)
                .add(1),
            )
            .mul(1.5)),
    },
  );
  material.side = THREE.DoubleSide; // set here, not above, so the soft outward normals are not flipped on the back of a bough
  if (tree) {
    const wind = windAt(positionWorld),
      bendAmount = extra.y;
    material.positionNode = shift(
      vec3(
        wind.x,
        sin(U.time.mul(1.6).add(positionLocal.x.mul(2)).add(positionLocal.z))
          .mul(wind.length())
          .mul(0.35),
        wind.y,
      )
        .mul(bendAmount.mul(bendAmount))
        .mul(0.012),
    );
  }
  return material;
}
// Linear blend between two shader values
const mix3 = (a, b, t) => a.add(b.sub(a).mul(t));
/** Blown glass and gilt: dark in the body, bright where it catches the sky, the lamps or the hundred flames around it. */
export function shinyMaterial(varnish) {
  return lit(
    { vertexColors: true, roughness: 0.12, metalness: 0.85 },
    {
      self: ({ base }) => {
        const view = normalize(positionWorld.sub(cameraPosition)),
          normal = normalWorldGeometry,
          reflected = view.sub(normal.mul(dot(view, normal).mul(2))).toVar(),
          rim = pow(float(1).sub(dot(view, normal).abs()), 3),
          capped = base.min(1),
          swirl = reflected
            .mul(vec3(4, 5, 4))
            .add(sin(reflected.yzx.mul(3).add(positionWorld.mul(2.3)))),
          flames = smoothstep(0.9, 1, sin(swirl.x).mul(sin(swirl.y)).mul(sin(swirl.z)).abs());
        return max(base.sub(1), 0)
          .add(varnish.mul(capped.mul(0.7).add(0.3)))
          .add(capped.mul(vec3(0.3, 0.2, 0.12)).mul(normal.y.mul(0.35).add(0.5)))
          .add(vec3(1.1, 0.6, 0.24).mul(flames).mul(capped.mul(0.75).add(0.12)))
          .add(vec3(0.16, 0.17, 0.3).mul(rim));
      },
    },
  );
}
// The material for the scanned props
export const propMaterial = () =>
  lit({ vertexColors: true, roughness: 0.6 }, { base: texture(props, uv()).rgb.mul(paint) });
/** Adds a scanned prop. Its size is real, so s is usually 1. s may be [x, y, z]. */
export function prop(batch, name, x, y, z, ry = 0, s = 1, tint = [1, 1, 1], tilt = 0) {
  const shape = shapes[name],
    first = batch.p.length / 3,
    [sx, sy, sz] = Array.isArray(s) ? s : [s, s, s];
  batch.at(
    x,
    y,
    z,
    () => {
      for (let i = 0; i < shape.p.length; i += 3)
        batch.v(
          (shape.p[i] / 1000) * sx,
          (shape.p[i + 1] / 1000) * sy,
          (shape.p[i + 2] / 1000) * sz,
          shape.n[i] / sx,
          shape.n[i + 1] / sy,
          shape.n[i + 2] / sz,
          shape.t[(i / 3) * 2],
          shape.t[(i / 3) * 2 + 1],
          tint,
        );
    },
    ry,
    tilt,
  );
  for (const i of shape.i) batch.i.push(first + i);
}
/** One flat card from a to b. side is half its width, as a vector; n is the way it faces for lighting. */
export function sprig(batch, tile, a, c, side, n, tint = [1, 1, 1]) {
  const [u0, v0, u1, v1] = TILE[tile],
    first = batch.v(a[0] - side[0], a[1] - side[1], a[2] - side[2], ...n, u0, v0, tint);
  batch.v(a[0] + side[0], a[1] + side[1], a[2] + side[2], ...n, u1, v0, tint);
  batch.v(c[0] + side[0], c[1] + side[1], c[2] + side[2], ...n, u1, v1, tint);
  batch.v(c[0] - side[0], c[1] - side[1], c[2] - side[2], ...n, u0, v1, tint);
  batch.i.push(first, first + 1, first + 2, first, first + 2, first + 3);
}

/** The tree in the square: spruce boughs in whorls, wax candles, blown glass, gilt beads and a star. Returns the meshes, standing at the origin, and where the flames are. */
export function christmasTree(height, shiny) {
  const random = rng(1848),
    low = tier.low,
    // Batch arrays used below: p holds positions, i triangle indices
    foliage = new Batch(),
    decorations = new Batch(),
    segments = low ? 4 : 6,
    shells = low ? 1 : 3,
    radiusAt = (t) => (1 - t) ** 0.9 * height * 0.325 + 0.12,
    tips = [],
    flames = [],
    bends = [],
    BOTTOM_Y = 1.7,
    TOP_Y = height - 0.55;
  // One bough: a curved card plus hanging sprigs. Returns a function giving points along its middle.
  const bough = (y, angle, reach, pitch, droop, roll, tile, snowy) => {
    const cosAngle = Math.cos(angle),
      sinAngle = Math.sin(angle),
      [u0, v0, u1, v1] = TILE[tile],
      width = reach * (tile === 'bough' ? 0.6 : 0.66),
      curve = (along) => [
        reach * along * Math.cos(pitch * 0.6),
        y +
          reach * (Math.sin(pitch) * along - droop * along * along + 0.17 * along * along * along),
      ];
    const at = (along, x, lift) => {
        const [outward, curveY] = curve(along),
          sag = x * x * width * 0.2 * (1 - along * 0.4);
        return [
          sinAngle * outward + (cosAngle * x * width) / 2,
          curveY - sag + (x * roll * width) / 2 + lift,
          cosAngle * outward - (sinAngle * x * width) / 2,
        ];
      },
      put = (along, x, lift, normal, u, v, shade) => {
        foliage.v(...at(along, x, lift), ...normal, u, v, [shade, shade, shade]);
        bends.push(along * Math.min(1, reach / 2));
      };
    const sheet = (lift, layer) => {
      const first = foliage.p.length / 3;
      for (let j = 0; j <= segments; j++)
        for (const x of [-1, 0, 1]) {
          const along = j / segments,
            normal = [
              sinAngle * 0.5 * along + cosAngle * x * 0.42,
              0.85,
              cosAngle * 0.5 * along - sinAngle * x * 0.42,
            ];
          put(
            along,
            x,
            lift * Math.sin(Math.PI * Math.min(1, along * 1.15 + 0.02)),
            normal,
            mix(u0, u1, x / 2 + 0.5) + layer,
            mix(v0, v1, along),
            layer ? 1 : 0.3 + 0.7 * smooth(0.1, 0.75, along),
          );
        }
      for (let j = 0; j < segments; j++)
        for (let i = 0; i < 2; i++) {
          const corner = first + j * 3 + i;
          foliage.i.push(corner, corner + 1, corner + 4, corner, corner + 4, corner + 3);
        }
    };
    sheet(0, 0);
    if (snowy)
      for (let shell = 1; shell <= shells; shell++) sheet(0.028 * shell * (low ? 2 : 1), shell);
    for (const along of low ? [0.45, 0.8] : [0.3, 0.48, 0.64, 0.79, 0.92])
      for (const side of [-1, 1]) {
        // sprigs hang below, facing out, so there is no gap to see through
        const x = side * (0.18 + random() * 0.42),
          sprigLength =
            Math.min(0.42, 0.14 + reach * 0.14) * (0.8 + random() * 0.5) * (low ? 1.5 : 1),
          root = at(along, x, 0.02),
          lean = side * (0.1 + random() * 0.35),
          halfWidth = sprigLength * 0.36,
          shade = (0.34 + 0.5 * along) * (0.8 + random() * 0.3);
        sprig(
          foliage,
          random() < 0.5 ? 'sprig' : 'slim',
          root,
          [
            root[0] + sinAngle * sprigLength * 0.3 + cosAngle * lean * sprigLength,
            root[1] - sprigLength,
            root[2] + cosAngle * sprigLength * 0.3 - sinAngle * lean * sprigLength,
          ],
          [cosAngle * halfWidth, lean * halfWidth, -sinAngle * halfWidth],
          [sinAngle * 0.9, 0.1, cosAngle * 0.9],
          [shade, shade, shade],
        );
        bends.push(along * 0.6, along * 0.6, along, along);
      }
    return (along) => at(along, 0, 0);
  };
  // Whorls of boughs, bottom to top; tips records f (point along the bough), a angle, t height up the tree (0..1), L length, y
  const rows = low ? 19 : 27;
  for (let i = 0; i < rows; i++) {
    const t = (i / (rows - 1)) ** 1.04 * 0.965,
      radius = radiusAt(t),
      count = Math.max(5, Math.round((radius * 6.283) / (low ? 1.05 : 0.82))),
      offset = i * 2.4;
    for (let k = 0; k < count; k++) {
      const boughLength = radius * (i % 2 ? 0.9 : 1) * (0.8 + random() * 0.32),
        angle = offset + ((k + (random() - 0.5) * 0.55) / count) * 6.283,
        y = BOTTOM_Y + t * (TOP_Y - BOTTOM_Y) + (random() - 0.5) * 0.2;
      const pointAlong = bough(
        y,
        angle,
        boughLength,
        mix(0.02, 0.75, t ** 1.4) + (random() - 0.5) * 0.16,
        mix(0.24, 0.1, t),
        (random() - 0.5) * 0.5,
        random() < 0.6 ? 'bough' : 'slim',
        random() < 0.78,
      );
      tips.push({ f: pointAlong, a: angle, t, L: boughLength, y });
    }
  }
  // The top spike
  for (let k = 0; k < 3; k++) {
    const angle = k * 1.047;
    sprig(
      foliage,
      'slim',
      [0, height - 1.5, 0],
      [0, height + 0.02, 0],
      [Math.cos(angle) * 0.3, 0, Math.sin(angle) * 0.3],
      [Math.sin(angle) * 0.5, 0.5, Math.cos(angle) * 0.5],
    );
    bends.push(0, 0, 0.1, 0.1);
  }
  // candles stand on the boughs; glass and gilt hang from their ends
  const GLASS = [
      [0.62, 0.02, 0.035],
      [0.72, 0.42, 0.07],
      [0.05, 0.2, 0.09],
      [0.62, 0.02, 0.035],
      [0.75, 0.72, 0.66],
      [0.07, 0.12, 0.32],
    ],
    gold = [0.8, 0.5, 0.12];
  let choice = 0;
  for (const tip of tips) {
    choice = (choice + 0.618034) % 1;
    if (tip.t > 0.93) continue;
    if (choice < 0.34) {
      const [x, y, z] = tip.f(0.92),
        cupY = y + 0.03;
      decorations.lathe(
        x,
        z,
        [
          [0.012, cupY - 0.05],
          [0.05, cupY],
          [0.056, cupY + 0.014],
          [0, cupY + 0.012],
        ],
        gold,
        8,
      );
      decorations.cyl(x, cupY + 0.01, z, 0.0155, 0.013, 0.13, [0.86, 0.8, 0.66], 7);
      decorations.sph(x, cupY + 0.172, z, 0.011, 0.032, 0.011, [5.5, 2.9, 0.9], 6, 5);
      flames.push([x, cupY + 0.175, z]);
    } else if (choice < 0.68) {
      const [x, y, z] = tip.f(0.98),
        radius = 0.055 + random() * 0.04,
        glass = GLASS[Math.floor(random() * 6)],
        ballY = y - radius - 0.07;
      decorations.sph(
        x,
        ballY,
        z,
        radius,
        radius * (random() < 0.25 ? 1.5 : 1),
        radius,
        glass,
        low ? 9 : 16,
        low ? 6 : 11,
      );
      decorations.cyl(x, ballY + radius * 0.92, z, 0.016, 0.014, 0.026, gold, 6);
      decorations.bar([x, ballY + radius, z], [x, y, z], 0.002, gold, 3);
    } else if (choice < 0.78) {
      const [x, y, z] = tip.f(0.97);
      decorations.at(
        x,
        y + 0.02,
        z,
        () => {
          for (const side of [-1, 1]) {
            decorations.loft(
              [
                [0, 0, 0, 0.012, 0.004],
                [side * 0.06, 0.035, 0.01, 0.03, 0.005],
                [side * 0.1, 0, 0.012, 0.02, 0.004],
                [side * 0.05, -0.02, 0.01, 0.012, 0.004],
                [0, 0, 0.004, 0.01, 0.004],
              ],
              [0.55, 0.02, 0.04],
              6,
              { sub: 2, right: [0, 0, 1] },
            );
            decorations.quad(
              [side * 0.01, 0, 0.01],
              [side * 0.03, 0, 0.01],
              [side * 0.07, -0.16, 0.03],
              [side * 0.035, -0.17, 0.03],
              [0.5, 0.02, 0.035],
            );
          }
        },
        tip.a,
      );
    }
  }
  // Gilt bead garland
  const turns = 8,
    beads = low ? 300 : 640;
  for (let k = 0; k < beads; k++) {
    const t = 1 - Math.sqrt(1 - (k / beads) * 0.985),
      angle = t * turns * 6.283,
      radius = radiusAt(t) * 0.99,
      y =
        BOTTOM_Y +
        t * (TOP_Y - BOTTOM_Y) -
        radius * 0.13 -
        Math.abs(Math.sin(angle * 3.5)) * 0.11 * (1 - t * 0.6);
    decorations.sph(
      Math.sin(angle) * radius,
      y,
      Math.cos(angle) * radius,
      0.019,
      0.019,
      0.019,
      k % 6 === 5 ? [0.6, 0.02, 0.03] : gold,
      5,
      4,
    );
  }
  // Star
  decorations.at(
    0,
    height + 0.3,
    0,
    () => {
      for (let k = 0; k < 16; k++) {
        const starPoint = (i) => {
          const angle = (i / 16) * 6.283,
            radius = i % 2 ? 0.13 : i % 4 ? 0.3 : 0.46;
          return [Math.sin(angle) * radius, Math.cos(angle) * radius, 0];
        };
        decorations.tri(starPoint(k), [0, 0, 0.085], starPoint(k + 1), [2.5, 1.65, 0.55]);
        decorations.tri(starPoint(k + 1), [0, 0, -0.085], starPoint(k), [2.5, 1.65, 0.55]);
      }
    },
    0.5,
  );
  decorations.cyl(0, height - 0.1, 0, 0.03, 0.015, 0.3, gold, 6);
  // each flame lights the needles round it
  const count = foliage.p.length / 3,
    extra = new Float32Array(count * 2),
    positions = foliage.p;
  for (let i = 0; i < count; i++) {
    let warmth = 0;
    for (const flame of flames) {
      const dy = positions[i * 3 + 1] - flame[1];
      if (dy > 1.1 || dy < -1.1) continue;
      const dx = positions[i * 3] - flame[0],
        dz = positions[i * 3 + 2] - flame[2];
      warmth += 0.035 / (dx * dx + dy * dy + dz * dz + 0.035);
    }
    extra[i * 2] = Math.min(1.1, warmth);
    extra[i * 2 + 1] = bends[i];
  }
  const geometry = foliage.geometry();
  geometry.setAttribute('extra', new THREE.BufferAttribute(extra, 2));
  const green = new THREE.Mesh(geometry, firMaterial(true)),
    trim = new THREE.Mesh(decorations.geometry(true), shiny);
  green.castShadow = !low;
  green.receiveShadow = !low;
  return { green, trim, flames };
}
