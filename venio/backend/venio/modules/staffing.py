"""Choix de l'employé par le client, et état de la migration 0035 (le code peut être déployé avant elle)."""
from __future__ import annotations

import time
from typing import Any
from uuid import UUID

from ..db import execute, fetch_all, fetch_one

MODES = ("off", "optional", "required")
_state: dict[str, float | bool] = {"ok": False, "checked": float("-inf")}


async def ready(conn) -> bool:
    """La migration 0035 est-elle passée ? Revérifié chaque minute tant que ce n'est pas le cas."""
    if not _state["ok"] and time.monotonic() - float(_state["checked"]) > 60:
        row = await fetch_one(conn, "SELECT to_regclass('employee_profile') IS NOT NULL AS ok")
        _state.update(ok=bool(row["ok"]), checked=time.monotonic())
    return bool(_state["ok"])


def mode_of(settings: dict | None) -> str:
    m = (settings or {}).get("staff_choice")
    return m if m in MODES else "off"


async def choices(conn, tenant: dict[str, Any], service_id: UUID) -> dict[str, Any]:
    """Employés proposés au client pour cette prestation. Seul le prénom est montré, sauf autre nom choisi par le pro."""
    mode = mode_of(tenant.get("settings"))
    if mode == "off" or not await ready(conn):
        return {"mode": "off", "members": []}
    rows = await fetch_all(
        conn, "SELECT r.id, r.name, r.job_title, r.color, p.public_name FROM resource r"
              " JOIN service_resource sr ON sr.resource_id = r.id AND sr.service_id = :s"
              " LEFT JOIN employee_profile p ON p.resource_id = r.id"
              " WHERE r.is_active AND coalesce(p.public_visible, true) ORDER BY r.created_at", s=service_id)
    total = await fetch_one(conn, "SELECT count(*) AS n FROM resource r JOIN service_resource sr ON sr.resource_id = r.id"
                                  " WHERE sr.service_id = :s AND r.is_active", s=service_id)
    if not rows or total["n"] < 2:   # une seule personne possible : rien à choisir
        return {"mode": "off", "members": []}
    cards = ((tenant.get("branding") or {}).get("page") or {}).get("team") or {}
    return {"mode": mode, "members": [{"id": str(r["id"]), "name": public_name(r), "job_title": r["job_title"], "color": r["color"],
                                       "photo": (cards.get(str(r["id"])) or {}).get("photo")}
                                      for r in rows]}


def public_name(row: dict) -> str:
    return (row.get("public_name") or "").strip() or row["name"].split()[0]


async def requested_staff(conn, booking_id: UUID) -> dict | None:
    """Personne choisie par le client pour ce rendez-vous (None s'il n'a rien demandé)."""
    if not await ready(conn):
        return None
    row = await fetch_one(conn, "SELECT r.id, r.name, p.public_name FROM booking b JOIN resource r ON r.id = b.resource_id"
                                " LEFT JOIN employee_profile p ON p.resource_id = r.id WHERE b.id = :b AND b.staff_requested AND r.is_active", b=booking_id)
    return {"id": row["id"], "name": public_name(row)} if row else None


async def mark_requested(conn, booking_id: UUID) -> None:
    await execute(conn, "UPDATE booking SET staff_requested = true WHERE id = :b", b=booking_id)


async def agenda_owner(conn, auth) -> str | None:
    """Limite de lecture de l'agenda : l'identifiant du salarié s'il ne voit que ses rendez-vous, sinon None."""
    if auth.role != "employee":
        return None
    if await ready(conn) and await fetch_one(conn, "SELECT 1 FROM employee_profile p JOIN resource r ON r.id = p.resource_id"
                                                   " WHERE r.user_id = :u AND r.is_active AND p.agenda_scope = 'team'", u=auth.user_id):
        return None
    return str(auth.user_id)
