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

// $ is getElementById. low: a touch or small screen. calm: the player asked for reduced motion.
const $ = (id) => document.getElementById(id),
  touch = matchMedia('(pointer: coarse)').matches,
  low = touch || Math.min(screen.width, screen.height) < 600,
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = new URLSearchParams(location.search),
  useWebGL = query.has('gl') || !navigator.gpu,
  firstQuality = query.get('q') || (useWebGL ? (low ? 'low' : 'medium') : low ? 'medium' : 'high');
const renderer = new THREE.WebGPURenderer({
  canvas: $('view'),
  antialias: firstQuality === 'low',
  powerPreference: 'high-performance',
  forceWebGL: query.has('gl'),
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = !low;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#5b5068', 0.0105);
const camera = new THREE.PerspectiveCamera(58, 1, 0.08, 900),
  sound = new Sound();
const hemi = new THREE.HemisphereLight('#8794c8', '#5a5672', 1.0),
  moon = new THREE.DirectionalLight(new THREE.Color(...MOON), 0.8);
moon.castShadow = !low;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, {
  left: -34,
  right: 34,
  top: 34,
  bottom: -34,
  near: 1,
  far: 140,
});
moon.shadow.bias = -0.0006;
moon.shadow.normalBias = 0.05;
moon.shadow.radius = 2.5;
scene.add(hemi, moon, moon.target);
let look,
  dpr = Math.min(devicePixelRatio, low ? 1.6 : 1.75);
const strip = matchMedia('(max-height: 460px) and (orientation: landscape)'),
  wide = () =>
    innerWidth < innerHeight
      ? 64
      : Math.min(48, 114.6 * Math.atan((1.43 * innerHeight) / innerWidth)); // a very wide, short window would stretch the edges and shrink you
/** Fits the renderer and camera to the window. */
function resize() {
  const width = innerWidth,
    height = innerHeight;
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = wide();
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// pl: the player (position, heading ry, speed v). view: the orbit camera (wanted zoom, eased distance d, seconds since last turned by hand).
const pl = { x: 0, z: 0, y: 0.14, ry: Math.PI, v: 0, riding: null, pennies: 12 },
  view = { yaw: Math.PI, pitch: 0.16, zoom: 5.2, d: 5.2, idle: 9 };
let marley,
  town,
  people,
  playerRig,
  playing = false,
  time = 0,
  talk = null,
  target = null,
  choices = [];
/** Moves the loading bar to a fraction from 0 to 1, then yields so the page can repaint. */
const progress = async (fraction) => {
  window.loading?.(fraction);
  $('bar').style.width = fraction * 100 + '%';
  $('load').setAttribute('aria-valuenow', Math.round(fraction * 100));
  (window.marks ??= []).push([fraction, Math.round(performance.now())]);
  await new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = resolve;
    channel.port2.postMessage(0);
  });
};

/** Builds the town and its people, warms up the shaders, then starts the loop. saved is a snapshot from an earlier run. */
async function boot(saved) {
  await renderer.init();
  await document.fonts?.load('52px "IM Fell English SC"').catch(() => {});
  town = await buildTown(scene, { low, renderer }, progress);
  people = new People(scene, town, low);
  await people.populate(progress);
  // Start position, or where the saved game left off
  const square = town.places.square;
  pl.x = square.x + 1.5;
  pl.z = square.z + 18.2;
  if (saved?.x !== undefined) Object.assign(pl, { x: saved.x, z: saved.z, pennies: saved.pennies });
  if (saved?.quest) {
    Object.assign(quest, saved.quest);
    if (quest.told) town.candle?.();
  }
  // The player's figure and the door knocker
  playerRig = new Rig(wardrobe('player', Math.random), 5, 1.02, 1.04);
  playerRig.shadow = !low;
  playerRig.show(0);
  scene.add(playerRig.o);
  marley = knocker();
  // The sky lights the scene as an environment map
  const pmrem = new THREE.PMREMGenerator(renderer),
    skyScene = new THREE.Scene();
  skyScene.add(town.sky.clone());
  scene.environment = pmrem.fromScene(skyScene, 0, 0.1, 1000).texture;
  scene.environmentIntensity = 0.55;
  purse();
  errand();
  step(0.016);
  await progress(0.99);
  look = new Look(renderer, scene, camera, town);
  // Graphics level
  quality(levels().includes(firstQuality) ? firstQuality : 'medium');
  if (renderer._pipelines && renderer._nodes) {
    renderer._pipelines._releasePipeline = renderer._pipelines._releaseProgram = () => {};
    renderer._nodes.nodeBuilderCache.delete = () => false;
  } // keep every shader once made, or it is built again, with a stutter, when the next person walks up
  // Build one of each kind of skin, beard and hair before play starts
  {
    const kinds = new Set();
    for (const person of people.all)
      if (person.rig)
        for (const shaderKey of [
          'skin ' + person.rig.D.F.skin,
          person.rig.D.beard && 'beard',
          person.rig.D.style && 'hair',
        ])
          if (shaderKey && !kinds.has(shaderKey)) {
            kinds.add(shaderKey);
            person.rig.show(0);
          }
  }
  const shown = [];
  scene.traverse((object) => {
    if (object.isLight || !(object.isMesh || object.isSprite || object.isGroup)) return;
    shown.push([object, object.visible, object.frustumCulled]);
    object.visible = true;
    object.frustumCulled = false;
  });
  look.update(pl);
  look.render();
  await renderer.backend.device?.queue.onSubmittedWorkDone();
  for (const [object, visible, culled] of shown) {
    object.visible = visible;
    object.frustumCulled = culled;
  }
  await progress(0.985); // draw the whole town once, so nothing is left to load on the way
  for (let k = 0; k < 4; k++) {
    look.update(pl);
    look.render();
    await renderer.backend.device?.queue.onSubmittedWorkDone();
    await progress(0.99);
  }
  await progress(1); // draw a few frames behind the title so the first step outside is smooth
  $('title').classList.add('ready');
  $('begin').disabled = false;
  if (saved?.playing) $('begin').focus();
  requestAnimationFrame(loop);
}

/* Graphics levels. Bounced light needs WebGPU, so older browsers stop at medium. */
// auto: the game may still lower the level by itself. It stops once the player picks one.
let auto = true;
const levels = () =>
  Object.keys(LEVELS).filter((key) => !LEVELS[key].gi || renderer.backend.isWebGPUBackend);
function quality(level) {
  look.set(level);
  dpr = Math.min(devicePixelRatio, low ? 1.6 : 1.75);
  resize();
  frames = sampledSeconds = 0;
  $('quality').textContent = LEVELS[level].name;
  $('quality').setAttribute('aria-label', `Graphics: ${LEVELS[level].name}. Change`);
}
/** The first change to a level takes a few seconds while its shaders are made, so say so and let the words reach the screen first. */
let busy = false;
function change(level) {
  if (busy) return;
  busy = true;
  $('quality').textContent = LEVELS[level].name;
  say(
    `Repainting the town for ${LEVELS[level].name} graphics. This can take a few seconds the first time.`,
    5,
  );
  setTimeout(() => {
    quality(level);
    busy = false;
  }, 120);
}
$('quality').onclick = () => {
  auto = false;
  const all = levels();
  change(all[(all.indexOf(look.level) + 1) % all.length]);
};

/* Marley's face, which only shows on the knocker to someone who comes close and looks. */
/** Paints Marley's face and hangs it, with its brass ring, on Scrooge's door. */
function knocker() {
  const house = town.places.scrooge,
    faceCanvas = document.createElement('canvas'),
    context = faceCanvas.getContext('2d');
  faceCanvas.width = 256;
  faceCanvas.height = 320;
  // Green glow
  const glow = context.createRadialGradient(128, 160, 20, 128, 160, 126);
  glow.addColorStop(0, '#9fe0b8cc');
  glow.addColorStop(0.6, '#5aa88444');
  glow.addColorStop(1, '#5aa88400');
  context.fillStyle = glow;
  context.fillRect(0, 0, 256, 320);
  // Draws a filled ellipse
  const oval = (x, y, radiusX, radiusY, fill, rotation = 0) => {
    context.fillStyle = fill;
    context.beginPath();
    context.ellipse(x, y, radiusX, radiusY, rotation, 0, 7);
    context.fill();
  };
  // Strands of hair
  context.strokeStyle = '#c8f0d4aa';
  context.lineWidth = 3;
  for (let i = 0; i < 70; i++) {
    const angle = -3.5 + i * 0.055,
      jitter = Math.sin(i * 12.9) * 0.5 + 0.5,
      strandLength = 18 + jitter * 26;
    context.globalAlpha = 0.25 + jitter * 0.4;
    context.beginPath();
    context.moveTo(128 + Math.cos(angle) * 54, 150 + Math.sin(angle) * 72);
    context.bezierCurveTo(
      128 + Math.cos(angle) * (62 + strandLength * 0.4),
      146 + Math.sin(angle) * (80 + strandLength * 0.4),
      128 + Math.cos(angle - 0.2) * (60 + strandLength),
      146 + Math.sin(angle - 0.2) * (76 + strandLength),
      128 + Math.cos(angle - 0.35 - jitter * 0.3) * (58 + strandLength),
      150 + Math.sin(angle - 0.3) * (74 + strandLength),
    );
    context.stroke();
  }
  context.globalAlpha = 1;
  // Head, eyes, brows and spectacles
  oval(128, 160, 58, 78, '#b9e6c6');
  for (const side of [-1, 1]) {
    oval(128 + side * 24, 148, 15, 11, '#173a2c');
    oval(128 + side * 24, 148, 5, 5, '#f2fff4');
    oval(128 + side * 36, 186, 10, 24, '#6fae8a88', side * 0.3);
    context.strokeStyle = '#2a5a44';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(128 + side * 10, 131);
    context.lineTo(128 + side * 42, 124);
    context.stroke();
    context.lineWidth = 4;
    context.strokeStyle = '#e8fff0';
    context.beginPath();
    context.arc(128 + side * 24, 108, 17, 0, 7);
    context.stroke();
  }
  // Nose, mouth and the bandage round the jaw
  oval(128, 172, 9, 20, '#8fcaa4');
  oval(128, 207, 20, 8, '#173a2c');
  context.strokeStyle = '#eafff0cc';
  context.lineWidth = 9;
  context.beginPath();
  context.moveTo(74, 140);
  context.quadraticCurveTo(84, 236, 128, 240);
  context.quadraticCurveTo(172, 236, 182, 140);
  context.stroke();
  // The painted face and the ring as meshes on the door
  const texture = new THREE.CanvasTexture(faceCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.77),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      }),
    ),
    ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.09, 0.018, 10, 24),
      new THREE.MeshStandardMaterial({ color: '#c79a45', metalness: 0.8, roughness: 0.3 }),
    );
  for (const mesh of [face, ring]) {
    mesh.position.copy(house.door);
    mesh.rotation.y = house.ry;
    scene.add(mesh);
  }
  face.position.y += 0.02;
  ring.position.y -= 0.27;
  return { face, S: house, seen: 0 };
}

/* ---------- Input ---------- */
// keys: movement keys held. stick: the touch joystick. MOVE: key code to direction (u, d, l, r or run).
const keys = {},
  stick = { x: 0, y: 0, id: null },
  MOVE = {
    KeyW: 'u',
    ArrowUp: 'u',
    KeyS: 'd',
    ArrowDown: 'd',
    KeyA: 'l',
    ArrowLeft: 'l',
    KeyD: 'r',
    ArrowRight: 'r',
    ShiftLeft: 'run',
    ShiftRight: 'run',
  };
addEventListener('keydown', (event) => {
  if (!playing || event.metaKey || event.ctrlKey) return;
  const action = MOVE[event.code];
  if (action) {
    keys[action] = 1;
    if (event.code.startsWith('Arrow')) event.preventDefault();
    return;
  }
  if (event.repeat) return;
  if (
    event.code === 'KeyE' ||
    (event.code === 'Space' && document.activeElement?.tagName !== 'BUTTON')
  ) {
    event.preventDefault();
    act();
  } else if (/^Digit[1-6]$/.test(event.code) && talk) choices[+event.code.at(-1) - 1]?.();
  else if (event.code === 'Escape' && (talk || film)) {
    event.preventDefault();
    film ? listen() : endTalk();
  } else if (event.code === 'KeyL') listen();
  else if (event.code === 'KeyM') toggleMute();
  else if (event.key === '+' || event.key === '=') zoom(-1.2);
  else if (event.key === '-') zoom(1.2);
});
addEventListener('keyup', (event) => {
  const action = MOVE[event.code];
  if (action) keys[action] = 0;
});
addEventListener('blur', () => {
  for (const key in keys) keys[key] = 0;
});
/** Zooms the camera, jumping over the gap between first person (0) and 1.4. */
const zoom = (delta) => {
  view.zoom = clamp(view.zoom + delta, 0, 9);
  if (view.zoom < 1.4) view.zoom = delta < 0 ? 0 : 1.8;
};
// Last position of each pointer that is turning the camera
const pointers = new Map(),
  canvas = $('view');
let pinch = 0;
// A touch on the left of the screen starts the joystick, anything else turns the camera
canvas.addEventListener('pointerdown', (event) => {
  canvas.setPointerCapture(event.pointerId);
  if (event.pointerType === 'touch' && event.clientX < innerWidth * 0.42 && stick.id === null) {
    Object.assign(stick, { id: event.pointerId, ox: event.clientX, oy: event.clientY, x: 0, y: 0 });
    const stickElement = $('stick');
    stickElement.style.left = event.clientX + 'px';
    stickElement.style.top = event.clientY + 'px';
    stickElement.classList.add('on');
    knob();
    return;
  }
  pointers.set(event.pointerId, [event.clientX, event.clientY]);
  pinch = 0;
});
/** Draws the joystick knob where the stick is pushed. */
const knob = () => {
  $('knob').style.transform = `translate(${stick.x * 46}px, ${stick.y * 46}px)`;
};
canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId === stick.id) {
    let x = (event.clientX - stick.ox) / 52,
      y = (event.clientY - stick.oy) / 52;
    const magnitude = Math.max(1, Math.hypot(x, y));
    stick.x = x / magnitude;
    stick.y = y / magnitude;
    knob();
    return;
  }
  const last = pointers.get(event.pointerId);
  if (!last) return;
  const dx = event.clientX - last[0],
    dy = event.clientY - last[1];
  last[0] = event.clientX;
  last[1] = event.clientY;
  if (pointers.size > 1) {
    const [first, second] = [...pointers.values()],
      spread = Math.hypot(first[0] - second[0], first[1] - second[1]);
    if (pinch) zoom((pinch - spread) * 0.025);
    pinch = spread;
    return;
  }
  const sensitivity = event.pointerType === 'touch' ? 0.0065 : 0.0048;
  view.yaw -= dx * sensitivity;
  view.pitch = clamp(view.pitch + dy * sensitivity, -0.75, 1.15);
  view.idle = 0;
});
for (const eventName of ['pointerup', 'pointercancel'])
  canvas.addEventListener(eventName, (event) => {
    if (event.pointerId === stick.id) {
      stick.id = null;
      stick.x = stick.y = 0;
      $('stick').classList.remove('on');
    }
    pointers.delete(event.pointerId);
    pinch = 0;
  });
canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    zoom(clamp(event.deltaY, -60, 60) * 0.012);
  },
  { passive: false },
);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
/** Turns sound on or off and updates the button. */
const toggleMute = () => {
  sound.mute(!sound.muted);
  $('mute').setAttribute('aria-pressed', sound.muted);
  $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on';
};
$('mute').onclick = (event) => {
  toggleMute();
  event.target.blur();
};
$('in').onclick = (event) => {
  zoom(-1.4);
  event.target.blur();
};
$('out').onclick = (event) => {
  zoom(1.4);
  event.target.blur();
};
$('act').onclick = () => act();
$('listen').onclick = () => listen();
$('help').onclick = () => {
  $('keys').hidden = !$('keys').hidden;
  $('help').setAttribute('aria-expanded', !$('keys').hidden);
};
// iPhones refuse full screen to web pages, so there the button explains how to hide the browser's bars
const noFull = () =>
  say(
    /iPhone/.test(navigator.userAgent)
      ? 'iPhones do not let a web page fill the screen. In Safari, open the menu beside the address and hide the toolbar.'
      : 'This browser will not let the page fill the screen.',
    9,
  );
$('full').onclick = async (event) => {
  event.currentTarget.blur();
  const page = document,
    root = page.documentElement;
  try {
    if (page.fullscreenElement || page.webkitFullscreenElement)
      await (page.exitFullscreen || page.webkitExitFullscreen).call(page);
    else if (page.fullscreenEnabled || page.webkitFullscreenEnabled)
      await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    else noFull();
  } catch {
    noFull();
  }
};
for (const eventName of ['fullscreenchange', 'webkitfullscreenchange'])
  document.addEventListener(eventName, () =>
    $('full').setAttribute(
      'aria-label',
      document.fullscreenElement || document.webkitFullscreenElement
        ? 'Leave full screen'
        : 'Full screen',
    ),
  );
$('begin').onclick = () => {
  sound.start();
  playing = true;
  document.body.classList.add('playing');
  $('title').inert = true;
  $('begin').blur();
  say(
    quest.done
      ? 'A thick snow has begun to fall. The lamplighters are out, and the shops close at eight.'
      : 'Your friend Fred has given you a letter for his uncle, Mr. Scrooge. Ask the townspeople where to find him.',
    9,
  );
};

/* ---------- The errand: carry Fred's letter to his uncle ---------- */
const quest = { clues: [], step: 0, done: false },
  FOUND = [
    /** Redraws the errand heading and its clues. */
    ['Which street?', 'Candlewick Street'],
    ['Which house?', "Grey stone, by the dressmaker's"],
    ['Is he at home?', 'On his step, by the brass knocker'],
  ];
function errand() {
  const items = FOUND.map(([question, answer], i) => {
    const item = document.createElement('li'),
      got = quest.clues.includes(i);
    item.className = got ? 'got' : '';
    item.textContent = got ? answer : question;
    return item;
  });
  $('goal').textContent = quest.done
    ? 'The letter is delivered.'
    : quest.clues.length === 3
      ? 'Take the letter to Mr. Scrooge'
      : 'A letter for Mr. Scrooge';
  $('clues').replaceChildren(...(quest.done ? [] : items));
}
/** Records a clue the first time it is heard. */
const learn = (i) => {
  if (!quest.clues.includes(i)) {
    quest.clues.push(i);
    sound.coin();
    errand();
  }
};
/** Scrooge has the letter. He lights a candle, and the church rings. */
function delivered() {
  quest.told = true;
  town.candle?.();
  errand();
  say(
    'He reads it twice. Then, behind the shutters, somebody lights a candle. A merry Christmas to you, every one!',
    11,
  );
  bellT = 1.2;
  bellN = 0;
  setTimeout(() => $('errand').classList.add('gone'), 14000);
}

/* ---------- Listening to the carollers ---------- */
// film is null, or { i: shot index, t: seconds into the shot, over: fading out } while listening
let film = null;
const dip = (on) => $('dip').classList.toggle('on', on);
/** Starts or stops the film of the carollers, fading through black. */
function listen() {
  if (!film && (talk || pl.riding || !canListen())) return;
  dip(true);
  if (film) film.over = true;
  setTimeout(
    () => {
      if (film?.over) {
        film = null;
        view.idle = 9;
        view.yaw = Math.atan2(people.choirAt.x - pl.x, people.choirAt.z - pl.z);
        pl.ry = view.yaw;
      } else if (!film) {
        stopBubble();
        film = { i: 0, t: 0 };
        const choirAt = people.choirAt;
        [pl.x, pl.z] = hit(choirAt.x + 1.9, choirAt.z + 4.9, 0.34);
        pl.ry = Math.atan2(choirAt.x - pl.x, choirAt.z - pl.z);
        pl.v = 0;
        $('note').classList.remove('on');
        sound.encore();
      }
      document.body.classList.toggle('film', !!film);
      dip(false);
    },
    calm ? 0 : 480,
  );
}
/** Whether the player is close enough to stop and listen. */
const canListen = () => Math.hypot(people.choirAt.x - pl.x, people.choirAt.z - pl.z) < 9;
const lookTarget = new THREE.Vector3();
/** Moves the camera through the carol film. */
function shoot(dt) {
  film.t += dt;
  // Fade out near the end of a shot and move on to the next
  let shot = SHOTS[film.i];
  if (!film.over) dip(film.t > shot.secs - 0.5);
  if (film.t > shot.secs) {
    film.i = (film.i + 1) % SHOTS.length;
    film.t = 0;
    shot = SHOTS[film.i];
  }
  // Camera position and aim, with a slight hand-held sway
  const square = town.places.square,
    along = calm ? 0.5 : film.t / shot.secs,
    shopWindows = (film.W ??= windows(town.shops, square)),
    [x, y, z] = shot.eye(along, shopWindows),
    [atX, atY, atZ] = shot.at(along, shopWindows);
  camera.position.set(square.x + x, y, square.z + z);
  camera.lookAt(lookTarget.set(square.x + atX, atY, square.z + atZ));
  if (!calm) {
    camera.rotateX(0.0022 * Math.sin(time * 0.8));
    camera.rotateY(0.0022 * Math.sin(time * 0.6 + 2));
  }
  const fov = innerWidth < innerHeight ? shot.fov * 1.3 : shot.fov;
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  playerRig.o.visible = true;
  // Hide anyone standing right in front of the lens
  for (const person of people.all)
    if (
      person.role !== 'carol' &&
      person.o.visible &&
      Math.hypot(person.x - camera.position.x, person.z - camera.position.z) < 0.9 &&
      y < 2.4
    )
      person.o.visible = false;
  $('song').textContent = sound.song;
}

/* ---------- Talking ---------- */
const purse = () => {
  $('purse').textContent = pl.pennies === 1 ? '1 penny' : `${pl.pennies} pennies`;
};
let noteT = 0;
/** Shows a note on screen for d seconds. */
const say = (message, seconds = 4) => {
  $('note').textContent = message;
  $('note').classList.add('on');
  noteT = seconds;
};
/** Has a person say a line aloud and writes it in the dialogue box. */
const lineOf = (person, id, text) => {
  sound.say(id, person.pitch, person.x, person.z, { main: true, gain: 2 });
  write(text);
};
let typing = 0,
  full = '';
/** Puts a line in the dialogue box, to be typed out unless reduced motion is on. */
const write = (text) => {
  full = text;
  typing = calm ? text.length : 0;
  $('line').textContent = calm ? text : '';
  $('live').textContent = text;
};
/** Fills the reply buttons from a list of [label, action, disabled]. */
function setChoices(list) {
  const box = $('choices');
  box.replaceChildren();
  choices = list.map(([label, onPick, disabled], i) => {
    const button = document.createElement('button'),
      keyCap = document.createElement('span');
    keyCap.className = 'key';
    keyCap.textContent = i + 1;
    button.append(touch ? '' : keyCap, label);
    button.disabled = !!disabled;
    button.onclick = onPick;
    box.append(button);
    return disabled ? () => {} : onPick;
  });
}
/** Opens a conversation, moving the person on to their next opening line. */
function startTalk(person) {
  const role = ROLES[person.role],
    lineIndex = (person.told =
      ((person.told ?? Math.floor(Math.random() * role.talk.length) - 1) + 1) % role.talk.length);
  talk = { n: person, k: lineIndex, said: new Set() };
  stopBubble(person);
  $('name').textContent = role.name;
  $('talk').classList.add('on');
  document.body.classList.add('talking');
  lineOf(person, `${person.role}-t${lineIndex}`, role.talk[lineIndex][0]);
  offer();
}
/** Offers the replies that are open in the current conversation. */
function offer() {
  const { n: person, k: lineIndex, said } = talk,
    list = ROLES[person.role].talk[lineIndex]
      .slice(1)
      .map(([question, answer, cost], replyIndex) => [
        question,
        () => {
          if (cost) {
            if (cost > pl.pennies) return;
            pl.pennies -= cost;
            purse();
            sound.coin();
          }
          said.add(replyIndex);
          lineOf(person, `${person.role}-t${lineIndex}-${replyIndex}`, answer);
          offer();
        },
        said.has(replyIndex) && !cost ? 'said' : cost > pl.pennies,
        said.has(replyIndex) && !cost,
      ])
      .filter((reply) => !reply[3]);
  // Asking the way to Scrooge
  if (!quest.done && QUEST[person.role] && !person.asked)
    list.unshift([
      'Where might I find Mr. Scrooge?',
      () => {
        person.asked = true;
        learn(QUEST[person.role][0]);
        lineOf(person, `${person.role}-q`, QUEST[person.role][1]);
        offer();
      },
    ]);
  if (!quest.done && person.role === 'scrooge') {
    // Delivering the letter
    const letterStep = quest.step,
      [question, answer] = LETTER[letterStep];
    list.unshift([
      question,
      () => {
        quest.clues = [0, 1, 2];
        quest.step++;
        errand();
        lineOf(person, `scrooge-q${letterStep}`, answer);
        if (quest.step === LETTER.length) {
          quest.done = true;
          pl.pennies++;
          purse();
          sound.coin();
        }
        offer();
      },
    ]);
  }
  // A gift this person will take or sell
  if (person.gift && !person.gave) {
    const [question, answer, cost] = GIFTS[person.gift];
    list.push([
      question,
      () => {
        pl.pennies -= cost;
        purse();
        sound.coin();
        person.gave = true;
        person.state = 'tug';
        lineOf(person, `gift-${person.gift}-${person.role}`, answer);
        offer();
        setTimeout(() => (person.state = 'idle'), 6000);
      },
      cost > pl.pennies,
    ]);
  }
  list.push(['Good night.', endTalk]);
  setChoices(list);
}
function endTalk() {
  talk = null;
  if (quest.done && !quest.told) delivered();
  sound.hush();
  $('talk').classList.remove('on');
  document.body.classList.remove('talking');
  choices = [];
  $('choices').replaceChildren();
}
/** The one action button: close talk, climb down, climb up or speak. */
function act() {
  if (film) return listen();
  if (talk) {
    if (typing < full.length) {
      typing = full.length;
      return;
    }
    endTalk();
    return;
  }
  // Climb down on the first side with room
  if (pl.riding) {
    const coach = pl.riding;
    for (const [side, ahead] of [
      [1.9, 0],
      [-1.9, 0],
      [0, -3.2],
      [2.6, 3],
      [-2.6, 3],
    ]) {
      const x = coach.x + Math.cos(coach.ry) * side + Math.sin(coach.ry) * ahead,
        z = coach.z - Math.sin(coach.ry) * side + Math.cos(coach.ry) * ahead,
        pushed = hit(x, z, 0.34, coach);
      if (Math.hypot(pushed[0] - x, pushed[1] - z) < 0.05) {
        pl.x = x;
        pl.z = z;
        coach.driven = false;
        coach.v = 0;
        pl.riding = null;
        view.zoom = Math.min(view.zoom, 5.2);
        return;
      }
    }
    say('There is no room to climb down here.');
    return;
  }
  // Climb up
  if (target?.coach) {
    const coach = target.coach;
    pl.riding = coach;
    coach.driven = true;
    pl.v = 0;
    view.idle = 9;
    if (view.zoom) view.zoom = 8;
    say(
      touch
        ? 'Push the stick to drive. Keep to the left.'
        : 'W to drive, S to rein in, A and D to steer. Press E to climb down.',
      6,
    );
  } else if (target) startTalk(target);
}

/* ---------- Speech bubbles for people near you ---------- */
/** Five reusable speech bubbles. e is the element, n the speaker, t the seconds left. */
const bubbles = Array.from({ length: 5 }, () => {
  const element = document.createElement('p');
  element.className = 'bubble';
  $('bubbles').append(element);
  return { e: element, n: null, t: 0 };
});
const stopBubble = (person) =>
  bubbles.forEach((bubble) => {
    if (!person || bubble.n === person) {
      bubble.n = null;
      bubble.e.classList.remove('on');
    }
  });
/** Shows and voices a bubble over someone. d sets its length in seconds, 0 to judge it from the text. Resolves with how long it takes. */
async function speak(person, id, text, seconds = 0) {
  const bubble = bubbles.find((other) => !other.n) || bubbles[0];
  bubble.n = person;
  bubble.t = seconds || clamp(text.length * 0.065 + 1.4, 2.4, 9);
  bubble.e.textContent = text;
  bubble.e.classList.add('on');
  const spoken = await sound.say(id, person.pitch, person.x, person.z, { gain: 1.25 });
  if (spoken && bubble.n === person) bubble.t = Math.max(bubble.t, spoken + 0.7);
  return Math.max(spoken, bubble.t - 0.7);
}
let barkT = 3,
  yelpT = 0;
const scratch = new THREE.Vector3();
/** Runs the scenes between townspeople and the remarks people call out. */
function chatter(dt) {
  if (film) return;
  for (const group of people.bubbles) {
    // small scenes play out between people
    const nearest = Math.min(...group.who.map((member) => member.near));
    if (nearest > 15 || (talk && group.who.includes(talk.n))) {
      if (group.step >= 0 && nearest > 18) {
        group.step = -1;
        group.t = 4;
      }
      continue;
    }
    group.t -= dt;
    if (group.t > 0) continue;
    const lines = SCENES[group.key][group.i];
    group.step++;
    if (group.step >= lines.length) {
      group.step = -1;
      group.t = 14 + Math.random() * 10;
      continue;
    }
    const [role, text] = lines[group.step],
      speaker = group.who.find((member) => member.role === role) || group.who[0];
    // Turn the group to face whoever is speaking
    for (const actor of group.who) {
      const other = group.who.find((member) => member !== speaker) || speaker,
        facing = actor === speaker ? other : speaker,
        turn = Math.atan2(facing.x - actor.x, facing.z - actor.z) - actor.ry;
      actor.gaze = Math.atan2(Math.sin(turn), Math.cos(turn));
    }
    group.t = 99;
    speak(speaker, `s-${group.key}-${group.i}-${group.step}`, text).then(
      (duration) => (group.t = duration + 0.35),
    );
  }
  barkT -= dt;
  if (barkT > 0 || talk || pl.riding || film) return;
  // Now and then someone nearby calls out
  barkT = 3.5 + Math.random() * 4.5;
  const candidates = people.all.filter(
    (person) =>
      person.near < 9 &&
      person.near > 1 &&
      !person.group &&
      person.o.visible &&
      ROLES[person.role]?.bark.length &&
      person !== barkT.last &&
      !(person.hush > time),
  );
  if (!candidates.length) return;
  const person = candidates[Math.floor(Math.random() * candidates.length)],
    barkIndex = Math.floor(Math.random() * ROLES[person.role].bark.length);
  person.hush = time + 25;
  speak(person, `${person.role}-b${barkIndex}`, ROLES[person.role].bark[barkIndex]);
  if (person.state === 'beg') sound.rattle(person.x, person.z);
}

/* ---------- Movement ---------- */
/** A carriage and its horses as circles: distance ahead, radius, height. */
const COACH = [
  [-0.6, 1.05, 3],
  [0.6, 0.95, 3],
  [2.4, 0.85, 2.3],
  [3.4, 0.85, 2.3],
  [4.3, 0.55, 2.4],
];
/** Pushes a circle out of walls, props and carriages. */
function hit(x, z, radius, skip) {
  for (let k = 0; k < 2; k++) {
    // Boxes, stored as [minX, minZ, maxX, maxZ]
    for (const [minX, minZ, maxX, maxZ] of town.boxes) {
      if (x < minX - radius || x > maxX + radius || z < minZ - radius || z > maxZ + radius)
        continue;
      const nearX = clamp(x, minX, maxX),
        nearZ = clamp(z, minZ, maxZ),
        dx = x - nearX,
        dz = z - nearZ,
        distance = Math.hypot(dx, dz);
      if (distance > 1e-6) {
        if (distance < radius) {
          x = nearX + (dx / distance) * radius;
          z = nearZ + (dz / distance) * radius;
        }
      } else {
        const gaps = [x - minX, maxX - x, z - minZ, maxZ - z],
          i = gaps.indexOf(Math.min(...gaps));
        if (i === 0) x = minX - radius;
        else if (i === 1) x = maxX + radius;
        else if (i === 2) z = minZ - radius;
        else z = maxZ + radius;
      }
    }
    // Round props
    for (const [circleX, circleZ, circleRadius] of town.circles) {
      const dx = x - circleX,
        dz = z - circleZ,
        distance = Math.hypot(dx, dz),
        reach = circleRadius + radius;
      if (distance < reach && distance > 1e-6) {
        x = circleX + (dx / distance) * reach;
        z = circleZ + (dz / distance) * reach;
      }
    }
    // Carriages and their horses
    for (const coach of [...people.parked, ...people.coaches])
      if (coach !== skip)
        for (const [ahead, circleRadius] of COACH) {
          const circleX = coach.x + Math.sin(coach.ry) * ahead,
            circleZ = coach.z + Math.cos(coach.ry) * ahead,
            dx = x - circleX,
            dz = z - circleZ,
            distance = Math.hypot(dx, dz),
            reach = circleRadius + radius;
          if (distance < reach && distance > 1e-6) {
            x = circleX + (dx / distance) * reach;
            z = circleZ + (dz / distance) * reach;
          }
        }
  }
  return [clamp(x, -149.5, 149.5), clamp(z, -149.5, 149.5)];
}
let lampT = 0,
  nearLamps = [],
  foot = 0,
  hoofT = 0,
  turned = 0,
  puffT = 2;
const headAt = new THREE.Vector3(),
  eyeAt = new THREE.Vector3(),
  aimMatrix = new THREE.Matrix4(),
  turnTo = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0);
/** Advances the game by dt seconds: movement, people, camera and lighting. */
function step(dt) {
  time += dt;
  U.time.value = time;
  // Input
  let moved = false,
    inputRight = (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + stick.x,
    inputForward = (keys.u ? 1 : 0) - (keys.d ? 1 : 0) - stick.y;
  if (!playing || film) inputRight = inputForward = 0;
  const inputStrength = Math.min(1, Math.hypot(inputRight, inputForward));
  view.idle += dt;
  if (pl.riding) {
    // Driving a coach
    const coach = pl.riding,
      throttle = inputForward > 0.15 ? inputForward : inputForward < -0.15 ? inputForward : 0,
      targetSpeed =
        throttle > 0
          ? throttle * (keys.run ? 9.5 : 7)
          : throttle < 0
            ? coach.v > 0.3
              ? 0
              : -1.6
            : 0;
    coach.v += clamp(targetSpeed - coach.v, -(throttle < 0 ? 7 : 2) * dt, 2.8 * dt);
    coach.steer +=
      (clamp(-inputRight, -1, 1) * mix(0.62, 0.24, clamp(Math.abs(coach.v) / 9, 0, 1)) -
        coach.steer) *
      Math.min(1, dt * 4);
    if (coach.step(dt, time)) {
      hoofT ^= 1;
      sound.hoof(coach.x + Math.sin(coach.ry) * 3, coach.z + Math.cos(coach.ry) * 3, 0.5);
    }
    // Push the coach out of whatever it has run into
    let shiftX = 0,
      shiftZ = 0,
      twist = 0;
    for (const [ahead, radius] of [
      [-0.7, 1.05],
      [1, 1],
      [3.1, 1],
      [4.2, 0.6],
    ]) {
      const x = coach.x + Math.sin(coach.ry) * ahead,
        z = coach.z + Math.cos(coach.ry) * ahead,
        pushed = hit(x, z, radius, coach),
        dx = pushed[0] - x,
        dz = pushed[1] - z;
      shiftX += dx;
      shiftZ += dz;
      twist += (dx * Math.cos(coach.ry) - dz * Math.sin(coach.ry)) * ahead;
    }
    if (Math.hypot(shiftX, shiftZ) > 0.002) {
      coach.x += shiftX;
      coach.z += shiftZ;
      coach.ry += clamp(twist * 0.22, -0.06, 0.06);
      coach.v *= 1 - Math.min(0.9, dt * 5);
      coach.place();
    }
    pl.x = coach.x;
    pl.z = coach.z;
    pl.ry = coach.ry;
    pl.v = coach.v;
    people.ruts(coach);
    // People in the road scatter and shout
    const scattered =
      Math.abs(coach.v) > 1 &&
      people.scatter(
        coach.x + Math.sin(coach.ry) * 2.6,
        coach.z + Math.cos(coach.ry) * 2.6,
        coach.ry,
        Math.max(0, coach.v),
      );
    yelpT -= dt;
    if (scattered && yelpT < 0 && ROLES[scattered.role]) {
      yelpT = 3;
      const gender = scattered.f ? 'f' : 'm',
        variant = Math.floor(Math.random() * 2);
      speak(scattered, `yelp-${gender}${variant}`, YELPS[gender][variant], 2);
    }
  } else {
    // Walking
    const run = keys.run || (stick.id !== null && inputStrength > 0.93),
      targetSpeed = inputStrength * (run ? 5.2 : 1.85);
    pl.v += (targetSpeed - pl.v) * Math.min(1, dt * 9);
    if (inputStrength > 0.08 && !talk) {
      const heading = view.yaw + Math.atan2(-inputRight, inputForward),
        turn = Math.atan2(Math.sin(heading - pl.ry), Math.cos(heading - pl.ry));
      pl.ry += turn * Math.min(1, dt * 11);
      const oldX = pl.x,
        oldZ = pl.z;
      let moveTo = [pl.x + Math.sin(heading) * pl.v * dt, pl.z + Math.cos(heading) * pl.v * dt];
      moveTo = hit(...moveTo, 0.34);
      for (const person of people.all)
        if (person.near < 1.5 && person.mode !== 'ride' && person.mode !== 'driver') {
          const dx = moveTo[0] - person.x,
            dz = moveTo[1] - person.z,
            d = Math.hypot(dx, dz);
          if (d < 0.55 && d > 1e-4) {
            moveTo[0] = person.x + (dx / d) * 0.55;
            moveTo[1] = person.z + (dz / d) * 0.55;
          }
        }
      [pl.x, pl.z] = moveTo;
      moved = Math.hypot(pl.x - oldX, pl.z - oldZ) > dt * 0.3;
    } else pl.v += -pl.v * Math.min(1, dt * 12);
    const fromBlockX = Math.abs((((pl.x % P) + P) % P) - P / 2),
      fromBlockZ = Math.abs((((pl.z % P) + P) % P) - P / 2),
      fromCentre = Math.max(Math.abs(pl.x), Math.abs(pl.z));
    pl.y +=
      ((Math.max(fromBlockX, fromBlockZ) < WALK || fromCentre > 148.2 ? 0.14 : 0.01) - pl.y) *
      Math.min(1, dt * 14);
  }
  // near the end of town the camera and street name follow
  // Townspeople, hooves and lamps
  people.voice = talk ? (sound.mouth?.() ?? 0) : 0;
  if ((puffT -= dt) < 0 && !pl.riding) {
    puffT = pl.v > 3 ? 1.1 : 3;
    people.puff(playerRig, pl.ry);
  }
  const beats = people.update(dt, time, pl, camera.position, talk?.n);
  for (const [x, z, strength] of beats) sound.hoof(x, z, strength);
  for (const person of people.all)
    if (person.lit) {
      person.lit = false;
      sound.ignite(person.x, person.z);
    }
  // The player's figure
  const turnRate =
    Math.atan2(Math.sin(pl.ry - turned), Math.cos(pl.ry - turned)) / Math.max(dt, 0.001);
  turned = pl.ry;
  playerRig.bank +=
    (clamp(turnRate * pl.v * 0.012, -0.14, 0.14) * !pl.riding - playerRig.bank) *
    Math.min(1, dt * 6);
  playerRig.look = 0;
  playerRig.pose(pl.riding ? 'drive' : 'idle', pl.riding ? 0 : pl.v, time, dt);
  if (pl.riding) people.seat(pl.riding, playerRig.o);
  else {
    playerRig.o.position.set(pl.x, pl.y, pl.z);
    playerRig.o.rotation.y = pl.ry;
    playerRig.plant(dt, pl.v);
  }
  playerRig.blow(dt, pl.ry);
  playerRig.live(dt, talk ? scratch.set(talk.n.x, talk.n.y + 1.6 * talk.n.rig.s, talk.n.z) : null);
  if (moved && Math.floor(playerRig.w * 2) !== foot) {
    foot = Math.floor(playerRig.w * 2);
    const footSide = foot % 2 ? 0.09 : -0.09;
    sound.step(pl.v > 3.4);
    town.track(pl.x + Math.cos(pl.ry) * footSide, pl.z - Math.sin(pl.ry) * footSide, pl.ry, 'foot');
  } // each step lands with the foot
  // camera: swings in behind you while you move, unless you are steering it yourself
  const moving = pl.riding ? Math.abs(pl.v) > 0.5 : inputStrength > 0.1 && !talk;
  if (moving && view.idle > 1.1 && pointers.size === 0) {
    const yawError = Math.atan2(Math.sin(pl.ry - view.yaw), Math.cos(pl.ry - view.yaw)),
      walkingTowardsCamera = !pl.riding && Math.abs(yawError) > 2.3;
    if (!walkingTowardsCamera) view.yaw += yawError * Math.min(1, dt * (pl.riding ? 2.2 : 1.15));
    view.pitch += ((pl.riding ? 0.24 : 0.16) - view.pitch) * Math.min(1, dt * 0.8);
  }
  if (talk && view.idle > 1) {
    const bearing = Math.atan2(talk.n.x - pl.x, talk.n.z - pl.z),
      yawError = Math.atan2(Math.sin(bearing + 0.7 - view.yaw), Math.cos(bearing + 0.7 - view.yaw));
    view.yaw += yawError * Math.min(1, dt * 2.4);
    pl.ry += Math.atan2(Math.sin(bearing - pl.ry), Math.cos(bearing - pl.ry)) * Math.min(1, dt * 6);
  }
  const targetDistance = talk && view.zoom ? Math.min(view.zoom, 3.4) : view.zoom;
  view.d += (targetDistance - view.d) * Math.min(1, dt * 6);
  const firstPerson = view.d < 0.9;
  playerRig.o.visible = !firstPerson;
  // Where the camera wants to sit
  const cosPitch = Math.cos(view.pitch),
    dx = -Math.sin(view.yaw) * cosPitch,
    dy = Math.sin(view.pitch),
    dz = -Math.cos(view.yaw) * cosPitch;
  const trail = (view.at ??= { x: pl.x, z: pl.z }),
    follow =
      Math.hypot(trail.x - pl.x, trail.z - pl.z) > 3 || view.d < 0.9
        ? 1
        : 1 - Math.exp(-dt * (pl.riding ? 14 : 6.5));
  trail.x += (pl.x - trail.x) * follow;
  trail.z += (pl.z - trail.z) * follow; // the camera trails you a little, like an operator walking behind
  let focusX = trail.x,
    focusY = pl.riding ? 2.15 : pl.y + 1.66,
    focusZ = pl.z;
  if (pl.riding) {
    focusX += Math.sin(pl.ry) * 0.86;
    focusZ += Math.cos(pl.ry) * 0.86;
  } else if (!firstPerson) {
    const shoulder = 0.28 * smooth(1, 3, view.d);
    focusX -= Math.cos(view.yaw) * shoulder;
    focusZ += Math.sin(view.yaw) * shoulder;
  }
  if (firstPerson && !pl.riding && !calm)
    focusY += Math.abs(Math.sin(playerRig.w * 6.283)) * 0.025 * Math.min(1, pl.v);
  // Pull the camera in short of walls, coaches and the ground
  const nearCoaches = firstPerson
      ? []
      : [...people.parked, ...people.coaches].filter(
          (c) => c !== pl.riding && Math.hypot(c.x - focusX, c.z - focusZ) < 16,
        ),
    inCoach = (x, y, z) =>
      nearCoaches.some((coach) =>
        COACH.some(
          ([ahead, circleRadius, height]) =>
            y < height &&
            Math.hypot(
              coach.x + Math.sin(coach.ry) * ahead - x,
              coach.z + Math.cos(coach.ry) * ahead - z,
            ) <
              circleRadius + 0.15,
        ),
      );
  let distance = firstPerson ? 0 : view.d;
  if (distance)
    for (let reach = 0.4; reach <= view.d; reach += 0.2) {
      const x = focusX + dx * reach,
        z = focusZ + dz * reach,
        y = focusY + dy * reach;
      if (
        y < 0.3 ||
        inCoach(x, y, z) ||
        (y < 11 &&
          town.boxes.some(
            ([minX, minZ, maxX, maxZ]) =>
              x > minX - 0.25 &&
              x < maxX + 0.25 &&
              z > minZ - 0.25 &&
              z < maxZ + 0.25 &&
              ((maxX - minX > 4 && maxZ - minZ > 4) || y < 3),
          ))
      ) {
        distance = Math.max(0.5, reach - 0.25);
        break;
      }
    }
  distance = view.cut = Math.min(distance, (view.cut ?? distance) + dt * 5); // in at once, out gently, so a passing coach does not jolt the view
  camera.position.set(focusX + dx * distance, focusY + dy * distance, focusZ + dz * distance);
  if (firstPerson) camera.position.add(scratch.set(-dx * 0.1, 0, -dz * 0.1));
  camera.lookAt(camera.position.x - dx, camera.position.y - dy, camera.position.z - dz);
  if (!firstPerson && distance < 1.1) playerRig.o.visible = false;
  if (!calm && !firstPerson) {
    const seconds = time,
      sway = 0.0028 + 0.0016 * Math.min(1, Math.abs(pl.v) / 4),
      yawRate =
        Math.atan2(
          Math.sin(view.yaw - (view.yaw0 ?? view.yaw)),
          Math.cos(view.yaw - (view.yaw0 ?? view.yaw)),
        ) / Math.max(dt, 0.004);
    view.yaw0 = view.yaw;
    view.roll =
      (view.roll || 0) +
      (clamp(yawRate * 0.012, -0.022, 0.022) - (view.roll || 0)) * Math.min(1, dt * 3);
    camera.rotateX(sway * (Math.sin(seconds * 0.9) + 0.6 * Math.sin(seconds * 2.3 + 1)));
    camera.rotateY(sway * (Math.sin(seconds * 0.7 + 2) + 0.6 * Math.sin(seconds * 1.9)));
    camera.rotateZ(view.roll + sway * 0.5 * Math.sin(seconds * 0.6));
  } // held by hand, leaning into turns
  // talking: the camera eases round to the other person's face, picks the side with room, and lets the street fall out of focus
  view.talk = clamp((view.talk || 0) + (talk ? dt : -dt) * (calm ? 9 : 1.1), 0, 1);
  if (talk) {
    const { n: person } = talk;
    person.rig.bones[2].getWorldPosition(headAt);
    headAt.y += 0.055 * person.rig.s;
    view.head ??= headAt.clone();
    view.head.lerp(headAt, Math.min(1, dt * 7));
    const bearing = Math.atan2(pl.x - person.x, pl.z - person.z),
      radius = 1.02;
    const free = (offset) => {
      const x = headAt.x + Math.sin(bearing + offset) * radius,
        z = headAt.z + Math.cos(bearing + offset) * radius;
      return !town.boxes.some(
        ([minX, minZ, maxX, maxZ]) =>
          x > minX - 0.2 && x < maxX + 0.2 && z > minZ - 0.2 && z < maxZ + 0.2,
      );
    };
    view.side ??= [0.42, -0.42, 0.85, -0.85, 0].find(free) ?? 0;
    view.off =
      view.off === undefined
        ? bearing + view.side
        : view.off +
          Math.atan2(
            Math.sin(bearing + view.side - view.off),
            Math.cos(bearing + view.side - view.off),
          ) *
            Math.min(1, dt * 4);
    eyeAt.set(
      view.head.x + Math.sin(view.off) * radius,
      view.head.y + 0.03,
      view.head.z + Math.cos(view.off) * radius,
    );
  }
  if (view.talk && view.head) {
    const ease = smooth(0, 1, view.talk),
      halfHeight = Math.tan((camera.fov * Math.PI) / 360) * 1.02,
      dialogue = $('talk'),
      [aimX, aimY] = strip.matches
        ? [(1 - dialogue.offsetLeft / innerWidth) * 0.8 * halfHeight * camera.aspect, 0.02]
        : [0, Math.min(0.66, 1 - dialogue.offsetTop / innerHeight) * halfHeight];
    view.aim ??= [aimX, aimY];
    view.aim[0] += (aimX - view.aim[0]) * Math.min(1, dt * 5);
    view.aim[1] += (aimY - view.aim[1]) * Math.min(1, dt * 5);
    camera.position.lerp(eyeAt, ease);
    headAt.copy(view.head);
    headAt.x += Math.cos(view.off) * view.aim[0];
    headAt.z -= Math.sin(view.off) * view.aim[0];
    headAt.y -= view.aim[1];
    aimMatrix.lookAt(eyeAt, headAt, UP); // the face goes in the middle of whatever the dialogue box leaves free
    camera.quaternion.slerp(turnTo.setFromRotationMatrix(aimMatrix), ease);
    if (
      Math.hypot(camera.position.x - pl.x, camera.position.z - pl.z) < 0.8 ||
      (strip.matches && ease > 0.3)
    )
      playerRig.o.visible = false;
  } else view.head = view.side = view.off = view.aim = undefined;
  view.rush =
    (view.rush || 0) +
    ((calm || firstPerson ? 0 : smooth(pl.riding ? 3 : 2.4, pl.riding ? 9 : 4.6, Math.abs(pl.v))) -
      (view.rush || 0)) *
      Math.min(1, dt * 2);
  // Field of view, wider when moving fast and narrower when talking
  const fov = mix(wide() + 6 * view.rush, Math.max(32, wide() * 0.62), smooth(0, 1, view.talk));
  if (Math.abs(fov - camera.fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  if (film) shoot(dt);
  {
    // Marley's face appears on the knocker when you are close and looking
    const ghost = marley,
      distance = Math.hypot(pl.x - ghost.S.door.x, pl.z - ghost.S.door.z),
      facingDoor =
        (camera.position.x - ghost.S.door.x) * dx + (camera.position.z - ghost.S.door.z) * dz > 0;
    ghost.seen = clamp(ghost.seen + (distance < 4.2 && facingDoor ? dt * 0.45 : -dt * 0.8), 0, 1);
    ghost.face.material.opacity =
      smooth(0.35, 1, ghost.seen) * (0.72 + 0.12 * Math.sin(time * 1.7));
    if (ghost.seen === 1 && !ghost.told) {
      ghost.told = true;
      say('For a moment, the knocker had a face.', 5);
      sound.bell(ghost.S.door.x, ghost.S.door.z, 98, 0.25);
    }
  }
  // what the windows mirror
  {
    if ((lampT -= dt) < 0) {
      // Every 0.4 s, find the nearest lamps and share out the cloth simulation
      lampT = 0.4;
      nearLamps = town.lamps
        .map((lamp) => [lamp, Math.hypot(lamp.x - pl.x, lamp.z - pl.z)])
        .sort((a, b) => a[1] - b[1])
        .slice(0, 6);
      share(
        [
          playerRig,
          ...people.all
            .filter(
              (person) =>
                person.rig &&
                person.near < 13 &&
                person.o.visible &&
                person.rig.out &&
                !person.quiet,
            )
            .sort((a, b) => a.near - b.near)
            .map((person) => person.rig),
        ],
        low ? 2 : 7,
      );
    }
    nearLamps.forEach(([lamp, distance], i) =>
      mirror.lamps.array[i].set(lamp.x, 3.3, lamp.z, lamp.on * smooth(45, 25, distance)),
    );
    // The player and the nearest people, as the windows reflect them
    const nearPeople = people.all
      .filter(
        (person) =>
          person.near < 14 && !person.quiet && person.mode !== 'ride' && person.mode !== 'driver',
      )
      .sort((a, b) => a.near - b.near)
      .slice(0, 5);
    for (let i = 0; i < 6; i++) {
      const person = i ? nearPeople[i - 1] : null,
        spec = (i ? person?.rig : playerRig)?.D.s;
      if (i ? !person : pl.riding) {
        mirror.folk.array[i].w = 0;
        continue;
      }
      const walker = person || pl;
      mirror.folk.array[i].set(
        walker.x,
        walker.y,
        walker.z,
        (person ? person.rig.s : playerRig.s) * (spec.f ? -1 : 1),
      );
      mirror.coats.array[i].set(
        ...rgb([spec.shawl, spec.coat].find((colour) => typeof colour === 'string') || '#4a3a34'),
      );
    }
  }
  // light of the dying day
  // The two nearest carriages
  [...people.parked, ...people.coaches]
    .map((coach) => [coach, Math.hypot(coach.x - pl.x, coach.z - pl.z)])
    .sort((a, b) => a[1] - b[1])
    .slice(0, 2)
    .forEach(([coach, distance], i) => {
      const fade = smooth(48, 30, distance);
      U.rigs.array[i].set(coach.x, coach.z, Math.sin(coach.ry) * fade, Math.cos(coach.ry) * fade);
    });
  town.moonlight(moon, hemi, film ? camera.position : pl, look?.ambient ?? 1);
  town.update(
    dt,
    camera.position,
    renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360)),
  );
}

/* ---------- Heads-up display ---------- */
const prompt = $('act');
let street = '',
  bellT = 25,
  bellN = 0,
  saveT = 0;
/** Updates the prompts, dialogue, street name, bubbles and sound. */
function hud(dt) {
  let best = null,
    bestDistance = 2.7;
  // Find who or what can be used
  if (!talk && !pl.riding && !film) {
    for (const person of people.all)
      if (person.near < bestDistance && ROLES[person.role] && person.mode !== 'skate') {
        const facing = Math.cos(Math.atan2(person.x - pl.x, person.z - pl.z) - pl.ry),
          score = person.near + (1 - facing) * 0.6;
        if (score < bestDistance && (facing > 0.1 || person.near < 0.9)) {
          bestDistance = score;
          best = person;
        }
      }
    for (const coach of people.parked)
      for (const ahead of [0, 1.2, 2.8])
        if (
          Math.hypot(
            coach.x + Math.sin(coach.ry) * ahead - pl.x,
            coach.z + Math.cos(coach.ry) * ahead - pl.z,
          ) < 2.5 &&
          !best
        )
          best = { coach: coach };
  }
  if (best?.role && best !== target && sound.on) sound.load(best.role).catch(() => {});
  target = best;
  // Action prompt and listen button
  const label = talk
    ? ''
    : pl.riding
      ? 'Climb down'
      : best?.coach
        ? 'Climb up and drive'
        : best
          ? `Speak to ${ROLES[best.role].name.replace(/^(A|An|The) /, (article) => article.toLowerCase())}`
          : '';
  if (prompt.dataset.l !== label) {
    prompt.dataset.l = label;
    prompt.querySelector('span').textContent = label;
    prompt.classList.toggle('on', !!label && playing);
  }
  {
    const on = playing && !talk && !pl.riding && (!!film || canListen()),
      caption = film ? 'Stop listening' : 'Listen to the carollers';
    $('listen').classList.toggle('on', on);
    if ($('listen').lastChild.textContent !== caption) $('listen').lastChild.textContent = caption;
  }
  if (talk) {
    // Dialogue typing, street name and notes
    if (typing < full.length) {
      typing += dt * 46;
      $('line').textContent = full.slice(0, typing);
    }
    if (talk.n.near > 5) endTalk();
  }
  const place = placeName(pl.x, pl.z);
  if (place !== street) {
    street = place;
    $('street').textContent = place;
  }
  if (noteT > 0 && (noteT -= dt) <= 0) $('note').classList.remove('on');
  // Keep speech bubbles over their speakers
  for (const bubble of bubbles) {
    if (!bubble.n) continue;
    bubble.t -= dt;
    const person = bubble.n;
    scratch
      .set(
        person.x,
        person.y + (person.state === 'beg' ? 1.25 : 1.98 * person.rig.s + 0.08),
        person.z,
      )
      .project(camera);
    const distance = Math.hypot(person.x - camera.position.x, person.z - camera.position.z),
      visible = scratch.z < 1 && distance < 22 && Math.abs(scratch.x) < 1.1;
    if (bubble.t < 0) {
      bubble.n = null;
      bubble.e.classList.remove('on');
      continue;
    }
    bubble.e.classList.toggle('on', visible && !talk);
    const halfWidth = Math.min(130, innerWidth * 0.36),
      x = clamp((scratch.x * 0.5 + 0.5) * innerWidth, halfWidth + 6, innerWidth - halfWidth - 6),
      y = clamp((-scratch.y * 0.5 + 0.5) * innerHeight, 90, innerHeight - 60);
    bubble.e.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(${clamp(1.15 - distance * 0.018, 0.8, 1)})`;
  }
  // Sound
  if (sound.on) {
    camera.getWorldDirection(scratch);
    sound.listen(
      film ? { x: people.choirAt.x, y: 1.6, z: people.choirAt.z + 3.2 } : camera.position,
      film ? FRONT : scratch,
    );
    const crowd = clamp(
      people.all.reduce((count, person) => count + (person.near < 25), 0) / 16,
      0,
      1,
    );
    sound.ambient(time, crowd, pl.riding ? pl.v : 0);
    sound.chorus(people.choirAt.x, people.choirAt.z, pl, !!film);
    people.sung = sound.sung();
    if (!film) sound.tune('organ', people.organAt.x, people.organAt.z, pl);
    for (const person of people.all)
      if (person.state === 'beg' && person.near < 14 && Math.random() < dt * 0.55)
        sound.rattle(person.x, person.z);
    bellT -= dt;
    const church = town.places.church;
    if (bellT < 0) {
      sound.bell(church.x, church.z, [196, 220, 174.6, 147][bellN % 4]);
      bellT = ++bellN % 8 ? 1.9 : 95;
    }
    const brazier = town.places.brazier;
    if (Math.hypot(brazier.x - pl.x, brazier.z - pl.z) < 12 && Math.random() < dt * 9)
      sound.burst(1800 + Math.random() * 3000, 4, 0.03, 0.35, brazier.x, brazier.z);
  }
}
const FRONT = new THREE.Vector3(0, 0, -1);
// last: time of the previous frame. sampledSeconds and frames measure the frame rate.
let last = 0,
  sampledSeconds = 0,
  frames = 0;
/** Draws one frame. */
function loop(now) {
  requestAnimationFrame(loop);
  const elapsed = (now - last) / 1000 || 0.016,
    dt = Math.min(elapsed, 0.05);
  last = now;
  if (document.hidden) return;
  if (!playing && !calm) {
    view.yaw += dt * 0.05;
    view.idle = 0;
  }
  step(dt);
  if (playing) {
    chatter(dt);
  }
  hud(dt);
  look.blur(film ? SHOTS[film.i].soft || 0 : smooth(0, 1, view.talk || 0));
  look.update(film ? camera.position : pl);
  look.render();
  frames++;
  if (elapsed < 0.2) sampledSeconds += elapsed;
  if (frames === 90) {
    const fps = 90 / sampledSeconds;
    const all = levels(),
      levelIndex = all.indexOf(look.level);
    if (fps < 34) {
      if (dpr > 1.1 || !auto || !levelIndex) {
        if (dpr > 0.75) {
          dpr = Math.max(0.75, dpr * 0.82);
          resize();
        }
      } else change(all[levelIndex - 1]);
    }
    frames = sampledSeconds = 0;
  } // drop sharpness first, then a graphics level
}
window.claude?.hot?.snapshot?.(() => ({ x: pl.x, z: pl.z, pennies: pl.pennies, playing, quest }));
window.game = {
  pl,
  view,
  step,
  get town() {
    return town;
  },
  get people() {
    return people;
  },
  get me() {
    return playerRig;
  },
  sound,
  renderer,
  scene,
  camera,
  keys,
  act,
  hud,
  get talk() {
    return talk;
  },
  get film() {
    return film;
  },
  quest,
  listen,
  endTalk,
  set time(seconds) {
    time = seconds;
  },
  get dpr() {
    return dpr;
  },
  get look() {
    return look;
  },
  frame() {
    look.render();
  },
};
const start = (saved) =>
  boot(saved).catch((error) => {
    console.error(error);
    $('stage').textContent = 'The town could not be built on this device';
  });
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
