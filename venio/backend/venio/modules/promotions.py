"""Promotions sur les prestations : l'entreprise choisit une remise, des prestations et des dates ; le prix remisé
s'affiche seul sur la page publique, dans le formulaire, l'agenda, les acomptes et les emails.

Une seule promotion s'applique par prestation : la plus avantageuse pour le client. Le prix promis est figé sur le
rendez-vous au moment où le créneau est bloqué : la fin de la promotion ne le change pas.
"""
from __future__ import annotations

import time
from datetime import date
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, model_validator

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, current_auth, require_role
from ..errors import api_error
from ..pricing import euros, price_label

router = APIRouter(prefix="/api/promotions", tags=["promotions"])
admin = require_role("admin")

MAX_PROMOTIONS = 50
_state: dict[str, float | bool] = {"ok": False, "checked": float("-inf")}


async def ready(conn) -> bool:
    """La migration 0036 est-elle passée ? Revérifié chaque minute tant que ce n'est pas le cas."""
    if not _state["ok"] and time.monotonic() - float(_state["checked"]) > 60:
        row = await fetch_one(conn, "SELECT to_regclass('promotion') IS NOT NULL AS ok")
        _state.update(ok=bool(row["ok"]), checked=time.monotonic())
    return bool(_state["ok"])


# ----------------------------------------------------------------------------- calcul du prix

def label(kind: str, value: int) -> str:
    if kind == "percent":
        return "Offert" if value == 100 else f"−{value}\u00a0%"
    return f"−{euros(value)}" if kind == "amount" else "Prix spécial"


def discounted(base: int | None, kind: str, value: int) -> int | None:
    """Prix remisé en centimes ; None si la promotion ne donne pas de prix (prestation sans tarif)."""
    if kind == "price":
        return value
    if base is None:
        return None
    return round(base * (100 - value) / 100) if kind == "percent" else max(0, base - value)


def apply(service: dict[str, Any], promos: list[dict[str, Any]]) -> dict[str, Any]:
    """Prestation avec la meilleure promotion en cours : price_cents devient le prix remisé, « promo » le détaille."""
    base = service.get("price_cents")
    best: tuple[tuple, dict[str, Any], int | None] | None = None
    for p in promos:
        if not p["all_services"] and service["id"] not in p["service_ids"]:
            continue
        price = discounted(base, p["kind"], p["value"])
        if base is not None and price is not None and price >= base:
            continue   # prix spécial au-dessus du tarif habituel : sans effet
        rank = (price is None, price if price is not None else -p["value"])
        if best is None or rank < best[0]:
            best = (rank, p, price)
    if best is None:
        return {**service, "promo": None}
    _, p, price = best
    return {**service, "price_cents": price if price is not None else base, "promo": {
        "id": str(p["id"]), "name": p["name"], "label": label(p["kind"], p["value"]),
        "ends_on": p["ends_on"].isoformat() if p["ends_on"] else None, "banner": p["banner"],
        "price_cents": price if price is not None else base, "old_price_cents": base, "old_price_label": price_label(service) if base is not None else None}}


ACTIVE_SQL = ("SELECT p.id, p.name, p.kind, p.value, p.all_services, p.service_ids, p.ends_on, p.banner"
              " FROM promotion p JOIN tenant t ON t.id = p.tenant_id WHERE p.is_active"
              " AND (p.starts_on IS NULL OR p.starts_on <= (now() AT TIME ZONE t.timezone)::date)"
              " AND (p.ends_on IS NULL OR p.ends_on >= (now() AT TIME ZONE t.timezone)::date)")


async def active(conn) -> list[dict[str, Any]]:
    """Promotions en cours aujourd'hui (heure de l'entreprise) pour l'entreprise de la transaction."""
    return await fetch_all(conn, ACTIVE_SQL) if await ready(conn) else []


async def freeze(conn, booking_id: UUID, service: dict[str, Any]) -> None:
    """Garde sur le rendez-vous le prix promis au client."""
    p = service.get("promo")
    if p and await ready(conn):
        await execute(conn, "UPDATE booking SET promo_name = :n, promo_label = :l, promo_price_cents = :c, promo_base_cents = :o WHERE id = :b",
                      n=p["name"], l=p["label"], c=service["price_cents"], o=p["old_price_cents"], b=booking_id)


async def keep_prices(conn, service_id: UUID, new_cents: int | None) -> None:
    """Le tarif d'une prestation change : les rendez-vous déjà pris, passés ou à venir, gardent celui du jour où ils ont été pris."""
    if not await ready(conn):
        return
    await execute(conn, "UPDATE booking SET promo_price_cents = s.price_cents FROM service s WHERE s.id = :s AND booking.service_id = s.id AND booking.promo_price_cents IS NULL"
                        " AND s.price_cents IS NOT NULL AND s.price_cents IS DISTINCT FROM CAST(:n AS integer)", s=service_id, n=new_cents)


async def of_booking(conn, booking_id: UUID) -> dict[str, Any] | None:
    """Promotion gardée sur un rendez-vous."""
    if not await ready(conn):
        return None
    b = await fetch_one(conn, "SELECT promo_name AS name, promo_label AS label, promo_price_cents AS price_cents,"
                              " promo_base_cents AS old_price_cents FROM booking WHERE id = :b", b=booking_id)
    return b if b and b["label"] else None


async def with_promised_price(conn, booking_id: UUID, service: dict[str, Any]) -> dict[str, Any]:
    """Prestation au prix promis quand le créneau a été bloqué (la promotion a pu finir ou commencer depuis)."""
    p = await of_booking(conn, booking_id)
    if p:
        return {**service, "price_cents": p["price_cents"], "promo": p}
    now = service.get("promo")
    kept = await fetch_one(conn, "SELECT promo_price_cents AS cents FROM booking WHERE id = :b", b=booking_id) if await ready(conn) else None
    if kept and kept["cents"] is not None:   # prix figé avec les suppléments choisis
        return {**service, "price_cents": kept["cents"], "promo": None}
    return {**service, "price_cents": now["old_price_cents"], "promo": None} if now else service


async def booking_columns(conn) -> str:
    """Colonnes à ajouter à une lecture de rendez-vous (alias « b »)."""
    if await ready(conn):
        return "b.promo_name, b.promo_label, b.promo_price_cents, b.promo_base_cents"
    return "NULL::text AS promo_name, NULL::text AS promo_label, NULL::integer AS promo_price_cents, NULL::integer AS promo_base_cents"


def fold(row: dict[str, Any]) -> dict[str, Any]:
    """Regroupe les colonnes ci-dessus : prix réellement dû et « promo »."""
    name, lab, price, base = (row.pop(k) for k in ("promo_name", "promo_label", "promo_price_cents", "promo_base_cents"))
    row["promo"] = {"name": name, "label": lab, "old_price_cents": base} if lab else None
    if price is not None:
        row["price_cents"] = price
    return row


async def revenue_sql(conn) -> str:
    """Prix dû pour un rendez-vous « b » de la prestation « s »."""
    return "coalesce(b.promo_price_cents, s.price_cents)" if await ready(conn) else "s.price_cents"


def mail_line(promo: dict[str, Any] | None, show_prices: bool = True, lang: str = "fr") -> str:
    """Ligne ajoutée aux emails : « Offre de Noël (−20 %) : 28 € au lieu de 35 €. »"""
    if not promo:
        return ""
    head = f"{promo['name']} ({promo['label']})"
    if lang == "pt":
        shown = "" if not show_prices or promo["price_cents"] is None else f", {euros(promo['price_cents'])}" + (
            f" em vez de {euros(promo['old_price_cents'])}" if promo["old_price_cents"] is not None else "")
        return f"\nPromoção aplicada: {head}{shown}."
    if not show_prices or promo["price_cents"] is None:
        return f"\nPromotion appliquée : {head}."
    old = f" au lieu de {euros(promo['old_price_cents'])}" if promo["old_price_cents"] is not None else ""
    return f"\nPromotion appliquée : {head}, {euros(promo['price_cents'])}{old}."


# ----------------------------------------------------------------------------- espace entreprise

class PromotionIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    kind: Literal["percent", "amount", "price"]
    value: int = Field(ge=0, le=100_000_000)
    all_services: bool = False
    service_ids: list[UUID] = Field(default_factory=list, max_length=200)
    starts_on: date | None = None
    ends_on: date | None = None
    banner: bool = True
    is_active: bool = True

    @model_validator(mode="after")
    def _check(self) -> "PromotionIn":
        self.name = self.name.strip()
        if not self.name:
            raise ValueError("donnez un nom à la promotion")
        if self.kind == "percent" and not 1 <= self.value <= 100:
            raise ValueError("la remise doit être comprise entre 1 et 100 %")
        if self.kind == "amount" and self.value < 1:
            raise ValueError("indiquez le montant de la remise")
        if self.starts_on and self.ends_on and self.ends_on < self.starts_on:
            raise ValueError("la date de fin doit suivre la date de début")
        if not self.all_services and not self.service_ids:
            raise ValueError("choisissez au moins une prestation")
        if self.kind == "price" and self.all_services:
            raise ValueError("un prix spécial se règle sur des prestations choisies")
        return self


def _status(p: dict[str, Any]) -> str:
    if not p["is_active"]:
        return "off"
    if p["ends_on"] and p["ends_on"] < p["today"]:
        return "ended"
    return "planned" if p["starts_on"] and p["starts_on"] > p["today"] else "running"


async def _need_ready(conn) -> None:
    if not await ready(conn):
        raise api_error(503, "migration_missing", "Les promotions seront disponibles dans quelques minutes (mise à jour en cours).")


async def _check_services(conn, body: PromotionIn) -> list[UUID]:
    if body.all_services:
        return []
    ids = list(dict.fromkeys(body.service_ids))
    found = await fetch_all(conn, "SELECT id FROM service WHERE id = ANY(:ids)", ids=ids)
    if len(found) != len(ids):
        raise api_error(422, "unknown_service", "Prestation inconnue.")
    return ids


@router.get("")
async def list_promotions(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await ready(conn):
            return {"ready": False, "promotions": []}
        rows = await fetch_all(
            conn, "SELECT p.*, (now() AT TIME ZONE t.timezone)::date AS today,"
                  " (SELECT count(*) FROM booking b WHERE b.promo_name = p.name AND b.status IN ('confirmed', 'completed')"
                  "   AND b.created_at >= p.created_at)::int AS bookings"
                  " FROM promotion p JOIN tenant t ON t.id = p.tenant_id ORDER BY p.created_at DESC")
    return {"ready": True, "promotions": [{
        "id": str(p["id"]), "name": p["name"], "kind": p["kind"], "value": p["value"], "all_services": p["all_services"],
        "service_ids": [str(s) for s in p["service_ids"]], "starts_on": p["starts_on"], "ends_on": p["ends_on"], "banner": p["banner"],
        "is_active": p["is_active"], "status": _status(p), "label": label(p["kind"], p["value"]), "bookings": p["bookings"]} for p in rows]}


@router.post("", status_code=201)
async def create_promotion(body: PromotionIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        n = await fetch_one(conn, "SELECT count(*) AS n FROM promotion")
        if n["n"] >= MAX_PROMOTIONS:
            raise api_error(409, "too_many", f"{MAX_PROMOTIONS} promotions maximum : supprimez les anciennes.")
        ids = await _check_services(conn, body)
        row = await fetch_one(
            conn, "INSERT INTO promotion (tenant_id, name, kind, value, all_services, service_ids, starts_on, ends_on, banner, is_active)"
                  " VALUES (:t, :n, :k, :v, :a, :s, :d1, :d2, :b, :on) RETURNING id",
            t=auth.tenant_id, n=body.name, k=body.kind, v=body.value, a=body.all_services, s=ids, d1=body.starts_on, d2=body.ends_on,
            b=body.banner, on=body.is_active)
    return {"id": str(row["id"])}


@router.put("/{promotion_id}")
async def update_promotion(promotion_id: UUID, body: PromotionIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        ids = await _check_services(conn, body)
        row = await fetch_one(
            conn, "UPDATE promotion SET name = :n, kind = :k, value = :v, all_services = :a, service_ids = :s, starts_on = :d1, ends_on = :d2,"
                  " banner = :b, is_active = :on, updated_at = now() WHERE id = :id RETURNING id",
            id=promotion_id, n=body.name, k=body.kind, v=body.value, a=body.all_services, s=ids, d1=body.starts_on, d2=body.ends_on,
            b=body.banner, on=body.is_active)
    if not row:
        raise api_error(404, "not_found", "Promotion introuvable.")
    return {"ok": True}


@router.delete("/{promotion_id}")
async def delete_promotion(promotion_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Les rendez-vous déjà pris gardent leur prix."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        if not await fetch_one(conn, "DELETE FROM promotion WHERE id = :i RETURNING id", i=promotion_id):
            raise api_error(404, "not_found", "Promotion introuvable.")
    return {"ok": True}
