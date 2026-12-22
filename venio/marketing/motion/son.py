# Bande-son originale du film (120 bpm), entièrement synthétisée : aucun échantillon, aucun droit à payer.
import numpy as np, sys
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
SR=48000; D=32.0; N=int(SR*D); L=np.zeros(N+SR*3); R=L.copy(); rng=np.random.default_rng(7)
f=lambda m:440*2**((m-69)/12)
def put(s,t,g=1,p=0):
    i=int(t*SR); s=s[:len(L)-i]; L[i:i+len(s)]+=s*g*np.cos((p+1)*np.pi/4); R[i:i+len(s)]+=s*g*np.sin((p+1)*np.pi/4)
T=lambda d:np.arange(int(d*SR))/SR
def flt(s,fc,k='low'): return sosfilt(butter(2,np.array(fc)/(SR/2),k,output='sos'),s)
def pluck(m,d=.5,b=6): t=T(d); w=f(m)*2*np.pi; return (np.sin(w*t)+.45*np.sin(2*w*t)*np.exp(-t*14)+.2*np.sin(3.01*w*t)*np.exp(-t*22))*np.exp(-t*b)*np.minimum(t*400,1)
def kick(): t=T(.35); return np.sin(2*np.pi*(48*t+ (150-48)*(1-np.exp(-t*32))/32))*np.exp(-t*11)
def noise(d,k): t=T(d); return rng.normal(size=len(t))*np.exp(-t*k)
hat=lambda:flt(noise(.07,60),7000,'high'); clap=lambda:flt(sum(np.pad(noise(.16,26),(int(o*SR),int((.03-o)*SR)))[:int(.18*SR)] for o in(0,.012,.024)),[900,5200],'band')
def bass(m,d=.42): t=T(d); w=2*np.pi*f(m); return np.tanh(1.6*(np.sin(w*t)+.3*np.sin(2*w*t)))*np.minimum(t*200,1)*np.minimum((d-t)*40,1)
def pad(ms,d): t=T(d); e=np.minimum(t/.5,1)*np.minimum((d-t)/.4,1); return flt(sum(np.sin(2*np.pi*f(m)*t*(1+q))+.4*np.sin(4*np.pi*f(m)*t*(1-q)) for m in ms for q in(-.002,.002)),1800)*e
def whoosh(d=.6): t=T(d); n=rng.normal(size=len(t)); e=np.sin(np.pi*t/d)**2; return (flt(n,900)*(1-t/d)+flt(n,[900,4500],'band')*(t/d))*e
def pop(m=84): t=T(.12); return np.sin(2*np.pi*(f(m)*t+300*t*t*4))*np.exp(-t*34)
def ding(m=88,d=1.1): t=T(d); return sum(a*np.sin(2*np.pi*f(m)*r*t)*np.exp(-t*k) for r,a,k in((1,1,4),(2,.4,7),(3.01,.2,11)))
C=[([57,60,64,67],45),([53,57,60,64],41),([48,55,60,64],48),([55,59,62,67],43)]  # la m7, fa, do, sol
for b in range(64):
    t=b*.5; ch,rt=C[(b//4)%4]; story=9<=t<28.5; intro=t<6; tense=6<=t<9; end=t>=28.5
    if b%4==0 and t<30: put(pad(ch,2.3),t,.035 if not tense else .02)
    if t<28.5 and not tense:
        for h in range(4): put(pluck([ch[0]+12,ch[2]+12,ch[1]+12,ch[3]+12,ch[2]+12,ch[1]+24,ch[3]+12,ch[2]+12][(b%2)*4+h],.45,8),t+h*.125,.10 if story else .07,(-.5,.4,-.2,.6)[h])
    if (story or (intro and t>=1)): put(kick(),t,.55 if story else .32)
    if story and b%2: put(clap(),t,.30)
    if story or intro: put(hat(),t+.25,.10,.3); 
    if story: put(hat(),t+.125,.04,-.3); put(hat(),t+.375,.05,.5); put(bass(rt-12 if rt>47 else rt),t,.17); put(bass(rt if rt<46 else rt-12,.2),t+.375,.12)
    if tense: put(kick(),t,.4 if b%2==0 else .15); put(bass(33,.45),t,.12)
for a in(.62,1.37,2.12): put(flt(noise(.05,70),[2500,9000],'band'),a,.45); put(flt(noise(.05,80),[3500,9000],'band'),a+.07,.35)      # ciseaux
for a in(3.2,4.4,5.4):                                                                                                                  # sonnerie
    for j in range(8): put(pluck((81,88)[j%2],.12,16),a+j*.07,.16,.35)
    put(flt(np.sign(np.sin(2*np.pi*70*T(.55)))*1.0,260),a,.07)
for a in(5.9,8.95,13.4,19.8,23.95,25.45,26.95,28.4,31.5): put(whoosh(),a-.1,.16)
put(pluck(57,.8,4),6.1,.25); put(pluck(51,1.2,3),6.4,.25)                                                                              # appel manqué
put(ding(88),10.5,.15); put(ding(95),10.6,.10); 
for a in(13.1,14.75,16.6): put(pop(),a,.4)
for j,m in enumerate((72,76,79,84,88)): put(ding(m,.9),17.35+j*.07,.11,(j-2)/4)
for i in range(10): put(pop(74+i),20.6+i*.11,.14,(i%3-1)*.6)
put(kick(),22.6,.5); put(ding(91),22.6,.13)
for a in(24.15,24.4,24.65,24.95): put(ding(93,.7),a,.11,.4)
for i in range(8): put(pop(76+i*1.0),25.85+i*.075,.20)
for i,m in enumerate((76,79,81,84,88)): put(ding(m,.8),27.1+i*.09,.10,(i-2)/3)
for j,m in enumerate((48,60,64,67,72,76)): put(pluck(m,2.8,1.4),28.75+j*.03,.13,(j-2)/4)
for j,m in enumerate((79,84,88,91)): put(ding(m,1.6),29.9+j*.12,.09,(j-1.5)/3)
S=np.stack([L,R],1)[:N]; e=int(.25*SR); S[-e:]*=np.linspace(1,0,e)[:,None]; S=np.tanh(S*1.15/np.percentile(np.abs(S),99.9)*.8)
wavfile.write(sys.argv[1],SR,(S*.89*32767).astype('int16')); print('crête',np.abs(S).max().round(2),'rms',np.sqrt((S**2).mean()).round(3))
