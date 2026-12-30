"""Un rendez-vous à plusieurs : un déménagement avec Hugo et Karim, un ménage à deux.

Une personne tient le rendez-vous, les autres ont leur agenda pris au même moment par un blocage lié (`time_off.booking_id`). Déplacé ou
annulé, le rendez-vous emmène tout le monde : la base s'en charge (migration 0055), quel que soit l'écran ou la personne qui le change."""
from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from . import lots

router = APIRouter(prefix="/api/agenda", tags=["agenda"])
member = require_role("member")
MOST = 8


async def of_bookings(conn, ids: list[UUID]) -> dict[str, list[dict[str, str]]]:
    if not ids or not await lots.ready55(conn):
        return {}
    out: dict[str, list[dict[str, str]]] = {}
    for r in await fetch_all(conn, "SELECT o.booking_id, r.id, r.name FROM time_off o JOIN resource r ON r.id = o.resource_id WHERE o.booking_id = ANY(:i) ORDER BY r.created_at", i=ids):
        out.setdefault(str(r["booking_id"]), []).append({"id": str(r["id"]), "name": r["name"]})
    return out


async def conflict(conn, people: list[UUID], start: datetime, end: datetime, booking_id: UUID | None = None) -> str | None:
    """Qui n'est pas libre, et pourquoi. None si tout le monde peut venir."""
    for p in people:
        name = (await fetch_one(conn, "SELECT name FROM resource WHERE id = :r", r=p))["name"]
        off = await fetch_one(conn, "SELECT reason FROM time_off WHERE (resource_id IS NULL OR resource_id = :r) AND time_range && tstzrange(:a, :b)"
                                    " AND booking_id IS DISTINCT FROM CAST(:i AS uuid) LIMIT 1", r=p, a=start, b=end, i=booking_id)
        if off:
            return f"{name} n'est pas libre à ce moment-là{' : ' + off['reason'] if off['reason'] else ''}."
        if await fetch_one(conn, "SELECT 1 FROM booking WHERE resource_id = :r AND status = 'confirmed' AND starts_at < :b AND ends_at > :a AND id IS DISTINCT FROM CAST(:i AS uuid) LIMIT 1",
                           r=p, a=start, b=end, i=booking_id):
            return f"{name} a déjà un rendez-vous à ce moment-là."
    return None


async def attach(conn, auth: Auth, booking_id: UUID, people: list[UUID], force: bool) -> None:
    """Les personnes qui viennent en plus de celle qui tient le rendez-vous : cette liste-là, exactement."""
    b = await fetch_one(conn, "SELECT b.id, b.resource_id, b.starts_at, b.ends_at, r.name AS lead, concat_ws(' ', c.first_name, c.last_name) AS who FROM booking b JOIN resource r ON r.id = b.resource_id"
                              " LEFT JOIN case_file f ON f.id = b.case_file_id LEFT JOIN contact c ON c.id = f.contact_id WHERE b.id = :b AND b.status = 'confirmed' FOR UPDATE OF b", b=booking_id)
    if not b:
        raise api_error(404, "not_found", "Rendez-vous introuvable.")
    want = [p for p in dict.fromkeys(people) if p != b["resource_id"]]
    known = {r["id"] for r in await fetch_all(conn, "SELECT id FROM resource WHERE id = ANY(:i) AND is_active", i=want)} if want else set()
    if set(want) - known:
        raise api_error(404, "not_found", "Collaborateur introuvable.")
    if not force and (why := await conflict(conn, want, b["starts_at"], b["ends_at"], booking_id)):
        raise api_error(409, "helper_busy", why, forceable=True)
    await execute(conn, "DELETE FROM time_off WHERE booking_id = :b", b=booking_id)
    for p in want:
        await execute(conn, "INSERT INTO time_off (tenant_id, resource_id, time_range, reason, booking_id) VALUES (:t, :r, tstzrange(:a, :e), :x, :b)",
                      t=auth.tenant_id, r=p, a=b["starts_at"], e=b["ends_at"], x=f"{b['who'] or 'Rendez-vous'}, avec {b['lead']}"[:200], b=booking_id)


class TeamIn(BaseModel):
    people: list[UUID] = Field(max_length=MOST)
    force: bool = False


@router.put("/bookings/{booking_id}/equipe")
async def team(booking_id: UUID, body: TeamIn, auth: Auth = Depends(member)) -> dict[str, Any]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need55(conn)
        await attach(conn, auth, booking_id, body.people, body.force)
    return {"ok": True}
