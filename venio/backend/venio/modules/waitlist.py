"""Liste d'attente : un visiteur qui ne trouve pas de créneau s'inscrit ; dès qu'un rendez-vous est annulé,
les premiers inscrits reçoivent un e-mail « un créneau s'est libéré ». Premier arrivé, premier servi."""
from __future__ import annotations

import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel, EmailStr, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..ratelimit import limit
from ..langues import day_time, lang_of, site_url
from ..security import new_token, token_hash
from ..telephony.phone import normalize
from ..words import chez

router = APIRouter(prefix="/api/waitlist", tags=["liste d'attente"])
public_router = APIRouter(prefix="/api/public", tags=["public"])
member = require_role("member")
NOTIFY_PER_SLOT = 10
COOLDOWN = timedelta(hours=6)


def leave_token(entry_id: UUID | str) -> str:
    sig = hmac.new(get_settings().secret_key.encode(), f"waitlist:{entry_id}".encode(), hashlib.sha256).hexdigest()[:20]
    return f"{entry_id}.{sig}"


def _check(token: str) -> UUID:
    entry_id, _, sig = token.partition(".")
    try:
        uid = UUID(entry_id)
    except ValueError:
        raise api_error(404, "not_found", "Lien invalide.")
    if not hmac.compare_digest(leave_token(uid), token):
        raise api_error(404, "not_found", "Lien invalide.")
    return uid


class JoinIn(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)
    service_key: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=500)
    accept_privacy: bool


@public_router.post("/{slug}/waitlist", status_code=201, dependencies=[Depends(limit("waitlist", 10, 3600))])
async def join(slug: str, body: JoinIn, background: BackgroundTasks) -> dict:
    from . import account_mail
    from .public import _tenant_or_404
    if not body.accept_privacy:
        raise api_error(422, "consent_required", "Merci d'accepter la politique de confidentialité.")
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        service = None
        if body.service_key:
            service = await fetch_one(conn, "SELECT id, name FROM service WHERE key = :k AND is_active", k=body.service_key)
        existing = await fetch_one(conn, "SELECT id FROM waitlist_entry WHERE email = :e AND status = 'active'"
                                         " AND coalesce(service_id::text, '') = coalesce(CAST(:s AS text), '')",
                                   e=str(body.email), s=str(service["id"]) if service else None)
        if existing:
            return {"ok": True, "already": True}
        row = await fetch_one(
            conn, "INSERT INTO waitlist_entry (tenant_id, service_id, first_name, email, phone, note, token_hash)"
                  " VALUES (:t, :s, :f, :e, :p, :n, :h) RETURNING id",
            t=tenant["id"], s=service["id"] if service else None, f=body.first_name.strip(), e=str(body.email),
            p=normalize(body.phone) if body.phone else None, n=(body.note or "").strip() or None, h=token_hash(new_token()))
    lang, first = lang_of(tenant), body.first_name.strip()
    stop = site_url(f"/r/{slug}/attente/{leave_token(row['id'])}", lang)
    if lang == "pt":
        what = f" para «{service['name']}»" if service else ""
        subject, text = f"Lista de espera — {tenant['name']}", (
            f"Olá {first},\n\nEstá na lista de espera de {tenant['name']}{what}. "
            f"Assim que houver uma vaga, avisamos por e-mail: o primeiro a marcar fica com ela.\n\n"
            f"Deixar de receber estes avisos: {stop}\n\n— {tenant['name']} (através do Veanio)")
    else:
        what = f" pour « {service['name']} »" if service else ""
        subject, text = f"Liste d'attente — {tenant['name']}", (
            f"Bonjour {first},\n\nVous êtes sur la liste d'attente de {tenant['name']}{what}. "
            f"Dès qu'un créneau se libère, nous vous prévenons par e-mail : le premier qui réserve obtient la place.\n\n"
            f"Ne plus être prévenu : {stop}\n\n— {tenant['name']} (via Veanio)")
    background.add_task(account_mail.send, str(body.email), subject, text)
    return {"ok": True}


async def add_known(auth: Auth, client: dict, note: str = "") -> None:
    """Le professionnel inscrit un client qui le lui a demandé, au téléphone par exemple. Aucun message ne part tant qu'une place ne se libère pas."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if await fetch_one(conn, "SELECT 1 FROM waitlist_entry WHERE lower(email::text) = lower(:e) AND status = 'active'", e=client["email"]):
            raise api_error(409, "already", "Cette personne est déjà en liste d'attente.")
        await execute(conn, "INSERT INTO waitlist_entry (tenant_id, first_name, email, phone, note, token_hash) VALUES (:t, :f, :e, :p, :n, :h)",
                      t=auth.tenant_id, f=client["first_name"], e=client["email"], p=normalize(client["phone"]) if client.get("phone") else None, n=note[:500] or None, h=token_hash(new_token()))


@public_router.post("/{slug}/waitlist/leave/{token}")
async def leave(slug: str, token: str) -> dict:
    from .public import _tenant_or_404
    entry_id = _check(token)
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        await execute(conn, "UPDATE waitlist_entry SET status = 'removed' WHERE id = :i AND status = 'active'", i=entry_id)
    return {"ok": True, "tenant_name": tenant["name"]}


async def on_slot_freed(conn, tenant_id: UUID, booking_id: UUID) -> int:
    """Rendez-vous annulé : prévient les premiers inscrits (même prestation ou sans préférence)."""
    try:
        async with conn.begin_nested():
            b = await fetch_one(conn, "SELECT starts_at, service_id FROM booking WHERE id = :b", b=booking_id)
            if not b or b["starts_at"] < datetime.now(timezone.utc) + timedelta(hours=2):
                return 0
            rows = await fetch_all(
                conn, "UPDATE waitlist_entry SET notified_count = notified_count + 1, last_notified_at = now(), last_slot_at = :at"
                      " WHERE id IN (SELECT id FROM waitlist_entry WHERE status = 'active' AND expires_at > now()"
                      "   AND (service_id IS NULL OR service_id = :s)"
                      "   AND (last_notified_at IS NULL OR last_notified_at < now() - make_interval(hours => :c))"
                      "   ORDER BY created_at LIMIT :n FOR UPDATE SKIP LOCKED) RETURNING id",
                at=b["starts_at"], s=b["service_id"], c=int(COOLDOWN.total_seconds() // 3600), n=NOTIFY_PER_SLOT)
            for r in rows:
                await execute(conn, "INSERT INTO job (tenant_id, kind, ref_id) VALUES (:t, 'waitlist_notify', :r)",
                              t=tenant_id, r=r["id"])
            return len(rows)
    except Exception:  # noqa: BLE001 — table absente (migration 0022) : l'annulation se poursuit normalement
        return 0


async def send_notice(conn, entry_id: UUID) -> str:
    from . import account_mail
    e = await fetch_one(conn, "SELECT w.*, t.name AS tenant_name, t.slug, t.timezone, t.is_demo, t.settings FROM waitlist_entry w"
                              " JOIN tenant t ON t.id = w.tenant_id WHERE w.id = :i", i=entry_id)
    if not e or e["status"] != "active" or e["is_demo"]:
        return "skipped"
    lang = lang_of(e)
    when = day_time(e["last_slot_at"], e["timezone"], lang) if e["last_slot_at"] else ("em breve" if lang == "pt" else "bientôt")
    page, stop = site_url(f"/r/{e['slug']}", lang), site_url(f"/r/{e['slug']}/attente/{leave_token(e['id'])}", lang)
    if lang == "pt":
        await account_mail.send(
            e["email"], f"Abriu uma vaga em {e['tenant_name']}",
            f"Olá {e['first_name']},\n\nBoas notícias: abriu uma vaga em {e['tenant_name']}: {when}.\n\n"
            f"Marque já, o primeiro a confirmar fica com ela:\n{page}\n\n"
            f"Deixar de receber estes avisos: {stop}\n\n— {e['tenant_name']} (através do Veanio)")
        return "sent"
    await account_mail.send(
        e["email"], f"Un créneau s'est libéré {chez(e['tenant_name'])}",
        f"Bonjour {e['first_name']},\n\nBonne nouvelle : un créneau vient de se libérer {chez(e['tenant_name'])} le {when}.\n\n"
        f"Réservez vite, le premier qui confirme obtient la place :\n{page}\n\n"
        f"Ne plus être prévenu : {stop}\n\n— {e['tenant_name']} (via Veanio)")
    return "sent"


async def mark_booked(conn, email: str | None) -> None:
    if not email:
        return
    try:
        async with conn.begin_nested():
            await execute(conn, "UPDATE waitlist_entry SET status = 'booked' WHERE email = :e AND status = 'active'", e=email)
    except Exception:  # noqa: BLE001
        pass


@router.get("")
async def list_entries(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        rows = await fetch_all(
            conn, "SELECT w.id, w.first_name, w.email, w.phone, w.note, w.created_at, w.notified_count, w.last_notified_at,"
                  " s.name AS service FROM waitlist_entry w LEFT JOIN service s ON s.id = w.service_id"
                  " WHERE w.status = 'active' AND w.expires_at > now() ORDER BY w.created_at")
    return {"entries": [{k: (v.isoformat() if isinstance(v, datetime) else str(v) if k == "id" else v) for k, v in r.items()}
                        for r in rows]}


@router.delete("/{entry_id}")
async def remove(entry_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await execute(conn, "UPDATE waitlist_entry SET status = 'removed' WHERE id = :i", i=entry_id)
    return {"ok": True}
