# Développe les gros plans du zoom : mêmes réglages que la photo entière, bords fondus. gros.py [nom…]
import OpenEXR,numpy as np,json,os,sys
from PIL import Image
from scipy.ndimage import gaussian_filter
ICI=os.path.dirname(os.path.abspath(__file__))
SRC=os.path.join(os.environ.get('DECOR_TRAVAIL','travail'),'out',''); OUT=os.path.join(ICI,'../../public/decor/'); JS=os.path.join(ICI,'../../src/content/decor.json')
def lire(f):
    C={}
    for p in OpenEXR.File(f).parts:
        for k,v in p.channels.items(): C[k]=v.pixels.astype(np.float32)
    g=lambda s: next(v for k,v in C.items() if k.startswith(s)); return {k:g(k)[...,:3].clip(0) for k in('ville','lampe','ecran','appel','mur')}
film=lambda x:np.clip((lambda y:(y*(2.51*y+.03))/(y*(2.43*y+.59)+.14))(x*1.15),0,1)**(1/2.2)
def orange(a):
    m=a.max(-1,keepdims=True); return a*np.where(m>.7,(.7+1.5*(1-np.exp(-(m-.7)/1.5)))/np.maximum(m,1e-6),1)
def halo(b,s): return (gaussian_filter(b,(s,s,0))+gaussian_filter(b,(s*3,s*3,0)))*.045
def lisse(t): t=t.clip(0,1); return t*t*(3-2*t)
rng=np.random.default_rng(2)
# cadres : x, y, largeur, hauteur en % de la photo (les mêmes que dans LISEZMOI.md)
CADRES={'l':{'table':(42,36,56,46),'lampe':(43,41,27,29),'anneau':(51.8,46.8,10,10),'tel':(59,59.5,15,15),'ville1':(50,7,36,34),'ville2':(57,14.5,21,21)},
        'p':{'table':(22,61,72,19),'lampe':(24,60,34,18),'anneau':(40.3,61.8,8.5,10),'tel':(41.6,68.1,12,12),'ville1':(44,45,40,24),'ville2':(56,45.5,20,20)}}
SRCN={'l':'large','p':'portrait'}
info=json.load(open(JS)); G=info.setdefault('gros',{}); lueur={}
for s in 'lp':
    for aube in (0,1):
        for n,(x,y,w,h) in CADRES[s].items():
            f=f"{SRC}{SRCN[s]}{'_aube' if aube else ''}{'_p' if s=='p' else ''}-{n}"
            if not os.path.exists(f+'_.exr') or (len(sys.argv)>1 and n not in sys.argv[1:]): continue
            j=json.load(open(f+'.json')); L=lire(f+'_.exr'); L['lampe']=orange(L['lampe']); H,W=L['ville'].shape[:2]
            if aube: a=film(L['ville']*.34+L['lampe']*.8+L['ecran']*.55+L['mur']*.3)
            else:
                if s not in lueur:   # le halo des lumières vient de la photo entière : il dépasse du cadre
                    B=lire(SRC+('large_.exr' if s=='l' else 'portrait_p_.exr')); e=B['lampe'].shape[1]/(2048 if s=='l' else 1000); lueur[s]=halo(orange(B['lampe']),24*e)+halo(B['appel'],30*e)
                g=lueur[s]; gh,gw=g.shape[:2]; Y=np.linspace(y/100*gh-.5,(y+h)/100*gh-.5,H).clip(0,gh-1); X=np.linspace(x/100*gw-.5,(x+w)/100*gw-.5,W).clip(0,gw-1)
                y0=np.floor(Y).astype(int); x0=np.floor(X).astype(int); y1=np.minimum(y0+1,gh-1); x1=np.minimum(x0+1,gw-1); fy=(Y-y0)[:,None,None].astype(np.float32); fx=(X-x0)[None,:,None].astype(np.float32)
                hl=(g[y0][:,x0]*(1-fx)+g[y0][:,x1]*fx)*(1-fy)+(g[y1][:,x0]*(1-fx)+g[y1][:,x1]*fx)*fy
                a=film(L['ville']*.62+L['lampe']+hl+L['ecran']*.95+L['appel']+L['mur']*.8)
            bx=np.minimum(np.arange(W),np.arange(W)[::-1])/(W*.09); by=np.minimum(np.arange(H),np.arange(H)[::-1])/(H*.09); al=lisse(by)[:,None]*lisse(bx)[None,:]
            im=np.dstack([a+(rng.random((H,W,1))-.5)/255,al]); nom=f"gros{'-p' if s=='p' else ''}-{'aube-' if aube else ''}{n}"
            q={'ville2':46,'ville1':40}.get(n,50); Image.fromarray((im*255+.5).clip(0,255).astype(np.uint8)).save(OUT+nom+'.avif',quality=q,speed=4,subsampling='4:2:0'); print(nom,W,H,os.path.getsize(OUT+nom+'.avif')//1024,'Ko')
            c=G.setdefault(s,{}); c.update({'w':info['bureau'][s]['w'],'h':info['bureau'][s]['h'],'anneau':j['anneau'],'trou':round(j['trou'],5),'pc':j['pc'],'tel':j['dalle'],'ville':[.673,.25] if s=='l' else [.66,.553]}); c.setdefault('plans',{})[n]={'x':round(x/100,4),'y':round(y/100,4),'w':round(w/100,4),'h':round(h/100,4),'pw':W,'ph':H}
json.dump(info,open(JS,'w'),separators=(',',':'))
