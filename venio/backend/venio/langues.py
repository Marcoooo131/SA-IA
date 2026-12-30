"""Langue et pays d'une entreprise : français (France) par défaut, portugais (Portugal).

Les deux réglages sont dans tenant.settings (« language » et « country »), sans migration. Ils sont choisis à
l'inscription et restent distincts : une entreprise installée au Portugal pourra préférer un espace en français.
Ce module ne contient que ce qui est partagé ; chaque message garde ses deux textes côte à côte, là où il est écrit.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from zoneinfo import ZoneInfo

from .config import get_settings
from .flows.templates_pt import TEXTS_PT

Lang = Literal["fr", "pt"]
Country = Literal["FR", "PT"]
TIMEZONES: dict[str, str] = {"FR": "Europe/Paris", "PT": "Europe/Lisbon"}

FR_DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
FR_MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
PT_DAYS = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"]
PT_MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]


def _settings(source: dict[str, Any] | None) -> dict[str, Any]:
    """Accepte la ligne « tenant » entière ou directement ses réglages."""
    source = source or {}
    return (source.get("settings") or {}) if "settings" in source else source


def lang_of(source: dict[str, Any] | None) -> Lang:
    return "pt" if _settings(source).get("language") == "pt" else "fr"


def country_of(source: dict[str, Any] | None) -> Country:
    return "PT" if _settings(source).get("country") == "PT" else "FR"


def day_time(dt: datetime, tz_name: str, lang: Lang = "fr") -> str:
    """« mardi 12 janvier 2027 à 14:00 », « terça-feira, 12 de janeiro de 2027 às 14:00 »."""
    local = dt.astimezone(ZoneInfo(tz_name))
    if lang == "pt":
        at = "à" if local.hour == 1 else "às"   # « à 01:00 », « às 14:00 »
        return f"{PT_DAYS[local.weekday()]}, {local.day} de {PT_MONTHS[local.month - 1]} de {local.year} {at} {local:%H:%M}"
    return f"{FR_DAYS[local.weekday()]} {local.day} {FR_MONTHS[local.month - 1]} {local.year} à {local:%H:%M}"


def day_month(dt: datetime, lang: Lang = "fr") -> str:
    """« 1er mars », « 1 de março »."""
    if lang == "pt":
        return f"{dt.day} de {PT_MONTHS[dt.month - 1]}"
    return f"{'1er' if dt.day == 1 else dt.day} {FR_MONTHS[dt.month - 1]}"


def site_url(path: str, lang: Lang = "fr") -> str:
    """Adresse d'une page du site. Les pages destinées aux clients existent dans les deux langues (« /pt/r/… »)."""
    return f"{get_settings().public_base_url.rstrip('/')}{'/pt' if lang == 'pt' else ''}{path}"


SHOWN = {"title", "help", "label", "name", "description", "placeholder", "intro", "unit"}


def localized_template(template: dict[str, Any], lang: Lang) -> dict[str, Any]:
    """Modèle métier dans la langue demandée. Un texte sans traduction est une erreur : le test le signale avant la mise en ligne."""
    if lang == "fr":
        return template

    def walk(x: Any) -> Any:
        if isinstance(x, dict):
            return {k: TEXTS_PT[v] if k in SHOWN and isinstance(v, str) else walk(v) for k, v in x.items()}
        return [walk(v) for v in x] if isinstance(x, list) else x

    return walk(template)
