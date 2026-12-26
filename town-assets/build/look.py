# Quick look at MakeHuman people in the suits we have. Run: Blender -b -P look.py -- out.png
import bpy,sys,os,math
sys.path.insert(0,os.path.dirname(__file__))
from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
from bl_ext.user_default.mpfb.services.targetservice import TargetService as T
A=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def human(g,age,suit,skin,hair,x):
    d=T.get_default_macro_info_dict(); d.update(gender=g,age=age,muscle=.55,weight=.5,height=.5,proportions=.6); d['race']=dict(asian=0,caucasian=1,african=0)
    b=H.create_human(macro_detail_dict=d,scale=.1); print('dims',b.dimensions[:],len(b.data.vertices))
    H.set_character_skin(f'{A}/system/x/skins/{skin}/{skin}.mhmat',b,skin_type='MAKESKIN')
    for f,k in [(f'{A}/{suit}','Clothes'),(f'{A}/system/x/hair/{hair}/{hair}.mhclo','Hair'),(f'{A}/system/x/eyes/high-poly/high-poly.mhclo','Eyes'),(f'{A}/system/x/eyebrows/eyebrow001/eyebrow001.mhclo','Eyebrows')]:
        o=H.add_mhclo_asset(f,b,asset_type=k,subdiv_levels=0,set_up_rigging=False); o.location.x=x; print(k,o.name,len(o.data.vertices),[m.name for m in o.data.materials])
    b.location.x=x
S='suits/x/clothes/'
human(1,.85,S+'toigo_male_double-breasted_suit/toigo_male_double-breasted_suit.mhclo','old_caucasian_male','short02',-1.8)
human(1,.5,'system/x/clothes/male_elegantsuit01/male_elegantsuit01.mhclo','young_caucasian_male','short04',-.6)
human(0,.5,'system/x/clothes/female_elegantsuit01/female_elegantsuit01.mhclo','young_caucasian_female','ponytail01',.6)
human(0,.19,S+'toigo_female_suit/toigo_female_suit.mhclo','young_caucasian_female2','braid01',1.8)
s=bpy.context.scene; c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); s.collection.objects.link(co); co.location=(0,-6.2,1.2); co.rotation_euler=(math.radians(88),0,0); c.lens=50; s.camera=co
for l,p,e in [('SUN',(3,-4,5),3),('SUN',(-4,-3,2),1.2)]:
    L=bpy.data.lights.new('l',l); L.energy=e; o=bpy.data.objects.new('l',L); s.collection.objects.link(o); o.location=p; from mathutils import Vector; o.rotation_euler=(-Vector(p)).to_track_quat('-Z','Y').to_euler()
s.render.resolution_x=1400; s.render.resolution_y=640; s.render.filepath=sys.argv[-1]; bpy.ops.render.render(write_still=True)
