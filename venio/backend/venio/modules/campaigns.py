"""Veanio Growth : écrire à un groupe de clients, en respectant leur choix, et mesurer ce que cela rapporte.

Règles appliquées par le serveur, jamais par l'écran :
- jamais vers quelqu'un qui a refusé (lien STOP, fiche client, refus de SMS) ;
- seulement si la personne a donné son accord, ou si elle est déjà venue (services similaires), et le motif est noté ;
- un lien pour refuser dans chaque message ;
- SMS : de 10 h à 19 h, ni dimanche ni jour férié ;
- pas plus d'un message commercial par personne tous les 14 jours.
Tant que VENIO_CAMPAIGNS_OPEN vaut false, seule l'équipe Veanio peut envoyer (règles à faire relire par un juriste).
"""
from __future__ import annotations

import base64
import hmac
from datetime import datetime, time, timedelta, timezone
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, set_tenant, tx
from ..deps import Auth, require_role, staff_role_for
from ..errors import api_error
from ..ratelimit import limit
from ..scheduling.holidays import is_holiday
from ..security import signed_token
from ..telephony import phone
from ..telephony.sms import economical, segments
from ..words import chez
from . import clients, inbox, lots, message_templates

router = APIRouter(prefix="/api/campaigns", tags=["campagnes"])
public_router = APIRouter(prefix="/api/public/refus", tags=["public"])
admin = require_role("admin")
QUIET_DAYS, RESULT_DAYS, MAX_RECIPIENTS = 14, 14, 500
GROUPS = {
    "inactifs": ("Pas revenus", "Dernière visite il y a plus de 3 mois, rien de prévu"),
    "une_visite": ("Venus une seule fois", "Une visite, jamais revenus depuis 3 semaines"),
    "fideles": ("Clients fidèles", "3 visites ou plus"),
    "favoris": ("Mes favoris", "Clients marqués d'une étoile"),
    "nouveaux": ("Nouveaux clients", "Première venue depuis moins de 30 jours"),
    "tous": ("Tous les clients déjà venus", "Au moins une visite"),
}
WHERE = {
    "inactifs": clients.SEGMENTS["inactifs"], "une_visite": "visits = 1 AND next_visit IS NULL AND last_visit < now() - interval '21 days'",
    "fideles": clients.SEGMENTS["fideles"], "favoris": "favorite", "nouveaux": "first_visit > now() - interval '30 days'", "tous": "visits > 0",
}
IDEAS = {
    "inactifs": "Bonjour {prenom}, cela fait un moment ! Un créneau vous attend chez {entreprise} : {lien}",
    "une_visite": "Bonjour {prenom}, merci d'être venu chez {entreprise}. Envie de revenir ? Choisissez votre créneau : {lien}",
    "fideles": "Bonjour {prenom}, merci de votre fidélité ! Réservez votre prochain rendez-vous chez {entreprise} : {lien}",
    "favoris": "Bonjour {prenom}, de nouveaux créneaux viennent d'ouvrir chez {entreprise} : {lien}",
    "nouveaux": "Bonjour {prenom}, ravi de vous avoir reçu chez {entreprise}. À très vite : {lien}",
    "tous": "Bonjour {prenom}, les prochains créneaux de {entreprise} sont en ligne : {lien}",
}


async def is_open(auth: Auth) -> bool:
    if get_settings().campaigns_open:
        return True
    async with tx() as conn:
        return bool(await staff_role_for(conn, auth.user_id, auth.email))


async def _audience(conn, channel: str, segment: str, service_id: UUID | None) -> dict[str, Any]:
    """Destinataires permis, et raisons pour lesquelles les autres sont écartés."""
    rows = await fetch_all(
        conn, f"""{clients.STATS} SELECT f.id, f.first_name, f.last_name, f.email, f.phone, f.visits FROM fiche f WHERE {WHERE[segment]}
          AND (CAST(:s AS uuid) IS NULL OR EXISTS (SELECT 1 FROM contact c JOIN case_file cf ON cf.contact_id = c.id JOIN booking b ON b.case_file_id = cf.id
                 WHERE c.client_id = f.id AND b.service_id = :s AND b.status IN ('confirmed', 'completed') AND b.starts_at < now()))
          ORDER BY f.last_seen DESC""", s=service_id)
    choices = {r["address"]: r["granted"] for r in await fetch_all(conn, "SELECT address, granted FROM marketing_choice WHERE channel = :c", c=channel)}
    stopped = {r["number"] for r in await fetch_all(conn, "SELECT number FROM phone_exclusion WHERE kind = 'opt_out'")} if channel == "sms" else set()
    recent = {r["client_id"] for r in await fetch_all(conn, "SELECT DISTINCT client_id FROM campaign_recipient WHERE created_at > now() - make_interval(days => :d)", d=QUIET_DAYS)}
    ok, out, seen = [], {"sans_coordonnee": 0, "refus": 0, "deja_contacte": 0, "sans_accord": 0}, set()
    for r in rows:
        address = phone.normalize(r["phone"]) if channel == "sms" else (r["email"] or "").lower() or None
        if not address or (channel == "sms" and not phone.is_fr_mobile(address)):
            out["sans_coordonnee"] += 1
        elif choices.get(address) is False or address in stopped:
            out["refus"] += 1
        elif r["id"] in recent or address in seen:
            out["deja_contacte"] += 1
        elif not choices.get(address) and r["visits"] < 1:
            out["sans_accord"] += 1
        else:
            seen.add(address)
            ok.append({**r, "address": address, "basis": "accord" if choices.get(address) else "client_existant"})
    return {"ok": ok[:MAX_RECIPIENTS], "excluded": out, "capped": len(ok) > MAX_RECIPIENTS}


DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"


def stop_code(slug: str, channel: str, address: str) -> str:
    """Code court (chaque caractère d'un SMS compte), signé : on ne peut refuser que pour l'adresse qui a reçu le message."""
    if channel == "sms":
        n, body = int(address.lstrip("+")), ""
        while n:
            n, r = divmod(n, 36)
            body = DIGITS[r] + body
        value = f"s{body}"
    else:
        value = "e" + base64.urlsafe_b64encode(address.encode()).decode().rstrip("=")
    return f"{value}.{_signature(slug, value)}"


def _signature(slug: str, value: str) -> str:
    return signed_token(get_settings().secret_key, f"refus:{slug}", value).rpartition(".")[2][:14]


def read_code(slug: str, code: str) -> tuple[str, str] | None:
    value, _, sig = code.rpartition(".")
    if len(value) < 2 or not hmac.compare_digest(sig.encode(), _signature(slug, value).encode()):
        return None
    if value[0] == "s":
        return "sms", f"+{int(value[1:], 36)}"
    return "email", base64.urlsafe_b64decode(value[1:] + "=" * (-len(value[1:]) % 4)).decode()


def stop_url(slug: str, channel: str, address: str) -> str:
    return f"{get_settings().public_base_url}/s/{slug}/{stop_code(slug, channel, address)}"


def next_window(now: datetime, tz: str, country: str | None) -> datetime:
    """Prochain moment permis pour un SMS commercial."""
    local = now.astimezone(ZoneInfo(tz))
    for i in range(12):
        day = local.date() + timedelta(days=i)
        if day.isoweekday() == 7 or is_holiday(country, day):
            continue
        start, end = (datetime.combine(day, time(h), ZoneInfo(tz)) for h in (10, 19))
        if local < end:
            return max(local, start).astimezone(timezone.utc)
    return now


def _compose(body: str, r: dict, t: dict, channel: str) -> str:
    link = f"{get_settings().public_base_url}/r/{t['slug']}"
    text = message_templates.fill(message_templates.with_link(body), {"prenom": r["first_name"], "nom": r["last_name"], "entreprise": t["name"], "lien": link}).replace("chez Chez ", "chez ")
    stop = stop_url(t["slug"], channel, r["address"])
    return economical(f"{text} STOP : {stop}") if channel == "sms" else f"{text}\n\n— {t['name']}\n\nVous recevez ce message car vous êtes déjà venu {chez(t['name'])}. Ne plus en recevoir : {stop}"


class CampaignIn(BaseModel):
    name: str = Field(default="", max_length=80)
    channel: Literal["email", "sms"]
    segment: Literal["inactifs", "une_visite", "fideles", "favoris", "nouveaux", "tous"]
    service_id: UUID | None = None
    subject: str = Field(default="", max_length=120)
    body: str = Field(min_length=1, max_length=1200)
    when: datetime | None = None   # None : maintenant

    @field_validator("body")
    @classmethod
    def _variables(cls, v: str) -> str:
        return message_templates._check(v)


def departure(body: CampaignIn, t: dict) -> datetime:
    """Heure de départ : maintenant ou à la date choisie, repoussée au prochain moment permis pour un SMS."""
    now = datetime.now(timezone.utc)
    at = now
    if body.when:
        if body.when.tzinfo is None or not now - timedelta(minutes=5) <= body.when <= now + timedelta(days=60):
            raise api_error(422, "invalid_date", "Choisissez une date dans les 60 prochains jours.")
        at = max(now, body.when.astimezone(timezone.utc))
    return next_window(at, t["timezone"], t["holidays_country"]) if body.channel == "sms" else at


async def _tenant(conn, auth: Auth) -> dict:
    return await fetch_one(conn, "SELECT id, name, slug, timezone, holidays_country FROM tenant WHERE id = :t", t=auth.tenant_id)


@router.get("")
async def read(auth: Auth = Depends(admin)) -> dict:
    """Groupes avec leur taille, campagnes passées et leurs résultats."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        sizes = await fetch_one(conn, f"{clients.STATS} SELECT " + ", ".join(f"count(*) FILTER (WHERE {w})::int AS {k}" for k, w in WHERE.items()) + " FROM fiche")
        rows = await fetch_all(conn, "SELECT id, name, channel, segment, subject, body, status, scheduled_for, recipients, credits, sent_at FROM campaign ORDER BY created_at DESC LIMIT 50")
        results = {r["id"]: r for r in await fetch_all(
            conn, "SELECT c.id, count(DISTINCT cr.client_id) FILTER (WHERE n.status = 'sent')::int AS sent, count(DISTINCT cr.client_id) FILTER (WHERE n.status = 'failed')::int AS failed,"
                  " count(DISTINCT b.id)::int AS bookings, count(DISTINCT cr.client_id) FILTER (WHERE b.id IS NOT NULL)::int AS clients FROM campaign c"
                  " JOIN campaign_recipient cr ON cr.campaign_id = c.id LEFT JOIN notification n ON n.id = cr.notification_id"
                  " LEFT JOIN contact ct ON ct.client_id = cr.client_id LEFT JOIN case_file cf ON cf.contact_id = ct.id"
                  " LEFT JOIN booking b ON b.case_file_id = cf.id AND b.status IN ('confirmed', 'completed') AND b.created_at > coalesce(n.sent_at, n.scheduled_for)"
                  "   AND b.created_at < coalesce(n.sent_at, n.scheduled_for) + make_interval(days => :d) GROUP BY c.id", d=RESULT_DAYS)}
        services = await fetch_all(conn, "SELECT id, name FROM service WHERE is_active ORDER BY created_at")
    return {"open": await is_open(auth), "sms_ready": get_settings().paid_sending_enabled, "result_days": RESULT_DAYS,
            "groups": [{"key": k, "label": a, "help": b, "count": sizes[k], "idea": IDEAS[k]} for k, (a, b) in GROUPS.items()],
            "services": [{"id": str(s["id"]), "name": s["name"]} for s in services],
            "campaigns": [{**{k: clients._iso(v) for k, v in r.items()}, "group": GROUPS[r["segment"]][0] if r["segment"] in GROUPS else r["segment"],
                           "result": {k: v for k, v in results.get(r["id"], {"sent": 0, "failed": 0, "bookings": 0, "clients": 0}).items() if k != "id"}} for r in rows]}


@router.post("/preview")
async def preview(body: CampaignIn, auth: Auth = Depends(admin)) -> dict:
    """Ce que recevra le premier client, combien de personnes, combien de crédits. Rien n'est envoyé."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        t, a = await _tenant(conn, auth), await _audience(conn, body.channel, body.segment, body.service_id)
    first = a["ok"][0] if a["ok"] else {"first_name": "Camille", "last_name": "Martin", "address": "+33600000000" if body.channel == "sms" else "client@exemple.fr"}
    texts = [_compose(body.body, r, t, body.channel) for r in a["ok"]] if body.channel == "sms" else []
    return {"recipients": len(a["ok"]), "excluded": a["excluded"], "capped": a["capped"], "text": _compose(body.body, first, t, body.channel), "to": first["first_name"],
            "names": [clients.fullname(r) for r in a["ok"][:8]], "segments": segments(_compose(body.body, first, t, "sms"))["segments"] if body.channel == "sms" else None,
            "credits": sum(segments(x)["segments"] for x in texts) if texts else 0,
            "when": departure(body, t).isoformat() if body.channel == "sms" or body.when else None}



class SendIn(CampaignIn):
    expected: int = Field(ge=1, le=MAX_RECIPIENTS)   # nombre affiché à l'écran : s'il a changé, on redemande


@router.post("/send", status_code=201, dependencies=[Depends(limit("campaign", 10, 3600))])
async def send(body: SendIn, auth: Auth = Depends(admin)) -> dict:
    if not await is_open(auth):
        raise api_error(403, "campaigns_closed", "Les campagnes ouvriront bientôt. Vous pouvez déjà préparer la vôtre.")
    if body.channel == "email" and not body.subject.strip():
        raise api_error(422, "subject_required", "Donnez un objet à votre e-mail.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        await execute(conn, "SELECT pg_advisory_xact_lock(hashtextextended(:k, 0))", k=f"campagne:{auth.tenant_id}")   # deux envois simultanés : le second voit le premier
        t, a = await _tenant(conn, auth), await _audience(conn, body.channel, body.segment, body.service_id)
        if len(a["ok"]) != body.expected:
            raise api_error(409, "audience_changed", f"Le groupe a changé : {len(a['ok'])} destinataire(s) maintenant. Vérifiez l'aperçu puis confirmez.")
        when = departure(body, t)
        label = GROUPS[body.segment][0]
        c = await fetch_one(conn, "INSERT INTO campaign (tenant_id, name, channel, segment, service_id, subject, body, status, scheduled_for, recipients, created_by, sent_at)"
                                  " VALUES (:t, :n, :c, :s, :sv, :su, :b, 'sent', :w, :r, :u, now()) RETURNING id",
                            t=auth.tenant_id, n=body.name.strip() or label, c=body.channel, s=body.segment, sv=body.service_id, su=body.subject.strip() or None, b=body.body, w=when,
                            r=len(a["ok"]), u=auth.user_id)
        credits = 0
        for r in a["ok"]:
            text = _compose(body.body, r, t, body.channel)
            nid = await inbox.send_message(conn, auth.tenant_id, channel=body.channel, to=r["address"], body=text, subject=body.subject.strip() or None, key="campaign", when=when)
            credits += segments(text)["segments"] if body.channel == "sms" else 0
            await execute(conn, "INSERT INTO campaign_recipient (campaign_id, tenant_id, client_id, notification_id, basis) VALUES (:c, :t, :k, :n, :b)",
                          c=c["id"], t=auth.tenant_id, k=r["id"], n=nid, b=r["basis"])
        await execute(conn, "UPDATE campaign SET credits = :x WHERE id = :c", x=credits, c=c["id"])
        await clients._audit(conn, auth, "campaign.send", c["id"], {"destinataires": len(a["ok"]), "canal": body.channel})
    return {"id": str(c["id"]), "recipients": len(a["ok"]), "scheduled_for": when.isoformat()}


@router.post("/{campaign_id}/cancel")
async def cancel(campaign_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Arrête les messages pas encore partis ; leurs crédits SMS sont rendus."""
    from ..telephony.service import refund_credits
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        rows = await fetch_all(conn, "UPDATE notification SET status = 'cancelled' WHERE status = 'scheduled' AND id IN"
                                     " (SELECT notification_id FROM campaign_recipient WHERE campaign_id = :c) RETURNING *", c=campaign_id)
        for n in rows:
            await refund_credits(conn, n)
        if rows:
            await execute(conn, "UPDATE campaign SET status = 'cancelled' WHERE id = :c", c=campaign_id)
    return {"cancelled": len(rows)}


# ----------------------------------------------------------------------------- choix du client

async def _choice(slug: str, token: str) -> tuple[UUID, str, str, str]:
    found = read_code(slug, token)
    async with tx(public_slug=slug) as conn:
        t = await fetch_one(conn, "SELECT id, name FROM tenant WHERE slug = :s", s=slug)
    if not found or not t:
        raise api_error(404, "not_found", "Ce lien n'est plus valable.")
    channel, address = found
    return t["id"], t["name"], channel, address


@public_router.get("/{slug}/{token}", dependencies=[Depends(limit("refus", 60, 600))])
async def read_choice(slug: str, token: str) -> dict:
    tenant_id, name, channel, address = await _choice(slug, token)
    async with tx(tenant_id=tenant_id) as conn:
        r = await fetch_one(conn, "SELECT granted FROM marketing_choice WHERE channel = :c AND address = :a", c=channel, a=address)
    shown = phone.mask(address) if channel == "sms" else f"{address[:2]}•••{address[address.find('@'):]}"
    return {"business": name, "channel": channel, "address": shown, "stopped": bool(r and not r["granted"])}


class ChoiceIn(BaseModel):
    stop: bool


@public_router.post("/{slug}/{token}", dependencies=[Depends(limit("refus", 30, 600))])
async def save_choice(slug: str, token: str, body: ChoiceIn) -> dict:
    """Refus en un geste, sans compte. Les messages liés à un rendez-vous continuent ; les offres s'arrêtent."""
    tenant_id, _, channel, address = await _choice(slug, token)
    async with tx() as conn:
        await set_tenant(conn, tenant_id)
        await set_choice(conn, tenant_id, channel, address, not body.stop, "lien_stop")
    return {"stopped": body.stop}


async def set_choice(conn, tenant_id, channel: str, address: str, granted: bool, source: str) -> None:
    await execute(conn, "INSERT INTO marketing_choice (tenant_id, channel, address, granted, source) VALUES (:t, :c, :a, :g, :s)"
                        " ON CONFLICT (tenant_id, channel, address) DO UPDATE SET granted = :g, source = :s, at = now()", t=tenant_id, c=channel, a=address, g=granted, s=source)
    if not granted:
        from ..telephony.service import refund_credits
        for n in await fetch_all(conn, "UPDATE notification SET status = 'cancelled' WHERE status = 'scheduled' AND template_key = 'campaign' AND channel = :c AND lower(to_address) = :a RETURNING *",
                                 c=channel, a=address):
            await refund_credits(conn, n)   # sans effet pour un e-mail
