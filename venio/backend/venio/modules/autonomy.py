"""Veanio Autonome : ce que l'assistant remarque seul, ce qu'il prépare, et ce qu'il fait dans la limite choisie.

Chaque sujet (KINDS) a un niveau choisi par le responsable :
0 ne rien me dire · 1 me le signaler · 2 préparer · 3 préparer, et faire quand je dis oui · 4 faire seul.
`top` est le niveau le plus haut qui existe vraiment aujourd'hui : l'écran n'en propose pas d'autre.
Garde-fous : aucune règle ne sort de ce fichier, une chose n'est faite qu'une fois (statut « open » → « running »), rien ne part la nuit,
20 actions seules par jour au plus, pause immédiate, refus des clients relus au moment d'envoyer, et tout reste dans le journal.
Agir seul suppose une personne qui l'a autorisé et qui est toujours responsable : ses droits sont ceux de l'action.
Aucune intelligence artificielle ni service payant ici : des règles lisibles, sur les données de l'entreprise.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import ROLE_LEVEL, Auth, require_role
from ..errors import api_error
from ..telephony import phone
from ..telephony.sms import economical
from ..words import chez
from . import agenda, business, campaigns, clients, inbox, lots
from .notifications import sms_reminders_on, sms_stopped
from .understand import day_name

router = APIRouter(prefix="/api/assistant/pilot", tags=["Veanio Autonome"])
member, admin = require_role("member"), require_role("admin")
log = logging.getLogger("venio.autonomy")
# Un client ne reçoit pas deux offres en deux semaines, que la première vienne de Veanio ou d'une campagne.
QUIET = """NOT EXISTS (SELECT 1 FROM notification n JOIN contact q ON q.id = n.contact_id WHERE q.client_id = f.id AND n.template_key = 'campaign' AND n.status <> 'cancelled' AND n.scheduled_for > now() - interval '14 days')"""
AUTO_CAP, DAY = 20, (8, 20)   # actions seules par jour, et heures où l'une d'elles peut partir


@dataclass(frozen=True)
class Kind:
    label: str
    what: str
    top: int
    default: int
    limit: str = ""
    boss: bool = False   # réservé au responsable, comme l'écran correspondant


KINDS: dict[str, Kind] = {
    "creneau": Kind("Créneau libéré", "Un rendez-vous s'annule : je cherche qui pourrait le reprendre et je prépare le message.", 3, 3, "C'est une offre commerciale : chaque envoi garde votre accord."),
    "reponse": Kind("Message sans réponse", "Quelqu'un attend depuis plus de 24 heures : je prépare une réponse avec votre lien de réservation.", 4, 3),
    "relance": Kind("Client pas revenu", "Une fois par jour au plus : un bon client absent depuis 3 mois, et un message pour lui.", 3, 3, "C'est une offre commerciale : chaque envoi garde votre accord."),
    "bilan": Kind("Rendez-vous passés", "Des rendez-vous des derniers jours sont restés ouverts : je les marque « terminés ».", 4, 3),
    "tache": Kind("Tâches en retard", "Des tâches n'ont pas été faites : je les remets à aujourd'hui.", 4, 3),
    "journee": Kind("Journée trop chargée", "Quelqu'un enchaîne plus de 5 heures sans pause : je vous le signale avant.", 1, 1, "Je ne déplace pas un client de moi-même."),
    "sans_rappel": Kind("Client sans rappel", "Un client de demain ne recevra ni e-mail ni SMS de rappel : je vous le signale.", 1, 1, "Il faut l'appeler, et je ne téléphone pas."),
    "avis": Kind("Avis sans réponse", "Un client a laissé un avis : je prépare une réponse, publique une fois envoyée.", 3, 3, "Tout le monde peut la lire : chaque réponse garde votre accord.", boss=True),
    "conge": Kind("Demande de congé", "Quelqu'un de l'équipe demande une absence : je vérifie ses rendez-vous et je prépare votre accord.", 3, 3, "C'est à vous de décider des congés.", boss=True),
    "tampon": Kind("Tampons oubliés", "Des clients passés ces derniers jours n'ont pas eu leur tampon de fidélité : je l'ajoute.", 4, 3),
    "automatisation": Kind("Vos automatisations", "Une de vos règles a préparé un message : je vous le montre avant de l'envoyer.", 3, 3),
    "brief": Kind("Brief du matin", "Vers 8 h, une notification résume la journée.", 4, 0),
}
LEVELS = {0: "Ne rien me dire", 1: "Me le signaler", 2: "Préparer", 3: "Préparer, et faire quand je dis oui", 4: "Faire seul"}
SHORT = {0: "Coupé", 1: "Signale", 2: "Prépare", 3: "Demande", 4: "Fait seul"}


def choices(key: str) -> list[int]:
    return [0, 4] if key == "brief" else [3] if key == "automatisation" else list(range(KINDS[key].top + 1))


def policy(settings: dict | None) -> dict[str, Any]:
    a = (settings or {}).get("autonomie") or {}
    levels = {k: min(int(a.get("niveaux", {}).get(k, v.default)), v.top) for k, v in KINDS.items()}
    return {"pause": bool(a.get("pause")), "levels": levels, "by": a.get("par")}


async def _tenant(conn, tenant_id) -> dict:
    return await fetch_one(conn, "SELECT id, name, slug, timezone, settings, holidays_country, is_demo FROM tenant WHERE id = :t", t=tenant_id)


def _link(t: dict) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}/r/{t['slug']}"


def _when(at: datetime, tz: str) -> str:
    d = at.astimezone(ZoneInfo(tz))
    return f"{day_name(d.date())} à {d.hour}h{f'{d.minute:02d}' if d.minute else ''}"


def _names(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} et {names[-1]}"


def _s(n: int) -> str:
    return "s" if n > 1 else ""


# ----------------------------------------------------------------------------- remarquer

async def _reach(conn, c: dict) -> tuple[str, str] | None:
    """Par où écrire à ce client pour une offre : e-mail d'abord (gratuit), SMS si l'envoi est ouvert. Son refus est toujours respecté."""
    email, mobile = (c.get("email") or "").lower() or None, phone.normalize(c["phone"]) if c.get("phone") else None
    refused = {(r["channel"], r["address"]) for r in await fetch_all(conn, "SELECT channel, address FROM marketing_choice WHERE NOT granted AND address = ANY(:a)", a=[x for x in (email, mobile) if x])}
    if email and ("email", email) not in refused:
        return "email", email
    if mobile and phone.is_fr_mobile(mobile) and get_settings().paid_sending_enabled and ("sms", mobile) not in refused and not await sms_stopped(conn, mobile):
        return "sms", mobile
    return None


async def _message(conn, t: dict, c: dict, text: str) -> dict | None:
    way = await _reach(conn, c)
    if not way:
        return None
    return {"client_id": str(c["id"]), "name": clients.fullname(c), "first": c["first_name"], "channel": way[0], "text": f"Bonjour {c['first_name']}, {text} {_link(t)}"}


def _full(t: dict, m: dict, address: str) -> str:
    """Le texte envoyé : la mention et le lien de refus sont obligatoires pour une offre."""
    stop = campaigns.stop_url(t["slug"], m["channel"], address)
    return economical(f"{m['text']} STOP : {stop}") if m["channel"] == "sms" else f"{m['text']}\n\n— {t['name']}\n\nVous recevez ce message car vous êtes déjà venu {chez(t['name'])}. Ne plus en recevoir : {stop}"


async def candidates(conn, t: dict, service_id, text: str, limit: int = 3) -> list[dict]:
    """Clients déjà venus, rien de prévu, dernière visite il y a plus de 3 semaines : ceux de cette prestation d'abord, puis les plus fidèles."""
    rows = await fetch_all(conn, f"""{clients.STATS} SELECT f.id, f.first_name, f.last_name, f.email, f.phone FROM fiche f
        WHERE f.visits > 0 AND f.next_visit IS NULL AND f.last_visit < now() - interval '21 days' AND {QUIET}
        ORDER BY EXISTS (SELECT 1 FROM contact c JOIN case_file cf ON cf.contact_id = c.id JOIN booking b ON b.case_file_id = cf.id WHERE c.client_id = f.id AND b.service_id = :s
                 AND b.status IN ('confirmed', 'completed')) DESC, f.visits DESC, f.last_visit DESC LIMIT 25""", s=service_id)
    out: list[dict] = []
    for c in rows:
        if m := await _message(conn, t, c, text):
            out.append(m)
        if len(out) == limit:
            break
    return out


def _offer(t: dict, start: datetime) -> str:
    return f"une place vient de se libérer {chez(t['name'])} le {_when(start, t['timezone'])}. Si elle vous intéresse, réservez ici :"


async def _freed(conn, t: dict, now: datetime) -> list[dict]:
    rows = await fetch_all(conn, """SELECT b.id, b.starts_at, b.ends_at, b.service_id, b.resource_id, s.name AS service, c.first_name, c.last_name
          FROM booking b JOIN service s ON s.id = b.service_id LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id
         WHERE b.status = 'cancelled' AND b.starts_at > CAST(:now AS timestamptz) + interval '2 hours' AND b.starts_at < CAST(:now AS timestamptz) + interval '8 days'
           AND EXISTS (SELECT 1 FROM booking_event e WHERE e.booking_id = b.id AND e.action = 'cancelled' AND e.created_at > CAST(:now AS timestamptz) - interval '3 days')
           AND NOT EXISTS (SELECT 1 FROM booking o WHERE o.resource_id = b.resource_id AND o.status IN ('held', 'confirmed', 'completed') AND o.time_range && tstzrange(b.starts_at, b.ends_at))
           AND NOT EXISTS (SELECT 1 FROM time_off x WHERE (x.resource_id IS NULL OR x.resource_id = b.resource_id) AND x.time_range && tstzrange(b.starts_at, b.ends_at))
         ORDER BY b.starts_at LIMIT 5""", now=now)
    out = []
    for b in rows:
        found = await candidates(conn, t, b["service_id"], _offer(t, b["starts_at"]))
        waiting = (await fetch_one(conn, "SELECT count(*)::int AS n FROM waitlist_entry WHERE status = 'active' AND last_slot_at = :s", s=b["starts_at"]))["n"]
        if not found and not waiting:
            continue
        who = f"{len(found)} client{_s(len(found))} pourrai{'ent' if len(found) > 1 else 't'} le prendre" if found else "personne à qui le proposer directement"
        out.append({"subject": f"{b['resource_id']}:{b['starts_at'].isoformat()}", "expires_at": b["starts_at"] - timedelta(hours=1), "client_ids": [m["client_id"] for m in found],
                    "title": f"Créneau libéré {_when(b['starts_at'], t['timezone'])} : {who}.",
                    "why": f"Rendez-vous annulé : {b['first_name'] or 'un client'}, « {b['service']} »." + (f" {waiting} personne{_s(waiting)} de la liste d'attente déjà prévenue{_s(waiting)}." if waiting else "")
                           + (" Déjà venus, rien de prévu : ceux de cette prestation d'abord." if found else ""),
                    "payload": {"messages": found, "slot": {"resource_id": str(b["resource_id"]), "start": b["starts_at"].isoformat(), "end": b["ends_at"].isoformat()}, "href": f"/app/agenda?jour={b['starts_at'].astimezone(ZoneInfo(t['timezone'])).date()}"}})
    return out


async def _unanswered(conn, t: dict, now: datetime) -> list[dict]:
    out = []
    for r in await fetch_all(conn, "SELECT q.id, q.name, q.email::text AS email, q.phone, q.message, q.created_at FROM contact_request q WHERE q.stage IN ('nouveau', 'a_rappeler')"
                                   " AND q.created_at < CAST(:now AS timestamptz) - interval '24 hours' AND q.created_at > CAST(:now AS timestamptz) - interval '30 days'"
                                   " AND NOT EXISTS (SELECT 1 FROM exchange x WHERE x.request_id = q.id AND x.kind <> 'note') ORDER BY q.created_at DESC LIMIT 5", now=now):
        first, days = r["name"].split(" ")[0], max(1, (now - r["created_at"]).days)
        payload: dict[str, Any] = {"item": f"m-{r['id']}", "href": f"/app/messages?id=m-{r['id']}"}
        if r["email"]:
            payload["messages"] = [{"name": r["name"], "first": first, "channel": "email", "text": f"Bonjour {first}, merci pour votre message, je l'ai bien reçu et je vous réponds dès que possible. "
                                    f"Si vous souhaitez un rendez-vous, vous pouvez déjà choisir votre créneau ici : {_link(t)}"}]
        elif r["phone"]:
            payload["tel"] = phone.normalize(r["phone"]) or r["phone"]
        out.append({"subject": f"m-{r['id']}", "expires_at": now + timedelta(days=7), "title": f"{r['name']} attend une réponse depuis {days} jour{_s(days)}.", "why": f"Son message : « {r['message'][:160]} »", "payload": payload})
    for r in await fetch_all(conn, "SELECT DISTINCT ON (from_number) id, from_number, callback_name, callback_note, callback_requested_at FROM missed_call_recovery WHERE callback_requested_at IS NOT NULL"
                                   " AND stage IN ('nouveau', 'a_rappeler') AND booked_at IS NULL AND callback_requested_at < CAST(:now AS timestamptz) - interval '4 hours' AND callback_requested_at > CAST(:now AS timestamptz) - interval '14 days'"
                                   " ORDER BY from_number, callback_requested_at DESC LIMIT 5", now=now):
        who = r["callback_name"] or phone.display(r["from_number"])
        out.append({"subject": f"a-{r['id']}", "expires_at": now + timedelta(days=3), "title": f"{who} attend votre appel.", "why": f"A demandé à être rappelé{' : « ' + r['callback_note'][:160] + ' »' if r['callback_note'] else ''}.",
                    "payload": {"item": f"a-{r['id']}", "tel": r["from_number"], "href": f"/app/messages?id=a-{r['id']}"}})
    return out


async def _lapsed(conn, t: dict, now: datetime) -> list[dict]:
    day = now.astimezone(ZoneInfo(t["timezone"])).date()
    if await fetch_one(conn, "SELECT 1 FROM veanio_initiative WHERE kind = 'relance' AND (status = 'open' OR created_at > :a) LIMIT 1", a=datetime.combine(day, time(0), ZoneInfo(t["timezone"]))):
        return []
    rows = await fetch_all(conn, f"""{clients.STATS} SELECT f.id, f.first_name, f.last_name, f.email, f.phone, f.visits, f.last_visit FROM fiche f
        WHERE f.visits >= 2 AND f.next_visit IS NULL AND f.last_visit < now() - interval '90 days' AND f.last_visit > now() - interval '540 days'
          AND NOT EXISTS (SELECT 1 FROM veanio_initiative i WHERE i.kind = 'relance' AND i.subject = f.id::text)
          AND NOT EXISTS (SELECT 1 FROM veanio_initiative i WHERE i.kind = 'creneau' AND i.status IN ('open', 'running') AND f.id = ANY(i.client_ids)) AND {QUIET} ORDER BY f.visits DESC, f.last_visit DESC LIMIT 15""")
    for c in rows:
        if m := await _message(conn, t, c, f"cela fait un moment ! Un créneau vous attend {chez(t['name'])} :"):
            months = max(3, (now - c["last_visit"]).days // 30)
            return [{"subject": str(c["id"]), "expires_at": now + timedelta(days=5), "client_ids": [str(c["id"])], "title": f"{clients.fullname(c)} : aucune visite depuis {months} mois.",
                     "why": f"Client fidèle : {c['visits']} visites, la dernière le {c['last_visit'].astimezone(ZoneInfo(t['timezone'])):%d/%m/%Y}.", "payload": {"messages": [m], "href": f"/app/clients?fiche={c['id']}"}}]
    return []


async def _unclosed(conn, t: dict, now: datetime) -> list[dict]:
    today = now.astimezone(ZoneInfo(t["timezone"])).date()
    rows = await fetch_all(conn, "SELECT b.id, b.starts_at, c.first_name FROM booking b LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id"
                                 " WHERE b.status = 'confirmed' AND b.ends_at < CAST(:a AS timestamptz) AND b.ends_at > CAST(:a AS timestamptz) - interval '7 days' ORDER BY b.starts_at LIMIT 60", a=datetime.combine(today, time(0), ZoneInfo(t["timezone"])))
    if not rows:
        return []
    n = len(rows)
    return [{"subject": today.isoformat(), "expires_at": now + timedelta(days=2), "title": f"{n} rendez-vous passé{_s(n)} {'sont restés ouverts' if n > 1 else 'est resté ouvert'}.",
             "why": f"{_names([r['first_name'] or 'Client' for r in rows[:4]])}{' et d’autres' if n > 4 else ''}. Un rendez-vous « terminé » compte dans vos chiffres. Un client n'est pas venu ? Notez-le « absent » dans l'agenda avant.",
             "payload": {"bookings": [str(r["id"]) for r in rows], "href": f"/app/agenda?jour={rows[-1]['starts_at'].astimezone(ZoneInfo(t['timezone'])).date()}"}}]


async def _late_tasks(conn, t: dict, now: datetime) -> list[dict]:
    today, by = now.astimezone(ZoneInfo(t["timezone"])).date(), {}
    for r in await fetch_all(conn, "SELECT id, user_id, title, due_on FROM veanio_task WHERE done_at IS NULL AND due_on < :d ORDER BY urgent DESC, due_on LIMIT 200", d=today):
        by.setdefault(r["user_id"], []).append(r)
    return [{"subject": f"{u}:{today}", "user_id": u, "expires_at": datetime.combine(today + timedelta(days=1), time(0), ZoneInfo(t["timezone"])), "title": f"{len(rows)} tâche{_s(len(rows))} en retard.",
             "why": " · ".join(r["title"] for r in rows[:4]), "payload": {"tasks": [{"id": str(r["id"]), "due_on": r["due_on"].isoformat()} for r in rows]}} for u, rows in by.items()]


async def _no_break(conn, t: dict, now: datetime) -> list[dict]:
    tz = ZoneInfo(t["timezone"])
    rows = await fetch_all(conn, "SELECT b.resource_id, r.name, b.starts_at, b.ends_at FROM booking b JOIN resource r ON r.id = b.resource_id WHERE b.status = 'confirmed' AND b.starts_at > CAST(:now AS timestamptz) AND b.starts_at < CAST(:now AS timestamptz) + interval '4 days'"
                                 " ORDER BY b.resource_id, b.starts_at", now=now)
    runs: list[dict] = []
    for r in rows:
        last = runs[-1] if runs else None
        if last and last["id"] == r["resource_id"] and r["starts_at"] - last["end"] < timedelta(minutes=20):
            last["end"], last["n"] = max(last["end"], r["ends_at"]), last["n"] + 1
        else:
            runs.append({"id": r["resource_id"], "name": r["name"], "start": r["starts_at"], "end": r["ends_at"], "n": 1})
    return [{"subject": f"{x['id']}:{x['start'].astimezone(tz).date()}", "expires_at": x["start"], "title": f"{x['name']} enchaîne {int((x['end'] - x['start']).total_seconds() // 3600)} heures sans pause {day_name(x['start'].astimezone(tz).date())}.",
             "why": f"{x['n']} rendez-vous de {x['start'].astimezone(tz):%H:%M} à {x['end'].astimezone(tz):%H:%M}, avec moins de 20 minutes entre deux.", "payload": {"href": f"/app/agenda?jour={x['start'].astimezone(tz).date()}"}}
            for x in runs if x["end"] - x["start"] >= timedelta(hours=5)]


async def _no_reminder(conn, t: dict, now: datetime) -> list[dict]:
    tz = ZoneInfo(t["timezone"])
    day = now.astimezone(tz).date() + timedelta(days=1)
    a, sms = datetime.combine(day, time(0), tz), sms_reminders_on(t["settings"])
    out = []
    for b in await fetch_all(conn, "SELECT b.id, b.starts_at, c.first_name, c.last_name, c.email, c.phone FROM booking b JOIN case_file cf ON cf.id = b.case_file_id JOIN contact c ON c.id = cf.contact_id"
                                   " WHERE b.status = 'confirmed' AND b.starts_at >= :a AND b.starts_at < :b AND c.email IS NULL ORDER BY b.starts_at LIMIT 20", a=a, b=a + timedelta(days=1)):
        number = phone.normalize(b["phone"]) if b["phone"] else None
        if sms and number and phone.is_fr_mobile(number):
            continue
        out.append({"subject": str(b["id"]), "expires_at": b["starts_at"], "title": f"{clients.fullname(b)} n'aura pas de rappel pour demain {b['starts_at'].astimezone(tz):%H:%M}.",
                    "why": f"Pas d'e-mail sur sa fiche{'' if number else ', ni de téléphone'}" + (", et les rappels par SMS ne sont pas activés." if number and not sms else "."),
                    "payload": {**({"tel": number} if number else {}), "href": f"/app/agenda?rdv={b['id']}"}})
    return out


async def _new_reviews(conn, t: dict, now: datetime) -> list[dict]:
    from .assistant_site import thanks
    rows = await fetch_all(conn, "SELECT id, author_name, rating, comment FROM review WHERE status = 'published' AND reply IS NULL AND submitted_at > CAST(:n AS timestamptz) - interval '30 days' ORDER BY rating, submitted_at DESC LIMIT 5", n=now)
    out = []
    for r in rows:
        text = thanks({"author": r["author_name"], "rating": r["rating"]}, t["name"])
        out.append({"subject": str(r["id"]), "expires_at": now + timedelta(days=14), "title": f"{r['author_name']} a laissé un avis : {r['rating']} sur 5.", "why": f"« {r['comment'][:200]} »" if r["comment"] else "Sans commentaire.",
                    "payload": {"site": {"do": "avis", "id": str(r["id"]), "text": text}, "say": f"Réponse publique à {r['author_name']} : « {text} »", "result": f"Réponse publiée à {r['author_name']}.", "href": "/app/avis"}})
    return out


async def _leave_requests(conn, t: dict, now: datetime) -> list[dict]:
    rows = await fetch_all(conn, "SELECT a.id, a.start_date, a.end_date, a.days, r.name, (SELECT count(*) FROM booking b WHERE b.resource_id = a.resource_id AND b.status = 'confirmed' AND b.starts_at < CAST(a.end_date + 1 AS timestamptz)"
                                 " AND b.ends_at > CAST(a.start_date AS timestamptz))::int AS booked FROM absence a JOIN resource r ON r.id = a.resource_id WHERE a.status = 'pending' AND a.end_date >= CAST(:d AS date) ORDER BY a.start_date LIMIT 5",
                           d=now.astimezone(ZoneInfo(t["timezone"])).date())
    out = []
    for a in rows:
        when = day_name(a["start_date"]) if a["start_date"] == a["end_date"] else f"du {day_name(a['start_date'])} au {day_name(a['end_date'])}"
        out.append({"subject": str(a["id"]), "expires_at": now + timedelta(days=14), "title": f"{a['name']} demande un congé, {when}.",
                    "why": f"{a['booked']} rendez-vous déjà pris sur ces jours : à déplacer si vous acceptez." if a["booked"] else "Aucun rendez-vous pris sur ces jours.",
                    "payload": {"site": {"do": "conge", "id": str(a["id"]), "status": "approved"}, "say": f"Accepter l'absence de {a['name']}, {when}. Un e-mail lui sera envoyé.", "result": f"Absence de {a['name']} acceptée.", "href": "/app/employes"}})
    return out


async def _stamps(conn, t: dict, now: datetime) -> list[dict]:
    """Programme à tampons : clients venus ces trois derniers jours, carte en poche, et rien d'ajouté depuis leur rendez-vous."""
    rows = await fetch_all(conn, """SELECT DISTINCT ON (k.id) b.id, k.id AS card, c.first_name FROM booking b JOIN case_file cf ON cf.id = b.case_file_id JOIN contact c ON c.id = cf.contact_id
          JOIN contact o ON o.client_id = c.client_id JOIN loyalty_card k ON k.contact_id = o.id JOIN loyalty_program p ON p.tenant_id = b.tenant_id AND p.enabled AND p.mode = 'tampons'
         WHERE b.status = 'completed' AND b.ends_at < CAST(:n AS timestamptz) - interval '2 hours' AND b.starts_at > CAST(:n AS timestamptz) - interval '3 days' AND k.created_at < b.ends_at
           AND NOT EXISTS (SELECT 1 FROM loyalty_entry e WHERE e.card_id = k.id AND e.kind = 'earn' AND e.created_at > b.starts_at)
           AND NOT EXISTS (SELECT 1 FROM veanio_initiative i WHERE i.kind = 'tampon' AND i.status NOT IN ('open', 'expired') AND i.payload->'visits' ? b.id::text) ORDER BY k.id, b.starts_at DESC LIMIT 20""", n=now)
    if not rows:
        return []
    n = len(rows)
    return [{"subject": now.astimezone(ZoneInfo(t["timezone"])).date().isoformat(), "expires_at": now + timedelta(days=1), "title": f"{n} client{_s(n)} n'{'ont' if n > 1 else 'a'} pas eu {'leur' if n > 1 else 'son'} tampon.",
             "why": f"{_names([r['first_name'] for r in rows[:4]])}{' et d’autres' if n > 4 else ''} : passé{_s(n)} ces derniers jours, avec une carte de fidélité.",
             "payload": {"stamps": [str(r["card"]) for r in rows], "visits": [str(r["id"]) for r in rows], "say": f"Ajouter un tampon à {_names([r['first_name'] for r in rows[:6]])}{' et aux autres' if n > 6 else ''}.", "href": "/app/fidelite"}}]


WATCH = {"avis": _new_reviews, "conge": _leave_requests, "tampon": _stamps, "creneau": _freed, "reponse": _unanswered, "relance": _lapsed, "bilan": _unclosed, "tache": _late_tasks, "journee": _no_break, "sans_rappel": _no_reminder}


async def scan(conn, t: dict, now: datetime | None = None) -> list[dict]:
    """Regarde l'entreprise courante. Ajoute ce qui est nouveau, retire ce qui n'est plus vrai. Rend les nouveautés."""
    now, p, fresh = now or datetime.now(timezone.utc), policy(t["settings"]), []
    await execute(conn, "UPDATE veanio_initiative SET status = 'expired' WHERE status = 'open' AND expires_at < :n", n=now)
    if p["pause"]:
        return []
    for kind, look in WATCH.items():
        if not p["levels"][kind]:
            continue
        try:
            async with conn.begin_nested():
                found = await look(conn, t, now)
                if kind != "relance":   # réglé entre-temps : ce n'est plus à signaler
                    await execute(conn, "UPDATE veanio_initiative SET status = 'expired' WHERE kind = :k AND status = 'open' AND subject <> ALL(CAST(:s AS text[])) AND NOT payload ? 'asked'", k=kind, s=[f["subject"] for f in found])
                for f in found:
                    if row := await _add(conn, t["id"], kind, f):
                        fresh.append(row)
        except Exception:  # noqa: BLE001 — un sujet en panne n'empêche pas les autres
            log.exception("veilleur %s, entreprise %s", kind, t["id"])
    return fresh


async def _add(conn, tenant_id, kind: str, f: dict) -> dict | None:
    return await fetch_one(conn, "INSERT INTO veanio_initiative (tenant_id, kind, user_id, subject, title, why, payload, client_ids, expires_at) VALUES (:t, :k, :u, :s, :ti, :w, CAST(:p AS jsonb), CAST(:c AS uuid[]), :e)"
                                 " ON CONFLICT (tenant_id, kind, subject) DO NOTHING RETURNING *", t=tenant_id, k=kind, u=f.get("user_id"), s=f["subject"], ti=f["title"][:300], w=f["why"][:500],
                           p=j(f["payload"]), c=f.get("client_ids", []), e=f["expires_at"])


# ----------------------------------------------------------------------------- faire

def doable(i: dict) -> bool:
    p = i["payload"]
    return bool(p.get("messages") or p.get("bookings") or p.get("tasks") or p.get("site") or p.get("stamps"))


def summary(i: dict) -> str:
    """Ce qui va être fait, mot pour mot, avant tout accord."""
    p = i["payload"]
    if p.get("say"):
        return p["say"]
    if ms := p.get("messages"):
        kinds = {m["channel"] for m in ms}
        head = "SMS" if kinds == {"sms"} else "E-mail" if kinds == {"email"} else "E-mail ou SMS"
        text = ms[0]["text"] if len(ms) == 1 else ms[0]["text"].replace(f"Bonjour {ms[0]['first']}, ", "Bonjour, ", 1)
        return f"{head} à {_names([m['name'] for m in ms])} : « {text[:330]} »"
    if p.get("bookings"):
        n = len(p["bookings"])
        return f"Marquer « terminé{_s(n)} » {n} rendez-vous des derniers jours."
    if p.get("tasks"):
        n = len(p["tasks"])
        return f"Remettre à aujourd'hui {n} tâche{_s(n)} : {i['why']}"
    return i["title"]


def allowed(auth: Auth, kind: str) -> bool:
    return not KINDS[kind].boss or ROLE_LEVEL[auth.role] >= ROLE_LEVEL["admin"]


async def _claim(auth: Auth, ini_id, auto: bool) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        k = await fetch_one(conn, "SELECT kind FROM veanio_initiative WHERE id = :i", i=ini_id)
        if k and not allowed(auth, k["kind"]):
            raise api_error(403, "forbidden", "Action réservée au responsable de l'entreprise.")
        i = await fetch_one(conn, "UPDATE veanio_initiative SET status = 'running', auto = :a, decided_at = now(), decided_by = :u WHERE id = :i AND status = 'open' AND expires_at > now()"
                                  " AND (user_id IS NULL OR user_id = :u OR :a) RETURNING *", i=ini_id, u=auth.user_id, a=auto)
    if not i:
        raise api_error(409, "action_expired", "C'est déjà fait, ou ce n'est plus d'actualité.")
    return i


async def run(auth: Auth, ini_id, auto: bool = False) -> dict:
    """Fait ce qui a été préparé, une seule fois, et note le résultat réel."""
    i = await _claim(auth, ini_id, auto)
    status, undo = "done", None
    try:
        if i["payload"].get("bookings"):
            result, undo = await _close_bookings(auth, i["payload"]["bookings"])
        elif i["payload"].get("tasks"):
            result, undo = await _move_tasks(auth, i["payload"]["tasks"])
        elif i["payload"].get("stamps"):
            result, undo = await _add_stamps(auth, i)
        elif i["payload"].get("run"):
            from . import automations
            result = await automations.approved(auth, i)
        elif i["payload"].get("site"):
            from . import assistant_site
            later = BackgroundTasks()
            await assistant_site.run(auth, i["id"], i["payload"]["site"], later)
            await later()   # e-mails et cartes : partis avant de dire que c'est fait
            result = i["payload"]["result"]
        elif i["payload"].get("messages"):
            result = await (_answer_request if i["kind"] == "reponse" else _send_offers)(auth, i)
        else:
            raise api_error(422, "nothing_to_do", "Il n'y a rien à faire automatiquement ici.")
    except HTTPException as exc:
        status, result = "failed", exc.detail.get("message", "Action impossible.") if isinstance(exc.detail, dict) else "Action impossible."
    except Exception:  # noqa: BLE001
        log.exception("initiative %s", ini_id)
        status, result = "failed", "Une erreur est survenue, rien d'autre n'a été tenté."
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await execute(conn, "UPDATE veanio_initiative SET status = :s, result = :r, undo = CAST(:u AS jsonb) WHERE id = :i", s=status, r=result[:500], u=j(undo) if undo else None, i=ini_id)
        await clients._audit(conn, auth, "autonomie.seul" if auto else "autonomie.action", ini_id, {"sujet": i["kind"], "etat": status})
    if status == "failed" and not auto:
        raise api_error(409, "not_done", result)
    return {"ok": status == "done", "result": result, "href": i["payload"].get("href"), "undo": bool(undo)}


async def _close_bookings(auth: Auth, ids: list[str]) -> tuple[str, dict]:
    done = []
    for b in ids:
        try:
            async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
                row = await fetch_one(conn, "SELECT status FROM booking WHERE id = :b", b=b)
            if row and row["status"] == "confirmed":   # annulé ou noté absent entre-temps : on n'y touche pas
                await business.patch_booking(UUID(b), business.BookingPatch(status="completed"), auth)
                done.append(b)
        except HTTPException:
            continue
    if not done:
        raise api_error(409, "nothing_left", "Ces rendez-vous ont déjà été traités.")
    return f"{len(done)} rendez-vous marqué{_s(len(done))} « terminé{_s(len(done))} ».", {"bookings": done}


async def _add_stamps(auth: Auth, i: dict) -> tuple[str, dict]:
    from . import loyalty
    later, done = BackgroundTasks(), []
    for card, visit in zip(i["payload"]["stamps"], i["payload"]["visits"]):
        try:
            async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:   # ajouté à la caisse entre-temps : on n'y revient pas
                if await fetch_one(conn, "SELECT 1 FROM loyalty_entry e JOIN booking b ON b.id = CAST(:b AS uuid) WHERE e.card_id = CAST(:c AS uuid) AND e.kind = 'earn' AND e.created_at > b.starts_at", b=visit, c=card):
                    continue
            await loyalty.earn(UUID(card), loyalty.EarnIn(request_id=f"visite-{visit}", confirm=True, note="Passage"), later, auth)
            async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
                e = await fetch_one(conn, "SELECT id FROM loyalty_entry WHERE request_id = :r", r=f"visite-{visit}")
            done.append({"card": card, "entry": str(e["id"])})
        except HTTPException:
            continue
    if not done:
        raise api_error(409, "nothing_left", "Ces tampons ont déjà été ajoutés.")
    await later()
    return f"{len(done)} tampon{_s(len(done))} ajouté{_s(len(done))}.", {"stamps": done}


async def _move_tasks(auth: Auth, tasks: list[dict]) -> tuple[str, dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await _tenant(conn, auth.tenant_id)
        rows = await fetch_all(conn, "UPDATE veanio_task SET due_on = :d WHERE id = ANY(CAST(:i AS uuid[])) AND done_at IS NULL AND due_on < :d RETURNING id", d=datetime.now(ZoneInfo(t["timezone"])).date(), i=[x["id"] for x in tasks])
    moved = {str(r["id"]) for r in rows}
    if not moved:
        raise api_error(409, "nothing_left", "Ces tâches ont déjà été faites ou déplacées.")
    return f"{len(moved)} tâche{_s(len(moved))} remise{_s(len(moved))} à aujourd'hui.", {"tasks": [x for x in tasks if x["id"] in moved]}


async def _answer_request(auth: Auth, i: dict) -> str:
    """Réponse à quelqu'un qui a écrit. La conversation reste « à traiter » : sa question attend toujours une vraie réponse."""
    m, ref = i["payload"]["messages"][0], i["payload"]["item"]
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t, row = await _tenant(conn, auth.tenant_id), await inbox._load(conn, ref)
        if row["stage"] not in inbox.OPEN:
            raise api_error(409, "handled", "Cette conversation a déjà été traitée.")
        if not row["email"]:
            raise api_error(422, "no_address", "Il n'y a plus d'adresse e-mail pour répondre.")
        n = await inbox.send_message(conn, auth.tenant_id, channel="email", to=row["email"], body=f"{m['text']}\n\n— {t['name']}", subject=f"Réponse de {t['name']}", key="reply")
        await execute(conn, "INSERT INTO exchange (tenant_id, request_id, kind, body, author_id, notification_id) VALUES (:t, :r, 'email', :b, :u, :n)", t=auth.tenant_id, r=row["id"], b=m["text"], u=auth.user_id, n=n)
    return f"Réponse envoyée à {m['name']}. La conversation reste à traiter."


async def _send_offers(auth: Auth, i: dict) -> str:
    sent, missed, slot = [], [], i["payload"].get("slot")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await _tenant(conn, auth.tenant_id)
        if slot and await fetch_one(conn, "SELECT 1 FROM booking WHERE resource_id = :r AND status IN ('held', 'confirmed', 'completed') AND time_range && tstzrange(:a, :b)",
                                    r=slot["resource_id"], a=datetime.fromisoformat(slot["start"]), b=datetime.fromisoformat(slot["end"])):
            raise api_error(409, "slot_taken", "Ce créneau vient d'être repris : je n'ai rien envoyé.")
        for m in i["payload"]["messages"]:
            try:
                async with conn.begin_nested():
                    c = await clients._load(conn, m["client_id"])
                    way = await _reach(conn, c)
                    recent = await fetch_one(conn, f"SELECT 1 FROM client f WHERE f.id = :i AND NOT ({QUIET})", i=c["id"])
                    if recent or not way or way[0] != m["channel"]:
                        missed.append(m["first"])
                        continue
                    contact = await fetch_one(conn, "SELECT id FROM contact WHERE client_id = :c ORDER BY created_at DESC LIMIT 1", c=c["id"])
                    when = campaigns.next_window(datetime.now(timezone.utc), t["timezone"], t["holidays_country"]) if way[0] == "sms" else None
                    await inbox.send_message(conn, auth.tenant_id, channel=way[0], to=way[1], body=_full(t, m, way[1]), subject=f"{'Une place s’est libérée' if slot else 'Des nouvelles'} {chez(t['name'])}" if way[0] == "email" else None,
                                             key="campaign", contact_id=contact["id"] if contact else None, when=when)
                    sent.append(m["first"])
            except HTTPException:
                missed.append(m["first"])
    if not sent:
        raise api_error(409, "not_sent", f"Rien n'est parti : {_names(missed)} ne peut plus être contacté, ou l'a déjà été ces deux dernières semaines." if missed else "Rien n'est parti.")
    return f"Message envoyé à {_names(sent)}." + (f" Pas à {_names(missed)} : refus, coordonnée manquante ou message déjà reçu récemment." if missed else "")


async def undo(auth: Auth, ini_id) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        i = await fetch_one(conn, "UPDATE veanio_initiative SET status = 'undone' WHERE id = :i AND status = 'done' AND undo IS NOT NULL AND (user_id IS NULL OR user_id = :u) RETURNING *", i=ini_id, u=auth.user_id)
        if not i:
            raise api_error(409, "cannot_undo", "Cette action ne peut pas être annulée, ou l'a déjà été.")
        for x in i["undo"].get("tasks", []):
            await execute(conn, "UPDATE veanio_task SET due_on = :d WHERE id = :i AND done_at IS NULL", d=date.fromisoformat(x["due_on"]), i=x["id"])
    back = 0
    for b in i["undo"].get("bookings", []):
        try:
            await agenda.reopen(UUID(b), auth)
            back += 1
        except HTTPException:
            continue
    if stamps := i["undo"].get("stamps"):
        from . import loyalty
        later = BackgroundTasks()
        for x in stamps:
            try:
                await loyalty.cancel_entry(UUID(x["card"]), UUID(x["entry"]), later, auth)
                back += 1
            except HTTPException:   # récompense déjà utilisée, ou trop ancien
                continue
        await later()
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        text = f"Annulé : {back} tampon{_s(back)} retiré{_s(back)}." if stamps else f"Annulé : {back} rendez-vous rouvert{_s(back)}." if i["undo"].get("bookings") else "Annulé : les tâches ont retrouvé leur date."
        await execute(conn, "UPDATE veanio_initiative SET result = :r WHERE id = :i", r=text, i=ini_id)
        await clients._audit(conn, auth, "autonomie.retour", ini_id, {"sujet": i["kind"]})
    return {"ok": True, "result": text}


# ----------------------------------------------------------------------------- seul, en tâche de fond

async def _grantor(conn, t: dict) -> Auth | None:
    """La personne qui a autorisé Veanio à agir seul, si elle est toujours responsable ici."""
    by = policy(t["settings"])["by"]
    m = await fetch_one(conn, "SELECT m.role, u.email, u.full_name FROM membership m JOIN app_user u ON u.id = m.user_id WHERE m.tenant_id = :t AND m.user_id = CAST(:u AS uuid) AND m.role IN ('owner', 'admin')", t=t["id"], u=by) if by else None
    return Auth(UUID(by), t["id"], m["role"], m["email"], m["full_name"], b"") if m else None


async def watch(tenant_id, now: datetime | None = None) -> int:
    """Un passage dans une entreprise : remarquer, prévenir si c'est urgent, faire ce qui est autorisé. Rend le nombre d'actions faites seul."""
    from ..billing.service import public_blocked
    from .push import send_all
    now = now or datetime.now(timezone.utc)
    async with tx(tenant_id=tenant_id) as conn:
        t = await _tenant(conn, tenant_id)
        p, hour = policy(t["settings"]), now.astimezone(ZoneInfo(t["timezone"])).hour
        if p["pause"] or t["is_demo"] or await public_blocked(conn):
            return 0
        fresh = await scan(conn, t, now)
        if DAY[0] <= hour < DAY[1]:
            for f in [f for f in fresh if f["kind"] == "creneau"][:1]:
                await send_all(conn, "Un créneau s'est libéré", f["title"], "/app/assistant")
        who = await _grantor(conn, t)
        alone = [k for k, v in p["levels"].items() if v == 4 and k != "brief"]
        used = (await fetch_one(conn, "SELECT count(*)::int AS n FROM veanio_initiative WHERE auto AND decided_at > now() - interval '24 hours'"))["n"]
        todo = await fetch_all(conn, "SELECT id, payload FROM veanio_initiative WHERE status = 'open' AND kind = ANY(:k) ORDER BY created_at LIMIT :n", k=alone, n=max(0, AUTO_CAP - used)) if who and alone and DAY[0] <= hour < DAY[1] else []
    done = 0
    for i in todo:
        if doable(i):
            done += (await run(who, i["id"], auto=True))["ok"]
    if who and p["levels"]["brief"] == 4 and hour == DAY[0]:
        done += await morning(who, t, now)
    return done


async def morning(auth: Auth, t: dict, now: datetime) -> int:
    from . import assistant
    from .push import send_all
    day = now.astimezone(ZoneInfo(t["timezone"])).date()
    said = await assistant.brief(auth, t)
    if not said["rows"]:
        return 0   # rien à dire : pas de notification pour rien
    async with tx(tenant_id=t["id"], user_id=auth.user_id) as conn:
        i = await _add(conn, t["id"], "brief", {"subject": day.isoformat(), "title": said["text"], "why": "", "payload": {"href": "/app/assistant"}, "expires_at": now + timedelta(hours=12)})
        if not i:
            return 0
        n = await send_all(conn, "Votre journée", said["text"], "/app/assistant")
        await execute(conn, "UPDATE veanio_initiative SET status = :s, auto = true, decided_at = now(), decided_by = :u, result = :r WHERE id = :i", i=i["id"], u=auth.user_id, s="done" if n else "failed",
                      r=f"Notification envoyée sur {n} appareil{_s(n)}." if n else "Préparé, mais aucun appareil n'est relié aux notifications.")
    return int(bool(n))


async def tick() -> int:
    """Appelé chaque minute par la tâche de fond ; chaque entreprise est regardée toutes les dix minutes."""
    async with tx() as conn:
        if not await lots.ready51(conn):
            return 0
        due = [r["tenant_id"] for r in await fetch_all(conn, "SELECT tenant_id FROM veanio_watch_due(20)")]
    done = 0
    for tenant_id in due:
        try:
            done += await watch(tenant_id)
        except Exception:  # noqa: BLE001
            log.exception("veilleur, entreprise %s", tenant_id)
    return done


# ----------------------------------------------------------------------------- écran

def card(i: dict, level: int) -> dict:
    p, ok = i["payload"], doable(i)
    return {"id": str(i["id"]), "kind": i["kind"], "label": KINDS[i["kind"]].label, "title": i["title"], "why": i["why"], "level": level, "at": i["created_at"], "href": p.get("href"), "tel": p.get("tel"),
            "messages": [{"name": m["name"], "channel": m["channel"], "text": m["text"]} for m in p.get("messages", [])] if level >= 2 else [],
            "action": summary(i) if ok and level >= 3 else None, "alone": ok and level == 4}


async def open_cards(conn, auth: Auth, t: dict, limit: int = 12) -> list[dict]:
    p = policy(t["settings"])
    if p["pause"]:
        return []
    rows = await fetch_all(conn, "SELECT * FROM veanio_initiative WHERE status = 'open' AND expires_at > now() AND (user_id IS NULL OR user_id = :u)"
                                 " ORDER BY array_position(ARRAY['automatisation', 'creneau', 'reponse', 'conge', 'avis', 'sans_rappel', 'tache', 'tampon', 'journee', 'bilan', 'relance'], kind), created_at DESC LIMIT :n", u=auth.user_id, n=limit)
    return [card(i, p["levels"][i["kind"]]) for i in rows if p["levels"][i["kind"]] and allowed(auth, i["kind"])]


async def journal(conn, auth: Auth, limit: int = 40) -> list[dict]:
    """Tout ce qui a été fait, par Veanio seul ou avec un accord, avec le résultat réel."""
    rows = await fetch_all(conn, """SELECT * FROM (
        SELECT i.id::text AS id, i.kind, i.title, i.result, i.status, i.auto, i.decided_at AS at, i.undo IS NOT NULL AND i.status = 'done' AS undo, u.full_name AS who
          FROM veanio_initiative i LEFT JOIN app_user u ON u.id = i.decided_by WHERE i.status IN ('done', 'undone', 'failed') AND (i.user_id IS NULL OR i.user_id = :u)
        UNION ALL SELECT a.id::text, 'demande', a.summary, NULL, a.status, false, a.decided_at, false, u.full_name FROM assistant_action a JOIN app_user u ON u.id = a.user_id
         WHERE a.user_id = :u AND a.status IN ('done', 'failed')) x ORDER BY at DESC NULLS LAST LIMIT :n""", u=auth.user_id, n=limit)
    return [{**r, "label": KINDS[r["kind"]].label if r["kind"] in KINDS else "Votre demande"} for r in rows]


@router.get("")
async def read(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready51(conn):
            return {"ready": False}
        t = await _tenant(conn, auth.tenant_id)
        await scan(conn, t)
        p = policy(t["settings"])
        by = await fetch_one(conn, "SELECT full_name FROM app_user WHERE id = CAST(:u AS uuid)", u=p["by"]) if p["by"] else None
        return {"ready": True, "pause": p["pause"], "can_set": auth.role in ("owner", "admin"), "by": by["full_name"] if by else None, "initiatives": await open_cards(conn, auth, t), "tasks": await tasks(conn, auth),
                "levels": [{"key": k, "label": v.label, "what": v.what, "level": p["levels"][k], "choices": [{"level": n, "label": LEVELS[n], "short": SHORT[n]} for n in choices(k)], "limit": v.limit} for k, v in KINDS.items() if k != "automatisation"]}


@router.get("/journal")
async def read_journal(auth: Auth = Depends(member)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        return await journal(conn, auth)


class LevelIn(BaseModel):
    key: str
    level: int = Field(ge=0, le=4)


async def _save(auth: Auth, patch: dict) -> None:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        t = await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t FOR UPDATE", t=auth.tenant_id)
        a = {**((t["settings"] or {}).get("autonomie") or {})}
        if "niveaux" in patch:
            a["niveaux"], a["par"], a["le"] = {**a.get("niveaux", {}), **patch["niveaux"]}, str(auth.user_id), datetime.now(timezone.utc).isoformat()
        if "pause" in patch:
            a["pause"] = patch["pause"]
        await execute(conn, "UPDATE tenant SET settings = settings || jsonb_build_object('autonomie', CAST(:a AS jsonb)) WHERE id = :t", a=j(a), t=auth.tenant_id)
        await clients._audit(conn, auth, "autonomie.reglage", None, patch)


@router.put("/levels")
async def set_level(body: LevelIn, auth: Auth = Depends(admin)) -> dict:
    if body.key not in KINDS or body.level not in choices(body.key):
        raise api_error(422, "level_unavailable", "Ce niveau n'existe pas pour ce sujet.")
    await _save(auth, {"niveaux": {body.key: body.level}})
    return {"ok": True}


class PauseIn(BaseModel):
    pause: bool


@router.put("/pause")
async def set_pause(body: PauseIn, auth: Auth = Depends(member)) -> dict:
    """Tout le monde peut arrêter ; seul un responsable peut relancer."""
    if not body.pause and auth.role == "member":
        raise api_error(403, "forbidden", "Seul un responsable peut relancer Veanio.")
    await _save(auth, {"pause": body.pause})
    return {"ok": True}


@router.post("/initiatives/{ini_id}/confirm")
async def confirm(ini_id: UUID, auth: Auth = Depends(member)) -> dict:
    return await run(auth, ini_id)


@router.post("/initiatives/{ini_id}/cancel")
async def dismiss(ini_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        await execute(conn, "UPDATE veanio_initiative SET status = 'dismissed', decided_at = now(), decided_by = :u WHERE id = :i AND status = 'open' AND (user_id IS NULL OR user_id = :u)", i=ini_id, u=auth.user_id)
    return {"ok": True}


@router.post("/initiatives/{ini_id}/undo")
async def go_back(ini_id: UUID, auth: Auth = Depends(member)) -> dict:
    return await undo(auth, ini_id)


# ----------------------------------------------------------------------------- tâches

def _task(r: dict) -> dict:
    return {"id": str(r["id"]), "title": r["title"], "due_on": r["due_on"].isoformat() if r["due_on"] else None, "due_at": f"{r['due_at']:%H:%M}" if r["due_at"] else None, "urgent": r["urgent"], "done": r["done_at"] is not None}


async def tasks(conn, auth: Auth, until: date | None = None) -> list[dict]:
    rows = await fetch_all(conn, "SELECT * FROM veanio_task WHERE user_id = :u AND (done_at IS NULL OR done_at > now() - interval '12 hours') AND (CAST(:d AS date) IS NULL OR due_on IS NULL OR due_on <= :d)"
                                 " ORDER BY done_at IS NOT NULL, due_on NULLS LAST, urgent DESC, due_at NULLS LAST, created_at LIMIT 60", u=auth.user_id, d=until)
    return [_task(r) for r in rows]


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    due_on: date | None = None
    due_at: time | None = None
    urgent: bool = False


async def add_task(conn, auth: Auth, title: str, due_on: date | None = None, due_at: time | None = None, urgent: bool = False) -> dict:
    if (await fetch_one(conn, "SELECT count(*)::int AS n FROM veanio_task WHERE user_id = :u AND done_at IS NULL", u=auth.user_id))["n"] >= 200:
        raise api_error(409, "too_many_tasks", "Vous avez déjà 200 tâches en cours. Terminez-en quelques-unes d'abord.")
    return _task(await fetch_one(conn, "INSERT INTO veanio_task (tenant_id, user_id, title, due_on, due_at, urgent) VALUES (:t, :u, :ti, :d, :h, :x) RETURNING *", t=auth.tenant_id, u=auth.user_id, ti=title.strip()[:200], d=due_on, h=due_at, x=urgent))


@router.post("/tasks", status_code=201)
async def create_task(body: TaskIn, auth: Auth = Depends(member)) -> dict:
    if not body.title.strip():
        raise api_error(422, "validation", "Écrivez la tâche.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        return await add_task(conn, auth, body.title, body.due_on, body.due_at, body.urgent)


class TaskPatch(BaseModel):
    done: bool


@router.patch("/tasks/{task_id}")
async def check_task(task_id: UUID, body: TaskPatch, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        r = await fetch_one(conn, "UPDATE veanio_task SET done_at = CASE WHEN :d THEN now() END WHERE id = :i AND user_id = :u RETURNING *", d=body.done, i=task_id, u=auth.user_id)
    if not r:
        raise api_error(404, "not_found", "Tâche introuvable.")
    return _task(r)


@router.delete("/tasks/{task_id}")
async def drop_task(task_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        await execute(conn, "DELETE FROM veanio_task WHERE id = :i AND user_id = :u", i=task_id, u=auth.user_id)
    return {"ok": True}


# ----------------------------------------------------------------------------- mémoire

class MemoryIn(BaseModel):
    text: str = Field(min_length=2, max_length=500)


async def remember(conn, auth: Auth, text: str) -> dict:
    if (await fetch_one(conn, "SELECT count(*)::int AS n FROM veanio_memory WHERE user_id = :u", u=auth.user_id))["n"] >= 200:
        raise api_error(409, "memory_full", "Ma mémoire est pleine (200 notes). Effacez-en quelques-unes dans « Autonomie et mémoire ».")
    r = await fetch_one(conn, "INSERT INTO veanio_memory (tenant_id, user_id, text) VALUES (:t, :u, :x) RETURNING id, text, updated_at", t=auth.tenant_id, u=auth.user_id, x=text.strip()[:500])
    return {**r, "id": str(r["id"])}


async def recall(conn, auth: Auth) -> list[dict]:
    return [{**r, "id": str(r["id"])} for r in await fetch_all(conn, "SELECT id, text, updated_at FROM veanio_memory WHERE user_id = :u ORDER BY updated_at DESC LIMIT 200", u=auth.user_id)]


@router.get("/memory")
async def read_memory(auth: Auth = Depends(member)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        return await recall(conn, auth)


@router.post("/memory", status_code=201)
async def add_memory(body: MemoryIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        return await remember(conn, auth, body.text)


@router.put("/memory/{note_id}")
async def edit_memory(note_id: UUID, body: MemoryIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        r = await fetch_one(conn, "UPDATE veanio_memory SET text = :x, updated_at = now() WHERE id = :i AND user_id = :u RETURNING id", x=body.text.strip(), i=note_id, u=auth.user_id)
    if not r:
        raise api_error(404, "not_found", "Note introuvable.")
    return {"ok": True}


@router.delete("/memory/{note_id}")
async def drop_memory(note_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need51(conn)
        await execute(conn, "DELETE FROM veanio_memory WHERE id = :i AND user_id = :u", i=note_id, u=auth.user_id)
    return {"ok": True}
