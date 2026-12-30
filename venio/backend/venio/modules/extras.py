"""Suppléments d'une prestation : « Nail art, +15 €, +30 min ». Le prix et la durée sont justes dès la réservation.

Choisi, un supplément est recopié sur le rendez-vous et compté dans son prix : l'agenda, la fiche client, les chiffres et le classeur
n'ont rien à savoir de plus. Le prix d'un rendez-vous peut aussi être fixé à la main (devis, remise, geste)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from . import lots

router = APIRouter(prefix="/api", tags=["suppléments"])
admin, member = require_role("admin"), require_role("member")
MAX_EXTRAS = 12   # par prestation


def _out(r: dict[str, Any]) -> dict[str, Any]:
    return {"id": str(r["id"]), "name": r["name"], "price_cents": r["price_cents"], "minutes": r["minutes"]}


async def by_service(conn, ids: list[UUID] | None = None) -> dict[str, list[dict[str, Any]]]:
    """Suppléments proposés, par prestation."""
    out: dict[str, list[dict[str, Any]]] = {}
    if await lots.ready55(conn):
        for r in await fetch_all(conn, "SELECT id, service_id, name, price_cents, minutes FROM service_extra WHERE CAST(:s AS uuid[]) IS NULL OR service_id = ANY(:s) ORDER BY position, created_at", s=ids):
            out.setdefault(str(r["service_id"]), []).append(_out(r))
    return out


async def of_bookings(conn, ids: list[UUID]) -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = {}
    if ids and await lots.ready55(conn):
        for r in await fetch_all(conn, "SELECT coalesce(extra_id, id) AS id, booking_id, name, price_cents, minutes FROM booking_extra WHERE booking_id = ANY(:b) ORDER BY created_at, name", b=ids):
            out.setdefault(str(r["booking_id"]), []).append(_out(r))
    return out


async def pick(conn, service: dict[str, Any], ids: list[UUID]) -> dict[str, Any]:
    """La prestation avec les suppléments choisis : plus longue, et plus chère si elle a un prix."""
    if not ids:
        return service
    await lots.need55(conn)
    rows = await fetch_all(conn, "SELECT id, name, price_cents, minutes FROM service_extra WHERE service_id = :s AND id = ANY(:i) ORDER BY position, created_at", s=service["id"], i=list(set(ids)))
    if len(rows) != len(set(ids)):
        raise api_error(409, "extra_gone", "Un supplément choisi n'est plus proposé. Rechargez la page.")
    more, promo = sum(r["price_cents"] for r in rows), service.get("promo")
    raised = lambda v: None if v is None else v + more   # noqa: E731
    return {**service, "duration_min": service["duration_min"] + sum(r["minutes"] for r in rows), "price_cents": raised(service.get("price_cents")), "chosen": rows,
            "promo": {**promo, "price_cents": raised(promo.get("price_cents")), "old_price_cents": raised(promo.get("old_price_cents"))} if promo else promo}


async def attach(conn, tenant_id: UUID | str, booking_id: UUID, service: dict[str, Any], promo: bool = True) -> None:
    """Recopie les suppléments sur le rendez-vous et fige son prix."""
    rows = service.get("chosen") or []
    for r in rows:
        await execute(conn, "INSERT INTO booking_extra (tenant_id, booking_id, extra_id, name, price_cents, minutes) VALUES (:t, :b, :e, :n, :c, :m) ON CONFLICT DO NOTHING",
                      t=tenant_id, b=booking_id, e=r["id"], n=r["name"], c=r["price_cents"], m=r["minutes"])
    price = service["promo"]["old_price_cents"] if service.get("promo") and not promo else service.get("price_cents")
    if rows and price is not None:
        await execute(conn, "UPDATE booking SET promo_price_cents = :p WHERE id = :b", p=price, b=booking_id)


# ----------------------------------------------------------------------------- réglage, par prestation

class ExtraIn(BaseModel):
    id: UUID | None = None
    name: str = Field(min_length=1, max_length=60)
    price_cents: int = Field(default=0, ge=0, le=5_000_000)
    minutes: int = Field(default=0, ge=0, le=240)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        if not (v := " ".join(v.split())):
            raise ValueError("donnez un nom au supplément")
        return v


@router.put("/services/{service_id}/extras")
async def save(service_id: UUID, body: list[ExtraIn], auth: Auth = Depends(admin)) -> list[dict]:
    """La liste entière : ce qui n'y est plus est retiré. Les rendez-vous déjà pris gardent leur prix."""
    if len(body) > MAX_EXTRAS:
        raise api_error(422, "too_many", f"{MAX_EXTRAS} suppléments au plus pour une prestation.")
    if len({b.name.lower() for b in body}) < len(body):
        raise api_error(422, "same_name", "Deux suppléments portent le même nom.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need55(conn)
        if not await fetch_one(conn, "SELECT 1 FROM service WHERE id = :s", s=service_id):
            raise api_error(404, "not_found", "Prestation introuvable.")
        await execute(conn, "DELETE FROM service_extra WHERE service_id = :s AND NOT (id = ANY(:k))", s=service_id, k=[b.id for b in body if b.id])
        for n, b in enumerate(body):
            known = b.id and await fetch_one(conn, "UPDATE service_extra SET name = :n, price_cents = :c, minutes = :m, position = :p WHERE id = :i AND service_id = :s RETURNING id",
                                             n=b.name, c=b.price_cents, m=b.minutes, p=n, i=b.id, s=service_id)
            if not known:
                await execute(conn, "INSERT INTO service_extra (tenant_id, service_id, name, price_cents, minutes, position) VALUES (:t, :s, :n, :c, :m, :p)",
                              t=auth.tenant_id, s=service_id, n=b.name, c=b.price_cents, m=b.minutes, p=n)
        return (await by_service(conn, [service_id])).get(str(service_id), [])


# ----------------------------------------------------------------------------- sur un rendez-vous déjà pris

class ChosenIn(BaseModel):
    extras: list[UUID] = Field(max_length=MAX_EXTRAS)
    force: bool = False


@router.put("/agenda/bookings/{booking_id}/extras")
async def change(booking_id: UUID, body: ChosenIn, auth: Auth = Depends(member)) -> dict:
    """Suppléments d'un rendez-vous : le prix suit, et la durée aussi tant qu'il n'est pas passé. Aucun message ne part."""
    from . import agenda, promotions
    from .booking_core import log_booking_event, service_by_id
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need55(conn)
        tenant = await agenda._tenant(conn, auth)
        b = await fetch_one(conn, "SELECT b.id, b.service_id, b.resource_id, b.starts_at, b.ends_at, b.status, b.promo_label, b.promo_base_cents, coalesce(b.promo_price_cents, s.price_cents) AS cents"
                                  " FROM booking b JOIN service s ON s.id = b.service_id WHERE b.id = :b AND b.status IN ('confirmed', 'completed') FOR UPDATE OF b", b=booking_id)
        if not b:
            raise api_error(404, "not_found", "Ce rendez-vous ne peut plus être changé.")
        now = await fetch_all(conn, "SELECT id, extra_id, price_cents, minutes FROM booking_extra WHERE booking_id = :b", b=booking_id)
        want, have = set(body.extras), {r["extra_id"] or r["id"] for r in now}
        gone = [r for r in now if (r["extra_id"] or r["id"]) not in want]
        new = (await pick(conn, {"id": b["service_id"], "duration_min": 0, "price_cents": 0}, list(want - have))).get("chosen", []) if want - have else []
        minutes = sum(r["minutes"] for r in new) - sum(r["minutes"] for r in gone)
        cents = sum(r["price_cents"] for r in new) - sum(r["price_cents"] for r in gone)
        if minutes and b["status"] == "confirmed" and b["ends_at"] > datetime.now(timezone.utc):
            end = max(b["ends_at"] + timedelta(minutes=minutes), b["starts_at"] + timedelta(minutes=5))

            async def write(x: datetime, y: datetime) -> dict:
                return await fetch_one(conn, "UPDATE booking SET ends_at = :en, time_range = tstzrange(:a, :b) WHERE id = :id RETURNING id", en=end, a=x, b=y, id=booking_id)
            try:
                await agenda._place(conn, tenant, await service_by_id(conn, b["service_id"]), b["resource_id"], b["starts_at"], end, body.force or minutes < 0, write, ignore=booking_id)
            except agenda.Refused as why:
                raise why.http() from None
        await execute(conn, "DELETE FROM booking_extra WHERE booking_id = :b AND id = ANY(:i)", b=booking_id, i=[r["id"] for r in gone])
        await attach(conn, auth.tenant_id, booking_id, {"chosen": new})
        if cents and b["cents"] is not None and await promotions.ready(conn):
            await execute(conn, "UPDATE booking SET promo_price_cents = greatest(0, :p), promo_base_cents = CASE WHEN promo_base_cents IS NULL THEN NULL ELSE greatest(0, promo_base_cents + :d) END WHERE id = :b",
                          p=b["cents"] + cents, d=cents, b=booking_id)
        if new or gone:
            await log_booking_event(conn, auth.tenant_id, booking_id, f"user:{auth.user_id}", "extras")
    return {"ok": True}


class PriceIn(BaseModel):
    cents: int = Field(ge=0, le=100_000_000)


@router.put("/agenda/bookings/{booking_id}/price")
async def price(booking_id: UUID, body: PriceIn, auth: Auth = Depends(member)) -> dict:
    """Le prix de ce rendez-vous-là : un devis, une remise, un geste. Le tarif de la prestation ne change pas."""
    from . import promotions
    from .booking_core import log_booking_event
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await promotions.ready(conn):
            raise lots._late()
        b = await fetch_one(conn, "UPDATE booking SET promo_price_cents = :p, promo_name = NULL, promo_label = NULL, promo_base_cents = NULL WHERE id = :b AND status IN ('confirmed', 'completed') RETURNING id", p=body.cents, b=booking_id)
        if not b:
            raise api_error(404, "not_found", "Ce rendez-vous ne peut plus être changé.")
        await log_booking_event(conn, auth.tenant_id, booking_id, f"user:{auth.user_id}", "price")
    return {"ok": True}
