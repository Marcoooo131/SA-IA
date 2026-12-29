# Décor du site

Le bureau de nuit est un modèle 3D (Blender, en Python). Chaque lumière (ville, lampe, écran, appel) est calculée sur sa
propre image : la page peut ainsi les allumer séparément. Les images livrées sont dans `public/decor/`, leurs dimensions
et la place de l'écran du téléphone dans `src/content/decor.json`. Rien de ce dossier n'est exécuté par le site.

Pour refaire les images (Python 3.11+, `pip install bpy scipy OpenEXR pillow numpy playwright`, environ 1 h de calcul) :

    export DECOR_TRAVAIL=/tmp/decor && mkdir -p $DECOR_TRAVAIL/out
    python appel.py && python ville.py && python ciel.py
    python bureau.py large 2048 1152 110          # accueil
    python bureau.py tel 2048 1152 110            # scène des appels
    python bureau.py table 2048 1152 130          # scène du planning
    python bureau.py portrait 1000 1778 110       # accueil, téléphone
    python bureau.py tel 1000 1778 100            # appels, téléphone
    python bureau.py large 1600 900 80 aube       # lever du jour
    python bureau.py portrait 900 1600 80 aube
    python images.py                              # ou : python images.py tel
