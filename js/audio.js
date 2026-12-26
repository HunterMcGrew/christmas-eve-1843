// All sound. Voices and the carollers are recordings; the barrel organ, bells, hooves, wind and footsteps are synthesised here.
// The organ's tunes were all sung in London by 1843. Each is [note, beats]; '.' marks a new breath.
import { VOICES } from './voices.js';
import { U } from './geo.js';
/** Reads a tune string into [MIDI note or null for a rest, beats] pairs. */
const parse = (s) =>
  s
    .trim()
    .split(/\s+/)
    .map((token) => {
      const [, letter, sharp, octave, beats] = token.match(/^([A-Gr])(#?)(\d?)(?:\/([\d.]+))?$/);
      return [
        letter === 'r'
          ? null
          : { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter] +
            (sharp ? 1 : 0) +
            12 * (+octave + 1),
        +(beats || 1),
      ];
    });
/** What the carollers sing. town-assets/build/carols.py trimmed and levelled the recordings; the credits are under Help. Shchedryk is younger than 1843, and Hunter asked for it. */
const SONGS = [
  { file: 'shchedryk', name: 'Shchedryk (Carol of the Bells)' },
  { file: 'joy', name: 'Joy to the World' },
];
const CAROLS = [
  {
    bpm: 132,
    key: 7,
    t: parse(
      'E4 E4 B4 B4 A4 G4 F#4 E4 D4 E4 F#4 G4 A4 B4/3 E4 E4 B4 B4 A4 G4 F#4 E4 D4 E4 F#4 G4 A4 B4/3 B4 C5 A4 B4 C5 D5 E5 B4 A4 G4 E4 F#4 G4 A4/2 G4 A4 B4/2 C5 B4 B4 A4 G4 F#4 E4/2 G4/.5 F#4/.5 E4 A4/2 G4 A4 B4 C5 D5 E5 B4 A4 G4 F#4 E4/3 r/3',
    ),
  }, // God Rest You Merry, Gentlemen
  {
    bpm: 104,
    key: 2,
    t: parse(
      'F#4/.5 E4/.5 D4/1.5 E4/.5 F#4/.5 G4/.5 A4/2 B4/.5 C#5/.5 D5 C#5 B4 A4/2 B4/.5 C#5/.5 D5 C#5 B4 A4 B4 C#5 D5 A4 G4 F#4/2 F#4/.5 E4/.5 D4/1.5 E4/.5 F#4/.5 G4/.5 A4/2 D5/.5 C#5/.5 B4/2 B4 A4/3 D5 C#5 B4 A4 B4 C#5 D5 A4 G4 F#4/3 r/3',
    ),
  }, // The First Nowell
  {
    bpm: 104,
    key: 7,
    t: parse(
      'G4 G4/2 D4 G4 A4/2 D4/2 B4 A4 B4 C5 B4/2 A4 G4 G4/2 F#4 E4 F#4 G4 A4 B4 F#4/2 E4/1.5 D4/.5 D4/3 r D5/2 C5 B4 C5/2 B4/2 A4 B4 G4 A4 F#4/1.5 E4/.5 D4 G4 G4 F#4 G4 A4 G4/2 D4 B4 B4 A4 B4 C5 B4/2 A4 B4 C5 B4 A4 G4 F#4/2 G4 C5 B4/2 A4/1.5 G4/.5 G4/3 r/3',
    ),
  }, // Adeste Fideles
];
/** MIDI note number to frequency in Hz. */
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12),
  SCALE = [0, 2, 4, 5, 7, 9, 11];
/** The note a number of major-scale steps below midi, in the given key. */
const below = (midi, key, steps) => {
  let counted = 0;
  while (counted < steps) {
    midi--;
    if (SCALE.includes((((midi - key) % 12) + 12) % 12)) counted++;
  }
  return midi;
};

export class Sound {
  clips = new Map();
  on = false;
  muted = false;
  /** Creates the audio context and the looping wind, wheel and crowd noise. Does nothing after the first call. */
  start() {
    if (this.on) return;
    this.on = true;
    const context = (this.c = new (window.AudioContext || window.webkitAudioContext)());
    context.resume?.();
    this.out = context.createGain();
    this.out.gain.value = this.muted ? 0 : 0.9;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    this.out.connect(limiter).connect(context.destination);
    // Two seconds of white noise
    const noise = (this.noise = context.createBuffer(
        1,
        context.sampleRate * 2,
        context.sampleRate,
      )),
      samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    // Echo made from decaying noise
    const impulse = context.createBuffer(2, context.sampleRate * 1.6, context.sampleRate);
    for (let k = 0; k < 2; k++) {
      const channel = impulse.getChannelData(k);
      for (let i = 0; i < channel.length; i++)
        channel[i] = (Math.random() * 2 - 1) * (1 - i / channel.length) ** 4 * 0.5;
    }
    this.echo = context.createConvolver();
    this.echo.buffer = impulse;
    const wet = context.createGain();
    wet.gain.value = 0.3;
    this.echo.connect(wet).connect(this.out);
    // Looped noise through a filter, returned as [filter, gain]
    const loop = (type, frequency, quality, volume) => {
      const source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = quality;
      const gainNode = context.createGain();
      gainNode.gain.value = volume;
      source.connect(filter).connect(gainNode).connect(this.out);
      source.start(0, Math.random());
      return [filter, gainNode];
    };
    // murmur entries are [filter, gain, frequency, loudness, phase]; spot holds a panner per key
    this.wind = loop('bandpass', 420, 0.7, 0.035);
    this.wheels = loop('lowpass', 260, 0.8, 0);
    this.murmur = [
      [310, 0.9],
      [520, 0.6],
      [760, 0.35],
    ].map(([frequency, level]) => [...loop('bandpass', frequency, 5, 0), level, Math.random() * 9]);
    this.spot = {};
    this.next = 0;
  }
  /** Returns the panner called key, moved to (x, z). ref and roll set how it fades with distance. */
  place(key, x, z, ref = 5, roll = 1.1) {
    if (!this.spot[key]) {
      const panner = this.c.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = ref;
      panner.rolloffFactor = roll;
      panner.connect(this.out);
      panner.connect(this.echo);
      this.spot[key] = panner;
    }
    const panner = this.spot[key];
    if (panner.positionX) {
      panner.positionX.value = x;
      panner.positionY.value = 1.6;
      panner.positionZ.value = z;
    } else panner.setPosition(x, 1.6, z);
    return panner;
  }
  /** Moves the listener to the camera position, facing along forward. */
  listen(cam, forward) {
    const listener = this.c.listener;
    if (listener.positionX) {
      listener.positionX.value = cam.x;
      listener.positionY.value = cam.y;
      listener.positionZ.value = cam.z;
      listener.forwardX.value = forward.x;
      listener.forwardY.value = forward.y;
      listener.forwardZ.value = forward.z;
    } else {
      listener.setPosition(cam.x, cam.y, cam.z);
      listener.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }
  /** Silences or restores all sound. */
  mute(muted) {
    this.muted = muted;
    if (this.on) this.out.gain.setTargetAtTime(muted ? 0 : 0.9, this.c.currentTime, 0.05);
  }
  /** Fetches and decodes a recording once, returning a promise of the audio buffer. */
  load(role, dir = 'voices') {
    let clip = this.clips.get(role);
    if (!clip) {
      clip = fetch(`${dir}/${role}.wav`)
        .then((response) => {
          if (!response.ok) throw Error(response.status);
          return response.arrayBuffer();
        })
        .then((bytes) => this.c.decodeAudioData(bytes));
      clip.then(
        (buffer) => console.info('voice loaded', role, buffer.duration),
        (error) => {
          console.warn('voice failed', role, error);
          this.clips.delete(role);
        },
      );
      this.clips.set(role, clip);
    }
    return clip;
  }
  /** Plays a recorded line. Resolves with its length in seconds, or 0 if it could not load. */
  async say(id, pitch, x, z, { gain = 1.5, key = 'v' + id, main = false } = {}) {
    if (!this.on) return 0;
    try {
      const [role, offset, duration] = VOICES[id],
        buffer = await this.load(role);
      if (main) this.hush();
      const source = this.c.createBufferSource(),
        volume = this.c.createGain();
      source.buffer = buffer;
      source.playbackRate.value = pitch;
      volume.gain.value = gain;
      source.connect(volume).connect(this.place(key, x, z, 4, 1.5));
      if (main) {
        this.ear ??= Object.assign(this.c.createAnalyser(), { fftSize: 512 });
        volume.connect(this.ear);
      }
      source.start(0, offset, duration);
      if (main) this.talk = [source, volume];
      source.onended = () => {
        if (!main && this.spot[key]) {
          this.spot[key].disconnect();
          delete this.spot[key];
        }
      };
      return duration / pitch;
    } catch {
      return 0;
    } // the words are on screen either way
  }
  /** How open the mouth of whoever you are talking to should be, 0 to 1. */
  mouth() {
    if (!this.ear || !this.talk) return 0;
    const samples = (this.heard ??= new Float32Array(512));
    this.ear.getFloatTimeDomainData(samples);
    let sumSquares = 0;
    for (const sample of samples) sumSquares += sample * sample;
    return Math.min(1, Math.sqrt(sumSquares / 512) * 5.5);
  }
  hush() {
    if (this.talk) {
      try {
        this.talk[1].gain.setTargetAtTime(0, this.c.currentTime, 0.04);
        this.talk[0].stop(this.c.currentTime + 0.2);
      } catch {}
      this.talk = null;
    }
  }
  /** Plays a short burst of filtered noise, placed at (x, z) if given. */
  burst(frequency, quality, duration, gain, x, z, type = 'bandpass') {
    if (!this.on) return;
    const context = this.c,
      now = context.currentTime,
      source = context.createBufferSource(),
      filter = context.createBiquadFilter(),
      envelope = context.createGain();
    source.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = quality;
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0004, now + duration);
    source
      .connect(filter)
      .connect(envelope)
      .connect(
        x === undefined
          ? this.out
          : this.place('fx' + (this.fx = ((this.fx || 0) + 1) % 10), x, z, 4, 1.4),
      );
    source.start(now, Math.random() * 1.5, duration + 0.05);
  }
  /** Plays a short fading note, placed at (x, z) if given. at is a delay in seconds. */
  tone(frequency, duration, gain, x, z, type = 'sine', delay = 0) {
    if (!this.on) return;
    const context = this.c,
      start = context.currentTime + delay,
      oscillator = context.createOscillator(),
      envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0004, start + duration);
    oscillator
      .connect(envelope)
      .connect(
        x === undefined
          ? this.out
          : this.place('fx' + (this.fx = ((this.fx || 0) + 1) % 10), x, z, 5, 1.3),
      );
    oscillator.start(start);
    oscillator.stop(start + duration + 0.05);
  }
  /** A footstep. */
  step(run) {
    this.burst(1000 + Math.random() * 500, 0.7, 0.1, run ? 0.045 : 0.028);
    this.burst(300, 0.8, 0.08, run ? 0.055 : 0.032);
  }
  /** A horse's hoof on the road, k sets how loud. */
  hoof(x, z, strength) {
    this.tone(620 + Math.random() * 260, 0.05, 0.22 * strength, x, z, 'triangle');
    this.burst(1300 + Math.random() * 500, 3, 0.05, 0.5 * strength, x, z);
    if (Math.random() < 0.5)
      for (const frequency of [4100, 5300])
        this.tone(frequency + Math.random() * 300, 0.16, 0.012 * strength, x, z);
  }
  /** Coins shaken in a cup. */
  rattle(x, z) {
    for (let k = 0; k < 4; k++)
      this.tone(
        2600 + Math.random() * 1900,
        0.07,
        0.06,
        x,
        z,
        'triangle',
        k * 0.075 + Math.random() * 0.02,
      );
  }
  /** The chink of a coin. */
  coin() {
    [2093, 2637, 3136].forEach((frequency, index) =>
      this.tone(frequency, 0.35, 0.07, undefined, undefined, 'triangle', index * 0.06),
    );
  }
  /** A lamp catching light. */
  ignite(x, z) {
    this.burst(700, 0.6, 0.35, 0.5, x, z);
    this.tone(180, 0.2, 0.15, x, z);
  }
  /** Strikes a bell at pitch f. */
  bell(x, z, frequency = 196, gain = 0.5) {
    // Partials as [frequency ratio, loudness, seconds of ring]
    [
      [0.5, 0.5, 7],
      [1, 1, 5],
      [1.19, 0.6, 4],
      [1.5, 0.4, 3],
      [2, 0.5, 2.6],
      [2.52, 0.25, 1.6],
      [3.01, 0.2, 1.2],
    ].forEach(([ratio, level, ring]) => {
      const context = this.c,
        now = context.currentTime,
        oscillator = context.createOscillator(),
        envelope = context.createGain();
      oscillator.frequency.value = frequency * ratio;
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(level * gain, now + 0.008);
      envelope.gain.exponentialRampToValueAtTime(0.0004, now + ring);
      oscillator.connect(envelope).connect(this.place('bell', x, z, 22, 0.8));
      oscillator.start(now);
      oscillator.stop(now + ring + 0.1);
    });
  }
  /** The carollers sing their songs in turn while you are within earshot, and louder when you have stopped to listen. */
  chorus(x, z, pl, close) {
    const context = this.c,
      choir = (this.choir ??= { k: 0, at: 0, src: null }),
      output = this.place('choir', x, z, 8, 1.5);
    if (!this.chest) {
      this.chest = Object.assign(context.createAnalyser(), { fftSize: 512 });
      this.level = context.createGain();
      this.level.gain.value = 0.5;
      this.chest.connect(this.level).connect(output);
    }
    this.level.gain.setTargetAtTime(close ? 1.15 : 0.5, context.currentTime, 0.5);
    if (choir.src || context.currentTime < choir.at || Math.hypot(x - pl.x, z - pl.z) > 85) return;
    const mine = (choir.src = {});
    this.load(SONGS[choir.k].file, 'carols').then(
      (buffer) => {
        if (choir.src !== mine) return;
        const source = context.createBufferSource(),
          fade = context.createGain();
        source.buffer = buffer;
        source.connect(fade).connect(this.chest);
        source.onended = () => {
          if (choir.src !== mine) return;
          choir.src = null;
          choir.k = (choir.k + 1) % SONGS.length;
          choir.at = context.currentTime + 3;
        };
        source.start();
        mine.stop = () => {
          fade.gain.setTargetAtTime(0, context.currentTime, 0.12);
          source.stop(context.currentTime + 0.7);
        };
      },
      () => {
        if (choir.src === mine) {
          choir.src = null;
          choir.at = context.currentTime + 10;
        }
      },
    );
  }
  /** Starts the song again from its first note, for someone who has stopped to listen. */
  encore() {
    const choir = this.choir;
    if (choir) {
      choir.src?.stop?.();
      choir.src = null;
      choir.at = this.c.currentTime + 0.8;
    }
  }
  /** How open the carollers' mouths should be, 0 to 1. */
  sung() {
    if (!this.chest) return 0;
    const samples = (this.heard ??= new Float32Array(512));
    this.chest.getFloatTimeDomainData(samples);
    let sumSquares = 0;
    for (const sample of samples) sumSquares += sample * sample;
    return Math.min(1, Math.sqrt(sumSquares / 512) * 5.5);
  }
  get song() {
    return SONGS[this.choir?.k ?? 0].name;
  }
  /** Grinds a tune a few notes ahead of the clock. */
  tune(who, x, z, pl) {
    const organ = ((this.tunes ??= {})[who] ??= { k: 2, i: 0, at: this.c.currentTime + 0.6 }),
      audible = Math.hypot(x - pl.x, z - pl.z) < 85,
      output = this.place(who, x, z, 6, 1.5),
      context = this.c;
    if (organ.at < context.currentTime) organ.at = context.currentTime + 0.1;
    while (organ.at < context.currentTime + 0.5) {
      const carol = CAROLS[organ.k],
        [midi, beats] = carol.t[organ.i],
        duration = (beats * 60) / carol.bpm;
      if (midi !== null && audible) this.grind(midi, carol.key, organ.at, duration, output);
      organ.at += duration;
      if (++organ.i >= carol.t.length) {
        organ.i = 0;
        organ.k = (organ.k + 1) % CAROLS.length;
        organ.at += 2.5;
      }
    }
  }
  /** Plays one organ note with its octaves and a harmony two scale steps down. */
  grind(midi, key, start, duration, output) {
    const context = this.c,
      wobble = Math.sin(start * 5) * 6;
    for (const [note, level, wave] of [
      [midi + 12, 0.05, 'square'],
      [midi + 24, 0.03, 'triangle'],
      [below(midi, key, 2) + 12, 0.028, 'square'],
      [midi, 0.05, 'triangle'],
    ]) {
      const oscillator = context.createOscillator(),
        envelope = context.createGain();
      oscillator.type = wave;
      oscillator.frequency.value = hz(note);
      oscillator.detune.value = wobble + (note % 3) * 3;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(level, start + 0.02);
      envelope.gain.setValueAtTime(level, start + duration * 0.82);
      envelope.gain.linearRampToValueAtTime(0, start + duration * 0.95);
      oscillator.connect(envelope).connect(output);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.02);
    }
  }
  /** Wind, crowd and wheels. crowd is 0..1, speed in m/s. */
  ambient(t, crowd, speed) {
    const [windFilter, windGain] = this.wind,
      blow = Math.min(1, U.gust.value.length() / 8);
    windFilter.frequency.value =
      330 + blow * 260 + Math.sin(t * 0.21) * 160 + Math.sin(t * 0.57) * 60;
    windGain.gain.value = (0.018 + blow * 0.09) * (1 + 0.25 * Math.sin(t * 0.33));
    for (const [, gainNode, loudness, phase] of this.murmur)
      gainNode.gain.value =
        crowd *
        loudness *
        0.05 *
        (0.55 + 0.45 * Math.sin(t * (2.1 + loudness) + phase) * Math.sin(t * 1.3 + phase * 2));
    this.wheels[1].gain.value +=
      (Math.min(0.22, Math.abs(speed) * 0.035) - this.wheels[1].gain.value) * 0.1;
  }
}
