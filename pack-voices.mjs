// Packs the recorded takes into one file per character at an even loudness, and writes js/voices.js.
// Takes come from ../voice-lab/record.py, one <line id>.wav per line of js/lines.js. Run: node pack-voices.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import { allLines } from './js/lines.js';
const run = promisify(execFile),
  dir = new URL('voices/', import.meta.url).pathname,
  takes = new URL('../voice-lab/takes/', import.meta.url).pathname,
  tmp = fs.mkdtempSync(`${os.tmpdir()}/voices-`),
  RATE = 22050,
  lines = allLines(),
  index = {},
  packs = {};
assert.equal(new Set(lines.map((l) => l.id)).size, lines.length, 'line ids must be unique');
const samples = (b) => {
  for (let i = 12; i < b.length;) {
    const n = b.readUInt32LE(i + 4);
    if (b.toString('latin1', i, i + 4) === 'data')
      return new Int16Array(b.buffer.slice(b.byteOffset + i + 8, b.byteOffset + i + 8 + n));
    i += 8 + n + (n % 2);
  }
  throw Error('no data chunk');
};
const mulaw = (v) => {
  const s = v < 0 ? 0x80 : 0,
    m = Math.min(32635, Math.abs(v)) + 132,
    e = 24 - Math.clz32(m);
  return ~(s | (e << 4) | ((m >> (e + 3)) & 15)) & 255;
};
/** Loudness of the spoken parts only, so pauses do not count. */
const loud = (a) => {
  const w = (RATE * 0.03) | 0,
    q = [];
  for (let i = 0; i + w <= a.length; i += w) {
    let e = 0;
    for (let k = i; k < i + w; k++) e += a[k] * a[k];
    q.push(e / w);
  }
  const top = Math.max(...q),
    on = q.filter((e) => e > top * 0.01);
  return Math.sqrt(on.reduce((s, e) => s + e, 0) / on.length);
};
const queue = [...lines],
  sound = {};
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let l; (l = queue.shift());) {
      await run('afconvert', [
        '-f',
        'WAVE',
        '-d',
        `LEI16@${RATE}`,
        `${takes}${l.id}.wav`,
        `${tmp}/${l.id}.wav`,
      ]);
      sound[l.id] = samples(fs.readFileSync(`${tmp}/${l.id}.wav`));
    }
  }),
);
const LEVEL = 4600,
  gap = Buffer.alloc(RATE * 0.15, 0xff),
  levels = []; // mu-law silence
for (const l of lines) {
  const a = sound[l.id];
  assert(a.length > RATE * 0.4, `${l.id} is empty`);
  let peak = 0;
  for (const v of a) peak = Math.max(peak, Math.abs(v));
  const g = Math.min(LEVEL / loud(a), 32000 / peak),
    d = Buffer.from(Uint8Array.from(a, (v) => mulaw(Math.round(v * g))));
  levels.push([Math.round(loud(a) * g), l.id]);
  const p = (packs[l.role] ??= { parts: [], n: 0 });
  index[l.id] = [l.role, +(p.n / RATE).toFixed(3), +(d.length / RATE).toFixed(3)];
  p.parts.push(d, gap);
  p.n += d.length + gap.length;
}
fs.mkdirSync(dir, { recursive: true });
let total = 0;
for (const [role, { parts, n }] of Object.entries(packs)) {
  const h = Buffer.alloc(46);
  h.write('RIFF', 0);
  h.writeUInt32LE(38 + n, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(18, 16);
  h.writeUInt16LE(7, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE, 28);
  h.writeUInt16LE(1, 32);
  h.writeUInt16LE(8, 34);
  h.write('data', 38);
  h.writeUInt32LE(n, 42);
  fs.writeFileSync(`${dir}${role}.wav`, Buffer.concat([h, ...parts]));
  total += n;
}
fs.writeFileSync(
  new URL('js/voices.js', import.meta.url),
  `// Written by pack-voices.mjs: line id to [file, start, length] in seconds.\nexport const VOICES = {\n${Object.entries(
    index,
  )
    .map(([k, v]) => `  '${k}': ${JSON.stringify(v)},`)
    .join('\n')}\n};\n`,
);
fs.rmSync(tmp, { recursive: true });
levels.sort((a, b) => a[0] - b[0]);
console.log(
  lines.length,
  'lines in',
  Object.keys(packs).length,
  'files,',
  (total / 1e6).toFixed(1),
  'MB. Quietest',
  levels.slice(0, 4).join(' '),
  'loudest',
  levels.at(-1).join(),
);
