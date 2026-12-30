# Compose la ville : brume selon la distance, ciel de fin de journée ou d'aube, halo autour des fenêtres, sortie HDR. La ville est nette (elle était floue jusqu'au 30 décembre 2026).
import os,sys; os.chdir(os.environ.get('DECOR_TRAVAIL','travail'))
import OpenEXR,numpy as np
from scipy.signal import fftconvolve
from scipy.ndimage import gaussian_filter
from PIL import Image
PRES='pres' in sys.argv; SEUL=[a for a in ('nuit','aube') if a in sys.argv]; V=lambda *a:np.array(a,np.float32)   # « nuit » ou « aube » seul : moins de mémoire
f=OpenEXR.File('city_pres.exr' if PRES else 'city.exr'); C={}
for p in f.parts:
    for k,v in p.channels.items(): C[k]=v.pixels
print({k:v.shape for k,v in C.items()})
rgb=C['ViewLayer.Combined'][...,:3].astype(np.float32); z=C['ViewLayer.Depth.Z'].astype(np.float32); z=z if z.ndim==2 else z[...,0]
H,W=z.shape; sky=z>9e3; hz=int(np.argmax(~sky.all(1))) ; y=np.arange(H)[:,None]; hor=int(np.median(np.argmax(~sky,0)))
if PRES: y=y+int(.22*8000); hor=751*5   # le gros plan garde l'horizon et la brume de la vue entière
print('horizon',hor)
def disc(r,edge=.35):
    n=int(r)+2; Y,X=np.mgrid[-n:n+1,-n:n+1]; d=np.hypot(X,Y); a=np.arctan2(Y,X); rr=r*np.cos(np.pi/9)/np.cos((a%(2*np.pi/9))-np.pi/9); k=np.clip(rr-d+.5,0,1)*(1+edge*(d/r)**3); return k/k.sum()
def blur(a,r): k=disc(r); return np.stack([fftconvolve(np.pad(a[...,c],int(r)+3,mode='edge'),k,mode='same')[int(r)+3:-int(r)-3,int(r)+3:-int(r)-3] for c in range(3)],-1).clip(0)
E=W/3200 if not PRES else 5   # échelle des halos
def lueur(a,p,g): return gaussian_filter(a,(p,p,0))*.92+gaussian_filter(a,(g*E,g*E,0))*.05+gaussian_filter(a,(g*4*E,g*4*E,0))*.04
def out(n,a):
    OpenEXR.File({'compression':OpenEXR.ZIP_COMPRESSION,'type':OpenEXR.scanlineimage},{'RGB':a.astype(np.float32)}).write(n+'.exr')
    t=1-np.exp(-a*1.6); Image.fromarray((np.clip(t,0,1)**(1/2.2)*255).astype(np.uint8)).resize((1600,1600*a.shape[0]//a.shape[1])).save(n+'.jpg',quality=88)
u=np.clip((hor-y)/hor,0,1)   # 0 à l'horizon, 1 en haut
x=(np.linspace(-1,1,W) if not PRES else np.linspace(.43,.70,W)*2-1)[None,:]
def mixc(stops,u):
    p=[s[0] for s in stops]; return np.stack([np.interp(u,p,[s[1][c] for s in stops]).astype(np.float32) for c in range(3)],-1)
h=1-np.exp(-np.minimum(z,9e3)/2600); h=(h**1.25)[...,None].astype(np.float32); x=x.astype(np.float32); y=y.astype(np.float32); u=u.astype(np.float32); del z,C
# nuit : bleu très sombre, halo chaud de la ville à l'horizon
if 'aube' not in SEUL:
    nuit=mixc([(0,(.115,.070,.048)),(.05,(.070,.052,.050)),(.16,(.030,.030,.043)),(.45,(.011,.014,.025)),(1,(.004,.006,.013))],np.broadcast_to(u,(H,W)))*(1+.5*np.exp(-((x-.12)/.4)**2))[...,None]
    a=np.where(sky[...,None],nuit,rgb*(1-.72*h)*1.0+V(.050,.036,.034)*h*.85); a=np.minimum(a,14)
    if PRES:   # le point se fait sur la ville : encore floue, puis nette, avec un léger halo autour des fenêtres
        f=(a[...,0]>3)*(a[...,0]>4*a[...,1]); f=gaussian_filter(f.astype(np.float32),2)[...,None].clip(0,1); a=a*(1-f)+blur(a*f,8)*.8+gaussian_filter(a*f,(16,16,0))*.28   # les feux rouges : des points ronds, avec leur halo
        out('ville2',blur(a,1.3)*.94+gaussian_filter(a,(9,9,0))*.05+gaussian_filter(a,(40,40,0))*.05); sys.exit()
    out('nuit',lueur(a,.7,3)); del a,nuit
if 'nuit' in SEUL: sys.exit()
# aube : ciel clair et rosé, contre-jour, quelques lumières encore allumées
aube=mixc([(0,(1.75,.92,.42)),(.06,(1.45,.80,.44)),(.18,(.88,.60,.46)),(.42,(.42,.42,.47)),(1,(.15,.20,.29))],np.broadcast_to(u,(H,W))); aube*=(1+1.5*np.exp(-((x-.30)/.34)**2)*np.exp(-u*3.2))[...,None]
del f
b=np.where(sky[...,None],aube,rgb*.22*(1-h)+V(.030,.030,.036)*(1-h)+V(1.25,.72,.42)*h*(1+1.1*np.exp(-((x-.30)/.34)**2))[...,None]*.92); s=np.hypot((x-.30)*W/2,(y-hor+34*E)); b+=V(26,15,7)*np.clip(46*E-s,0,1)[...,None]
out('aube',lueur(np.minimum(b,30).astype(np.float32),.7,3))
