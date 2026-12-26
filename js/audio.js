// All sound. Voices and the carollers are recordings; the barrel organ, bells, hooves, wind and footsteps are synthesised here.
// The organ's tunes were all sung in London by 1843. Each is [note, beats]; '.' marks a new breath.
import { VOICES } from './voices.js';
import { U } from './geo.js';
const parse = s => s.trim().split(/\s+/).map(q => { const [, n, a, o, d] = q.match(/^([A-Gr])(#?)(\d?)(?:\/([\d.]+))?$/); return [n === 'r' ? null : { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[n] + (a ? 1 : 0) + 12 * (+o + 1), +(d || 1)]; });
/** What the carollers sing. town-assets/build/carols.py trimmed and levelled the recordings; the credits are under Help. Shchedryk is younger than 1843, and Hunter asked for it. */
const SONGS = [{ file: 'shchedryk', name: 'Shchedryk (Carol of the Bells)' }, { file: 'joy', name: 'Joy to the World' }];
const CAROLS = [
  { bpm: 132, key: 7, t: parse('E4 E4 B4 B4 A4 G4 F#4 E4 D4 E4 F#4 G4 A4 B4/3 E4 E4 B4 B4 A4 G4 F#4 E4 D4 E4 F#4 G4 A4 B4/3 B4 C5 A4 B4 C5 D5 E5 B4 A4 G4 E4 F#4 G4 A4/2 G4 A4 B4/2 C5 B4 B4 A4 G4 F#4 E4/2 G4/.5 F#4/.5 E4 A4/2 G4 A4 B4 C5 D5 E5 B4 A4 G4 F#4 E4/3 r/3') }, // God Rest You Merry, Gentlemen
  { bpm: 104, key: 2, t: parse('F#4/.5 E4/.5 D4/1.5 E4/.5 F#4/.5 G4/.5 A4/2 B4/.5 C#5/.5 D5 C#5 B4 A4/2 B4/.5 C#5/.5 D5 C#5 B4 A4 B4 C#5 D5 A4 G4 F#4/2 F#4/.5 E4/.5 D4/1.5 E4/.5 F#4/.5 G4/.5 A4/2 D5/.5 C#5/.5 B4/2 B4 A4/3 D5 C#5 B4 A4 B4 C#5 D5 A4 G4 F#4/3 r/3') }, // The First Nowell
  { bpm: 104, key: 7, t: parse('G4 G4/2 D4 G4 A4/2 D4/2 B4 A4 B4 C5 B4/2 A4 G4 G4/2 F#4 E4 F#4 G4 A4 B4 F#4/2 E4/1.5 D4/.5 D4/3 r D5/2 C5 B4 C5/2 B4/2 A4 B4 G4 A4 F#4/1.5 E4/.5 D4 G4 G4 F#4 G4 A4 G4/2 D4 B4 B4 A4 B4 C5 B4/2 A4 B4 C5 B4 A4 G4 F#4/2 G4 C5 B4/2 A4/1.5 G4/.5 G4/3 r/3') }, // Adeste Fideles
];
const hz = m => 440 * 2 ** ((m - 69) / 12), SCALE = [0, 2, 4, 5, 7, 9, 11];
const below = (m, key, n) => { let k = 0; while (k < n) { m--; if (SCALE.includes(((m - key) % 12 + 12) % 12)) k++; } return m; };

export class Sound {
  clips = new Map(); on = false; muted = false;
  start() {
    if (this.on) return; this.on = true; const c = this.c = new (window.AudioContext || window.webkitAudioContext)(); c.resume?.();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : .9; const lim = c.createDynamicsCompressor(); lim.threshold.value = -12; this.out.connect(lim).connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 4 * .5; } this.echo = c.createConvolver(); this.echo.buffer = ir; const wet = c.createGain(); wet.gain.value = .3; this.echo.connect(wet).connect(this.out);
    const loop = (type, f, Q, g) => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; const v = c.createGain(); v.gain.value = g; s.connect(b).connect(v).connect(this.out); s.start(0, Math.random()); return [b, v]; };
    this.wind = loop('bandpass', 420, .7, .035); this.wheels = loop('lowpass', 260, .8, 0); this.murmur = [[310, .9], [520, .6], [760, .35]].map(([f, g]) => [...loop('bandpass', f, 5, 0), g, Math.random() * 9]);
    this.spot = {}; this.next = 0;
  }
  place(key, x, z, ref = 5, roll = 1.1) { if (!this.spot[key]) { const p = this.c.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.connect(this.out); p.connect(this.echo); this.spot[key] = p; } const p = this.spot[key]; if (p.positionX) { p.positionX.value = x; p.positionY.value = 1.6; p.positionZ.value = z; } else p.setPosition(x, 1.6, z); return p; }
  listen(cam, d) { const l = this.c.listener; if (l.positionX) { l.positionX.value = cam.x; l.positionY.value = cam.y; l.positionZ.value = cam.z; l.forwardX.value = d.x; l.forwardY.value = d.y; l.forwardZ.value = d.z; } else { l.setPosition(cam.x, cam.y, cam.z); l.setOrientation(d.x, d.y, d.z, 0, 1, 0); } }
  mute(m) { this.muted = m; if (this.on) this.out.gain.setTargetAtTime(m ? 0 : .9, this.c.currentTime, .05); }
  load(role, dir = 'voices') { let b = this.clips.get(role); if (!b) { b = fetch(`${dir}/${role}.wav`).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(a => this.c.decodeAudioData(a)); b.then(q => console.info('voice loaded', role, q.duration), e => { console.warn('voice failed', role, e); this.clips.delete(role); }); this.clips.set(role, b); } return b; }
  /** Plays a recorded line. Resolves with its length in seconds, or 0 if it could not load. */
  async say(id, pitch, x, z, { gain = 1.5, key = 'v' + id, main = false } = {}) {
    if (!this.on) return 0;
    try {
      const [role, at, len] = VOICES[id], b = await this.load(role);
      if (main) this.hush(); const s = this.c.createBufferSource(), g = this.c.createGain(); s.buffer = b; s.playbackRate.value = pitch; g.gain.value = gain; s.connect(g).connect(this.place(key, x, z, 4, 1.5)); if (main) { this.ear ??= Object.assign(this.c.createAnalyser(), { fftSize: 512 }); g.connect(this.ear); } s.start(0, at, len); if (main) this.talk = [s, g]; s.onended = () => { if (!main && this.spot[key]) { this.spot[key].disconnect(); delete this.spot[key]; } }; return len / pitch;
    } catch { return 0; } // the words are on screen either way
  }
  /** How open the mouth of whoever you are talking to should be, 0 to 1. */
  mouth() { if (!this.ear || !this.talk) return 0; const b = this.heard ??= new Float32Array(512); this.ear.getFloatTimeDomainData(b); let q = 0; for (const v of b) q += v * v; return Math.min(1, Math.sqrt(q / 512) * 5.5); }
  hush() { if (this.talk) { try { this.talk[1].gain.setTargetAtTime(0, this.c.currentTime, .04); this.talk[0].stop(this.c.currentTime + .2); } catch { } this.talk = null; } }
  burst(f, q, len, gain, x, z, type = 'bandpass') { if (!this.on) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0004, t + len); s.connect(b).connect(g).connect(x === undefined ? this.out : this.place('fx' + (this.fx = ((this.fx || 0) + 1) % 10), x, z, 4, 1.4)); s.start(t, Math.random() * 1.5, len + .05); }
  tone(f, len, gain, x, z, type = 'sine', at = 0) { if (!this.on) return; const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .004); g.gain.exponentialRampToValueAtTime(.0004, t + len); o.connect(g).connect(x === undefined ? this.out : this.place('fx' + (this.fx = ((this.fx || 0) + 1) % 10), x, z, 5, 1.3)); o.start(t); o.stop(t + len + .05); }
  step(run) { this.burst(1000 + Math.random() * 500, .7, .1, run ? .045 : .028); this.burst(300, .8, .08, run ? .055 : .032); }
  hoof(x, z, k) { this.tone(620 + Math.random() * 260, .05, .22 * k, x, z, 'triangle'); this.burst(1300 + Math.random() * 500, 3, .05, .5 * k, x, z); if (Math.random() < .5) for (const f of [4100, 5300]) this.tone(f + Math.random() * 300, .16, .012 * k, x, z); }
  rattle(x, z) { for (let k = 0; k < 4; k++) this.tone(2600 + Math.random() * 1900, .07, .06, x, z, 'triangle', k * .075 + Math.random() * .02); }
  coin() { [2093, 2637, 3136].forEach((f, k) => this.tone(f, .35, .07, undefined, undefined, 'triangle', k * .06)); }
  ignite(x, z) { this.burst(700, .6, .35, .5, x, z); this.tone(180, .2, .15, x, z); }
  bell(x, z, f = 196, gain = .5) { [[.5, .5, 7], [1, 1, 5], [1.19, .6, 4], [1.5, .4, 3], [2, .5, 2.6], [2.52, .25, 1.6], [3.01, .2, 1.2]].forEach(([m, g, l]) => { const c = this.c, t = c.currentTime, o = c.createOscillator(), v = c.createGain(); o.frequency.value = f * m; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g * gain, t + .008); v.gain.exponentialRampToValueAtTime(.0004, t + l); o.connect(v).connect(this.place('bell', x, z, 22, .8)); o.start(t); o.stop(t + l + .1); }); }
  /** The carollers sing their songs in turn while you are within earshot, and louder when you have stopped to listen. */
  chorus(x, z, pl, close) {
    const c = this.c, Q = this.choir ??= { k: 0, at: 0, src: null }, out = this.place('choir', x, z, 8, 1.5); if (!this.chest) { this.chest = Object.assign(c.createAnalyser(), { fftSize: 512 }); this.level = c.createGain(); this.level.gain.value = .5; this.chest.connect(this.level).connect(out); }
    this.level.gain.setTargetAtTime(close ? 1.15 : .5, c.currentTime, .5); if (Q.src || c.currentTime < Q.at || Math.hypot(x - pl.x, z - pl.z) > 85) return;
    const mine = Q.src = {}; this.load(SONGS[Q.k].file, 'carols').then(b => { if (Q.src !== mine) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.connect(g).connect(this.chest); s.onended = () => { if (Q.src !== mine) return; Q.src = null; Q.k = (Q.k + 1) % SONGS.length; Q.at = c.currentTime + 3; }; s.start(); mine.stop = () => { g.gain.setTargetAtTime(0, c.currentTime, .12); s.stop(c.currentTime + .7); }; }, () => { if (Q.src === mine) { Q.src = null; Q.at = c.currentTime + 10; } });
  }
  /** Starts the song again from its first note, for someone who has stopped to listen. */
  encore() { const Q = this.choir; if (Q) { Q.src?.stop?.(); Q.src = null; Q.at = this.c.currentTime + .8; } }
  /** How open the carollers' mouths should be, 0 to 1. */
  sung() { if (!this.chest) return 0; const b = this.heard ??= new Float32Array(512); this.chest.getFloatTimeDomainData(b); let q = 0; for (const v of b) q += v * v; return Math.min(1, Math.sqrt(q / 512) * 5.5); }
  get song() { return SONGS[this.choir?.k ?? 0].name; }
  /** Grinds a tune a few notes ahead of the clock. */
  tune(who, x, z, pl) {
    const T = (this.tunes ??= {})[who] ??= { k: 2, i: 0, at: this.c.currentTime + .6 }, near = Math.hypot(x - pl.x, z - pl.z) < 85, out = this.place(who, x, z, 6, 1.5), c = this.c; if (T.at < c.currentTime) T.at = c.currentTime + .1;
    while (T.at < c.currentTime + .5) {
      const S = CAROLS[T.k], [m, b] = S.t[T.i], d = b * 60 / S.bpm; if (m !== null && near) this.grind(m, S.key, T.at, d, out); T.at += d; if (++T.i >= S.t.length) { T.i = 0; T.k = (T.k + 1) % CAROLS.length; T.at += 2.5; }
    }
  }
  grind(m, key, t, d, out) { const c = this.c, w = Math.sin(t * 5) * 6; for (const [n, g, ty] of [[m + 12, .05, 'square'], [m + 24, .03, 'triangle'], [below(m, key, 2) + 12, .028, 'square'], [m, .05, 'triangle']]) { const o = c.createOscillator(), v = c.createGain(); o.type = ty; o.frequency.value = hz(n); o.detune.value = w + (n % 3) * 3; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + .02); v.gain.setValueAtTime(g, t + d * .82); v.gain.linearRampToValueAtTime(0, t + d * .95); o.connect(v).connect(out); o.start(t); o.stop(t + d + .02); } }
  /** Wind, crowd and wheels. crowd is 0..1, speed in m/s. */
  ambient(t, crowd, speed) { const [f, g] = this.wind, blow = Math.min(1, U.gust.value.length() / 8); f.frequency.value = 330 + blow * 260 + Math.sin(t * .21) * 160 + Math.sin(t * .57) * 60; g.gain.value = (.018 + blow * .09) * (1 + .25 * Math.sin(t * .33)); for (const [, v, k, o] of this.murmur) v.gain.value = crowd * k * .05 * (.55 + .45 * Math.sin(t * (2.1 + k) + o) * Math.sin(t * 1.3 + o * 2)); this.wheels[1].gain.value += (Math.min(.22, Math.abs(speed) * .035) - this.wheels[1].gain.value) * .1; }
}
