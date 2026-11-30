"""Chapitre 4 — schémas de relevé.

ch04-mesure-3-hauteurs : mesurer un mur à trois hauteurs (vue de face, non à l'échelle).
ch04-equerrage-345     : vérifier un angle avec la règle 3-4-5 (vue de dessus, non à l'échelle).
Valeurs = EXEMPLE (fictives), sauf la relation 3-4-5 qui est géométrique (Pythagore).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from svg_lib import MONO, PALETTE, Schema  # noqa: E402

RACINE = Path(__file__).resolve().parents[2]
P = PALETTE


def mesure_3_hauteurs():
    s = Schema(1100, 760, "mesure3h")
    s.etiquette(60, 44, "Vue de face · non à l'échelle · cotes en mm · valeurs d'exemple", couleur=P["gris"])
    # murs latéraux coupés (hachures) ; le mur de droite est bombé vers l'intérieur (écart exagéré)
    s.hachures(60, 80, 70, 560)
    s.rect(60, 80, 70, 560, fill="none", sw=5, rx=0)
    droit = "M 960 80 Q 900 360 960 640 L 1040 640 L 1040 80 Z"
    s.chemin(droit, fill=P["blanc"], sw=5)
    s.hachures(925, 80, 115, 560)
    s.chemin("M 960 80 Q 900 360 960 640 L 925 640 L 925 80 Z", fill=P["blanc"], stroke="none", sw=0)
    s.chemin(droit, sw=5)
    # mur du fond
    s.chemin("M 130 80 L 960 80 Q 900 360 960 640 L 130 640 Z", fill=P["fond"], sw=5)
    # sol, plafond
    s.ligne(30, 640, 1070, 640, sw=8)
    s.etiquette(1066, 672, "Sol", ancre="end")
    s.etiquette(1066, 66, "Plafond", ancre="end")
    # trois mesures : (y, hauteur, valeur, x droit selon la pente du mur)
    mesures = [(150, "C · hauteur des meubles hauts", "3 008"), (380, "B · hauteur du plan de travail", "3 004"),
               (590, "A · à 10 cm du sol", "3 010")]
    for i, (y, nom, val) in enumerate(mesures):
        t = (y - 80) / 560
        xd = 960 - 120 * t * (1 - t)  # bord intérieur du mur bombé (courbe de Bézier)
        couleur = P["accent"] if val == "3 004" else P["aide"]
        s.cote(134, y, xd - 4, y, val, couleur=couleur)
        s.texte(150, y - 32, nom, taille=22, poids=600, ancre="start", couleur=P["trait"])
        s.pastille(96, y, "CBA"[i], fond=couleur)
    # conclusion
    s.rect(250, 682, 600, 56, fill=P["accent_clair"], stroke=P["accent"], sw=3, rx=28)
    s.texte(550, 719, "On retient la plus petite : 3 004 mm", taille=27, poids=700, couleur=P["trait"])
    return s


def equerrage_345():
    s = Schema(900, 760, "equerre")
    s.etiquette(80, 44, "Vue de dessus · non à l'échelle · mm", couleur=P["gris"], taille=26)
    # deux murs en L (coupe), coin en bas à gauche
    s.hachures(80, 90, 60, 560)
    s.rect(80, 90, 60, 560, fill="none", sw=5, rx=0)
    s.hachures(80, 650, 760, 60)
    s.rect(80, 650, 760, 60, fill="none", sw=5, rx=0)
    s.rect(140, 90, 700, 560, fill=P["fond"], stroke="none", sw=0, rx=0)
    # points de mesure : 600 sur le mur gauche, 800 sur le mur du bas (échelle 0,55 px/mm)
    x0, y0, k = 140, 650, 0.55
    ya, xb = y0 - 600 * k, x0 + 800 * k
    s.cote(x0 + 46, y0, x0 + 46, ya, "600", taille=30)
    s.cote(x0, y0 - 44, xb, y0 - 44, "800", taille=30)
    s.ligne(x0, ya, xb, y0, stroke=P["aide"], sw=6, tirets=True)
    s.cercle(x0, ya, 12, fill=P["accent"], stroke=P["trait"], sw=4)
    s.cercle(xb, y0, 12, fill=P["accent"], stroke=P["trait"], sw=4)
    s.texte((x0 + xb) / 2 + 40, (ya + y0) / 2 - 22, "diagonale", taille=32, poids=600, couleur=P["aide"], ancre="start")
    s.texte((x0 + xb) / 2 + 40, (ya + y0) / 2 + 20, "1 000 ?", taille=32, poids=700, couleur=P["aide"],
            ancre="start", police=MONO)
    s.etiquette(150, 80, "Mur A", couleur=P["trait"], taille=26)
    s.etiquette(840, 744, "Mur B", couleur=P["trait"], ancre="end", taille=26)
    return s


if __name__ == "__main__":
    for nom, f in (("ch04-mesure-3-hauteurs", mesure_3_hauteurs), ("ch04-equerrage-345", equerrage_345)):
        print(f().enregistrer(RACINE / f"illustrations/svg/{nom}.svg"))
