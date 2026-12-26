// Geometry builder, procedural textures, and the shader patch that lights the town.
import * as THREE from 'three';
import {
  Fn,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp as lim,
  dot,
  faceDirection,
  float,
  floor,
  fract,
  materialColor,
  max,
  mix as blend,
  normalMap,
  normalViewGeometry,
  normalWorld,
  normalWorldGeometry,
  normalize,
  parallaxDirection,
  positionGeometry,
  positionLocal,
  positionPrevious,
  positionWorld,
  pow,
  smoothstep,
  step,
  texture,
  texture3D,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';

/** Seeded random number generator: each call gives the next number from 0 up to 1. */
export const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** A random item from a list. */
export const pick = (random, list) => list[Math.floor(random() * list.length)];
// clamp holds x between two limits, mix blends from a to b by t
export const clamp = (x, low, high) => Math.min(high, Math.max(low, x)),
  mix = (a, b, t) => a + (b - a) * t;
/** Smooth 0..1 step as x goes between the two edges. */
export const smooth = (from, to, x) => {
  x = clamp((x - from) / (to - from), 0, 1);
  return x * x * (3 - 2 * x);
};

const colors = new Map();
/** '#hex' to linear [r, g, b], with an optional brightness. */
export const rgb = (colour, brightness = 1) => {
  if (Array.isArray(colour)) return brightness === 1 ? colour : colour.map((x) => x * brightness);
  let linear = colors.get(colour);
  if (!linear) {
    const parsed = new THREE.Color(colour);
    colors.set(colour, (linear = [parsed.r, parsed.g, parsed.b]));
  }
  return brightness === 1 ? linear : linear.map((x) => x * brightness);
};

/** A transform stack shared by several batches. */
export class Frame {
  m = new THREE.Matrix4();
  /** Calls draw with the stack moved, turned (ry, rx, rz) and scaled, then puts it back. */
  at(x, y, z, draw, ry = 0, rx = 0, rz = 0, scale = 1) {
    const outer = this.m;
    this.m = outer
      .clone()
      .multiply(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
          new THREE.Vector3(scale, scale, scale),
        ),
      );
    draw();
    this.m = outer;
  }
}

/** Collects the vertices and triangles of many shapes into one mesh. */
export class Batch {
  // p positions, n normals, t texture coordinates, c colours, i triangle indices, si bone indices, sw bone weights
  p = [];
  n = [];
  t = [];
  c = [];
  i = [];
  si = [];
  sw = [];
  bone = 0;
  q = 1; // q thins out curved shapes on weaker devices
  constructor(frame = new Frame(), skin = false) {
    this.f = frame;
    this.skin = skin;
  }
  at(...a) {
    this.f.at(...a);
  }
  /** Adds one vertex in the current frame and returns its index. weights is [boneA, boneB, blend]. */
  v(x, y, z, nx, ny, nz, u, v, colour, weights) {
    const elements = this.f.m.elements;
    this.p.push(
      elements[0] * x + elements[4] * y + elements[8] * z + elements[12],
      elements[1] * x + elements[5] * y + elements[9] * z + elements[13],
      elements[2] * x + elements[6] * y + elements[10] * z + elements[14],
    );
    const normalX = elements[0] * nx + elements[4] * ny + elements[8] * nz,
      normalY = elements[1] * nx + elements[5] * ny + elements[9] * nz,
      normalZ = elements[2] * nx + elements[6] * ny + elements[10] * nz,
      normalLength = Math.hypot(normalX, normalY, normalZ) || 1;
    this.n.push(normalX / normalLength, normalY / normalLength, normalZ / normalLength);
    this.t.push(u, v);
    this.c.push(colour[0], colour[1], colour[2]);
    if (this.skin) {
      if (weights) {
        this.si.push(weights[0], weights[1], 0, 0);
        this.sw.push(1 - weights[2], weights[2], 0, 0);
      } else {
        this.si.push(this.bone, 0, 0, 0);
        this.sw.push(1, 0, 0, 0);
      }
    }
    return this.p.length / 3 - 1;
  }
  /** Four corners, counter-clockwise from the front. uv is [u0, v0, u1, v1]. */
  quad(a, b, c, d, colour, uv) {
    colour = rgb(colour);
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = d[0] - a[0],
      vy = d[1] - a[1],
      vz = d[2] - a[2];
    const faceNormal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    uv ??= [0, 0, Math.hypot(ux, uy, uz) / 2, Math.hypot(vx, vy, vz) / 2];
    const first = this.v(...a, ...faceNormal, uv[0], uv[1], colour);
    this.v(...b, ...faceNormal, uv[2], uv[1], colour);
    this.v(...c, ...faceNormal, uv[2], uv[3], colour);
    this.v(...d, ...faceNormal, uv[0], uv[3], colour);
    this.i.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  /** One triangle. */
  tri(a, b, c, colour) {
    // UVs follow the wall plane
    colour = rgb(colour);
    const edgeAB = b.map((x, i) => x - a[i]),
      edgeAC = c.map((x, i) => x - a[i]),
      faceNormal = [
        edgeAB[1] * edgeAC[2] - edgeAB[2] * edgeAC[1],
        edgeAB[2] * edgeAC[0] - edgeAB[0] * edgeAC[2],
        edgeAB[0] * edgeAC[1] - edgeAB[1] * edgeAC[0],
      ];
    const first = this.v(...a, ...faceNormal, (a[0] + a[2]) / 2, a[1] / 2, colour);
    this.v(...b, ...faceNormal, (b[0] + b[2]) / 2, b[1] / 2, colour);
    this.v(...c, ...faceNormal, (c[0] + c[2]) / 2, c[1] / 2, colour);
    this.i.push(first, first + 1, first + 2);
  }
  /** Box centred on x and z, standing on y. skip lists faces to leave out: f k l r t b. top insets the lid. */
  box(x, y, z, w, h, d, colour, skip = 'b', top = 0) {
    const left = x - w / 2,
      right = x + w / 2,
      back = z - d / 2,
      front = z + d / 2,
      topY = y + h,
      inset = top,
      halfX = x / 2,
      halfY = y / 2,
      halfZ = z / 2,
      quarterWidth = w / 4,
      quarterDepth = d / 4,
      halfHeight = h / 2;
    // Front and back faces
    if (!skip.includes('f'))
      this.quad(
        [left, y, front],
        [right, y, front],
        [right - inset, topY, front - inset],
        [left + inset, topY, front - inset],
        colour,
        [halfX - quarterWidth, halfY, halfX + quarterWidth, halfY + halfHeight],
      );
    if (!skip.includes('k'))
      this.quad(
        [right, y, back],
        [left, y, back],
        [left + inset, topY, back + inset],
        [right - inset, topY, back + inset],
        colour,
        [halfX - quarterWidth, halfY, halfX + quarterWidth, halfY + halfHeight],
      );
    // Side faces
    if (!skip.includes('r'))
      this.quad(
        [right, y, front],
        [right, y, back],
        [right - inset, topY, back + inset],
        [right - inset, topY, front - inset],
        colour,
        [halfZ - quarterDepth, halfY, halfZ + quarterDepth, halfY + halfHeight],
      );
    if (!skip.includes('l'))
      this.quad(
        [left, y, back],
        [left, y, front],
        [left + inset, topY, front - inset],
        [left + inset, topY, back + inset],
        colour,
        [halfZ - quarterDepth, halfY, halfZ + quarterDepth, halfY + halfHeight],
      );
    // Lid and base
    if (!skip.includes('t'))
      this.quad(
        [left + inset, topY, front - inset],
        [right - inset, topY, front - inset],
        [right - inset, topY, back + inset],
        [left + inset, topY, back + inset],
        colour,
        [halfX - quarterWidth, halfZ - quarterDepth, halfX + quarterWidth, halfZ + quarterDepth],
      );
    if (!skip.includes('b'))
      this.quad([left, y, back], [right, y, back], [right, y, front], [left, y, front], colour, [
        halfX - quarterWidth,
        halfZ - quarterDepth,
        halfX + quarterWidth,
        halfZ + quarterDepth,
      ]);
  }
  /** A wall from a to b, with shading that changes up its height. */
  strips(fromX, toX, z, heights, shades, colour) {
    for (let row = 0; row + 1 < heights.length; row++) {
      this.quad(
        [fromX, heights[row], z],
        [toX, heights[row], z],
        [toX, heights[row + 1], z],
        [fromX, heights[row + 1], z],
        colour,
        [fromX / 2, heights[row] / 2, toX / 2, heights[row + 1] / 2],
      );
      const start = this.c.length - 12;
      for (let k = 0; k < 12; k++) this.c[start + k] *= shades[k < 6 ? row : row + 1];
    }
  }
  /** Smooth surface from surface(u, v) => [x, y, z], both 0..1. colour may be a function of (u, v, p). weightAt(u, v, p) gives [boneA, boneB, blend]. */
  // uSegments and vSegments count the pieces along u and v. open leaves the u edges unjoined.
  grid(
    uSegments,
    vSegments,
    surface,
    colour,
    { open = false, w: weightAt, uv: uvScale = [1, 1] } = {},
  ) {
    if (uSegments > 5) uSegments = Math.max(5, Math.round(uSegments * this.q));
    const points = [],
      stride = uSegments + 1,
      colourIsFunction = typeof colour === 'function',
      baseColour = colourIsFunction ? null : rgb(colour);
    // Sample the points, then find their centre
    for (let j = 0; j <= vSegments; j++)
      for (let i = 0; i <= uSegments; i++) points.push(surface(i / uSegments, j / vSegments));
    let centreX = 0,
      centreY = 0,
      centreZ = 0;
    for (const point of points) {
      centreX += point[0];
      centreY += point[1];
      centreZ += point[2];
    }
    centreX /= points.length;
    centreY /= points.length;
    centreZ /= points.length;
    // Vertices, with normals from the neighbouring points (or outwards from the centre where those collapse)
    const first = this.p.length / 3;
    for (let j = 0; j <= vSegments; j++)
      for (let i = 0; i <= uSegments; i++) {
        const point = points[j * stride + i],
          prevU = points[j * stride + (i ? i - 1 : open ? 0 : uSegments - 1)],
          nextU = points[j * stride + (i < uSegments ? i + 1 : open ? uSegments : 1)],
          prevV = points[Math.max(0, j - 1) * stride + i],
          nextV = points[Math.min(vSegments, j + 1) * stride + i];
        const ux = nextU[0] - prevU[0],
          uy = nextU[1] - prevU[1],
          uz = nextU[2] - prevU[2],
          vx = nextV[0] - prevV[0],
          vy = nextV[1] - prevV[1],
          vz = nextV[2] - prevV[2];
        let nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        if (nx * nx + ny * ny + nz * nz < 1e-14) {
          nx = point[0] - centreX;
          ny = point[1] - centreY;
          nz = point[2] - centreZ;
        }
        this.v(
          point[0],
          point[1],
          point[2],
          nx,
          ny,
          nz,
          (i / uSegments) * uvScale[0],
          (j / vSegments) * uvScale[1],
          colourIsFunction ? rgb(colour(i / uSegments, j / vSegments, point)) : baseColour,
          weightAt && weightAt(i / uSegments, j / vSegments, point),
        );
      }
    // Triangles
    for (let j = 0; j < vSegments; j++)
      for (let i = 0; i < uSegments; i++) {
        const lower = first + j * stride + i,
          upper = lower + stride;
        this.i.push(lower, lower + 1, upper + 1, lower, upper + 1, upper);
      }
  }
  /** Ellipsoid with radii rx, ry, rz. options is passed on to grid. */
  sph(x, y, z, rx, ry, rz, colour, uSegments = 10, vSegments = 7, options) {
    this.grid(
      uSegments,
      vSegments > 4 ? Math.max(4, Math.round(vSegments * this.q)) : vSegments,
      (u, v) => {
        const angle = u * 6.28319,
          latitude = (v - 0.5) * 3.14159,
          cosLatitude = Math.cos(latitude);
        return [
          x + Math.sin(angle) * cosLatitude * rx,
          y + Math.sin(latitude) * ry,
          z + Math.cos(angle) * cosLatitude * rz,
        ];
      },
      colour,
      options,
    );
  }
  /** Spun profile [[radius, y], ...] from bottom to top. */
  lathe(
    x,
    z,
    profile,
    colour,
    segments = 12,
    { sx: scaleX = 1, sz: scaleZ = 1, wave, ...options } = {},
  ) {
    const lastPoint = profile.length - 1;
    this.grid(
      segments,
      lastPoint,
      (u, v) => {
        const angle = u * 6.28319,
          [radius, y] = profile[Math.round(v * lastPoint)],
          wavedRadius = radius * (wave ? 1 + wave(angle, v) : 1);
        return [
          x + Math.sin(angle) * wavedRadius * scaleX,
          y,
          z + Math.cos(angle) * wavedRadius * scaleZ,
        ];
      },
      colour,
      options,
    );
  }
  /** Cylinder or cone from radius r0 to r1, height h. cap closes the top. */
  cyl(x, y, z, bottomRadius, topRadius, height, colour, segments = 8, cap = true) {
    this.lathe(
      x,
      z,
      cap
        ? [
            [bottomRadius, y],
            [topRadius, y + height],
            [topRadius * 0.98, y + height],
            [0, y + height],
          ]
        : [
            [bottomRadius, y],
            [topRadius, y + height],
          ],
      colour,
      segments,
    );
  }
  /** Smooth tube through [x, y, z, rx, rz]. Angle 0 points forward on upright tubes. */
  loft(
    points,
    colour,
    segments = 12,
    { sub: subdivisions = 3, wave, right = [1, 0, 0], arc, ...options } = {},
  ) {
    if (arc && points[0][1] > points.at(-1)[1]) {
      // open garments must run upwards so the gap lands at the front
      const flip = (fn) => (typeof fn === 'function' ? (u, v, p) => fn(u, 1 - v, p) : fn);
      points = [...points].reverse();
      colour = flip(colour);
      wave &&= flip(wave);
      if (options.w) options.w = flip(options.w);
    }
    const stepCount = (points.length - 1) * subdivisions,
      rings = [];
    // Catmull-Rom spline through b and c
    const catmullRom = (a, b, c, d, t) =>
      0.5 *
      (2 * b +
        (c - a) * t +
        (2 * a - 5 * b + 4 * c - d) * t * t +
        (3 * b - a - 3 * c + d) * t * t * t);
    // Smoothed cross-sections [x, y, z, rx, rz]
    for (let k = 0; k <= stepCount; k++) {
      const segment = Math.min(points.length - 2, Math.floor(k / subdivisions)),
        t = k / subdivisions - segment,
        pointAt = (i) => points[clamp(i, 0, points.length - 1)];
      rings.push(
        [0, 1, 2, 3, 4].map((field) => {
          const valueAt = (i) => pointAt(i)[field] ?? pointAt(i)[3],
            value = catmullRom(
              valueAt(segment - 1),
              valueAt(segment),
              valueAt(segment + 1),
              valueAt(segment + 2),
              t,
            );
          return field > 2 ? Math.max(0, value) : value;
        }),
      );
    }
    // A pair of axes [side, forward] across the tube at each cross-section
    const frames = rings.map((ring, k) => {
      const before = rings[Math.max(0, k - 1)],
        after = rings[Math.min(stepCount, k + 1)],
        tangent = [after[0] - before[0], after[1] - before[1], after[2] - before[2]],
        tangentLength = Math.hypot(...tangent) || 1,
        [x, y, z] = right;
      tangent.forEach((_, i) => (tangent[i] /= tangentLength));
      let forward = [
        y * tangent[2] - z * tangent[1],
        z * tangent[0] - x * tangent[2],
        x * tangent[1] - y * tangent[0],
      ];
      const forwardLength = Math.hypot(...forward) || 1;
      forward = forward.map((q) => q / forwardLength);
      return [
        [
          tangent[1] * forward[2] - tangent[2] * forward[1],
          tangent[2] * forward[0] - tangent[0] * forward[2],
          tangent[0] * forward[1] - tangent[1] * forward[0],
        ],
        forward,
      ];
    });
    // Skin the cross-sections
    const [arcStart, arcEnd] = arc || [0, 6.28319];
    this.grid(
      segments,
      stepCount,
      (u, v) => {
        const row = Math.round(v * stepCount),
          angle = mix(arcStart, arcEnd, u),
          centre = rings[row],
          [side, forward] = frames[row],
          waveScale = wave ? 1 + wave(angle, v) : 1,
          sideOffset = Math.sin(angle) * centre[3] * waveScale,
          forwardOffset = Math.cos(angle) * centre[4] * waveScale;
        return [
          centre[0] + side[0] * sideOffset + forward[0] * forwardOffset,
          centre[1] + side[1] * sideOffset + forward[1] * forwardOffset,
          centre[2] + side[2] * sideOffset + forward[2] * forwardOffset,
        ];
      },
      colour,
      { open: !!arc, ...options },
    );
  }
  /** Straight bar between two points. */
  bar(a, b, radius, colour, segments = 6) {
    const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) + Math.abs(b[2] - a[2]);
    this.loft(
      [
        [...a, radius, radius],
        [...b, radius, radius],
      ],
      colour,
      segments,
      { sub: 1, right: alongX ? [0, 0, 1] : [1, 0, 0] },
    );
  }
  /** Evergreen swag between two points, with berries. */
  swag(a, b, sag, random, size = 0.07) {
    if (this.fir) return this.garland(a, b, sag, random, size);
    const span = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      sprigCount = Math.max(3, Math.round((span / (size * 1.5)) * this.q));
    for (let k = 0; k <= sprigCount; k++) {
      const t = k / sprigCount,
        radius = (size * (0.8 + random() * 0.5)) / this.q ** 0.7;
      this.sph(
        mix(a[0], b[0], t),
        mix(a[1], b[1], t) - sag * 4 * t * (1 - t),
        mix(a[2], b[2], t) + random() * 0.03,
        radius,
        radius * 0.8,
        radius * 0.8,
        pick(random, ['#1f4a26', '#2b5a2c', '#173c20']),
        5,
        3,
      );
      if (k % 3 === 1)
        this.sph(
          mix(a[0], b[0], t),
          mix(a[1], b[1], t) - sag * 4 * t * (1 - t) - 0.02,
          mix(a[2], b[2], t) + size,
          0.024,
          0.024,
          0.024,
          '#c01a1a',
          5,
          3,
        );
    }
  }
  /** Wreath with a red bow. random is the random generator. */
  wreath(x, y, z, radius, random) {
    for (let k = 0; k < 14; k++) {
      const angle = (k / 14) * 6.28319;
      // Real fir sprigs when loaded, otherwise green blobs
      if (this.fir) {
        random();
        for (const splay of [-0.38, 0.3]) {
          const heading = angle + 1.15 + splay,
            stemX = x + Math.cos(angle) * radius,
            stemY = y + Math.sin(angle) * radius,
            reach = radius * 1.05;
          this.fir.leaf(
            [
              stemX - Math.cos(heading) * reach * 0.35,
              stemY - Math.sin(heading) * reach * 0.35,
              z + 0.01,
            ],
            [
              stemX + Math.cos(heading) * reach * 0.65,
              stemY + Math.sin(heading) * reach * 0.65,
              z + radius * (0.12 + splay * 0.3),
            ],
            [
              -Math.sin(heading) * reach * 0.32,
              Math.cos(heading) * reach * 0.32,
              splay * radius * 0.2,
            ],
            [Math.cos(angle) * 0.4, Math.sin(angle) * 0.4 + 0.25, 0.8],
          );
        }
      } else
        this.sph(
          x + Math.cos(angle) * radius,
          y + Math.sin(angle) * radius,
          z,
          radius * 0.33,
          radius * 0.33,
          radius * 0.22,
          pick(random, ['#1f4a26', '#2b5a2c', '#173c20']),
          5,
          3,
        );
      // Berries
      if (k % 3 === 0)
        this.sph(
          x + Math.cos(angle + 0.2) * radius,
          y + Math.sin(angle + 0.2) * radius,
          z + radius * 0.22,
          0.02,
          0.02,
          0.02,
          '#c01a1a',
          5,
          3,
        );
    }
    // Bow
    this.box(x, y - radius - 0.1, z + radius * 0.2, 0.16, 0.12, 0.04, '#a31621', 'k');
    this.box(x - 0.04, y - radius - 0.28, z + radius * 0.2, 0.04, 0.2, 0.02, '#a31621', 'k');
    this.box(x + 0.04, y - radius - 0.25, z + radius * 0.2, 0.04, 0.17, 0.02, '#a31621', 'k');
  }
  /** A swag of real fir sprigs. Draws the same random numbers as the plain one. */
  garland(a, b, sag, random, size) {
    const delta = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      span = Math.hypot(...delta),
      sprigCount = Math.max(3, Math.round((span / (size * 1.5)) * this.q)),
      pointAt = (t) => [
        a[0] + delta[0] * t,
        a[1] + delta[1] * t - sag * 4 * t * (1 - t),
        a[2] + delta[2] * t,
      ],
      sideways = [-delta[2] / span, 0, delta[0] / span],
      leafLength = size * 4.2;
    for (let k = 0; k <= sprigCount; k++) {
      const t = k / sprigCount,
        point = pointAt(t),
        phase = random(),
        nudge = random() * 0.03;
      random();
      if (k % 2 === 0 || sprigCount < 8)
        // Three sprigs fanned around this point
        for (let j = 0; j < 3; j++) {
          const angle = k * 2.4 + j * 2.09 + phase,
            cosAngle = Math.cos(angle),
            sinAngle = Math.sin(angle),
            outward = [sideways[0] * cosAngle, sinAngle, sideways[2] * cosAngle],
            across = [sideways[0] * -sinAngle, cosAngle, sideways[2] * -sinAngle],
            lengthScale = 0.8 + phase * 0.4;
          this.fir.leaf(
            point.map((q, i) => q - (delta[i] / span) * leafLength * 0.3),
            point.map(
              (q, i) =>
                q + (delta[i] / span) * leafLength * 0.7 * lengthScale + outward[i] * size * 1.1,
            ),
            across.map((q) => q * leafLength * 0.3),
            [
              outward[0] * 0.5 + sideways[0] * 0.5,
              outward[1] * 0.5 + 0.35,
              outward[2] * 0.5 + sideways[2] * 0.5,
            ],
          );
        }
      if (k % 3 === 1)
        this.sph(
          point[0],
          point[1] - 0.02,
          point[2] + size * 0.9 + nudge,
          0.021,
          0.021,
          0.021,
          '#c01a1a',
          6,
          4,
        );
    }
  }
  /** One sprig from the evergreen atlas. */
  leaf(base, tip, halfWidth, normal) {
    const first = this.p.length / 3,
      white = [1, 1, 1];
    this.v(
      base[0] - halfWidth[0],
      base[1] - halfWidth[1],
      base[2] - halfWidth[2],
      ...normal,
      0.4375,
      0,
      white,
    );
    this.v(
      base[0] + halfWidth[0],
      base[1] + halfWidth[1],
      base[2] + halfWidth[2],
      ...normal,
      0.6875,
      0,
      white,
    );
    this.v(
      tip[0] + halfWidth[0],
      tip[1] + halfWidth[1],
      tip[2] + halfWidth[2],
      ...normal,
      0.6875,
      0.375,
      white,
    );
    this.v(
      tip[0] - halfWidth[0],
      tip[1] - halfWidth[1],
      tip[2] - halfWidth[2],
      ...normal,
      0.4375,
      0.375,
      white,
    );
    this.i.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  /** Packs to small types and frees the main-memory copy once uploaded. flat drops texture coordinates. */
  // Also used as the last step: the batch cannot be added to afterwards
  geometry(flat = this.skin) {
    const geometry = new THREE.BufferGeometry(),
      floats = (array, itemSize) => new THREE.BufferAttribute(new Float32Array(array), itemSize),
      count = this.p.length / 3,
      normals = new Int8Array(count * 4),
      colours = new Uint8Array(count * 4);
    for (let k = 0; k < count; k++) {
      const colour = [0, 1, 2].map((q) => this.c[k * 3 + q]),
        alphaByte = Math.ceil((Math.max(1, ...colour) / 16) * 255),
        peak = (alphaByte / 255) * 16;
      for (let q = 0; q < 3; q++) {
        normals[k * 4 + q] = this.n[k * 3 + q] * 127;
        colours[k * 4 + q] = Math.sqrt(Math.max(0, colour[q]) / peak) * 255;
      }
      colours[k * 4 + 3] = alphaByte;
    } // colour is stored as a square root with its brightness in alpha: see paint
    geometry.setAttribute('position', floats(this.p, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 4, true));
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 4, true));
    if (!flat) geometry.setAttribute('uv', floats(this.t, 2));
    if (this.skin) {
      geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(this.si), 4));
      geometry.setAttribute('skinWeight', floats(this.sw, 4));
    }
    geometry.setIndex(
      this.p.length / 3 > 65535
        ? new THREE.BufferAttribute(new Uint32Array(this.i), 1)
        : new THREE.BufferAttribute(new Uint16Array(this.i), 1),
    );
    geometry.computeBoundingSphere();
    this.p = this.n = this.t = this.c = this.i = this.si = this.sw = null;
    return geometry;
  }
}

/* ---------- Surfaces ---------- */
/** Repeatable pseudo-random number from 0 to 1 for a grid point. */
const hash = (x, y) => {
  const wave = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return wave - Math.floor(wave);
};
/** Tiling value noise. cells is the number of cells across. */
export const noise = (x, y, cells) => {
  x *= cells;
  y *= cells;
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy),
    cellValue = (a, b) =>
      hash(((a % cells) + cells) % cells, (((b % cells) + cells) % cells) + cells);
  return mix(
    mix(cellValue(i, j), cellValue(i + 1, j), u),
    mix(cellValue(i, j + 1), cellValue(i + 1, j + 1), u),
    v,
  );
};
/** Several octaves of noise added together, 0 to 1. cells is the cell count across the first octave. */
export const fbm = (x, y, cells = 4, octaves = 5) => {
  let sum = 0,
    amplitude = 0.5,
    total = 0;
  for (let k = 0; k < octaves; k++) {
    sum += amplitude * noise(x, y, cells << k);
    total += amplitude;
    amplitude /= 2;
  }
  return sum / total;
};

/** Scanned surfaces. size: pictures per 2 m. bump: strength of the slopes. depth: how far the surface sinks, in picture widths. */
const SCANS = {
  brick: { size: 1.9, bump: 0.9, depth: 0.02, wall: 1 },
  cobble: { size: 1, bump: 1.15, depth: 0.03 },
  flag: { size: 1, bump: 1, depth: 0.008 },
  slate: { size: 0.85, bump: 1.1, depth: 0 },
  plaster: { size: 1, bump: 0.8, depth: 0, wall: 1 },
  wood: { size: 1.4, bump: 1, depth: 0, wall: 1 },
  bark: { size: 1.1, bump: 1.6, depth: 0 },
};
/** Loads every scan: c holds colour detail, n holds slope x, slope y and height. Phones get the small set. */
export async function loadScans() {
  const get = async (file, srgb) => {
      const map = await new THREE.TextureLoader().loadAsync(
        `tex/${file}${tier.low ? '-s' : ''}.webp`,
      );
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.anisotropy = tier.low ? 4 : 8;
      if (srgb) map.colorSpace = THREE.SRGBColorSpace;
      return map;
    },
    scans = {};
  await Promise.all([
    get('snow-n').then((t) => (U.snowTex.value = t)),
    ...Object.keys(SCANS).map(async (key) => {
      const [colourMap, detailMap] = await Promise.all([get(key + '-c', true), get(key + '-n')]);
      scans[key] = { ...SCANS[key], c: colourMap, n: detailMap };
    }),
  ]);
  return scans;
}

/* ---------- Town light: one texture seen from above holds every lamp and shop window ---------- */
export const SPAN = 330;
/** A top-down canvas of light: every source added is painted on as a soft round glow. */
export class LightMap {
  constructor(size) {
    this.c = document.createElement('canvas');
    this.c.width = this.c.height = this.s = size;
    this.g = this.c.getContext('2d');
    this.g.fillStyle = '#000';
    this.g.fillRect(0, 0, size, size);
    this.g.globalCompositeOperation = 'lighter';
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.flipY = false;
  }
  /** Paints a glow at (x, z) with the given radius, colour [R, G, B] and strength. */
  add(x, z, radius, [R, G, B], strength) {
    const scale = this.s / SPAN,
      centreX = (x + SPAN / 2) * scale,
      centreY = (z + SPAN / 2) * scale,
      pixelRadius = radius * scale,
      gradient = this.g.createRadialGradient(centreX, centreY, 0, centreX, centreY, pixelRadius);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8,
        intensity = (strength * (1 - t) ** 2) / (1 + 5 * t * t);
      gradient.addColorStop(t, `rgb(${R * intensity},${G * intensity},${B * intensity})`);
    }
    this.g.fillStyle = gradient;
    this.g.fillRect(centreX - pixelRadius, centreY - pixelRadius, 2 * pixelRadius, 2 * pixelRadius);
    this.tex.needsUpdate = true;
  }
}
/** Values every shader shares. Textures are placeholders until the town is built. */
export const tier = { low: false }; // set once, before anything is built
/** One-pixel placeholder texture. */
const blank = () => {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
};
/** One-voxel placeholder for the baked shade. */
const blank3 = () => {
  const t = new THREE.Data3DTexture(new Uint8Array([255, 255]), 1, 1, 1);
  t.format = THREE.RGFormat;
  t.needsUpdate = true;
  return t;
};
// The two carriages whose lanterns light the street
const COACHES = [0, 1];
export const U = {
  rigs: uniformArray(COACHES.map(() => new THREE.Vector4())),
  light: texture(blank()),
  noise: texture(blank()),
  snowTex: texture(blank()),
  track: texture(blank()),
  shade: texture3D(blank3()),
  me: uniform(new THREE.Vector3()),
  time: uniform(0),
  gain: uniform(3.2),
  shine: uniform(1),
  took: [0, 1].map(() => uniform(new THREE.Vector3())),
  cover: uniform(0.35),
  wind: uniform(0.2),
  moon: uniform(0),
  moonDir: uniform(new THREE.Vector3(0.5, 0.7, -0.52).normalize()),
  moonlit: uniform(0),
  gust: uniform(new THREE.Vector2()),
  blown: uniform(new THREE.Vector2()),
};
export const SHADE_TOP = 16,
  TRACK = 24,
  MOON = [0.36, 0.5, 0.86]; // height of the baked shade, metres covered by the footprint picture, colour of moonlight
/** The colour painted on each vertex, which may be brighter than white. */
export const paint = varying(vertexColor().rgb.mul(vertexColor().rgb).mul(vertexColor().a).mul(16));
/** The one wind everything leans to, in metres a second along x and z at a world position. Stronger and weaker patches travel downwind, so a gust crosses the street. */
export const windAt = (worldPos) =>
  U.gust.mul(
    blend(
      0.55,
      1.35,
      smoothstep(0.3, 0.7, U.noise.sample(worldPos.xz.sub(U.blown).mul(0.022)).level(0).r),
    ),
  );
const SNOW = new THREE.Color('#dfe6f5'),
  snowC = vec3(SNOW.r, SNOW.g, SNOW.b);
/** Town light at a ground position. */
export const lightAt = (groundPos) =>
  COACHES.reduce(
    (sum, i) => {
      // the painted lamps, plus the lanterns of the two nearest carriages, thrown ahead of the horses
      const rig = U.rigs.element(i),
        strength = rig.zw.length(),
        reach = lim(groundPos.sub(rig.xy).sub(rig.zw.mul(2.4)).length().div(7.5), 0, 1),
        falloff = reach.oneMinus();
      return sum.add(
        vec3(1, 0.62, 0.26).mul(
          falloff.mul(falloff).div(reach.mul(reach).mul(5).add(1)).mul(strength).mul(0.5),
        ),
      );
    },
    U.light.sample(groundPos.div(SPAN).add(0.5)).rgb,
  );
/** Baked shade at a point: x is how open it is to the sky and street, y is whether the moon reaches it. */
export const shadeAt = (worldPos) =>
  U.shade.sample(
    vec3(worldPos.x.div(SPAN).add(0.5), worldPos.z.div(SPAN).add(0.5), worldPos.y.div(SHADE_TOP)),
  ).rg;
/** Random number from 0 to 1 for a 2D shader position. */
const h21 = (cell) => {
  const k = fract(vec3(cell.x, cell.y, cell.x).mul(0.1031)),
    q = k.add(dot(k, k.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
};

/** Footprints and wheel ruts: x is how trodden the snow is, y and z tilt its edges. The picture repeats, so it is only read near the player. */
const tracks = (worldPos, dist) => {
  const coord = worldPos.xz.div(TRACK),
    texel = 1.4 / 512,
    trodAt = (offset) => U.track.sample(coord.add(offset)).r,
    near = smoothstep(8.5, 11, worldPos.xz.sub(U.me.xz).length()).oneMinus(),
    here = trodAt(vec2(0));
  return tier.low
    ? vec3(here.mul(near), 0, 0)
    : vec3(
        here,
        trodAt(vec2(texel, 0))
          .sub(trodAt(vec2(-texel, 0)))
          .mul(1.6),
        trodAt(vec2(0, texel))
          .sub(trodAt(vec2(0, -texel)))
          .mul(1.6),
      ).mul(near);
};

/** Moves a vertex after its bones have. Last frame's place moves too, or steadying over several frames would take the shift for speed and speckle it. */
export const shift = (by) =>
  Fn((builder) => {
    const offset = by.toVar();
    if (builder.needsPreviousData()) positionPrevious.addAssign(offset);
    return positionLocal.add(offset);
  })();
/**
 * Builds a material that knows about town light, settled snow, wet stone and sparkle.
 * snow and self are functions of { gN, n1, n2, W, base } that return shader nodes.
 * scan is one of loadScans: its colour detail multiplies the painted colour.
 * tame holds back very bright town light, so faces by a shop window keep their colour.
 * base, normal, rough and alpha are ready-made nodes that replace the painted colour, the bumps (in view space), the roughness and the opacity.
 */
export function lit(
  params,
  {
    snow,
    self,
    window: pane,
    sparkle,
    wet,
    rim = 0,
    scan,
    base: ownBase,
    normal: ownNormal,
    rough: ownRough,
    alpha,
    tame = 0,
  } = {},
) {
  const { vertexColors, ...rest } = params,
    material = new THREE.MeshStandardNodeMaterial(rest),
    worldPos = positionWorld,
    twoSided = params.side === THREE.DoubleSide;
  // Shared values: geometry normal, broad and fine noise, colour, distance, height, bumps, roughness
  const geomNormal = twoSided ? normalWorldGeometry.mul(faceDirection) : normalWorldGeometry,
    broadNoise = U.noise.sample(worldPos.xz.mul(0.045)).r.toVar(),
    fineNoise = U.noise.sample(worldPos.xz.mul(0.31).add(worldPos.y.mul(0.2))).r.toVar();
  let base = vec3(
      ownBase ?? (vertexColors ? materialColor.rgb.mul(paint) : materialColor.rgb),
    ).toVar(),
    dist = cameraPosition.sub(worldPos).length().toVar(),
    surfaceHeight = float(0.5),
    bumps = ownNormal,
    rough = ownRough ?? float(params.roughness ?? 1);
  // Scanned surface detail
  if (scan) {
    let coord = uv().mul(scan.size);
    if (scan.depth && !tier.low) {
      // slide the picture against the view so stones stand proud of their joints, close up only
      const baseCoord = coord,
        parallaxDir = parallaxDirection,
        slope = parallaxDir.xy
          .div(max(parallaxDir.z, 0.3))
          .mul(scan.depth)
          .mul(smoothstep(9, 16, dist).oneMinus())
          .toVar();
      for (let k = 0; k < 3; k++)
        coord = baseCoord.sub(slope.mul(texture(scan.n, coord).b.oneMinus())).toVar();
    }
    const detail = texture(scan.n, coord).toVar(),
      stain = scan.wall
        ? U.noise.sample(vec2(worldPos.x.add(worldPos.z), worldPos.y.mul(1.3)).mul(0.07)).r
        : broadNoise;
    surfaceHeight = detail.b;
    base = base.mul(texture(scan.c, coord).rgb.mul(blend(0.8, 1.28, stain)));
    if (scan.wall) base = base.mul(smoothstep(-0.3, 1.3, worldPos.y).mul(0.28).add(0.76));
    base = base.toVar(); // soot and splashes low on the walls
    rough = lim(rough.add(surfaceHeight.oneMinus().sub(0.4).mul(0.4)), 0.05, 1);
    bumps = normalMap(vec3(detail.rg.sub(0.5).mul(scan.bump).add(0.5), 1));
  }
  // Footprints, snow cover and puddles
  const shaderInputs = {
    gN: geomNormal,
    n1: broadNoise,
    n2: fineNoise,
    W: worldPos,
    base,
    h: surfaceHeight,
  };
  const footprint = (sparkle && wet ? tracks(worldPos, dist) : vec3(0)).toVar(),
    snowCover = (
      snow ? lim(snow(shaderInputs), 0, 1).mul(footprint.x.mul(0.45).oneMinus()) : float(0)
    ).toVar();
  const puddle = (
    wet
      ? smoothstep(
          0.46,
          0.57,
          U.noise.sample(worldPos.xz.mul(0.13).add(0.37)).r.mul(0.75).add(fineNoise.mul(0.25)),
        )
          .mul(snowCover.oneMinus())
          .mul(smoothstep(0.9, 0.99, geomNormal.y))
          .mul(wet)
      : float(0)
  ).toVar(); // icy puddles
  // Colour and roughness
  const albedo = pane
    ? base.mul(0.1)
    : snow
      ? blend(
          base.mul(puddle.mul(-0.6).add(1)),
          snowC.mul(fineNoise.mul(0.2).add(0.86)).mul(footprint.x.mul(0.4).oneMinus()),
          snowCover,
        )
      : base;
  material.colorNode = vec4(albedo.min(1), alpha ?? 1);
  if (snow || scan || ownRough)
    material.roughnessNode = blend(blend(rough, 0.06, puddle), 0.8, snowCover);
  // Normals
  if (params.normalMap || bumps) {
    let surfaceNormal = twoSided ? normalViewGeometry.mul(faceDirection) : normalViewGeometry;
    if (sparkle) {
      const ripple = U.snowTex.sample(worldPos.xz.mul(0.42)).rg.sub(0.5).mul(1.1),
        nearFade = smoothstep(10, 30, dist).oneMinus();
      surfaceNormal = blend(
        surfaceNormal,
        cameraViewMatrix.mul(
          vec4(
            normalize(
              geomNormal
                .add(vec3(ripple.x, 0, ripple.y.negate()).mul(nearFade))
                .add(vec3(footprint.y, 0, footprint.z).mul(nearFade)),
            ),
            0,
          ),
        ).xyz,
        snowCover,
      );
    } // wind ripples and trodden edges
    material.normalNode = normalize(
      blend(
        bumps ??
          normalMap(
            texture(params.normalMap),
            params.normalScale ? vec2(params.normalScale.x, params.normalScale.y) : vec2(1),
          ),
        surfaceNormal,
        max(snowCover.mul(0.93), puddle.mul(0.97)),
      ),
    );
  }
  // Baked shade and town light
  const shade = shadeAt(worldPos.add(geomNormal.mul(0.8))).toVar(),
    openness = shade.x.mul(0.75).add(0.25);
  material.aoNode = openness;
  const worldNormal = normalWorld,
    groundAt = worldPos.xz.add(geomNormal.xz.mul(0.5)),
    townLight = max(
      U.took.reduce((sum, taken) => {
        const reach = lim(groundAt.sub(taken.xy).length().div(9), 0, 1),
          falloff = reach.oneMinus();
        return sum.sub(
          vec3(0.42, 0.26, 0.109)
            .mul(falloff)
            .mul(falloff)
            .div(reach.mul(reach).mul(5).add(1))
            .mul(taken.z),
        );
      }, lightAt(groundAt)),
      0,
    ).toVar(),
    calm = (colour) =>
      tame
        ? colour.div(
            dot(colour, vec3(0.4, 0.4, 0.2))
              .mul(tame)
              .add(1),
          )
        : colour,
    light = calm(townLight).toVar(),
    lum = (point) => dot(lightAt(point), vec3(0.4, 0.4, 0.2));
  const gradient = vec2(
    lum(groundAt.add(vec2(1.1, 0))).sub(lum(groundAt.sub(vec2(1.1, 0)))),
    lum(groundAt.add(vec2(0, 1.1))).sub(lum(groundAt.sub(vec2(0, 1.1)))),
  ).mul(5);
  // Lamplight, from the direction it brightens
  const lightDir = normalize(
      vec3(gradient.x, lim(float(3.3).sub(worldPos.y).mul(0.3), -0.9, 0.8).add(0.001), gradient.y),
    ),
    heightFade = float(1).div(pow(max(worldPos.y.sub(3.4), 0).mul(0.32), 2.5).add(1));
  let emissive = albedo
    .mul(light)
    .mul(U.gain)
    .mul(heightFade)
    .mul(
      max(dot(worldNormal, lightDir), 0)
        .mul(0.85)
        .mul(openness.mul(0.4).add(0.6))
        .add(openness.mul(0.36)),
    );
  emissive = emissive.add(
    albedo
      .mul(
        calm(U.light.sample(groundAt.add(geomNormal.xz.mul(1.6)).div(SPAN).add(0.5)).level(4).rgb),
      )
      .mul(U.gain)
      .mul(heightFade)
      .mul(geomNormal.y.mul(-0.22).add(0.3))
      .mul(openness),
  ); // lamplight thrown back up by the snow
  // Phones get their moonlight here, with the baked shadows. Elsewhere a real light casts it, and the baked shadows take over past its reach.
  if (tier.low)
    emissive = emissive.add(
      albedo
        .mul(vec3(...MOON))
        .mul(U.moon.mul(0.55))
        .mul(shade.y)
        .mul(max(dot(worldNormal, U.moonDir), 0)),
    );
  else
    material.receivedShadowNode = Fn(([shadow]) =>
      shadow.mul(
        blend(
          1,
          blend(
            smoothstep(0, 0.4, shade.y),
            shade.y,
            smoothstep(24, 32, worldPos.xz.sub(U.me.xz).length()),
          ),
          U.moonlit,
        ),
      ),
    );
  // Wet and icy surfaces mirror the light behind them
  const viewDir = normalize(cameraPosition.sub(worldPos)).toVar();
  if (wet)
    emissive = emissive.add(
      float(1)
        .sub(snowCover)
        .mul(pow(float(1).sub(max(dot(viewDir, worldNormal), 0)), 4))
        .mul(0.9)
        .mul(U.shine)
        .mul(
          lightAt(worldPos.xz.sub(viewDir.xz.mul(3)).add(worldNormal.xz.mul(2))).add(
            lightAt(worldPos.xz.sub(viewDir.xz.mul(7)).add(worldNormal.xz.mul(4))),
          ),
        ),
    );
  // Twinkling snow crystals
  if (sparkle) {
    const cell = worldPos.xz.mul(26),
      chance = h21(floor(cell).add(700)).toVar(),
      flakeOffset = fract(cell)
        .sub(0.5)
        .add(
          vec2(fract(chance.mul(911)), fract(chance.mul(373)))
            .sub(0.5)
            .mul(0.5),
        ),
      twinkle = fract(chance.mul(57).add(dot(viewDir, vec3(9, 5, 9))));
    emissive = emissive.add(
      snowCover
        .mul(step(0.95, chance))
        .mul(smoothstep(0.1, 0.26, flakeOffset.length()).oneMinus())
        .mul(smoothstep(0.8, 1, twinkle))
        .mul(light.mul(11).add(vec3(0.42, 0.54, 0.85).mul(shade.y.mul(U.moon).mul(0.8).add(0.2))))
        .mul(smoothstep(6, 26, dist).oneMinus()),
    );
  }
  // Rim light
  if (rim)
    emissive = emissive.add(
      pow(float(1).sub(max(dot(viewDir, worldNormal), 0)), 3)
        .mul(smoothstep(-0.7, 0.3, worldNormal.y))
        .mul(vec3(0.16, 0.2, 0.34).add(light.mul(1.2)))
        .mul(rim)
        .mul(albedo.add(0.3)),
    );
  if (self) emissive = emissive.add(self(shaderInputs));
  material.emissiveNode = emissive;
  return material;
}

/**
 * Soft round cards that always face the camera: glows, smoke and snow.
 * at: flat [x, y, z] list. extra: { name: [values, size] }. draw(attributes) returns { center, size, color, alpha }.
 */
export function cards(centres, extra, draw, blending = THREE.NormalBlending) {
  const geometry = new THREE.InstancedBufferGeometry(),
    instanced = (array, itemSize) =>
      new THREE.InstancedBufferAttribute(new Float32Array(array), itemSize);
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]),
      3,
    ),
  );
  geometry.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  // Per-card attributes
  geometry.setAttribute('at', instanced(centres, 3));
  const attributes = { at: attribute('at', 'vec3') };
  for (const key in extra) {
    geometry.setAttribute(key, instanced(...extra[key]));
    attributes[key] = attribute(key, ['', 'float', 'vec2', 'vec3'][extra[key][1]]);
  }
  geometry.instanceCount = centres.length / 3;
  // Turn each card to face the camera
  const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending,
      fog: false,
    }),
    edgeDistance = uv().sub(0.5).length().mul(2),
    { center, size, color, alpha, lift = 0 } = draw(attributes, edgeDistance),
    viewCentre = cameraViewMatrix.mul(vec4(center, 1));
  material.vertexNode = cameraProjectionMatrix.mul(
    vec4(viewCentre.xy.add(positionGeometry.xy.mul(size)), viewCentre.z.add(lift), 1),
  );
  material.colorNode = color;
  material.opacityNode = alpha;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.userData = { z: varying(viewCentre.z), alpha };
  return mesh;
}
