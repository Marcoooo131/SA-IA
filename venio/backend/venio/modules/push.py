"""Notifications sur le téléphone du professionnel : « Nouveau rendez-vous » dès qu'un client réserve.
- Web Push : Chrome (ordinateur ou mobile) une fois les notifications autorisées.
- Application Android native : Firebase Cloud Messaging (jeton envoyé par l'application à la connexion)."""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.exc import DBAPIError

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error

router = APIRouter(prefix="/api/push", tags=["notifications"])
member = require_role("employee")   # les salariés reçoivent aussi leurs notifications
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


class DeviceIn(BaseModel):
    token: str = Field(min_length=20, max_length=4096)
    platform: str = Field(default="android", pattern="^(android|ios)$")


@router.post("/device")
async def register_device(body: DeviceIn, auth: Auth = Depends(member)) -> dict:
    """L'application native enregistre le jeton du téléphone (remplace un enregistrement précédent du même jeton)."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        await execute(conn, "DELETE FROM device_token WHERE token = :k", k=body.token)
        await execute(conn, "INSERT INTO device_token (tenant_id, user_id, token, platform) VALUES (:t, :u, :k, :p)",
                      t=auth.tenant_id, u=auth.user_id, k=body.token, p=body.platform)
    return {"ok": True, "configured": fcm_configured()}


@router.post("/device/remove")
async def remove_device(body: DeviceIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await execute(conn, "DELETE FROM device_token WHERE token = :k", k=body.token)
    return {"ok": True}


# ---------------------------------------------------------------- Firebase Cloud Messaging

def _fcm_account() -> dict | None:
    s = get_settings()
    raw = (s.fcm_service_account or s.google_wallet_service_account or "").strip()
    if not raw:
        return None
    try:
        return json.loads(raw if raw.startswith("{") else base64.b64decode(raw).decode())
    except Exception:  # noqa: BLE001
        log.warning("clé de compte de service Firebase illisible")
        return None


def fcm_configured() -> bool:
    return _fcm_account() is not None


_fcm_cache: dict = {"token": None, "exp": 0.0}


async def _fcm_access_token(sa: dict) -> str:
    if _fcm_cache["token"] and _fcm_cache["exp"] > time.time() + 60:
        return _fcm_cache["token"]
    import jwt
    now = int(time.time())
    assertion = jwt.encode({"iss": sa["client_email"], "scope": "https://www.googleapis.com/auth/firebase.messaging",
                            "aud": "https://oauth2.googleapis.com/token", "iat": now, "exp": now + 3600}, sa["private_key"], algorithm="RS256")
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post("https://oauth2.googleapis.com/token",
                              data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion})
    r.raise_for_status()
    _fcm_cache.update(token=r.json()["access_token"], exp=now + 3500)
    return _fcm_cache["token"]


async def send_devices(conn, title: str, body: str, url: str = "agenda", resource_user=None, only=None) -> int:
    """Envoie la notification à tous les téléphones connectés de l'entreprise courante (contexte de la transaction), ou à ceux d'une seule personne."""
    sa = _fcm_account()
    if not sa:
        return 0
    try:
        async with conn.begin_nested():
            # Les salariés ne reçoivent que leurs propres rendez-vous.
            devices = await fetch_all(conn, "SELECT d.id, d.token FROM device_token d"
                                            " JOIN membership m ON m.user_id = d.user_id AND m.tenant_id = d.tenant_id"
                                            " WHERE (m.role <> 'employee' OR d.user_id = CAST(:ru AS uuid)) AND (CAST(:me AS uuid) IS NULL OR d.user_id = CAST(:me AS uuid))",
                                      ru=str(resource_user) if resource_user else None, me=str(only) if only else None)
    except DBAPIError:
        return 0   # migration pas encore passée
    if not devices:
        return 0
    token = await _fcm_access_token(sa)
    sent = 0
    async with httpx.AsyncClient(timeout=15) as client:
        for d in devices:
            r = await client.post(f"https://fcm.googleapis.com/v1/projects/{sa['project_id']}/messages:send",
                                  headers={"Authorization": f"Bearer {token}"},
                                  json={"message": {"token": d["token"], "notification": {"title": title, "body": body},
                                                    "data": {"url": url},
                                                    "android": {"priority": "high", "notification": {"channel_id": "rendez-vous"}}}})
            if r.status_code == 200:
                sent += 1
            elif r.status_code in (404, 400) and ("UNREGISTERED" in r.text or "INVALID_ARGUMENT" in r.text or r.status_code == 404):
                await execute(conn, "DELETE FROM device_token WHERE id = :i", i=d["id"])
            else:
                log.warning("notification appli refusée (%s) : %s", r.status_code, r.text[:200])
    return sent


async def queue_push(conn, tenant_id: UUID, booking_id: UUID, tz: str, first_name: str | None) -> None:
    if not get_settings().vapid_private_key and not fcm_configured():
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
    from ..langues import day_time, lang_of
    b = await fetch_one(conn, "SELECT b.tenant_id, b.starts_at, s.name AS service, c.first_name, t.timezone, t.is_demo, t.settings,"
                              " r.user_id AS resource_user, r.name AS resource_name FROM booking b"
                              " JOIN service s ON s.id = b.service_id JOIN tenant t ON t.id = b.tenant_id JOIN resource r ON r.id = b.resource_id"
                              " LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id"
                              " WHERE b.id = :b", b=booking_id)
    if not b or b["is_demo"]:
        return 0
    if lang_of(b) == "pt":
        text = f"{b['first_name'] or 'Um cliente'} · {b['service']} · {day_time(b['starts_at'], b['timezone'], 'pt')} · com {b['resource_name']}"
        return await send_all(conn, "Nova marcação", text, "/app/agenda", resource_user=b["resource_user"])
    text = f"{b['first_name'] or 'Un client'} · {b['service']} · {day_time(b['starts_at'], b['timezone'])} · avec {b['resource_name']}"
    return await send_all(conn, "Nouveau rendez-vous", text, "/app/agenda", resource_user=b["resource_user"])


async def send_mine(conn, user_id, title: str, text: str, url: str) -> int:
    """Les appareils d'une seule personne."""
    return await send_all(conn, title, text, url, only=user_id)


async def send_all(conn, title: str, text: str, url: str, resource_user=None, only=None) -> int:
    """Application Android et navigateurs de l'entreprise courante. Les salariés ne reçoivent que ce qui les concerne."""
    try:
        async with conn.begin_nested():
            subs = await fetch_all(conn, "SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subscription p"
                                         " JOIN membership m ON m.user_id = p.user_id AND m.tenant_id = p.tenant_id"
                                         " WHERE (m.role <> 'employee' OR p.user_id = CAST(:ru AS uuid)) AND (CAST(:me AS uuid) IS NULL OR p.user_id = CAST(:me AS uuid))",
                                   ru=str(resource_user) if resource_user else None, me=str(only) if only else None)
    except DBAPIError:
        return 0
    payload = json.dumps(ensure_ascii=False, obj={"title": title, "body": text, "url": url})
    sent = await send_devices(conn, title, text, url=url.removeprefix("/app/"), resource_user=resource_user, only=only)
    if not get_settings().vapid_private_key:
        return sent
    for sub in subs:
        code = await asyncio.to_thread(_send, sub, payload)
        if code in (404, 410):   # abonnement expiré (application désinstallée, permission retirée)
            await execute(conn, "DELETE FROM push_subscription WHERE id = :i", i=sub["id"])
        elif 200 <= code < 300:
            sent += 1
        else:
            log.warning("notification refusée (%s)", code)
    return sent
