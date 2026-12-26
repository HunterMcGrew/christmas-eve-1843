// The town: 36 blocks on a grid, with a square, a church, a frozen pond and the river.
import * as THREE from 'three';
import {
  rng,
  pick,
  clamp,
  mix,
  smooth,
  rgb,
  Frame,
  Batch,
  LightMap,
  U,
  lit,
  cards,
  lightAt,
  paint,
  fbm,
  tier,
  windAt,
  loadScans,
  SPAN,
  SHADE_TOP,
  TRACK,
  MOON,
} from './geo.js';
import {
  christmasTree,
  firMaterial,
  loadEvergreen,
  prop,
  propMaterial,
  shinyMaterial,
  sprig,
} from './evergreen.js';
import {
  Fn,
  abs,
  asin,
  atan,
  cameraPosition,
  cameraViewMatrix,
  clamp as clampNode,
  cos,
  cross,
  dot,
  exp,
  float,
  floor,
  fract,
  materialColor,
  max,
  min,
  mix as blend,
  mod,
  normalize,
  parallaxDirection,
  positionLocal,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uniformArray,
  normalWorld,
  normalWorldGeometry,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

export const N = 6,
  P = 48,
  HALF = 17,
  WALK = 20,
  EDGE = 151; // blocks, pitch, building half-width, kerb, end of town
export const blockAt = (i) => (i - (N - 1) / 2) * P,
  streetAt = (k) => (k - N / 2) * P;
export const SPECIAL = { square: [2, 2], church: [4, 1], park: [1, 4] };
const STREETS = [
    'Mincing Lane',
    'Cornhill',
    'Lamb Street',
    'Candlewick Street',
    'Threadneedle Street',
    'Leadenhall Street',
    'Tower Street',
  ],
  LANES = [
    'Houndsditch',
    'Aldgate',
    'Bishopsgate',
    'Cheapside',
    'Fenchurch Street',
    'Pudding Lane',
    'Riverside',
  ];
/** Names the square, churchyard, pond or nearest street at ground position x, z. */
export function placeName(x, z) {
  for (const [key, label] of [
    ['square', 'Holly Square'],
    ['church', 'St. Nicholas Churchyard'],
    ['park', 'Finsbury Pond'],
  ]) {
    const [i, j] = SPECIAL[key];
    if (Math.abs(x - blockAt(i)) < WALK && Math.abs(z - blockAt(j)) < WALK) return label;
  }
  const gridX = Math.round(x / P),
    gridZ = Math.round(z / P);
  return Math.abs(x - gridX * P) < Math.abs(z - gridZ * P)
    ? STREETS[clamp(gridX + 3, 0, 6)]
    : LANES[clamp(gridZ + 3, 0, 6)];
}

const SHOPS = {
  toy: ['PEABODY’S TOYS', 'THE ROCKING HORSE', 'NOAH’S ARK TOYS', 'T. MERRIWEATHER, TOYMAKER'],
  dress: [
    'MADAME DUVAL, GOWNS',
    'MISS PRIMROSE, DRESSMAKER',
    'SILKS & VELVETS',
    'E. LARK & DAUGHTERS',
  ],
  bake: ['CRUMB & SONS, BAKERS', 'HOT PIES & PUDDINGS', 'THE GOLDEN LOAF', 'MRS. BATCH, BAKER'],
  poult: ['J. DRUMMOND, POULTERER', 'GEESE & TURKEYS', 'FEATHER & CO.', 'THE PRIZE BIRD'],
  groc: ['FIGG & RAISIN, GROCERS', 'TEAS, COFFEES & SPICES', 'H. PEPPERCORN', 'ORANGES & LEMONS'],
  book: ['INKWELL & QUILL, BOOKS', 'BOOKS OLD & NEW', 'THE PAPER LANTERN', 'S. FOLIO, BOOKSELLER'],
  clock: ['TICK & THORNE, CLOCKS', 'A. PENDLE, WATCHMAKER', 'THE STRIKING HOUR', 'FINE TIMEPIECES'],
  candle: ['WAXWORTH, CHANDLER', 'CANDLES & LAMP OIL', 'THE BRIGHT WICK', 'TALLOW & SON'],
  sweet: ['SUGARPLUM & CO.', 'BONBONS & COMFITS', 'THE HUMBUG JAR', 'MISS TREACLE’S SWEETS'],
  hat: ['BEAVER & BRIMM, HATTERS', 'HATS & BONNETS', 'THE SILK TOPPER', 'M. FELTON, MILLINER'],
  tavern: ['THE GOOSE & GRIDIRON', 'THE LAMB & FLAG', 'THE THREE BELLS', 'THE SHIP AGROUND'],
  apoth: ['GALEN & MORTAR, CHEMIST', 'DR. PILLING’S REMEDIES', 'THE GREEN BOTTLE', 'APOTHECARY'],
};
const SHOP_TYPES = Object.keys(SHOPS),
  SIGN_TEXTS = [...SHOP_TYPES.flatMap((type) => SHOPS[type]), 'SCROOGE & MARLEY', 'CITY ASSURANCE'];
const WARM = [255, 158, 66],
  AMBER = [255, 178, 96];

/* ---------- Atlases ---------- */
/** Paints every shop sign onto one canvas texture, two across. */
function signAtlas() {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d');
  canvas.width = canvas.height = 2048;
  const cellWidth = 1024,
    cellHeight = 2048 / 25,
    backgrounds = ['#173026', '#4a1216', '#141b30', '#17130f', '#3b2312', '#33213f'];
  SIGN_TEXTS.forEach((sign, i) => {
    const x = (i % 2) * cellWidth,
      y = Math.floor(i / 2) * cellHeight,
      dull = sign.startsWith('SCROOGE');
    context.fillStyle = dull ? '#1b1a19' : backgrounds[(i * 7 + (i >> 2)) % 6];
    context.fillRect(x, y, cellWidth, cellHeight);
    context.strokeStyle = dull ? '#4a4640' : '#c79a45';
    context.lineWidth = 3;
    context.strokeRect(x + 8, y + 8, cellWidth - 16, cellHeight - 16);
    context.font = '600 52px "IM Fell English SC", Georgia, serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const squeeze = Math.min(1, 940 / context.measureText(sign).width);
    context.save();
    context.translate(x + cellWidth / 2, y + cellHeight / 2 + 2);
    context.scale(squeeze, 1);
    context.fillStyle = '#000a';
    context.fillText(sign, 3, 3);
    context.fillStyle = dull ? '#8d877b' : '#f0cf83';
    context.fillText(sign, 0, 0);
    context.restore();
  });
  const atlasTexture = new THREE.CanvasTexture(canvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.anisotropy = 8;
  return atlasTexture;
}
/** Texture rectangle [u0, v0, u1, v1] of sign i in the sign atlas. */
const signUV = (i) => {
  const x = (i % 2) / 2,
    y = Math.floor(i / 2) / 25;
  return [x + 0.002, 1 - y - 0.0385, x + 0.498, 1 - y - 0.0015];
};
/** Window atlas, 4 by 2: curtains, candle, figure, plain, blind, tavern glass, dark, stained glass. Clear glass is left open so the room behind shows, unless solid is set. */
function windowAtlas(solid) {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d'),
    paneWidth = 256,
    paneHeight = 384;
  canvas.width = paneWidth * 4;
  canvas.height = paneHeight * 2;
  // One pane per cell
  for (let pane = 0; pane < 8; pane++) {
    context.save();
    context.translate((pane % 4) * paneWidth, Math.floor(pane / 4) * paneHeight);
    context.beginPath();
    context.rect(0, 0, paneWidth, paneHeight);
    context.clip();
    // Backing light
    const glow = context.createRadialGradient(
      paneWidth / 2,
      paneHeight * 0.6,
      10,
      paneWidth / 2,
      paneHeight * 0.55,
      paneHeight * 0.7,
    );
    glow.addColorStop(0, '#fff0cc');
    glow.addColorStop(0.5, '#e9b273');
    glow.addColorStop(1, '#8a5326');
    context.fillStyle =
      solid && pane === 6 ? '#59617a' : solid || pane === 7 ? glow : 'rgba(233,178,115,.06)';
    context.fillRect(0, 0, paneWidth, paneHeight);
    // Curtains
    if (solid && pane < 3) {
      for (const side of [0, 1]) {
        context.save();
        if (side) {
          context.translate(paneWidth, 0);
          context.scale(-1, 1);
        }
        for (let i = 0; i < 6; i++) {
          context.fillStyle = ['#7c2a22', '#8f3529', '#6a221c'][i % 3];
          context.beginPath();
          context.moveTo(i * 13, 0);
          context.quadraticCurveTo(i * 12 + 14, paneHeight * 0.5, i * 7, paneHeight * 0.72);
          context.lineTo(i * 8, paneHeight);
          context.lineTo(i * 8 + 12, paneHeight);
          context.quadraticCurveTo(i * 12 + 30, paneHeight * 0.5, i * 13 + 16, 0);
          context.fill();
        }
        context.restore();
      }
      context.fillStyle = '#6a221c';
      context.fillRect(0, 0, paneWidth, 34);
    }
    // Candle
    if (solid && pane === 1) {
      context.fillStyle = '#efe6d2';
      context.fillRect(paneWidth / 2 - 8, paneHeight - 90, 16, 70);
      context.fillStyle = '#5b3a1a';
      context.fillRect(paneWidth / 2 - 26, paneHeight - 24, 52, 10);
      const flame = context.createRadialGradient(
        paneWidth / 2,
        paneHeight - 112,
        2,
        paneWidth / 2,
        paneHeight - 112,
        70,
      );
      flame.addColorStop(0, '#fffbe8');
      flame.addColorStop(0.25, '#ffe08acc');
      flame.addColorStop(1, '#ffc04000');
      context.fillStyle = flame;
      context.fillRect(0, 0, paneWidth, paneHeight);
    }
    // Seated figure
    if (solid && pane === 2) {
      context.fillStyle = '#3a2114e0';
      context.beginPath();
      context.ellipse(paneWidth * 0.52, paneHeight * 0.47, 26, 33, 0, 0, 7);
      context.fill();
      context.beginPath();
      context.moveTo(paneWidth * 0.28, paneHeight);
      context.quadraticCurveTo(
        paneWidth * 0.3,
        paneHeight * 0.6,
        paneWidth * 0.52,
        paneHeight * 0.57,
      );
      context.quadraticCurveTo(paneWidth * 0.75, paneHeight * 0.6, paneWidth * 0.78, paneHeight);
      context.fill();
      context.beginPath();
      context.ellipse(paneWidth * 0.52, paneHeight * 0.38, 18, 15, 0, 0, 7);
      context.fill();
    }
    // Half-drawn blind
    if (pane === 4) {
      context.fillStyle = '#d9b98af0';
      context.fillRect(0, 0, paneWidth, paneHeight * 0.48);
      context.fillStyle = '#8a6a40';
      context.fillRect(0, paneHeight * 0.47, paneWidth, 6);
    }
    // Stained glass
    if (pane === 7) {
      const glassColours = ['#c02a2a', '#2a50b8', '#e0a52a', '#2c8a4a', '#7a2f98', '#e8e0c8'];
      for (let y = 0; y < 12; y++)
        for (let x = 0; x < 6; x++) {
          context.fillStyle = glassColours[(x * 5 + y * 3 + (x ^ y)) % 6];
          context.fillRect(
            (x * paneWidth) / 6 + 3,
            (y * paneHeight) / 12 + 3,
            paneWidth / 6 - 6,
            paneHeight / 12 - 6,
          );
        }
      context.strokeStyle = '#15110d';
      context.lineWidth = 5;
      for (let ring = 1; ring < 3; ring++) {
        context.beginPath();
        context.arc(paneWidth / 2, paneHeight * 0.35, ring * 45, 0, 7);
        context.stroke();
      }
    }
    // Glazing bars
    context.fillStyle = pane === 7 ? '#15110d' : '#e8e2d4';
    context.globalAlpha = 1;
    if (pane === 5) {
      context.fillStyle = '#3a2412';
      for (let i = -8; i < 14; i++) {
        context.save();
        context.translate(i * 40, 0);
        context.rotate(0.52);
        context.fillRect(0, -200, 5, 900);
        context.restore();
        context.save();
        context.translate(i * 40, 0);
        context.rotate(-0.52);
        context.fillRect(0, -200, 5, 900);
        context.restore();
      }
    } else if (pane !== 7) {
      context.fillRect(paneWidth / 2 - 4, 0, 8, paneHeight);
      context.fillRect(0, paneHeight / 2 - 7, paneWidth, 14);
      context.fillRect(0, paneHeight / 4 - 3, paneWidth, 6);
      context.fillRect(0, paneHeight * 0.75 - 3, paneWidth, 6);
      context.fillRect(0, 0, 8, paneHeight);
      context.fillRect(paneWidth - 8, 0, 8, paneHeight);
      context.fillRect(0, 0, paneWidth, 8);
      context.fillRect(0, paneHeight - 10, paneWidth, 10);
    }
    // frost and snow in the lower corners
    if (pane !== 7)
      for (let i = 0; i < 220; i++) {
        const x = Math.random() ** 2 * paneWidth * 0.4,
          y = paneHeight - Math.random() ** 2 * 60;
        context.fillStyle = `rgba(235,242,255,${Math.random() * 0.16})`;
        for (const cornerX of [x, paneWidth - x]) {
          context.beginPath();
          context.arc(cornerX, y, 2 + Math.random() * 5, 0, 7);
          context.fill();
        }
      }
    context.restore();
  }
  const atlasTexture = new THREE.CanvasTexture(canvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.anisotropy = 4;
  return atlasTexture;
}
/** The far walls of four rooms: a hearth, a library, a supper table and a parlour with a tree. */
function roomAtlas() {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d'),
    roomSize = 512;
  canvas.width = canvas.height = roomSize * 2;
  // Drawing helpers: rectangle, oval, lamp glow, framed picture and a person seen from behind
  const fillRect = (fill, x, y, w, h) => {
      context.fillStyle = fill;
      context.fillRect(x, y, w, h);
    },
    fillOval = (fill, x, y, radiusX, radiusY = radiusX) => {
      context.fillStyle = fill;
      context.beginPath();
      context.ellipse(x, y, radiusX, radiusY, 0, 0, 7);
      context.fill();
    };
  const glow = (x, y, radius, strength) => {
      const gradient = context.createRadialGradient(x, y, 2, x, y, radius);
      gradient.addColorStop(0, `rgba(255,214,138,${strength})`);
      gradient.addColorStop(1, 'rgba(255,170,70,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, roomSize, roomSize);
    },
    frame = (x, y, w, h, fill) => {
      fillRect('#a8792e', x - 7, y - 7, w + 14, h + 14);
      fillRect(fill, x, y, w, h);
      fillRect('#0004', x, y + h * 0.6, w, h * 0.4);
    };
  const person = (x, y, scale, coat) => {
    fillOval('#241610', x, y, 25 * scale, 31 * scale);
    context.fillStyle = coat;
    context.beginPath();
    context.moveTo(x - 66 * scale, y + 210 * scale);
    context.quadraticCurveTo(x - 60 * scale, y + 42 * scale, x, y + 34 * scale);
    context.quadraticCurveTo(x + 60 * scale, y + 42 * scale, x + 66 * scale, y + 210 * scale);
    context.fill();
  };
  // Each room: wall, stripes, panelling, then its furnishings
  ['#b8794a', '#9a7a4c', '#a86a52', '#7f8a62'].forEach((wall, room) => {
    context.save();
    context.translate((room % 2) * roomSize, (room >> 1) * roomSize);
    context.beginPath();
    context.rect(0, 0, roomSize, roomSize);
    context.clip();
    fillRect(wall, 0, 0, roomSize, roomSize);
    for (let x = 0; x < roomSize; x += 32) fillRect('#00000016', x, 0, 14, roomSize);
    fillRect('#5a3420', 0, 350, roomSize, 162);
    fillRect('#7a4a2c', 0, 342, roomSize, 10);
    for (let x = 20; x < roomSize; x += 96) {
      context.strokeStyle = '#3a2014';
      context.lineWidth = 3;
      context.strokeRect(x, 372, 74, 100);
    }
    // Hearth
    if (room === 0) {
      fillRect('#d8c8a8', 146, 236, 220, 250);
      fillRect('#1a0f0a', 184, 300, 144, 186);
      fillOval('#ff9a2a', 256, 440, 44, 40);
      fillOval('#ffe08a', 256, 452, 24, 26);
      glow(256, 430, 260, 0.75);
      fillRect('#e8dcc0', 130, 222, 252, 18);
      for (let x = 140; x < 376; x += 15)
        fillOval(x % 2 ? '#1f4a26' : '#2b5a2c', x, 224 + Math.sin(x) * 5, 13, 9);
      for (const x of [172, 340]) {
        fillRect('#f4ecd8', x, 180, 7, 36);
        fillOval('#fff2c0', x + 3, 172, 5, 10);
      }
      frame(206, 70, 100, 116, '#3a4a3c');
      fillOval('#e0b890', 256, 112, 16, 20);
      fillRect('#1a1a20', 232, 134, 48, 50);
      person(68, 250, 0.95, '#2a1a16');
    }
    // Library
    if (room === 1) {
      fillRect('#3a2012', 40, 60, 280, 426);
      for (let y = 76; y < 470; y += 66) {
        fillRect('#1c0f08', 52, y, 256, 54);
        for (let x = 56; x < 298;) {
          const bookWidth = 9 + ((x * 7 + y) % 9),
            bookHeight = 36 + ((x * 3 + y) % 14);
          fillRect(
            ['#7a2a22', '#28503c', '#2c3c6c', '#8a6428', '#4a2c20'][(x + y) % 5],
            x,
            y + 54 - bookHeight,
            bookWidth,
            bookHeight,
          );
          x += bookWidth + 1;
        }
      }
      fillRect('#4a2814', 374, 150, 76, 336);
      fillOval('#f0e4c4', 412, 200, 28);
      fillRect('#15100c', 410, 180, 4, 22);
      fillRect('#15100c', 412, 198, 16, 4);
      fillRect('#d8a83c', 409, 250, 6, 110);
      fillOval('#d8a83c', 412, 366, 14);
      glow(340, 170, 230, 0.5);
    }
    // Supper table
    if (room === 2) {
      frame(60, 90, 110, 90, '#4a5a6a');
      frame(340, 80, 90, 120, '#5a3a2a');
      context.strokeStyle = '#c79a45';
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(256, 0);
      context.lineTo(256, 120);
      context.stroke();
      for (const x of [206, 256, 306]) {
        fillRect('#f4ecd8', x - 4, 106, 8, 26);
        fillOval('#fff2c0', x, 98, 6, 12);
      }
      fillRect('#c79a45', 200, 130, 112, 7);
      glow(256, 105, 280, 0.8);
      person(120, 262, 0.8, '#5a2430');
      person(396, 256, 0.86, '#26304a');
      fillRect('#efe6d6', 70, 392, 372, 34);
      fillRect('#d8ccb4', 70, 426, 372, 40);
      fillOval('#a5601f', 256, 380, 44, 22);
      for (const x of [170, 340]) fillOval('#e8e2d4', x, 392, 24, 6);
    }
    // Parlour with a tree
    if (room === 3) {
      for (let y = 0; y < 6; y++) {
        context.fillStyle = y % 2 ? '#1f5230' : '#2a6038';
        context.beginPath();
        context.moveTo(150, 120 + y * 46);
        context.lineTo(150 - 34 - y * 19, 208 + y * 46);
        context.lineTo(150 + 34 + y * 19, 208 + y * 46);
        context.fill();
      }
      for (let bauble = 0; bauble < 30; bauble++) {
        const y = 175 + bauble * 9.5,
          halfSpread = (y - 130) * 0.33;
        fillOval(
          bauble % 3 ? '#ffe9a8' : '#c8202a',
          150 + Math.sin(bauble * 2.4) * halfSpread,
          y,
          bauble % 3 ? 4 : 7,
        );
      }
      fillRect('#5a3a20', 132, 480, 36, 32);
      frame(320, 90, 130, 96, '#6a7a8a');
      person(380, 270, 1, '#6a2430');
      person(300, 356, 0.6, '#2a4a3c');
      glow(170, 270, 290, 0.6);
    }
    context.restore();
  });
  const atlasTexture = new THREE.CanvasTexture(canvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.anisotropy = 4;
  return atlasTexture;
}
/** What stands between the glass and the far wall, 4 by 3: drapes, people, and a candle for the sill. */
function layerAtlas() {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d'),
    cardWidth = 256,
    cardHeight = 384;
  canvas.width = cardWidth * 4;
  canvas.height = cardHeight * 3;
  // Drawing helpers: a filled oval, and drawing clipped to one card cell
  const oval = (fill, x, y, radiusX, radiusY) => {
      context.fillStyle = fill;
      context.beginPath();
      context.ellipse(x, y, radiusX, radiusY, 0, 0, 7);
      context.fill();
    },
    cell = (column, row, draw) => {
      context.save();
      context.translate(column * cardWidth, row * cardHeight);
      context.beginPath();
      context.rect(0, 0, cardWidth, cardHeight);
      context.clip();
      draw();
      context.restore();
    };
  [
    ['#8f3529', '#5a1a16'],
    ['#2f5a44', '#17301f'],
    ['#a8783a', '#5c3c18'],
    ['#6a4468', '#35203a'],
  ].forEach(([fabric, shadow], column) =>
    cell(column, 0, () => {
      // gathered drapes, tied back, under a pelmet
      for (const side of [0, 1]) {
        context.save();
        if (side) {
          context.translate(cardWidth, 0);
          context.scale(-1, 1);
        }
        for (let i = 0; i < 9; i++) {
          const gradient = context.createLinearGradient(i * 11, 0, i * 11 + 15, 0);
          gradient.addColorStop(0, shadow);
          gradient.addColorStop(0.55, fabric);
          gradient.addColorStop(1, shadow);
          context.fillStyle = gradient;
          context.beginPath();
          context.moveTo(i * 11, 0);
          context.bezierCurveTo(
            i * 11 + 4,
            cardHeight * 0.4,
            i * 4,
            cardHeight * 0.5,
            i * 4,
            cardHeight * 0.64,
          );
          context.bezierCurveTo(
            i * 5,
            cardHeight * 0.75,
            i * 7,
            cardHeight * 0.85,
            i * 7,
            cardHeight,
          );
          context.lineTo(i * 7 + 11, cardHeight);
          context.bezierCurveTo(
            i * 7 + 10,
            cardHeight * 0.85,
            i * 4 + 8,
            cardHeight * 0.75,
            i * 4 + 7,
            cardHeight * 0.64,
          );
          context.bezierCurveTo(
            i * 4 + 9,
            cardHeight * 0.5,
            i * 11 + 18,
            cardHeight * 0.4,
            i * 11 + 16,
            0,
          );
          context.fill();
        }
        context.fillStyle = '#d8a83c';
        context.fillRect(0, cardHeight * 0.63, 44, 9);
        context.restore();
      }
      for (let x = 0; x < cardWidth; x += 32) {
        const gradient = context.createLinearGradient(x, 0, x + 32, 0);
        gradient.addColorStop(0, shadow);
        gradient.addColorStop(0.5, fabric);
        gradient.addColorStop(1, shadow);
        context.fillStyle = gradient;
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x + 32, 0);
        context.lineTo(x + 32, 36);
        context.quadraticCurveTo(x + 16, 56, x, 36);
        context.fill();
      }
    }),
  );
  // A person from the head down; q sets size, skirt widens the hem
  const body = (x, y, scale, coat, hair, skirt) => {
    const gradient = context.createLinearGradient(x - 70 * scale, 0, x + 70 * scale, 0);
    gradient.addColorStop(0, '#120a08');
    gradient.addColorStop(0.6, coat);
    gradient.addColorStop(1, '#e0a060');
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(x - (skirt ? 92 : 58) * scale, cardHeight);
    context.bezierCurveTo(
      x - 50 * scale,
      y + 170 * scale,
      x - 72 * scale,
      y + 60 * scale,
      x - 14 * scale,
      y + 40 * scale,
    );
    context.lineTo(x + 14 * scale, y + 40 * scale);
    context.bezierCurveTo(
      x + 72 * scale,
      y + 60 * scale,
      x + 50 * scale,
      y + 170 * scale,
      x + (skirt ? 92 : 58) * scale,
      cardHeight,
    );
    context.fill();
    context.fillStyle = '#a8704c';
    context.fillRect(x - 11 * scale, y + 20 * scale, 22 * scale, 26 * scale);
    const skin = context.createLinearGradient(x - 26 * scale, 0, x + 26 * scale, 0);
    skin.addColorStop(0, '#6a4028');
    skin.addColorStop(1, '#f0c498');
    oval(skin, x, y, 24 * scale, 31 * scale);
    oval(hair, x - 4 * scale, y - 13 * scale, 27 * scale, 22 * scale);
    if (skirt) oval(hair, x - 20 * scale, y - 6 * scale, 13 * scale, 13 * scale);
  };
  // Row 1: people
  cell(0, 1, () => body(120, 130, 1, '#2c3450', '#2a1a10'));
  cell(1, 1, () => body(134, 140, 0.95, '#7a2a3a', '#3a2212', true));
  cell(2, 1, () => {
    body(104, 134, 0.95, '#3a5a44', '#5a3a1c', true);
    body(186, 236, 0.62, '#8a5a2a', '#7a4a20');
  });
  cell(3, 1, () => {
    body(92, 226, 0.66, '#8a3040', '#a06a2c', true);
    body(172, 246, 0.6, '#34507a', '#3a2212');
  });
  // Row 2: the sill candle
  cell(0, 2, () => {
    context.fillStyle = '#c79a45';
    context.fillRect(100, cardHeight - 16, 56, 9);
    context.fillRect(118, cardHeight - 26, 20, 12);
    const wax = context.createLinearGradient(118, 0, 138, 0);
    wax.addColorStop(0, '#c8b48c');
    wax.addColorStop(1, '#fff4d8');
    context.fillStyle = wax;
    context.fillRect(119, cardHeight - 104, 18, 80);
    const halo = context.createRadialGradient(128, cardHeight - 122, 2, 128, cardHeight - 122, 74);
    halo.addColorStop(0, '#fffbe8');
    halo.addColorStop(0.2, '#ffe08acc');
    halo.addColorStop(1, '#ffc04000');
    context.fillStyle = halo;
    context.fillRect(0, cardHeight - 220, cardWidth, 200);
  });
  const atlasTexture = new THREE.CanvasTexture(canvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.anisotropy = 4;
  return atlasTexture;
}
/** What the window glass mirrors: the lamps and people nearest you, fed from main.js. xyz is where they stand; w is a lamp's brightness, or a person's size (negative in skirts). */
export const mirror = {
  lamps: uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4())),
  folk: uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4())),
  coats: uniformArray(Array.from({ length: 6 }, () => new THREE.Vector3())),
};
/** The street as seen in a pane: each line of sight bounces off the glass and finds the sky, the houses across the way, the snow, the lamps and, in shop windows, people. */
const reflection = (figureCount) =>
  Fn(() => {
    const worldPoint = positionWorld,
      view = worldPoint.sub(cameraPosition),
      distance = view.length(),
      warp = U.noise.sample(worldPoint.xz.add(worldPoint.y).mul(0.21)).rg.sub(0.5).mul(0.012),
      normal = normalize(normalWorldGeometry.add(vec3(warp.x, warp.y, warp.x))),
      sight = view.div(distance),
      bounced = sight.sub(normal.mul(dot(sight, normal).mul(2))).toVar();
    const travel = float(14)
        .div(max(dot(bounced, normalWorldGeometry), 0.02))
        .min(120),
      hit = worldPoint.add(bounced.mul(travel)).toVar(),
      along = select(abs(normalWorldGeometry.x).greaterThan(0.5), hit.z, hit.x),
      plot = floor(along.div(7.3)),
      roofHeight = fract(sin(plot.mul(12.99)).mul(4375.5))
        .mul(4)
        .add(7.5),
      up = bounced.y.max(0);
    const sky = blend(vec3(0.034, 0.043, 0.085), vec3(0.01, 0.016, 0.048), smoothstep(0, 0.4, up));
    const windowCell = vec2(along.div(2.4), hit.y.sub(0.4).div(3)),
      inCell = fract(windowCell),
      windowLit = step(0.45, fract(sin(dot(floor(windowCell), vec2(12.98, 78.2))).mul(4375.5))),
      pane = smoothstep(0.27, 0.3, inCell.x)
        .mul(smoothstep(0.73, 0.7, inCell.x))
        .mul(smoothstep(0.25, 0.28, inCell.y))
        .mul(smoothstep(0.8, 0.77, inCell.y));
    const glow = lightAt(hit.xz).mul(U.gain),
      brick = vec3(0.035, 0.024, 0.026).add(
        vec3(0.1, 0.055, 0.04)
          .mul(glow)
          .mul(exp(hit.y.max(0).mul(-0.3))),
      ),
      house = blend(brick, blend(vec3(0.05, 0.06, 0.1), vec3(0.95, 0.55, 0.22), windowLit), pane),
      ground = worldPoint.xz.add(bounced.xz.mul(worldPoint.y.div(bounced.y.negate().max(0.001)))),
      snow = lightAt(ground)
        .mul(U.gain)
        .mul(0.45)
        .add(vec3(0.035, 0.045, 0.09));
    const colour = select(
      hit.y.lessThan(0),
      snow,
      blend(house, sky, smoothstep(roofHeight, roofHeight.add(0.15), hit.y)),
    ).toVar();
    // Lamps
    for (let i = 0; i < 6; i++) {
      const lamp = mirror.lamps.element(i),
        toLamp = lamp.xyz.sub(worldPoint),
        ahead = dot(toLamp, bounced),
        miss = cross(toLamp, bounced).length();
      colour.addAssign(
        vec3(1, 0.6, 0.26)
          .mul(
            exp(miss.mul(miss).mul(-26))
              .mul(6)
              .add(exp(miss.mul(-2.4)).mul(0.6)),
          )
          .mul(lamp.w)
          .mul(step(0, ahead)),
      );
    }
    // People
    if (figureCount)
      for (let i = 0; i < figureCount; i++) {
        // simple figures, but where the real ones are, in their own colours
        const figure = mirror.folk.element(i),
          toFigure = figure.xz.sub(worldPoint.xz),
          flatRay = bounced.xz,
          flatLengthSq = dot(flatRay, flatRay).max(1e-4),
          reach = dot(toFigure, flatRay).div(flatLengthSq),
          size = abs(figure.w).max(0.01),
          figureY = worldPoint.y.add(bounced.y.mul(reach)).sub(figure.y).div(size),
          sideways = abs(toFigure.x.mul(flatRay.y).sub(toFigure.y.mul(flatRay.x)))
            .div(flatLengthSq.sqrt())
            .div(size),
          skirt = step(figure.w, 0);
        const halfWidth = select(
            figureY.lessThan(1.46),
            blend(
              blend(float(0.17), 0.24, smoothstep(0.2, 1.1, figureY)).mul(
                smoothstep(1.5, 1.38, figureY).mul(0.5).add(0.5),
              ),
              blend(float(0.42), 0.19, smoothstep(0, 1.05, figureY)),
              skirt,
            ),
            select(figureY.lessThan(1.75), 0.1, blend(float(0.105), 0.13, skirt)),
          ),
          coverage = smoothstep(halfWidth.add(0.025), halfWidth, sideways)
            .mul(step(0.02, figureY))
            .mul(
              smoothstep(blend(float(1.98), 1.84, skirt), blend(float(1.95), 1.78, skirt), figureY),
            )
            .mul(step(0, reach))
            .mul(step(0.02, size));
        const coat = mirror.coats.element(i),
          partColour = select(
            figureY.lessThan(1.5),
            coat,
            select(
              figureY.lessThan(1.72),
              vec3(0.5, 0.3, 0.21),
              blend(vec3(0.02), coat.mul(0.7), skirt),
            ),
          ),
          light = lightAt(figure.xz)
            .mul(U.gain)
            .mul(0.55)
            .add(vec3(0.09, 0.1, 0.17));
        colour.assign(blend(colour, partColour.mul(light), coverage));
      }
    // How strongly the glass reflects, then frost on shop windows
    const facing = abs(dot(sight, normalWorldGeometry)),
      strength = pow(float(1).sub(facing), 2.2)
        .mul(0.8)
        .add(figureCount ? 0.3 : 0.2),
      reflected = colour.min(3).mul(strength);
    if (!figureCount) return reflected.mul(exp(distance.mul(-0.022)));
    const glassPoint = vec2(
        select(abs(normalWorldGeometry.x).greaterThan(0.5), worldPoint.z, worldPoint.x),
        worldPoint.y,
      ),
      frost = smoothstep(
        0.5,
        0.02,
        worldPoint.y.sub(0.82).add(U.noise.sample(glassPoint.mul(0.33)).r.sub(0.35).mul(0.9)),
      ).mul(U.noise.sample(glassPoint.mul(2.6)).r.mul(0.9).add(0.25));
    return reflected
      .mul(frost.mul(-0.7).add(1))
      .add(vec3(0.1, 0.13, 0.19).add(lightAt(worldPoint.xz).mul(U.gain).mul(0.16)).mul(frost))
      .mul(exp(distance.mul(-0.022))); // frost creeps up from the sill
  })();
/** Lamplight sliding over varnish: for coaches and harness. */
export const varnish = (amount) =>
  Fn(() => {
    const sight = normalize(positionWorld.sub(cameraPosition)),
      normal = normalWorld,
      bounced = sight.sub(normal.mul(dot(sight, normal).mul(2))),
      sum = vec3(0).toVar();
    for (let i = 0; i < 6; i++) {
      const lamp = mirror.lamps.element(i),
        toLamp = lamp.xyz.sub(positionWorld),
        miss = cross(toLamp, bounced).length();
      sum.addAssign(
        vec3(1, 0.6, 0.26)
          .mul(exp(miss.mul(-1.5)))
          .mul(lamp.w)
          .mul(step(0, dot(toLamp, bounced))),
      );
    }
    const grazing = pow(float(1).sub(abs(dot(sight, normal))), 3);
    return sum
      .mul(grazing.mul(1.2).add(0.35))
      .add(vec3(0.1, 0.11, 0.2).mul(grazing).mul(bounced.y.max(0)))
      .mul(amount);
  })();
/** Icicles along an edge. They have their own random numbers, so the town stays laid out as it was. */
function icicles(batch, x0, x1, y, z, scale) {
  const random = rng(Math.round((x0 * 31 + y * 17 + z * 7 + x1) * 1000));
  for (
    let x = x0 + random() * 0.2;
    x < x1;
    x += (0.05 + random() ** 2 * 0.5) * scale * (tier.low ? 2 : 1)
  ) {
    const drop = (0.05 + random() ** 2 * 0.22) * scale;
    batch.cyl(x, y - drop, z, 0.002, 0.011 * scale, drop, '#c3d6ea', 4, false);
  }
}
/** Looks through the glass: finds where the line of sight meets the walls of a box behind the window. */
function roomNode(atlas, rooms, layers) {
  // Line of sight into the room
  const paneUV = uv().mul(vec2(4, 2)),
    inPane = fract(paneUV),
    front = texture(atlas),
    view = parallaxDirection.negate(),
    ray = vec3(view.x.div(1.05), view.y.div(1.7), view.z.negate().max(0.05)).toVar(),
    roomIndex = floor(fract(paint.g.mul(37.7)).mul(4)); // each window has its own brightness, which also picks its room
  // Where it leaves the box, and what colour is there
  const exitDistance = (start, slope, low, high) =>
      select(slope.greaterThan(0), float(high).sub(start), start.sub(low)).div(
        max(abs(slope), 1e-3),
      ),
    sideHit = exitDistance(inPane.x, ray.x, -0.75, 1.75),
    floorHit = exitDistance(inPane.y, ray.y, -0.4, 1.75),
    backHit = float(2.3).div(ray.z),
    hitDistance = min(backHit, min(sideHit, floorHit)).toVar(),
    hitPoint = vec3(inPane, 0).add(ray.mul(hitDistance)).toVar();
  const backUV = vec2(hitPoint.x.add(0.75).div(2.5), hitPoint.y.add(0.4).div(2.15)).clamp(
      0.004,
      0.996,
    ),
    roomCell = vec2(mod(roomIndex, 2), floor(roomIndex.div(2)).oneMinus()),
    backWall = texture(rooms, backUV.add(roomCell).div(2)).level(1).rgb,
    depthShade = hitPoint.z.div(2.3);
  const sideWalls = vec3(0.4, 0.22, 0.1).mul(depthShade.mul(0.5).add(0.5)),
    floorCeiling = select(
      ray.y.greaterThan(0),
      vec3(0.5, 0.33, 0.17).mul(
        smoothstep(0.1, 0.16, fract(hitPoint.x.mul(2.5)))
          .mul(0.35)
          .add(0.65),
      ),
      vec3(0.22, 0.1, 0.045),
    ).mul(
      smoothstep(0.1, 1.5, vec2(hitPoint.x.sub(0.5), hitPoint.z.sub(1.3)).length())
        .oneMinus()
        .mul(0.8)
        .add(0.3),
    ),
    room = select(
      hitDistance.lessThan(backHit),
      select(sideHit.lessThan(floorHit), sideWalls, floorCeiling),
      backWall,
    );
  // Nearer things slide past the room as you walk: each is a flat card, but every card hangs at its own depth.
  const card = (depth, column, row, widthScale, dx = 0) => {
    const cardUV = inPane
        .add(ray.xy.mul(float(depth).div(ray.z)))
        .add(vec2(dx, 0))
        .sub(0.5)
        .div(vec2(widthScale, 1))
        .add(0.5),
      inside = step(0, cardUV.x)
        .mul(step(cardUV.x, 1))
        .mul(step(0, cardUV.y))
        .mul(step(cardUV.y, 1)),
      texel = texture(
        layers,
        vec2(
          cardUV.x.clamp(0.01, 0.99).add(column).div(4),
          cardUV.y
            .clamp(0.01, 0.99)
            .add(2 - row)
            .div(3),
        ),
      );
    return vec4(texel.rgb, texel.a.mul(inside));
  };
  const paneColumn = floor(paneUV.x),
    topRow = step(1, paneUV.y),
    inColumn = (column) => step(abs(paneColumn.sub(column)), 0.5).mul(topRow),
    darkPane = step(abs(paneColumn.sub(2)), 0.5).mul(topRow.oneMinus());
  const figure = card(
      0.95,
      roomIndex,
      1,
      1,
      sin(U.time.mul(0.5).add(roomIndex.mul(2)).add(paint.g.mul(50))).mul(0.05),
    ),
    flame = card(0.16, 0, 2, 1),
    drape = card(0.1, roomIndex, 0, 1.16);
  let colour = room.mul(room.add(0.35)).mul(1.5);
  colour = blend(colour, figure.rgb.mul(0.9), figure.a.mul(inColumn(2)));
  colour = blend(colour, flame.rgb.mul(1.25), flame.a.mul(inColumn(1)));
  colour = blend(colour, drape.rgb.mul(0.95), drape.a.mul(step(paneColumn, 2.5)).mul(topRow));
  // Every window is lit and dressed its own way: some bright, some down to one candle; bare glass, lace, or a roller blind pulled part or all the way down.
  const randomFrom = (salt) => fract(paint.g.mul(salt)),
    homeWindow = topRow.mul(inColumn(1).oneMinus()),
    kind = randomFrom(91.3),
    brightness = randomFrom(53.7),
    closeUp = smoothstep(16, 5, cameraPosition.sub(positionWorld).length()),
    lampDistance = vec2(
      inPane.x.sub(randomFrom(17.9).mul(0.5).add(0.25)),
      inPane.y.sub(0.55),
    ).length();
  colour = colour.mul(
    blend(
      float(1),
      select(brightness.lessThan(0.34), 0.15, select(brightness.lessThan(0.68), 0.45, 1)),
      topRow,
    ),
  );
  const blindEdge = select(
      randomFrom(23.1).lessThan(0.4),
      0.02,
      randomFrom(29.3).mul(0.5).add(0.3),
    ),
    blind = step(kind, 0.27).mul(
      smoothstep(
        blindEdge.sub(0.004),
        blindEdge.add(0.004),
        inPane.y.add(abs(sin(inPane.x.mul(44))).mul(-0.012)),
      ),
    ),
    blindColour = vec3(0.62, 0.38, 0.17)
      .mul(smoothstep(1, 0.05, lampDistance).mul(0.95).add(0.2))
      .mul(smoothstep(0.0, 0.03, inPane.y.sub(blindEdge).sub(0.035).abs()).mul(0.35).add(0.65));
  colour = blend(
    colour,
    blindColour.mul(
      select(brightness.lessThan(0.34), 0.2, select(brightness.lessThan(0.68), 0.5, 0.9)),
    ),
    blind.mul(homeWindow),
  );
  const fullCurtain = step(randomFrom(41.7), 0.5),
    hem = abs(sin(inPane.x.mul(50))).mul(0.018),
    curtain = select(
      fullCurtain.greaterThan(0.5),
      smoothstep(0.02, 0.06, inPane.y.add(hem)).mul(
        smoothstep(0.1, 0.15, abs(inPane.x.sub(0.5)).add(inPane.y.oneMinus().mul(0.16))),
      ),
      smoothstep(0.62, 0.61, inPane.y),
    ),
    netUV = inPane.mul(vec2(13, 20)),
    roseCell = fract(netUV.add(vec2(floor(netUV.y).mul(0.5), 0))).sub(0.5),
    holes = smoothstep(
      0.16,
      0.3,
      abs(roseCell.length().sub(0.3)).add(sin(atan(roseCell.y, roseCell.x).mul(5)).mul(0.05)),
    ),
    thread = blend(0.55, holes.oneMinus().mul(0.75).add(0.2), closeUp),
    fold = sin(inPane.x.mul(46).add(sin(inPane.y.mul(5)).mul(0.8)))
      .mul(0.16)
      .add(0.84);
  colour = blend(
    colour,
    colour.mul(0.35).add(
      vec3(0.66, 0.47, 0.27)
        .mul(smoothstep(1.1, 0.1, lampDistance).mul(0.8).add(0.2))
        .mul(fold)
        .mul(select(brightness.lessThan(0.34), 0.17, select(brightness.lessThan(0.68), 0.45, 0.9))),
    ),
    curtain.mul(thread).mul(step(0.27, kind)).mul(step(kind, 0.58)).mul(homeWindow),
  );
  // Sash bars, night reflection and frost
  const sashBars = texture(
    atlas,
    floor(paneUV)
      .add(inPane.add(ray.xy.mul(float(0.05).div(ray.z))).clamp(0.004, 0.996))
      .div(vec2(4, 2)),
  );
  colour = blend(colour, sashBars.rgb.mul(0.38), sashBars.a.mul(smoothstep(0.6, 0.9, sashBars.a))); // the sash bars have thickness
  const skyGlint = cameraPosition
      .sub(positionWorld)
      .normalize()
      .y.negate()
      .mul(0.9)
      .add(0.45)
      .clamp(0.12, 1),
    mirrorNoise = U.noise.sample(
      positionWorld.xz.add(positionWorld.y).mul(0.09).add(view.xy.mul(0.3)),
    ).r; // cold panes mirror the night
  colour = colour.mul(darkPane.mul(-0.88).add(1)).add(
    vec3(0.022, 0.032, 0.056)
      .mul(skyGlint.mul(mirrorNoise.mul(0.7).add(0.5)))
      .mul(darkPane),
  );
  const rime = smoothstep(
    0.2,
    0.03,
    min(min(inPane.x, inPane.x.oneMinus()), inPane.y).add(
      U.noise
        .sample(vec2(positionWorld.x.add(positionWorld.z), positionWorld.y).mul(0.6))
        .r.mul(0.24),
    ),
  );
  colour = blend(colour, colour.mul(0.55).add(vec3(0.13, 0.17, 0.24)), rime.mul(0.7)); // frost in the corners
  return blend(colour, front.rgb.mul(blend(float(1), 0.3, darkPane)), front.a);
}
/** Texture rectangle [u0, v0, u1, v1] of pane k in the window atlas. */
const winUV = (pane) => {
  const x = (pane % 4) / 4,
    y = 1 - Math.floor(pane / 4) / 2;
  return [x + 0.001, y - 0.499, x + 0.249, y - 0.001];
};

/* ---------- Goods in the shop windows. Each fills a box w wide, .85 deep, about 2 high ---------- */
/** Adds a doll standing at x, y, z to the batch; c is the dress colour, s the size. */
const doll = (batch, x, y, z, colour, scale = 1, hair = '#5a3214') => {
  batch.lathe(
    x,
    z,
    [
      [0.11 * scale, y],
      [0.1 * scale, y + 0.05 * scale],
      [0.045 * scale, y + 0.19 * scale],
      [0.055 * scale, y + 0.27 * scale],
      [0.02 * scale, y + 0.3 * scale],
    ],
    colour,
    10,
    { wave: (a, v) => 0.08 * Math.sin(a * 7) * (1 - v) },
  );
  batch.sph(x, y + 0.36 * scale, z, 0.052 * scale, 0.06 * scale, 0.052 * scale, '#f0c8a8', 8, 6);
  batch.sph(
    x,
    y + 0.375 * scale,
    z - 0.012 * scale,
    0.06 * scale,
    0.06 * scale,
    0.055 * scale,
    hair,
    8,
    6,
  );
  batch.sph(
    x - 0.07 * scale,
    y + 0.22 * scale,
    z + 0.02,
    0.02 * scale,
    0.05 * scale,
    0.02 * scale,
    colour,
    5,
    4,
  );
  batch.sph(
    x + 0.07 * scale,
    y + 0.22 * scale,
    z + 0.02,
    0.02 * scale,
    0.05 * scale,
    0.02 * scale,
    colour,
    5,
    4,
  );
};
const GOWN_COLOURS = ['#a5121f', '#1c5c49', '#263f8c', '#7a2c74', '#c08a2e', '#b5476a'];
/** Adds a wooden shelf board w wide at height y, depth d. */
function shelf(batch, width, y, z = -0.72, depth = 0.28) {
  batch.box(0, y, z, width - 0.06, 0.035, depth, '#6b4524', '');
}
// Window display for each shop type. Batch parts are added with: w width of the bay, r random generator.
const GOODS = {
  // Toys
  toy(batch, width, random) {
    batch.at(
      -width * 0.22,
      0,
      -0.36,
      () => {
        // rocking horse
        for (const side of [-1, 1]) {
          batch.loft(
            [
              [side * 0.13, 0.07, -0.42, 0.018],
              [side * 0.13, 0.015, -0.15, 0.018],
              [side * 0.13, 0.015, 0.15, 0.018],
              [side * 0.13, 0.07, 0.42, 0.018],
            ],
            '#a8241c',
            6,
          );
          for (const z of [-0.2, 0.2])
            batch.bar([side * 0.12, 0.02, z * 1.25], [side * 0.07, 0.33, z], 0.024, '#e8ddc8');
        }
        batch.loft(
          [
            [0, 0.37, -0.3, 0.02],
            [0, 0.38, -0.24, 0.1],
            [0, 0.37, 0, 0.1],
            [0, 0.39, 0.2, 0.11],
            [0, 0.42, 0.3, 0.03],
          ],
          '#efe6d6',
          10,
        );
        batch.loft(
          [
            [0, 0.4, 0.2, 0.08],
            [0, 0.56, 0.3, 0.055],
            [0, 0.64, 0.34, 0.05],
          ],
          '#efe6d6',
          8,
        );
        batch.loft(
          [
            [0, 0.67, 0.3, 0.03],
            [0, 0.64, 0.38, 0.045],
            [0, 0.57, 0.5, 0.03],
            [0, 0.56, 0.52, 0.01],
          ],
          '#efe6d6',
          8,
        );
        for (let k = 0; k < 5; k++)
          batch.sph(0, 0.5 + k * 0.05, 0.19 + k * 0.025, 0.02, 0.04, 0.035, '#3a2a1c', 5, 4);
        batch.loft(
          [
            [0, 0.42, -0.3, 0.02],
            [0, 0.4, -0.4, 0.035],
            [0, 0.2, -0.44, 0.01],
          ],
          '#3a2a1c',
          6,
        );
        batch.box(0, 0.465, -0.02, 0.2, 0.03, 0.2, '#a8241c', '');
      },
      0.9,
      0,
      0,
      1.15,
    );
    doll(batch, width * 0.02, 0.0, -0.2, '#2f62b8', 1.15);
    doll(batch, width * 0.14, 0, -0.32, '#c23a52', 1, '#d8a13c');
    doll(batch, width * 0.27, 0, -0.18, '#e8dcc0', 0.9, '#7a2a14');
    // Drum and ball
    batch.cyl(width * 0.37, 0, -0.3, 0.13, 0.13, 0.17, '#b3202a', 14);
    batch.cyl(width * 0.37, 0.17, -0.3, 0.135, 0.135, 0.025, '#e8d9b0', 14);
    batch.cyl(width * 0.37, 0, -0.3, 0.137, 0.137, 0.025, '#e8d9b0', 14);
    batch.sph(width * 0.42, 0.09, -0.1, 0.09, 0.09, 0.09, '#d8a02a', 10, 8);
    // Shelves of soldiers and dolls
    shelf(batch, width, 0.95);
    shelf(batch, width, 1.5);
    for (let x = -width / 2 + 0.15; x < width / 2 - 0.1; x += 0.13) {
      batch.cyl(x, 0.985, -0.66, 0.03, 0.024, 0.1, '#c01c22', 6);
      batch.cyl(x, 1.085, -0.66, 0.024, 0.02, 0.04, '#f0c8a8', 6);
      batch.cyl(x, 1.125, -0.66, 0.026, 0.026, 0.06, '#16161c', 6);
      batch.bar([x + 0.04, 0.985, -0.64], [x + 0.04, 1.2, -0.64], 0.005, '#d8b050', 4);
    }
    for (let x = -width / 2 + 0.25, k = 0; x < width / 2 - 0.2; x += 0.36, k++)
      k % 3
        ? doll(
            batch,
            x,
            1.535,
            -0.7,
            pick(random, GOWN_COLOURS),
            0.8,
            pick(random, ['#5a3214', '#d8a13c', '#241610']),
          )
        : (batch.box(x, 1.535, -0.7, 0.24, 0.1, 0.1, '#a86a30', ''),
          batch.box(x, 1.635, -0.7, 0.15, 0.08, 0.08, '#c84a30', ''));
  },
  // Gowns on stands, with drapes at the sides
  dress(batch, width, random) {
    const gownCount = width > 3 ? 3 : 2;
    for (let k = 0; k < gownCount; k++) {
      const x = (((k - (gownCount - 1) / 2) * width) / gownCount) * 0.92,
        colour = GOWN_COLOURS[(Math.floor(random() * 6) + k) % 6],
        z = -0.42;
      batch.cyl(x, 0, z, 0.14, 0.12, 0.03, '#3a2212', 10);
      batch.lathe(
        x,
        z,
        [
          [0.4, 0.06],
          [0.39, 0.1],
          [0.35, 0.32],
          [0.28, 0.55],
          [0.18, 0.78],
          [0.095, 0.93],
        ],
        (u, v) =>
          v < 0.13 ? rgb('#f2e6cc') : rgb(colour, 0.8 + 0.35 * Math.sin(u * 6.283 * 9) ** 2),
        40,
        { sz: 0.85, wave: (a, v) => 0.055 * Math.sin(a * 9) * (1 - v) },
      );
      batch.loft(
        [
          [x, 0.92, z, 0.1, 0.08],
          [x, 1.06, z, 0.12, 0.1],
          [x, 1.2, z, 0.15, 0.1],
          [x, 1.27, z, 0.12, 0.08],
          [x, 1.33, z, 0.045, 0.045],
          [x, 1.42, z, 0.04, 0.04],
          [x, 1.43, z, 0, 0],
        ],
        (u, v) => (v > 0.72 ? '#e8d8c4' : colour),
        16,
      );
      for (const side of [-1, 1])
        batch.loft(
          [
            [x + side * 0.14, 1.22, z, 0.05],
            [x + side * 0.2, 1.12, z + 0.02, 0.075],
            [x + side * 0.21, 0.98, z + 0.06, 0.04],
            [x + side * 0.15, 0.88, z + 0.14, 0.03],
          ],
          colour,
          8,
        );
      batch.sph(x, 0.94, z + 0.1, 0.05, 0.035, 0.03, '#f0d890', 6, 4);
      batch.lathe(
        x,
        z,
        [
          [0.17, 1.2],
          [0.18, 1.23],
          [0.12, 1.28],
        ],
        '#f6efe0',
        20,
        { sz: 0.7, wave: (a) => 0.06 * Math.sin(a * 12) },
      );
    }
    for (const side of [-1, 1])
      for (let k = 0; k < 4; k++)
        batch.loft(
          [
            [side * (width / 2 - 0.1 - k * 0.05), 0, -0.78 + k * 0.02, 0.05],
            [side * (width / 2 - 0.12 - k * 0.04), 1.1, -0.78, 0.06],
            [side * (width / 2 - 0.06 - k * 0.1), 2.1, -0.78, 0.07],
          ],
          '#6e1a2e',
          6,
        );
  },
  // Loaves, pies and puddings
  bake(batch, width, random) {
    for (const [y, z] of [
      [0, -0.3],
      [0.55, -0.62],
      [1.05, -0.72],
      [1.5, -0.72],
    ]) {
      if (y) shelf(batch, width, y - 0.035, z);
      for (let x = -width / 2 + 0.2; x < width / 2 - 0.15; x += 0.27) {
        const k = random();
        if (k < 0.4)
          batch.sph(
            x,
            y + 0.06,
            z,
            0.12,
            0.08,
            0.08,
            pick(random, ['#b8752e', '#a5601f', '#cf9145']),
            8,
            6,
          );
        else if (k < 0.7) {
          batch.cyl(x, y, z, 0.09, 0.11, 0.07, '#c08a48', 10);
          batch.sph(x, y + 0.07, z, 0.1, 0.03, 0.1, '#d9a35a', 10, 5);
        } else {
          batch.sph(x, y + 0.1, z, 0.11, 0.1, 0.11, '#2e170c', 10, 8);
          batch.sph(x, y + 0.16, z, 0.085, 0.05, 0.085, '#f4ead6', 10, 6);
          batch.sph(x, y + 0.215, z, 0.02, 0.02, 0.02, '#c01a1a', 5, 4);
          batch.sph(x + 0.03, y + 0.21, z, 0.035, 0.012, 0.02, '#1f5a2a', 5, 3);
        }
      }
    }
  },
  // Hanging birds and the prize turkey
  poult(batch, width, random) {
    batch.bar([-width / 2, 1.9, -0.4], [width / 2, 1.9, -0.4], 0.02, '#777');
    for (let x = -width / 2 + 0.2, k = 0; x < width / 2 - 0.1; x += 0.32, k++) {
      const colour = k % 3 === 1 ? '#7a4a2a' : '#eee4d2',
        y = 1.12 + random() * 0.1;
      batch.bar([x, 1.9, -0.4], [x, y + 0.5, -0.4], 0.008, '#caa');
      batch.loft(
        [
          [x, y - 0.3, -0.34, 0.015],
          [x, y - 0.16, -0.36, 0.025],
          [x, y, -0.4, 0.11, 0.1],
          [x, y + 0.2, -0.4, 0.13, 0.12],
          [x, y + 0.4, -0.4, 0.05],
          [x, y + 0.5, -0.4, 0.015],
        ],
        colour,
        10,
      );
      batch.sph(x, y - 0.33, -0.33, 0.035, 0.04, 0.05, colour, 6, 5);
      batch.loft(
        [
          [x, y - 0.34, -0.29, 0.018],
          [x, y - 0.37, -0.22, 0.008],
        ],
        '#e08a2a',
        5,
      );
      for (const side of [-1, 1])
        batch.sph(x + side * 0.11, y + 0.16, -0.4, 0.03, 0.16, 0.08, colour, 6, 5);
    }
    batch.sph(0, 0.22, -0.35, 0.3, 0.22, 0.24, '#e6c3a4', 14, 10);
    for (const side of [-1, 1])
      batch.loft(
        [
          [side * 0.2, 0.2, -0.2, 0.09],
          [side * 0.28, 0.24, -0.06, 0.05],
          [side * 0.3, 0.25, 0, 0.025],
        ],
        '#e6c3a4',
        8,
      );
    batch.box(0, 0, -0.35, 0.8, 0.03, 0.55, '#b9b9c0', ''); // the prize turkey
    batch.swag([-width / 2 + 0.1, 0.1, -0.12], [width / 2 - 0.1, 0.1, -0.12], 0, random, 0.05);
  },
  // Fruit pyramids and canisters
  groc(batch, width, random) {
    for (const [cx, colour] of [
      [-width * 0.28, '#e07a14'],
      [width * 0.05, '#d8b11e'],
      [width * 0.33, '#a8241c'],
    ])
      for (let layer = 0; layer < 4; layer++)
        for (let i = 0; i < 4 - layer; i++)
          for (let j = 0; j < 4 - layer; j++)
            batch.sph(
              cx + (i - (3 - layer) / 2) * 0.1,
              0.05 + layer * 0.08,
              -0.32 + (j - (3 - layer) / 2) * 0.1,
              0.052,
              0.05,
              0.052,
              colour,
              7,
              5,
            );
    for (const y of [0.9, 1.4]) {
      shelf(batch, width, y);
      for (let x = -width / 2 + 0.15; x < width / 2 - 0.1; x += 0.19) {
        batch.cyl(
          x,
          y + 0.035,
          -0.7,
          0.07,
          0.07,
          0.2,
          pick(random, ['#2c4a3a', '#7a2a1c', '#26304e', '#b08a3a', '#1c1a18']),
          9,
        );
        batch.cyl(x, y + 0.235, -0.7, 0.05, 0.045, 0.035, '#d8b050', 8);
      }
    }
  },
  // Shelved books and displayed covers
  book(batch, width, random) {
    for (const y of [0.55, 0.98, 1.41]) {
      shelf(batch, width, y - 0.035, -0.68);
      for (let x = -width / 2 + 0.08; x < width / 2 - 0.08;) {
        const thickness = 0.03 + random() * 0.035,
          bookHeight = 0.22 + random() * 0.12;
        batch.box(
          x + thickness / 2,
          y,
          -0.68,
          thickness,
          bookHeight,
          0.2,
          pick(random, ['#5a1a1a', '#1d3a2a', '#22305a', '#6b4a20', '#2a2320', '#7a5a2a']),
          'bk',
        );
        if (random() < 0.6)
          batch.box(
            x + thickness / 2,
            y + bookHeight * 0.7,
            -0.578,
            thickness * 0.8,
            0.02,
            0.004,
            '#d8b050',
            'bk',
          );
        x += thickness + 0.004;
      }
    }
    for (let k = 0; k < 4; k++) {
      const x = ((k - 1.5) * width) / 4.6;
      batch.at(
        x,
        0.02,
        -0.25,
        () => {
          batch.box(
            0,
            0,
            0,
            0.24,
            0.32,
            0.04,
            k === 1 ? '#8c1f24' : pick(random, ['#1d3a2a', '#22305a', '#6b4a20']),
            '',
          );
          batch.box(0, 0.19, 0.021, 0.16, 0.05, 0.004, '#e0b850', 'bk');
          batch.box(0, 0.08, 0.021, 0.1, 0.02, 0.004, '#e0b850', 'bk');
        },
        0,
        -0.25,
      );
    }
  },
  // Wall clocks and mantel clocks
  clock(batch, width, random) {
    for (let k = 0; k < 9; k++) {
      const x = -width / 2 + 0.3 + ((k % 5) * (width - 0.6)) / 4,
        y = k < 5 ? 1.45 : 0.95,
        radius = 0.13 + random() * 0.05;
      batch.at(x, y, -0.75, () => {
        batch.grid(
          16,
          3,
          (u, v) => {
            const angle = u * 6.283,
              ringRadius = [radius * 1.2, radius * 1.15, radius, 0][Math.round(v * 3)];
            return [
              Math.sin(angle) * ringRadius,
              Math.cos(angle) * ringRadius * -1,
              [0, 0.06, 0.05, 0.05][Math.round(v * 3)],
            ];
          },
          (u, v) => (v > 0.6 ? '#f6eeda' : '#b8862e'),
        );
        batch.box(0, 0, 0.056, 0.012, radius * 0.8, 0.006, '#111', 'k');
        batch.at(
          0,
          0,
          0,
          () => batch.box(0, 0, 0.056, 0.014, radius * 0.55, 0.006, '#111', 'k'),
          0,
          0,
          -1.9,
        );
      });
    }
    for (const x of [-width * 0.3, width * 0.02, width * 0.32]) {
      batch.box(x, 0, -0.35, 0.3, 0.42, 0.16, '#5a2e14', '');
      batch.box(x, 0.42, -0.35, 0.36, 0.04, 0.2, '#7a4420', '', 0.04);
      batch.at(x, 0.27, -0.262, () => {
        batch.grid(
          14,
          1,
          (u, v) => {
            const angle = u * 6.283,
              ringRadius = v ? 0 : 0.1;
            return [Math.sin(angle) * ringRadius, -Math.cos(angle) * ringRadius, 0];
          },
          '#f6eeda',
        );
        batch.box(0, 0, 0.006, 0.01, 0.08, 0.004, '#111', 'k');
      });
      batch.sph(x, 0.1, -0.26, 0.04, 0.04, 0.015, '#d8a83c', 8, 6);
    }
  },
  // Candles in holders
  candle(batch, width, random) {
    for (const [y, z] of [
      [0, -0.3],
      [0.5, -0.6],
      [1, -0.72],
      [1.45, -0.72],
    ]) {
      if (y) shelf(batch, width, y - 0.035, z);
      for (let x = -width / 2 + 0.15; x < width / 2 - 0.1; x += 0.15) {
        const waxHeight = 0.1 + random() * 0.2;
        batch.cyl(x, y, z, 0.05, 0.055, 0.02, '#c79a45', 8);
        batch.cyl(x, y + 0.02, z, 0.02, 0.02, waxHeight, '#f3ead2', 6);
        if (random() < 0.45)
          batch.sph(x, y + waxHeight + 0.05, z, 0.013, 0.034, 0.013, [5, 2.6, 0.8], 5, 4);
      }
    }
  },
  // Jars and candy canes
  sweet(batch, width, random) {
    for (const [y, z] of [
      [0, -0.28],
      [0.45, -0.55],
      [0.95, -0.72],
      [1.4, -0.72],
    ]) {
      if (y) shelf(batch, width, y - 0.035, z);
      for (let x = -width / 2 + 0.16; x < width / 2 - 0.1; x += 0.22) {
        const colour = pick(random, [
          '#c8203a',
          '#e8a01e',
          '#3c9a58',
          '#d8608a',
          '#f0e0c0',
          '#6a3aa0',
        ]);
        batch.cyl(x, y, z, 0.075, 0.075, 0.17, rgb(colour, 1.1), 10);
        batch.cyl(x, y + 0.17, z, 0.075, 0.05, 0.05, '#cfe0e8', 10);
        batch.sph(x, y + 0.25, z, 0.03, 0.03, 0.03, '#cfe0e8', 7, 5);
      }
    }
    for (let k = 0; k < 6; k++) {
      const x = -width * 0.4 + k * width * 0.16;
      batch.bar([x, 1.8, -0.2], [x, 1.98, -0.2], 0.012, '#e8e0d0', 5);
      batch.loft(
        [
          [x, 1.98, -0.2, 0.012],
          [x + 0.025, 2.02, -0.2, 0.012],
          [x + 0.055, 1.99, -0.2, 0.012],
        ],
        '#c8202a',
        5,
      );
    }
  },
  // Top hats and bonnets on stands
  hat(batch, width, random) {
    for (const [y, z] of [
      [0.1, -0.3],
      [0.8, -0.65],
      [1.4, -0.7],
    ]) {
      if (y > 0.5) shelf(batch, width, y - 0.035, z);
      for (let x = -width / 2 + 0.3, k = 0; x < width / 2 - 0.2; x += 0.42, k++) {
        batch.cyl(x, y - (y < 0.5 ? 0.1 : 0), z, 0.06, 0.02, 0.12, '#3a2212', 8);
        const crownY = y + 0.1;
        if ((k + (y > 1)) % 2)
          batch.lathe(
            x,
            z,
            [
              [0.2, crownY],
              [0.2, crownY + 0.015],
              [0.125, crownY + 0.02],
              [0.115, crownY + 0.12],
              [0.13, crownY + 0.24],
              [0.12, crownY + 0.25],
              [0, crownY + 0.25],
            ],
            (u, v) => (v > 0.3 && v < 0.5 ? '#5a1a22' : '#16151a'),
            16,
            { sx: 0.9 },
          );
        else {
          const colour = pick(random, GOWN_COLOURS);
          batch.lathe(
            x,
            z,
            [
              [0.17, crownY],
              [0.19, crownY + 0.03],
              [0.13, crownY + 0.06],
              [0.12, crownY + 0.16],
              [0.06, crownY + 0.2],
              [0, crownY + 0.2],
            ],
            colour,
            14,
          );
          batch.sph(x + 0.1, crownY + 0.1, z + 0.07, 0.05, 0.05, 0.04, '#f0d8c0', 7, 5);
        }
      }
    }
  },
  // Barrel, bottles and tankards
  tavern(batch, width, random) {
    batch.cyl(-width * 0.3, 0, -0.4, 0.22, 0.22, 0.55, '#6b4524', 12);
    batch.cyl(-width * 0.3, 0.12, -0.4, 0.235, 0.235, 0.04, '#444', 12, false);
    batch.cyl(-width * 0.3, 0.4, -0.4, 0.235, 0.235, 0.04, '#444', 12, false);
    shelf(batch, width, 0.95);
    shelf(batch, width, 1.45);
    for (const y of [0.95, 1.45])
      for (let x = -width / 2 + 0.12; x < width / 2 - 0.1; x += 0.13) {
        const colour = pick(random, ['#23402a', '#4a2412', '#7a4a16', '#30303a']);
        batch.cyl(x, y + 0.035, -0.7, 0.04, 0.04, 0.18, colour, 7, false);
        batch.cyl(x, y + 0.215, -0.7, 0.04, 0.014, 0.1, colour, 7);
      }
    for (let k = 0; k < 4; k++) {
      batch.cyl(width * (0.02 + k * 0.1), 0, -0.3, 0.055, 0.05, 0.14, '#a8a49a', 9);
      batch.sph(width * (0.02 + k * 0.1), 0.14, -0.3, 0.05, 0.03, 0.05, '#f6f0e0', 7, 4);
    }
  },
  // Coloured carboys and bottles
  apoth(batch, width, random) {
    [
      ['#b81420', -0.3],
      ['#1a4fc0', 0],
      ['#1f9a4a', 0.3],
    ].forEach(([colour, x]) => {
      x *= width;
      batch.lathe(
        x,
        -0.35,
        [
          [0.07, 0],
          [0.05, 0.06],
          [0.17, 0.2],
          [0.2, 0.34],
          [0.14, 0.5],
          [0.045, 0.58],
          [0.05, 0.74],
          [0, 0.76],
        ],
        rgb(colour, 1.9),
        16,
      );
      batch.lathe(
        x,
        -0.35,
        [
          [0.05, 0.76],
          [0.07, 0.84],
          [0.02, 0.98],
          [0, 1],
        ],
        '#cfe0e8',
        10,
      );
    });
    for (const y of [1.1, 1.52]) {
      shelf(batch, width, y);
      for (let x = -width / 2 + 0.13; x < width / 2 - 0.1; x += 0.15) {
        batch.cyl(
          x,
          y + 0.035,
          -0.7,
          0.055,
          0.055,
          0.15,
          pick(random, ['#e8e2d0', '#2a3a6a', '#5a3216']),
          8,
        );
        batch.cyl(x, y + 0.185, -0.7, 0.03, 0.03, 0.03, '#caa24a', 6);
      }
    }
  },
};

/** Lights a batch from its own lamps, so everything indoors has a bright side and a shaded side. */
export function lampLit(batch, lamps, dim = 0.3, strength = 1.5) {
  // Batch arrays: p vertex positions, n normals, c colours
  for (let i = 0; i < batch.p.length; i += 3) {
    if (Math.max(batch.c[i], batch.c[i + 1], batch.c[i + 2]) > 1.6) continue;
    let brightness = dim;
    for (const [x, y, z] of lamps) {
      const toX = x - batch.p[i],
        toY = y - batch.p[i + 1],
        toZ = z - batch.p[i + 2],
        distance = Math.hypot(toX, toY, toZ) || 1;
      brightness +=
        (Math.max(
          0,
          ((batch.n[i] * toX + batch.n[i + 1] * toY + batch.n[i + 2] * toZ) / distance) * 0.8 + 0.2,
        ) *
          strength) /
        (1 + distance * distance * 0.55);
    }
    for (let channel = 0; channel < 3; channel++) batch.c[i + channel] *= brightness;
  }
}
const ROOM_DEPTH = 3.7,
  WALLPAPER = {
    toy: '#6a7a9a',
    dress: '#9a6a78',
    bake: '#b08a5a',
    poult: '#8a9a8a',
    groc: '#7a8a5a',
    book: '#5a6a4a',
    clock: '#7a5a48',
    candle: '#a08a60',
    sweet: '#b07a88',
    hat: '#6a708a',
    tavern: '#7a4a2a',
    apoth: '#6a9080',
  };
/** The shop itself, behind the window display: w wide, from z = -.95 back to -ROOM. */
function shopRoom(batch, width, type, random) {
  const halfWidth = width / 2,
    frontZ = -0.05,
    backZ = -ROOM_DEPTH,
    ceiling = 2.94,
    wood = '#5a3620',
    paper = rgb(WALLPAPER[type]),
    lamps =
      width > 5
        ? [
            [-width * 0.25, 2.2, -2.1],
            [width * 0.25, 2.2, -2.1],
          ]
        : [[0, 2.2, -2.1]],
    // b.grid wrapper: point maps u, v to a position; nu, nv are the divisions
    surface = (point, colour, nu, nv) => batch.grid(nu, nv, point, colour, { open: true });
  const wallColour = (u, v) =>
    v < 0.36
      ? rgb(wood, v > 0.33 ? 1.7 : 1)
      : paper.map((c) => c * (Math.floor(u * 40) % 2 ? 0.8 : 0.95)); // panelling below, striped paper above
  // Floor, ceiling, walls and beams
  surface(
    (u, v) => [-halfWidth + u * width, 0.03, frontZ + v * (backZ - frontZ)],
    (u) => rgb('#7a5230', 0.75 + (0.35 * ((Math.floor((u * width) / 0.22) * 7) % 5)) / 5),
    Math.round(width / 0.22),
    8,
  );
  surface(
    (u, v) => [-halfWidth + u * width, ceiling, backZ + v * (frontZ - backZ)],
    '#8a7a62',
    10,
    6,
  );
  surface((u, v) => [-halfWidth + u * width, v * ceiling, backZ], wallColour, 40, 16);
  surface((u, v) => [-halfWidth, v * ceiling, frontZ + u * (backZ - frontZ)], wallColour, 24, 16);
  surface((u, v) => [halfWidth, v * ceiling, backZ + u * (frontZ - backZ)], wallColour, 24, 16);
  for (const z of [-1.5, -2.9]) batch.box(0, ceiling - 0.17, z, width, 0.17, 0.16, '#4a2c18', '');
  batch.box(0, 0, backZ + 0.02, width, 0.14, 0.04, '#3a2012', 'b');
  // Hanging lamps
  for (const [x, y, z] of lamps) {
    batch.bar([x, y + 0.2, z], [x, ceiling, z], 0.012, '#c79a45', 5);
    batch.lathe(
      x,
      z,
      [
        [0.2, y + 0.02],
        [0.07, y + 0.16],
        [0.03, y + 0.2],
      ],
      '#3c6a50',
      14,
    );
    batch.sph(x, y, z, 0.065, 0.085, 0.065, [5, 3.3, 1.5], 9, 7);
  }
  // shelves along the back, stocked by trade
  const shelfWidth = width - 0.5,
    shelfZ = backZ + 0.17,
    bayCount = Math.max(2, Math.round(shelfWidth / 1.1));
  for (let k = 0; k <= bayCount; k++)
    batch.box(
      -shelfWidth / 2 + (shelfWidth * k) / bayCount,
      0.1,
      shelfZ,
      0.05,
      2.42,
      0.3,
      wood,
      'b',
    );
  for (const y of [0.55, 1.02, 1.49, 1.96, 2.5])
    batch.box(0, y, shelfZ, shelfWidth, 0.04, 0.32, wood, '');
  for (const y of [0.59, 1.06, 1.53, 2.0])
    for (let k = 0; k < bayCount; k++) {
      const bayStart = -shelfWidth / 2 + (shelfWidth * k) / bayCount + 0.1,
        bayEnd = -shelfWidth / 2 + (shelfWidth * (k + 1)) / bayCount - 0.06;
      for (let x = bayStart; x < bayEnd;) {
        let itemWidth = 0.16;
        const colour = pick(random, GOWN_COLOURS),
          z = shelfZ + 0.03;
        if (type === 'book') {
          itemWidth = 0.045 + random() * 0.03;
          batch.box(
            x + itemWidth / 2,
            y,
            z,
            itemWidth,
            0.24 + random() * 0.13,
            0.2,
            pick(random, ['#7a2a22', '#2a5a40', '#30467a', '#8a6428', '#4a3020']),
            'bk',
          );
          itemWidth += 0.003;
        } else if (type === 'apoth' || type === 'tavern') {
          itemWidth = 0.13;
          const bottleColour = pick(
            random,
            type === 'apoth'
              ? ['#e8e2d0', '#3a5a9a', '#8a4a20', '#3a8a5a']
              : ['#2f6a3c', '#7a3a18', '#a8702a'],
          );
          batch.cyl(x + 0.05, y, z, 0.045, 0.045, 0.19, bottleColour, 8);
          batch.cyl(x + 0.05, y + 0.19, z, 0.025, 0.018, 0.08, bottleColour, 6);
        } else if (type === 'dress') {
          itemWidth = 0.15;
          batch.at(
            x + 0.07,
            y + 0.07,
            z,
            () => batch.cyl(0, -0.13, 0, 0.065, 0.065, 0.27, colour, 9),
            0,
            Math.PI / 2,
            0,
          );
          batch.at(
            x + 0.07,
            y + 0.2,
            z,
            () => batch.cyl(0, -0.13, 0, 0.06, 0.06, 0.27, pick(random, GOWN_COLOURS), 9),
            0,
            Math.PI / 2,
            0,
          );
        } else if (type === 'hat') {
          itemWidth = 0.3;
          batch.cyl(
            x + 0.13,
            y,
            z,
            0.13,
            0.13,
            0.2,
            pick(random, ['#c8b48c', '#8a5a6a', '#5a708a']),
            14,
          );
          batch.cyl(x + 0.13, y + 0.2, z, 0.14, 0.14, 0.04, '#e8dcc0', 14);
        } else if (type === 'bake') {
          itemWidth = 0.24;
          batch.sph(
            x + 0.1,
            y + 0.06,
            z,
            0.11,
            0.075,
            0.1,
            pick(random, ['#b8752e', '#c98a42', '#a5601f']),
            9,
            6,
          );
        } else if (type === 'toy') {
          itemWidth = 0.24;
          random() < 0.5
            ? doll(batch, x + 0.1, y, z, colour, 0.85)
            : batch.box(
                x + 0.1,
                y,
                z,
                0.18,
                0.16 + random() * 0.12,
                0.16,
                pick(random, ['#c23a2a', '#d8a13c', '#2f62b8', '#3c8a50']),
                'b',
                0.02,
              );
        } else if (type === 'clock') {
          itemWidth = 0.34;
          batch.box(x + 0.14, y, z, 0.2, 0.27, 0.12, '#7a4420', 'b', 0.02);
          batch.at(
            x + 0.14,
            y + 0.16,
            z + 0.065,
            () => batch.cyl(0, 0, 0, 0.07, 0.07, 0.01, '#f6eeda', 12),
            0,
            Math.PI / 2,
            0,
          );
        } else if (type === 'candle') {
          itemWidth = 0.1;
          const waxHeight = 0.14 + random() * 0.18;
          batch.cyl(x + 0.04, y, z, 0.025, 0.022, waxHeight, '#f3ead2', 7);
        } else if (type === 'poult') {
          itemWidth = 0.34;
          batch.box(x + 0.15, y, z, 0.27, 0.2, 0.24, '#a8834e', 'b');
          batch.sph(x + 0.15, y + 0.2, z, 0.11, 0.07, 0.1, '#f0e6d2', 8, 5);
        } else {
          itemWidth = 0.17;
          batch.cyl(
            x + 0.07,
            y,
            z,
            0.065,
            0.065,
            0.17 + random() * 0.08,
            pick(
              random,
              type === 'sweet'
                ? ['#d8304a', '#f0a82e', '#48aa68', '#e070a0', '#f4e6c8']
                : ['#2c6a4a', '#a8382a', '#38508a', '#c89a42'],
            ),
            9,
          );
          batch.cyl(x + 0.07, y + 0.24, z, 0.045, 0.04, 0.03, '#d8b050', 8);
        }
        x += itemWidth;
      }
    }
  // the counter, with brass scales, a till and a parcel being wrapped
  const counterWidth = Math.min(width * 0.62, 3.6),
    counterZ = -2.35,
    counterX = -halfWidth + counterWidth / 2 + 0.1;
  batch.box(counterX, 0.03, counterZ, counterWidth, 0.95, 0.5, '#6b4022', 'b');
  batch.box(counterX, 0.98, counterZ, counterWidth + 0.1, 0.05, 0.6, '#a06a38', '');
  for (let k = 0; k < 4; k++)
    batch.box(
      counterX + ((k - 1.5) * counterWidth) / 4,
      0.2,
      counterZ + 0.255,
      counterWidth / 4 - 0.12,
      0.6,
      0.03,
      '#8a5630',
      'kb',
      0.02,
    );
  batch.at(counterX - counterWidth * 0.3, 1.03, counterZ, () => {
    batch.cyl(0, 0, 0, 0.09, 0.07, 0.03, '#d8b050', 12);
    batch.cyl(0, 0.03, 0, 0.013, 0.013, 0.3, '#d8b050', 6);
    batch.bar([-0.17, 0.31, 0], [0.17, 0.31, 0], 0.01, '#d8b050', 5);
    for (const side of [-1, 1]) {
      batch.bar([side * 0.17, 0.31, 0], [side * 0.17, 0.14, 0], 0.004, '#d8b050', 4);
      batch.lathe(
        side * 0.17,
        0,
        [
          [0, 0.11],
          [0.07, 0.13],
          [0.085, 0.15],
        ],
        '#e8c468',
        12,
      );
    }
  });
  batch.box(
    counterX + counterWidth * 0.3,
    1.03,
    counterZ - 0.05,
    0.3,
    0.2,
    0.26,
    '#3a2212',
    '',
    0.03,
  );
  batch.box(counterX + counterWidth * 0.3, 1.23, counterZ - 0.1, 0.2, 0.09, 0.05, '#d8b050', '');
  batch.box(counterX + counterWidth * 0.02, 1.03, counterZ + 0.08, 0.26, 0.13, 0.18, '#b8925a', '');
  batch.box(
    counterX + counterWidth * 0.02,
    1.03,
    counterZ + 0.08,
    0.27,
    0.135,
    0.02,
    '#a8242c',
    '',
  );
  // odds and ends on the customers' side
  const cornerX = halfWidth - 0.5;
  batch.cyl(cornerX, 0.03, -2.9, 0.24, 0.24, 0.6, '#7a5028', 12);
  for (const y of [0.14, 0.5]) batch.cyl(cornerX, y, -2.9, 0.25, 0.25, 0.04, '#3a3a3e', 12, false);
  batch.box(cornerX - 0.1, 0.03, -1.7, 0.5, 0.36, 0.4, '#9a7444', 'b');
  batch.box(cornerX - 0.05, 0.39, -1.72, 0.36, 0.26, 0.3, '#86602f', 'b');
  batch.sph(cornerX - 0.05, 0.7, -1.72, 0.13, 0.08, 0.12, '#e8dcc0', 9, 6);
  for (const side of [-1, 1])
    batch.at(
      side * (halfWidth - 0.02),
      1.75,
      -2.0,
      () => {
        batch.box(0, -0.28, 0, 0.72, 0.56, 0.03, '#c79a45', 'k');
        batch.box(
          0,
          -0.23,
          0.012,
          0.62,
          0.46,
          0.03,
          pick(random, ['#4a5a4a', '#5a4a3a', '#3a4a5e']),
          'k',
        );
        batch.sph(0, 0.02, 0.03, 0.1, 0.13, 0.02, '#d8b090', 9, 6);
      },
      (-side * Math.PI) / 2,
    );
  batch.swag([-halfWidth + 0.1, 2.72, backZ + 0.3], [0, 2.72, backZ + 0.3], 0.16, random);
  batch.swag([0, 2.72, backZ + 0.3], [halfWidth - 0.1, 2.72, backZ + 0.3], 0.16, random);
  lampLit(batch, lamps);
}
/* ---------- One building. Its front is z = 0 and faces +z ---------- */
const BRICK_COLOURS = ['#9c5a42', '#8a4a38', '#a56b4c', '#7c4a3e', '#b08463', '#8f6a55'],
  WOOD_COLOURS = ['#1d3b2e', '#4d1519', '#1a2340', '#1f1a17', '#4a2c17', '#3a2547'];
const TRIM_COLOUR = '#cfc4ae';
/** Adds a window with frame and sill, and returns whether it is lit. z is the wall face; litChance is the chance of light, cell forces an atlas pane, cold forces it dark. */
function windowAt(
  batches,
  random,
  x,
  y,
  w,
  h,
  z,
  { litK: litChance = 0.55, cell, arch, cold } = {},
) {
  let isLit = random() < litChance,
    pane = cell ?? (isLit ? pick(random, [0, 0, 1, 2, 3, 4]) : 6),
    glassColour = isLit
      ? pick(random, [
          [1, 0.74, 0.42],
          [1, 0.68, 0.34],
          [1, 0.8, 0.52],
        ])
      : [0.1, 0.12, 0.2],
    glow = isLit ? 0.55 + random() * 0.75 : 1;
  if (cold) {
    isLit = false;
    pane = 6;
    glassColour = [0.1, 0.12, 0.2];
    glow = 1;
  }
  batches.win.quad(
    [x - w / 2, y, z + 0.015],
    [x + w / 2, y, z + 0.015],
    [x + w / 2, y + h, z + 0.015],
    [x - w / 2, y + h, z + 0.015],
    glassColour.map((c) => c * glow),
    winUV(pane),
  );
  const paintwork = batches.paint;
  paintwork.box(x - w / 2 - 0.05, y, z + 0.05, 0.1, h, 0.1, TRIM_COLOUR, 'bkt');
  paintwork.box(x + w / 2 + 0.05, y, z + 0.05, 0.1, h, 0.1, TRIM_COLOUR, 'bkt');
  paintwork.box(x, y - 0.1, z + 0.1, w + 0.3, 0.1, 0.2, TRIM_COLOUR, 'k');
  paintwork.box(x, y + h, z + 0.07, w + 0.3, 0.16, 0.14, TRIM_COLOUR, 'k');
  if (arch) paintwork.box(x, y + h + 0.02, z + 0.1, 0.18, 0.24, 0.18, TRIM_COLOUR, 'k', 0.02);
  return isLit;
}
/** Adds a front door with step, surround and fanlight at x, z. */
function door(batches, random, x, z, colour, { lit: isLit = true, wreath = true } = {}) {
  const paintwork = batches.paint;
  paintwork.box(x, 0, z + 0.3, 1.5, 0.14, 0.6, '#9a958c');
  batches.wood.box(x, 0.14, z + 0.02, 1.02, 2.15, 0.08, colour, 'kb');
  for (const [dx, y, h] of [
    [-0.23, 0.3, 0.75],
    [0.23, 0.3, 0.75],
    [-0.23, 1.2, 0.9],
    [0.23, 1.2, 0.9],
  ])
    batches.wood.box(x + dx, y, z + 0.06, 0.34, h, 0.04, rgb(colour, 1.35), 'kb', 0.02);
  paintwork.sph(x + 0.4, 1.15, z + 0.1, 0.035, 0.035, 0.035, '#d8a83c', 6, 5);
  paintwork.box(x - 0.6, 0, z + 0.08, 0.18, 2.75, 0.2, TRIM_COLOUR, 'kb');
  paintwork.box(x + 0.6, 0, z + 0.08, 0.18, 2.75, 0.2, TRIM_COLOUR, 'kb');
  paintwork.box(x, 2.75, z + 0.16, 1.65, 0.16, 0.42, TRIM_COLOUR, 'k');
  batches.win.quad(
    [x - 0.5, 2.3, z + 0.03],
    [x + 0.5, 2.3, z + 0.03],
    [x + 0.5, 2.74, z + 0.03],
    [x - 0.5, 2.74, z + 0.03],
    isLit ? [0.7, 0.5, 0.28] : [0.1, 0.12, 0.2],
    [0.76, 0.52, 0.99, 0.6],
  );
  if (wreath) paintwork.wreath(x, 1.72, z + 0.1, 0.24, random);
}
/** Builds a shop front width wide: pilasters, sign, recessed door, glazed bays with stock, and sometimes decoration. onBay is called for each bay with (middle x, width, type). */
function shopfront(batches, random, width, type, sign, onBay) {
  // batches holds one batch per material: wood, goods, sign, glass and so on. In box() the letter string names the faces left off.
  const woodBatch = batches.wood,
    goodsBatch = batches.goods,
    frameColour =
      type === 'tavern' ? '#3a1a12' : WOOD_COLOURS[Math.floor(random() * WOOD_COLOURS.length)],
    trimColour = rgb(frameColour, 1.7),
    FRONT_HEIGHT = 2.95;
  // Pilasters and the painted board over the shop
  for (const side of [-1, 1]) {
    woodBatch.box(side * (width / 2 - 0.17), 0, 0.02, 0.34, FRONT_HEIGHT, 0.28, frameColour, 'kb');
    woodBatch.box(
      side * (width / 2 - 0.17),
      0.5,
      0.17,
      0.2,
      FRONT_HEIGHT - 1,
      0.03,
      trimColour,
      'k',
    );
    woodBatch.box(
      side * (width / 2 - 0.17),
      FRONT_HEIGHT - 0.2,
      0.06,
      0.42,
      0.2,
      0.36,
      trimColour,
      'k',
    );
  }
  woodBatch.box(0, FRONT_HEIGHT, 0.02, width, 0.58, 0.3, frameColour, 'k');
  woodBatch.box(0, FRONT_HEIGHT + 0.58, 0.14, width + 0.1, 0.12, 0.56, trimColour, 'k');
  woodBatch.box(0, FRONT_HEIGHT + 0.7, 0.1, width, 0.06, 0.4, frameColour, 'k');
  const signWidth = Math.min(width - 0.7, 5.9),
    signHeight = signWidth / 12.6;
  batches.sign.quad(
    [-signWidth / 2, FRONT_HEIGHT + 0.29 - signHeight / 2, 0.18],
    [signWidth / 2, FRONT_HEIGHT + 0.29 - signHeight / 2, 0.18],
    [signWidth / 2, FRONT_HEIGHT + 0.29 + signHeight / 2, 0.18],
    [-signWidth / 2, FRONT_HEIGHT + 0.29 + signHeight / 2, 0.18],
    '#ffffff',
    signUV(sign),
  );
  // A wide shop has a central door and two bays, a narrow one has the door at one side
  const centreDoor = width > 7.4,
    doorWidth = 1.35,
    doorX = centreDoor ? 0 : (random() < 0.5 ? -1 : 1) * (width / 2 - 0.34 - doorWidth / 2);
  // Each bay is [left edge, right edge]
  const bays = centreDoor
    ? [
        [-width / 2 + 0.34, -doorWidth / 2],
        [doorWidth / 2, width / 2 - 0.34],
      ]
    : doorX < 0
      ? [[-width / 2 + 0.34 + doorWidth, width / 2 - 0.34]]
      : [[-width / 2 + 0.34, width / 2 - 0.34 - doorWidth]];
  // recessed glazed door
  woodBatch.box(doorX, 0, -0.35, doorWidth, 0.12, 0.9, '#8f8a82', 'bk');
  woodBatch.box(doorX, 0.12, -0.62, doorWidth, 1.03, 0.06, frameColour, '');
  woodBatch.box(doorX, 2.35, -0.62, doorWidth, FRONT_HEIGHT - 2.35, 0.06, frameColour, '');
  for (const side of [-1, 1])
    woodBatch.box(
      doorX + side * (doorWidth / 4 + 0.2),
      1.15,
      -0.62,
      doorWidth / 2 - 0.4,
      1.2,
      0.06,
      frameColour,
      'bt',
    );
  woodBatch.box(doorX, 1.15, -0.62, 0.035, 1.2, 0.05, trimColour, 'bt');
  woodBatch.box(doorX, 1.74, -0.62, 0.8, 0.035, 0.05, trimColour, '');
  woodBatch.box(doorX, 0.3, -0.58, 0.8, 0.7, 0.05, trimColour, 'kb', 0.03);
  batches.glass.quad(
    [doorX - 0.4, 1.15, -0.6],
    [doorX + 0.4, 1.15, -0.6],
    [doorX + 0.4, 2.35, -0.6],
    [doorX - 0.4, 2.35, -0.6],
    '#ffffff',
  );
  batches.room(type, width - 0.5);
  woodBatch.sph(doorX + 0.5, 1.1, -0.55, 0.04, 0.04, 0.04, '#d8a83c', 6, 5);
  if (random() < 0.4) woodBatch.wreath(doorX, 1.75, -0.52, 0.22, random);
  // Bay windows: stall riser, shelves, stock, glazing bars and glass
  for (const [bayLeft, bayRight] of bays) {
    const bayWidth = bayRight - bayLeft,
      x = (bayLeft + bayRight) / 2,
      z = 0.0;
    woodBatch.box(x, 0, z, bayWidth, 0.62, 0.22, frameColour, 'bk');
    woodBatch.box(x, 0.12, z + 0.11, bayWidth - 0.3, 0.38, 0.03, trimColour, 'kb', 0.03);
    woodBatch.box(x, 0.62, z + 0.02, bayWidth, 0.07, 0.34, trimColour, 'k');
    woodBatch.box(x, 2.78, z, bayWidth, 0.17, 0.2, frameColour, 'k');
    goodsBatch.quad(
      [bayLeft, 0.66, 0],
      [bayRight, 0.66, 0],
      [bayRight, 0.66, -0.92],
      [bayLeft, 0.66, -0.92],
      [0.3, 0.18, 0.09],
    );
    for (const edgeX of [bayLeft, bayRight])
      woodBatch.box(edgeX, 0, -0.3, 0.06, FRONT_HEIGHT, 0.62, frameColour, 'b');
    for (
      let barX = bayLeft + 0.04, barGaps = Math.max(1, Math.round(bayWidth / 1.4));
      barX < bayRight + 0.1;
      barX += (bayWidth - 0.08) / barGaps
    )
      goodsBatch.box(barX, 0.66, -0.86, 0.035, 1.7, 0.035, '#4a2c16', 'b');
    if (type === 'clock')
      for (const y of [1.56, 2.06]) goodsBatch.box(x, y, -0.8, bayWidth, 0.12, 0.03, '#4a2c16', '');
    goodsBatch.sph(x, 2.62, -0.45, 0.07, 0.09, 0.07, [4.5, 2.9, 1.3], 7, 6);
    goodsBatch.cyl(x, 2.7, -0.45, 0.015, 0.015, 0.1, '#d8a83c', 5);
    batches.stock(type, bayWidth, x);
    const paneCount = Math.max(3, Math.round(bayWidth / 0.62));
    for (let k = 0; k <= paneCount; k++)
      woodBatch.box(
        bayLeft + (bayWidth * k) / paneCount,
        0.69,
        z + 0.06,
        k % paneCount ? 0.035 : 0.07,
        2.1,
        0.06,
        trimColour,
        'bkt',
      );
    for (const y of [1.36, 2.05])
      woodBatch.box(x, y, z + 0.06, bayWidth, 0.035, 0.06, trimColour, 'k');
    batches.glass.quad(
      [bayLeft, 0.69, z + 0.05],
      [bayRight, 0.69, z + 0.05],
      [bayRight, 2.78, z + 0.05],
      [bayLeft, 2.78, z + 0.05],
      '#ffffff',
    );
    icicles(woodBatch, bayLeft + 0.05, bayRight - 0.05, 2.79, z + 0.13, 1);
    // snow gathered along the sill
    woodBatch.loft(
      [
        [bayLeft, 0.7, z + 0.15, 0.001],
        [bayLeft + bayWidth * 0.1, 0.7, z + 0.15, 0.05, 0.07],
        [x, 0.7, z + 0.15, 0.03, 0.05],
        [bayRight - bayWidth * 0.1, 0.7, z + 0.15, 0.05, 0.07],
        [bayRight, 0.7, z + 0.15, 0.001],
      ],
      '#dfe6f5',
      6,
      { right: [0, 0, 1] },
    );
    if (onBay) onBay(x, bayWidth, type);
  }
  // Garlands, or sometimes a striped awning
  const roll = random();
  if (roll < 0.32)
    (woodBatch.swag(
      [-width / 2 + 0.2, FRONT_HEIGHT + 0.02, 0.24],
      [0, FRONT_HEIGHT + 0.02, 0.24],
      0.2,
      random,
    ),
      woodBatch.swag(
        [0, FRONT_HEIGHT + 0.02, 0.24],
        [width / 2 - 0.2, FRONT_HEIGHT + 0.02, 0.24],
        0.2,
        random,
      ));
  else if (roll < 0.5 && type !== 'toy' && type !== 'dress') {
    const stripes = [pick(random, ['#8c2a24', '#1f4a3a', '#2a3a6a']), '#d8cdb4'],
      stripeCount = Math.round(width / 0.4);
    for (let i = 0; i < stripeCount; i++) {
      const left = -width / 2 + 0.1 + ((width - 0.2) * i) / stripeCount,
        right = -width / 2 + 0.1 + ((width - 0.2) * (i + 1)) / stripeCount;
      woodBatch.quad(
        [left, 2.55, 1.15],
        [right, 2.55, 1.15],
        [right, 2.95, 0.2],
        [left, 2.95, 0.2],
        stripes[i % 2],
      );
      woodBatch.quad(
        [left, 2.4, 1.15],
        [right, 2.4, 1.15],
        [right, 2.55, 1.15],
        [left, 2.55, 1.15],
        stripes[i % 2],
      );
      woodBatch.quad(
        [right, 2.549, 1.15],
        [left, 2.549, 1.15],
        [left, 2.949, 0.2],
        [right, 2.949, 0.2],
        rgb(stripes[i % 2], 0.6),
      );
    }
  }
  // Hanging sign on an iron bracket
  if (random() < 0.5) {
    const x = (random() < 0.5 ? -1 : 1) * (width / 2 - 0.2),
      y = 4.1;
    woodBatch.bar([x, y + 0.55, 0.1], [x, y + 0.55, 1.05], 0.022, '#1a1a1e');
    woodBatch.bar([x, y + 0.1, 0.1], [x, y + 0.55, 0.7], 0.014, '#1a1a1e', 5);
    woodBatch.box(x, y - 0.15, 0.62, 0.06, 0.6, 0.72, frameColour, '');
    woodBatch.box(x, y - 0.1, 0.62, 0.075, 0.5, 0.62, trimColour, '');
    woodBatch.sph(x + 0.04, y + 0.15, 0.62, 0.03, 0.15, 0.15, '#d8a83c', 10, 8);
    woodBatch.sph(x - 0.04, y + 0.15, 0.62, 0.03, 0.15, 0.15, '#d8a83c', 10, 8);
  }
}
/** o: floors, type, sign, sides (which flanks show), style, town(callbacks) */
// Builds one house width wide and depth deep. options holds what is listed as o above.
function building(batches, random, width, depth, options) {
  const groundHeight = 3.7,
    storeyHeight = 2.75 + random() * 0.35,
    storeyCount = options.floors,
    wallTop = groundHeight + storeyCount * storeyHeight,
    style = options.style ?? pick(random, ['brick', 'brick', 'brick', 'stone', 'tudor', 'gable']),
    paintBatch = batches.paint,
    brickColour = pick(random, BRICK_COLOURS),
    overhang = style === 'tudor' ? 0.45 : 0;
  batches.solid(0, 0, -depth / 2, width, wallTop + 2, depth, brickColour);
  const wallBatch = style === 'tudor' ? batches.paint : batches.brick,
    upperColour =
      style === 'tudor'
        ? pick(random, ['#cbb894', '#d6c7a8', '#bda883'])
        : style === 'stone'
          ? '#b3a690'
          : brickColour,
    beamColour = '#2c1c12';
  // Ground floor: a shop, or a house front with door and windows
  if (options.type) {
    const shopDepth = ROOM_DEPTH + 0.1;
    batches.brick.box(
      0,
      0,
      -depth / 2 - shopDepth / 2,
      width,
      groundHeight,
      depth - shopDepth,
      brickColour,
      'bt',
    );
    for (const side of [-1, 1])
      batches.brick.box(
        side * (width / 2 - 0.1),
        0,
        -shopDepth / 2,
        0.2,
        groundHeight,
        shopDepth,
        brickColour,
        'bkt',
      );
    paintBatch.quad(
      [-width / 2, groundHeight - 0.7, 0],
      [-width / 2, groundHeight - 0.7, -shopDepth],
      [width / 2, groundHeight - 0.7, -shopDepth],
      [width / 2, groundHeight - 0.7, 0],
      '#3a2a1c',
    );
    shopfront(batches, random, width, options.type, options.sign, options.shop);
  } else {
    batches.brick.box(
      0,
      0,
      -depth / 2,
      width,
      groundHeight,
      depth,
      options.special ? '#a8a397' : brickColour,
      'bkt',
    );
    paintBatch.box(0, 0, 0.04, width, 0.55, 0.1, '#8f897d', 'kb');
    paintBatch.box(0, groundHeight - 0.16, 0.06, width, 0.16, 0.16, TRIM_COLOUR, 'k');
    const doorX = options.sign !== undefined ? 0 : (random() < 0.5 ? -1 : 1) * width * 0.27;
    door(
      batches,
      random,
      doorX,
      0,
      options.sign !== undefined ? '#15130f' : pick(random, WOOD_COLOURS),
      {
        wreath: options.sign === undefined && random() < 0.5,
        lit: !options.special,
      },
    );
    if (options.sign !== undefined) {
      batches.sign.quad(
        [-2.6, 3.02, 0.1],
        [2.6, 3.02, 0.1],
        [2.6, 3.43, 0.1],
        [-2.6, 3.43, 0.1],
        '#ffffff',
        signUV(options.sign),
      );
      for (const side of [-1, 1])
        windowAt(batches, random, side * width * 0.33, 1, 1.1, 1.8, 0, {
          litK: side > 0 ? 1 : 0,
          cell: side > 0 ? 1 : 6,
          cold: !!options.special,
        });
    } else
      for (const x of width > 6.5
        ? [-doorX * 0.1 - Math.sign(doorX) * 0.6, -doorX * 1.2]
        : [-doorX])
        windowAt(batches, random, x, 1, 1.05, 1.75, 0, { litK: 0.75, arch: true });
    if (random() < 0.6)
      for (let x = -width / 2 + 0.1; x < width / 2; x += 0.22)
        if (Math.abs(x - doorX) > 0.75) {
          paintBatch.box(x, 0, 0.85, 0.025, 0.95, 0.025, '#15151a', 'b');
          paintBatch.box(x, 0.95, 0.85, 0.05, 0.08, 0.05, '#15151a', 'b', 0.024);
        } else {
        }
  }
  // Upper walls, cornice and corner stones
  wallBatch.box(
    0,
    groundHeight,
    -depth / 2 + overhang / 2,
    width,
    wallTop - groundHeight,
    depth + overhang,
    upperColour,
    style === 'tudor' ? 'kf' : 'kbtf',
  );
  wallBatch.strips(
    -width / 2,
    width / 2,
    overhang,
    [groundHeight, groundHeight + 0.4, wallTop - 1.3, wallTop - 0.4, wallTop],
    [0.7, 1, 1, 0.5, 0.35],
    upperColour,
  ); // soft shade under the eaves and over the shop
  if (style !== 'tudor') {
    paintBatch.box(0, wallTop - 0.3, 0.1, width + 0.1, 0.14, 0.24, TRIM_COLOUR, 'k');
    paintBatch.box(0, wallTop - 0.16, 0.16, width + 0.2, 0.16, 0.38, TRIM_COLOUR, 'k');
    for (let x = -width / 2 + 0.2; x < width / 2; x += 0.42)
      paintBatch.box(x, wallTop - 0.42, 0.09, 0.16, 0.14, 0.18, TRIM_COLOUR, 'k');
  }
  if (style === 'brick' || style === 'stone')
    for (const side of [-1, 1])
      for (let y = groundHeight; y < wallTop - 0.5; y += 0.62)
        paintBatch.box(
          side * (width / 2 - 0.17 + (Math.round((y - groundHeight) / 0.62) % 2) * side * 0.06),
          y,
          0.02,
          0.34,
          0.3,
          0.1,
          TRIM_COLOUR,
          'k',
        );
  // Windows, storey by storey, with shutters and timber framing where the style has them
  const windowCount = Math.max(2, Math.floor(width / 2.15)),
    windowWidth = style === 'tudor' ? 1.25 : 1.02;
  for (let storey = 0; storey < storeyCount; storey++) {
    const y = groundHeight + storey * storeyHeight + 0.62,
      windowHeight = Math.min(storeyHeight - 1.05, storey === 0 ? 1.85 : 1.65);
    const hasBay = style === 'gable' && storey === 0 && windowCount > 2;
    for (let k = 0; k < windowCount; k++) {
      const x = ((k - (windowCount - 1) / 2) * width) / windowCount;
      if (hasBay && k === 1 && windowCount === 3) {
        paintBatch.box(x, y - 0.4, 0.35, 1.7, windowHeight + 0.75, 0.7, TRIM_COLOUR, 'k', 0.02);
        windowAt(batches, random, x, y, 1.2, windowHeight, 0.7, { litK: 1 });
        continue;
      }
      windowAt(batches, random, x, y, windowWidth, windowHeight, overhang, {
        arch: storey === 0 && style !== 'tudor',
      });
      if (style === 'brick' && storey === 0 && width < 6.6 && random() < 0.7)
        for (const side of [-1, 1])
          batches.wood.box(
            x + side * (windowWidth / 2 + 0.3),
            y,
            0.03,
            0.36,
            windowHeight,
            0.05,
            WOOD_COLOURS[Math.floor(width * 7) % 6],
            'kb',
          );
    }
    if (style !== 'tudor' && storey)
      paintBatch.box(0, y - 0.62, 0.03, width, 0.12, 0.09, TRIM_COLOUR, 'k');
    if (style === 'tudor') {
      const floorY = groundHeight + storey * storeyHeight;
      batches.wood.box(0, floorY - 0.02, overhang + 0.03, width + 0.06, 0.2, 0.12, beamColour, 'k');
      for (let k = 0; k <= windowCount; k++) {
        const x = ((k - windowCount / 2) * width) / windowCount;
        batches.wood.box(
          clamp(x, -width / 2 + 0.09, width / 2 - 0.09),
          floorY,
          overhang + 0.02,
          0.18,
          storeyHeight,
          0.08,
          beamColour,
          'kb',
        );
        if (k < windowCount && (k + storey) % 2 === 0)
          for (const side of [-1, 1]) {
            const braceX = x + width / windowCount / 2 + side * (windowWidth / 2 + 0.28);
            if (width / windowCount - windowWidth > 0.75)
              batches.wood.quad(
                [braceX - side * 0.0 - 0.06, floorY + 0.15, overhang + 0.05],
                [braceX + 0.06, floorY + 0.15, overhang + 0.05],
                [braceX + side * 0.22 + 0.06, floorY + storeyHeight, overhang + 0.05],
                [braceX + side * 0.22 - 0.06, floorY + storeyHeight, overhang + 0.05],
                beamColour,
              );
          }
      }
      batches.wood.box(0, floorY + 0.5, overhang + 0.02, width, 0.11, 0.08, beamColour, 'k');
    }
  }
  // Windows on the flanks that show
  for (const side of options.sides || [])
    for (let storey = 0; storey <= storeyCount; storey++)
      for (const z of [-depth * 0.28, -depth * 0.7])
        batches.f.at(
          (side * width) / 2,
          0,
          z,
          () =>
            windowAt(
              batches,
              random,
              0,
              storey ? groundHeight + (storey - 1) * storeyHeight + 0.62 : 1.05,
              1.02,
              storey ? 1.6 : 1.75,
              0,
              {
                litK: 0.6,
              },
            ),
          (side * Math.PI) / 2,
        );
  // roof
  const gabled = style === 'gable' || style === 'tudor',
    roofRise = gabled ? width * (0.42 + random() * 0.12) : 2.2 + random() * 0.9,
    eaveZ = overhang + 0.32,
    slateBatch = batches.slate,
    slateColour = pick(random, ['#6d7080', '#5c5f6e', '#7a6a66']),
    eavesY = wallTop;
  if (gabled) {
    const halfSpan = width / 2 + 0.22,
      eaveDrop = (roofRise * 0.22) / (width / 2);
    slateBatch.quad(
      [halfSpan, eavesY - eaveDrop, eaveZ],
      [halfSpan, eavesY - eaveDrop, -depth],
      [0, eavesY + roofRise, -depth],
      [0, eavesY + roofRise, eaveZ],
      slateColour,
    );
    slateBatch.quad(
      [-halfSpan, eavesY - eaveDrop, -depth],
      [-halfSpan, eavesY - eaveDrop, eaveZ],
      [0, eavesY + roofRise, eaveZ],
      [0, eavesY + roofRise, -depth],
      slateColour,
    );
    wallBatch.tri(
      [-width / 2, eavesY, overhang],
      [width / 2, eavesY, overhang],
      [0, eavesY + roofRise, overhang],
      upperColour,
    );
    wallBatch.tri(
      [width / 2, eavesY, -depth],
      [-width / 2, eavesY, -depth],
      [0, eavesY + roofRise, -depth],
      upperColour,
    );
    for (const side of [-1, 1]) {
      const a = [side * halfSpan, eavesY - eaveDrop, eaveZ],
        b = [0, eavesY + roofRise, eaveZ];
      paintBatch.bar(a, b, 0.09, style === 'tudor' ? beamColour : TRIM_COLOUR, 5);
    }
    windowAt(
      batches,
      random,
      0,
      eavesY + roofRise * 0.16,
      0.85,
      Math.min(1.3, roofRise * 0.45),
      overhang,
      { litK: 0.6 },
    );
    if (style === 'tudor') {
      paintBatch.box(0, eavesY - 0.02, overhang + 0.03, width + 0.06, 0.2, 0.12, beamColour, 'k');
    }
  } else {
    const halfSpan = width / 2 + 0.02;
    slateBatch.quad(
      [-halfSpan, eavesY - 0.05, eaveZ],
      [halfSpan, eavesY - 0.05, eaveZ],
      [halfSpan, eavesY + roofRise, -depth / 2],
      [-halfSpan, eavesY + roofRise, -depth / 2],
      slateColour,
    );
    icicles(paintBatch, -halfSpan + 0.1, halfSpan - 0.1, eavesY - 0.06, eaveZ - 0.02, 2.3);
    slateBatch.quad(
      [halfSpan, eavesY, -depth],
      [-halfSpan, eavesY, -depth],
      [-halfSpan, eavesY + roofRise, -depth / 2],
      [halfSpan, eavesY + roofRise, -depth / 2],
      slateColour,
    );
    for (const side of [-1, 1]) {
      const a = [(side * width) / 2, eavesY, side * -0.0 + (side > 0 ? 0 : -depth)],
        b = [(side * width) / 2, eavesY, side > 0 ? -depth : 0];
      batches.brick.tri(a, b, [(side * width) / 2, eavesY + roofRise, -depth / 2], brickColour);
    }
    paintBatch.box(
      0,
      eavesY + roofRise - 0.06,
      -depth / 2,
      width,
      0.14,
      0.28,
      '#5a5c68',
      'b',
      0.04,
    );
    const dormerCount = width > 6.8 ? 2 : random() < 0.75 ? 1 : 0;
    for (let k = 0; k < dormerCount; k++) {
      const x = (k - (dormerCount - 1) / 2) * width * 0.48,
        y = eavesY + 0.35,
        z = -0.55,
        dormerDepth = 2.1;
      batches.brick.box(
        x,
        y - 0.3,
        z - dormerDepth / 2,
        1.3,
        1.65,
        dormerDepth,
        brickColour,
        'bkt',
      );
      windowAt(batches, random, x, y + 0.1, 0.75, 1.05, z, { litK: 0.6 });
      const dormerEaveY = y + 1.35,
        dormerHalfWidth = 0.82;
      slateBatch.quad(
        [x + dormerHalfWidth, dormerEaveY - 0.1, z + 0.22],
        [x + dormerHalfWidth, dormerEaveY - 0.1, z - dormerDepth - 0.8],
        [x, dormerEaveY + 0.62, z - dormerDepth - 0.8],
        [x, dormerEaveY + 0.62, z + 0.22],
        slateColour,
      );
      slateBatch.quad(
        [x - dormerHalfWidth, dormerEaveY - 0.1, z - dormerDepth - 0.8],
        [x - dormerHalfWidth, dormerEaveY - 0.1, z + 0.22],
        [x, dormerEaveY + 0.62, z + 0.22],
        [x, dormerEaveY + 0.62, z - dormerDepth - 0.8],
        slateColour,
      );
      paintBatch.tri(
        [x - 0.65, dormerEaveY, z],
        [x + 0.65, dormerEaveY, z],
        [x, dormerEaveY + 0.58, z],
        TRIM_COLOUR,
      );
    }
  }
  // Chimneys, pots and smoke
  for (const side of random() < 0.5 ? [-1, 1] : [1]) {
    const x = side * (width / 2 - 0.5),
      z = -depth * (0.35 + random() * 0.3),
      y = eavesY + roofRise + 0.9 + random() * 0.7;
    batches.brick.box(x, eavesY - 0.3, z, 0.8, y - eavesY + 0.3, 1.2, brickColour, 'b');
    paintBatch.box(x, y - 0.02, z, 0.95, 0.16, 1.35, TRIM_COLOUR, '');
    for (const dz of [-0.36, 0, 0.36])
      paintBatch.cyl(x, y + 0.14, z + dz, 0.13, 0.1, 0.42, '#a8583a', 7);
    if (random() < 0.6) batches.smoke(x, y + 0.6, z);
  }
  // Drainpipe
  if (random() < 0.5)
    paintBatch.cyl(
      -width / 2 + 0.12,
      0,
      overhang + 0.1,
      0.05,
      0.05,
      wallTop - 0.3,
      '#1c1c20',
      6,
      false,
    );
}

/* ---------- The full moon ---------- */
/** Paints the face of the full moon on a square canvas size pixels across and returns it as a texture. */
function moonFace(size) {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d'),
    image = context.createImageData(size, size),
    random = rng(12),
    heights = new Float32Array(size * size),
    albedo = new Float32Array(size * size);
  canvas.width = canvas.height = size;
  // Seas, craters and rays as [x, y, size], with x and y from -1 to 1
  const seas = [
      [-0.32, 0.42, 0.3],
      [0.02, 0.5, 0.2],
      [0.26, 0.36, 0.2],
      [0.42, 0.1, 0.2],
      [0.52, -0.08, 0.15],
      [-0.5, 0.12, 0.34],
      [-0.38, -0.32, 0.22],
      [-0.1, -0.28, 0.16],
      [0.66, 0.34, 0.1],
    ],
    pits = Array.from({ length: 230 }, () => [
      random() * 2 - 1,
      random() * 2 - 1,
      0.012 + random() ** 3 * 0.075,
    ]),
    rays = [
      [-0.1, -0.68, 0.55],
      [-0.36, 0.12, 0.3],
      [-0.62, 0.18, 0.2],
    ];
  // Colour and height of each pixel
  for (let y = 0, k = 0; y < size; y++)
    for (let x = 0; x < size; x++, k++) {
      const faceX = ((x + 0.5) / size) * 2 - 1,
        faceY = 1 - ((y + 0.5) / size) * 2,
        fineNoise = fbm(x / size, y / size, 6, 6),
        warpNoise = fbm(x / size + 0.3, y / size + 0.7, 3, 4);
      let sea = 0,
        ray = 0,
        height = fineNoise * 0.5;
      for (const [seaX, seaY, seaRadius] of seas)
        sea = Math.max(
          sea,
          smooth(
            seaRadius * 1.45,
            seaRadius * 0.45,
            Math.hypot(faceX - seaX, faceY - seaY) +
              (warpNoise - 0.5) * 0.55 +
              (fineNoise - 0.5) * 0.22,
          ),
        );
      for (const [rayX, rayY, rayReach] of rays) {
        const distance = Math.hypot(faceX - rayX, faceY - rayY),
          angle = Math.atan2(faceY - rayY, faceX - rayX);
        ray +=
          (0.5 + 0.5 * Math.sin(angle * 11 + rayX * 40) * Math.sin(angle * 5 + 1)) *
            Math.max(0, 1 - distance / rayReach) ** 1.6 *
            0.5 +
          Math.exp(-((distance / 0.03) ** 2)) * 0.5;
      }
      albedo[k] = (0.8 + (fineNoise - 0.5) * 0.35) * (1 - sea * 0.46) + ray * 0.2;
      heights[k] = height * (1 - sea * 0.75);
    }
  // Press craters into the height
  for (const [pitX, pitY, pitRadius] of pits) {
    const x0 = Math.floor(((pitX - pitRadius * 1.5 + 1) / 2) * size),
      y0 = Math.floor(((1 - pitY - pitRadius * 1.5) / 2) * size),
      span = Math.ceil(pitRadius * 1.5 * size);
    for (let y = Math.max(0, y0); y < Math.min(size, y0 + span); y++)
      for (let x = Math.max(0, x0); x < Math.min(size, x0 + span); x++) {
        const distance =
          Math.hypot(((x + 0.5) / size) * 2 - 1 - pitX, 1 - ((y + 0.5) / size) * 2 - pitY) /
          pitRadius;
        if (distance < 1.5)
          heights[y * size + x] +=
            (distance < 1 ? distance * distance - 0.75 : 0.25 * (1.5 - distance) * 2) *
            pitRadius *
            5;
      }
  }
  // Light the disc from the heights and fade its edge
  for (let y = 0, k = 0; y < size; y++)
    for (let x = 0; x < size; x++, k++) {
      const faceX = ((x + 0.5) / size) * 2 - 1,
        faceY = 1 - ((y + 0.5) / size) * 2,
        radiusSquared = faceX * faceX + faceY * faceY;
      if (radiusSquared > 1) continue;
      const z = Math.sqrt(1 - radiusSquared),
        slopeX = (heights[k + 1] ?? heights[k]) - heights[k - 1 < 0 ? k : k - 1],
        slopeY = (heights[k - size] ?? heights[k]) - (heights[k + size] ?? heights[k]),
        sunlight = z ** 0.25 - ((slopeX * -0.5 + slopeY * 0.12) * size) / 130,
        brightness = albedo[k] * smooth(-0.02, 1, sunlight) * (0.86 + 0.14 * z);
      image.data.set(
        [
          brightness * 255,
          brightness * 250,
          brightness * 238,
          smooth(1, 0.97, Math.sqrt(radiusSquared)) * 255,
        ],
        k * 4,
      );
    }
  context.putImageData(image, 0, 0);
  const moonTexture = new THREE.CanvasTexture(canvas);
  moonTexture.colorSpace = THREE.SRGBColorSpace;
  return moonTexture;
}

/* ---------- Weather. Each kind lasts a while, then drifts into the next ---------- */
// snow: how much falls, wind: how hard it blows, clear: how open the sky is, cover: how much lies on the ground, time: seconds it lasts
const WEATHER = {
  flurries: { snow: 0.3, wind: 0.2, clear: 0.8, cover: 0.4, time: 150 },
  heavy: { snow: 1, wind: 0.95, clear: 0.3, cover: 0.85, time: 110 },
  easing: { snow: 0.35, wind: 0.35, clear: 0.7, cover: 0.9, time: 80 },
  clear: { snow: 0.015, wind: 0.06, clear: 1, cover: 0.8, time: 260 },
};
/** The current weather, which eases towards one kind after another. */
class Weather {
  gust = U.gust.value;
  name = 'flurries';
  left = WEATHER.flurries.time;
  snow = 0.3;
  wind = 0.2;
  clear = 0.8;
  cover = 0.35;
  /** Jumps straight to a kind of weather. */
  set(name) {
    const { time, ...now } = WEATHER[name];
    Object.assign(this, now, { name, left: time });
  }
  /** Moves the weather on by dt seconds. */
  step(dt) {
    if ((this.left -= dt) <= 0) {
      this.name = {
        flurries: this.passed ? 'clear' : 'heavy',
        heavy: 'easing',
        easing: 'clear',
        clear: 'flurries',
      }[this.name];
      this.passed ||= this.name === 'easing';
      this.left = WEATHER[this.name].time;
    } // the storm comes once, then flurries and clear skies take turns
    const target = WEATHER[this.name],
      ease = 1 - Math.exp(-dt / 14);
    for (const key of ['snow', 'wind', 'clear']) this[key] += (target[key] - this[key]) * ease;
    this.cover = clamp(
      this.cover + dt * (this.snow * 0.0042 - (this.cover - 0.5) * 0.0024),
      0.3,
      0.94,
    );
  }
}

/* ---------- Footprints and wheel ruts. One picture repeats across town and is wiped ahead of the player ---------- */
// Fields: c canvas, s pixels along a side, g drawing context, t texture
class Tracks {
  constructor(size) {
    this.c = document.createElement('canvas');
    this.c.width = this.c.height = this.s = size;
    this.g = this.c.getContext('2d');
    this.g.fillRect(0, 0, size, size);
    this.t = new THREE.CanvasTexture(this.c);
    this.t.wrapS = this.t.wrapT = THREE.RepeatWrapping;
    this.t.flipY = false;
    U.track.value = this.t;
  }
  /** Draws at every place the repeating picture touches. */
  each(x, z, draw) {
    const { s: size, g: context } = this,
      pixelsPerMetre = size / TRACK,
      pixelX = (((x * pixelsPerMetre) % size) + size) % size,
      pixelY = (((z * pixelsPerMetre) % size) + size) % size;
    for (const shiftX of [0, size, -size])
      for (const shiftY of [0, size, -size])
        if (
          Math.abs(pixelX + shiftX - size / 2) < size / 2 + 60 &&
          Math.abs(pixelY + shiftY - size / 2) < size / 2 + 60
        ) {
          context.save();
          context.translate(pixelX + shiftX, pixelY + shiftY);
          context.scale(pixelsPerMetre, pixelsPerMetre);
          draw(context);
          context.restore();
        }
    this.t.needsUpdate = true;
  }
  /** Stamps a wheel rut or a footprint at x, z, heading ry. Feet alternate left and right. */
  add(x, z, ry, kind) {
    if (Math.hypot(x - U.me.value.x, z - U.me.value.z) > TRACK / 2 - 1) return;
    if (kind === 'wheel') {
      this.each(x, z, (context) => {
        context.rotate(-ry);
        context.fillStyle = 'rgba(200,200,200,.8)';
        context.fillRect(-0.045, -0.2, 0.09, 0.4);
      });
      return;
    }
    const footOffset = (this.foot = -(this.foot || 1)) * 0.1;
    this.each(x + Math.cos(ry) * footOffset, z - Math.sin(ry) * footOffset, (context) => {
      context.rotate(-ry);
      context.fillStyle = '#fff';
      context.beginPath();
      context.ellipse(0, 0.06, 0.058, 0.1, 0, 0, 7);
      context.fill();
      context.beginPath();
      context.ellipse(0, -0.1, 0.042, 0.052, 0, 0, 7);
      context.fill();
    });
  }
  /** Wipes the strips coming into range and lets falling snow fill the rest. */
  step(x, z, dt, snow) {
    const half = TRACK / 2,
      stripWidth = 3,
      lastPlace = (this.at ??= [x, z]);
    this.age = (this.age || 0) + dt * (0.15 + snow);
    if (Math.hypot(x - lastPlace[0], z - lastPlace[1]) > 2.5) {
      this.g.fillStyle = '#000';
      this.g.fillRect(0, 0, this.s, this.s);
      this.t.needsUpdate = true;
      this.at = [x, z];
    } // a jump: nothing here belongs to this place
    else if (Math.abs(x - lastPlace[0]) > 1 || Math.abs(z - lastPlace[1]) > 1) {
      const dx = Math.sign(x - lastPlace[0]),
        dz = Math.sign(z - lastPlace[1]);
      this.each(x + dx * half, z, (context) => {
        context.fillStyle = '#000';
        if (Math.abs(x - lastPlace[0]) > 0.01)
          context.fillRect(-stripWidth / 2, -TRACK, stripWidth, TRACK * 2);
      });
      this.each(x, z + dz * half, (context) => {
        context.fillStyle = '#000';
        if (Math.abs(z - lastPlace[1]) > 0.01)
          context.fillRect(-TRACK, -stripWidth / 2, TRACK * 2, stripWidth);
      });
      this.at = [x, z];
    }
    if (this.age > 6) {
      this.age = 0;
      this.g.fillStyle = 'rgba(0,0,0,.05)';
      this.g.fillRect(0, 0, this.s, this.s);
      this.t.needsUpdate = true;
    }
  }
}

/** Baked shade for the whole town: how open each half metre is, and whether the moon reaches it. The picture has a tile for each level, openness first, then moonlight. */
async function loadShade(low) {
  const size = low ? 330 : 660,
    levels = low ? 16 : 32,
    picture = await createImageBitmap(
      await (await fetch(`tex/shade${low ? '-s' : ''}.webp`)).blob(),
    ),
    canvas = document.createElement('canvas'),
    context = canvas.getContext('2d', { willReadFrequently: true }),
    texels = new Uint8Array(size * size * levels * 2);
  canvas.width = canvas.height = size;
  for (let y = 0; y < levels * 2; y++) {
    context.drawImage(picture, -(y % 8) * size, -(y >> 3) * size);
    const pixels = context.getImageData(0, 0, size, size).data,
      offset = (y % levels) * size * size * 2 + (y >= levels ? 1 : 0);
    for (let k = 0; k < size * size; k++) texels[offset + k * 2] = pixels[k * 4];
  }
  picture.close();
  const shadeTexture = new THREE.Data3DTexture(texels, size, size, levels);
  shadeTexture.format = THREE.RGFormat;
  shadeTexture.minFilter = shadeTexture.magFilter = THREE.LinearFilter;
  shadeTexture.unpackAlignment = 1;
  shadeTexture.needsUpdate = true;
  U.shade.value = shadeTexture;
}

/* ---------- Trees ---------- */
/** Grows a bare tree of height h at x, z: a trunk that forks again and again, with twig cards near the tips. */
function bareTree(batches, random, x, z, height = 6) {
  const barkBatch = batches.bark,
    grow = (base, direction, limbLength, radius, depth) => {
      const end = base.map((q, i) => q + direction[i] * limbLength),
        middle = base.map((q, i) => (q + end[i]) / 2 + (random() - 0.5) * limbLength * 0.12);
      barkBatch.loft(
        [
          [...base, radius, radius],
          [...middle, radius * 0.85, radius * 0.85],
          [...end, radius * 0.62, radius * 0.62],
        ],
        '#8a7866',
        depth ? 6 : 12,
        { sub: 2, right: Math.abs(direction[0]) > 0.8 ? [0, 0, 1] : [1, 0, 0] },
      );
      if (depth > 2)
        for (const s of [0, 1]) {
          const spread = limbLength * (s ? 0.75 : 1),
            flatLength = Math.hypot(direction[0], direction[2]) || 1,
            side = s
              ? [0, (direction[2] / flatLength) * spread * 0.5, spread * 0.5]
              : [
                  (direction[2] / flatLength) * spread * 0.9,
                  0,
                  (-direction[0] / flatLength) * spread * 0.9,
                ];
          sprig(
            batches.fir,
            s ? 'tall' : 'twigs',
            base,
            base.map(
              (v, i) => v + direction[i] * limbLength * 3.1 + (i === 1 ? limbLength * 0.3 : 0),
            ),
            side,
            [direction[0] * 0.3, 1, direction[2] * 0.3],
          );
        }
      if (depth < 4)
        for (let k = 0; k < (depth ? 2 : 4); k++) {
          const heading = [
              direction[0] + (random() - 0.5) * 1.5,
              direction[1] * 0.8 + random() * 0.35,
              direction[2] + (random() - 0.5) * 1.5,
            ],
            magnitude = Math.hypot(...heading);
          grow(
            end,
            heading.map((q) => q / magnitude),
            limbLength * (0.6 + random() * 0.2),
            radius * 0.6,
            depth + 1,
          );
        }
    };
  grow([x, 0, z], [0, 1, 0], height * 0.34, height * 0.026, 0);
  // Flared foot of the trunk
  {
    const trunkRadius = height * 0.026;
    barkBatch.lathe(
      x,
      z,
      [
        [trunkRadius * 2.3, -0.05],
        [trunkRadius * 1.5, 0.1],
        [trunkRadius * 1.08, 0.32],
        [trunkRadius * 0.8, 0.5],
      ],
      '#8a7866',
      12,
    );
  }
}
/** The old tree drew this many random numbers. Drawing them still keeps every street as it was, which the baked shade in tex/ relies on. */
function treeDraws(random, height) {
  const radiusAt = (t) => (1 - t) ** 0.92 * height * 0.33 + 0.16;
  for (let k = 0; k < 16; k++)
    for (let ring = 0; ring < 3; ring++)
      for (
        let count = Math.round(10 + radiusAt((k + ring * 0.3) / 16) * (1 - ring * 0.1) * 12) * 5;
        count > 0;
        count--
      )
        random();
  for (let k = 0; k < 170 + 57; k++) random();
}
/** Builds a market stall with a striped awning and a lamp. kind 0 sells fruit, 1 greenery, any other puddings. town.glow adds the lamp glow. */
function stall(batches, random, kind, town) {
  // open side is +z
  const woodBatch = batches.wood,
    awningColours = [pick(random, ['#8c2a24', '#1f4a3a', '#2a3a6a', '#7a4a18']), '#d8cdb4'];
  // Posts, counter, back board and awning
  for (const x of [-1.4, 1.4])
    for (const z of [-0.7, 0.7]) woodBatch.box(x, 0, z, 0.1, z > 0 ? 2.25 : 2.55, 0.1, '#4a2e18');
  woodBatch.box(0, 0, 0.45, 2.8, 0.9, 0.1, '#5a3a20');
  woodBatch.box(0, 0.88, 0.15, 3, 0.08, 0.95, '#6b4524', '');
  woodBatch.box(0, 0, -0.7, 2.8, 2, 0.06, '#4a2e18');
  for (let i = 0; i < 9; i++) {
    const a = -1.6 + i * 0.3556,
      b = a + 0.3556;
    woodBatch.quad(
      [a, 2.2, 1.05],
      [b, 2.2, 1.05],
      [b, 2.75, -0.9],
      [a, 2.75, -0.9],
      awningColours[i % 2],
    );
    woodBatch.quad(
      [b, 2.19, 1.05],
      [a, 2.19, 1.05],
      [a, 2.74, -0.9],
      [b, 2.74, -0.9],
      rgb(awningColours[i % 2], 0.55),
    );
    woodBatch.quad(
      [a, 2, 1.06],
      [b, 2, 1.06],
      [b, 2.2, 1.05],
      [a, 2.2, 1.05],
      awningColours[i % 2],
    );
  }
  // Goods on the counter
  const goodsBatch = batches.goods;
  goodsBatch.at(0, 0.96, 0.15, () => {
    if (kind === 0) {
      const propBatch = batches.prop,
        jitter = rng(5);
      [
        ['apple', 0.92, [1, 1, 1]],
        ['lemon', [1.12, 0.84, 1.12], [1.2, 0.5, 0.12]],
        ['pears', [1.35, 0.95, 1.35], [1, 1, 1]],
        ['lemon', 0.92, [1, 1, 1]],
        ['apple', 0.86, [0.75, 1.25, 0.5]],
      ].forEach(([model, scale, tint], column) => {
        const basketX = -1.12 + column * 0.56;
        prop(
          propBatch,
          'basket',
          basketX,
          0,
          0.06,
          Math.PI / 2 + (jitter() - 0.5) * 0.12,
          1.28,
          [1.5, 1.4, 1.25],
          0,
        );
        for (const [layer, across, deep] of [
          [0, 3, 4],
          [1, 2, 3],
          [2, 1, 2],
        ])
          for (let i = 0; i < across; i++)
            for (let j = 0; j < deep; j++)
              prop(
                propBatch,
                model,
                basketX + (i - (across - 1) / 2) * 0.098 + (jitter() - 0.5) * 0.012,
                0.04 + layer * 0.066,
                0.06 + (j - (deep - 1) / 2) * 0.1 + (jitter() - 0.5) * 0.02,
                jitter() * 6.28,
                scale,
                tint,
                (jitter() - 0.5) * 1.4,
              );
      });
      batches.f.at(0, -0.96, 0, () => {
        prop(propBatch, 'crate', -0.85, 0, 0.62, 0.06, 1);
        prop(propBatch, 'crate', 0.8, 0, 0.6, -0.1, 1);
        prop(propBatch, 'crate', 0.86, 0.325, 0.58, 0.14, 0.92);
      });
    } else if (kind === 1)
      for (let k = 0; k < 9; k++) {
        const x = -1.2 + k * 0.3;
        if (k % 2) woodBatch.wreath(x, 1.15, 0.23, 0.16, random);
        goodsBatch.at(x, 0, 0, () =>
          goodsBatch.swag([-0.12, 0.1, -0.2], [0.12, 0.1, 0.25], 0, random, 0.08),
        );
      }
    else
      for (let k = 0; k < 8; k++) {
        const x = -1.2 + k * 0.34;
        goodsBatch.sph(x, 0.12, 0, 0.13, 0.12, 0.13, '#24120a', 9, 7);
        goodsBatch.sph(x, 0.19, 0, 0.1, 0.06, 0.1, '#d8ccb4', 9, 5);
        goodsBatch.sph(x, 0.255, 0, 0.024, 0.024, 0.024, '#c01a1a', 5, 4);
      }
  });
  // Hanging lamp
  goodsBatch.box(0, 1.85, 0.7, 0.15, 0.22, 0.15, [3, 1.75, 0.7], '');
  woodBatch.box(0, 2.07, 0.7, 0.2, 0.05, 0.2, '#1a1a1e', '');
  town.glow(0, 1.95, 0.7, 1.3);
}

/* ---------- Build everything ---------- */
/** Builds the whole town into the scene and returns the game's town object. `low` is for weaker devices, `progress` is told how far loading has got (0 to 1). */
export async function buildTown(scene, { low, renderer }, progress) {
  const random = rng(1843),
    light = new LightMap(low ? 768 : 1024);
  tier.low = low;
  U.light.value = light.tex;
  // Tiling noise texture shared by the shaders
  const noiseCanvas = document.createElement('canvas');
  noiseCanvas.width = noiseCanvas.height = 256;
  const noiseContext = noiseCanvas.getContext('2d'),
    noiseImage = noiseContext.createImageData(256, 256);
  for (let y = 0, offset = 0; y < 256; y++)
    for (let x = 0; x < 256; x++, offset += 4) {
      const value = clamp((fbm(x / 256, y / 256, 4, 5) - 0.5) * 1.8 + 0.5, 0, 1) * 255;
      noiseImage.data.set([value, value, value, 255], offset);
    }
  noiseContext.putImageData(noiseImage, 0, 0);
  U.noise.value = new THREE.CanvasTexture(noiseCanvas);
  U.noise.value.wrapS = U.noise.value.wrapT = THREE.RepeatWrapping;
  // Scanned surfaces, baked shade and evergreen textures
  const [scans] = await Promise.all([
      loadScans(),
      loadShade(low).catch((error) => console.warn('no baked shade', error)),
      loadEvergreen(low),
    ]),
    tracks = new Tracks(low ? 512 : 1024),
    weather = new Weather();
  await progress(0.12);
  // Materials
  /** A lit, vertex-coloured material. `options` go to the three.js material, `shading` to lit(). */
  const surfaceMaterial = (options, shading) =>
      lit({ vertexColors: true, roughness: 0.9, ...options }, shading),
    // How much snow settles on a surface, from how far up it faces
    settle = ({ gN: worldNormal, n2: fineNoise }) => {
      const threshold = float(0.6).sub(U.cover.mul(0.4));
      return smoothstep(
        threshold,
        threshold.add(0.3),
        worldNormal.y.add(fineNoise.sub(0.5).mul(0.5)),
      );
    },
    // Vertex colours brighter than 1 glow by the excess
    glowing = ({ base }) => max(base.sub(1), 0),
    atlas = windowAtlas();
  const materials = {
    brick: surfaceMaterial({}, { scan: scans.brick, snow: settle }),
    paint: surfaceMaterial({ roughness: 0.72 }, { scan: scans.plaster, snow: settle }),
    wood: surfaceMaterial({ roughness: 0.62 }, { scan: scans.wood, snow: settle }),
    slate: surfaceMaterial(
      { roughness: 0.6 },
      {
        scan: scans.slate,
        snow: ({ gN: worldNormal, n1: broadNoise, n2: fineNoise, h: surfaceHeight }) =>
          smoothstep(
            0.3,
            0.62,
            worldNormal.y
              .mul(0.55)
              .add(broadNoise.mul(0.75))
              .sub(fineNoise.mul(0.25))
              .add(U.cover.sub(0.4).mul(0.55))
              .sub(surfaceHeight.sub(0.5).mul(0.14)),
          ),
        sparkle: !low,
      },
    ),
    tree: surfaceMaterial({}, { self: glowing }),
    win: surfaceMaterial(
      { roughness: 0.4 },
      {
        base: roomNode(atlas, roomAtlas(), layerAtlas()).mul(paint),
        window: true,
        self: ({ base }) => base.mul(1.15).add(reflection(0)),
      },
    ),
    bark: surfaceMaterial(
      {},
      {
        scan: scans.bark,
        snow: ({ gN: worldNormal, n1: broadNoise, h: surfaceHeight }) =>
          smoothstep(
            0.25,
            0.6,
            worldNormal.y
              .add(broadNoise.mul(0.3))
              .add(surfaceHeight.mul(0.2))
              .add(worldNormal.x.mul(0.12)),
          ).mul(U.cover),
      },
    ),
    fir: firMaterial(),
    prop: propMaterial(),
    shiny: shinyMaterial(varnish(1)),
    goods: surfaceMaterial(
      { roughness: 0.55 },
      { self: ({ base }) => base.mul(vec3(0.713, 0.57, 0.41)) },
    ),
    glass: Object.assign(
      new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
      { colorNode: reflection(low ? 3 : 6) },
    ),
    sign: surfaceMaterial(
      { map: signAtlas(), roughness: 0.5 },
      { self: ({ base }) => base.mul(0.18) },
    ),
  };
  // The town object the game reads. M is the materials by batch name, goods holds [mesh, x, z] entries
  const town = {
      glow: windowAtlas(true),
      solids: [],
      panes: [],
      lamps: [],
      boxes: [],
      circles: [],
      shops: [],
      stalls: [],
      goods: [],
      rooms: [],
      M: materials,
      light,
      places: {},
    },
    smoke = [],
    halos = [],
    // One batch of geometry per material, in every set
    BATCH_KEYS = [
      'tree',
      'brick',
      'paint',
      'wood',
      'slate',
      'win',
      'goods',
      'glass',
      'sign',
      'fir',
      'prop',
      'bark',
    ];
  // Window displays and rooms already built, and a running count per shop type
  const stock = {},
    stocked = {},
    /** A fresh set of batches sharing one frame, with helpers that place things in that frame. f is the frame. */
    newBatchSet = () => {
      const frame = new Frame(),
        batches = { f: frame };
      for (const key of BATCH_KEYS) batches[key] = new Batch(frame);
      batches.goods.q = low ? 0.5 : 0.75;
      batches.paint.fir = batches.goods.fir = batches.wood.fir = batches.fir;
      batches.paint.q = batches.wood.q = low ? 0.6 : 1;
      // Remembers a chimney top
      batches.smoke = (x, y, z) => {
        const point = new THREE.Vector3(x, y, z).applyMatrix4(frame.m);
        smoke.push(point.x, point.y, point.z);
      };
      // Window display of a shop `width` wide, at offset x along the frontage
      batches.stock = (type, width, x) => {
        // shops of a kind share a few window displays
        const displayWidth = Math.max(2, Math.round(width / 0.8) * 0.8),
          key = `${type}${displayWidth.toFixed(1)}${(stocked[type] = (stocked[type] || 0) + 1) % 2}`;
        if (!stock[key]) {
          const display = Object.assign(new Batch(), { q: low ? 0.6 : 1 });
          GOODS[type](display, displayWidth, random);
          lampLit(
            display,
            [
              [-displayWidth * 0.22, 1.95, -0.05],
              [displayWidth * 0.22, 1.95, -0.05],
            ],
            0.42,
            1.25,
          );
          stock[key] = display.geometry(true);
        }
        const mesh = new THREE.Mesh(stock[key], materials.goods);
        mesh.matrixAutoUpdate = false;
        mesh.matrix
          .copy(frame.m)
          .multiply(new THREE.Matrix4().makeTranslation(x, 0.67, 0))
          .scale(new THREE.Vector3(width / displayWidth, 1, 1));
        mesh.matrixWorldNeedsUpdate = true;
        scene.add(mesh);
        const position = batches.world(x, 0, 0);
        town.goods.push([mesh, position.x, position.z]);
      };
      // The room behind a shop window, and where its keeper stands
      batches.room = (type, width) => {
        const roomWidth = Math.max(3, Math.round(width / 1.2) * 1.2),
          key = 'room' + type + roomWidth.toFixed(1);
        if (!stock[key]) {
          const roomBatch = Object.assign(new Batch(), { q: low ? 0.6 : 1 });
          shopRoom(
            roomBatch,
            roomWidth,
            type,
            rng(roomWidth * 100 + type.length * 7 + type.charCodeAt(0)),
          );
          stock[key] = roomBatch.geometry(true);
        }
        const mesh = new THREE.Mesh(stock[key], materials.goods);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(frame.m).scale(new THREE.Vector3(width / roomWidth, 1, 1));
        mesh.matrixWorldNeedsUpdate = true;
        scene.add(mesh);
        const front = batches.world(0, 0, 0),
          inside = batches.world(0, 0, -2.4),
          keeperSpot = batches.world(-width / 2 + Math.min(width * 0.31, 1.8) + 0.1, 0.03, -2.95);
        town.goods.push([mesh, front.x, front.z]);
        town.rooms.push({
          x: keeperSpot.x,
          y: keeperSpot.y,
          z: keeperSpot.z,
          ry: Math.atan2(front.x - inside.x, front.z - inside.z),
          type,
        });
        light.add(keeperSpot.x, keeperSpot.z, 3.2, WARM, 0.5);
      };
      // Local point to world point
      batches.world = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(frame.m);
      // A solid block: m is its matrix, c its colour
      batches.solid = (x, y, z, w, h, d, colour) =>
        town.solids.push({
          m: frame.m
            .clone()
            .multiply(new THREE.Matrix4().makeTranslation(x, y + h / 2, z))
            .scale(new THREE.Vector3(w, h, d)),
          c: colour,
        });
      return batches;
    };
  /** Turns each batch that holds triangles into a mesh in the scene. */
  const finish = (batches) => {
    for (const key of BATCH_KEYS)
      if (batches[key].i.length) {
        const mesh = new THREE.Mesh(
          batches[key].geometry(key === 'goods' || key === 'tree'),
          materials[key],
        );
        mesh.matrixAutoUpdate = false;
        mesh.castShadow =
          !low &&
          key !== 'glass' &&
          key !== 'win' &&
          key !== 'sign' &&
          key !== 'goods' &&
          key !== 'fir';
        mesh.receiveShadow = !low && key !== 'glass' && key !== 'goods';
        if (key === 'glass') mesh.renderOrder = 2;
        scene.add(mesh);
        if (key === 'win') town.panes.push(mesh.geometry);
      }
  };
  // Obstacles as boxes [minX, minZ, maxX, maxZ] and circles [x, z, radius]
  const box = (x, z, w, d) => town.boxes.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]),
    circle = (x, z, radius) => town.circles.push([x, z, radius]);
  /** Returns a function that adds a glow halo at a local point. halos holds [x, y, z, size, brightness]. */
  const glowAt =
    (batches) =>
    (x, y, z, size = 1) => {
      const point = batches.world(x, y, z);
      halos.push([point.x, point.y, point.z, size, 1]);
    };

  // Shops take the types in a shuffled order, and each type cycles through four signs
  let shopCount = 0;
  const used = {};
  const nextShop = () => {
    const type = SHOP_TYPES[(shopCount++ * 5) % 12],
      nth = (used[type] = (used[type] ?? -1) + 1);
    return { type: type, sign: SHOP_TYPES.indexOf(type) * 4 + (nth % 4) };
  };
  /** A row of buildings: centre of the frontage, facing angle, length. */
  function row(batches, x, z, ry, len, depth, chance, corners, force = {}) {
    const houseCount = Math.max(1, Math.round(len / 7.2)),
      widthWeights = Array.from({ length: houseCount }, () => 0.82 + random() * 0.36),
      sum = widthWeights.reduce((a, b) => a + b);
    let along = -len / 2;
    widthWeights.forEach((weight, index) => {
      const width = (weight / sum) * len,
        centre = along + width / 2;
      along += width;
      const shop = force[index] || (random() < chance ? nextShop() : null),
        sides = corners
          ? [...(index === 0 ? [-1] : []), ...(index === houseCount - 1 ? [1] : [])]
          : [];
      // One building
      batches.f.at(
        x + Math.cos(ry) * centre,
        0.14,
        z - Math.sin(ry) * centre,
        () => {
          building(batches, random, width, depth, {
            floors: 2 + Math.floor(random() * 2.2),
            ...shop,
            sides,
            shop: (shopX, shopWidth, type) => {
              const outside = batches.world(shopX, 0, 1.2),
                front = batches.world(shopX, 0, 0),
                lampSpot = batches.world(shopX, 0, 1.6);
              light.add(
                lampSpot.x,
                lampSpot.z,
                5.2,
                type === 'apoth' ? [150, 220, 170] : WARM,
                0.62,
              );
              town.shops.push({
                type,
                x: outside.x,
                z: outside.z,
                ry,
                w: shopWidth,
                fx: front.x,
                fz: front.z,
              });
            },
          });
          if (!shop) {
            const doorstep = batches.world(0, 0, 1);
            light.add(doorstep.x, doorstep.z, 4, WARM, 0.16);
          }
          if (shop?.special) {
            // Scrooge's candle, unlit until he has his letter
            const candleBatch = new Batch(),
              candlePool = batches.world(width * 0.33, 0, 1.4),
              origin = batches.world(0, 0, 0);
            candleBatch.at(
              origin.x,
              origin.y,
              origin.z,
              () =>
                windowAt(
                  { win: candleBatch, paint: { box() {} } },
                  rng(5),
                  width * 0.33,
                  1,
                  1.1,
                  1.8,
                  0.012,
                  {
                    litK: 1,
                    cell: 1,
                  },
                ),
              ry,
            );
            const candleMesh = new THREE.Mesh(candleBatch.geometry(), materials.win);
            candleMesh.visible = false;
            scene.add(candleMesh);
            town.candle = () => {
              if (candleMesh.visible) return;
              candleMesh.visible = true;
              light.add(candlePool.x, candlePool.z, 5, WARM, 0.5);
            };
          }
          if (shop?.special)
            town.places[shop.special] = {
              p: batches.world(0, 0, 1.6),
              ry,
              door: batches.world(0, 1.72, 0.12),
            };
        },
        ry,
      );
    });
  }
  let done = 0;
  const total = N * N + 14;
  // The blocks
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const blockX = blockAt(i),
        blockZ = blockAt(j),
        batches = newBatchSet(),
        special = Object.keys(SPECIAL).find((k) => SPECIAL[k][0] === i && SPECIAL[k][1] === j),
        centreDistance = Math.hypot(i - 2, j - 2),
        chance = clamp(1.05 - centreDistance * 0.24, 0.18, 0.95);
      // Houses on all four sides
      if (!special) {
        const houseDepth = 10,
          scrooge =
            i === 3 && j === 2
              ? { 1: { sign: 48, style: 'stone', floors: 3, special: 'scrooge' } }
              : {};
        const toy = { type: 'toy', sign: 0 },
          dress = { type: 'dress', sign: 4 };
        row(
          batches,
          blockX,
          blockZ + HALF,
          0,
          34,
          houseDepth,
          chance,
          true,
          j === 1 && i === 2
            ? { 1: toy, 3: dress }
            : j === 3 && i === 3
              ? { 2: { type: 'toy', sign: 2 } }
              : {},
        );
        row(
          batches,
          blockX,
          blockZ - HALF,
          Math.PI,
          34,
          houseDepth,
          chance,
          true,
          i === 2 && j === 3
            ? { 1: { type: 'dress', sign: 6 }, 3: { type: 'poult', sign: 15 } }
            : {},
        );
        row(
          batches,
          blockX + HALF,
          blockZ,
          Math.PI / 2,
          34 - 2 * houseDepth,
          houseDepth,
          chance,
          false,
        );
        row(
          batches,
          blockX - HALF,
          blockZ,
          -Math.PI / 2,
          34 - 2 * houseDepth,
          houseDepth,
          chance,
          false,
          i === 3 && j === 2 ? { 0: scrooge[1] } : {},
        );
        box(blockX, blockZ, 34.3, 34.3);
      } else if (special === 'square')
        batches.f.at(blockX, 0.14, blockZ, () => {
          // Christmas tree
          const addGlow = glowAt(batches);
          treeDraws(random, 10.5);
          const tree = christmasTree(10.5, materials.shiny);
          for (const part of [tree.green, tree.trim]) {
            part.position.set(blockX, 0.14, blockZ);
            scene.add(part);
          }
          for (const flame of tree.flames) addGlow(...flame, 0.32);
          addGlow(0, 10.8, 0, 1.5);
          // Trunk, tub and hoops
          batches.tree.lathe(
            0,
            0,
            [
              [0.2, 1.0],
              [1.5, 1.35],
              [1.05, 4],
              [0.55, 7],
              [0.06, 9.6],
            ],
            '#060b07',
            14,
          );
          batches.wood.cyl(0, 0.5, 0, 0.2, 0.17, 1.4, '#4a3524', 10);
          batches.wood.lathe(
            0,
            0,
            [
              [0.7, 0],
              [0.82, 0.3],
              [0.86, 0.62],
              [0.8, 0.64],
              [0, 0.6],
            ],
            '#6b4a2c',
            18,
          );
          for (const y of [0.12, 0.46])
            batches.paint.lathe(
              0,
              0,
              [
                [0.76 + y * 0.16, y],
                [0.775 + y * 0.16, y + 0.02],
                [0.785 + y * 0.16, y + 0.06],
                [0.77 + y * 0.16, y + 0.08],
              ],
              '#2a2a2e',
              18,
            );
          // Presents under the tree
          {
            const presentRandom = rng(9),
              wrapColours = ['#7a1c22', '#1f4a3a', '#c8b48a', '#2a3a6a', '#8a6a3a'];
            for (let k = 0; k < 11; k++) {
              const angle = (k / 11) * 6.283 + presentRandom() * 0.3,
                radius = 1.12 + presentRandom() * 0.35,
                width = 0.24 + presentRandom() * 0.22,
                height = 0.14 + presentRandom() * 0.24,
                depth = 0.2 + presentRandom() * 0.2;
              batches.f.at(
                Math.sin(angle) * radius,
                0,
                Math.cos(angle) * radius,
                () => {
                  batches.paint.box(0, 0, 0, width, height, depth, wrapColours[k % 5]);
                  batches.goods.box(
                    0,
                    0.001,
                    0,
                    width + 0.008,
                    height + 0.006,
                    0.035,
                    k % 2 ? '#c9a24a' : '#b3202a',
                  );
                  batches.goods.box(
                    0,
                    0.001,
                    0,
                    0.035,
                    height + 0.008,
                    depth + 0.008,
                    k % 2 ? '#c9a24a' : '#b3202a',
                  );
                  for (const side of [-1, 1])
                    batches.goods.sph(
                      side * 0.035,
                      height + 0.025,
                      0,
                      0.04,
                      0.018,
                      0.02,
                      k % 2 ? '#c9a24a' : '#b3202a',
                      6,
                      4,
                    );
                },
                presentRandom() * 6.283,
              );
            }
          }
          light.add(blockX, blockZ, 13, AMBER, 0.75);
          circle(blockX, blockZ, 2.2);
          circle(blockX, blockZ, 1);
          // Market stalls, as [x, z, facing, kind]
          [
            [-11, -11, 0, 0],
            [-4, -12.5, 0, 1],
            [4, -12.5, 0, 2],
            [11, -11, 0, 0],
            [-13.5, 0, Math.PI / 2, 2],
            [13.5, 1, -Math.PI / 2, 1],
          ].forEach(([x, z, ry, kind]) => {
            batches.f.at(
              x,
              0,
              z,
              () => {
                stall(batches, random, kind, { glow: addGlow });
                const front = batches.world(0, 0, 1.2),
                  standSpot = batches.world(0, 0, -0.25);
                light.add(front.x, front.z, 6, WARM, 0.7);
                town.stalls.push({ x: standSpot.x, z: standSpot.z, ry });
              },
              ry,
            );
            ry ? box(blockX + x, blockZ + z, 1.7, 3.1) : box(blockX + x, blockZ + z, 3.1, 1.7);
          });
          // Chestnut brazier
          batches.f.at(8.5, 0, 9, () => {
            batches.paint.lathe(
              0,
              0,
              [
                [0.28, 0],
                [0.3, 0.7],
                [0.42, 0.8],
                [0.42, 0.92],
                [0.3, 0.9],
                [0, 0.88],
              ],
              '#2a2a2e',
              12,
            );
            for (let k = 0; k < 16; k++)
              batches.goods.sph(
                Math.cos(k * 2.4) * 0.1 * Math.sqrt(k),
                0.92,
                Math.sin(k * 2.4) * 0.1 * Math.sqrt(k) * 0.7,
                0.05,
                0.04,
                0.05,
                k % 3 ? '#5a2a14' : [3.4, 0.9, 0.15],
                6,
                4,
              );
            addGlow(0, 1, 0, 1);
          });
          light.add(blockX + 8.5, blockZ + 9, 6, [255, 120, 40], 0.7);
          circle(blockX + 8.5, blockZ + 9, 0.5);
          town.places.brazier = { x: blockX + 8.5, z: blockZ + 9 };
          // Benches
          for (const [x, z, ry] of [
            [-7, 12, Math.PI],
            [7, 14, Math.PI],
            [-12, 8, Math.PI / 2],
          ]) {
            batches.f.at(
              x,
              0,
              z,
              () => {
                for (const s of [-0.75, 0.75]) {
                  batches.paint.box(s, 0, 0, 0.06, 0.45, 0.5, '#1a1a1e');
                  batches.paint.box(s, 0.45, -0.24, 0.06, 0.5, 0.05, '#1a1a1e');
                }
                for (let k = 0; k < 4; k++)
                  batches.wood.box(0, 0.45, -0.18 + k * 0.13, 1.8, 0.04, 0.1, '#5a3a20', '');
                for (let k = 0; k < 3; k++)
                  batches.wood.box(0, 0.6 + k * 0.13, -0.24, 1.8, 0.1, 0.04, '#5a3a20', '');
              },
              ry,
            );
            circle(blockX + x, blockZ + z, 0.7);
          }
          // Lantern posts
          for (const [x, z] of [
            [-5.5, 7.5],
            [0.2, 7.7],
          ]) {
            batches.wood.cyl(x, 0, z, 0.035, 0.028, 2.05, '#4a3220', 7);
            batches.f.at(x, 2.05, z, () => {
              batches.paint.box(0, 0, 0, 0.24, 0.03, 0.24, '#1a1a1e', '');
              batches.goods.box(0, 0.03, 0, 0.17, 0.25, 0.17, [2.6, 1.45, 0.5], '');
              for (const side of [-1, 1])
                for (const corner of [-1, 1])
                  batches.paint.bar(
                    [side * 0.095, 0.03, corner * 0.095],
                    [side * 0.095, 0.29, corner * 0.095],
                    0.01,
                    '#1a1a1e',
                    4,
                  );
              batches.paint.box(0, 0.28, 0, 0.26, 0.1, 0.26, '#1a1a1e', 'b', 0.09);
            });
            addGlow(x, 2.2, z, 0.9);
            light.add(blockX + x, blockZ + z, 5, WARM, 0.42);
            circle(blockX + x, blockZ + z, 0.1);
          } // the carol singers' lanterns
          town.places.square = { x: blockX, z: blockZ };
        });
      else if (special === 'church')
        batches.f.at(blockX, 0.14, blockZ, () => {
          const brickBatch = batches.brick,
            paintBatch = batches.paint,
            stone = '#a89c88',
            naveHeight = 8.5; // nave runs along x with the tower at the west end
          // Nave: walls, roof and gables, then windows and buttresses
          batches.f.at(3, 0, -3, () => {
            paintBatch.box(0, 0, 0, 20, naveHeight, 10, stone, 'bt');
            for (const side of [-1, 1]) {
              batches.slate.quad(
                side > 0 ? [-10.3, naveHeight - 0.3, 5.5] : [10.3, naveHeight - 0.3, -5.5],
                side > 0 ? [10.3, naveHeight - 0.3, 5.5] : [-10.3, naveHeight - 0.3, -5.5],
                side > 0 ? [10.3, naveHeight + 5.5, 0] : [-10.3, naveHeight + 5.5, 0],
                side > 0 ? [-10.3, naveHeight + 5.5, 0] : [10.3, naveHeight + 5.5, 0],
                '#5c5f6e',
              );
              paintBatch.tri(
                side > 0 ? [10, naveHeight, 5] : [-10, naveHeight, -5],
                side > 0 ? [10, naveHeight, -5] : [-10, naveHeight, 5],
                [side * 10, naveHeight + 5.3, 0],
                stone,
              );
            }
            for (const side of [-1, 1])
              for (let k = 0; k < 5; k++)
                batches.f.at(
                  -8 + k * 4,
                  0,
                  side * 5,
                  () => {
                    batches.win.quad(
                      [-0.7, 2.2, 0.03],
                      [0.7, 2.2, 0.03],
                      [0.7, 5.6, 0.03],
                      [-0.7, 5.6, 0.03],
                      [1.25, 1.1, 1],
                      winUV(7),
                    );
                    batches.win.tri(
                      [-0.7, 5.6, 0.03],
                      [0.7, 5.6, 0.03],
                      [0, 6.7, 0.03],
                      [1.1, 0.7, 0.35],
                    );
                    for (const side of [-1, 1]) {
                      paintBatch.box(side * 0.82, 2, 0.12, 0.2, 3.7, 0.26, TRIM_COLOUR, 'k');
                      paintBatch.bar([side * 0.82, 5.6, 0.12], [0, 7, 0.12], 0.12, TRIM_COLOUR, 6);
                      paintBatch.box(side * 2, 0, 0.4, 0.7, 6, 0.8, stone, 'kb', 0.1);
                    }
                    paintBatch.box(0, 1.9, 0.14, 1.9, 0.16, 0.3, TRIM_COLOUR, 'k');
                    const lightSpot = batches.world(0, 0, 2);
                    light.add(lightSpot.x, lightSpot.z, 4.5, [230, 150, 130], 0.3);
                  },
                  side > 0 ? 0 : Math.PI,
                );
          });
          // Tower: clock faces, spire, door
          batches.f.at(-10, 0, -3, () => {
            const towerHeight = 17;
            paintBatch.box(0, 0, 0, 6.4, towerHeight, 6.4, stone, 'bt');
            for (const face of [0, 1, 2, 3])
              batches.f.at(
                0,
                0,
                0,
                () => {
                  for (const x of [-3.2, 3.2])
                    paintBatch.box(x, 0, 3.2, 0.8, towerHeight + 0.6, 0.8, TRIM_COLOUR, 'b', 0.08);
                  paintBatch.box(0, 8.5, 3.25, 6.8, 0.3, 0.3, TRIM_COLOUR, 'k');
                  paintBatch.box(0, towerHeight - 0.3, 3.25, 7, 0.4, 0.4, TRIM_COLOUR, 'k');
                  for (const x of [-1, 1]) {
                    batches.win.quad(
                      [x - 0.5, 12.4, 3.24],
                      [x + 0.5, 12.4, 3.24],
                      [x + 0.5, 15.4, 3.24],
                      [x - 0.5, 15.4, 3.24],
                      [0.5, 0.33, 0.16],
                      winUV(5),
                    );
                    paintBatch.box(x, 15.4, 3.3, 1.3, 0.2, 0.2, TRIM_COLOUR, 'k');
                  }
                  batches.f.at(0, 10.4, 3.3, () => {
                    batches.goods.grid(
                      24,
                      1,
                      (u, v) => {
                        const radius = v ? 0 : 1.15;
                        return [Math.sin(u * 6.283) * radius, -Math.cos(u * 6.283) * radius, 0.02];
                      },
                      [1.25, 1.05, 0.75],
                    );
                    for (let k = 0; k < 12; k++)
                      batches.goods.at(
                        0,
                        0,
                        0.04,
                        () => batches.goods.box(0, 0.86, 0, 0.07, 0.2, 0.02, '#0c0a08', 'k'),
                        0,
                        0,
                        (k * Math.PI) / 6,
                      );
                    batches.goods.at(
                      0,
                      0,
                      0.06,
                      () => batches.goods.box(0, 0, 0, 0.07, 0.85, 0.02, '#0c0a08', 'k'),
                      0,
                      0,
                      -0.3,
                    );
                    batches.goods.at(
                      0,
                      0,
                      0.06,
                      () => batches.goods.box(0, 0, 0, 0.09, 0.55, 0.02, '#0c0a08', 'k'),
                      0,
                      0,
                      2.1,
                    );
                  });
                },
                (face * Math.PI) / 2,
              );
            batches.slate.lathe(
              0,
              0,
              [
                [4.4, towerHeight],
                [3.4, towerHeight + 1.6],
                [1.6, towerHeight + 8],
                [0.08, towerHeight + 15],
                [0, towerHeight + 15],
              ],
              '#6d7080',
              8,
            );
            paintBatch.bar([0, towerHeight + 15, 0], [0, towerHeight + 17, 0], 0.05, '#d8a83c');
            paintBatch.box(0, towerHeight + 16.2, 0, 0.9, 0.1, 0.1, '#d8a83c', '');
            door(batches, random, 0, 3.22, '#4d1519');
            batches.win.quad(
              [-0.5, 2.3, 3.3],
              [0.5, 2.3, 3.3],
              [0.5, 2.74, 3.3],
              [-0.5, 2.74, 3.3],
              [1.4, 1, 0.55],
              winUV(3),
            );
            const lightSpot = batches.world(0, 0, 5);
            light.add(lightSpot.x, lightSpot.z, 6, WARM, 0.6);
          });
          // Churchyard: graves and bare trees
          box(blockX + 3, blockZ - 3, 21.8, 11.8);
          box(blockX - 10, blockZ - 3, 7, 7);
          for (let k = 0; k < 26; k++) {
            const x = -1 + (k % 9) * 1.9 + (random() - 0.5) * 0.5,
              z = 6.6 + Math.floor(k / 9) * 2.9,
              graveHeight = 0.7 + random() * 0.5;
            batches.f.at(
              x,
              0,
              z,
              () => {
                paintBatch.box(0, -0.1, 0, 0.62, graveHeight, 0.14, '#8a867c', '', 0.01);
                if (random() < 0.4) {
                  paintBatch.box(0, graveHeight - 0.1, 0, 0.12, 0.5, 0.1, '#8a867c');
                  paintBatch.box(0, graveHeight + 0.12, 0, 0.4, 0.12, 0.1, '#8a867c', '');
                } else paintBatch.sph(0, graveHeight - 0.1, 0, 0.3, 0.2, 0.07, '#8a867c', 10, 5);
              },
              (random() - 0.5) * 0.3,
              (random() - 0.5) * 0.16,
              (random() - 0.5) * 0.16,
            );
            circle(blockX + x, blockZ + z, 0.35);
          }
          bareTree(batches, random, -14, 12, 8);
          circle(blockX - 14, blockZ + 12, 0.35);
          bareTree(batches, random, 15, -13.5, 7);
          circle(blockX + 15, blockZ - 13.5, 0.35);
          bareTree(batches, random, -14.5, -14, 7);
          circle(blockX - 14.5, blockZ - 14, 0.35);
          town.places.church = { x: blockX - 10, z: blockZ + 2.4 };
        });
      else
        batches.f.at(blockX, 0.14, blockZ, () => {
          // park and pond
          const paintBatch = batches.paint;
          // Railings, with a gap in the middle of each side
          for (const side of [-1, 1])
            for (const axis of [0, 1])
              for (let along = -16.5; along <= 16.5; along += 0.3)
                if (Math.abs(along) > 1.8) {
                  const [x, z] = axis ? [side * 16.6, along] : [along, side * 16.6];
                  paintBatch.box(x, 0, z, 0.03, 1.1, 0.03, '#15151a', 'b');
                  if (Math.round(along / 0.3) % 8 === 0) {
                    paintBatch.box(x, 0, z, 0.12, 1.3, 0.12, '#15151a', 'b');
                    paintBatch.sph(x, 1.36, z, 0.08, 0.08, 0.08, '#15151a', 6, 5);
                  }
                }
          for (const side of [-1, 1])
            for (const half of [-1, 1]) {
              paintBatch.box(half * 9.2, 1, side * 16.6, 14.8, 0.05, 0.05, '#15151a', '');
              paintBatch.box(side * 16.6, 1, half * 9.2, 0.05, 0.05, 14.8, '#15151a', '');
              box(blockX + half * 9.2, blockZ + side * 16.6, 14.8, 0.3);
              box(blockX + side * 16.6, blockZ + half * 9.2, 0.3, 14.8);
            }
          // Trees round the park
          for (let k = 0; k < 11; k++) {
            const angle = (k / 11) * 6.283 + 0.3,
              radius = 13.6 + random() * 1.4,
              x = Math.cos(angle) * radius,
              z = Math.sin(angle) * radius;
            if (Math.abs(x) < 2 || Math.abs(z) < 2) continue;
            bareTree(batches, random, x, z, 6 + random() * 2.5);
            circle(blockX + x, blockZ + z, 0.3);
          }
          // Snow edge round the pond
          paintBatch.loft(
            [
              [-10.4, 0.06, 0, 0.3],
              [-7, 0.08, 5.5, 0.35],
              [0, 0.07, 7.6, 0.3],
              [7, 0.08, 5.5, 0.35],
              [10.4, 0.06, 0, 0.3],
              [7, 0.08, -5.5, 0.35],
              [0, 0.07, -7.6, 0.3],
              [-7, 0.08, -5.5, 0.35],
              [-10.4, 0.06, 0, 0.3],
            ],
            '#dfe6f5',
            8,
            { sub: 6, right: [0, 1, 0] },
          );
          // Snowman
          batches.f.at(
            -11.5,
            0,
            9.5,
            () => {
              const snowColour = '#e6ebf6';
              paintBatch.sph(0, 0.5, 0, 0.6, 0.55, 0.6, snowColour, 14, 10);
              paintBatch.sph(0, 1.25, 0, 0.42, 0.4, 0.42, snowColour, 14, 10);
              paintBatch.sph(0, 1.8, 0, 0.28, 0.27, 0.28, snowColour, 12, 9);
              paintBatch.loft(
                [
                  [0, 1.8, 0.26, 0.035],
                  [0, 1.79, 0.5, 0.005],
                ],
                '#e07a1e',
                6,
              );
              for (const [x, y, z] of [
                [-0.1, 1.88, 0.25],
                [0.1, 1.88, 0.25],
                [0, 1.35, 0.41],
                [0, 1.15, 0.41],
              ])
                paintBatch.sph(x, y, z, 0.03, 0.03, 0.03, '#0c0c10', 6, 5);
              paintBatch.lathe(
                0,
                0,
                [
                  [0.34, 2],
                  [0.34, 2.03],
                  [0.2, 2.04],
                  [0.21, 2.4],
                  [0, 2.4],
                ],
                '#17151a',
                14,
              );
              for (const s of [-1, 1])
                paintBatch.bar([s * 0.35, 1.35, 0], [s * 0.95, 1.7, 0.1], 0.02, '#2a211c');
              paintBatch.lathe(
                0,
                0,
                [
                  [0.33, 1.52],
                  [0.36, 1.6],
                  [0.3, 1.66],
                ],
                '#a31621',
                14,
              );
            },
            0.7,
          );
          circle(blockX - 11.5, blockZ + 9.5, 0.7);
          // Pond-side lamps
          for (const x of [-6, 6])
            for (const side of [-1, 1]) {
              const lampSpot = [x, side * 9];
              paintBatch.cyl(lampSpot[0], 0, lampSpot[1], 0.05, 0.04, 1.7, '#1a1a1e', 6);
              batches.goods.sph(
                lampSpot[0],
                1.8,
                lampSpot[1],
                0.12,
                0.15,
                0.12,
                [3, 1.7, 0.6],
                8,
                6,
              );
              halos.push([blockX + lampSpot[0], 1.95, blockZ + lampSpot[1], 1, 1]);
              light.add(blockX + lampSpot[0], blockZ + lampSpot[1], 8, WARM, 0.6);
              circle(blockX + lampSpot[0], blockZ + lampSpot[1], 0.12);
            }
          town.places.pond = { x: blockX, z: blockZ, rx: 10, rz: 7.3 };
        });
      finish(batches);
      await progress(0.18 + (++done / total) * 0.6);
    }
  // the edge of town: houses on three sides, the river on the fourth
  for (let k = 0; k < N; k++)
    for (const [x, z, ry] of [
      [blockAt(k), -EDGE, 0],
      [-EDGE, blockAt(k), Math.PI / 2],
      [EDGE, blockAt(k), -Math.PI / 2],
    ]) {
      const batches = newBatchSet();
      row(batches, x, z, ry, P, 10, 0.35, false);
      finish(batches);
      if (k % 2) await progress(0.18 + (++done / total) * 0.6);
    }
  {
    // River side: the embankment wall and ships
    const batches = newBatchSet(),
      paintBatch = batches.paint;
    for (const s of [-1, 1])
      for (const end of [-1, 1]) batches.f.at(s * 156, 0.14, end * -156, () => {}, 0);
    for (let x = -156; x < 156; x += 6) {
      paintBatch.box(x + 3, 0, EDGE + 0.4, 6, 1.05, 0.5, '#8f897d');
      paintBatch.box(x + 3, 1.05, EDGE + 0.4, 6.1, 0.14, 0.7, '#a49d8f', '');
      paintBatch.box(x, 0, EDGE + 0.4, 0.7, 1.45, 0.8, '#a49d8f', 'b', 0.06);
    }
    for (const [x, z, ry, scale] of [
      [-70, 185, 0.5, 1],
      [48, 200, -0.4, 1.25],
      [118, 178, 1.2, 0.9],
    ])
      batches.f.at(
        x,
        -2.6,
        z,
        () => {
          // ships at anchor
          paintBatch.loft(
            [
              [0, 1.6, -9, 0.3, 0.4],
              [0, 1.1, -7, 2, 1.6],
              [0, 0.9, 0, 2.5, 1.9],
              [0, 1.1, 7, 1.7, 1.7],
              [0, 2, 10.5, 0.15, 0.4],
            ],
            '#1d1512',
            12,
          );
          paintBatch.box(0, 2.4, 0, 3.6, 0.3, 14, '#3a2818', '');
          for (const [z, mastHeight] of [
            [-5, 13],
            [0, 17],
            [5.5, 14],
          ]) {
            paintBatch.cyl(0, 2, z, 0.2, 0.08, mastHeight, '#2a1d14', 7);
            for (const y of [0.5, 0.72, 0.9]) {
              paintBatch.bar(
                [-3.6 * (1.4 - y), 2 + mastHeight * y, z],
                [3.6 * (1.4 - y), 2 + mastHeight * y, z],
                0.08,
                '#2a1d14',
                5,
              );
              paintBatch.sph(
                0,
                2 + mastHeight * y + 0.12,
                z,
                3.1 * (1.4 - y),
                0.16,
                0.16,
                '#8a8272',
                8,
                5,
              );
            }
            for (const side of [-1, 1])
              for (const offset of [-1.3, 0, 1.3])
                paintBatch.bar(
                  [side * 2.3, 2.6, z + offset],
                  [0, 2 + mastHeight * 0.75, z],
                  0.02,
                  '#1a1410',
                  3,
                );
          }
          paintBatch.bar([0, 3, 10], [0, 5.5, 15], 0.12, '#2a1d14');
          batches.goods.box(0, 3.4, -8.4, 0.3, 0.4, 0.3, [4, 2.4, 0.9], '');
        },
        ry,
        0,
        0,
        scale,
      );
    finish(batches);
    // Walls round the edge of town
    box(0, EDGE + 0.5, 320, 1);
    box(0, -EDGE - 1, 320, 2.6);
    box(-EDGE - 1, 0, 2.6, 320);
    box(EDGE + 1, 0, 2.6, 320);
  }
  await progress(0.8);

  /* streets, pavements, river, ice */
  /** A level plane at (x, y, z) with world-scaled texture coordinates. */
  const flatPlane = (width, depth, material, x, y, z, segments = 1) => {
    const geometry = new THREE.PlaneGeometry(width, depth, segments, segments).rotateX(
        -Math.PI / 2,
      ),
      positions = geometry.attributes.position,
      uvs = geometry.attributes.uv;
    for (let k = 0; k < positions.count; k++)
      uvs.setXY(k, (positions.getX(k) + x) / 2, (positions.getZ(k) + z) / 2);
    geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(
        new Uint8Array(positions.count * 4).map((_, k) => (k % 4 === 3 ? 16 : 255)),
        4,
        true,
      ),
    );
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = !low;
    scene.add(mesh);
    return mesh;
  };
  // snow lies deepest in the joints, and piles up or wears thin with the weather
  const road = surfaceMaterial(
    { roughness: 0.4 },
    {
      scan: scans.cobble,
      wet: 1,
      sparkle: true,
      snow: ({ n1: broadNoise, n2: fineNoise, W: worldPosition, h: surfaceHeight }) => {
        const offsetX = abs(mod(worldPosition.x.add(24), 48).sub(24)),
          offsetZ = abs(mod(worldPosition.z.add(24), 48).sub(24)),
          fromStreetCentre = min(offsetX, offsetZ);
        return smoothstep(
          0.5,
          0.78,
          broadNoise
            .mul(0.75)
            .add(fineNoise.mul(0.28))
            .add(0.14)
            .add(smoothstep(2.7, 4, fromStreetCentre).mul(0.6))
            .sub(
              smoothstep(0.12, 0.5, abs(abs(fromStreetCentre.sub(2)).sub(0.72)))
                .oneMinus()
                .mul(0.55),
            )
            .add(U.cover.sub(0.4).mul(0.5))
            .sub(surfaceHeight.sub(0.45).mul(0.42)),
        );
      },
    },
  );
  flatPlane(SPANX, SPANX, road, 0, 0, 0);
  // Pavement material, shared by all the raised pavements
  const path = surfaceMaterial(
    { roughness: 0.6 },
    {
      scan: scans.flag,
      wet: 1,
      sparkle: true,
      snow: ({ n1: broadNoise, n2: fineNoise, W: worldPosition, h: surfaceHeight }) => {
        const fromBlockCentre = max(
          abs(mod(worldPosition.x, 48).sub(24)),
          abs(mod(worldPosition.z, 48).sub(24)),
        );
        return smoothstep(
          0.42,
          0.72,
          broadNoise
            .mul(0.62)
            .add(fineNoise.mul(0.3))
            .add(
              smoothstep(16.6, 17.4, fromBlockCentre)
                .mul(smoothstep(17.3, 18.1, fromBlockCentre).oneMinus())
                .mul(0.3),
            )
            .add(smoothstep(14, 17, fromBlockCentre).oneMinus().mul(0.32))
            .add(U.cover.sub(0.4).mul(0.5))
            .sub(surfaceHeight.sub(0.5).mul(0.24)),
        );
      },
    },
  );
  {
    const frame = new Frame(),
      batch = new Batch(frame); // raised pavements with kerbs
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        batch.box(blockAt(i), 0, blockAt(j), WALK * 2 - 0.5, 0.14, WALK * 2 - 0.5, '#ffffff');
        for (const s of [-1, 1]) {
          batch.box(blockAt(i), 0, blockAt(j) + s * (WALK - 0.12), WALK * 2, 0.15, 0.26, '#bdb8ae');
          batch.box(blockAt(i) + s * (WALK - 0.12), 0, blockAt(j), 0.26, 0.15, WALK * 2, '#bdb8ae');
        }
      }
    // Pavements along the edge of town
    const outer = EDGE + 4;
    batch.box(0, 0, -outer + 0.5, 316, 0.14, 13, '#ffffff');
    batch.box(-outer + 0.5, 0, 0, 13, 0.14, 316, '#ffffff');
    batch.box(outer - 0.5, 0, 0, 13, 0.14, 316, '#ffffff');
    batch.box(0, 0, EDGE - 1.2, 316, 0.14, 3.6, '#ffffff');
    const mesh = new THREE.Mesh(batch.geometry(), path);
    mesh.receiveShadow = !low;
    scene.add(mesh);
  }
  const banks = new Batch(); // shovelled snow along the kerbs
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      for (let side = 0; side < 4; side++)
        for (let along = -17; along < 17; along += 5.6)
          if (random() < 0.62) {
            const length = 1.6 + random() * 2.6,
              height = 0.12 + random() * 0.22,
              start = along + random() * 2;
            banks.at(
              blockAt(i),
              0,
              blockAt(j),
              () =>
                banks.grid(
                  low ? 9 : 16,
                  low ? 5 : 8,
                  (x, y) => {
                    // low lumpy heaps with a ragged edge
                    const along = start + (x - 0.5) * length,
                      taper = 1 - (2 * x - 1) ** 2,
                      across = 1 - 2 * y,
                      lump =
                        Math.sin(along * 3.1 + start) * 0.5 +
                        Math.sin(along * 7.3 + across * 2.6 + start * 3) * 0.3 +
                        Math.sin(across * 5 + along * 4.7) * 0.2;
                    return [
                      along,
                      -0.03 +
                        height * taper ** 0.6 * (1 - across * across) ** 0.8 * (1 + lump * 0.38),
                      WALK +
                        0.34 +
                        across *
                          (0.13 + 0.32 * taper ** 0.5 + 0.07 * Math.sin(along * 5.3 + start * 2)),
                    ];
                  },
                  '#ffffff',
                  { open: true },
                ),
              (side * Math.PI) / 2,
            );
          }
  {
    // heaps where the pavements and the square have been cleared
    const heapRandom = rng(77),
      heap = (x, z, radius, height) => {
        const phase = heapRandom() * 9;
        banks.at(
          x,
          0,
          z,
          () =>
            banks.grid(
              low ? 12 : 22,
              low ? 5 : 9,
              (u, v) => {
                const angle = -u * 6.283,
                  reach =
                    radius *
                    v *
                    (1 + 0.16 * Math.sin(angle * 3 + phase) + 0.09 * Math.sin(angle * 5 - phase)),
                  X = Math.sin(angle) * reach,
                  Z = Math.cos(angle) * reach * 0.72;
                return [
                  X,
                  -0.04 +
                    height *
                      (1 - v * v) ** 1.15 *
                      (1 + 0.16 * Math.sin(X * 6 + phase) + 0.13 * Math.sin(Z * 8 - phase)),
                  Z,
                ];
              },
              '#ffffff',
            ),
          heapRandom() * 3,
        );
        circle(x, z, radius * 0.55);
      };
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++)
        for (let side = 0; side < 4; side++)
          if (heapRandom() < 0.55) {
            const along = (heapRandom() < 0.5 ? -1 : 1) * (5 + heapRandom() * 9),
              fromCentre = (WALK + 0.15) * (side < 2 ? 1 : -1);
            heap(
              blockAt(i) + (side % 2 ? fromCentre : along),
              blockAt(j) + (side % 2 ? along : fromCentre),
              0.75 + heapRandom() * 0.3,
              0.5 + heapRandom() * 0.35,
            );
          }
    const { x, z } = town.places.square;
    for (const [offsetX, offsetZ, radius] of [
      [-7.6, -13.6, 1.3],
      [7.6, -13.8, 1.5],
      [-14.4, 5.2, 1.4],
      [14.6, 6.4, 1.3],
      [-14.6, -5.4, 1.6],
      [3.6, 15.6, 1.2],
    ])
      heap(x + offsetX, z + offsetZ, radius, radius * 0.62);
  }
  // Banks and heaps become one mesh
  const bankMesh = new THREE.Mesh(
    banks.geometry(),
    surfaceMaterial({}, { snow: () => float(1), sparkle: true }),
  );
  bankMesh.receiveShadow = !low;
  scene.add(bankMesh);
  // The river
  const water = new THREE.MeshStandardMaterial({
    color: '#0c1420',
    roughness: 0.16,
    metalness: 0.3,
    normalMap: U.snowTex.value,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });
  flatPlane(700, 260, water, 0, -2.6, EDGE + 131);
  town.water = water;
  // The frozen pond
  const [pondI, pondJ] = SPECIAL.park,
    ice = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(10.2, 1, 7.5),
      lit(
        { color: '#7c97b4', roughness: 0.12, metalness: 0.1 },
        {
          wet: 1,
          sparkle: true,
          snow: ({ n1, n2 }) =>
            smoothstep(0.55, 0.85, n1.mul(0.6).add(n2.mul(0.5)).add(U.cover.sub(0.4).mul(0.3))).mul(
              0.7,
            ),
        },
      ),
    );
  ice.position.set(blockAt(pondI), 0.17, blockAt(pondJ));
  scene.add(ice);

  /* street lamps */
  const spots = [];
  // A lamp's `to` is set once it is told to light, `on` rises from 0 to 1. block is -1 on the embankment
  const addLamp = (x, z, ry, block) => {
    spots.push([x, z, ry]);
    town.lamps.push({ x, z, ry, block, on: 0, to: 0 });
    circle(x, z, 0.16);
  };
  // Eight lamps round every block, then a row along the river
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      for (const [dx, dz, ry] of [
        [-9, -19.5, 0],
        [9, -19.5, 0],
        [19.5, -9, 1],
        [19.5, 9, 1],
        [9, 19.5, 0],
        [-9, 19.5, 0],
        [-19.5, 9, 1],
        [-19.5, -9, 1],
      ])
        addLamp(blockAt(i) + dx, blockAt(j) + dz, ry, i * N + j);
  for (let x = -132; x <= 132; x += 24) addLamp(x, EDGE - 0.4, 0, -1);
  // The lamp post, built once and instanced
  const lampBatch = Object.assign(new Batch(), { q: low ? 0.6 : 1 }),
    iron = '#16181c';
  lampBatch.lathe(
    0,
    0,
    [
      [0.2, 0],
      [0.2, 0.12],
      [0.13, 0.18],
      [0.11, 0.55],
      [0.14, 0.6],
      [0.075, 0.68],
      [0.06, 1.6],
      [0.085, 1.66],
      [0.06, 1.72],
      [0.045, 2.85],
      [0.09, 2.92],
      [0.05, 3],
      [0.12, 3.08],
    ],
    iron,
    12,
    { wave: (a, v) => 0.06 * Math.cos(a * 8) * (v < 0.8) },
  );
  lampBatch.bar([-0.42, 2.7, 0], [0.42, 2.7, 0], 0.02, iron, 6);
  lampBatch.sph(-0.44, 2.7, 0, 0.04, 0.04, 0.04, iron, 6, 5);
  lampBatch.sph(0.44, 2.7, 0, 0.04, 0.04, 0.04, iron, 6, 5);
  for (const s of [-1, 1])
    for (const q of [-1, 1])
      lampBatch.bar([s * 0.11, 3.08, q * 0.11], [s * 0.19, 3.6, q * 0.19], 0.014, iron, 4);
  lampBatch.box(0, 3.58, 0, 0.46, 0.05, 0.46, iron, '');
  lampBatch.box(0, 3.63, 0, 0.42, 0.2, 0.42, iron, 'b', 0.15);
  lampBatch.sph(0, 3.9, 0, 0.05, 0.08, 0.05, iron, 6, 5);
  // Posts and their glass
  const posts = new THREE.InstancedMesh(lampBatch.geometry(), materials.paint, spots.length),
    glassBatch = new Batch();
  glassBatch.box(0, 3.1, 0, 0.24, 0.48, 0.24, '#ffffff', '', -0.07);
  const panes = new THREE.InstancedMesh(
      glassBatch.geometry(),
      new THREE.MeshBasicMaterial(),
      spots.length,
    ),
    matrix = new THREE.Matrix4();
  spots.forEach(([x, z, ry], index) => {
    matrix.makeRotationY((ry * Math.PI) / 2).setPosition(x, 0.14, z);
    posts.setMatrixAt(index, matrix);
    panes.setMatrixAt(index, matrix);
    panes.setColorAt(index, new THREE.Color(0.05, 0.06, 0.09));
  });
  posts.castShadow = !low;
  posts.frustumCulled = panes.frustumCulled = false;
  scene.add(posts, panes);

  /* glow sprites, chimney smoke, snowfall */
  // Halos: the ones gathered so far, then one per lamp, unlit
  const firstLampHalo = halos.length;
  for (const l of town.lamps) halos.push([l.x, 3.45, l.z, 1.7, 0]);
  const focalUniform = uniform(900),
    fogUniform = uniform(new THREE.Color()),
    viewZ = (p) => cameraViewMatrix.mul(vec4(p, 1)).z.negate(),
    put = (m) => (scene.add(m), m);
  // In cards(), at is each card's position and the second argument of the draw function runs from 0 at its centre to 1 at its rim
  const halo = put(
    cards(
      halos.flatMap((h) => h.slice(0, 3)),
      { s: [halos.map((h) => h[3]), 1], a: [halos.map((h) => h[4]), 1] },
      ({ at, s: haloSize, a: brightness }, fromCentre) => {
        const wind = windAt(at),
          flicker = varying(
            brightness.mul(exp(viewZ(at).mul(-0.012))).mul(
              sin(U.time.mul(fract(at.x.mul(7)).mul(6).add(5)).add(at.z.mul(9)))
                .mul(wind.length().mul(0.012).add(0.06))
                .add(0.93),
            ),
          );
        return {
          center: at.add(vec3(wind.x, 0, wind.y).mul(haloSize).mul(0.006)),
          size: haloSize.mul(step(0.01, brightness)),
          lift: haloSize.mul(0.3).min(0.3),
          alpha: float(1),
          color: vec3(1, 0.62, 0.27)
            .mul(
              pow(max(fromCentre.oneMinus(), 0), 2.4)
                .mul(0.34)
                .add(smoothstep(0, 0.12, fromCentre).oneMinus().mul(0.6)),
            )
            .mul(flicker),
        };
      },
      THREE.AdditiveBlending,
    ),
  );
  // Chimney smoke: seven puffs per chimney
  const smokeAt = [],
    smokeSeeds = [];
  for (let k = 0; k < smoke.length; k += 3)
    for (let q = 0; q < 7; q++) {
      smokeAt.push(smoke[k], smoke[k + 1], smoke[k + 2]);
      smokeSeeds.push(q / 7 + random() * 0.05, random());
    }
  put(
    cards(smokeAt, { q: [smokeSeeds, 2] }, ({ at, q: seed }, fromCentre) => {
      const t = fract(seed.x.add(U.time.mul(0.05))),
        drift = windAt(at).mul(t.mul(t).mul(1.5).add(t.mul(0.4))),
        centre = at.add(
          vec3(
            drift.x.add(sin(t.mul(5).add(seed.y.mul(9))).mul(0.35)),
            t.mul(6.5).div(U.gust.length().mul(0.12).add(1)),
            drift.y.add(cos(t.mul(4).add(seed.y.mul(7))).mul(0.3)),
          ),
        );
      return {
        center: centre,
        size: t.mul(3.4).add(0.7),
        color: fogUniform.mul(1.25),
        alpha: smoothstep(0.1, 1, fromCentre)
          .oneMinus()
          .mul(
            varying(
              smoothstep(0, 0.08, t)
                .mul(t.oneMinus())
                .mul(0.3)
                .mul(exp(viewZ(centre).mul(-0.011))),
            ),
          ),
      };
    }),
  );
  // the chestnut brazier: steam, and sparks
  {
    const brazier = town.places.brazier,
      // `count` cards at the brazier, each seeded with two numbers from 0 to 1
      brazierCards = (count, step) => [
        Array.from({ length: count }, () => [brazier.x, 1.02, brazier.z]).flat(),
        { q: [Array.from({ length: count }, (_, i) => [i / count, (i * step) % 1]).flat(), 2] },
      ];
    // Steam
    put(
      cards(...brazierCards(14, 0.618), ({ at, q: seed }, fromCentre) => {
        const t = fract(seed.x.add(U.time.mul(0.22))),
          drift = windAt(at).mul(t.mul(t).mul(0.9));
        return {
          center: at.add(
            vec3(drift.x.add(sin(t.mul(5).add(seed.y.mul(40))).mul(0.1)), t.mul(1.7), drift.y),
          ),
          size: t.mul(0.75).add(0.2),
          color: vec3(0.62, 0.52, 0.46),
          alpha: smoothstep(1, 0, fromCentre)
            .mul(varying(smoothstep(0, 0.12, t).mul(t.oneMinus().pow(1.5))))
            .mul(0.3),
        };
      }),
    );
    // Sparks
    put(
      cards(
        ...brazierCards(22, 0.377),
        ({ at, q: seed }, fromCentre) => {
          const t = fract(seed.x.add(U.time.mul(seed.y.mul(0.35).add(0.3)))),
            angle = seed.y.mul(60),
            drift = windAt(at).mul(t.mul(t));
          return {
            center: at.add(
              vec3(
                sin(angle)
                  .mul(0.16)
                  .add(sin(t.mul(9).add(angle)).mul(0.07))
                  .add(drift.x),
                t.mul(seed.y.mul(1.1).add(0.7)),
                cos(angle).mul(0.16).add(drift.y),
              ),
            ),
            size: t.oneMinus().mul(0.022).add(0.004),
            color: vec3(3.2, 1.1, 0.22).mul(t.oneMinus()),
            alpha: smoothstep(1, 0.3, fromCentre),
          };
        },
        THREE.AdditiveBlending,
      ),
    );
  }
  // Falling snow, wrapped in a 30 x 15 x 30 box round the camera
  const snowing = uniform(0.35),
    fallDrift = uniform(new THREE.Vector3()),
    flakeAt = [],
    flakeSeeds = [];
  for (let k = 0; k < (low ? 5000 : 13000); k++) {
    flakeAt.push(random() * 30, random() * 15, random() * 30);
    flakeSeeds.push(0.5 + random(), random() * 6.3);
  }
  town.flakes = cards(flakeAt, { q: [flakeSeeds, 2] }, ({ at, q: seed }, fromCentre) => {
    const span = vec3(30, 15, 30),
      half = vec3(15, 7.5, 15),
      time = U.time,
      shown = step(fract(seed.y.mul(7.3)), snowing),
      fall = at
        .add(
          vec3(
            sin(time.mul(0.6).add(seed.y)).mul(0.5),
            time.mul(seed.x.mul(0.5).add(0.75)).negate(),
            cos(time.mul(0.5).add(seed.y.mul(1.7))).mul(0.5),
          ),
        )
        .add(fallDrift.mul(seed.x));
    const wrapped = mod(fall.sub(cameraPosition).add(half), span)
        .sub(half)
        .add(cameraPosition)
        .toVar(),
      viewDepth = viewZ(wrapped),
      wrappedVarying = varying(wrapped),
      lean = windAt(wrapped).sub(U.gust).mul(0.5);
    return {
      center: wrapped.add(vec3(lean.x, 0, lean.y)),
      size: max(seed.x.mul(snowing.mul(0.034).add(0.03)), viewDepth.div(focalUniform))
        .min(viewDepth.mul(14).div(focalUniform))
        .mul(shown),
      color: vec3(0.5, 0.56, 0.72)
        .mul(U.moon.mul(0.3).add(0.85))
        .add(
          lightAt(wrappedVarying.xz)
            .mul(smoothstep(3, 9, wrappedVarying.y).oneMinus())
            .mul(1.6),
        ),
      alpha: smoothstep(0.3, 1, fromCentre)
        .oneMinus()
        .mul(
          varying(
            smoothstep(9, 15, viewDepth)
              .oneMinus()
              .mul(smoothstep(0.4, 1.4, viewDepth)),
          ),
        )
        .mul(0.8),
    };
  });
  put(town.flakes);

  /* sky and skyline */
  const clear = uniform(0.25),
    drift = uniform(new THREE.Vector2()),
    moonTexture = texture(moonFace(low ? 256 : 512)),
    // Sky dome: gradient, clouds, stars and moon
    skyColor = Fn(() => {
      const direction = normalize(positionLocal),
        elevation = max(direction.y, 0),
        hash = (p) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453)),
        moonDirection = U.moonDir,
        moonDot = dot(direction, moonDirection).toVar();
      const colour = blend(
          blend(vec3(0.02, 0.029, 0.058), vec3(0.009, 0.015, 0.04), smoothstep(0, 0.24, elevation)),
          vec3(0.0025, 0.005, 0.018),
          smoothstep(0.18, 0.75, elevation),
        ).toVar(),
        cloudPoint = direction.xz.div(direction.y.max(-0.1).add(0.22)),
        cloudNoise = U.noise
          .sample(cloudPoint.mul(0.1).sub(drift))
          .r.mul(0.62)
          .add(U.noise.sample(cloudPoint.mul(0.29).sub(drift.mul(1.7))).r.mul(0.38))
          .toVar();
      const threshold = blend(float(0.36), float(0.56), clear),
        cloudCover = smoothstep(threshold, threshold.add(0.34), cloudNoise)
          .mul(smoothstep(0.02, 0.2, elevation))
          .mul(blend(0.95, 0.6, clear))
          .toVar(),
        glow = pow(max(moonDot, 0), 26).toVar(),
        snowSky = clear.oneMinus().mul(0.35);
      const cloud = vec3(0.014, 0.019, 0.038).add(vec3(0.03, 0.036, 0.055).mul(snowSky)),
        edge = cloudCover.mul(cloudCover.oneMinus()).mul(4);
      colour.assign(
        blend(
          colour,
          cloud.add(vec3(0.2, 0.25, 0.36).mul(glow).mul(edge.mul(0.9).add(0.25))),
          cloudCover.mul(0.85),
        ),
      );
      // One layer of stars on a grid, `cutoff` sets how few cells have one
      const star = (grid, cutoff, size) => {
          const seed = hash(floor(grid)),
            offset = fract(grid)
              .sub(0.5)
              .add(
                vec2(fract(seed.mul(311)), fract(seed.mul(173)))
                  .sub(0.5)
                  .mul(0.5),
              );
          const brightness = fract(seed.mul(571));
          return step(cutoff, seed)
            .mul(smoothstep(0, brightness.mul(size).add(size * 0.6), offset.length()).oneMinus())
            .mul(
              sin(U.time.mul(1.7).add(seed.mul(900)))
                .mul(0.25)
                .add(0.75),
            )
            .mul(brightness.mul(brightness).mul(brightness).mul(1.5).add(0.25));
        },
        dome = vec2(atan(direction.z, direction.x), asin(direction.y)),
        milky = pow(max(float(1).sub(abs(dot(direction, vec3(0.62, 0.35, 0.7)))), 0), 7);
      const stars = star(dome.mul(70), 0.975, 0.13)
        .mul(1.3)
        .add(star(dome.mul(170), float(0.982).sub(milky.mul(0.035)), 0.24).mul(0.6));
      colour.addAssign(
        vec3(0.92, 0.95, 1)
          .mul(stars)
          .add(vec3(0.018, 0.022, 0.035).mul(milky).mul(cloudNoise.add(0.4)))
          .mul(smoothstep(0.06, 0.4, elevation))
          .mul(cloudCover.oneMinus())
          .mul(clear.mul(0.6).add(0.4))
          .mul(glow.oneMinus()),
      );
      // Moon disc and its halo
      const moonRight = normalize(cross(vec3(0, 1, 0), moonDirection)),
        moonPoint = vec2(
          dot(direction, moonRight),
          dot(direction, cross(moonDirection, moonRight)),
        ).div(0.052),
        moonTexel = moonTexture.sample(moonPoint.mul(-0.5).mul(vec2(1, -1)).add(0.5)).level(0),
        moonMask = moonTexel.a
          .mul(step(0.5, moonDot))
          .mul(step(moonPoint.length(), 0.99))
          .mul(smoothstep(0, 0.22, moonTexel.r))
          .toVar();
      const unclouded = cloudCover.mul(0.8).oneMinus();
      colour.assign(
        blend(colour, moonTexel.rgb.mul(vec3(2.1, 2.05, 1.9)), moonMask.mul(unclouded)),
      );
      colour.addAssign(
        vec3(0.3, 0.36, 0.5)
          .mul(glow.mul(0.1).add(pow(max(moonDot, 0), 260).mul(0.5)))
          .mul(cloudCover.mul(0.75).oneMinus())
          .mul(moonMask.oneMinus()),
      );
      return vec4(colour, 1);
    }),
    sky = new THREE.Mesh(
      new THREE.SphereGeometry(600, 48, 32),
      new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }),
    );
  sky.material.colorNode = skyColor();
  sky.frustumCulled = false;
  sky.renderOrder = -2;
  scene.add(sky);
  // Distant skyline: a ring of buildings and spires
  const skylineBatch = new Batch(),
    skylineRandom = rng(9);
  for (let k = 0; k < 150; k++) {
    const angle = (k / 150) * 6.283,
      radius = 245 + skylineRandom() * 40;
    if (Math.sin(angle) > 0.45 && Math.abs(Math.cos(angle)) < 0.8 && skylineRandom() < 0.25)
      continue;
    skylineBatch.at(
      Math.cos(angle) * radius,
      -2,
      Math.sin(angle) * radius,
      () => {
        const width = 9 + skylineRandom() * 10,
          height = 11 + skylineRandom() * 9;
        skylineBatch.box(0, 0, 0, width, height, 8, '#ffffff');
        skylineBatch.box(0, 0, -2, 16, 7, 6, '#ffffff');
        for (let q = 0; q < 5; q++) {
          const windowX = ((Math.floor(skylineRandom() * 5) - 2) * width) / 6,
            windowY = 3 + Math.floor((skylineRandom() * (height - 4)) / 3) * 3;
          skylineBatch.quad(
            [windowX - 0.4, windowY, 4.05],
            [windowX + 0.4, windowY, 4.05],
            [windowX + 0.4, windowY + 1.3, 4.05],
            [windowX - 0.4, windowY + 1.3, 4.05],
            [15, 11, 2.6],
          );
        }
        skylineBatch.box(0, height, 0, width, 4, 8, '#ffffff', '', 3.6);
        if (skylineRandom() < 0.5) skylineBatch.box(width * 0.3, height, 0, 1.4, 6, 1.4, '#ffffff');
        if (skylineRandom() < 0.13) {
          skylineBatch.box(0, height, 0, 5, 14, 5, '#ffffff');
          skylineBatch.lathe(
            0,
            0,
            [
              [3, height + 14],
              [0.1, height + 34],
            ],
            '#ffffff',
            6,
          );
        }
      },
      -angle + Math.PI / 2,
    );
  }
  // The great domed cathedral
  skylineBatch.at(-70, 0, -262, () => {
    skylineBatch.box(0, 0, 0, 64, 24, 30, '#ffffff');
    skylineBatch.lathe(
      0,
      0,
      [
        [15, 24],
        [15, 40],
        [16.5, 41],
        [16.5, 43],
        [15, 44],
        [14, 50],
        [11, 57],
        [6, 62],
        [2.4, 64],
        [2.4, 70],
        [0.4, 74],
        [0.3, 80],
      ],
      '#ffffff',
      24,
    );
    for (const s of [-1, 1]) {
      skylineBatch.box(s * 26, 24, 10, 9, 20, 9, '#ffffff');
      skylineBatch.lathe(
        s * 26,
        10,
        [
          [4, 44],
          [3, 50],
          [0.2, 58],
        ],
        '#ffffff',
        10,
      );
    }
  });
  const skyline = new THREE.Mesh(
    skylineBatch.geometry(),
    new THREE.MeshBasicNodeMaterial({ fog: false }),
  );
  skyline.material.colorNode = materialColor.rgb.mul(paint);
  skyline.renderOrder = -1;
  scene.add(skyline);

  /* light a lamp: brighten its glass, its halo and the ground around it */
  town.lightLamp = (lamp, instant) => {
    if (lamp.to) return;
    lamp.to = 1;
    if (instant) {
      lamp.on = 1;
      shine(lamp, 1);
      light.add(lamp.x, lamp.z, 9, WARM, 0.42);
    }
  };
  // Sets one lamp's glass and halo to a brightness from 0 to 1
  const shine = (lamp, brightness) => {
    const lampIndex = town.lamps.indexOf(lamp);
    panes.setColorAt(
      lampIndex,
      new THREE.Color(0.03 + 1.9 * brightness, 0.035 + 1.02 * brightness, 0.05 + 0.32 * brightness),
    );
    panes.instanceColor.needsUpdate = true;
    halo.geometry.attributes.a.setX(firstLampHalo + lampIndex, brightness);
    halo.geometry.attributes.a.needsUpdate = true;
  };
  // Fog colour in cloudy and clear weather
  const FOG = ['#0e1422', '#252c3e'].map((hex) => new THREE.Color(hex)),
    fog = new THREE.Color();
  skyline.material.color.set('#090d17');
  town.weather = weather;
  town.track = (x, z, ry, kind) => tracks.add(x, z, ry, kind);
  /** Moonlight follows the player and fades behind cloud. Phones get theirs in the material instead. */
  town.moonlight = (sun, hemi, pl, ambient) => {
    const moon = 0.25 + 0.75 * weather.clear;
    U.moon.value = moon;
    U.moonlit.value = 1;
    U.me.value.set(pl.x, 0, pl.z);
    sun.position.set(pl.x, 0, pl.z).addScaledVector(U.moonDir.value, 72);
    sun.target.position.set(pl.x, 0, pl.z);
    sun.intensity = low ? 0 : 0.95 * moon;
    hemi.intensity = (0.33 + 0.07 * moon + 0.08 * weather.snow) * ambient;
    scene.environmentIntensity = (0.22 + 0.08 * moon) * ambient;
  };
  /** Per frame: weather, wind, footprints, lamps coming on, which window displays show, fog and sky. focalPixels sizes the snowflakes. */
  town.update = (dt, cam, focalPixels) => {
    weather.step(dt);
    const { snow, wind } = weather,
      time = U.time.value,
      speed = wind * 6 * (1 + 0.35 * Math.sin(time * 0.37) + 0.2 * Math.sin(time * 1.13)),
      heading = 0.35 * Math.sin(time * 0.021) + 0.14 * Math.sin(time * 0.09),
      gust = U.gust.value.set(Math.cos(heading), Math.sin(heading)).multiplyScalar(speed);
    U.blown.value.addScaledVector(gust, dt);
    U.cover.value = weather.cover;
    U.wind.value = wind;
    clear.value = weather.clear;
    snowing.value = snow;
    drift.value.addScaledVector(gust, dt * 0.0003).x += dt * 0.0005;
    fallDrift.value.x += dt * gust.x;
    fallDrift.value.z += dt * gust.y;
    fallDrift.value.y -= dt * wind * 1.6;
    tracks.step(U.me.value.x, U.me.value.z, dt, snow);
    for (const lamp of town.lamps)
      if (lamp.to && lamp.on < 1) {
        const previous = lamp.on;
        lamp.on = Math.min(1, lamp.on + dt * 0.7);
        if (Math.floor(previous * 6) !== Math.floor(lamp.on * 6))
          light.add(lamp.x, lamp.z, 9, WARM, 0.07);
        shine(lamp, lamp.on * lamp.on);
      }
    for (const [mesh, x, z] of town.goods) {
      const elements = mesh.matrix.elements;
      mesh.visible =
        Math.hypot(x - cam.x, z - cam.z) < (low ? 48 : 130) &&
        elements[8] * (cam.x - elements[12]) + elements[10] * (cam.z - elements[14]) > -1.5;
    } // only from the street side
    fog.lerpColors(FOG[0], FOG[1], (1 - weather.clear) ** 2 * 0.55);
    scene.fog.color.copy(fog);
    scene.fog.density = mix(0.0125, 0.0065, weather.clear) + snow * snow * wind * 0.012;
    sky.position.set(cam.x, 0, cam.z);
    focalUniform.value = focalPixels;
    fogUniform.value.copy(fog);
    water.normalMap.offset.x = U.time.value * 0.004;
  };
  town.sky = sky;
  await progress(0.86);
  return town;
}
// Width of the ground the street plane covers
const SPANX = 316;
