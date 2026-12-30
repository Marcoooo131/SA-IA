# bureau.py vue largeur hauteur échantillons [aube] : le bureau de nuit en haut de la ville. Chaque lumière sort sur sa propre image.
import bpy,math,os,sys,json,random,numpy as np
from mathutils import Vector,Matrix,Euler
from bpy_extras.object_utils import world_to_camera_view as W2C
VUE,RW,RH,SPP=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]); AUBE='aube' in sys.argv; random.seed(3)
GROS=next((a.split('=')[1].split(',') for a in sys.argv if a.startswith('gros=')),None)   # gros=nom,x,y,w,h : un gros plan, en % de la photo ; largeur et hauteur sont celles de la photo entière à cette finesse
D=os.path.join(os.environ.get('DECOR_TRAVAIL','travail'),'')
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'; VL=S.view_layers[0]
for g in ('ville','lampe','ecran','appel','mur'): VL.lightgroups.add(name=g)
# ---------- matières
def mat(n,base=(.5,.5,.5),rough=.5,metal=0,**k):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*base,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    for a,v in k.items(): b.inputs[a.replace('_',' ')].default_value=v
    return m
def P(m): return m.node_tree.nodes['Principled BSDF']
def noise_rough(m,lo,hi,scale=(1,1,1),det=6,bump=0,coord='Object'):
    N,L=m.node_tree.nodes,m.node_tree.links; c=N.new('ShaderNodeTexCoord'); mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=scale; t=N.new('ShaderNodeTexNoise'); t.inputs['Detail'].default_value=det; r=N.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value=.3; r.inputs['From Max'].default_value=.7; r.inputs['To Min'].default_value=lo; r.inputs['To Max'].default_value=hi
    L.new(c.outputs[coord],mp.inputs[0]); L.new(mp.outputs[0],t.inputs[0]); L.new(t.outputs[0],r.inputs[0]); L.new(r.outputs[0],P(m).inputs['Roughness'])
    if bump: b=N.new('ShaderNodeBump'); b.inputs['Strength'].default_value=bump; b.inputs['Distance'].default_value=.002; L.new(t.outputs[0],b.inputs['Height']); L.new(b.outputs[0],P(m).inputs['Normal'])
def emit(n,col,s):
    m=bpy.data.materials.new(n); m.use_nodes=True; N=m.node_tree.nodes; N.clear(); e=N.new('ShaderNodeEmission'); e.inputs[0].default_value=(*col,1); e.inputs[1].default_value=s; o=N.new('ShaderNodeOutputMaterial'); m.node_tree.links.new(e.outputs[0],o.inputs[0]); return m
def ecran(n,path,s,rough=.08):
    m=mat(n,(.004,.004,.005),rough); N,L=m.node_tree.nodes,m.node_tree.links; t=N.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(path); t.extension='EXTEND'; L.new(t.outputs[0],P(m).inputs['Emission Color']); P(m).inputs['Emission Strength'].default_value=s; return m
noir=mat('satin',(.013,.0135,.015),.3,Coat_Weight=.25,Coat_Roughness=.12); noise_rough(noir,.24,.262,(5,5,5),2,0)
alu=mat('alu',(.70,.70,.72),.26,1,Anisotropic=.75); noise_rough(alu,.2,.36,(3,3,260),3,.02)
alux=mat('alux',(.70,.70,.72),.26,1,Anisotropic=.7); noise_rough(alux,.2,.36,(3,260,3),3,.02)
sombre=mat('anod',(.05,.052,.056),.34,1); caou=mat('caou',(.01,.01,.01),.75)
bois=mat('noyer',(.050,.030,.020),.42); noise_rough(bois,.32,.6,(40,40,2.2),6,.12)
sol=mat('sol',(.020,.020,.022),.2); noise_rough(sol,.13,.24,(.9,.9,.9),5,0)
mur=mat('mur',(.028,.028,.031),.7); cer=mat('cer',(.026,.026,.028),.22,Coat_Weight=.5); papier=mat('cuir',(.035,.030,.028),.55); noise_rough(papier,.45,.65,(300,300,300),2,.25)
# ---------- formes
def add(me,m,loc=(0,0,0),rot=(0,0,0),smooth=False,group=None):
    o=bpy.data.objects.new(me.name,me); o.location=loc; o.rotation_euler=rot
    if m: me.materials.append(m)
    if smooth: me.shade_smooth()
    if group: o.lightgroup=group
    S.collection.objects.link(o); return o
def boite(w,d,h,m,loc,rot=(0,0,0),r=0,seg=4,group=None):
    me=bpy.data.meshes.new('boite'); a,b,c=w/2,d/2,h/2; me.from_pydata([(x,y,z) for z in(-c,c) for y in(-b,b) for x in(-a,a)],[],[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]); o=add(me,m,loc,rot,group=group)
    if r: q=o.modifiers.new('b','BEVEL'); q.width=r; q.segments=seg; q.limit_method='NONE'; q.harden_normals=False; me.shade_smooth(); w2=o.modifiers.new('wn','WEIGHTED_NORMAL')
    return o
def plaque(w,h,rad,ep,m,loc,rot=(0,0,0),bev=.0008,smooth=True):
    """Plaque à coins arrondis, dressée dans le plan local XY, épaisseur en Z."""
    pts=[]
    for cx,cy,a0 in ((w/2-rad,h/2-rad,0),(-w/2+rad,h/2-rad,90),(-w/2+rad,-h/2+rad,180),(w/2-rad,-h/2+rad,270)):
        for k in range(13): a=math.radians(a0+k*7.5); pts.append((cx+rad*math.cos(a),cy+rad*math.sin(a)))
    n=len(pts); v=[(x,y,-ep/2) for x,y in pts]+[(x,y,ep/2) for x,y in pts]; f=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    me=bpy.data.meshes.new('plaque'); me.from_pydata(v,[],f); o=add(me,m,loc,rot)
    if bev: q=o.modifiers.new('b','BEVEL'); q.width=bev; q.segments=3; q.limit_method='ANGLE'; q.angle_limit=math.radians(50); me.shade_smooth(); o.modifiers.new('wn','WEIGHTED_NORMAL')
    return o
def rect(w,h,m,loc,rot=(0,0,0),group=None,uv=True):
    me=bpy.data.meshes.new('rect'); me.from_pydata([(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],[],[(0,1,2,3)]); u=me.uv_layers.new(); 
    for i,c in enumerate(((0,0),(1,0),(1,1),(0,1))): u.data[i].uv=c
    return add(me,m,loc,rot,group=group)
def rot_solide(prof,m,loc,n=96):
    v=[(r*math.cos(2*math.pi*k/n),r*math.sin(2*math.pi*k/n),z) for r,z in prof for k in range(n)]; f=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for i in range(len(prof)-1) for k in range(n)]
    me=bpy.data.meshes.new('tour'); me.from_pydata(v,[],f); return add(me,m,loc,smooth=True)
def tube(pts,rad,m,loc,cyclic=False,res=24,group=None):
    c=bpy.data.curves.new('tube','CURVE'); c.dimensions='3D'; c.bevel_depth=rad; c.bevel_resolution=10; c.use_fill_caps=True; s=c.splines.new('POLY'); s.points.add(len(pts)-1)
    for p,q in zip(s.points,pts): p.co=(*q,1)
    s.use_cyclic_u=cyclic; s.use_smooth=True; c.materials.append(m); o=bpy.data.objects.new('tube',c); o.location=loc
    if group: o.lightgroup=group
    S.collection.objects.link(o); return o
def groupe(objs,loc,rot):
    e=bpy.data.objects.new('g',None); S.collection.objects.link(e)
    for o in objs: o.parent=e
    e.location=loc; e.rotation_euler=rot; return e
# ---------- la pièce
Y=4.2
rect(16,14,sol,(1,1,0)); rect(16,14,mur,(1,1,3.05),(math.pi,0,0)); rect(16,3.2,mur,(1,-4.2,1.5),(math.pi/2,0,math.pi)); rect(12,3.2,mur,(-5.6,1,1.5),(math.pi/2,0,math.pi/2))
for x in (-4.7,-2.95,-1.2,.55,2.3,4.05): boite(.05,.11,3.05,sombre,(x,Y,1.52),r=.004)
boite(12,.11,.05,sombre,(0,Y,.08),r=.004); boite(12,.13,.16,sombre,(0,Y,2.98),r=.004); boite(12,.3,.06,noir,(0,Y-.1,.03))
vm=bpy.data.materials.new('ville'); vm.use_nodes=True; N,L=vm.node_tree.nodes,vm.node_tree.links; N.clear(); t=N.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(D+('aube' if AUBE else 'nuit')+'.exr'); t.extension='EXTEND'; e=N.new('ShaderNodeEmission'); e.inputs[1].default_value=1.25 if AUBE else 1.0; o=N.new('ShaderNodeOutputMaterial'); L.new(t.outputs[0],e.inputs[0]); L.new(e.outputs[0],o.inputs[0])
rect(33,16.5,vm,(-.2,20,1.55),(math.pi/2,0,0),'ville')
PLAQUE=next((a.split('=')[1].split(',') for a in sys.argv if a.startswith('plaque=')),None)   # plaque=fichier,u0,v0,u1,v1 : la même ville, plus fine, devant ; la mise au point se fait alors sur elle
if PLAQUE:
    a,bq,cq,dq=[float(v) for v in PLAQUE[1:]]; vp=vm.copy(); vp.node_tree.nodes['Image Texture'].image=bpy.data.images.load(D+PLAQUE[0]); rect(33*(cq-a),16.5*(dq-bq),vp,(-.2+((a+cq)/2-.5)*33,19.98,1.55+(.5-(bq+dq)/2)*16.5),(math.pi/2,0,0),'ville')
gl=bpy.data.materials.new('vitre'); gl.use_nodes=True; N,L=gl.node_tree.nodes,gl.node_tree.links; N.clear(); tr=N.new('ShaderNodeBsdfTransparent'); gs=N.new('ShaderNodeBsdfGlossy'); gs.inputs['Roughness'].default_value=.0; fr=N.new('ShaderNodeFresnel'); fr.inputs[0].default_value=1.38; mx=N.new('ShaderNodeMixShader'); o=N.new('ShaderNodeOutputMaterial'); L.new(fr.outputs[0],mx.inputs[0]); L.new(tr.outputs[0],mx.inputs[1]); L.new(gs.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],o.inputs[0])
# (la vitre n'est pas modélisée : ses reflets montraient les projecteurs)
# claustra de noyer et ligne de lumière
for i in range(54): boite(.034,.05,3.0,bois,(2.36,Y-.12-i*.075,1.5),(0,0,math.pi/2),r=.003,seg=2)
rect(6,3.1,mur,(2.45,1.4,1.5),(math.pi/2,0,-math.pi/2))
chaud=emit('led',(1,.62,.32),9 if not AUBE else 3); boite(.012,4.2,.012,chaud,(2.41,2.0,2.93),group='mur'); boite(.012,4.2,.012,chaud,(2.41,2.0,.05),group='mur')
if VUE!='table': boite(3.4,.018,.006,emit('led2',(1,.70,.45),7 if not AUBE else 2),(1.1,1.35,3.045),group='mur')
# ---------- le bureau
dz=.74; bx,by=1.02,1.32
boite(2.3,.92,.034,noir,(bx,by,dz-.017),r=.006,seg=5); boite(2.302,.922,.007,alu,(bx,by,dz-.0395),r=.0015); boite(.03,.74,.69,alu,(bx-1.0,by,.35),r=.004); boite(.03,.74,.69,alu,(bx+1.0,by,.35),r=.004)
# ---------- la lampe : le logo, posé sur le bureau (repère 32×32 du logo, 1 unité = K)
K=.0172 if not(VUE=='tel' and RW>RH) else .0128; LX,LY=(.16,1.40); u=lambda x,y:((x-6.5)*K,0,(23.5-y)*K); base=dz+.014; zc=base+3*K-.004
if VUE=='tel': LX,LY=(.545,1.74) if RW>RH else (.505,1.60)
if VUE=='table': LX,LY=.22,1.50
bez=lambda t:tuple((1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d for a,b,c,d in zip(u(6.5,23.5),u(13.5,23.5),u(12,10),u(19.6,10)))
tige=[bez(i/60) for i in range(61)]; LR=(0,0,math.radians(-14))
ambre=bpy.data.materials.new('ambre'); ambre.use_nodes=True; N,L=ambre.node_tree.nodes,ambre.node_tree.links; N.clear(); e=N.new('ShaderNodeEmission'); lw=N.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value=.35; rp=N.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].color=(1,.27,.035,1); rp.color_ramp.elements[1].color=(1,.10,.005,1); e.inputs[1].default_value=(8 if not AUBE else 5); g=N.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value=.08; f=N.new('ShaderNodeFresnel'); mx=N.new('ShaderNodeMixShader'); o=N.new('ShaderNodeOutputMaterial'); L.new(lw.outputs[1],rp.inputs[0]); L.new(rp.outputs[0],e.inputs[0]); L.new(f.outputs[0],mx.inputs[0]); L.new(e.outputs[0],mx.inputs[1]); L.new(g.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],o.inputs[0])
sm=bpy.data.meshes.new('boule'); import bmesh; bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=96,v_segments=64,radius=3*K); bm.to_mesh(sm); boule=add(sm,ambre,(0,0,0),smooth=True,group='lampe')
tg=tube(tige,1.2*K,alu,(0,0,0)); cx,_,cz=u(24.1,10)
an=[(cx+4.5*K*math.cos(a),0,cz+4.5*K*math.sin(a)) for a in np.linspace(0,2*math.pi,121)[:-1]]; ann=tube(an,1.2*K,alu,(0,0,0),True)
li=[(cx+3.32*K*math.cos(a),0,cz+3.32*K*math.sin(a)) for a in np.linspace(0,2*math.pi,121)[:-1]]; led=tube(li,.16*K,emit('fil',(1,.80,.58),42 if not AUBE else 8),(0,0,0),True,group='lampe')
G=groupe([boule,tg,ann,led],(LX,LY,zc),LR); rot_solide([(0,0),(.056,0),(.058,.002),(.058,.012),(.056,.014),(0,.014)],alu,(LX,LY,dz))
# ---------- l'écran
if VUE in('large','portrait','tel'):
    MX,MY,MR=1.28,1.56,math.radians(-9); q=[]
    if VUE=='portrait': MX,MY,MR=1.06,1.56,math.radians(-7)
    q.append(plaque(.632,.367,.012,.011,sombre,(0,0,.235),(math.pi/2,0,0))); q.append(plaque(.612,.3445,.004,.0008,ecran('moniteur',os.path.join(os.path.dirname(os.path.abspath(__file__)),'ecran.jpg'),2.1 if not AUBE else 1.1),(0,-.0062,.2365),(math.pi/2,0,0),0)); me=q[-1].data; uv=me.uv_layers.new()
    for l in me.loops: v=me.vertices[l.vertex_index].co; uv.data[l.index].uv=(v.x/.612+.5,v.y/.3445+.5)
    q[-1].lightgroup='ecran'; moniteur=q[-1]; q.append(boite(.05,.012,.2,alu,(0,.03,.11),r=.003)); q.append(plaque(.2,.16,.012,.008,alu,(0,.03,.004))); groupe(q,(MX,MY,dz),(0,0,MR))
    k=[boite(.30,.115,.007,alux,(0,0,.0045),r=.003)]+[boite(.0165,.0165,.0032,caou,(-.13+c*.0188+(r%2)*.004,.042-r*.0205,.009),r=.0014,seg=2) for r in range(5) for c in range(14)]
    if VUE!='tel': groupe(k,(MX-.03,1.13,dz),(0,0,MR*.6))
    if VUE!='tel': plaque(.15,.215,.006,.016,papier,(MX+.46,1.14,dz+.008),(0,0,math.radians(9))); tube([(0,0,0),(.0,.135,0)],.0042,alu,(MX+.44,1.07,dz+.021)); rot_solide([(0,.002),(.030,.002),(.036,.010),(.039,.080),(.0385,.082),(.0365,.080),(.034,.012),(0,.010)],cer,(MX+.52,1.44,dz))
if VUE=='table': rot_solide([(0,.002),(.030,.002),(.036,.010),(.039,.080),(.0385,.082),(.0365,.080),(.034,.012),(0,.010)],cer,(1.62,1.60,dz)); tube([(0,0,0),(.03,.135,0)],.0042,alu,(1.66,1.05,dz+.0045))
# ---------- le téléphone, sur son support
pw,ph,pe=.0715,.1525,.0080
corps=plaque(pw,ph,.0125,pe,sombre,(0,0,0),bev=.0014); cadre=plaque(pw-.0016,ph-.0016,.0118,.0006,mat('verre',(.003,.003,.0035),.03,Coat_Weight=1),(0,0,pe/2+.0001),bev=0)
sw,sh=pw-.0052,ph-.0052; dalle=plaque(sw,sh,.0100,.0002,ecran('dalle',D+('appel.png' if VUE!='tel' else 'blanc.png'),5.0 if VUE!='tel' else 2.2,.03),(0,0,pe/2+.0006),bev=0); me=dalle.data; uv=me.uv_layers.new(); dalle.lightgroup='appel'
for l in me.loops: v=me.vertices[l.vertex_index].co; uv.data[l.index].uv=(v.x/sw+.5,v.y/sh+.5)
tilt=math.radians(68); TX,TY,TR={'large':(.72,1.10,-6),'portrait':(.52,1.08,-4),'tel':(.60,1.16,-7) if RW>RH else (.60,1.16,-4),'table':(9,9,0)}[VUE]
tel=groupe([corps,cadre,dalle],(TX,TY,dz+.012+ph/2*math.sin(tilt)),(tilt,0,math.radians(TR)))
dock=groupe([boite(.062,.050,.010,alu,(0,.004,.005),r=.003),boite(.05,.006,.075,alu,(0,.026,.040),(math.radians(-22),0,0),r=.002),boite(.05,.006,.010,alu,(0,-.012,.013),(math.radians(-22),0,0),r=.002)],(TX,TY,dz),(0,0,math.radians(TR)))
# ---------- lumière d'appoint très faible, et soleil de l'aube
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.62,1,1) if not AUBE else (1,.8,.62,1); w.node_tree.nodes['Background'].inputs[1].default_value=.0; w.lightgroup='ville'
def zone(sx,sy,p,col,loc,rot,g):
    l=bpy.data.lights.new('z','AREA'); l.shape='RECTANGLE'; l.size,l.size_y,l.energy=sx,sy,p; l.color=col; o=bpy.data.objects.new('z',l); o.location=loc; o.rotation_euler=rot; o.lightgroup=g; o.visible_camera=False; S.collection.objects.link(o); return o
zone(1.6,1.6,30 if not AUBE else 8,(1,.80,.62),(-1.0,-.6,2.95),(math.radians(28),math.radians(-24),0),'mur')
if VUE!='table': zone(.35,2.6,22 if not AUBE else 6,(1,.72,.48),(2.0,2.6,2.9),(math.radians(-30),math.radians(26),0),'mur')
zone(10,2.6,26 if not AUBE else 420,(.55,.66,1) if not AUBE else (1,.66,.40),(0,Y+.3,1.7),(math.radians(-90),0,0),'ville')
if AUBE:
    sl=bpy.data.lights.new('s','SUN'); sl.energy=7; sl.angle=math.radians(1.2); sl.color=(1,.60,.30); so=bpy.data.objects.new('s',sl); so.rotation_euler=(math.radians(-81),0,math.radians(-13)); so.lightgroup='ville'; S.collection.objects.link(so)
# ---------- caméras
cam=bpy.data.cameras.new('c'); C=bpy.data.objects.new('c',cam); S.collection.objects.link(C); S.camera=C; cam.clip_end=100
def vise(loc,cible,lens,foc,f,dx=0,dy=0):
    C.location=loc; C.rotation_euler=(Vector(cible)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); cam.lens=lens; cam.shift_x,cam.shift_y=dx,dy; cam.dof.use_dof=True; cam.dof.focus_distance=foc; cam.dof.aperture_fstop=f; cam.dof.aperture_blades=9
if VUE=='large': cam.sensor_width=36; vise((.56,-1.30,1.24),(.62,1.5,1.02),33,2.6,4.0,-.125,.01)
if VUE=='portrait': cam.sensor_fit='HORIZONTAL'; vise((.56,-1.15,1.22),(.56,1.5,1.05),46,2.4,4.0,0,.285)
if VUE=='tel': cam.sensor_fit='HORIZONTAL'; vise((.57,.56,.885),(.60,1.16,.842),(61 if RW>RH else 41),.60,2.6,(-.195 if RW>RH else 0),(-.012 if RW>RH else .045))
if VUE=='tel' and RW<RH: cam.sensor_width=9; cam.sensor_fit='HORIZONTAL'
if VUE=='table': vise((.98,.36,1.62),(.98,1.26,.74),32,1.2,5.6)
S.render.resolution_x,S.render.resolution_y=RW,RH
if PLAQUE: cam.dof.focus_distance=21
if GROS: gx,gy,gw,gh=[float(v)/100 for v in GROS[1:]]; S.render.use_border=S.render.use_crop_to_border=True; S.render.border_min_x,S.render.border_max_x,S.render.border_min_y,S.render.border_max_y=gx,gx+gw,1-gy-gh,1-gy
S.cycles.samples=SPP; S.cycles.use_adaptive_sampling=True; S.cycles.adaptive_threshold=.012; S.cycles.max_bounces=7; S.cycles.diffuse_bounces=3; S.cycles.glossy_bounces=5; S.cycles.transparent_max_bounces=8; S.cycles.sample_clamp_indirect=6; S.cycles.caustics_reflective=False; S.cycles.caustics_refractive=False; S.cycles.use_denoising=False; S.cycles.use_light_tree=True
VL.cycles.denoising_store_passes=True; S.render.use_compositing=True
# ---------- nettoyage du grain, lumière par lumière
g=bpy.data.node_groups.new('c','CompositorNodeTree'); S.compositing_node_group=g; r=g.nodes.new('CompositorNodeRLayers'); fo=g.nodes.new('CompositorNodeOutputFile'); nom=f"{VUE}{'_aube' if AUBE else ''}{'_p' if RW<RH else ''}"; fo.directory=D+'out/'; nom+=f'-{GROS[0]}' if GROS else ''; fo.file_name=nom+'_'; fo.format.media_type='MULTI_LAYER_IMAGE'; fo.format.file_format='OPEN_EXR_MULTILAYER'; fo.format.color_depth='16'
outs={x.name:x for x in r.outputs}
def sortie(n,src,den=True):
    fo.file_output_items.new('RGBA' if den else 'FLOAT',n)
    if den: d=g.nodes.new('CompositorNodeDenoise'); g.links.new(src,d.inputs['Image']); g.links.new(outs['Denoising Albedo'],d.inputs['Albedo']); g.links.new(outs['Denoising Normal'],d.inputs['Normal']); src=d.outputs[0]
    g.links.new(src,fo.inputs[n])
for k in ('ville','lampe','ecran','appel','mur'): sortie(k,outs['Combined_'+k])
sortie('prof',outs['Denoising Depth'],False)
bpy.context.view_layer.update()
def px(o,co): v=W2C(S,C,o.matrix_world@Vector(co)); return [round(v.x,5),round(1-v.y,5)]
info={'dalle':[px(dalle,(x*sw/2,y*sh/2,.0001)) for x,y in((-1,1),(1,1),(1,-1),(-1,-1))],'ratio':sh/sw,'boule':px(boule,(0,0,0)),'anneau':px(ann,(cx,0,cz)),'trou':abs(px(ann,(cx+3.2*K,0,cz))[0]-px(ann,(cx,0,cz))[0]),'pc':[px(moniteur,(x*.306,y*.17225,.0004)) for x,y in((-1,1),(1,1),(1,-1),(-1,-1))] if VUE!='table' else None,'bouleR':abs(px(boule,(3*K,0,0))[0]-px(boule,(0,0,0))[0])}
json.dump(info,open(D+'out/'+nom+'.json','w'))
import time; t=time.time(); bpy.ops.render.render(); print(nom,round(time.time()-t),'s',info)
