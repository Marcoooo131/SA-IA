"""Plans techniques : la description d'une pièce, la place exacte de chaque chose, et ce qui mérite attention. Le dessin est dans `dessin.py`.

Les conventions viennent du guide « Ma cuisine de A à Z » et de son Atelier : meubles numérotés, repères A, B, C… pour l'électricité et l'eau, hauteurs mesurées à l'axe depuis le sol fini.
- Rien n'est deviné en silence : une dimension ou une place courante retenue faute de mieux porte « ≈ » et « à vérifier » dans la légende.
- On décrit en centimètres, au millimètre près (59,5) ; le plan s'écrit en millimètres. Chaque mur se regarde depuis l'intérieur : `x` part de sa gauche, `y` part du sol.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Annotated, Literal, NamedTuple

from pydantic import AfterValidator, BaseModel, Field, model_validator

from .modules.understand import plain

Cm = Annotated[float, AfterValidator(lambda v: round(v, 1))]
Mur = Literal["fond", "droite", "face", "gauche", "sol"]
MURS = {"fond": "Mur du fond", "droite": "Mur de droite", "face": "Mur de l'entrée", "gauche": "Mur de gauche", "sol": "Au sol"}


class Forme(NamedTuple):
    """Dimensions courantes (largeur, hauteur, profondeur, hauteur du bas) et façade. Un point de départ, jamais une norme : la cote du fabricant fait foi."""
    l: float
    h: float
    p: float
    y: float = 0
    facade: str = ""


FORMES: dict[str, Forme] = {
    # cuisine : la bibliothèque de l'Atelier
    "meuble_bas": Forme(60, 90, 60, 0, "portes"), "tiroirs": Forme(60, 90, 60, 0, "tiroirs"), "casserolier": Forme(80, 90, 60, 0, "casserolier"), "meuble_angle": Forme(100, 90, 60, 0, "portes"),
    "evier": Forme(80, 90, 60, 0, "portes"), "plaque": Forme(60, 90, 60, 0, "casserolier"), "four": Forme(60, 90, 60, 0, "four"), "lave_vaisselle": Forme(60, 90, 60, 0, "panneau"), "fileur": Forme(5, 90, 60, 0, "fileur"),
    "colonne": Forme(60, 230, 60, 0, "colonne"), "colonne_four": Forme(60, 230, 60, 0, "colonne_four"), "colonne_frigo": Forme(60, 230, 60, 0, "colonne_frigo"), "refrigerateur": Forme(60, 185, 65), "ilot": Forme(150, 90, 90, 0, "tiroirs"),
    "meuble_haut": Forme(60, 72, 35, 145, "portes"), "niche_haute": Forme(60, 72, 35, 145, "ouvert"), "hotte": Forme(60, 40, 45, 165),
    # autres pièces
    "porte": Forme(83, 204, 7), "fenetre": Forme(120, 115, 7, 95), "meuble_vasque": Forme(80, 85, 48, 0, "portes"), "lavabo": Forme(60, 20, 48, 65), "miroir": Forme(80, 80, 3, 110), "wc": Forme(38, 80, 68), "douche": Forme(90, 200, 90), "baignoire": Forme(170, 56, 75),
    "radiateur": Forme(80, 60, 10, 15), "seche_serviettes": Forme(50, 120, 10, 60), "tableau_electrique": Forme(30, 60, 12, 110), "lave_linge": Forme(60, 85, 60), "placard": Forme(120, 250, 60, 0, "portes"), "etagere": Forme(80, 4, 25, 150), "chauffe_eau": Forme(55, 90, 55, 130),
    "chaudiere": Forme(45, 75, 35, 130), "poele": Forme(60, 110, 55), "lit": Forme(140, 50, 190), "bureau": Forme(140, 75, 70), "television": Forme(125, 72, 8, 95), "cloison": Forme(100, 250, 7), "autre": Forme(60, 60, 40),
}


class Point(NamedTuple):
    """Une sortie technique : un point, coté à son axe."""
    famille: str        # elec, eau, gaz, air
    signe: str          # ce qui s'écrit dans le symbole
    libelle: str
    axe: float          # hauteur courante de l'axe, depuis le sol fini


POINTS: dict[str, Point] = {
    "prise": Point("elec", "16A", "Prise 16 A + T", 30), "sortie_cable": Point("elec", "32A", "Sortie de câble 32 A", 55), "interrupteur": Point("elec", "INT", "Interrupteur", 110), "luminaire": Point("elec", "LUM", "Point lumineux", 190),
    "eau": Point("eau", "", "Eau chaude + eau froide, robinets d'arrêt", 66), "eau_froide": Point("eau", "", "Eau froide + robinet d'arrêt", 66), "evacuation": Point("eau", "", "Évacuation", 45), "gaz": Point("gaz", "GAZ", "Arrivée de gaz", 60), "gaine": Point("air", "Ø", "Sortie de gaine", 220)}

NOMS = {"porte": "porte", "porte-fenetre": "fenetre", "fenetre": "fenetre", "baie": "fenetre", "velux": "fenetre", "meuble vasque": "meuble_vasque", "vasque": "meuble_vasque", "lavabo": "lavabo", "lave-mains": "lavabo", "miroir": "miroir", "armoire de toilette": "miroir",
        "wc": "wc", "toilettes": "wc", "toilette": "wc", "cuvette": "wc", "douche": "douche", "receveur": "douche", "baignoire": "baignoire", "radiateur": "radiateur", "convecteur": "radiateur", "seche-serviettes": "seche_serviettes", "seche serviettes": "seche_serviettes",
        "prise": "prise", "sortie de cable": "sortie_cable", "interrupteur": "interrupteur", "tableau electrique": "tableau_electrique", "applique": "luminaire", "luminaire": "luminaire", "point lumineux": "luminaire", "spot": "luminaire",
        "arrivee d'eau": "eau", "arrivees d'eau": "eau", "eau chaude": "eau", "eau froide": "eau_froide", "evacuation": "evacuation", "arrivee de gaz": "gaz", "gaz": "gaz", "sortie de hotte": "gaine", "gaine": "gaine", "vmc": "gaine",
        "meuble bas": "meuble_bas", "caisson": "meuble_bas", "tiroirs": "tiroirs", "meuble a tiroirs": "tiroirs", "meuble tiroirs": "tiroirs", "casserolier": "casserolier", "meuble d'angle": "meuble_angle", "meuble bas d'angle": "meuble_angle", "fileur": "fileur", "meuble haut": "meuble_haut",
        "meuble haut ouvert": "niche_haute", "niche": "niche_haute", "evier": "evier", "meuble evier": "evier", "meuble sous-evier": "evier", "plaque": "plaque", "plaque de cuisson": "plaque", "table de cuisson": "plaque", "four": "four", "colonne": "colonne", "colonne four": "colonne_four",
        "colonne frigo": "colonne_frigo", "colonne refrigerateur": "colonne_frigo", "ilot": "ilot", "refrigerateur": "refrigerateur", "frigo": "refrigerateur", "lave-linge": "lave_linge", "machine a laver": "lave_linge", "seche-linge": "lave_linge", "lave-vaisselle": "lave_vaisselle",
        "hotte": "hotte", "placard": "placard", "dressing": "placard", "armoire": "placard", "bibliotheque": "placard", "etagere": "etagere", "chauffe-eau": "chauffe_eau", "ballon": "chauffe_eau", "cumulus": "chauffe_eau", "chaudiere": "chaudiere", "poele": "poele", "cheminee": "poele",
        "lit": "lit", "bureau": "bureau", "television": "television", "tele": "television", "cloison": "cloison", "meuble": "autre"}
OUVERTURES = ("porte", "fenetre")
RELATIFS = ("apres", "avant", "au_dessus", "sous", "derriere")
AU_MUR = ("miroir", "television", "etagere", "tableau_electrique")
PLAN_TRAVAIL = ("meuble_bas", "tiroirs", "casserolier", "meuble_angle", "evier", "plaque", "four", "lave_vaisselle", "fileur")   # sous un plan de travail continu, sur une plinthe continue
PASSAGE = 90   # passage conseillé devant des meubles, en cm (le guide : 90 au minimum, 120 pour circuler à deux)


def forme(nom: str) -> str:
    """La forme dessinée, lue dans le nom : le terme le plus long l'emporte (« meuble haut » avant « meuble »)."""
    t = re.sub(r"\b(\w{4,}?)s\b", r"\1", re.sub(r"\bw\.?c\.?(?=\s|$)", "wc", plain(nom)))   # « meubles hauts » : « meuble haut »
    one = lambda k: re.sub(r"\b(\w{3,}?)s\b", r"\1", k)   # noqa: E731
    found = [k for k in NOMS if re.search(rf"\b{re.escape(one(k))}", t)]
    if found and re.match(r"colonne\b", t) and (w := re.search(r"\b(?:four|frigo|refrigerateur)\b", t)):   # « colonne pour le four »
        return "colonne_four" if w[0] == "four" else "colonne_frigo"
    return NOMS[max(found, key=len)] if found else "autre"


class Objet(BaseModel):
    """Un élément à placer. `depuis` et `distance` disent où, comme sur le chantier : « à 40 cm du mur gauche », « centré », « à 10 cm après le meuble vasque ».
    Une prise ou une arrivée d'eau est un point : `distance` et `bas` donnent son axe."""
    nom: str = Field(min_length=1, max_length=60)
    mur: Mur = "fond"
    forme: str = ""
    largeur: Cm | None = Field(default=None, ge=1, le=3000)
    hauteur: Cm | None = Field(default=None, ge=1, le=1000)
    profondeur: Cm | None = Field(default=None, ge=1, le=1000)
    bas: Cm | None = Field(default=None, ge=0, le=1000)               # du sol au bas de l'objet, ou à l'axe d'un point
    depuis: Literal["gauche", "droite", "centre", "apres", "avant", "au_dessus", "sous", "derriere"] = "gauche"
    distance: Cm = Field(default=0, ge=0, le=3000)
    repere: str = Field(default="", max_length=60)                    # l'objet auquel « apres », « avant », « au_dessus », « sous » et « derriere » se réfèrent
    recul: Cm = Field(default=0, ge=0, le=3000)                       # au sol seulement : distance depuis le mur du fond
    charnieres: Literal["gauche", "droite"] = "gauche"                # une porte, vue de l'intérieur
    ouvre: Literal["interieur", "exterieur"] = "interieur"

    @model_validator(mode="after")
    def _forme(self) -> Objet:
        if self.forme not in FORMES and self.forme not in POINTS:
            self.forme = forme(self.nom)
        return self


class Plan(BaseModel):
    titre: str = Field(default="Plan", min_length=1, max_length=160)
    piece: str = Field(default="", max_length=60)
    longueur: Cm = Field(ge=20, le=5000)                               # le mur du fond, de gauche à droite
    largeur: Cm | None = Field(default=None, ge=20, le=5000)           # du fond à l'entrée ; vide : on ne travaille que sur un mur
    hauteur: Cm | None = Field(default=None, ge=20, le=1000)
    objets: list[Objet] = Field(default_factory=list, max_length=40)
    alimentations: bool = False                                        # place les prises et les arrivées d'eau courantes d'une cuisine
    note: str = Field(default="", max_length=600)


@dataclass
class Pose:
    """Un objet placé : tout est connu, et `suppose` dit ce qui ne l'était pas. Un point n'a ni largeur ni hauteur : `x` et `y` sont son axe."""
    i: int | None           # rang dans la description ; vide pour une alimentation ajoutée par Veanio
    nom: str
    forme: str
    mur: str
    x: float
    y: float
    l: float = 0
    h: float = 0
    p: float = 0
    recul: float = 0
    suppose: list[str] = field(default_factory=list)
    signe: str = ""
    ref: int | None = None  # l'objet par rapport auquel il est placé
    charnieres: str = "gauche"
    ouvre: str = "interieur"
    code: str = ""          # 1, 2, 3 pour les meubles ; A, B, C pour les sorties ; P1, F1 pour les ouvertures

    @property
    def ouverture(self) -> bool:
        return self.forme in OUVERTURES

    @property
    def point(self) -> bool:
        return self.forme in POINTS

    @property
    def famille(self) -> str:
        return POINTS[self.forme].famille if self.point else "ouverture" if self.ouverture else "meuble"

    @property
    def en_bas(self) -> bool:
        """Posé au sol ou juste au-dessus : il compte dans la rangée basse. Une fenêtre compte toujours en haut."""
        return self.y < 10 or (self.y < 90 and self.forme != "fenetre")

    @property
    def axe(self) -> float:
        return self.x + self.l / 2


class Impossible(ValueError):
    """Le plan ne peut pas être dessiné tel quel ; le message dit pourquoi, en centimètres."""


def cm(v: float) -> str:
    return f"{v:.1f}".rstrip("0").rstrip(".").replace(".", ",")


def mm(v: float) -> int:
    return round(v * 10)


def longueur(plan: Plan, mur: str) -> float | None:
    return plan.longueur if mur in ("fond", "face", "sol") else plan.largeur


def placer(plan: Plan) -> tuple[list[Pose], list[str]]:
    """Donne à chaque objet sa place exacte. Rend aussi ce qui mérite attention : chevauchement, passage de porte, dimension supposée."""
    poses: list[Pose] = []
    alerts: list[str] = []
    hidden: set[tuple[int, int | None]] = set()
    high = plan.hauteur or 250
    if not plan.hauteur:
        alerts.append("Hauteur sous plafond non donnée : dessinée à 2,50 m, à vérifier.")
    for i, o in enumerate(plan.objets):
        long = longueur(plan, o.mur)
        if long is None:
            raise Impossible(f"Pour placer « {o.nom} » sur le {MURS[o.mur].lower()}, il me faut la profondeur de la pièce.")
        ref = next((p for p in reversed(poses) if o.repere and (plain(o.repere) in plain(p.nom) or plain(p.nom) in plain(o.repere))), None)
        if o.depuis in RELATIFS and ref is None:
            raise Impossible(f"« {o.nom} » se place par rapport à « {o.repere or '?'} », que je ne trouve pas. Donnez-moi sa distance depuis un mur.")
        s = (_point if o.forme in POINTS else _volume)(i, o, ref, long, high)
        if s.mur == "sol" and not o.recul and not s.point:
            back = max((p.p for p in poses if p.mur == "fond" and p.en_bas and not p.point), default=0)
            s.recul = round((plan.largeur - s.p) / 2, 1) if o.depuis == "centre" and plan.largeur else back + 120 if s.forme == "ilot" else 0
            if s.recul and o.depuis != "centre":
                s.suppose.append("distance au mur du fond")
        s.ref = ref.i if ref and o.depuis in RELATIFS else None
        if o.depuis == "derriere":
            hidden.add((i, ref.i))
        where = MURS[s.mur].lower() if s.mur != "sol" else "sol"
        if s.x < 0 or s.x + s.l > long + 0.05:
            over = -s.x if s.x < 0 else s.x + s.l - long
            raise Impossible(f"« {o.nom} » dépasse de {cm(over)} cm : le {where} fait {cm(long)} cm" + (f" et l'objet {cm(s.l)} cm." if s.l else "."))
        if s.y + s.h > high + 0.05:
            if s.point or not ({"hauteur", "hauteur du bas"} & set(s.suppose)):
                raise Impossible(f"« {o.nom} » dépasse du plafond de {cm(s.y + s.h - high)} cm.")
            s.h = max(1, min(s.h, high - min(s.y, high - 1)))
        poses.append(s)
    if plan.alimentations:
        poses += (more := _alimentations(plan, poses, high))
        alerts.append("Prises et arrivées d'eau placées aux hauteurs courantes d'une cuisine : à faire valider par l'électricien, le plombier et la notice de chaque appareil." if more
                      else "Alimentations : je ne place seul que celles d'une cuisine (hotte, plaque, four, réfrigérateur, lave-vaisselle, évier). Dites-moi les autres.")
    info, alerts = alerts, []      # ce qui ne va pas passe avant ce qui reste à vérifier
    solid = [s for s in poses if not s.point]
    for k, a in enumerate(solid):
        for b in solid[k + 1:]:
            if (b.i, a.i) not in hidden and a.mur == b.mur != "sol" and a.x < b.x + b.l - 0.05 and b.x < a.x + a.l - 0.05 and a.y < b.y + b.h - 0.05 and b.y < a.y + a.h - 0.05:
                alerts.append(f"« {a.nom} » et « {b.nom} » se chevauchent sur {cm(min(a.x + a.l, b.x + b.l) - max(a.x, b.x))} cm.")
    alerts += _heurts(plan, poses) + _prudence(poses) + info
    if guessed := [s for s in poses if s.suppose and s.i is not None]:
        alerts.append("Dimensions courantes retenues faute de mesure, à vérifier : " + " ; ".join(f"{s.nom} ({', '.join(s.suppose)})" for s in guessed) + "." if len(guessed) < 4
                      else f"{len(guessed)} éléments ont une dimension courante, faute de mesure : elle porte « ≈ » dans la légende, à vérifier sur place.")
    _coder(poses)
    return poses, alerts


def _nom(o: Objet) -> str:
    return o.nom[0].upper() + o.nom[1:]


def _volume(i: int, o: Objet, ref: Pose | None, long: float, high: float) -> Pose:
    f = FORMES[o.forme]
    wide = ref.l if ref and o.depuis == "au_dessus" and o.forme in ("miroir", "meuble_haut", "hotte") and ref.l else f.l
    l, h, p = o.largeur or wide, o.hauteur or (high if o.forme in ("cloison", "placard") else f.h), o.profondeur or f.p
    over = ref.y + ref.h + (o.distance or (55 if o.forme in ("meuble_haut", "niche_haute") else 75 if o.forme == "hotte" else 15)) if ref else 0
    y = o.bas if o.bas is not None else over if o.depuis == "au_dessus" else max(0, round(ref.y + (ref.h - h) / 2)) if o.depuis == "derriere" else f.y
    guess = [k for k, given in (("largeur", o.largeur or (ref and o.depuis == "au_dessus" and wide == ref.l)), ("hauteur", o.hauteur), ("profondeur", o.profondeur or o.forme in (*AU_MUR, *OUVERTURES)),
                                ("hauteur du bas", o.bas is not None or (o.depuis == "au_dessus" and (o.distance or o.forme not in ("meuble_haut", "niche_haute", "hotte"))) or o.depuis == "derriere" or f.y == 0)) if not given]
    x = {"gauche": o.distance, "droite": long - o.distance - l, "centre": (long - l) / 2}.get(o.depuis)
    if x is None:
        x = {"apres": ref.x + ref.l + o.distance, "avant": ref.x - o.distance - l}.get(o.depuis, ref.x + (ref.l - l) / 2)
    return Pose(i, _nom(o), o.forme, ref.mur if ref and o.depuis in RELATIFS else o.mur, round(x, 1), round(y, 1), l, h, p, o.recul, guess, charnieres=o.charnieres, ouvre=o.ouvre)


# Hauteur de l'axe selon l'appareil : le gabarit du guide (chapitre 20.7), jamais une obligation.
AXES = {"hotte": 200, "refrigerateur": 20, "colonne_frigo": 20, "four": 45, "colonne_four": 45, "plaque": 55, "lave_vaisselle": 30}


def _point(i: int, o: Objet, ref: Pose | None, long: float, high: float) -> Pose:
    f = POINTS[o.forme]
    x = {"gauche": o.distance, "droite": long - o.distance, "centre": long / 2}.get(o.depuis)
    if x is None:
        x = {"apres": ref.x + ref.l + o.distance, "avant": ref.x - o.distance}.get(o.depuis, ref.axe)
    guess, y = ([], o.bas) if o.bas is not None else (["hauteur de l'axe"], f.axe)
    if o.bas is None and ref and o.depuis == "au_dessus":
        y, guess = ref.y + ref.h + (o.distance or 20), [] if o.distance else guess
    elif o.bas is None and ref and o.depuis == "derriere":
        y = AXES.get(ref.forme, f.axe) if f.famille == "elec" else f.axe
        if ref.h and not (ref.y <= y <= ref.y + ref.h) and ref.forme not in AXES:
            y = ref.y + ref.h / 2
    if o.mur == "sol" and o.bas is None:
        y, guess = 0, []
    amps = re.search(r"\b(\d{2})\s?a\b", plain(o.nom))
    sign = f"{amps[1]}A" if amps and f.famille == "elec" else next((w.upper() for w in ("rj45", "tv", "usb") if re.search(rf"\b{w}\b", plain(o.nom))), f.signe)
    return Pose(i, _nom(o), o.forme, ref.mur if ref and o.depuis in RELATIFS else o.mur, round(x, 1), round(min(y, high) if guess else y, 1), recul=o.recul, suppose=guess, signe=sign)


def _alimentations(plan: Plan, poses: list[Pose], high: float) -> list[Pose]:
    """Les sorties courantes d'une cuisine, comme sur le plan technique du guide (chapitre 20.8). Ce que la personne a déjà placé près d'un appareil n'est pas doublé."""
    out: list[Pose] = []
    given = [s for s in poses if s.point]

    def add(mur: str, x: float, y: float, kind: str, nom: str, sign: str = "16A", recul: float = 0) -> None:
        out.append(Pose(None, nom, kind, mur, round(x, 1), round(min(y, high), 1), recul=recul, suppose=["emplacement"], signe=sign if POINTS[kind].famille == "elec" else ""))

    def known(s: Pose, *kinds: str) -> bool:
        return any(g.mur == s.mur and g.forme in kinds and s.x - 25 <= g.x <= s.x + s.l + 25 for g in given)

    for mur in ("fond", "droite", "face", "gauche"):
        here = sorted((s for s in poses if s.mur == mur and not s.point and not s.ouverture), key=lambda s: s.x)
        low = [s for s in here if s.en_bas]

        def beside(s: Pose, row: list[Pose] = low) -> float | None:
            """Dans le meuble voisin, jamais sous l'évier ni derrière un appareil."""
            near = [n for n in row if n is not s and n.forme in ("meuble_bas", "tiroirs", "casserolier", "plaque", "meuble_angle")]
            right, left = next((n for n in near if abs(n.x - s.x - s.l) < 3), None), next((n for n in near if abs(n.x + n.l - s.x) < 3), None)
            side = right or left
            return None if side is None else side.axe if side.l <= 45 else side.x + 10 if side is right else side.x + side.l - 10

        for s in here:
            if s.forme == "hotte" and not known(s, "prise"):
                add(mur, s.axe, max(AXES["hotte"], s.y + 15), "prise", "Prise 16 A + T, hotte")
            elif s.forme == "plaque" and not known(s, "sortie_cable", "gaz"):
                add(mur, s.axe, AXES["plaque"], "sortie_cable", "Sortie de câble 32 A, plaque", "32A")
            elif s.forme in ("refrigerateur", "colonne_frigo") and not known(s, "prise"):
                add(mur, s.axe, AXES["refrigerateur"], "prise", "Prise 16 A + T, réfrigérateur")
            elif s.forme in ("four", "colonne_four") and not known(s, "prise"):
                add(mur, beside(s) or s.axe, AXES["four"], "prise", "Prise 16 A + T, four, sur circuit spécialisé")
            elif s.forme == "lave_vaisselle" and not known(s, "prise") and (x := beside(s)) is not None:
                add(mur, x, AXES["lave_vaisselle"], "prise", "Prise 16 A + T, lave-vaisselle, sur circuit spécialisé, dans le meuble voisin")
            elif s.forme == "evier":
                wash = min((w for w in low if w.forme == "lave_vaisselle"), key=lambda w: abs(w.axe - s.axe), default=None)
                if not known(s, "eau"):
                    add(mur, s.axe, 66, "eau", "Eau chaude + eau froide de l'évier, robinets d'arrêt")
                if wash and not known(s, "eau_froide"):
                    add(mur, s.axe + (1 if wash.x > s.x else -1) * min(24, s.l / 2 - 8), 66, "eau_froide", "Eau froide du lave-vaisselle + robinet d'arrêt")
                if not known(s, "evacuation"):
                    add(mur, s.axe, 45, "evacuation", "Évacuation avec siphon double : évier + lave-vaisselle" if wash else "Évacuation de l'évier")
        # Prises du plan de travail : jamais au-dessus de l'évier ni de la plaque, réparties en deux groupes.
        free = [s for s in low if s.forme in PLAN_TRAVAIL and s.forme not in ("evier", "plaque", "fileur") and s.l >= 30 and 75 <= s.y + s.h <= 105
                and not any(o.x - 15 < s.axe < o.x + o.l + 15 and o.y < s.y + s.h + 25 < o.y + o.h for o in poses if o.mur == mur and not o.point and o is not s)]
        if not any(g.mur == mur and g.forme == "prise" and 85 < g.y < 140 for g in given):
            for s in [free[0], free[-1]] if len(free) > 1 else free:
                add(mur, s.axe, max(110, s.y + s.h + 15), "prise", "Prises 16 A + T doubles, plan de travail")
    for s in (s for s in poses if s.mur == "sol" and s.forme == "ilot"):
        if not any(g.mur == "sol" for g in given):
            add("sol", s.axe, 0, "sortie_cable", "Sortie de câble 16 A au sol, prise de l'îlot", "16A", round(s.recul + s.p / 2, 1))
    return out


def au_sol(plan: Plan, s: Pose, deep: float | None = None) -> tuple[float, float, float, float] | None:
    """La place prise au sol, vue de dessus : gauche, haut, droite, bas, en cm depuis l'angle du fond à gauche."""
    a, b, p, L, W = s.x, s.x + s.l, deep or s.p, plan.longueur, plan.largeur
    if s.mur == "fond":
        return a, 0, b, p
    if s.mur == "sol":
        return a, s.recul, b, s.recul + p
    if W is None:
        return None
    return {"droite": (L - p, a, L, b), "face": (L - b, W - p, L - a, W), "gauche": (0, W - b, p, W - a)}[s.mur]


def gond(plan: Plan, s: Pose) -> tuple[float, float]:
    """Où tourne une porte, vue de dessus."""
    a, b, c, d = au_sol(plan, s, 0.1)
    first = s.charnieres == "gauche"   # la gauche de chaque mur, vue de l'intérieur
    return {"fond": (a if first else c, 0), "droite": (plan.longueur, b if first else d), "face": (c if first else a, plan.largeur), "gauche": (0, d if first else b)}[s.mur]


def devant(plan: Plan, poses: list[Pose], s: Pose) -> list[tuple[float, float, str]]:
    """Les passages devant et derrière un objet posé au milieu : (début, fin, ce qu'il y a en face), en cm depuis le mur du fond."""
    boxes = [(o, au_sol(plan, o)) for o in poses if o is not s and not o.point and not o.ouverture and o.en_bas and o.mur in ("fond", "face")]
    cross = [(o, b) for o, b in boxes if b and b[0] < s.x + s.l and s.x < b[2]]
    back = max(((b[3], o.nom) for o, b in cross if o.mur == "fond"), default=(0, "le mur du fond"))
    out = [(back[0], s.recul, back[1])]
    if plan.largeur:
        front = min(((b[1], o.nom) for o, b in cross if o.mur == "face"), default=(plan.largeur, "le mur de l'entrée"))
        out.append((s.recul + s.p, front[0], front[1]))
    return out


def _heurts(plan: Plan, poses: list[Pose]) -> list[str]:
    """Ce qui se gêne au sol : deux objets dans un angle, une porte qui bute en s'ouvrant, un passage étroit autour d'un îlot."""
    out, solid = [], [(s, au_sol(plan, s)) for s in poses if not s.ouverture and not s.point and s.y < 60]
    cross = lambda a, b: min(a[2], b[2]) - max(a[0], b[0]) > 1 and min(a[3], b[3]) - max(a[1], b[1]) > 1   # noqa: E731
    for i, (a, box) in enumerate(solid):
        out += [f"« {a.nom} » et « {b.nom} » se gênent dans l'angle." for b, other in solid[i + 1:] if a.mur != b.mur and box and other and cross(box, other)]
        if box and plan.largeur and (box[3] > plan.largeur + 0.05 or box[2] > plan.longueur + 0.05 or box[0] < 0 or box[1] < 0):
            out.append(f"« {a.nom} » est plus profond que la pièce.")
    for d in poses:
        if d.forme == "porte" and d.ouvre == "interieur" and (swing := au_sol(plan, d, d.l)):
            gx, gy = gond(plan, d)
            near = lambda b: math.hypot(min(max(gx, b[0], swing[0]), b[2], swing[2]) - gx, min(max(gy, b[1], swing[1]), b[3], swing[3]) - gy)   # noqa: E731, B023
            hit = [s.nom for s, box in solid if box and cross(swing, box) and near(box) < d.l - 1]
            if hit:
                out.append(f"« {d.nom} » bute contre {' et '.join(f'« {n} »' for n in hit)} si elle s'ouvre vers l'intérieur.")
    for s in (s for s in poses if s.forme == "ilot" and s.mur == "sol"):
        out += [f"Passage de {cm(b - a)} cm entre « {s.nom} » et {name if name.startswith('le ') else f'« {name} »'} : {PASSAGE} cm au moins sont conseillés." for a, b, name in devant(plan, poses, s) if 0 <= b - a < PASSAGE]
    return out


def _prudence(poses: list[Pose]) -> list[str]:
    """Les places d'une prise que la norme NF C 15-100 écarte dans une cuisine. Un signalement, pas un contrôle de conformité."""
    out = []
    for s in (s for s in poses if s.forme in ("prise", "sortie_cable") and s.mur != "sol"):
        under = next((o for o in poses if o.mur == s.mur and o.forme in ("evier", "plaque") and o.x < s.x < o.x + o.l and s.y >= o.y + o.h), None)
        if under and s.y < 180:
            out.append(f"« {s.nom} » est au-dessus de « {under.nom} » : la norme électrique l'interdit, sauf la prise de hotte à 1,80 m ou plus.")
        elif s.signe == "32A" and s.y < 12:
            out.append(f"« {s.nom} » : une sortie 32 A se place à 12 cm du sol au moins.")
    return out


def _coder(poses: list[Pose]) -> None:
    """Numéros des meubles, mur par mur et de gauche à droite, le bas avant le haut ; lettres des sorties, électricité d'abord. Deux sorties identiques partagent leur lettre."""
    wall = {m: k for k, m in enumerate(MURS)}
    order = sorted(poses, key=lambda s: (wall[s.mur], not s.en_bas, s.x, s.y))
    for n, s in enumerate((s for s in order if s.famille == "meuble"), 1):
        s.code = str(n)
    for kind, sign in (("porte", "P"), ("fenetre", "F")):
        for n, s in enumerate((s for s in order if s.forme == kind), 1):
            s.code = f"{sign}{n}"
    seen: dict[tuple, str] = {}
    letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"   # sans I ni O, qui se lisent 1 et 0
    for s in sorted((s for s in poses if s.point), key=lambda s: (("elec", "eau", "gaz", "air").index(s.famille), s.mur == "sol", s.i is None and s.y > 100 and s.nom.startswith("Prises"), wall[s.mur], s.x, -s.y)):
        key = (plain(s.nom), s.forme, s.y, s.signe, s.mur == "sol")
        if key not in seen:
            n = len(seen)
            seen[key] = letters[n] if n < len(letters) else f"{letters[n // len(letters) - 1]}{letters[n % len(letters)]}"
        s.code = seen[key]


FAMILLES = {"meuble": "Meubles et équipements", "ouverture": "Ouvertures", "elec": "Électricité", "eau": "Plomberie", "gaz": "Gaz", "air": "Ventilation"}


def legende(poses: list[Pose]) -> list[dict]:
    """Une ligne par repère : ce que l'artisan relit avant de percer. Les longueurs sont en millimètres."""
    groups: dict[str, list[Pose]] = {}
    for s in poses:
        groups.setdefault(s.code, []).append(s)
    rows = []
    for code, same in groups.items():
        s = same[0]
        by_wall: dict[str, list[str]] = {}
        for o in same:
            by_wall.setdefault(o.mur, []).append(str(mm(o.x)))
        at = " ; ".join(f"{MURS[m]}, à {' et '.join(xs)} mm de la gauche" for m, xs in by_wall.items())
        if s.mur == "sol":
            at += f", à {mm(s.recul)} mm du mur du fond"
        dims = [("largeur", s.l), ("hauteur", s.h)] + ([] if s.p <= 3 or s.ouverture else [("profondeur", s.p)])
        size = "" if s.point else " × ".join(f"{'≈' if k in s.suppose else ''}{mm(v)}" for k, v in dims) + " mm"
        tail = f", axe à {mm(s.y)} mm du sol" if s.point and s.mur != "sol" else "" if s.mur == "sol" or s.forme == "porte" else f", allège à {mm(s.y)} mm" if s.forme == "fenetre" else f", bas à {mm(s.y)} mm du sol" if s.y else ", posé au sol"
        about = POINTS[s.forme].libelle if s.point and s.i is not None and s.signe == POINTS[s.forme].signe else ""
        if about and plain(s.nom) not in plain(about):
            about = f"{s.nom}, {about[0].lower() + about[1:]}"
        rows.append({"code": code, "famille": s.famille, "nom": about or s.nom, "taille": size, "place": at + tail, "court": f"à {mm(s.x)} du mur de gauche et {mm(s.recul)} du mur du fond" if s.mur == "sol" else f"axe {mm(s.y)}" if s.point else f"allège {mm(s.y)}" if s.forme == "fenetre" else "", "a_verifier": any(o.suppose for o in same), "objets": [o.i for o in same if o.i is not None]})
    rank = list(FAMILLES)
    return sorted(rows, key=lambda r: (rank.index(r["famille"]), int(r["code"]) if r["code"].isdigit() else 0, len(r["code"]), r["code"]))
