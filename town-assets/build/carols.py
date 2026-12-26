"""Trims the two carol recordings, evens their loudness and writes small WAV files for the game (public pages cannot carry m4a).
Input is raw 48 kHz mono float32, decoded by a browser from town-assets/carols/. Run: uv run --with numpy python -P carols.py <folder with joy.f32 and shch.f32>
Joy: 7.35 to 97.3 s leaves out the spoken title and credits. Shchedryk: 12.45 to 54.1 s leaves out the greeting, the pitch pipe and the applause."""
import struct, sys, os
import numpy as np
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../christmas-eve-1843/carols'); os.makedirs(OUT, exist_ok=True); R, r = 48000, 24000
def mulaw(x):
    v = np.clip(np.round(x * 32767), -32635, 32635).astype(int); s = np.where(v < 0, 0x80, 0); m = np.abs(v) + 132; e = np.floor(np.log2(m)).astype(int) - 7; return (~(s | e << 4 | m >> e + 3 & 15) & 255).astype(np.uint8)
for src, name, a, b, low in (('joy', 'joy', 7.35, 97.3, 70), ('shch', 'shchedryk', 12.45, 54.1, 140)):
    x = np.fromfile(f'{sys.argv[1]}/{src}.f32', np.float32)[int(a * R):int(b * R)].astype(float); n = len(x) // 2 * 2; x = x[:n]
    F = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / R); F *= 1 / np.sqrt(1 + (low / np.maximum(f, 1e-3)) ** 6) * np.clip((11800 - f) / 800, 0, 1); x = np.fft.irfft(F[:n // 4 + 1], n // 2) / 2
    w = r // 20; e = np.sqrt([(x[i:i + w] ** 2).mean() for i in range(0, len(x) - w, w)]); loud = np.sqrt((e[e > e.max() * .08] ** 2).mean()); g = .13 / loud
    k = np.clip(np.arange(len(x)) / (r * .04), 0, 1) * np.clip((len(x) - np.arange(len(x))) / (r * .9), 0, 1); y = x * g * k; hot = np.abs(y) > .7; y = np.where(hot, np.sign(y) * (.7 + .28 * np.tanh((np.abs(y) - .7) / .28)), y)
    d = mulaw(y).tobytes(); d += b'\xff' * (len(d) % 2); open(f'{OUT}/{name}.wav', 'wb').write(struct.pack('<4sI4s4sIHHIIHHH4sI', b'RIFF', 38 + len(d), b'WAVE', b'fmt ', 18, 7, 1, r, r, 1, 8, 0, b'data', len(d)) + d)
    print(name, round(len(y) / r, 1), 's', round(len(d) / 1e6, 2), 'MB, gain', round(g, 2), 'peak', round(np.abs(y).max(), 2), 'softened', f'{hot.mean():.4%}')
