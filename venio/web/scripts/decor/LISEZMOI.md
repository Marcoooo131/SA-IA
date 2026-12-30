# Décor du site

Le bureau de nuit est un modèle 3D (Blender, en Python). Chaque lumière (ville, lampe, écran, appel) est calculée sur sa
propre image : la page peut ainsi les allumer séparément. Les images livrées sont dans `public/decor/`, leurs dimensions
et la place de l'écran du téléphone dans `src/content/decor.json`. Rien de ce dossier n'est exécuté par le site.

Pour refaire les images (Python 3.11+, `pip install bpy scipy OpenEXR pillow numpy playwright`, environ 2 h de calcul) :

    export DECOR_TRAVAIL=/tmp/decor && mkdir -p $DECOR_TRAVAIL/out
    python appel.py && python ville.py && python ciel.py nuit && python ciel.py aube   # 4 Go de mémoire libre
    python bureau.py large 2560 1440 60           # accueil
    python bureau.py tel 2560 1440 50             # scène des appels
    python bureau.py table 2560 1440 60           # scène du planning
    python bureau.py portrait 1440 2560 60        # accueil, téléphone
    python bureau.py tel 1440 2560 50             # appels, téléphone
    python bureau.py table 4551 2560 50 gros=p,0,0,31.64,100   # planning, téléphone : le bord gauche de la même photo
    python bureau.py large 2560 1440 36 aube      # lever du jour
    python bureau.py portrait 1440 2560 36 aube
    python images.py                              # ou : python images.py tel

## Les gros plans du zoom

Quand on touche un objet, la caméra avance jusqu'à y entrer (`src/components/site/studio/plongee.ts`). Pour que l'image reste nette,
chaque objet est photographié de plus en plus près, depuis la même place, au lieu d'agrandir la photo entière. Les deux écrans
(`net-ecran`, `net-appel`) sont de vraies images posées sur leur dalle. La ville est nette de loin comme de près (`ville2.exr`, cinq fois plus fine).

    python ville.py pres && python ciel.py pres   # la même ville, cinq fois plus fine
    for n in lampe,43,41,27,29:9600:5400 anneau,51.8,46.8,10,10:24000:13500 tel,59,59.5,15,15:14000:7875 table,42,36,56,46:5120:2880; do
      IFS=: read c w h <<< "$n"; python bureau.py large $w $h 28 gros=$c; python bureau.py large $w $h 20 gros=$c aube; done
    for n in lampe,24,60,34,18:7000:12446 anneau,40.3,61.8,8.5,10:15000:26670 tel,41.6,68.1,12,12:10000:17780 table,22,61,72,19:3600:6401; do
      IFS=: read c w h <<< "$n"; python bureau.py portrait $w $h 28 gros=$c; python bureau.py portrait $w $h 20 gros=$c aube; done
    V=.43,.22,.70,.66
    python bureau.py large 12000 6750 20 gros=ville2,57,14.5,21,21 plaque=ville2.exr,$V
    python bureau.py large 6400 3600 20 gros=ville1,50,7,36,34 plaque=ville2.exr,$V
    python bureau.py portrait 6500 11557 20 gros=ville2,56,45.5,20,20 plaque=ville2.exr,$V
    python bureau.py portrait 3600 6401 20 gros=ville1,44,45,40,24 plaque=ville2.exr,$V
    python gros.py                                # ou : python gros.py lampe tel

Les images ne sont demandées qu'une fois la page affichée, jamais sur une connexion lente ou avec les animations réduites.
