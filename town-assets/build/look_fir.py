import bpy,math
from mathutils import Vector
bpy.ops.wm.open_mainfile(filepath='/Users/huntermcgrew/Documents/personal-stuff/town-assets/models/fir_sapling_medium/fir_sapling_medium_1k.blend',use_scripts=False)
S=bpy.context.scene; D=bpy.data.objects
keep=[f'fir_sapling_medium_twigs_{k}_LOD{l}' for l in (0,1) for k in 'abc']+['fir_sapling_medium_twigs_tip_'+k+'_LOD1' for k in 'abcd']
for o in D: o.hide_render=o.name not in keep
for i,n in enumerate(keep):
    o=D[n]; o.location=((i%5)*2.4,-(i//5)*2.6,0); o.hide_viewport=False
    me=o.data; vs=[v.co for v in me.vertices]; uv=me.uv_layers[0].data; tw=[p.material_index for p in me.polygons]
    print(n,len(me.polygons),'x',round(min(v.x for v in vs),2),round(max(v.x for v in vs),2),'y',round(min(v.y for v in vs),2),round(max(v.y for v in vs),2),'z',round(min(v.z for v in vs),2),round(max(v.z for v in vs),2),'uv',[round(f(u.uv[a] for u in uv),2) for a in (0,1) for f in (min,max)])
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.85,1,1)
c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=12.4; co=bpy.data.objects.new('c',c); S.collection.objects.link(co); co.location=(4.8,-1,12); S.camera=co
S.render.engine='CYCLES'; S.cycles.samples=24; S.cycles.use_denoising=False; S.render.resolution_x=1500; S.render.resolution_y=700; S.render.filepath='/private/tmp/claude-501/s/717198656392/scratchpad/fir.png'; bpy.ops.render.render(write_still=True)
