"""Plans cotés : la vue de face (verticale) de chaque mur concerné, et le plan de dessus.

Une description entre (la pièce, les objets, leur place), des traits sortent, toujours à une échelle normale d'impression.
- Rien n'est deviné en silence : une dimension courante retenue faute de mieux porte « ≈ » et « à vérifier » dans la légende.
- Longueurs en centimètres. Chaque mur se regarde depuis l'intérieur de la pièce : `x` part de sa gauche, `y` part du sol.
- Le même dessin sert à l'écran (SVG) et au papier (PDF).
"""
from __future__ import annotations

import itertools
import math
import re
from dataclasses import dataclass, field
from html import escape
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from .modules.understand import plain

Mur = Literal["fond", "droite", "face", "gauche", "sol"]
MURS = {"fond": "Mur du fond", "droite": "Mur de droite", "face": "Mur de l'entrée", "gauche": "Mur de gauche", "sol": "Au sol"}
# Dimensions courantes : largeur, hauteur, profondeur, hauteur du bas. Un point de départ, jamais une norme.
FORMES: dict[str, tuple[int, int, int, int]] = {
    "porte": (83, 204, 7, 0), "fenetre": (120, 115, 7, 95), "meuble_vasque": (80, 85, 48, 0), "lavabo": (60, 20, 48, 65), "miroir": (80, 80, 3, 110), "wc": (38, 80, 68, 0), "douche": (90, 200, 90, 0), "baignoire": (170, 56, 75, 0),
    "radiateur": (80, 60, 10, 15), "seche_serviettes": (50, 120, 10, 60), "prise": (8, 8, 1, 26), "interrupteur": (8, 8, 1, 106), "tableau_electrique": (30, 60, 12, 110), "meuble_bas": (60, 87, 60, 0), "meuble_haut": (60, 70, 35, 145),
    "evier": (80, 87, 60, 0), "plaque": (60, 87, 60, 0), "four": (60, 60, 58, 90), "refrigerateur": (60, 185, 65, 0), "lave_linge": (60, 85, 60, 0), "hotte": (60, 45, 45, 155), "placard": (120, 250, 60, 0), "etagere": (80, 4, 25, 150),
    "chauffe_eau": (55, 90, 55, 130), "chaudiere": (45, 75, 35, 130), "poele": (60, 110, 55, 0), "lit": (140, 50, 190, 0), "bureau": (140, 75, 70, 0), "television": (125, 72, 8, 95), "luminaire": (20, 25, 15, 180), "cloison": (100, 250, 7, 0), "autre": (60, 60, 40, 0)}
NOMS = {"porte": "porte", "porte-fenetre": "fenetre", "fenetre": "fenetre", "baie": "fenetre", "velux": "fenetre", "meuble vasque": "meuble_vasque", "vasque": "meuble_vasque", "lavabo": "lavabo", "lave-mains": "lavabo", "miroir": "miroir", "armoire de toilette": "miroir",
        "wc": "wc", "toilettes": "wc", "toilette": "wc", "cuvette": "wc", "douche": "douche", "receveur": "douche", "baignoire": "baignoire", "radiateur": "radiateur", "convecteur": "radiateur", "seche-serviettes": "seche_serviettes", "seche serviettes": "seche_serviettes",
        "prise": "prise", "interrupteur": "interrupteur", "tableau electrique": "tableau_electrique", "meuble bas": "meuble_bas", "caisson": "meuble_bas", "meuble haut": "meuble_haut", "evier": "evier", "plaque": "plaque", "plaque de cuisson": "plaque", "four": "four",
        "refrigerateur": "refrigerateur", "frigo": "refrigerateur", "lave-linge": "lave_linge", "machine a laver": "lave_linge", "lave-vaisselle": "lave_linge", "seche-linge": "lave_linge", "hotte": "hotte", "placard": "placard", "dressing": "placard", "armoire": "placard",
        "bibliotheque": "placard", "etagere": "etagere", "chauffe-eau": "chauffe_eau", "ballon": "chauffe_eau", "cumulus": "chauffe_eau", "chaudiere": "chaudiere", "poele": "poele", "cheminee": "poele", "lit": "lit", "bureau": "bureau", "television": "television", "tele": "television",
        "applique": "luminaire", "luminaire": "luminaire", "cloison": "cloison", "meuble": "autre"}
OUVERTURES = ("porte", "fenetre")
RELATIFS = ("apres", "avant", "au_dessus", "sous", "derriere")
AXE = ("au_dessus", "sous", "derriere")          # centrés sur l'objet de référence
AU_MUR = ("miroir", "prise", "interrupteur", "luminaire", "television", "etagere", "tableau_electrique")


def forme(nom: str) -> str:
    """La forme dessinée, lue dans le nom : le terme le plus long l'emporte (« meuble haut » avant « meuble »)."""
    t = re.sub(r"\b(\w{4,}?)s\b", r"\1", re.sub(r"\bw\.?c\.?(?=\s|$)", "wc", plain(nom)))   # « meubles hauts » : « meuble haut »
    one = lambda k: re.sub(r"(?<=\w{3})s$", "", k)   # noqa: E731
    found = [k for k in NOMS if re.search(rf"\b{re.escape(one(k))}", t)]
    return NOMS[max(found, key=len)] if found else "autre"


class Objet(BaseModel):
    """Un élément à placer. `depuis` et `distance` disent où, comme sur le chantier : « à 40 cm du mur gauche », « centré », « à 10 cm après le meuble vasque »."""
    nom: str = Field(min_length=1, max_length=60)
    mur: Mur = "fond"
    forme: str = ""
    largeur: int | None = Field(default=None, ge=1, le=3000)
    hauteur: int | None = Field(default=None, ge=1, le=1000)
    profondeur: int | None = Field(default=None, ge=1, le=1000)
    bas: int | None = Field(default=None, ge=0, le=1000)              # du sol au bas de l'objet
    depuis: Literal["gauche", "droite", "centre", "apres", "avant", "au_dessus", "sous", "derriere"] = "gauche"
    distance: int = Field(default=0, ge=0, le=3000)
    repere: str = Field(default="", max_length=60)                    # l'objet auquel « apres », « avant », « au_dessus », « sous » et « derriere » se réfèrent
    recul: int = Field(default=0, ge=0, le=3000)                      # au sol seulement : distance depuis le mur du fond

    @model_validator(mode="after")
    def _forme(self) -> Objet:
        if self.forme not in FORMES:
            self.forme = forme(self.nom)
        return self


class Plan(BaseModel):
    titre: str = Field(default="Plan", min_length=1, max_length=160)
    piece: str = Field(default="", max_length=60)
    longueur: int = Field(ge=20, le=5000)                              # le mur du fond, de gauche à droite
    largeur: int | None = Field(default=None, ge=20, le=5000)          # du fond à l'entrée ; vide : on ne travaille que sur un mur
    hauteur: int | None = Field(default=None, ge=20, le=1000)
    objets: list[Objet] = Field(default_factory=list, max_length=40)
    note: str = Field(default="", max_length=600)


@dataclass
class Pose:
    """Un objet placé : tout est connu, et `suppose` dit ce qui ne l'était pas."""
    n: int
    nom: str
    forme: str
    mur: str
    x: int
    y: int
    l: int
    h: int
    p: int
    recul: int = 0
    suppose: list[str] = field(default_factory=list)

    @property
    def ouverture(self) -> bool:
        return self.forme in OUVERTURES


class Impossible(ValueError):
    """Le plan ne peut pas être dessiné tel quel ; le message dit pourquoi, en centimètres."""


def _long(plan: Plan, mur: str) -> int | None:
    return plan.longueur if mur in ("fond", "face", "sol") else plan.largeur


def placer(plan: Plan) -> tuple[list[Pose], list[str]]:
    """Donne à chaque objet sa place exacte. Rend aussi ce qui mérite attention : chevauchement, passage de porte, dimension supposée."""
    poses, alerts, high, hidden = [], [], plan.hauteur or 250, set()
    if not plan.hauteur:
        alerts.append("Hauteur sous plafond non donnée : dessinée à 2,50 m, à vérifier.")
    for i, o in enumerate(plan.objets, 1):
        long = _long(plan, o.mur)
        if long is None:
            raise Impossible(f"Pour placer « {o.nom} » sur le {MURS[o.mur].lower()}, il me faut la profondeur de la pièce.")
        dl, dh, dp, dy = FORMES[o.forme]
        ref = next((p for p in reversed(poses) if o.repere and (plain(o.repere) in plain(p.nom) or plain(p.nom) in plain(o.repere))), None)
        if o.depuis in RELATIFS and ref is None:
            raise Impossible(f"« {o.nom} » se place par rapport à « {o.repere or '?'} », que je ne trouve pas. Donnez-moi sa distance depuis un mur.")
        if o.depuis == "au_dessus" and o.largeur is None and o.forme in ("miroir", "meuble_haut", "hotte"):
            dl = ref.l
        l, h, p = o.largeur or dl, o.hauteur or (high if o.forme in ("cloison", "placard") else dh), o.profondeur or dp
        y = o.bas if o.bas is not None else (ref.y + ref.h + (o.distance or 15) if o.depuis == "au_dessus" else max(0, round(ref.y + (ref.h - h) / 2)) if o.depuis == "derriere" else dy)
        guess = [k for k, given in (("largeur", o.largeur or (ref and o.depuis == "au_dessus")), ("hauteur", o.hauteur), ("profondeur", o.profondeur or o.forme in (*AU_MUR, *OUVERTURES)),
                                    ("hauteur du bas", o.bas is not None or o.depuis in ("au_dessus", "derriere") or dy == 0)) if not given]
        x = {"gauche": o.distance, "droite": long - o.distance - l, "centre": round((long - l) / 2), "apres": ref.x + ref.l + o.distance if ref else 0, "avant": ref.x - o.distance - l if ref else 0,
             }.get(o.depuis, round(ref.x + (ref.l - l) / 2) if ref else 0)
        mur = ref.mur if ref and o.depuis in RELATIFS else o.mur
        if o.depuis == "derriere":
            hidden.add((i, ref.n))
        if x < 0 or x + l > long:
            over = -x if x < 0 else x + l - long
            raise Impossible(f"« {o.nom} » dépasse de {over} cm : le {MURS[mur].lower() if mur != 'sol' else 'sol'} fait {long} cm et l'objet {l} cm.")
        if y + h > high:
            if "hauteur" in guess or "hauteur du bas" in guess:
                h = max(1, min(h, high - min(y, high - 1)))
            else:
                raise Impossible(f"« {o.nom} » dépasse du plafond de {y + h - high} cm.")
        poses.append(Pose(i, o.nom[0].upper() + o.nom[1:], o.forme, mur, x, y, l, h, p, o.recul, guess))
    for i, a in enumerate(poses):
        for b in poses[i + 1:]:
            if (b.n, a.n) not in hidden and a.mur == b.mur != "sol" and a.x < b.x + b.l and b.x < a.x + a.l and a.y < b.y + b.h and b.y < a.y + a.h:
                over = min(a.x + a.l, b.x + b.l) - max(a.x, b.x)
                alerts.append(f"« {a.nom} » et « {b.nom} » se chevauchent sur {over} cm.")
    alerts += _heurts(plan, poses)
    if guessed := [s for s in poses if s.suppose]:
        alerts.append("Dimensions courantes retenues faute de mesure, à vérifier : " + " ; ".join(f"{s.nom} ({', '.join(s.suppose)})" for s in guessed) + ".")
    return poses, alerts


def _sol(plan: Plan, s: Pose, deep: int | None = None) -> tuple[int, int, int, int] | None:
    """La place prise au sol, vue de dessus : gauche, haut, droite, bas, en cm depuis l'angle du fond à gauche."""
    a, b, p, L, W = s.x, s.x + s.l, deep or s.p, plan.longueur, plan.largeur
    if s.mur == "fond":
        return a, 0, b, p
    if s.mur == "sol":
        return a, s.recul, b, s.recul + p
    if W is None:
        return None
    return {"droite": (L - p, a, L, b), "face": (L - b, W - p, L - a, W), "gauche": (0, W - b, p, W - a)}[s.mur]


def _heurts(plan: Plan, poses: list[Pose]) -> list[str]:
    """Ce qui se gêne au sol : deux objets dans un angle, une porte qui bute en s'ouvrant."""
    out, solid = [], [(s, _sol(plan, s)) for s in poses if not s.ouverture and s.y < 60]
    cross = lambda a, b: min(a[2], b[2]) - max(a[0], b[0]) > 1 and min(a[3], b[3]) - max(a[1], b[1]) > 1
    for i, (a, box) in enumerate(solid):
        out += [f"« {a.nom} » et « {b.nom} » se gênent dans l'angle." for b, other in solid[i + 1:] if a.mur != b.mur and box and other and cross(box, other)]
        if box and plan.largeur and (box[3] > plan.largeur or box[2] > plan.longueur or box[0] < 0 or box[1] < 0):
            out.append(f"« {a.nom} » est plus profond que la pièce.")
    for d in poses:
        if d.forme == "porte" and (swing := _sol(plan, d, d.l)):
            hit = [s.nom for s, box in solid if box and cross(swing, box)]
            if hit:
                out.append(f"« {d.nom} » bute contre {' et '.join(f'« {n} »' for n in hit)} si elle s'ouvre vers l'intérieur.")
    return out


# ----------------------------------------------------------------------------- dessin, en millimètres de papier

INK, MUTED, FAINT, SIGNAL, WALL = "#18181b", "#696970", "#b9b9c2", "#d6680e", "#3f3f46"
SCALES = (5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500)


@dataclass
class Dessin:
    nom: str
    w: float
    h: float
    echelle: int
    z: float = 1.0       # taille des chiffres et des repères : 1 sur le papier, plus sur un écran de téléphone
    ops: list[tuple] = field(default_factory=list)

    def trait(self, x1, y1, x2, y2, w=0.25, c=INK, dash=False) -> None:
        self.ops.append(("line", x1, y1, x2, y2, w, c, dash))

    def rect(self, x, y, w, h, lw=0.25, c=INK, fill=None, dash=False) -> None:
        self.ops.append(("poly", [(x, y), (x + w, y), (x + w, y + h), (x, y + h)], lw, c, fill, dash, True))

    def forme(self, pts, lw=0.25, c=INK, fill=None, dash=False, close=True) -> None:
        self.ops.append(("poly", pts, lw, c, fill, dash, close))

    def rond(self, x, y, rx, ry=None, lw=0.25, c=INK, fill=None) -> None:
        ry = ry or rx
        self.forme([(x + rx * math.cos(a * math.pi / 18), y + ry * math.sin(a * math.pi / 18)) for a in range(36)], lw, c, fill)

    def texte(self, x, y, s, size=2.6, c=INK, anchor="middle", bold=False, turn=False) -> None:
        """`y` : le milieu du texte. `turn` : écrit de bas en haut."""
        self.ops.append(("text", x, y, str(s), size, c, anchor, bold, turn))

    def svg(self) -> str:
        xs = [x for op in self.ops for x in ((op[1], op[3]) if op[0] == "line" else [q[0] for q in op[1]] if op[0] == "poly" else (op[1] - 3 * self.z, op[1] + 3 * self.z))]
        x0, x1 = max(0.0, min(xs, default=0) - 3), min(self.w, max(xs, default=self.w) + 3)   # à l'écran, pas de marge perdue
        out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.1f} 0 {x1 - x0:.1f} {self.h:.1f}" font-family="Inter, Arial, Helvetica, sans-serif" role="img"><title>{escape(self.nom)}</title><rect x="0" y="0" width="{self.w:.1f}" height="{self.h:.1f}" fill="#ffffff"/>']
        for op in self.ops:
            if op[0] == "line":
                _, x1, y1, x2, y2, w, c, dash = op
                out.append(f'<path d="M{x1:.2f} {y1:.2f}L{x2:.2f} {y2:.2f}" stroke="{c}" stroke-width="{w}" fill="none"{" stroke-dasharray=\"1.4 1\"" if dash else ""}/>')
            elif op[0] == "poly":
                _, pts, w, c, fill, dash, close = op
                d = "L".join(f"{x:.2f} {y:.2f}" for x, y in pts)
                out.append(f'<path d="M{d}{"Z" if close else ""}" stroke="{c}" stroke-width="{w}" stroke-linejoin="round" fill="{fill or "none"}"{" stroke-dasharray=\"1.4 1\"" if dash else ""}/>')
            else:
                _, x, y, s, size, c, anchor, bold, turn = op
                out.append(f'<text x="{x:.2f}" y="{y:.2f}" dy="0.36em" font-size="{size}" fill="{c}" text-anchor="{anchor}"{" font-weight=\"600\"" if bold else ""}{f" transform=\"rotate(-90 {x:.2f} {y:.2f})\"" if turn else ""}>{escape(s)}</text>')
        return "".join(out) + "</svg>"


def _scale(cm_w: float, cm_h: float, mm_w: float, mm_h: float) -> int:
    need = max(cm_w * 10 / mm_w, cm_h * 10 / mm_h)
    return next((s for s in SCALES if s >= need), math.ceil(need / 100) * 100)


def _chain(d: Dessin, marks: list[float], pos: float, k: float, off: float, *, vertical: bool = False, inward: int = 1) -> None:
    """Une ligne de cotes. `marks` en cm, `off` : où est le zéro sur le papier. Un segment trop court décale son chiffre au lieu de le superposer."""
    marks = sorted(set(marks))
    at = lambda v: off + v * k if not vertical else off - v * k
    lo, hi = at(marks[0]), at(marks[-1])
    d.trait(*((lo, pos, hi, pos) if not vertical else (pos, lo, pos, hi)), 0.18, MUTED)
    side, z = 0, d.z
    for v in marks:
        q = at(v)
        d.trait(*((q - z * 0.8, pos + z * 0.8, q + z * 0.8, pos - z * 0.8) if not vertical else (pos - z * 0.8, q + z * 0.8, pos + z * 0.8, q - z * 0.8)), 0.3)
    for a, b in itertools.pairwise(marks):
        room, mid, n = abs(at(b) - at(a)), (at(a) + at(b)) / 2, round(b - a)
        need, shift = (len(str(n)) * 1.5 + 1) * z, 1.9 * z
        if room < need:
            side += 1
            shift = (-2.1 if side % 2 else 4.2) * z
        else:
            side, z = 0, d.z
        if vertical:
            d.texte(pos - shift * inward, mid, n, 2.5 * z, turn=True)
        else:
            d.texte(mid, pos - shift * inward, n, 2.5 * z)


def _badge(d: Dessin, x: float, y: float, n: int) -> None:
    d.rond(x, y, 2.3 * d.z, lw=0.3, c=SIGNAL, fill="#ffffff")
    d.texte(x, y, n, 2.7 * d.z, SIGNAL, bold=True)


def _face(d: Dessin, s: Pose, x: float, y: float, w: float, h: float) -> None:
    """Un objet vu de face ; (x, y) est son coin haut gauche."""
    soft, f = "#f4f4f5", s.forme
    d.rect(x, y, w, h, 0.4, fill="#fbeedd" if f not in OUVERTURES else "#ffffff", dash=f == "douche")
    if f == "porte":
        d.rond(x + w * 0.9, y + h * 0.52, 0.5, fill=INK)
        d.rect(x + w * 0.05, y + h * 0.03, w * 0.9, h * 0.97, 0.15, MUTED)
    elif f == "fenetre":
        d.trait(x + w / 2, y, x + w / 2, y + h, 0.3)
        d.rect(x + w * 0.05, y + h * 0.05, w * 0.42, h * 0.9, 0.15, MUTED)
        d.rect(x + w * 0.53, y + h * 0.05, w * 0.42, h * 0.9, 0.15, MUTED)
    elif f in ("meuble_vasque", "evier"):
        d.rect(x, y, w, min(h * 0.16, 2.2), 0.3, fill="#ffffff")
        d.trait(x + w / 2, y + min(h * 0.16, 2.2), x + w / 2, y + h, 0.2, MUTED)
        d.forme([(x + w / 2 - 0.3, y), (x + w / 2 - 0.3, y - 2), (x + w / 2 + 1.4, y - 2), (x + w / 2 + 1.4, y - 1.3)], 0.35, close=False)
    elif f in ("miroir", "television"):
        d.trait(x + w * 0.15, y + h * 0.45, x + w * 0.4, y + h * 0.15, 0.15, FAINT)
        d.trait(x + w * 0.2, y + h * 0.65, x + w * 0.6, y + h * 0.18, 0.15, FAINT)
    elif f == "wc":
        d.rect(x + w * 0.1, y, w * 0.8, h * 0.45, 0.25, fill="#ffffff")
        d.rond(x + w / 2, y + h * 0.6, w * 0.46, h * 0.12, 0.25, fill="#ffffff")
    elif f in ("radiateur", "seche_serviettes"):
        n = max(3, int((w if f == "radiateur" else h) / 2.4))
        for i in range(1, n):
            d.trait(*((x + w * i / n, y + 0.6, x + w * i / n, y + h - 0.6) if f == "radiateur" else (x + 0.6, y + h * i / n, x + w - 0.6, y + h * i / n)), 0.18, MUTED)
    elif f in ("prise", "interrupteur"):
        d.rond(x + w / 2, y + h / 2, max(0.5, w * 0.28), fill="#ffffff")
    elif f in ("lave_linge", "four"):
        d.rond(x + w / 2, y + h * 0.56, min(w, h) * 0.28, fill="#ffffff")
    elif f in ("meuble_bas", "meuble_haut", "placard", "refrigerateur", "plaque", "bureau"):
        n = max(1, round(s.l / 60))
        for i in range(1, n):
            d.trait(x + w * i / n, y, x + w * i / n, y + h, 0.2, MUTED)
        if f == "refrigerateur":
            d.trait(x, y + h * 0.35, x + w, y + h * 0.35, 0.2, MUTED)
        if f == "plaque":
            d.rect(x + w * 0.08, y - 0.5, w * 0.84, 0.5, 0.2, fill=INK)
    elif f == "douche":
        d.trait(x + w * 0.5, y + h * 0.12, x + w * 0.5, y + h * 0.5, 0.3)
        d.trait(x + w * 0.35, y + h * 0.12, x + w * 0.65, y + h * 0.12, 0.5)
    elif f == "baignoire":
        d.rect(x, y, w, min(1.4, h * 0.12), 0.3, fill=soft)


def _dessus(d: Dessin, s: Pose, pts: list[tuple[float, float]], ax: tuple, ay: tuple) -> None:
    """Un objet vu de dessus. `pts` : ses quatre coins ; `ax`, `ay` : du mur vers la droite, du mur vers l'intérieur."""
    f, (x0, y0) = s.forme, pts[0]
    at = lambda u, v: (x0 + ax[0] * u + ay[0] * v, y0 + ax[1] * u + ay[1] * v)   # u, v de 0 à 1
    high = f in ("meuble_haut", "hotte", "etagere", "miroir", "television", "luminaire")
    d.forme(pts, 0.35, fill=None if high else "#fbeedd", dash=high)
    oval = lambda u, v, ru, rv, **k: d.forme([at(u + ru * math.cos(a * math.pi / 18), v + rv * math.sin(a * math.pi / 18)) for a in range(36)], 0.25, **k)
    if f in ("meuble_vasque", "lavabo", "evier"):
        oval(0.5, 0.55, 0.32, 0.3, fill="#ffffff")
    elif f == "wc":
        d.forme([at(0.05, 0.02), at(0.95, 0.02), at(0.95, 0.28), at(0.05, 0.28)], 0.25, fill="#ffffff")
        oval(0.5, 0.63, 0.42, 0.34, fill="#ffffff")
    elif f == "douche":
        d.trait(*at(0, 0), *at(1, 1), 0.18, MUTED)
        d.trait(*at(1, 0), *at(0, 1), 0.18, MUTED)
    elif f == "baignoire":
        d.forme([at(0.05, 0.1), at(0.95, 0.1), at(0.95, 0.9), at(0.05, 0.9)], 0.25, fill="#ffffff")
    elif f == "plaque":
        for u, v in ((0.28, 0.3), (0.72, 0.3), (0.28, 0.7), (0.72, 0.7)):
            oval(u, v, 0.14, 0.14)


@dataclass
class Resultat:
    vues: list[Dessin]
    poses: list[Pose]
    alertes: list[str]


ECRAN = 1.7   # agrandissement des chiffres à l'écran
W_MM, H_MM, PAD_L, PAD_R, PAD_T, PAD_B = 180.0, 112.0, 16.0, 16.0, 8.0, 20.0


def face(plan: Plan, poses: list[Pose], mur: str, z: float = 1.0) -> Dessin:
    long, high = _long(plan, mur), plan.hauteur or 250
    here = [s for s in poses if s.mur == mur]
    scale = _scale(long, high, W_MM - (PAD_L + PAD_R) * z, H_MM - PAD_T - PAD_B)
    k = 10 / scale
    w, h = long * k, high * k
    d = Dessin(f"Vue de face, {MURS[mur].lower()}", W_MM, h + PAD_T + PAD_B * z, scale, z)
    x0, y0 = (W_MM - w) / 2, PAD_T
    floor = y0 + h
    d.rect(x0, y0, w, h, 0.7, fill="#ffffff")
    for i in range(int((w + 6) / 2.2) + 1):   # le sol, hachuré
        q = x0 - 3 + i * 2.2
        d.trait(q, floor + 2, q + 1.8, floor + 0.2, 0.15, MUTED)
    d.trait(x0 - 3, floor, x0 + w + 3, floor, 0.8)
    for s in sorted(here, key=lambda s: (not s.ouverture, -s.l * s.h)):
        _face(d, s, x0 + s.x * k, floor - (s.y + s.h) * k, s.l * k, s.h * k)
    for s in here:
        _spot(d, s, x0 + s.x * k, floor - (s.y + s.h) * k, s.l * k, s.h * k)
    if here:
        edges = [0, long, *(v for s in here for v in (s.x, s.x + s.l))]
        for v in {e for e in edges if 0 < e < long}:
            d.trait(x0 + v * k, floor + 2.4, x0 + v * k, floor + 6.6 * z, 0.12, FAINT)
        _chain(d, edges, floor + 6.5 * z, k, x0)
        ups = [0, high, *(v for s in here for v in (s.y, s.y + s.h) if 0 < v < high)]
        _chain(d, ups, x0 + w + 7 * z, k, floor, vertical=True, inward=-1)
    _chain(d, [0, long], floor + 13.5 * z, k, x0)
    _chain(d, [0, high], x0 - 7 * z, k, floor, vertical=True)
    return d


def _spot(d: Dessin, s: Pose, x: float, y: float, w: float, h: float) -> None:
    """Le numéro de légende : dans l'objet s'il y tient, à côté sinon."""
    if min(w, h) >= 6 * d.z:
        _badge(d, x + w / 2, y + h / 2 if s.forme not in ("prise", "interrupteur") else y - 3.2, s.n)
    else:
        d.trait(x + w / 2, y, x + w / 2 + 3 * d.z, y - 3.4 * d.z, 0.18, SIGNAL)
        _badge(d, x + w / 2 + 4 * d.z, y - 5 * d.z, s.n)


def dessus(plan: Plan, poses: list[Pose], z: float = 1.0) -> Dessin:
    long, wide = plan.longueur, plan.largeur
    deep = wide or min(400, max([s.recul + s.p if s.mur == "sol" else s.p for s in poses if s.mur in ("fond", "sol")] or [60]) + 130)
    scale = _scale(long + 20, deep + 20, W_MM - 40 * z, 128 - 32)
    k = 10 / scale
    w, h, t = long * k, deep * k, 10 * k   # murs dessinés à 10 cm
    d = Dessin("Plan de dessus", W_MM, h + 2 * t + 34 * z, scale, z)
    x0, y0 = (W_MM - w) / 2, 17 * z + t
    d.forme([(x0 - t, y0 - t), (x0 + w + t, y0 - t), (x0 + w + t, y0 + h + (t if wide else 0)), (x0 - t, y0 + h + (t if wide else 0))], 0.4, WALL, "#dcdce1")
    d.rect(x0, y0, w, h, 0.4, WALL, "#ffffff")
    if not wide:   # la pièce continue : trait de coupure, et c'est écrit
        n = 9
        d.rect(x0 - t - 1, y0 + h - 0.4, w + 2 * t + 2, 1.4, 0.01, "#ffffff", "#ffffff")
        d.forme([(x0 - t + (w + 2 * t) * i / n, y0 + h + (1.2 if i % 2 else -1.2)) for i in range(n + 1)], 0.3, MUTED, close=False)
        d.texte(x0 + w / 2, y0 + h + 5 * z, "Profondeur de la pièce non donnée", 2.5 * z, MUTED)

    def frame(mur: str) -> tuple[tuple[float, float], tuple[float, float], tuple[float, float]]:
        """Origine du mur (sa gauche, vue de l'intérieur), direction le long du mur, direction vers l'intérieur."""
        return {"fond": ((x0, y0), (1, 0), (0, 1)), "droite": ((x0 + w, y0), (0, 1), (-1, 0)), "face": ((x0 + w, y0 + h), (-1, 0), (0, -1)), "gauche": ((x0, y0 + h), (0, -1), (1, 0)), "sol": ((x0, y0), (1, 0), (0, 1))}[mur]

    for s in sorted(poses, key=lambda s: (s.ouverture, s.y > 100)):
        (ox, oy), u, v = frame(s.mur)
        a, L, P = s.x * k, s.l * k, s.p * k
        back = s.recul * k if s.mur == "sol" else 0
        p0 = (ox + u[0] * a + v[0] * back, oy + u[1] * a + v[1] * back)
        p1 = (p0[0] + u[0] * L, p0[1] + u[1] * L)
        if s.ouverture:
            q0, q1 = (p0[0] - v[0] * t, p0[1] - v[1] * t), (p1[0] - v[0] * t, p1[1] - v[1] * t)
            d.forme([p0, p1, q1, q0], 0.3, WALL, "#ffffff")
            if s.forme == "porte":
                tip = (p0[0] + v[0] * L, p0[1] + v[1] * L)
                d.trait(*p0, *tip, 0.5)
                d.forme([(p0[0] + v[0] * L * math.cos(g) + u[0] * L * math.sin(g), p0[1] + v[1] * L * math.cos(g) + u[1] * L * math.sin(g)) for g in (i * math.pi / 24 for i in range(13))], 0.2, MUTED, dash=True, close=False)
            else:
                m0, m1 = ((p0[0] + q0[0]) / 2, (p0[1] + q0[1]) / 2), ((p1[0] + q1[0]) / 2, (p1[1] + q1[1]) / 2)
                d.trait(*m0, *m1, 0.4)
        else:
            _dessus(d, s, [p0, p1, (p1[0] + v[0] * P, p1[1] + v[1] * P), (p0[0] + v[0] * P, p0[1] + v[1] * P)], (u[0] * L, u[1] * L), (v[0] * P, v[1] * P))
    busy: list[tuple[float, float]] = []
    for s in poses:   # les numéros par-dessus ; deux objets superposés (miroir et vasque) écartent les leurs
        (ox, oy), u, v = frame(s.mur)
        far = (s.recul * k if s.mur == "sol" else 0) + (s.p * k / 2 if not s.ouverture else -t / 2)
        if s.p * k < 5 and not s.ouverture:
            far = s.p * k + 3.4 * z
        c = [ox + u[0] * (s.x + s.l / 2) * k + v[0] * far, oy + u[1] * (s.x + s.l / 2) * k + v[1] * far]
        while any(abs(c[0] - bx) < 4.8 * z and abs(c[1] - by) < 4.8 * z for bx, by in busy):
            c[0] += v[0] * 1.2
            c[1] += v[1] * 1.2
        busy.append((c[0], c[1]))
        _badge(d, c[0], c[1], s.n)
    for mur in ("fond", "droite", "face", "gauche"):
        here, size = [s for s in poses if s.mur == mur], long if mur in ("fond", "face") else wide
        if not size or (not here and mur in ("droite", "face")):
            continue
        chains = ([[0, size, *(q for s in here for q in (s.x, s.x + s.l))]] if here else []) + ([[0, size]] if mur in ("fond", "gauche") else [])
        for i, marks in enumerate(chains):
            gap = t + (4 + i * 5.6) * z
            if mur == "fond":
                _chain(d, marks, y0 - gap, k, x0)
            elif mur == "face":
                _chain(d, [size - q for q in marks], y0 + h + gap, k, x0, inward=-1)
            elif mur == "droite":
                _chain(d, [size - q for q in marks], x0 + w + gap, k, y0 + h, vertical=True, inward=-1)
            else:
                _chain(d, marks, x0 - gap, k, y0 + h, vertical=True)
    return d


def dessiner(plan: Plan, z: float = 1.0) -> Resultat:
    poses, alerts = placer(plan)
    count = {m: sum(1 for s in poses if s.mur == m and not s.ouverture) for m in ("fond", "droite", "face", "gauche")}
    walls = [m for m in count if count[m]] or [next((s.mur for s in poses if s.mur != "sol"), "fond")]
    return Resultat([*(face(plan, poses, m, z) for m in walls), dessus(plan, poses, z)], poses, alerts)


def legende(s: Pose) -> dict:
    """La ligne de légende d'un objet : ce que l'artisan relit avant de percer."""
    size = f"{s.l} × {s.h} cm" if s.p <= 3 or s.ouverture else f"{s.l} × {s.h} × {s.p} cm"
    place = f"à {s.x} cm de la gauche" + (f", à {s.recul} cm du mur du fond" if s.mur == "sol" else f", bas à {s.y} cm du sol" if s.y else ", posé au sol" if not s.ouverture else "")
    return {"n": s.n, "nom": s.nom, "taille": ("≈ " if s.suppose else "") + size, "place": f"{MURS[s.mur]}, {place}", "a_verifier": bool(s.suppose)}
