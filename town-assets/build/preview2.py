import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mh import *
import base64
a=sys.argv[sys.argv.index('--')+1:]; K=json.load(open(a[0]+'/kit.json')); D=lambda s,t:np.frombuffer(base64.b64decode(s),t); H=K['head']; clear(); SKW={}
v=D(H['v'],'<u2'); uv=D(H['uv'],'<u2').reshape(-1,2)/65535.; uv=np.c_[uv[:,0],1-uv[:,1]]; t=D(H['t'],'<u2').reshape(-1,3); kind=D(H['kind'],'u1')
def png(n):
    i=bpy.data.images.load(f"{a[0]}/{n}.webp",check_existing=True); return f"{a[0]}/{n}.webp"
names=list(K['faces']); per=10
hairs={'scrooge':'sleek','m1':'short','m2':'sleek','m3':'fringe','m4':'short','m5':'sleek','m6':'fringe','m7':'sleek','m8':'short','b1':'fringe','b2':'short','g1':'long','g2':'long'}
for i,n in enumerate(names):
    F=K['faces'][n]; p=D(F['p'],'<i2').reshape(-1,3)/24000.; col=i%per; row=i//per; off=np.array([(col-per/2+.5)*.29,-row*.36,0]); m=len(a)>2 and a[2]
    if m: d=H['morphs'][m]; p=p.copy(); p[D(d['i'],'<u2')]+=D(d['d'],'<i2').reshape(-1,3)/24000.
    o=mesh(n,p[v]+off,t.tolist(),uv,t.tolist()); paint(o,png('skin-'+F['skin']))
    for e in F['eye']:
        c=np.array(e[:3]); r=e[3]; g=[]; N=16
        P=np.array([[np.sin(np.pi*j/N)*np.sin(2*np.pi*k/N)*r,np.sin(np.pi*j/N)*np.cos(2*np.pi*k/N)*r,np.cos(np.pi*j/N)*r] for j in range(N+1) for k in range(N)])+c+off; f=[[j*N+k,(j+1)*N+k,(j+1)*N+(k+1)%N,j*N+(k+1)%N] for j in range(N) for k in range(N)]; cc=np.array([[.05,.03,.02] if j<=2 else [.02,.1,.15] if j<=4 and 0 else [.18,.09,.04] if j<=3 else [.75,.72,.68] for j in range(N+1) for k in range(N)]); o=mesh('e',P,f,col=cc); paint(o,attr=True)
    for d in (H['hair'][hairs.get(n,'tied')],H['brows'][['001','006','009'][i%3]],H['lash']):
        I=D(d['I'],'<u2').reshape(-1,3); k=D(d['K'],'u1').reshape(-1,3)/255.; q=(p[I]*k[...,None]).sum(1)/k.sum(1,keepdims=True)+D(d['o'],'<i2').reshape(-1,3)/24000.; u=D(d['uv'],'<u2').reshape(-1,2)/65535.; f=D(d['t'],'<u2').reshape(-1,3).tolist(); o=mesh('h',q+off,f,np.c_[u[:,0],1-u[:,1]],f); paint(o,png('hair'),alpha=True)
        nt=o.data.materials[0].node_tree; mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; tx=[x for x in nt.nodes if x.type=='TEX_IMAGE'][0]; nt.links.new(tx.outputs[0],mx.inputs[6]); mx.inputs[7].default_value=(.35,.2,.1,1) if n not in('scrooge','m7','f5') else (1,1,.95,1); nt.links.new(mx.outputs[2],nt.nodes['Principled BSDF'].inputs['Base Color'])
shot(a[1],(0,-.1,0),5.2,14,2,(1900,560),lens=62)
