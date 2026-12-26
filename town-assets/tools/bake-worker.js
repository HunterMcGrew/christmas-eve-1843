const V = 1320,
  C = 0.25,
  Y0 = -1,
  VY = 168,
  SPAN = 330;
onmessage = ({ data: { occ, hm, valid, n, h, cell, M, k0, k1 } }) => {
  // rows k0..k1 of z
  const at = (x, y, z) => {
    const i = (y * V + z) * V + x;
    return (occ[i >> 3] >> (i & 7)) & 1;
  };
  const R = 12,
    D = [];
  for (let i = 0; i < 34; i++) {
    const y = 1 - (i + 0.5) / 17,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    D.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  const off = D.map((d) =>
    Array.from({ length: R }, (_, s) => [
      Math.round(d[0] * (s + 1)),
      Math.round(d[1] * (s + 1)),
      Math.round(d[2] * (s + 1)),
    ]),
  );
  const A = new Float32Array(n * (k1 - k0) * h),
    B = new Float32Array(n * (k1 - k0) * h),
    q = cell / C;
  for (let y = 0; y < h; y++)
    for (let z = k0; z < k1; z++)
      for (let x = 0; x < n; x++) {
        const id = (y * (k1 - k0) + z - k0) * n + x;
        if (!valid[(y * n + z) * n + x]) {
          A[id] = -1;
          continue;
        }
        const vx = (x * q + q / 2) | 0,
          vz = (z * q + q / 2) | 0,
          vy = (((y + 0.5) * cell - Y0) / C) | 0;
        let o = 0;
        for (const L of off)
          for (let s = 0; s < R; s++) {
            const p = L[s],
              X = vx + p[0],
              Z = vz + p[2],
              Y = vy + p[1];
            if (X < 0 || Z < 0 || X >= V || Z >= V || Y >= VY) break;
            if (Y < 0 || at(X, Y, Z)) {
              o += 1 - s / R;
              break;
            }
          }
        A[id] = 1 - o / off.length;
        let m = 0;
        for (let j = 0; j < 4; j++) {
          let px = vx + ((j & 1 ? 0.75 : -0.25) * q) / 2 + 0.5,
            py = vy + (j % 3 ? 0.6 : 0.1),
            pz = vz + ((j & 2 ? 0.75 : -0.25) * q) / 2 + 0.5,
            hit = 0;
          for (let s = 0; s < 16 && !hit; s++) {
            px += M[0];
            py += M[1];
            pz += M[2];
            const X = px | 0,
              Y = py | 0,
              Z = pz | 0;
            if (X < 0 || Z < 0 || X >= V || Z >= V || Y >= VY) break;
            hit = at(X, Y, Z);
          }
          while (!hit && py < VY) {
            px += M[0] * 2;
            py += M[1] * 2;
            pz += M[2] * 2;
            const X = px | 0,
              Z = pz | 0;
            if (X < 0 || Z < 0 || X >= V || Z >= V) break;
            hit = hm[Z * V + X] > py;
          }
          m += hit ? 0 : 0.25;
        }
        B[id] = m;
      }
  postMessage({ A, B, k0, k1 }, [A.buffer, B.buffer]);
};
