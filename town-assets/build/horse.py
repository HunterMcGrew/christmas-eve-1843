# Turns the CC0 cart horse (Lyndon Daniels, rig by ChadM, OpenGameArt) into the game's horse: own skeleton, own harness cut to its body, packed as one file.
import bpy, bmesh, math, json, base64, struct, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
out=sys.argv[-1]; S=.211
def G(p): return Vector((p.x*S,(p.z+5.05)*S,-p.y*S-.1))        # to game space: x side, y up, z forward, metres
D=bpy.data.objects; body=D['Plane']
def mesh(o):
    bm=bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); 
    for v in bm.verts: v.co=G(v.co)
    d=bm.verts.layers.deform.active
    if d: bm.verts.layers.deform.remove(d)      # its own rig's weights are not used
    bm.normal_update(); return bm
bm=mesh(body); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.verts.ensure_lookup_table()
lo=[v.co for v in bm.verts if v.co.y<.12]; feet={}
for n,t in {'FL':lambda c:c.x>0 and c.z>-.05,'FR':lambda c:c.x<0 and c.z>-.05,'BL':lambda c:c.x>0 and c.z<=-.05,'BR':lambda c:c.x<0 and c.z<=-.05}.items():
    q=[c for c in lo if t(c)]; feet[n]=(sum((c for c in q),Vector())/len(q)); print(n,len(q),[round(x,3) for x in feet[n]])
def ring(y,front,left): 
    q=[v.co for v in bm.verts if abs(v.co.y-y)<.04 and (v.co.x>0)==left and ((v.co.z>.0)==front) and abs(v.co.x)<.4]; return sum(q,Vector())/len(q) if q else None
J={}
for n in feet:
    f,l=n[0]=='F',n[1]=='L'; 
    for k,y in (('knee',.52 if f else .56),('fet',.2)): J[n+k]=ring(y,f,l)
    print(n,'knee',[round(x,3) for x in J[n+'knee']],'fet',[round(x,3) for x in J[n+'fet']])
B=[('body',None,(0,1.25,-.1)),('neck',0,(0,1.38,.5)),('head',1,(0,1.72,1.24))]
for n in ('FL','FR','BL','BR'):
    s=1 if n[1]=='L' else -1; k=J[n+'knee']; i=len(B); top=(s*.17,1.32,.42) if n[0]=='F' else (s*.15,1.38,-.68)
    B+=[(n+'0',0,top),(n+'1',i,tuple(k)),(n+'2',i+1,tuple(J[n+'fet']))]
B+=[('tail',0,(0,1.52,-1.05)),('tail2',15,(0,1.1,-1.2))]
print(len(B),[(b[0],[round(x,3) for x in b[2]]) for b in B])
ends={0:(0,1.25,.4),1:(0,1.72,1.24),2:(0,1.35,1.6),15:(0,1.1,-1.2),16:(0,.65,-1.25)}
for a in range(3,15): ends[a]=B[a+1][2] if (a-3)%3<2 else tuple(feet[B[a][0][:2]]*1.0-Vector((0,.05,0)))
# weights: Blender's heat method on a clean copy
me=bpy.data.meshes.new('h'); bm.to_mesh(me); ho=bpy.data.objects.new('h',me); bpy.context.scene.collection.objects.link(ho)
arm=bpy.data.armatures.new('a'); ao=bpy.data.objects.new('a',arm); bpy.context.scene.collection.objects.link(ao)
for o in list(D): 
    try: o.select_set(False)
    except: pass
bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
eb=[]
for i,(n,p,h) in enumerate(B): e=arm.edit_bones.new('b%d'%i); e.head=h; e.tail=ends[i]; eb.append(e)
bpy.ops.object.mode_set(mode='OBJECT'); ho.select_set(True); ao.select_set(True); bpy.context.view_layer.objects.active=ao; print(bpy.ops.object.parent_set(type='ARMATURE_AUTO'))
gi={g.index:int(g.name[1:]) for g in ho.vertex_groups}
def top4(d): 
    q=sorted(d.items(),key=lambda e:-e[1])[:4]; s=sum(w for _,w in q) or 1; q=[(b,w/s) for b,w in q]; return q+[(0,0)]*(4-len(q))
W=[top4({gi[g.group]:g.weight for g in v.groups if gi[g.group] not in (15,16)}) if v.groups else [(0,1)]+[(0,0)]*3 for v in me.vertices]; print('no weight',sum(1 for v in me.vertices if not v.groups),'of',len(me.vertices))
kd=KDTree(len(me.vertices)); [kd.insert(v.co,i) for i,v in enumerate(me.vertices)]; kd.balance(); near=lambda p:W[kd.find(p)[1]]
bvh=BVHTree.FromBMesh(bm)
def pack(bm,wf,uv=True):
    bmesh.ops.triangulate(bm,faces=bm.faces); L=bm.loops.layers.uv.active if uv else None; seen={}; P,N,U,BI,BW,I=[],[],[],[],[],[]
    for f in bm.faces:
        for l in f.loops:
            t=l[L].uv if L else (0,0); k=(l.vert.index,round(t[0],4),round(t[1],4))
            if k not in seen:
                seen[k]=len(P); P.append(l.vert.co.copy()); N.append(l.vert.normal.copy()); U.append((t[0]%1 if abs(t[0])>1.0001 else t[0],t[1])); w=wf(l.vert); BI.append([b for b,_ in w]); q=[round(x*255) for _,x in w]; q[0]+=255-sum(q); BW.append(q)
            I.append(seen[k])
    b=lambda f,a:base64.b64encode(struct.pack('<%d%s'%(len(a),f),*a)).decode(); cl=lambda x:max(0,min(65535,round(x*65535)))
    return dict(n=len(P),p=b('h',[round(c*12000) for v in P for c in v]),m=b('b',[max(-127,min(127,round(c*127))) for v in N for c in v]),u=b('H',[cl(c) for v in U for c in v]),b=b('B',[c for v in BI for c in v]),w=b('B',[c for v in BW for c in v]),i=b('H',I)),len(I)//3
kit={'bones':[[round(x,4) for x in b[2]] for b in B],'parent':[-1 if b[1] is None else b[1] for b in B],'feet':{n:[round(x,4) for x in feet[n]] for n in feet}}
bm.verts.index_update(); kit['body'],t=pack(bm.copy(),lambda v:W[v.index]); print('body',kit['body']['n'],t)
h=mesh(D['BezierCurve']); h2=mesh(D['BezierCurve.005']); 
def hw(v):
    c=v.co
    if c.z<-.7: k=max(0,min(1,(1.3-c.y)/.45)); return [(15,1-k),(16,k),(0,0),(0,0)]
    return near(c)
print('hair zones',[ (round(min(v.co.z for v in x.verts),2),round(max(v.co.z for v in x.verts),2),round(min(v.co.y for v in x.verts),2),round(max(v.co.y for v in x.verts),2)) for x in (h,h2)])
m2=bpy.data.meshes.new('q'); h2.to_mesh(m2); h.from_mesh(m2); h.normal_update(); h.verts.ensure_lookup_table(); h.verts.index_update(); kit['hair'],t=pack(h,hw); print('hair',kit['hair']['n'],t)
# ---- harness: straps follow the outline of the body where a plane cuts it ----
tk=dict(p=[],m=[],c=[],b=[],w=[],i=[]); LEA,PAD,BRASS,RED=0,1,2,3
def add(P,N,quads,col,wf=None):
    o=len(tk['p'])
    for p,n in zip(P,N): tk['p'].append(p); tk['m'].append(n.normalized() if n.length else Vector((0,1,0))); tk['c'].append(col); tk['w'].append(near(p) if wf is None else wf)
    for q in quads: tk['i']+= [o+q[0],o+q[1],o+q[2]]+([o+q[0],o+q[2],o+q[3]] if len(q)>3 else [])
def cut(pt,no,every=False):
    c=bm.copy(); r=bmesh.ops.bisect_plane(c,geom=c.verts[:]+c.edges[:]+c.faces[:],plane_co=pt,plane_no=no,clear_inner=False,clear_outer=False); es=[e for e in r['geom_cut'] if isinstance(e,bmesh.types.BMEdge)]; adj={}
    for e in es:
        a,b=e.verts; adj.setdefault(a,[]).append(b); adj.setdefault(b,[]).append(a)
    loops=[]; left=set(adj)
    while left:
        s=next((v for v in left if len(adj[v])==1),None) or next(iter(left)); L=[s]; left.discard(s)
        while True:
            n=next((v for v in adj[L[-1]] if v in left),None)
            if n is None: break
            L.append(n); left.discard(n)
        loops.append([v.co.copy() for v in L])
    c.free()
    if every: return [p for l in loops for p in l]
    L=max(loops,key=lambda l:sum((l[i]-l[i-1]).length for i in range(1,len(l)))); return L
def resample(L,closed,n):
    L=L+[L[0]] if closed else L; d=[0]
    for i in range(1,len(L)): d.append(d[-1]+(L[i]-L[i-1]).length)
    R=[]; k=0
    for j in range(n):
        t=d[-1]*j/(n if closed else n-1)
        while k<len(d)-2 and d[k+1]<t: k+=1
        u=(t-d[k])/max(1e-9,d[k+1]-d[k]); R.append(L[k].lerp(L[k+1],u))
    for _ in range(2): R=[(R[(j-1)%n]+R[j]*2+R[(j+1)%n])/4 if closed or 0<j<n-1 else R[j] for j in range(n)]
    return R
def hull(L,no):  # straps bridge hollows instead of dipping into them
    no=no.normalized(); a=no.orthogonal().normalized(); b=no.cross(a); q=sorted((p.dot(a),p.dot(b),i) for i,p in enumerate(L)); cr=lambda o,s,t:(s[0]-o[0])*(t[1]-o[1])-(s[1]-o[1])*(t[0]-o[0]); H=[]
    for seq in (q,q[::-1]):
        h=[]
        for p in seq:
            while len(h)>1 and cr(h[-2],h[-1],p)<=0: h.pop()
            h.append(p)
        H+=h[:-1]
    return [L[i] for _,_,i in H]
def strap(L,no,w,th=.012,col=LEA,closed=True,n=48,gap=.006,round_=False,even=0):
    R=resample(L,closed,n)
    for _ in range(even):  # smooth it, but never let it sink into the body
        R=[(R[j-1]+R[j]*2+R[(j+1)%n])/4 for j in range(n)]
        for j,q in enumerate(R): g=bvh.find_nearest(q); R[j]=g[0]+g[1]*.004 if (q-g[0]).dot(g[1])<.004 else q
    no=no.normalized(); c=sum(R,Vector())/n; P,N,Q=[],[],[]; K=8 if round_ else 4
    for j in range(n):
        t=(R[(j+1)%n]-R[j-1]) if closed or 0<j<n-1 else (R[min(j+1,n-1)]-R[max(j-1,0)]); o=t.cross(no).normalized(); g=bvh.find_nearest(R[j]); 
        if o.dot((R[j]-c) if even else R[j]-g[0]+g[1]*.01)<0: o=-o
        if round_:
            for k in range(K): a=k/K*6.28318; d=o*math.sin(a)+no*math.cos(a); P.append(R[j]+o*(gap+th)+o*math.sin(a)*th+no*math.cos(a)*w/2); N.append(d)
        else:
            for s,z in ((-1,0),(-1,1),(1,1),(1,0)): P.append(R[j]+o*(gap+th*z)+no*s*w/2); N.append(o*(1 if z else .1)+no*s*.5)
    for j in range(n if closed else n-1):
        for k in range(K): a,b=j*K+k,j*K+(k+1)%K; e=(j+1)%n*K; Q.append((a,b,e+(k+1)%K,e+k))
    # wind so faces look outwards
    a,b,c2=P[Q[1][0]],P[Q[1][1]],P[Q[1][2]]; 
    if (b-a).cross(c2-a).dot(N[Q[1][0]]+N[Q[1][1]])<0: Q=[q[::-1] for q in Q]
    add(P,N,Q,col); return R
def ball(p,r,col=BRASS,sx=1,sy=1,sz=1,wf=None):
    P,N,Q=[],[],[]; U,V=8,6
    for j in range(V+1):
        for i in range(U): a=i/U*6.28318; e=j/V*3.14159; d=Vector((math.sin(e)*math.cos(a),math.cos(e),math.sin(e)*math.sin(a))); P.append(p+Vector((d.x*r*sx,d.y*r*sy,d.z*r*sz))); N.append(d)
    for j in range(V):
        for i in range(U): Q.append((j*U+i,j*U+(i+1)%U,(j+1)*U+(i+1)%U,(j+1)*U+i))
    w=near(p) if wf is None else wf; add(P,N,Q,col,w)
V=Vector; Z=V((0,0,1)); part=lambda L,f:sorted_run(L,f)
def sorted_run(L,f): # the longest unbroken stretch of a loop that passes the test
    n=len(L); best=[]; run=[]
    for p in L+L:
        if f(p): run.append(p); best=run[:] if len(run)>len(best) else best
        else: run=[]
        if len(best)>=n: break
    return best[:n]
girth=hull(cut(V((0,1.2,.16)),Z),Z); strap(girth,Z,.075,.014)
strap(sorted_run(girth,lambda p:p.y>1.42),Z,.17,.035,PAD,False,24,.004)                       # saddle pad
no=V((0,.62,.78)); col=hull(cut(V((0,1.3,.62)),no),no); R=strap(col,no,.12,.045,PAD,True,56,.0,True,9); no2=no.normalized(); strap([p+(p-sum(R,V())/len(R)).normalized()*.05 for p in R],no,.022,.012,BRASS,True,56,.022,True,6)
k=max(R,key=lambda p:p.y); ball(k+V((0,.13,0)),.03,BRASS,1,1.6,1)
sidey=1.1; H=cut(V((0,sidey,0)),V((0,1,0))); 
for s in (1,-1): L=sorted_run(H,lambda p:p.x*s>.05 and -.8<p.z<.6); L=L if L[0].z>L[-1].z else L[::-1]; strap(hull_line(L) if False else L,V((0,1,0)),.05,.014,LEA,False,30,.012)   # traces
br=sorted_run(hull([p for p in cut(V((0,1.1,0)),V((0,1,0)),True) if p.z<-.4],V((0,1,0))),lambda p:p.z<-.5); strap(br,V((0,1,0)),.075,.014,LEA,False,40,.01)   # breeching round the rump
sp=sorted_run(cut(V((.0005,1.3,0)),V((1,0,0))),lambda p:p.y>1.3 and -1.0<p.z<.42); strap(sp,V((1,0,0)),.045,.012,LEA,False,30,.012)  # along the back
hip=hull(cut(V((0,1.3,-.62)),Z,True),Z); strap(sorted_run(hip,lambda p:p.y>1.03),Z,.04,.012,LEA,False,30,.01)
hx=V(ends[2])-V(B[2][2]); hx.normalize(); hb=B[2][2]
def headcut(t): p=V(hb)+hx*t; return hull([q for q in cut(p,hx,True) if (q-p).length<.34 and q.y>1.2],hx)
nose=headcut(.36); strap(hull(nose,hx),hx,.028,.009); brow=headcut(.10); 
top=V((0,.35,1)).normalized(); 
cheek=headcut(.05); strap(hull(cheek,hx),hx,.026,.009)
def surf(p): q=bvh.find_nearest(p); return q[0]+q[1]*.012,q[1]
for s in (1,-1):
    a=max((p for p in cheek if p.x*s>0),key=lambda p:p.x*s); b=max((p for p in nose if p.x*s>0),key=lambda p:p.x*s); L=[surf(a.lerp(b,t/9))[0] for t in range(10)]; strap(L,hx.cross(V((1,0,0))),.024,.008,LEA,False,10,.0); ball(surf(b)[0],.022,BRASS,.5); ball(surf(a)[0],.022,BRASS,.5)
    e=G(D['Sphere' if s<0 else 'Sphere'].matrix_world.translation); e=V((s*abs(e.x),e.y,e.z)); q,n=surf(e-hx*.03); n=(n+V((s,0,0))).normalized(); f=hx.cross(n).normalized(); P=[];  # blinker, standing off the eye
    for j in range(7):
        for i in range(7): u,v=(i/6-.5)*2,(j/6-.5)*2; P.append(q+n*(.035+.012*(1-u*u)*(1-v*v)+.02*max(0,u))+hx*u*.062*(1-.25*v*v)+f*v*.058)
    Q=[(j*7+i,j*7+i+1,(j+1)*7+i+1,(j+1)*7+i) for j in range(6) for i in range(6)]; add(P,[n]*49,Q,LEA,[(2,1),(0,0),(0,0),(0,0)]); add([p-n*.006 for p in P],[-n]*49,[t[::-1] for t in Q],LEA,[(2,1),(0,0),(0,0),(0,0)]); ball(q+n*.052,.013,BRASS,.6,1,1,[(2,1),(0,0),(0,0),(0,0)])
for j,p in enumerate(R):      # sleigh bells along the lower half of the collar
    if j%4==0 and p.y<1.35: d=(p-sum(R,V())/len(R)).normalized(); ball(p+d*.1+no2*.03,.026)
for j,p in enumerate(resample(sorted_run(girth,lambda p:p.y>1.5),False,7)): ball(p+(p-V((0,1.2,p.z))).normalized()*.055,.022)
e=G(D['Sphere'].matrix_world.translation); [ball(V((s*(abs(e.x)-.004),e.y,e.z)),.185*S*.98,4,1,1,1,[(2,1),(0,0),(0,0),(0,0)]) for s in (1,-1)]
P=[c for v in tk['p'] for c in v]; b=lambda f,a:base64.b64encode(struct.pack('<%d%s'%(len(a),f),*a)).decode(); wq=[]
for w in tk['w']: q=[round(x*255) for _,x in w]; q[0]+=255-sum(q); wq+=q
kit['tack']=dict(n=len(tk['p']),p=b('h',[round(c*12000) for c in P]),m=b('b',[round(c*127) for v in tk['m'] for c in v]),c=b('B',tk['c']),b=b('B',[x for w in tk['w'] for x,_ in w]),w=b('B',wq),i=b('H',tk['i']))
e=G(D['Sphere'].matrix_world.translation); kit['eye']=[abs(e.x),e.y,e.z,.185*S]; print('tack',kit['tack']['n'],len(tk['i'])//3,'eye',kit['eye'])
json.dump(kit,open(out,'w')); print('WROTE',out)

# pictures: coat with its creases darkened, bumps, and hair with its cut-out shape
import numpy as np
from os.path import dirname, join
def px(n,size):
    i=bpy.data.images[n].copy(); i.scale(size,size); a=np.empty(size*size*4,np.float32); i.pixels.foreach_get(a); return a.reshape(-1,4)
def save(a,size,name,q,alpha=False):
    i=bpy.data.images.new(name,size,size,alpha=alpha); i.alpha_mode='CHANNEL_PACKED'; i.pixels.foreach_set(a.ravel()); r=bpy.context.scene.render.image_settings; r.file_format='WEBP'; r.color_mode='RGBA' if alpha else 'RGB'; r.quality=q; bpy.context.scene.view_settings.view_transform='Raw' if False else bpy.context.scene.view_settings.view_transform
    i.filepath_raw=join(dirname(out),name+'.webp'); i.file_format='WEBP'; i.save(quality=q)
for size,t in ((1024,''),(512,'-s')):
    c=px('HorseMain4k00.png',size); ao=px('HorseMain4k00AO00.png',size); c[:,:3]*=.35+.65*ao[:,:3]; c[:,3]=1; save(c,size,'horse-c'+t,84); n=px([i.name for i in bpy.data.images if i.name.startswith('HorseMain4k00Norm')][0],size); n[:,3]=1; save(n,size,'horse-n'+t,84); save(px('Hair12Main2k.png',size),size,'horse-h'+t,80,True)
