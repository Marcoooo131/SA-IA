"""Automatisations : « Quand un client annule, préviens-moi ». Une phrase devient une règle, qui travaille même quand Veanio est fermé.

Déclencheur → condition → délai → action. Aucune intelligence artificielle : ce qui n'est pas compris est dit, jamais deviné.
Garde-fous : rien de ce qui s'est passé avant l'activation ne compte ; une même chose ne déclenche qu'une fois ; la situation est relue au moment d'agir ;
un message à un client attend votre accord, sauf si le responsable a choisi « envoyer sans me demander » (jamais pour une offre commerciale) ;
50 déclenchements par jour et par règle ; la pause de Veanio les arrête toutes ; les droits sont ceux de la personne qui l'a créée, relus à chaque fois.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import ROLE_LEVEL, Auth, require_role
from ..errors import api_error
from ..telephony import phone
from . import assistant_site, autonomy, campaigns, clients, inbox, lots, message_templates, missions
from .understand import DAYS, NUMBERS, plain, remind

router = APIRouter(prefix="/api/assistant/automations", tags=["automatisations"])
member, admin = require_role("member"), require_role("admin")
log = logging.getLogger("venio.automations")
MAX_RULES, PER_DAY, TRIES = 20, 50, (1, 5, 30, 120, 720)   # minutes avant chaque nouvel essai d'un connecteur

EVENTS: dict[str, str] = {   # clé → ce qui est dit à l'écran
    "rdv_nouveau": "un rendez-vous est pris", "rdv_annule": "un rendez-vous est annulé", "rdv_termine": "un rendez-vous se termine", "absence": "un client ne vient pas",
    "client_nouveau": "un nouveau client arrive", "appel_manque": "vous manquez un appel", "message": "quelqu'un vous écrit", "avis": "un avis arrive", "stock_bas": "un produit devient bas", "horaire": "l'heure arrive",
}
NEW_CLIENT = r"\b(?:nouveau|nouvelle|nouveaux|nouvelles) clients?\b|\bpremiere visite\b"
WHEN: tuple[tuple[str, str], ...] = (
    ("absence", r"\b(?:ne vien(?:t|nent) pas|n'est pas venue?|absente?|absence d'un client|lapin|ne se presente pas)\b"),
    ("rdv_annule", r"\bannul(?:e|ent|ation|ations|ee?s?)\b"),
    ("avis", r"\bavis\b"),
    ("stock_bas", r"\bstock\b|\brupture\b|\bproduits? (?:manque|bas|a commander)\b"),
    ("appel_manque", r"\bappels? manques?\b|\b(?:manque|rate|loupe)s? (?:un|mon|d'un|l')? ?appel\b|\bappel (?:est )?manque\b"),
    ("rdv_termine", r"\bapres (?:chaque |un |une |mes |son |sa |leur |tous les |le |la )|\b(?:rendez[- ]vous|rdv|prestation) (?:est |sont )?(?:termine|fini|passe)e?s?\b|\blendemain\b"),
    ("client_nouveau", NEW_CLIENT + r"(?! (?:reserve|prend))"),
    ("message", r"\b(?:messages?|demandes?)\b|\bm'ecri(?:t|vent)\b"),
    ("rdv_nouveau", r"\b(?:rendez[- ]vous|rdv|reservations?)\b|\breserve(?:nt)?\b"),
)
CLOCK = re.compile(rf"\b(?:tous les|toutes les|chaque|le) (jours?|matins?|soirs?|semaines?|(?:{'|'.join(DAYS)})s?)\b(?:(?: matins?| soirs?)?(?: a | vers )(\d{{1,2}}) ?(?:h|heures?|:) ?(\d{{2}})?)?")
START = r"(?:quand|lorsqu[e']|des qu[e']|a chaque(?: fois qu[e'])?|chaque fois qu[e']|si\b|apres (?:chaque|un|une)\b|(?:\w+ (?:minutes?|heures?|jours?|semaines?|mois)|le lendemain) (?:apres|d'un|d'une|de chaque)|tous les|toutes les|chaque)"
ACT = r"(?:previens|prevenir|avertis|notifie|alerte|envoie|envoyer|ecris|ecrire|ajoute|ajouter|cree|creer|note|rappelle|fais|donne|dis|montre|transmets|remercie|confirme)"
DELAY = re.compile(rf"\b(\d{{1,3}}|{'|'.join(NUMBERS)}) (minute|heure|jour|semaine|mois)s? (?:apres|plus tard)\b|\b(lendemain)\b")
BEFORE = re.compile(r"\b(?:avant (?:chaque|un|une|le|son)|la veille)\b")
OFFER = re.compile(r"promo|remise|reduction|offre|offert|\d ?%|\d ?(?:€|euros?)|profite|bon plan|parrain|revenez|manque(?:z|r)? pas|nouveaute")


def _reply(text: str, rows: list[dict] | None = None, actions: list[dict] | None = None, ask: list[str] | None = None, **more) -> dict:
    return {"text": text, "rows": rows or [], "actions": actions or [], "suggestions": ask or [], **more}


def _row(title: str, sub: str = "", href: str | None = None) -> dict:
    return {"title": title, "sub": sub, "href": href}


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ----------------------------------------------------------------------------- comprendre

LIST = re.compile(r"\b(?:mes|les|quelles) automatisations?\b|\bmes regles\b")
SWITCH = re.compile(r"^(arrete|stoppe|coupe|desactive|supprime|enleve|active|reactive|relance|remets) (?:l'|la |ma |mon )?(?:automatisation|regle)s?\b ?(.*)")
EXAMPLES = ["Quand un client annule, préviens-moi", "Tous les lundis à 8h, envoie-moi mes rendez-vous de la semaine", "Le lendemain d'un rendez-vous, écris au client : Merci de votre visite !"]


def recognise(raw: str) -> tuple[str, Any] | None:
    said = assistant_site.CALLED.sub("", raw).strip()
    full = remind(said)
    ask, (head, told) = said.rstrip(" .!?"), _told(full)   # la ponctuation d'un message dicté fait partie du message
    head = head.rstrip(" .!?")
    t = plain(head)
    if m := SWITCH.search(t):
        return "changer", (m[1], m[2])
    if LIST.search(t):
        return "lister", None
    if re.match(rf"{START}", t) and re.search(rf"\b{ACT}\b", t):
        m = re.search(rf"(?:,|\balors\b|\s)\s*\b(?={ACT}\b)", t)
        return "creer", (t[:m.start()].strip(" ,"), head[m.end():].strip() if len(t) == len(head) else t[m.end():].strip(), told, ask) if m else None
    if (m := re.match(rf"({ACT}\b.*?),? (?={START})", t)) and not re.search(r"\bde\b.*\bquand\b", t[:m.end()]):
        return "creer", (t[m.end():].strip(), (head[:m.end(1)] if len(t) == len(head) else m[1]).strip(), told, ask)
    return None


def _told(ask: str) -> tuple[str, str]:
    """Le message dicté après « : », à garder mot pour mot."""
    m = re.search(r"\s?:\s(?=.{2,})", ask)
    return (ask[:m.start()], ask[m.end():].strip(" «»\"“”")) if m else (ask, "")


def _delay(t: str) -> int:
    """En minutes."""
    m = DELAY.search(t)
    if not m:
        return 0
    if m[3]:
        return 1440
    n = int(m[1]) if m[1].isdigit() else NUMBERS[m[1]]
    return n * {"minute": 1, "heure": 60, "jour": 1440, "semaine": 10080, "mois": 43200}[m[2]]


def _span(minutes: int) -> str:
    for size, one, many in ((43200, "un mois", "mois"), (10080, "une semaine", "semaines"), (1440, "un jour", "jours"), (60, "une heure", "heures"), (1, "une minute", "minutes")):
        if minutes >= size and minutes % size == 0:
            return one if minutes == size else f"{minutes // size} {many}"
    return f"{minutes} minutes"


def read_trigger(t: str, services: list[dict]) -> dict | str:
    """La partie « quand ». Rend la règle, ou ce qui manque, en clair."""
    if BEFORE.search(t):
        return "Je ne déclenche rien avant un rendez-vous : les rappels aux clients la veille existent déjà, ils se règlent dans Paramètres, onglet Notifications."
    delay = _delay(t)
    if (c := CLOCK.search(t)) and not re.search(r"\b(?:annul|avis|appel|client|rendez[- ]vous|rdv|reserv|stock)", t[:c.start()]):
        word = c[1].rstrip("s")
        hour, minute = int(c[2]) if c[2] else 18 if "soir" in t else 8, int(c[3] or 0)
        if hour > 23 or minute > 59:
            return "Cette heure n'existe pas."
        return {"on": "horaire", "days": [DAYS.index(word) + 1] if word in DAYS else [1] if word == "semaine" else list(range(1, 8)), "at": f"{hour:02d}:{minute:02d}"}
    on = next((k for k, rule in WHEN if re.search(rule, t)), None)
    if not on:
        return "Je ne sais pas encore surveiller cela. Je peux réagir quand " + ", ".join(v for k, v in EVENTS.items() if k != "horaire") + ", ou à heure fixe."
    out: dict[str, Any] = {"on": on, **({"delay": delay} if delay else {})}
    if on == "avis":
        if m := re.search(r"\b([1-5]) etoiles?(?: (ou moins|ou plus|et moins|et plus))?|\b(negatif|mauvais|positif|bon)\b", t):
            low = m[3] in ("negatif", "mauvais") if m[3] else "moins" in (m[2] or "")
            out |= {"max": int(m[1] or 3)} if low else {"min": int(m[1] or 4)} if m[3] or "plus" in (m[2] or "") else {"min": int(m[1]), "max": int(m[1])}
    if on.startswith("rdv") or on == "absence":
        words = set(re.findall(r"[a-z0-9]+", t))
        hits = [(len([w for w in re.findall(r"[a-z0-9]+", plain(s["name"])) if len(w) > 3 and (w in words or w + "s" in words)]), s) for s in services]
        best = max((n for n, _ in hits), default=0)
        if best and len(same := [s for n, s in hits if n == best]) <= 3:
            out["services"], out["service_names"] = [str(s["id"]) for s in same], [s["name"] for s in same]
        if re.search(NEW_CLIENT, t):
            out["first"] = True
    return out


def read_action(raw: str, told: str, trigger: dict, hooks: list[dict]) -> dict | str:
    t = plain(raw)
    for h in hooks:   # « envoie-le à Make » : le nom donné au connecteur
        if re.search(rf"\b(?:a|vers|sur|dans) {re.escape(plain(h['name']))}$", t) or t in (f"previens {plain(h['name'])}", f"notifie {plain(h['name'])}"):
            return {"do": "connecteur", "hook": str(h["id"]), "hook_name": h["name"]}
    if m := re.match(r"(?:ajoute|cree|note)(?:[- ]moi)? (?:une |la )?(?:nouvelle )?tache\b ?(?:de |d'|pour |:)? ?(.*)|rappelle[- ]moi (?:de |d'|qu[e'] ?)(.+)|note[- ]moi (?:de |d')(.+)", t):
        text = told or next((x for x in m.groups() if x), "")
        return {"do": "tache", "text": text[:1].upper() + text[1:160]} if text else "Quelle tâche ? Écrivez-la après deux-points, par exemple « ajoute une tâche : vérifier les serviettes »."
    if re.match(r"confirme\b", t):
        return "deja_confirme"
    if re.match(r"(?:envoie|ecris|remercie|dis|previens)(?:[- ]lui)?\b", t) and (re.search(r"[- ]lui\b|\b(?:au|le|la|a la|a ce|a cette|un) cliente?\b|\baux? clients?\b|\bcette personne\b", t) or (told and not re.search(r"[- ]moi\b", t))):
        if not told:
            return "Quel message ? Écrivez-le après deux-points, par exemple « écris au client : Merci de votre visite ! »."
        if trigger["on"] in ("horaire", "stock_bas"):
            return "Il n'y a pas de client dans cette règle : je ne saurais pas à qui écrire."
        return {"do": "ecrire", "text": told[:480], "channel": "sms" if re.search(r"\bsms\b|\btexto\b", t) else "email" if re.search(r"\b(?:e-?mail|mail|courriel)\b", t) else None}
    if re.match(r"(?:previens|avertis|notifie|alerte)[- ]moi\b|dis[- ]le[- ]moi\b|fais[- ]moi signe\b|envoie[- ]moi (?:une )?(?:notification|alerte)\b|(?:previens|avertis|notifie|alerte)$", t):
        return {"do": "prevenir"}
    if m := re.match(r"(?:envoie|donne|fais|montre|dis|prepare)[- ]moi (.+)", t):
        return {"do": "rapport", "ask": (m[1] if len(t) != len(raw) else raw[m.start(1):]).strip()} if trigger["on"] == "horaire" else {"do": "prevenir"}
    return "Je sais vous prévenir, ajouter une tâche, écrire au client ou envoyer l'information à un connecteur. Dites-le avec l'un de ces verbes."


def offer(text: str, delay: int = 0) -> bool:
    """Un message commercial, ou qui arrive plus d'une semaine après : il lui faut toujours un accord, et un lien de refus."""
    return bool(OFFER.search(plain(text))) or delay > 10080


def name_of(trigger: dict, action: dict) -> str:
    on = trigger["on"]
    if on == "horaire":
        d = trigger["days"]
        when = f"{'Tous les jours' if len(d) == 7 else f'Tous les {DAYS[d[0] - 1]}s'} à {int(trigger['at'][:2])}h{trigger['at'][3:] if trigger['at'][3:] != '00' else ''}"
    else:
        what = f" ({', '.join(trigger['service_names'])})" if trigger.get("service_names") else ""
        note = (f" de {trigger['min']} étoiles" if trigger.get("min") == trigger.get("max") else f" de {trigger['max']} étoiles ou moins" if "max" in trigger else f" de {trigger['min']} étoiles ou plus") if on == "avis" and ("min" in trigger or "max" in trigger) else ""
        base = EVENTS[on].replace("un avis", f"un avis{note}") + what + (" par un nouveau client" if trigger.get("first") else "")
        when = f"{_span(trigger['delay'])[0].upper() + _span(trigger['delay'])[1:]} après, quand {base}" if trigger.get("delay") else f"Quand {base}"
    do = {"prevenir": "vous prévenir", "tache": f"ajouter la tâche « {action.get('text')} »", "ecrire": f"écrire au client{' par SMS' if action.get('channel') == 'sms' else ' par e-mail' if action.get('channel') == 'email' else ''} : « {action.get('text')} »",
          "rapport": f"vous envoyer « {action.get('ask')} »", "connecteur": f"envoyer à « {action.get('hook_name')} »"}[action["do"]]
    return f"{when} : {do}."[:300]


async def answer(auth: Auth, t: dict, tools, found: tuple[str, Any]) -> dict:
    kind, x = found
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        services = await fetch_all(conn, "SELECT id, name FROM service WHERE is_active ORDER BY created_at")
        hooks = await fetch_all(conn, "SELECT id, name FROM veanio_hook ORDER BY created_at")
        rules = await fetch_all(conn, "SELECT * FROM veanio_automation ORDER BY created_at DESC")
    if kind == "lister":
        return _reply(f"{len(rules)} automatisation{'s' if len(rules) > 1 else ''}." if rules else "Aucune automatisation pour l'instant. Décrivez-la-moi en une phrase.",
                      [_row(r["name"], "Active" if r["active"] else "En pause", "/app/assistant?vue=automatisations") for r in rules], ask=None if rules else EXAMPLES[:2])
    if kind == "changer":
        verb, which = x
        words = {w[:5] for w in re.findall(r"[a-z0-9]+", which) if len(w) > 3}   # « annulation » désigne la règle « … est annulé »
        hit = [r for r in rules if words & {w[:5] for w in re.findall(r"[a-z0-9]+", plain(r["name"]))}] if words else rules
        if len(hit) != 1:
            return _reply("Laquelle ? Touchez-la pour la changer." if rules else "Vous n'avez aucune automatisation.", [_row(r["name"], "Active" if r["active"] else "En pause", "/app/assistant?vue=automatisations") for r in (hit or rules)[:6]])
        on = verb in ("active", "reactive", "relance", "remets")
        what = "Supprimer" if verb in ("supprime", "enleve") else "Remettre en route" if on else "Mettre en pause"
        got = await tools._prepare(auth, "site", {"do": "automatisation_changer", "id": str(hit[0]["id"]), "to": "supprimer" if what == "Supprimer" else on}, f"{what} l'automatisation « {hit[0]['name'].rstrip('.')} ».")
        return _reply("Voici ce que je propose.", actions=[{"id": got["action_id"], "summary": got["resume"]}])
    when, act, told, said = x
    trigger = read_trigger(when, services)
    if isinstance(trigger, str):
        return _reply(trigger, ask=EXAMPLES[:2])
    action = read_action(act, told, trigger, hooks)
    if action == "deja_confirme":
        return _reply("C'est déjà automatique : chaque rendez-vous pris déclenche une confirmation par e-mail au client, dès qu'il a laissé son adresse, puis un rappel la veille. Vous n'avez rien à créer.",
                      [_row("Textes des messages", "Voir et modifier", "/app/messages?onglet=modeles"), _row("Notifications", "Rappels par SMS", "/app/parametres?onglet=notifications")])
    if isinstance(action, str):
        return _reply(action)
    if action["do"] == "ecrire" and trigger["on"] == "appel_manque":
        return _reply("Pour un appel manqué, Veanio a déjà une réponse automatique par SMS, avec vos horaires, vos crédits et les refus. C'est elle qu'il faut activer.", [_row("Réponse aux appels manqués", "Voir le réglage", "/app/appels")], ask=["Active la réponse automatique aux appels manqués"])
    if action["do"] == "connecteur" and ROLE_LEVEL[auth.role] < ROLE_LEVEL["admin"]:
        return _reply("Envoyer des informations à un autre service est réservé au responsable.")
    if action["do"] == "rapport":   # essayée tout de suite : une règle qui ne saurait pas répondre n'est pas créée
        a = await _report(auth, t, tools, action["ask"])
        if a is None:
            return _reply(f"Je ne sais pas encore préparer « {action['ask']} ». Je sais envoyer votre brief, vos rendez-vous, qui attend une réponse, qui n'est pas revenu, vos chiffres ou votre stock.")
    name = name_of(trigger, action)
    rows = [_row("Déclencheur", _when_text(trigger)), _row("Action", _do_text(action, trigger))]
    if trigger["on"] != "horaire":
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            last = await _last(conn, trigger)
        rows.append(_row("Avec votre dernier cas", await _would(auth, t, trigger, action, last) if last else "Rien de semblable ces 60 derniers jours."))
    got = await tools._prepare(auth, "site", {"do": "automatisation", "name": name, "said": said[:500], "trigger": trigger, "action": action}, f"Créer l'automatisation. {name}")
    return _reply("Voici la règle que j'ai comprise. Elle ne commence qu'après votre accord.", rows, [{"id": got["action_id"], "summary": got["resume"]}])


def _when_text(tr: dict) -> str:
    full = name_of(tr, {"do": "prevenir"})
    return full[:full.rindex(" : ")]


def _do_text(a: dict, tr: dict) -> str:
    return {"prevenir": "Une notification sur vos appareils, sinon un e-mail.", "tache": f"« {a.get('text')} » dans vos tâches, avec le nom du client.", "rapport": f"« {a.get('ask')} » par e-mail, et une notification.",
            "connecteur": f"L'information part vers « {a.get('hook_name')} », signée."}.get(a["do"]) or f"« {a['text']} » " + ("Je vous le montre avant chaque envoi : c'est une offre." if offer(a["text"], tr.get("delay", 0)) else "Je vous le montre avant chaque envoi.")


# ----------------------------------------------------------------------------- remarquer

BOOKING = """SELECT b.id::text AS ref, c.client_id, c.first_name, c.last_name, s.name AS service, b.starts_at, b.ends_at, b.status, {at} AS at FROM booking b JOIN service s ON s.id = b.service_id
  LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id {join} WHERE {at} > :since AND {at} <= :now AND {status}
  AND (:any OR b.service_id = ANY(CAST(:services AS uuid[]))) AND (NOT :first OR NOT EXISTS (SELECT 1 FROM booking x JOIN case_file xf ON xf.id = x.case_file_id JOIN contact xc ON xc.id = xf.contact_id
       WHERE xc.client_id = c.client_id AND x.id <> b.id AND x.created_at < b.created_at AND x.status IN ('confirmed', 'completed'))) ORDER BY {at} DESC LIMIT 60"""
EVENT = "JOIN LATERAL (SELECT max(e.created_at) AS at FROM booking_event e WHERE e.booking_id = b.id AND e.action = '{0}') ev ON ev.at IS NOT NULL"
SQL = {
    "rdv_nouveau": BOOKING.format(at="b.created_at", join="", status="b.status IN ('confirmed', 'completed')"),
    "rdv_annule": BOOKING.format(at="ev.at", join=EVENT.format("cancelled"), status="b.status = 'cancelled'"),
    "absence": BOOKING.format(at="ev.at", join=EVENT.format("no_show"), status="b.status = 'no_show'"),
    "rdv_termine": BOOKING.format(at="b.ends_at", join="", status="b.status IN ('confirmed', 'completed')"),
    "client_nouveau": "SELECT id::text AS ref, id AS client_id, first_name, last_name, created_at AS at FROM client WHERE created_at > :since AND created_at <= :now ORDER BY created_at DESC LIMIT 60",
    "appel_manque": "SELECT id::text AS ref, from_number, callback_name, created_at AS at FROM missed_call_recovery WHERE decision <> 'pending' AND created_at > :since AND created_at <= :now ORDER BY created_at DESC LIMIT 60",
    "message": "SELECT id::text AS ref, name, left(message, 160) AS note, created_at AS at FROM contact_request WHERE created_at > :since AND created_at <= :now ORDER BY created_at DESC LIMIT 60",
    "avis": "SELECT r.id::text AS ref, r.author_name AS name, r.rating, left(r.comment, 160) AS note, r.submitted_at AS at, c.client_id, c.first_name, c.last_name FROM review r JOIN booking b ON b.id = r.booking_id LEFT JOIN case_file cf ON cf.id = b.case_file_id"
            " LEFT JOIN contact c ON c.id = cf.contact_id WHERE r.submitted_at > :since AND r.submitted_at <= :now AND r.rating BETWEEN :lo AND :hi ORDER BY r.submitted_at DESC LIMIT 60",
    "stock_bas": "SELECT id::text || to_char(updated_at, ':YYYYMMDD') AS ref, name, updated_at AS at FROM stock_item WHERE archived_at IS NULL AND alert_at IS NOT NULL AND quantity <= alert_at AND updated_at > :since AND updated_at <= :now ORDER BY updated_at DESC LIMIT 60",
}
HREF = {"client_nouveau": "/app/clients?fiche={}", "appel_manque": "/app/messages?id=a-{}", "message": "/app/messages?id=m-{}", "avis": "/app/avis", "stock_bas": "/app/stock?onglet=commander"}


async def events(conn, tr: dict, since: datetime, now: datetime) -> list[dict]:
    on = tr["on"]
    if on == "stock_bas" and not await lots.ready52(conn):
        return []
    p: dict[str, Any] = {"since": since, "now": now}
    if on.startswith("rdv") or on == "absence":
        p |= {"any": not tr.get("services"), "services": tr.get("services") or [], "first": bool(tr.get("first"))}
    if on == "avis":
        p |= {"lo": tr.get("min", 1), "hi": tr.get("max", 5)}
    return [_event(on, r) for r in await fetch_all(conn, SQL[on], **p)]


def _event(on: str, r: dict) -> dict:
    who = " ".join(x for x in (r.get("first_name"), r.get("last_name")) if x) or r.get("callback_name") or r.get("name") or (phone.display(r["from_number"]) if r.get("from_number") else "Un client")
    return {"ref": r["ref"], "at": r["at"], "client_id": str(r["client_id"]) if r.get("client_id") else None, "first": r.get("first_name") or "", "who": who, "service": r.get("service"), "starts_at": r.get("starts_at"),
            "note": r.get("note") or "", "rating": r.get("rating"), "href": f"/app/agenda?rdv={r['ref']}" if "service" in r else HREF[on].format(r["ref"])}


def _title(on: str, e: dict, tz: str) -> str:
    when = f"{e['service']}, {autonomy._when(e['starts_at'], tz)}" if e.get("service") else ""
    return {"rdv_nouveau": f"Nouveau rendez-vous : {e['who']}, {when}", "rdv_annule": f"{e['who']} a annulé : {when}", "absence": f"{e['who']} n'est pas venu : {when}", "rdv_termine": f"Rendez-vous terminé : {e['who']}, {when}",
            "client_nouveau": f"Nouveau client : {e['who']}", "appel_manque": f"Appel manqué : {e['who']}", "message": f"{e['who']} vous écrit : « {e['note']} »", "avis": f"Avis de {e['who']}, {e['rating']} étoile{'s' if (e['rating'] or 0) > 1 else ''}{' : « ' + e['note'] + ' »' if e['note'] else ''}",
            "stock_bas": f"Stock bas : {e['who']}"}[on][:300]


async def _last(conn, tr: dict) -> dict | None:
    return next(iter(await events(conn, tr, _now() - timedelta(days=60), _now())), None)


def _fill(text: str, e: dict, t: dict) -> str:
    return message_templates.fill(text, {"prenom": e["first"], "nom": "", "entreprise": t["name"], "lien": autonomy._link(t), "date": autonomy._when(e["starts_at"], t["timezone"]) if e.get("starts_at") else "", "prestation": e.get("service") or ""})


async def _would(auth: Auth, t: dict, tr: dict, a: dict, e: dict) -> str:
    """Ce qui se serait passé, sans rien faire."""
    title = _title(tr["on"], e, t["timezone"])
    if a["do"] == "tache":
        return f"{title}. J'aurais ajouté « {a['text']} ({e['who']}) »."
    if a["do"] != "ecrire":
        return f"{title}."
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        way = await _way(conn, a, e)
    return f"{title}. {'SMS' if way[0] == 'sms' else 'E-mail'} à {e['who']} : « {_fill(a['text'], e, t)} »" if way else f"{title}. Je n'aurais pas pu lui écrire : aucune adresse, ou il a refusé."


# ----------------------------------------------------------------------------- agir

async def _way(conn, a: dict, e: dict) -> tuple[str, str] | None:
    """Par où écrire. Un client qui a dit non, ou sans adresse, n'est jamais contacté."""
    if not e.get("client_id"):
        return None
    c = await fetch_one(conn, "SELECT email::text AS email, phone FROM client WHERE id = :i", i=e["client_id"])
    if not c:
        return None
    if a.get("channel"):
        c = {**c, ("phone" if a["channel"] == "email" else "email"): None}
    return await autonomy._reach(conn, c)


async def _report(auth: Auth, t: dict, tools, ask: str) -> dict | None:
    """Une lecture seulement : si la demande préparait une action, elle est abandonnée."""
    from . import assistant_local
    a = await assistant_local.answer(auth, t, tools, ask[0].upper() + ask[1:], solo=True)
    if a.get("actions"):
        await tools._drop(auth, a["actions"])
        return None
    return a if a.get("rows") or (a.get("text") and assistant_site.recognise(ask) or missions._known(ask)) else None


async def look(conn, t: dict, now: datetime) -> int:
    """Ce qui vient de se passer, pour chaque règle active : une ligne par déclenchement."""
    n = 0
    for r in await fetch_all(conn, "SELECT * FROM veanio_automation WHERE active"):
        tr = r["trigger"]
        try:
            async with conn.begin_nested():
                if tr["on"] == "horaire":
                    local = now.astimezone(ZoneInfo(t["timezone"]))
                    at = datetime.combine(local.date(), time.fromisoformat(tr["at"]), local.tzinfo)
                    found = [{"ref": local.date().isoformat(), "at": at, "client_id": None}] if local.isoweekday() in tr["days"] and at <= local < at + timedelta(hours=2) and at > r["since"] else []
                else:
                    found = await events(conn, tr, max(r["since"], now - timedelta(days=2)), now)
                for e in found:
                    title = r["name"] if tr["on"] == "horaire" else _title(tr["on"], e, t["timezone"])
                    row = await fetch_one(conn, "INSERT INTO veanio_run (tenant_id, automation_id, subject, title, payload, client_ids, due_at) VALUES (:t, :a, :s, :ti, CAST(:p AS jsonb), CAST(:c AS uuid[]), :d) ON CONFLICT (automation_id, subject) DO NOTHING RETURNING id",
                                          t=t["id"], a=r["id"], s=e["ref"][:120], ti=title[:300], p=j(e), c=[e["client_id"]] if e["client_id"] else [], d=e["at"] + timedelta(minutes=tr.get("delay", 0)))
                    n += bool(row)
        except Exception:  # noqa: BLE001 — une règle en panne n'empêche pas les autres
            log.exception("automatisation %s", r["id"])
    return n


async def work(t: dict, now: datetime) -> int:
    """Fait ce qui est arrivé à échéance. Chaque déclenchement est pris une seule fois."""
    done, hour = 0, now.astimezone(ZoneInfo(t["timezone"])).hour
    for _ in range(40):
        async with tx(tenant_id=t["id"]) as conn:
            run = await fetch_one(conn, "UPDATE veanio_run SET status = 'cours', tries = tries + 1 WHERE id = (SELECT id FROM veanio_run WHERE status = 'prevu' AND due_at <= :n ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *", n=now)
            if not run:
                break
            r = await fetch_one(conn, "SELECT * FROM veanio_automation WHERE id = :i", i=run["automation_id"])
            who = await missions.owner_of(conn, r)
            today = (await fetch_one(conn, "SELECT count(*)::int AS n FROM veanio_run WHERE automation_id = :a AND status IN ('fait', 'demande') AND created_at > now() - interval '24 hours'", a=r["id"]))["n"]
        if not r["active"] or not who:
            state, result, wait = "ignore", "Règle arrêtée entre-temps." if who else "La personne qui a créé cette règle n'est plus dans l'équipe.", None
        elif today >= PER_DAY:
            state, result, wait = "ignore", f"Plus de {PER_DAY} déclenchements en un jour : je me suis arrêté par prudence.", None
        elif not 7 <= hour < 21 and r["trigger"]["on"] != "horaire" and r["action"]["do"] in ("prevenir", "ecrire"):
            local = now.astimezone(ZoneInfo(t["timezone"]))
            state, result, wait = "prevu", None, datetime.combine(local.date() + timedelta(days=hour >= 21), time(7), local.tzinfo)
        else:
            state, result, wait = await _act(who, t, r, run, now)
        async with tx(tenant_id=t["id"]) as conn:
            await execute(conn, "UPDATE veanio_run SET status = :s, result = :r, due_at = coalesce(:w, due_at), done_at = CASE WHEN :s = 'prevu' THEN NULL ELSE now() END WHERE id = :i AND status = 'cours'", s=state, r=(result or "")[:500] or None, w=wait, i=run["id"])
        done += state in ("fait", "demande")
    return done


async def _still(conn, on: str, e: dict) -> str | None:
    """La situation a pu changer pendant le délai. Rend la raison de ne plus rien faire."""
    if on.startswith("rdv") or on == "absence":
        b = await fetch_one(conn, "SELECT status FROM booking WHERE id = CAST(:i AS uuid)", i=e["ref"])
        want = {"rdv_nouveau": ("confirmed", "completed"), "rdv_termine": ("confirmed", "completed"), "rdv_annule": ("cancelled",), "absence": ("no_show",)}[on]
        if not b or b["status"] not in want:
            return "Le rendez-vous a changé entre-temps : je n'ai rien fait."
    return None


async def _act(who: Auth, t: dict, r: dict, run: dict, now: datetime) -> tuple[str, str, datetime | None]:
    a, tr, e = r["action"], r["trigger"], dict(run["payload"])
    e["starts_at"] = datetime.fromisoformat(e["starts_at"]) if e.get("starts_at") else None
    try:
        async with tx(tenant_id=who.tenant_id, user_id=who.user_id) as conn:
            if tr["on"] != "horaire" and (why := await _still(conn, tr["on"], e)):
                return "ignore", why, None
            if a["do"] == "prevenir":
                return "fait", await _tell(conn, who, t, "Veanio", run["title"], e.get("href") or "/app"), None
            if a["do"] == "tache":
                title = a["text"] + (f" ({e['who']})" if e.get("who") else "")
                await autonomy.add_task(conn, who, title, _now().astimezone(ZoneInfo(t["timezone"])).date())
                return "fait", f"Tâche ajoutée : {title}", None
            if a["do"] == "ecrire":
                return await _write(conn, who, t, r, run, e)
        if a["do"] == "rapport":
            from . import assistant
            d = await _report(who, await assistant._tenant(who), assistant, a["ask"])
            if d is None:
                return "echec", "Je n'ai pas su préparer cette réponse.", None
            lines = "\n".join(f"- {x['title']}{' : ' + x['sub'] if x['sub'] else ''}" for x in d["rows"])
            async with tx(tenant_id=who.tenant_id, user_id=who.user_id) as conn:
                return "fait", await _tell(conn, who, t, a["ask"][0].upper() + a["ask"][1:120], d["text"], "/app/assistant", f"{d['text']}\n\n{lines}".strip()), None
        from . import connect
        ok, note = await connect.deliver(who.tenant_id, a["hook"], tr["on"], run, e)
        if ok:
            return "fait", note, None
        if run["tries"] <= len(TRIES):
            return "prevu", f"{note} Nouvel essai prévu.", now + timedelta(minutes=TRIES[run["tries"] - 1])
        return "echec", f"{note} Abandonné après {run['tries']} essais.", None
    except HTTPException as exc:
        return "echec", exc.detail.get("message", "Action impossible.") if isinstance(exc.detail, dict) else "Action impossible.", None
    except Exception:  # noqa: BLE001
        log.exception("déclenchement %s", run["id"])
        return "echec", "Une erreur est survenue, rien d'autre n'a été tenté.", None


async def _tell(conn, who: Auth, t: dict, title: str, text: str, href: str, full: str | None = None) -> str:
    """À la personne qui a créé la règle : ses appareils, sinon son e-mail. Un compte rendu part toujours aussi par e-mail."""
    from .push import send_mine
    n = await send_mine(conn, who.user_id, title, text, href)
    if full or not n:
        await inbox.send_message(conn, who.tenant_id, channel="email", to=who.email, body=f"{full or text}\n\nEnvoyé par une de vos automatisations Veanio.", subject=title if full else text[:120], key="reply")
    where = [f"notification sur {n} appareil{'s' if n > 1 else ''}"] if n else []
    return f"{text[:300]} ({', '.join([*where, *(['e-mail mis en file'] if full or not n else [])])})"


async def _write(conn, who: Auth, t: dict, r: dict, run: dict, e: dict) -> tuple[str, str, datetime | None]:
    way = await _way(conn, r["action"], e)
    if not way:
        return "ignore", f"Je n'ai pas pu écrire à {e['who']} : aucune adresse, ou il a refusé.", None
    text, delay = _fill(r["action"]["text"], e, t), r["trigger"].get("delay", 0)
    m = {"client_id": e["client_id"], "name": e["who"], "first": e["first"] or e["who"], "channel": way[0], "text": text}
    if r["alone"] and not offer(r["action"]["text"], delay):
        return "fait", await send(conn, who, t, r, m), None
    ini = await autonomy._add(conn, t["id"], "automatisation", {"user_id": who.user_id, "subject": f"r-{run['id']}", "title": f"Votre règle a préparé un message pour {e['who']}.", "why": run["title"],
                                                               "payload": {"messages": [m], "run": str(run["id"]), "href": e.get("href")}, "client_ids": [e["client_id"]], "expires_at": _now() + timedelta(days=3)})
    return ("demande", f"Message préparé pour {e['who']}, en attente de votre accord.", None) if ini else ("ignore", "Déjà proposé.", None)


async def send(conn, who: Auth, t: dict, r: dict, m: dict) -> str:
    c = await clients._load(conn, m["client_id"])
    way = await autonomy._reach(conn, {**c, ("phone" if m["channel"] == "email" else "email"): None})
    if not way:
        raise api_error(409, "not_reachable", f"{m['name']} ne peut plus être contacté.")
    ad = offer(r["action"]["text"], r["trigger"].get("delay", 0))
    if ad and await fetch_one(conn, f"SELECT 1 FROM client f WHERE f.id = :i AND NOT ({autonomy.QUIET})", i=c["id"]):
        raise api_error(409, "too_soon", f"{m['name']} a déjà reçu une offre ces deux dernières semaines.")
    body = autonomy._full(t, m, way[1]) if ad else m["text"] if way[0] == "sms" else f"{m['text']}\n\n— {t['name']}"
    contact = await fetch_one(conn, "SELECT id FROM contact WHERE client_id = :c ORDER BY created_at DESC LIMIT 1", c=c["id"])
    await inbox.send_message(conn, who.tenant_id, channel=way[0], to=way[1], body=body, subject=f"Message de {t['name']}" if way[0] == "email" else None, key="campaign" if ad else "reply", contact_id=contact["id"] if contact else None,
                             when=campaigns.next_window(_now(), t["timezone"], t["holidays_country"]) if ad and way[0] == "sms" else None)
    return f"{'SMS' if way[0] == 'sms' else 'E-mail'} mis en file pour {m['name']}."


async def approved(auth: Auth, i: dict) -> str:
    """Le message préparé par une règle a reçu son accord."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await autonomy._tenant(conn, auth.tenant_id)
        r = await fetch_one(conn, "SELECT a.* FROM veanio_run x JOIN veanio_automation a ON a.id = x.automation_id WHERE x.id = CAST(:i AS uuid)", i=i["payload"]["run"])
        if not r:
            raise api_error(409, "gone", "Cette automatisation a été supprimée.")
        said = await send(conn, auth, t, r, i["payload"]["messages"][0])
        await execute(conn, "UPDATE veanio_run SET status = 'fait', result = :r, done_at = now() WHERE id = CAST(:i AS uuid)", r=said, i=i["payload"]["run"])
    return said


async def tick() -> int:
    """Chaque minute : missions à reprendre, règles à surveiller, actions arrivées à échéance."""
    from ..billing.service import public_blocked
    async with tx() as conn:
        if not await lots.ready53(conn):
            return 0
        due = [r["tenant_id"] for r in await fetch_all(conn, "SELECT tenant_id FROM veanio_work_due()")]
    done = 0
    for tenant_id in due:
        try:
            done += await missions.wake(tenant_id)
            done += await turn(tenant_id, public_blocked)
        except Exception:  # noqa: BLE001
            log.exception("automatisations, entreprise %s", tenant_id)
    return done


async def turn(tenant_id, blocked=None, now: datetime | None = None) -> int:
    now = now or _now()
    async with tx(tenant_id=tenant_id) as conn:
        t = await autonomy._tenant(conn, tenant_id)
        if autonomy.policy(t["settings"])["pause"] or (blocked and await blocked(conn)):
            return 0
        await execute(conn, "UPDATE veanio_run SET status = 'echec', result = 'Interrompu par un redémarrage : vérifiez si c''est fait.', done_at = now() WHERE status = 'cours'")
        await look(conn, t, now)
    return await work(t, now)


# ----------------------------------------------------------------------------- écran et réglages

def out(r: dict) -> dict:
    ad = r["action"]["do"] == "ecrire" and offer(r["action"]["text"], r["trigger"].get("delay", 0))
    return {"id": str(r["id"]), "name": r["name"], "said": r["said"], "when": _when_text(r["trigger"]), "what": _do_text(r["action"], r["trigger"]) if r["action"]["do"] != "ecrire" else f"Écrire au client : « {r['action']['text']} »", "do": r["action"]["do"], "on": r["trigger"]["on"], "active": r["active"], "alone": r["alone"],
            "can_alone": r["action"]["do"] == "ecrire" and not ad, "why_not": "C'est une offre commerciale : chaque envoi garde votre accord." if ad else None, "runs": r.get("n") or 0, "last": r["last"].isoformat() if r.get("last") else None}


@router.get("")
async def read(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready53(conn):
            return {"ready": False, "automations": [], "runs": []}
        rows = await fetch_all(conn, "SELECT a.*, (SELECT count(*)::int FROM veanio_run x WHERE x.automation_id = a.id AND x.status = 'fait') AS n, (SELECT max(x.done_at) FROM veanio_run x WHERE x.automation_id = a.id) AS last FROM veanio_automation a ORDER BY a.created_at DESC")
        runs = await fetch_all(conn, "SELECT x.id, x.title, x.status, x.result, x.due_at, x.done_at, a.name FROM veanio_run x JOIN veanio_automation a ON a.id = x.automation_id ORDER BY coalesce(x.done_at, x.due_at) DESC LIMIT 40")
        t = await autonomy._tenant(conn, auth.tenant_id)
    return {"ready": True, "pause": autonomy.policy(t["settings"])["pause"], "can_set": ROLE_LEVEL[auth.role] >= ROLE_LEVEL["admin"], "examples": EXAMPLES, "events": [v for k, v in EVENTS.items() if k != "horaire"], "automations": [out(r) for r in rows],
            "runs": [{**r, "id": str(r["id"]), "due_at": r["due_at"].isoformat(), "done_at": r["done_at"].isoformat() if r["done_at"] else None} for r in runs]}


async def create(auth: Auth, p: dict) -> str:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        if (await fetch_one(conn, "SELECT is_demo FROM tenant WHERE id = :t", t=auth.tenant_id))["is_demo"]:
            raise api_error(409, "demo", "Les automatisations ne tournent pas dans l'espace d'essai. Créez votre compte pour les utiliser.")
        if (await fetch_one(conn, "SELECT count(*)::int AS n FROM veanio_automation"))["n"] >= MAX_RULES:
            raise api_error(409, "limit_reached", f"Vous avez déjà {MAX_RULES} automatisations. Supprimez-en une d'abord.")
        hook = p["action"].get("hook")
        if hook and (ROLE_LEVEL[auth.role] < ROLE_LEVEL["admin"] or not await fetch_one(conn, "SELECT 1 FROM veanio_hook WHERE id = CAST(:h AS uuid)", h=hook)):
            raise api_error(409, "no_hook", "Ce connecteur n'existe plus, ou il est réservé au responsable.")
        r = await fetch_one(conn, "INSERT INTO veanio_automation (tenant_id, user_id, name, said, trigger, action, hook_id) VALUES (:t, :u, :n, :s, CAST(:tr AS jsonb), CAST(:a AS jsonb), CAST(:h AS uuid)) RETURNING id",
                            t=auth.tenant_id, u=auth.user_id, n=p["name"], s=p["said"], tr=j(p["trigger"]), a=j(p["action"]), h=hook)
        await clients._audit(conn, auth, "automatisation.creee", r["id"], {"nom": p["name"]})
    return "/app/assistant?vue=automatisations"


async def _mine(conn, auth: Auth, rule_id) -> dict:
    """Chacun change ses règles ; le responsable, toutes."""
    r = await fetch_one(conn, "SELECT * FROM veanio_automation WHERE id = CAST(:i AS uuid)", i=str(rule_id))
    if not r:
        raise api_error(404, "not_found", "Automatisation introuvable.")
    if r["user_id"] != auth.user_id and ROLE_LEVEL[auth.role] < ROLE_LEVEL["admin"]:
        raise api_error(403, "forbidden", "Cette automatisation a été créée par quelqu'un d'autre.")
    return r


async def change(auth: Auth, rule_id, to: bool | str) -> str:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        r = await _mine(conn, auth, rule_id)
        if to == "supprimer":
            await execute(conn, "UPDATE veanio_initiative SET status = 'expired' WHERE kind = 'automatisation' AND status = 'open' AND payload->>'run' IN (SELECT id::text FROM veanio_run WHERE automation_id = :i)", i=r["id"])
            await execute(conn, "DELETE FROM veanio_automation WHERE id = :i", i=r["id"])
        else:   # remise en route : ce qui s'est passé pendant la pause ne compte pas
            await execute(conn, "UPDATE veanio_automation SET active = :a, since = CASE WHEN :a AND NOT active THEN now() ELSE since END WHERE id = :i", a=bool(to), i=r["id"])
        await clients._audit(conn, auth, "automatisation.supprimee" if to == "supprimer" else "automatisation.modifiee", r["id"], {"nom": r["name"]} if to == "supprimer" else {"nom": r["name"], "active": bool(to)})
    return "/app/assistant?vue=automatisations"


class PatchIn(BaseModel):
    active: bool | None = None
    alone: bool | None = None


@router.patch("/{rule_id}")
async def patch(rule_id: UUID, body: PatchIn, auth: Auth = Depends(member)) -> dict:
    if body.active is not None:
        await change(auth, rule_id, body.active)
    if body.alone is not None:
        if ROLE_LEVEL[auth.role] < ROLE_LEVEL["admin"]:
            raise api_error(403, "forbidden", "Envoyer sans demander : c'est au responsable de l'autoriser.")
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            await lots.need53(conn)
            r = await _mine(conn, auth, rule_id)
            if body.alone and not out(r)["can_alone"]:
                raise api_error(409, "needs_approval", out(r)["why_not"] or "Cette règle n'envoie rien à un client.")
            await execute(conn, "UPDATE veanio_automation SET alone = :a WHERE id = :i", a=body.alone, i=r["id"])
            await clients._audit(conn, auth, "automatisation.modifiee", r["id"], {"nom": r["name"], "sans demander": body.alone})
    return {"ok": True}


@router.delete("/{rule_id}")
async def drop(rule_id: UUID, auth: Auth = Depends(member)) -> dict:
    await change(auth, rule_id, "supprimer")
    return {"ok": True}


@router.post("/{rule_id}/test")
async def dry_run(rule_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Essai à blanc sur le dernier cas réel : rien ne part, rien n'est noté."""
    from . import assistant
    t = await assistant._tenant(auth)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        r = await _mine(conn, auth, rule_id)
        last = await _last(conn, r["trigger"]) if r["trigger"]["on"] != "horaire" else None
    if r["trigger"]["on"] == "horaire":
        if r["action"]["do"] == "rapport" and (a := await _report(auth, t, assistant, r["action"]["ask"])):
            return {"text": a["text"], "rows": a["rows"][:8]}
        return {"text": _do_text(r["action"], r["trigger"]), "rows": []}
    return {"text": await _would(auth, t, r["trigger"], r["action"], last) if last else "Rien de semblable ces 60 derniers jours : je ne peux pas vous montrer d'exemple.", "rows": []}
