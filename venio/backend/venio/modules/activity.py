"""Fil d'activité de l'entreprise : l'historique affiché par la cloche, et l'état des services sur l'accueil.

Tout est lu dans les données existantes (rendez-vous, appels, messages, avis, congés) : rien n'est recopié ni stocké.
"""
from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.exc import DBAPIError

from ..db import fetch_all, fetch_one, tx
from ..deps import Auth, current_auth, require_role
from ..billing.service import access_state, load_subscription
from ..telephony import phone
from . import support
from .complement import complement_of

router = APIRouter(prefix="/api/activity", tags=["activité"])
member = require_role("member")
log = logging.getLogger("venio.activity")
LIMIT = 40

NAME = "nullif(trim(concat_ws(' ', c.first_name, c.last_name)), '')"
BOOKING = f"""SELECT 'booking-' || e.id AS id, e.action, e.created_at AS at, {NAME} AS who, s.name AS what, b.starts_at, b.id AS booking_id
  FROM booking_event e JOIN booking b ON b.id = e.booking_id JOIN service s ON s.id = b.service_id JOIN resource r ON r.id = b.resource_id
  LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id
  WHERE e.actor = 'client' AND e.action IN ('confirmed', 'rescheduled', 'cancelled') AND e.created_at > now() - interval '30 days'"""
TITLES = {"confirmed": "Nouveau rendez-vous", "rescheduled": "Rendez-vous déplacé", "cancelled": "Rendez-vous annulé"}


async def _rows(conn, sql: str, **params: Any) -> list[dict]:
    """Une source indisponible (script de base pas encore passé) ne doit jamais vider tout le fil."""
    try:
        async with conn.begin_nested():
            return await fetch_all(conn, f"{sql} ORDER BY at DESC LIMIT {LIMIT}", **params)
    except DBAPIError:
        log.warning("fil d'activité : une source est indisponible")
        return []


def _item(r: dict, kind: str, title: str, text: str, href: str, todo: bool = False) -> dict:
    return {"id": r["id"], "kind": kind, "title": title, "text": text, "at": r["at"], "href": href, "todo": todo,
            "starts_at": r.get("starts_at"), "booking_id": str(r["booking_id"]) if r.get("booking_id") else None}


@router.get("")
async def activity(auth: Auth = Depends(current_auth)) -> dict:
    items: list[dict] = []
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        employee = auth.role == "employee"
        mine = " AND r.user_id = :u" if employee else ""   # salarié : uniquement ses rendez-vous
        for r in await _rows(conn, BOOKING + mine, **({"u": auth.user_id} if employee else {})):
            items.append(_item(r, r["action"], TITLES[r["action"]], f"{r['who'] or 'Un client'}, {r['what']}", f"/app/agenda?rdv={r['booking_id']}"))
        if not employee:
            for r in await _rows(conn, "SELECT 'call-' || r.id AS id, r.created_at AS at, r.id AS ref, r.from_number AS who, (SELECT concat_ws(' ', k.first_name, k.last_name) FROM client k WHERE phone_key(k.phone) = phone_key(r.from_number) ORDER BY k.created_at LIMIT 1) AS name, r.decision, r.booked_at, r.handled_at, n.status AS sms"
                                       " FROM missed_call_recovery r LEFT JOIN notification n ON n.id = r.notification_id WHERE r.created_at > now() - interval '30 days'"):
                sent = {"failed": "SMS non parti", "sending": "SMS en cours d'envoi"}.get(r["sms"], "SMS envoyé")
                text = "a réservé ensuite" if r["booked_at"] else sent if r["decision"] == "sent" else "à rappeler" if not r["handled_at"] else "traité"
                items.append(_item(r, "call", "Appel manqué", f"{r['name'] or phone.display(r['who']) or 'Numéro masqué'}, {text}", f"/app/messages?id=a-{r['ref']}" if r["who"] else "/app/appels",
                                   todo=not r["booked_at"] and not r["handled_at"] and (r["decision"] == "not_sent" or r["sms"] == "failed")))
            for r in await _rows(conn, "SELECT 'message-' || id AS id, created_at AS at, id AS ref, name AS who, message, status FROM contact_request"
                                       " WHERE created_at > now() - interval '30 days'"):
                items.append(_item(r, "message", f"Message de {r['who']}", r["message"][:140], f"/app/messages?id=m-{r['ref']}", todo=r["status"] == "new"))
            for r in await _rows(conn, "SELECT 'review-' || id AS id, submitted_at AS at, author_name AS who, rating, comment, reply FROM review"
                                       " WHERE status = 'published' AND submitted_at > now() - interval '30 days'"):
                items.append(_item(r, "review", f"Avis {r['rating']} sur 5", f"{r['who'] or 'Un client'}{' : ' + r['comment'][:120] if r['comment'] else ''}",
                                   "/app/avis", todo=r["rating"] <= 3 and not r["reply"]))
            for r in await _rows(conn, "SELECT 'wait-' || w.id AS id, w.created_at AS at, w.first_name AS who, s.name AS what FROM waitlist_entry w"
                                       " LEFT JOIN service s ON s.id = w.service_id WHERE w.status = 'active' AND w.created_at > now() - interval '30 days'"):
                items.append(_item(r, "waitlist", "Liste d'attente", f"{r['who']}{', ' + r['what'] if r['what'] else ''}", "/app/clients?onglet=attente"))
            for r in await _rows(conn, f"SELECT 'send-' || n.id AS id, coalesce(n.sent_at, n.scheduled_for) AS at, {NAME} AS who, n.channel, n.status, n.last_error"
                                       " FROM notification n LEFT JOIN contact c ON c.id = n.contact_id WHERE n.scheduled_for > now() - interval '30 days'"
                                       " AND n.scheduled_for <= now() AND (n.status = 'failed' OR (n.status = 'skipped' AND n.last_error = 'crédits SMS épuisés'))"):
                why = "crédits SMS épuisés" if r["status"] == "skipped" else "adresse ou numéro à vérifier"
                items.append(_item(r, "failure", "SMS non envoyé" if r["channel"] == "sms" else "E-mail non envoyé", f"{r['who'] or 'Un client'} : {why}",
                                   "/app/abonnement" if r["status"] == "skipped" else "/app/envois"))
            if auth.role in ("owner", "admin"):
                for r in await _rows(conn, "SELECT 'absence-' || a.id AS id, a.created_at AS at, r.name AS who, a.start_date, a.end_date FROM absence a"
                                           " JOIN resource r ON r.id = a.resource_id WHERE a.status = 'pending'"):
                    span = r["start_date"].strftime("%d/%m") if r["start_date"] == r["end_date"] else f"du {r['start_date']:%d/%m} au {r['end_date']:%d/%m}"
                    items.append(_item(r, "absence", "Congé à valider", f"{r['who']}, {span}", "/app/employes", todo=True))
            if await support.ready(conn):
                for r in await _rows(conn, "SELECT 'support-' || id || '-' || extract(epoch FROM updated_at)::bigint AS id, updated_at AS at, subject"
                                           " FROM support_ticket WHERE unread_by_client"):
                    items.append(_item(r, "support", "Veanio vous a répondu", r["subject"], "/app/contact", todo=True))
    items.sort(key=lambda i: i["at"], reverse=True)
    return {"items": items[:LIMIT]}


@router.get("/status")
async def status(auth: Auth = Depends(member)) -> dict:
    """Ce qui tourne pour l'entreprise, en une ligne par service. `state` : on, off (à activer) ou warn (à corriger)."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await fetch_one(conn, "SELECT settings FROM tenant")
        sub = await load_subscription(conn)
        n = await fetch_one(conn, "SELECT (SELECT count(*) FROM service WHERE is_active)::int AS services,"
                                  " (SELECT count(*) FROM availability_rule)::int AS rules,"
                                  " (SELECT count(*) FROM telephony_line WHERE status = 'active')::int AS lines,"
                                  " coalesce((SELECT enabled FROM missed_call_settings), false) AS calls")
        devices = 0
        for table in ("device_token", "push_subscription"):
            try:
                async with conn.begin_nested():
                    row = await fetch_one(conn, f"SELECT count(*)::int AS n FROM {table} WHERE user_id = :u", u=auth.user_id)  # noqa: S608
                devices += row["n"]
            except DBAPIError:
                pass
        week = await fetch_all(conn, "SELECT (b.starts_at AT TIME ZONE t.timezone)::date AS day, count(*)::int AS n FROM booking b, tenant t"
                                     " WHERE b.status IN ('confirmed', 'completed') AND b.starts_at >= now() - interval '1 day'"
                                     " AND b.starts_at < now() + interval '8 days' GROUP BY 1")
    settings = t["settings"] or {}
    blocked = access_state(sub)["public_blocked"]
    planity = complement_of(settings)["enabled"]
    page_ok = n["services"] > 0 and n["rules"] > 0
    services = []
    if not planity:
        services.append({"key": "page", "label": "Page de réservation", "state": "warn" if blocked or not page_ok else "on",
                         "text": "Suspendue" if blocked else "En ligne" if page_ok else "Horaires ou prestations à compléter",
                         "href": "/app/abonnement" if blocked else "/app/ma-page" if page_ok else "/app/parametres?onglet=horaires"})
    services += [
        {"key": "calls", "label": "Appels manqués", "state": "off" if not n["calls"] else "on" if n["lines"] else "warn",
         "text": "À activer" if not n["calls"] else "SMS automatique actif" if n["lines"] else "Ligne à relier", "href": "/app/parametres?onglet=appels"},
        {"key": "push", "label": "Notifications", "state": "on" if devices else "off",
         "text": f"{devices} appareil{'s' if devices > 1 else ''}" if devices else "À activer", "href": "/app/profil"},
    ]
    return {"services": services, "week": [{"day": r["day"].isoformat(), "count": r["n"]} for r in week]}


