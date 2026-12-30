# Développe les rendus du bureau : une image par lumière (pour la page) et les photos finies. images.py [vue…]
import OpenEXR,numpy as np,json,os,sys
from PIL import Image
from scipy.ndimage import gaussian_filter,minimum_filter
SRC=os.path.join(os.environ.get('DECOR_TRAVAIL','travail'),'out',''); OUT=os.path.join(os.path.dirname(__file__),'../../public/decor/'); os.makedirs(OUT,exist_ok=True)
JS=os.path.join(os.path.dirname(__file__),'../../src/content/decor.json')
def lire(n):
    C={}
    for p in OpenEXR.File(SRC+n+'_.exr').parts:
        for k,v in p.channels.items(): C[k]=v.pixels.astype(np.float32)
    g=lambda s: next(v for k,v in C.items() if k.startswith(s))
    return {k:g(k)[...,:3].clip(0) for k in('ville','lampe','ecran','appel','mur')},(lambda z:z if z.ndim==2 else z[...,0])(g('prof'))
film=lambda x:np.clip((lambda y:(y*(2.51*y+.03))/(y*(2.43*y+.59)+.14))(x*1.15),0,1)**(1/2.2)
code=lambda x:(x/(1+.94*x)).clip(0,1)**(1/2.2)   # inverse de lin() dans Decor.tsx
rng=np.random.default_rng(1)
def orange(a):   # la lampe garde sa couleur : on limite sa force sans changer ses proportions de rouge, vert et bleu
    m=a.max(-1,keepdims=True); return a*np.where(m>.7,(.7+1.5*(1-np.exp(-(m-.7)/1.5)))/np.maximum(m,1e-6),1)
def ecrit(a,n,q=(58,78)):
    i=Image.fromarray(((a+(rng.random(a.shape[:2])[...,None]-.5)/255)*255+.5).clip(0,255).astype(np.uint8)); i.save(OUT+n+'.avif',quality=q[0],speed=3,subsampling='4:2:0')
    if q[1]: i.save(OUT+n+'.webp',quality=q[1],method=6)
def halo(b,s): return (gaussian_filter(b,(s,s,0))+gaussian_filter(b,(s*3,s*3,0)))*.045
V={'large':'bureau','portrait_p':'bureau-p','tel':'telephone','tel_p':'telephone-p','table':'table','table-p':'table-p'}   # table-p : le bord gauche de la table, pour un téléphone
# Dosages par photo : ville, lampe, écran, appel, murs
P={'bureau':{'nuit':(.62,0,.10,0,.25),'tout':(.62,1,.95,1,.8)},'telephone':{'nuit':(.5,.0,.3,.55,.3),'tout':(.55,.72,.5,.34,.6)},'table':{'tout':(.55,.85,0,0,.5)}}
info=json.load(open(JS)) if os.path.exists(JS) else {}
for src,nom in V.items():
    if len(sys.argv)>1 and src not in sys.argv[1:]: continue
    if not os.path.exists(SRC+src+'_.exr'): continue
    L,z=lire(src); L['lampe']=orange(L['lampe']); cle,p=nom.split('-')[0],nom.endswith('-p'); mur=P[cle]['tout'][4]/P[cle]['tout'][0]; e=z.shape[1]/(1000 if p else 2048)   # halos à l'échelle de la photo
    for k,w in P[cle].items(): ecrit(film(L['ville']*w[0]+(L['lampe']+halo(L['lampe'],24*e))*w[1]+L['ecran']*w[2]+(L['appel']+halo(L['appel'],30*e))*w[3]+L['mur']*w[4]),f'{nom}-{k}')
    if not p:
        for k,a in (('ville',L['ville']+L['mur']*mur),('lampe',L['lampe']),('ecran',L['ecran']),('appel',L['appel'])): ecrit(code(a),f'{nom}-{k}',(50,0))
        # Relief : 1 tout près, 0 au loin. Les bords des objets débordent un peu pour ne pas être étirés.
        zz=minimum_filter(np.minimum(z,30),9); d=1/np.maximum(zz,.3); d=(d-d.min())/(np.percentile(d,99.8)-d.min()); d=gaussian_filter(d.clip(0,1),2.5)
        Image.fromarray((d*255).astype(np.uint8)).resize((768,int(768*d.shape[0]/d.shape[1])),Image.LANCZOS).save(OUT+f'{nom}-relief.webp',quality=82,method=6)
        j=json.load(open(SRC+src+'.json')); x,y=[int(v*s) for v,s in zip(j['boule'],(d.shape[1],d.shape[0]))]; print(nom,'relief boule',round(float(d[min(y,d.shape[0]-1),min(x,d.shape[1]-1)]),3))
    j=json.load(open(SRC+src+'.json')); info.setdefault(cle,{})['p' if p else 'l']={'w':z.shape[1],'h':z.shape[0],'dalle':j['dalle'],'boule':j['boule']}
for src,nom in (('large_aube','bureau'),('portrait_aube_p','bureau-p')):
    if os.path.exists(SRC+src+'_.exr') and (len(sys.argv)<2 or src in sys.argv[1:]):
        L,z=lire(src); L['lampe']=orange(L['lampe']); a=film((L['ville']*.34+L['lampe']*.8+L['ecran']*.55+L['mur']*.3)); 
        if a.shape[1]<z.shape[1]: pass
        ecrit(a,f'{nom}-aube')
json.dump(info,open(JS,'w'),separators=(',',':'))
print({f:os.path.getsize(OUT+f)//1024 for f in sorted(os.listdir(OUT))})
