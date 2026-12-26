"""Contacts du site : les personnes qui ont laissé elles-mêmes leurs coordonnées sur veanio.fr, pour que l'équipe les rappelle.

Trois entrées : la démonstration (facultatif, avec accord), la demande de rendez-vous et l'inscription. Une fiche par
personne, reconnue à son e-mail ou à son téléphone. Un visiteur qui ne laisse rien reste anonyme : il compte dans les
totaux de fréquentation (audience.py), jamais ici. Effacement au bout de 3 ans sans échange, ou sur demande.
"""
from __future__ import annotations

import logging
from datetime import date
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.exc import DBAPIError

from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Staff, require_staff
from ..errors import api_error
from . import lots

log = logging.getLogger("venio.site_contacts")
router = APIRouter(prefix="/api/crm/contacts", tags=["back-office"])
viewer, support, admin = (require_staff(r) for r in ("viewer", "support", "admin"))

STATUSES = ("nouveau", "a_rappeler", "contacte", "interesse", "client", "sans_suite")
FIELDS = ("id, origins, tenant_id, name, company, trade, city, phone, email, message, source, demo_done, status, note, callback_on, created_at, last_seen_at")


async def add(origin: Literal["demo", "rendez_vous", "inscription"], *, name: str, consent: str, **more: Any) -> UUID | None:
    """Enregistre la personne. Rend None si la fiche n'a pas pu être écrite : l'appelant décide alors quoi faire."""
    data = {"origin": origin, "name": name.strip(), "consent": consent, **{k: str(v).strip() for k, v in more.items() if v}}
    try:
        async with tx() as conn:
            if not await lots.ready45(conn):
                return None
            return (await fetch_one(conn, "SELECT site_contact_add(CAST(:p AS jsonb)) AS id", p=j(data)))["id"]
    except DBAPIError:
        log.exception("Contact du site non enregistré (%s)", origin)
        return None


async def demo_done(contact_id: UUID) -> None:
    async with tx() as conn:
        if await lots.ready45(conn):
            await execute(conn, "SELECT site_contact_demo_done(:i)", i=contact_id)


def _out(r: dict[str, Any]) -> dict[str, Any]:
    return {**r, "id": str(r["id"]), "tenant_id": str(r["tenant_id"]) if r["tenant_id"] else None}


@router.get("")
async def read(staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        if not await lots.ready45(conn):
            return {"ready": False, "contacts": []}
        await execute(conn, "DELETE FROM site_contact WHERE updated_at < now() - interval '3 years'")
        rows = await fetch_all(conn, f"SELECT {FIELDS} FROM site_contact ORDER BY last_seen_at DESC LIMIT 1000")
    return {"ready": True, "contacts": [_out(r) for r in rows]}


@router.get("/new")
async def waiting(staff: Staff = Depends(viewer)) -> dict:
    """Pastille du menu : nouveaux contacts, et rappels prévus aujourd'hui ou en retard."""
    async with tx(user_id=staff.user_id) as conn:
        if not await lots.ready45(conn):
            return {"count": 0}
        row = await fetch_one(conn, "SELECT count(*)::int AS n FROM site_contact WHERE status = 'nouveau'"
                                    " OR (callback_on <= (now() AT TIME ZONE 'Europe/Paris')::date AND status NOT IN ('client', 'sans_suite'))")
    return {"count": row["n"]}


class PatchIn(BaseModel):
    status: Literal[STATUSES] | None = None  # type: ignore[valid-type]
    note: str | None = Field(default=None, max_length=4000)
    callback_on: date | None = None


@router.patch("/{contact_id}")
async def update(contact_id: UUID, body: PatchIn, staff: Staff = Depends(support)) -> dict:
    fields = body.model_dump(exclude_unset=True)
    if not fields or ("status" in fields and fields["status"] is None):
        raise api_error(422, "empty", "Rien à modifier.")
    if isinstance(fields.get("note"), str):
        fields["note"] = fields["note"].strip() or None
    sets = ", ".join(f"{k} = :{k}" for k in fields)
    async with tx(user_id=staff.user_id) as conn:
        await lots.need45(conn)
        row = await fetch_one(conn, f"UPDATE site_contact SET {sets}, handled_by = :u, updated_at = now() WHERE id = :i RETURNING {FIELDS}",
                              i=contact_id, u=staff.user_id, **fields)
    if not row:
        raise api_error(404, "not_found", "Contact introuvable.")
    return _out(row)


@router.delete("/{contact_id}")
async def delete(contact_id: UUID, staff: Staff = Depends(support)) -> dict:
    """Effacement demandé par la personne : il ne reste rien d'elle ici (son compte Veanio, s'il existe, n'est pas touché)."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need45(conn)
        row = await fetch_one(conn, "DELETE FROM site_contact WHERE id = :i RETURNING id", i=contact_id)
    if not row:
        raise api_error(404, "not_found", "Contact introuvable.")
    return {"ok": True}
