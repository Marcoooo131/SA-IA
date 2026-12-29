"""SMS : calcul des segments facturés et modèles de récupération des appels manqués.

Un SMS contient 160 caractères de l'alphabet GSM 03.38 (153 par segment s'il y en a plusieurs).
Un seul caractère hors de cet alphabet (ô, ê, ç, guillemets « », apostrophe courbe…) fait passer
tout le message en UCS-2 : 70 caractères (67 par segment). Voir 05-extension-acquisition.md §A.7.
"""
from __future__ import annotations

import re
from datetime import datetime

from ..langues import PT_MONTHS

GSM7_BASIC = set(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?"
    "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
)
GSM7_EXTENDED = set("^{}\\[~]|€\f")   # comptent pour 2 caractères
MAX_SEGMENTS = 3                       # au-delà, le modèle est refusé (coût)

TEMPLATES: dict[str, dict[str, str]] = {
    "professionnel": {"label": "Professionnel", "text": "{entreprise} : nous n'avons pas pu prendre votre appel. Pour réserver un créneau ou demander un rappel : {lien}{stop}"},
    "chaleureux": {"label": "Chaleureux", "text": "Bonjour, ici {entreprise} ! Désolés d'avoir manqué votre appel. Dites-nous tout et choisissez votre créneau : {lien}{stop}"},
    "commercial": {"label": "Commercial", "text": "{entreprise} : votre projet nous intéresse ! Décrivez-le en 2 min et réservez un RDV gratuit : {lien}{stop}"},
    "court": {"label": "Très court", "text": "{entreprise} : appel manqué, réservez ici {lien}{stop}"},
}
TEMPLATES_PT: dict[str, dict[str, str]] = {
    "professionnel": {"label": "Profissional", "text": "{entreprise}: não conseguimos atender a sua chamada. Para marcar ou pedir que lhe liguemos: {lien}{stop}"},
    "chaleureux": {"label": "Caloroso", "text": "Olá, aqui {entreprise}! Desculpe não termos atendido. Diga-nos do que precisa e escolha o seu horário: {lien}{stop}"},
    "commercial": {"label": "Comercial", "text": "{entreprise}: o seu projeto interessa-nos! Descreva-o em 2 min e faça já a sua marcação gratuita: {lien}{stop}"},
    "court": {"label": "Muito curto", "text": "{entreprise}: chamada perdida, marque aqui {lien}{stop}"},
}
DEFAULT_TONE = "professionnel"


def templates(lang: str = "fr") -> dict[str, dict[str, str]]:
    return TEMPLATES_PT if lang == "pt" else TEMPLATES


# Message proposé par défaut dans l'application Android (réponse envoyée avec le forfait du professionnel).
PHONE_DEFAULT_TEXT = ("Bonjour, nous avons bien vu votre appel. Nous sommes actuellement indisponibles, mais nous vous recontacterons "
                      "dès que possible. Vous pouvez également nous laisser un message. À bientôt !")
PHONE_DEFAULT_TEXT_PT = ("Olá, vimos a sua chamada. De momento não podemos atender, mas entramos em contacto assim que possível. "
                         "Também pode deixar-nos uma mensagem. Até breve!")
VARIABLES: dict[str, str] = {
    "prenom": "Prénom du client", "nom": "Nom du client", "nom_entreprise": "Nom de votre entreprise", "entreprise": "Nom de votre entreprise",
    "date": "Date de l'appel", "heure": "Heure de l'appel", "lien": "Lien de réservation", "stop": "Mention d'opposition",
}
_BRACES = re.compile(r"\{([^{}]*)\}")
_MONTHS = ("janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre")


def encoding(text: str) -> str:
    return "GSM-7" if all(c in GSM7_BASIC or c in GSM7_EXTENDED for c in text) else "UCS-2"


SIMPLE = str.maketrans({"ç": "c", "ê": "e", "ë": "e", "â": "a", "î": "i", "ï": "i", "ô": "o", "û": "u", "Ê": "E", "È": "E", "À": "A", "Â": "A", "Î": "I", "Ô": "O", "Û": "U", "Ù": "U",
                        "œ": "oe", "Œ": "OE", "’": "'", "‘": "'", "“": '"', "”": '"', "«": '"', "»": '"', "–": "-", "—": "-", "…": "...", "\u00a0": " ", "\u202f": " "})


# En portugais, ã, õ, á, í, ó et ú sont dans presque tous les mots : ils doubleraient le prix de chaque SMS payé à l'unité.
SIMPLE_PT = str.maketrans("ãõáíóúÃÕÁÍÓÚ", "aoaiouAOAIOU")


def economical(text: str, lang: str = "fr") -> str:
    """Remplace les quelques caractères qui doublent le prix d'un SMS par leur équivalent simple. Emoji et autres alphabets restent tels quels."""
    if lang == "pt":
        text = text.translate(SIMPLE_PT)
    return text.replace("« ", '"').replace(" »", '"').replace("«\u00a0", '"').replace("\u00a0»", '"').translate(SIMPLE)


def segments(text: str) -> dict:
    """Longueur, encodage, nombre de segments facturés et caractères coûteux."""
    enc = encoding(text)
    if enc == "GSM-7":
        length = sum(2 if c in GSM7_EXTENDED else 1 for c in text)
        count = 1 if length <= 160 else -(-length // 153)
        costly: list[str] = []
    else:
        length = len(text.encode("utf-16-le")) // 2
        count = 1 if length <= 70 else -(-length // 67)
        costly = sorted({c for c in text if c not in GSM7_BASIC and c not in GSM7_EXTENDED})
    return {"length": length, "encoding": enc, "segments": count, "costly_chars": costly}


def unknown_variables(template: str) -> list[str]:
    """Mots entre accolades que Veanio ne sait pas remplacer (« {prénom} », « {tel} »…), dans l'ordre du texte."""
    return [m for m in _BRACES.findall(template) if m.strip() not in VARIABLES]


def call_moment(at: datetime, lang: str = "fr") -> dict[str, str]:
    """Date et heure de l'appel, telles qu'on les écrit dans un message : « 25 décembre », « 14h05 »."""
    if lang == "pt":
        return {"date": f"{at.day} de {PT_MONTHS[at.month - 1]}", "heure": f"{at:%H:%M}"}
    return {"date": f"{at.day if at.day > 1 else '1er'} {_MONTHS[at.month - 1]}", "heure": f"{at.hour}h{at.minute:02d}"}


def render(template: str, company: str, link: str, stop_mention: str | None, values: dict[str, str | None] | None = None) -> str:
    """Remplace les variables. Une information inconnue disparaît proprement : « Bonjour {prenom}, » devient « Bonjour, »."""
    known = {**(values or {}), "entreprise": company.strip(), "nom_entreprise": company.strip(), "lien": link,
             "stop": f" {stop_mention.strip()}" if stop_mention and stop_mention.strip() else ""}
    known = {k: v if k == "stop" else (v or "").strip() for k, v in known.items()}
    blank = False

    def put(m: re.Match[str]) -> str:
        nonlocal blank
        name = m.group(1).strip()
        value = known.get(name) or ""     # variable inconnue : jamais de balise dans un message reçu par un client
        blank = blank or (name != "stop" and not value)
        return value

    text = _BRACES.sub(put, template)
    if not blank:
        return text.strip()
    text = re.sub(r"\(\s*\)|\[\s*\]|«\s*»|\"\s*\"", "", text)          # parenthèses ou guillemets devenus vides
    text = re.sub(r"[ \t]{2,}", " ", text)
    text = re.sub(r"[ \t]+([,.])", r"\1", text)                     # « Bonjour , » : la virgule se recolle (l'espace avant ! et ? reste)
    text = re.sub(r",(\s*,)+", ",", text)
    lines = []
    for line in text.split("\n"):
        bare = line.lstrip(" \t,;:.-")
        lines.append((bare[:1].upper() + bare[1:] if bare != line.lstrip() else bare).rstrip())
    return "\n".join(lines).strip()
