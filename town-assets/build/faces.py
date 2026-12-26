# Heads: every identity shares one topology, so expressions, hair and beards are stored once.
FY = 1.455; tb = base(gender=1)
def headspace(b):
    """Maps a body so its head is .235 m tall with the head joint at the origin."""
    top = b[:13380, 1].max(); h = head_of(b, 'head'); k = .172 / (top - h[1]); return (b - h) * k, k
def into(sex, b):
    """Puts an identity's head on the town's body, blending its neck into that body's own."""
    q, k = headspace(b); d = B[sex]; p = q + d['R'][2]; m = ss(1.47, 1.535, d['p'][:len(p), 1])[:, None]; return d['p'][:len(p)] * (1 - m) + p * m, k
tp, _ = into('m', tb); body_f = [(f, t) for f, t in zip(BF, BFT) if f[0] < 13380]; up = set(np.where((tp[:13380, 1] > FY) & (np.abs(tp[:13380, 0]) < .1))[0].tolist()); ex = set(np.r_[group('helper-upper-teeth'), group('helper-lower-teeth'), group('helper-tongue')].tolist()); keep = up | ex
fc = [(f, t) for f, t in zip(BF, BFT) if all(i in keep for i in f)]; used = np.array(sorted({i for f, _ in fc for i in f})); ix = np.full(len(BV), -1); ix[used] = np.arange(len(used)); NV = len(used); tpl = tp[used]; TF = [[int(ix[i]) for i in f] for f, _ in fc]; TT = tris(TF); say('head', NV, len(TT)); kind = np.where(used < 13380, 0, np.where(np.isin(used, group('helper-tongue')), 2, 1))
# corners split where the texture map is cut
key = {}; sv, su, corner = [], [], []
for f, t in fc:
    c = []
    for i, u in zip(f, t):
        k = (ix[i], u)
        if k not in key: key[k] = len(sv); sv.append(ix[i]); su.append(BT[u])
        c.append(key[k])
    corner.append(c)
sv = np.array(sv); su = np.array(su); skin_uv = su[kind[sv] == 0]; lo, hi_ = skin_uv.min(0), skin_uv.max(0)
fu = su[(kind[sv] == 0) & (tpl[sv][:, 1] > 1.5)]; lo, hi_ = np.percentile(fu, .0, 0) - .004, np.percentile(fu, 100, 0) + .004; say('uv box', lo.round(3), hi_.round(3))
hn = welded(tpl, TT); solid = TT[(kind[TT] == 0).all(1)]; ao = occlusion(tpl, hn, bvh(tpl, solid), .12)
H = kit['head'] = dict(n=NV, v=b64(sv.astype('<u2')), uv=b64(np.clip(np.round((su - lo) / (hi_ - lo) * 65535), 0, 65535).astype('<u2')), t=b64(tris(corner).astype('<u2')), kind=b64(kind.astype('u1')), ao=b64(u8(ao)), neck=b64(u8(1 - ss(1.475, 1.55, tpl[:, 1]))), rest=B['m']['R'][2].round(4).tolist())
# ---------------------------------------------------------------- expressions
import zipfile
Z = zipfile.ZipFile(A + '/faces/faceunits01.zip'); names = {os.path.basename(n)[:-7]: n for n in Z.namelist() if n.endswith('.target')}; kk = headspace(tb)[1]
def target(*q):
    d = np.zeros((len(BV), 3))
    for n, w in q:
        for l in Z.read(names[n]).decode().splitlines():
            s = l.split()
            if len(s) == 4 and s[0].isdigit(): d[int(s[0])] += np.array([float(x) for x in s[1:]]) * .1 * kk * w
    return d[used]
LR = lambda n, w=1: ((n + 'Left', w), (n + 'Right', w)); MO = dict(open=target(('jawOpen', .8)), round=target(('mouthFunnel', .6), ('mouthPucker', .5)), smile=target(*LR('mouthSmile', .75), *LR('cheekSquint', .5)), blink=target(*LR('eyeBlink')), up=target(('browInnerUp', .9), *LR('browOuterUp', .7)), down=target(*LR('browDown', .9), *LR('mouthFrown', .4)))
H['morphs'] = {}
for n, d in MO.items(): i = np.where(np.abs(d).max(1) > 1e-4)[0]; H['morphs'][n] = dict(i=b64(i.astype('<u2')), d=b64(q16(d[i] * 2))); say('morph', n, len(i), np.abs(d).max().round(4))
# ---------------------------------------------------------------- things that ride on the face
ttree = bvh(tpl, solid)
def bind(p, sc=2): I, K = bary(ttree, tpl, solid, p); o = p - (tpl[I] * K[..., None]).sum(1); return dict(I=b64(I.astype('<u2')), K=b64(u8(K)), o=b64(q16(o * sc)))
def acc(path):
    c = Fit(f'{SYS}/{path}.mhclo'); q = c.on(tb); h = head_of(tb, 'head'); p = (q - h) * kk + B['m']['R'][2]; key = {}; v, u, f = [], [], []
    for a, t in zip(c.f, c.ft):
        r = []
        for i, j in zip(a, t):
            if (i, j) not in key: key[i, j] = len(v); v.append(i); u.append(c.t[j])
            r.append(key[i, j])
        f.append(r)
    return p[v], np.array(u), f
def store(p, u, f, box=None): t = tris(f); return dict(n=len(p), uv=b64(np.clip(np.round(u % 1.00001 * 65535), 0, 65535).astype('<u2')), t=b64(t.astype('<u2')), m=b64(q8(welded(p, t))), **bind(p))
p, u, f = acc('eyelashes/eyelashes01/eyelashes01'); H['lash'] = store(p, u, f); H['brows'] = {}
for n in ('001', '006', '009'): p, u, f = acc(f'eyebrows/eyebrow{n}/eyebrow{n}'); H['brows'][n] = store(p, u, f)
H['hair'] = {}; HC = {}
for n, src, cut in (('short', 'short01', None), ('fringe', 'short02', None), ('sleek', 'short04', None), ('tied', 'long01', lambda c: c[1] > 1.53), ('long', 'long01', lambda c: c[1] > 1.36)):
    p, u, f = acc(f'hair/{src}/{src}'); keepf = [q for q in f if cut is None or cut(p[q].mean(0))]; vs = np.array(sorted({i for q in keepf for i in q})); m = np.full(len(p), -1); m[vs] = np.arange(len(vs)); p, u, f = p[vs], u[vs], [[int(m[i]) for i in q] for q in keepf]
    if n == 'tied': g_ = np.clip((1.606 - p[:, 1]) / .062, 0, 1)[:, None] ** 1.1 * .95; p = p * (1 - g_) + np.c_[p[:, 0] * .3, np.full(len(p), 1.588), np.full(len(p), -.06)] * g_ # swept back over the ears into a bun
    H['hair'][n] = store(p, u, f); t = tris(f); ht = bvh(p, t); off = np.zeros(NV)
    for i in np.where((kind == 0) & (tpl[:, 1] > 1.52))[0]:
        l, _, _, d = ht.ray_cast(Vector(tpl[i] + hn[i] * .05), Vector(-hn[i]), .052)
        if l is not None: off[i] = max(.05 - d, .0015)
    e = edges(TF); on = off > 0; s_ = smooth(np.repeat(off[:, None], 3, 1), e, 2, .5)[:, 0]; off = np.where(on, np.maximum(s_, .002), 0); H['hair'][n]['off'] = b64(np.clip(np.round(off * 5000), 0, 255).astype('u1')); say('hair', n, len(p), len(t), 'covers', on.sum())
# where whiskers grow: moustache, cheek and chin
x, y, z = tpl.T; hy = B['m']['R'][2][1]; lip = tpl[kind == 1].mean(0); say('mouth', lip.round(3)); skin_ = (kind == 0) & (hn[:, 2] > -.75); ax = np.abs(x); mouth = np.exp(-((ax / .03) ** 2 + ((y - lip[1] + .000) / .0125) ** 2) ** 2) * (z > lip[2])
chin = ss(.0, -.012, y - (lip[1] - .006 + .35 * np.maximum(ax - .02, 0))) * ss(lip[1] - .085, lip[1] - .06, y) * ss(-.0, .03, z) * skin_; tash = np.exp(-((y - lip[1] - .0135 + ax * .25) / .0065) ** 2) * ss(.036, .026, ax) * (z > lip[2] - .005) * skin_; side_ = ss(.044, .056, ax) * ss(.079, .073, ax) * ss(lip[1] + .062, lip[1] + .045, y) * ss(lip[1] - .05, lip[1] - .03, y) * ss(.0, .02, z) * ss(.085, .07, z) * skin_
for n, m in (('chin', chin), ('tash', tash), ('side', side_)): H[n] = b64(u8(np.clip(m * (1 - mouth), 0, 1)))
# simpler heads share the same points
kt = solid; kp = tpl; imp = ss(.05, .12, tpl[:, 2]) * .8 + .1
for k, target_ in ((1, 760), (2, 110)):
    q, f = decimate(tpl, solid, target_, imp if k == 1 else None); tr = kdtree.KDTree(NV); [tr.insert(Vector(v_), i) for i, v_ in enumerate(tpl) if kind[i] == 0]; tr.balance(); m = np.array([tr.find(Vector(v_))[1] for v_ in q]); f = m[f]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; H[f'l{k}'] = b64(f.astype('<u2')); say('simple head', k, len(f))
# ---------------------------------------------------------------- textures
import OpenImageIO as oiio
def save(I, path, w, h, q=84):
    """I is (h, w, channels) in display colours, top row first."""
    b_ = oiio.ImageBuf(oiio.ImageSpec(I.shape[1], I.shape[0], I.shape[2], 'float')); b_.set_pixels(oiio.ROI(), np.ascontiguousarray(I.astype(np.float32))); r = oiio.ImageBufAlgo.resize(b_, roi=oiio.ROI(0, w, 0, h, 0, 1, 0, I.shape[2])); r.specmod().attribute('compression', f'webp:{q}'); r.specmod().attribute('oiio:ColorSpace', 'sRGB'); assert r.write(path, 'uint8'), r.geterror(); say(os.path.basename(path), os.path.getsize(path) // 1024, 'KB')
def raw(p):
    b_ = oiio.ImageBuf(p); return b_.get_pixels('float')
SK = dict(ym='young_caucasian_male/young_lightskinned_male_diffuse.png', mm='middleage_caucasian_male/middleage_lightskinned_male_diffuse.png', om='old_caucasian_male/old_lightskinned_male_diffuse.png', yf='young_caucasian_female/young_lightskinned_female_diffuse.png', mf='middleage_caucasian_female/middleage_lightskinned_female_diffuse.png', of='old_caucasian_female/old_lightskinned_female_diffuse.png', dm='young_african_male/young_darkskinned_male_diffuse.png', df='young_african_female/young_darkskinned_female_diffuse.png')
import glob
v1 = np.zeros((NV, 2)); v1[sv] = su; T_ = None; cheek = (kind == 0) & (v1[:, 0] > .64) & (v1[:, 1] > .147) & (tpl[:, 2] > .06) & (ax < .06) & (y > lip[1] + .02) & (y < hy + .1) & (ax > .02); kit['skins'] = {}
# the face fills most of its own picture, with the neck, mouth and eye sockets in a strip below it
SW, SH = 728, 1536; ISL = [((.640, .147, .995, .820), (0, 0, 728, 1376)), ((.255, .881, .506, .976), (4, 1384, 300, 146)), ((.757, .011, .925, .137), (312, 1384, 200, 146)), ((.011, .546, .078, .634), (520, 1384, 98, 146)), ((.085, .546, .152, .634), (624, 1384, 98, 146)), ((.0, .0, 1., 1.), (0, 0, 1, 1))]
isl = np.array([next(i for i, (r, _) in enumerate(ISL) if r[0] <= u[0] <= r[2] and r[1] <= u[1] <= r[3]) for u in su]); nu_ = np.zeros_like(su)
for i, (r, o) in enumerate(ISL): m = isl == i; nu_[m] = np.c_[(o[0] + (su[m, 0] - r[0]) / (r[2] - r[0]) * o[2]) / SW, (o[1] + (r[3] - su[m, 1]) / (r[3] - r[1]) * o[3]) / SH]
H['uv'] = b64(np.clip(np.round(nu_ * 65535), 0, 65535).astype('<u2'))
def fit_(I, w, h): b_ = oiio.ImageBuf(oiio.ImageSpec(I.shape[1], I.shape[0], I.shape[2], 'float')); b_.set_pixels(oiio.ROI(), np.ascontiguousarray(I.astype(np.float32))); return oiio.ImageBufAlgo.resize(b_, roi=oiio.ROI(0, w, 0, h, 0, 1, 0, I.shape[2])).get_pixels('float')
for n, p in SK.items():
    f = glob.glob(SYS + '/skins/' + os.path.dirname(p) + '/*.png')[0]; I = raw(f)[..., :3]; h, w = I.shape[:2]
    C = I[np.clip(((1 - v1[:, 1]) * h).astype(int), 0, h - 1), np.clip((v1[:, 0] * w).astype(int), 0, w - 1)]; lin = C ** 2.2; mean = np.median(lin[cheek], 0); rel = lin / mean; rel[kind == 1] = np.array([.7, .66, .55]) / mean; rel[kind == 2] = np.array([.3, .08, .07]) / mean; kit['skins'][n] = dict(mean=mean.round(4).tolist(), c=b64(u8(np.sqrt(np.clip(rel, 0, 2) / 2)))); O_ = np.ones((SH, SW, 3), np.float32) * (mean ** (1 / 2.2))
    for r, o in ISL[:5]: O_[o[1]:o[1] + o[3], o[0]:o[0] + o[2]] = fit_(I[int((1 - r[3]) * h):int((1 - r[1]) * h), int(r[0] * w):int(r[2] * w)], o[2], o[3])
    save(O_, f'{OUT}/skin-{n}.webp', SW, SH, 80)
atlas = np.zeros((1024, 2048, 4), np.float32)
def tile(path, x, y, w, h, gray=True):
    I = raw(path); b_ = oiio.ImageBuf(oiio.ImageSpec(I.shape[1], I.shape[0], I.shape[2], 'float')); b_.set_pixels(oiio.ROI(), np.ascontiguousarray(I)); I = oiio.ImageBufAlgo.resize(b_, roi=oiio.ROI(0, w, 0, h, 0, 1, 0, I.shape[2])).get_pixels('float'); al = np.clip(I[..., 3], 0, 1); L = I[..., :3] @ [.3, .59, .11]; m = al > .5; L = np.clip(L / max(np.percentile(L[m], 60), .02) * .62, 0, 1); f = al > .02; fill = L[m].mean(); L = np.where(f, L, fill); atlas[y:y + h, x:x + w] = np.stack([L, L, L, al], -1)
def retile(d, x, y, w, h): q = np.frombuffer(base64.b64decode(d['uv']), '<u2').reshape(-1, 2) / 65535; d['uv'] = b64(np.clip(np.round(np.c_[(x + 1 + q[:, 0] * (w - 2)) / 2048, (y + 1 + (1 - q[:, 1]) * (h - 2)) / 1024] * 65535), 0, 65535).astype('<u2'))
for i, (n, src) in enumerate((('short', 'short01'), ('fringe', 'short02'), ('sleek', 'short04'), ('tied', 'long01'), ('long', 'long01'))): b_ = (i % 4 * 512, i // 4 * 512, 512, 512); tile(f'{SYS}/hair/{src}/{src}_diffuse.png', *b_); retile(H['hair'][n], *b_)
for i, n in enumerate(('001', '006', '009')): b_ = (512, 512 + i * 170, 512, 170); tile(f'{SYS}/eyebrows/eyebrow{n}/eyebrow{n}.png', *b_); retile(H['brows'][n], *b_)
b_ = (1024, 512, 512, 512); tile(SYS + '/eyelashes/eyelashes01/eyelashes01.png', *b_); retile(H['lash'], *b_); save(atlas, OUT + '/hair.webp', 2048, 1024, 72)
# ---------------------------------------------------------------- identities
def two(n, v): return {'l-' + n: v, 'r-' + n: v}
ID = dict(
 scrooge=('m', 'om', dict(age=.93, weight=.12, muscle=.3), {'nose-hump-incr': .9, 'nose-scale-vert-incr': .55, 'nose-point-down': .8, 'nose-scale-depth-incr': .5, 'nose-width2-decr': .5, 'chin-prominent-incr': .9, 'chin-width-decr': .5, 'mouth-angles-down': .8, 'mouth-upperlip-height-decr': .6, 'mouth-lowerlip-height-decr': .5, 'eyebrows-angle-down': .7, 'head-scale-vert-incr': .3, 'forehead-trans-backward': .3, **two('cheek-volume-decr', .9), **two('cheek-bones-incr', .7), **two('eye-bag-incr', .7)}),
 m1=('m', 'ym', dict(age=.5, weight=.45), {'nose-scale-vert-incr': .2, 'chin-cleft-incr': .4}),
 m2=('m', 'ym', dict(age=.47, weight=.3), {'head-oval': .6, 'nose-hump-incr': .4, 'nose-width2-decr': .4, 'mouth-scale-horiz-incr': .3, **two('cheek-volume-decr', .4)}),
 m3=('m', 'ym', dict(age=.55, weight=.62, muscle=.8), {'head-square': .7, 'nose-width1-incr': .5, 'nose-flaring-incr': .4, 'chin-width-incr': .5, 'eyebrows-trans-down': .4}),
 m4=('m', 'mm', dict(age=.68, weight=.5), {'nose-scale-horiz-incr': .3, 'nose-point-down': .3, 'head-rectangular': .5}),
 m5=('m', 'mm', dict(age=.72, weight=.95), {'head-round': .7, 'head-fat-incr': .5, 'nose-volume-incr': .6, 'neck-double-incr': .5, **two('cheek-volume-incr', .6)}),
 m6=('m', 'mm', dict(age=.66, weight=.25), {'head-triangular': .4, 'nose-hump-incr': .6, 'nose-scale-depth-incr': .3, 'mouth-angles-down': .3, **two('cheek-bones-incr', .6)}),
 m7=('m', 'om', dict(age=.9, weight=.5), {'nose-volume-incr': .5, 'mouth-angles-up': .4, 'head-oval': .4}),
 m8=('m', 'dm', dict(age=.55, weight=.5, race=(.1, .9, 0)), {'head-oval': .3}),
 f1=('f', 'yf', dict(gender=.0, age=.48, weight=.45), {'mouth-upperlip-volume-incr': .3, 'nose-point-up': .3, 'head-oval': .4}),
 f2=('f', 'yf', dict(gender=.05, age=.5, weight=.55), {'head-round': .5, 'nose-scale-vert-decr': .3, 'mouth-angles-up': .3, **two('cheek-volume-incr', .3)}),
 f3=('f', 'mf', dict(gender=.08, age=.64, weight=.4), {'nose-hump-incr': .35, 'head-rectangular': .3, **two('cheek-bones-incr', .5)}),
 f4=('f', 'mf', dict(gender=.05, age=.7, weight=.85), {'head-round': .5, 'head-fat-incr': .3, 'nose-volume-incr': .3, 'mouth-angles-up': .3}),
 f5=('f', 'of', dict(gender=.1, age=.92, weight=.45), {'nose-point-down': .4, 'mouth-angles-up': .2, 'chin-prominent-incr': .4}),
 f6=('f', 'df', dict(gender=.05, age=.5, weight=.5, race=(.1, .9, 0)), {'head-oval': .3}),
 b1=('m', 'yf', dict(gender=.75, age=.2, weight=.5, muscle=.4), {'head-round': .3}),
 b2=('m', 'yf', dict(gender=.85, age=.24, weight=.35, muscle=.4), {'head-oval': .4, 'nose-point-up': .4}),
 g1=('f', 'yf', dict(gender=.1, age=.19, weight=.5), {'head-round': .3, 'mouth-angles-up': .3}),
 g2=('f', 'yf', dict(gender=.1, age=.24, weight=.4), {'head-oval': .4, 'nose-point-up': .3}))
kit['skinpx'] = 1024
SOFT = {'chin-width-decr': .45, 'nose-scale-horiz-decr': .35, 'nose-scale-depth-decr': .3, 'mouth-lowerlip-volume-incr': .35, 'mouth-upperlip-volume-incr': .3, 'eyebrows-trans-up': .3, 'eyebrows-angle-up': .25, 'neck-scale-horiz-decr': .4, **two('eye-scale-incr', .35), **two('cheek-bones-incr', .25)}
for n, (sex, skin, mac, det) in ID.items():
    if n[0] == 'f': det = {**{k: v * (.5 if n in ('f4', 'f5') else 1) for k, v in SOFT.items()}, **det}
    b = base(**{'gender': 1. if sex == 'm' else 0., **mac}, detail=det); p, k = into(sex, b); p = p - B[sex]['R'][2]; eye = [((lambda q: (np.r_[(q.min(0) + q.max(0)) / 2, (q.max(0) - q.min(0))[1] / 2]))(p[group(f'helper-{s}-eye')])).round(5).tolist() for s in 'lr']; fp = p[used]; lids = (kind == 0) & (v1[:, 0] > .64) & (v1[:, 1] > .147)
    for e in eye: d = np.linalg.norm(fp[lids] - e[:3], axis=1)[fp[lids][:, 2] > e[2] + .15 * e[3]]; e[3] = round(float(min(e[3], d.min() * .992)), 5) # the ball stays behind the lids
    kit['faces'][n] = dict(sex=sex, skin=skin, eye=eye, p=b64(q16(p[used] * 2)))
say('faces', len(ID)); FACE_PREVIEW = (B, ID, TF)
