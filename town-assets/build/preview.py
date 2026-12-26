import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mh import *
import base64
a=sys.argv[sys.argv.index('--')+1:]; K=json.load(open(a[0]+'/kit.json')); D=lambda s,t:np.frombuffer(base64.b64decode(s),t); hexc=lambda h:np.array([(int(h[i:i+2],16)/255)**2.2 for i in (1,3,5)])
def person(pieces,cols,lod,x):
    n0=0; 
    for q in pieces:
        L=K['pieces'][q][lod]
        if not L: continue
        p=D(L['p'],'<i2').reshape(-1,3)/12000; t=D(L['i'],'<u2').reshape(-1,3); s=D(L['s'],'u1'); sh=D(L['a'],'u1')/255/.8; T=np.array([hexc(cols.get(n,'#888888')) for n in K['slots']]); o=mesh(q,p,t.tolist(),col=T[s]*sh[:,None]); nn=D(L['m'],'i1').reshape(-1,3)/127.; o.data.normals_split_custom_set_from_vertices(np.stack([nn[:,0],-nn[:,2],nn[:,1]],1).tolist()); o.location.x=x; paint(o,attr=True); o.data.materials[0].use_backface_culling=False
clear(); M=dict(coat='#2b3040',vest='#7a2a24',shirt='#e8e2d4',cravat='#efe9dc',legs='#4a4640',boots='#17120f',gloves='#c98f6c',brass='#d8b050',trim='#c8b890',shawl='#7a2a30',skirt='#2c3c70',apron='#d9d3c4'); F=dict(M,coat='#24483c',skirt='#24483c',boots='#222222')
m=['m_shirt_sb','m_coat_sb','m_buttons_sb','m_legs','m_boots','m_cravat','m_hands']; f=['f_bodice','f_shirt','f_cameo','f_buttons','f_skirt','f_skirt_band','f_hands']
S=[(m+['m_tails'],M,0),(['m_coat_db','m_shirt_db','m_buttons_db','m_legs','m_boots','m_cravat','m_hands','m_great','m_cape'],dict(M,coat='#3a2e26'),0),(m,dict(M,coat='#4a3828'),0),(f,F,0),(f+['f_shawl'],dict(F,coat='#6b1a24',skirt='#4a3a30'),0),(f+['f_cloak'],F,0),(f+['f_apron'],dict(F,coat='#4a5260'),0),(m+['m_tails'],M,1),(f+['f_shawl'],F,1),(m+['m_tails'],M,2),(f+['f_shawl'],F,2)]
for i,(q,c,l) in enumerate(S): person(q,c,l,(i-5)*.98)
y=float(a[2]) if len(a)>2 else 20; shot(a[1],(0,.8,0),15,y,3,(1900,420),lens=48)
