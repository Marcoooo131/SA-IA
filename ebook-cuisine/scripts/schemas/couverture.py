"""Couverture — élévation simplifiée d'une cuisine, cotée de A à Z (dessin original, non à l'échelle)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from svg_lib import PALETTE, Schema  # noqa: E402

RACINE = Path(__file__).resolve().parents[2]
P = PALETTE


def couverture():
    s = Schema(1400, 620, "couv")
    sol = 560
    s.ligne(20, sol, 1380, sol, sw=7)
    # colonne
    s.rect(60, 70, 240, sol - 70, fill=P["fond"], sw=6, rx=3)
    s.ligne(60, 260, 300, 260, sw=4)
    s.ligne(270, 140, 270, 220, sw=6)
    s.ligne(270, 300, 270, 380, sw=6)
    # meubles bas
    x = 300
    for w, tiroirs in ((230, 3), (290, 0), (230, 1), (250, 3)):
        s.rect(x, 330, w, sol - 330 - 26, fill=P["fond"] if tiroirs != 0 else P["aide_clair"], sw=6, rx=3)
        if tiroirs == 3:
            for k in (1, 2):
                s.ligne(x, 330 + k * 68, x + w, 330 + k * 68, sw=4)
            for k in range(3):
                s.ligne(x + w / 2 - 30, 360 + k * 68, x + w / 2 + 30, 360 + k * 68, sw=5)
        elif tiroirs == 1:
            s.ligne(x, 390, x + w, 390, sw=4)
            s.ligne(x + w / 2 - 30, 362, x + w / 2 + 30, 362, sw=5)
        else:
            s.rect(x + 50, 380, w - 100, 90, fill=P["blanc"], sw=4, rx=6)  # hublot du four
            s.ligne(x + 40, 356, x + w - 40, 356, sw=5)
        x += w
    s.rect(300, sol - 26, x - 300, 26, fill=P["trait"], stroke=P["trait"], sw=2, rx=0)  # plinthe
    s.rect(296, 306, x + 8 - 296, 24, fill=P["accent"], stroke=P["trait"], sw=5, rx=2)  # plan de travail
    # meubles hauts + hotte
    s.rect(300, 70, 230, 160, fill=P["fond"], sw=6, rx=3)
    s.chemin("M 560 230 L 790 230 L 750 170 L 720 170 L 720 70 L 630 70 L 630 170 L 600 170 Z", fill=P["blanc"], sw=6)
    s.rect(820, 70, 480, 160, fill=P["fond"], sw=6, rx=3)
    s.ligne(1060, 70, 1060, 230, sw=4)
    # plante et ustensiles posés
    s.chemin("M 1180 306 L 1188 262 L 1232 262 L 1240 306 Z", fill=P["blanc"], sw=5)
    s.chemin("M 1210 262 C 1206 240, 1186 236, 1176 240 M 1210 262 C 1216 242, 1236 238, 1246 244", stroke=P["aide"], sw=6)
    # cote A–Z
    s.cote(60, 600, x, 600, "A → Z", taille=26)
    return s


if __name__ == "__main__":
    print(couverture().enregistrer(RACINE / "illustrations/svg/couverture-elevation.svg"))
