// The game loop: input, camera, driving, talking.
import * as THREE from 'three';
import { clamp, mix, smooth, rgb, MOON, U } from './geo.js';
import { buildTown, mirror, placeName, N, P, WALK, blockAt } from './town.js';
import { People, wardrobe } from './people.js';
import { Rig } from './cast.js';
import { share } from './drape.js';
import { ROLES, SCENES, GIFTS, YELPS, QUEST, LETTER } from './lines.js';
import { SHOTS, windows } from './film.js';
import { Sound } from './audio.js';
import { Look, LEVELS } from './light.js';

const $ = id => document.getElementById(id), touch = matchMedia('(pointer: coarse)').matches, low = touch || Math.min(screen.width, screen.height) < 600, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ask = new URLSearchParams(location.search), old = ask.has('gl') || !navigator.gpu, first = ask.get('q') || (old ? low ? 'low' : 'medium' : low ? 'medium' : 'high');
const renderer = new THREE.WebGPURenderer({ canvas: $('view'), antialias: first === 'low', powerPreference: 'high-performance', forceWebGL: ask.has('gl') });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12; renderer.shadowMap.enabled = !low; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2('#5b5068', .0105);
const camera = new THREE.PerspectiveCamera(58, 1, .08, 900), sound = new Sound();
const hemi = new THREE.HemisphereLight('#8794c8', '#5a5672', 1.0), moon = new THREE.DirectionalLight(new THREE.Color(...MOON), .8); moon.castShadow = !low; moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 140 }); moon.shadow.bias = -.0006; moon.shadow.normalBias = .05; moon.shadow.radius = 2.5; scene.add(hemi, moon, moon.target);
let look, dpr = Math.min(devicePixelRatio, low ? 1.6 : 1.75);
const strip = matchMedia('(max-height: 460px) and (orientation: landscape)'), wide = () => innerWidth < innerHeight ? 64 : Math.min(48, 114.6 * Math.atan(1.43 * innerHeight / innerWidth)); // a very wide, short window would stretch the edges and shrink you
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = wide(); camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const pl = { x: 0, z: 0, y: .14, ry: Math.PI, v: 0, riding: null, pennies: 12 }, view = { yaw: Math.PI, pitch: .16, zoom: 5.2, d: 5.2, idle: 9 };
let marley, town, people, me, playing = false, time = 0, talk = null, target = null, choices = [];
const progress = async p => { window.loading?.(p); $('bar').style.width = p * 100 + '%'; $('load').setAttribute('aria-valuenow', Math.round(p * 100)); (window.marks ??= []).push([p, Math.round(performance.now())]); await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); };

async function boot(saved) {
  await renderer.init();
  await document.fonts?.load('52px "IM Fell English SC"').catch(() => { });
  town = await buildTown(scene, { low, renderer }, progress); people = new People(scene, town, low); await people.populate(progress);
  const sq = town.places.square; pl.x = sq.x + 1.5; pl.z = sq.z + 18.2; if (saved?.x !== undefined) Object.assign(pl, { x: saved.x, z: saved.z, pennies: saved.pennies }); if (saved?.quest) { Object.assign(quest, saved.quest); if (quest.told) town.candle?.(); }
  me = new Rig(wardrobe('player', Math.random), 5, 1.02, 1.04); me.shadow = !low; me.show(0); scene.add(me.o);
  marley = knocker(); const env = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.add(town.sky.clone()); scene.environment = env.fromScene(es, 0, .1, 1000).texture; scene.environmentIntensity = .55;
  purse(); errand(); step(.016); await progress(.99); look = new Look(renderer, scene, camera, town); quality(levels().includes(first) ? first : 'medium');
  if (renderer._pipelines && renderer._nodes) { renderer._pipelines._releasePipeline = renderer._pipelines._releaseProgram = () => { }; renderer._nodes.nodeBuilderCache.delete = () => false; } // keep every shader once made, or it is built again, with a stutter, when the next person walks up
  { const kinds = new Set(); for (const n of people.all) if (n.rig) for (const k of ['skin ' + n.rig.D.F.skin, n.rig.D.beard && 'beard', n.rig.D.style && 'hair']) if (k && !kinds.has(k)) { kinds.add(k); n.rig.show(0); } }
  const shown = []; scene.traverse(o => { if (o.isLight || !(o.isMesh || o.isSprite || o.isGroup)) return; shown.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; }); look.update(pl); look.render(); await renderer.backend.device?.queue.onSubmittedWorkDone(); for (const [o, v, f] of shown) { o.visible = v; o.frustumCulled = f; } await progress(.985); // draw the whole town once, so nothing is left to load on the way
  for (let k = 0; k < 4; k++) { look.update(pl); look.render(); await renderer.backend.device?.queue.onSubmittedWorkDone(); await progress(.99); } await progress(1); // draw a few frames behind the title so the first step outside is smooth
  $('title').classList.add('ready'); $('begin').disabled = false; if (saved?.playing) $('begin').focus();
  requestAnimationFrame(loop);
}

/* Graphics levels. Bounced light needs WebGPU, so older browsers stop at medium. */
let auto = true; const levels = () => Object.keys(LEVELS).filter(k => !LEVELS[k].gi || renderer.backend.isWebGPUBackend);
function quality(level) { look.set(level); dpr = Math.min(devicePixelRatio, low ? 1.6 : 1.75); resize(); frames = slow = 0; $('quality').textContent = LEVELS[level].name; $('quality').setAttribute('aria-label', `Graphics: ${LEVELS[level].name}. Change`); }
/** The first change to a level takes a few seconds while its shaders are made, so say so and let the words reach the screen first. */
let busy = false; function change(level) { if (busy) return; busy = true; $('quality').textContent = LEVELS[level].name; say(`Repainting the town for ${LEVELS[level].name} graphics. This can take a few seconds the first time.`, 5); setTimeout(() => { quality(level); busy = false; }, 120); }
$('quality').onclick = () => { auto = false; const all = levels(); change(all[(all.indexOf(look.level) + 1) % all.length]); };

/* Marley's face, which only shows on the knocker to someone who comes close and looks. */
function knocker() {
  const S = town.places.scrooge, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 256; c.height = 320; const glow = g.createRadialGradient(128, 160, 20, 128, 160, 126); glow.addColorStop(0, '#9fe0b8cc'); glow.addColorStop(.6, '#5aa88444'); glow.addColorStop(1, '#5aa88400'); g.fillStyle = glow; g.fillRect(0, 0, 256, 320);
  const oval = (x, y, a, b, f, r = 0) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); }; g.strokeStyle = '#c8f0d4aa'; g.lineWidth = 3; for (let i = 0; i < 70; i++) { const a = -3.5 + i * .055, q = Math.sin(i * 12.9) * .5 + .5, L = 18 + q * 26; g.globalAlpha = .25 + q * .4; g.beginPath(); g.moveTo(128 + Math.cos(a) * 54, 150 + Math.sin(a) * 72); g.bezierCurveTo(128 + Math.cos(a) * (62 + L * .4), 146 + Math.sin(a) * (80 + L * .4), 128 + Math.cos(a - .2) * (60 + L), 146 + Math.sin(a - .2) * (76 + L), 128 + Math.cos(a - .35 - q * .3) * (58 + L), 150 + Math.sin(a - .3) * (74 + L)); g.stroke(); } g.globalAlpha = 1;
  oval(128, 160, 58, 78, '#b9e6c6'); for (const s of [-1, 1]) { oval(128 + s * 24, 148, 15, 11, '#173a2c'); oval(128 + s * 24, 148, 5, 5, '#f2fff4'); oval(128 + s * 36, 186, 10, 24, '#6fae8a88', s * .3); g.strokeStyle = '#2a5a44'; g.lineWidth = 5; g.beginPath(); g.moveTo(128 + s * 10, 131); g.lineTo(128 + s * 42, 124); g.stroke(); g.lineWidth = 4; g.strokeStyle = '#e8fff0'; g.beginPath(); g.arc(128 + s * 24, 108, 17, 0, 7); g.stroke(); }
  oval(128, 172, 9, 20, '#8fcaa4'); oval(128, 207, 20, 8, '#173a2c'); g.strokeStyle = '#eafff0cc'; g.lineWidth = 9; g.beginPath(); g.moveTo(74, 140); g.quadraticCurveTo(84, 236, 128, 240); g.quadraticCurveTo(172, 236, 182, 140); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const face = new THREE.Mesh(new THREE.PlaneGeometry(.62, .77), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, fog: false })), ring = new THREE.Mesh(new THREE.TorusGeometry(.09, .018, 10, 24), new THREE.MeshStandardMaterial({ color: '#c79a45', metalness: .8, roughness: .3 }));
  for (const m of [face, ring]) { m.position.copy(S.door); m.rotation.y = S.ry; scene.add(m); } face.position.y += .02; ring.position.y -= .27; return { face, S, seen: 0 };
}

/* ---------- Input ---------- */
const keys = {}, stick = { x: 0, y: 0, id: null }, MOVE = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'run', ShiftRight: 'run' };
addEventListener('keydown', e => {
  if (!playing || e.metaKey || e.ctrlKey) return; const m = MOVE[e.code];
  if (m) { keys[m] = 1; if (e.code.startsWith('Arrow')) e.preventDefault(); return; }
  if (e.repeat) return;
  if (e.code === 'KeyE' || (e.code === 'Space' && document.activeElement?.tagName !== 'BUTTON')) { e.preventDefault(); act(); } else if (/^Digit[1-6]$/.test(e.code) && talk) choices[+e.code.at(-1) - 1]?.(); else if (e.code === 'Escape' && (talk || film)) { e.preventDefault(); film ? listen() : endTalk(); } else if (e.code === 'KeyL') listen(); else if (e.code === 'KeyM') toggleMute(); else if (e.key === '+' || e.key === '=') zoom(-1.2); else if (e.key === '-') zoom(1.2);
});
addEventListener('keyup', e => { const m = MOVE[e.code]; if (m) keys[m] = 0; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
const zoom = d => { view.zoom = clamp(view.zoom + d, 0, 9); if (view.zoom < 1.4) view.zoom = d < 0 ? 0 : 1.8; };
const ptr = new Map(), cv = $('view'); let pinch = 0;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); if (e.pointerType === 'touch' && e.clientX < innerWidth * .42 && stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }); const s = $('stick'); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.classList.add('on'); knob(); return; } ptr.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
const knob = () => { $('knob').style.transform = `translate(${stick.x * 46}px, ${stick.y * 46}px)`; };
cv.addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) { let x = (e.clientX - stick.ox) / 52, y = (e.clientY - stick.oy) / 52; const l = Math.max(1, Math.hypot(x, y)); stick.x = x / l; stick.y = y / l; knob(); return; }
  const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
  if (ptr.size > 1) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom((pinch - d) * .025); pinch = d; return; }
  const k = e.pointerType === 'touch' ? .0065 : .0048; view.yaw -= dx * k; view.pitch = clamp(view.pitch + dy * k, -.75, 1.15); view.idle = 0;
});
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, e => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $('stick').classList.remove('on'); } ptr.delete(e.pointerId); pinch = 0; });
cv.addEventListener('wheel', e => { e.preventDefault(); zoom(clamp(e.deltaY, -60, 60) * .012); }, { passive: false }); cv.addEventListener('contextmenu', e => e.preventDefault());
const toggleMute = () => { sound.mute(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; };
$('mute').onclick = e => { toggleMute(); e.target.blur(); }; $('in').onclick = e => { zoom(-1.4); e.target.blur(); }; $('out').onclick = e => { zoom(1.4); e.target.blur(); }; $('act').onclick = () => act(); $('listen').onclick = () => listen(); $('help').onclick = () => { $('keys').hidden = !$('keys').hidden; $('help').setAttribute('aria-expanded', !$('keys').hidden); };
// iPhones refuse full screen to web pages, so there the button explains how to hide the browser's bars
const noFull = () => say(/iPhone/.test(navigator.userAgent) ? 'iPhones do not let a web page fill the screen. In Safari, open the menu beside the address and hide the toolbar.' : 'This browser will not let the page fill the screen.', 9);
$('full').onclick = async e => { e.currentTarget.blur(); const d = document, r = d.documentElement; try { if (d.fullscreenElement || d.webkitFullscreenElement) await (d.exitFullscreen || d.webkitExitFullscreen).call(d); else if (d.fullscreenEnabled || d.webkitFullscreenEnabled) await (r.requestFullscreen || r.webkitRequestFullscreen).call(r); else noFull(); } catch { noFull(); } };
for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => $('full').setAttribute('aria-label', document.fullscreenElement || document.webkitFullscreenElement ? 'Leave full screen' : 'Full screen'));
$('begin').onclick = () => { sound.start(); playing = true; document.body.classList.add('playing'); $('title').inert = true; $('begin').blur(); say(quest.done ? 'A thick snow has begun to fall. The lamplighters are out, and the shops close at eight.' : 'Your friend Fred has given you a letter for his uncle, Mr. Scrooge. Ask the townspeople where to find him.', 9); };

/* ---------- The errand: carry Fred's letter to his uncle ---------- */
const quest = { clues: [], step: 0, done: false }, FOUND = [['Which street?', 'Candlewick Street'], ['Which house?', 'Grey stone, by the dressmaker\'s'], ['Is he at home?', 'On his step, by the brass knocker']];
function errand() {
  const li = FOUND.map(([q, a], i) => { const e = document.createElement('li'), got = quest.clues.includes(i); e.className = got ? 'got' : ''; e.textContent = got ? a : q; return e; });
  $('goal').textContent = quest.done ? 'The letter is delivered.' : quest.clues.length === 3 ? 'Take the letter to Mr. Scrooge' : 'A letter for Mr. Scrooge'; $('clues').replaceChildren(...quest.done ? [] : li);
}
const learn = i => { if (!quest.clues.includes(i)) { quest.clues.push(i); sound.coin(); errand(); } };
/** Scrooge has the letter. He lights a candle, and the church rings. */
function delivered() { quest.told = true; town.candle?.(); errand(); say('He reads it twice. Then, behind the shutters, somebody lights a candle. A merry Christmas to you, every one!', 11); bellT = 1.2; bellN = 0; setTimeout(() => $('errand').classList.add('gone'), 14000); }

/* ---------- Listening to the carollers ---------- */
let film = null; const dip = on => $('dip').classList.toggle('on', on);
function listen() {
  if (!film && (talk || pl.riding || !canListen())) return; dip(true); if (film) film.over = true;
  setTimeout(() => {
    if (film?.over) { film = null; view.idle = 9; view.yaw = Math.atan2(people.choirAt.x - pl.x, people.choirAt.z - pl.z); pl.ry = view.yaw; } else if (!film) { stopBubble(); film = { i: 0, t: 0 }; const c = people.choirAt; [pl.x, pl.z] = hit(c.x + 1.9, c.z + 4.9, .34); pl.ry = Math.atan2(c.x - pl.x, c.z - pl.z); pl.v = 0; $('note').classList.remove('on'); sound.encore(); }
    document.body.classList.toggle('film', !!film); dip(false);
  }, calm ? 0 : 480);
}
const canListen = () => Math.hypot(people.choirAt.x - pl.x, people.choirAt.z - pl.z) < 9;
const eyeF = new THREE.Vector3();
function shoot(dt) {
  film.t += dt; let S = SHOTS[film.i]; if (!film.over) dip(film.t > S.secs - .5); if (film.t > S.secs) { film.i = (film.i + 1) % SHOTS.length; film.t = 0; S = SHOTS[film.i]; }
  const q = town.places.square, k = calm ? .5 : film.t / S.secs, W = film.W ??= windows(town.shops, q), [x, y, z] = S.eye(k, W), [a, b, c] = S.at(k, W); camera.position.set(q.x + x, y, q.z + z); camera.lookAt(eyeF.set(q.x + a, b, q.z + c)); if (!calm) { camera.rotateX(.0022 * Math.sin(time * .8)); camera.rotateY(.0022 * Math.sin(time * .6 + 2)); }
  const f = innerWidth < innerHeight ? S.fov * 1.3 : S.fov; if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); } me.o.visible = true; for (const n of people.all) if (n.role !== 'carol' && n.o.visible && Math.hypot(n.x - camera.position.x, n.z - camera.position.z) < .9 && y < 2.4) n.o.visible = false; $('song').textContent = sound.song;
}

/* ---------- Talking ---------- */
const purse = () => { $('purse').textContent = pl.pennies === 1 ? '1 penny' : `${pl.pennies} pennies`; };
let noteT = 0; const say = (s, d = 4) => { $('note').textContent = s; $('note').classList.add('on'); noteT = d; };
const lineOf = (n, id, text) => { sound.say(id, n.pitch, n.x, n.z, { main: true, gain: 2 }); write(text); };
let typing = 0, full = ''; const write = t => { full = t; typing = calm ? t.length : 0; $('line').textContent = calm ? t : ''; $('live').textContent = t; };
function setChoices(list) { const box = $('choices'); box.replaceChildren(); choices = list.map(([label, fn, off], i) => { const b = document.createElement('button'), k = document.createElement('span'); k.className = 'key'; k.textContent = i + 1; b.append(touch ? '' : k, label); b.disabled = !!off; b.onclick = fn; box.append(b); return off ? () => { } : fn; }); }
function startTalk(n) {
  const R = ROLES[n.role], k = n.told = ((n.told ?? Math.floor(Math.random() * R.talk.length) - 1) + 1) % R.talk.length; talk = { n, k, said: new Set() }; stopBubble(n); $('name').textContent = R.name; $('talk').classList.add('on'); document.body.classList.add('talking'); lineOf(n, `${n.role}-t${k}`, R.talk[k][0]); offer();
}
function offer() {
  const { n, k, said } = talk, list = ROLES[n.role].talk[k].slice(1).map(([q, a, cost], j) => [q, () => { if (cost) { if (cost > pl.pennies) return; pl.pennies -= cost; purse(); sound.coin(); } said.add(j); lineOf(n, `${n.role}-t${k}-${j}`, a); offer(); }, said.has(j) && !cost ? 'said' : cost > pl.pennies, said.has(j) && !cost]).filter(q => !q[3]);
  if (!quest.done && QUEST[n.role] && !n.asked) list.unshift(['Where might I find Mr. Scrooge?', () => { n.asked = true; learn(QUEST[n.role][0]); lineOf(n, `${n.role}-q`, QUEST[n.role][1]); offer(); }]);
  if (!quest.done && n.role === 'scrooge') { const i = quest.step, [q, a] = LETTER[i]; list.unshift([q, () => { quest.clues = [0, 1, 2]; quest.step++; errand(); lineOf(n, `scrooge-q${i}`, a); if (quest.step === LETTER.length) { quest.done = true; pl.pennies++; purse(); sound.coin(); } offer(); }]); }
  if (n.gift && !n.gave) { const [q, a, cost] = GIFTS[n.gift]; list.push([q, () => { pl.pennies -= cost; purse(); sound.coin(); n.gave = true; n.state = 'tug'; lineOf(n, `gift-${n.gift}-${n.role}`, a); offer(); setTimeout(() => n.state = 'idle', 6000); }, cost > pl.pennies]); }
  list.push(['Good night.', endTalk]); setChoices(list);
}
function endTalk() { talk = null; if (quest.done && !quest.told) delivered(); sound.hush(); $('talk').classList.remove('on'); document.body.classList.remove('talking'); choices = []; $('choices').replaceChildren(); }
function act() {
  if (film) return listen(); if (talk) { if (typing < full.length) { typing = full.length; return; } endTalk(); return; }
  if (pl.riding) { const c = pl.riding; for (const [s, f] of [[1.9, 0], [-1.9, 0], [0, -3.2], [2.6, 3], [-2.6, 3]]) { const x = c.x + Math.cos(c.ry) * s + Math.sin(c.ry) * f, z = c.z - Math.sin(c.ry) * s + Math.cos(c.ry) * f, q = hit(x, z, .34, c); if (Math.hypot(q[0] - x, q[1] - z) < .05) { pl.x = x; pl.z = z; c.driven = false; c.v = 0; pl.riding = null; view.zoom = Math.min(view.zoom, 5.2); return; } } say('There is no room to climb down here.'); return; }
  if (target?.coach) { const c = target.coach; pl.riding = c; c.driven = true; pl.v = 0; view.idle = 9; if (view.zoom) view.zoom = 8; say(touch ? 'Push the stick to drive. Keep to the left.' : 'W to drive, S to rein in, A and D to steer. Press E to climb down.', 6); } else if (target) startTalk(target);
}

/* ---------- Speech bubbles for people near you ---------- */
const bubbles = Array.from({ length: 5 }, () => { const e = document.createElement('p'); e.className = 'bubble'; $('bubbles').append(e); return { e, n: null, t: 0 }; });
const stopBubble = n => bubbles.forEach(b => { if (!n || b.n === n) { b.n = null; b.e.classList.remove('on'); } });
async function speak(n, id, text, d = 0) { const b = bubbles.find(q => !q.n) || bubbles[0]; b.n = n; b.t = d || clamp(text.length * .065 + 1.4, 2.4, 9); b.e.textContent = text; b.e.classList.add('on'); const len = await sound.say(id, n.pitch, n.x, n.z, { gain: 1.25 }); if (len && b.n === n) b.t = Math.max(b.t, len + .7); return Math.max(len, b.t - .7); }
let barkT = 3, yelpT = 0; const v3 = new THREE.Vector3();
function chatter(dt) {
  if (film) return;
  for (const g of people.bubbles) { // small scenes play out between people
    const near = Math.min(...g.who.map(w => w.near)); if (near > 15 || (talk && g.who.includes(talk.n))) { if (g.step >= 0 && near > 18) { g.step = -1; g.t = 4; } continue; } g.t -= dt; if (g.t > 0) continue;
    const lines = SCENES[g.key][g.i]; g.step++; if (g.step >= lines.length) { g.step = -1; g.t = 14 + Math.random() * 10; continue; } const [role, text] = lines[g.step], w = g.who.find(q => q.role === role) || g.who[0]; for (const o of g.who) { const q = g.who.find(z => z !== w) || w, to = o === w ? q : w, e = Math.atan2(to.x - o.x, to.z - o.z) - o.ry; o.gaze = Math.atan2(Math.sin(e), Math.cos(e)); } g.t = 99; speak(w, `s-${g.key}-${g.i}-${g.step}`, text).then(d => g.t = d + .35);
  }
  barkT -= dt; if (barkT > 0 || talk || pl.riding || film) return; barkT = 3.5 + Math.random() * 4.5; const c = people.all.filter(n => n.near < 9 && n.near > 1 && !n.group && n.o.visible && ROLES[n.role]?.bark.length && n !== barkT.last && !(n.hush > time)); if (!c.length) return; const n = c[Math.floor(Math.random() * c.length)], k = Math.floor(Math.random() * ROLES[n.role].bark.length); n.hush = time + 25; speak(n, `${n.role}-b${k}`, ROLES[n.role].bark[k]); if (n.state === 'beg') sound.rattle(n.x, n.z);
}

/* ---------- Movement ---------- */
/** A carriage and its horses as circles: distance ahead, radius, height. */
const COACH = [[-.6, 1.05, 3], [.6, .95, 3], [2.4, .85, 2.3], [3.4, .85, 2.3], [4.3, .55, 2.4]];
/** Pushes a circle out of walls, props and carriages. */
function hit(x, z, r, skip) {
  for (let k = 0; k < 2; k++) {
    for (const [a, b, c, d] of town.boxes) { if (x < a - r || x > c + r || z < b - r || z > d + r) continue; const px = clamp(x, a, c), pz = clamp(z, b, d), dx = x - px, dz = z - pz, q = Math.hypot(dx, dz); if (q > 1e-6) { if (q < r) { x = px + dx / q * r; z = pz + dz / q * r; } } else { const m = [x - a, c - x, z - b, d - z], i = m.indexOf(Math.min(...m)); if (i === 0) x = a - r; else if (i === 1) x = c + r; else if (i === 2) z = b - r; else z = d + r; } }
    for (const [a, b, q] of town.circles) { const dx = x - a, dz = z - b, d = Math.hypot(dx, dz), R = q + r; if (d < R && d > 1e-6) { x = a + dx / d * R; z = b + dz / d * R; } }
    for (const c of [...people.parked, ...people.coaches]) if (c !== skip) for (const [f, q] of COACH) { const a = c.x + Math.sin(c.ry) * f, b = c.z + Math.cos(c.ry) * f, dx = x - a, dz = z - b, d = Math.hypot(dx, dz), R = q + r; if (d < R && d > 1e-6) { x = a + dx / d * R; z = b + dz / d * R; } }
  }
  return [clamp(x, -149.5, 149.5), clamp(z, -149.5, 149.5)];
}
let lampT = 0, nearLamps = [], foot = 0, hoofT = 0, turned = 0, puffT = 2; const headAt = new THREE.Vector3(), eyeAt = new THREE.Vector3(), aim = new THREE.Matrix4(), turnTo = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
function step(dt) {
  time += dt; U.time.value = time;
  let moved = false, ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + stick.x, iy = (keys.u ? 1 : 0) - (keys.d ? 1 : 0) - stick.y; if (!playing || film) ix = iy = 0; const mag = Math.min(1, Math.hypot(ix, iy)); view.idle += dt;
  if (pl.riding) {
    const c = pl.riding, push = iy > .15 ? iy : iy < -.15 ? iy : 0, want = push > 0 ? push * (keys.run ? 9.5 : 7) : push < 0 ? (c.v > .3 ? 0 : -1.6) : 0; c.v += clamp(want - c.v, -(push < 0 ? 7 : 2) * dt, 2.8 * dt); c.steer += (clamp(-ix, -1, 1) * mix(.62, .24, clamp(Math.abs(c.v) / 9, 0, 1)) - c.steer) * Math.min(1, dt * 4);
    if (c.step(dt, time)) { hoofT ^= 1; sound.hoof(c.x + Math.sin(c.ry) * 3, c.z + Math.cos(c.ry) * 3, .5); }
    let sx = 0, sz = 0, turn = 0; for (const [f, r] of [[-.7, 1.05], [1, 1], [3.1, 1], [4.2, .6]]) { const x = c.x + Math.sin(c.ry) * f, z = c.z + Math.cos(c.ry) * f, q = hit(x, z, r, c), dx = q[0] - x, dz = q[1] - z; sx += dx; sz += dz; turn += (dx * Math.cos(c.ry) - dz * Math.sin(c.ry)) * f; } if (Math.hypot(sx, sz) > .002) { c.x += sx; c.z += sz; c.ry += clamp(turn * .22, -.06, .06); c.v *= 1 - Math.min(.9, dt * 5); c.place(); }
    pl.x = c.x; pl.z = c.z; pl.ry = c.ry; pl.v = c.v; people.ruts(c); const loud = Math.abs(c.v) > 1 && people.scatter(c.x + Math.sin(c.ry) * 2.6, c.z + Math.cos(c.ry) * 2.6, c.ry, Math.max(0, c.v)); yelpT -= dt; if (loud && yelpT < 0 && ROLES[loud.role]) { yelpT = 3; const g = loud.f ? 'f' : 'm', k = Math.floor(Math.random() * 2); speak(loud, `yelp-${g}${k}`, YELPS[g][k], 2); }
  } else {
    const run = keys.run || (stick.id !== null && mag > .93), sp = mag * (run ? 5.2 : 1.85); pl.v += (sp - pl.v) * Math.min(1, dt * 9);
    if (mag > .08 && !talk) { const a = view.yaw + Math.atan2(-ix, iy), e = Math.atan2(Math.sin(a - pl.ry), Math.cos(a - pl.ry)); pl.ry += e * Math.min(1, dt * 11); const ox = pl.x, oz = pl.z; let q = [pl.x + Math.sin(a) * pl.v * dt, pl.z + Math.cos(a) * pl.v * dt]; q = hit(...q, .34); for (const n of people.all) if (n.near < 1.5 && n.mode !== 'ride' && n.mode !== 'driver') { const dx = q[0] - n.x, dz = q[1] - n.z, d = Math.hypot(dx, dz); if (d < .55 && d > 1e-4) { q[0] = n.x + dx / d * .55; q[1] = n.z + dz / d * .55; } } [pl.x, pl.z] = q; moved = Math.hypot(pl.x - ox, pl.z - oz) > dt * .3; } else pl.v += -pl.v * Math.min(1, dt * 12);
    const ax = Math.abs(((pl.x % P) + P) % P - P / 2), az = Math.abs(((pl.z % P) + P) % P - P / 2), out = Math.max(Math.abs(pl.x), Math.abs(pl.z)); pl.y += ((Math.max(ax, az) < WALK || out > 148.2 ? .14 : .01) - pl.y) * Math.min(1, dt * 14);
  }
  // near the end of town the camera and street name follow
  people.voice = talk ? sound.mouth?.() ?? 0 : 0; if ((puffT -= dt) < 0 && !pl.riding) { puffT = pl.v > 3 ? 1.1 : 3; people.puff(me, pl.ry); }
  const beats = people.update(dt, time, pl, camera.position, talk?.n); for (const [x, z, k] of beats) sound.hoof(x, z, k);
  for (const n of people.all) if (n.lit) { n.lit = false; sound.ignite(n.x, n.z); }
  const swing = Math.atan2(Math.sin(pl.ry - turned), Math.cos(pl.ry - turned)) / Math.max(dt, .001); turned = pl.ry; me.bank += (clamp(swing * pl.v * .012, -.14, .14) * !pl.riding - me.bank) * Math.min(1, dt * 6);
  me.look = 0; me.pose(pl.riding ? 'drive' : 'idle', pl.riding ? 0 : pl.v, time, dt); if (pl.riding) people.seat(pl.riding, me.o); else { me.o.position.set(pl.x, pl.y, pl.z); me.o.rotation.y = pl.ry; me.plant(dt, pl.v); } me.blow(dt, pl.ry); me.live(dt, talk ? v3.set(talk.n.x, talk.n.y + 1.6 * talk.n.rig.s, talk.n.z) : null);
  if (moved && Math.floor(me.w * 2) !== foot) { foot = Math.floor(me.w * 2); const q = foot % 2 ? .09 : -.09; sound.step(pl.v > 3.4); town.track(pl.x + Math.cos(pl.ry) * q, pl.z - Math.sin(pl.ry) * q, pl.ry, 'foot'); } // each step lands with the foot
  // camera: swings in behind you while you move, unless you are steering it yourself
  const moving = pl.riding ? Math.abs(pl.v) > .5 : mag > .1 && !talk; if (moving && view.idle > 1.1 && ptr.size === 0) { const e = Math.atan2(Math.sin(pl.ry - view.yaw), Math.cos(pl.ry - view.yaw)), back = !pl.riding && Math.abs(e) > 2.3; if (!back) view.yaw += e * Math.min(1, dt * (pl.riding ? 2.2 : 1.15)); view.pitch += ((pl.riding ? .24 : .16) - view.pitch) * Math.min(1, dt * .8); }
  if (talk && view.idle > 1) { const e = Math.atan2(talk.n.x - pl.x, talk.n.z - pl.z), k = Math.atan2(Math.sin(e + .7 - view.yaw), Math.cos(e + .7 - view.yaw)); view.yaw += k * Math.min(1, dt * 2.4); pl.ry += Math.atan2(Math.sin(e - pl.ry), Math.cos(e - pl.ry)) * Math.min(1, dt * 6); }
  const want = talk && view.zoom ? Math.min(view.zoom, 3.4) : view.zoom; view.d += (want - view.d) * Math.min(1, dt * 6); const first = view.d < .9; me.o.visible = !first;
  const cy = Math.cos(view.pitch), dx = -Math.sin(view.yaw) * cy, dy = Math.sin(view.pitch), dz = -Math.cos(view.yaw) * cy; const at = view.at ??= { x: pl.x, z: pl.z }, lag = Math.hypot(at.x - pl.x, at.z - pl.z) > 3 || view.d < .9 ? 1 : 1 - Math.exp(-dt * (pl.riding ? 14 : 6.5)); at.x += (pl.x - at.x) * lag; at.z += (pl.z - at.z) * lag; // the camera trails you a little, like an operator walking behind
  let hx = at.x, hy = (pl.riding ? 2.15 : pl.y + 1.66), hz = pl.z; if (pl.riding) { hx += Math.sin(pl.ry) * .86; hz += Math.cos(pl.ry) * .86; } else if (!first) { const s = .28 * smooth(1, 3, view.d); hx -= Math.cos(view.yaw) * s; hz += Math.sin(view.yaw) * s; } if (first && !pl.riding && !calm) hy += Math.abs(Math.sin(me.w * 6.283)) * .025 * Math.min(1, pl.v);
  const near = first ? [] : [...people.parked, ...people.coaches].filter(c => c !== pl.riding && Math.hypot(c.x - hx, c.z - hz) < 16), inCoach = (x, y, z) => near.some(c => COACH.some(([f, q, top]) => y < top && Math.hypot(c.x + Math.sin(c.ry) * f - x, c.z + Math.cos(c.ry) * f - z) < q + .15));
  let d = first ? 0 : view.d; if (d) for (let q = .4; q <= view.d; q += .2) { const x = hx + dx * q, z = hz + dz * q, y = hy + dy * q; if (y < .3 || inCoach(x, y, z) || (y < 11 && town.boxes.some(([a, b, c, e]) => x > a - .25 && x < c + .25 && z > b - .25 && z < e + .25 && (c - a > 4 && e - b > 4 || y < 3)))) { d = Math.max(.5, q - .25); break; } }
  d = view.cut = Math.min(d, (view.cut ?? d) + dt * 5); // in at once, out gently, so a passing coach does not jolt the view
  camera.position.set(hx + dx * d, hy + dy * d, hz + dz * d); if (first) camera.position.add(v3.set(-dx * .1, 0, -dz * .1)); camera.lookAt(camera.position.x - dx, camera.position.y - dy, camera.position.z - dz); if (!first && d < 1.1) me.o.visible = false;
  if (!calm && !first) { const T = time, k = .0028 + .0016 * Math.min(1, Math.abs(pl.v) / 4), turn = Math.atan2(Math.sin(view.yaw - (view.yaw0 ?? view.yaw)), Math.cos(view.yaw - (view.yaw0 ?? view.yaw))) / Math.max(dt, .004); view.yaw0 = view.yaw; view.roll = (view.roll || 0) + (clamp(turn * .012, -.022, .022) - (view.roll || 0)) * Math.min(1, dt * 3); camera.rotateX(k * (Math.sin(T * .9) + .6 * Math.sin(T * 2.3 + 1))); camera.rotateY(k * (Math.sin(T * .7 + 2) + .6 * Math.sin(T * 1.9))); camera.rotateZ(view.roll + k * .5 * Math.sin(T * .6)); } // held by hand, leaning into turns
  // talking: the camera eases round to the other person's face, picks the side with room, and lets the street fall out of focus
  view.talk = clamp((view.talk || 0) + (talk ? dt : -dt) * (calm ? 9 : 1.1), 0, 1); if (talk) { const { n } = talk; n.rig.bones[2].getWorldPosition(headAt); headAt.y += .055 * n.rig.s; view.head ??= headAt.clone(); view.head.lerp(headAt, Math.min(1, dt * 7)); const a = Math.atan2(pl.x - n.x, pl.z - n.z), R = 1.02; const free = s => { const x = headAt.x + Math.sin(a + s) * R, z = headAt.z + Math.cos(a + s) * R; return !town.boxes.some(([p, q, u, v]) => x > p - .2 && x < u + .2 && z > q - .2 && z < v + .2); }; view.side ??= [.42, -.42, .85, -.85, 0].find(free) ?? 0; view.off = view.off === undefined ? a + view.side : view.off + Math.atan2(Math.sin(a + view.side - view.off), Math.cos(a + view.side - view.off)) * Math.min(1, dt * 4); eyeAt.set(view.head.x + Math.sin(view.off) * R, view.head.y + .03, view.head.z + Math.cos(view.off) * R); }
  if (view.talk && view.head) { const k = smooth(0, 1, view.talk), half = Math.tan(camera.fov * Math.PI / 360) * 1.02, box = $('talk'), [ax, ay] = strip.matches ? [(1 - box.offsetLeft / innerWidth) * .8 * half * camera.aspect, .02] : [0, Math.min(.66, 1 - box.offsetTop / innerHeight) * half]; view.aim ??= [ax, ay]; view.aim[0] += (ax - view.aim[0]) * Math.min(1, dt * 5); view.aim[1] += (ay - view.aim[1]) * Math.min(1, dt * 5); camera.position.lerp(eyeAt, k); headAt.copy(view.head); headAt.x += Math.cos(view.off) * view.aim[0]; headAt.z -= Math.sin(view.off) * view.aim[0]; headAt.y -= view.aim[1]; aim.lookAt(eyeAt, headAt, UP); // the face goes in the middle of whatever the dialogue box leaves free
     camera.quaternion.slerp(turnTo.setFromRotationMatrix(aim), k); if (Math.hypot(camera.position.x - pl.x, camera.position.z - pl.z) < .8 || (strip.matches && k > .3)) me.o.visible = false; } else view.head = view.side = view.off = view.aim = undefined;
  view.rush = (view.rush || 0) + ((calm || first ? 0 : smooth(pl.riding ? 3 : 2.4, pl.riding ? 9 : 4.6, Math.abs(pl.v))) - (view.rush || 0)) * Math.min(1, dt * 2); const fov = mix(wide() + 6 * view.rush, Math.max(32, wide() * .62), smooth(0, 1, view.talk)); if (Math.abs(fov - camera.fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  if (film) shoot(dt);
  { const m = marley, d = Math.hypot(pl.x - m.S.door.x, pl.z - m.S.door.z), look = (camera.position.x - m.S.door.x) * dx + (camera.position.z - m.S.door.z) * dz > 0; m.seen = clamp(m.seen + (d < 4.2 && look ? dt * .45 : -dt * .8), 0, 1); m.face.material.opacity = smooth(.35, 1, m.seen) * (.72 + .12 * Math.sin(time * 1.7)); if (m.seen === 1 && !m.told) { m.told = true; say('For a moment, the knocker had a face.', 5); sound.bell(m.S.door.x, m.S.door.z, 98, .25); } }
  // what the windows mirror
  { if ((lampT -= dt) < 0) { lampT = .4; nearLamps = town.lamps.map(l => [l, Math.hypot(l.x - pl.x, l.z - pl.z)]).sort((a, b) => a[1] - b[1]).slice(0, 6); share([me, ...people.all.filter(n => n.rig && n.near < 13 && n.o.visible && n.rig.out && !n.quiet).sort((a, b) => a.near - b.near).map(n => n.rig)], low ? 2 : 7); } nearLamps.forEach(([l, d], i) => mirror.lamps.array[i].set(l.x, 3.3, l.z, l.on * smooth(45, 25, d)));
    const seen = people.all.filter(n => n.near < 14 && !n.quiet && n.mode !== 'ride' && n.mode !== 'driver').sort((a, b) => a.near - b.near).slice(0, 5); for (let i = 0; i < 6; i++) { const n = i ? seen[i - 1] : null, D = (i ? n?.rig : me)?.D.s; if (i ? !n : pl.riding) { mirror.folk.array[i].w = 0; continue; } const q = n || pl; mirror.folk.array[i].set(q.x, q.y, q.z, (n ? n.rig.s : me.s) * (D.f ? -1 : 1)); mirror.coats.array[i].set(...rgb([D.shawl, D.coat].find(c => typeof c === 'string') || '#4a3a34')); } }
  // light of the dying day
  [...people.parked, ...people.coaches].map(c => [c, Math.hypot(c.x - pl.x, c.z - pl.z)]).sort((a, b) => a[1] - b[1]).slice(0, 2).forEach(([c, d], i) => { const k = smooth(48, 30, d); U.rigs.array[i].set(c.x, c.z, Math.sin(c.ry) * k, Math.cos(c.ry) * k); });
  town.moonlight(moon, hemi, film ? camera.position : pl, look?.ambient ?? 1);
  town.update(dt, camera.position, renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)));
}

/* ---------- Heads-up display ---------- */
const prompt = $('act'); let street = '', bellT = 25, bellN = 0, saveT = 0;
function hud(dt) {
  let best = null, bd = 2.7; if (!talk && !pl.riding && !film) { for (const n of people.all) if (n.near < bd && ROLES[n.role] && n.mode !== 'skate') { const f = Math.cos(Math.atan2(n.x - pl.x, n.z - pl.z) - pl.ry), k = n.near + (1 - f) * .6; if (k < bd && (f > .1 || n.near < .9)) { bd = k; best = n; } } for (const c of people.parked) for (const f of [0, 1.2, 2.8]) if (Math.hypot(c.x + Math.sin(c.ry) * f - pl.x, c.z + Math.cos(c.ry) * f - pl.z) < 2.5 && !best) best = { coach: c }; } if (best?.role && best !== target && sound.on) sound.load(best.role).catch(() => { }); target = best;
  const label = talk ? '' : pl.riding ? 'Climb down' : best?.coach ? 'Climb up and drive' : best ? `Speak to ${ROLES[best.role].name.replace(/^(A|An|The) /, m => m.toLowerCase())}` : ''; if (prompt.dataset.l !== label) { prompt.dataset.l = label; prompt.querySelector('span').textContent = label; prompt.classList.toggle('on', !!label && playing); }
  { const on = playing && !talk && !pl.riding && (!!film || canListen()), t = film ? 'Stop listening' : 'Listen to the carollers'; $('listen').classList.toggle('on', on); if ($('listen').lastChild.textContent !== t) $('listen').lastChild.textContent = t; }
  if (talk) { if (typing < full.length) { typing += dt * 46; $('line').textContent = full.slice(0, typing); } if (talk.n.near > 5) endTalk(); }
  const s = placeName(pl.x, pl.z); if (s !== street) { street = s; $('street').textContent = s; }
  if (noteT > 0 && (noteT -= dt) <= 0) $('note').classList.remove('on');
  for (const b of bubbles) { if (!b.n) continue; b.t -= dt; const n = b.n; v3.set(n.x, n.y + (n.state === 'beg' ? 1.25 : 1.98 * n.rig.s + .08), n.z).project(camera); const d = Math.hypot(n.x - camera.position.x, n.z - camera.position.z), show = v3.z < 1 && d < 22 && Math.abs(v3.x) < 1.1; if (b.t < 0) { b.n = null; b.e.classList.remove('on'); continue; } b.e.classList.toggle('on', show && !talk); const w = Math.min(130, innerWidth * .36), x = clamp((v3.x * .5 + .5) * innerWidth, w + 6, innerWidth - w - 6), y = clamp((-v3.y * .5 + .5) * innerHeight, 90, innerHeight - 60); b.e.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(${clamp(1.15 - d * .018, .8, 1)})`; }
  if (sound.on) {
    camera.getWorldDirection(v3); sound.listen(film ? { x: people.choirAt.x, y: 1.6, z: people.choirAt.z + 3.2 } : camera.position, film ? FRONT : v3); const crowd = clamp(people.all.reduce((q, n) => q + (n.near < 25), 0) / 16, 0, 1); sound.ambient(time, crowd, pl.riding ? pl.v : 0); sound.chorus(people.choirAt.x, people.choirAt.z, pl, !!film); people.sung = sound.sung(); if (!film) sound.tune('organ', people.organAt.x, people.organAt.z, pl);
    for (const n of people.all) if (n.state === 'beg' && n.near < 14 && Math.random() < dt * .55) sound.rattle(n.x, n.z); bellT -= dt; const c = town.places.church; if (bellT < 0) { sound.bell(c.x, c.z, [196, 220, 174.6, 147][bellN % 4]); bellT = ++bellN % 8 ? 1.9 : 95; }
    const b = town.places.brazier; if (Math.hypot(b.x - pl.x, b.z - pl.z) < 12 && Math.random() < dt * 9) sound.burst(1800 + Math.random() * 3000, 4, .03, .35, b.x, b.z);
  }
}
const FRONT = new THREE.Vector3(0, 0, -1);
let last = 0, slow = 0, frames = 0;
function loop(now) {
  requestAnimationFrame(loop); const raw = (now - last) / 1000 || .016, dt = Math.min(raw, .05); last = now; if (document.hidden) return;
  if (!playing && !calm) { view.yaw += dt * .05; view.idle = 0; } step(dt); if (playing) { chatter(dt); } hud(dt); look.blur(film ? SHOTS[film.i].soft || 0 : smooth(0, 1, view.talk || 0)); look.update(film ? camera.position : pl); look.render();
  frames++; if (raw < .2) slow += raw; if (frames === 90) { const f = 90 / slow; const all = levels(), k = all.indexOf(look.level); if (f < 34) { if (dpr > 1.1 || !auto || !k) { if (dpr > .75) { dpr = Math.max(.75, dpr * .82); resize(); } } else change(all[k - 1]); } frames = slow = 0; } // drop sharpness first, then a graphics level
}
window.claude?.hot?.snapshot?.(() => ({ x: pl.x, z: pl.z, pennies: pl.pennies, playing, quest })); window.game = { pl, view, step, get town() { return town; }, get people() { return people; }, get me() { return me; }, sound, renderer, scene, camera, keys, act, hud, get talk() { return talk; }, get film() { return film; }, quest, listen, endTalk, set time(t) { time = t; }, get dpr() { return dpr; }, get look() { return look; }, frame() { look.render(); } };
const start = d => boot(d).catch(e => { console.error(e); $('stage').textContent = 'The town could not be built on this device'; });
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
