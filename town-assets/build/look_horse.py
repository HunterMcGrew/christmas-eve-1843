# Renders the downloaded horse from four sides and unpacks its pictures, to see what we have.
import bpy, math, mathutils, os, sys
out=sys.argv[-1]; os.makedirs(out,exist_ok=True)
for i in bpy.data.images:
    if i.packed_file and i.size[0]: 
        i.file_format='PNG'; p=os.path.join(out,i.name.split('.')[0]+'.png'); i.filepath_raw=p; i.save(); print('SAVED',p,i.channels,i.depth)
for o in list(bpy.data.objects):
    if o.type in('LIGHT','CAMERA'): bpy.data.objects.remove(o)
arm=bpy.data.objects['Armature']; print('POSE',arm.data.pose_position,[ (b.name,[round(x,2) for x in b.rotation_quaternion]) for b in arm.pose.bones if abs(b.rotation_quaternion[0])<.999])
def mat(n,f,alpha=False):
    m=bpy.data.materials.new(n); m.use_nodes=True; t=m.node_tree; b=next(x for x in t.nodes if x.type=='BSDF_PRINCIPLED'); i=t.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images[f]; t.links.new(i.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.6
    if alpha: t.links.new(i.outputs[1],b.inputs['Alpha'])
    return m
body=mat('b','HorseMain4k00.png'); hair=mat('h','Hair12Main2k.png',True)
for o in bpy.data.objects:
    if o.type=='MESH': o.data.materials.clear(); o.data.materials.append(body if o.name=='Plane' else hair); print(o.name,o.matrix_world.translation, [ [round(c,2) for c in o.matrix_world@mathutils.Vector(k)] for k in (o.bound_box[0],o.bound_box[6])])
s=bpy.context.scene; s.render.engine='BLENDER_EEVEE'; s.render.resolution_x=s.render.resolution_y=560
w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.55,.6,1); w.node_tree.nodes['Background'].inputs[1].default_value=1
l=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN')); l.data.energy=3; l.rotation_euler=(.7,.3,.5); s.collection.objects.link(l)
c=bpy.data.objects.new('c',bpy.data.cameras.new('c')); s.collection.objects.link(c); s.camera=c; c.data.type='ORTHO'; c.data.ortho_scale=16
for n,a in [('side',0),('front',-90),('q',-50),('back',50)]:
    r=math.radians(a); d=mathutils.Vector((math.cos(r),math.sin(r),.12)); c.location=mathutils.Vector((0,-1.5,-1))+d*30; c.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler(); s.render.filepath=os.path.join(out,n+'.png'); bpy.ops.render.render(write_still=True)
