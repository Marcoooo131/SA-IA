"""Ce que les clients reçoivent, visible et arrêtable : le texte exact de chaque message, un interrupteur par message, par client et pour tous.
La confirmation d'un rendez-vous part toujours ; le rappel et la demande d'avis se coupent."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Auth, require_role
from ..errors import api_error
from . import clients, notifications
from .notifications import MUTED, REMINDERS, STOPPED

router = APIRouter(prefix="/api", tags=["envois"])
member, admin = require_role("member"), require_role("admin")
STOPPABLE = (*REMINDERS, "client_confirmation", "client_rescheduled", "client_cancellation")
KIND = {"reminder": ("client_reminder", "client_reminder_sms"), "review": ("client_review_request",)}


async def _cancel(conn, where: str, **params: Any) -> int:
    ids = [r["id"] for r in await fetch_all(conn, f"UPDATE notification SET status = 'cancelled', last_error = :why WHERE status = 'scheduled' AND {where} RETURNING id", why=STOPPED, **params)]
    if ids:
        await execute(conn, "UPDATE job SET status = 'cancelled' WHERE kind = 'send_notification' AND ref_id = ANY(:ids) AND status = 'pending'", ids=ids)
    return len(ids)


async def of_booking(conn, booking_id: UUID) -> list[dict]:
    """Les messages adressés au client pour ce rendez-vous : partis, prévus, ou arrêtés par le professionnel."""
    rows = await fetch_all(conn, "SELECT id, template_key, channel, to_address, status, coalesce(sent_at, scheduled_for) AS at, last_error FROM notification WHERE booking_id = :b AND template_key LIKE 'client%'"
                                 " AND (status <> 'cancelled' OR last_error = :s) ORDER BY at", b=booking_id, s=STOPPED)
    now = datetime.now(timezone.utc)
    return [{"id": str(r["id"]), "label": clients.TEMPLATES.get(r["template_key"], "Message"), "channel": r["channel"], "at": r["at"], "status": r["status"],
             "switch": r["template_key"] in STOPPABLE and (r["status"] == "scheduled" or (r["status"] == "cancelled" and r["at"] > now))} for r in rows]


async def _text(conn, n: dict) -> tuple[str, str]:
    if n.get("body"):
        return n.get("subject") or "", n["body"]
    if not n["booking_id"]:
        return "", "Le texte de ce message n'a pas été gardé."
    ctx = await notifications._context(conn, n)
    if n["template_key"] == "client_review_request":
        ctx["review_url"] = "(son lien personnel pour donner son avis)"
    return notifications.render(n["template_key"], ctx)


@router.get("/notifications/{notification_id}")
async def read(notification_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Relire un message, envoyé ou prévu."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        n = await fetch_one(conn, "SELECT * FROM notification WHERE id = :n", n=notification_id)
        if not n:
            raise api_error(404, "not_found", "Message introuvable.")
        subject, body = await _text(conn, n)
    return {"subject": subject if n["channel"] == "email" else None, "text": body, "to": n["to_address"], "status": n["status"], "kept": bool(n.get("body"))}


async def _stoppable(conn, notification_id: UUID) -> dict:
    n = await fetch_one(conn, "SELECT id, template_key, status, scheduled_for FROM notification WHERE id = :n FOR UPDATE", n=notification_id)
    if not n or n["template_key"] not in STOPPABLE:
        raise api_error(404, "not_found", "Message introuvable.")
    return n


@router.post("/notifications/{notification_id}/stop")
async def stop(notification_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Arrête un message prévu."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if (await _stoppable(conn, notification_id))["status"] != "scheduled":
            raise api_error(409, "gone", "Ce message est déjà parti.")
        await _cancel(conn, "id = :n", n=notification_id)
    return {"ok": True}


@router.post("/notifications/{notification_id}/resume")
async def resume(notification_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Remet un message arrêté, à la même heure."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        n = await _stoppable(conn, notification_id)
        if n["status"] != "cancelled" or n["scheduled_for"] <= datetime.now(timezone.utc):
            raise api_error(409, "too_late", "L'heure de ce message est passée : écrivez-lui directement.")
        await execute(conn, "UPDATE notification SET status = 'scheduled', last_error = NULL WHERE id = :n", n=notification_id)
        await execute(conn, "INSERT INTO job (tenant_id, kind, ref_id, run_at) VALUES (:t, 'send_notification', :n, :w)", t=auth.tenant_id, n=notification_id, w=n["scheduled_for"])
    return {"ok": True}


async def stop_booking(conn, booking_id: UUID) -> int:
    """Tout ce qui devait encore partir vers ce client pour ce rendez-vous."""
    return await _cancel(conn, "booking_id = :b AND template_key = ANY(:k)", b=booking_id, k=list(STOPPABLE))


# ----------------------------------------------------------------------------- pour tous, ou pour un client

class AutoIn(BaseModel):
    reminder: bool | None = None
    review: bool | None = None


async def settings_of(conn, tenant_id) -> dict:
    s = (await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t FOR UPDATE", t=tenant_id))["settings"] or {}
    return s


async def set_auto(conn, tenant_id, **choice: bool | None) -> int:
    """Coupe ou remet un envoi automatique. Couper arrête aussi ceux qui étaient déjà prévus ; remettre vaut pour les prochains rendez-vous."""
    s, stopped = await settings_of(conn, tenant_id), 0
    for kind, on in choice.items():
        if on is None:
            continue
        s[f"auto_{kind}"] = on
        if not on:
            stopped += await _cancel(conn, "template_key = ANY(:k)", k=list(KIND[kind]))
    await execute(conn, "UPDATE tenant SET settings = CAST(:s AS jsonb) WHERE id = :t", s=j(s), t=tenant_id)
    return stopped


@router.get("/outbox/settings")
async def get_auto(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        s = (await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=auth.tenant_id))["settings"] or {}
    return {"reminder": s.get("auto_reminder", True), "review": s.get("auto_review", True), "sms": notifications.sms_reminders_on(s), "can_set": auth.role in ("owner", "admin")}


@router.put("/outbox/settings")
async def put_auto(body: AutoIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return {"stopped": await set_auto(conn, auth.tenant_id, **body.model_dump())}


class QuietIn(BaseModel):
    quiet: bool


@router.put("/clients/{client_id}/quiet")
async def quiet(client_id: UUID, body: QuietIn, auth: Auth = Depends(member)) -> dict:
    """Ni rappel ni demande d'avis pour cette personne. Sa confirmation part toujours."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return {"stopped": await set_quiet(conn, auth.tenant_id, client_id, body.quiet)}


async def set_quiet(conn, tenant_id, client_id: UUID, on: bool) -> int:
    if not await fetch_one(conn, "SELECT 1 FROM client WHERE id = :c", c=client_id):
        raise api_error(404, "not_found", "Client introuvable.")
    s = await settings_of(conn, tenant_id)
    people = [x for x in s.get(MUTED, []) if x != str(client_id)]
    if on:
        if len(people) >= 2000:
            raise api_error(409, "too_many", "Trop de clients sans message : coupez plutôt l'envoi pour tous.")
        people.append(str(client_id))
    s[MUTED] = people
    await execute(conn, "UPDATE tenant SET settings = CAST(:s AS jsonb) WHERE id = :t", s=j(s), t=tenant_id)
    return await _cancel(conn, "template_key = ANY(:k) AND contact_id IN (SELECT id FROM contact WHERE client_id = :c)", k=list(REMINDERS), c=client_id) if on else 0


