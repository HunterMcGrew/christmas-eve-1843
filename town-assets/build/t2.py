import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mh import *
def comps(n,faces):
    p=list(range(n))
    def f(a):
        while p[a]!=a: p[a]=p[p[a]]; a=p[a]
        return a
    for q in faces:
        for i in q[1:]: p[f(q[0])]=f(i)
    return np.array([f(i) for i in range(n)])
clear(); 
B={g:curl(base(gender=g,age=.5)) for g in (1,0)}
def img(path):
    i=bpy.data.images.load(path); w,h=i.size; return np.array(i.pixels[:],np.float32).reshape(h,w,4)
L=[(1,CLO+'/toigo_male_double-breasted_suit/toigo_male_double-breasted_suit.mhclo','DB-suit.png'),(1,CLO+'/toigo_male_suit_3/toigo_male_suit_3.mhclo','NewSuit3.png'),(1,CLO+'/toigo_suit_with_dinner_jacket/toigo_suit_with_dinner_jacket.mhclo','SuitDinnerJacket.png'),(1,SYS+'/clothes/male_elegantsuit01/male_elegantsuit01.mhclo','male_elegantsuit01_diffuse.png'),(1,SYS+'/clothes/shoes03/shoes03.mhclo',None),(0,CLO+'/toigo_female_suit/toigo_female_suit.mhclo','MHSuitsFem-diff.png'),(1,'/Users/huntermcgrew/Documents/personal-stuff/town-assets/hats/x/clothes/jujube_newsboy_cap/jujube_newsboy_cap.mhclo',None)]
for g,cl,im in L:
    b=B[g]; R,k,bot=rest_of(b); M=pose_matrices(b,R,k,bot); c=Fit(cl); q=posed(c.on(b),weights_for(c.on(b),b[:13380],BW[:13380]),M); C=comps(len(q),c.f); print('##',c.name,len(q))
    if im: I=img(os.path.dirname(cl)+'/'+im); h,w=I.shape[:2]; print('img',w,h)
    uv=np.zeros((len(q),2)); 
    for f,t in zip(c.f,c.ft):
        for a,u in zip(f,t): uv[a]=c.t[u]
    u,n=np.unique(C,return_counts=True)
    for r in u[np.argsort(-n)][:14]:
        m=C==r; col=I[(uv[m,1]%1*(h-1)).astype(int),(uv[m,0]%1*(w-1)).astype(int),:3].mean(0).round(2).tolist() if im else ''; print(m.sum(),'y',q[m][:,1].min().round(2),q[m][:,1].max().round(2),'x',q[m][:,0].min().round(2),q[m][:,0].max().round(2),'z',q[m][:,2].min().round(2),q[m][:,2].max().round(2),'uv',uv[m].min(0).round(2).tolist(),uv[m].max(0).round(2).tolist(),col)
