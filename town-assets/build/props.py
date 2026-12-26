# Exports the market props as small meshes that share one picture (props.webp): positions in mm, UVs already moved to their place in it.
import bpy,json,math
B='/Users/huntermcgrew/Documents/personal-stuff/'; OUT={}
for f,obj,tris,(x,y,s) in [('food_apple_01','food_apple_01',150,(0,0,256)),('lemon','lemon',130,(256,0,256)),('food_pears_asian_01','food_pears_asian_01_b',120,(512,0,256)),('wicker_basket_01','wicker_basket_01',480,(0,512,512)),('wooden_crate_01','wooden_crate_01',420,(512,512,512))]:
    bpy.ops.wm.open_mainfile(filepath=f'{B}town-assets/models/{f}/{f}_1k.blend',use_scripts=False); o=bpy.data.objects[obj]; bpy.context.view_layer.objects.active=o
    for m in list(o.modifiers): o.modifiers.remove(m)
    t=o.modifiers.new('t','TRIANGULATE'); d=o.modifiers.new('d','DECIMATE'); n0=sum(len(p.vertices)-2 for p in o.data.polygons); d.ratio=min(1,tris/n0)
    me=o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles(); uv=me.uv_layers[0].data; idx={}; P=[];Nn=[];T=[];I=[]
    cs=[v.co for v in me.vertices]; cx=(min(c.x for c in cs)+max(c.x for c in cs))/2; cy=(min(c.y for c in cs)+max(c.y for c in cs))/2; cz=min(c.z for c in cs)
    for t in me.loop_triangles:
        for li in t.loops:
            v=me.loops[li].vertex_index; u=uv[li].uv; nn=me.vertices[v].normal; k=(v,round(u.x,3),round(u.y,3))
            if k not in idx:
                idx[k]=len(P)//3; c=cs[v]; P+= [round((c.x-cx)*1000),round((c.z-cz)*1000),round(-(c.y-cy)*1000)]; Nn+=[round(nn.x*100),round(nn.z*100),round(-nn.y*100)]; ux=min(.998,max(.002,u.x)); uy=min(.998,max(.002,u.y)); T+=[round((x+ux*s)/1024,4),round(1-(y+(1-uy)*s)/1024,4)]
            I.append(idx[k])
    OUT[f.replace('food_','').replace('_01','').replace('_asian','').replace('wooden_','').replace('wicker_','')]=dict(p=P,n=Nn,t=T,i=I); print('##',f,n0,'->',len(I)//3,len(P)//3,'size',[max(P[a::3])-min(P[a::3]) for a in range(3)],'uv',round(min(q.uv.x for q in uv),2),round(max(q.uv.x for q in uv),2),round(min(q.uv.y for q in uv),2),round(max(q.uv.y for q in uv),2))
json.dump(OUT,open(B+'christmas-eve-1843/tex/props.json','w'),separators=(',',':'))
