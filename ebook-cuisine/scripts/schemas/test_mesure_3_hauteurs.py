"""Schéma de test : mesurer un mur à trois hauteurs (vue de face, non à l'échelle)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from svg_lib import Schema, PALETTE  # noqa: E402

RACINE = Path(__file__).resolve().parents[2]

s = Schema(1000, 640)
s.texte(500, 50, "Mesurer un mur à 3 hauteurs", taille=34, poids=800)
s.texte(500, 88, "Vue de face — schéma non à l'échelle", taille=20, poids=500, couleur=PALETTE["aide"])
# mur
s.rect(110, 120, 780, 440, fill=PALETTE["fond"])
# sol et plafond
s.ligne(60, 560, 940, 560, sw=8)
# trois cotes
for i, (y, lbl) in enumerate([(190, "Mesure A"), (340, "Mesure B"), (490, "Mesure C")], start=1):
    s.cote(130, y, 870, y, lbl)
    s.pastille(80, y, i)
s.texte(500, 610, "On retient la plus petite des trois mesures", taille=24, poids=700, couleur=PALETTE["accent"])

if __name__ == "__main__":
    out = s.enregistrer(RACINE / "illustrations/svg/test-mesure-3-hauteurs.svg")
    print(out)
