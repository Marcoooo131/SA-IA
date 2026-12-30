"""Veanio Connect : le registre de ce que Veanio peut vraiment utiliser, et les connecteurs personnalisés.

Chaque fiche dit la vérité du moment : l'état vient de la base ou de la configuration, jamais d'un texte écrit d'avance.
Ce qui n'est pas branché apparaît à part, avec ce qui manque, et sans bouton.
Connecteur personnalisé : l'adresse d'un autre service (Make, Zapier, n8n, ou le vôtre) que Veanio prévient quand une automatisation le demande.
Il ne reçoit que l'information de l'événement, signée ; il ne peut rien lire ni rien demander à Veanio.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlsplit
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..brain import router as brain
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import ROLE_LEVEL, Auth, require_role
from ..errors import api_error
from ..ratelimit import limit
from ..security import decrypt_secret, encrypt_secret, new_token
from . import computers, lots, push
from .privacy import audit
from .site_reader import _host_is_public
from .understand import plain

router = APIRouter(prefix="/api/connect", tags=["Veanio Connect"])
member, admin = require_role("member"), require_role("admin")
VERSION, PURPOSE, MAX_HOOKS = "1.0", "connecteur", 5
ON, OFF, SOON = "connecte", "a_connecter", "attente"      # relié et utilisable ; possible tout de suite ; Veanio doit d'abord ouvrir l'accès


# ----------------------------------------------------------------------------- registre

def _card(key: str, group: str, name: str, what: str, state: str, detail: str, href: str | None, *, auth: str, actions: list[str], events: list[str] = (), sees: str, limits: str = "") -> dict:
    return {"key": key, "group": group, "name": name, "version": VERSION, "what": what, "state": state, "detail": detail, "href": href, "auth": auth, "actions": actions, "events": list(events), "sees": sees, "limits": limits}


# Demandés, pas branchés. `need` : ce qu'il faudrait, précisément.
MISSING = (
    ("gmail outlook messagerie boite mail", "Gmail et Outlook", "Lire votre boîte mail demande une validation de sécurité de Google et de Microsoft. En attendant, Veanio envoie vos e-mails et reçoit les messages de votre page."),
    ("whatsapp", "WhatsApp Business", "Il faut un compte Meta vérifié et un numéro dédié ; chaque conversation est facturée par Meta."),
    ("notion trello google tasks sheets drive onedrive slack", "Notion, Trello, Google Drive, OneDrive, Slack", "Pas de liaison directe. Un connecteur personnalisé vers Make ou Zapier permet d'y envoyer vos événements dès maintenant."),
    ("hubspot salesforce pipedrive", "HubSpot, Salesforce, Pipedrive", "Pas de liaison directe. Même solution : un connecteur personnalisé."),
    ("facebook tiktok linkedin", "Facebook, TikTok, LinkedIn", "La publication directe demande une application validée par chaque réseau. Veanio prépare les textes, le partage se fait depuis votre téléphone."),
    ("facture facturation comptabilite", "Factures", "Pas dans Veanio. Une facture a des obligations légales, dont l'envoi électronique : gardez votre logiciel de facturation. Les devis, eux, se font dans Veanio."),
)


async def registry(conn, auth: Auth) -> list[dict]:
    s = get_settings()
    t = await fetch_one(conn, "SELECT settings, slug FROM tenant WHERE id = :t", t=auth.tenant_id)
    cfg = t["settings"] or {}

    async def one(sql: str, table: str, **p: Any) -> dict | None:
        return await fetch_one(conn, sql, **p) if (await fetch_one(conn, "SELECT to_regclass(:n) IS NOT NULL AS ok", n=table))["ok"] else None
    cal = await one("SELECT count(*)::int AS n, count(*) FILTER (WHERE error IS NOT NULL)::int AS bad, max(synced_at) AS at FROM calendar_link", "calendar_link") or {"n": 0, "bad": 0}
    tel = await one("SELECT d.label, d.send_mode, d.last_seen_at FROM phone_device d JOIN telephony_line l ON l.id = d.line_id WHERE l.status = 'active' LIMIT 1", "phone_device")
    line = await fetch_one(conn, "SELECT provider FROM telephony_line WHERE status = 'active' AND provider NOT IN ('simulator', 'app') LIMIT 1")
    pay = await one("SELECT stripe_account_id, charges_enabled FROM tenant_payment", "tenant_payment")
    insta = await one("SELECT username, error FROM insta_account", "insta_account")
    goog = await one("SELECT location_title, published_at FROM google_business_link", "google_business_link")
    subs = await one("SELECT (SELECT count(*) FROM push_subscription WHERE user_id = :u)::int + (SELECT count(*) FROM device_token WHERE user_id = :u)::int AS n", "device_token", u=auth.user_id) or {"n": 0}
    credit, mail = s.paid_sending_enabled, s.email_provider in ("smtp", "brevo")
    muse = cfg.get("muse") or {}
    out = [
        _card("agendas", "Organisation", "Google Agenda, Apple Calendrier, Outlook", "Vos occupations personnelles bloquent les créneaux de réservation.", ON if cal["n"] else OFF, f"{cal['n']} agenda{'s' if cal['n'] > 1 else ''} suivi{'s' if cal['n'] > 1 else ''}{', dont ' + str(cal['bad']) + ' en erreur' if cal['bad'] else ''}." if cal["n"] else "Aucun agenda suivi.",
              "/app/parametres?onglet=agendas", auth="Adresse secrète iCal, chiffrée", actions=["Lire les horaires occupés"], sees="Les horaires seulement, jamais les titres ni les invités", limits="Relu tous les quarts d'heure. Veanio n'écrit pas dans votre agenda."),
        _card("email", "Communication", "E-mail", "Confirmations, rappels et réponses à vos clients.", ON if mail else SOON, "Service d'envoi actif." if mail else "Le service d'envoi n'est pas configuré sur ce serveur.", "/app/envois", auth="Fourni par Veanio", actions=["Envoyer un e-mail", "Vérifier l'envoi"], events=["Message reçu par votre page"], sees="L'adresse et le texte de chaque message"),
        _card("sms", "Communication", "SMS", "Rappels et réponses par SMS.", ON if credit else SOON, "Envoi ouvert, dans la limite de vos crédits." if credit else "L'envoi de SMS par Veanio n'est pas encore ouvert. L'application Android, elle, envoie avec votre forfait.", "/app/envois", auth="Fourni par Veanio", actions=["Envoyer un SMS"], sees="Le numéro et le texte de chaque message", limits="Compté en crédits. Un client qui répond STOP n'en reçoit plus."),
        _card("telephone", "Communication", "Appels manqués", "Un SMS part tout seul après un appel manqué.", ON if tel or line else OFF, f"Téléphone relié : {tel['label']}{', envoi coupé' if tel['send_mode'] == 'off' else ''}." if tel else "Renvoi d'appel actif." if line else "Aucun téléphone relié.", "/app/appels", auth="Application Android, ou renvoi d'appel",
              actions=["Répondre par SMS", "Proposer un rappel"], events=["Appel manqué"], sees="Les numéros qui vous ont appelé sans réponse"),
        _card("notifications", "Communication", "Notifications", "Être prévenu sur votre téléphone ou votre ordinateur.", ON if subs["n"] else OFF if s.vapid_private_key or push.fcm_configured() else SOON, f"{subs['n']} appareil{'s' if subs['n'] > 1 else ''} relié{'s' if subs['n'] > 1 else ''}." if subs["n"] else "Aucun de vos appareils n'est relié.", "/app/parametres?onglet=notifications",
              auth="Accord donné sur chaque appareil", actions=["Vous prévenir"], sees="Rien : l'information va de Veanio vers l'appareil"),
        _card("stripe", "Commercial", "Stripe", "Encaisser un acompte à la réservation.", ON if pay and pay["charges_enabled"] else OFF, "Compte prêt à encaisser." if pay and pay["charges_enabled"] else "Compte créé, inscription à terminer chez Stripe." if pay and pay["stripe_account_id"] else "Pas de compte relié.", "/app/parametres?onglet=acomptes", auth="Votre compte Stripe",
              actions=["Demander un acompte"], events=["Acompte payé"], sees="L'état des acomptes, jamais les cartes bancaires", limits="Veanio Autonome ne paie, ne rembourse et ne débite jamais."),
        _card("google", "Marketing", "Fiche Google", "Le bouton « Réserver » sur votre fiche.", ON if goog and goog["published_at"] else OFF, f"Publié sur « {goog['location_title']} »." if goog and goog["published_at"] else "Pas de publication automatique. Le guide pas à pas fonctionne.", "/app/parametres?onglet=google", auth="Compte Google", actions=["Publier le lien de réservation"], sees="Le nom de votre fiche"),
        _card("instagram", "Marketing", "Instagram", "Préparer, programmer et publier.", ON if insta else OFF, f"Relié à @{insta['username']}{', erreur à regarder' if insta['error'] else ''}." if insta else "Compte non relié. Vous préparez ici et partagez depuis votre téléphone.", "/app/instagram", auth="Compte Instagram professionnel",
              actions=["Préparer un brouillon", "Publier si le compte est relié"], sees="Vos publications et leurs chiffres"),
        _card("muse", "Marketing", "Muse, l'assistant de Meta", "Muse lit vos publications préparées dans Veanio.", ON if muse.get("key") else OFF, f"Relié{', utilisé le ' + muse['last_at'][8:10] + '/' + muse['last_at'][5:7] if muse.get('last_at') else ', pas encore utilisé'}." if muse.get("key") else "Pas de clé créée.", "/app/instagram", auth="Clé personnelle", actions=["Donner vos brouillons à Muse"], sees="Vos brouillons Instagram"),
    ]
    return out


@router.get("")
async def read(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        cards = await registry(conn, auth)
        ready = await lots.ready53(conn)
        hooks = await fetch_all(conn, "SELECT h.*, (SELECT count(*)::int FROM veanio_automation a WHERE a.hook_id = h.id) AS used FROM veanio_hook h ORDER BY h.created_at") if ready else []
        pcs = await computers.mine(conn, auth) if ready else []
    return {"ready": ready, "connectors": cards, "missing": [{"name": n, "need": need} for _, n, need in MISSING], "hooks": [_hook(h) for h in hooks], "computers": [computers._out(c) for c in pcs], "can_set": ROLE_LEVEL[auth.role] >= ROLE_LEVEL["admin"]}


async def modules(conn, auth: Auth, t: dict) -> list[dict]:
    """Les modules autour du cerveau. `on` : utilisable maintenant. `count` : ce qui attend vraiment."""
    from . import assistant
    cards = {c["key"]: c for c in await registry(conn, auth)}
    ready = await lots.ready53(conn)
    n = await fetch_one(conn, """SELECT (SELECT count(*) FROM booking WHERE status = 'confirmed' AND starts_at::date = (now() AT TIME ZONE :z)::date)::int AS rdv, (SELECT count(*) FROM client)::int AS clients,
        ((SELECT count(*) FROM missed_call_recovery WHERE stage IN ('nouveau', 'a_rappeler') AND decision <> 'pending' AND created_at > now() - interval '120 days') + (SELECT count(*) FROM contact_request WHERE stage IN ('nouveau', 'a_rappeler')))::int AS waiting""", z=t["timezone"])
    memory = (await fetch_one(conn, "SELECT count(*)::int AS n FROM veanio_memory WHERE user_id = :u", u=auth.user_id))["n"] if await lots.ready51(conn) else 0
    rules = (await fetch_one(conn, "SELECT count(*)::int AS n FROM veanio_automation WHERE active"))["n"] if ready else 0
    going = (await fetch_one(conn, "SELECT count(*)::int AS n FROM veanio_mission WHERE user_id = :u AND ended_at IS NULL", u=auth.user_id))["n"] if ready else 0
    pc = await computers.ready_one(conn, auth) if ready else None
    linked = sum(c["state"] == ON for c in cards.values())
    ok = brain.choose(await assistant.models_for(conn, auth), t["settings"], "").models
    s = lambda k: "s" if k > 1 else ""   # noqa: E731
    phone_on = cards["telephone"]["state"] == ON
    return [
        {"key": "agenda", "label": "Agenda", "on": True, "detail": f"{n['rdv']} rendez-vous aujourd'hui", "count": 0, "href": "/app/agenda"},
        {"key": "clients", "label": "Clients", "on": True, "detail": f"{n['clients']} fiche{s(n['clients'])}", "count": 0, "href": "/app/clients"},
        {"key": "messages", "label": "Messages", "on": True, "detail": f"{n['waiting']} en attente" if n["waiting"] else "Tout est traité", "count": n["waiting"], "href": "/app/messages"},
        {"key": "telephone", "label": "Téléphone", "on": phone_on, "detail": cards["telephone"]["detail"], "count": 0, "href": "/app/appels"},
        {"key": "memoire", "label": "Mémoire", "on": bool(memory), "detail": f"{memory} note{s(memory)} retenue{s(memory)}" if memory else "Rien en mémoire", "count": 0, "href": "/app/assistant?reglages=memoire"},
        {"key": "missions", "label": "Missions", "on": bool(going), "detail": f"{going} en cours" if going else "Aucune en cours", "count": going, "href": "/app/assistant?vue=missions"},
        {"key": "automatisations", "label": "Automatismes", "on": bool(rules), "detail": f"{rules} active{s(rules)}" if rules else "Aucune active", "count": 0, "href": "/app/assistant?vue=automatisations"},
        {"key": "connexions", "label": "Connexions", "on": bool(linked), "detail": f"{linked} sur {len(cards)} reliée{s(linked)}", "count": 0, "href": "/app/assistant?vue=connexions"},
        {"key": "ordinateur", "label": "Ordinateur", "on": bool(pc), "detail": f"« {pc['label']} » allumé" if pc else "Aucun allumé", "count": 0, "href": "/app/assistant?vue=connexions#ordinateur"},
        {"key": "ia", "label": "Modèles d'IA", "on": bool(ok), "detail": f"{len(ok)} utilisable{s(len(ok))}" if ok else "Réponses sans IA", "count": 0, "href": "/app/assistant?vue=connexions#ia"},
    ]


@router.get("/modules")
async def read_modules(auth: Auth = Depends(member)) -> list[dict]:
    from . import assistant
    t = await assistant._tenant(auth)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return await modules(conn, auth, t)


# ----------------------------------------------------------------------------- en parlant

ASK = re.compile(r"^(?:connecte|relie|branche|synchronise|installe|ajoute)(?:[- ]moi)? (?:mon |ma |mes |le |la |les |l'|a |un |une )?(.+)$")
WHAT = re.compile(r"\b(?:mes|quelles?|les) (?:connexions?|connecteurs?|applications? (?:connectees?|reliees?))\b|\bqu'est[- ]ce qui est (?:connecte|relie|branche)\b")
WORDS = {"agendas": "agenda google calendrier apple outlook planning", "email": "email e-mail", "sms": "sms", "telephone": "telephone appels portable", "notifications": "notifications", "stripe": "stripe paiement acompte", "google": "fiche google", "instagram": "instagram insta", "muse": "muse",
         "ordinateur": "ordinateur pc mac ordi", "ia": "ia claude openai chatgpt ollama modele"}


def recognise(raw: str) -> str | None:
    t = plain(raw).strip().rstrip(" .!?")
    if WHAT.search(t):
        return ""
    m = ASK.match(t)
    if not m or (m[0].startswith(("ajoute", "installe")) and not re.search(r"\bconnect\w+", t)):
        return None
    words = set(re.findall(r"[a-z-]+", m[1]))
    known = " ".join([*WORDS.values(), *(w for w, _, _ in MISSING), "application connecteur"]).split()
    return m[1] if words & set(known) else None


async def answer(auth: Auth, what: str) -> dict:
    """Le registre est consulté avant de répondre : relié, possible, ou pas encore."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        cards = await registry(conn, auth)
    go = {"title": "Connexions", "sub": "Tout voir", "href": "/app/assistant?vue=connexions"}
    if not what:
        on = [c for c in cards if c["state"] == ON]
        return {"text": f"{len(on)} connexion{'s' if len(on) > 1 else ''} active{'s' if len(on) > 1 else ''} sur {len(cards)}.", "rows": [{"title": c["name"], "sub": c["detail"], "href": c["href"]} for c in on] + [go], "actions": [], "suggestions": []}
    words = set(re.findall(r"[a-z-]+", what))
    if words & set(WORDS["ordinateur"].split()):
        return {"text": "Pour relier un ordinateur, ouvrez Connexions : je vous donne le programme et un code. Vous choisissez les dossiers que je peux regarder.", "rows": [{**go, "title": "Relier un ordinateur", "href": "/app/assistant?vue=connexions#ordinateur"}], "actions": [], "suggestions": []}
    if words & set(WORDS["ia"].split()):
        return {"text": "Les modèles d'IA se choisissent dans Connexions. Chacun demande l'accord du propriétaire.", "rows": [{**go, "title": "Modèles d'IA", "href": "/app/assistant?vue=connexions#ia"}], "actions": [], "suggestions": []}
    for w, name, need in MISSING:
        if words & set(w.split()) and not words & {"agenda", "calendrier", "calendar", "fiche"}:
            return {"text": f"{name} : pas encore relié à Veanio. {need}", "rows": [go], "actions": [], "suggestions": []}
    hit = next((c for c in cards if words & set(WORDS[c["key"]].split())), None)
    if not hit:
        return {"text": "Voici ce que je peux relier.", "rows": [go], "actions": [], "suggestions": []}
    said = {ON: "C'est déjà relié.", OFF: "C'est possible maintenant, depuis cette page.", SOON: "Ce n'est pas encore ouvert."}[hit["state"]]
    return {"text": f"{hit['name']} : {said} {hit['detail']} Ce que Veanio voit : {hit['sees'][0].lower() + hit['sees'][1:]}.", "rows": [{"title": hit["name"], "sub": hit["what"], "href": hit["href"]}] if hit["href"] else [go], "actions": [], "suggestions": []}


# ----------------------------------------------------------------------------- connecteurs personnalisés

def _hook(h: dict) -> dict:
    return {"id": str(h["id"]), "name": h["name"], "host": urlsplit(h["url"]).hostname, "used": h.get("used", 0), "last_at": h["last_at"].isoformat() if h["last_at"] else None, "last_ok": h["last_ok"], "last_note": h["last_note"]}


async def _check(url: str) -> str:
    u = urlsplit(url.strip())
    try:
        port = u.port
    except ValueError:
        port = 0
    if u.scheme != "https" or not u.hostname or u.username or port not in (None, 443):
        raise api_error(422, "bad_url", "Collez une adresse complète, qui commence par https://")
    if not await _host_is_public(u.hostname):
        raise api_error(422, "bad_url", "Cette adresse est introuvable sur internet.")
    return u.geturl()


class HookIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    url: str = Field(min_length=10, max_length=1000)


@router.post("/hooks", status_code=201, dependencies=[Depends(limit("hook", 20, 3600))])
async def add_hook(body: HookIn, auth: Auth = Depends(admin)) -> dict:
    name, url, secret = " ".join(body.name.split()), await _check(body.url), new_token()
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        if (await fetch_one(conn, "SELECT is_demo FROM tenant WHERE id = :t", t=auth.tenant_id))["is_demo"]:
            raise api_error(409, "demo", "L'espace d'essai n'envoie rien à l'extérieur. Créez votre compte pour l'utiliser.")
        have = await fetch_all(conn, "SELECT name FROM veanio_hook")
        if len(have) >= MAX_HOOKS:
            raise api_error(409, "limit_reached", f"Vous avez déjà {MAX_HOOKS} connecteurs.")
        if plain(name) in {plain(h["name"]) for h in have}:
            raise api_error(409, "exists", "Un connecteur porte déjà ce nom.")
        h = await fetch_one(conn, "INSERT INTO veanio_hook (tenant_id, name, url, secret_enc, created_by) VALUES (:t, :n, :u, :s, :b) RETURNING *", t=auth.tenant_id, n=name, u=url, s=encrypt_secret(get_settings().secret_key, PURPOSE, secret), b=auth.user_id)
        await audit(conn, auth, "connecteur.cree", str(h["id"]), {"nom": name, "vers": urlsplit(url).hostname})
    return {**_hook(h), "secret": secret}


@router.delete("/hooks/{hook_id}")
async def drop_hook(hook_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Les automatisations qui s'en servaient sont supprimées avec lui."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        h = await fetch_one(conn, "DELETE FROM veanio_hook WHERE id = :i RETURNING name", i=hook_id)
        if not h:
            raise api_error(404, "not_found", "Connecteur introuvable.")
        await audit(conn, auth, "connecteur.supprime", str(hook_id), {"nom": h["name"]})
    return {"ok": True}


@router.post("/hooks/{hook_id}/test", dependencies=[Depends(limit("hook_test", 20, 600))])
async def test_hook(hook_id: UUID, auth: Auth = Depends(admin)) -> dict:
    ok, note = await deliver(auth.tenant_id, str(hook_id), "essai", {"id": uuid4(), "title": "Essai envoyé depuis Veanio"}, {})
    return {"ok": ok, "note": note}


def sign(secret: str, stamp: str, body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode(), stamp.encode() + b"." + body, hashlib.sha256).hexdigest()


async def _post(url: str, headers: dict, body: bytes) -> int:
    async with httpx.AsyncClient(timeout=10, follow_redirects=False) as c:
        return (await c.post(url, headers=headers, content=body)).status_code


async def deliver(tenant_id, hook_id: str, event: str, run: dict, e: dict) -> tuple[bool, str]:
    """Un envoi signé. Le même identifiant revient à chaque nouvel essai : le service d'en face peut écarter un doublon."""
    async with tx(tenant_id=tenant_id) as conn:
        h = await fetch_one(conn, "SELECT * FROM veanio_hook WHERE id = CAST(:i AS uuid)", i=hook_id)
        t = await fetch_one(conn, "SELECT name FROM tenant WHERE id = :t", t=tenant_id)
    if not h:
        return False, "Ce connecteur n'existe plus."
    secret = decrypt_secret(get_settings().secret_key, PURPOSE, h["secret_enc"])
    if not secret:
        return False, "La clé de ce connecteur est à refaire."
    data = {"client": e.get("who"), "prestation": e.get("service"), "debut": e["starts_at"].isoformat() if e.get("starts_at") else None, "note": e.get("rating"), "texte": e.get("note") or None}   # ni téléphone, ni e-mail
    body = json.dumps({"id": str(run["id"]), "evenement": event, "entreprise": t["name"], "titre": run["title"], "le": datetime.now(timezone.utc).isoformat(timespec="seconds"), "donnees": {k: v for k, v in data.items() if v is not None}}, ensure_ascii=False).encode()
    stamp = str(int(time.time()))
    try:
        await _check(h["url"])   # relue à chaque envoi : une adresse peut changer de destination
        code = await _post(h["url"], {"Content-Type": "application/json", "User-Agent": "Veanio-Connect/1.0", "X-Veanio-Id": str(run["id"]), "X-Veanio-Timestamp": stamp, "X-Veanio-Signature": sign(secret, stamp, body)}, body)
        ok, note = 200 <= code < 300, f"« {h['name']} » a répondu {code}."
    except httpx.HTTPError:
        ok, note = False, f"« {h['name']} » ne répond pas."
    except Exception as exc:  # noqa: BLE001 — adresse devenue privée ou introuvable
        ok, note = False, f"« {h['name']} » : {exc.detail['message'] if isinstance(getattr(exc, 'detail', None), dict) else 'envoi impossible.'}"
    async with tx(tenant_id=tenant_id) as conn:
        await execute(conn, "UPDATE veanio_hook SET last_at = now(), last_ok = :o, last_note = :n WHERE id = :i", o=ok, n=note[:200], i=h["id"])
    return ok, note
