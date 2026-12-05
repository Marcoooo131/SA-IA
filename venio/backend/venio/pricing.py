"""Affichage des prix et durées des prestations (même règle que web/src/lib/format.ts)."""
from __future__ import annotations

from typing import Any


def euros(cents: int) -> str:
    whole, rest = divmod(int(cents), 100)
    text = f"{whole:,}".replace(",", " ")
    return f"{text},{rest:02d} €" if rest else f"{text} €"


def price_label(service: dict[str, Any]) -> str | None:
    cents = service.get("price_cents")
    if cents is not None:
        return ("dès " if service.get("price_from") else "") + euros(cents)
    return service.get("price_display") or None


def duration_label(minutes: int) -> str:
    h, m = divmod(int(minutes), 60)
    if not h:
        return f"{m} min"
    return f"{h} h" if not m else f"{h} h {m:02d}"


def service_line(service: dict[str, Any], with_price: bool = True) -> str:
    """Ex. « 45 min · dès 35 € » : affiché sous chaque prestation proposée au client."""
    parts = [duration_label(service["duration_min"])]
    price = price_label(service) if with_price else None
    if price:
        parts.append(price)
    return " · ".join(parts)
