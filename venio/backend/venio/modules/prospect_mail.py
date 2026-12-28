"""Mails de prospection par code postal (back-office).

On donne des codes postaux et des métiers. En tâche de fond, Veanio :
1. relève les entreprises actives du secteur (base publique SIRENE) et cherche l'adresse mail qu'elles publient
   (prospect_sources : liste RGE, OpenStreetMap, son site) ; seules celles qui en publient une entrent dans la liste de prospection ;
2. prépare un message propre à chaque entreprise (métier, ville, ce qui a été vu sur son site) ;
3. attend qu'une personne de l'équipe le relise et l'envoie : aucun message ne part sans cette validation ;
4. l'envoie depuis la boîte Gmail de l'équipe, espacé, en semaine et en journée, dans une limite quotidienne ;
5. prévient l'équipe le matin quand des mails attendent (relecture rapide : un appui par mail) ;
6. affiche les réponses, et propose une seule relance au bout d'une semaine sans réponse.

« STOP », le lien de désinscription ou le bouton « Ne plus contacter » effacent tout et bloquent l'adresse pour de bon.
"""
from __future__ import annotations

import asyncio
import html
import logging
import re
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any, Literal
from urllib.parse import urlparse
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from ..errors import api_error
from ..scheduling.holidays import is_holiday
from . import account_mail, alerts, lots, prospect_box, prospect_keynote, prospect_sources, prospection
from .prospection import TRADES

log = logging.getLogger("venio.prospect_mail")
router = APIRouter(prefix="/api/crm/prospect-mails", tags=["back-office"])
viewer, support = (require_staff(r) for r in ("viewer", "support"))

PARIS = ZoneInfo("Europe/Paris")
MAX_ZONES = 30
MAX_PAGES = 40            # 25 entreprises par page, soit 1 000 par code postal
GAP = timedelta(minutes=4)
FOLLOW_UP_AFTER = timedelta(days=7)
PRIVACY_URL = "https://veanio.fr/legal/confidentialite"
MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]


# ----------------------------------------------------------------------------- rédaction

# Le moment où ce métier ne peut pas décrocher.
MOMENT = {
    "plombier": "Quand on est sous un évier ou chez un client, le téléphone sonne rarement au bon moment.",
    "electricien": "Les mains dans un tableau électrique, on ne peut pas décrocher.",
    "menuisier": "Sur un chantier ou à l'atelier, avec les machines, on n'entend pas toujours le téléphone.",
    "peintre": "En haut d'une échelle, un rouleau à la main, on ne décroche pas.",
    "macon": "Sur un chantier, on n'a ni les mains libres ni le temps de décrocher.",
    "platrier": "Quand le plâtre prend, impossible de s'arrêter pour répondre au téléphone.",
    "carreleur": "À genoux sur un chantier, les mains dans la colle, on ne décroche pas.",
    "couvreur": "Sur un toit, on ne décroche pas, et c'est bien normal.",
    "paysagiste": "Avec un taille-haie ou une tondeuse en route, on n'entend pas le téléphone.",
    "coiffure": "En pleine coupe ou en pleine couleur, on ne peut pas s'arrêter à chaque appel.",
    "beaute": "Pendant une pose ou un soin, on ne peut pas décrocher sans interrompre la cliente.",
    "garage": "Les mains dans un moteur, on laisse souvent sonner le téléphone.",
    "demenagement": "En plein déménagement, un carton dans les bras, on ne décroche pas.",
    "immobilier": "En pleine visite, on ne peut pas répondre aux autres appels.",
    "menage": "Pendant une prestation, on ne peut pas toujours répondre au téléphone.",
    "creche": "Avec les enfants, on ne peut pas toujours répondre au téléphone.",
}
QUESTION = {
    "creche": "Est-ce que vous perdez du temps à rappeler les parents qui veulent une visite ?",
    "immobilier": "Est-ce que vous rappelez beaucoup de personnes en fin de journée ?",
}


LEGAL_FORM = re.compile(r"^(?:SARL|SASU?|EURL|EIRL|SNC|ETS|ETABLISSEMENTS|MONSIEUR|MADAME)\b[\s.]*|\s+\b(?:SARL|SASU?|EURL|EIRL|SNC)$")


def display_name(p: dict[str, Any]) -> str:
    name = (p.get("public_name") or re.sub(r"\s*\(.*\)$", "", p["name"])).strip()
    name = LEGAL_FORM.sub("", name).strip(" -,") or name
    return name.title().replace("'S ", "'s ") if name.isupper() and len(name) > 4 else name


def observation(p: dict[str, Any]) -> str | None:
    """Ce qui a été vu sur le site de l'entreprise. Rien n'est affirmé si le site n'a pas pu être lu."""
    tool, site = p.get("booking_tool"), prospect_sources._host(p.get("website") or "")
    if tool == "" and site:
        return f"J'ai regardé votre site {site} et je n'y ai pas vu de prise de rendez-vous en ligne."
    if tool == "autre" and site:
        return f"J'ai vu sur votre site {site} que vos clients peuvent déjà prendre rendez-vous en ligne."
    if tool and tool != "Veanio":
        return f"J'ai vu que vous prenez déjà des rendez-vous avec {tool}."
    return None


TEMPLATES = {"direct": "Simple", "presentation": "Présentation"}
Template = Literal["direct", "presentation"]


def compose(p: dict[str, Any], template: str = "direct") -> tuple[str, str]:
    if template == "presentation":
        return prospect_keynote.compose(p, display_name(p), observation(p), MOMENT.get(p["trade"]))
    name, has_tool = display_name(p), bool(p.get("booking_tool"))
    offer = ("Veanio peut s'utiliser à côté : quand vous manquez un appel, la personne reçoit tout de suite un SMS avec un lien pour réserver." if has_tool else
             "Avec Veanio, la personne dont vous manquez l'appel reçoit tout de suite un SMS avec un lien, et choisit elle-même un créneau que vous avez laissé libre.")
    parts = ["Bonjour,", " ".join(x for x in (observation(p), MOMENT.get(p["trade"])) if x), offer,
             "C'est 39 € par mois, sans engagement, et l'essai de 14 jours se fait sans carte bancaire. La démo prend 2 minutes : https://veanio.fr/demo",
             QUESTION.get(p["trade"], "Est-ce que les appels manqués sont un vrai sujet pour vous" + (f", à {p['city']}" if p.get("city") else "") + " ?")]
    return f"{name} : quand vous ne pouvez pas décrocher"[:200], "\n\n".join(x for x in parts if x)


def compose_follow_up(p: dict[str, Any], subject: str, sent: datetime) -> tuple[str, str]:
    d = sent.astimezone(PARIS)
    return (subject if subject.lower().startswith("re:") else f"Re: {subject}"), "\n\n".join([
        "Bonjour,",
        f"Je reviens une seule fois vers vous après mon message du {d.day} {MONTHS[d.month - 1]}, au sujet des appels que vous ne pouvez pas prendre.",
        "Si vous voulez voir ce que reçoit la personne qui appelle, la démo est ici : https://veanio.fr/demo",
        "Si ce n'est pas un sujet pour vous, pas besoin de répondre : je ne vous écrirai plus."])


def to_html(text: str) -> str:
    out = []
    for block in re.split(r"\n{2,}", text.strip()):
        b = re.sub(r"(https?://[^\s<]+[^\s<.,;:!?)])", r'<a href="\1" style="color:#a6470a;">\1</a>', html.escape(block, quote=False)).replace("\n", "<br />")
        out.append(f'<p style="margin:0 0 14px;">{b}</p>')
    return "".join(out)


def footer(p: dict[str, Any]) -> tuple[str, str]:
    """D'où vient l'adresse, pourquoi ce message, comment ne plus en recevoir."""
    link = prospection._unsub_link(p["id"])
    activity = TRADES.get(p["trade"], ("votre métier",))[0].lower()
    source = p.get("email_source")
    where = ("Votre adresse figure dans la liste publique des entreprises RGE (data.ademe.fr). " if source == prospect_sources.RGE_PAGE else
             f"Votre adresse est publiée sur {urlparse(source).hostname}. " if source else "")
    why = f"{where}Je vous écris car ce message concerne votre activité ({activity})."
    text = f"\n\n—\n{why}\nNe plus recevoir de message : répondez STOP ou ouvrez {link}\nVos données : {PRIVACY_URL}"
    body = (f'<p style="margin:24px 0 0;font-size:11px;color:#777;">{html.escape(why)} Ne plus recevoir de message : répondez STOP ou <a href="{html.escape(link)}" style="color:#777;">cliquez ici</a>. '
            f'<a href="{PRIVACY_URL}" style="color:#777;">Vos données</a>.</p>')
    return text, body


def build(p: dict[str, Any], sig: dict[str, str], body: str, *, prospecting: bool, template: str = "direct") -> tuple[str, str]:
    foot = footer(p) if prospecting else ("", "")
    layout = prospect_keynote.to_html if template == "presentation" else to_html
    return (body.strip() + prospection.signature_text(sig) + foot[0],
            '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#141a2e;max-width:600px;">' + layout(body) + prospection.signature_html(sig) + foot[1] + "</div>")


# ----------------------------------------------------------------------------- étape 1 : explorer un code postal

PROSPECT = "id, siret, name, public_name, trade, city, postal_code, email, email_source, email_invalid, website, booking_tool, status, emailed_at"


async def default_template(conn) -> str:
    if not await lots.ready49(conn):
        return "direct"
    return (await fetch_one(conn, "SELECT template FROM prospect_mailbox WHERE id = 1"))["template"]


async def draft(conn, prospect_id: UUID) -> bool:
    """Prépare le premier message, une seule fois par entreprise et par adresse."""
    p = await fetch_one(conn, f"SELECT {PROSPECT} FROM prospect WHERE id = :i", i=prospect_id)
    if not p or not p["email"] or not prospection.EMAIL_RE.match(p["email"]) or p["email_invalid"] or p["emailed_at"] or p["status"] not in ("a_visiter", "rappeler"):
        return False
    if p["booking_tool"] == "Veanio" or not (await fetch_one(conn, "SELECT prospect_can_write(:e) AS ok", e=p["email"]))["ok"]:
        return False
    if await fetch_one(conn, "SELECT 1 AS x FROM prospect q WHERE lower(q.email) = lower(:e) AND q.id <> :i AND (q.emailed_at IS NOT NULL"
                             " OR EXISTS (SELECT 1 FROM prospect_message m WHERE m.prospect_id = q.id)) LIMIT 1", e=p["email"], i=p["id"]):
        return False
    template = await default_template(conn)
    subject, body = compose(p, template)
    row = await fetch_one(conn, "INSERT INTO prospect_message (prospect_id, kind, status, subject, body) VALUES (:p, 'premier', 'a_valider', :s, :b)"
                                " ON CONFLICT DO NOTHING RETURNING id", p=p["id"], s=subject, b=body)
    if row and template != "direct":
        await execute(conn, "UPDATE prospect_message SET template = :t WHERE id = :i", t=template, i=row["id"])
    return bool(row)


async def _companies(postal_code: str, trades: list[str]) -> list[dict[str, Any]]:
    nafs = sorted({n for t in trades for n in TRADES[t][1]})
    out: dict[str, dict[str, Any]] = {}
    for page in range(1, MAX_PAGES + 1):
        data = await prospection.sirene_search({"code_postal": postal_code, "activite_principale": ",".join(nafs), "etat_administratif": "A", "per_page": 25, "page": page})
        results = data.get("results") or []
        signs: dict[str, list[str]] = {}
        for r in results:
            for e in [*(r.get("matching_etablissements") or []), r.get("siege") or {}]:
                signs.setdefault(e.get("siret") or "", []).extend([r.get("nom_complet") or "", e.get("nom_commercial") or "", *(e.get("liste_enseignes") or [])])
        for c in prospection.normalize(results, {postal_code}, set(nafs)):
            out[c["siret"]] = {**c, "names": [n for n in dict.fromkeys(signs.get(c["siret"], [])) if n]}
        if page >= (data.get("total_pages") or 1):
            break
        await asyncio.sleep(0.3)   # l'API publique limite le nombre d'appels par seconde
    return list(out.values())


async def _contacts(zone: dict[str, Any], companies: list[dict[str, Any]], trades: list[str]) -> tuple[dict[str, prospect_sources.Poi], str | None]:
    """SIRET → coordonnées publiées. Une base publique en panne n'empêche pas de garder ce que l'autre a donné."""
    found: dict[str, prospect_sources.Poi] = {}
    missing: list[str] = []
    placed = [c for c in companies if c["lat"] is not None and c["lng"] is not None]
    if placed:
        lats, lngs = [c["lat"] for c in placed], [c["lng"] for c in placed]
        try:
            pois = await prospect_sources.osm_places(min(lats) - .004, min(lngs) - .006, max(lats) + .004, max(lngs) + .006, trades)
            found = {c["siret"]: poi for c, poi in prospect_sources.match(companies, pois)}
        except (httpx.HTTPError, ValueError):
            log.exception("OpenStreetMap, %s", zone["postal_code"])
            missing.append("OpenStreetMap")
    try:
        for siret, poi in prospect_sources.match_rge(companies, await prospect_sources.rge_places(zone["postal_code"], trades)).items():
            if (other := found.get(siret)):   # même entreprise dans les deux : on complète
                poi.website, poi.phone = poi.website or other.website, poi.phone or other.phone
            found[siret] = poi
    except (httpx.HTTPError, ValueError):
        log.exception("liste RGE, %s", zone["postal_code"])
        missing.append("la liste des artisans RGE")
    if missing and not found:
        raise RuntimeError(f"Sans réponse : {', '.join(missing)}")
    return found, f"Recherche incomplète : {' et '.join(missing)} n'a pas répondu. Relancez-la plus tard pour compléter." if missing else None


async def scan(zone: dict[str, Any], actor: UUID) -> None:
    trades = [t for t in zone["trades"] if t in TRADES]
    companies = await _companies(zone["postal_code"], trades)
    found, detail = await _contacts(zone, companies, trades)
    slots = asyncio.Semaphore(5)

    async def read(c: dict[str, Any]) -> prospect_sources.Found:
        website = found[c["siret"]].website
        if not website:
            return prospect_sources.Found()
        async with slots:
            return await prospect_sources.read_site(website)
    todo = [c for c in companies if c["siret"] in found]
    kept = 0
    for c, site in zip(todo, await asyncio.gather(*(read(c) for c in todo)), strict=True):
        poi = found[c["siret"]]
        # L'adresse affichée sur le site est plus à jour que celle des annuaires.
        address, source = (site.email, site.source) if site.email else (poi.email, poi.url)
        if site.refused or not address:
            continue
        async with tx(user_id=actor) as conn:
            row = await fetch_one(
                conn, "INSERT INTO prospect (siret, siren, name, public_name, trade, naf, address, postal_code, city, lat, lng, manager, created_on, headcount,"
                      " phone, email, email_source, website, booking_tool, added_by) VALUES (:siret, :siren, :name, :public_name, :trade, :naf, :address, :postal_code, :city, :lat,"
                      " :lng, :manager, :created_on, :headcount, :phone, :email, :source, :website, :tool, :u) ON CONFLICT (siret) DO UPDATE SET public_name = excluded.public_name,"
                      " booking_tool = excluded.booking_tool, website = coalesce(prospect.website, excluded.website), phone = coalesce(prospect.phone, excluded.phone),"
                      " email_source = CASE WHEN prospect.email IS NULL THEN"
                      " excluded.email_source ELSE prospect.email_source END, email = coalesce(prospect.email, excluded.email) WHERE prospect.status <> 'opposition' RETURNING id",
                **{**{k: v for k, v in c.items() if k != "names"}, "created_on": prospection._date(c["created_on"])}, public_name=poi.name, phone=poi.phone, email=address, source=source,
                website=poi.website, tool=site.booking_tool, u=zone["created_by"])
            if row and await draft(conn, row["id"]):
                kept += 1
    async with tx(user_id=actor) as conn:
        await execute(conn, "UPDATE prospect_zone SET status = 'termine', companies = :c, with_email = :k, detail = :d, done_at = now() WHERE id = :i",
                      c=len(companies), k=kept, d=detail, i=zone["id"])


async def scan_next(actor: UUID) -> bool:
    async with tx(user_id=actor) as conn:
        zone = await fetch_one(conn, "UPDATE prospect_zone SET status = 'en_cours', started_at = now() WHERE id = (SELECT id FROM prospect_zone WHERE status = 'attente'"
                                     " OR (status = 'en_cours' AND started_at < now() - interval '1 hour') ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)"
                                     " RETURNING id, postal_code, trades, created_by")
    if not zone:
        return False
    try:
        await scan(zone, actor)
    except Exception as e:  # noqa: BLE001
        log.exception("code postal %s", zone["postal_code"])
        async with tx(user_id=actor) as conn:
            await execute(conn, "UPDATE prospect_zone SET status = 'erreur', detail = :d, done_at = now() WHERE id = :i", i=zone["id"],
                          d="La recherche s'est arrêtée : une base publique n'a pas répondu. Relancez-la dans quelques minutes.")
        await alerts.record(e, "recherche de prospects")
    return True


# ----------------------------------------------------------------------------- étape 2 : envoyer ce qui a été validé

def in_hours(now: datetime) -> bool:
    d = now.astimezone(PARIS)
    return d.weekday() < 5 and 9 <= d.hour < 18 and not is_holiday("FR", d.date())


async def _signature(conn, user_id: UUID) -> dict[str, str]:
    u = await fetch_one(conn, "SELECT id, full_name FROM app_user WHERE id = :u", u=user_id)
    return await prospection.signature_of(SimpleNamespace(user_id=user_id, full_name=u["full_name"] if u else ""))


async def _note_box(actor: UUID, error: str | None) -> None:
    async with tx(user_id=actor) as conn:
        await execute(conn, "UPDATE prospect_mailbox SET error = :e WHERE id = 1", e=error[:300] if error else None)


async def _sent_today(conn, now: datetime) -> int:
    start = now.astimezone(PARIS).replace(hour=0, minute=0, second=0, microsecond=0)
    return (await fetch_one(conn, "SELECT count(*)::int AS n FROM prospect_message WHERE kind IN ('premier', 'relance') AND status IN ('envoye', 'envoi') AND at >= :s", s=start))["n"]


async def send_next(actor: UUID, now: datetime | None = None) -> bool:
    now = now or datetime.now(timezone.utc)
    if not prospect_box.configured() or not in_hours(now):
        return False
    async with tx(user_id=actor) as conn:
        # Coupure pendant un envoi : on ne sait pas si le mail est parti, il n'est jamais renvoyé tout seul.
        await execute(conn, "UPDATE prospect_message SET status = 'echec', error = 'Envoi interrompu : vérifiez dans Gmail s''il est parti.' WHERE status = 'envoi' AND at < now() - interval '10 minutes'")
        box = await fetch_one(conn, "SELECT paused, daily_cap FROM prospect_mailbox WHERE id = 1 FOR UPDATE")
        last = (await fetch_one(conn, "SELECT max(at) AS at FROM prospect_message WHERE kind IN ('premier', 'relance') AND status IN ('envoye', 'envoi')"))["at"]
        if box["paused"] or (last and now - last < GAP) or await _sent_today(conn, now) >= box["daily_cap"]:
            return False
        m = await fetch_one(conn, "UPDATE prospect_message SET status = 'envoi', at = :n WHERE id = (SELECT id FROM prospect_message WHERE status = 'en_file' AND approved_by IS NOT NULL"
                                  " ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id, prospect_id, kind, subject, body, approved_by,"
                                  " to_jsonb(prospect_message)->>'template' AS template", n=now)   # to_jsonb : la colonne n'existe pas avant la migration 0049
        if not m:
            return False
        p = await fetch_one(conn, f"SELECT {PROSPECT} FROM prospect WHERE id = :i", i=m["prospect_id"])
        why = None
        if not p["email"] or p["email_invalid"]:
            why = "Adresse mail manquante ou inexistante."
        elif not (await fetch_one(conn, "SELECT prospect_can_write(:e) AS ok", e=p["email"]))["ok"]:
            why = "Cette adresse ne souhaite plus être contactée, ou a déjà un compte Veanio."
        if why:
            await execute(conn, "UPDATE prospect_message SET status = 'echec', error = :e WHERE id = :i", e=why, i=m["id"])
            return False
        ids = [r["message_id"] for r in await fetch_all(conn, "SELECT message_id FROM prospect_message WHERE prospect_id = :p AND message_id IS NOT NULL ORDER BY at", p=p["id"])]
        sig = await _signature(conn, m["approved_by"])
    text, body = build(p, sig, m["body"], prospecting=True, template=m["template"] or "direct")
    try:
        mid = await asyncio.to_thread(prospect_box.send, p["id"], p["email"], m["subject"], text, body, sender=f"{sig['name']}, Veanio", answer_to=ids,
                                      unsubscribe=prospection._unsub_link(p["id"]))
    except prospect_box.BoxError as e:
        async with tx(user_id=actor) as conn:
            await execute(conn, "UPDATE prospect_message SET status = 'en_file', at = NULL WHERE id = :i", i=m["id"])
        await _note_box(actor, str(e))
        return False
    except prospect_box.BadAddress as e:
        async with tx(user_id=actor) as conn:
            await execute(conn, "UPDATE prospect_message SET status = 'echec', error = :e WHERE id = :i", e=str(e), i=m["id"])
            await execute(conn, "UPDATE prospect SET email_invalid = true WHERE id = :p", p=p["id"])
        return False
    async with tx(user_id=actor) as conn:
        await execute(conn, "UPDATE prospect_message SET status = 'envoye', message_id = :m, error = NULL WHERE id = :i", m=mid, i=m["id"])
        await execute(conn, "UPDATE prospect SET emailed_at = coalesce(emailed_at, now()), updated_at = now() WHERE id = :p", p=p["id"])
        await execute(conn, "UPDATE prospect_mailbox SET error = NULL WHERE id = 1")
    return True


# ----------------------------------------------------------------------------- étape 3 : lire les réponses, proposer une relance

STOP = re.compile(r"^\W*(?:stop\b|d[ée]sinscri\w+|d[ée]sabonn\w+|unsubscribe|(?:merci de\s+)?(?:ne plus|ne pas)\s+(?:me\s+|nous\s+)?(?:re)?contacter|(?:merci de\s+)?(?:me\s+|nous\s+)?retirer)", re.I)


async def fetch_replies(actor: UUID) -> int:
    if not prospect_box.configured():
        return 0
    known = prospect_box.Known()
    async with tx(user_id=actor) as conn:
        box = await fetch_one(conn, "SELECT uidvalidity, last_uid FROM prospect_mailbox WHERE id = 1")
        for r in await fetch_all(conn, "SELECT p.id, lower(p.email) AS email, m.message_id FROM prospect p JOIN prospect_message m ON m.prospect_id = p.id WHERE m.status = 'envoye'"):
            known.tokens[prospect_box.token(r["id"])] = r["id"]
            if r["message_id"]:
                known.ids[r["message_id"]] = r["id"]
            if r["email"]:
                known.emails[r["email"]] = r["id"]
    try:
        got = await asyncio.to_thread(prospect_box.poll, box["uidvalidity"], box["last_uid"], known)
    except prospect_box.BoxError as e:
        await _note_box(actor, str(e))
        return 0
    async with tx(user_id=actor) as conn:
        for it in got.items:
            await _receive(conn, it)
        await execute(conn, "UPDATE prospect_mailbox SET uidvalidity = :v, last_uid = :l, checked_at = now(), error = NULL WHERE id = 1", v=got.uidvalidity, l=got.last_uid)
    return len(got.items)


async def _receive(conn, it: prospect_box.Incoming) -> None:
    if it.kind == "retour":
        await execute(conn, "UPDATE prospect SET email_invalid = true WHERE id = :p", p=it.prospect_id)
        await execute(conn, "UPDATE prospect_message SET status = 'echec', error = 'Adresse inexistante : le mail est revenu.' WHERE prospect_id = :p AND kind IN ('premier', 'relance')"
                            " AND status IN ('envoye', 'en_file', 'a_valider')", p=it.prospect_id)
        return
    if it.kind == "reponse" and STOP.match(it.body):
        await execute(conn, "SELECT prospect_unsubscribe(:p)", p=it.prospect_id)
        return
    row = await fetch_one(conn, "INSERT INTO prospect_message (prospect_id, kind, status, subject, body, message_id, automatic, at) SELECT id, 'recu', 'recu', :s, :b, :m, :a, :t FROM prospect"
                                " WHERE id = :p AND status <> 'opposition' ON CONFLICT (message_id) DO NOTHING RETURNING id",
                          p=it.prospect_id, s=it.subject, b=it.body, m=it.message_id, a=it.kind == "auto", t=it.at)
    if row and it.kind == "reponse":
        # Quelqu'un a répondu : plus de relance, la suite est une conversation.
        await execute(conn, "DELETE FROM prospect_message WHERE prospect_id = :p AND kind = 'relance' AND status IN ('a_valider', 'en_file')", p=it.prospect_id)
        await execute(conn, "UPDATE prospect SET status = CASE WHEN status = 'a_visiter' THEN 'rappeler' ELSE status END, next_action_at = coalesce(next_action_at, current_date),"
                            " updated_at = now() WHERE id = :p", p=it.prospect_id)


async def prepare_follow_ups(actor: UUID, now: datetime | None = None) -> int:
    now, n = now or datetime.now(timezone.utc), 0
    async with tx(user_id=actor) as conn:
        for r in await fetch_all(conn, f"SELECT {', '.join('p.' + c.strip() for c in PROSPECT.split(','))}, m.subject, m.at FROM prospect p JOIN prospect_message m ON m.prospect_id = p.id AND m.kind = 'premier'"
                                       " WHERE m.status = 'envoye' AND m.at < :before AND p.status IN ('a_visiter', 'rappeler') AND NOT p.email_invalid"
                                       " AND NOT EXISTS (SELECT 1 FROM prospect_message x WHERE x.prospect_id = p.id AND (x.kind IN ('relance', 'reponse') OR (x.kind = 'recu' AND NOT x.automatic)))"
                                       " ORDER BY m.at LIMIT 50", before=now - FOLLOW_UP_AFTER):
            subject, body = compose_follow_up(r, r["subject"], r["at"])
            await execute(conn, "INSERT INTO prospect_message (prospect_id, kind, status, subject, body) VALUES (:p, 'relance', 'a_valider', :s, :b) ON CONFLICT DO NOTHING", p=r["id"], s=subject, b=body)
            n += 1
    return n


async def remind(actor: UUID, now: datetime | None = None) -> bool:
    """Le matin en semaine : prévient l'équipe, une fois, que des mails attendent sa relecture."""
    d = (now or datetime.now(timezone.utc)).astimezone(PARIS)
    if not prospect_box.configured() or d.weekday() >= 5 or not 8 <= d.hour < 11 or is_holiday("FR", d.date()):
        return False
    async with tx(user_id=actor) as conn:
        n = (await fetch_one(conn, "SELECT count(*)::int AS n FROM prospect_message WHERE status = 'a_valider'"))["n"]
        # Noté avant l'envoi : jamais deux rappels le même jour.
        box = n and await fetch_one(conn, "UPDATE prospect_mailbox SET reminded_on = :d WHERE id = 1 AND NOT paused AND reminded_on IS DISTINCT FROM :d RETURNING daily_cap", d=d.date())
    if not box:
        return False
    s, today = get_settings(), min(n, box["daily_cap"])
    return await account_mail.send(s.sales_inbox, f"{today} mail{'s' if today > 1 else ''} à relire ce matin", f"Bonjour,\n\n{today} mail{'s' if today > 1 else ''} de prospection vous attend{'ent' if today > 1 else ''}."
                                   f" Un appui par mail pour l'envoyer ou le passer :\n\n{s.public_base_url.rstrip('/')}/crm/mails-prospects\n\nL'équipe Veanio")


_running = asyncio.Lock()


async def tick(minute: int) -> None:
    """Appelé chaque minute par le worker, sans le bloquer (une recherche peut durer quelques minutes)."""
    if _running.locked():
        return
    async with _running:
        try:
            async with tx() as conn:
                actor = (await fetch_one(conn, "SELECT prospect_mail_actor() AS a"))["a"] if await lots.ready43(conn) else None
            if not actor:
                return
            await send_next(actor)
            if minute % 3 == 0:
                await fetch_replies(actor)
            if minute % 5 == 0:
                await remind(actor)
            if minute % 60 == 0:
                await prepare_follow_ups(actor)
                from .linkedin import clean   # import tardif : linkedin réutilise les textes de ce module
                await clean(actor)
            await scan_next(actor)
        except Exception as e:  # noqa: BLE001
            log.exception("mails de prospection")
            await alerts.record(e, "mails de prospection")


# ----------------------------------------------------------------------------- écrans

def _out(r: dict[str, Any]) -> dict[str, Any]:
    out = {k: prospection._iso(v) for k, v in r.items()}
    if "name" in r:
        out["display_name"] = display_name(r)
        out["trade_label"] = TRADES.get(r["trade"], (r["trade"],))[0]
    return out


CARD = ("m.id, m.prospect_id, m.kind, m.status, m.subject, m.body, m.error, m.at, m.created_at, p.name, p.public_name, p.trade, p.city, p.postal_code, p.email, p.email_source, p.website, p.booking_tool,"
        " p.address, coalesce(to_jsonb(m)->>'template', 'direct') AS template")


@router.get("")
async def overview(staff: Staff = Depends(viewer)) -> dict:
    now = datetime.now(timezone.utc)
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        box = await fetch_one(conn, "SELECT paused, daily_cap, checked_at, error FROM prospect_mailbox WHERE id = 1")
        templates = {"choice": await default_template(conn), "ready": await lots.ready49(conn), "items": [{"key": k, "label": v} for k, v in TEMPLATES.items()]}
        zones = await fetch_all(conn, "SELECT id, postal_code, trades, status, companies, with_email, detail, done_at FROM prospect_zone ORDER BY created_at DESC")
        counts = {r["status"]: r["n"] for r in await fetch_all(conn, "SELECT status, count(*)::int AS n FROM prospect_message WHERE kind IN ('premier', 'relance') GROUP BY status")}
        unread = (await fetch_one(conn, "SELECT count(DISTINCT prospect_id)::int AS n FROM prospect_message WHERE kind = 'recu' AND NOT automatic AND read_at IS NULL"))["n"]
        today = await _sent_today(conn, now)
    return {"mailbox": {**{k: prospection._iso(v) for k, v in box.items()}, "configured": prospect_box.configured(), "address": get_settings().prospect_mailbox or None,
                        "sent_today": today, "in_hours": in_hours(now)},
            "zones": [_out(z) for z in zones], "unread": unread, "templates": templates,
            "counts": {"a_valider": counts.get("a_valider", 0), "en_file": counts.get("en_file", 0) + counts.get("envoi", 0), "envoye": counts.get("envoye", 0), "echec": counts.get("echec", 0)},
            "trades": [{"key": k, "label": label} for k, (label, _) in TRADES.items()]}


@router.get("/unread")
async def unread_count(staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        if not await lots.ready43(conn):
            return {"unread": 0}
        return {"unread": (await fetch_one(conn, "SELECT count(DISTINCT prospect_id)::int AS n FROM prospect_message WHERE kind = 'recu' AND NOT automatic AND read_at IS NULL"))["n"]}


class ZonesIn(BaseModel):
    postal_codes: list[str] = Field(min_length=1, max_length=10)
    trades: list[str] = Field(min_length=1, max_length=len(TRADES))


@router.post("/zones", status_code=201)
async def add_zones(body: ZonesIn, staff: Staff = Depends(support)) -> dict:
    cps = sorted({c.strip() for c in body.postal_codes if c.strip()})
    if not cps or any(not prospection.POSTAL_RE.match(c) for c in cps):
        raise api_error(422, "invalid_postal_code", "Codes postaux à 5 chiffres, séparés par des virgules.")
    if any(t not in TRADES for t in body.trades):
        raise api_error(422, "invalid_trade", "Métier inconnu.")
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        have = {r["postal_code"] for r in await fetch_all(conn, "SELECT postal_code FROM prospect_zone")}
        if len(have | set(cps)) > MAX_ZONES:
            raise api_error(422, "too_many_zones", f"{MAX_ZONES} codes postaux au plus : retirez ceux qui sont terminés.")
        for cp in cps:
            await execute(conn, "INSERT INTO prospect_zone (postal_code, trades, created_by) VALUES (:c, :t, :u) ON CONFLICT (postal_code) DO UPDATE SET trades = excluded.trades,"
                                " status = 'attente', detail = NULL, done_at = NULL", c=cp, t=sorted(set(body.trades)), u=staff.user_id)
    return {"ok": True}


@router.delete("/zones/{zone_id}")
async def remove_zone(zone_id: UUID, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await execute(conn, "DELETE FROM prospect_zone WHERE id = :i", i=zone_id)
    return {"ok": True}


class PrepareIn(BaseModel):
    ids: list[UUID] = Field(min_length=1, max_length=50)


@router.post("/prepare")
async def prepare(body: PrepareIn, staff: Staff = Depends(support)) -> dict:
    """Depuis la liste de prospection : prépare un message pour des entreprises dont l'équipe a déjà l'adresse."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        n = sum([await draft(conn, i) for i in body.ids])
    return {"prepared": n, "skipped": len(body.ids) - n}


@router.get("/messages")
async def messages(vue: Literal["a_valider", "envoyes"] = "a_valider", staff: Staff = Depends(viewer)) -> dict:
    where = "m.status = 'a_valider'" if vue == "a_valider" else "m.status IN ('en_file', 'envoi', 'envoye', 'echec')"
    order = "m.created_at" if vue == "a_valider" else "m.at DESC NULLS FIRST, m.created_at DESC"
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        rows = await fetch_all(conn, f"SELECT {CARD}, EXISTS (SELECT 1 FROM prospect_message x WHERE x.prospect_id = p.id AND x.kind = 'recu' AND NOT x.automatic) AS answered"
                                     f" FROM prospect_message m JOIN prospect p ON p.id = m.prospect_id WHERE m.kind IN ('premier', 'relance') AND {where} ORDER BY {order} LIMIT 200")
        sig = await prospection.signature_of(staff)
    return {"messages": [{**_out(r), "observation": observation(r)} for r in rows], "signature": sig["name"]}


class MessageIn(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=20, max_length=5000)


@router.post("/messages/{message_id}/approve")
async def approve(message_id: UUID, body: MessageIn, staff: Staff = Depends(support)) -> dict:
    """Une personne de l'équipe a relu ce message : il part à son nom, à son tour."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        row = await fetch_one(conn, "UPDATE prospect_message SET status = 'en_file', subject = :s, body = :b, approved_by = :u WHERE id = :i AND status = 'a_valider' RETURNING id",
                              i=message_id, s=body.subject.strip(), b=body.body.strip(), u=staff.user_id)
    if not row:
        raise api_error(409, "already_done", "Ce message n'est plus à valider.")
    return {"ok": True}


class TemplateIn(BaseModel):
    template: Template


async def _rewrite(conn, where: str, template: str, **params) -> list[dict[str, Any]]:
    """Réécrit des premiers messages pas encore validés avec un autre modèle."""
    rows = await fetch_all(conn, f"SELECT m.id AS message_id, {', '.join('p.' + c.strip() for c in PROSPECT.split(','))} FROM prospect_message m JOIN prospect p ON p.id = m.prospect_id"
                                 f" WHERE m.kind = 'premier' AND m.status = 'a_valider' AND {where} FOR UPDATE OF m", **params)
    out = []
    for p in rows:
        subject, body = compose(p, template)
        await execute(conn, "UPDATE prospect_message SET subject = :s, body = :b, template = :t WHERE id = :i", s=subject, b=body, t=template, i=p["message_id"])
        out.append({"id": str(p["message_id"]), "subject": subject, "body": body, "template": template})
    return out


@router.post("/messages/{message_id}/template")
async def change_template(message_id: UUID, body: TemplateIn, staff: Staff = Depends(support)) -> dict:
    """Ce mail seulement : même entreprise, autre modèle."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need49(conn)
        rows = await _rewrite(conn, "m.id = :i", body.template, i=message_id)
    if not rows:
        raise api_error(409, "already_done", "Ce message n'est plus à valider.")
    return rows[0]


@router.put("/template")
async def choose_template(body: TemplateIn, staff: Staff = Depends(support)) -> dict:
    """Le modèle des prochains mails, et de tous ceux qui attendent encore d'être relus."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need49(conn)
        await execute(conn, "UPDATE prospect_mailbox SET template = :t WHERE id = 1", t=body.template)
        n = len(await _rewrite(conn, "m.template <> :t", body.template, t=body.template))
    return {"ok": True, "rewritten": n}


class PreviewIn(BaseModel):
    body: str = Field(max_length=5000)
    template: Template


@router.post("/messages/{message_id}/preview")
async def preview(message_id: UUID, body: PreviewIn, staff: Staff = Depends(viewer)) -> dict:
    """Le mail tel que l'entreprise le verra, signature et désinscription comprises."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        p = await fetch_one(conn, f"SELECT {', '.join('p.' + c.strip() for c in PROSPECT.split(','))} FROM prospect_message m JOIN prospect p ON p.id = m.prospect_id WHERE m.id = :i", i=message_id)
    if not p:
        raise api_error(404, "not_found", "Message introuvable.")
    # Le vrai lien de désinscription ne sort pas de l'aperçu : un appui dessus effacerait l'entreprise.
    page = build(p, await prospection.signature_of(staff), body.body, prospecting=True, template=body.template)[1]
    return {"html": page.replace(html.escape(prospection._unsub_link(p["id"])), "#")}


@router.post("/messages/{message_id}/skip")
async def skip(message_id: UUID, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        await execute(conn, "UPDATE prospect_message SET status = 'ecarte' WHERE id = :i AND status IN ('a_valider', 'en_file')", i=message_id)
    return {"ok": True}


@router.get("/threads")
async def threads(staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        rows = await fetch_all(conn, "SELECT * FROM (SELECT DISTINCT ON (p.id) p.id, p.name, p.public_name, p.trade, p.city, p.postal_code, p.status, m.body AS preview, m.at, m.automatic,"
                                     " EXISTS (SELECT 1 FROM prospect_message u WHERE u.prospect_id = p.id AND u.kind = 'recu' AND NOT u.automatic AND u.read_at IS NULL) AS unread,"
                                     " EXISTS (SELECT 1 FROM prospect_message u WHERE u.prospect_id = p.id AND u.kind = 'reponse' AND u.at > m.at) AS answered"
                                     " FROM prospect_message m JOIN prospect p ON p.id = m.prospect_id WHERE m.kind = 'recu' ORDER BY p.id, m.automatic, m.at DESC) t ORDER BY unread DESC, at DESC LIMIT 200")
    return {"threads": [{**_out(r), "preview": r["preview"][:200]} for r in rows]}


@router.get("/threads/{prospect_id}")
async def thread(prospect_id: UUID, staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        p = await fetch_one(conn, f"SELECT {PROSPECT}, address, phone, manager FROM prospect WHERE id = :i", i=prospect_id)
        if not p:
            raise api_error(404, "not_found", "Conversation introuvable.")
        rows = await fetch_all(conn, "SELECT m.id, m.kind, m.status, m.subject, m.body, m.automatic, m.at, u.full_name AS author FROM prospect_message m LEFT JOIN app_user u ON u.id = m.approved_by"
                                     " WHERE m.prospect_id = :i AND m.status IN ('envoye', 'recu') ORDER BY m.at", i=prospect_id)
        if staff.role != "viewer":
            await execute(conn, "UPDATE prospect_message SET read_at = now() WHERE prospect_id = :i AND kind = 'recu' AND read_at IS NULL", i=prospect_id)
    return {"prospect": _out(p), "messages": [_out(r) for r in rows], "can_reply": prospect_box.configured() and p["status"] != "opposition" and bool(p["email"])}


class ReplyIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


@router.post("/threads/{prospect_id}/reply", status_code=201)
async def reply(prospect_id: UUID, body: ReplyIn, staff: Staff = Depends(support)) -> dict:
    """Réponse à quelqu'un qui a écrit : elle part tout de suite, dans la même conversation."""
    text = body.body.strip()
    if not text:
        raise api_error(422, "validation", "Écrivez votre message.")
    if not prospect_box.configured():
        raise api_error(409, "not_configured", "La boîte mail de prospection n'est pas encore reliée.")
    async with tx(user_id=staff.user_id) as conn:
        await lots.need43(conn)
        p = await fetch_one(conn, f"SELECT {PROSPECT} FROM prospect WHERE id = :i AND status <> 'opposition' AND email IS NOT NULL", i=prospect_id)
        past = await fetch_all(conn, "SELECT kind, subject, message_id FROM prospect_message WHERE prospect_id = :i AND message_id IS NOT NULL ORDER BY at", i=prospect_id)
    if not p or not any(m["kind"] == "recu" for m in past):
        raise api_error(404, "not_found", "Conversation introuvable.")
    subject = next(m["subject"] for m in reversed(past) if m["kind"] == "recu") or "Veanio"
    subject = subject if re.match(r"re\s*:", subject, re.I) else f"Re: {subject}"
    sig = await prospection.signature_of(staff)
    plain, rich = build(p, sig, text, prospecting=False)
    try:
        mid = await asyncio.to_thread(prospect_box.send, p["id"], p["email"], subject, plain, rich, sender=f"{sig['name']}, Veanio", answer_to=[m["message_id"] for m in past])
    except (prospect_box.BoxError, prospect_box.BadAddress) as e:
        raise api_error(502, "email_failed", str(e)) from e
    async with tx(user_id=staff.user_id) as conn:
        await execute(conn, "INSERT INTO prospect_message (prospect_id, kind, status, subject, body, message_id, approved_by, at) VALUES (:p, 'reponse', 'envoye', :s, :b, :m, :u, now())",
                      p=p["id"], s=subject[:300], b=text, m=mid, u=staff.user_id)
        await execute(conn, "UPDATE prospect SET updated_at = now() WHERE id = :p", p=p["id"])
    return {"ok": True}


class BoxIn(BaseModel):
    paused: bool | None = None
    daily_cap: int | None = Field(default=None, ge=1, le=25)


@router.patch("/mailbox")
async def update_mailbox(body: BoxIn, staff: Staff = Depends(support)) -> dict:
    fields = {k: v for k, v in body.model_dump().items() if v is not None}
    if fields:
        async with tx(user_id=staff.user_id) as conn:
            await lots.need43(conn)
            await execute(conn, f"UPDATE prospect_mailbox SET {', '.join(f'{k} = :{k}' for k in fields)} WHERE id = 1", **fields)
    return {"ok": True}
