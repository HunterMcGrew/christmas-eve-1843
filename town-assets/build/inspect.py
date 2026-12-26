import bpy,sys
for f in sys.argv[sys.argv.index('--')+1:]:
    bpy.ops.wm.open_mainfile(filepath=f,use_scripts=False); print('##',f.split('/')[-1])
    for o in bpy.data.objects:
        n=len(o.data.polygons) if o.type=='MESH' else 0
        print('  ',o.name,o.type,n,[round(v,2) for v in o.dimensions],[round(v,2) for v in o.location],[m.name for m in (o.data.materials if o.type=='MESH' else [])],[m.type for m in o.modifiers],o.hide_render)
