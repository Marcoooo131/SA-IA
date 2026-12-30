# Ville de nuit vue d'un étage élevé : vrais volumes, fenêtres allumées au hasard, rues éclairées. Sort une image HDR et sa profondeur (32 millions de points : la ville est nette).
import bpy, numpy as np, math, os, sys, random
PRES='pres' in sys.argv   # « pres » : la même ville photographiée de près, pour le zoom vers la fenêtre
random.seed(7); R=np.random.default_rng(7)
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'
def img(n,a):
    h,w=a.shape[:2]; i=bpy.data.images.new(n,w,h,float_buffer=True); b=np.ones((h,w,4),np.float32); b[...,:3]=a[::-1]; i.pixels.foreach_set(b.ravel()); i.pack(); return i
def facade(k):
    cols,rows=32,64; px=8; a=np.zeros((rows*px*2,cols*px,3),np.float32)+np.array([.004,.0045,.006])
    p=[.10,.16,.24,.32,.07,.40][k]; band=k in(3,5)
    for r in range(rows):
        lit_row=R.random()<(.22 if band else .05); tone=R.random()
        for c in range(cols):
            if R.random()<(.9 if lit_row else p):
                t=tone if band else R.random(); col=np.array([1,.58,.26]) if t<.62 else np.array([1,.76,.5]) if t<.86 else np.array([.72,.86,1.]); v=R.lognormal(-.4,.7)*(.7 if band else 1)
                y0,x0=r*px*2+4,c*px+(1 if not band else 0); a[y0:y0+9,x0:x0+(6 if not band else 8)]=col*v
    if 1:   # chaque fenêtre a un cadre et un plafond plus clair que le sol
        a=a.repeat(4,0).repeat(4,1); Y,X=np.mgrid[:a.shape[0],:a.shape[1]]; y=(Y%(px*8)-16)/36; x=(X%(px*4)-(0 if band else 4))/(32 if band else 24)
        g=(1.18-.55*y.clip(0,1))*np.where(np.abs(x-.5)<.045,.22,1)*np.where(np.abs(y-.68)<.02,.45,1); a=(a*np.where(a.max(-1)>.02,g,1)[...,None]).astype(np.float32)
    return a
mats=[]
for k in range(6):
    m=bpy.data.materials.new(f'f{k}'); m.use_nodes=True; N=m.node_tree.nodes; N.clear(); L=m.node_tree.links
    t=N.new('ShaderNodeTexImage'); t.image=img(f'i{k}',facade(k)); t.interpolation='Linear'; e=N.new('ShaderNodeEmission'); e.inputs[1].default_value=1.6; o=N.new('ShaderNodeOutputMaterial'); d=N.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value=(.02,.024,.034,1); ad=N.new('ShaderNodeAddShader')
    L.new(t.outputs[0],e.inputs[0]); L.new(e.outputs[0],ad.inputs[0]); L.new(d.outputs[0],ad.inputs[1]); L.new(ad.outputs[0],o.inputs[0]); mats.append(m)
def flat(n,c,s=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; N=m.node_tree.nodes; N.clear(); o=N.new('ShaderNodeOutputMaterial'); b=N.new('ShaderNodeEmission' if s else 'ShaderNodeBsdfDiffuse'); b.inputs[0].default_value=(*c,1)
    if s: b.inputs[1].default_value=s
    m.node_tree.links.new(b.outputs[0],o.inputs[0]); return m
roof=flat('roof',(.012,.014,.02)); red=flat('red',(1,.14,.06),16); lamp=flat('lamp',(1,.56,.24),4.5); car=flat('car',(1,.86,.7),12); tail=flat('tail',(1,.10,.04),9)
V,Fc,Uv,Mi=[],[],[],[]
def box(x,y,w,d,h,mi):
    b=len(V); 
    for z in (0,h): V.extend([(x-w/2,y-d/2,z),(x+w/2,y-d/2,z),(x+w/2,y+d/2,z),(x-w/2,y+d/2,z)])
    u0,v0=random.random(),random.random(); sc=1/112; vs=1/230
    for a,c,l in ((0,1,w),(1,2,d),(2,3,w),(3,0,d)):
        Fc.append((b+a,b+c,b+c+4,b+a+4)); Uv.extend([(u0,v0),(u0+l*sc,v0),(u0+l*sc,v0+h*vs),(u0,v0+h*vs)]); Mi.append(mi)
    Fc.append((b+4,b+5,b+6,b+7)); Uv.extend([(0,0)]*4); Mi.append(6)
tops=[]
for i in range(-46,47):
    for j in range(0,74):
        x,y=i*46+random.uniform(-5,5),110+j*46+random.uniform(-5,5)
        if i%6==0 or j%7==0: continue
        core=math.exp(-((x-620)/420)**2-((y-1050)/520)**2)+.55*math.exp(-((x+260)/300)**2-((y-1700)/420)**2)
        h=random.lognormvariate(3.0,.42)*(1+core*5.2*random.uniform(.25,1.1))
        if y<420: h=min(h,34+random.random()*22)
        w,d=random.uniform(18,36),random.uniform(18,36); box(x,y,w,d,h,random.choices(range(6),[5,4,3,1+3*core,4,3*core+.2])[0])
        if h>95:
            box(x,y,w*.6,d*.6,h*1.12,random.randrange(6)); tops.append((x,y,h*1.12+3))
me=bpy.data.meshes.new('b'); me.from_pydata(V,[],Fc); ul=me.uv_layers.new(); ul.data.foreach_set('uv',np.array(Uv,np.float32).ravel()); me.polygons.foreach_set('material_index',np.array(Mi)); ob=bpy.data.objects.new('b',me)
for m in (*mats,roof): me.materials.append(m)
S.collection.objects.link(ob)
def dots(pts,mat,s):
    v,f=[],[]
    for x,y,z in pts:
        b=len(v); v+= [(x+a*s,y+c*s,z+e*s) for a,c,e in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1))]; f+=[(b+a,b+c,b+e) for a,c,e in ((0,2,4),(2,1,4),(1,3,4),(3,0,4),(2,0,5),(1,2,5),(3,1,5),(0,3,5))]
    q=bpy.data.meshes.new('d'); q.from_pydata(v,[],f); q.materials.append(mat); S.collection.objects.link(bpy.data.objects.new('d',q))
P=[];C=[];T=[]
for i in range(-46,47):
    if i%6==0:
        for y in np.arange(100,3400,64): P+= [(i*46-9,y,8),(i*46+9,y+13,8)]
        for y in np.arange(100,2600,9): 
            if random.random()<.5: (C if random.random()<.5 else T).append((i*46+random.choice((-4,4)),y+random.uniform(-4,4),1.5))
for j in range(0,74):
    if j%7==0:
        for x in np.arange(-2100,2100,30): P.append((x,110+j*46,8))
        for x in np.arange(-1600,1600,11):
            if random.random()<.35: (C if random.random()<.5 else T).append((x,110+j*46+random.choice((-3,3)),1.5))
dots(P,lamp,1.0); dots(C,car,.7); dots(T,tail,.7); dots(tops,red,1.6)
gm=bpy.data.meshes.new('g'); gm.from_pydata([(-9000,-200,0),(9000,-200,0),(9000,12000,0),(-9000,12000,0)],[],[(0,1,2,3)]); gm.materials.append(flat('sol',(.012,.013,.018))); S.collection.objects.link(bpy.data.objects.new('g',gm))
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.10,.16,.34,1); w.node_tree.nodes['Background'].inputs[1].default_value=.10
c=bpy.data.cameras.new('c'); c.lens=26; c.clip_end=20000; co=bpy.data.objects.new('c',c); co.location=(0,-60,118); co.rotation_euler=(math.radians(88.6),0,math.radians(-15)); S.collection.objects.link(co); S.camera=co
S.render.resolution_x,S.render.resolution_y=(16000,8000) if PRES else (8000,4000)
if PRES: S.render.use_border=S.render.use_crop_to_border=True; S.render.border_min_x,S.render.border_max_x,S.render.border_min_y,S.render.border_max_y=.43,.70,1-.66,1-.22
S.cycles.samples=24; S.cycles.use_denoising=False; S.cycles.max_bounces=1; S.view_layers[0].use_pass_z=True; S.view_layers[0].use_pass_mist=False
S.render.image_settings.media_type='MULTI_LAYER_IMAGE'; S.render.image_settings.file_format='OPEN_EXR_MULTILAYER'; S.render.image_settings.color_depth='32'; S.render.filepath=os.path.abspath(os.path.join(os.environ.get('DECOR_TRAVAIL','travail'),'city_pres.exr' if PRES else 'city.exr'))
import time; t=time.time(); bpy.ops.render.render(write_still=True); print('ville',round(time.time()-t),'s',len(V))
