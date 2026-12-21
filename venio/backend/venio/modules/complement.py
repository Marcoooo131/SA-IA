"""Veanio en complément de Planity (ou d'un autre outil de réservation).

- Mode complément : la page publique renvoie vers l'outil de réservation du pro, Veanio garde les SMS
  (appels manqués, relances), la fidélité et les avis.
- Import des réservations : le pro transfère automatiquement les emails de réservation vers son adresse
  personnelle de réception ; Brevo les reçoit (sous-domaine délégué) et les poste au webhook ci-dessous.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import re
import secrets
from datetime import datetime, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Auth, Staff, current_auth, require_role, require_staff
from ..errors import api_error
from ..ratelimit import limit
from ..telephony.phone import normalize
from . import mail_parse

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/complement", tags=["complément Planity"])
public_router = APIRouter(prefix="/api/public/inbound", tags=["public"])
crm_router = APIRouter(prefix="/api/crm/inbound", tags=["back-office"])
admin = require_role("admin")
URL_RE = re.compile(r"^https://[^\s\"'<>]{4,490}$")
TOKEN_RE = re.compile(r"^(?:planity[-.+])?([a-z0-9]{10,40})$")


def complement_of(settings: dict | None) -> dict[str, Any]:
    c = (settings or {}).get("complement") or {}
    return {"enabled": bool(c.get("enabled")), "provider": c.get("provider") or "Planity", "booking_url": c.get("booking_url") or None}


def address_for(token: str) -> str | None:
    domain = get_settings().inbound_domain.strip().lower()
    return f"planity-{token}@{domain}" if domain else None


async def _ensure_address(conn, tenant_id) -> str:
    row = await fetch_one(conn, "SELECT token FROM inbound_address")
    if row:
        return row["token"]
    token = "".join(secrets.choice("abcdefghijkmnpqrstuvwxyz23456789") for _ in range(16))
    await execute(conn, "INSERT INTO inbound_address (tenant_id, token) VALUES (:t, :k)", t=tenant_id, k=token)
    return token


# ----------------------------------------------------------------------------- espace pro

@router.get("")
async def get_complement(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=auth.tenant_id)
        cfg = complement_of(t["settings"])
        token = await _ensure_address(conn, auth.tenant_id) if cfg["enabled"] else None
        recent = await fetch_all(conn, "SELECT id, received_at, sender, subject, outcome, detail FROM inbound_email"
                                       " ORDER BY received_at DESC LIMIT 15")
        counts = await fetch_one(conn, "SELECT count(*) FILTER (WHERE starts_at >= now() AND status = 'confirmed') AS upcoming,"
                                       " count(*) AS total FROM external_booking")
    return {**cfg, "inbound_address": address_for(token) if token else None,
            "inbound_ready": bool(get_settings().inbound_domain), "counts": counts,
            "recent": [{**r, "id": str(r["id"])} for r in recent]}


class ComplementIn(BaseModel):
    enabled: bool
    provider: str = Field(default="Planity", min_length=2, max_length=40)
    booking_url: str | None = Field(default=None, max_length=500)


@router.put("")
async def put_complement(body: ComplementIn, auth: Auth = Depends(admin)) -> dict:
    url = (body.booking_url or "").strip() or None
    if url and not url.startswith("http"):
        url = "https://" + url
    if url and not URL_RE.match(url):
        raise api_error(422, "invalid_url", "Adresse de réservation invalide (https://… attendu).")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        cfg = {"enabled": body.enabled, "provider": body.provider.strip(), "booking_url": url}
        await execute(conn, "UPDATE tenant SET settings = settings || jsonb_build_object('complement', CAST(:c AS jsonb)) WHERE id = :t",
                      c=j(cfg), t=auth.tenant_id)
    return await get_complement(auth)


@router.delete("/bookings/{booking_id}")
async def delete_external(booking_id: UUID, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await execute(conn, "DELETE FROM external_booking WHERE id = :i", i=booking_id)
    return {"ok": True}


async def external_rows(conn, start: datetime, end: datetime, *, confirmed_only: bool = False) -> list[dict]:
    """Rendez-vous importés, au même format que les rendez-vous Veanio (agenda, tableau de bord)."""
    # Tant que la migration 0027 n'est pas passée, l'agenda fonctionne sans les rendez-vous importés.
    if not (await fetch_one(conn, "SELECT to_regclass('external_booking') IS NOT NULL AS ok"))["ok"]:
        return []
    rows = await fetch_all(
        conn,
        "SELECT id, starts_at, starts_at + interval '30 minutes' AS ends_at, status, NULL::uuid AS case_file_id,"
        " coalesce(service_name, 'Rendez-vous') AS service_name, NULL AS meeting_type, first_name, last_name, phone,"
        " NULL AS summary, initcap(source) AS resource_name, source FROM external_booking"
        " WHERE starts_at >= :a AND starts_at < :b" + (" AND status = 'confirmed'" if confirmed_only else "") + " ORDER BY starts_at",
        a=start, b=end,
    )
    return [{**r, "id": str(r["id"]), "status": "cancelled" if r["status"] == "cancelled" else "confirmed"} for r in rows]


# ----------------------------------------------------------------------------- réception des emails

def _recipient_tokens(item: dict) -> list[str]:
    domain = get_settings().inbound_domain.strip().lower()
    out = []
    for key in ("Recipients", "To", "Cc"):
        for box in item.get(key) or []:
            address = (box.get("Address") if isinstance(box, dict) else str(box) or "").lower().strip()
            local, _, dom = address.partition("@")
            m = TOKEN_RE.match(local)
            if m and (not domain or dom == domain):
                out.append(m.group(1))
    return out


async def _upsert_contact(conn, tenant_id, p: mail_parse.Parsed, phone: str | None) -> Any:
    if not phone and not p.email:
        return None
    row = await fetch_one(
        conn, "SELECT id FROM contact WHERE deleted_at IS NULL AND ((CAST(:e AS text) IS NOT NULL AND lower(email) = lower(:e))"
              " OR (CAST(:p AS text) IS NOT NULL AND phone = :p)) ORDER BY created_at LIMIT 1", e=p.email, p=phone)
    if row:
        return row["id"]
    row = await fetch_one(conn, "INSERT INTO contact (tenant_id, first_name, last_name, email, phone) VALUES (:t, :f, :l, :e, :p)"
                                " RETURNING id", t=tenant_id, f=p.first_name, l=p.last_name, e=p.email, p=phone)
    return row["id"]


def _ref(p: mail_parse.Parsed) -> str:
    who = mail_parse._fold(f"{p.first_name} {p.last_name or ''}").strip()
    return hashlib.sha256(f"{who}|{p.starts_at.isoformat()}".encode()).hexdigest()[:40]


async def process_email(tenant_id, item: dict, now: datetime | None = None) -> str:
    now = now or datetime.now(timezone.utc)
    sender_box = item.get("From") or {}
    sender = (sender_box.get("Address") if isinstance(sender_box, dict) else str(sender_box)) or ""
    subject = (item.get("Subject") or "")[:300]
    body = item.get("RawTextBody") or item.get("ExtractedMarkdownMessage") or ""
    if not body.strip() and item.get("RawHtmlBody"):
        body = mail_parse.html_to_text(item["RawHtmlBody"])
    body = body[:60_000]

    async with tx(tenant_id=tenant_id) as conn:
        t = await fetch_one(conn, "SELECT timezone FROM tenant WHERE id = :t", t=tenant_id)
        tz = ZoneInfo(t["timezone"])

        async def journal(outcome: str, detail: str | None = None, booking_id=None) -> str:
            await execute(conn, "INSERT INTO inbound_email (tenant_id, sender, subject, outcome, detail, external_booking_id)"
                                " VALUES (:t, :s, :su, :o, :d, :b)",
                          t=tenant_id, s=sender[:200], su=subject, o=outcome, d=(detail or None) and detail[:600], b=booking_id)
            return outcome

        confirm = mail_parse.gmail_confirmation(sender, subject, body)
        if confirm:
            return await journal("gmail_confirmation", confirm)

        p = mail_parse.parse_booking(subject, body, tz, now)
        if not p.starts_at:
            return await journal("unreadable", "Date du rendez-vous introuvable dans l'email.")
        phone = normalize(p.phone) if p.phone else None
        ref = _ref(p)
        label = f"{p.first_name} {p.last_name or ''}".strip() + f", {p.starts_at.astimezone(tz).strftime('%d/%m/%Y %H:%M')}"

        if p.kind == "cancel":
            row = await fetch_one(conn, "UPDATE external_booking SET status = 'cancelled', updated_at = now() WHERE external_ref = :r"
                                        " RETURNING id", r=ref)
            if not row:
                return await journal("ignored", f"Annulation reçue pour un rendez-vous inconnu ({label}).")
            return await journal("cancelled", f"Rendez-vous annulé : {label}.", row["id"])

        contact_id = await _upsert_contact(conn, tenant_id, p, phone)
        row = await fetch_one(
            conn,
            "INSERT INTO external_booking (tenant_id, source, external_ref, starts_at, first_name, last_name, phone, email,"
            " service_name, contact_id) VALUES (:t, 'planity', :r, :s, :f, :l, :p, :e, :sv, :c)"
            " ON CONFLICT (tenant_id, external_ref) DO UPDATE SET status = 'confirmed', updated_at = now(),"
            " phone = coalesce(EXCLUDED.phone, external_booking.phone), service_name = coalesce(EXCLUDED.service_name, external_booking.service_name)"
            " RETURNING id, (xmax = 0) AS inserted",
            t=tenant_id, r=ref, s=p.starts_at, f=p.first_name, l=p.last_name, p=phone, e=p.email, sv=p.service, c=contact_id,
        )
        if row["inserted"]:
            from .push import send_devices
            try:
                await send_devices(conn, "Nouveau rendez-vous Planity", label + (f" · {p.service}" if p.service else ""))
            except Exception:  # noqa: BLE001 — la notification ne doit pas empêcher l'import
                log.exception("notification Planity non envoyée")
        return await journal("imported", f"Rendez-vous ajouté : {label}" + (f" · {p.service}" if p.service else "") + ".", row["id"])


@public_router.post("/brevo", dependencies=[Depends(limit("inbound_mail", 600, 600))])
async def inbound_brevo(request: Request, key: str = Query(default="", max_length=200)) -> dict:
    secret = get_settings().inbound_secret
    if not secret or not hmac.compare_digest(key, secret):
        raise api_error(403, "forbidden", "Clé invalide.")
    try:
        payload = await request.json()
    except Exception:  # noqa: BLE001
        raise api_error(400, "invalid_json", "Contenu illisible.") from None
    items = payload.get("items") if isinstance(payload, dict) else None
    done = 0
    for item in (items or [])[:50]:
        if not isinstance(item, dict):
            continue
        for token in _recipient_tokens(item)[:3]:
            async with tx() as conn:
                tenant = await fetch_one(conn, "SELECT inbound_tenant_by_token(:k) AS t", k=token)
            if not tenant or not tenant["t"]:
                continue
            try:
                await process_email(tenant["t"], item)
                done += 1
            except Exception:  # noqa: BLE001 — un email illisible ne doit pas bloquer les autres
                log.exception("Email entrant non traité")
            break
    return {"processed": done}


# ----------------------------------------------------------------------------- back-office : mise en service

@crm_router.post("/setup")
async def setup_inbound(staff: Staff = Depends(require_staff("admin"))) -> dict:
    """Crée chez Brevo le webhook de réception (une fois les enregistrements MX du sous-domaine en place)."""
    s = get_settings()
    if not (s.inbound_domain and s.inbound_secret and s.brevo_api_key):
        raise api_error(422, "not_configured", "Renseignez VENIO_INBOUND_DOMAIN, VENIO_INBOUND_SECRET et VENIO_BREVO_API_KEY sur Render.")
    url = f"{s.public_base_url.rstrip('/')}/api/public/inbound/brevo?key={s.inbound_secret}"
    r = httpx.post("https://api.brevo.com/v3/webhooks", timeout=20,
                   headers={"api-key": s.brevo_api_key, "accept": "application/json"},
                   json={"type": "inbound", "events": ["inboundEmailProcessed"], "url": url, "domain": s.inbound_domain,
                         "description": "Veanio : emails de réservation transférés"})
    if r.status_code >= 300:
        raise api_error(502, "brevo_error", f"Brevo a refusé : {r.text[:300]}")
    return {"ok": True, "domain": s.inbound_domain, "webhook": r.json()}


@crm_router.get("/status")
async def inbound_status(staff: Staff = Depends(require_staff("viewer"))) -> dict:
    s = get_settings()
    return {"domain": s.inbound_domain or None, "secret_set": bool(s.inbound_secret), "brevo": bool(s.brevo_api_key)}

