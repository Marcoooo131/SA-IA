"""Réponse automatique aux appels manqués depuis l'application Android Veanio (module natif, sans MacroDroid).

Le partage des rôles :
- le téléphone détecte l'appel dans son journal, demande quoi faire, envoie le SMS avec le forfait du professionnel,
  puis rapporte ce qui s'est vraiment passé ;
- Veanio décide (horaires, oppositions, doublons, plafonds, fiche client) et garde l'historique.
Ainsi un refus « STOP » ou un réglage changé sur le site s'applique aussitôt, et un SMS n'est dit « envoyé » que si le
téléphone l'a confirmé.

Le téléphone s'identifie avec un jeton propre à la ligne (en-tête Authorization), remis une seule fois à la connexion et
révoqué à la déconnexion ou quand un autre téléphone prend sa place. Il ne donne accès à rien d'autre.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator

from ..db import execute, fetch_one, j, tx
from ..deps import Auth, current_auth, require_role
from ..errors import api_error
from ..ratelimit import limit
from ..security import new_token, token_hash
from ..telephony import phone
from ..telephony.adapters import CallEvent, CallEventType
from ..telephony.rules import REASONS
from ..telephony.service import APP_PROVIDER, PHONE_PROVIDER, PhoneReport, evaluate, ingest, load_settings, utcnow
from . import lots
from .privacy import audit

router = APIRouter(prefix="/api/missed-calls/phone", tags=["appels manqués — application Android"])
device_router = APIRouter(prefix="/api/telephony/app", tags=["appels manqués — application Android"],
                          dependencies=[Depends(limit("phone_app", 600, 600))])
admin = require_role("admin")

CONSENT_VERSION = "2026-12-25"          # texte affiché par l'application avant d'accéder au journal d'appels et aux SMS
SendMode = Literal["auto", "manual", "off"]


# ----------------------------------------------------------------------------- côté professionnel (session)

async def _device(conn) -> dict[str, Any] | None:
    return await fetch_one(
        conn, "SELECT d.*, l.status, l.business_number, l.last_event_at FROM phone_device d JOIN telephony_line l ON l.id = d.line_id"
              " WHERE l.provider = :p", p=APP_PROVIDER)


def _device_out(d: dict[str, Any] | None, install_id: str | None) -> dict[str, Any] | None:
    if not d:
        return None
    return {"line_id": str(d["line_id"]), "label": d["label"], "this_phone": bool(install_id) and d["install_id"] == install_id,
            "app_version": d["app_version"], "send_mode": d["send_mode"], "health": d["health"], "status": d["status"],
            "business_number": phone.display(d["business_number"]) if d["business_number"] else None,
            "connected_at": d["connected_at"], "last_seen_at": d["last_seen_at"], "last_call_at": d["last_event_at"]}


@router.get("")
async def phone_status(install_id: str | None = None, auth: Auth = Depends(current_auth)) -> dict:
    """Quel téléphone répond aux appels manqués, et ce qui le remplace déjà (renvoi d'appel, MacroDroid)."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        available = await lots.ready44(conn)
        device = await _device(conn) if available else None
        other = await fetch_one(conn, "SELECT provider FROM telephony_line WHERE provider NOT IN ('simulator', :p) AND status = 'active'"
                                      " ORDER BY created_at LIMIT 1", p=APP_PROVIDER)
        demo = await fetch_one(conn, "SELECT is_demo FROM tenant")
    return {"available": available and not demo["is_demo"], "device": _device_out(device, install_id), "consent_version": CONSENT_VERSION,
            "other": {PHONE_PROVIDER: "macrodroid"}.get(other["provider"], "forward") if other else None}


class ConnectIn(BaseModel):
    install_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")
    label: str = Field(min_length=1, max_length=80)
    app_version: str | None = Field(default=None, max_length=20)
    android_sdk: int | None = Field(default=None, ge=21, le=200)
    consent_version: str = Field(max_length=20)
    accept: Literal[True]                # le professionnel a accepté l'accès aux appels et l'envoi de SMS en son nom
    replace: bool = False


@router.post("/connect", status_code=201, dependencies=[Depends(limit("phone_connect", 20, 600))])
async def connect(body: ConnectIn, auth: Auth = Depends(admin)) -> dict:
    """Ce téléphone répond désormais aux appels manqués. Un seul à la fois : l'ancien (ou MacroDroid) cesse aussitôt."""
    if body.consent_version != CONSENT_VERSION:
        raise api_error(409, "app_outdated", "Mettez l'application Veanio à jour pour activer la réponse automatique.")
    token = new_token()
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need44(conn)
        tenant = await fetch_one(conn, "SELECT is_demo, sales_demo FROM tenant WHERE id = :t FOR UPDATE", t=auth.tenant_id)
        if tenant["is_demo"] or tenant["sales_demo"]:
            raise api_error(409, "demo", "L'espace de démonstration n'envoie jamais de vrai SMS.")
        current = await _device(conn)
        line = await fetch_one(conn, "SELECT * FROM telephony_line WHERE provider IN (:a, :p) ORDER BY provider = :a DESC, created_at LIMIT 1",
                               a=APP_PROVIDER, p=PHONE_PROVIDER)
        if not body.replace:
            if current and current["install_id"] != body.install_id:
                raise api_error(409, "other_phone", f"Un autre téléphone ({current['label']}) répond déjà aux appels manqués. Le remplacer par celui-ci ?")
            if line and line["provider"] == PHONE_PROVIDER and line["status"] == "active":
                raise api_error(409, "macrodroid", "MacroDroid envoie déjà vos SMS. Le remplacer par l'application Veanio ?")
        if line:
            await execute(conn, "UPDATE telephony_line SET provider = :p, mode = 'phone', label = 'Application Veanio', status = 'active' WHERE id = :l",
                          p=APP_PROVIDER, l=line["id"])
        else:
            quota = await fetch_one(conn, "SELECT pe.value FROM subscription s JOIN plan_entitlement pe ON pe.plan_id = s.plan_id AND pe.key = 'limit.phone_lines'")
            used = await fetch_one(conn, "SELECT count(*) AS n FROM telephony_line WHERE provider <> 'simulator'")
            if quota and quota["value"] is not None and used["n"] >= int(quota["value"]):
                raise api_error(409, "forward_active", "Vos appels sans réponse sont déjà renvoyés vers votre numéro Veanio, qui envoie les SMS à votre place.")
            line = await fetch_one(conn, "INSERT INTO telephony_line (tenant_id, label, mode, provider) VALUES (:t, 'Application Veanio', 'phone', :p) RETURNING *",
                                   t=auth.tenant_id, p=APP_PROVIDER)
        # Nouveau jeton : l'ancien téléphone, ou l'ancienne adresse MacroDroid, ne peut plus rien demander.
        await execute(conn, "INSERT INTO telephony_endpoint (token_hash, tenant_id, line_id) VALUES (:h, :t, :l)"
                            " ON CONFLICT (line_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, created_at = now()",
                      h=token_hash(token), t=auth.tenant_id, l=line["id"])
        await execute(
            conn, "INSERT INTO phone_device (line_id, tenant_id, user_id, install_id, label, app_version, android_sdk, consent_version)"
                  " VALUES (:l, :t, :u, :i, :n, :v, :s, :c) ON CONFLICT (line_id) DO UPDATE SET user_id = :u, install_id = :i, label = :n, app_version = :v,"
                  " android_sdk = :s, consent_version = :c, consent_at = now(), connected_at = now(), last_seen_at = now(), send_mode = 'off', health = '{}'",
            l=line["id"], t=auth.tenant_id, u=auth.user_id, i=body.install_id, n=body.label.strip(), v=body.app_version, s=body.android_sdk, c=body.consent_version)
        await audit(conn, auth, "phone.connect", str(line["id"]), {"téléphone": body.label.strip(), "consentement": body.consent_version})
        device = await _device(conn)
    return {"token": token, "device": _device_out(device, body.install_id)}


# ----------------------------------------------------------------------------- côté téléphone (jeton de la ligne)

async def current_phone(request: Request) -> dict[str, Any]:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    ep = None
    if scheme.lower() == "bearer" and token:
        async with tx() as conn:
            ep = await fetch_one(conn, "SELECT tenant_id, line_id FROM telephony_endpoint WHERE token_hash = :h", h=token_hash(token.strip()))
    if not ep:
        raise api_error(401, "phone_unknown", "Ce téléphone n'est plus relié à Veanio : réactivez la réponse automatique dans l'application.")
    return ep


async def _open(conn, ep: dict[str, Any]) -> dict[str, Any]:
    line = await fetch_one(conn, "SELECT * FROM telephony_line WHERE id = :l", l=ep["line_id"])
    if not line or line["provider"] != APP_PROVIDER:
        raise api_error(401, "phone_unknown", "Ce téléphone n'est plus relié à Veanio : réactivez la réponse automatique dans l'application.")
    return line


async def _rules(conn, line: dict[str, Any]) -> dict[str, Any]:
    """Ce que le téléphone doit savoir pour ne signaler que les appels utiles."""
    enabled, cfg = await load_settings(conn)
    return {"enabled": enabled and line["status"] == "active", "rejected_calls": cfg.rejected_calls == "send"}


class PingIn(BaseModel):
    app_version: str | None = Field(default=None, max_length=20)
    android_sdk: int | None = Field(default=None, ge=21, le=200)
    send_mode: SendMode = "off"
    health: dict[str, bool | int | str | None] = Field(default_factory=dict, max_length=20)

    @field_validator("health")
    @classmethod
    def _short(cls, v: dict) -> dict:
        return {k[:40]: (x[:60] if isinstance(x, str) else x) for k, x in v.items()}


@device_router.post("/ping")
async def ping(body: PingIn, ep: dict = Depends(current_phone)) -> dict:
    """Le téléphone donne de ses nouvelles et reprend les réglages à jour."""
    async with tx(tenant_id=ep["tenant_id"]) as conn:
        line = await _open(conn, ep)
        await execute(conn, "UPDATE phone_device SET last_seen_at = now(), app_version = coalesce(:v, app_version), android_sdk = coalesce(:s, android_sdk),"
                            " send_mode = :m, health = CAST(:h AS jsonb) WHERE line_id = :l",
                      v=body.app_version, s=body.android_sdk, m=body.send_mode, h=j(body.health), l=line["id"])
        return {"settings": await _rules(conn, line)}


@device_router.post("/disconnect")
async def disconnect(ep: dict = Depends(current_phone)) -> dict:
    """Déconnexion de l'application : le jeton est détruit, l'historique des appels est conservé."""
    async with tx(tenant_id=ep["tenant_id"]) as conn:
        line = await _open(conn, ep)
        await execute(conn, "DELETE FROM telephony_endpoint WHERE line_id = :l", l=line["id"])
        await execute(conn, "DELETE FROM phone_device WHERE line_id = :l", l=line["id"])
        await execute(conn, "UPDATE telephony_line SET status = 'paused' WHERE id = :l", l=line["id"])
    return {"ok": True}


class CallIn(BaseModel):
    number: str | None = Field(default=None, max_length=40)       # None : numéro masqué
    kind: Literal["missed", "rejected"] = "missed"
    at: int = Field(ge=1_600_000_000_000, le=9_999_999_999_999)   # début de l'appel, en millisecondes, à l'heure du téléphone
    now: int = Field(ge=1_600_000_000_000, le=9_999_999_999_999)  # heure du téléphone au moment de la demande
    ring_seconds: float | None = Field(default=None, ge=0, le=600)
    is_contact: bool | None = None
    talked_since: bool = False


def _reply(rec: dict[str, Any] | None, rules: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {"settings": rules, "action": "skip", "reason": None, "reason_label": None, "recovery_id": None, "to": None, "text": None, "until": None}
    if not rec:
        return out
    out.update(recovery_id=str(rec["id"]), reason=rec["reason"], reason_label=REASONS.get(rec["reason"] or ""))
    if rec["decision"] == "pending":
        out.update(action="wait", until=int(rec["deferred_until"].timestamp() * 1000) if rec["deferred_until"] else None,
                   reason="outside_hours", reason_label="Hors horaires : le SMS partira à la réouverture")
    elif rec["decision"] == "sent" and rec["phone_status"] == "to_send":
        out.update(action="send", to=rec["to_address"], text=rec["body"])
    elif rec["decision"] == "sent":
        out.update(action="done", reason_label="SMS déjà traité pour cet appel")
    return out


@device_router.post("/calls")
async def report_call(body: CallIn, ep: dict = Depends(current_phone)) -> dict:
    """Appel manqué ou refusé, lu dans le journal du téléphone. Réponse : envoyer ce texte, attendre, ou ne rien faire.

    Le même appel signalé plusieurs fois (reprise après une coupure, redémarrage, réinstallation) donne une seule décision."""
    async with tx(tenant_id=ep["tenant_id"]) as conn:
        line = await _open(conn, ep)
        now = utcnow()
        drift = now - datetime.fromtimestamp(body.now / 1000, tz=timezone.utc)
        at = datetime.fromtimestamp(body.at / 1000, tz=timezone.utc) + (drift if abs(drift) > timedelta(minutes=1) else timedelta(0))
        at = min(at, now)
        # Identifiant tiré de l'appel lui-même : il survit à une réinstallation de l'application.
        digits = "".join(c for c in (phone.normalize(body.number) or body.number or "") if c.isdigit()) or "masque"
        call_id = f"app-{body.at}-{digits}"
        end = at + timedelta(seconds=body.ring_seconds or 0)
        raw = {"kind": body.kind, "ring_seconds": body.ring_seconds}
        steps = [(CallEventType.INBOUND, at), (CallEventType.MISSED, end), (CallEventType.COMPLETED, end)]
        await ingest(conn, ep["tenant_id"], line, [
            CallEvent(APP_PROVIDER, f"{call_id}-{n}", call_id, kind, body.number, line["business_number"], when, raw) for n, (kind, when) in enumerate(steps, 1)])
        await execute(conn, "UPDATE call SET kind = :k, ring_seconds = :r WHERE provider = :p AND provider_call_id = :c AND kind IS NULL",
                      k=body.kind, r=body.ring_seconds, p=APP_PROVIDER, c=call_id)
        q = ("SELECT r.*, n.body, n.to_address FROM call c JOIN missed_call_recovery r ON r.call_id = c.id"
             " LEFT JOIN notification n ON n.id = r.notification_id WHERE c.provider = :p AND c.provider_call_id = :c")
        rec = await fetch_one(conn, q, p=APP_PROVIDER, c=call_id)
        if rec and rec["decision"] == "pending":
            await evaluate(conn, rec["id"], PhoneReport(is_contact=body.is_contact, talked_since=body.talked_since))
            rec = await fetch_one(conn, q, p=APP_PROVIDER, c=call_id)
        await execute(conn, "UPDATE phone_device SET last_seen_at = now() WHERE line_id = :l", l=line["id"])
        return _reply(rec, await _rules(conn, line))


# Ce qui peut suivre chaque état : un compte rendu tardif ou en double ne fait jamais reculer un SMS déjà parti.
NEXT: dict[str, tuple[str, ...]] = {
    "to_send": ("sent", "delivered", "prepared", "failed", "unknown", "cancelled"), "unknown": ("sent", "delivered", "failed"),
    "sent": ("delivered",), "prepared": (), "delivered": (), "failed": (),
}
# État de la ligne « notification » : seul « sent » veut dire parti.
NOTIFICATION = {"sent": "sent", "delivered": "sent", "prepared": "logged", "failed": "failed", "unknown": "logged", "cancelled": "cancelled"}


class StatusIn(BaseModel):
    recovery_id: UUID
    status: Literal["sent", "delivered", "prepared", "failed", "unknown", "cancelled"]
    error: str | None = Field(default=None, max_length=200)


@device_router.post("/status")
async def report_status(body: StatusIn, ep: dict = Depends(current_phone)) -> dict:
    """Ce qui est vraiment arrivé au SMS confié au téléphone."""
    async with tx(tenant_id=ep["tenant_id"]) as conn:
        line = await _open(conn, ep)
        rec = await fetch_one(conn, "SELECT r.id, r.phone_status, r.notification_id FROM missed_call_recovery r JOIN call c ON c.id = r.call_id"
                                    " WHERE r.id = :r AND c.line_id = :l FOR UPDATE OF r", r=body.recovery_id, l=line["id"])
        if not rec:
            raise api_error(404, "not_found", "Appel introuvable.")
        if body.status not in NEXT.get(rec["phone_status"] or "", ()):
            return {"ok": True, "status": rec["phone_status"]}
        error = body.error if body.status in ("failed", "unknown") else None
        await execute(conn, "UPDATE notification SET status = :s, sent_at = CASE WHEN :s = 'sent' THEN coalesce(sent_at, now()) ELSE sent_at END,"
                            " attempts = attempts + 1, last_error = :e WHERE id = :n", s=NOTIFICATION[body.status], e=error, n=rec["notification_id"])
        if body.status == "cancelled":
            # Le professionnel a eu l'appelant en ligne pendant que le SMS attendait : il n'est jamais parti.
            await execute(conn, "UPDATE missed_call_recovery SET decision = 'not_sent', reason = 'called_back', phone_status = NULL, phone_status_at = now() WHERE id = :r", r=rec["id"])
        else:
            await execute(conn, "UPDATE missed_call_recovery SET phone_status = :s, phone_status_at = now(), phone_error = :e WHERE id = :r",
                          s=body.status, e=error, r=rec["id"])
    return {"ok": True, "status": body.status}
