"""Bibliothèque de dessins simples (SVG) pour « Ma cuisine de A à Z ».

Projection oblique : la face avant est dessinée en vraie grandeur,
la profondeur part vers le haut à droite. Lisible par un enfant,
sans perspective complexe.

Repère : x vers la droite, y vers le fond, z vers le haut (en mm).
"""
import math

ENCRE = "#1E2528"
TERRA = "#D2603A"
TERRA_CLAIR = "#F4D3C6"
CANARD = "#2E6E7E"
CANARD_CLAIR = "#D5E6EA"
SABLE = "#F3EEE6"

K, ANGLE = 0.5, math.radians(30)


def proj(x, y, z):
    return (x + y * K * math.cos(ANGLE), -z - y * K * math.sin(ANGLE))


class Boite:
    """Un panneau ou un volume : parallélépipède dont on voit avant, dessus, côté droit."""

    def __init__(self, x0, y0, z0, x1, y1, z1, fill="#FFFFFF", faces=("droite", "dessus", "avant")):
        self.c = (x0, y0, z0, x1, y1, z1)
        self.fill = fill
        self.faces = faces

    def polygones(self):
        x0, y0, z0, x1, y1, z1 = self.c
        f = {
            "avant": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
            "dessus": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
            "droite": [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)],
        }
        return [(n, [proj(*p) for p in f[n]]) for n in self.faces]

    def points(self):
        return [p for _, poly in self.polygones() for p in poly]


class Dessin:
    """Accumule des éléments, puis calcule le cadrage et l'épaisseur de trait."""

    def __init__(self, largeur_mm, trait_pt=2.2):
        self.largeur_mm = largeur_mm
        self.trait_pt = trait_pt
        self.items = []  # (type, data)

    def boite(self, b):
        self.items.append(("boite", b))
        return b

    def fleche(self, p_de, p_a, couleur=TERRA):
        self.items.append(("fleche", (proj(*p_de), proj(*p_a), couleur)))

    def fleche2d(self, a, b, couleur=TERRA):
        self.items.append(("fleche", (a, b, couleur)))

    def repere(self, p3d, texte, dx=0, dy=0, couleur=ENCRE):
        """Pastille numérotée reliée au point désigné."""
        self.items.append(("repere", (proj(*p3d), texte, dx, dy, couleur)))

    def texte(self, p3d, txt, taille=1.0, couleur=ENCRE, ancre="middle"):
        self.items.append(("texte", (proj(*p3d), txt, taille, couleur, ancre)))

    def cote(self, a3d, b3d, txt, decal=(0, 0)):
        self.items.append(("cote", (proj(*a3d), proj(*b3d), txt, decal)))

    def _bornes(self):
        pts = []
        for t, d in self.items:
            if t == "boite":
                pts += d.points()
            elif t == "fleche":
                pts += [d[0], d[1]]
            elif t == "repere":
                (x, y), _, dx, dy, _ = d
                pts += [(x, y), (x + dx, y + dy)]
            elif t == "texte":
                pts.append(d[0])
            elif t == "cote":
                a, b, _, (ox, oy) = d
                pts += [(a[0] + ox, a[1] + oy), (b[0] + ox, b[1] + oy)]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        return min(xs), min(ys), max(xs), max(ys)

    def svg(self, marge=60):
        x0, y0, x1, y1 = self._bornes()
        x0, y0, x1, y1 = x0 - marge, y0 - marge, x1 + marge, y1 + marge
        w, h = x1 - x0, y1 - y0
        unite_par_pt = w / (self.largeur_mm / 25.4 * 72)
        sw = self.trait_pt * unite_par_pt
        fs = 9.5 * unite_par_pt  # taille de texte de référence : 9,5 pt
        out = []
        for t, d in self.items:
            if t == "boite":
                for nom, poly in d.polygones():
                    pts = " ".join(f"{px:.1f},{py:.1f}" for px, py in poly)
                    out.append(f'<polygon points="{pts}" fill="{d.fill}" stroke="{ENCRE}" '
                               f'stroke-width="{sw:.2f}" stroke-linejoin="round"/>')
            elif t == "fleche":
                (ax, ay), (bx, by), col = d
                ang = math.atan2(by - ay, bx - ax)
                tete = sw * 4.2
                cx, cy = bx - tete * 0.8 * math.cos(ang), by - tete * 0.8 * math.sin(ang)
                p1 = (bx - tete * math.cos(ang - 0.45), by - tete * math.sin(ang - 0.45))
                p2 = (bx - tete * math.cos(ang + 0.45), by - tete * math.sin(ang + 0.45))
                out.append(f'<line x1="{ax:.1f}" y1="{ay:.1f}" x2="{cx:.1f}" y2="{cy:.1f}" '
                           f'stroke="{col}" stroke-width="{sw*1.5:.2f}" stroke-linecap="round"/>')
                out.append(f'<polygon points="{bx:.1f},{by:.1f} {p1[0]:.1f},{p1[1]:.1f} '
                           f'{p2[0]:.1f},{p2[1]:.1f}" fill="{col}"/>')
            elif t == "repere":
                (px, py), txt, dx, dy, col = d
                r = fs * 1.05
                out.append(f'<line x1="{px:.1f}" y1="{py:.1f}" x2="{px+dx:.1f}" y2="{py+dy:.1f}" '
                           f'stroke="{col}" stroke-width="{sw*0.55:.2f}"/>')
                out.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="{sw*0.9:.1f}" fill="{col}"/>')
                out.append(f'<circle cx="{px+dx:.1f}" cy="{py+dy:.1f}" r="{r:.1f}" fill="{col}"/>')
                out.append(f'<text x="{px+dx:.1f}" y="{py+dy+fs*0.36:.1f}" font-family="Bricolage Grotesque" '
                           f'font-weight="800" font-size="{fs*1.05:.1f}" fill="#FFFFFF" text-anchor="middle">{txt}</text>')
            elif t == "texte":
                (px, py), txt, taille, col, anc = d
                out.append(f'<text x="{px:.1f}" y="{py:.1f}" font-family="Source Sans 3" font-weight="600" '
                           f'font-size="{fs*taille:.1f}" fill="{col}" text-anchor="{anc}">{txt}</text>')
            elif t == "cote":
                (ax, ay), (bx, by), txt, (ox, oy) = d
                ax2, ay2, bx2, by2 = ax + ox, ay + oy, bx + ox, by + oy
                col = CANARD
                out.append(f'<line x1="{ax:.1f}" y1="{ay:.1f}" x2="{ax2:.1f}" y2="{ay2:.1f}" stroke="{col}" '
                           f'stroke-width="{sw*0.45:.2f}" stroke-dasharray="{sw:.1f},{sw:.1f}"/>')
                out.append(f'<line x1="{bx:.1f}" y1="{by:.1f}" x2="{bx2:.1f}" y2="{by2:.1f}" stroke="{col}" '
                           f'stroke-width="{sw*0.45:.2f}" stroke-dasharray="{sw:.1f},{sw:.1f}"/>')
                ang = math.atan2(by2 - ay2, bx2 - ax2)
                tete = sw * 2.6
                for (sx, sy, a) in ((ax2, ay2, ang), (bx2, by2, ang + math.pi)):
                    p1 = (sx + tete * math.cos(a - 0.4), sy + tete * math.sin(a - 0.4))
                    p2 = (sx + tete * math.cos(a + 0.4), sy + tete * math.sin(a + 0.4))
                    out.append(f'<polygon points="{sx:.1f},{sy:.1f} {p1[0]:.1f},{p1[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}" fill="{col}"/>')
                out.append(f'<line x1="{ax2:.1f}" y1="{ay2:.1f}" x2="{bx2:.1f}" y2="{by2:.1f}" stroke="{col}" '
                           f'stroke-width="{sw*0.6:.2f}"/>')
                mx, my = (ax2 + bx2) / 2, (ay2 + by2) / 2
                deg = math.degrees(ang)
                if deg > 90 or deg < -90:
                    deg += 180
                out.append(f'<g transform="translate({mx:.1f},{my:.1f}) rotate({deg:.1f})">'
                           f'<rect x="{-fs*(0.33*len(txt)+0.5):.1f}" y="{-fs*0.8:.1f}" width="{fs*(0.66*len(txt)+1):.1f}" height="{fs*1.3:.1f}" fill="#FFFFFF"/>'
                           f'<text x="0" y="{fs*0.3:.1f}" font-family="IBM Plex Mono" font-weight="600" font-size="{fs:.1f}" '
                           f'fill="{col}" text-anchor="middle">{txt}</text></g>')
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.1f} {y0:.1f} {w:.1f} {h:.1f}" '
                f'width="{self.largeur_mm}mm" height="{self.largeur_mm*h/w:.1f}mm">' + "".join(out) + "</svg>")


# ---------------------------------------------------------------- caisson type
W, H, D, T = 600, 720, 560, 38          # épaisseur volontairement exagérée pour la lisibilité
TF = 12                                   # fond mince


def panneaux_caisson():
    return {
        "fond": (T, D - TF - 20, T, W - T, D - 20, H - T),
        "cote_g": (0, 0, 0, T, D, H),
        "bas": (T, 0, 0, W - T, D, T),
        "trav_ar": (T, D - 110, H - T, W - T, D - 20 - TF, H),
        "trav_av": (T, 0, H - T, W - T, 100, H),
        "cote_d": (W - T, 0, 0, W, D, H),
    }


ORDRE = ["fond", "cote_g", "bas", "trav_ar", "trav_av", "cote_d"]


def etape_caisson(n, largeur_mm=70):
    """Étapes 1 à 5 du montage d'un meuble bas. La pièce ajoutée est en terracotta."""
    p = panneaux_caisson()
    presents = {1: ["cote_g", "cote_d"], 2: ["cote_g", "cote_d", "bas"],
                3: ["cote_g", "cote_d", "bas", "trav_av", "trav_ar"],
                4: ORDRE, 5: ORDRE}[n]
    nouveaux = {1: ["cote_g", "cote_d"], 2: ["bas"], 3: ["trav_av", "trav_ar"], 4: ["fond"], 5: []}[n]
    d = Dessin(largeur_mm, trait_pt=2.0)
    decal = {}
    if n == 1:
        decal = {"cote_g": -90, "cote_d": 90}
    for nom in ORDRE:
        if nom not in presents:
            continue
        x0, y0, z0, x1, y1, z1 = p[nom]
        dx = decal.get(nom, 0)
        dz = 0
        if n == 2 and nom == "bas":
            dz = -150
        if n == 3 and nom in ("trav_av", "trav_ar"):
            dz = 170
        dy = 0
        if n == 4 and nom == "fond":
            dy = 420
        fill = TERRA_CLAIR if nom in nouveaux else "#FFFFFF"
        d.boite(Boite(x0 + dx, y0 + dy, z0 + dz, x1 + dx, y1 + dy, z1 + dz, fill=fill))
    if n == 5:  # pieds réglables
        for (px, py) in ((60, 60), (W - 100, 60)):
            d.items.insert(0, ("boite", Boite(px, py, -110, px + 40, py + 40, 0)))
        for (px, py) in ((60, D - 120), (W - 100, D - 120)):
            d.items.insert(0, ("boite", Boite(px, py, -110, px + 40, py + 40, 0)))
    if n == 2:
        d.fleche((W / 2, 0, -330), (W / 2, 0, -190))
    if n == 3:
        d.fleche((W / 2, 0, H + 380), (W / 2, 0, H + 240))
    if n == 4:
        d.fleche((W / 2, D + 330, H * 0.5), (W / 2, D + 40, H * 0.5))
    return d.svg()


def anatomie(largeur_mm=120):
    """Vue éclatée simplifiée d'un meuble bas, avec repères numérotés."""
    p = panneaux_caisson()
    d = Dessin(largeur_mm, trait_pt=2.2)
    # pieds
    pieds = [(60, D - 120), (W - 100, D - 120), (60, 60), (W - 100, 60)]
    for (px, py) in pieds:
        d.boite(Boite(px, py, -130, px + 40, py + 40, 0))
    for nom in ORDRE:
        x0, y0, z0, x1, y1, z1 = p[nom]
        d.boite(Boite(*p[nom]))
    # tablette
    d.items.insert(len(d.items) - 1, ("boite", Boite(T, 40, 330, W - T, D - 60, 330 + 30)))
    # porte, sortie vers la gauche pour laisser voir l'intérieur
    d.items.insert(0, ("boite", Boite(-W - 160, -120, 0, -160, -98, H, fill=CANARD_CLAIR)))
    d.items.insert(1, ("boite", Boite(-150, -80, H - 160, -70, -40, H - 100, fill=TERRA_CLAIR)))
    d.boite(Boite(-20, -230, -130, W + 20, -214, -10, fill=SABLE))
    d.repere((W, D * 0.5, H * 0.35), "1", dx=230, dy=0)
    d.repere((W / 2 + 80, D - 35, H * 0.62), "2", dx=430, dy=-60)
    d.repere((W * 0.5, 50, H), "3", dx=0, dy=-170)
    d.repere((W * 0.5, 150, T), "4", dx=430, dy=40)
    d.repere((W * 0.45, 200, 360), "5", dx=470, dy=-10)
    d.repere((-W / 2 - 160, -120, H * 0.5), "6", dx=-180, dy=0)
    d.repere((-110, -80, H - 100), "7", dx=0, dy=-170)
    d.repere((W - 80, 60, -110), "8", dx=300, dy=60)
    d.repere((W * 0.3, -230, -70), "9", dx=0, dy=150)
    return d.svg(marge=80)


def couverture(largeur_mm=150):
    """Meuble bas qui se décompose en ses 5 panneaux."""
    p = panneaux_caisson()
    d = Dessin(largeur_mm, trait_pt=2.6)
    ecart = {"fond": (0, 260, 0), "cote_g": (-230, 0, 0), "bas": (0, 0, -230),
             "trav_ar": (0, 120, 240), "trav_av": (0, -60, 240), "cote_d": (340, 0, 0)}
    couleurs = {"cote_g": "#FFFFFF", "cote_d": "#FFFFFF", "bas": TERRA_CLAIR, "fond": CANARD_CLAIR,
                "trav_ar": "#FFFFFF", "trav_av": "#FFFFFF"}
    for nom in ORDRE:
        x0, y0, z0, x1, y1, z1 = p[nom]
        ex, ey, ez = ecart[nom]
        d.boite(Boite(x0 + ex, y0 + ey, z0 + ez, x1 + ex, y1 + ey, z1 + ez, fill=couleurs[nom]))
    return d.svg(marge=40)


def mesure_mur(largeur_mm=78):
    """Mesurer un mur en trois points (bas, milieu, haut), vue de face."""
    d = Dessin(largeur_mm, trait_pt=2.0)
    L, Hm = 3200, 2500
    d.boite(Boite(0, 0, 0, L, 1, Hm, faces=("avant",)))
    for z, lab in ((150, "A"), (1250, "B"), (2350, "C")):
        d.cote((0, 0, z), (L, 0, z), {"A": "3 212", "B": "3 205", "C": "3 198"}[lab])
    return d.svg(marge=80)


if __name__ == "__main__":
    import pathlib
    out = pathlib.Path(__file__).resolve().parents[1] / "illustrations"
    (out / "montage").mkdir(parents=True, exist_ok=True)
    (out / "materiaux").mkdir(parents=True, exist_ok=True)
    (out / "mesures").mkdir(parents=True, exist_ok=True)
    for n in range(1, 6):
        (out / "montage" / f"caisson-etape-{n}.svg").write_text(etape_caisson(n))
    (out / "materiaux" / "anatomie-meuble-bas.svg").write_text(anatomie())
    (out / "materiaux" / "couverture-eclate.svg").write_text(couverture())
    (out / "mesures" / "mur-trois-points.svg").write_text(mesure_mur())
    print("ok")


# ---------------------------------------------------------------- chapitre 1
def _poignee(d, x0, x1, z):
    d.boite(Boite(x0, 0, z, x1, 1, z + 14, fill=ENCRE, faces=("avant",)))


def familles(largeur_mm=150):
    """Vue de face : meuble bas, meuble haut, colonne (une famille = une couleur de repère)."""
    d = Dessin(largeur_mm, trait_pt=2.0)
    F = ("avant",)
    d.boite(Boite(-150, 0, -12, 2350, 1, 0, fill=ENCRE, faces=F))           # sol
    # meuble bas + plan
    for px in (40, 520):
        d.boite(Boite(px, 0, 0, px + 40, 1, 150, faces=F))
    d.boite(Boite(0, 0, 150, 600, 1, 870, faces=F))
    _poignee(d, 220, 380, 800)
    d.boite(Boite(-10, 0, 870, 610, 1, 910, fill=SABLE, faces=F))
    # meuble haut
    d.boite(Boite(800, 0, 1410, 1400, 1, 2130, faces=F))
    _poignee(d, 1020, 1180, 1440)
    # colonne
    for px in (1640, 2120):
        d.boite(Boite(px, 0, 0, px + 40, 1, 150, faces=F))
    d.boite(Boite(1600, 0, 150, 2200, 1, 2310, faces=F))
    d.boite(Boite(1600, 0, 150, 2200, 1, 1110, faces=F))
    _poignee(d, 1820, 1980, 1050)
    _poignee(d, 1820, 1980, 1150)
    d.cote((0, 0, 150), (0, 0, 870), "720", decal=(-130, 0))
    d.cote((800, 0, 1410), (800, 0, 2130), "360 à 720", decal=(-130, 0))
    d.cote((2200, 0, 150), (2200, 0, 2310), "2160 ou 2340", decal=(150, 0))
    d.texte((300, 0, -170), "MEUBLE BAS", 1.25)
    d.texte((1100, 0, 1250), "MEUBLE HAUT", 1.25)
    d.texte((1900, 0, -170), "COLONNE", 1.25)
    return d.svg(marge=70)


def facades(largeur_mm=140):
    """Trois façades de meuble bas : porte, tiroirs, casserolier."""
    d = Dessin(largeur_mm, trait_pt=2.0)
    F = ("avant",)
    for i, (nom, decoupe) in enumerate((("PORTE", [720]), ("TIROIRS", [180, 180, 180, 180]),
                                         ("CASSEROLIER", [140, 290, 290]))):
        x0 = i * 760
        z = 870
        for hh in decoupe:
            d.boite(Boite(x0, 0, z - hh + 6, x0 + 600, 1, z, faces=F,
                          fill=TERRA_CLAIR if nom == "CASSEROLIER" and hh == 290 else "#FFFFFF"))
            _poignee(d, x0 + 220, x0 + 380, z - 70 if nom != "PORTE" else 790)
            z -= hh
        d.texte((x0 + 300, 0, 60), nom, 1.25)
    return d.svg(marge=60)


def finitions_dessus(largeur_mm=150):
    """Vue de dessus d'un linéaire : joue (A), caissons (B), façades (C), fileur (D), mur (E)."""
    d = Dessin(largeur_mm, trait_pt=2.0)
    F = ("avant",)
    d.boite(Boite(-120, 0, 600, 2010, 1, 680, fill=SABLE, faces=F))          # mur du fond
    d.boite(Boite(1930, 0, -60, 2010, 1, 600, fill=SABLE, faces=F))          # mur de côté
    d.boite(Boite(-22, 0, 0, 0, 1, 600, fill=CANARD_CLAIR, faces=F))         # joue
    for k in range(3):
        x0 = k * 600
        d.boite(Boite(x0, 0, 22, x0 + 600, 1, 600, faces=F))
        d.boite(Boite(x0 + 2, 0, 0, x0 + 598, 1, 20, fill=TERRA_CLAIR, faces=F))
    d.boite(Boite(1800, 0, 0, 1930, 1, 20, fill=ENCRE, faces=F))            # fileur
    d.repere((-11, 0, 300), "A", dx=-170, dy=0)
    d.repere((900, 0, 300), "B", dx=0, dy=0)
    d.repere((300, 0, 10), "C", dx=0, dy=150)
    d.repere((1865, 0, 10), "D", dx=0, dy=150)
    d.repere((1000, 0, 640), "E", dx=0, dy=-150)
    return d.svg(marge=60)


def coupe_cotee(largeur_mm=120):
    """Vue de côté : les hauteurs et profondeurs courantes d'une cuisine (en mm)."""
    d = Dessin(largeur_mm, trait_pt=1.8)
    F = ("avant",)
    d.boite(Boite(-80, 0, -12, 0, 1, 2400, fill=SABLE, faces=F))             # mur
    d.boite(Boite(-80, 0, -12, 900, 1, 0, fill=ENCRE, faces=F))              # sol
    for px in (60, 470):
        d.boite(Boite(px, 0, 0, px + 30, 1, 150, faces=F))                    # pieds
    d.boite(Boite(522, 0, 0, 535, 1, 140, fill=SABLE, faces=F))              # plinthe en retrait
    d.boite(Boite(0, 0, 150, 580, 1, 870, faces=F))                          # caisson bas
    d.boite(Boite(580, 0, 150, 598, 1, 870, fill=TERRA_CLAIR, faces=F))      # façade
    d.boite(Boite(0, 0, 870, 625, 1, 910, fill=SABLE, faces=F))              # plan de travail
    d.boite(Boite(0, 0, 910, 10, 1, 1410, fill=CANARD_CLAIR, faces=F))       # crédence
    d.boite(Boite(0, 0, 1410, 350, 1, 2130, faces=F))                        # meuble haut
    d.boite(Boite(350, 0, 1410, 368, 1, 2130, fill=TERRA_CLAIR, faces=F))
    d.cote((625, 0, 0), (625, 0, 150), "150", decal=(230, 0))
    d.cote((625, 0, 150), (625, 0, 870), "720", decal=(230, 0))
    d.cote((625, 0, 0), (625, 0, 910), "850 à 950", decal=(430, 0))
    d.cote((368, 0, 910), (368, 0, 1410), "500 à 600", decal=(230, 0))
    d.cote((0, 0, 2130), (368, 0, 2130), "320 à 400", decal=(0, -110))
    d.cote((0, 0, 0), (625, 0, 0), "600 à 650", decal=(0, 150))
    d.texte((180, 0, 1770), "Meuble haut", 1.0, anc="start") if False else None
    for (x, z, t) in ((175, 1760, "HAUT"), (290, 520, "BAS"), (175, 1150, "CRÉDENCE"),
                      (310, 950, "PLAN DE TRAVAIL")):
        d.texte((x, 0, z), t, 0.72)
    return d.svg(marge=70)


# ---------------------------------------------------------------- outils communs (vues à plat)
def _seg(d, a, b, couleur=ENCRE, tirets=False, epais=1.0):
    d.items.append(("segment", (proj(*a), proj(*b), couleur, tirets, epais)))


_svg_orig = Dessin.svg


def _svg_avec_segments(self, marge=60):
    segs = [it for it in self.items if it[0] == "segment"]
    self.items = [it for it in self.items if it[0] != "segment"]
    for _, (a, b, *_r) in segs:  # pour le cadrage
        self.items.append(("fleche", (a, a, "none")))
        self.items.append(("fleche", (b, b, "none")))
    base = _svg_orig(self, marge)
    self.items = [it for it in self.items if not (it[0] == "fleche" and it[1][2] == "none")] + segs
    # tracer les segments à la même échelle
    vb = base.split('viewBox="')[1].split('"')[0].split()
    w = float(vb[2])
    unite = w / (self.largeur_mm / 25.4 * 72)
    sw = self.trait_pt * unite
    extra = ""
    for _, (a, b, col, tir, ep) in segs:
        dash = f' stroke-dasharray="{sw*3:.1f},{sw*2:.1f}"' if tir else ""
        extra += (f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{col}" '
                  f'stroke-width="{sw*ep:.2f}" stroke-linecap="round"{dash}/>')
    i = base.find("<circle ")
    return base[:i] + extra + base[i:] if i > 0 else base.replace("</svg>", extra + "</svg>")


Dessin.svg = _svg_avec_segments
F2 = ("avant",)


def _rect(d, x0, z0, x1, z1, fill="#FFFFFF"):
    d.boite(Boite(x0, 0, z0, x1, 1, z1, fill=fill, faces=F2))


# ---------------------------------------------------------------- implantations (vue de dessus)
def implantation(type_="L", largeur_mm=70):
    """Plan vue de dessus. Mur = sable, meubles bas = blanc, E évier, P plaque, R réfrigérateur."""
    d = Dessin(largeur_mm, trait_pt=1.6)
    P = 600
    specs = {
        "lineaire": (3600, 2400, [(0, 2400 - P, 3600, 2400)], {"R": (300, 2100), "E": (1500, 2100), "P": (2900, 2100)}),
        "L": (3200, 2600, [(0, 2600 - P, 3200, 2600), (0, 0, P, 2600 - P)], {"R": (300, 400), "E": (1300, 2300), "P": (2700, 2300)}),
        "U": (3000, 2800, [(0, 2800 - P, 3000, 2800), (0, 0, P, 2800 - P), (3000 - P, 0, 3000, 2800 - P)],
              {"R": (300, 500), "E": (1500, 2500), "P": (2700, 900)}),
        "parallele": (3200, 2400, [(0, 2400 - P, 3200, 2400), (0, 0, 3200, P)], {"R": (300, 2100), "E": (1600, 2100), "P": (1600, 300)}),
        "ilot": (4200, 3600, [(0, 3600 - P, 4200, 3600), (1200, 1200, 3000, 2100)], {"R": (300, 3300), "E": (2100, 3300), "P": (2100, 1650)}),
        "peninsule": (3600, 3000, [(0, 3000 - P, 3600, 3000), (3600 - P, 1000, 3600, 3000 - P)], {"R": (300, 2700), "E": (1800, 2700), "P": (3300, 1500)}),
        "G": (3600, 3400, [(0, 3400 - P, 3600, 3400), (0, 400, P, 3400 - P), (3600 - P, 1000, 3600, 3400 - P), (1500, 400, 3600 - P, 400 + P)],
              {"R": (300, 800), "E": (1800, 3100), "P": (3300, 2000)}),
    }
    W, D, runs, pts = specs[type_]
    e = 120
    _rect(d, -e, D, W + e, D + e, SABLE)                       # mur du fond
    _rect(d, -e, -e, 0, D, SABLE)                              # mur gauche
    if type_ in ("U", "peninsule", "lineaire", "L", "parallele", "ilot"):
        _rect(d, W, -e, W + e, D, SABLE)                       # mur droit
    for (x0, z0, x1, z1) in runs:
        _rect(d, x0, z0, x1, z1)
    c = [pts["R"], pts["E"], pts["P"]]
    for i in range(3):
        a, b = c[i], c[(i + 1) % 3]
        _seg(d, (a[0], 0, a[1]), (b[0], 0, b[1]), TERRA, tirets=True, epais=0.9)
    for k, (x, z) in pts.items():
        d.repere((x, 0, z), k, dx=0, dy=0, couleur=CANARD if k == "R" else ENCRE)
    return d.svg(marge=40)


# ---------------------------------------------------------------- réglages et pose
def charniere_reglage(largeur_mm=80):
    """Porte et ses trois réglages : 1 latéral, 2 hauteur, 3 profondeur."""
    d = Dessin(largeur_mm, trait_pt=2.0)
    d.boite(Boite(0, 40, 0, 400, 560, 700))                    # caisson
    d.boite(Boite(0, 0, 0, 400, 20, 700, fill=CANARD_CLAIR))   # porte
    d.boite(Boite(330, 20, 520, 380, 60, 600, fill=TERRA_CLAIR))  # charnière
    d.fleche((180, 0, 560), (60, 0, 560), TERRA)
    d.fleche((180, 0, 560), (300, 0, 560), TERRA)
    d.fleche((200, 0, 380), (200, 0, 240), TERRA)
    d.fleche((200, 0, 380), (200, 0, 520), TERRA)
    d.fleche((480, -60, 650), (480, -260, 650), TERRA)
    d.fleche((480, -60, 650), (480, 140, 650), TERRA)
    d.repere((60, 0, 560), "1", dx=-110, dy=-40)
    d.repere((200, 0, 240), "2", dx=-140, dy=60)
    d.repere((480, -260, 650), "3", dx=60, dy=-80)
    return d.svg(marge=50)


def mise_a_niveau(largeur_mm=80):
    """Vue de face : niveau posé sur le caisson, on tourne le pied pour corriger."""
    d = Dessin(largeur_mm, trait_pt=2.0)
    _rect(d, -100, -12, 800, 0, ENCRE)
    for px in (60, 540):
        _rect(d, px, 0, px + 40, 150 if px == 60 else 110)
    _rect(d, 0, 150, 600, 870)
    _rect(d, 80, 870, 520, 920, SABLE)                          # niveau
    d.items.append(("boite", Boite(285, 0, 880, 315, 1, 910, fill=TERRA, faces=F2)))
    d.fleche((640, 0, 60), (640, 0, 190), TERRA)
    d.texte((300, 0, 960), "NIVEAU", 0.9)
    d.repere((560, 0, 60), "1", dx=-200, dy=-80)
    return d.svg(marge=60)


def rail_mural(largeur_mm=80):
    """Vue de face : rail fixé au mur, meuble haut accroché par ses suspentes."""
    d = Dessin(largeur_mm, trait_pt=2.0)
    _rect(d, -100, 0, 1500, 2400, SABLE)
    _rect(d, -100, 870, 1500, 910, "#FFFFFF")                   # plan de travail
    _rect(d, 0, 1990, 1400, 2030, ENCRE)                        # rail
    for x in (100, 500, 900, 1300):
        d.items.append(("boite", Boite(x - 12, 0, 1998, x + 12, 1, 2022, fill="#FFFFFF", faces=F2)))
    _rect(d, 100, 1310, 700, 2030)                              # meuble posé
    _rect(d, 800, 1460, 1400, 2180, TERRA_CLAIR)               # meuble en cours
    d.fleche((1100, 0, 2400), (1100, 0, 2230), TERRA)
    d.cote((0, 0, 910), (0, 0, 1310), "500 à 600", decal=(-150, 0))
    d.repere((300, 0, 2010), "1", dx=0, dy=-200)
    return d.svg(marge=60)


def decoupe_evier(largeur_mm=110):
    """Vue de dessus : gabarit tracé, trous aux angles, découpe à la scie sauteuse."""
    d = Dessin(largeur_mm, trait_pt=1.8)
    _rect(d, 0, 0, 1800, 620, SABLE)
    x0, z0, x1, z1 = 600, 110, 1360, 540
    for a, b in (((x0, z0), (x1, z0)), ((x1, z0), (x1, z1)), ((x1, z1), (x0, z1)), ((x0, z1), (x0, z0))):
        _seg(d, (a[0], 0, a[1]), (b[0], 0, b[1]), ENCRE, tirets=True, epais=1.0)
    for (x, z) in ((x0 + 30, z0 + 30), (x1 - 30, z0 + 30), (x1 - 30, z1 - 30), (x0 + 30, z1 - 30)):
        d.items.append(("boite", Boite(x - 14, 0, z - 14, x + 14, 1, z + 14, fill=ENCRE, faces=F2)))
    d.fleche((x0 + 60, 0, z1 + 30), (x1 - 80, 0, z1 + 30), TERRA)
    d.cote((0, 0, 0), (0, 0, 620), "620", decal=(-110, 0))
    d.repere((x0 + 30, 0, z0 + 30), "1", dx=-150, dy=60)
    d.repere((x1 - 200, 0, z1 + 30), "2", dx=0, dy=-110)
    return d.svg(marge=60)


def joint_silicone(largeur_mm=70):
    """Coupe : joint entre plan de travail et crédence, bon (coche) et mauvais (croix)."""
    d = Dessin(largeur_mm, trait_pt=2.0)
    for k, ok in ((0, True), (700, False)):
        _rect(d, k, 0, k + 80, 500, SABLE)                     # mur
        _rect(d, k + 80, 0, k + 520, 40)                        # plan
        if ok:
            d.items.append(("boite", Boite(k + 80, 0, 40, k + 110, 1, 70, fill=CANARD, faces=F2)))
        d.texte((k + 300, 0, -120), "✓ JOINT CONTINU" if ok else "✕ JOUR OUVERT", 0.9,
                couleur=CANARD if ok else TERRA)
    return d.svg(marge=40)


# ---------------------------------------------------------------- V2 : nouveaux dessins
def circulation(type_="bonne", largeur_mm=72):
    """Vue de dessus d'une cuisine parallèle : passage étroit (mauvais) ou confortable (bon)."""
    d = Dessin(largeur_mm, trait_pt=1.6)
    passage = 700 if type_ == "mauvaise" else 1200
    L, P = 3000, 600
    D = 2 * P + passage
    _rect(d, -100, D, L + 100, D + 100, SABLE)
    _rect(d, -100, -100, L + 100, 0, SABLE)
    _rect(d, 0, D - P, L, D)
    _rect(d, 0, 0, L, P)
    # porte de lave-vaisselle ouverte et porte de four ouverte
    _rect(d, 900, D - P - 550, 1500, D - P, TERRA_CLAIR)
    _rect(d, 1100, P, 1700, P + 520, TERRA_CLAIR)
    d.cote((2600, 0, P), (2600, 0, D - P), str(passage), decal=(0, 0))
    return d.svg(marge=50)


def raccord_evier(largeur_mm=90):
    """Vue de face sous l'évier : arrivées, robinets d'arrêt, siphon, évacuation en pente."""
    d = Dessin(largeur_mm, trait_pt=1.8)
    _rect(d, -100, -12, 1100, 0, ENCRE)
    _rect(d, 0, 0, 1000, 870)                                    # meuble
    _rect(d, -40, 870, 1040, 910, SABLE)                         # plan
    _rect(d, 250, 700, 750, 870, "#FFFFFF")                      # bac
    for x, col in ((380, TERRA), (620, CANARD)):                 # arrivées chaude / froide
        _seg(d, (x, 0, 150), (x, 0, 560), col, epais=1.6)
        d.items.append(("boite", Boite(x - 30, 0, 300, x + 30, 1, 340, fill=col, faces=F2)))
    _seg(d, (500, 0, 700), (500, 0, 560), ENCRE, epais=2.2)       # bonde
    _seg(d, (500, 0, 560), (500, 0, 420), ENCRE, epais=2.2)
    _seg(d, (500, 0, 420), (620, 0, 420), ENCRE, epais=2.2)       # siphon (U simplifié)
    _seg(d, (620, 0, 420), (620, 0, 480), ENCRE, epais=2.2)
    _seg(d, (620, 0, 480), (1000, 0, 440), ENCRE, epais=2.2)      # évacuation en pente
    _seg(d, (1000, 0, 440), (1300, 0, 410), ENCRE, epais=2.2)
    d.repere((380, 0, 200), "1", dx=-200, dy=0)
    d.repere((380, 0, 320), "2", dx=-200, dy=-60)
    d.repere((560, 0, 420), "3", dx=0, dy=180)
    d.repere((1150, 0, 425), "4", dx=60, dy=-150)
    return d.svg(marge=60)


COMPOSITIONS = {
    1: ("#D9C7A7", "#B48A5A", "#F3EEE6", "#C8B79A"),   # bas, haut/plan, crédence, accent
    2: ("#24324A", "#F1ECE2", "#E5DED2", "#B8933F"),
    3: ("#1E1E1E", "#FFFFFF", "#F2F2F2", "#8A8A8A"),
    4: ("#8DA287", "#F2EBDF", "#C7603D", "#B0855A"),
    5: ("#8C8C88", "#6A4A33", "#D7D4CF", "#2B2B2B"),
    6: ("#C2603D", "#EFE6D6", "#F7F2E8", "#9C8B6A"),
}


def composition(n=1, largeur_mm=70):
    """Vue de face simplifiée : meubles bas, plan, crédence, meubles hauts, poignées."""
    bas, haut, cred, acc = COMPOSITIONS[n]
    d = Dessin(largeur_mm, trait_pt=1.4)
    _rect(d, 0, 910, 1800, 1410, cred)
    for i in range(3):
        _rect(d, i * 600, 150, i * 600 + 600, 870, bas)
        d.items.append(("boite", Boite(i * 600 + 220, 0, 790, i * 600 + 380, 1, 810, fill=acc, faces=F2)))
        _rect(d, i * 600, 1410, i * 600 + 600, 2130, haut)
        d.items.append(("boite", Boite(i * 600 + 220, 0, 1440, i * 600 + 380, 1, 1460, fill=acc, faces=F2)))
    _rect(d, -20, 870, 1820, 910, haut if n not in (2, 3) else acc)
    _rect(d, 0, 0, 1800, 150, bas)
    return d.svg(marge=40)


# ---------------------------------------------------------------- cas pratiques
PROJETS = {
    "studio": dict(W=2600, D=1800, runs=[("A", 0, [(600, "R"), (450, "LV"), (600, "E"), (600, "P"), (300, "É"), (50, "f")])],
                   hauts=[(600, ""), (450, ""), (600, ""), (600, "H"), (300, "")], fenetre=None, porte="C"),
    "famille": dict(W=3200, D=2400, runs=[("A", 0, [(1000, "∟"), (800, "E"), (600, "LV"), (600, "R"), (150, "É"), (50, "f")]),
                                          ("B", 600, [(600, "P"), (600, "T"), (600, "F")])],
                    hauts=[(1000, ""), (1400, None), (600, "S"), (200, None)], fenetre=(1200, 1000), porte="C"),
    "u": dict(W=3000, D=3000, runs=[("A", 0, [(1000, "∟"), (800, "E"), (600, "LV"), (600, "T")]),
                                   ("B", 600, [(50, "f"), (900, "P"), (600, "T"), (450, "")]),
                                   ("C", 600, [(50, "f"), (600, "F"), (600, "R"), (600, "T"), (150, "É")])],
              hauts=[(1000, ""), (1400, None), (600, "")], fenetre=(1100, 1000), porte="D"),
    "ilot": dict(W=4200, D=3800, runs=[("A", 0, [(600, "R"), (600, "F"), (600, "T"), (900, "E"), (600, "LV"), (600, "T"), (250, "É"), (50, "f")])],
                 ilot=(900, 1800, 2400, 1000, [(900, "P"), (600, "C"), (600, "T"), (300, "")]),
                 hauts=[(600, "S"), (600, None), (600, ""), (900, ""), (600, ""), (600, ""), (300, "")], fenetre=None, porte="D"),
}
PROJETS["exemple"] = PROJETS["famille"]


def plan_projet(nom="famille", largeur_mm=120):
    """Plan de dessus coté d'un cas pratique (mm). Codes : E évier, P plaque, R réfrigérateur, LV lave-vaisselle,
    F four, T tiroirs, C casserolier, É épices, ∟ angle, f fileur."""
    sp = PROJETS[nom]
    W, D, P = sp["W"], sp["D"], 600
    d = Dessin(largeur_mm, trait_pt=1.5)
    e = 110
    _rect(d, -e, D, W + e, D + e, SABLE)
    _rect(d, -e, -e, 0, D, SABLE)
    _rect(d, W, -e, W + e, D, SABLE)
    _rect(d, -e, -e, W + e, 0, SABLE)
    if sp.get("porte") in ("C", "D"):
        _rect(d, W * 0.55, -e, W * 0.55 + 800, 0, "#FFFFFF")
    poses = []
    for cote, debut, modules in sp["runs"]:
        pos = debut
        for w, code in modules:
            if cote == "A":
                box = (pos, D - P, pos + w, D)
            elif cote == "B":
                box = (0, D - pos - w, P, D - pos)
            else:
                box = (W - P, D - pos - w, W, D - pos)
            poses.append((box, code, w))
            pos += w
    if "ilot" in sp:
        x0, z0, L, prof, mods = sp["ilot"]
        x = x0
        for w, code in mods:
            poses.append(((x, z0, x + w, z0 + prof), code, w))
            x += w
    for (x0, z0, x1, z1), code, w in poses:
        fill = TERRA_CLAIR if code in ("E", "P") else (CANARD_CLAIR if code in ("R", "F", "LV") else "#FFFFFF")
        _rect(d, x0, z0, x1, z1, fill)
        if code and w >= 300:
            d.texte(((x0 + x1) / 2, 0, (z0 + z1) / 2 + 20), code, 0.8)
    d.cote((0, 0, D + e), (W, 0, D + e), f"{W}", decal=(0, -140))
    d.cote((-e, 0, 0), (-e, 0, D), f"{D}", decal=(-140, 0))
    return d.svg(marge=60)


def elevation(nom="famille", largeur_mm=140):
    """Vue de face du mur A : meubles bas, plan, crédence, meubles hauts, cotes de largeur."""
    sp = PROJETS[nom]
    mods = sp["runs"][0][2]
    W = sum(w for w, _ in mods)
    d = Dessin(largeur_mm, trait_pt=1.5)
    _rect(d, -100, -12, W + 100, 0, ENCRE)
    _rect(d, 0, 910, W, 1410, SABLE)
    x = 0
    for w, code in mods:
        if code in ("R",):
            _rect(d, x, 0, x + w, 1850, CANARD_CLAIR)
        elif code == "F":
            _rect(d, x, 0, x + w, 2160, "#FFFFFF")
            _rect(d, x + 40, 900, x + w - 40, 1500, CANARD_CLAIR)
        else:
            _rect(d, x, 0, x + w, 150)
            _rect(d, x, 150, x + w, 870, TERRA_CLAIR if code in ("E", "P") else "#FFFFFF")
        if w >= 300:
            d.texte((x + w / 2, 0, 470), code, 0.85)
        x += w
    _rect(d, -10, 870, W + 10, 910, "#FFFFFF")
    x = 0
    for w, code in sp["hauts"]:
        if code == "S":
            _rect(d, x, 1900, x + w, 2160, "#FFFFFF")
        elif code is not None:
            _rect(d, x, 1410, x + w, 2130, "#FFFFFF" if code != "H" else SABLE)
        x += w
    if sp.get("fenetre"):
        fx, fw = sp["fenetre"]
        _rect(d, fx, 1050, fx + fw, 2200, "#EAF3F4")
    d.cote((0, 0, 0), (W, 0, 0), f"{W}", decal=(0, 150))
    d.cote((W, 0, 0), (W, 0, 910), "910", decal=(160, 0))
    d.cote((W, 0, 910), (W, 0, 1410), "500", decal=(160, 0))
    return d.svg(marge=60)
