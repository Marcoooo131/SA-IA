"""Notifications sur le téléphone du professionnel (Web Push) : « Nouveau rendez-vous » dès qu'un client réserve.
Fonctionne dans l'application Android et dans Chrome (ordinateur ou mobile) une fois les notifications autorisées."""
from __future__ import annotations

import asyncio
import json
import logging
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.exc import DBAPIError

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error

router = APIRouter(prefix="/api/push", tags=["notifications"])
member = require_role("member")
log = logging.getLogger("venio.push")


@router.get("/key")
async def public_key() -> dict:
    return {"key": get_settings().vapid_public_key or None}


class Keys(BaseModel):
    p256dh: str = Field(max_length=200)
    auth: str = Field(max_length=100)


class SubIn(BaseModel):
    endpoint: str = Field(max_length=1000, pattern=r"^https://")
    keys: Keys


@router.post("/subscribe")
async def subscribe(body: SubIn, auth: Auth = Depends(member)) -> dict:
    if not get_settings().vapid_public_key:
        raise api_error(503, "push_not_configured", "Notifications indisponibles pour le moment.")
    async with tx(tenant_id=auth.tenant_id) as conn:
        await execute(conn, "DELETE FROM push_subscription WHERE endpoint = :e", e=body.endpoint)
        await execute(conn, "INSERT INTO push_subscription (tenant_id, user_id, endpoint, p256dh, auth) VALUES (:t, :u, :e, :p, :a)",
                      t=auth.tenant_id, u=auth.user_id, e=body.endpoint, p=body.keys.p256dh, a=body.keys.auth)
    return {"ok": True}


class UnsubIn(BaseModel):
    endpoint: str = Field(max_length=1000)


@router.post("/unsubscribe")
async def unsubscribe(body: UnsubIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await execute(conn, "DELETE FROM push_subscription WHERE endpoint = :e AND user_id = :u", e=body.endpoint, u=auth.user_id)
    return {"ok": True}


async def queue_push(conn, tenant_id: UUID, booking_id: UUID, tz: str, first_name: str | None) -> None:
    if not get_settings().vapid_private_key:
        return
    await execute(conn, "INSERT INTO job (tenant_id, kind, ref_id) VALUES (:t, 'push_new_booking', :b)", t=tenant_id, b=booking_id)


def _send(sub: dict, payload: str) -> int:
    from pywebpush import WebPushException, webpush
    s = get_settings()
    try:
        webpush({"endpoint": sub["endpoint"], "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]}}, payload,
                vapid_private_key=s.vapid_private_key, vapid_claims={"sub": f"mailto:{s.vapid_contact}"}, ttl=3600)
        return 201
    except WebPushException as exc:
        return exc.response.status_code if exc.response is not None else 0


async def send_booking(conn, booking_id: UUID) -> int:
    from .notifications import fr_datetime
    b = await fetch_one(conn, "SELECT b.tenant_id, b.starts_at, s.name AS service, c.first_name, t.timezone, t.is_demo FROM booking b"
                              " JOIN service s ON s.id = b.service_id JOIN tenant t ON t.id = b.tenant_id"
                              " LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id"
                              " WHERE b.id = :b", b=booking_id)
    if not b or b["is_demo"]:
        return 0
    try:
        async with conn.begin_nested():
            subs = await fetch_all(conn, "SELECT id, endpoint, p256dh, auth FROM push_subscription")
    except DBAPIError:
        return 0
    payload = json.dumps(ensure_ascii=False, obj={"title": "Nouveau rendez-vous",
                          "body": f"{b['first_name'] or 'Un client'} · {b['service']} · {fr_datetime(b['starts_at'], b['timezone'])}",
                          "url": "/app/agenda"})
    sent = 0
    for sub in subs:
        code = await asyncio.to_thread(_send, sub, payload)
        if code in (404, 410):   # abonnement expiré (application désinstallée, permission retirée)
            await execute(conn, "DELETE FROM push_subscription WHERE id = :i", i=sub["id"])
        elif 200 <= code < 300:
            sent += 1
        else:
            log.warning("notification refusée (%s)", code)
    return sent
