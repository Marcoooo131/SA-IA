"""Le métré : comprendre des mesures dites comme sur un chantier, et en tirer des quantités.

Aucune IA ici : « 3 m 20 sur 2,40, hauteur 2 m 50, une porte » donne toujours le même résultat, et chaque quantité garde son calcul.
Toutes les longueurs sont en centimètres entiers. Ce qui est supposé (une porte sans dimensions) est écrit dans `suppositions`.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

from .modules.understand import plain

PORTE = (83, 204)      # passage courant, retenu quand on ne donne que « une porte »
MAX_CM = 10_000        # 100 m : au-delà, c'est une erreur de saisie

NUM = r"\d{1,5}(?:[.,]\d{1,3})?"
UNIT = r"(?:mm|millimetres?|cm|centimetres?|metres?|m)(?![a-z0-9²])"
LEN = rf"({NUM})\s*(?:({UNIT})\s*(\d{{1,2}}(?!\d|[.,]\d|\s*(?:cm|mm|m\b|metres?|portes?|fenetres?|prises?|spots?|pieces?|murs?)))?|(m)(\d{{1,2}})(?!\d))?"
BY = r"\s*(?:x|×|\*|sur|par|fois)\s*"
COUNT = {"un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6}


ONES = {w: i for i, w in enumerate("zero un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize".split())} | {"une": 1}
TENS = {"vingt": 20, "vingts": 20, "trente": 30, "quarante": 40, "cinquante": 50, "soixante": 60}
SAID = re.compile(rf"\b(?:{'|'.join([*ONES, *TENS, 'cent', 'cents', 'mille'])})(?:(?:[ -]| et )(?:{'|'.join([*ONES, *TENS, 'cent', 'cents', 'mille'])}))*\b")


def _number(words: str) -> int:
    total = part = 0
    for w in re.findall(r"[a-z]+", words):
        if w == "mille":
            total, part = (total + (part or 1) * 1000), 0
        elif w.startswith("cent"):
            part = (part or 1) * 100
        elif w.startswith("vingt") and part % 100 == 4:      # quatre-vingts
            part += 76
        elif w in TENS:
            part += TENS[w]
        elif w != "et":
            part += ONES[w]
    return total + part


def chiffres(raw: str) -> str:
    """« trois mètres vingt sur deux mètres quarante » : « 3 mètres 20 sur 2 mètres 40 ». Un micro écrit parfois les nombres en lettres ; « une porte » reste « une porte »."""
    t = plain(raw)
    if len(t) != len(raw):
        raw = t
    out, last = [], 0
    for m in SAID.finditer(t):
        after = t[m.end():m.end() + 14]
        if m[0] in ("un", "une") and not re.match(r"\s*(?:metres?|centimetres?|m\b|cm\b)", after):
            continue
        out += [raw[last:m.start()], str(_number(m[0]))]
        last = m.end()
    return "".join(out) + raw[last:]


def _longueur(value: str, unit: str | None, more: str | None) -> Decimal:
    v, u = Decimal(value.replace(",", ".")), (unit or "")
    if u.startswith(("mm", "mill")):
        cm = v / 10
    elif u.startswith(("cm", "cent")):
        cm = v
    elif u:
        cm = v * 100 + (Decimal(more) * (10 if len(more) == 1 else 1) if more else 0)
    else:
        cm = v * 100 if v <= 20 else v if v < 1000 else v / 10
    return cm


def to_cm(value: str, unit: str | None, more: str | None = None) -> int:
    """« 3,20 », « 3 m 20 », « 320 cm », « 3200 » : 320. Sans unité : jusqu'à 20 ce sont des mètres, à partir de 1000 des millimètres."""
    return int(_longueur(value, unit, more).to_integral_value(ROUND_HALF_UP))


def _cm(m: re.Match, at: int) -> int:
    """Une longueur lue par LEN : cinq groupes, à partir du rang `at`."""
    return to_cm(m[at], m[at + 1] or m[at + 3], m[at + 2] or m[at + 4])


def au_millimetre(m: re.Match, at: int) -> float:
    """La même longueur, gardée au millimètre près pour un plan : « 595 mm » vaut 59,5 cm."""
    return float(_longueur(m[at], m[at + 1] or m[at + 3], m[at + 2] or m[at + 4]).quantize(Decimal("0.1"), ROUND_HALF_UP))


@dataclass
class Ouverture:
    genre: str            # porte, fenetre
    largeur: int
    hauteur: int
    nombre: int = 1

    @property
    def cm2(self) -> int:
        return self.largeur * self.hauteur * self.nombre


@dataclass
class Piece:
    nom: str = ""
    longueur: int | None = None
    largeur: int | None = None
    hauteur: int | None = None
    surface: int | None = None                # surface au sol donnée directement, en cm²
    seul: bool = False                        # un mur, pas une pièce : longueur × hauteur
    ouvertures: list[Ouverture] = field(default_factory=list)
    suppositions: list[str] = field(default_factory=list)

    @property
    def perimetre(self) -> int | None:
        return 2 * (self.longueur + self.largeur) if self.longueur and self.largeur else None

    def data(self) -> dict:
        return {"seul": self.seul, "nom": self.nom, "longueur": self.longueur, "largeur": self.largeur, "hauteur": self.hauteur, "surface": self.surface, "suppositions": self.suppositions,
                "ouvertures": [vars(o) for o in self.ouvertures]}


PIECES = ("salle de bains?", "salle d'eau", "cuisine", "chambre(?: \\d(?!\\d|\\s*(?:[.,]\\d|m|x|×|par|sur|cm))| parentale| d'amis?)?", "salon", "sejour", "salle a manger", "entree", "couloir", "wc", "toilettes?", "garage", "bureau", "buanderie", "cellier", "cave",
          "combles", "mezzanine", "terrasse", "veranda", "dressing", "palier", "cage d'escalier", "studio", "piece principale")
NAMED = re.compile(rf"\b({'|'.join(PIECES)})\b")
OPEN = re.compile(rf"\b(?:(un|une|deux|trois|quatre|cinq|six|\d)\s+)?(porte[- ]fenetres?|baies?(?: vitrees?)?|portes?|fenetres?|velux)\b(?:\s+(?:standards?|chacune))?(?:\s*(?:de|d'|:|en|qui fait|faisant)?\s*{LEN}{BY}{LEN})?")
TALL = re.compile(rf"(?:\b(?:hauteur|(?<!meuble )(?<!meubles )haut|hsp|h)\b(?:\s+(?:sous plafond|de|du|des|plafond|murs?|a|est|fait))*\s*:?\s*{LEN})|(?:{LEN}\s*(?:de\s+)?(?:haut(?:eur)?|sous plafond)\b(?!\s*(?:de|:|a)?\s*\d))")
ROOM = re.compile(rf"{LEN}{BY}{LEN}(?:{BY}{LEN})?")
AREA = re.compile(rf"({NUM})\s*(?:m2|m²|metres? carres?)(?![a-z0-9])")


def dimensions(t: str) -> re.Match | None:
    """Les dimensions de la pièce, pas celles d'un objet : « meuble vasque 120 x 85 x 50 » mesure le meuble. `t` : texte sans accents."""
    from .plan import NOMS
    things = "|".join(sorted((re.escape(k) for k in NOMS if k not in ("cloison", "bureau")), key=len, reverse=True))
    for m in ROOM.finditer(t):
        before = re.split(r"[,;]|\.\s|\bet\b", t[:m.start()])[-1]
        if NAMED.search(before) or not re.search(rf"\b(?:{things})", before):
            return m
    return None


def lire(raw: str, lu=_cm) -> Piece:
    """Les dimensions d'une pièce, telles qu'elles sont dites. Ce qui n'est pas dit reste vide : rien n'est deviné, sauf une porte courante, et c'est écrit.
    `lu` : comment lire une longueur, au centimètre pour un devis, au millimètre pour un plan."""
    raw = chiffres(raw)
    t, p = plain(raw).replace("m²", "m2"), Piece()
    if m := NAMED.search(t):
        p.nom = raw[m.start(1):m.end(1)] if len(raw) == len(t) else m[1]
        p.nom = p.nom[0].upper() + p.nom[1:]
    left = t
    for m in OPEN.finditer(t):
        n = COUNT.get(m[1] or "", int(m[1]) if (m[1] or "").isdigit() else 1)
        kind = "porte" if m[2].startswith("porte") and "fenetre" not in m[2] else "fenetre"
        if m[3]:
            o = Ouverture(kind, _cm(m, 3), _cm(m, 8), n)
        elif kind == "porte" and re.search(rf"(?:avec|une|un|deux|trois|\d|et|,)\s*{re.escape(m[2])}", t[max(0, m.start() - 6):m.end()]) and not re.match(r"\s*(?:a (?:peindre|changer|poser)|blindee|coulissante|de (?:garage|placard|douche|service))", t[m.end():]) \
                and not re.search(r"\b(?:pose|fourniture|changer|remplace\w*|peindre|peinture)\b[^,.;]{0,18}$", t[:m.start()]):
            o = Ouverture(kind, *PORTE, n)
            p.suppositions.append(f"{'Porte comptée' if n == 1 else f'{n} portes comptées'} en {PORTE[0]} × {PORTE[1]} cm")
        else:
            if kind == "fenetre" and not re.search(r"\b(?:pose|fourniture|changer|remplace\w*|peindre)\b[^,.;]{0,18}$", t[:m.start()]):
                p.suppositions.append("Fenêtre non déduite : ses dimensions n'ont pas été données")
            continue
        p.ouvertures.append(o)
        left = left[:m.start()] + " " * (m.end() - m.start()) + left[m.end():]
    if m := TALL.search(left):
        p.hauteur = lu(m, 1 if m[1] else 6)
        left = left[:m.start()] + " " * (m.end() - m.start()) + left[m.end():]
    if (m := dimensions(left)) and not m[11] and not p.hauteur and re.search(r"\b(?:mur|cloison|facade|pignon|credence)s?\b(?: de| du fond| fait| :|,)*\s*$", left[:m.start()]):
        p.longueur, p.hauteur, p.seul = lu(m, 1), lu(m, 6), True
    elif m:
        p.longueur, p.largeur = lu(m, 1), lu(m, 6)
        if m[11]:
            p.hauteur = p.hauteur or lu(m, 11)
    elif m := AREA.search(left):
        p.surface = int(Decimal(m[1].replace(",", ".")) * 10_000)
    return p


# ----------------------------------------------------------------------------- quantités

BASES = {"sol": "surface au sol", "murs": "surface des murs", "plafond": "surface du plafond", "plinthes": "tour de la pièce, sans les portes", "libre": "quantité donnée"}
UNITS = {"m2": "m²", "ml": "ml", "u": "u", "h": "h", "forfait": "forfait", "jour": "jour"}


def m2(cm2: int) -> Decimal:
    return (Decimal(cm2) / 10_000).quantize(Decimal("0.01"), ROUND_HALF_UP)


def fr(v: Decimal | float | int, digits: int = 2) -> str:
    s = f"{Decimal(v):,.{digits}f}".replace(",", " ").replace(".", ",")
    return s


def metres(cm: int) -> str:
    return f"{fr(Decimal(cm) / 100)} m"


@dataclass
class Quantite:
    valeur: Decimal | None
    calcul: str = ""
    manque: str = ""      # ce qu'il faut demander, en français


def quantite(p: Piece, base: str) -> Quantite:
    L, w, h = p.longueur, p.largeur, p.hauteur
    if base in ("sol", "plafond"):
        if L and w:
            return Quantite(m2(L * w), f"{fr(Decimal(L) / 100)} × {fr(Decimal(w) / 100)} m")
        return Quantite(m2(p.surface), "surface donnée") if p.surface else Quantite(None, manque="la longueur et la largeur de la pièce")
    if base == "murs" and p.seul and L and h:
        holes = sum(o.cm2 for o in p.ouvertures)
        return Quantite(m2(max(0, L * h - holes)), f"mur de {fr(Decimal(L) / 100)} × {fr(Decimal(h) / 100)} m" + (f" − {fr(m2(holes))} m² d'ouvertures" if holes else ""))
    if base == "murs":
        if not (L and w):
            return Quantite(None, manque="la longueur et la largeur de la pièce")
        if not h:
            return Quantite(None, manque="la hauteur sous plafond")
        gross, holes = p.perimetre * h, sum(o.cm2 for o in p.ouvertures)
        minus = f" − {fr(m2(holes))} m² d'ouvertures" if holes else ""
        return Quantite(m2(max(0, gross - holes)), f"{fr(Decimal(p.perimetre) / 100)} m de tour × {fr(Decimal(h) / 100)} m{minus}")
    if base == "plinthes":
        if not (L and w):
            return Quantite(None, manque="la longueur et la largeur de la pièce")
        doors = sum(o.largeur * o.nombre for o in p.ouvertures if o.genre == "porte")
        return Quantite((Decimal(max(0, p.perimetre - doors)) / 100).quantize(Decimal("0.01")), f"{fr(Decimal(p.perimetre) / 100)} m de tour" + (f" − {fr(Decimal(doors) / 100)} m de porte" if doors else ""))
    return Quantite(None, manque="la quantité")


def absurde(p: Piece) -> str | None:
    """Une mesure impossible est signalée avant de chiffrer quoi que ce soit."""
    for name, v in (("longueur", p.longueur), ("largeur", p.largeur), ("hauteur", p.hauteur)):
        if v is not None and not 20 <= v <= MAX_CM:
            return f"La {name} comprise est de {metres(v)} : c'est bien ça ?"
    if p.longueur and p.largeur and p.hauteur and sum(o.cm2 for o in p.ouvertures) >= p.perimetre * p.hauteur:
        return "Les ouvertures font plus que la surface des murs : redonnez-moi leurs dimensions."
    return None
