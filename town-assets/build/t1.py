import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mh import *
clear(); out=sys.argv[-1]
for g,x,cl in ((1,-.5,CLO+'/toigo_male_double-breasted_suit/toigo_male_double-breasted_suit.mhclo'),(0,.5,CLO+'/toigo_female_suit/toigo_female_suit.mhclo')):
    b=curl(base(gender=g,age=.5)); R,k,bot=rest_of(b); print(R.round(3).tolist()); M=pose_matrices(b,R,k,bot); p=posed(b,BW,M); body=set(group('body').tolist())
    bf=[(f,t) for f,t in zip(BF,BFT) if f[0] in body]; o=mesh('b',p,[f for f,_ in bf],BT,[t for _,t in bf]); o.location.x=x; paint(o,SYS+('/skins/young_caucasian_male/young_lightskinned_male_diffuse.png' if g else '/skins/young_caucasian_female/young_lightskinned_female_diffuse.png'))
    c=Fit(cl); q=c.on(b); w=weights_for(q,b[:13380],BW[:13380]); r=posed(q,w,M); print(c.name,len(q),'faces',len(c.f), r.min(0),r.max(0)); o=mesh('c',r,c.f,c.t,c.ft); o.location.x=x; d=os.path.dirname(cl); im=[f for f in os.listdir(d) if f.endswith('.png')]; print(im); paint(o,d+'/'+[f for f in im if f in('DB-suit.png','MHSuitsFem-diff.png')][0],nor=(d+'/DB-suit-norm.png') if g else None)
shot(out,(0,.9,0),4.2,20,size=(1000,1000))
