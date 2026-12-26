// What clothes and skin are made of. Small repeating pictures, drawn once in code, that add thread, grain and pores without adding a single point to anybody.
import * as THREE from 'three';
import {
  Fn,
  abs,
  cross,
  faceDirection,
  float,
  floor,
  fract,
  normalGeometry,
  normalViewGeometry,
  normalize,
  positionGeometry,
  positionView,
  select,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import { rng } from './geo.js';

/** Each cloth: metres one picture covers, how strongly it catches the light, how strongly it colours, and its height and shade at a point. */
// wave: smooth ripple between 0 and 1 with period 1, tri: the same as a zigzag
const TAU = Math.PI * 2,
  wave = (v) => 0.5 + 0.5 * Math.cos(v * TAU),
  tri = (v) => 1 - Math.abs((v - Math.floor(v)) * 2 - 1);
// name: [metres covered, light, colour, draw(u, v, noise, cell) returning [height, shade]]
const CLOTH = {
  felt: [
    0.09,
    0.5,
    0.5,
    (u, v, noise) => [noise(u, v, 24) * 0.6 + noise(u, v, 60) * 0.4, noise(u, v, 12)],
  ],
  herring: [
    0.1,
    0.9,
    0.55,
    (u, v, noise) => {
      const column = u * 8,
        across = column - Math.floor(column),
        slant = v * 16 + (Math.floor(column) % 2 ? across : 1 - across) * 2,
        ridge = wave(slant) * (across < 0.06 ? 0.3 : 1);
      return [ridge * 0.8 + noise(u, v, 64) * 0.2, 0.2 + ridge * 0.6 + noise(u, v, 16) * 0.2];
    },
  ],
  linen: [
    0.045,
    0.8,
    0.3,
    (u, v, noise) => {
      const a = u * 24,
        b = v * 24,
        over = (Math.floor(a) + Math.floor(b)) % 2;
      return [
        (over ? tri(a) * 0.6 + tri(b) * 0.4 : tri(b) * 0.6 + tri(a) * 0.4) *
          (0.7 + noise(u, v, 24) * 0.5),
        0.3 + noise(u, v, 24) * 0.4,
      ];
    },
  ],
  knit: [
    0.062,
    1.5,
    0.8,
    (u, v) => {
      const a = u * 8,
        across = a - Math.floor(a),
        offCentre = Math.abs(across - 0.5) * 2,
        row = wave(v * 10 - offCentre * 0.8 + 0.1);
      return [
        Math.sqrt(Math.max(0, 1 - (offCentre * 2 - 1) ** 2)) * (0.45 + row * 0.55),
        0.15 + (1 - Math.abs(offCentre * 2 - 1)) * 0.45 + row * 0.4,
      ];
    },
  ],
  leather: [
    0.05,
    0.7,
    0.4,
    (u, v, noise, cell) => {
      const [nearest, secondNearest] = cell(u, v, 18),
        edge = Math.min(1, (secondNearest - nearest) * 3.2);
      return [edge * 0.8 + noise(u, v, 40) * 0.2, 0.25 + edge * 0.5];
    },
  ],
  brocade: [
    0.075,
    0.7,
    1,
    (u, v, noise) => {
      const x = ((u * 2 + (Math.floor(v * 2) % 2) * 0.5) % 1) - 0.5,
        y = ((v * 2) % 1) - 0.5,
        radius = Math.hypot(x, y * 0.8),
        angle = Math.atan2(y, x),
        leaf = Math.cos(angle * 4) * 0.09 + 0.22,
        on = (radius < leaf && radius > 0.05) || Math.abs(radius - 0.4) < 0.022 ? 1 : 0;
      return [on * 0.7 + wave((u + v) * 32) * 0.25, on * 0.75 + 0.12];
    },
  ],
  check: [
    0.17,
    0.6,
    0.85,
    (u, v, noise) => {
      const band = (q) => {
          q = (q * 2) % 1;
          return q < 0.28 ? 1 : q > 0.58 && q < 0.64 ? 0.75 : q > 0.7 && q < 0.73 ? 0.4 : 0;
        },
        twill = Math.floor((u + v) * 48) % 2;
      return [
        wave((u + v) * 48) * 0.7 + noise(u, v, 64) * 0.3,
        0.68 - (twill ? band(u) : band(v)) * 0.33 - (band(u) + band(v)) * 0.13,
      ];
    },
  ],
  stripe: [
    0.09,
    0.6,
    0.8,
    (u, v, noise) => {
      const across = (u * 6) % 1;
      return [
        wave((u + v) * 40) * 0.7 + noise(u, v, 64) * 0.3,
        across < 0.12 ? 0.95 : across < 0.2 ? 0.2 : 0.45 + noise(u, v, 30) * 0.1,
      ];
    },
  ],
  skin: [
    0.034,
    0.55,
    0.35,
    (u, v, noise, cell) => {
      const [nearest, secondNearest] = cell(u, v, 20),
        pore = Math.max(0, 1 - nearest * 3.4),
        line = Math.min(1, (secondNearest - nearest) * 2.6);
      return [
        line * 0.65 - pore * 0.5 + noise(u, v, 30) * 0.3,
        0.5 + line * 0.12 - pore * 0.3 + (noise(u, v, 6) - 0.5) * 0.5,
      ];
    },
  ],
  crease: [
    0.55,
    1,
    0.5,
    (u, v, noise) => {
      const x = u + noise(u, v, 3) * 0.5 + noise(u, v, 7) * 0.16,
        y = v + noise(v, u, 3) * 0.5 + noise(v, u, 8) * 0.16,
        a = noise(x, y, 5) * 0.65 + noise(y, x, 11) * 0.35;
      return [a, 0.3 + a * 0.4];
    },
  ],
};
export const LAYER = Object.fromEntries(Object.keys(CLOTH).map((k, i) => [k, i]));
let sheet;
/** Draws every cloth into one layer of an array texture: red and green hold the slope, blue the shade, alpha the height. */
export function weave(low) {
  const resolution = low ? 128 : 256,
    cloths = Object.values(CLOTH),
    texels = new Uint8Array(resolution * resolution * 4 * cloths.length),
    heights = new Float32Array(resolution * resolution);
  cloths.forEach(([size, , , draw], layerIndex) => {
    // Seeded noise for this cloth. grids keeps the random values already made.
    const random = rng(layerIndex + 3),
      grids = {},
      soft = (t) => t * t * (3 - 2 * t),
      wrapped = (grid, side, x, y) =>
        grid[(((y % side) + side) % side) * side + (((x % side) + side) % side)];
    // Smooth noise that repeats, with cells random values along each side
    const noise = (u, v, cells) => {
      const grid = (grids[cells] ??= Float32Array.from({ length: cells * cells }, random)),
        x = u * cells,
        y = v * cells,
        i = Math.floor(x),
        j = Math.floor(y),
        blendX = soft(x - i),
        blendY = soft(y - j);
      return (
        (wrapped(grid, cells, i, j) * (1 - blendX) + wrapped(grid, cells, i + 1, j) * blendX) *
          (1 - blendY) +
        (wrapped(grid, cells, i, j + 1) * (1 - blendX) +
          wrapped(grid, cells, i + 1, j + 1) * blendX) *
          blendY
      );
    };
    // Distances to the nearest and second nearest of one jittered point per grid square
    const cell = (u, v, cells) => {
      const jitterX = (grids['c' + cells] ??= Float32Array.from({ length: cells * cells }, random)),
        jitterY = (grids['d' + cells] ??= Float32Array.from({ length: cells * cells }, random)),
        i = Math.floor(u * cells),
        j = Math.floor(v * cells);
      let nearest = 9,
        secondNearest = 9;
      for (let y = j - 1; y < j + 2; y++)
        for (let x = i - 1; x < i + 2; x++) {
          const distance = Math.hypot(
            x + 0.15 + wrapped(jitterX, cells, x, y) * 0.7 - u * cells,
            y + 0.15 + wrapped(jitterY, cells, x, y) * 0.7 - v * cells,
          );
          if (distance < nearest) {
            secondNearest = nearest;
            nearest = distance;
          } else if (distance < secondNearest) secondNearest = distance;
        }
      return [nearest, secondNearest];
    };
    // Height and shade
    for (let y = 0; y < resolution; y++)
      for (let x = 0; x < resolution; x++) {
        const [height, shade] = draw(x / resolution, y / resolution, noise, cell),
          index = y * resolution + x;
        heights[index] = height;
        texels[(layerIndex * resolution * resolution + index) * 4 + 2] =
          Math.max(0, Math.min(1, shade)) * 255;
      }
    // Slope from the neighbouring heights, wrapping at the edges
    for (let y = 0; y < resolution; y++)
      for (let x = 0; x < resolution; x++) {
        const strength = (resolution / 256) * 3,
          dx =
            (heights[y * resolution + ((x + 1) % resolution)] -
              heights[y * resolution + ((x + resolution - 1) % resolution)]) *
            strength,
          dy =
            (heights[((y + 1) % resolution) * resolution + x] -
              heights[((y + resolution - 1) % resolution) * resolution + x]) *
            strength,
          magnitude = Math.hypot(dx, dy, 1),
          offset = (layerIndex * resolution * resolution + y * resolution + x) * 4;
        texels[offset] = (0.5 - (dx / magnitude) * 0.5) * 255;
        texels[offset + 1] = (0.5 - (dy / magnitude) * 0.5) * 255;
        texels[offset + 3] = Math.max(0, Math.min(1, heights[y * resolution + x])) * 255;
      }
  });
  // Pack into a texture
  sheet = new THREE.DataArrayTexture(texels, resolution, resolution, cloths.length);
  sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping;
  sheet.magFilter = THREE.LinearFilter;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = low ? 2 : 8;
  sheet.needsUpdate = true;
  return sheet;
}
/** Tips the surface by a bump measured along st, wherever its bones have carried it. */
export const tip = (st, bump) =>
  Fn(() => {
    const surfaceNormal = normalViewGeometry.mul(faceDirection).toVar(),
      positionDx = positionView.dFdx(),
      positionDy = positionView.dFdy(),
      perpX = cross(positionDy, surfaceNormal),
      perpY = cross(surfaceNormal, positionDx),
      stDx = st.dFdx(),
      stDy = st.dFdy(),
      tangent = perpX.mul(stDx.x).add(perpY.mul(stDy.x)).toVar(),
      bitangent = perpX.mul(stDx.y).add(perpY.mul(stDy.y)).toVar(),
      scale = tangent.dot(tangent).max(bitangent.dot(bitangent)).max(1e-20).inverseSqrt();
    return normalize(
      surfaceNormal.add(
        tangent.mul(scale).mul(bump.x).add(bitangent.mul(scale).mul(bump.y)).mul(faceDirection),
      ),
    );
  })();
/** Cloth laid on from the front or the side, whichever the surface faces. Returns the thread and where it was laid. */
export function lay(layer) {
  // Picks a number from each cloth according to the layer on each point
  const perLayer = (field) =>
      cloths
        .map((cloth, index) => [cloth[field], index])
        .slice(1)
        .reduce(
          (chosen, [value, index]) => select(layer.lessThan(index - 0.5), chosen, float(value)),
          float(cloths[0][field]),
        ),
    cloths = Object.values(CLOTH),
    side = abs(normalGeometry.x).greaterThan(abs(normalGeometry.z)),
    top = abs(normalGeometry.y).greaterThan(0.85),
    flat = (point) => select(top, point.xz, select(side, point.zy, point.xy)),
    position = positionGeometry,
    st = flat(position).toVar();
  // Reads one layer of the sheet at a given picture size in metres
  const sample = (layerNode, size) =>
    texture(sheet, st.div(size))
      .depth(layerNode)
      .grad(flat(position.dFdx()).div(size), flat(position.dFdy()).div(size));
  return {
    st,
    thread: sample(layer, perLayer(0)).toVar(),
    bump: perLayer(1),
    shade: perLayer(2),
    crease: () => sample(float(LAYER.crease), float(CLOTH.crease[0])).toVar(),
  };
}
/** The cloth and roughness packed into one number on each point. */
export const pack = (rough, layer) => rough + layer,
  roughOf = (v) => fract(v.add(1e-3)),
  layerOf = (v) => floor(v.add(1e-3));
