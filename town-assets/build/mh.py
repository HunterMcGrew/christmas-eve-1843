"""MakeHuman geometry as plain numpy: bodies, fitted clothes, posing onto the game's skeleton. Metres, y up, facing +z."""
import bpy, os, sys, json, zipfile, numpy as np
from mathutils import kdtree, Vector
from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
from bl_ext.user_default.mpfb.services.targetservice import TargetService as T
A = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
E = os.path.expanduser('~/Library/Application Support/Blender/5.3/extensions/user_default/mpfb/data')
SYS, CLO = A + '/system/x', A + '/suits/x/clothes'
yup = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)

def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)

def base(gender=1., age=.5, muscle=.5, weight=.5, height=.5, race=(1, 0, 0), detail={}):
    """Base mesh vertices (19158, 3) of one identity."""
    d = T.get_default_macro_info_dict(); d.update(gender=gender, age=age, muscle=muscle, weight=weight, height=height, proportions=.6)
    d['race'] = dict(caucasian=race[0], african=race[1], asian=race[2])
    o = H.create_human(macro_detail_dict=d, scale=.1, mask_helpers=False, feet_on_ground=False)
    for k, v in detail.items():
        p = T.target_full_path(k); assert p, k; T.load_target(o, p, weight=v)
    n = len(o.data.vertices); ks = o.data.shape_keys.key_blocks; g = lambda k: (lambda a: (k.data.foreach_get('co', a), a.reshape(-1, 3))[1])(np.empty(n * 3, np.float32)); b = g(ks[0]); p = b.copy()
    for k in ks[1:]:
        if k.value: p += (g(k) - b) * k.value
    M = np.array(o.matrix_world); p = p @ M[:3, :3].T + M[:3, 3]; bpy.data.objects.remove(o); return yup(p.astype(np.float64))

def obj(path):
    """verts, uvs, faces as (corner vertex lists, corner uv lists)."""
    v, t, f, ft = [], [], [], []
    for l in open(path, encoding='utf-8', errors='replace'):
        s = l.split()
        if not s: continue
        if s[0] == 'v': v.append([float(x) for x in s[1:4]])
        elif s[0] == 'vt': t.append([float(x) for x in s[1:3]])
        elif s[0] == 'f': c = [q.split('/') for q in s[1:]]; f.append([int(q[0]) - 1 for q in c]); ft.append([int(q[1]) - 1 if len(q) > 1 and q[1] else 0 for q in c])
    return np.array(v), np.array(t or [[0, 0]]), f, ft

BV, BT, BF, BFT = obj(E + '/3dobjs/base.obj')

class Fit:
    """A piece of MakeHuman clothing that can be fitted to any base shape."""
    def __init__(s, mhclo):
        d = os.path.dirname(mhclo); s.scale = {}; rows = []; on = False; s.name = os.path.basename(mhclo)
        for l in open(mhclo, encoding='utf-8', errors='replace'):
            q = l.split()
            if not q or q[0] == '#': continue
            if q[0] in ('x_scale', 'y_scale', 'z_scale'): s.scale[q[0][0]] = (int(q[1]), int(q[2]), float(q[3]))
            elif q[0] == 'obj_file': s.file = d + '/' + ' '.join(q[1:])
            elif q[0] == 'verts': on = True
            elif on:
                try: r = [float(x) for x in q]
                except ValueError: on = not rows; continue
                if len(r) in (1, 9): rows.append(r)
                else: on = False
        s.v0, s.t, s.f, s.ft = obj(s.file); s.i = np.array([[int(r[0])] * 3 if len(r) == 1 else [int(x) for x in r[:3]] for r in rows]); s.w = np.array([[1, 0, 0] if len(r) == 1 else r[3:6] for r in rows]); s.d = np.array([[0, 0, 0] if len(r) == 1 else r[6:9] for r in rows])
        assert len(s.i) == len(s.v0), (len(s.i), len(s.v0))
    def on(s, b):
        k = [abs(b[s.scale[a][0], j] - b[s.scale[a][1], j]) / s.scale[a][2] if a in s.scale else .1 for j, a in enumerate('xyz')]
        return (b[s.i] * s.w[..., None]).sum(1) + s.d * np.array(k)

# ---- skeleton: 0 hips 1 chest 2 head 3/4 left arm 5/6 right arm 7/8 left leg 9/10 right leg 11/12 hands 13/14 feet
MAP = {'pelvis': 0, 'Root': 0, 'spine_01': 0, 'spine_02': 1, 'spine_03': 1, 'clavicle_l': 1, 'clavicle_r': 1, 'neck_01': 1, 'head': 2, 'upperarm_l': 3, 'lowerarm_l': 4, 'upperarm_r': 5, 'lowerarm_r': 6, 'thigh_l': 7, 'calf_l': 8, 'thigh_r': 9, 'calf_r': 10, 'foot_l': 13, 'ball_l': 13, 'foot_r': 14, 'ball_r': 14}
W = json.load(open(E + '/rigs/standard/weights.game_engine.json'))['weights']; RIG = json.load(open(E + '/rigs/standard/rig.game_engine.json')); RIG = RIG.get('bones', RIG); VG = json.load(open(E + '/mesh_metadata/basemesh_vertex_groups.json'))
def group(n): return np.concatenate([np.arange(a, b + 1) for a, b in VG[n]])
def joint(b, n): return b[group(n)].mean(0)
def head_of(b, bone): return joint(b, RIG[bone]['head']['cube_name'])
def tail_of(b, bone): return joint(b, RIG[bone]['tail']['cube_name'])

BW = np.zeros((len(BV), 15)); FW = {}
for k, l in W.items():
    if not l: continue
    if k in MAP: m = MAP[k]
    else: m = 11 if k.endswith('_l') else 12
    a = np.array(l); BW[a[:, 0].astype(int), m] += a[:, 1]
    if k not in MAP and not k.startswith('hand'): FW[k] = a
BW /= np.maximum(BW.sum(1, keepdims=True), 1e-9)

def rot(a, b):
    """Smallest rotation taking direction a to b."""
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
def axis(v, t): v = v / np.linalg.norm(v); K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K

def curl(b, amount=.32):
    """Relaxes the fingers toward the palm. Returns new base vertices."""
    p = b.copy()
    for q in 'lr':
        wr, mid = head_of(b, 'hand_' + q), head_of(b, 'middle_01_' + q); side = head_of(b, 'index_01_' + q) - head_of(b, 'pinky_01_' + q); s = -1 if q == 'l' else 1
        for f in ('thumb', 'index', 'middle', 'ring', 'pinky'):
            G = np.eye(4); k = {'thumb': .35, 'index': .7, 'middle': .95, 'ring': 1.15, 'pinky': 1.3}[f] * amount
            for j in (1, 2, 3):
                n = f'{f}_0{j}_{q}'; o = head_of(b, n); ax = side if f != 'thumb' else (head_of(b, 'middle_01_' + q) - wr); R = axis(ax, k * (s if f != 'thumb' else -s) * (1 if j == 1 else 1.25)); M = np.eye(4); M[:3, :3] = R; M[:3, 3] = o - R @ o; G = G @ M; a = FW[n]; i = a[:, 0].astype(int); h = np.c_[b[i], np.ones(len(i))] @ G.T; p[i] += (h[:, :3] - b[i]) * a[:, 1:2]
    return p

def rest_of(b, height=1.72):
    """Joints of this body with its arms hanging, and the scale that brings it to the wanted height."""
    top = b[:13380, 1].max(); bot = b[:13380, 1].min(); k = height / (top - bot); h = lambda n: (head_of(b, n) - [0, bot, 0]) * k; R = np.zeros((15, 3)); R[0] = (h('thigh_l') + h('thigh_r')) / 2 + [0, .02, 0]; R[1] = h('spine_02'); R[2] = h('head')
    for q, u in ((1, 'l'), (-1, 'r')):
        i, l, H_, F = (3, 7, 11, 13) if q > 0 else (5, 9, 12, 14); sh = h('upperarm_' + u) + [-q * .012, -.016, 0]; la = np.linalg.norm(h('lowerarm_' + u) - h('upperarm_' + u)); lf = np.linalg.norm(h('hand_' + u) - h('lowerarm_' + u)); d1 = np.array([q * .15, -1, -.03]); d2 = np.array([q * .06, -1, .16]); R[i] = sh; R[i + 1] = sh + d1 / np.linalg.norm(d1) * la; R[H_] = R[i + 1] + d2 / np.linalg.norm(d2) * lf
        R[l] = h('thigh_' + u); R[l + 1] = h('calf_' + u); R[F] = h('foot_' + u); R[l + 1][0] = R[l][0] * .97; R[F][0] = R[l][0] * .98
    return R, k, bot

def pose_matrices(b, R, k, bot):
    """One affine map per bone from the MakeHuman pose to the game's rest pose."""
    M = {}; I = np.eye(3) * k; o = np.array([0, -bot * k, 0]); M[0] = (I, o); M[1] = (I, o); M[2] = (I, o); seg = {3: ('upperarm_l', 'lowerarm_l', 4), 4: ('lowerarm_l', 'hand_l', 11), 5: ('upperarm_r', 'lowerarm_r', 6), 6: ('lowerarm_r', 'hand_r', 12), 7: ('thigh_l', 'calf_l', 8), 8: ('calf_l', 'foot_l', 13), 9: ('thigh_r', 'calf_r', 10), 10: ('calf_r', 'foot_r', 14)}
    for i, (x, y, e) in seg.items(): a = head_of(b, x); L = rot(head_of(b, y) - a, R[e] - R[i]) * k; M[i] = (L, R[i] - L @ a)
    for i, a, n in ((11, 4, 'hand_l'), (12, 6, 'hand_r')): L = M[a][0]; M[i] = (L, R[i] - L @ head_of(b, n))
    for i, n in ((13, 'foot_l'), (14, 'foot_r')): M[i] = (I, R[i] - I @ head_of(b, n))
    return M
def posed(p, w, M):
    out = np.zeros_like(p)
    for i in range(15): L, t = M[i]; out += w[:, i:i + 1] * (p @ L.T + t)
    return out

def weights_for(p, src, sw, k=5):
    t = kdtree.KDTree(len(src)); [t.insert(Vector(q), i) for i, q in enumerate(src)]; t.balance(); o = np.zeros((len(p), sw.shape[1]))
    for i, q in enumerate(p):
        for _, j, d in t.find_n(Vector(q), k): o[i] += sw[j] / (d + 1e-4)
    return o / o.sum(1, keepdims=True)
def edges(faces): return np.unique(np.sort(np.array([[f[i], f[i - 1]] for f in faces for i in range(len(f))]), 1), axis=0)
def smooth(p, e, it=8, k=.5, mask=None):
    n = np.zeros(len(p)); np.add.at(n, e.ravel(), 1); n = np.maximum(n, 1)[:, None]; p = p.copy()
    for _ in range(it): s = np.zeros_like(p); np.add.at(s, e[:, 0], p[e[:, 1]]); np.add.at(s, e[:, 1], p[e[:, 0]]); d = (s / n - p) * k; p += d if mask is None else d * mask[:, None]
    return p

def mesh(name, p, faces, uv=None, fuv=None, col=None):
    """A Blender object for viewing or processing. Takes and keeps y-up data, turned z-up for Blender."""
    m = bpy.data.meshes.new(name); m.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], faces); m.shade_smooth()
    if uv is not None: l = m.uv_layers.new(name='uv'); l.data.foreach_set('uv', np.array([uv[i] for f in fuv for i in f], np.float32).ravel())
    if col is not None: a = m.attributes.new('col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[col, np.ones(len(col))].astype(np.float32).ravel())
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o
def paint(o, img=None, col=(.6, .6, .6), attr=False, alpha=False, nor=None):
    m = bpy.data.materials.new('m'); m.use_nodes = True; n = m.node_tree; b = n.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .75; b.inputs['Base Color'].default_value = (*col, 1)
    if img: t = n.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(img, check_existing=True); n.links.new(t.outputs[0], b.inputs['Base Color']); alpha and n.links.new(t.outputs[1], b.inputs['Alpha'])
    if attr: t = n.nodes.new('ShaderNodeAttribute'); t.attribute_name = 'col'; n.links.new(t.outputs[0], b.inputs['Base Color'])
    if nor: t = n.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(nor, check_existing=True); t.image.colorspace_settings.name = 'Non-Color'; q = n.nodes.new('ShaderNodeNormalMap'); n.links.new(t.outputs[0], q.inputs['Color']); n.links.new(q.outputs[0], b.inputs['Normal'])
    o.data.materials.append(m); return o
def shot(path, at=(0, 1, 0), dist=4, yaw=0, pitch=4, size=(900, 900), lens=60):
    s = bpy.context.scene; r = np.radians; from math import sin, cos
    if not s.camera:
        c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(c); s.camera = c; s.world = s.world or bpy.data.worlds.new('w'); s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (.25, .28, .36, 1)
        for p, e in (((3, -4, 5), 3.2), ((-4, 2, 3), 1.2)): L = bpy.data.lights.new('l', 'SUN'); L.energy = e; o = bpy.data.objects.new('l', L); s.collection.objects.link(o); o.rotation_euler = (-Vector(p)).to_track_quat('-Z', 'Y').to_euler()
    a, b = r(yaw), r(pitch); t = Vector((at[0], -at[2], at[1])); d = Vector((sin(a) * cos(b), -cos(a) * cos(b), sin(b))) * dist; s.camera.location = t + d; s.camera.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); s.camera.data.lens = lens
    s.render.resolution_x, s.render.resolution_y = size; s.render.filepath = path; bpy.ops.render.render(write_still=True)
