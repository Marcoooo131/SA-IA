"""Annuaire public : trouver un professionnel par métier et par ville, puis réserver sur sa page.

Seules les entreprises qui l'ont choisi y figurent (paramètre « Apparaître dans l'annuaire »), actives, hors
démonstration, et dont la page accepte des réservations (abonnement à jour ou essai en cours).
"""
from __future__ import annotations

import base64
import io
import re

import segno
from fastapi import APIRouter, Depends, Query, Response

from ..billing import service as billing_service
from ..config import get_settings
from ..db import fetch_all, tx
from ..errors import api_error
from ..flows.templates import TEMPLATES
from ..images import DATA_URL_RE
from ..pricing import euros
from ..ratelimit import limit
from .public import _tenant_or_404

router = APIRouter(prefix="/api/directory", tags=["annuaire"])
public_router = APIRouter(prefix="/api/public", tags=["public"])

TRADES = {k: v["label"] for k, v in TEMPLATES.items() if k != "generique"}
PAGE = 24


def _item(r: dict) -> dict:
    return {
        "slug": r["slug"], "name": r["name"], "vertical": r["vertical"], "trade": TRADES.get(r["vertical"], "Autre activité"),
        "city": r["city"], "postal_code": r["postal_code"], "tagline": r["tagline"] or "",
        "has_logo": r["has_logo"], "has_cover": r["has_cover"], "services": r["services"],
        "price_from": f"dès {euros(r['min_price_cents'])}" if r["min_price_cents"] is not None else None,
    }


@router.get("/trades")
async def trades() -> list[dict]:
    return [{"key": k, "label": v} for k, v in TRADES.items()]


@router.get("/search", dependencies=[Depends(limit("directory", 120, 60))])
async def search(metier: str | None = Query(default=None, max_length=40), ville: str | None = Query(default=None, max_length=80),
                 page: int = Query(default=1, ge=1, le=50)) -> dict:
    vertical = metier if metier in TEMPLATES else None
    if metier and not vertical:
        raise api_error(422, "unknown_trade", "Métier inconnu.")
    place = (ville or "").strip() or None
    # Une page de plus que demandé pour savoir s'il y a une suite après le filtre d'abonnement.
    async with tx() as conn:
        rows = await fetch_all(conn, "SELECT * FROM directory_search(:v, :p, :l, :o)",
                               v=vertical, p=place, l=PAGE + 1, o=(page - 1) * PAGE)
    items = []
    for r in rows[:PAGE]:
        async with tx(tenant_id=r["id"]) as conn:
            if await billing_service.public_blocked(conn):
                continue
        items.append(_item(r))
    return {"items": items, "page": page, "has_more": len(rows) > PAGE,
            "trade": TRADES.get(vertical) if vertical else None, "place": place}


@router.get("/places", dependencies=[Depends(limit("directory", 120, 60))])
async def places(metier: str | None = Query(default=None, max_length=40)) -> list[dict]:
    vertical = metier if metier in TEMPLATES else None
    async with tx() as conn:
        rows = await fetch_all(conn, "SELECT * FROM directory_places(:v)", v=vertical)
    return [{"vertical": r["vertical"], "trade": TRADES.get(r["vertical"], "Autre activité"), "city": r["city"], "count": r["n"]}
            for r in rows]


async def _image(slug: str, key: str) -> Response:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    value = (tenant["branding"] or {}).get(key) or ""
    m = DATA_URL_RE.match(value)
    if not m:
        raise api_error(404, "not_found", "Image introuvable.")
    return Response(base64.b64decode(m.group(2)), media_type=f"image/{m.group(1)}",
                    headers={"Cache-Control": "public, max-age=3600"})


@public_router.get("/{slug}/logo", dependencies=[Depends(limit("public_page", 240, 60))])
async def logo(slug: str) -> Response:
    return await _image(slug, "logo_url")


@public_router.get("/{slug}/cover", dependencies=[Depends(limit("public_page", 240, 60))])
async def cover(slug: str) -> Response:
    return await _image(slug, "cover_url")


SLUG_RE = re.compile(r"^[a-z0-9-]{3,60}$")


@public_router.get("/{slug}/qr.svg", dependencies=[Depends(limit("public_page", 120, 60))])
async def qr(slug: str, download: bool = False) -> Response:
    """QR code de la page de réservation (à imprimer : vitrine, cartes de visite, devis, camionnette)."""
    if not SLUG_RE.match(slug):
        raise api_error(404, "not_found", "Cette page n'existe pas.")
    async with tx(public_slug=slug) as conn:
        await _tenant_or_404(conn, slug)
    url = f"{get_settings().public_base_url}/r/{slug}"
    buf = io.BytesIO()
    segno.make(url, error="m").save(buf, kind="svg", scale=8, border=2, dark="#14213D", xmldecl=False)
    svg = buf.getvalue()
    headers = {"Cache-Control": "public, max-age=3600"}
    if download:
        headers["Content-Disposition"] = f'attachment; filename="qr-{slug}.svg"'
    return Response(svg, media_type="image/svg+xml", headers=headers)
