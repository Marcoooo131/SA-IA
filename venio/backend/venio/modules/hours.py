"""Horaires exceptionnels : pour un jour donné, des plages remplacent les horaires habituels, même un jour férié.

Une plage propre à une personne passe avant celle de toute l'équipe. Fermer un jour reste une absence (« Bloquer une période »).
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, model_validator

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from . import lots

router = APIRouter(prefix="/api/settings/special-days", tags=["paramètres"])
member, admin = require_role("member"), require_role("admin")
Windows = dict[date, list[tuple[time, time]]]


async def special(conn, ids: list[UUID], start: date, end: date) -> dict[UUID, Windows]:
    """Pour chaque personne, les jours dont les horaires sont remplacés."""
    if not ids or not await lots.ready40(conn):
        return {}
    rows = await fetch_all(conn, "SELECT resource_id, day, start_time, end_time FROM special_hours WHERE day BETWEEN :a AND :b"
                                 " AND (resource_id IS NULL OR resource_id = ANY(:ids)) ORDER BY day, start_time", a=start, b=end, ids=ids)
    out: dict[UUID, Windows] = {}
    own = {(r["resource_id"], r["day"]) for r in rows if r["resource_id"]}
    for r in rows:
        for rid in ([r["resource_id"]] if r["resource_id"] else [i for i in ids if (i, r["day"]) not in own]):
            out.setdefault(rid, {}).setdefault(r["day"], []).append((r["start_time"], r["end_time"]))
    return out


class RangeIn(BaseModel):
    start: time
    end: time


class SpecialIn(BaseModel):
    resource_id: UUID | None = None
    day: date
    ranges: list[RangeIn] = Field(min_length=1, max_length=4)
    note: str | None = Field(default=None, max_length=120)

    @model_validator(mode="after")
    def _ordered(self) -> "SpecialIn":
        self.ranges.sort(key=lambda r: r.start)
        if any(r.end <= r.start for r in self.ranges):
            raise ValueError("l'heure de fin doit suivre l'heure de début")
        if any(b.start < a.end for a, b in zip(self.ranges, self.ranges[1:])):
            raise ValueError("plages horaires qui se chevauchent")
        return self


async def _today(conn, auth: Auth) -> date:
    t = await fetch_one(conn, "SELECT timezone FROM tenant WHERE id = :t", t=auth.tenant_id)
    return datetime.now(ZoneInfo(t["timezone"])).date()


@router.get("")
async def read(auth: Auth = Depends(member)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need40(conn)
        rows = await fetch_all(conn, "SELECT s.resource_id, r.name AS person, s.day, s.start_time, s.end_time, s.note FROM special_hours s LEFT JOIN resource r ON r.id = s.resource_id"
                                     " WHERE s.day >= :d ORDER BY s.day, r.name NULLS FIRST, s.start_time", d=await _today(conn, auth))
    out: dict[tuple, dict] = {}
    for r in rows:
        g = out.setdefault((r["day"], r["resource_id"]), {"day": r["day"].isoformat(), "resource_id": str(r["resource_id"]) if r["resource_id"] else None, "person": r["person"], "note": r["note"], "ranges": []})
        g["ranges"].append({"start": f"{r['start_time']:%H:%M}", "end": f"{r['end_time']:%H:%M}"})
    return list(out.values())


@router.post("", status_code=201)
async def save(body: SpecialIn, auth: Auth = Depends(admin)) -> dict:
    """Enregistre ou remplace les horaires d'un jour."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need40(conn)
        today = await _today(conn, auth)
        if not today <= body.day <= today + timedelta(days=366):
            raise api_error(422, "invalid_day", "Choisissez un jour entre aujourd'hui et dans un an.")
        if body.resource_id and not await fetch_one(conn, "SELECT 1 FROM resource WHERE id = :r", r=body.resource_id):
            raise api_error(404, "not_found", "Personne introuvable.")
        await _clear(conn, body.day, body.resource_id)
        for r in body.ranges:
            await execute(conn, "INSERT INTO special_hours (tenant_id, resource_id, day, start_time, end_time, note) VALUES (:t, :r, :d, :a, :b, :n)",
                          t=auth.tenant_id, r=body.resource_id, d=body.day, a=r.start, b=r.end, n=(body.note or "").strip() or None)
    return {"ok": True}


async def _clear(conn, day: date, resource_id: UUID | None) -> None:
    await execute(conn, "DELETE FROM special_hours WHERE day = :d AND resource_id IS NOT DISTINCT FROM CAST(:r AS uuid)", d=day, r=resource_id)


@router.delete("/{day}")
async def remove(day: date, resource_id: UUID | None = None, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need40(conn)
        await _clear(conn, day, resource_id)
    return {"ok": True}
