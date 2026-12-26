"""Builds every body part the town's people are made of, at three levels of detail, and writes cast/kit.json.
Run: /Applications/Blender.app/Contents/MacOS/Blender -b -P kit.py -- <out dir> [preview.png]"""
import sys, os, time, base64; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mh import *
from mathutils.bvhtree import BVHTree
args = sys.argv[sys.argv.index('--') + 1:]; OUT = args[0]; os.makedirs(OUT, exist_ok=True); T0 = time.time(); say = lambda *a: print('KIT', f'{time.time() - T0:5.1f}s', *a, flush=True)
SLOT = {n: i for i, n in enumerate('skin coat vest shirt cravat legs boots skirt trim hair gloves shawl scarf apron brass dark'.split())}
rnd = np.random.default_rng(7); kit = {'slots': SLOT, 'pieces': {}, 'rest': {}, 'faces': {}}
def loadimg(p): i = bpy.data.images.load(p, check_existing=True); w, h = i.size; a = np.empty(w * h * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(h, w, 4)
def sample(I, uv): h, w = I.shape[:2]; return I[np.clip((uv[:, 1] % 1 * h).astype(int), 0, h - 1), np.clip((uv[:, 0] % 1 * w).astype(int), 0, w - 1)]
def tris(faces): return np.array([[f[0], f[i], f[i + 1]] for f in faces for i in range(1, len(f) - 1)], int).reshape(-1, 3)
def normals(p, t):
    n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); o = np.zeros_like(p); [np.add.at(o, t[:, k], n) for k in range(3)]; return o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-12)
def welded(p, t, eps=2e-5):
    """Normals that ignore seams between vertices in the same place."""
    _, i = np.unique(np.round(p / eps).astype(np.int64), axis=0, return_inverse=True); i = i.ravel(); q = np.zeros((i.max() + 1, 3)); q[i] = p; return normals(q, i[t])[i]
def comps(n, faces):
    p = list(range(n))
    def f(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for q in faces:
        for i in q[1:]: p[f(q[0])] = f(i)
    return np.array([f(i) for i in range(n)])
def take(keep, p, faces, *extra):
    m = np.full(len(p), -1); m[keep] = np.arange(len(keep)); return (p[keep], [[m[i] for i in f] for f in faces if all(m[i] >= 0 for i in f)], *[e[keep] for e in extra])
def bvh(p, t): return BVHTree.FromPolygons(p.tolist(), t.tolist())
def decimate(p, t, target, weight=None):
    """Fewer triangles. Returns positions and triangles."""
    if len(t) <= target: return p, t
    o = mesh('d', p, t.tolist()); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = target / len(t); m.use_collapse_triangulate = True
    if weight is not None: g = o.vertex_groups.new(name='w'); [g.add([i], float(w), 'REPLACE') for i, w in enumerate(weight)]; m.vertex_group = 'w'; m.vertex_group_factor = 1.; m.invert_vertex_group = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); a = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', a); e.calc_loop_triangles(); q = np.empty(len(e.loop_triangles) * 3, np.int32); e.loop_triangles.foreach_get('vertices', q); bpy.data.objects.remove(o); return yup(a.reshape(-1, 3).astype(float)), q.reshape(-1, 3)
def bary(tree, p, t, q):
    """For each point q: the triangle corners it sits nearest to and their weights."""
    I = np.zeros((len(q), 3), int); K = np.zeros((len(q), 3))
    for k, x in enumerate(q):
        l, _, i, _ = tree.find_nearest(Vector(x)); a, b, c = p[t[i]]; v0, v1, v2 = b - a, c - a, np.array(l) - a; d = [v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1]; z = d[0] * d[2] - d[1] ** 2 or 1e-12; u, w = (d[2] * d[3] - d[1] * d[4]) / z, (d[0] * d[4] - d[1] * d[3]) / z; I[k] = t[i]; K[k] = 1 - u - w, u, w
    K = np.clip(K, 0, 1); return I, K / K.sum(1, keepdims=True)
HEMI = np.array([[np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z] for z, a in [((k + .5) / 28, k * 2.39996) for k in range(28)]])
def occlusion(p, n, tree, reach=.35):
    o = np.ones(len(p))
    for i in range(len(p)):
        a = np.array([1., 0, 0]) if abs(n[i, 0]) < .8 else np.array([0, 1., 0]); u = np.cross(n[i], a); u /= np.linalg.norm(u) + 1e-9; v = np.cross(n[i], u); q = Vector(p[i] + n[i] * .004); s = 0
        for h in HEMI:
            d = h[0] * u + h[1] * v + h[2] * n[i]; l, _, _, dist = tree.ray_cast(q, Vector(d), reach)
            if l is not None: s += (1 - dist / reach) * h[2]
        o[i] = 1 - s / HEMI[:, 2].sum()
    return o

# ---------------------------------------------------------------- packing
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
q16 = lambda p: np.clip(np.round(p * 12000), -32767, 32767).astype('<i2'); q8 = lambda n: np.clip(np.round(n * 127), -127, 127).astype('i1'); u8 = lambda x: np.clip(np.round(x * 255), 0, 255).astype('u1')
def top4(w):
    i = np.argsort(-w, 1)[:, :4]; k = np.take_along_axis(w, i, 1); k /= k.sum(1, keepdims=True); k8 = np.round(k * 255).astype(int); k8[:, 0] += 255 - k8.sum(1); return i.astype('u1'), k8.astype('u1')
def pack(p, n, t, slot, shade, w): i, k = top4(w); assert len(p) < 65536; return dict(n=len(p), p=b64(q16(p)), m=b64(q8(n)), i=b64(t.astype('<u2')), s=b64(slot.astype('u1')), a=b64(u8(shade)), b=b64(i), w=b64(k))
def piece(name, p, faces, slot, shade, w, lods=(4000, 700, 160), ctx=None, drop=None):
    """Stores one garment. slot and shade are per vertex. Fewer triangles keep the shading of the full mesh."""
    t = tris(faces) if not isinstance(faces, np.ndarray) else faces; n = welded(p, t); slot = np.broadcast_to(np.asarray(slot), len(p)).astype(int); shade = np.broadcast_to(np.asarray(shade, float), len(p)); tree = bvh(p, t); L = []; hi = None
    for k, target in enumerate(lods):
        if not target: L.append(None); continue
        q, f = decimate(p, t, target); I, K = bary(tree, p, t, q); W_ = (w[I] * K[..., None]).sum(1); N = (n[I] * K[..., None]).sum(1); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); fn = welded(q, f); bad = (N * fn).sum(1) < .2; N[bad] = fn[bad]; S = slot[I[np.arange(len(q)), K.argmax(1)]]; A_ = (shade[I] * K).sum(1)
        ao = occlusion(q, N, ctx) if ctx is not None and k < 2 else np.ones(len(q)) * .8; L.append(pack(q, N, f, S, A_ * (.25 + .75 * ao) * .8, W_)); hi = hi or (q, f)
    kit['pieces'][name] = L; say(name, [l and (l['n'], len(l['i']) * 3 // 4 // 6) for l in L]); return hi

# ---------------------------------------------------------------- bodies
clear(); B = {}; 
for sex, g in (('m', 1.), ('f', 0.)):
    b = curl(base(gender=g, age=.5, muscle=.5, weight=.5)); R, k, bot = rest_of(b); M = pose_matrices(b, R, k, bot); bw = BW.copy(); body = np.arange(13380); p = posed(b, bw, M); e = edges([f for f in BF if f[0] < 13380]); near = np.zeros(len(p)); 
    for s in (3, 5): near += np.exp(-(np.linalg.norm(p - (R[s] + [0, -.05, 0]), axis=1) / .09) ** 2)
    p[:13380] = smooth(p[:13380], e, 6, .4, np.clip(near[:13380], 0, 1)); B[sex] = dict(b=b, R=R, k=k, bot=bot, M=M, p=p, near=near); kit['rest'][sex] = R.round(4).tolist()
say('bodies')
def fitted(sex, path):
    c = Fit(path); d = B[sex]; q = c.on(d['b']); w = weights_for(q, d['b'][:13380], BW[:13380]); p = posed(q, w, d['M']); e = edges(c.f); near = sum(np.exp(-(np.linalg.norm(p - (d['R'][s] + [0, -.06, 0]), axis=1) / .085) ** 2) for s in (3, 5)); p = smooth(p, e, 7, .4, np.clip(near, 0, 1)); uv = np.zeros((len(p), 2))
    for f, t in zip(c.f, c.ft): uv[f] = c.t[t]
    return c, p, w, uv, comps(len(p), c.f)
def tone(img, uv, k=.6): L = sample(loadimg(img), uv)[:, :3] @ [.3, .6, .1]; m = np.median(L) + .02; return np.clip(1 + (L / m - 1) * k, .45, 1.3)
def where(C, p, uv, sel):
    """Vertices of the loose parts whose box passes sel(size, ymin, ymax, xmin, xmax)."""
    out = []
    for r in np.unique(C):
        m = C == r; q = p[m]
        if sel(m.sum(), q[:, 1].min(), q[:, 1].max(), q[:, 0].min(), q[:, 0].max()): out.append(np.where(m)[0])
    return np.concatenate(out) if out else np.zeros(0, int)
ctx = {}
for sex in 'mf':
    d = B[sex]; t = tris([f for f in BF if f[0] < 13380]); ctx[sex] = (d['p'][:13380], t); arm = BW[:13380][:, [4, 6, 11, 12]].sum(1); up = BW[:13380][:, [3, 5]].sum(1); ctx[sex + '_trunk'] = (d['p'][:13380], t[(arm + up)[t].max(1) < .5]); ctx[sex + '_noarm'] = (d['p'][:13380], t[arm[t].max(1) < .5])
def scene_tree(sex, *more):
    P, F, n = [], [], 0
    for p, t in (ctx[sex], *more): P.append(p); F.append(t + n); n += len(p)
    return bvh(np.concatenate(P), np.concatenate(F))
def add(name, sex, sel_idx, p, faces, slot, shade, w, lods, tree): q, f, w_, sh = take(sel_idx, p, faces, w, shade); return piece(name, q, f, slot if np.isscalar(slot) else slot[sel_idx], sh, w_, lods, tree)

W_TOP = {}
# gentlemen's tailoring
for tag, path, img, big in (('db', 'toigo_male_double-breasted_suit', 'DB-suit.png', 1600), ('sb', 'toigo_male_suit_3', 'NewSuit3.png', 4000)):
    c, p, w, uv, C = fitted('m', f'{CLO}/{path}/{path}.mhclo'); sh = tone(f'{CLO}/{path}/{img}', uv); jk = where(C, p, uv, lambda n, a, b_, x0, x1: n > big and b_ > 1.3); q, f = take(jk, p, c.f); jt = tris(f); tree = scene_tree('m', (q, jt)); ctx['m_' + tag] = (q, jt); W_TOP['m'] = (q, jt, w[jk])
    add('m_coat_' + tag, 'm', jk, p, c.f, SLOT['coat'], sh, w, (3400, 900, 200), tree); bt = where(C, p, uv, lambda n, a, b_, x0, x1: n == 65 and a > 1.0); add('m_buttons_' + tag, 'm', bt, p, c.f, SLOT['brass'], np.ones(len(p)), w, (240, 0, 0), None)
    st = where(C, p, uv, lambda n, a, b_, x0, x1: n in (530, 130, 96, 766) or (n > 400 and b_ > 1.49 and a > 1.1)); slot = np.full(len(p), SLOT['shirt']); slot[(p[:, 1] < 1.40 - .9 * np.maximum(.0, .055 - np.abs(p[:, 0]))) & (p[:, 1] > 1.1)] = SLOT['vest'] if tag == 'sb' else SLOT['shirt']; slot[(p[:, 1] > 1.1) & (p[:, 1] < 1.29)] = SLOT['vest']; add('m_shirt_' + tag, 'm', st, p, c.f, slot, np.ones(len(p)), w, (900, 160, 0), tree)
P = CLO + '/toigo_suit_with_dinner_jacket/toigo_suit_with_dinner_jacket.mhclo'; c, p, w, uv, C = fitted('m', P); lg = where(C, p, uv, lambda n, a, b_, x0, x1: n == 1021); tree = scene_tree('m', ctx['m_db']); q, f = take(lg, p, c.f); LEGS = (q, tris(f)); add('m_legs', 'm', lg, p, c.f, SLOT['legs'], np.ones(len(p)), w, (1500, 420, 110), tree)
bw_ = where(C, p, uv, lambda n, a, b_, x0, x1: n in (625, 349)); q = p.copy(); m = q[bw_].mean(0); q[bw_] = m + (q[bw_] - m) * [1.35, 1.7, 1.5] + [0, 0, .004]; add('m_cravat', 'm', bw_, q, c.f, SLOT['cravat'], np.ones(len(p)), w, (700, 90, 0), None)
c, p, w, uv, C = fitted('m', SYS + '/clothes/shoes03/shoes03.mhclo'); p[:, 1] = np.maximum(p[:, 1], -.012) + .012; add('m_boots', 'm', np.arange(len(p)), p, c.f, SLOT['boots'], np.ones(len(p)), w, (1300, 300, 90), None)
# ladies'
c, p, w, uv, C = fitted('f', CLO + '/toigo_female_suit/toigo_female_suit.mhclo'); sh = tone(CLO + '/toigo_female_suit/MHSuitsFem-diff.png', uv)
wst = np.clip((1.16 - p[:, 1]) / .3, 0, 1); jk = where(C, p, uv, lambda n, a, b_, x0, x1: n > 5000); arm = np.abs(p[:, 0]) > .19; pw = p.copy(); wy = B['f']['R'][1, 1]; g_ = np.exp(-((p[:, 1] - wy - .02) / .09) ** 2) * ~arm; pw[:, 0] *= 1 - .13 * g_; pw[:, 2] = (pw[:, 2] - .02) * (1 - .12 * g_) + .02; p = pw
q, f = take(jk, p, c.f); ctx['f_top'] = (q, tris(f)); W_TOP['f'] = (q, None, w[jk]); tree = scene_tree('f', ctx['f_top']); add('f_bodice', 'f', jk, p, c.f, SLOT['coat'], sh, w, (4000, 900, 200), tree)
st = where(C, p, uv, lambda n, a, b_, x0, x1: n == 806); add('f_shirt', 'f', st, p, c.f, SLOT['shirt'], np.ones(len(p)), w, (700, 140, 0), tree); cm = where(C, p, uv, lambda n, a, b_, x0, x1: n == 3549); add('f_cameo', 'f', cm, p, c.f, SLOT['brass'], np.ones(len(p)), w, (260, 0, 0), None); bt = where(C, p, uv, lambda n, a, b_, x0, x1: n == 289); add('f_buttons', 'f', bt, p, c.f, SLOT['trim'], np.ones(len(p)), w, (400, 0, 0), None)
for sex in 'mf': # hands and wrists
    d = B[sex]; p = d['p']; hv = np.where((BW[:13380, 11] + BW[:13380, 12] > .02) | ((BW[:13380, 4] + BW[:13380, 6] > .5) & (np.minimum(np.linalg.norm(p[:13380] - d['R'][11], axis=1), np.linalg.norm(p[:13380] - d['R'][12], axis=1)) < .075)))[0]; col = np.ones(len(p)); q, f, w = take(hv, p, [x for x in BF if x[0] < 13380], BW); piece(sex + '_hands', q, f, SLOT['gloves'], np.ones(len(q)), w, (2400, 260, 60), bvh(*ctx[sex]))

# ---------------------------------------------------------------- simulated cloth
def drape(name, grid, closed, pins, colliders, frames=70, mass=.35, bend=.4, tension=18):
    """Lets a grid of cloth hang. grid is (nv, nu, 3). Returns the settled grid. Results are cached."""
    import hashlib; key = hashlib.sha1(b''.join([grid.round(5).tobytes(), repr((closed, len(pins), frames, mass, bend, tension)).encode(), *(p.round(4).tobytes() for p, _ in colliders)])).hexdigest()[:16]; cache = f'{A}/build/cache/{name}-{key}.npy'
    nv, nu = grid.shape[:2]
    if os.path.exists(cache): return np.load(cache), [[(j + 1) * nu + i, (j + 1) * nu + (i + 1) % nu, j * nu + (i + 1) % nu, j * nu + i] for j in range(nv - 1) for i in range(nu if closed else nu - 1)]
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    nv, nu = grid.shape[:2]; F = [[j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i] for j in range(nv - 1) for i in range(nu if closed else nu - 1)]
    for p, t in colliders: o = mesh('col', p, t.tolist()); m = o.modifiers.new('c', 'COLLISION'); o.collision.thickness_outer = .004; o.collision.cloth_friction = 6
    o = mesh(name, grid.reshape(-1, 3), F); g = o.vertex_groups.new(name='pin'); g.add([int(i) for i in pins], 1., 'REPLACE'); m = o.modifiers.new('cloth', 'CLOTH'); s = m.settings; s.quality = 7; s.mass = mass; s.tension_stiffness = s.compression_stiffness = tension; s.shear_stiffness = 8; s.bending_stiffness = bend; s.air_damping = 1.5; s.vertex_group_mass = 'pin'; m.collision_settings.distance_min = .005; m.collision_settings.collision_quality = 3; m.point_cache.frame_end = frames
    sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); a = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', a); r = yup(a.reshape(-1, 3).astype(float)); say('draped', name, 'moved', np.abs(r - grid.reshape(-1, 3)).max().round(3)); os.makedirs(A + '/build/cache', exist_ok=True); np.save(cache, r.reshape(nv, nu, 3)); return r.reshape(nv, nu, 3), [q[::-1] for q in F]
def ring_mesh(prof, nu=64, sz=1., z=0.):
    p = np.array([[np.sin(a) * r[0], y, np.cos(a) * r[-1] * sz + z] for r, y in (((q,) if np.isscalar(q) else q, y) for q, y in prof) for a in np.arange(nu) / nu * 2 * np.pi]); F = [[j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i] for j in range(len(prof) - 1) for i in range(nu)]; return p, tris(F)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def skirt_w(p, k=.5, top=.98, span=.95):
    w = np.zeros((len(p), 15)); m = np.clip((top - p[:, 1]) / span, 0, k); s = ss(-.12, .12, p[:, 0]); w[:, 0] = 1 - m; w[:, 7] = m * s; w[:, 9] = m * (1 - s); return w
def cape_w(p, sex, arm=.45):
    R = B[sex]['R']; w = np.zeros((len(p), 15)); a = np.clip((np.abs(p[:, 0]) - .06) * 3, 0, arm) * ss(R[3, 1] + .06, R[3, 1] - .1, p[:, 1]); w[:, 1] = 1 - a; w[np.arange(len(p)), np.where(p[:, 0] > 0, 3, 5)] += a; return w
A_ = lambda nu, lo=0., hi=2 * np.pi, closed=True: lo + (hi - lo) * np.arange(nu) / (nu if closed else nu - 1)
def clear_of(p, F, under, gap=.011, z0=.0, rounds=6, floor=None):
    """Moves cloth outside the garments under it: first straight out from the body's axis, then along the nearest surface, smoothing as it goes."""
    P, T_, n = [], [], 0
    for q, t in under: t = t[q[t][:, :, 1].max(1) < 1.465]; P.append(q); T_.append(t + n); n += len(q) # shoulders and below, not the chin
    P = np.concatenate(P); T_ = np.concatenate(T_); tr = bvh(P, T_); e = edges(F); p = p.copy()
    for k in range(rounds):
        for i, q in enumerate(p):
            d = np.array([q[0], 0, q[2] - z0]); r = np.linalg.norm(d)
            if r > 1e-4 and q[1] < 1.40:
                d /= r; l, _, _, dist = tr.ray_cast(Vector((d[0] * .9, q[1], z0 + d[2] * .9)), Vector(-d), .9)
                if l is not None and .9 - dist + gap > r: p[i, 0] = d[0] * (.9 - dist + gap); p[i, 2] = z0 + d[2] * (.9 - dist + gap)
            elif q[1] >= 1.40:
                l, _, _, dist = tr.ray_cast(Vector((q[0], 1.75, q[2])), Vector((0, -1, 0)), .6)
                if l is not None and 1.75 - dist + gap > q[1] and np.hypot(q[0], q[2] - z0) > .085: p[i, 1] = 1.75 - dist + gap
        if k < rounds - 1: p = smooth(p, e, 2, .45)
    return p
def ride_w(p, F, top, w0, y0, y1):
    """Cloth over the shoulders and arms moves with the sleeve or bodice beneath it."""
    k = weights_for(p, top[0], top[2], 6); e = edges(F)
    for _ in range(14): s_ = np.zeros_like(k); c_ = np.zeros(len(k)); np.add.at(s_, e[:, 0], k[e[:, 1]]); np.add.at(s_, e[:, 1], k[e[:, 0]]); np.add.at(c_, e.ravel(), 1); k = k * .4 + s_ / np.maximum(c_, 1)[:, None] * .6
    k = k / k.sum(1, keepdims=True); m = ss(y0, y1, p[:, 1])[:, None]; w = k * m + w0 * (1 - m); return w / w.sum(1, keepdims=True)
kit_skirt = []
def skirt(name, sex, R0, top, hem, bell, nu=132, nv=44, pleats=24, amp=.09, lods=(5200, 1000, 230), trim=.0, leg=.42):
    v = np.linspace(0, 1, nv); a = A_(nu); y = top + (hem - top) * v; r = R0 + (bell - R0) * (1 - (1 - v) ** 1.9); zc = B[sex]['R'][0][2]; W_ = 1 + amp * np.cos(a[None] * pleats + .7 * np.sin(a[None] * 5)) * (.35 + .65 * v[:, None]) + .05 * v[:, None] * np.clip(-np.cos(a[None]), 0, 1); G = np.stack([np.sin(a)[None] * r[:, None] * W_, np.repeat(y[:, None], nu, 1), np.cos(a)[None] * r[:, None] * W_ * .97 + zc], -1)
    col = ring_mesh([(max(.01, x - .012), h) for x, h in zip(r * (1 - amp * .9), y)], 64, .97, zc); g, F = drape(name, G, True, range(nu * 2), [col], 60, bend=1.2); p = g.reshape(-1, 3); p[:, 1] = np.maximum(p[:, 1], hem - .012)
    if 'child' in name: p = clear_of(p, F, [LEGS], .012, zc, 3)
    if name == 'f_skirt': kit_skirt[:] = [p.copy(), tris(F)]
    vv = np.repeat(v, nu); slot = SLOT['skirt']; rad = np.hypot(p[:, 0], p[:, 2] - zc).reshape(nv, nu); fold = rad / rad.mean(1, keepdims=True); sh = np.clip(1 + (fold.ravel() - 1) * 2.6, .5, 1.25); t = tris(F)
    if trim:
        j0, j1 = int(nv * .80), int(nv * .87); band = []
        for k, step in enumerate((1, 2)): ii = np.arange(0, nu, step); q = np.concatenate([g[j0, ii], g[j1, ii]]); n_ = np.stack([q[:, 0], 0 * q[:, 0], q[:, 2] - zc], 1); q = q + n_ / np.linalg.norm(n_, axis=1, keepdims=True) * (.007 + .009 * k); m_ = len(ii); f_ = np.array([[i, (i + 1) % m_, m_ + (i + 1) % m_, m_ + i] for i in range(m_)]); f_ = f_[:, ::-1]; tt = tris(f_.tolist()); band.append(pack(q, welded(q, tt), tt, np.full(len(q), SLOT['trim']), np.tile(np.clip(1 + (fold[j0, ii] - 1) * 2.6, .5, 1.2), 2) * .75, skirt_w(q, leg, top + .02, top)))
        kit['pieces'][name + '_band'] = band + [None]
    return piece(name, p, F, slot, sh, skirt_w(p, leg, top + .02, top), lods, scene_tree(sex, (p, t)))
fr = B['f']['R']; wy = fr[1, 1]
skirt('f_skirt', 'f', .128, wy + .0, .025, .46, trim=1); skirt('f_skirt_poor', 'f', .13, wy, .06, .33, pleats=17, amp=.11); skirt('f_skirt_child', 'f', .13, wy, .40, .33, nv=30, pleats=22, amp=.1, lods=(3200, 700, 180), trim=1)
def tails(name, half, hem, bell, lods):
    nu, nv = 110, 40; v = np.linspace(0, 1, nv); a = A_(nu, half, 2 * np.pi - half, False); top = 1.03; y = top + (hem - top) * v; r0 = np.array([.172, .15]); G = np.zeros((nv, nu, 3))
    for j in range(nv): k = 1 - (1 - v[j]) ** 1.5; w_ = 1 + .055 * np.cos(a * 13) * v[j]; G[j] = np.stack([np.sin(a) * (r0[0] + (bell - r0[0]) * k) * w_, np.full(nu, y[j]), np.cos(a) * (r0[1] + (bell - r0[1]) * k) * w_ + .012], 1)
    jk = ctx['m_db']; body = ctx['m_trunk']; g, F = drape(name, G, False, range(nu * 2), [body], 60, bend=2.); p = clear_of(g.reshape(-1, 3), F, [LEGS], .012, .012, 3); vv = np.repeat(v, nu); sh = np.where(vv > .965, .75, 1.); return piece(name, p, F, SLOT['coat'], sh, skirt_w(p, .5, 1.0, .75), lods, scene_tree('m', (p, tris(F))))
tails('m_tails', .62, .52, .27, (2200, 460, 110)); tails('m_great', .16, .30, .29, (2800, 600, 130))
def poncho(name, sex, r0, length, slit, nu=120, nv=30, lods=(3000, 650, 150), flare=.82, hole=(0, 0), slot='shawl', arm=.45, frames=75, point=0., trim=.93):
    """A cloak: a flat ring of cloth dropped over the shoulders, open at the front."""
    v = np.linspace(0, 1, nv); a = A_(nu, slit, 2 * np.pi - slit, False); R = B[sex]['R']; y0 = R[3, 1] + .125; zc = R[2][2] - .055; G = np.zeros((nv, nu, 3))
    for j in range(nv):
        L = v[j] * length * (1 + point * np.clip(-np.cos(a), 0, 1) ** 3); G[j] = np.stack([np.sin(a) * (r0 + L * flare), y0 - L * .57 + 0 * a, np.cos(a) * (r0 * 1.02 + L * flare) + zc], 1)
    top = ctx['f_top'] if sex == 'f' else ctx['m_db']; P = [ctx[sex], top]
    if length > .6: P = [ctx[sex + '_noarm'], ring_mesh([((.07, .06), 1.47), ((.12, .085), 1.445), ((.20, .115), 1.40), ((.255, .165), 1.31), ((.275, .2), 1.18), ((.285, .215), 1.0), ((.325, .29), .82), ((.40, .39), .5), ((.485, .475), .03)], 64, 1., fr[0][2])]
    g, F = drape(name, G, False, range(nu), P, frames, bend=1.5); p = clear_of(g.reshape(-1, 3), F, [top[:2], ctx[sex], *([ctx['m_sb']] if sex == 'm' else []), *([(kit_skirt[0], kit_skirt[1])] if length > .6 else [])], .012 if length < .6 else .016, zc); vv = np.repeat(v, nu); s = SLOT[slot]; w = cape_w(p, sex, arm)
    if length > .6: k = skirt_w(p, .35, .9, .9); m = ss(1.0, .8, p[:, 1])[:, None]; w = w * (1 - m) + k * m
    w = ride_w(p, F, W_TOP[sex], w, .82, 1.02)
    return piece(name, p, F, s, np.where(vv > trim, .85, 1.), w, lods, scene_tree(sex, top[:2], (p, tris(F))))
poncho('f_shawl', 'f', .075, .40, .10, point=.45); poncho('f_cloak', 'f', .075, 1.02, .16, nu=150, nv=48, lods=(4600, 900, 200), flare=.66, arm=.3); poncho('m_cape', 'm', .085, .36, .12, slot='coat')
def apron():
    nu, nv = 40, 34; a = A_(nu, -.75, .75, False); v = np.linspace(0, 1, nv); r = .135 + (.475 - .135) * (1 - (1 - v) ** 1.9); y = wy + .0 + (.22 - wy) * v; z = fr[0][2]; g = np.array([[[np.sin(t) * r[j] * (1 + .03 * np.cos(t * 14) * v[j]), y[j], np.cos(t) * r[j] * (1 + .03 * np.cos(t * 14) * v[j]) + z + .008] for t in a] for j in range(nv)]); F = [[j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i] for j in range(nv - 1) for i in range(nu - 1)]; F = [q[::-1] for q in F]; p = g.reshape(-1, 3); piece('f_apron', p, F, SLOT['apron'], 1., skirt_w(p, .42, wy + .02, wy), (900, 220, 60), None)
apron(); say('cloth done')
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faces.py')).read())
# how much of the inner garment shows through the outer one while standing
def poke(inner, outer):
    D_ = lambda s, t: np.frombuffer(base64.b64decode(s), t); a, b = kit['pieces'][inner][0], kit['pieces'][outer][0]; p, q = D_(a['p'], '<i2').reshape(-1, 3) / 12000, D_(b['p'], '<i2').reshape(-1, 3) / 12000; t = D_(b['i'], '<u2').reshape(-1, 3).astype(int); tr = bvh(q, t); n = welded(q, t); c = [0, 0]
    for x in p:
        d = np.array([x[0], 0, x[2]]); r = np.linalg.norm(d)
        if r < .05 or x[1] > 1.38 or x[1] < q[:, 1].min() + .03: continue
        d /= r; l, _, _, dist = tr.ray_cast(Vector((d[0] * .9, x[1], d[2] * .9)), Vector(-d), .9)
        if l is not None: c[0] += .9 - dist < r - .002; c[1] += 1
    say('poke', inner, 'through', outer, f'{c[0]} of {c[1]}')
for i_, o_ in (('f_bodice', 'f_cloak'), ('f_skirt', 'f_cloak'), ('f_bodice', 'f_shawl'), ('m_coat_db', 'm_cape'), ('m_coat_sb', 'm_cape'), ('m_legs', 'm_tails'), ('m_legs', 'm_great'), ('m_legs', 'f_skirt_child')): poke(i_, o_)
json.dump(kit, open(OUT + '/kit.json', 'w'), separators=(',', ':')); say('wrote', os.path.getsize(OUT + '/kit.json') / 1e6, 'MB')
