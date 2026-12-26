// Townsfolk, horses and carriages: modelling, animation and behaviour.
import * as THREE from 'three';
import {
  rng,
  pick,
  clamp,
  mix,
  smooth,
  rgb,
  Batch,
  lit,
  cards,
  lightAt,
  windAt,
  U,
} from './geo.js';
import { cameraPosition, max, smoothstep, step, uv, varying, vec3 } from 'three/tsl';
import { loadCast, Rig } from './cast.js';
import { Horse, loadHorse } from './horse.js';
import { lampLit, varnish, N, P, HALF, WALK, EDGE, blockAt, streetAt, SPECIAL } from './town.js';

/* ---------- Horses and carriages ---------- */
/** Builds the outside of a coach: body, roof, driver's box, lanterns and luggage. colour is the bodywork paint. */
function coachGeo(colour) {
  const batch = new Batch(),
    highlight = rgb(colour, 1.9),
    black = '#121216',
    gold = '#c79a45';
  // A pair of side panels, one each side: z runs front to back, y bottom to top, w is the half width at each height
  const slab = (z0, z1, y0, y1, halfWidth0, halfWidth1, paint) => {
    for (const side of [-1, 1]) {
      const corners =
        side > 0
          ? [
              [halfWidth0, y0, z1],
              [halfWidth0, y0, z0],
              [halfWidth1, y1, z0],
              [halfWidth1, y1, z1],
            ]
          : [
              [-halfWidth0, y0, z0],
              [-halfWidth0, y0, z1],
              [-halfWidth1, y1, z1],
              [-halfWidth1, y1, z0],
            ];
      batch.quad(...corners, paint);
    }
  };
  slab(-1.25, 0.55, 0.62, 1.12, 0.52, 0.74, colour);
  slab(-1.25, 0.55, 1.12, 1.24, 0.745, 0.745, gold);
  const halfWidthAt = (y) => 0.74 - (0.04 * (y - 1.24)) / 0.78,
    sideStrip = (z0, z1, y0, y1) => slab(z0, z1, y0, y1, halfWidthAt(y0), halfWidthAt(y1), colour);
  sideStrip(-1.25, 0.55, 1.24, 1.32);
  sideStrip(-1.25, 0.55, 1.9, 2.02);
  // Window pillars
  for (const [z0, z1] of [
    [-1.25, -1.03],
    [-0.53, -0.13],
    [0.37, 0.55],
  ])
    sideStrip(z0, z1, 1.32, 1.9); // curved cabin with open windows
  batch.quad(
    [-0.52, 0.62, 0.55],
    [0.52, 0.62, 0.55],
    [0.74, 1.12, 0.55],
    [-0.74, 1.12, 0.55],
    colour,
  );
  batch.quad(
    [-0.74, 1.12, 0.55],
    [0.74, 1.12, 0.55],
    [0.7, 2.02, 0.55],
    [-0.7, 2.02, 0.55],
    colour,
  );
  batch.quad(
    [0.52, 0.62, -1.25],
    [-0.52, 0.62, -1.25],
    [-0.74, 1.12, -1.25],
    [0.74, 1.12, -1.25],
    colour,
  );
  batch.quad(
    [0.74, 1.12, -1.25],
    [-0.74, 1.12, -1.25],
    [-0.7, 2.02, -1.25],
    [0.7, 2.02, -1.25],
    colour,
  );
  // Roof
  batch.loft(
    [
      [0, 2.0, -1.34, 0.72, 0.02],
      [0, 2.02, -1.3, 0.8, 0.06],
      [0, 2.06, -0.35, 0.82, 0.13],
      [0, 2.02, 0.6, 0.8, 0.06],
      [0, 2.0, 0.64, 0.72, 0.02],
    ],
    black,
    18,
  );
  batch.quad(
    [-0.52, 0.62, -1.25],
    [0.52, 0.62, -1.25],
    [0.52, 0.62, 0.55],
    [-0.52, 0.62, 0.55],
    black,
  );
  // Window frames, door handle and step on both sides
  for (const s of [-1, 1]) {
    for (const [z, width] of [
      [-0.78, 0.5],
      [0.12, 0.5],
    ]) {
      const x = s * 0.735;
      for (const edge of [-1, 1])
        batch.box(x - s * 0.03, 1.32, z + (edge * width) / 2, 0.06, 0.58, 0.03, gold, '');
      batch.box(x, 1.28, z, 0.04, 0.05, width + 0.08, gold, '');
      batch.box(x - s * 0.02, 1.9, z, 0.04, 0.05, width + 0.08, gold, '');
    }
    batch.box(s * 0.75, 0.7, -0.33, 0.03, 1.28, 0.03, gold, '');
    batch.sph(s * 0.78, 1.2, -0.22, 0.03, 0.03, 0.05, gold, 6, 5);
    batch.box(s * 0.62, 0.5, -0.33, 0.3, 0.04, 0.5, black, '');
  }
  // Chassis and the driver's box
  batch.box(0, 0.5, 0.1, 0.7, 0.12, 2.7, black, '');
  batch.box(0, 1.0, 0.98, 1.0, 0.1, 0.62, black, '');
  batch.box(0, 1.1, 0.92, 1.0, 0.1, 0.5, '#5a1a1e', '');
  batch.box(0, 1.15, 0.66, 1.0, 0.42, 0.08, '#5a1a1e', '');
  for (const s of [-1, 1]) batch.bar([s * 0.42, 0.55, 0.75], [s * 0.46, 1.02, 0.85], 0.03, black);
  batch.quad([-0.52, 0.62, 1.62], [0.52, 0.62, 1.62], [0.52, 0.52, 1.2], [-0.52, 0.52, 1.2], black);
  batch.quad(
    [-0.52, 0.62, 1.62],
    [0.52, 0.62, 1.62],
    [0.52, 1.05, 1.74],
    [-0.52, 1.05, 1.74],
    colour,
  );
  batch.quad(
    [0.52, 0.62, 1.62],
    [-0.52, 0.62, 1.62],
    [-0.52, 1.05, 1.74],
    [0.52, 1.05, 1.74],
    black,
  );
  // Lanterns, springs and mudguards
  for (const s of [-1, 1]) {
    const lanternX = s * 0.93,
      lanternZ = 0.7;
    batch.bar([s * 0.72, 1.5, 0.5], [lanternX, 1.5, lanternZ], 0.018, gold);
    batch.bar([s * 0.74, 1.3, 0.52], [lanternX, 1.32, lanternZ], 0.014, gold); // brass lanterns either side of the driver
    batch.lathe(
      lanternX,
      lanternZ,
      [
        [0.004, 1.1],
        [0.028, 1.16],
        [0.03, 1.24],
        [0.11, 1.29],
        [0.115, 1.32],
        [0.09, 1.335],
      ],
      gold,
      10,
    );
    batch.box(lanternX, 1.335, lanternZ, 0.15, 0.25, 0.15, [2.6, 1.45, 0.5], '');
    for (const signX of [-1, 1])
      for (const signZ of [-1, 1])
        batch.bar(
          [lanternX + signX * 0.078, 1.33, lanternZ + signZ * 0.078],
          [lanternX + signX * 0.078, 1.59, lanternZ + signZ * 0.078],
          0.011,
          gold,
          4,
        );
    batch.lathe(
      lanternX,
      lanternZ,
      [
        [0.13, 1.585],
        [0.12, 1.61],
        [0.06, 1.68],
        [0.05, 1.7],
        [0.05, 1.75],
        [0.068, 1.76],
        [0.03, 1.8],
        [0, 1.81],
      ],
      gold,
      10,
    );
    batch.loft(
      [
        [s * 0.6, 0.62, -1.6, 0.012, 0.05],
        [s * 0.6, 0.5, -1.1, 0.02, 0.05],
        [s * 0.6, 0.55, -0.6, 0.012, 0.05],
      ],
      black,
      6,
    );
    batch.loft(
      [
        [s * 0.82, 1.02, -1.5, 0.11, 0.014],
        [s * 0.82, 1.12, -1.05, 0.11, 0.014],
        [s * 0.82, 1.0, -0.55, 0.11, 0.014],
      ],
      black,
      8,
    );
  }
  batch.bar([-0.72, 0.5, -1.05], [0.72, 0.5, -1.05], 0.035, black);
  batch.bar([-0.72, 0.4, 1.15], [0.72, 0.4, 1.15], 0.035, black);
  // Luggage on the roof
  for (const [x, y, z, width, height, depth, paint] of [
    [-0.25, 2.16, -0.7, 0.6, 0.28, 0.45, '#5a3418'],
    [0.36, 2.16, -0.55, 0.42, 0.24, 0.5, '#3a4a2c'],
    [-0.1, 2.16, -0.05, 0.7, 0.2, 0.4, '#6b4a20'],
  ]) {
    batch.box(x, y, z, width, height, depth, paint, '');
    batch.box(x - width * 0.28, y, z, 0.04, height + 0.006, depth + 0.01, '#1c130e', '');
    batch.box(x + width * 0.28, y, z, 0.04, height + 0.006, depth + 0.01, '#1c130e', '');
  }
  // Holly wreath and swag on the back
  batch.wreath(0, 1.55, -1.28, 0.2, rng(4));
  batch.swag([-0.7, 2.04, -1.33], [0.7, 2.04, -1.33], 0.16, rng(5), 0.05);
  return batch.geometry();
}
/** Inside the coach: buttoned seats facing each other, blinds, and a small lamp. */
function cabinGeo() {
  const batch = new Batch(),
    red = '#7a2226',
    deep = '#5a1a1e',
    wood = '#5a3620',
    lamp = [0, 1.82, -0.35],
    INNER_HALF = 0.66;
  // Floor, ceiling, back and front walls
  batch.quad(
    [-INNER_HALF, 0.66, 0.52],
    [INNER_HALF, 0.66, 0.52],
    [INNER_HALF, 0.66, -1.22],
    [-INNER_HALF, 0.66, -1.22],
    wood,
  );
  batch.quad(
    [-INNER_HALF, 1.98, -1.22],
    [INNER_HALF, 1.98, -1.22],
    [INNER_HALF, 1.98, 0.52],
    [-INNER_HALF, 1.98, 0.52],
    '#b09a78',
  );
  batch.quad(
    [-INNER_HALF, 0.66, -1.22],
    [INNER_HALF, 0.66, -1.22],
    [INNER_HALF, 1.98, -1.22],
    [-INNER_HALF, 1.98, -1.22],
    red,
  );
  batch.quad(
    [INNER_HALF, 0.66, 0.52],
    [-INNER_HALF, 0.66, 0.52],
    [-INNER_HALF, 1.98, 0.52],
    [INNER_HALF, 1.98, 0.52],
    red,
  );
  // Side walls around the open windows
  for (const side of [-1, 1])
    for (const [z0, z1, y0, y1] of [
      [-1.22, 0.52, 0.66, 1.32],
      [-1.22, 0.52, 1.9, 1.98],
      [-1.22, -1.03, 1.32, 1.9],
      [-0.53, -0.13, 1.32, 1.9],
      [0.37, 0.52, 1.32, 1.9],
    ]) {
      const x = side * 0.69,
        corners = [
          [x, y0, z0],
          [x, y0, z1],
          [x, y1, z1],
          [x, y1, z0],
        ];
      batch.quad(...(side < 0 ? corners : [corners[1], corners[0], corners[3], corners[2]]), deep);
    }
  // Two facing seats with buttons
  for (const [z, facing] of [
    [-1.0, 1],
    [0.3, -1],
  ]) {
    batch.box(0, 0.66, z, 1.32, 0.4, 0.42, deep, 'b', 0.03);
    batch.box(0, 1.06, z - facing * 0.17, 1.32, 0.72, 0.1, red, '', 0.03);
    for (let k = 0; k < 7; k++)
      for (const y of [1.25, 1.42, 1.59])
        batch.sph(
          -0.54 + k * 0.18 + (y === 1.42 ? 0.09 : 0),
          y,
          z - facing * 0.115,
          0.016,
          0.016,
          0.012,
          '#d8a83c',
          6,
          4,
        );
  }
  // Blinds
  for (const s of [-1, 1])
    for (const z of [-0.78, 0.12])
      for (let k = 0; k < 6; k++)
        batch.box(
          s * 0.67,
          1.76 + (k % 2) * 0.012,
          z - 0.21 + k * 0.084,
          0.02,
          0.15,
          0.08,
          k % 2 ? '#a8783a' : '#8a5e2a',
          '',
        );
  // Parcel and lamp
  batch.box(0.3, 1.06, -0.98, 0.3, 0.16, 0.22, '#b8925a', '');
  batch.box(0.3, 1.06, -0.98, 0.31, 0.165, 0.03, '#a8242c', '');
  lampLit(batch, [lamp], 0.16, 1.5);
  batch.bar([0, 1.9, -0.35], [0, 1.98, -0.35], 0.012, '#c79a45', 5);
  batch.sph(...lamp, 0.045, 0.06, 0.045, [4.2, 2.7, 1.2], 9, 7);
  return batch.geometry();
}
/** One spoked wheel of the given radius, turning about the x axis. */
function wheelGeo(radius) {
  const batch = new Batch(),
    paint = '#7a1c1a';
  batch.grid(
    30,
    8,
    (u, v) => {
      const angle = u * 6.283,
        tubeAngle = v * 6.283,
        ringRadius = radius - 0.035 + Math.cos(tubeAngle) * 0.035;
      return [
        Math.sin(tubeAngle) * -0.03,
        Math.sin(angle) * ringRadius,
        Math.cos(angle) * ringRadius,
      ];
    },
    (u, v) => (v < 0.2 || v > 0.8 ? '#2a2a2e' : paint),
  );
  for (let k = 0; k < 12; k++) {
    const angle = (k / 12) * 6.283;
    batch.bar(
      [0, Math.sin(angle) * 0.06, Math.cos(angle) * 0.06],
      [0, Math.sin(angle) * (radius - 0.04), Math.cos(angle) * (radius - 0.04)],
      0.017,
      paint,
      5,
    );
  }
  batch.loft(
    [
      [-0.1, 0, 0, 0.04],
      [-0.07, 0, 0, 0.075],
      [0.07, 0, 0, 0.075],
      [0.1, 0, 0, 0.04],
      [0.105, 0, 0, 0],
    ],
    '#c79a45',
    10,
    { right: [0, 0, 1] },
  );
  return batch.geometry();
}

// Additive glow sprite around the coach lanterns
const GLOW = Object.assign(
  new THREE.SpriteNodeMaterial({
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    fog: false,
  }),
  {
    colorNode: vec3(1, 0.6, 0.25).mul(
      max(uv().sub(0.5).length().mul(2).oneMinus(), 0).pow(2.6).mul(0.6),
    ),
  },
);
/** A horse-drawn coach: body, wheels and a pair of horses. v is speed, ry is heading. */
export class Carriage {
  v = 0;
  steer = 0;
  ry = 0;
  x = 0;
  z = 0;
  bump = 0;
  // assets holds the shared geometry and materials; index picks the coach colour and horses
  constructor(assets, index) {
    this.o = new THREE.Group();
    this.body = new THREE.Group();
    this.o.add(this.body);
    const shell = new THREE.Mesh(assets.coach[index % 3], assets.hard);
    this.body.add(shell, new THREE.Mesh(assets.cabin, assets.goods));
    this.wheels = [];
    for (const side of [-1, 1]) {
      const glow = new THREE.Sprite(GLOW);
      glow.position.set(side * 0.93, 1.46, 0.72);
      glow.scale.setScalar(1.05);
      this.body.add(glow);
    }
    for (const [z, geometry, radius] of [
      [-1.05, assets.wheelB, 0.56],
      [1.15, assets.wheelF, 0.44],
    ])
      for (const side of [-1, 1]) {
        const wheel = new THREE.Mesh(geometry, assets.hard);
        wheel.position.set(side * 0.8, radius, z);
        this.o.add(wheel);
        this.wheels.push([wheel, radius]);
      }
    this.team = new THREE.Group();
    this.team.position.set(0, 0, 1.3);
    this.o.add(this.team);
    this.horses = [-0.52, 0.52].map((x, i) => {
      const horse = new Horse(index + (i ? Math.floor(index / 2) : 0));
      horse.o.position.set(x, 0, 1.75);
      this.team.add(horse.o);
      return horse;
    });
    this.team.add(new THREE.Mesh(assets.tack, assets.hard));
    this.o.traverse((part) => {
      part.castShadow = assets.shadows && part.isMesh;
    });
  }
  /** Copies x, z and ry onto the model. */
  place() {
    this.o.position.set(this.x, 0, this.z);
    this.o.rotation.y = this.ry;
  }
  /** Moves by v and steer, rolling and bouncing. Returns hoof beats this frame. */
  step(dt, t) {
    this.ry += ((this.v * Math.tan(this.steer)) / 3.6) * dt;
    this.x += Math.sin(this.ry) * this.v * dt;
    this.z += Math.cos(this.ry) * this.v * dt;
    this.place();
    this.team.rotation.y += (this.steer * 0.75 - this.team.rotation.y) * Math.min(1, dt * 5);
    for (const [wheel, radius] of this.wheels) wheel.rotation.x += (this.v * dt) / radius;
    const motion = Math.min(1, Math.abs(this.v) / 5);
    this.body.position.y = Math.sin(t * 11 + this.x) * 0.012 * motion;
    this.body.rotation.set(
      Math.sin(t * 7) * 0.006 * motion,
      0,
      Math.sin(t * 5.3) * 0.012 * motion - this.steer * this.v * 0.006,
    );
    let beats = 0;
    for (const horse of this.horses) {
      horse.ry = this.ry;
      beats += horse.step(this.v, t, dt);
    }
    return beats;
  }
}

// Coat colours for men and gown colours for women
/* ---------- Casting ---------- */
const COAT = ['#20242e', '#2b2320', '#1f2f2a', '#3a2530', '#33302a', '#26304a', '#4a3524'],
  GOWN = ['#6b1a24', '#24483c', '#2c3c70', '#5c2a56', '#7a5426', '#3a5a6a', '#7c3a4a', '#46502a'];
/** Picks the clothes and features for one kind of person, using the random generator for variety. */
export function wardrobe(kind, random) {
  const coatColour = pick(random, COAT),
    gownColour = pick(random, GOWN),
    otherGownColour = pick(random, GOWN);
  switch (kind) {
    case 'gent':
      return {
        coat: coatColour,
        vest: pick(random, ['#6a2a24', '#2c4a3c', '#7a6030', '#3a3e5a']),
        legs: pick(random, ['#4a4640', '#2a2a30', '#5a5046']),
        hat: 'top',
        cape: random() < 0.35,
        great: random() < 0.45,
        gloves: '#3a2a20',
        prop: random() < 0.5 ? 'cane' : random() < 0.4 ? 'basket' : 0,
        held: random() < 0.45 ? 'parcel' : 0,
        whiskers: random() < 0.6,
        beard: random() < 0.25 ? 1 : 0,
        scarf: random() < 0.3 ? pick(random, ['#7a1c22', '#c8b890', '#2c4a3c']) : 0,
      };
    case 'father':
      return {
        coat: pick(random, ['#3a3228', '#2e3430', '#45372a']),
        vest: '#5a4a34',
        legs: '#3a342e',
        hat: random() < 0.6 ? 'cap' : 'top',
        hatC: random() < 0.6 ? '#38302a' : undefined,
        scarf: pick(random, ['#8a2024', '#2c5a44', '#b08a3a', '#3a4a7a']),
        held: pick(random, ['parcel', 'goose', 'horse', 'parcel']),
        jacket: random() < 0.5,
        beard: random() < 0.35 ? 1 : 0,
        whiskers: random() < 0.4,
      };
    case 'elder':
      return {
        old: 1,
        coat: coatColour,
        vest: '#4a4438',
        legs: '#3a3834',
        hat: 'top',
        great: 1,
        cape: 1,
        whiskers: 1,
        beard: random() < 0.5 ? 2 : 0,
        prop: 'cane',
        fat: 1.12,
      };
    case 'lady':
      return {
        f: 1,
        coat: gownColour,
        skirt: random() < 0.5 ? gownColour : otherGownColour,
        hat: 'bonnet',
        hatC: otherGownColour,
        shawl:
          random() < 0.75
            ? pick(random, ['#7a2a30', '#e0d6c2', '#2c4238', '#38446e', '#8a6a3a'])
            : 0,
        cloak: random() < 0.3,
        muff: random() < 0.45,
        prop: random() < 0.4 ? 'basket' : 0,
        gloves: '#e0d6c4',
      };
    case 'mum':
      return {
        f: 1,
        coat: gownColour,
        skirt: otherGownColour,
        hat: 'bonnet',
        hatC: gownColour,
        shawl: pick(random, ['#7a2a30', '#c8bca4', '#2c4238', '#5a4a6a']),
        prop: 'basket',
      };
    case 'worker':
      return {
        f: 1,
        coat: '#4a5260',
        skirt: '#3c4452',
        apron: 1,
        hat: 'mob',
        shawl: pick(random, ['#6a5a48', '#5a2a2c']),
        prop: 'basket',
      };
    case 'boy':
      return {
        child: 1,
        coat: pick(random, ['#4a3828', '#2c3a50', '#3a4a34']),
        jacket: 1,
        legs: '#4a4238',
        vest: '#7a5a2a',
        hat: random() < 0.7 ? 'cap' : 'night',
        hatC: pick(random, ['#5a4a38', '#8a2024', '#2c4a5a']),
        scarf: pick(random, ['#a8242a', '#d0a040', '#2c6a50', '#3a5a9a']),
      };
    case 'girl':
      return {
        f: 1,
        child: 1,
        coat: pick(random, ['#8a2430', '#2c5a4a', '#3a4a8a', '#8a5a9a']),
        hat: random() < 0.5 ? 'bonnet' : 'hood',
        hatC: pick(random, ['#a02430', '#2c4a7a', '#e0d4bc']),
        shawl: random() < 0.5 ? '#d8ccb4' : 0,
        trim: '#e8dcc4',
      };
    case 'beggar':
      return {
        coat: '#4a4036',
        poor: 1,
        legs: '#38322a',
        vest: '#3a3228',
        hat: 'cap',
        hatC: '#3e362c',
        beard: 2,
        scarf: '#5a4c3a',
        prop: 'cup',
        skin: '#c99274',
        hair: pick(random, ['#6b6258', '#4a3c30', '#8a8278']),
      };
    case 'beggarw':
      return {
        f: 1,
        poor: 1,
        coat: '#4e463e',
        skirt: '#453c36',
        shawl: '#5c5044',
        hat: 'hood',
        hatC: '#4c4238',
        prop: 'cup',
        old: random() < 0.5,
      };
    case 'lamp':
      return {
        coat: '#26303a',
        jacket: 1,
        vest: '#6a4a24',
        legs: '#2c2a28',
        hat: 'cap',
        hatC: '#20262c',
        scarf: '#b0402a',
        prop: 'pole',
        whiskers: 1,
      };
    case 'peeler':
      return {
        coat: '#141c34',
        great: 1,
        legs: '#141c34',
        hat: 'top',
        tall: 1.1,
        whiskers: 1,
        prop: 'lantern',
        cape: 1,
        open: false,
        hatC: '#0e1220',
      };
    case 'scrooge':
      return {
        old: 1,
        face: 'scrooge',
        sleek: 1,
        coat: '#1a1a1c',
        vest: '#26262a',
        legs: '#1c1c20',
        hat: 'top',
        great: 1,
        prop: 'cane',
        skin: '#d8b49c',
        cravat: '#c8c4bc',
        whiskers: 1,
      };
    case 'bob':
      return {
        coat: '#3e3a34',
        vest: '#5a5240',
        legs: '#4a463e',
        scarf: '#e2d8c2',
        hat: 'top',
        hatC: '#26231f',
        whiskers: 1,
        hair: '#6e4420',
        jacket: 1,
      };
    case 'tim':
      return {
        child: 1,
        coat: '#5a4632',
        jacket: 1,
        legs: '#3e382e',
        scarf: '#8a2a2a',
        hat: 'cap',
        hatC: '#4a3c2c',
        hair: '#a8742e',
      };
    case 'carol':
      return random() < 0.5
        ? { ...wardrobe('gent', random), prop: 0, held: 'book', cape: 0 }
        : { ...wardrobe('lady', random), prop: 0, muff: 0, cloak: 0, held: 'book' };
    case 'chestnut':
      return {
        coat: '#4a3524',
        vest: '#6a5a3a',
        legs: '#33302a',
        hat: 'cap',
        scarf: '#c08a2e',
        beard: 1,
        fat: 1.18,
        jacket: 1,
      };
    case 'stall':
      return {
        f: 1,
        coat: '#5a3a2c',
        skirt: '#3c3a30',
        apron: 1,
        hat: random() < 0.5 ? 'mob' : 'bonnet',
        hatC: '#4a3a2c',
        shawl: pick(random, ['#7a2c2c', '#3c5040', '#6a5a34']),
      };
    case 'news':
      return {
        child: 1,
        coat: '#4e4234',
        jacket: 1,
        legs: '#3a342c',
        hat: 'cap',
        hatC: '#5a4c3a',
        scarf: '#3c5a7a',
        prop: 'paper',
        held: 'parcel',
      };
    case 'holly':
      return {
        f: 1,
        child: 1,
        coat: '#4a4034',
        skirt: '#5a3a30',
        hat: 'hood',
        hatC: '#7a2226',
        shawl: '#7a2226',
        prop: 'goods',
      };
    case 'sweep':
      return {
        child: 1,
        coat: '#1e1c1c',
        jacket: 1,
        legs: '#1a1818',
        vest: '#2a2624',
        hat: 'top',
        hatC: '#1a1816',
        skin: '#6a5042',
        prop: 'brush',
        boots: '#0e0c0c',
      };
    case 'organ':
      return {
        coat: '#3a4a34',
        vest: '#a03a24',
        legs: '#4a4034',
        hat: 'cap',
        hatC: '#6a2a20',
        beard: 1,
        hair: '#1a1412',
        skin: '#c98f6c',
        scarf: '#d0a040',
      };
    case 'vicar':
      return {
        old: 1,
        coat: '#101014',
        vest: '#101014',
        legs: '#101014',
        great: 1,
        hat: 0,
        cravat: '#f4f0e6',
        whiskers: 1,
      };
    case 'skater':
      return random() < 0.5
        ? wardrobe('lady', random)
        : { ...wardrobe('gent', random), prop: 0, held: 0, cape: 0, great: 0 };
    case 'player':
      return {
        coat: '#23344a',
        vest: '#8a2a2c',
        legs: '#4a463e',
        scarf: '#9c2028',
        hat: 'top',
        hair: '#4a2c16',
        skin: '#e8b796',
        gloves: '#3a2a20',
        whiskers: 1,
      };
    case 'coachman':
      return {
        coat: '#2a2320',
        great: 1,
        cape: 1,
        hat: 'top',
        scarf: '#7a5a2a',
        fat: 1.15,
        whiskers: 1,
        prop: 'whip',
        gloves: '#2a1c14',
      };
  }
}
// SIZE is the height scale by role; POSE is the standing animation by role
export const SIZE = { boy: 0.7, girl: 0.68, tim: 0.56, news: 0.78, holly: 0.76, sweep: 0.74 },
  POSE = {
    gent: 'idle',
    father: 'carry',
    beggar: 'beg',
    beggarw: 'beg',
    lamp: 'pole',
    carol: 'sing',
    stall: 'sell',
    chestnut: 'sell',
    organ: 'crank',
    skater: 'skate',
    peeler: 'police',
    news: 'sell',
  };

// Scratch vector
const V = new THREE.Vector3();
/** All the townsfolk and coaches: creates them, moves them and animates them each frame. */
export class People {
  all = [];
  bubbles = [];
  walkers = [];
  coaches = [];
  parked = [];
  /** low turns down crowd size and detail. */
  constructor(scene, town, low) {
    this.scene = scene;
    this.town = town;
    this.low = low;
    // Seeded random generator
    this.r = rng(77);
    // Faint self-lighting from the base colour, scaled by strength
    const selfLight =
        (strength) =>
        ({ base }) =>
          max(base.sub(1), 0).mul(strength),
      side = THREE.DoubleSide;
    // Shared assets (A): soft is the cloth material, hard the glossy one; coach, cabin, goods, wheelB, wheelF and tack are added in populate
    this.A = {
      soft: lit(
        { vertexColors: true, roughness: 0.88, side },
        {
          snow: ({ gN, n2, W }) =>
            smoothstep(0.78, 1.05, gN.y.add(n2.sub(0.5).mul(0.3)))
              .mul(0.55)
              .mul(step(1.2, W.y)),
          rim: 1,
          self: selfLight(1),
        },
      ),
      hard: lit(
        { vertexColors: true, roughness: 0.35, metalness: 0.1, side },
        {
          snow: ({ gN, n2 }) =>
            smoothstep(0.8, 1, gN.y)
              .mul(smoothstep(0.35, 0.6, n2))
              .mul(0.8),
          rim: 0.6,
          self: (g) => selfLight(1.2)(g).add(varnish(1)),
        },
      ),
      shadows: !low,
    };
    // Soft round shadow drawn under people and coaches
    const shadowPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d'),
      gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(6,8,20,.62)');
    gradient.addColorStop(1, 'rgba(6,8,20,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    this.blobs = new THREE.InstancedMesh(
      shadowPlane,
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(canvas),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      240,
    );
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    scene.add(this.blobs);
    // Breath clouds: at is where each starts, dir its drift, born its start time, big its size
    this.breath = cards(
      Array(192).fill(-99),
      { born: [Array(64).fill(-9), 1], dir: [Array(192).fill(0), 3], big: [Array(64).fill(1), 1] },
      ({ at, born, dir, big }, radius) => {
        const age = U.time.sub(born).div(2.3).clamp(0, 1).toVar(),
          position = at
            .add(dir.mul(age.oneMinus().mul(age).add(age).mul(0.42)).mul(big))
            .add(vec3(0, age.mul(0.1), 0))
            .toVar(),
          wind = windAt(position);
        return {
          center: position.add(vec3(wind.x, 0, wind.y).mul(age.mul(age).mul(0.35))),
          size: age.sqrt().mul(0.36).add(0.05).mul(big),
          color: lightAt(position.xz)
            .mul(1.5)
            .add(vec3(0.42, 0.45, 0.55)),
          alpha: smoothstep(1, 0, radius)
            .mul(smoothstep(0, 0.08, age))
            .mul(age.oneMinus().pow(1.4))
            .mul(varying(smoothstep(0.35, 1.6, position.sub(cameraPosition).length())))
            .mul(0.5),
        };
      },
    );
    this.puffs = 0;
    scene.add(this.breath);
  }
  /** Adds one person. options may set x, z, ry, y, mode, state, look (wardrobe kind), wear (clothing overrides) and more. */
  add(role, options = {}) {
    const random = this.r,
      outfit = { ...wardrobe(options.look || role, random), ...options.wear };
    if (outfit.muff) outfit.prop = 0;
    // Person: ry heading, v speed, state animation, mode behaviour, near distance to player, f woman, sp walking speed, mood -1..1
    const person = {
      role,
      x: 0,
      z: 0,
      y: 0.14,
      ry: 0,
      v: 0,
      state: options.state || (outfit.muff ? 'muff' : POSE[role]) || 'idle',
      mode: 'stay',
      pitch: 0.96 + random() * 0.08,
      near: 99,
      f: outfit.f,
      sp: 1.05 + random() * 0.55,
      mood:
        { scrooge: -0.9, beggar: -0.35, beggarw: -0.35, peeler: -0.2 }[role] ??
        0.15 + random() * 0.5,
      ...options,
    };
    person.rig = new Rig(
      outfit,
      Math.floor(random() * 1e9),
      (SIZE[role] || 1) * (0.96 + random() * 0.08) * (outfit.f && !outfit.child ? 0.95 : 1),
      outfit.child ? 1.22 : 1.04,
    );
    person.o = person.rig.o;
    person.rig.shadow = !this.low;
    person.home = [person.x, person.z, person.ry];
    this.scene.add(person.o);
    this.all.push(person);
    return person;
  }
  /** Loads the models and places everyone in the town. progress is called with the fraction loaded. */
  async populate(progress) {
    await Promise.all([loadCast(this.low), loadHorse(this.low)]);
    const town = this.town,
      random = this.r,
      PI = Math.PI,
      // A position distance metres in front of a shop, facing it
      standBefore = (shop, distance, sideways = 0) => ({
        x: shop.fx + Math.sin(shop.ry) * distance + Math.cos(shop.ry) * sideways,
        z: shop.fz + Math.cos(shop.ry) * distance - Math.sin(shop.ry) * sideways,
        ry: shop.ry + PI,
      });
    const spreadShops = (type, count) => {
      const square = town.places.square,
        nearest = town.shops
          .filter((shop) => shop.type === type)
          .sort(
            (p, q) =>
              Math.hypot(p.x - square.x, p.z - square.z) -
              Math.hypot(q.x - square.x, q.z - square.z),
          ),
        chosen = [];
      for (const shop of nearest)
        if (
          chosen.length < count &&
          chosen.every((other) => Math.hypot(other.x - shop.x, other.z - shop.z) > 14)
        )
          chosen.push(shop);
      return chosen;
    }; // spread the scenes out
    const addScene = (key, variant, who) => {
      const group = { key, i: variant, who, t: 3 + random() * 6, step: -1 };
      who.forEach((person) => (person.group = group));
      this.bubbles.push(group);
    };
    // Window shoppers outside toy, dress and poultry shops
    spreadShops('toy', 6).forEach((shop, index) => {
      const variant = index % 3,
        pair = [
          ['boy', 'father'],
          ['girl', 'mum'],
          ['boy', 'mum'],
        ][variant];
      const child = this.add(pair[0], {
          ...standBefore(shop, 0.95, -0.35),
          state: 'point',
          gift: 'toy',
        }),
        parent = this.add(pair[1], {
          ...standBefore(shop, 1.15, 0.45),
          look: pair[1],
          state: 'idle',
        });
      if (index % 2)
        this.add(random() < 0.5 ? 'girl' : 'boy', {
          ...standBefore(shop, 0.9, -1.05),
          state: 'point',
        });
      parent.ry -= 0.5;
      addScene('toy', variant, [child, parent]);
    });
    spreadShops('dress', 5).forEach((shop, index) => {
      const child = this.add('girl', {
          ...standBefore(shop, 0.95, -0.3),
          state: 'point',
          gift: 'dress',
        }),
        mother = this.add('mum', { ...standBefore(shop, 1.1, 0.5), state: 'idle' });
      mother.ry -= 0.5;
      addScene('dress', index % 2, [child, mother]);
    });
    spreadShops('poult', 2).forEach((shop) =>
      addScene('turkey', 0, [
        this.add('lady', { ...standBefore(shop, 1.1, -0.4), state: 'idle' }),
        this.add('gent', { ...standBefore(shop, 1.15, 0.5), state: 'talk' }),
      ]),
    );
    await progress(0.88);
    // Customers outside other shops
    for (const type of ['bake', 'book', 'sweet', 'clock', 'hat', 'candle'])
      spreadShops(type, 2).forEach((shop) => {
        if (random() < 0.8)
          this.add(pick(random, ['gent', 'lady', 'elder', 'lady']), {
            ...standBefore(shop, 1.2, (random() - 0.5) * 1.2),
            state: 'idle',
          });
      });
    await progress(0.9);
    // beggars sit with their backs to the wall, near busy corners
    [
      [2, 2, 1, -1, 0],
      [3, 2, -1, 1, 1],
      [1, 2, 1, 1, 0],
      [2, 3, -1, -1, 1],
      [3, 1, -1, 1, 0],
      [2, 1, 1, 1, 1],
      [4, 3, -1, -1, 0],
      [1, 1, 1, 1, 0],
    ].forEach(([column, row, signX, signZ, isWoman], index) => {
      if (column === 2 && row === 2) {
        this.add('beggar', { x: blockAt(2) + 15.5, z: blockAt(2) + 17.8, ry: 0, y: 0.14 });
        return;
      }
      this.add(isWoman ? 'beggarw' : 'beggar', {
        x: blockAt(column) + signX * (HALF + 0.55),
        z: blockAt(row) + signZ * 11.5,
        ry: (signX * PI) / 2,
      });
    });
    // The square: carol singers and their audience
    const square = town.places.square,
      addInSquare = (role, x, z, ry, options) =>
        this.add(role, { x: square.x + x, z: square.z + z, ry, ...options });
    this.choir = [0, 1, 2, 3, 4].map((index) =>
      addInSquare(
        'carol',
        -4.4 + index * 0.85,
        5.6 + Math.abs(index - 2) * 0.28,
        (2 - index) * -0.12,
      ),
    );
    this.choir.forEach((person) => (person.mood = 0.8));
    this.choirAt = { x: square.x - 2.7, z: square.z + 5.6 };
    [
      [-4.4, 9.6],
      [-3, 10.2],
      [-1.6, 9.8],
      [-0.3, 10.3],
    ].forEach(([x, z], index) =>
      addInSquare(['gent', 'lady', 'girl', 'mum'][index], x, z, PI + (x + 2.7) * 0.2, {
        state: 'idle',
      }),
    );
    await progress(0.92);
    // Market stalls and their customers
    town.stalls.forEach((stall, index) => {
      this.add('stall', { x: stall.x, z: stall.z, ry: stall.ry });
      if (index % 2 === 0)
        this.add(pick(random, ['lady', 'worker', 'gent']), {
          x: stall.x + Math.sin(stall.ry) * 2.1 + Math.cos(stall.ry) * 0.4,
          z: stall.z + Math.cos(stall.ry) * 2.1 - Math.sin(stall.ry) * 0.4,
          ry: stall.ry + PI,
          state: 'idle',
        });
    });
    // Other people around the square
    addInSquare('chestnut', 8.5, 8.1, 0);
    addInSquare('father', 9.4, 9.8, -2.2, { state: 'warm', wear: { held: 0 } });
    addInSquare('elder', 7.5, 10, 2.6, { state: 'warm', wear: { prop: 0 } });
    addInSquare('news', 12.5, 17.4, 0.4);
    addInSquare('holly', -9.5, 16.8, 0.2);
    const snowballers = [
      [-13, 5.5, 1.2],
      [-9.2, 7, -1.9],
      [-12.6, 9.6, 2.4],
    ].map(([x, z, ry], index) =>
      addInSquare(index === 1 ? 'girl' : 'boy', x + 1.5, z - 1, ry, { state: 'throw' }),
    );
    this.snowballers = snowballers;
    // Organ grinder and his barrel organ
    const organSpot = { x: blockAt(3) - HALF - 1.9, z: blockAt(3) - 6 };
    this.organ = this.add('organ', { x: organSpot.x, z: organSpot.z, ry: -PI / 2 });
    this.organAt = organSpot;
    {
      const batch = new Batch();
      batch.box(0, 0.75, 0.42, 0.55, 0.5, 0.34, '#6e2a1c', '');
      batch.box(0, 1.25, 0.42, 0.6, 0.05, 0.38, '#c79a45', '');
      for (let k = 0; k < 7; k++)
        batch.cyl(
          -0.2 + k * 0.066,
          0.82,
          0.6,
          0.022,
          0.022,
          0.22 + Math.abs(3 - k) * 0.04,
          '#d8b050',
          7,
        );
      batch.cyl(0, 0, 0.42, 0.03, 0.03, 0.75, '#3a2414', 6);
      batch.bar([-0.28, 1, 0.42], [-0.4, 1, 0.42], 0.014, '#222');
      const organ = new THREE.Mesh(batch.geometry(), this.A.hard);
      organ.position.set(organSpot.x, 0.14, organSpot.z);
      organ.rotation.y = -PI / 2;
      this.scene.add(organ);
    }
    // Scrooge, the vicar, skaters and the sweep
    const scroogePlace = town.places.scrooge;
    if (scroogePlace) {
      this.add('scrooge', {
        x: scroogePlace.p.x + Math.cos(scroogePlace.ry) * 0.9,
        z: scroogePlace.p.z - Math.sin(scroogePlace.ry) * 0.9,
        ry: scroogePlace.ry,
      });
    }
    const church = town.places.church;
    this.add('vicar', { x: church.x + 1.4, z: church.z + 2.2, ry: 0 });
    const pond = town.places.pond;
    for (let k = 0; k < (this.low ? 5 : 8); k++)
      this.add(k > 5 ? 'girl' : 'skater', {
        mode: 'skate',
        state: 'skate',
        a: k * 0.9,
        rad: 0.45 + random() * 0.4,
        sp: 2 + random() * 1.6,
        y: 0.17,
      });
    this.add('mum', { x: pond.x + 1.5, z: pond.z + 9.6, ry: PI, state: 'idle' });
    this.add('sweep', { x: blockAt(1) + 18.4, z: blockAt(3) - 9, ry: PI / 2 });
    await progress(0.94);
    // lamplighters: each takes a few blocks and walks from lamp to lamp
    const blockOrder = [
        [2, 2],
        [3, 2],
        [2, 1],
        [2, 3],
        [3, 3],
        [1, 2],
        [3, 1],
        [1, 1],
        [1, 3],
        [4, 2],
        [4, 3],
        [4, 4],
        [3, 4],
        [2, 4],
        [0, 2],
        [0, 1],
        [5, 2],
        [5, 3],
        [2, 0],
        [3, 0],
        [1, 0],
        [0, 3],
        [2, 5],
        [3, 5],
        [4, 0],
        [4, 1],
        [1, 4],
        [5, 1],
        [0, 4],
        [4, 5],
        [1, 5],
        [5, 4],
        [0, 0],
        [5, 0],
        [0, 5],
        [5, 5],
      ],
      lamplighterCount = this.low ? 4 : 6;
    // Light some of the lamps from the start
    town.lamps.forEach((lamp) => {
      if (lamp.block < 0 || random() < 0.3) town.lightLamp(lamp, true);
    });
    for (let k = 0; k < lamplighterCount; k++) {
      const lighter = this.add('lamp', {
        mode: 'lamps',
        round: blockOrder
          .filter((_, column) => column % lamplighterCount === k)
          .map(([i, row]) => i * N + row),
        sp: 1.5,
      });
      this.nextLamp(lighter);
      if (lighter.job) {
        lighter.x = lighter.job.wx;
        lighter.z = lighter.job.wz;
        lighter.path = [];
      }
    }
    // a few shopkeepers, who are always behind the counters nearest to you
    this.keepers = Array.from({ length: this.low ? 4 : 8 }, (_, k) => {
      const keeper = this.add('keeper', {
        look: k % 3 === 1 ? 'worker' : 'gent',
        state: 'idle',
        wear: {
          hat: 0,
          scarf: 0,
          cape: 0,
          great: 0,
          shawl: 0,
          muff: 0,
          prop: 0,
          held: 0,
          jacket: 1,
          ...(k % 3 === 1 ? {} : { whiskers: k % 2, old: k % 4 === 0 }),
        },
      });
      keeper.rig.out = 0;
      keeper.quiet = true;
      return keeper;
    });
    // Bob Cratchit carrying Tiny Tim
    const bob = this.add('bob', { mode: 'walk', state: 'hold', sp: 1.25 }),
      tim = this.add('tim', { mode: 'ride', on: bob, state: 'shoulder' });
    addScene('bob', 0, [tim, bob]);
    this.spawn(bob, { x: 9, z: 4 }, 12, 30);
    // Constables and passers-by
    this.add('peeler', { mode: 'walk', sp: 0.95 });
    this.add('peeler', { mode: 'walk', sp: 0.95 });
    const kinds = [
      'gent',
      'father',
      'lady',
      'father',
      'gent',
      'worker',
      'lady',
      'elder',
      'father',
      'mum',
      'gent',
      'lady',
    ];
    for (let k = 0; k < (this.low ? 20 : 44); k++) {
      this.add(kinds[k % kinds.length], { mode: 'walk' });
      if (k % 11 === 10) await progress(0.94 + k * 0.0008);
    }
    this.walkers = this.all.filter((person) => person.mode === 'walk');
    for (const person of this.walkers) if (person !== bob) this.spawn(person, square, 4, 75);
    for (const person of this.all)
      if (person.mode === 'stay') person.home = [person.x, person.z, person.ry];
    // Shared coach assets
    this.A.coach = [coachGeo('#4a1218'), coachGeo('#14283a'), coachGeo('#173324')];
    this.A.cabin = cabinGeo();
    this.A.goods = this.town.M.goods;
    this.A.wheelB = wheelGeo(0.56);
    this.A.wheelF = wheelGeo(0.44);
    // Harness: pole, traces and reins
    {
      const batch = new Batch();
      batch.bar([0, 0.62, -0.1], [0, 0.95, 2.75], 0.035, '#2a1810');
      batch.bar([-0.75, 0.62, 0.55], [0.75, 0.62, 0.55], 0.03, '#2a1810');
      for (const side of [-1, 1]) {
        batch.bar([side * 0.78, 0.62, 0.55], [side * 0.95, 1.1, 0.97], 0.016, '#1c130e', 4);
        batch.bar([side * 0.22, 0.62, 0.55], [side * 0.1, 1.1, 0.97], 0.016, '#1c130e', 4);
        batch.loft(
          [
            [side * 0.12, 1.35, -0.3, 0.011],
            [side * 0.34, 1.66, 0.7, 0.011],
            [side * 0.5, 1.86, 1.9, 0.011],
            [side * 0.5, 1.74, 2.5, 0.011],
            [side * 0.42, 1.47, 3.24, 0.011],
          ],
          '#1c130e',
          4,
        );
      }
      this.A.tack = batch.geometry();
    }
    // Parked coaches and moving coaches with drivers
    const addCoach = (index, settings) => {
      const carriage = new Carriage(this.A, index);
      Object.assign(carriage, settings);
      carriage.place();
      this.scene.add(carriage.o);
      return carriage;
    };
    this.parked = [
      [square.x + 6, square.z + 22.4, PI / 2],
      [blockAt(3) - 22.3, blockAt(1) + 2, 0],
      [blockAt(4) - 4, blockAt(3) + 22.3, PI / 2],
    ].map(([x, z, ry], k) => addCoach(k, { x, z, ry, idle: true }));
    this.coaches = Array.from({ length: this.low ? 3 : 6 }, (_, k) => {
      const carriage = addCoach(k + 1, { ai: true, max: 3.2 + random() * 1.6 });
      const coachman = this.add('coachman', { mode: 'driver', on: carriage, state: 'drive' });
      carriage.driver = coachman;
      this.routeCoach(carriage, square, true);
      return carriage;
    });
    await progress(0.98);
  }
  /** Puts a walker on a pavement corner between a and b metres from p. */
  spawn(person, centre, minDistance, maxDistance) {
    const random = this.r;
    for (let k = 0; k < 24; k++) {
      const i = Math.floor(random() * N),
        j = Math.floor(random() * N),
        sx = random() < 0.5 ? -1 : 1,
        sz = random() < 0.5 ? -1 : 1;
      person.at = [i, j, sx, sz];
      person.lat = random() * 1.5;
      const fromPoint = this.corner(person, person.at);
      person.to = this.step(person, person.at);
      const toPoint = this.corner(person, person.to),
        t = random(),
        x = mix(fromPoint[0], toPoint[0], t),
        z = mix(fromPoint[1], toPoint[1], t),
        distance = Math.hypot(x - centre.x, z - centre.z);
      person.x = x;
      person.z = z;
      person.ry = Math.atan2(toPoint[0] - fromPoint[0], toPoint[1] - fromPoint[1]);
      if (distance > minDistance && distance < maxDistance) return;
    }
  }
  /** Pavement point for a corner given as [block column, block row, x sign, z sign]. lat is the person's offset from the kerb. */
  corner(person, [i, j, signX, signZ]) {
    const reach = HALF + 0.85 + person.lat;
    return [blockAt(i) + signX * reach, blockAt(j) + signZ * reach];
  }
  /** Picks the next corner to walk to, avoiding the one just left. */
  step(person, [i, j, signX, signZ]) {
    const random = this.r,
      choices = [];
    choices.push(
      [i, j, -signX, signZ],
      [i, j, signX, -signZ],
      [i, j, -signX, signZ],
      [i, j, signX, -signZ],
    );
    if (i + signX >= 0 && i + signX < N) choices.push([i + signX, j, -signX, signZ]);
    if (j + signZ >= 0 && j + signZ < N) choices.push([i, j + signZ, signX, -signZ]);
    const previous = person.from,
      allowed = choices.filter(
        (choice) => !previous || choice.some((value, index) => value !== previous[index]),
      );
    return pick(random, allowed);
  }
  /** Sends a lamplighter to the nearest unlit lamp of their round, or turns them into a walker when done. */
  nextLamp(person) {
    // walk round the block past each lamp, lighting the dark ones
    while (person.round.length) {
      const block = person.round[0],
        unlit = this.town.lamps.filter((lamp) => lamp.block === block && !lamp.to && !lamp.taken);
      if (!unlit.length) {
        person.round.shift();
        continue;
      }
      const lamp = unlit.sort(
          (p, q) =>
            Math.hypot(p.x - person.x, p.z - person.z) - Math.hypot(q.x - person.x, q.z - person.z),
        )[0],
        centreX = blockAt(Math.floor(block / N)),
        centreZ = blockAt(block % N),
        onSideStreet = Math.abs(lamp.x - centreX) > 19,
        standX = onSideStreet ? lamp.x - Math.sign(lamp.x - centreX) * 0.75 : lamp.x,
        standZ = onSideStreet ? lamp.z : lamp.z - Math.sign(lamp.z - centreZ) * 0.75;
      lamp.taken = true;
      person.job = { l: lamp, wx: standX, wz: standZ };
      person.act = 0;
      person.path = this.around(person, centreX, centreZ, standX, standZ);
      return;
    }
    person.job = null;
    person.mode = 'walk';
    person.at = [Math.round(person.x / P + 2.5), Math.round(person.z / P + 2.5), 1, 1].map(
      (v, i) => (i < 2 ? clamp(v, 0, N - 1) : v),
    );
    person.lat = 0.8;
    person.to = person.at;
    this.walkers.push(person);
  }
  /** Returns the [x, z] waypoints from the person to (x, z) round the block centred on (centreX, centreZ). */
  around(person, centreX, centreZ, x, z) {
    // waypoints along pavements so nobody walks through a house
    const lane = WALK - 1.1,
      path = [],
      faceOf = (a, b) =>
        Math.abs(a - centreX) > Math.abs(b - centreZ)
          ? [Math.sign(a - centreX), 0]
          : [0, Math.sign(b - centreZ)],
      isInBlock = Math.max(Math.abs(person.x - centreX), Math.abs(person.z - centreZ)) < 21;
    let startFace = isInBlock ? faceOf(person.x, person.z) : null;
    const endFace = faceOf(x, z);
    if (!startFace) {
      const signX = Math.sign(person.x - centreX) || 1,
        signZ = Math.sign(person.z - centreZ) || 1;
      const column = clamp(Math.round(person.x / P + 2.5), 0, N - 1),
        row = clamp(Math.round(person.z / P + 2.5), 0, N - 1),
        blockX = blockAt(column),
        blockZ = blockAt(row);
      if (blockX !== centreX)
        path.push([
          blockX - signX * lane,
          blockZ + (blockZ === centreZ ? Math.sign(person.z - blockZ) || 1 : -signZ) * lane,
        ]);
      if (blockZ !== centreZ) {
        const stepX = path.length
          ? centreX + signX * lane
          : blockX + (Math.sign(person.x - blockX) || 1) * lane;
        if (blockX !== centreX) path.push([centreX + signX * lane, blockZ - signZ * lane]);
        else path.push([stepX, blockZ - signZ * lane]);
      }
      const last = path.length ? path[path.length - 1] : [person.x, person.z];
      const edgePoint = [
        clamp(last[0], centreX - lane, centreX + lane),
        clamp(last[1], centreZ - lane, centreZ + lane),
      ];
      path.push(edgePoint);
      startFace = faceOf(edgePoint[0], edgePoint[1]);
      if (
        Math.abs(Math.abs(edgePoint[0] - centreX) - lane) < 0.1 &&
        endFace[0] === Math.sign(edgePoint[0] - centreX)
      )
        startFace = endFace;
      if (
        Math.abs(Math.abs(edgePoint[1] - centreZ) - lane) < 0.1 &&
        endFace[1] === Math.sign(edgePoint[1] - centreZ)
      )
        startFace = endFace;
    }
    if (startFace[0] !== endFace[0] || startFace[1] !== endFace[1]) {
      if (startFace[0] === -endFace[0] && startFace[1] === -endFace[1]) {
        const turn = startFace[0] ? Math.sign(z - centreZ) || 1 : Math.sign(x - centreX) || 1;
        if (startFace[0])
          path.push(
            [centreX + startFace[0] * lane, centreZ + turn * lane],
            [centreX + endFace[0] * lane, centreZ + turn * lane],
          );
        else
          path.push(
            [centreX + turn * lane, centreZ + startFace[1] * lane],
            [centreX + turn * lane, centreZ + endFace[1] * lane],
          );
      } else
        path.push([
          centreX + (startFace[0] || endFace[0]) * lane,
          centreZ + (startFace[1] || endFace[1]) * lane,
        ]);
    }
    path.push([x, z]);
    return path;
  }
  /** Queues waypoints to the next junction. fresh places the coach on a new street away from centre. */
  routeCoach(coach, centre, fresh) {
    const random = this.r,
      DIRECTIONS = [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ];
    // Try random streets until the spot is a suitable distance away and clear of other coaches
    if (fresh)
      for (let attempt = 0; attempt < 40; attempt++) {
        const column = 1 + Math.floor(random() * (N - 1)),
          row = 1 + Math.floor(random() * (N - 1)),
          heading = Math.floor(random() * 4),
          [dx, dz] = DIRECTIONS[heading];
        coach.k = column;
        coach.l = row;
        coach.d = heading;
        const back = 14 + random() * 24;
        coach.x = streetAt(column) - dx * back + dz * 2;
        coach.z = streetAt(row) - dz * back - dx * 2;
        coach.ry = Math.atan2(dx, dz);
        const distance = Math.hypot(coach.x - centre.x, coach.z - centre.z),
          clash = [...this.coaches, ...this.parked].some(
            (other) => other !== coach && Math.hypot(other.x - coach.x, other.z - coach.z) < 12,
          );
        if (distance > (coach.seen ? 60 : 24) && distance < 110 && !clash) break;
      }
    // Otherwise turn or carry straight on at the next junction
    else {
      const [dx, dz] = DIRECTIONS[coach.d];
      let choices = [coach.d, coach.d, (coach.d + 1) % 4, (coach.d + 3) % 4].filter((option) => {
        const column = coach.k + DIRECTIONS[option][0],
          row = coach.l + DIRECTIONS[option][1];
        return column > 0 && column < N && row > 0 && row < N;
      });
      if (!choices.length) choices = [(coach.d + 2) % 4];
      const heading = pick(random, choices),
        [stepX, stepZ] = DIRECTIONS[heading],
        junctionX = streetAt(coach.k),
        junctionZ = streetAt(coach.l);
      coach.way.push([junctionX + stepX * 7 + stepZ * 2, junctionZ + stepZ * 7 - stepX * 2]);
      coach.d = heading;
      coach.k += stepX;
      coach.l += stepZ;
      coach.way.push([
        streetAt(coach.k) - stepX * 6.5 + stepZ * 2,
        streetAt(coach.l) - stepZ * 6.5 - stepX * 2,
      ]);
      return;
    }
    const [dx, dz] = DIRECTIONS[coach.d];
    coach.seen = true;
    coach.v = coach.max * 0.7;
    coach.way = [[streetAt(coach.k) - dx * 6.5 + dz * 2, streetAt(coach.l) - dz * 6.5 - dx * 2]];
    coach.stuck = 0;
  }
  /** pl: player position and heading. Returns hoof beats as [x, z, strength]. */
  update(dt, t, pl, cam, talking) {
    const beats = [],
      { all } = this,
      matrix = new THREE.Matrix4();
    let blobCount = 0;
    // Adds one shadow blob; stretch lengthens it along ry
    const blob = (x, y, z, size, stretch = 1, ry = 0) => {
      if (blobCount < 240) {
        matrix
          .makeRotationY(ry)
          .scale(new THREE.Vector3(size, 1, size * stretch))
          .setPosition(x, y + 0.02, z);
        this.blobs.setMatrixAt(blobCount++, matrix);
      }
    };
    // Drive the coaches: steer to the next waypoint and brake for traffic and people
    const vehicles = [...this.coaches, ...this.parked];
    for (const coach of this.coaches) {
      const [waypointX, waypointZ] = coach.way[0],
        dx = waypointX - coach.x,
        dz = waypointZ - coach.z,
        distance = Math.hypot(dx, dz);
      if (distance < 2.4) {
        coach.way.shift();
        if (coach.way.length < 2) this.routeCoach(coach);
      }
      let turn = Math.atan2(dx, dz) - coach.ry;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      coach.steer += (clamp(turn * 1.3, -0.62, 0.62) - coach.steer) * Math.min(1, dt * 5);
      let targetSpeed = coach.max * (Math.abs(turn) > 0.35 ? 0.55 : 1);
      const forwardX = Math.sin(coach.ry),
        forwardZ = Math.cos(coach.ry),
        // Is (x, z) within range ahead of this coach and within halfWidth of its line?
        isAhead = (x, z, halfWidth, range) => {
          const along = (x - coach.x) * forwardX + (z - coach.z) * forwardZ,
            across = Math.abs((x - coach.x) * forwardZ - (z - coach.z) * forwardX);
          return along > 0 && along < range && across < halfWidth;
        };
      if (
        vehicles.some(
          (other) =>
            other !== coach &&
            (isAhead(other.x, other.z, 1.9, 10.5) ||
              isAhead(other.x + Math.sin(other.ry) * 3, other.z + Math.cos(other.ry) * 3, 1.7, 9)),
        ) ||
        isAhead(pl.x, pl.z, 1.7, 8.5)
      )
        targetSpeed = 0;
      if (
        targetSpeed &&
        all.some(
          (person) =>
            person.near < 60 && person.mode === 'walk' && isAhead(person.x, person.z, 1.3, 7.5),
        )
      )
        targetSpeed = 0.8;
      coach.stuck = coach.v < 0.1 ? (coach.stuck || 0) + dt : 0;
      if (coach.stuck > 7) targetSpeed = 1.4;
      coach.v += clamp(targetSpeed - coach.v, -4 * dt, 1.4 * dt);
      const playerDistance = Math.hypot(coach.x - pl.x, coach.z - pl.z);
      if (playerDistance < 16) this.ruts(coach);
      if (playerDistance > 125 || (coach.stuck > 14 && playerDistance > 40))
        this.routeCoach(coach, pl, true);
      if (coach.step(dt, t) && playerDistance < 40)
        beats.push([coach.x, coach.z, clamp(coach.v / 5, 0.3, 1)]);
    }
    // Parked coaches
    for (const coach of this.parked)
      if (!coach.driven) {
        coach.v = 0;
        if (Math.hypot(coach.x - pl.x, coach.z - pl.z) < 90) coach.step(dt, t);
      }
    // Shadows under the player and vehicles
    if (!pl.riding) blob(pl.x, pl.y, pl.z, 1);
    for (const vehicle of vehicles) {
      vehicle.o.visible = Math.hypot(vehicle.x - cam.x, vehicle.z - cam.z) < (this.low ? 115 : 170);
      if (vehicle.o.visible) {
        blob(vehicle.x, 0.0, vehicle.z, 3, 1.5, vehicle.ry);
        blob(
          vehicle.x + Math.sin(vehicle.ry) * 3,
          0.0,
          vehicle.z + Math.cos(vehicle.ry) * 3,
          2.4,
          1.3,
          vehicle.ry,
        );
      }
    }
    // Move and animate each person according to their mode
    for (const person of all) {
      if (person.mode === 'ride' || person.mode === 'driver') continue;
      person.near = Math.hypot(person.x - pl.x, person.z - pl.z);
      let vx = 0,
        vz = 0,
        speed = 0;
      const isTalking = talking === person;
      if (isTalking) {
        person.ryT = Math.atan2(pl.x - person.x, pl.z - person.z);
      } else if (person.mode === 'walk') {
        if (person.near > (pl.riding ? 95 : 78)) {
          this.spawn(person, pl, 42, 76);
          person.near = 60;
        }
        if (person.pause > 0) {
          person.pause -= dt;
          person.ryT = person.face;
        } else {
          const [targetX, targetZ] = this.corner(person, person.to),
            dx = targetX - person.x,
            dz = targetZ - person.z,
            distance = Math.hypot(dx, dz);
          if (distance < 0.5) {
            person.from = person.at;
            person.at = person.to;
            person.to = this.step(person, person.at);
          } else {
            vx = dx / distance;
            vz = dz / distance;
            speed = person.sp;
          }
          if (this.r() < dt * 0.012 && person.role !== 'bob' && person.role !== 'peeler') {
            const column = clamp(Math.round(person.x / P + 2.5), 0, N - 1),
              row = clamp(Math.round(person.z / P + 2.5), 0, N - 1),
              offsetX = person.x - blockAt(column),
              offsetZ = person.z - blockAt(row);
            if (Math.max(Math.abs(offsetX), Math.abs(offsetZ)) < 20) {
              person.pause = 3 + this.r() * 6;
              person.face =
                Math.abs(offsetX) > Math.abs(offsetZ)
                  ? offsetX > 0
                    ? -Math.PI / 2
                    : Math.PI / 2
                  : offsetZ > 0
                    ? Math.PI
                    : 0;
            }
          }
        }
      } else if (person.mode === 'lamps') {
        const job = person.job;
        if (job && person.path.length) {
          const [targetX, targetZ] = person.path[0],
            dx = targetX - person.x,
            dz = targetZ - person.z,
            distance = Math.hypot(dx, dz);
          if (distance < 0.3) person.path.shift();
          else {
            vx = dx / distance;
            vz = dz / distance;
            speed = person.sp;
          }
          person.state = 'pole';
        } else if (job) {
          person.ryT = Math.atan2(job.l.x - person.x, job.l.z - person.z);
          person.state = 'light';
          person.act += dt;
          if (person.act > 1.6 && !job.l.to) {
            this.town.lightLamp(job.l);
            person.lit = person.near < 22;
          }
          if (person.act > 3) this.nextLamp(person);
        }
      } else if (person.mode === 'skate') {
        const pond = this.town.places.pond;
        person.a += (dt * person.sp) / (8 * person.rad + 1);
        const oldX = person.x,
          oldZ = person.z,
          reach = person.rad + 0.1 * Math.sin(t * 0.4 + person.a * 3);
        person.x = pond.x + Math.cos(person.a) * pond.rx * reach;
        person.z = pond.z + Math.sin(person.a) * pond.rz * reach;
        person.ry = Math.atan2(person.x - oldX, person.z - oldZ);
      }
      // Leaping out of a coach's way
      if (person.dodge > 0) {
        person.dodge -= dt;
        vx = person.dx;
        vz = person.dz;
        speed = 3.4;
      }
      if (speed) {
        // steer round other people
        if (person.near < 45)
          for (const other of all)
            if (
              other !== person &&
              other.near < 50 &&
              other.mode !== 'driver' &&
              other.mode !== 'ride'
            ) {
              const dx = person.x - other.x,
                dz = person.z - other.z,
                distanceSquared = dx * dx + dz * dz;
              if (distanceSquared < 1.1 && distanceSquared > 1e-4) {
                const push = (1.1 - distanceSquared) * 0.9,
                  turnSign = dx * vz - dz * vx > 0 ? 1 : -1;
                vx += (dx / Math.sqrt(distanceSquared)) * push * 0.5 + vz * turnSign * push;
                vz += (dz / Math.sqrt(distanceSquared)) * push * 0.5 - vx * turnSign * push;
              }
            }
        if (!pl.riding && person.near < 1.1) {
          const turnSign = (person.x - pl.x) * vz - (person.z - pl.z) * vx > 0 ? 1 : -1;
          vx += vz * turnSign;
          vz -= vx * turnSign;
          if (person.near < 0.6) speed *= 0.3;
        }
        const length = Math.hypot(vx, vz) || 1;
        person.x += (vx / length) * speed * dt;
        person.z += (vz / length) * speed * dt;
        person.ryT = Math.atan2(vx, vz);
        const column = clamp(Math.round(person.x / P + 2.5), 0, N - 1),
          row = clamp(Math.round(person.z / P + 2.5), 0, N - 1),
          offsetX = person.x - blockAt(column),
          offsetZ = person.z - blockAt(row);
        if (
          Math.abs(offsetX) < HALF + 0.4 &&
          Math.abs(offsetZ) < HALF + 0.4 &&
          !(column === 2 && row === 2)
        ) {
          if (Math.abs(offsetX) > Math.abs(offsetZ))
            person.x = blockAt(column) + Math.sign(offsetX) * (HALF + 0.4);
          else person.z = blockAt(row) + Math.sign(offsetZ) * (HALF + 0.4);
        }
        person.y +=
          ((Math.max(Math.abs(offsetX), Math.abs(offsetZ)) < WALK ? 0.14 : 0) - person.y) *
          Math.min(1, dt * 12);
        // People who stay put drift back to their spot
      } else if (person.mode === 'stay' && !isTalking) {
        const dx = person.home[0] - person.x,
          dz = person.home[1] - person.z,
          distance = Math.hypot(dx, dz);
        if (distance > 0.15) {
          person.x += (dx / distance) * dt;
          person.z += (dz / distance) * dt;
          speed = 1;
          person.ryT = Math.atan2(dx, dz);
        } else person.ryT = person.home[2];
      }
      // Turn towards the wanted heading
      if (person.ryT !== undefined) {
        const turn = Math.atan2(Math.sin(person.ryT - person.ry), Math.cos(person.ryT - person.ry));
        person.ry += turn * Math.min(1, dt * 7);
      }
      // Animation, head turning, footprints and shadow
      const cameraDistance = (person.far = Math.hypot(person.x - cam.x, person.z - cam.z));
      person.o.visible = cameraDistance < (this.low ? 82 : 130);
      if (!person.o.visible) continue;
      person.v += (speed - person.v) * Math.min(1, dt * 9);
      let headTurn = 0;
      if (person.near < 4 && !speed && person.state !== 'light' && !isTalking) {
        const bearing = Math.atan2(pl.x - person.x, pl.z - person.z) - person.ry;
        headTurn = Math.atan2(Math.sin(bearing), Math.cos(bearing));
        if (Math.abs(headTurn) > 1.5 || (person.state === 'point' && person.near > 2.2))
          headTurn = 0;
      }
      person.rig.look =
        headTurn ||
        (person.group && person.group.step >= 0 && person.near < 20 ? person.gaze || 0 : 0);
      person.eyes = !!headTurn || isTalking;
      if (cameraDistance < 40 || (person.skip = (person.skip || 0) + 1) % 3 === 0)
        person.rig.pose(
          isTalking && !['beg', 'sing', 'crank', 'pole', 'hold', 'muff'].includes(person.state)
            ? 'talk'
            : person.state === 'carry' && !person.o
              ? 'idle'
              : person.state,
          person.v,
          t,
          cameraDistance < 40 ? dt : dt * 3,
        );
      person.o.position.set(person.x, person.y, person.z);
      person.o.rotation.y = person.ry;
      if (cameraDistance < 16 && person.mode !== 'skate' && !(person.f && !person.rig.D.s.child))
        person.rig.plant(dt, person.v);
      if (cameraDistance < 32) person.rig.blow(dt, person.ry);
      if (speed && cameraDistance < 12) {
        const footfall = Math.floor(person.rig.w * 2);
        if (footfall !== person.foot) {
          person.foot = footfall;
          const footOffset = footfall % 2 ? 0.09 : -0.09;
          this.town.track(
            person.x + Math.cos(person.ry) * footOffset,
            person.z - Math.sin(person.ry) * footOffset,
            person.ry,
            'foot',
          );
        }
      }
      if (cameraDistance < 55)
        blob(
          person.x,
          person.y,
          person.z,
          (person.state === 'beg' ? 1.5 : person.f ? 1.25 : 0.95) * person.rig.s,
        );
    }
    // Riders and drivers follow whoever carries them
    for (const person of all)
      if (person.mode === 'ride') {
        const carrier = person.on,
          carrierScale = carrier.rig.s;
        person.near = carrier.near;
        person.o.visible = carrier.o.visible;
        if (!person.o.visible) continue;
        person.rig.pose('shoulder', 0, t, dt);
        person.x = carrier.x + Math.cos(carrier.ry) * 0.13;
        person.z = carrier.z - Math.sin(carrier.ry) * 0.13;
        person.y = carrier.y + 1.42 * carrierScale - 0.52 * person.rig.s + carrier.rig.y;
        person.ry = carrier.ry;
        person.o.position.set(person.x, person.y, person.z);
        person.o.rotation.y = person.ry;
        person.far = carrier.far;
        person.rig.blow(dt, person.ry);
      } else if (person.mode === 'driver') {
        const coach = person.on;
        person.x = coach.x;
        person.z = coach.z;
        person.near = Math.hypot(coach.x - pl.x, coach.z - pl.z);
        person.o.visible = coach.o.visible;
        if (!person.o.visible) continue;
        person.rig.pose('drive', 0, t, dt);
        this.seat(coach, person.o);
        person.far = Math.hypot(coach.x - cam.x, coach.z - cam.z);
        if (person.far < 32) person.rig.blow(dt, coach.ry);
      }
    // Move shopkeepers to the rooms nearest the player
    if ((this.keepT = (this.keepT || 0) - dt) < 0) {
      this.keepT = 0.7;
      const distanceToPlayer = (spot) => Math.hypot(spot.x - pl.x, spot.z - pl.z),
        nearestRooms = [...this.town.rooms]
          .sort((a, b) => distanceToPlayer(a) - distanceToPlayer(b))
          .slice(0, this.keepers.length),
        spareKeepers = this.keepers.filter((keeper) => !nearestRooms.includes(keeper.shop));
      for (const room of nearestRooms)
        if (!this.keepers.some((keeper) => keeper.shop === room)) {
          const keeper = spareKeepers.pop();
          keeper.shop = room;
          keeper.x = room.x;
          keeper.z = room.z;
          keeper.y = room.y;
          keeper.ry = keeper.ryT = room.ry;
          keeper.home = [room.x, room.z, room.ry];
        }
    }
    // Horses' breath
    for (const vehicle of [...this.parked, ...this.coaches])
      for (const horse of vehicle.horses)
        if ((horse.puffT = (horse.puffT ?? Math.random() * 3) - dt) < 0) {
          horse.puffT = Math.abs(vehicle.v) > 1 ? 1.1 : 2.8 + Math.random();
          if (Math.hypot(vehicle.x - cam.x, vehicle.z - cam.z) < 26)
            this.cloud(
              horse.bones[2].localToWorld(V.set(0, -0.42, 0.4)),
              vehicle.ry + vehicle.team.rotation.y,
              1.9,
            );
        }
    this.dress(dt, cam, talking);
    this.blobs.count = blobCount;
    this.blobs.instanceMatrix.needsUpdate = true;
    return beats;
  }
  /** A cloud of breath from somebody's mouth. */
  puff(rig, ry) {
    const mouth = rig.bones[2].getWorldPosition(V),
      scale = rig.s;
    mouth.x += Math.sin(ry) * 0.15 * scale;
    mouth.y -= 0.035 * scale;
    mouth.z += Math.cos(ry) * 0.15 * scale;
    this.cloud(mouth, ry, 1);
  }
  /** Writes one breath cloud into the next free slot. big scales it. */
  cloud(position, ry, big) {
    const attributes = this.breath.geometry.attributes,
      slot = this.puffs++ % 64;
    attributes.at.setXYZ(slot, position.x, position.y, position.z);
    attributes.dir.setXYZ(slot, Math.sin(ry), -0.15 * big, Math.cos(ry));
    attributes.born.setX(slot, U.time.value);
    attributes.big.setX(slot, big);
    for (const attribute of [attributes.at, attributes.dir, attributes.born, attributes.big])
      attribute.needsUpdate = true;
  }
  /** Picks a level of detail for everyone in sight. Close-up faces are built one a frame, except on the first call. */
  dress(dt, cam, talking) {
    const [faceRange, bodyRange, maxFaces] = this.low ? [4.5, 17, 4] : [8.5, 30, 9],
      visible = this.all
        .filter((person) => person.o.visible)
        .sort((a, b) => (b === talking) - (a === talking) || a.far - b.far);
    let builtCount = 0;
    visible.forEach((person, rank) => {
      const rig = person.rig,
        level =
          rank < maxFaces &&
          (person.far < faceRange * (rig.level === 0 ? 1.12 : 1) || person === talking)
            ? 0
            : person.far < bodyRange * (rig.level === 1 ? 1.08 : 1)
              ? 1
              : 2;
      if (rig.made[level] || builtCount < 1 || !this.ready || rig.level < 0) {
        if (!rig.made[level]) builtCount++;
        rig.show(level);
      }
      if (!rig.level)
        rig.live(
          dt,
          person.eyes ? cam : null,
          person === talking
            ? this.voice || 0
            : person.role === 'carol'
              ? (this.sung || 0) * (0.8 + 0.2 * Math.sin(U.time.value * 2.6 + rank))
              : 0,
          person.mood ?? 0,
        );
    });
    for (const person of visible)
      if (
        person.far < 20 &&
        !person.quiet &&
        (person.puffT = (person.puffT ?? Math.random() * 3) - dt) < 0
      ) {
        person.puffT = person === talking && this.voice > 0.1 ? 0.8 : 2.4 + Math.random() * 1.6;
        this.puff(person.rig, person.ry + (person.rig.look || 0));
      }
    for (const person of this.all)
      if (person.rig.made[0] && person.rig.level && !(person.far < faceRange * 2.5))
        person.rig.drop();
    this.ready = true;
  }
  /** Two lines in the snow behind a coach. */
  ruts(coach) {
    if (Math.hypot(coach.x - (coach.rx ?? 99), coach.z - (coach.rz ?? 99)) < 0.35) return;
    coach.rx = coach.x;
    coach.rz = coach.z;
    for (const side of [-0.8, 0.8])
      this.town.track(
        coach.x + Math.cos(coach.ry) * side - Math.sin(coach.ry) * 1.05,
        coach.z - Math.sin(coach.ry) * side - Math.cos(coach.ry) * 1.05,
        coach.ry,
        'wheel',
      );
  }
  /** Places a driver's figure on the box of a coach. */
  seat(coach, figure) {
    figure.position.set(
      coach.x + Math.sin(coach.ry) * 0.86,
      0.72 + coach.body.position.y,
      coach.z + Math.cos(coach.ry) * 0.86,
    );
    figure.rotation.y = coach.ry;
  }
  /** People leap out of the way of a carriage at (x, z). Returns whoever shouts. */
  scatter(x, z, ry, speed) {
    let shouter = null;
    const fx = Math.sin(ry),
      fz = Math.cos(ry);
    for (const person of this.all) {
      if (
        person.mode === 'ride' ||
        person.mode === 'driver' ||
        person.near > 12 ||
        person.dodge > 0
      )
        continue;
      const along = (person.x - x) * fx + (person.z - z) * fz,
        across = (person.x - x) * fz - (person.z - z) * fx;
      if (along > -2.5 && along < 3.6 + speed * 0.75 && Math.abs(across) < 1.7) {
        const away = across >= 0 ? 1 : -1;
        person.dx = fz * away;
        person.dz = -fx * away;
        person.dodge = 0.55;
        if (!shouter || person.near < shouter.near) shouter = person;
      }
    }
    return shouter;
  }
}
