"""Numéros de téléphone : normalisation E.164, numéros masqués, mobiles français et portugais."""
from __future__ import annotations

import re
from contextvars import ContextVar

# Valeurs envoyées par les fournisseurs et standards quand l'appelant masque son numéro.
MASKED_VALUES = {"", "anonymous", "anonyme", "restricted", "private", "unknown", "unavailable", "masque", "masqué",
                 "+266696687", "266696687", "+7378742833", "+2562533", "+8656696"}
_FR_MOBILE = re.compile(r"^\+33[67]\d{8}$")
_PT_MOBILE = re.compile(r"^\+3519\d{8}$")
_E164 = re.compile(r"^\+[1-9]\d{6,14}$")
_country: ContextVar[str] = ContextVar("phone_country", default="FR")


def use_country(country: str | None) -> None:
    """Pays des numéros écrits sans indicatif, pour la suite de la requête (ou de la tâche) en cours."""
    _country.set("PT" if country == "PT" else "FR")


def normalize(raw: str | None, default_country: str | None = None) -> str | None:
    """Renvoie le numéro au format E.164 (+33612345678), ou None s'il est masqué ou illisible.

    Un numéro écrit sans indicatif appartient au pays de l'entreprise : « 912 345 678 » est un mobile portugais pour une
    entreprise au Portugal. Une fois normalisé à la saisie, il se relit de la même façon partout, sans préciser le pays."""
    if raw is None:
        return None
    default_country = default_country or _country.get()
    value = raw.strip()
    if value.lower() in MASKED_VALUES:
        return None
    digits = re.sub(r"[^\d+]", "", value)
    if digits.startswith("00"):
        digits = "+" + digits[2:]
    if not digits.startswith("+"):
        if default_country == "FR" and re.fullmatch(r"0\d{9}", digits):
            digits = "+33" + digits[1:]
        elif default_country == "FR" and re.fullmatch(r"[1-9]\d{8}", digits):
            digits = "+33" + digits
        elif default_country == "PT" and re.fullmatch(r"[2-9]\d{8}", digits):   # pas de 0 devant au Portugal
            digits = "+351" + digits
        else:
            return None
    if digits.startswith("+330"):          # +33 0X XX… saisi par erreur
        digits = "+33" + digits[4:]
    if digits.lower() in MASKED_VALUES or not _E164.match(digits):
        return None
    return digits


def is_masked(raw: str | None) -> bool:
    """L'appelant cache son numéro (à distinguer d'un numéro court ou illisible)."""
    return raw is None or raw.strip().lower() in MASKED_VALUES


def is_fr_mobile(e164: str | None) -> bool:
    return bool(e164 and _FR_MOBILE.match(e164))


def is_pt_mobile(e164: str | None) -> bool:
    return bool(e164 and _PT_MOBILE.match(e164))


def is_mobile(e164: str | None, country: str = "FR") -> bool:
    """Mobile du pays de l'entreprise : celui que son téléphone peut joindre par SMS sans surcoût à l'étranger."""
    return is_pt_mobile(e164) if country == "PT" else is_fr_mobile(e164)


def country_prefix(e164: str) -> str:
    return "+33" if e164.startswith("+33") else e164[:3]


def mask(e164: str | None) -> str:
    """Affichage partiel dans les listes : 06 •• •• 12 34."""
    if not e164:
        return "Numéro masqué"
    if e164.startswith("+33") and len(e164) == 12:
        n = "0" + e164[3:]
        return f"{n[:2]} •• •• {n[6:8]} {n[8:]}"
    if e164.startswith("+351") and len(e164) == 13:
        return f"{e164[4:7]} ••• {e164[10:]}"
    return e164[:4] + " •• •• " + e164[-4:]


def display(e164: str | None) -> str:
    """Affichage complet : 06 12 34 56 78 (France), 912 345 678 (Portugal) ou E.164."""
    if not e164:
        return "Numéro masqué"
    if e164.startswith("+33") and len(e164) == 12:
        n = "0" + e164[3:]
        return " ".join(n[i:i + 2] for i in range(0, 10, 2))
    if e164.startswith("+351") and len(e164) == 13:
        return f"{e164[4:7]} {e164[7:10]} {e164[10:]}"
    return e164


# Plages de numéros que l'ARCEP réserve aux appels de démarchage (en vigueur depuis 2023 ; liste à revérifier
# sur arcep.fr). Un appel venant de ces numéros n'est jamais un prospect qui attend un rappel.
TELEMARKETING_PREFIXES = {"162", "163", "270", "271", "377", "378", "424", "425", "568", "569", "948", "949"}


def is_telemarketing(e164: str | None) -> bool:
    return bool(e164 and e164.startswith("+33") and e164[3:6] in TELEMARKETING_PREFIXES)
