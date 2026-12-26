// The town: 36 blocks on a grid, with a square, a church, a frozen pond and the river.
import * as THREE from 'three';
import { rng, pick, clamp, mix, smooth, rgb, Frame, Batch, LightMap, U, lit, cards, lightAt, paint, fbm, tier, windAt, loadScans, SPAN, SHADE_TOP, TRACK, MOON } from './geo.js';
import { christmasTree, firMaterial, loadEvergreen, prop, propMaterial, shinyMaterial, sprig } from './evergreen.js';
import { Fn, abs, asin, atan, cameraPosition, cameraViewMatrix, clamp as lim, cos, cross, dot, exp, float, floor, fract, materialColor, max, min, mix as blend, mod, normalize, parallaxDirection, positionLocal, positionWorld, pow, select, sin, smoothstep, step, texture, uniform, uniformArray, normalWorld, normalWorldGeometry, uv, varying, vec2, vec3, vec4 } from 'three/tsl';

export const N = 6, P = 48, HALF = 17, WALK = 20, EDGE = 151; // blocks, pitch, building half-width, kerb, end of town
export const blockAt = i => (i - (N - 1) / 2) * P, streetAt = k => (k - N / 2) * P;
export const SPECIAL = { square: [2, 2], church: [4, 1], park: [1, 4] };
const STREETS = ['Mincing Lane', 'Cornhill', 'Lamb Street', 'Candlewick Street', 'Threadneedle Street', 'Leadenhall Street', 'Tower Street'], LANES = ['Houndsditch', 'Aldgate', 'Bishopsgate', 'Cheapside', 'Fenchurch Street', 'Pudding Lane', 'Riverside'];
export function placeName(x, z) {
  for (const [k, n] of [['square', 'Holly Square'], ['church', 'St. Nicholas Churchyard'], ['park', 'Finsbury Pond']]) { const [i, j] = SPECIAL[k]; if (Math.abs(x - blockAt(i)) < WALK && Math.abs(z - blockAt(j)) < WALK) return n; }
  const a = Math.round(x / P), b = Math.round(z / P);
  return Math.abs(x - a * P) < Math.abs(z - b * P) ? STREETS[clamp(a + 3, 0, 6)] : LANES[clamp(b + 3, 0, 6)];
}

const SHOPS = {
  toy: ['PEABODY’S TOYS', 'THE ROCKING HORSE', 'NOAH’S ARK TOYS', 'T. MERRIWEATHER, TOYMAKER'], dress: ['MADAME DUVAL, GOWNS', 'MISS PRIMROSE, DRESSMAKER', 'SILKS & VELVETS', 'E. LARK & DAUGHTERS'],
  bake: ['CRUMB & SONS, BAKERS', 'HOT PIES & PUDDINGS', 'THE GOLDEN LOAF', 'MRS. BATCH, BAKER'], poult: ['J. DRUMMOND, POULTERER', 'GEESE & TURKEYS', 'FEATHER & CO.', 'THE PRIZE BIRD'],
  groc: ['FIGG & RAISIN, GROCERS', 'TEAS, COFFEES & SPICES', 'H. PEPPERCORN', 'ORANGES & LEMONS'], book: ['INKWELL & QUILL, BOOKS', 'BOOKS OLD & NEW', 'THE PAPER LANTERN', 'S. FOLIO, BOOKSELLER'],
  clock: ['TICK & THORNE, CLOCKS', 'A. PENDLE, WATCHMAKER', 'THE STRIKING HOUR', 'FINE TIMEPIECES'], candle: ['WAXWORTH, CHANDLER', 'CANDLES & LAMP OIL', 'THE BRIGHT WICK', 'TALLOW & SON'],
  sweet: ['SUGARPLUM & CO.', 'BONBONS & COMFITS', 'THE HUMBUG JAR', 'MISS TREACLE’S SWEETS'], hat: ['BEAVER & BRIMM, HATTERS', 'HATS & BONNETS', 'THE SILK TOPPER', 'M. FELTON, MILLINER'],
  tavern: ['THE GOOSE & GRIDIRON', 'THE LAMB & FLAG', 'THE THREE BELLS', 'THE SHIP AGROUND'], apoth: ['GALEN & MORTAR, CHEMIST', 'DR. PILLING’S REMEDIES', 'THE GREEN BOTTLE', 'APOTHECARY'],
};
const TYPES = Object.keys(SHOPS), SIGNS = [...TYPES.flatMap(t => SHOPS[t]), 'SCROOGE & MARLEY', 'CITY ASSURANCE'];
const WARM = [255, 158, 66], AMBER = [255, 178, 96];

/* ---------- Atlases ---------- */
function signAtlas() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 2048;
  const w = 1024, h = 2048 / 25, bg = ['#173026', '#4a1216', '#141b30', '#17130f', '#3b2312', '#33213f'];
  SIGNS.forEach((s, i) => {
    const x = i % 2 * w, y = Math.floor(i / 2) * h, dull = s.startsWith('SCROOGE');
    g.fillStyle = dull ? '#1b1a19' : bg[(i * 7 + (i >> 2)) % 6]; g.fillRect(x, y, w, h); g.strokeStyle = dull ? '#4a4640' : '#c79a45'; g.lineWidth = 3; g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    g.font = '600 52px "IM Fell English SC", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const m = Math.min(1, 940 / g.measureText(s).width); g.save(); g.translate(x + w / 2, y + h / 2 + 2); g.scale(m, 1); g.fillStyle = '#000a'; g.fillText(s, 3, 3); g.fillStyle = dull ? '#8d877b' : '#f0cf83'; g.fillText(s, 0, 0); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const signUV = i => { const x = i % 2 / 2, y = Math.floor(i / 2) / 25; return [x + .002, 1 - y - .0385, x + .498, 1 - y - .0015]; };
/** Window atlas, 4 by 2: curtains, candle, figure, plain, blind, tavern glass, dark, stained glass. Clear glass is left open so the room behind shows, unless solid is set. */
function windowAtlas(solid) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), W = 256, H = 384; c.width = W * 4; c.height = H * 2;
  for (let k = 0; k < 8; k++) {
    g.save(); g.translate(k % 4 * W, Math.floor(k / 4) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    const glow = g.createRadialGradient(W / 2, H * .6, 10, W / 2, H * .55, H * .7); glow.addColorStop(0, '#fff0cc'); glow.addColorStop(.5, '#e9b273'); glow.addColorStop(1, '#8a5326');
    g.fillStyle = solid && k === 6 ? '#59617a' : solid || k === 7 ? glow : 'rgba(233,178,115,.06)'; g.fillRect(0, 0, W, H);
    if (solid && k < 3) { for (const s of [0, 1]) { g.save(); if (s) { g.translate(W, 0); g.scale(-1, 1); } for (let i = 0; i < 6; i++) { g.fillStyle = ['#7c2a22', '#8f3529', '#6a221c'][i % 3]; g.beginPath(); g.moveTo(i * 13, 0); g.quadraticCurveTo(i * 12 + 14, H * .5, i * 7, H * .72); g.lineTo(i * 8, H); g.lineTo(i * 8 + 12, H); g.quadraticCurveTo(i * 12 + 30, H * .5, i * 13 + 16, 0); g.fill(); } g.restore(); } g.fillStyle = '#6a221c'; g.fillRect(0, 0, W, 34); }
    if (solid && k === 1) { g.fillStyle = '#efe6d2'; g.fillRect(W / 2 - 8, H - 90, 16, 70); g.fillStyle = '#5b3a1a'; g.fillRect(W / 2 - 26, H - 24, 52, 10); const f = g.createRadialGradient(W / 2, H - 112, 2, W / 2, H - 112, 70); f.addColorStop(0, '#fffbe8'); f.addColorStop(.25, '#ffe08acc'); f.addColorStop(1, '#ffc04000'); g.fillStyle = f; g.fillRect(0, 0, W, H); }
    if (solid && k === 2) { g.fillStyle = '#3a2114e0'; g.beginPath(); g.ellipse(W * .52, H * .47, 26, 33, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(W * .28, H); g.quadraticCurveTo(W * .3, H * .6, W * .52, H * .57); g.quadraticCurveTo(W * .75, H * .6, W * .78, H); g.fill(); g.beginPath(); g.ellipse(W * .52, H * .38, 18, 15, 0, 0, 7); g.fill(); }
    if (k === 4) { g.fillStyle = '#d9b98af0'; g.fillRect(0, 0, W, H * .48); g.fillStyle = '#8a6a40'; g.fillRect(0, H * .47, W, 6); }
    if (k === 7) { const p = ['#c02a2a', '#2a50b8', '#e0a52a', '#2c8a4a', '#7a2f98', '#e8e0c8']; for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) { g.fillStyle = p[(x * 5 + y * 3 + (x ^ y)) % 6]; g.fillRect(x * W / 6 + 3, y * H / 12 + 3, W / 6 - 6, H / 12 - 6); } g.strokeStyle = '#15110d'; g.lineWidth = 5; for (let i = 1; i < 3; i++) { g.beginPath(); g.arc(W / 2, H * .35, i * 45, 0, 7); g.stroke(); } }
    g.fillStyle = k === 7 ? '#15110d' : '#e8e2d4'; g.globalAlpha = 1;
    if (k === 5) { g.fillStyle = '#3a2412'; for (let i = -8; i < 14; i++) { g.save(); g.translate(i * 40, 0); g.rotate(.52); g.fillRect(0, -200, 5, 900); g.restore(); g.save(); g.translate(i * 40, 0); g.rotate(-.52); g.fillRect(0, -200, 5, 900); g.restore(); } }
    else if (k !== 7) { g.fillRect(W / 2 - 4, 0, 8, H); g.fillRect(0, H / 2 - 7, W, 14); g.fillRect(0, H / 4 - 3, W, 6); g.fillRect(0, H * .75 - 3, W, 6); g.fillRect(0, 0, 8, H); g.fillRect(W - 8, 0, 8, H); g.fillRect(0, 0, W, 8); g.fillRect(0, H - 10, W, 10); }
    // frost and snow in the lower corners
    if (k !== 7) for (let i = 0; i < 220; i++) { const x = Math.random() ** 2 * W * .4, y = H - Math.random() ** 2 * 60; g.fillStyle = `rgba(235,242,255,${Math.random() * .16})`; for (const X of [x, W - x]) { g.beginPath(); g.arc(X, y, 2 + Math.random() * 5, 0, 7); g.fill(); } }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** The far walls of four rooms: a hearth, a library, a supper table and a parlour with a tree. */
function roomAtlas() {
  const c = document.createElement('canvas'), g = c.getContext('2d'), S = 512; c.width = c.height = S * 2; const R = (f, x, y, w, h) => { g.fillStyle = f; g.fillRect(x, y, w, h); }, O = (f, x, y, a, b = a) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  const glow = (x, y, q, k) => { const f = g.createRadialGradient(x, y, 2, x, y, q); f.addColorStop(0, `rgba(255,214,138,${k})`); f.addColorStop(1, 'rgba(255,170,70,0)'); g.fillStyle = f; g.fillRect(0, 0, S, S); }, frame = (x, y, w, h, f) => { R('#a8792e', x - 7, y - 7, w + 14, h + 14); R(f, x, y, w, h); R('#0004', x, y + h * .6, w, h * .4); };
  const person = (x, y, s, f) => { O('#241610', x, y, 25 * s, 31 * s); g.fillStyle = f; g.beginPath(); g.moveTo(x - 66 * s, y + 210 * s); g.quadraticCurveTo(x - 60 * s, y + 42 * s, x, y + 34 * s); g.quadraticCurveTo(x + 60 * s, y + 42 * s, x + 66 * s, y + 210 * s); g.fill(); };
  ['#b8794a', '#9a7a4c', '#a86a52', '#7f8a62'].forEach((wall, k) => {
    g.save(); g.translate(k % 2 * S, (k >> 1) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); R(wall, 0, 0, S, S); for (let x = 0; x < S; x += 32) R('#00000016', x, 0, 14, S); R('#5a3420', 0, 350, S, 162); R('#7a4a2c', 0, 342, S, 10); for (let x = 20; x < S; x += 96) { g.strokeStyle = '#3a2014'; g.lineWidth = 3; g.strokeRect(x, 372, 74, 100); }
    if (k === 0) { R('#d8c8a8', 146, 236, 220, 250); R('#1a0f0a', 184, 300, 144, 186); O('#ff9a2a', 256, 440, 44, 40); O('#ffe08a', 256, 452, 24, 26); glow(256, 430, 260, .75); R('#e8dcc0', 130, 222, 252, 18); for (let x = 140; x < 376; x += 15) O(x % 2 ? '#1f4a26' : '#2b5a2c', x, 224 + Math.sin(x) * 5, 13, 9); for (const x of [172, 340]) { R('#f4ecd8', x, 180, 7, 36); O('#fff2c0', x + 3, 172, 5, 10); } frame(206, 70, 100, 116, '#3a4a3c'); O('#e0b890', 256, 112, 16, 20); R('#1a1a20', 232, 134, 48, 50); person(68, 250, .95, '#2a1a16'); }
    if (k === 1) { R('#3a2012', 40, 60, 280, 426); for (let y = 76; y < 470; y += 66) { R('#1c0f08', 52, y, 256, 54); for (let x = 56; x < 298;) { const w = 9 + (x * 7 + y) % 9, h = 36 + (x * 3 + y) % 14; R(['#7a2a22', '#28503c', '#2c3c6c', '#8a6428', '#4a2c20'][(x + y) % 5], x, y + 54 - h, w, h); x += w + 1; } } R('#4a2814', 374, 150, 76, 336); O('#f0e4c4', 412, 200, 28); R('#15100c', 410, 180, 4, 22); R('#15100c', 412, 198, 16, 4); R('#d8a83c', 409, 250, 6, 110); O('#d8a83c', 412, 366, 14); glow(340, 170, 230, .5); }
    if (k === 2) { frame(60, 90, 110, 90, '#4a5a6a'); frame(340, 80, 90, 120, '#5a3a2a'); g.strokeStyle = '#c79a45'; g.lineWidth = 5; g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 120); g.stroke(); for (const x of [206, 256, 306]) { R('#f4ecd8', x - 4, 106, 8, 26); O('#fff2c0', x, 98, 6, 12); } R('#c79a45', 200, 130, 112, 7); glow(256, 105, 280, .8); person(120, 262, .8, '#5a2430'); person(396, 256, .86, '#26304a'); R('#efe6d6', 70, 392, 372, 34); R('#d8ccb4', 70, 426, 372, 40); O('#a5601f', 256, 380, 44, 22); for (const x of [170, 340]) O('#e8e2d4', x, 392, 24, 6); }
    if (k === 3) { for (let y = 0; y < 6; y++) { g.fillStyle = y % 2 ? '#1f5230' : '#2a6038'; g.beginPath(); g.moveTo(150, 120 + y * 46); g.lineTo(150 - 34 - y * 19, 208 + y * 46); g.lineTo(150 + 34 + y * 19, 208 + y * 46); g.fill(); } for (let q = 0; q < 30; q++) { const y = 175 + q * 9.5, w = (y - 130) * .33; O(q % 3 ? '#ffe9a8' : '#c8202a', 150 + Math.sin(q * 2.4) * w, y, q % 3 ? 4 : 7); } R('#5a3a20', 132, 480, 36, 32); frame(320, 90, 130, 96, '#6a7a8a'); person(380, 270, 1, '#6a2430'); person(300, 356, .6, '#2a4a3c'); glow(170, 270, 290, .6); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** What stands between the glass and the far wall, 4 by 3: drapes, people, and a candle for the sill. */
function layerAtlas() {
  const c = document.createElement('canvas'), g = c.getContext('2d'), W = 256, H = 384; c.width = W * 4; c.height = H * 3; const oval = (f, x, y, a, b) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); }, cell = (x, y, f) => { g.save(); g.translate(x * W, y * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); f(); g.restore(); };
  [['#8f3529', '#5a1a16'], ['#2f5a44', '#17301f'], ['#a8783a', '#5c3c18'], ['#6a4468', '#35203a']].forEach(([a, b], k) => cell(k, 0, () => { // gathered drapes, tied back, under a pelmet
    for (const s of [0, 1]) { g.save(); if (s) { g.translate(W, 0); g.scale(-1, 1); } for (let i = 0; i < 9; i++) { const f = g.createLinearGradient(i * 11, 0, i * 11 + 15, 0); f.addColorStop(0, b); f.addColorStop(.55, a); f.addColorStop(1, b); g.fillStyle = f; g.beginPath(); g.moveTo(i * 11, 0); g.bezierCurveTo(i * 11 + 4, H * .4, i * 4, H * .5, i * 4, H * .64); g.bezierCurveTo(i * 5, H * .75, i * 7, H * .85, i * 7, H); g.lineTo(i * 7 + 11, H); g.bezierCurveTo(i * 7 + 10, H * .85, i * 4 + 8, H * .75, i * 4 + 7, H * .64); g.bezierCurveTo(i * 4 + 9, H * .5, i * 11 + 18, H * .4, i * 11 + 16, 0); g.fill(); } g.fillStyle = '#d8a83c'; g.fillRect(0, H * .63, 44, 9); g.restore(); }
    for (let x = 0; x < W; x += 32) { const f = g.createLinearGradient(x, 0, x + 32, 0); f.addColorStop(0, b); f.addColorStop(.5, a); f.addColorStop(1, b); g.fillStyle = f; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 32, 0); g.lineTo(x + 32, 36); g.quadraticCurveTo(x + 16, 56, x, 36); g.fill(); } }));
  const body = (x, y, q, coat, hair, skirt) => { const f = g.createLinearGradient(x - 70 * q, 0, x + 70 * q, 0); f.addColorStop(0, '#120a08'); f.addColorStop(.6, coat); f.addColorStop(1, '#e0a060'); g.fillStyle = f; g.beginPath(); g.moveTo(x - (skirt ? 92 : 58) * q, H); g.bezierCurveTo(x - 50 * q, y + 170 * q, x - 72 * q, y + 60 * q, x - 14 * q, y + 40 * q); g.lineTo(x + 14 * q, y + 40 * q); g.bezierCurveTo(x + 72 * q, y + 60 * q, x + 50 * q, y + 170 * q, x + (skirt ? 92 : 58) * q, H); g.fill(); g.fillStyle = '#a8704c'; g.fillRect(x - 11 * q, y + 20 * q, 22 * q, 26 * q); const h = g.createLinearGradient(x - 26 * q, 0, x + 26 * q, 0); h.addColorStop(0, '#6a4028'); h.addColorStop(1, '#f0c498'); oval(h, x, y, 24 * q, 31 * q); oval(hair, x - 4 * q, y - 13 * q, 27 * q, 22 * q); if (skirt) oval(hair, x - 20 * q, y - 6 * q, 13 * q, 13 * q); };
  cell(0, 1, () => body(120, 130, 1, '#2c3450', '#2a1a10')); cell(1, 1, () => body(134, 140, .95, '#7a2a3a', '#3a2212', true)); cell(2, 1, () => { body(104, 134, .95, '#3a5a44', '#5a3a1c', true); body(186, 236, .62, '#8a5a2a', '#7a4a20'); }); cell(3, 1, () => { body(92, 226, .66, '#8a3040', '#a06a2c', true); body(172, 246, .6, '#34507a', '#3a2212'); });
  cell(0, 2, () => { g.fillStyle = '#c79a45'; g.fillRect(100, H - 16, 56, 9); g.fillRect(118, H - 26, 20, 12); const f = g.createLinearGradient(118, 0, 138, 0); f.addColorStop(0, '#c8b48c'); f.addColorStop(1, '#fff4d8'); g.fillStyle = f; g.fillRect(119, H - 104, 18, 80); const q = g.createRadialGradient(128, H - 122, 2, 128, H - 122, 74); q.addColorStop(0, '#fffbe8'); q.addColorStop(.2, '#ffe08acc'); q.addColorStop(1, '#ffc04000'); g.fillStyle = q; g.fillRect(0, H - 220, W, 200); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** What the window glass mirrors: the lamps and people nearest you, fed from main.js. xyz is where they stand; w is a lamp's brightness, or a person's size (negative in skirts). */
export const mirror = { lamps: uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4())), folk: uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4())), coats: uniformArray(Array.from({ length: 6 }, () => new THREE.Vector3())) };
/** The street as seen in a pane: each line of sight bounces off the glass and finds the sky, the houses across the way, the snow, the lamps and, in shop windows, people. */
const reflection = folk => Fn(() => {
  const W = positionWorld, V = W.sub(cameraPosition), far = V.length(), warp = U.noise.sample(W.xz.add(W.y).mul(.21)).rg.sub(.5).mul(.012), N = normalize(normalWorldGeometry.add(vec3(warp.x, warp.y, warp.x))), I = V.div(far), R = I.sub(N.mul(dot(I, N).mul(2))).toVar();
  const t = float(14).div(max(dot(R, normalWorldGeometry), .02)).min(120), H = W.add(R.mul(t)).toVar(), along = select(abs(normalWorldGeometry.x).greaterThan(.5), H.z, H.x), plot = floor(along.div(7.3)), roof = fract(sin(plot.mul(12.99)).mul(4375.5)).mul(4).add(7.5), up = R.y.max(0);
  const sky = blend(vec3(.034, .043, .085), vec3(.010, .016, .048), smoothstep(0, .4, up));
  const cell = vec2(along.div(2.4), H.y.sub(.4).div(3)), q = fract(cell), lit = step(.45, fract(sin(dot(floor(cell), vec2(12.98, 78.2))).mul(4375.5))), pane = smoothstep(.27, .3, q.x).mul(smoothstep(.73, .7, q.x)).mul(smoothstep(.25, .28, q.y)).mul(smoothstep(.8, .77, q.y));
  const glow = lightAt(H.xz).mul(U.gain), brick = vec3(.035, .024, .026).add(vec3(.10, .055, .04).mul(glow).mul(exp(H.y.max(0).mul(-.3)))), house = blend(brick, blend(vec3(.05, .06, .1), vec3(.95, .55, .22), lit), pane), G = W.xz.add(R.xz.mul(W.y.div(R.y.negate().max(.001)))), snow = lightAt(G).mul(U.gain).mul(.45).add(vec3(.035, .045, .09));
  const c = select(H.y.lessThan(0), snow, blend(house, sky, smoothstep(roof, roof.add(.15), H.y))).toVar();
  for (let i = 0; i < 6; i++) { const L = mirror.lamps.element(i), to = L.xyz.sub(W), k = dot(to, R), d = cross(to, R).length(); c.addAssign(vec3(1, .6, .26).mul(exp(d.mul(d).mul(-26)).mul(6).add(exp(d.mul(-2.4)).mul(.6))).mul(L.w).mul(step(0, k))); }
  if (folk) for (let i = 0; i < folk; i++) { // simple figures, but where the real ones are, in their own colours
    const P = mirror.folk.element(i), to = P.xz.sub(W.xz), rh = R.xz, m = dot(rh, rh).max(1e-4), k = dot(to, rh).div(m), s = abs(P.w).max(.01), h = W.y.add(R.y.mul(k)).sub(P.y).div(s), x = abs(to.x.mul(rh.y).sub(to.y.mul(rh.x))).div(m.sqrt()).div(s), skirt = step(P.w, 0);
    const wide = select(h.lessThan(1.46), blend(blend(float(.17), .24, smoothstep(.2, 1.1, h)).mul(smoothstep(1.5, 1.38, h).mul(.5).add(.5)), blend(float(.42), .19, smoothstep(0, 1.05, h)), skirt), select(h.lessThan(1.75), .1, blend(float(.105), .13, skirt))), edge = smoothstep(wide.add(.025), wide, x).mul(step(.02, h)).mul(smoothstep(blend(float(1.98), 1.84, skirt), blend(float(1.95), 1.78, skirt), h)).mul(step(0, k)).mul(step(.02, s));
    const own = mirror.coats.element(i), col = select(h.lessThan(1.5), own, select(h.lessThan(1.72), vec3(.5, .3, .21), blend(vec3(.02), own.mul(.7), skirt))), light = lightAt(P.xz).mul(U.gain).mul(.55).add(vec3(.09, .1, .17)); c.assign(blend(c, col.mul(light), edge)); }
  const cos = abs(dot(I, normalWorldGeometry)), much = pow(float(1).sub(cos), 2.2).mul(.8).add(folk ? .3 : .2), seen = c.min(3).mul(much); if (!folk) return seen.mul(exp(far.mul(-.022)));
  const P = vec2(select(abs(normalWorldGeometry.x).greaterThan(.5), W.z, W.x), W.y), frost = smoothstep(.5, .02, W.y.sub(.82).add(U.noise.sample(P.mul(.33)).r.sub(.35).mul(.9))).mul(U.noise.sample(P.mul(2.6)).r.mul(.9).add(.25)); return seen.mul(frost.mul(-.7).add(1)).add(vec3(.10, .13, .19).add(lightAt(W.xz).mul(U.gain).mul(.16)).mul(frost)).mul(exp(far.mul(-.022))); // frost creeps up from the sill
})();
/** Lamplight sliding over varnish: for coaches and harness. */
export const varnish = k => Fn(() => { const I = normalize(positionWorld.sub(cameraPosition)), N = normalWorld, R = I.sub(N.mul(dot(I, N).mul(2))), sum = vec3(0).toVar(); for (let i = 0; i < 6; i++) { const L = mirror.lamps.element(i), to = L.xyz.sub(positionWorld), d = cross(to, R).length(); sum.addAssign(vec3(1, .6, .26).mul(exp(d.mul(-1.5))).mul(L.w).mul(step(0, dot(to, R)))); } const f = pow(float(1).sub(abs(dot(I, N))), 3); return sum.mul(f.mul(1.2).add(.35)).add(vec3(.10, .11, .2).mul(f).mul(R.y.max(0))).mul(k); })();
/** Icicles along an edge. They have their own random numbers, so the town stays laid out as it was. */
function icicles(b, x0, x1, y, z, big) { const r = rng(Math.round((x0 * 31 + y * 17 + z * 7 + x1) * 1000)); for (let x = x0 + r() * .2; x < x1; x += (.05 + r() ** 2 * .5) * big * (tier.low ? 2 : 1)) { const h = (.05 + r() ** 2 * .22) * big; b.cyl(x, y - h, z, .002, .011 * big, h, '#c3d6ea', 4, false); } }
/** Looks through the glass: finds where the line of sight meets the walls of a box behind the window. */
function roomNode(atlas, rooms, layers) {
  const at = uv().mul(vec2(4, 2)), f = fract(at), front = texture(atlas), v = parallaxDirection.negate(), d = vec3(v.x.div(1.05), v.y.div(1.7), v.z.negate().max(.05)).toVar(), pick4 = floor(fract(paint.g.mul(37.7)).mul(4)); // each window has its own brightness, which also picks its room
  const far = (o, k, a, b) => select(k.greaterThan(0), float(b).sub(o), o.sub(a)).div(max(abs(k), 1e-3)), tx = far(f.x, d.x, -.75, 1.75), ty = far(f.y, d.y, -.4, 1.75), tz = float(2.3).div(d.z), t = min(tz, min(tx, ty)).toVar(), p = vec3(f, 0).add(d.mul(t)).toVar();
  const q = vec2(p.x.add(.75).div(2.5), p.y.add(.4).div(2.15)).clamp(.004, .996), cell = vec2(mod(pick4, 2), floor(pick4.div(2)).oneMinus()), back = texture(rooms, q.add(cell).div(2)).level(1).rgb, deep = p.z.div(2.3);
  const side = vec3(.40, .22, .10).mul(deep.mul(.5).add(.5)), ends = select(d.y.greaterThan(0), vec3(.50, .33, .17).mul(smoothstep(.1, .16, fract(p.x.mul(2.5))).mul(.35).add(.65)), vec3(.22, .10, .045)).mul(smoothstep(.1, 1.5, vec2(p.x.sub(.5), p.z.sub(1.3)).length()).oneMinus().mul(.8).add(.3)), room = select(t.lessThan(tz), select(tx.lessThan(ty), side, ends), back);
  // Nearer things slide past the room as you walk: each is a flat card, but every card hangs at its own depth.
  const card = (z, col, row, wide, dx = 0) => { const q = f.add(d.xy.mul(float(z).div(d.z))).add(vec2(dx, 0)).sub(.5).div(vec2(wide, 1)).add(.5), inside = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1)), c = texture(layers, vec2(q.x.clamp(.01, .99).add(col).div(4), q.y.clamp(.01, .99).add(2 - row).div(3))); return vec4(c.rgb, c.a.mul(inside)); };
  const kx = floor(at.x), top = step(1, at.y), is = k => step(abs(kx.sub(k)), .5).mul(top), dark = step(abs(kx.sub(2)), .5).mul(top.oneMinus());
  const who = card(.95, pick4, 1, 1, sin(U.time.mul(.5).add(pick4.mul(2)).add(paint.g.mul(50))).mul(.05)), flame = card(.16, 0, 2, 1), drape = card(.1, pick4, 0, 1.16);
  let c = room.mul(room.add(.35)).mul(1.5); c = blend(c, who.rgb.mul(.9), who.a.mul(is(2))); c = blend(c, flame.rgb.mul(1.25), flame.a.mul(is(1))); c = blend(c, drape.rgb.mul(.95), drape.a.mul(step(kx, 2.5)).mul(top));
  // Every window is lit and dressed its own way: some bright, some down to one candle; bare glass, lace, or a roller blind pulled part or all the way down.
  const own = n => fract(paint.g.mul(n)), home = top.mul(is(1).oneMinus()), kind = own(91.3), level = own(53.7), near = smoothstep(16, 5, cameraPosition.sub(positionWorld).length()), lamp = vec2(f.x.sub(own(17.9).mul(.5).add(.25)), f.y.sub(.55)).length();
  c = c.mul(blend(float(1), select(level.lessThan(.34), .15, select(level.lessThan(.68), .45, 1)), top));
  const blindTo = select(own(23.1).lessThan(.4), .02, own(29.3).mul(.5).add(.3)), blind = step(kind, .27).mul(smoothstep(blindTo.sub(.004), blindTo.add(.004), f.y.add(abs(sin(f.x.mul(44))).mul(-.012)))), cloth = vec3(.62, .38, .17).mul(smoothstep(1, .05, lamp).mul(.95).add(.2)).mul(smoothstep(.0, .03, f.y.sub(blindTo).sub(.035).abs()).mul(.35).add(.65));
  c = blend(c, cloth.mul(select(level.lessThan(.34), .2, select(level.lessThan(.68), .5, .9))), blind.mul(home));
  const full = step(own(41.7), .5), hem = abs(sin(f.x.mul(50))).mul(.018), hang = select(full.greaterThan(.5), smoothstep(.02, .06, f.y.add(hem)).mul(smoothstep(.10, .15, abs(f.x.sub(.5)).add(f.y.oneMinus().mul(.16)))), smoothstep(.62, .61, f.y)), net = f.mul(vec2(13, 20)), rose = fract(net.add(vec2(floor(net.y).mul(.5), 0))).sub(.5), holes = smoothstep(.16, .3, abs(rose.length().sub(.3)).add(sin(atan(rose.y, rose.x).mul(5)).mul(.05))), thread = blend(.55, holes.oneMinus().mul(.75).add(.2), near), fold = sin(f.x.mul(46).add(sin(f.y.mul(5)).mul(.8))).mul(.16).add(.84);
  c = blend(c, c.mul(.35).add(vec3(.66, .47, .27).mul(smoothstep(1.1, .1, lamp).mul(.8).add(.2)).mul(fold).mul(select(level.lessThan(.34), .17, select(level.lessThan(.68), .45, .9)))), hang.mul(thread).mul(step(.27, kind)).mul(step(kind, .58)).mul(home));
  const lip = texture(atlas, floor(at).add(f.add(d.xy.mul(float(.05).div(d.z))).clamp(.004, .996)).div(vec2(4, 2))); c = blend(c, lip.rgb.mul(.38), lip.a.mul(smoothstep(.6, .9, lip.a))); // the sash bars have thickness
  const sky = cameraPosition.sub(positionWorld).normalize().y.negate().mul(.9).add(.45).clamp(.12, 1), wave = U.noise.sample(positionWorld.xz.add(positionWorld.y).mul(.09).add(v.xy.mul(.3))).r; // cold panes mirror the night
  c = c.mul(dark.mul(-.88).add(1)).add(vec3(.022, .032, .056).mul(sky.mul(wave.mul(.7).add(.5))).mul(dark));
  const rime = smoothstep(.2, .03, min(min(f.x, f.x.oneMinus()), f.y).add(U.noise.sample(vec2(positionWorld.x.add(positionWorld.z), positionWorld.y).mul(.6)).r.mul(.24))); c = blend(c, c.mul(.55).add(vec3(.13, .17, .24)), rime.mul(.7)); // frost in the corners
  return blend(c, front.rgb.mul(blend(float(1), .3, dark)), front.a);
}
const winUV = k => { const x = k % 4 / 4, y = 1 - Math.floor(k / 4) / 2; return [x + .001, y - .499, x + .249, y - .001]; };

/* ---------- Goods in the shop windows. Each fills a box w wide, .85 deep, about 2 high ---------- */
const doll = (b, x, y, z, c, s = 1, hair = '#5a3214') => { b.lathe(x, z, [[.11 * s, y], [.1 * s, y + .05 * s], [.045 * s, y + .19 * s], [.055 * s, y + .27 * s], [.02 * s, y + .3 * s]], c, 10, { wave: (a, v) => .08 * Math.sin(a * 7) * (1 - v) }); b.sph(x, y + .36 * s, z, .052 * s, .06 * s, .052 * s, '#f0c8a8', 8, 6); b.sph(x, y + .375 * s, z - .012 * s, .06 * s, .06 * s, .055 * s, hair, 8, 6); b.sph(x - .07 * s, y + .22 * s, z + .02, .02 * s, .05 * s, .02 * s, c, 5, 4); b.sph(x + .07 * s, y + .22 * s, z + .02, .02 * s, .05 * s, .02 * s, c, 5, 4); };
const GOWN = ['#a5121f', '#1c5c49', '#263f8c', '#7a2c74', '#c08a2e', '#b5476a'];
function shelf(b, w, y, z = -.72, d = .28) { b.box(0, y, z, w - .06, .035, d, '#6b4524', ''); }
const GOODS = {
  toy(b, w, r) {
    b.at(-w * .22, 0, -.36, () => { // rocking horse
      for (const s of [-1, 1]) { b.loft([[s * .13, .07, -.42, .018], [s * .13, .015, -.15, .018], [s * .13, .015, .15, .018], [s * .13, .07, .42, .018]], '#a8241c', 6); for (const z of [-.2, .2]) b.bar([s * .12, .02, z * 1.25], [s * .07, .33, z], .024, '#e8ddc8'); }
      b.loft([[0, .37, -.3, .02], [0, .38, -.24, .1], [0, .37, 0, .1], [0, .39, .2, .11], [0, .42, .3, .03]], '#efe6d6', 10); b.loft([[0, .4, .2, .08], [0, .56, .3, .055], [0, .64, .34, .05]], '#efe6d6', 8); b.loft([[0, .67, .3, .03], [0, .64, .38, .045], [0, .57, .5, .03], [0, .56, .52, .01]], '#efe6d6', 8);
      for (let k = 0; k < 5; k++) b.sph(0, .5 + k * .05, .19 + k * .025, .02, .04, .035, '#3a2a1c', 5, 4); b.loft([[0, .42, -.3, .02], [0, .4, -.4, .035], [0, .2, -.44, .01]], '#3a2a1c', 6); b.box(0, .465, -.02, .2, .03, .2, '#a8241c', '');
    }, .9, 0, 0, 1.15);
    doll(b, w * .02, .0, -.2, '#2f62b8', 1.15); doll(b, w * .14, 0, -.32, '#c23a52', 1, '#d8a13c'); doll(b, w * .27, 0, -.18, '#e8dcc0', .9, '#7a2a14');
    b.cyl(w * .37, 0, -.3, .13, .13, .17, '#b3202a', 14); b.cyl(w * .37, .17, -.3, .135, .135, .025, '#e8d9b0', 14); b.cyl(w * .37, 0, -.3, .137, .137, .025, '#e8d9b0', 14); b.sph(w * .42, .09, -.1, .09, .09, .09, '#d8a02a', 10, 8);
    shelf(b, w, .95); shelf(b, w, 1.5);
    for (let x = -w / 2 + .15; x < w / 2 - .1; x += .13) { b.cyl(x, .985, -.66, .03, .024, .1, '#c01c22', 6); b.cyl(x, 1.085, -.66, .024, .02, .04, '#f0c8a8', 6); b.cyl(x, 1.125, -.66, .026, .026, .06, '#16161c', 6); b.bar([x + .04, .985, -.64], [x + .04, 1.2, -.64], .005, '#d8b050', 4); }
    for (let x = -w / 2 + .25, k = 0; x < w / 2 - .2; x += .36, k++) k % 3 ? doll(b, x, 1.535, -.7, pick(r, GOWN), .8, pick(r, ['#5a3214', '#d8a13c', '#241610'])) : (b.box(x, 1.535, -.7, .24, .1, .1, '#a86a30', ''), b.box(x, 1.635, -.7, .15, .08, .08, '#c84a30', ''));
  },
  dress(b, w, r) {
    const n = w > 3 ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * w / n * .92, c = GOWN[(Math.floor(r() * 6) + k) % 6], z = -.42;
      b.cyl(x, 0, z, .14, .12, .03, '#3a2212', 10);
      b.lathe(x, z, [[.4, .06], [.39, .1], [.35, .32], [.28, .55], [.18, .78], [.095, .93]], (u, v) => v < .13 ? rgb('#f2e6cc') : rgb(c, .8 + .35 * Math.sin(u * 6.283 * 9) ** 2), 40, { sz: .85, wave: (a, v) => .055 * Math.sin(a * 9) * (1 - v) });
      b.loft([[x, .92, z, .1, .08], [x, 1.06, z, .12, .1], [x, 1.2, z, .15, .1], [x, 1.27, z, .12, .08], [x, 1.33, z, .045, .045], [x, 1.42, z, .04, .04], [x, 1.43, z, 0, 0]], (u, v) => v > .72 ? '#e8d8c4' : c, 16);
      for (const s of [-1, 1]) b.loft([[x + s * .14, 1.22, z, .05], [x + s * .2, 1.12, z + .02, .075], [x + s * .21, .98, z + .06, .04], [x + s * .15, .88, z + .14, .03]], c, 8);
      b.sph(x, .94, z + .1, .05, .035, .03, '#f0d890', 6, 4); b.lathe(x, z, [[.17, 1.2], [.18, 1.23], [.12, 1.28]], '#f6efe0', 20, { sz: .7, wave: a => .06 * Math.sin(a * 12) });
    }
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) b.loft([[s * (w / 2 - .1 - k * .05), 0, -.78 + k * .02, .05], [s * (w / 2 - .12 - k * .04), 1.1, -.78, .06], [s * (w / 2 - .06 - k * .1), 2.1, -.78, .07]], '#6e1a2e', 6);
  },
  bake(b, w, r) {
    for (const [y, z] of [[0, -.3], [.55, -.62], [1.05, -.72], [1.5, -.72]]) { if (y) shelf(b, w, y - .035, z); for (let x = -w / 2 + .2; x < w / 2 - .15; x += .27) { const k = r(); if (k < .4) b.sph(x, y + .06, z, .12, .08, .08, pick(r, ['#b8752e', '#a5601f', '#cf9145']), 8, 6); else if (k < .7) { b.cyl(x, y, z, .09, .11, .07, '#c08a48', 10); b.sph(x, y + .07, z, .1, .03, .1, '#d9a35a', 10, 5); } else { b.sph(x, y + .1, z, .11, .1, .11, '#2e170c', 10, 8); b.sph(x, y + .16, z, .085, .05, .085, '#f4ead6', 10, 6); b.sph(x, y + .215, z, .02, .02, .02, '#c01a1a', 5, 4); b.sph(x + .03, y + .21, z, .035, .012, .02, '#1f5a2a', 5, 3); } } }
  },
  poult(b, w, r) {
    b.bar([-w / 2, 1.9, -.4], [w / 2, 1.9, -.4], .02, '#777');
    for (let x = -w / 2 + .2, k = 0; x < w / 2 - .1; x += .32, k++) { const c = k % 3 === 1 ? '#7a4a2a' : '#eee4d2', y = 1.12 + r() * .1; b.bar([x, 1.9, -.4], [x, y + .5, -.4], .008, '#caa'); b.loft([[x, y - .3, -.34, .015], [x, y - .16, -.36, .025], [x, y, -.4, .11, .1], [x, y + .2, -.4, .13, .12], [x, y + .4, -.4, .05], [x, y + .5, -.4, .015]], c, 10); b.sph(x, y - .33, -.33, .035, .04, .05, c, 6, 5); b.loft([[x, y - .34, -.29, .018], [x, y - .37, -.22, .008]], '#e08a2a', 5); for (const s of [-1, 1]) b.sph(x + s * .11, y + .16, -.4, .03, .16, .08, c, 6, 5); }
    b.sph(0, .22, -.35, .3, .22, .24, '#e6c3a4', 14, 10); for (const s of [-1, 1]) b.loft([[s * .2, .2, -.2, .09], [s * .28, .24, -.06, .05], [s * .3, .25, 0, .025]], '#e6c3a4', 8); b.box(0, 0, -.35, .8, .03, .55, '#b9b9c0', ''); // the prize turkey
    b.swag([-w / 2 + .1, .1, -.12], [w / 2 - .1, .1, -.12], 0, r, .05);
  },
  groc(b, w, r) {
    for (const [cx, c] of [[-w * .28, '#e07a14'], [w * .05, '#d8b11e'], [w * .33, '#a8241c']]) for (let l = 0; l < 4; l++) for (let i = 0; i < 4 - l; i++) for (let j = 0; j < 4 - l; j++) b.sph(cx + (i - (3 - l) / 2) * .1, .05 + l * .08, -.32 + (j - (3 - l) / 2) * .1, .052, .05, .052, c, 7, 5);
    for (const y of [.9, 1.4]) { shelf(b, w, y); for (let x = -w / 2 + .15; x < w / 2 - .1; x += .19) { b.cyl(x, y + .035, -.7, .07, .07, .2, pick(r, ['#2c4a3a', '#7a2a1c', '#26304e', '#b08a3a', '#1c1a18']), 9); b.cyl(x, y + .235, -.7, .05, .045, .035, '#d8b050', 8); } }
  },
  book(b, w, r) {
    for (const y of [.55, .98, 1.41]) { shelf(b, w, y - .035, -.68); for (let x = -w / 2 + .08; x < w / 2 - .08;) { const t = .03 + r() * .035, h = .22 + r() * .12; b.box(x + t / 2, y, -.68, t, h, .2, pick(r, ['#5a1a1a', '#1d3a2a', '#22305a', '#6b4a20', '#2a2320', '#7a5a2a']), 'bk'); if (r() < .6) b.box(x + t / 2, y + h * .7, -.578, t * .8, .02, .004, '#d8b050', 'bk'); x += t + .004; } }
    for (let k = 0; k < 4; k++) { const x = (k - 1.5) * w / 4.6; b.at(x, .02, -.25, () => { b.box(0, 0, 0, .24, .32, .04, k === 1 ? '#8c1f24' : pick(r, ['#1d3a2a', '#22305a', '#6b4a20']), ''); b.box(0, .19, .021, .16, .05, .004, '#e0b850', 'bk'); b.box(0, .08, .021, .1, .02, .004, '#e0b850', 'bk'); }, 0, -.25); }
  },
  clock(b, w, r) {
    for (let k = 0; k < 9; k++) { const x = -w / 2 + .3 + (k % 5) * (w - .6) / 4, y = k < 5 ? 1.45 : .95, R = .13 + r() * .05; b.at(x, y, -.75, () => { b.grid(16, 3, (u, v) => { const a = u * 6.283, q = [R * 1.2, R * 1.15, R, 0][Math.round(v * 3)]; return [Math.sin(a) * q, Math.cos(a) * q * -1, [0, .06, .05, .05][Math.round(v * 3)]]; }, (u, v) => v > .6 ? '#f6eeda' : '#b8862e'); b.box(0, 0, .056, .012, R * .8, .006, '#111', 'k'); b.at(0, 0, 0, () => b.box(0, 0, .056, .014, R * .55, .006, '#111', 'k'), 0, 0, -1.9); }); }
    for (const x of [-w * .3, w * .02, w * .32]) { b.box(x, 0, -.35, .3, .42, .16, '#5a2e14', ''); b.box(x, .42, -.35, .36, .04, .2, '#7a4420', '', .04); b.at(x, .27, -.262, () => { b.grid(14, 1, (u, v) => { const a = u * 6.283, q = v ? 0 : .1; return [Math.sin(a) * q, -Math.cos(a) * q, 0]; }, '#f6eeda'); b.box(0, 0, .006, .01, .08, .004, '#111', 'k'); }); b.sph(x, .1, -.26, .04, .04, .015, '#d8a83c', 8, 6); }
  },
  candle(b, w, r) { for (const [y, z] of [[0, -.3], [.5, -.6], [1, -.72], [1.45, -.72]]) { if (y) shelf(b, w, y - .035, z); for (let x = -w / 2 + .15; x < w / 2 - .1; x += .15) { const h = .1 + r() * .2; b.cyl(x, y, z, .05, .055, .02, '#c79a45', 8); b.cyl(x, y + .02, z, .02, .02, h, '#f3ead2', 6); if (r() < .45) b.sph(x, y + h + .05, z, .013, .034, .013, [5, 2.6, .8], 5, 4); } } },
  sweet(b, w, r) { for (const [y, z] of [[0, -.28], [.45, -.55], [.95, -.72], [1.4, -.72]]) { if (y) shelf(b, w, y - .035, z); for (let x = -w / 2 + .16; x < w / 2 - .1; x += .22) { const c = pick(r, ['#c8203a', '#e8a01e', '#3c9a58', '#d8608a', '#f0e0c0', '#6a3aa0']); b.cyl(x, y, z, .075, .075, .17, rgb(c, 1.1), 10); b.cyl(x, y + .17, z, .075, .05, .05, '#cfe0e8', 10); b.sph(x, y + .25, z, .03, .03, .03, '#cfe0e8', 7, 5); } } for (let k = 0; k < 6; k++) { const x = -w * .4 + k * w * .16; b.bar([x, 1.8, -.2], [x, 1.98, -.2], .012, '#e8e0d0', 5); b.loft([[x, 1.98, -.2, .012], [x + .025, 2.02, -.2, .012], [x + .055, 1.99, -.2, .012]], '#c8202a', 5); } },
  hat(b, w, r) { for (const [y, z] of [[.1, -.3], [.8, -.65], [1.4, -.7]]) { if (y > .5) shelf(b, w, y - .035, z); for (let x = -w / 2 + .3, k = 0; x < w / 2 - .2; x += .42, k++) { b.cyl(x, y - (y < .5 ? .1 : 0), z, .06, .02, .12, '#3a2212', 8); const Y = y + .1; if ((k + (y > 1)) % 2) b.lathe(x, z, [[.2, Y], [.2, Y + .015], [.125, Y + .02], [.115, Y + .12], [.13, Y + .24], [.12, Y + .25], [0, Y + .25]], (u, v) => v > .3 && v < .5 ? '#5a1a22' : '#16151a', 16, { sx: .9 }); else { const c = pick(r, GOWN); b.lathe(x, z, [[.17, Y], [.19, Y + .03], [.13, Y + .06], [.12, Y + .16], [.06, Y + .2], [0, Y + .2]], c, 14); b.sph(x + .1, Y + .1, z + .07, .05, .05, .04, '#f0d8c0', 7, 5); } } } },
  tavern(b, w, r) { b.cyl(-w * .3, 0, -.4, .22, .22, .55, '#6b4524', 12); b.cyl(-w * .3, .12, -.4, .235, .235, .04, '#444', 12, false); b.cyl(-w * .3, .4, -.4, .235, .235, .04, '#444', 12, false); shelf(b, w, .95); shelf(b, w, 1.45); for (const y of [.95, 1.45]) for (let x = -w / 2 + .12; x < w / 2 - .1; x += .13) { const c = pick(r, ['#23402a', '#4a2412', '#7a4a16', '#30303a']); b.cyl(x, y + .035, -.7, .04, .04, .18, c, 7, false); b.cyl(x, y + .215, -.7, .04, .014, .1, c, 7); } for (let k = 0; k < 4; k++) { b.cyl(w * (.02 + k * .1), 0, -.3, .055, .05, .14, '#a8a49a', 9); b.sph(w * (.02 + k * .1), .14, -.3, .05, .03, .05, '#f6f0e0', 7, 4); } },
  apoth(b, w, r) { [['#b81420', -.3], ['#1a4fc0', 0], ['#1f9a4a', .3]].forEach(([c, x]) => { x *= w; b.lathe(x, -.35, [[.07, 0], [.05, .06], [.17, .2], [.2, .34], [.14, .5], [.045, .58], [.05, .74], [0, .76]], rgb(c, 1.9), 16); b.lathe(x, -.35, [[.05, .76], [.07, .84], [.02, .98], [0, 1]], '#cfe0e8', 10); }); for (const y of [1.1, 1.52]) { shelf(b, w, y); for (let x = -w / 2 + .13; x < w / 2 - .1; x += .15) { b.cyl(x, y + .035, -.7, .055, .055, .15, pick(r, ['#e8e2d0', '#2a3a6a', '#5a3216']), 8); b.cyl(x, y + .185, -.7, .03, .03, .03, '#caa24a', 6); } } },
};

/** Lights a batch from its own lamps, so everything indoors has a bright side and a shaded side. */
export function lampLit(b, lamps, dim = .3, k = 1.5) { for (let i = 0; i < b.p.length; i += 3) { if (Math.max(b.c[i], b.c[i + 1], b.c[i + 2]) > 1.6) continue; let e = dim; for (const [x, y, z] of lamps) { const X = x - b.p[i], Y = y - b.p[i + 1], Z = z - b.p[i + 2], d = Math.hypot(X, Y, Z) || 1; e += Math.max(0, (b.n[i] * X + b.n[i + 1] * Y + b.n[i + 2] * Z) / d * .8 + .2) * k / (1 + d * d * .55); } for (let q = 0; q < 3; q++) b.c[i + q] *= e; } }
const ROOM = 3.7, PAPER = { toy: '#6a7a9a', dress: '#9a6a78', bake: '#b08a5a', poult: '#8a9a8a', groc: '#7a8a5a', book: '#5a6a4a', clock: '#7a5a48', candle: '#a08a60', sweet: '#b07a88', hat: '#6a708a', tavern: '#7a4a2a', apoth: '#6a9080' };
/** The shop itself, behind the window display: w wide, from z = -.95 back to -ROOM. */
function shopRoom(b, w, type, r) {
  const X = w / 2, F = -.05, B = -ROOM, H = 2.94, wood = '#5a3620', paper = rgb(PAPER[type]), lamps = w > 5 ? [[-w * .25, 2.2, -2.1], [w * .25, 2.2, -2.1]] : [[0, 2.2, -2.1]], pan = (fn, c, nu, nv) => b.grid(nu, nv, fn, c, { open: true });
  const wall = (u, v) => v < .36 ? rgb(wood, v > .33 ? 1.7 : 1) : paper.map(c => c * (Math.floor(u * 40) % 2 ? .8 : .95)); // panelling below, striped paper above
  pan((u, v) => [-X + u * w, .03, F + v * (B - F)], u => rgb('#7a5230', .75 + .35 * ((Math.floor(u * w / .22) * 7) % 5) / 5), Math.round(w / .22), 8); pan((u, v) => [-X + u * w, H, B + v * (F - B)], '#8a7a62', 10, 6); pan((u, v) => [-X + u * w, v * H, B], wall, 40, 16); pan((u, v) => [-X, v * H, F + u * (B - F)], wall, 24, 16); pan((u, v) => [X, v * H, B + u * (F - B)], wall, 24, 16);
  for (const z of [-1.5, -2.9]) b.box(0, H - .17, z, w, .17, .16, '#4a2c18', ''); b.box(0, 0, B + .02, w, .14, .04, '#3a2012', 'b');
  for (const [x, y, z] of lamps) { b.bar([x, y + .2, z], [x, H, z], .012, '#c79a45', 5); b.lathe(x, z, [[.2, y + .02], [.07, y + .16], [.03, y + .2]], '#3c6a50', 14); b.sph(x, y, z, .065, .085, .065, [5, 3.3, 1.5], 9, 7); }
  // shelves along the back, stocked by trade
  const sw = w - .5, S0 = B + .17, n = Math.max(2, Math.round(sw / 1.1)); for (let k = 0; k <= n; k++) b.box(-sw / 2 + sw * k / n, .1, S0, .05, 2.42, .3, wood, 'b'); for (const y of [.55, 1.02, 1.49, 1.96, 2.5]) b.box(0, y, S0, sw, .04, .32, wood, '');
  for (const y of [.59, 1.06, 1.53, 2.0]) for (let k = 0; k < n; k++) { const x0 = -sw / 2 + sw * k / n + .1, x1 = -sw / 2 + sw * (k + 1) / n - .06; for (let x = x0; x < x1;) { let t = .16; const c = pick(r, GOWN), z = S0 + .03;
    if (type === 'book') { t = .045 + r() * .03; b.box(x + t / 2, y, z, t, .24 + r() * .13, .2, pick(r, ['#7a2a22', '#2a5a40', '#30467a', '#8a6428', '#4a3020']), 'bk'); t += .003; }
    else if (type === 'apoth' || type === 'tavern') { t = .13; const g = pick(r, type === 'apoth' ? ['#e8e2d0', '#3a5a9a', '#8a4a20', '#3a8a5a'] : ['#2f6a3c', '#7a3a18', '#a8702a']); b.cyl(x + .05, y, z, .045, .045, .19, g, 8); b.cyl(x + .05, y + .19, z, .025, .018, .08, g, 6); }
    else if (type === 'dress') { t = .15; b.at(x + .07, y + .07, z, () => b.cyl(0, -.13, 0, .065, .065, .27, c, 9), 0, Math.PI / 2, 0); b.at(x + .07, y + .2, z, () => b.cyl(0, -.13, 0, .06, .06, .27, pick(r, GOWN), 9), 0, Math.PI / 2, 0); }
    else if (type === 'hat') { t = .3; b.cyl(x + .13, y, z, .13, .13, .2, pick(r, ['#c8b48c', '#8a5a6a', '#5a708a']), 14); b.cyl(x + .13, y + .2, z, .14, .14, .04, '#e8dcc0', 14); }
    else if (type === 'bake') { t = .24; b.sph(x + .1, y + .06, z, .11, .075, .1, pick(r, ['#b8752e', '#c98a42', '#a5601f']), 9, 6); }
    else if (type === 'toy') { t = .24; r() < .5 ? doll(b, x + .1, y, z, c, .85) : b.box(x + .1, y, z, .18, .16 + r() * .12, .16, pick(r, ['#c23a2a', '#d8a13c', '#2f62b8', '#3c8a50']), 'b', .02); }
    else if (type === 'clock') { t = .34; b.box(x + .14, y, z, .2, .27, .12, '#7a4420', 'b', .02); b.at(x + .14, y + .16, z + .065, () => b.cyl(0, 0, 0, .07, .07, .01, '#f6eeda', 12), 0, Math.PI / 2, 0); }
    else if (type === 'candle') { t = .1; const h = .14 + r() * .18; b.cyl(x + .04, y, z, .025, .022, h, '#f3ead2', 7); }
    else if (type === 'poult') { t = .34; b.box(x + .15, y, z, .27, .2, .24, '#a8834e', 'b'); b.sph(x + .15, y + .2, z, .11, .07, .1, '#f0e6d2', 8, 5); }
    else { t = .17; b.cyl(x + .07, y, z, .065, .065, .17 + r() * .08, pick(r, type === 'sweet' ? ['#d8304a', '#f0a82e', '#48aa68', '#e070a0', '#f4e6c8'] : ['#2c6a4a', '#a8382a', '#38508a', '#c89a42']), 9); b.cyl(x + .07, y + .24, z, .045, .04, .03, '#d8b050', 8); }
    x += t; } }
  // the counter, with brass scales, a till and a parcel being wrapped
  const cw = Math.min(w * .62, 3.6), cz = -2.35, cx = -X + cw / 2 + .1; b.box(cx, .03, cz, cw, .95, .5, '#6b4022', 'b'); b.box(cx, .98, cz, cw + .1, .05, .6, '#a06a38', ''); for (let k = 0; k < 4; k++) b.box(cx + (k - 1.5) * cw / 4, .2, cz + .255, cw / 4 - .12, .6, .03, '#8a5630', 'kb', .02);
  b.at(cx - cw * .3, 1.03, cz, () => { b.cyl(0, 0, 0, .09, .07, .03, '#d8b050', 12); b.cyl(0, .03, 0, .013, .013, .3, '#d8b050', 6); b.bar([-.17, .31, 0], [.17, .31, 0], .01, '#d8b050', 5); for (const s of [-1, 1]) { b.bar([s * .17, .31, 0], [s * .17, .14, 0], .004, '#d8b050', 4); b.lathe(s * .17, 0, [[0, .11], [.07, .13], [.085, .15]], '#e8c468', 12); } });
  b.box(cx + cw * .3, 1.03, cz - .05, .3, .2, .26, '#3a2212', '', .03); b.box(cx + cw * .3, 1.23, cz - .1, .2, .09, .05, '#d8b050', ''); b.box(cx + cw * .02, 1.03, cz + .08, .26, .13, .18, '#b8925a', ''); b.box(cx + cw * .02, 1.03, cz + .08, .27, .135, .02, '#a8242c', '');
  // odds and ends on the customers' side
  const o = X - .5; b.cyl(o, .03, -2.9, .24, .24, .6, '#7a5028', 12); for (const y of [.14, .5]) b.cyl(o, y, -2.9, .25, .25, .04, '#3a3a3e', 12, false); b.box(o - .1, .03, -1.7, .5, .36, .4, '#9a7444', 'b'); b.box(o - .05, .39, -1.72, .36, .26, .3, '#86602f', 'b'); b.sph(o - .05, .7, -1.72, .13, .08, .12, '#e8dcc0', 9, 6);
  for (const s of [-1, 1]) b.at(s * (X - .02), 1.75, -2.0, () => { b.box(0, -.28, 0, .72, .56, .03, '#c79a45', 'k'); b.box(0, -.23, .012, .62, .46, .03, pick(r, ['#4a5a4a', '#5a4a3a', '#3a4a5e']), 'k'); b.sph(0, .02, .03, .1, .13, .02, '#d8b090', 9, 6); }, -s * Math.PI / 2);
  b.swag([-X + .1, 2.72, B + .3], [0, 2.72, B + .3], .16, r); b.swag([0, 2.72, B + .3], [X - .1, 2.72, B + .3], .16, r);
  lampLit(b, lamps);
}
/* ---------- One building. Its front is z = 0 and faces +z ---------- */
const BRICK = ['#9c5a42', '#8a4a38', '#a56b4c', '#7c4a3e', '#b08463', '#8f6a55'], WOOD = ['#1d3b2e', '#4d1519', '#1a2340', '#1f1a17', '#4a2c17', '#3a2547'];
const TRIM = '#cfc4ae';
function windowAt(S, r, x, y, w, h, z, { litK = .55, cell, arch, cold } = {}) {
  let on = r() < litK, k = cell ?? (on ? pick(r, [0, 0, 1, 2, 3, 4]) : 6), warm = on ? pick(r, [[1, .74, .42], [1, .68, .34], [1, .8, .52]]) : [.1, .12, .2], g = on ? .55 + r() * .75 : 1; if (cold) { on = false; k = 6; warm = [.1, .12, .2]; g = 1; }
  S.win.quad([x - w / 2, y, z + .015], [x + w / 2, y, z + .015], [x + w / 2, y + h, z + .015], [x - w / 2, y + h, z + .015], warm.map(c => c * g), winUV(k));
  const p = S.paint; p.box(x - w / 2 - .05, y, z + .05, .1, h, .1, TRIM, 'bkt'); p.box(x + w / 2 + .05, y, z + .05, .1, h, .1, TRIM, 'bkt');
  p.box(x, y - .1, z + .1, w + .3, .1, .2, TRIM, 'k'); p.box(x, y + h, z + .07, w + .3, .16, .14, TRIM, 'k');
  if (arch) p.box(x, y + h + .02, z + .1, .18, .24, .18, TRIM, 'k', .02);
  return on;
}
function door(S, r, x, z, col, { lit: on = true, wreath = true } = {}) {
  const p = S.paint; p.box(x, 0, z + .3, 1.5, .14, .6, '#9a958c'); S.wood.box(x, .14, z + .02, 1.02, 2.15, .08, col, 'kb');
  for (const [dx, y, h] of [[-.23, .3, .75], [.23, .3, .75], [-.23, 1.2, .9], [.23, 1.2, .9]]) S.wood.box(x + dx, y, z + .06, .34, h, .04, rgb(col, 1.35), 'kb', .02);
  p.sph(x + .4, 1.15, z + .1, .035, .035, .035, '#d8a83c', 6, 5); p.box(x - .6, 0, z + .08, .18, 2.75, .2, TRIM, 'kb'); p.box(x + .6, 0, z + .08, .18, 2.75, .2, TRIM, 'kb'); p.box(x, 2.75, z + .16, 1.65, .16, .42, TRIM, 'k');
  S.win.quad([x - .5, 2.3, z + .03], [x + .5, 2.3, z + .03], [x + .5, 2.74, z + .03], [x - .5, 2.74, z + .03], on ? [.7, .5, .28] : [.1, .12, .2], [.76, .52, .99, .6]);
  if (wreath) p.wreath(x, 1.72, z + .1, .24, r);
}
function shopfront(S, r, w, type, sign, town) {
  const p = S.wood, g = S.goods, col = type === 'tavern' ? '#3a1a12' : WOOD[Math.floor(r() * WOOD.length)], hi = rgb(col, 1.7), H = 2.95;
  for (const s of [-1, 1]) { p.box(s * (w / 2 - .17), 0, .02, .34, H, .28, col, 'kb'); p.box(s * (w / 2 - .17), .5, .17, .2, H - 1, .03, hi, 'k'); p.box(s * (w / 2 - .17), H - .2, .06, .42, .2, .36, hi, 'k'); }
  p.box(0, H, .02, w, .58, .3, col, 'k'); p.box(0, H + .58, .14, w + .1, .12, .56, hi, 'k'); p.box(0, H + .7, .1, w, .06, .4, col, 'k');
  const sw = Math.min(w - .7, 5.9), sh = sw / 12.6; S.sign.quad([-sw / 2, H + .29 - sh / 2, .18], [sw / 2, H + .29 - sh / 2, .18], [sw / 2, H + .29 + sh / 2, .18], [-sw / 2, H + .29 + sh / 2, .18], '#ffffff', signUV(sign));
  const mid = w > 7.4, dw = 1.35, dx = mid ? 0 : (r() < .5 ? -1 : 1) * (w / 2 - .34 - dw / 2);
  const bays = mid ? [[-w / 2 + .34, -dw / 2], [dw / 2, w / 2 - .34]] : dx < 0 ? [[-w / 2 + .34 + dw, w / 2 - .34]] : [[-w / 2 + .34, w / 2 - .34 - dw]];
  // recessed glazed door
  p.box(dx, 0, -.35, dw, .12, .9, '#8f8a82', 'bk'); p.box(dx, .12, -.62, dw, 1.03, .06, col, ''); p.box(dx, 2.35, -.62, dw, H - 2.35, .06, col, ''); for (const s of [-1, 1]) p.box(dx + s * (dw / 4 + .2), 1.15, -.62, dw / 2 - .4, 1.2, .06, col, 'bt'); p.box(dx, 1.15, -.62, .035, 1.2, .05, hi, 'bt'); p.box(dx, 1.74, -.62, .8, .035, .05, hi, ''); p.box(dx, .3, -.58, .8, .7, .05, hi, 'kb', .03); S.glass.quad([dx - .4, 1.15, -.6], [dx + .4, 1.15, -.6], [dx + .4, 2.35, -.6], [dx - .4, 2.35, -.6], '#ffffff'); S.room(type, w - .5); p.sph(dx + .5, 1.1, -.55, .04, .04, .04, '#d8a83c', 6, 5); if (r() < .4) p.wreath(dx, 1.75, -.52, .22, r);
  for (const [a, b] of bays) {
    const W = b - a, x = (a + b) / 2, z = .0;
    p.box(x, 0, z, W, .62, .22, col, 'bk'); p.box(x, .12, z + .11, W - .3, .38, .03, hi, 'kb', .03); p.box(x, .62, z + .02, W, .07, .34, hi, 'k'); p.box(x, 2.78, z, W, .17, .2, col, 'k');
    g.quad([a, .66, 0], [b, .66, 0], [b, .66, -.92], [a, .66, -.92], [.3, .18, .09]); for (const q of [a, b]) p.box(q, 0, -.3, .06, H, .62, col, 'b'); for (let q = a + .04, n = Math.max(1, Math.round(W / 1.4)); q < b + .1; q += (W - .08) / n) g.box(q, .66, -.86, .035, 1.7, .035, '#4a2c16', 'b'); if (type === 'clock') for (const y of [1.56, 2.06]) g.box(x, y, -.8, W, .12, .03, '#4a2c16', '');
    g.sph(x, 2.62, -.45, .07, .09, .07, [4.5, 2.9, 1.3], 7, 6); g.cyl(x, 2.7, -.45, .015, .015, .1, '#d8a83c', 5);
    S.stock(type, W, x);
    const n = Math.max(3, Math.round(W / .62)); for (let k = 0; k <= n; k++) p.box(a + W * k / n, .69, z + .06, k % n ? .035 : .07, 2.1, .06, hi, 'bkt'); for (const y of [1.36, 2.05]) p.box(x, y, z + .06, W, .035, .06, hi, 'k');
    S.glass.quad([a, .69, z + .05], [b, .69, z + .05], [b, 2.78, z + .05], [a, 2.78, z + .05], '#ffffff');
    icicles(p, a + .05, b - .05, 2.79, z + .13, 1);
    // snow gathered along the sill
    p.loft([[a, .7, z + .15, .001], [a + W * .1, .7, z + .15, .05, .07], [x, .7, z + .15, .03, .05], [b - W * .1, .7, z + .15, .05, .07], [b, .7, z + .15, .001]], '#dfe6f5', 6, { right: [0, 0, 1] });
    if (town) town(x, W, type);
  }
  const k = r();
  if (k < .32) p.swag([-w / 2 + .2, H + .02, .24], [0, H + .02, .24], .2, r), p.swag([0, H + .02, .24], [w / 2 - .2, H + .02, .24], .2, r);
  else if (k < .5 && type !== 'toy' && type !== 'dress') { const c = [pick(r, ['#8c2a24', '#1f4a3a', '#2a3a6a']), '#d8cdb4'], n = Math.round(w / .4); for (let i = 0; i < n; i++) { const a = -w / 2 + .1 + (w - .2) * i / n, b = -w / 2 + .1 + (w - .2) * (i + 1) / n; p.quad([a, 2.55, 1.15], [b, 2.55, 1.15], [b, 2.95, .2], [a, 2.95, .2], c[i % 2]); p.quad([a, 2.4, 1.15], [b, 2.4, 1.15], [b, 2.55, 1.15], [a, 2.55, 1.15], c[i % 2]); p.quad([b, 2.549, 1.15], [a, 2.549, 1.15], [a, 2.949, .2], [b, 2.949, .2], rgb(c[i % 2], .6)); } }
  if (r() < .5) { const x = (r() < .5 ? -1 : 1) * (w / 2 - .2), y = 4.1; p.bar([x, y + .55, .1], [x, y + .55, 1.05], .022, '#1a1a1e'); p.bar([x, y + .1, .1], [x, y + .55, .7], .014, '#1a1a1e', 5); p.box(x, y - .15, .62, .06, .6, .72, col, ''); p.box(x, y - .1, .62, .075, .5, .62, hi, ''); p.sph(x + .04, y + .15, .62, .03, .15, .15, '#d8a83c', 10, 8); p.sph(x - .04, y + .15, .62, .03, .15, .15, '#d8a83c', 10, 8); }
}
/** o: floors, type, sign, sides (which flanks show), style, town(callbacks) */
function building(S, r, w, D, o) {
  const f0 = 3.7, fh = 2.75 + r() * .35, n = o.floors, H = f0 + n * fh, style = o.style ?? pick(r, ['brick', 'brick', 'brick', 'stone', 'tudor', 'gable']), p = S.paint, wallCol = pick(r, BRICK), jet = style === 'tudor' ? .45 : 0;
  S.solid(0, 0, -D / 2, w, H + 2, D, wallCol);
  const wall = style === 'tudor' ? S.paint : S.brick, c = style === 'tudor' ? pick(r, ['#cbb894', '#d6c7a8', '#bda883']) : style === 'stone' ? '#b3a690' : wallCol, beam = '#2c1c12';
  if (o.type) { const deep = ROOM + .1; S.brick.box(0, 0, -D / 2 - deep / 2, w, f0, D - deep, wallCol, 'bt'); for (const s of [-1, 1]) S.brick.box(s * (w / 2 - .1), 0, -deep / 2, .2, f0, deep, wallCol, 'bkt'); p.quad([-w / 2, f0 - .7, 0], [-w / 2, f0 - .7, -deep], [w / 2, f0 - .7, -deep], [w / 2, f0 - .7, 0], '#3a2a1c'); shopfront(S, r, w, o.type, o.sign, o.shop); }
  else {
    S.brick.box(0, 0, -D / 2, w, f0, D, o.special ? '#a8a397' : wallCol, 'bkt'); p.box(0, 0, .04, w, .55, .1, '#8f897d', 'kb'); p.box(0, f0 - .16, .06, w, .16, .16, TRIM, 'k');
    const dx = o.sign !== undefined ? 0 : (r() < .5 ? -1 : 1) * w * .27; door(S, r, dx, 0, o.sign !== undefined ? '#15130f' : pick(r, WOOD), { wreath: o.sign === undefined && r() < .5, lit: !o.special });
    if (o.sign !== undefined) { S.sign.quad([-2.6, 3.02, .1], [2.6, 3.02, .1], [2.6, 3.43, .1], [-2.6, 3.43, .1], '#ffffff', signUV(o.sign)); for (const s of [-1, 1]) windowAt(S, r, s * w * .33, 1, 1.1, 1.8, 0, { litK: s > 0 ? 1 : 0, cell: s > 0 ? 1 : 6, cold: !!o.special }); }
    else for (const x of w > 6.5 ? [-dx * .1 - Math.sign(dx) * .6, -dx * 1.2] : [-dx]) windowAt(S, r, x, 1, 1.05, 1.75, 0, { litK: .75, arch: true });
    if (r() < .6) for (let x = -w / 2 + .1; x < w / 2; x += .22) if (Math.abs(x - dx) > .75) { p.box(x, 0, .85, .025, .95, .025, '#15151a', 'b'); p.box(x, .95, .85, .05, .08, .05, '#15151a', 'b', .024); } else { }
  }
  wall.box(0, f0, -D / 2 + jet / 2, w, H - f0, D + jet, c, style === 'tudor' ? 'kf' : 'kbtf'); wall.strips(-w / 2, w / 2, jet, [f0, f0 + .4, H - 1.3, H - .4, H], [.7, 1, 1, .5, .35], c); // soft shade under the eaves and over the shop
  if (style !== 'tudor') { p.box(0, H - .3, .1, w + .1, .14, .24, TRIM, 'k'); p.box(0, H - .16, .16, w + .2, .16, .38, TRIM, 'k'); for (let x = -w / 2 + .2; x < w / 2; x += .42) p.box(x, H - .42, .09, .16, .14, .18, TRIM, 'k'); }
  if (style === 'brick' || style === 'stone') for (const s of [-1, 1]) for (let y = f0; y < H - .5; y += .62) p.box(s * (w / 2 - .17 + (Math.round((y - f0) / .62) % 2) * s * .06), y, .02, .34, .3, .1, TRIM, 'k');
  const m = Math.max(2, Math.floor(w / 2.15)), ww = style === 'tudor' ? 1.25 : 1.02;
  for (let f = 0; f < n; f++) {
    const y = f0 + f * fh + .62, h = Math.min(fh - 1.05, f === 0 ? 1.85 : 1.65);
    const bay = style === 'gable' && f === 0 && m > 2;
    for (let k = 0; k < m; k++) { const x = (k - (m - 1) / 2) * w / m; if (bay && k === 1 && m === 3) { p.box(x, y - .4, .35, 1.7, h + .75, .7, TRIM, 'k', .02); windowAt(S, r, x, y, 1.2, h, .7, { litK: 1 }); continue; } windowAt(S, r, x, y, ww, h, jet, { arch: f === 0 && style !== 'tudor' }); if (style === 'brick' && f === 0 && w < 6.6 && r() < .7) for (const s of [-1, 1]) S.wood.box(x + s * (ww / 2 + .3), y, .03, .36, h, .05, WOOD[Math.floor(w * 7) % 6], 'kb'); }
    if (style !== 'tudor' && f) p.box(0, y - .62, .03, w, .12, .09, TRIM, 'k');
    if (style === 'tudor') { const Y = f0 + f * fh; S.wood.box(0, Y - .02, jet + .03, w + .06, .2, .12, beam, 'k'); for (let k = 0; k <= m; k++) { const x = (k - m / 2) * w / m; S.wood.box(clamp(x, -w / 2 + .09, w / 2 - .09), Y, jet + .02, .18, fh, .08, beam, 'kb'); if (k < m && (k + f) % 2 === 0) for (const s of [-1, 1]) { const X = x + w / m / 2 + s * (ww / 2 + .28); if (w / m - ww > .75) S.wood.quad([X - s * .0 - .06, Y + .15, jet + .05], [X + .06, Y + .15, jet + .05], [X + s * .22 + .06, Y + fh, jet + .05], [X + s * .22 - .06, Y + fh, jet + .05], beam); } } S.wood.box(0, Y + .5, jet + .02, w, .11, .08, beam, 'k'); }
  }
  for (const s of o.sides || []) for (let f = 0; f <= n; f++) for (const z of [-D * .28, -D * .7]) S.f.at(s * w / 2, 0, z, () => windowAt(S, r, 0, f ? f0 + (f - 1) * fh + .62 : 1.05, 1.02, f ? 1.6 : 1.75, 0, { litK: .6 }), s * Math.PI / 2);
  // roof
  const front = style === 'gable' || style === 'tudor', rh = front ? w * (.42 + r() * .12) : 2.2 + r() * .9, zf = jet + .32, sl = S.slate, tint = pick(r, ['#6d7080', '#5c5f6e', '#7a6a66']), Hh = H;
  if (front) {
    const q = w / 2 + .22, dy = rh * .22 / (w / 2);
    sl.quad([q, Hh - dy, zf], [q, Hh - dy, -D], [0, Hh + rh, -D], [0, Hh + rh, zf], tint); sl.quad([-q, Hh - dy, -D], [-q, Hh - dy, zf], [0, Hh + rh, zf], [0, Hh + rh, -D], tint);
    wall.tri([-w / 2, Hh, jet], [w / 2, Hh, jet], [0, Hh + rh, jet], c); wall.tri([w / 2, Hh, -D], [-w / 2, Hh, -D], [0, Hh + rh, -D], c);
    for (const s of [-1, 1]) { const a = [s * q, Hh - dy, zf], b = [0, Hh + rh, zf]; p.bar(a, b, .09, style === 'tudor' ? beam : TRIM, 5); }
    windowAt(S, r, 0, Hh + rh * .16, .85, Math.min(1.3, rh * .45), jet, { litK: .6 });
    if (style === 'tudor') { p.box(0, Hh - .02, jet + .03, w + .06, .2, .12, beam, 'k'); }
  } else {
    const q = w / 2 + .02;
    sl.quad([-q, Hh - .05, zf], [q, Hh - .05, zf], [q, Hh + rh, -D / 2], [-q, Hh + rh, -D / 2], tint); icicles(p, -q + .1, q - .1, Hh - .06, zf - .02, 2.3); sl.quad([q, Hh, -D], [-q, Hh, -D], [-q, Hh + rh, -D / 2], [q, Hh + rh, -D / 2], tint);
    for (const s of [-1, 1]) { const a = [s * w / 2, Hh, s * -.0 + (s > 0 ? 0 : -D)], b = [s * w / 2, Hh, s > 0 ? -D : 0]; S.brick.tri(a, b, [s * w / 2, Hh + rh, -D / 2], wallCol); }
    p.box(0, Hh + rh - .06, -D / 2, w, .14, .28, '#5a5c68', 'b', .04);
    const dn = w > 6.8 ? 2 : r() < .75 ? 1 : 0; for (let k = 0; k < dn; k++) { const x = (k - (dn - 1) / 2) * w * .48, y = Hh + .35, z = -.55, dd = 2.1; S.brick.box(x, y - .3, z - dd / 2, 1.3, 1.65, dd, wallCol, 'bkt'); windowAt(S, r, x, y + .1, .75, 1.05, z, { litK: .6 }); const Y = y + 1.35, q2 = .82; sl.quad([x + q2, Y - .1, z + .22], [x + q2, Y - .1, z - dd - .8], [x, Y + .62, z - dd - .8], [x, Y + .62, z + .22], tint); sl.quad([x - q2, Y - .1, z - dd - .8], [x - q2, Y - .1, z + .22], [x, Y + .62, z + .22], [x, Y + .62, z - dd - .8], tint); p.tri([x - .65, Y, z], [x + .65, Y, z], [x, Y + .58, z], TRIM); }
  }
  for (const s of r() < .5 ? [-1, 1] : [1]) { const x = s * (w / 2 - .5), z = -D * (.35 + r() * .3), y = Hh + rh + .9 + r() * .7; S.brick.box(x, Hh - .3, z, .8, y - Hh + .3, 1.2, wallCol, 'b'); p.box(x, y - .02, z, .95, .16, 1.35, TRIM, ''); for (const dz of [-.36, 0, .36]) p.cyl(x, y + .14, z + dz, .13, .1, .42, '#a8583a', 7); if (r() < .6) S.smoke(x, y + .6, z); }
  if (r() < .5) p.cyl(-w / 2 + .12, 0, jet + .1, .05, .05, H - .3, '#1c1c20', 6, false);
}

/* ---------- The full moon ---------- */
function moonFace(S) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), d = g.createImageData(S, S), r = rng(12), H = new Float32Array(S * S), A = new Float32Array(S * S); c.width = c.height = S;
  const seas = [[-.32, .42, .3], [.02, .5, .2], [.26, .36, .2], [.42, .1, .2], [.52, -.08, .15], [-.5, .12, .34], [-.38, -.32, .22], [-.1, -.28, .16], [.66, .34, .1]], pits = Array.from({ length: 230 }, () => [r() * 2 - 1, r() * 2 - 1, .012 + r() ** 3 * .075]), rays = [[-.1, -.68, .55], [-.36, .12, .3], [-.62, .18, .2]];
  for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k++) {
    const X = (x + .5) / S * 2 - 1, Y = 1 - (y + .5) / S * 2, n = fbm(x / S, y / S, 6, 6), m = fbm(x / S + .3, y / S + .7, 3, 4); let sea = 0, ray = 0, h = n * .5;
    for (const [a, b, q] of seas) sea = Math.max(sea, smooth(q * 1.45, q * .45, Math.hypot(X - a, Y - b) + (m - .5) * .55 + (n - .5) * .22));
    for (const [a, b, q] of rays) { const D = Math.hypot(X - a, Y - b), w = Math.atan2(Y - b, X - a); ray += (.5 + .5 * Math.sin(w * 11 + a * 40) * Math.sin(w * 5 + 1)) * Math.max(0, 1 - D / q) ** 1.6 * .5 + Math.exp(-((D / .03) ** 2)) * .5; }
    A[k] = (.80 + (n - .5) * .35) * (1 - sea * .46) + ray * .2; H[k] = h * (1 - sea * .75);
  }
  for (const [a, b, q] of pits) { const x0 = Math.floor((a - q * 1.5 + 1) / 2 * S), y0 = Math.floor((1 - b - q * 1.5) / 2 * S), w = Math.ceil(q * 1.5 * S); for (let y = Math.max(0, y0); y < Math.min(S, y0 + w); y++) for (let x = Math.max(0, x0); x < Math.min(S, x0 + w); x++) { const D = Math.hypot((x + .5) / S * 2 - 1 - a, 1 - (y + .5) / S * 2 - b) / q; if (D < 1.5) H[y * S + x] += (D < 1 ? D * D - .75 : .25 * (1.5 - D) * 2) * q * 5; } }
  for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k++) {
    const X = (x + .5) / S * 2 - 1, Y = 1 - (y + .5) / S * 2, R = X * X + Y * Y; if (R > 1) continue; const z = Math.sqrt(1 - R), hx = (H[k + 1] ?? H[k]) - H[k - 1 < 0 ? k : k - 1], hy = (H[k - S] ?? H[k]) - (H[k + S] ?? H[k]), l = z ** .25 - (hx * -.5 + hy * .12) * S / 130, v = A[k] * smooth(-.02, 1, l) * (.86 + .14 * z);
    d.data.set([v * 255, v * 250, v * 238, smooth(1, .97, Math.sqrt(R)) * 255], k * 4);
  }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ---------- Weather. Each kind lasts a while, then drifts into the next ---------- */
const WEATHER = { flurries: { snow: .3, wind: .2, clear: .8, cover: .4, time: 150 }, heavy: { snow: 1, wind: .95, clear: .3, cover: .85, time: 110 }, easing: { snow: .35, wind: .35, clear: .7, cover: .9, time: 80 }, clear: { snow: .015, wind: .06, clear: 1, cover: .8, time: 260 } };
class Weather {
  gust = U.gust.value; name = 'flurries'; left = WEATHER.flurries.time; snow = .3; wind = .2; clear = .8; cover = .35;
  /** Jumps straight to a kind of weather. */
  set(name) { const { time, ...now } = WEATHER[name]; Object.assign(this, now, { name, left: time }); }
  step(dt) {
    if ((this.left -= dt) <= 0) { this.name = { flurries: this.passed ? 'clear' : 'heavy', heavy: 'easing', easing: 'clear', clear: 'flurries' }[this.name]; this.passed ||= this.name === 'easing'; this.left = WEATHER[this.name].time; } // the storm comes once, then flurries and clear skies take turns
    const to = WEATHER[this.name], k = 1 - Math.exp(-dt / 14); for (const q of ['snow', 'wind', 'clear']) this[q] += (to[q] - this[q]) * k;
    this.cover = clamp(this.cover + dt * (this.snow * .0042 - (this.cover - .5) * .0024), .3, .94);
  }
}

/* ---------- Footprints and wheel ruts. One picture repeats across town and is wiped ahead of the player ---------- */
class Tracks {
  constructor(S) { this.c = document.createElement('canvas'); this.c.width = this.c.height = this.s = S; this.g = this.c.getContext('2d'); this.g.fillRect(0, 0, S, S); this.t = new THREE.CanvasTexture(this.c); this.t.wrapS = this.t.wrapT = THREE.RepeatWrapping; this.t.flipY = false; U.track.value = this.t; }
  /** Draws at every place the repeating picture touches. */
  each(x, z, fn) { const { s, g } = this, m = s / TRACK, X = ((x * m) % s + s) % s, Y = ((z * m) % s + s) % s; for (const a of [0, s, -s]) for (const b of [0, s, -s]) if (Math.abs(X + a - s / 2) < s / 2 + 60 && Math.abs(Y + b - s / 2) < s / 2 + 60) { g.save(); g.translate(X + a, Y + b); g.scale(m, m); fn(g); g.restore(); } this.t.needsUpdate = true; }
  add(x, z, ry, kind) {
    if (Math.hypot(x - U.me.value.x, z - U.me.value.z) > TRACK / 2 - 1) return;
    if (kind === 'wheel') { this.each(x, z, g => { g.rotate(-ry); g.fillStyle = 'rgba(200,200,200,.8)'; g.fillRect(-.045, -.2, .09, .4); }); return; }
    const k = (this.foot = -(this.foot || 1)) * .1; this.each(x + Math.cos(ry) * k, z - Math.sin(ry) * k, g => { g.rotate(-ry); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, .06, .058, .1, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(0, -.1, .042, .052, 0, 0, 7); g.fill(); });
  }
  /** Wipes the strips coming into range and lets falling snow fill the rest. */
  step(x, z, dt, snow) {
    const H = TRACK / 2, W = 3, old = this.at ??= [x, z]; this.age = (this.age || 0) + dt * (.15 + snow);
    if (Math.hypot(x - old[0], z - old[1]) > 2.5) { this.g.fillStyle = '#000'; this.g.fillRect(0, 0, this.s, this.s); this.t.needsUpdate = true; this.at = [x, z]; } // a jump: nothing here belongs to this place
    else if (Math.abs(x - old[0]) > 1 || Math.abs(z - old[1]) > 1) { const dx = Math.sign(x - old[0]), dz = Math.sign(z - old[1]); this.each(x + dx * H, z, g => { g.fillStyle = '#000'; if (Math.abs(x - old[0]) > .01) g.fillRect(-W / 2, -TRACK, W, TRACK * 2); }); this.each(x, z + dz * H, g => { g.fillStyle = '#000'; if (Math.abs(z - old[1]) > .01) g.fillRect(-TRACK, -W / 2, TRACK * 2, W); }); this.at = [x, z]; }
    if (this.age > 6) { this.age = 0; this.g.fillStyle = 'rgba(0,0,0,.05)'; this.g.fillRect(0, 0, this.s, this.s); this.t.needsUpdate = true; }
  }
}

/** Baked shade for the whole town: how open each half metre is, and whether the moon reaches it. The picture has a tile for each level, openness first, then moonlight. */
async function loadShade(low) {
  const n = low ? 330 : 660, h = low ? 16 : 32, i = await createImageBitmap(await (await fetch(`tex/shade${low ? '-s' : ''}.webp`)).blob()), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), out = new Uint8Array(n * n * h * 2); c.width = c.height = n;
  for (let y = 0; y < h * 2; y++) { g.drawImage(i, -(y % 8) * n, -(y >> 3) * n); const d = g.getImageData(0, 0, n, n).data, o = (y % h) * n * n * 2 + (y >= h ? 1 : 0); for (let k = 0; k < n * n; k++) out[o + k * 2] = d[k * 4]; }
  i.close(); const t = new THREE.Data3DTexture(out, n, n, h); t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; U.shade.value = t;
}

/* ---------- Trees ---------- */
function bareTree(S, r, x, z, h = 6) {
  const b = S.bark, grow = (a, d, len, rad, lv) => { const e = a.map((q, i) => q + d[i] * len), m = a.map((q, i) => (q + e[i]) / 2 + (r() - .5) * len * .12); b.loft([[...a, rad, rad], [...m, rad * .85, rad * .85], [...e, rad * .62, rad * .62]], '#8a7866', lv ? 6 : 12, { sub: 2, right: Math.abs(d[0]) > .8 ? [0, 0, 1] : [1, 0, 0] }); if (lv > 2) for (const s of [0, 1]) { const w = len * (s ? .75 : 1), q = Math.hypot(d[0], d[2]) || 1, side = s ? [0, d[2] / q * w * .5, w * .5] : [d[2] / q * w * .9, 0, -d[0] / q * w * .9]; sprig(S.fir, s ? 'tall' : 'twigs', a, a.map((v, i) => v + d[i] * len * 3.1 + (i === 1 ? len * .3 : 0)), side, [d[0] * .3, 1, d[2] * .3]); } if (lv < 4) for (let k = 0; k < (lv ? 2 : 4); k++) { const t = [d[0] + (r() - .5) * 1.5, d[1] * .8 + r() * .35, d[2] + (r() - .5) * 1.5], l = Math.hypot(...t); grow(e, t.map(q => q / l), len * (.6 + r() * .2), rad * .6, lv + 1); } };
  grow([x, 0, z], [0, 1, 0], h * .34, h * .026, 0); { const R = h * .026; b.lathe(x, z, [[R * 2.3, -.05], [R * 1.5, .1], [R * 1.08, .32], [R * .8, .5]], '#8a7866', 12); }
}
/** The old tree drew this many random numbers. Drawing them still keeps every street as it was, which the baked shade in tex/ relies on. */
function treeDraws(r, h) { const rad = t => (1 - t) ** .92 * h * .33 + .16; for (let k = 0; k < 16; k++) for (let ring = 0; ring < 3; ring++) for (let n = Math.round(10 + rad((k + ring * .3) / 16) * (1 - ring * .1) * 12) * 5; n > 0; n--) r(); for (let k = 0; k < 170 + 57; k++) r(); }
function stall(S, r, kind, town) { // open side is +z
  const p = S.wood, c = [pick(r, ['#8c2a24', '#1f4a3a', '#2a3a6a', '#7a4a18']), '#d8cdb4'];
  for (const x of [-1.4, 1.4]) for (const z of [-.7, .7]) p.box(x, 0, z, .1, z > 0 ? 2.25 : 2.55, .1, '#4a2e18'); p.box(0, 0, .45, 2.8, .9, .1, '#5a3a20'); p.box(0, .88, .15, 3, .08, .95, '#6b4524', ''); p.box(0, 0, -.7, 2.8, 2, .06, '#4a2e18');
  for (let i = 0; i < 9; i++) { const a = -1.6 + i * .3556, b = a + .3556; p.quad([a, 2.2, 1.05], [b, 2.2, 1.05], [b, 2.75, -.9], [a, 2.75, -.9], c[i % 2]); p.quad([b, 2.19, 1.05], [a, 2.19, 1.05], [a, 2.74, -.9], [b, 2.74, -.9], rgb(c[i % 2], .55)); p.quad([a, 2, 1.06], [b, 2, 1.06], [b, 2.2, 1.05], [a, 2.2, 1.05], c[i % 2]); }
  const g = S.goods; g.at(0, .96, .15, () => { if (kind === 0) { const b = S.prop, q = rng(5); [['apple', .92, [1, 1, 1]], ['lemon', [1.12, .84, 1.12], [1.2, .5, .12]], ['pears', [1.35, .95, 1.35], [1, 1, 1]], ['lemon', .92, [1, 1, 1]], ['apple', .86, [.75, 1.25, .5]]].forEach(([n, s, c], k) => { const x = -1.12 + k * .56; prop(b, 'basket', x, 0, .06, Math.PI / 2 + (q() - .5) * .12, 1.28, [1.5, 1.4, 1.25], 0); for (const [l, nx, nz] of [[0, 3, 4], [1, 2, 3], [2, 1, 2]]) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) prop(b, n, x + (i - (nx - 1) / 2) * .098 + (q() - .5) * .012, .04 + l * .066, .06 + (j - (nz - 1) / 2) * .1 + (q() - .5) * .02, q() * 6.28, s, c, (q() - .5) * 1.4); });
      S.f.at(0, -.96, 0, () => { prop(b, 'crate', -.85, 0, .62, .06, 1); prop(b, 'crate', .8, 0, .6, -.1, 1); prop(b, 'crate', .86, .325, .58, .14, .92); }); } else if (kind === 1) for (let k = 0; k < 9; k++) { const x = -1.2 + k * .3; if (k % 2) p.wreath(x, 1.15, .23, .16, r); g.at(x, 0, 0, () => g.swag([-.12, .1, -.2], [.12, .1, .25], 0, r, .08)); } else for (let k = 0; k < 8; k++) { const x = -1.2 + k * .34; g.sph(x, .12, 0, .13, .12, .13, '#24120a', 9, 7); g.sph(x, .19, 0, .1, .06, .1, '#d8ccb4', 9, 5); g.sph(x, .255, 0, .024, .024, .024, '#c01a1a', 5, 4); } });
  g.box(0, 1.85, .7, .15, .22, .15, [3, 1.75, .7], ''); p.box(0, 2.07, .7, .2, .05, .2, '#1a1a1e', ''); town.glow(0, 1.95, .7, 1.3);
}

/* ---------- Build everything ---------- */
export async function buildTown(scene, { low, renderer }, progress) {
  const r = rng(1843), light = new LightMap(low ? 768 : 1024); tier.low = low;
  U.light.value = light.tex;
  const nc = document.createElement('canvas'); nc.width = nc.height = 256; const ng = nc.getContext('2d'), nd = ng.createImageData(256, 256); for (let y = 0, k = 0; y < 256; y++) for (let x = 0; x < 256; x++, k += 4) { const v = clamp((fbm(x / 256, y / 256, 4, 5) - .5) * 1.8 + .5, 0, 1) * 255; nd.data.set([v, v, v, 255], k); } ng.putImageData(nd, 0, 0);
  U.noise.value = new THREE.CanvasTexture(nc); U.noise.value.wrapS = U.noise.value.wrapT = THREE.RepeatWrapping;
  const [T] = await Promise.all([loadScans(), loadShade(low).catch(e => console.warn('no baked shade', e)), loadEvergreen(low)]), tracks = new Tracks(low ? 512 : 1024), weather = new Weather(); await progress(.12);
  const std = (o, l) => lit({ vertexColors: true, roughness: .9, ...o }, l), settle = ({ gN, n2 }) => { const a = float(.6).sub(U.cover.mul(.4)); return smoothstep(a, a.add(.3), gN.y.add(n2.sub(.5).mul(.5))); }, glowing = ({ base }) => max(base.sub(1), 0), atlas = windowAtlas();
  const M = {
    brick: std({}, { scan: T.brick, snow: settle }), paint: std({ roughness: .72 }, { scan: T.plaster, snow: settle }), wood: std({ roughness: .62 }, { scan: T.wood, snow: settle }), slate: std({ roughness: .6 }, { scan: T.slate, snow: ({ gN, n1, n2, h }) => smoothstep(.3, .62, gN.y.mul(.55).add(n1.mul(.75)).sub(n2.mul(.25)).add(U.cover.sub(.4).mul(.55)).sub(h.sub(.5).mul(.14))), sparkle: !low }),
    tree: std({}, { self: glowing }), win: std({ roughness: .4 }, { base: roomNode(atlas, roomAtlas(), layerAtlas()).mul(paint), window: true, self: ({ base }) => base.mul(1.15).add(reflection(0)) }),
    bark: std({}, { scan: T.bark, snow: ({ gN, n1, h }) => smoothstep(.25, .6, gN.y.add(n1.mul(.3)).add(h.mul(.2)).add(gN.x.mul(.12))).mul(U.cover) }), fir: firMaterial(), prop: propMaterial(), shiny: shinyMaterial(varnish(1)),
    goods: std({ roughness: .55 }, { self: ({ base }) => base.mul(vec3(.713, .57, .41)) }),
    glass: Object.assign(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), { colorNode: reflection(low ? 3 : 6) }), sign: std({ map: signAtlas(), roughness: .5 }, { self: ({ base }) => base.mul(.18) }),
  };
  const town = { glow: windowAtlas(true), solids: [], panes: [], lamps: [], boxes: [], circles: [], shops: [], stalls: [], goods: [], rooms: [], M, light, places: {} }, smoke = [], halos = [], KEYS = ['tree', 'brick', 'paint', 'wood', 'slate', 'win', 'goods', 'glass', 'sign', 'fir', 'prop', 'bark'];
  const stock = {}, stocked = {}, set = () => { const f = new Frame(), S = { f }; for (const k of KEYS) S[k] = new Batch(f); S.goods.q = low ? .5 : .75; S.paint.fir = S.goods.fir = S.wood.fir = S.fir; S.paint.q = S.wood.q = low ? .6 : 1; S.smoke = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(f.m); smoke.push(v.x, v.y, v.z); }; S.stock = (type, W, x) => { // shops of a kind share a few window displays
      const b = Math.max(2, Math.round(W / .8) * .8), key = `${type}${b.toFixed(1)}${(stocked[type] = (stocked[type] || 0) + 1) % 2}`; if (!stock[key]) { const q = Object.assign(new Batch(), { q: low ? .6 : 1 }); GOODS[type](q, b, r); lampLit(q, [[-b * .22, 1.95, -.05], [b * .22, 1.95, -.05]], .42, 1.25); stock[key] = q.geometry(true); }
      const m = new THREE.Mesh(stock[key], M.goods); m.matrixAutoUpdate = false; m.matrix.copy(f.m).multiply(new THREE.Matrix4().makeTranslation(x, .67, 0)).scale(new THREE.Vector3(W / b, 1, 1)); m.matrixWorldNeedsUpdate = true; scene.add(m); const v = S.world(x, 0, 0); town.goods.push([m, v.x, v.z]);
    }; S.room = (type, W) => { const b = Math.max(3, Math.round(W / 1.2) * 1.2), key = 'room' + type + b.toFixed(1); if (!stock[key]) { const q = Object.assign(new Batch(), { q: low ? .6 : 1 }); shopRoom(q, b, type, rng(b * 100 + type.length * 7 + type.charCodeAt(0))); stock[key] = q.geometry(true); }
      const m = new THREE.Mesh(stock[key], M.goods); m.matrixAutoUpdate = false; m.matrix.copy(f.m).scale(new THREE.Vector3(W / b, 1, 1)); m.matrixWorldNeedsUpdate = true; scene.add(m); const v = S.world(0, 0, 0), i = S.world(0, 0, -2.4), k = S.world(-W / 2 + Math.min(W * .31, 1.8) + .1, .03, -2.95); town.goods.push([m, v.x, v.z]); town.rooms.push({ x: k.x, y: k.y, z: k.z, ry: Math.atan2(v.x - i.x, v.z - i.z), type }); light.add(k.x, k.z, 3.2, WARM, .5);
    }; S.world = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(f.m); S.solid = (x, y, z, w, h, d, c) => town.solids.push({ m: f.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y + h / 2, z)).scale(new THREE.Vector3(w, h, d)), c }); return S; };
  const finish = S => { for (const k of KEYS) if (S[k].i.length) { const m = new THREE.Mesh(S[k].geometry(k === 'goods' || k === 'tree'), M[k]); m.matrixAutoUpdate = false; m.castShadow = !low && k !== 'glass' && k !== 'win' && k !== 'sign' && k !== 'goods' && k !== 'fir'; m.receiveShadow = !low && k !== 'glass' && k !== 'goods'; if (k === 'glass') m.renderOrder = 2; scene.add(m); if (k === 'win') town.panes.push(m.geometry); } };
  const box = (x, z, w, d) => town.boxes.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]), circle = (x, z, q) => town.circles.push([x, z, q]);
  const glowAt = S => (x, y, z, s = 1) => { const v = S.world(x, y, z); halos.push([v.x, v.y, v.z, s, 1]); };

  let typeN = 0; const used = {};
  const nextShop = () => { const t = TYPES[typeN++ * 5 % 12], k = used[t] = (used[t] ?? -1) + 1; return { type: t, sign: TYPES.indexOf(t) * 4 + k % 4 }; };
  /** A row of buildings: centre of the frontage, facing angle, length. */
  function row(S, x, z, ry, len, D, chance, corners, force = {}) {
    const n = Math.max(1, Math.round(len / 7.2)), ws = Array.from({ length: n }, () => .82 + r() * .36), sum = ws.reduce((a, b) => a + b); let u = -len / 2;
    ws.forEach((q, k) => {
      const w = q / sum * len, c = u + w / 2; u += w; const shop = force[k] || (r() < chance ? nextShop() : null), sides = corners ? [...(k === 0 ? [-1] : []), ...(k === n - 1 ? [1] : [])] : [];
      S.f.at(x + Math.cos(ry) * c, .14, z - Math.sin(ry) * c, () => {
        building(S, r, w, D, { floors: 2 + Math.floor(r() * 2.2), ...shop, sides, shop: (sx, W, type) => { const v = S.world(sx, 0, 1.2), f = S.world(sx, 0, 0), l = S.world(sx, 0, 1.6); light.add(l.x, l.z, 5.2, type === 'apoth' ? [150, 220, 170] : WARM, .62); town.shops.push({ type, x: v.x, z: v.z, ry, w: W, fx: f.x, fz: f.z }); } });
        if (!shop) { const v = S.world(0, 0, 1); light.add(v.x, v.z, 4, WARM, .16); }
        if (shop?.special) { // Scrooge's candle, unlit until he has his letter
          const cb = new Batch(), at = S.world(w * .33, 0, 1.4), spot = S.world(0, 0, 0); cb.at(spot.x, spot.y, spot.z, () => windowAt({ win: cb, paint: { box() { } } }, rng(5), w * .33, 1, 1.1, 1.8, .012, { litK: 1, cell: 1 }), ry); const m = new THREE.Mesh(cb.geometry(), M.win); m.visible = false; scene.add(m); town.candle = () => { if (m.visible) return; m.visible = true; light.add(at.x, at.z, 5, WARM, .5); };
        }
        if (shop?.special) town.places[shop.special] = { p: S.world(0, 0, 1.6), ry, door: S.world(0, 1.72, .12) };
      }, ry);
    });
  }
  let done = 0; const total = N * N + 14;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const cx = blockAt(i), cz = blockAt(j), S = set(), sp = Object.keys(SPECIAL).find(k => SPECIAL[k][0] === i && SPECIAL[k][1] === j), near = Math.hypot(i - 2, j - 2), chance = clamp(1.05 - near * .24, .18, .95);
    if (!sp) {
      const D = 10, scrooge = i === 3 && j === 2 ? { 1: { sign: 48, style: 'stone', floors: 3, special: 'scrooge' } } : {};
      const toy = { type: 'toy', sign: 0 }, dress = { type: 'dress', sign: 4 };
      row(S, cx, cz + HALF, 0, 34, D, chance, true, j === 1 && i === 2 ? { 1: toy, 3: dress } : j === 3 && i === 3 ? { 2: { type: 'toy', sign: 2 } } : {}); row(S, cx, cz - HALF, Math.PI, 34, D, chance, true, i === 2 && j === 3 ? { 1: { type: 'dress', sign: 6 }, 3: { type: 'poult', sign: 15 } } : {});
      row(S, cx + HALF, cz, Math.PI / 2, 34 - 2 * D, D, chance, false); row(S, cx - HALF, cz, -Math.PI / 2, 34 - 2 * D, D, chance, false, i === 3 && j === 2 ? { 0: scrooge[1] } : {});
      box(cx, cz, 34.3, 34.3);
    } else if (sp === 'square') S.f.at(cx, .14, cz, () => {
      const g = glowAt(S); treeDraws(r, 10.5); const tree = christmasTree(10.5, M.shiny); for (const o of [tree.green, tree.trim]) { o.position.set(cx, .14, cz); scene.add(o); } for (const f of tree.flames) g(...f, .32); g(0, 10.8, 0, 1.5);
      S.tree.lathe(0, 0, [[.2, 1.0], [1.5, 1.35], [1.05, 4], [.55, 7], [.06, 9.6]], '#060b07', 14); S.wood.cyl(0, .5, 0, .2, .17, 1.4, '#4a3524', 10); S.wood.lathe(0, 0, [[.7, 0], [.82, .3], [.86, .62], [.8, .64], [0, .6]], '#6b4a2c', 18); for (const y of [.12, .46]) S.paint.lathe(0, 0, [[.76 + y * .16, y], [.775 + y * .16, y + .02], [.785 + y * .16, y + .06], [.77 + y * .16, y + .08]], '#2a2a2e', 18);
      { const q = rng(9), c = ['#7a1c22', '#1f4a3a', '#c8b48a', '#2a3a6a', '#8a6a3a']; for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283 + q() * .3, R = 1.12 + q() * .35, w = .24 + q() * .22, h = .14 + q() * .24, d = .2 + q() * .2; S.f.at(Math.sin(a) * R, 0, Math.cos(a) * R, () => { S.paint.box(0, 0, 0, w, h, d, c[k % 5]); S.goods.box(0, .001, 0, w + .008, h + .006, .035, k % 2 ? '#c9a24a' : '#b3202a'); S.goods.box(0, .001, 0, .035, h + .008, d + .008, k % 2 ? '#c9a24a' : '#b3202a'); for (const s of [-1, 1]) S.goods.sph(s * .035, h + .025, 0, .04, .018, .02, k % 2 ? '#c9a24a' : '#b3202a', 6, 4); }, q() * 6.283); } } light.add(cx, cz, 13, AMBER, .75); circle(cx, cz, 2.2); circle(cx, cz, 1);
      [[-11, -11, 0, 0], [-4, -12.5, 0, 1], [4, -12.5, 0, 2], [11, -11, 0, 0], [-13.5, 0, Math.PI / 2, 2], [13.5, 1, -Math.PI / 2, 1]].forEach(([x, z, ry, k]) => { S.f.at(x, 0, z, () => { stall(S, r, k, { glow: g }); const v = S.world(0, 0, 1.2), q = S.world(0, 0, -.25); light.add(v.x, v.z, 6, WARM, .7); town.stalls.push({ x: q.x, z: q.z, ry }); }, ry); ry ? box(cx + x, cz + z, 1.7, 3.1) : box(cx + x, cz + z, 3.1, 1.7); });
      S.f.at(8.5, 0, 9, () => { S.paint.lathe(0, 0, [[.28, 0], [.3, .7], [.42, .8], [.42, .92], [.3, .9], [0, .88]], '#2a2a2e', 12); for (let k = 0; k < 16; k++) S.goods.sph(Math.cos(k * 2.4) * .1 * Math.sqrt(k), .92, Math.sin(k * 2.4) * .1 * Math.sqrt(k) * .7, .05, .04, .05, k % 3 ? '#5a2a14' : [3.4, .9, .15], 6, 4); g(0, 1, 0, 1); }); light.add(cx + 8.5, cz + 9, 6, [255, 120, 40], .7); circle(cx + 8.5, cz + 9, .5); town.places.brazier = { x: cx + 8.5, z: cz + 9 };
      for (const [x, z, ry] of [[-7, 12, Math.PI], [7, 14, Math.PI], [-12, 8, Math.PI / 2]]) { S.f.at(x, 0, z, () => { for (const s of [-.75, .75]) { S.paint.box(s, 0, 0, .06, .45, .5, '#1a1a1e'); S.paint.box(s, .45, -.24, .06, .5, .05, '#1a1a1e'); } for (let k = 0; k < 4; k++) S.wood.box(0, .45, -.18 + k * .13, 1.8, .04, .1, '#5a3a20', ''); for (let k = 0; k < 3; k++) S.wood.box(0, .6 + k * .13, -.24, 1.8, .1, .04, '#5a3a20', ''); }, ry); circle(cx + x, cz + z, .7); }
      for (const [x, z] of [[-5.5, 7.5], [.2, 7.7]]) { S.wood.cyl(x, 0, z, .035, .028, 2.05, '#4a3220', 7); S.f.at(x, 2.05, z, () => { S.paint.box(0, 0, 0, .24, .03, .24, '#1a1a1e', ''); S.goods.box(0, .03, 0, .17, .25, .17, [2.6, 1.45, .5], ''); for (const s of [-1, 1]) for (const q of [-1, 1]) S.paint.bar([s * .095, .03, q * .095], [s * .095, .29, q * .095], .01, '#1a1a1e', 4); S.paint.box(0, .28, 0, .26, .1, .26, '#1a1a1e', 'b', .09); }); g(x, 2.2, z, .9); light.add(cx + x, cz + z, 5, WARM, .42); circle(cx + x, cz + z, .1); } // the carol singers' lanterns
      town.places.square = { x: cx, z: cz };
    }); else if (sp === 'church') S.f.at(cx, .14, cz, () => {
      const b = S.brick, p = S.paint, st = '#a89c88', H = 8.5; // nave runs along x with the tower at the west end
      S.f.at(3, 0, -3, () => {
        p.box(0, 0, 0, 20, H, 10, st, 'bt'); for (const s of [-1, 1]) { S.slate.quad(s > 0 ? [-10.3, H - .3, 5.5] : [10.3, H - .3, -5.5], s > 0 ? [10.3, H - .3, 5.5] : [-10.3, H - .3, -5.5], s > 0 ? [10.3, H + 5.5, 0] : [-10.3, H + 5.5, 0], s > 0 ? [-10.3, H + 5.5, 0] : [10.3, H + 5.5, 0], '#5c5f6e'); p.tri(s > 0 ? [10, H, 5] : [-10, H, -5], s > 0 ? [10, H, -5] : [-10, H, 5], [s * 10, H + 5.3, 0], st); }
        for (const s of [-1, 1]) for (let k = 0; k < 5; k++) S.f.at(-8 + k * 4, 0, s * 5, () => { S.win.quad([-.7, 2.2, .03], [.7, 2.2, .03], [.7, 5.6, .03], [-.7, 5.6, .03], [1.25, 1.1, 1], winUV(7)); S.win.tri([-.7, 5.6, .03], [.7, 5.6, .03], [0, 6.7, .03], [1.1, .7, .35]); for (const q of [-1, 1]) { p.box(q * .82, 2, .12, .2, 3.7, .26, TRIM, 'k'); p.bar([q * .82, 5.6, .12], [0, 7, .12], .12, TRIM, 6); p.box(q * 2, 0, .4, .7, 6, .8, st, 'kb', .1); } p.box(0, 1.9, .14, 1.9, .16, .3, TRIM, 'k'); const v = S.world(0, 0, 2); light.add(v.x, v.z, 4.5, [230, 150, 130], .3); }, s > 0 ? 0 : Math.PI);
      });
      S.f.at(-10, 0, -3, () => { const h = 17; p.box(0, 0, 0, 6.4, h, 6.4, st, 'bt'); for (const a of [0, 1, 2, 3]) S.f.at(0, 0, 0, () => { for (const x of [-3.2, 3.2]) p.box(x, 0, 3.2, .8, h + .6, .8, TRIM, 'b', .08); p.box(0, 8.5, 3.25, 6.8, .3, .3, TRIM, 'k'); p.box(0, h - .3, 3.25, 7, .4, .4, TRIM, 'k'); for (const x of [-1, 1]) { S.win.quad([x - .5, 12.4, 3.24], [x + .5, 12.4, 3.24], [x + .5, 15.4, 3.24], [x - .5, 15.4, 3.24], [.5, .33, .16], winUV(5)); p.box(x, 15.4, 3.3, 1.3, .2, .2, TRIM, 'k'); } S.f.at(0, 10.4, 3.3, () => { S.goods.grid(24, 1, (u, v) => { const q = v ? 0 : 1.15; return [Math.sin(u * 6.283) * q, -Math.cos(u * 6.283) * q, .02]; }, [1.25, 1.05, .75]); for (let k = 0; k < 12; k++) S.goods.at(0, 0, .04, () => S.goods.box(0, .86, 0, .07, .2, .02, '#0c0a08', 'k'), 0, 0, k * Math.PI / 6); S.goods.at(0, 0, .06, () => S.goods.box(0, 0, 0, .07, .85, .02, '#0c0a08', 'k'), 0, 0, -.3); S.goods.at(0, 0, .06, () => S.goods.box(0, 0, 0, .09, .55, .02, '#0c0a08', 'k'), 0, 0, 2.1); }); }, a * Math.PI / 2);
        S.slate.lathe(0, 0, [[4.4, h], [3.4, h + 1.6], [1.6, h + 8], [.08, h + 15], [0, h + 15]], '#6d7080', 8); p.bar([0, h + 15, 0], [0, h + 17, 0], .05, '#d8a83c'); p.box(0, h + 16.2, 0, .9, .1, .1, '#d8a83c', '');
        door(S, r, 0, 3.22, '#4d1519'); S.win.quad([-.5, 2.3, 3.3], [.5, 2.3, 3.3], [.5, 2.74, 3.3], [-.5, 2.74, 3.3], [1.4, 1, .55], winUV(3)); const v = S.world(0, 0, 5); light.add(v.x, v.z, 6, WARM, .6); });
      box(cx + 3, cz - 3, 21.8, 11.8); box(cx - 10, cz - 3, 7, 7);
      for (let k = 0; k < 26; k++) { const x = -1 + (k % 9) * 1.9 + (r() - .5) * .5, z = 6.6 + Math.floor(k / 9) * 2.9, h = .7 + r() * .5; S.f.at(x, 0, z, () => { p.box(0, -.1, 0, .62, h, .14, '#8a867c', '', .01); if (r() < .4) { p.box(0, h - .1, 0, .12, .5, .1, '#8a867c'); p.box(0, h + .12, 0, .4, .12, .1, '#8a867c', ''); } else p.sph(0, h - .1, 0, .3, .2, .07, '#8a867c', 10, 5); }, (r() - .5) * .3, (r() - .5) * .16, (r() - .5) * .16); circle(cx + x, cz + z, .35); }
      bareTree(S, r, -14, 12, 8); circle(cx - 14, cz + 12, .35); bareTree(S, r, 15, -13.5, 7); circle(cx + 15, cz - 13.5, .35); bareTree(S, r, -14.5, -14, 7); circle(cx - 14.5, cz - 14, .35);
      town.places.church = { x: cx - 10, z: cz + 2.4 };
    }); else S.f.at(cx, .14, cz, () => { // park and pond
      const p = S.paint;
      for (const s of [-1, 1]) for (const a of [0, 1]) for (let u = -16.5; u <= 16.5; u += .3) if (Math.abs(u) > 1.8) { const [x, z] = a ? [s * 16.6, u] : [u, s * 16.6]; p.box(x, 0, z, .03, 1.1, .03, '#15151a', 'b'); if (Math.round(u / .3) % 8 === 0) { p.box(x, 0, z, .12, 1.3, .12, '#15151a', 'b'); p.sph(x, 1.36, z, .08, .08, .08, '#15151a', 6, 5); } }
      for (const s of [-1, 1]) for (const q of [-1, 1]) { p.box(q * 9.2, 1, s * 16.6, 14.8, .05, .05, '#15151a', ''); p.box(s * 16.6, 1, q * 9.2, .05, .05, 14.8, '#15151a', ''); box(cx + q * 9.2, cz + s * 16.6, 14.8, .3); box(cx + s * 16.6, cz + q * 9.2, .3, 14.8); }
      for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283 + .3, R = 13.6 + r() * 1.4, x = Math.cos(a) * R, z = Math.sin(a) * R; if (Math.abs(x) < 2 || Math.abs(z) < 2) continue; bareTree(S, r, x, z, 6 + r() * 2.5); circle(cx + x, cz + z, .3); }
      p.loft([[-10.4, .06, 0, .3], [-7, .08, 5.5, .35], [0, .07, 7.6, .3], [7, .08, 5.5, .35], [10.4, .06, 0, .3], [7, .08, -5.5, .35], [0, .07, -7.6, .3], [-7, .08, -5.5, .35], [-10.4, .06, 0, .3]], '#dfe6f5', 8, { sub: 6, right: [0, 1, 0] });
      S.f.at(-11.5, 0, 9.5, () => { const w = '#e6ebf6'; p.sph(0, .5, 0, .6, .55, .6, w, 14, 10); p.sph(0, 1.25, 0, .42, .4, .42, w, 14, 10); p.sph(0, 1.8, 0, .28, .27, .28, w, 12, 9); p.loft([[0, 1.8, .26, .035], [0, 1.79, .5, .005]], '#e07a1e', 6); for (const [x, y, z] of [[-.1, 1.88, .25], [.1, 1.88, .25], [0, 1.35, .41], [0, 1.15, .41]]) p.sph(x, y, z, .03, .03, .03, '#0c0c10', 6, 5); p.lathe(0, 0, [[.34, 2], [.34, 2.03], [.2, 2.04], [.21, 2.4], [0, 2.4]], '#17151a', 14); for (const s of [-1, 1]) p.bar([s * .35, 1.35, 0], [s * .95, 1.7, .1], .02, '#2a211c'); p.lathe(0, 0, [[.33, 1.52], [.36, 1.6], [.3, 1.66]], '#a31621', 14); }, .7); circle(cx - 11.5, cz + 9.5, .7);
      for (const x of [-6, 6]) for (const s of [-1, 1]) { const v = [x, s * 9]; p.cyl(v[0], 0, v[1], .05, .04, 1.7, '#1a1a1e', 6); S.goods.sph(v[0], 1.8, v[1], .12, .15, .12, [3, 1.7, .6], 8, 6); halos.push([cx + v[0], 1.95, cz + v[1], 1, 1]); light.add(cx + v[0], cz + v[1], 8, WARM, .6); circle(cx + v[0], cz + v[1], .12); }
      town.places.pond = { x: cx, z: cz, rx: 10, rz: 7.3 };
    });
    finish(S); await progress(.18 + ++done / total * .6);
  }
  // the edge of town: houses on three sides, the river on the fourth
  for (let k = 0; k < N; k++) for (const [x, z, ry] of [[blockAt(k), -EDGE, 0], [-EDGE, blockAt(k), Math.PI / 2], [EDGE, blockAt(k), -Math.PI / 2]]) { const S = set(); row(S, x, z, ry, P, 10, .35, false); finish(S); if (k % 2) await progress(.18 + ++done / total * .6); }
  { const S = set(), p = S.paint; for (const s of [-1, 1]) for (const e of [-1, 1]) S.f.at(s * 156, .14, e * -156, () => { }, 0);
    for (let x = -156; x < 156; x += 6) { p.box(x + 3, 0, EDGE + .4, 6, 1.05, .5, '#8f897d'); p.box(x + 3, 1.05, EDGE + .4, 6.1, .14, .7, '#a49d8f', ''); p.box(x, 0, EDGE + .4, .7, 1.45, .8, '#a49d8f', 'b', .06); }
    for (const [x, z, ry, s] of [[-70, 185, .5, 1], [48, 200, -.4, 1.25], [118, 178, 1.2, .9]]) S.f.at(x, -2.6, z, () => { // ships at anchor
      p.loft([[0, 1.6, -9, .3, .4], [0, 1.1, -7, 2, 1.6], [0, .9, 0, 2.5, 1.9], [0, 1.1, 7, 1.7, 1.7], [0, 2, 10.5, .15, .4]], '#1d1512', 12); p.box(0, 2.4, 0, 3.6, .3, 14, '#3a2818', '');
      for (const [z, h] of [[-5, 13], [0, 17], [5.5, 14]]) { p.cyl(0, 2, z, .2, .08, h, '#2a1d14', 7); for (const y of [.5, .72, .9]) { p.bar([-3.6 * (1.4 - y), 2 + h * y, z], [3.6 * (1.4 - y), 2 + h * y, z], .08, '#2a1d14', 5); p.sph(0, 2 + h * y + .12, z, 3.1 * (1.4 - y), .16, .16, '#8a8272', 8, 5); } for (const s of [-1, 1]) for (const q of [-1.3, 0, 1.3]) p.bar([s * 2.3, 2.6, z + q], [0, 2 + h * .75, z], .02, '#1a1410', 3); } p.bar([0, 3, 10], [0, 5.5, 15], .12, '#2a1d14'); S.goods.box(0, 3.4, -8.4, .3, .4, .3, [4, 2.4, .9], ''); }, ry, 0, 0, s);
    finish(S); box(0, EDGE + .5, 320, 1); box(0, -EDGE - 1, 320, 2.6); box(-EDGE - 1, 0, 2.6, 320); box(EDGE + 1, 0, 2.6, 320); }
  await progress(.8);

  /* streets, pavements, river, ice */
  const flat = (w, d, m, x, y, z, seg = 1) => { const g = new THREE.PlaneGeometry(w, d, seg, seg).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) + x) / 2, (p.getZ(k) + z) / 2); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(p.count * 4).map((_, k) => k % 4 === 3 ? 16 : 255), 4, true)); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.receiveShadow = !low; scene.add(o); return o; };
  // snow lies deepest in the joints, and piles up or wears thin with the weather
  const road = std({ roughness: .4 }, { scan: T.cobble, wet: 1, sparkle: true, snow: ({ n1, n2, W, h }) => { const a = abs(mod(W.x.add(24), 48).sub(24)), b = abs(mod(W.z.add(24), 48).sub(24)), c = min(a, b); return smoothstep(.5, .78, n1.mul(.75).add(n2.mul(.28)).add(.14).add(smoothstep(2.7, 4, c).mul(.6)).sub(smoothstep(.12, .5, abs(abs(c.sub(2)).sub(.72))).oneMinus().mul(.55)).add(U.cover.sub(.4).mul(.5)).sub(h.sub(.45).mul(.42))); } });
  flat(SPANX, SPANX, road, 0, 0, 0);
  const path = std({ roughness: .6 }, { scan: T.flag, wet: 1, sparkle: true, snow: ({ n1, n2, W, h }) => { const c = max(abs(mod(W.x, 48).sub(24)), abs(mod(W.z, 48).sub(24))); return smoothstep(.42, .72, n1.mul(.62).add(n2.mul(.3)).add(smoothstep(16.6, 17.4, c).mul(smoothstep(17.3, 18.1, c).oneMinus()).mul(.3)).add(smoothstep(14, 17, c).oneMinus().mul(.32)).add(U.cover.sub(.4).mul(.5)).sub(h.sub(.5).mul(.24))); } });
  { const f = new Frame(), b = new Batch(f); // raised pavements with kerbs
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { b.box(blockAt(i), 0, blockAt(j), WALK * 2 - .5, .14, WALK * 2 - .5, '#ffffff'); for (const s of [-1, 1]) { b.box(blockAt(i), 0, blockAt(j) + s * (WALK - .12), WALK * 2, .15, .26, '#bdb8ae'); b.box(blockAt(i) + s * (WALK - .12), 0, blockAt(j), .26, .15, WALK * 2, '#bdb8ae'); } }
    const e = EDGE + 4; b.box(0, 0, -e + .5, 316, .14, 13, '#ffffff'); b.box(-e + .5, 0, 0, 13, .14, 316, '#ffffff'); b.box(e - .5, 0, 0, 13, .14, 316, '#ffffff'); b.box(0, 0, EDGE - 1.2, 316, .14, 3.6, '#ffffff');
    const m = new THREE.Mesh(b.geometry(), path); m.receiveShadow = !low; scene.add(m); }
  const banks = new Batch(); // shovelled snow along the kerbs
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let a = 0; a < 4; a++) for (let u = -17; u < 17; u += 5.6) if (r() < .62) { const L = 1.6 + r() * 2.6, h = .12 + r() * .22, o = u + r() * 2; banks.at(blockAt(i), 0, blockAt(j), () => banks.grid(low ? 9 : 16, low ? 5 : 8, (x, y) => { // low lumpy heaps with a ragged edge
    const X = o + (x - .5) * L, k = 1 - (2 * x - 1) ** 2, q = 1 - 2 * y, lump = Math.sin(X * 3.1 + o) * .5 + Math.sin(X * 7.3 + q * 2.6 + o * 3) * .3 + Math.sin(q * 5 + X * 4.7) * .2; return [X, -.03 + h * k ** .6 * (1 - q * q) ** .8 * (1 + lump * .38), WALK + .34 + q * (.13 + .32 * k ** .5 + .07 * Math.sin(X * 5.3 + o * 2))]; }, '#ffffff', { open: true }), a * Math.PI / 2); }
  { // heaps where the pavements and the square have been cleared
    const q = rng(77), heap = (x, z, R, h) => { const o = q() * 9; banks.at(x, 0, z, () => banks.grid(low ? 12 : 22, low ? 5 : 9, (u, v) => { const a = -u * 6.283, w = R * v * (1 + .16 * Math.sin(a * 3 + o) + .09 * Math.sin(a * 5 - o)), X = Math.sin(a) * w, Z = Math.cos(a) * w * .72; return [X, -.04 + h * (1 - v * v) ** 1.15 * (1 + .16 * Math.sin(X * 6 + o) + .13 * Math.sin(Z * 8 - o)), Z]; }, '#ffffff'), q() * 3); circle(x, z, R * .55); };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let a = 0; a < 4; a++) if (q() < .55) { const u = (q() < .5 ? -1 : 1) * (5 + q() * 9), s = (WALK + .15) * (a < 2 ? 1 : -1); heap(blockAt(i) + (a % 2 ? s : u), blockAt(j) + (a % 2 ? u : s), .75 + q() * .3, .5 + q() * .35); }
    const { x, z } = town.places.square; for (const [a, b, R] of [[-7.6, -13.6, 1.3], [7.6, -13.8, 1.5], [-14.4, 5.2, 1.4], [14.6, 6.4, 1.3], [-14.6, -5.4, 1.6], [3.6, 15.6, 1.2]]) heap(x + a, z + b, R, R * .62);
  }
  const bm = new THREE.Mesh(banks.geometry(), std({}, { snow: () => float(1), sparkle: true })); bm.receiveShadow = !low; scene.add(bm);
  const water = new THREE.MeshStandardMaterial({ color: '#0c1420', roughness: .16, metalness: .3, normalMap: U.snowTex.value, normalScale: new THREE.Vector2(.35, .35) }); flat(700, 260, water, 0, -2.6, EDGE + 131); town.water = water;
  const [pi, pj] = SPECIAL.park, ice = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(10.2, 1, 7.5), lit({ color: '#7c97b4', roughness: .12, metalness: .1 }, { wet: 1, sparkle: true, snow: ({ n1, n2 }) => smoothstep(.55, .85, n1.mul(.6).add(n2.mul(.5)).add(U.cover.sub(.4).mul(.3))).mul(.7) })); ice.position.set(blockAt(pi), .17, blockAt(pj)); scene.add(ice);

  /* street lamps */
  const spots = []; const addLamp = (x, z, ry, block) => { spots.push([x, z, ry]); town.lamps.push({ x, z, ry, block, on: 0, to: 0 }); circle(x, z, .16); };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const [dx, dz, ry] of [[-9, -19.5, 0], [9, -19.5, 0], [19.5, -9, 1], [19.5, 9, 1], [9, 19.5, 0], [-9, 19.5, 0], [-19.5, 9, 1], [-19.5, -9, 1]]) addLamp(blockAt(i) + dx, blockAt(j) + dz, ry, i * N + j);
  for (let x = -132; x <= 132; x += 24) addLamp(x, EDGE - .4, 0, -1);
  const lb = Object.assign(new Batch(), { q: low ? .6 : 1 }), iron = '#16181c';
  lb.lathe(0, 0, [[.2, 0], [.2, .12], [.13, .18], [.11, .55], [.14, .6], [.075, .68], [.06, 1.6], [.085, 1.66], [.06, 1.72], [.045, 2.85], [.09, 2.92], [.05, 3], [.12, 3.08]], iron, 12, { wave: (a, v) => .06 * Math.cos(a * 8) * (v < .8) });
  lb.bar([-.42, 2.7, 0], [.42, 2.7, 0], .02, iron, 6); lb.sph(-.44, 2.7, 0, .04, .04, .04, iron, 6, 5); lb.sph(.44, 2.7, 0, .04, .04, .04, iron, 6, 5);
  for (const s of [-1, 1]) for (const q of [-1, 1]) lb.bar([s * .11, 3.08, q * .11], [s * .19, 3.6, q * .19], .014, iron, 4); lb.box(0, 3.58, 0, .46, .05, .46, iron, ''); lb.box(0, 3.63, 0, .42, .2, .42, iron, 'b', .15); lb.sph(0, 3.9, 0, .05, .08, .05, iron, 6, 5);
  const posts = new THREE.InstancedMesh(lb.geometry(), M.paint, spots.length), gb = new Batch(); gb.box(0, 3.1, 0, .24, .48, .24, '#ffffff', '', -.07); const panes = new THREE.InstancedMesh(gb.geometry(), new THREE.MeshBasicMaterial(), spots.length), mt = new THREE.Matrix4();
  spots.forEach(([x, z, ry], k) => { mt.makeRotationY(ry * Math.PI / 2).setPosition(x, .14, z); posts.setMatrixAt(k, mt); panes.setMatrixAt(k, mt); panes.setColorAt(k, new THREE.Color(.05, .06, .09)); }); posts.castShadow = !low; posts.frustumCulled = panes.frustumCulled = false; scene.add(posts, panes);

  /* glow sprites, chimney smoke, snowfall */
  const lampHalo = halos.length; for (const l of town.lamps) halos.push([l.x, 3.45, l.z, 1.7, 0]);
  const uH = uniform(900), uFog = uniform(new THREE.Color()), viewZ = p => cameraViewMatrix.mul(vec4(p, 1)).z.negate(), put = m => (scene.add(m), m);
  const halo = put(cards(halos.flatMap(h => h.slice(0, 3)), { s: [halos.map(h => h[3]), 1], a: [halos.map(h => h[4]), 1] }, ({ at, s, a }, r) => { const w = windAt(at), f = varying(a.mul(exp(viewZ(at).mul(-.012))).mul(sin(U.time.mul(fract(at.x.mul(7)).mul(6).add(5)).add(at.z.mul(9))).mul(w.length().mul(.012).add(.06)).add(.93))); return { center: at.add(vec3(w.x, 0, w.y).mul(s).mul(.006)), size: s.mul(step(.01, a)), lift: s.mul(.3).min(.3), alpha: float(1), color: vec3(1, .62, .27).mul(pow(max(r.oneMinus(), 0), 2.4).mul(.34).add(smoothstep(0, .12, r).oneMinus().mul(.6))).mul(f) }; }, THREE.AdditiveBlending));
  const sm = [], sa = []; for (let k = 0; k < smoke.length; k += 3) for (let q = 0; q < 7; q++) { sm.push(smoke[k], smoke[k + 1], smoke[k + 2]); sa.push(q / 7 + r() * .05, r()); }
  put(cards(sm, { q: [sa, 2] }, ({ at, q }, r) => { const t = fract(q.x.add(U.time.mul(.05))), W = windAt(at).mul(t.mul(t).mul(1.5).add(t.mul(.4))), w = at.add(vec3(W.x.add(sin(t.mul(5).add(q.y.mul(9))).mul(.35)), t.mul(6.5).div(U.gust.length().mul(.12).add(1)), W.y.add(cos(t.mul(4).add(q.y.mul(7))).mul(.3)))); return { center: w, size: t.mul(3.4).add(.7), color: uFog.mul(1.25), alpha: smoothstep(.1, 1, r).oneMinus().mul(varying(smoothstep(0, .08, t).mul(t.oneMinus()).mul(.3).mul(exp(viewZ(w).mul(-.011))))) }; }));
  // the chestnut brazier: steam, and sparks
  { const b = town.places.brazier, near = (n, k) => [Array.from({ length: n }, () => [b.x, 1.02, b.z]).flat(), { q: [Array.from({ length: n }, (_, i) => [i / n, (i * k) % 1]).flat(), 2] }];
    put(cards(...near(14, .618), ({ at, q }, r) => { const t = fract(q.x.add(U.time.mul(.22))), w = windAt(at).mul(t.mul(t).mul(.9)); return { center: at.add(vec3(w.x.add(sin(t.mul(5).add(q.y.mul(40))).mul(.1)), t.mul(1.7), w.y)), size: t.mul(.75).add(.2), color: vec3(.62, .52, .46), alpha: smoothstep(1, 0, r).mul(varying(smoothstep(0, .12, t).mul(t.oneMinus().pow(1.5)))).mul(.3) }; }));
    put(cards(...near(22, .377), ({ at, q }, r) => { const t = fract(q.x.add(U.time.mul(q.y.mul(.35).add(.3)))), a = q.y.mul(60), w = windAt(at).mul(t.mul(t)); return { center: at.add(vec3(sin(a).mul(.16).add(sin(t.mul(9).add(a)).mul(.07)).add(w.x), t.mul(q.y.mul(1.1).add(.7)), cos(a).mul(.16).add(w.y))), size: t.oneMinus().mul(.022).add(.004), color: vec3(3.2, 1.1, .22).mul(t.oneMinus()), alpha: smoothstep(1, .3, r) }; }, THREE.AdditiveBlending)); }
  const snowing = uniform(.35), blown = uniform(new THREE.Vector3()), fl = [], fs = []; for (let k = 0; k < (low ? 5000 : 13000); k++) { fl.push(r() * 30, r() * 15, r() * 30); fs.push(.5 + r(), r() * 6.3); }
  town.flakes = cards(fl, { q: [fs, 2] }, ({ at, q }, r) => {
    const span = vec3(30, 15, 30), half = vec3(15, 7.5, 15), T = U.time, here = step(fract(q.y.mul(7.3)), snowing), fall = at.add(vec3(sin(T.mul(.6).add(q.y)).mul(.5), T.mul(q.x.mul(.5).add(.75)).negate(), cos(T.mul(.5).add(q.y.mul(1.7))).mul(.5))).add(blown.mul(q.x));
    const w = mod(fall.sub(cameraPosition).add(half), span).sub(half).add(cameraPosition).toVar(), z = viewZ(w), W = varying(w), lean = windAt(w).sub(U.gust).mul(.5);
    return { center: w.add(vec3(lean.x, 0, lean.y)), size: max(q.x.mul(snowing.mul(.034).add(.03)), z.div(uH)).min(z.mul(14).div(uH)).mul(here), color: vec3(.5, .56, .72).mul(U.moon.mul(.3).add(.85)).add(lightAt(W.xz).mul(smoothstep(3, 9, W.y).oneMinus()).mul(1.6)), alpha: smoothstep(.3, 1, r).oneMinus().mul(varying(smoothstep(9, 15, z).oneMinus().mul(smoothstep(.4, 1.4, z)))).mul(.8) };
  }); put(town.flakes);

  /* sky and skyline */
  const clear = uniform(.25), drift = uniform(new THREE.Vector2()), face = texture(moonFace(low ? 256 : 512)), skyColor = Fn(() => {
    const v = normalize(positionLocal), y = max(v.y, 0), h = p => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453)), M = U.moonDir, a = dot(v, M).toVar();
    const c = blend(blend(vec3(.020, .029, .058), vec3(.009, .015, .040), smoothstep(0, .24, y)), vec3(.0025, .0050, .018), smoothstep(.18, .75, y)).toVar(), p = v.xz.div(v.y.max(-.1).add(.22)), n = U.noise.sample(p.mul(.10).sub(drift)).r.mul(.62).add(U.noise.sample(p.mul(.29).sub(drift.mul(1.7))).r.mul(.38)).toVar();
    const thin = blend(float(.36), float(.56), clear), cl = smoothstep(thin, thin.add(.34), n).mul(smoothstep(.02, .2, y)).mul(blend(.95, .6, clear)).toVar(), glow = pow(max(a, 0), 26).toVar(), snowSky = clear.oneMinus().mul(.35);
    const cloud = vec3(.014, .019, .038).add(vec3(.030, .036, .055).mul(snowSky)), edge = cl.mul(cl.oneMinus()).mul(4);
    c.assign(blend(c, cloud.add(vec3(.20, .25, .36).mul(glow).mul(edge.mul(.9).add(.25))), cl.mul(.85)));
    const star = (g, cut, size) => { const s = h(floor(g)), at = fract(g).sub(.5).add(vec2(fract(s.mul(311)), fract(s.mul(173))).sub(.5).mul(.5)); const b = fract(s.mul(571)); return step(cut, s).mul(smoothstep(0, b.mul(size).add(size * .6), at.length()).oneMinus()).mul(sin(U.time.mul(1.7).add(s.mul(900))).mul(.25).add(.75)).mul(b.mul(b).mul(b).mul(1.5).add(.25)); }, dome = vec2(atan(v.z, v.x), asin(v.y)), milky = pow(max(float(1).sub(abs(dot(v, vec3(.62, .35, .7)))), 0), 7);
    const stars = star(dome.mul(70), .975, .13).mul(1.3).add(star(dome.mul(170), float(.982).sub(milky.mul(.035)), .24).mul(.6)); c.addAssign(vec3(.92, .95, 1).mul(stars).add(vec3(.018, .022, .035).mul(milky).mul(n.add(.4))).mul(smoothstep(.06, .4, y)).mul(cl.oneMinus()).mul(clear.mul(.6).add(.4)).mul(glow.oneMinus()));
    const right = normalize(cross(vec3(0, 1, 0), M)), disc = vec2(dot(v, right), dot(v, cross(M, right))).div(.052), px = face.sample(disc.mul(-.5).mul(vec2(1, -1)).add(.5)).level(0), on = px.a.mul(step(.5, a)).mul(step(disc.length(), .99)).mul(smoothstep(0, .22, px.r)).toVar();
    const seen = cl.mul(.8).oneMinus(); c.assign(blend(c, px.rgb.mul(vec3(2.1, 2.05, 1.9)), on.mul(seen)));
    c.addAssign(vec3(.30, .36, .50).mul(glow.mul(.10).add(pow(max(a, 0), 260).mul(.5))).mul(cl.mul(.75).oneMinus()).mul(on.oneMinus())); return vec4(c, 1);
  }), sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 32), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })); sky.material.colorNode = skyColor(); sky.frustumCulled = false; sky.renderOrder = -2; scene.add(sky);
  const sk = new Batch(), sq = rng(9); for (let k = 0; k < 150; k++) { const a = k / 150 * 6.283, R = 245 + sq() * 40; if (Math.sin(a) > .45 && Math.abs(Math.cos(a)) < .8 && sq() < .25) continue; sk.at(Math.cos(a) * R, -2, Math.sin(a) * R, () => { const w = 9 + sq() * 10, h = 11 + sq() * 9; sk.box(0, 0, 0, w, h, 8, '#ffffff'); sk.box(0, 0, -2, 16, 7, 6, '#ffffff'); for (let q = 0; q < 5; q++) { const X = (Math.floor(sq() * 5) - 2) * w / 6, Y = 3 + Math.floor(sq() * (h - 4) / 3) * 3; sk.quad([X - .4, Y, 4.05], [X + .4, Y, 4.05], [X + .4, Y + 1.3, 4.05], [X - .4, Y + 1.3, 4.05], [15, 11, 2.6]); } sk.box(0, h, 0, w, 4, 8, '#ffffff', '', 3.6); if (sq() < .5) sk.box(w * .3, h, 0, 1.4, 6, 1.4, '#ffffff'); if (sq() < .13) { sk.box(0, h, 0, 5, 14, 5, '#ffffff'); sk.lathe(0, 0, [[3, h + 14], [.1, h + 34]], '#ffffff', 6); } }, -a + Math.PI / 2); }
  sk.at(-70, 0, -262, () => { sk.box(0, 0, 0, 64, 24, 30, '#ffffff'); sk.lathe(0, 0, [[15, 24], [15, 40], [16.5, 41], [16.5, 43], [15, 44], [14, 50], [11, 57], [6, 62], [2.4, 64], [2.4, 70], [.4, 74], [.3, 80]], '#ffffff', 24); for (const s of [-1, 1]) { sk.box(s * 26, 24, 10, 9, 20, 9, '#ffffff'); sk.lathe(s * 26, 10, [[4, 44], [3, 50], [.2, 58]], '#ffffff', 10); } });
  const skyline = new THREE.Mesh(sk.geometry(), new THREE.MeshBasicNodeMaterial({ fog: false })); skyline.material.colorNode = materialColor.rgb.mul(paint); skyline.renderOrder = -1; scene.add(skyline);

  /* light a lamp: brighten its glass, its halo and the ground around it */
  town.lightLamp = (l, instant) => { if (l.to) return; l.to = 1; if (instant) { l.on = 1; shine(l, 1); light.add(l.x, l.z, 9, WARM, .42); } };
  const shine = (l, k) => { const i = town.lamps.indexOf(l); panes.setColorAt(i, new THREE.Color(.03 + 1.9 * k, .035 + 1.02 * k, .05 + .32 * k)); panes.instanceColor.needsUpdate = true; halo.geometry.attributes.a.setX(lampHalo + i, k); halo.geometry.attributes.a.needsUpdate = true; };
  const FOG = ['#0e1422', '#252c3e'].map(c => new THREE.Color(c)), fog = new THREE.Color(); skyline.material.color.set('#090d17');
  town.weather = weather; town.track = (x, z, ry, kind) => tracks.add(x, z, ry, kind);
  /** Moonlight follows the player and fades behind cloud. Phones get theirs in the material instead. */
  town.moonlight = (sun, hemi, pl, amb) => {
    const moon = .25 + .75 * weather.clear; U.moon.value = moon; U.moonlit.value = 1; U.me.value.set(pl.x, 0, pl.z);
    sun.position.set(pl.x, 0, pl.z).addScaledVector(U.moonDir.value, 72); sun.target.position.set(pl.x, 0, pl.z); sun.intensity = low ? 0 : .95 * moon; hemi.intensity = (.33 + .07 * moon + .08 * weather.snow) * amb; scene.environmentIntensity = (.22 + .08 * moon) * amb;
  };
  town.update = (dt, cam, h) => {
    weather.step(dt); const { snow, wind } = weather, T = U.time.value, speed = wind * 6 * (1 + .35 * Math.sin(T * .37) + .2 * Math.sin(T * 1.13)), way = .35 * Math.sin(T * .021) + .14 * Math.sin(T * .09), gust = U.gust.value.set(Math.cos(way), Math.sin(way)).multiplyScalar(speed); U.blown.value.addScaledVector(gust, dt); U.cover.value = weather.cover; U.wind.value = wind; clear.value = weather.clear; snowing.value = snow; drift.value.addScaledVector(gust, dt * .0003).x += dt * .0005; blown.value.x += dt * gust.x; blown.value.z += dt * gust.y; blown.value.y -= dt * wind * 1.6; tracks.step(U.me.value.x, U.me.value.z, dt, snow);
    for (const l of town.lamps) if (l.to && l.on < 1) { const a = l.on; l.on = Math.min(1, l.on + dt * .7); if (Math.floor(a * 6) !== Math.floor(l.on * 6)) light.add(l.x, l.z, 9, WARM, .07); shine(l, l.on * l.on); }
    for (const [m, x, z] of town.goods) { const e = m.matrix.elements; m.visible = Math.hypot(x - cam.x, z - cam.z) < (low ? 48 : 130) && e[8] * (cam.x - e[12]) + e[10] * (cam.z - e[14]) > -1.5; } // only from the street side
    fog.lerpColors(FOG[0], FOG[1], (1 - weather.clear) ** 2 * .55); scene.fog.color.copy(fog); scene.fog.density = mix(.0125, .0065, weather.clear) + snow * snow * wind * .012; sky.position.set(cam.x, 0, cam.z);
    uH.value = h; uFog.value.copy(fog); water.normalMap.offset.x = U.time.value * .004;
  };
  town.sky = sky; await progress(.86); return town;
}
const SPANX = 316;
