"""Le dessin des plans techniques : la vue de face de chaque mur équipé, et la vue de dessus. Le même trait sert à l'écran (SVG) et au papier (PDF).

Le style reprend le plan technique du guide « Ma cuisine de A à Z » et le plan 2D de son Atelier : murs hachurés, façades, plan de travail et plinthe continus,
repères rouges pour l'électricité et bleus pour l'eau, chaînes de cotes en millimètres, échelle des hauteurs depuis le sol fini.
"""
from __future__ import annotations

import itertools
import math
from dataclasses import dataclass, field
from html import escape

from .plan import FORMES, MURS, PASSAGE, PLAN_TRAVAIL, Plan, Pose, devant, longueur, mm, placer

INK, MUTED, FAINT, SAND, PLINTH, TOP, PALE, TEAL, FIRE = "#1e2528", "#6b7477", "#b9bfc1", "#f3eee6", "#e3ded6", "#f4d3c6", "#d5e6ea", "#2e6e7e", "#d2603a"
COULEURS = {"meuble": INK, "ouverture": MUTED, "elec": "#b3261e", "eau": "#1f4e79", "gaz": "#9a6a12", "air": TEAL}
OK = "#4f7a3a"
SCALES = (5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500)
PLINTHE, EPAISSEUR = 12, 4   # hauteur de plinthe et épaisseur du plan de travail dessinées, en cm (courantes)
ECRAN = 1.7                  # agrandissement des chiffres à l'écran
W_MM, H_MM = 180.0, 158.0    # la place d'un dessin sur la feuille


@dataclass
class Dessin:
    nom: str
    w: float
    h: float
    echelle: int
    z: float = 1.0       # taille des chiffres et des repères : 1 sur le papier, plus sur un écran de téléphone
    ops: list[tuple] = field(default_factory=list)
    pris: list[tuple[float, float, float, float]] = field(default_factory=list)   # places déjà écrites
    geo: dict = field(default_factory=dict)   # vue de dessus : de quoi déplacer un meuble au doigt

    def trait(self, x1, y1, x2, y2, w=0.25, c=INK, dash=False) -> None:
        self.ops.append(("line", x1, y1, x2, y2, w, c, dash))

    def rect(self, x, y, w, h, lw=0.25, c=INK, fill=None, dash=False, r=0.0) -> None:
        if r <= 0 or min(w, h) <= 2 * r:
            pts = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
        else:
            pts = [(cx + r * math.cos(a), cy + r * math.sin(a)) for cx, cy, q in ((x + w - r, y + r, -1), (x + w - r, y + h - r, 0), (x + r, y + h - r, 1), (x + r, y + r, 2)) for a in ((q + i / 4) * math.pi / 2 for i in range(5))]
        self.forme(pts, lw, c, fill, dash)

    def forme(self, pts, lw=0.25, c=INK, fill=None, dash=False, close=True) -> None:
        self.ops.append(("poly", pts, lw, c, fill, dash, close))

    def rond(self, x, y, rx, ry=None, lw=0.25, c=INK, fill=None) -> None:
        ry = ry or rx
        self.forme([(x + rx * math.cos(a * math.pi / 18), y + ry * math.sin(a * math.pi / 18)) for a in range(36)], lw, c, fill)

    def texte(self, x, y, s, size=2.6, c=INK, anchor="middle", bold=False, turn=False, mono=False) -> None:
        """`y` : le milieu du texte. `turn` : écrit de bas en haut. `mono` : les chiffres et les repères."""
        self.ops.append(("text", x, y, str(s), size, c, anchor, bold, turn, mono))

    def fond(self, x: float, y: float, w: float, h: float, c: str = "#ffffff") -> None:
        self.ops.append(("poly", [(x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2)], 0, None, c, False, True))

    def libre(self, spots: list[tuple[float, float]], w: float, h: float) -> tuple[float, float]:
        """La première place où rien n'est écrit, sinon celle qui gêne le moins ; elle est ensuite prise."""
        def over(p):
            a = (p[0] - w / 2, p[1] - h / 2, p[0] + w / 2, p[1] + h / 2)
            return sum(max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1])) for b in self.pris)
        best = min(spots, key=lambda p: (round(over(p), 2), spots.index(p)))
        self.pris.append((best[0] - w / 2, best[1] - h / 2, best[0] + w / 2, best[1] + h / 2))
        return best

    def cadre(self) -> tuple[float, float]:
        """À l'écran, pas de marge perdue : de quelle abscisse à quelle abscisse le dessin s'étend."""
        xs = [x for op in self.ops for x in ((op[1], op[3]) if op[0] == "line" else [q[0] for q in op[1]] if op[0] == "poly" else self._etendue(op))]
        return max(0.0, min(xs, default=0) - 2), min(self.w, max(xs, default=self.w) + 2)

    @staticmethod
    def _etendue(op: tuple) -> tuple[float, float]:
        _, x, _, s, size, _, anchor, _, turn, _ = op
        w = size if turn else len(s) * size * 0.6
        return {"middle": (x - w / 2, x + w / 2), "start": (x, x + w), "end": (x - w, x)}["middle" if turn else anchor]

    def svg(self) -> str:
        x0, x1 = self.cadre()
        out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.1f} 0 {x1 - x0:.1f} {self.h:.1f}" font-family="Inter, Arial, Helvetica, sans-serif" role="img"><title>{escape(self.nom)}</title>'
               f'<style>.m{{font-family:"IBM Plex Mono",ui-monospace,"Roboto Mono",Menlo,Consolas,monospace}}</style><rect x="0" y="0" width="{self.w:.1f}" height="{self.h:.1f}" fill="#ffffff"/>']
        for op in self.ops:
            if op[0] == "line":
                _, a, b, c, e, w, col, dash = op
                out.append(f'<path d="M{a:.2f} {b:.2f}L{c:.2f} {e:.2f}" stroke="{col}" stroke-width="{w}" fill="none"{" stroke-dasharray=\"1.4 1\"" if dash else ""}/>')
            elif op[0] == "poly":
                _, pts, w, c, fill, dash, close = op
                d = "L".join(f"{x:.2f} {y:.2f}" for x, y in pts)
                out.append(f'<path d="M{d}Z" fill="{fill}"/>' if c is None else f'<path d="M{d}{"Z" if close else ""}" stroke="{c}" stroke-width="{w}" stroke-linejoin="round" fill="{fill or "none"}"{" stroke-dasharray=\"1.4 1\"" if dash else ""}/>')
            else:
                _, x, y, s, size, c, anchor, bold, turn, mono = op
                out.append(f'<text{" class=\"m\"" if mono else ""} x="{x:.2f}" y="{y:.2f}" dy="0.36em" font-size="{size:.2f}" fill="{c}" text-anchor="{anchor}"{" font-weight=\"600\"" if bold else ""}{f" transform=\"rotate(-90 {x:.2f} {y:.2f})\"" if turn else ""}>{escape(s)}</text>')
        return "".join(out) + "</svg>"


# ----------------------------------------------------------------------------- cotes

def _scale(cm_w: float, cm_h: float, mm_w: float, mm_h: float) -> int:
    need = max(cm_w * 10 / mm_w, cm_h * 10 / mm_h)
    return next((s for s in SCALES if s >= need), math.ceil(need / 100) * 100)


def _ecarter(at: list[float], gap: float, lo: float, hi: float) -> list[float]:
    """Des étiquettes à leur place, puis écartées juste assez pour se lire, dans l'ordre."""
    if len(at) > 1 and (len(at) - 1) * gap > hi - lo:
        gap = (hi - lo) / (len(at) - 1)
    out = list(at)
    for _ in range(60):
        moved = False
        for i in range(len(out) - 1):
            if (miss := gap - (out[i + 1] - out[i])) > 0.01:
                out[i], out[i + 1], moved = out[i] - miss / 2, out[i + 1] + miss / 2, True
        if out and out[0] < lo:
            out[0], moved = lo, True
        if out and out[-1] > hi:
            out[-1], moved = hi, True
        if not moved:
            break
    return out


def _chaine(d: Dessin, marks: list[float], pos: float, k: float, off: float, *, vertical: bool = False, inward: int = 1, nom: str = "", verts: tuple = (), c: str = INK) -> None:
    """Une ligne de cotes. `marks` en cm, `off` : où est le zéro sur le papier. Un segment trop court réduit puis décale son chiffre au lieu de le superposer."""
    marks = sorted(marks)
    marks = [v for i, v in enumerate(marks) if i == 0 or v - marks[i - 1] > 0.05]
    at = (lambda v: off + v * k) if not vertical else (lambda v: off - v * k)
    lo, hi, z, side = at(marks[0]), at(marks[-1]), d.z, 0
    d.trait(*((lo, pos, hi, pos) if not vertical else (pos, lo, pos, hi)), 0.2, c)
    for v in marks:
        q, t = at(v), 0.85 * z
        d.trait(*((q - t, pos + t, q + t, pos - t) if not vertical else (pos - t, q + t, pos + t, q - t)), 0.35, c)
        d.trait(*((q, pos - t * 1.3, q, pos + t * 1.3) if not vertical else (pos - t * 1.3, q, pos + t * 1.3, q)), 0.12, c)
    for a, b in itertools.pairwise(marks):
        room, mid, n = abs(at(b) - at(a)), (at(a) + at(b)) / 2, mm(b - a)
        green = any(abs(a - x) < 0.1 and abs(b - y) < 0.1 for x, y in verts)
        size, shift = 2.5 * z, 2.0 * z
        if room < len(str(n)) * size * 0.6 + 0.6 * z:
            size *= 0.76
        if room < len(str(n)) * size * 0.6 + 0.2 * z:
            side += 1
            shift = (-1.9 if side % 2 else 2.0) * z
        x, y = (pos - shift * inward, mid) if vertical else (mid, pos - shift * inward)
        wide, tall = len(str(n)) * size * 0.6 + 0.4 * z, size * 0.85
        d.fond(x, y, *((tall, wide) if vertical else (wide, tall)))   # un trait d'axe ne barre pas le chiffre
        d.texte(x, y, n, size, (OK if b - a >= PASSAGE else COULEURS["elec"]) if green else c, bold=green, turn=vertical, mono=True)   # un passage trop étroit se voit
    if nom:
        d.texte(lo - 1.6 * z, pos, nom, 1.9 * z, MUTED, "end")


def _echelle(d: Dessin, marks: dict[float, str], x: float, floor: float, k: float) -> None:
    """À droite : la hauteur de chaque chose depuis le sol fini, dans la couleur de ce qu'elle mesure."""
    z, hs = d.z, sorted(marks)
    top = floor - hs[-1] * k
    d.trait(x, floor, x, top, 0.25)
    ys = [-v for v in _ecarter([h * k for h in hs], 2.9 * z, 0, (floor - top))]
    for h, y in zip(hs, ys, strict=True):
        q = floor - h * k
        d.trait(x - 0.8 * z, q + 0.8 * z, x + 0.8 * z, q - 0.8 * z, 0.35)
        if abs(floor + y - q) > 0.3:
            d.trait(x + 0.8 * z, q, x + 2.2 * z, floor + y, 0.12, MUTED)
        d.texte(x + 2.6 * z, floor + y, mm(h), 2.4 * z, marks[h], "start", mono=True)


def _positions(d: Dessin, marks: dict[float, str], long: float, pos: float, k: float, off: float) -> None:
    """En bas : la distance de chaque repère depuis l'angle gauche, celle que l'électricien et le plombier mesurent sur le mur."""
    z, xs = d.z, sorted(marks)
    d.trait(off, pos, off + long * k, pos, 0.2, MUTED)
    for v in (0, long):
        d.trait(off + v * k - 0.8 * z, pos + 0.8 * z, off + v * k + 0.8 * z, pos - 0.8 * z, 0.3, MUTED)
    label = _ecarter([off + v * k for v in xs], 7.0 * z, off - 1, off + long * k + 1)
    for v, q in zip(xs, label, strict=True):
        p = off + v * k
        d.trait(p - 0.8 * z, pos + 0.8 * z, p + 0.8 * z, pos - 0.8 * z, 0.3, marks[v])
        if abs(p - q) > 0.3:
            d.trait(p, pos + 0.8 * z, q, pos + 2.0 * z, 0.12, MUTED)
        d.texte(q, pos + 3.4 * z, mm(v), 2.3 * z, marks[v], mono=True)
    d.texte(off - 1.6 * z, pos, "repères", 1.9 * z, MUTED, "end")


# ----------------------------------------------------------------------------- symboles

def _numero(d: Dessin, s: Pose, spots: list[tuple[float, float]], high: bool = False) -> None:
    x, y = d.libre(spots, 4.6 * d.z, 4.6 * d.z)
    d.rond(x, y, 2.1 * d.z, lw=0.28, c=TEAL if high else INK, fill="#e3eef0" if high else "#ffffff")
    d.texte(x, y, s.code, (2.5 if len(s.code) < 3 else 1.9) * d.z, bold=True, mono=True)


def _sortie(d: Dessin, s: Pose, x: float, y: float) -> None:
    """Le symbole d'une prise, d'une arrivée d'eau, d'une évacuation, centré sur son axe."""
    z, c = d.z, COULEURS[s.famille]
    if s.forme == "eau":
        d.rond(x - 1.1 * z, y, 1.15 * z, lw=0.3, fill=FIRE)
        d.rond(x + 1.1 * z, y, 1.15 * z, lw=0.3, fill=c)
    elif s.forme == "eau_froide":
        d.rond(x, y, 1.15 * z, lw=0.3, fill=c)
    elif s.forme == "evacuation":
        d.rond(x, y, 1.7 * z, lw=0.5, c=c, fill="#ffffff")
    elif s.forme == "luminaire":
        d.rond(x, y, 1.6 * z, lw=0.35, c=c, fill="#ffffff")
        q = 1.13 * z
        d.trait(x - q, y - q, x + q, y + q, 0.3, c)
        d.trait(x - q, y + q, x + q, y - q, 0.3, c)
    elif s.forme == "gaine":
        d.rond(x, y, 2 * z, lw=0.35, c=c, fill="#ffffff")
        d.texte(x, y, s.signe, 2 * z, c, mono=True)
    else:
        w = max(5.0, len(s.signe) * 1.25 + 1.2) * z
        d.rect(x - w / 2, y - 1.6 * z, w, 3.2 * z, 0.4, c, "#ffffff", r=0.4 * z)
        d.texte(x, y, s.signe, 1.95 * z, c, bold=True, mono=True)


def _taille(d: Dessin, s: Pose) -> tuple[float, float]:
    return {"eau": (4.6, 2.5), "eau_froide": (2.5, 2.5), "evacuation": (3.8, 3.8), "luminaire": (3.4, 3.4), "gaine": (4.2, 4.2)}.get(s.forme, (max(5.0, len(s.signe) * 1.25 + 1.2) + 0.4, 3.6))


def _lettre(d: Dessin, s: Pose, x: float, y: float) -> None:
    z, (w, h) = d.z, _taille(d, s)
    a, b = (w / 2 + 1.5) * z, (h / 2 + 1.2) * z
    lx, ly = d.libre([(x + a, y - b), (x - a, y - b), (x + a, y + b), (x - a, y + b), (x + a, y), (x - a, y), (x, y - b - 0.6 * z), (x, y + b + 0.6 * z)], 2.6 * z * len(s.code), 3.0 * z)
    d.texte(lx, ly, s.code, 3.3 * z, COULEURS[s.famille], bold=True)


# ----------------------------------------------------------------------------- vue de face

def _portes(d: Dessin, x: float, y: float, w: float, h: float, n: int) -> None:
    """Les pointillés partent du côté opposé aux charnières : leur pointe montre de quel côté la porte tourne."""
    for i in range(n):
        a, b = x + w * i / n, x + w * (i + 1) / n
        d.rect(a, y, b - a, h, 0.3, fill=SAND)
        tip, far = (a, b) if i % 2 == 0 else (b, a)
        d.forme([(far, y), (tip, y + h / 2), (far, y + h)], 0.13, MUTED, dash=True, close=False)


def _tiroirs(d: Dessin, x: float, y: float, w: float, h: float, split: tuple[float, ...]) -> None:
    for f in split:
        d.rect(x, y, w, h * f, 0.3, fill=SAND)
        q = y + min(h * f * 0.3, 1.6)
        d.trait(x + w * 0.36, q, x + w * 0.64, q, 0.5)
        y += h * f


def _appareil(d: Dessin, x: float, y: float, w: float, h: float) -> None:
    """Un four ou un micro-ondes encastré."""
    d.rect(x, y, w, h, 0.3, fill="#ffffff")
    d.trait(x + w * 0.12, y + h * 0.12, x + w * 0.88, y + h * 0.12, 0.4)
    d.rect(x + w * 0.1, y + h * 0.24, w * 0.8, h * 0.62, 0.25, fill="#d5d9db")


def _facade(d: Dessin, s: Pose, x: float, y: float, w: float, h: float, k: float) -> None:
    kind, n = FORMES[s.forme].facade, 1 if s.l <= 60 else max(2, round(s.l / 60)) if s.l > 120 else 2
    if kind == "portes":
        _portes(d, x, y, w, h, n)
    elif kind in ("tiroirs", "casserolier"):
        wide = n if s.forme == "ilot" else 1
        for i in range(wide):
            _tiroirs(d, x + w * i / wide, y, w / wide, h, (0.2, 0.4, 0.4) if kind == "casserolier" else (0.5, 0.5) if s.forme == "ilot" else (1 / 3,) * 3)
    elif kind == "four":
        oven = min(h, 59.5 * k)
        _appareil(d, x, y, w, oven)
        if h - oven > 1:
            _tiroirs(d, x, y + oven, w, h - oven, (1,))
    elif kind.startswith("colonne"):
        body = {"colonne": 130, "colonne_four": 60, "colonne_frigo": 178}[kind] * k
        if kind == "colonne_four":
            oven = 59.5 * k
            _portes(d, x, y, w, max(1, h - body - oven), n)
            _appareil(d, x, y + h - body - oven, w, oven)
            _tiroirs(d, x, y + h - body, w, body, (0.5, 0.5))
        else:
            cut = max(1, h - body)
            _portes(d, x, y, w, cut, n)
            _portes(d, x, y + cut, w, h - cut, n)
    elif kind == "ouvert":
        d.rect(x, y, w, h, 0.35, fill="#ffffff")
        for i in (1, 2):
            d.trait(x, y + h * i / 3, x + w, y + h * i / 3, 0.3)
    else:
        d.rect(x, y, w, h, 0.3, fill=SAND)
        if kind == "fileur":
            d.trait(x, y, x + w, y + h, 0.15, MUTED)


def _face(d: Dessin, s: Pose, x: float, y: float, w: float, h: float, k: float, ceiling: float) -> None:
    """Un objet vu de face ; (x, y) est son coin haut gauche."""
    f = s.forme
    if f in PLAN_TRAVAIL and s.y < 1 and s.h >= 60:   # entre la plinthe et le plan de travail, dessinés d'un trait ensuite
        _facade(d, s, x, y + EPAISSEUR * k, w, h - (EPAISSEUR + PLINTHE) * k, k)
    elif f == "hotte":
        low = min(h * 0.3, 8 * k)
        d.rect(x + w * 0.38, ceiling, w * 0.24, y + h - low - ceiling, 0.35, fill="#ffffff")
        d.forme([(x, y + h), (x + w, y + h), (x + w * 0.88, y + h - low), (x + w * 0.12, y + h - low)], 0.4, fill="#ffffff")
    elif f == "refrigerateur":
        d.rect(x, y, w, h, 0.35, MUTED, "#ffffff", dash=True)
        d.trait(x, y + h * 0.35, x + w, y + h * 0.35, 0.2, MUTED, True)
    elif f == "porte":
        d.rect(x, y, w, h, 0.4, fill="#ffffff")
        d.rect(x + w * 0.05, y + h * 0.025, w * 0.9, h * 0.975, 0.15, MUTED)
        d.rond(x + w * (0.88 if s.charnieres == "gauche" else 0.12), y + h * 0.5, 0.5, fill=INK)
    elif f == "fenetre":
        d.rect(x, y, w, h, 0.4, fill="#eaf3f6")
        for a in (0.04, 0.51):
            d.rect(x + w * a, y + h * 0.05, w * 0.45, h * 0.9, 0.18, MUTED)
    elif f == "meuble_vasque":
        slab = min(h * 0.12, 5 * k)
        _portes(d, x, y + slab, w, h - slab, 1 if s.l <= 60 else 2)
        d.rect(x, y, w, slab, 0.35, fill=PALE)
        _robinet(d, x + w / 2, y, k)
    elif f == "lavabo":
        d.forme([(x, y), (x + w, y), (x + w * 0.85, y + h), (x + w * 0.15, y + h)], 0.4, fill=PALE)
        _robinet(d, x + w / 2, y, k)
    elif f in ("miroir", "television"):
        d.rect(x, y, w, h, 0.4, fill=PALE if f == "miroir" else "#d5d9db")
        d.trait(x + w * 0.15, y + h * 0.45, x + w * 0.4, y + h * 0.15, 0.2, "#ffffff")
        d.trait(x + w * 0.2, y + h * 0.65, x + w * 0.6, y + h * 0.18, 0.2, "#ffffff")
    elif f == "wc":
        d.rect(x + w * 0.08, y, w * 0.84, h * 0.42, 0.35, fill="#ffffff", r=0.6)
        d.forme([(x + w * 0.02, y + h * 0.5), (x + w * 0.98, y + h * 0.5), (x + w * 0.72, y + h), (x + w * 0.28, y + h)], 0.35, fill="#ffffff")
        d.rect(x, y + h * 0.42, w, h * 0.08, 0.35, fill=PALE)
    elif f in ("radiateur", "seche_serviettes"):
        d.rect(x, y, w, h, 0.4, fill="#ffffff", r=0.5)
        n = max(3, int((w if f == "radiateur" else h) / 2.4))
        for i in range(1, n):
            d.trait(*((x + w * i / n, y + 0.6, x + w * i / n, y + h - 0.6) if f == "radiateur" else (x + 0.6, y + h * i / n, x + w - 0.6, y + h * i / n)), 0.18, MUTED)
    elif f == "lave_linge":
        d.rect(x, y, w, h, 0.4, fill="#ffffff")
        d.trait(x, y + h * 0.16, x + w, y + h * 0.16, 0.2, MUTED)
        d.rond(x + w / 2, y + h * 0.58, min(w, h) * 0.3, lw=0.35, fill=PALE)
    elif f == "douche":
        d.rect(x, y, w, h, 0.35, TEAL, "#f4f9fa", dash=True)
        d.trait(x + w * 0.5, y + h * 0.12, x + w * 0.5, y + h * 0.5, 0.35)
        d.trait(x + w * 0.35, y + h * 0.12, x + w * 0.65, y + h * 0.12, 0.6)
    elif f == "baignoire":
        d.rect(x, y, w, h, 0.4, fill="#ffffff")
        d.rect(x - 0.4, y, w + 0.8, min(1.4, h * 0.14), 0.35, fill=PALE)
    elif f == "tableau_electrique":
        d.rect(x, y, w, h, 0.45, COULEURS["elec"], "#ffffff")
        for i in (1, 2, 3):
            d.trait(x + w * 0.15, y + h * i / 4, x + w * 0.85, y + h * i / 4, 0.25, COULEURS["elec"])
    elif f == "cloison":
        d.rect(x, y, w, h, 0.4, fill=PLINTH)
    elif FORMES[f].facade:
        base = PLINTHE * k if s.y < 1 and s.h >= 60 else 0
        _facade(d, s, x, y, w, h - base, k)
        if base:
            d.rect(x, y + h - base, w, base, 0.3, fill=PLINTH)
    else:
        d.rect(x, y, w, h, 0.4, fill=SAND)


def _robinet(d: Dessin, x: float, y: float, k: float) -> None:
    r = 30 * k / 5
    d.forme([(x, y), (x, y - r * 3.4), (x + r * 0.3, y - r * 4.3), (x + r * 1.1, y - r * 4.6), (x + r * 1.9, y - r * 4.3), (x + r * 2.1, y - r * 3.7)], 0.55, close=False)


def _rangees(items: list[Pose]) -> list[list[Pose]]:
    """Les meubles qui se touchent sous un même plan de travail."""
    out: list[list[Pose]] = []
    for s in sorted((s for s in items if s.forme in PLAN_TRAVAIL and s.y < 1 and s.h >= 60), key=lambda s: s.x):
        if out and abs(out[-1][-1].x + out[-1][-1].l - s.x) < 1 and abs(out[-1][-1].h - s.h) < 0.5:
            out[-1].append(s)
        else:
            out.append([s])
    return out


def _nom_dans(d: Dessin, text: str, x: float, y: float, room: float, turn: bool = False, fond: str = "") -> None:
    """Le nom d'un meuble, s'il tient sans devenir illisible et sans rien recouvrir."""
    size = min(2.1 * d.z, room * 0.92 / max(1, len(text)) / 0.53)
    w, h = len(text) * size * 0.53, size * 1.1
    box = (x - w / 2, y - h / 2, x + w / 2, y + h / 2) if not turn else (x - h / 2, y - w / 2, x + h / 2, y + w / 2)
    if size < 1.45 * d.z or any(box[0] < b[2] and b[0] < box[2] and box[1] < b[3] and b[1] < box[3] for b in d.pris):
        return
    d.pris.append(box)
    if fond:
        d.fond(x, y, w, h, fond)
    d.texte(x, y, text, size, MUTED, turn=turn)


def face(plan: Plan, poses: list[Pose], mur: str, z: float = 1.0) -> Dessin:
    long, high = longueur(plan, mur), plan.hauteur or 250
    here = [s for s in poses if s.mur == mur]
    things, points = [s for s in here if not s.point], [s for s in here if s.point]
    up, down = [s for s in things if not s.en_bas], [s for s in things if s.en_bas]
    left, right, top, under = 13 * z, 14 * z, (7.6 + (5.6 if up else 0)) * z, (3.0 + (5.6 if down else 0) + (7.2 if points else 0)) * z
    scale = _scale(long, high, W_MM - left - right, H_MM - top - under)
    k = 10 / scale
    w, h = long * k, high * k
    d = Dessin(f"Vue de face, {MURS[mur].lower()}", W_MM, h + top + under, scale, z)
    x0, y0 = left + (W_MM - left - right - w) / 2, top
    floor = y0 + h
    X, Y = (lambda v: x0 + v * k), (lambda v: floor - v * k)
    d.rect(x0, y0, w, h, 0.6, fill="#ffffff")
    for s in sorted(things, key=lambda s: (not s.ouverture, s.en_bas, -s.l * s.h)):
        _face(d, s, X(s.x), Y(s.y + s.h), s.l * k, s.h * k, k, y0)
    for row in _rangees(things):
        a, b, t = X(row[0].x), X(row[-1].x + row[-1].l), Y(row[0].h)
        d.rect(a, floor - PLINTHE * k, b - a, PLINTHE * k, 0.3, fill=PLINTH)
        d.rect(a, t, b - a, EPAISSEUR * k, 0.4, fill=TOP)
        for s in row:
            if s.forme == "evier":
                bowl = min(s.l * 0.6, 60) * k
                d.rect(X(s.axe) - bowl / 2, t, bowl, 11 * k, 0.3, fill=PALE, r=0.5)
                _robinet(d, X(s.axe), t, k)
            elif s.forme == "plaque":
                d.rect(X(s.x) + s.l * k * 0.06, t - 0.6, s.l * k * 0.88, 0.6, 0.2, fill=INK)
    d.trait(x0 - 4, floor, x0 + w + 4, floor, 0.9)
    # repères : le trait d'axe descend jusqu'à la ligne des positions
    row1, row2 = floor + 4.4 * z, floor + (4.4 + (5.6 if down else 0)) * z
    for s in {s.x: s for s in sorted(points, key=lambda s: s.y)}.values():   # un seul trait par axe, depuis la sortie la plus haute
        d.trait(X(s.x), Y(s.y), X(s.x), row2, 0.16, COULEURS[s.famille], True)
    d.pris += [(x0 - 40, y0, x0, floor), (x0 + w, y0, x0 + w + 40, floor)]   # rien ne s'écrit hors du mur
    for s in points:
        a, b = _taille(d, s)
        d.pris.append((X(s.x) - a * z / 2, Y(s.y) - b * z / 2, X(s.x) + a * z / 2, Y(s.y) + b * z / 2))
        _sortie(d, s, X(s.x), Y(s.y))
    for s in points:
        _lettre(d, s, X(s.x), Y(s.y))
    for s in things:
        a, b, sw, sh = X(s.x), Y(s.y + s.h), s.l * k, s.h * k
        mid, dx, dy = a + sw / 2, max(0, sw / 2 - 2.8 * z), max(0, sh - 5.6 * z)
        first = b + min(sh / 2, (EPAISSEUR * k if s.forme in PLAN_TRAVAIL else 0) + 3.2 * z)
        spots = [(mid, first), (mid, b + 2.8 * z + dy / 2), (mid - dx, first), (mid + dx, first), (mid - dx, b + 2.8 * z + dy / 2), (mid + dx, b + 2.8 * z + dy / 2), (mid, b + 2.8 * z + dy), (mid - dx, b + 2.8 * z + dy), (mid + dx, b + 2.8 * z + dy)]
        if min(sw, sh) < 4.4 * z:   # trop petit : le numéro se pose à côté, relié par un trait
            spots = [(mid, b - 3.4 * z), (mid, b + sh + 3.4 * z), (a - 3.2 * z, b + sh / 2), (a + sw + 3.2 * z, b + sh / 2)]
        if s.ouverture:
            q = d.libre([(a + sw * f, b + v) for f in ((0.27, 0.73) if s.forme == "fenetre" else (0.5,)) for v in (sh / 2, 2.8 * z, sh - 2.8 * z)], 5 * z, 3.4 * z)
            d.texte(*q, s.code, 2.6 * z, MUTED, bold=True, mono=True)
        else:
            _numero(d, s, spots, not s.en_bas)
    for s in down:
        if not s.ouverture and s.h > 40 and s.forme != "fileur":
            base = (PLINTHE if s.forme in PLAN_TRAVAIL else 0) * k
            _nom_dans(d, s.nom.lower() if s.forme != "wc" else s.nom, X(s.axe), floor - base - 1.8 * z, s.l * k, fond=SAND if FORMES[s.forme].facade else "")
    if up:
        _chaine(d, [0, long, *(v for s in up for v in (s.x, s.x + s.l))], y0 - 3.4 * z, k, x0, nom="hauts" if down else "")
    _chaine(d, [0, long], y0 - (3.4 + (5.6 if up else 0)) * z, k, x0)
    if down:
        _chaine(d, [0, long, *(v for s in down for v in (s.x, s.x + s.l))], row1, k, x0, nom="bas" if up else "", inward=1)
    if points:
        _positions(d, {s.x: COULEURS[s.famille] for s in points}, long, row2, k, x0)
    marks = {0.0: INK, float(high): INK} | {s.y: COULEURS[s.famille] for s in points if 0 < s.y < high} | {v: INK for s in things for v in (s.y, s.y + s.h) if 0 < v < high}
    _echelle(d, marks, x0 + w + 4.5 * z, floor, k)
    return d


# ----------------------------------------------------------------------------- vue de dessus

def _hachures(d: Dessin, x: float, y: float, w: float, h: float, step: float = 2.4) -> None:
    """Des traits à 45°, coupés au bord du mur."""
    c = math.ceil((x + y) / step) * step
    while c < x + w + y + h:   # les droites x + y = c
        a, b = max(x, c - y - h), min(x + w, c - y)
        if b - a > 0.15:
            d.trait(a, c - a, b, c - b, 0.16, MUTED)
        c += step


def _dessus(d: Dessin, s: Pose, at, w: float, p: float) -> None:
    """Un objet vu de dessus. `at(u, v)` : u de 0 à 1 le long du mur, v de 0 à 1 du mur vers la pièce ; `w`, `p` : sa taille sur le papier."""
    f, high = s.forme, not s.en_bas
    box = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]
    oval = lambda u, v, ru, rv, **o: d.forme([at(u + ru * math.cos(a * math.pi / 18), v + rv * math.sin(a * math.pi / 18)) for a in range(36)], **o)   # noqa: E731
    quad = lambda a, b, c, e, **o: d.forme([at(a, b), at(c, b), at(c, e), at(a, e)], **o)   # noqa: E731
    if high:
        d.forme(box, 0.25, TEAL, dash=True)
        d.trait(*at(0, 1), *at(1, 1), 0.45, TEAL)
        return
    if f in ("refrigerateur", "douche"):
        d.forme(box, 0.35, MUTED if f == "refrigerateur" else TEAL, "#ffffff" if f == "refrigerateur" else "#f4f9fa", dash=True)
    else:
        d.forme(box, 0.3, fill=PLINTH if f == "cloison" else "#ffffff" if f in ("wc", "baignoire", "lavabo", "lave_linge", "radiateur", "lit") else SAND)
    if FORMES[f].facade and f != "fileur":
        d.trait(*at(0, 1), *at(1, 1), 0.7)   # la façade, côté pièce
        if f == "ilot":
            d.trait(*at(0, 0), *at(1, 0), 0.7)
    if f == "evier":
        bowls = ((0.29, 0.3), (0.71, 0.3)) if s.l >= 80 and "2 bac" in s.nom.lower() else ((0.5, min(0.32, 27 / s.l)),)
        for u, ru in bowls:
            d.forme([at(u + (ru - 0.05) * cx + 0.05 * math.cos(a), 0.47 + 0.27 * cy + 0.05 * math.sin(a)) for cx, cy, q in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for a in ((q + i / 3) * math.pi / 2 for i in range(4))], 0.3, fill=PALE)
        oval(0.5, 0.1, 1.1 / w, 1.1 / p, lw=0.3, fill="#ffffff")
    elif f in ("meuble_vasque", "lavabo"):
        oval(0.5, 0.55, 0.32, 0.3, lw=0.3, fill=PALE)
    elif f == "plaque":
        r = min(w, p) * 0.15
        for u, v in itertools.product((-1, 1), (-1, 1)):
            oval(0.5 + u * min(w, p) * 0.21 / w, 0.5 + v * 0.21, r / w, r / p, lw=0.35, c=FIRE)
    elif f == "wc":
        quad(0.05, 0.02, 0.95, 0.28, lw=0.3, fill="#ffffff")
        oval(0.5, 0.63, 0.42, 0.34, lw=0.3, fill=PALE)
    elif f == "douche":
        d.trait(*at(0, 0), *at(1, 1), 0.18, TEAL)
        d.trait(*at(1, 0), *at(0, 1), 0.18, TEAL)
    elif f == "baignoire":
        quad(0.05, 0.1, 0.95, 0.9, lw=0.3, fill=PALE)
    elif f == "lave_linge":
        oval(0.5, 0.5, 0.3, 0.3, lw=0.25, c=MUTED)
    elif f == "lit":
        quad(0.08, 0.04, 0.46, 0.24, lw=0.25, c=MUTED)
        quad(0.54, 0.04, 0.92, 0.24, lw=0.25, c=MUTED)
    elif f == "fileur":
        d.trait(*at(0, 0), *at(1, 1), 0.18, MUTED)


def dessus(plan: Plan, poses: list[Pose], z: float = 1.0) -> Dessin:
    long, wide = plan.longueur, plan.largeur
    things, points = [s for s in poses if not s.point], [s for s in poses if s.point]
    middle = [s for s in things if s.mur == "sol"]
    deep = wide or min(400, max([s.recul + s.p if s.mur == "sol" else s.p for s in things if s.mur in ("fond", "sol")] or [60]) + 130)
    size = {"fond": long, "face": long, "gauche": wide, "droite": wide}
    rows: dict[str, list[list[float]]] = {m: [] for m in size}
    for m, full in size.items():
        if full:
            for group in ([s for s in things if s.mur == m and not s.ouverture and s.en_bas], [s for s in things if s.mur == m and s.ouverture]):
                if group:
                    rows[m].append([0, full, *(v for s in group for v in (s.x, s.x + s.l))])
    green: list[tuple[float, float]] = []
    if middle:
        ways = [w for s in middle if s.forme == "ilot" for w in devant(plan, poses, s) if w[1] > w[0]]
        green = [(deep - b, deep - a) for a, b, _ in ways if wide]
        if wide:   # vue depuis l'intérieur, la gauche du mur de gauche est du côté de l'entrée
            rows["gauche"].append([0, wide, *(wide - v for s in middle for v in (s.recul, s.recul + s.p)), *(wide - v for a, b, _ in ways for v in (a, b))])
        rows["face"].append([0, long, *(long - v for s in middle for v in (s.x, s.x + s.l))])
    rows["fond"].append([0, long])
    if wide:
        rows["gauche"].append([0, wide])
    pad = {m: (4.2 + 5.6 * len(rows[m])) * z for m in rows}
    room_w = W_MM - pad["gauche"] - pad["droite"]
    under = pad["face"] if wide else pad["face"] + 5 * z
    scale = _scale(long, deep, room_w - 10, H_MM - pad["fond"] - under - 10)
    k = 10 / scale
    w, h, t = long * k, deep * k, min(5.0, max(3.0, 15 * k))
    d = Dessin("Vue de dessus", W_MM, h + 2 * t + pad["fond"] + under, scale, z)
    x0, y0 = pad["gauche"] + t + (room_w - 2 * t - w) / 2, pad["fond"] + t
    low = t if wide else 0
    d.rect(x0 - t, y0 - t, w + 2 * t, h + t + low, 0.6, fill="#ffffff")
    for a, b, c, e in ((x0 - t, y0 - t, w + 2 * t, t), (x0 - t, y0, t, h + low), (x0 + w, y0, t, h + low), *([(x0, y0 + h, w, t)] if wide else [])):
        _hachures(d, a, b, c, e)
    d.rect(x0, y0, w, h, 0.6, fill="#ffffff")
    if not wide:   # la pièce continue : trait de coupure, et c'est écrit
        n = 9
        d.rect(x0 - t - 1, y0 + h - 0.5, w + 2 * t + 2, 1.6, 0.01, "#ffffff", "#ffffff")
        d.forme([(x0 - t + (w + 2 * t) * i / n, y0 + h + (1.2 if i % 2 else -1.2)) for i in range(n + 1)], 0.3, MUTED, close=False)
        d.texte(x0 + w / 2, y0 + h + 4 * z, "Profondeur de la pièce non donnée", 2.4 * z, MUTED)
    frames = {"fond": ((x0, y0), (1, 0), (0, 1)), "droite": ((x0 + w, y0), (0, 1), (-1, 0)), "face": ((x0 + w, y0 + h), (-1, 0), (0, -1)), "gauche": ((x0, y0 + h), (0, -1), (1, 0)), "sol": ((x0, y0), (1, 0), (0, 1))}

    def spot(mur: str, along: float, off: float) -> tuple[float, float]:
        """Un point : à `along` cm de la gauche du mur, à `off` mm de papier vers l'intérieur."""
        (ox, oy), u, v = frames[mur]
        return ox + u[0] * along * k + v[0] * off, oy + u[1] * along * k + v[1] * off

    boxes = []
    for s in sorted(things, key=lambda s: (s.ouverture, not s.en_bas)):
        back = s.recul * k if s.mur == "sol" else 0
        if s.ouverture:
            _ouverture(d, s, lambda a, off, s=s: spot(s.mur, a, off), t, k)
        else:
            _dessus(d, s, lambda u, v, s=s, back=back: spot(s.mur, s.x + s.l * u, back + s.p * k * v), s.l * k, s.p * k)
        (ax, ay), (bx, by) = spot(s.mur, s.x, back if not s.ouverture else -t), spot(s.mur, s.x + s.l, back + s.p * k if not s.ouverture else 0)
        if s.i is not None:
            boxes.append({"i": s.i, "nom": s.nom, "code": s.code, "mur": s.mur, "x": min(ax, bx), "y": min(ay, by), "w": abs(bx - ax), "h": abs(by - ay), "a": s.x, "l": s.l, "recul": s.recul, "p": s.p, "z": s.y, "bas": s.en_bas, "ref": s.ref, "depuis": plan.objets[s.i].depuis})

    def grab(s: Pose, x: float, y: float) -> None:
        """Une sortie que la personne a placée se déplace aussi : on la saisit par sa lettre."""
        if s.i is not None:
            q = 3.6 * z
            boxes.append({"i": s.i, "nom": s.nom, "code": s.code, "mur": s.mur, "x": x - q / 2, "y": y - q / 2, "w": q, "h": q, "a": s.x, "l": 0, "recul": s.recul, "p": 0, "z": s.y, "bas": False, "ref": s.ref, "depuis": plan.objets[s.i].depuis})
    # les sorties au milieu de la pièce se cotent depuis deux murs ; celles d'un mur se rappellent par leur lettre, devant le meuble
    for s in (s for s in points if s.mur == "sol"):
        (px, py), c = spot("sol", s.x, s.recul * k), COULEURS[s.famille]
        d.trait(x0, py, px, py, 0.2, c, True)
        d.trait(px, y0, px, py, 0.2, c, True)
        d.rond(px, py, 1.3 * z, lw=0.3, fill=c)
        d.pris.append((px - 1.5 * z, py - 1.5 * z, px + 1.5 * z, py + 1.5 * z))
        _lettre(d, s, px, py)
        grab(s, px, py)
        q = d.libre([(x0 + (px - x0) * f, py - 2 * z) for f in (0.15, 0.3, 0.6)], 7 * z, 3 * z)
        d.texte(*q, mm(s.x), 2.4 * z, c, bold=True, mono=True)
        q = d.libre([(px + 4.6 * z, y0 + (py - y0) * f) for f in (0.62, 0.8, 0.45)], 7 * z, 3 * z)
        d.texte(*q, mm(s.recul), 2.4 * z, c, bold=True, mono=True)
    for m in size:
        mine = sorted((s for s in points if s.mur == m), key=lambda s: (s.x, s.code))
        if not mine or not size[m]:
            continue
        front = [max((o.p for o in things if o.mur == m and o.en_bas and not o.ouverture and o.x - 1 < s.x < o.x + o.l + 1), default=0) * k + 2.6 * z for s in mine]
        for s, along, off in zip(mine, _ecarter([s.x * k for s in mine], 3.0 * z, 1.5, size[m] * k - 1.5), front, strict=True):
            px, py = spot(m, along / k, off)
            d.pris.append((px - 1.5 * z, py - 1.6 * z, px + 1.5 * z, py + 1.6 * z))
            d.texte(px, py, s.code, 2.7 * z, COULEURS[s.famille], bold=True)
            grab(s, px, py)
    for s in sorted(things, key=lambda s: not s.en_bas):
        back, a, p = s.recul * k if s.mur == "sol" else 0, s.l * k, s.p * k
        if s.ouverture:
            q = d.libre([spot(s.mur, s.axe, s.l * k * 0.4 * (1 if s.ouvre == "interieur" else -1) if s.forme == "porte" else -t / 2)], 4.5 * z, 3 * z)
            if s.forme == "fenetre":
                d.fond(*q, 4.2 * z, min(2.6 * z, t - 0.6), "#eaf3f6")
            d.texte(*q, s.code, 2.4 * z, MUTED, bold=True, mono=True)
            continue
        e = 2.7 * z / k
        near, far = (0.0, 1.0) if s.en_bas else (1.0, 0.0)
        inset = min(e, s.l / 2)
        depth = [back + min(2.7 * z, p / 2), back + p / 2, back + max(p - 2.7 * z, p / 2)]
        spots = [spot(s.mur, s.x + (inset if u == near else s.l - inset), v) for v in (depth if s.en_bas else depth[::-1]) for u in (near, far)]
        if p < 4.4 * z or a < 4.4 * z:
            spots = [spot(s.mur, s.axe, back + p + 3 * z), spot(s.mur, s.axe, back + p + 8 * z), spot(s.mur, s.axe, back + p / 2)]
        _numero(d, s, spots, not s.en_bas)
    for s in things:
        if s.en_bas and not s.ouverture and s.forme not in ("evier", "plaque", "fileur", "wc", "meuble_vasque", "lavabo", "douche"):
            back, p, side = s.recul * k if s.mur == "sol" else 0, s.p * k, s.mur in ("gauche", "droite")
            for v in (0.5, 0.78):
                n = len(d.ops)
                _nom_dans(d, s.nom.lower(), *spot(s.mur, s.axe, back + p * v), s.l * k, side)
                if len(d.ops) > n:
                    break
    for m, chains in rows.items():
        for i, marks in enumerate(chains):
            gap = t + (3.2 + i * 5.6) * z
            name = "ouvertures" if i == 1 and len(chains) > 2 and any(s.ouverture and s.mur == m for s in things) else ""
            if m == "fond":
                _chaine(d, marks, y0 - gap, k, x0, nom=name)
            elif m == "face":
                _chaine(d, [long - q for q in marks], y0 + h + (gap if wide else 7 * z + i * 5.6 * z), k, x0, inward=-1)
            elif m == "droite":
                _chaine(d, [wide - q for q in marks], x0 + w + gap, k, y0 + h, vertical=True, inward=-1)
            else:
                _chaine(d, marks, x0 - gap, k, y0 + h, vertical=True, verts=tuple(green) if middle and i == len(chains) - 2 else ())
    d.geo = {"k": k, "x0": x0, "y0": y0, "w": w, "h": h, "objets": boxes}
    return d


def _ouverture(d: Dessin, s: Pose, at, t: float, k: float) -> None:
    """Une porte et son débattement, ou une fenêtre, dans l'épaisseur du mur. `at(cm le long du mur, mm vers l'intérieur)`."""
    a, b, L = s.x, s.x + s.l, s.l * k
    d.forme([at(a, 0.3), at(b, 0.3), at(b, -t - 0.3), at(a, -t - 0.3)], 0.01, "#ffffff", "#ffffff")
    d.trait(*at(a, 0), *at(a, -t), 0.6)
    d.trait(*at(b, 0), *at(b, -t), 0.6)
    if s.forme == "fenetre":
        d.forme([at(a, 0), at(b, 0), at(b, -t), at(a, -t)], 0.35, fill="#eaf3f6")
        d.trait(*at(a, -t / 2), *at(b, -t / 2), 0.35)
        return
    hinge, other, way, foot = (a, b, 1, 0) if s.charnieres == "gauche" else (b, a, -1, 0)
    side = 1 if s.ouvre == "interieur" else -1
    foot = 0 if side > 0 else -t
    arc = [at(hinge + way * s.l * math.sin(g), foot + side * L * math.cos(g)) for g in (i * math.pi / 32 for i in range(17))]
    d.trait(*at(hinge, foot), *at(hinge, foot + side * L), 0.6)
    d.forme(arc, 0.2, MUTED, dash=True, close=False)
    d.trait(*at(hinge, foot), *at(other, foot), 0.12, FAINT)


@dataclass
class Resultat:
    vues: list[Dessin]
    poses: list[Pose]
    alertes: list[str]


def dessiner(plan: Plan, z: float = 1.0) -> Resultat:
    poses, alerts = placer(plan)
    walls = [m for m in ("fond", "droite", "face", "gauche") if any(s.mur == m and not s.ouverture for s in poses)] or [next((s.mur for s in poses if s.mur != "sol"), "fond")]
    return Resultat([*(face(plan, poses, m, z) for m in walls), dessus(plan, poses, z)], poses, alerts)


__all__ = ["ECRAN", "PASSAGE", "Dessin", "Resultat", "dessiner", "dessus", "face"]
