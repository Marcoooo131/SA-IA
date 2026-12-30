"""Notifications : planification, rendu, envoi et file de tâches.

Chaque message est une ligne `notification` (historique complet) et une ligne `job`
(identifiant uniquement). Le worker prend les tâches dues avec SKIP LOCKED, puis traite
chaque message dans le contexte RLS de l'entreprise concernée.

Fournisseur "log" (par défaut) : le message est rendu et enregistré avec le statut « logged »,
il n'est PAS envoyé. Fournisseur "smtp" : envoi réel (Brevo, Scaleway TEM, Postmark… via SMTP).
Fournisseur "brevo" : envoi réel par l'API web de Brevo (HTTPS). À utiliser chez les hébergeurs qui
bloquent le SMTP sortant, comme l'offre gratuite de Render.

Les SMS sont facturés à l'unité : ils ne partent jamais tant que VENIO_PAID_SENDING_ENABLED vaut false
(valeur par défaut). Ils sont alors enregistrés avec le statut « logged », comme en mode test.
"""
from __future__ import annotations

import asyncio
import logging
import smtplib
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from email.message import EmailMessage
from email.utils import parseaddr
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..langues import Lang, country_of, day_time, lang_of, site_url
from ..security import signed_token
from ..telephony.phone import use_country
from ..telephony.sms import economical, segments as sms_segments
from . import alerts, promotions, staffing

log = logging.getLogger("venio.notifications")

MAX_ATTEMPTS = 5
MEETING_LABELS = {"on_site": "à votre adresse", "at_location": "dans nos locaux", "video": "en visio", "phone": "par téléphone"}
MEETING_LABELS_PT = {"on_site": "na sua morada", "at_location": "nas nossas instalações", "video": "por videochamada", "phone": "por telefone"}


def manage_url(tenant_slug: str, booking_id: UUID | str, lang: Lang = "fr") -> str:
    return site_url(f"/r/{tenant_slug}/rdv/{signed_token(get_settings().secret_key, 'manage', str(booking_id))}", lang)


def fr_datetime(dt: datetime, tz_name: str) -> str:
    return day_time(dt, tz_name)


async def _enqueue(conn: AsyncConnection, tenant_id, booking_id, contact_id, template_key: str, to: str | None,
                   when: datetime, channel: str = "email") -> None:
    if not to:
        return
    row = await fetch_one(
        conn,
        "INSERT INTO notification (tenant_id, booking_id, contact_id, channel, template_key, to_address, scheduled_for)"
        " VALUES (:t, :b, :c, :ch, :k, :to, :w) RETURNING id",
        t=tenant_id, b=booking_id, c=contact_id, ch=channel, k=template_key, to=to, w=when,
    )
    await execute(
        conn, "INSERT INTO job (tenant_id, kind, ref_id, run_at) VALUES (:t, 'send_notification', :r, :w)",
        t=tenant_id, r=row["id"], w=when,
    )


async def on_booking_confirmed(conn: AsyncConnection, tenant: dict, booking: dict, contact: dict) -> None:
    now = datetime.now(timezone.utc)
    await _enqueue(conn, tenant["id"], booking["id"], contact["id"], "client_confirmation", contact.get("email"), now)
    await _enqueue(conn, tenant["id"], booking["id"], None, "business_new_booking", tenant.get("notification_email"), now)
    await schedule_reminders(conn, tenant, booking, contact)
    from .push import queue_push
    await queue_push(conn, tenant["id"], booking["id"], tenant["timezone"], contact.get("first_name"))


async def sms_stopped(conn: AsyncConnection, number: str | None) -> bool:
    """La personne a demandé à ne plus recevoir de SMS de cette entreprise."""
    return bool(number and await fetch_one(conn, "SELECT 1 FROM phone_exclusion WHERE number = :n AND kind = 'opt_out'", n=number))


def sms_reminders_on(tenant_settings: dict | None) -> bool:
    """Le rappel par SMS part vraiment : activé par le professionnel, et envois payants ouverts sur la plateforme."""
    return bool((tenant_settings or {}).get("sms_reminders")) and get_settings().paid_sending_enabled and country_of(tenant_settings) == "FR"


REVIEW_DELAY = timedelta(hours=2)
REMINDERS = ("client_reminder", "client_reminder_sms", "client_review_request")
STOPPED, MUTED = "arrêté par vous", "sans_messages"   # message coupé à la main ; clients qui ne reçoivent ni rappel ni demande d'avis
RESCHEDULABLE = ("client_reminder", "client_review_request")


async def schedule_reminders(conn: AsyncConnection, tenant: dict, booking: dict, contact: dict) -> None:
    now = datetime.now(timezone.utc)
    settings_row = await fetch_one(conn, "SELECT settings, (SELECT client_id::text FROM contact WHERE id = :c) AS client FROM tenant WHERE id = :t", t=tenant["id"], c=contact["id"])
    chosen = (settings_row["settings"] if settings_row else None) or {}
    if settings_row and settings_row["client"] in chosen.get(MUTED, []):
        return
    # Un message coupé à la main ne revient pas quand le rendez-vous est déplacé.
    off = {r["template_key"] for r in await fetch_all(conn, "SELECT DISTINCT template_key FROM notification WHERE booking_id = :b AND status = 'cancelled' AND last_error = :s", b=booking["id"], s=STOPPED)}
    if chosen.get("auto_reminder") is False:
        off |= {"client_reminder", "client_reminder_sms"}
    if chosen.get("auto_review") is False:
        off.add("client_review_request")
    for template_key, before in (("client_reminder", timedelta(hours=24)),):
        when = booking["starts_at"] - before
        if when > now + timedelta(minutes=30) and template_key not in off:
            await _enqueue(conn, tenant["id"], booking["id"], contact["id"], template_key, contact.get("email"), when)
    # Rappel par SMS la veille, si le professionnel l'a activé (consomme des crédits SMS à l'envoi). C'est un message lié
    # au rendez-vous, sans contenu commercial : le client en est informé avant de réserver et peut l'arrêter à tout moment.
    if chosen.get("sms_reminders") and "client_reminder_sms" not in off and contact.get("phone") and country_of(settings_row) == "FR":
        from ..telephony.phone import normalize
        number = normalize(contact["phone"])
        when = booking["starts_at"] - timedelta(hours=24)
        if number and when > now + timedelta(minutes=30) and not await sms_stopped(conn, number):
            await _enqueue(conn, tenant["id"], booking["id"], contact["id"], "client_reminder_sms", number, when, channel="sms")
    # Demande d'avis, 2 heures après la fin du rendez-vous (sans effet si le rendez-vous est annulé ou non honoré).
    if "client_review_request" not in off:
        await _enqueue(conn, tenant["id"], booking["id"], contact["id"], "client_review_request", contact.get("email"),
                       _by_day(max(booking["ends_at"], now) + REVIEW_DELAY, tenant.get("timezone") or "Europe/Paris"))


def _by_day(at: datetime, tz_name: str) -> datetime:
    """Jamais la nuit : après 21 h, le lendemain à 10 h."""
    local = at.astimezone(ZoneInfo(tz_name))
    if 8 <= local.hour < 21:
        return at
    day = local.date() + timedelta(days=1 if local.hour >= 21 else 0)
    return datetime(day.year, day.month, day.day, 10, tzinfo=ZoneInfo(tz_name)).astimezone(timezone.utc)


async def cancel_pending(conn: AsyncConnection, booking_id: UUID, reminders_only: bool = False) -> None:
    """Annule les messages non encore envoyés. Un report n'annule que les rappels (recalculés ensuite) :
    la confirmation et l'alerte « nouvelle demande » partent quand même."""
    ids = await fetch_all(
        conn,
        "UPDATE notification SET status = 'cancelled' WHERE booking_id = :b AND status = 'scheduled'"
        " AND (NOT :ro OR template_key IN ('client_reminder', 'client_reminder_sms', 'client_review_request')) RETURNING id",
        b=booking_id, ro=reminders_only,
    )
    if ids:
        await execute(
            conn, "UPDATE job SET status = 'cancelled' WHERE kind = 'send_notification' AND ref_id = ANY(:ids) AND status = 'pending'",
            ids=[r["id"] for r in ids],
        )


async def on_booking_cancelled(conn: AsyncConnection, tenant: dict, booking: dict, contact: dict | None, by: str, notify: bool = True) -> None:
    await cancel_pending(conn, booking["id"])
    from .waitlist import on_slot_freed
    await on_slot_freed(conn, tenant["id"], booking["id"])
    now = datetime.now(timezone.utc)
    if contact and notify:   # le professionnel peut prévenir lui-même : aucun message ne part alors
        await _enqueue(conn, tenant["id"], booking["id"], contact["id"], "client_cancellation", contact.get("email"), now)
    if by == "client":
        await _enqueue(conn, tenant["id"], booking["id"], None, "business_cancellation", tenant.get("notification_email"), now)


async def on_booking_rescheduled(conn: AsyncConnection, tenant: dict, booking: dict, contact: dict | None) -> None:
    await cancel_pending(conn, booking["id"], reminders_only=True)
    if contact:
        now = datetime.now(timezone.utc)
        await _enqueue(conn, tenant["id"], booking["id"], contact["id"], "client_rescheduled", contact.get("email"), now)
        await schedule_reminders(conn, tenant, booking, contact)
    await _enqueue(conn, tenant["id"], booking["id"], None, "business_rescheduled", tenant.get("notification_email"),
                   datetime.now(timezone.utc))


# ----------------------------------------------------------------------------- rendu

def render(template_key: str, ctx: dict[str, Any]) -> tuple[str, str]:
    """Texte réécrit par le professionnel s'il existe, sinon le texte de Veanio. Le sujet ne change pas."""
    subject, body = _standard(template_key, ctx)
    if not ctx.get("custom"):
        return subject, body
    from .message_templates import fill, with_link
    t, b, c = ctx["tenant"], ctx["booking"], ctx.get("contact") or {}
    lang = lang_of(t)
    link = {"client_review_request": ctx.get("review_url"), "client_cancellation": site_url(f"/r/{t['slug']}", lang)}.get(template_key, ctx.get("manage_url", ""))
    text = fill(with_link(ctx["custom"]), {"prenom": c.get("first_name"), "nom": c.get("last_name"), "date": day_time(b["starts_at"], t["timezone"], lang),
                                            "prestation": ctx["service"]["name"], "entreprise": t["name"], "lien": link})
    place = _place(ctx, lang) if template_key in ("client_confirmation", "client_reminder", "client_rescheduled") else ""
    return subject, text if template_key.endswith("_sms") else f"{text}{chr(10) if place else ''}{place}{_signature(t, lang)}"


def _place(ctx: dict[str, Any], lang: Lang) -> str:
    """« Adresse : 12 rue des Lilas », quand le client vient chez le professionnel : sur sa page, elle peut être masquée."""
    where = ((ctx["tenant"].get("public_profile") or {}).get("address") or "").strip() if ctx["service"]["meeting_type"] == "at_location" else ""
    return f"\n{'Morada:' if lang == 'pt' else 'Adresse :'} {where}" if where else ""


def _signature(tenant: dict[str, Any], lang: Lang) -> str:
    return f"\n\n— {tenant['name']}\n({'Mensagem enviada através do Veanio' if lang == 'pt' else 'Message envoyé via Veanio'})"


def _standard_pt(template_key: str, ctx: dict[str, Any]) -> tuple[str, str]:
    """Les mêmes messages que _standard, pour une entreprise qui a choisi le portugais."""
    t, b = ctx["tenant"], ctx["booking"]
    when, service = day_time(b["starts_at"], t["timezone"], "pt"), ctx["service"]["name"]
    where = MEETING_LABELS_PT.get(ctx["service"]["meeting_type"], "")
    staff = f" com {ctx['staff']}" if ctx.get("staff") else ""
    asked = f"\nPessoa pedida: {ctx['staff']}" if ctx.get("staff") else ""
    c = ctx.get("contact")
    first = c["first_name"] if c else ""
    who = f"{c['first_name']} {c.get('last_name') or ''}".strip() if c else ""
    contact_line = f"{who} · {c.get('email') or ''} · {c.get('phone') or ''}" if c else ""
    manage = ctx.get("manage_url", "")
    dash = f"{get_settings().public_base_url}/app/dossiers/{b.get('case_file_id') or ''}"
    promo = promotions.mail_line(ctx.get("promo"), ctx.get("show_prices", True), "pt")
    signature, place = _signature(t, "pt"), _place(ctx, "pt")
    if template_key == "client_confirmation":
        return (f"Marcação confirmada — {when}",
                f"Olá {first},\n\nA sua marcação «{service}»{staff}, {where}, está confirmada para {when}.{promo}{place}\n\n"
                f"Para reagendar ou cancelar: {manage}{signature}")
    if template_key == "client_reminder_sms":
        return (None, f"Lembrete {t['name']}: «{service}», {when}. Imprevisto? {manage}")
    if template_key == "client_reminder":
        return (f"Lembrete: a sua marcação, {when}",
                f"Olá {first},\n\nLembramos a sua marcação «{service}»{staff}, {where}: {when}.{promo}{place}\n\n"
                f"Um imprevisto? Reagende ou cancele aqui: {manage}{signature}")
    if template_key == "client_review_request":
        return (f"A sua opinião sobre {t['name']}?",
                f"Olá {first},\n\nObrigado pela sua visita: «{service}», {when}.\n\n"
                f"A sua opinião ajuda os outros clientes e {t['name']}: 30 segundos, uma nota de 1 a 5 estrelas.\n"
                f"{ctx.get('review_url', '')}\n\n"
                f"Este link é pessoal: uma só opinião por marcação.{signature}")
    if template_key == "client_cancellation":
        return ("Marcação cancelada",
                f"Olá {first},\n\nA sua marcação «{service}», {when}, foi cancelada.\n\n"
                f"Pode voltar a marcar quando quiser: {site_url('/r/' + t['slug'], 'pt')}{signature}")
    if template_key == "client_rescheduled":
        return (f"Marcação alterada — {when}",
                f"Olá {first},\n\nA sua marcação «{service}»{staff} passou para {when}.{place}\n\n"
                f"Para alterar: {manage}{signature}")
    if template_key == "business_new_booking":
        return (f"Nova marcação: {who} — {when}",
                f"Nova marcação «{service}»: {when}.\n\nCliente: {contact_line}{asked}{promo}\n\n"
                f"{ctx.get('summary') or ''}\n\nFicha completa: {dash}")
    if template_key == "business_cancellation":
        return (f"Marcação cancelada pelo cliente — {when}",
                f"O cliente cancelou a marcação «{service}», {when}.\n\nCliente: {contact_line}\n\nFicha: {dash}")
    if template_key == "business_rescheduled":
        return (f"Marcação alterada — {when}",
                f"A marcação «{service}» passou para {when}.\n\nCliente: {contact_line}\n\nFicha: {dash}")
    raise ValueError(f"modèle inconnu : {template_key}")


def _standard(template_key: str, ctx: dict[str, Any]) -> tuple[str, str]:
    """Renvoie (sujet, texte). Le texte est volontairement simple et lisible sur mobile."""
    if lang_of(ctx["tenant"]) == "pt":
        return _standard_pt(template_key, ctx)
    t, b = ctx["tenant"], ctx["booking"]
    when = fr_datetime(b["starts_at"], t["timezone"])
    where = MEETING_LABELS.get(ctx["service"]["meeting_type"], "")
    service = ctx["service"]["name"]
    staff = f" avec {ctx['staff']}" if ctx.get("staff") else ""   # seulement si le client a choisi la personne
    asked = f"\nPersonne demandée : {ctx['staff']}" if ctx.get("staff") else ""
    first = (ctx.get("contact") or {}).get("first_name", "")
    contact_line = ""
    if ctx.get("contact"):
        c = ctx["contact"]
        contact_line = f"{c['first_name']} {c.get('last_name') or ''}".strip()
        contact_line += f" · {c.get('email') or ''} · {c.get('phone') or ''}"
    manage = ctx.get("manage_url", "")
    dash = f"{get_settings().public_base_url}/app/dossiers/{b.get('case_file_id') or ''}"
    promo = promotions.mail_line(ctx.get("promo"), ctx.get("show_prices", True))   # prix promis au client
    signature, place = _signature(t, "fr"), _place(ctx, "fr")
    if template_key == "client_confirmation":
        return (f"Rendez-vous confirmé — {when}",
                f"Bonjour {first},\n\nVotre rendez-vous « {service} »{staff} {where} est confirmé pour le {when}.{promo}{place}\n\n"
                f"Pour le reporter ou l'annuler : {manage}{signature}")
    if template_key == "client_reminder_sms":
        short = fr_datetime(b["starts_at"], t["timezone"])
        return (None, f"Rappel {t['name']} : RDV « {service} » le {short}. Empêchement ? {manage}")
    if template_key == "client_reminder":
        return (f"Rappel : votre rendez-vous {when}",
                f"Bonjour {first},\n\nNous vous rappelons votre rendez-vous « {service} »{staff} {where} le {when}.{promo}{place}\n\n"
                f"Un empêchement ? Reportez ou annulez ici : {manage}{signature}")
    if template_key == "client_review_request":
        return (f"Votre avis sur {t['name']} ?",
                f"Bonjour {first},\n\nMerci pour votre rendez-vous « {service} » du {when}.\n\n"
                f"Votre avis aide les autres clients et {t['name']} : 30 secondes, une note de 1 à 5 étoiles.\n"
                f"{ctx.get('review_url', '')}\n\n"
                f"Ce lien est personnel : un seul avis par rendez-vous.{signature}")
    if template_key == "client_cancellation":
        return ("Rendez-vous annulé",
                f"Bonjour {first},\n\nVotre rendez-vous « {service} » du {when} est annulé.\n\n"
                f"Vous pouvez reprendre rendez-vous à tout moment : {get_settings().public_base_url}/r/{t['slug']}{signature}")
    if template_key == "client_rescheduled":
        return (f"Rendez-vous déplacé — {when}",
                f"Bonjour {first},\n\nVotre rendez-vous « {service} »{staff} a été déplacé au {when}.{place}\n\n"
                f"Pour le modifier : {manage}{signature}")
    if template_key == "business_new_booking":
        return (f"Nouveau rendez-vous : {contact_line.split(' · ')[0]} — {when}",
                f"Nouveau rendez-vous « {service} » le {when}.\n\nClient : {contact_line}{asked}{promo}\n\n"
                f"{ctx.get('summary') or ''}\n\nDossier complet : {dash}")
    if template_key == "business_cancellation":
        return (f"Rendez-vous annulé par le client — {when}",
                f"Le client a annulé le rendez-vous « {service} » du {when}.\n\nClient : {contact_line}\n\nDossier : {dash}")
    if template_key == "business_rescheduled":
        return (f"Rendez-vous déplacé — {when}",
                f"Le rendez-vous « {service} » a été déplacé au {when}.\n\nClient : {contact_line}\n\nDossier : {dash}")
    raise ValueError(f"modèle inconnu : {template_key}")


async def _context(conn: AsyncConnection, notif: dict) -> dict[str, Any]:
    booking = await fetch_one(
        conn, "SELECT id, service_id, case_file_id, starts_at, ends_at, status FROM booking WHERE id = :b", b=notif["booking_id"]
    )
    tenant = await fetch_one(conn, "SELECT id, slug, name, timezone, branding, settings, public_profile FROM tenant WHERE id = :t", t=notif["tenant_id"])
    service = await fetch_one(conn, "SELECT name, meeting_type FROM service WHERE id = :s", s=booking["service_id"])
    from .extras import of_bookings
    more = (await of_bookings(conn, [booking["id"]])).get(str(booking["id"]))
    if more and not notif["template_key"].endswith("_sms"):   # un SMS reste court
        service = {**service, "name": f"{service['name']} {'com' if lang_of(tenant) == 'pt' else 'avec'} {', '.join(x['name'] for x in more)}"}
    contact = None
    case = None
    if booking["case_file_id"]:
        case = await fetch_one(conn, "SELECT contact_id, summary FROM case_file WHERE id = :c", c=booking["case_file_id"])
        contact = await fetch_one(
            conn, "SELECT first_name, last_name, email, phone FROM contact WHERE id = :c", c=case["contact_id"]
        )
    asked = await staffing.requested_staff(conn, booking["id"])
    from .message_templates import custom
    return {"promo": await promotions.of_booking(conn, booking["id"]), "custom": await custom(conn, notif["template_key"]),
            # L'entreprise voit toujours le montant ; le client, seulement si les prix sont affichés sur la page.
            "show_prices": notif["template_key"].startswith("business") or (tenant["branding"] or {}).get("show_prices", True) is not False,
            "tenant": tenant, "booking": booking, "service": service, "contact": contact, "staff": asked["name"] if asked else None,
            "summary": case["summary"] if case else None, "manage_url": manage_url(tenant["slug"], booking["id"], lang_of(tenant)), "lang": lang_of(tenant)}


# ----------------------------------------------------------------------------- envoi

def _send_smtp(to: str, subject: str, body: str, reply_to: str | None = None, html: str | None = None) -> str:
    s = get_settings()
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = s.email_from, to, subject
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.set_content(body)
    if html:
        msg.add_alternative(html, subtype="html")
    with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=20) as smtp:
        if s.smtp_starttls:
            smtp.starttls()
        if s.smtp_user:
            smtp.login(s.smtp_user, s.smtp_password)
        smtp.send_message(msg)
    return msg.get("Message-ID", "")


BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"


def _send_brevo(to: str, subject: str, body: str, reply_to: str | None = None, html: str | None = None) -> str:
    s = get_settings()
    if not s.brevo_api_key:
        raise RuntimeError("VENIO_BREVO_API_KEY manquante.")
    name, address = parseaddr(s.email_from)
    payload = {"sender": {"name": name or "Veanio", "email": address}, "to": [{"email": to}],
               "subject": subject, "textContent": body}
    if html:
        payload["htmlContent"] = html
    if reply_to:
        payload["replyTo"] = {"email": reply_to}
    r = httpx.post(BREVO_API_URL, json=payload, timeout=20,
                   headers={"api-key": s.brevo_api_key, "accept": "application/json"})
    if r.status_code >= 300:
        raise RuntimeError(f"Brevo {r.status_code}: {r.text[:200]}")
    return r.json().get("messageId", "")


# Point d'accès actuel de la documentation Brevo (POST /v3/transactionalSMS/send, réponse 201 avec messageId).
# Attention : une mention STOP dans le texte fait passer le SMS en « marketing » chez Brevo.
BREVO_SMS_URL = "https://api.brevo.com/v3/transactionalSMS/send"


def _send_brevo_sms(to: str, body: str, sender: str) -> str:
    """SMS transactionnel Brevo (API HTTPS)."""
    s = get_settings()
    if not s.brevo_api_key:
        raise RuntimeError("VENIO_BREVO_API_KEY manquante.")
    payload = {"sender": sender, "recipient": to.lstrip("+"), "content": body, "type": "transactional", "tag": "venio",
               "unicodeEnabled": sms_segments(body)["encoding"] == "UCS-2"}
    r = httpx.post(BREVO_SMS_URL, json=payload, timeout=20,
                   headers={"api-key": s.brevo_api_key, "accept": "application/json"})
    if r.status_code >= 300:
        raise RuntimeError(f"Brevo SMS {r.status_code}: {r.text[:200]}")
    return str(r.json().get("messageId", ""))


async def _mark(conn, notification_id, status: str, provider: str, msg_id: str | None = None) -> None:
    await execute(
        conn,
        "UPDATE notification SET status = :st, provider = :p, provider_msg_id = :m, sent_at = now(),"
        " attempts = attempts + 1, last_error = NULL WHERE id = :n",
        st=status, p=provider, m=msg_id, n=notification_id,
    )


def trial_sms_possible() -> bool:
    s = get_settings()
    return s.paid_sending_enabled and s.sms_provider == "brevo" and bool(s.brevo_api_key) and s.trial_sms_daily > 0


async def send_trial_sms(to: str, body: str) -> None:
    """SMS d'essai, vers le mobile du professionnel lui-même : mêmes garde-fous que _deliver_sms, mais rien n'est gardé du numéro."""
    if not trial_sms_possible():
        raise RuntimeError("SMS d'essai fermés.")
    await asyncio.to_thread(_send_brevo_sms, to, body, get_settings().sms_default_sender)


async def _deliver_sms(conn: AsyncConnection, notif: dict, body: str) -> str:
    """Tout SMS passe ici, sauf l'essai après l'inscription (send_trial_sms). Quatre garde-fous avant le moindre appel réseau, dans cet ordre :
    ligne de test (jamais d'envoi), interrupteur des envois payants, pays ouvert, fournisseur SMS explicite."""
    from ..telephony.service import recovery_line_provider, refund_credits
    settings = get_settings()
    if notif["template_key"] == "missed_call_sms" and await recovery_line_provider(conn, notif["id"]) == "simulator":
        log.info("[SMS simulé — ligne de test] à %s", notif["to_address"])
        await refund_credits(conn, notif)
        await _mark(conn, notif["id"], "logged", "simulateur")
        return "logged"
    if not settings.paid_sending_enabled:
        log.info("[%s non envoyé — envois payants désactivés] à %s", notif["channel"], notif["to_address"])
        await refund_credits(conn, notif)
        await _mark(conn, notif["id"], "logged", "envoi-payant-desactive")
        return "logged"
    if country_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=notif["tenant_id"])) != "FR":
        # Portugal : les SMS partent du téléphone du professionnel (application Android). L'envoi payé à l'unité n'y est pas ouvert.
        await refund_credits(conn, notif)
        await _mark(conn, notif["id"], "logged", "pays-non-ouvert")
        return "logged"
    if settings.sms_provider != "brevo":
        # Jamais de repli silencieux sur le fournisseur d'emails pour un SMS.
        raise RuntimeError(f"Envoi par {notif['channel']} : aucun fournisseur SMS configuré.")
    from ..telephony.service import load_settings
    _, cfg = await load_settings(conn)
    sender = cfg.sender or settings.sms_default_sender
    msg_id = await asyncio.to_thread(_send_brevo_sms, notif["to_address"], body, sender)
    await _mark(conn, notif["id"], "sent", "brevo-sms", msg_id)
    return "sent"


async def deliver(conn: AsyncConnection, notification_id: UUID) -> str:
    notif = await fetch_one(conn, "SELECT * FROM notification WHERE id = :n FOR UPDATE", n=notification_id)
    if not notif or notif["status"] != "scheduled":
        return "ignored"
    demo = await fetch_one(conn, "SELECT is_demo, settings FROM tenant WHERE id = :t", t=notif["tenant_id"])
    if demo and demo["is_demo"]:
        # Espace de démonstration : rien ne part, jamais (ni email ni SMS), quel que soit le réglage.
        from ..telephony.service import refund_credits
        await refund_credits(conn, notif)
        await _mark(conn, notification_id, "logged", "demonstration")
        return "logged"
    if notif.get("body"):
        subject, body = notif.get("subject"), notif["body"]  # message déjà rédigé (appel manqué, réponse, campagne)
    else:
        ctx = await _context(conn, notif)
        if notif["template_key"].startswith("client_reminder") and ctx["booking"]["status"] != "confirmed":
            await execute(conn, "UPDATE notification SET status = 'skipped' WHERE id = :n", n=notification_id)
            return "skipped"
        if notif["template_key"] == "client_review_request":
            from .reviews import create_request
            try:
                async with conn.begin_nested():
                    ctx["review_url"] = await create_request(conn, ctx["tenant"]["slug"], ctx["booking"]["id"], ctx["lang"])
            except DBAPIError:   # table des avis absente (migration 0021 non passée)
                ctx["review_url"] = None
            if not ctx["review_url"]:
                await execute(conn, "UPDATE notification SET status = 'skipped' WHERE id = :n", n=notification_id)
                return "skipped"
        subject, body = render(notif["template_key"], ctx)
    settings = get_settings()
    if notif["channel"] != "email" and notif["template_key"] in ("client_reminder_sms", "loyalty_winback", "reply", "campaign") \
            and await sms_stopped(conn, notif["to_address"]):   # refus exprimé après la planification
        from ..telephony.service import refund_credits
        await refund_credits(conn, notif)
        await execute(conn, "UPDATE notification SET status = 'skipped', last_error = 'le client ne veut plus de SMS' WHERE id = :n", n=notification_id)
        return "skipped"
    if notif["channel"] != "email":
        if notif["template_key"] == "client_reminder_sms":
            # Rappel SMS : abonnement payé requis, puis crédits décomptés (forfait du mois, puis crédits achetés).
            from ..billing.service import public_blocked
            from ..telephony.service import consume_credits
            if await public_blocked(conn):
                await execute(conn, "UPDATE notification SET status = 'skipped', last_error = 'abonnement inactif' WHERE id = :n",
                              n=notification_id)
                return "skipped"
            body = economical(body, lang_of(demo))
            seg = sms_segments(body)["segments"]
            extra = await consume_credits(conn, notif["tenant_id"], seg)
            if extra is None:
                await execute(conn, "UPDATE notification SET status = 'skipped', last_error = 'crédits SMS épuisés' WHERE id = :n",
                              n=notification_id)
                return "skipped"
            notif = await fetch_one(conn, "UPDATE notification SET body = :b, segments = :s, extra_segments = :x"
                                          " WHERE id = :n RETURNING *", b=body, s=seg, x=extra, n=notification_id)
        return await _deliver_sms(conn, notif, body)
    provider = settings.email_provider
    reply_to = None
    if notif["template_key"] in ("reply", "campaign"):   # le client répond directement au professionnel
        reply_to = (await fetch_one(conn, "SELECT notification_email FROM tenant WHERE id = :t", t=notif["tenant_id"]))["notification_email"]
    if provider == "smtp":
        msg_id = await asyncio.to_thread(_send_smtp, notif["to_address"], subject, body, reply_to)
        status = "sent"
    elif provider == "brevo":
        msg_id = await asyncio.to_thread(_send_brevo, notif["to_address"], subject, body, reply_to)
        status = "sent"
    else:
        log.info("[email non envoyé — fournisseur log] à %s : %s", notif["to_address"], subject)
        msg_id, status = None, "logged"
    await execute(
        conn,
        "UPDATE notification SET status = :st, provider = :p, provider_msg_id = :m, sent_at = now(),"
        " attempts = attempts + 1, last_error = NULL WHERE id = :n",
        st=status, p=provider, m=msg_id, n=notification_id,
    )
    return status


async def run_due_jobs(batch: int = 20) -> int:
    """Traite les tâches dues. Renvoie le nombre de tâches traitées."""
    async with tx() as conn:
        jobs = await fetch_all(
            conn,
            "UPDATE job SET status = 'running', locked_at = now(), attempts = attempts + 1"
            " WHERE id IN (SELECT id FROM job WHERE status = 'pending' AND run_at <= now()"
            "              ORDER BY run_at LIMIT :n FOR UPDATE SKIP LOCKED)"
            " RETURNING id, tenant_id, kind, ref_id, attempts",
            n=batch,
        )
    for job in jobs:
        use_country(None)   # chaque tâche repart du pays par défaut : la précédente pouvait concerner une autre entreprise
        try:
            async with tx(tenant_id=job["tenant_id"]) as conn:
                if job["kind"] == "send_notification":
                    await deliver(conn, job["ref_id"])
                elif job["kind"] == "missed_call_evaluate":
                    from ..telephony.service import evaluate
                    await evaluate(conn, job["ref_id"])
                elif job["kind"] == "monthly_report":
                    from .reports import run as run_report
                    await run_report(conn, job["ref_id"])
                elif job["kind"] == "waitlist_notify":
                    from .waitlist import send_notice
                    await send_notice(conn, job["ref_id"])
                elif job["kind"] == "push_new_booking":
                    from .push import send_booking
                    await send_booking(conn, job["ref_id"])
            async with tx() as conn:
                await execute(conn, "UPDATE job SET status = 'done' WHERE id = :i", i=job["id"])
        except Exception as exc:  # noqa: BLE001 — toute erreur est journalisée et réessayée
            log.exception("échec de la tâche %s", job["id"])
            final = job["attempts"] >= MAX_ATTEMPTS
            await alerts.record(exc, f"tâche {job['kind']}")
            async with tx() as conn:
                await execute(
                    conn,
                    "UPDATE job SET status = :s, last_error = :e, run_at = now() + make_interval(mins => :m)"
                    " WHERE id = :i",
                    s="failed" if final else "pending", e=str(exc)[:500], m=5 * job["attempts"], i=job["id"],
                )
            if job["kind"] == "send_notification":
                async with tx(tenant_id=job["tenant_id"]) as conn:
                    await execute(
                        conn,
                        "UPDATE notification SET attempts = attempts + 1, last_error = :e,"
                        " status = CASE WHEN :final THEN 'failed' ELSE status END WHERE id = :n",
                        e=str(exc)[:500], final=final, n=job["ref_id"],
                    )
    # Tâches bloquées (worker arrêté en cours de traitement) : remises en file après 10 minutes.
    async with tx() as conn:
        await execute(
            conn, "UPDATE job SET status = 'pending' WHERE status = 'running' AND locked_at < now() - interval '10 minutes'"
        )
    return len(jobs)


async def worker_loop(interval_s: float = 10.0) -> None:
    turns = 0
    prospecting = publishing = looking = sharing = stocking = watching = ruling = None
    while True:
        try:
            await run_due_jobs()
            turns += 1
            if turns % 60 == 1:  # environ toutes les 10 minutes : suppression des espaces de démonstration expirés
                from .demo import purge
                async with tx() as conn:
                    await purge(conn)
            if turns % 360 == 7:  # environ toutes les heures : relances fidélité (en journée, hors dimanche)
                from .loyalty import run_winback
                await run_winback()
            if turns % 6 == 3:  # chaque minute : agendas extérieurs à relire (chacun tous les quarts d'heure)
                from .calendars import run_due as read_calendars
                await read_calendars()
            if turns % 6 == 5:  # chaque minute, sans attendre la fin : mails de prospection validés, réponses, codes postaux à explorer
                from .prospect_mail import tick
                prospecting = asyncio.create_task(tick(turns // 6))  # noqa: F841 (référence gardée : la tâche n'est pas ramassée)
            if turns % 6 == 1:  # chaque minute, sans attendre la fin : publications Instagram et TikTok arrivées à l'heure
                from .publications import tick as publish
                publishing = asyncio.create_task(publish(turns // 6))  # noqa: F841 (référence gardée)
            if turns % 6 == 0:  # chaque minute, sans attendre la fin : missions à reprendre et automatisations
                from .automations import tick as run_rules
                ruling = asyncio.create_task(run_rules())  # noqa: F841 (référence gardée)
            if turns % 6 == 2:  # chaque minute, sans attendre la fin : Instagram des entreprises (envois, rappels, chiffres)
                from .instagram import tick as share
                sharing = asyncio.create_task(share(turns // 6))  # noqa: F841 (référence gardée)
            if turns % 6 == 3:  # chaque minute, sans attendre la fin : Veanio Autonome (chaque entreprise toutes les dix minutes)
                from .autonomy import tick as look_after
                watching = asyncio.create_task(look_after())  # noqa: F841 (référence gardée)
            if turns % 6 == 4:  # chaque minute, sans attendre la fin : stock (rendez-vous terminés, alertes, prix des fournisseurs)
                from .stock import tick as count_stock
                stocking = asyncio.create_task(count_stock(turns // 6))  # noqa: F841 (référence gardée)
            if turns % 360 == 77:  # chaque heure : vidéos qui marchent (une recherche par semaine)
                from .trends import tick as look
                looking = asyncio.create_task(look())  # noqa: F841 (référence gardée)
            if turns % 90 == 11:  # environ tous les quarts d'heure : comptes sociaux à relever (chacun toutes les 6 heures)
                from .social import run_due
                await run_due()
            if turns % 180 == 23:  # environ toutes les demi-heures : e-mails pendant l'essai gratuit (en journée)
                from .trial_mail import run as trial_mails
                await trial_mails()
            if turns % 8640 == 1:  # environ une fois par jour : durées de conservation (politique de confidentialité)
                from .privacy import purge as purge_retention
                async with tx() as conn:
                    await purge_retention(conn)
        except Exception as exc:  # noqa: BLE001
            log.exception("boucle worker")
            await alerts.record(exc, "tâches de fond")
        await asyncio.sleep(interval_s)
