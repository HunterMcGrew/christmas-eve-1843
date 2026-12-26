import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mh import *
b=base(gender=1); R,k,bot=rest_of(b); q=(b-[0,bot,0])*k
hv=set(np.where((q[:13380,1]>1.42)&(abs(q[:13380,0])<.1))[0]); uv=np.array([BT[t] for f,ft in zip(BF,BFT) if all(i in hv for i in f) for t in ft]); print('head verts',len(hv),'faces',sum(all(i in hv for i in f) for f in BF),'uv',uv.min(0),uv.max(0)); h=q[sorted(hv)]; print('face y',h[:,1].max(), 'z',h[:,2].min(),h[:,2].max(),'x',h[:,0].max())
for g in ('helper-l-eye','helper-r-eye','helper-upper-teeth','helper-lower-teeth','helper-tongue'): p=q[group(g)]; print(g,p.min(0).round(4),p.max(0).round(4))
for d in ('eyes/high-poly/high-poly','eyes/low-poly/low-poly','hair/short01/short01','hair/short02/short02','hair/short03/short03','hair/short04/short04','hair/bob01/bob01','hair/ponytail01/ponytail01','hair/braid01/braid01','hair/long01/long01','eyebrows/eyebrow001/eyebrow001','eyebrows/eyebrow006/eyebrow006','eyelashes/eyelashes01/eyelashes01','teeth/teeth_base/teeth_base'):
    c=Fit(f'{SYS}/{d}.mhclo'); p=c.on(q); print(d,len(p),len(c.f),p.min(0).round(3),p.max(0).round(3),'uv',c.t.min(0).round(2),c.t.max(0).round(2))
clear()
for i,(n,x) in enumerate((('short01',-.6),('short02',-.3),('short04',0),('ponytail01',.3),('bob01',.6))):
    o=mesh('h',q,[f for f in BF if f[0] in hv and all(i in hv for i in f)],BT,[t for f,t in zip(BF,BFT) if f[0] in hv and all(i in hv for i in f)]); o.location.x=x; paint(o,SYS+'/skins/middleage_caucasian_male/'+[f for f in os.listdir(SYS+'/skins/middleage_caucasian_male') if f.endswith('.png')][0])
    for d,im in ((f'hair/{n}/{n}',f'hair/{n}/{n}_diffuse.png'),('eyebrows/eyebrow006/eyebrow006','eyebrows/eyebrow006/eyebrow006.png'),('eyelashes/eyelashes01/eyelashes01','eyelashes/eyelashes01/eyelashes01.png'),('eyes/high-poly/high-poly','eyes/materials/brown_eye.png')):
        c=Fit(f'{SYS}/{d}.mhclo'); o=mesh('h',c.on(q),c.f,c.t,c.ft); o.location.x=x; paint(o,f'{SYS}/{im}',alpha='eyes' not in d)
shot(sys.argv[-1],(0,1.6,0),2.2,12,size=(1500,600),lens=60)
