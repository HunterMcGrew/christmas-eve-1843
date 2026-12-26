window.go = (x, z, yaw, zoom = 4, pitch = 0.1) => {
  const g = game;
  g.pl.x = x;
  g.pl.z = z;
  g.pl.ry = yaw;
  g.view.yaw = yaw;
  g.view.pitch = pitch;
  g.view.zoom = zoom;
  g.view.d = zoom;
  g.view.idle = -99;
};
window.see = (role, d = 2, k = 0, side = 0, pitch = 0.06) => {
  const n = game.people.all.filter((n) => n.role === role)[k];
  n.o.visible = true;
  const a = n.ry + side;
  go(n.x + Math.sin(a) * d, n.z + Math.cos(a) * d, a + Math.PI, 0, pitch);
  return [n.x, n.z, n.state];
};
// Plays the town fast with random input and reports anything that breaks. Run in the page: soak(300)
window.soak = async (secs, ride) => {
  const g = game,
    T = g.town,
    P = g.people,
    bad = {},
    note = (k, v) => {
      (bad[k] ??= []).push(v);
    };
  const inBox = (x, z, m) =>
    T.boxes.some(([a, b, c, d]) => x > a + m && x < c - m && z > b + m && z < d - m);
  const lit0 = T.lamps.filter((l) => l.to).length,
    dt = 0.05;
  let far = 0,
    sx = g.pl.x,
    sz = g.pl.z,
    stuckC = 0,
    t0 = performance.now();
  if (ride) {
    const c = P.parked[ride - 1];
    go(c.x + Math.cos(c.ry) * 2, c.z - Math.sin(c.ry) * 2, c.ry);
    g.step(0.02);
    g.hud(0.02);
    g.act();
    if (!g.pl.riding) note('board', ride);
  }
  for (let i = 0; i < secs / dt; i++) {
    if (i % 30 === 0) {
      for (const k of 'udlr') g.keys[k] = 0;
      g.keys.u = Math.random() < 0.9;
      if (!g.keys.u) g.keys.d = 1;
      const q = Math.random();
      if (q < 0.3) g.keys.l = 1;
      else if (q < 0.6) g.keys.r = 1;
      g.keys.run = Math.random() < 0.5;
    }
    g.step(dt);
    far = Math.max(far, Math.hypot(g.pl.x - sx, g.pl.z - sz));
    if (![g.pl.x, g.pl.z, g.camera.position.y].every(Number.isFinite)) return 'NaN at ' + i;
    if (inBox(g.pl.x, g.pl.z, 0.05))
      note(
        'player in wall',
        [g.pl.x, g.pl.z].map((v) => +v.toFixed(1)),
      );
    if (i % 20 === 0) {
      for (const n of P.all)
        if (
          n.role !== 'stall' &&
          n.role !== 'keeper' &&
          n.mode !== 'ride' &&
          n.mode !== 'driver' &&
          n.near < 90 &&
          inBox(n.x, n.z, 0.3)
        )
          note(n.role + '/' + n.mode + ' in wall', [+n.x.toFixed(1), +n.z.toFixed(1)]);
      for (const c of P.coaches) {
        if (inBox(c.x, c.z, -0.5)) note('coach in wall', [+c.x.toFixed(1), +c.z.toFixed(1)]);
        if (c.stuck > 14) stuckC++;
      }
    }
    if (i % 400 === 0) await new Promise((r) => setTimeout(r));
  }
  for (const k in g.keys) g.keys[k] = 0;
  const out = {};
  for (const k in bad) out[k] = [bad[k].length, ...bad[k].slice(0, 3)];
  return {
    ms: Math.round(performance.now() - t0),
    range: Math.round(far),
    lamps: lit0 + '>' + T.lamps.filter((l) => l.to).length,
    stuckC,
    jobs: P.all.filter((n) => n.mode === 'lamps').length,
    riding: !!g.pl.riding,
    ...out,
  };
};
window.ready = async () => {
  const b = document.getElementById('begin');
  while (b.disabled) await new Promise((r) => setTimeout(r, 150));
  b.click();
  document.getElementById('note').style.display = 'none';
};
window.stats = async () => {
  const g = game,
    seen = new Set();
  let bytes = 0;
  const it = (a) => {
    if (a && !seen.has(a)) {
      seen.add(a);
      const T = { Float32BufferAttribute: 4 };
      bytes +=
        a.count *
        a.itemSize *
        (a.array
          ? a.array.BYTES_PER_ELEMENT
          : a.normalized
            ? 1
            : a.isFloat16BufferAttribute
              ? 2
              : 4);
    }
  };
  g.scene.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) {
      seen.add(o.geometry);
      Object.values(o.geometry.attributes).forEach(it);
      it(o.geometry.index);
    }
  });
  const i = g.renderer.info;
  i.autoReset = false;
  i.reset();
  g.frame();
  const r = {
    MB: Math.round(bytes / 1e6),
    tris: i.render.triangles,
    calls: i.render.calls,
    dpr: g.dpr,
  };
  i.autoReset = true;
  const gl = g.renderer.getContext(),
    px = new Uint8Array(4),
    t = performance.now();
  for (let k = 0; k < 20; k++) {
    g.frame();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }
  r.ms = +((performance.now() - t) / 20).toFixed(1);
  return r;
};
window.level = async (ms = 1500) => {
  const s = game.sound,
    a = s.c.createAnalyser();
  a.fftSize = 2048;
  s.out.connect(a);
  const b = new Float32Array(2048);
  let pk = 0,
    q = 0,
    n = 0;
  const t = performance.now();
  while (performance.now() - t < ms) {
    a.getFloatTimeDomainData(b);
    for (const v of b) {
      pk = Math.max(pk, Math.abs(v));
      q += v * v;
      n++;
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  s.out.disconnect(a);
  return { peak: +pk.toFixed(3), rms: +Math.sqrt(q / n).toFixed(4) };
};
window.shot = async (x, z, yaw, zoom = 5.2, pitch = 0.12) => {
  go(x, z, yaw, zoom, pitch);
  await new Promise((r) => setTimeout(r, 2200));
  let n = 0,
    t = performance.now();
  await new Promise((r) => {
    const f = () => {
      if (++n < 60) requestAnimationFrame(f);
      else r();
    };
    requestAnimationFrame(f);
  });
  return {
    fps: Math.round(60000 / (performance.now() - t)),
    dpr: +game.dpr.toFixed(2),
    level: game.look?.level,
  };
};
window.shop = async (k = 3, side = 7, off = -0.12, zoom = 4.2) => {
  const S = game.town.shops,
    q = game.town.places.square,
    s = S.map((s) => ({ s, d: Math.hypot(s.x - q.x, s.z - q.z) })).sort((a, b) => a.d - b.d)[k].s,
    nx = Math.sin(s.ry),
    nz = Math.cos(s.ry),
    tx = Math.cos(s.ry),
    tz = -Math.sin(s.ry);
  return {
    type: s.type,
    ...(await shot(
      s.fx + nx * 3 + tx * side,
      s.fz + nz * 3 + tz * side,
      Math.atan2(-tx, -tz) + off,
      zoom,
      0.1,
    )),
  };
};
window.across = async (k, dist = 9, zoom = 3, pitch = 0.03) => {
  const S = game.town.shops,
    q = game.town.places.square,
    s = S.map((s) => ({ s, d: Math.hypot(s.x - q.x, s.z - q.z) })).sort((a, b) => a.d - b.d)[k].s,
    nx = Math.sin(s.ry),
    nz = Math.cos(s.ry);
  return {
    type: s.type,
    ...(await shot(s.fx + nx * dist, s.fz + nz * dist, Math.atan2(-nx, -nz) + 0.35, zoom, pitch)),
  };
};
window.lamp = async (k, dx = 2.4, dz = 2.4, zoom = 4.5) => {
  const q = game.town.places.square,
    l = game.town.lamps
      .filter((l) => l.on >= 1)
      .sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[k],
    sx = Math.sign(q.x - l.x) || 1,
    sz = Math.sign(q.z - l.z) || 1,
    x = l.x + sx * dx,
    z = l.z + sz * dz;
  return shot(x, z, Math.atan2(l.x - x, l.z - z) + 0.5, zoom, 0.18);
};
// Stands someone against the sky-lit square to look at them: look(role, distance, which, turn, height)
window.view1 = async (role, d = 2, k = 0, side = 0.3, up = 0) => {
  const n = game.people.all.filter((n) => n.role === role)[k];
  const a = n.ry + side;
  go(n.x + Math.sin(a) * d, n.z + Math.cos(a) * d, a + Math.PI, 0, up);
  await new Promise((r) => setTimeout(r, 1600));
  return [n.rig.level, n.rig.D.face, n.state];
};
window.meet = async (role, k = 0) => {
  for (let i = 0; i < 4 && game.talk; i++) game.act();
  await new Promise((r) => setTimeout(r, 1200));
  const n = game.people.all.filter((n) => n.role === role)[k];
  go(n.x + Math.sin(n.ry) * 1.4, n.z + Math.cos(n.ry) * 1.4, n.ry + Math.PI, 5, 0.12);
  await new Promise((r) => setTimeout(r, 700));
  game.act();
  await new Promise((r) => setTimeout(r, 2600));
  return [game.talk?.n.role, n.rig.level];
};
// Freezes the first person wearing a garment and looks at them from a side
window.wearer = async (what, side = 0.7, d = 2.6, walk = 0) => {
  const c = game.people.all
    .filter((n) => n.rig.D.wear.includes(what) && n.mode === 'walk')
    .sort((a, b) => a.near - b.near)[0];
  if (!walk) {
    c.pause = 99;
    c.face = c.ry;
  }
  await new Promise((r) => setTimeout(r, 300));
  const a = c.ry + side;
  go(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d, a + Math.PI, 0, 0.15);
  await new Promise((r) => setTimeout(r, 1500));
  return [c.role, c.rig.level];
};
// Stands on the pavement in front of the k-th nearest shop: side along the front, dist from the glass, look turns the head
window.pass = async (k, side, dist = 2.6, look = 0, pitch = 0.02) => {
  const S = game.town.shops,
    q = game.town.places.square,
    s = S.map((s) => ({ s, d: Math.hypot(s.x - q.x, s.z - q.z) })).sort((a, b) => a.d - b.d)[k].s,
    nx = Math.sin(s.ry),
    nz = Math.cos(s.ry),
    tx = Math.cos(s.ry),
    tz = -Math.sin(s.ry),
    x = s.fx + nx * dist + tx * side,
    z = s.fz + nz * dist + tz * side;
  go(x, z, Math.atan2(-nx, -nz) + look, 0, pitch);
  await new Promise((r) => setTimeout(r, 1300));
  return s.type;
};
// Film strip of one figure moving at a fixed speed, seen from a fixed angle: await strip(rig, speed, side, state)
window.strip = async (rig, speed, side = 1.57, state = 'idle', n = 8) => {
  const g = game,
    cv = g.renderer.domElement,
    pose = rig.pose;
  document.getElementById('strip')?.remove();
  const o = document.createElement('canvas');
  o.id = 'strip';
  o.width = 1600;
  o.height = 900;
  o.style.cssText = 'position:fixed;inset:0;width:100%;z-index:99;background:#000';
  const x = o.getContext('2d');
  const q = g.town.places.square;
  go(q.x - 8, q.z + 14, 1.57, 3, 0.05);
  g.pl.ry = 1.57 + side;
  rig.pose = () => {};
  let t = 0;
  const go1 = (k) => {
    for (let i = 0; i < k; i++) {
      t += 1 / 60;
      pose.call(rig, state, speed, t, 1 / 60);
    }
  };
  go1(60);
  for (let f = 0; f < n; f++) {
    go1(6);
    g.view.yaw = 1.57;
    g.pl.ry = 1.57 + side;
    g.step(1e-4);
    await new Promise((r) =>
      requestAnimationFrame(() => {
        g.frame();
        const w = cv.width,
          h = cv.height,
          s = Math.min(w, h) * 0.62;
        x.drawImage(
          cv,
          (w - s * 0.62) / 2 - w * 0.02,
          (h - s) / 2 + h * 0.06,
          s * 0.62,
          s,
          (f % 8) * 200,
          Math.floor(f / 8) * 320,
          200,
          320,
        );
        r();
      }),
    );
  }
  rig.pose = pose;
  document.body.append(o);
  return 'ok';
};
// How much fine detail survives movement: await smear() gives sharpness standing still, walking, running and turning
window.smear = async () => {
  const g = game,
    cv = g.renderer.domElement,
    c = document.createElement('canvas');
  c.width = 900;
  c.height = 600;
  const x = c.getContext('2d', { willReadFrequently: true }),
    raf = () => new Promise((r) => requestAnimationFrame(r)),
    wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const one = async () => {
    await raf();
    x.drawImage(cv, (cv.width - 900) / 2, (cv.height - 600) / 2 - 60, 900, 600, 0, 0, 900, 600);
    const d = x.getImageData(0, 0, 900, 600).data,
      L = (i, j) => d[(j * 900 + i) * 4 + 1];
    let s = 0,
      n = 0;
    for (let j = 2; j < 598; j += 2)
      for (let i = 2; i < 898; i += 2) {
        s += Math.abs(4 * L(i, j) - L(i - 1, j) - L(i + 1, j) - L(i, j - 1) - L(i, j + 1));
        n++;
      }
    return s / n;
  };
  const avg = async (k) => {
      let s = 0;
      for (let i = 0; i < k; i++) {
        s += await one();
        await raf();
      }
      return +(s / k).toFixed(2);
    },
    q = g.town.places.square,
    out = {};
  const put = () => go(q.x - 14, q.z + 21, 1.57, 4, 0.1);
  for (const [k, run, turn] of [
    ['walk', 0, 0],
    ['run', 1, 0],
    ['turn', 0, 1],
  ]) {
    put();
    await wait(900);
    if (turn) {
      const t = setInterval(() => {
        g.view.yaw += 0.012;
        g.view.idle = 0;
      }, 16);
      await wait(500);
      out[k] = await avg(6);
      clearInterval(t);
    } else {
      g.keys.u = 1;
      g.keys.run = run;
      await wait(900);
      out[k] = await avg(6);
      g.keys.u = 0;
      g.keys.run = 0;
    }
    await wait(900);
    out[k + 'Still'] = await avg(4);
  }
  let n = 0;
  const t = performance.now();
  while (performance.now() - t < 1500) {
    await raf();
    n++;
  }
  out.fps = Math.round(n / 1.5);
  out.dpr = g.dpr;
  return out;
};

window.hitch = async (x, z, yaw, secs = 16) => {
  const g = game,
    cur = {},
    undo = [];
  const wrap = (o, k, n) => {
    const f = o[k];
    undo.push(() => {
      o[k] = f;
    });
    o[k] = function (...a) {
      const t = performance.now();
      const r = f.apply(this, a);
      cur[n] = (cur[n] || 0) + performance.now() - t;
      return r;
    };
  };
  wrap(g.look, 'render', 'render');
  if (g.look.gi) wrap(g.look.gi.volume, 'update', 'voxel');
  if (g.renderer._nodes) wrap(g.renderer._nodes, 'getForRender', 'nodes');
  wrap(g.me.constructor.prototype, 'build', 'build');
  wrap(g.me.constructor.prototype, 'nets', 'nets');
  go(x, z, yaw, 5, 0.05);
  await new Promise((r) => setTimeout(r, 2000));
  g.keys.u = 1;
  g.keys.run = 1;
  let last = performance.now();
  const t0 = last,
    ev = [],
    ts = [];
  await new Promise((r) => {
    const f = () => {
      const n = performance.now(),
        d = n - last;
      last = n;
      ts.push(d);
      if (d > 20)
        ev.push(
          [
            Math.round(d),
            ...Object.entries(cur)
              .filter((e) => e[1] > 3)
              .map((e) => e[0] + ':' + Math.round(e[1])),
            Math.round(g.pl.x),
            Math.round(g.pl.z),
          ].join(' '),
        );
      for (const k in cur) cur[k] = 0;
      n - t0 < secs * 1000 ? requestAnimationFrame(f) : r();
    };
    requestAnimationFrame(f);
  });
  g.keys.u = 0;
  g.keys.run = 0;
  undo.forEach((f) => f());
  ts.sort((a, b) => a - b);
  return {
    level: g.look.level,
    fps: Math.round((1000 * ts.length) / ts.reduce((a, b) => a + b)),
    med: ts[ts.length >> 1],
    p99: ts[(ts.length * 0.99) | 0],
    ev,
    marks: window.marks?.slice(-3),
  };
};

window.slip = async (v, secs = 2.5) => {
  const g = game,
    T = await import('three'),
    p = new T.Vector3(),
    m = g.me,
    out = [[], []];
  let z = 0,
    t = 0;
  const O = m.o.position.clone(),
    R = m.o.rotation.y;
  const st = g.step;
  m.o.rotation.y = 0;
  const last = [null, null];
  for (let i = 0; i < secs * 60; i++) {
    t += 1 / 60;
    z += v / 60;
    m.pose('idle', v, t, 1 / 60);
    m.o.position.set(O.x, O.y, O.z + z);
    m.plant(1 / 60, v);
    m.o.updateMatrixWorld(true);
    if (i > 40)
      m.feet.forEach((f, k) => {
        m.bones[k ? 14 : 13].getWorldPosition(p);
        if (f.down && last[k]) out[k].push(Math.hypot(p.x - last[k][0], p.z - last[k][1]) * 60);
        last[k] = f.down ? [p.x, p.z] : null;
      });
  }
  m.o.position.copy(O);
  m.o.rotation.y = R;
  const a = (q) => +(q.reduce((x, y) => x + y, 0) / q.length).toFixed(3);
  return {
    v,
    slide: out.map(a),
    share: out.map((q) => +(q.length / (secs * 60 - 40)).toFixed(2)),
    off: m.feet.map((f) => +f.off.length().toFixed(3)),
  };
};

window.team = async (k, side = 5, ahead = 3, up = 0.03, v = 0) => {
  const g = game,
    c = g.people.parked[k];
  c.driven = true;
  c.v = v;
  const x = c.x + Math.sin(c.ry) * ahead,
    z = c.z + Math.cos(c.ry) * ahead,
    a = c.ry + Math.PI / 2;
  go(x + Math.sin(a) * side, z + Math.cos(a) * side, a + Math.PI, 0.5, up);
  await new Promise((r) => setTimeout(r, 1500));
  return [c.x, c.z, c.ry];
};
window.gait = async (k, v, n = 8, every = 5) => {
  const g = game,
    c = g.people.parked[k],
    cv = g.renderer.domElement,
    o = document.createElement('canvas');
  document.getElementById('strip')?.remove();
  o.id = 'strip';
  o.width = 1600;
  o.height = 800;
  o.style.cssText = 'position:fixed;inset:0;width:100%;z-index:99;background:#000';
  const x = o.getContext('2d');
  c.driven = true;
  const Q = [c.x, c.z, c.ry];
  let t = 0;
  const h = c.horses[0];
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < every; i++) {
      t += 1 / 60;
      c.horses.forEach((q) => q.step(v, t, 1 / 60));
    }
    g.step(1e-4);
    await new Promise((r) =>
      requestAnimationFrame(() => {
        g.frame();
        const w = cv.width,
          H = cv.height,
          s = Math.min(w, H) * 0.8;
        x.drawImage(
          cv,
          (w - s) / 2,
          (H - s) / 2 + H * 0.06,
          s,
          s,
          (f % 4) * 400,
          Math.floor(f / 4) * 400,
          400,
          400,
        );
        r();
      }),
    );
  }
  document.body.append(o);
  return 'ok';
};
window.reach = (rig, T, n = 6000) => {
  const B = rig.bones,
    V = B[0].position.constructor,
    out = [];
  for (const [a, b, h, sx] of [
    [3, 4, 11, 1],
    [5, 6, 12, -1],
  ]) {
    const g = B[1],
      t = new V(T[0] * sx, T[1], T[2]);
    let best = [9];
    const q = [B[a].quaternion.clone(), B[b].quaternion.clone()];
    let c = [-0.5, 0, 0, -1.3],
      sg = 0.7;
    for (let i = 0; i < n; i++) {
      const p = best.length > 1 ? best[1].map((v) => v + (Math.random() - 0.5) * sg * 2) : c;
      sg = Math.max(0.02, sg * 0.9994);
      if (p[3] > -0.1 || p[3] < -2.4) continue;
      B[a].rotation.set(p[0], p[1], p[2]);
      B[b].rotation.set(p[3], 0, 0);
      rig.o.updateMatrixWorld(true);
      const w = B[h].getWorldPosition(new V());
      rig.o.worldToLocal(w);
      const e = w.distanceTo(t) + Math.abs(p[1]) * 0.01 + Math.abs(p[2]) * 0.01;
      if (e < best[0]) best = [e, p];
    }
    B[a].quaternion.copy(q[0]);
    B[b].quaternion.copy(q[1]);
    out.push(best);
  }
  return out;
};
window.fps = async (name, secs = 6, run = () => {}) => {
  const a = [];
  let l = performance.now();
  const end = l + secs * 1000;
  while (l < end) {
    await new Promise((r) => requestAnimationFrame(r));
    const n = performance.now();
    a.push(n - l);
    l = n;
    run(n);
  }
  a.sort((x, y) => x - y);
  return [
    name,
    'fps ' + (a.length / secs).toFixed(0),
    'p99 ' + a[Math.floor(a.length * 0.99)].toFixed(1),
    'max ' + a.at(-1).toFixed(1),
  ].join(' ');
};

// How far the player's body goes from side to side, in centimetres and degrees, at each speed.
window.wobble = async (speeds = [1, 1.85, 2.2, 3.5, 5.2]) => {
  game.endTalk?.();
  const T = await import('three'),
    m = game.me,
    p = new T.Vector3(),
    e = new T.Euler(),
    Q = new T.Quaternion(),
    O = m.o.position.clone(),
    R = m.o.rotation.y,
    out = {};
  m.o.rotation.y = 0;
  for (const v of speeds) {
    let t = 0;
    const q = { hip: [], chest: [], head: [], rollC: [], rollH: [], footL: [], footR: [] };
    for (let i = 0; i < 260; i++) {
      t += 1 / 60;
      m.pose('idle', v, t, 1 / 60);
      m.o.position.copy(O);
      m.o.updateMatrixWorld(true);
      if (i < 100) continue;
      [
        ['hip', 0],
        ['chest', 1],
        ['head', 2],
        ['footL', 13],
        ['footR', 14],
      ].forEach(([k, b]) => q[k].push((m.bones[b].getWorldPosition(p).x - O.x) * 100));
      [
        ['rollC', 1],
        ['rollH', 2],
      ].forEach(([k, b]) => {
        e.setFromQuaternion(m.bones[b].getWorldQuaternion(Q), 'YXZ');
        q[k].push(e.z * 57.3);
      });
    }
    out[v] = Object.entries(q)
      .map(([k, a]) => k + ' ' + Math.min(...a).toFixed(1) + '..' + Math.max(...a).toFixed(1))
      .join('  ');
  }
  m.o.rotation.y = R;
  return JSON.stringify(out, null, 1);
};
