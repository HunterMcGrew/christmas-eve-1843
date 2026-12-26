# Draws the packed horse as the game will get it, standing and with a leg bent, to check harness and weights.
import bpy, json, base64, struct, math, sys, os
from mathutils import Vector, Matrix
src,out=sys.argv[-2],sys.argv[-1]; K=json.load(open(src)); u=lambda f,s:struct.unpack('<%d%s'%(len(base64.b64decode(s))//struct.calcsize(f),f),base64.b64decode(s))
bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
B=K['bones']; P=K['parent']; ang={4:.0,3:0}
def pose(ang):
    M=[]
    for i,b in enumerate(B): 
        p=B[P[i]] if P[i]>=0 else (0,0,0); L=Matrix.Translation(Vector(b)-Vector(p))@Matrix.Rotation(ang.get(i,0),4,'X'); M.append(M[P[i]]@L if P[i]>=0 else L)
    return [m@Matrix.Translation(-Vector(b)) for m,b in zip(M,B)]
def build(M,dx):
    for n in ('body','hair','tack'):
        g=K[n]; p=u('h',g['p']); i=u('H',g['i']); b=u('B',g['b']); w=u('B',g['w']); V=[]
        for k in range(g['n']): c=Vector([x/12000 for x in p[k*3:k*3+3]]); q=sum(((M[b[k*4+e]]@c)*(w[k*4+e]/255) for e in range(4) if w[k*4+e]),Vector()); V.append((q.x+dx,-q.z,q.y))
        me=bpy.data.meshes.new(n); me.from_pydata(V,[],[i[k:k+3] for k in range(0,len(i),3)]); 
        if 'u' in g:
            t=u('H',g['u']); L=me.uv_layers.new(); [L.data[l.index].uv.__init__() if 0 else setattr(L.data[l.index],'uv',(t[l.vertex_index*2]/65535,t[l.vertex_index*2+1]/65535)) for l in me.loops]
        for f in me.polygons: f.use_smooth=n!='tack'
        o=bpy.data.objects.new(n,me); s.collection.objects.link(o); m=bpy.data.materials.new(n); m.use_nodes=True; t=m.node_tree; bs=next(x for x in t.nodes if x.type=='BSDF_PRINCIPLED'); me.materials.append(m); d=os.path.dirname(src)
        if n=='tack':
            for c,(r,g_,b_) in enumerate([(.03,.02,.015),(.05,.02,.015),(.8,.5,.12),(.4,.02,.02),(.01,.01,.01)]):
                if c: m=bpy.data.materials.new(n+str(c)); m.use_nodes=True; me.materials.append(m); bs=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
                bs.inputs['Base Color'].default_value=(r,g_,b_,1)
            c=u('B',g['c']); 
            for f in me.polygons: f.material_index=c[f.vertices[0]]
        else:
            im=t.nodes.new('ShaderNodeTexImage'); im.image=bpy.data.images.load(d+('/HorseMain4k00.png' if n=='body' else '/Hair12Main2k.png')); t.links.new(im.outputs[0],bs.inputs['Base Color'])
            if n=='hair': t.links.new(im.outputs[1],bs.inputs['Alpha'])
build(pose({}),0); build(pose({3:-.5,4:.9,5:.5,12:-.35,13:.6,1:.25,2:-.2}),2.2)
s.render.engine='BLENDER_EEVEE'; s.render.resolution_x=1100; s.render.resolution_y=620; w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.55,.6,1)
l=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN')); l.data.energy=3; l.rotation_euler=(.7,.3,.5); s.collection.objects.link(l); c=bpy.data.objects.new('c',bpy.data.cameras.new('c')); s.collection.objects.link(c); s.camera=c; c.data.lens=60
for n,a,at in [('p1',35,(1.1,0,.95)),('p2',-40,(1.1,0,.95)),('p3',78,(1.1,0,.95))]:
    r=math.radians(a-90); d=Vector((math.cos(r),math.sin(r),.18)); c.location=Vector(at)+d*8.4; c.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler(); s.render.filepath=os.path.join(out,n+'.png'); bpy.ops.render.render(write_still=True)
