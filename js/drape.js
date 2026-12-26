// Real cloth and hair for the people nearest you. Each skirt, coat, cape and head of hair hangs in a net of 16 x 7 linked points:
// wind pushes on the faces it meets, weight and stiffness pull back to how the cloth hangs, links keep its length, and it cannot pass into the body.
// The net is worked out here, and the garment's own points follow it in the shader (see lean in cast.js).
import * as THREE from 'three';
import { U } from './geo.js';

export const COLS = 16,
  ROWS = 7,
  LAYERS = 3;
const POINTS_PER_NET = COLS * ROWS,
  SLOTS = 7;
// data holds, per wearer and layer, how far each net point has moved; NET is the texture the shader reads
const data = new Float32Array(POINTS_PER_NET * SLOTS * LAYERS * 4);
export const NET = new THREE.DataTexture(
  data,
  POINTS_PER_NET,
  SLOTS * LAYERS,
  THREE.RGBAFormat,
  THREE.FloatType,
);
NET.needsUpdate = true;
/** pull: how strongly weight and stiffness bring it back (1/s2). drag: how much air it catches for its weight. give: how far it may press inwards, in metres. */
// Settings per layer. damp: how fast swinging dies down. max: furthest a point may move, in metres.
const KIND = [
  { pull: 26, drag: 1.5, damp: 2.6, give: 0.012, max: 0.42 },
  { pull: 17, drag: 1.9, damp: 2.2, give: 0.012, max: 0.4 },
  { pull: 75, drag: 3.4, damp: 5, give: 0.004, max: 0.14 },
];
const bodyInverse = new THREE.Matrix4(),
  headInverse = new THREE.Matrix4(),
  skinMatrices = Array.from({ length: 15 }, () => new THREE.Matrix4());

/** One ring-shaped net of points hung on a body. */
class Net {
  /** verts: { n, p, b, w } of the garment; top and bottom are the heights it hangs between. */
  constructor(layer, verts, top, bottom, use) {
    this.layer = layer;
    this.k = KIND[layer];
    // Pick the garment vertex nearest to each net point
    const nearest = new Int32Array(POINTS_PER_NET),
      { p: positions } = verts;
    const samples = [];
    for (let vertex = 0; vertex < verts.n; vertex++)
      if (use(vertex)) {
        const offsetX = positions[vertex * 3],
          offsetZ = positions[vertex * 3 + 2],
          radius = Math.hypot(offsetX, offsetZ) || 1e-4;
        samples.push(
          vertex,
          offsetX / radius,
          offsetZ / radius,
          positions[vertex * 3 + 1],
          radius * 0.004,
        );
      }
    const candidates = new Float32Array(samples),
      stride = Math.max(1, Math.ceil(candidates.length / 5 / 1800)) * 5;
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        const angle = (i / COLS) * 6.28319,
          y = top + ((bottom - top) * j) / (ROWS - 1),
          sinAngle = Math.sin(angle),
          cosAngle = Math.cos(angle);
        let best = 1e9;
        for (let offset = 0; offset < candidates.length; offset += stride) {
          const heightGap = candidates[offset + 3] - y,
            score =
              (1 - candidates[offset + 1] * sinAngle - candidates[offset + 2] * cosAngle) * 0.12 +
              heightGap * heightGap -
              candidates[offset + 4];
          if (score < best) {
            best = score;
            nearest[j * COLS + i] = candidates[offset];
          }
        }
      }
    // Copy its position and, if skinned, its bones and weights
    this.rest = new Float32Array(POINTS_PER_NET * 3);
    this.b = verts.b && new Uint8Array(POINTS_PER_NET * 4);
    this.w = verts.b && new Float32Array(POINTS_PER_NET * 4);
    nearest.forEach((vertex, point) => {
      for (let e = 0; e < 3; e++) this.rest[point * 3 + e] = positions[vertex * 3 + e];
      if (verts.b)
        for (let e = 0; e < 4; e++) {
          this.b[point * 4 + e] = verts.b[vertex * 4 + e];
          this.w[point * 4 + e] = verts.w[vertex * 4 + e] / 255;
        }
    });
    // Links: down each column and around each row
    const restPos = this.rest,
      distanceBetween = (a, b) =>
        Math.hypot(
          restPos[a * 3] - restPos[b * 3],
          restPos[a * 3 + 1] - restPos[b * 3 + 1],
          restPos[a * 3 + 2] - restPos[b * 3 + 2],
        ),
      across = [];
    this.links = [];
    for (let j = 1; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        const point = j * COLS + i,
          neighbour = j * COLS + ((i + 1) % COLS);
        this.links.push([point - COLS, point]);
        across.push([point, neighbour, distanceBetween(point, neighbour)]);
      }
    const medianLength = across.map((link) => link[2]).sort((a, b) => a - b)[across.length >> 1];
    for (const link of across) if (link[2] < medianLength * 2.4) this.links.push(link); // an open front is left unjoined
    this.x = new Float32Array(POINTS_PER_NET * 3);
    this.v = new Float32Array(POINTS_PER_NET * 3);
    this.T = new Float32Array(POINTS_PER_NET * 3);
    this.O = new Float32Array(POINTS_PER_NET * 3);
    this.fresh = true;
  }
  /** Works out where each point would be if it followed the body rigidly. head is used when there are no bone weights. */
  aim(head) {
    const { rest, T: targets, b: boneIndex, w: boneWeight } = this;
    for (let point = 0; point < POINTS_PER_NET; point++) {
      const restX = rest[point * 3],
        restY = rest[point * 3 + 1],
        restZ = rest[point * 3 + 2];
      let x = 0,
        y = 0,
        z = 0;
      for (let e = 0; e < (boneIndex ? 4 : 1); e++) {
        const weight = boneIndex ? boneWeight[point * 4 + e] : 1;
        if (!weight) continue;
        const elements = (boneIndex ? skinMatrices[boneIndex[point * 4 + e]] : head).elements;
        x +=
          weight * (elements[0] * restX + elements[4] * restY + elements[8] * restZ + elements[12]);
        y +=
          weight * (elements[1] * restX + elements[5] * restY + elements[9] * restZ + elements[13]);
        z +=
          weight *
          (elements[2] * restX + elements[6] * restY + elements[10] * restZ + elements[14]);
      }
      targets[point * 3] = x;
      targets[point * 3 + 1] = y;
      targets[point * 3 + 2] = z;
    }
  }
  /** Advances the simulation by dt seconds. floor is the ground height; sitting stiffens the cloth. */
  step(dt, head, floor, sitting) {
    const { T: targets, O: previous, x: positions, v: velocity, k: kind, links } = this;
    previous.set(targets);
    this.aim(head);
    if (
      this.fresh ||
      Math.hypot(targets[0] - previous[0], targets[1] - previous[1], targets[2] - previous[2]) > 0.7
    ) {
      this.fresh = false;
      positions.set(targets);
      velocity.fill(0);
      previous.set(targets);
      return;
    }
    const substeps = 2,
      stepTime = dt / substeps,
      gust = U.gust.value,
      time = U.time.value,
      pull = kind.pull * (sitting ? 3 : 1);
    for (let substep = 1; substep <= substeps; substep++) {
      const fraction = substep / substeps;
      for (let point = COLS; point < POINTS_PER_NET; point++) {
        // Forces: wind on the faces, pull towards the resting hang, damping
        // the first row is sewn to the body
        const at = point * 3,
          i = point % COLS,
          rowStart = point - i,
          left = (rowStart + ((i + COLS - 1) % COLS)) * 3,
          right = (rowStart + ((i + 1) % COLS)) * 3,
          above = at - COLS * 3;
        let acrossX = positions[right] - positions[left],
          acrossY = positions[right + 1] - positions[left + 1],
          acrossZ = positions[right + 2] - positions[left + 2],
          dx = positions[at] - positions[above],
          dy = positions[at + 1] - positions[above + 1],
          dz = positions[at + 2] - positions[above + 2],
          nx = acrossY * dz - acrossZ * dy,
          ny = acrossZ * dx - acrossX * dz,
          nz = acrossX * dy - acrossY * dx;
        const normalLength = Math.hypot(nx, ny, nz) || 1;
        nx /= normalLength;
        ny /= normalLength;
        nz /= normalLength;
        const eddy =
            1 +
            0.45 * Math.sin(time * 6.1 + positions[at] * 5 + positions[at + 1] * 7) +
            0.3 * Math.sin(time * 13.7 - positions[at + 2] * 9 + i),
          windX = gust.x * eddy - velocity[at],
          windY = -velocity[at + 1],
          windZ = gust.y * eddy - velocity[at + 2],
          hit = windX * nx + windY * ny + windZ * nz,
          push = kind.drag * hit * Math.min(6, Math.abs(hit));
        for (let e = 0; e < 3; e++) {
          const goal = previous[at + e] + (targets[at + e] - previous[at + e]) * fraction,
            goalSpeed = (targets[at + e] - previous[at + e]) / dt;
          velocity[at + e] +=
            stepTime *
            (push * (e ? (e > 1 ? nz : ny) : nx) -
              pull * (positions[at + e] - goal) -
              kind.damp * (velocity[at + e] - goalSpeed));
        }
      }
      // Move the points
      for (let point = 0; point < POINTS_PER_NET * 3; point++) {
        this.O[point] = previous[point];
        positions[point] =
          point < COLS * 3
            ? previous[point] + (targets[point] - previous[point]) * fraction
            : positions[point] + velocity[point] * stepTime;
      }
      const was = (this.was ??= new Float32Array(POINTS_PER_NET * 3));
      was.set(positions);
      // Keep the links at their resting length
      for (let pass = 0; pass < 2; pass++)
        for (const [first, second] of links) {
          const firstAt = first * 3,
            secondAt = second * 3,
            dx = positions[secondAt] - positions[firstAt],
            dy = positions[secondAt + 1] - positions[firstAt + 1],
            dz = positions[secondAt + 2] - positions[firstAt + 2],
            distance = Math.hypot(dx, dy, dz) || 1e-5,
            restLength = Math.hypot(
              targets[secondAt] - targets[firstAt],
              targets[secondAt + 1] - targets[firstAt + 1],
              targets[secondAt + 2] - targets[firstAt + 2],
            ),
            correction = ((distance - restLength) / distance) * 0.5,
            secondShare = first < COLS ? 2 : 1;
          if (first >= COLS) {
            positions[firstAt] += dx * correction;
            positions[firstAt + 1] += dy * correction;
            positions[firstAt + 2] += dz * correction;
          }
          positions[secondAt] -= dx * correction * secondShare;
          positions[secondAt + 1] -= dy * correction * secondShare;
          positions[secondAt + 2] -= dz * correction * secondShare;
        }
      for (let j = 1; j < ROWS; j++) {
        // keep out of the body, off the ground and within reach
        let centreX = 0,
          centreZ = 0;
        for (let i = 0; i < COLS; i++) {
          centreX += targets[(j * COLS + i) * 3];
          centreZ += targets[(j * COLS + i) * 3 + 2];
        }
        centreX /= COLS;
        centreZ /= COLS;
        const reach = kind.max * (j / (ROWS - 1)) ** 1.6;
        for (let i = 0; i < COLS; i++) {
          const at = (j * COLS + i) * 3;
          let outX = targets[at] - centreX,
            outZ = targets[at + 2] - centreZ;
          const radius = Math.hypot(outX, outZ) || 1;
          outX /= radius;
          outZ /= radius;
          let dx = positions[at] - targets[at],
            dy = positions[at + 1] - targets[at + 1],
            dz = positions[at + 2] - targets[at + 2];
          const inward = dx * outX + dz * outZ + kind.give;
          if (inward < 0) {
            dx -= outX * inward;
            dz -= outZ * inward;
          }
          const distance = Math.hypot(dx, dy, dz);
          if (distance > reach) {
            dx *= reach / distance;
            dy *= reach / distance;
            dz *= reach / distance;
          }
          positions[at] = targets[at] + dx;
          positions[at + 1] = Math.max(floor + 0.015, targets[at + 1] + dy);
          positions[at + 2] = targets[at + 2] + dz;
        }
      }
      for (let q = COLS * 3; q < POINTS_PER_NET * 3; q++)
        velocity[q] += ((positions[q] - was[q]) / stepTime) * 0.6; // whatever the links and the body moved also changes its speed
    }
  }
  /** Writes how far each point has moved, in the wearer's own space. */
  write(slot, inverse) {
    const elements = inverse.elements,
      { x: positions, T: targets } = this,
      offset = (slot * LAYERS + this.layer) * POINTS_PER_NET * 4;
    for (let point = 0; point < POINTS_PER_NET; point++) {
      const movedX = positions[point * 3] - targets[point * 3],
        movedY = positions[point * 3 + 1] - targets[point * 3 + 1],
        movedZ = positions[point * 3 + 2] - targets[point * 3 + 2];
      data[offset + point * 4] = elements[0] * movedX + elements[4] * movedY + elements[8] * movedZ;
      data[offset + point * 4 + 1] =
        elements[1] * movedX + elements[5] * movedY + elements[9] * movedZ;
      data[offset + point * 4 + 2] =
        elements[2] * movedX + elements[6] * movedY + elements[10] * movedZ;
    }
  }
}
/** Everything one person wears that hangs. */
export class Drape {
  constructor(nets) {
    this.nets = nets;
  }
  /** Simulates all of rig's nets for one frame and writes them to the texture. */
  step(rig, dt) {
    rig.o.updateMatrixWorld(true);
    const { bones, boneInverses } = rig.skel,
      head = rig.bones[2].matrixWorld;
    bones.forEach((bone, i) => skinMatrices[i].multiplyMatrices(bone.matrixWorld, boneInverses[i]));
    bodyInverse.copy(rig.o.matrixWorld).invert();
    headInverse.copy(head).invert();
    for (const net of this.nets) {
      net.step(Math.max(0.004, dt), head, rig.o.position.y, rig.y < -0.3);
      net.write(rig.slot, net.layer === 2 ? headInverse : bodyInverse);
    }
    NET.needsUpdate = true;
  }
}
const worn = Array(SLOTS).fill(null);
/** Gives the nets to these people, nearest first, and takes them back from everyone else. */
export function share(rigs, limit = SLOTS) {
  const wanted = rigs.slice(0, limit);
  let built = 0;
  worn.forEach((wearer, i) => {
    if (wearer && !wanted.includes(wearer)) {
      wearer.slot = -1;
      worn[i] = null;
    }
  });
  for (const wearer of wanted)
    if (wearer.slot < 0) {
      if (!wearer.drape && ++built > 1) break; // one new net at a time keeps every frame short
      const i = worn.indexOf(null);
      worn[i] = wearer;
      wearer.slot = i;
      wearer.drape ??= wearer.nets();
      for (const net of wearer.drape.nets) net.fresh = true;
      data.fill(0, i * LAYERS * POINTS_PER_NET * 4, (i + 1) * LAYERS * POINTS_PER_NET * 4);
    }
}
export { Net };
