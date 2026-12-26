"""Turns recorded movement into small tables of bone rotations. Run in Blender: -b -P moves.py -- <glb> <out.json>"""
import bpy, sys, json, base64, numpy as np
from mathutils import Quaternion, Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=a[0]); arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); pb = arm.pose.bones; print('MV bones', [b.name for b in pb][:70]); print('MV', arm.matrix_world, len(bpy.data.actions))
yu = lambda v: Vector((v.x, v.z, -v.y)); P = {0: -1, 1: 0, 2: 1, 3: 1, 4: 3, 5: 1, 6: 5, 7: 0, 8: 7, 9: 0, 10: 9, 11: 4, 12: 6, 13: 8, 14: 10}
# each limb: joint it starts at, joint it points to, and the direction it hangs in on the town's people
L = {3: ('upperarm_l', 'lowerarm_l', (.148, -.985, -.03)), 4: ('lowerarm_l', 'hand_l', (.06, -.97, .155)), 5: ('upperarm_r', 'lowerarm_r', (-.148, -.985, -.03)), 6: ('lowerarm_r', 'hand_r', (-.06, -.97, .155)), 7: ('thigh_l', 'calf_l', (-.01, -1, .07)), 8: ('calf_l', 'foot_l', (0, -1, -.03)), 9: ('thigh_r', 'calf_r', (.01, -1, .07)), 10: ('calf_r', 'foot_r', (0, -1, -.03))}
def basis(x, y): x = x.normalized(); z = x.cross(y).normalized(); y = z.cross(x).normalized(); return Matrix((x, y, z)).transposed().to_quaternion()
def trunk(at): return basis(at['thigh_l'] - at['thigh_r'], at['spine_02'] - at['pelvis']), basis(at['upperarm_l'] - at['upperarm_r'], at['neck_01'] - at['spine_02'])
def frame(): # world rotation of every bone relative to the standing pose
    bpy.context.view_layer.update(); M = {b.name: arm.matrix_world @ b.matrix for b in pb}; at = {k: yu(m.translation) for k, m in M.items()}; W = {}
    h, c = trunk(at); W[0] = h @ T0[0].inverted(); W[1] = c @ T0[1].inverted(); hd = M['Head'].to_quaternion() @ REST_HEAD.inverted(); W[2] = Quaternion((hd.w, hd.x, hd.z, -hd.y))
    for i, (p, q, r) in L.items(): d = (at[q] - at[p]).normalized(); par = W[1] if i in (3, 5) else W[0] if i in (7, 9) else W[P[i]]; r = Vector(r).normalized(); W[i] = (par @ r).rotation_difference(d) @ par
    for i, s in ((13, 'l'), (14, 'r')): d = (at['ball_' + s] - at['foot_' + s]).normalized(); r = FOOT[s]; W[i] = (W[P[i]] @ r).rotation_difference(d) @ W[P[i]]
    for i, s in ((11, 'l'), (12, 'r')): W[i] = W[P[i]].copy()
    return W, at
arm.animation_data_clear() if not arm.animation_data else None; act = arm.animation_data.action if arm.animation_data else None
arm.data.pose_position = 'REST'; bpy.context.view_layer.update(); REST_HEAD = (arm.matrix_world @ pb['Head'].matrix).to_quaternion(); at0 = {b.name: yu((arm.matrix_world @ b.matrix).translation) for b in pb}; FOOT = {s: (at0['ball_' + s] - at0['foot_' + s]).normalized() for s in 'lr'}; T0 = trunk(at0); hip0 = at0['pelvis'].y; leg0 = at0['thigh_l'].y - at0['foot_l'].y; arm.data.pose_position = 'POSE'; print('MV rest hip', hip0, 'leg', leg0, at0['Head'], at0['upperarm_l'])
out = {}
for name, clip, n in (('walk', 'Walk_Loop', 24), ('formal', 'Walk_Formal_Loop', 24), ('jog', 'Jog_Fwd_Loop', 20), ('idle', 'Idle_Loop', 32), ('talk', 'Idle_Talking_Loop', 48)):
    A = next(x for x in bpy.data.actions if x.name.startswith(clip)); arm.animation_data_create(); [setattr(t, 'mute', True) for t in arm.animation_data.nla_tracks]; arm.animation_data.action = A
    if hasattr(arm.animation_data, 'action_slot') and A.slots: arm.animation_data.action_slot = A.slots[0]
    f0, f1 = A.frame_range; T = []; Y = []; stride = []
    for k in range(n):
        f = f0 + (f1 - f0) * k / n; bpy.context.scene.frame_set(int(f), subframe=f % 1); W, at = frame(); q = []
        for i in range(15): l = W[i] if P[i] < 0 else W[P[i]].inverted() @ W[i]; l.normalize(); l = -l if l.w < 0 else l; q += [l.x, l.y, l.z, l.w]
        T.append(q); Y.append((at['pelvis'].y - hip0) / leg0 * .85); stride.append((at['foot_l'].z, at['foot_l'].y))
    s = np.array(stride); sec = (f1 - f0) / bpy.context.scene.render.fps; print('MV', name, 'frames', f0, f1, 'sec', round(sec, 2), 'stride', np.ptp(s[:, 0]).round(3), 'hip', np.round([min(Y), max(Y)], 3), 'front foot frame', int(s[:, 0].argmax())); print('MV   mean trunk', *[[round(float(np.degrees(np.array([Quaternion((t[i*4+3],*t[i*4:i*4+3])).to_euler()[a] for t in T]).mean())),1) for a in range(3)] for i in (0,1,2,3,4,7,8,13)]); out[name] = dict(n=n, sec=sec, stride=float(np.ptp(s[:, 0]) / leg0), q=base64.b64encode(np.round(np.array(T) * 32767).astype('<i2').tobytes()).decode(), y=[round(v, 4) for v in Y])
json.dump(out, open(a[1], 'w'), separators=(',', ':')); print('MV wrote')
