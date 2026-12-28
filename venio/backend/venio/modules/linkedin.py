"""Prospection sur LinkedIn (back-office).

LinkedIn interdit les robots qui envoient des messages ou lisent les profils, et n'ouvre pas sa messagerie aux
applications. Veanio ne s'y connecte donc jamais : il dit qui contacter, prépare le texte et retient où on en est.
Une personne de l'équipe envoie elle-même, depuis son propre compte.

1. À inviter : les dirigeants d'un code postal (base publique SIRENE), ou un profil dont on colle le lien.
2. Invités : on attend que la personne accepte.
3. À écrire : la relation est acceptée, le message est prêt à copier.
4. Suivi : une seule relance au bout d'une semaine sans réponse, puis plus rien.

« Ne plus contacter » efface la fiche et vaut aussi pour les mails de la même entreprise, et inversement.
"""
from __future__ import annotations

import asyncio
import hashlib
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from urllib.parse import quote, unquote
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from ..errors import api_error
from . import lots, prospect_mail, prospection
from .prospection import TRADES

router = APIRouter(prefix="/api/crm/linkedin", tags=["back-office"])
viewer, support = (require_staff(r) for r in ("viewer", "support"))

PARIS = ZoneInfo("Europe/Paris")
DAILY = 15                # invitations conseillées par jour et par personne, bien en dessous des limites de LinkedIn
BATCH = 50                # dirigeants ajoutés par recherche
MAX_PAGES = 40
NOTE_MAX = 200            # note d'invitation d'un compte LinkedIn gratuit
FOLLOW_UP_AFTER = timedelta(days=7)
OTHER = "autre"

# « un outil pour les … »
AUDIENCE = {
    "plombier": "plombiers", "electricien": "électriciens", "menuisier": "menuisiers", "peintre": "peintres", "macon": "maçons", "platrier": "plaquistes",
    "carreleur": "carreleurs", "couvreur": "couvreurs", "paysagiste": "paysagistes", "coiffure": "coiffeurs", "beaute": "instituts et prothésistes ongulaires",
    "garage": "garages", "demenagement": "déménageurs", "immobilier": "agences immobilières", "menage": "entreprises de ménage", "creche": "crèches", OTHER: "indépendants",
}
TEMPLATES = {"decouverte": "Découverte", "avis": "Demander un avis"}
Template = Literal["decouverte", "avis"]


# ----------------------------------------------------------------------------- textes

def first_name(full_name: str) -> str:
    return full_name.split(" ")[0] if full_name else ""


def note(c: dict[str, Any]) -> str:
    """Note jointe à l'invitation : 200 caractères au plus."""
    hello = f"Bonjour {first_name(c['full_name'])}, je m'occupe de Veanio, un outil pour les {AUDIENCE.get(c['trade'], AUDIENCE[OTHER])} qui ne peuvent pas toujours décrocher."
    full = f"{hello} J'aimerais avoir votre avis."
    return full if len(full) <= NOTE_MAX else hello[:NOTE_MAX]


def texts(c: dict[str, Any], me: str) -> dict[str, str]:
    """Le premier message, dans chaque modèle, et l'unique relance. Rien n'y est affirmé sur la personne au-delà de son métier."""
    hello = f"Bonjour {first_name(c['full_name'])}," + (" merci d'avoir accepté mon invitation." if c.get("invited_at") else "")
    trade, sign = c["trade"], first_name(me)
    bye = "Si ce n'est pas un sujet pour vous, dites-le-moi et je ne vous écrirai plus."
    return {
        "decouverte": "\n\n".join(x for x in [
            hello,
            " ".join(x for x in ("Je m'occupe de Veanio.", prospect_mail.MOMENT.get(trade), "Avec Veanio, la personne dont vous manquez l'appel reçoit tout de suite un SMS avec un lien, et choisit"
                                 " elle-même un créneau que vous avez laissé libre.") if x),
            f"{prospect_mail.QUESTION.get(trade, 'Est-ce que les appels manqués sont un vrai sujet pour vous ?')} Pour voir ce que ça donne, la démo prend 2 minutes : https://veanio.fr/demo",
            bye, sign] if x),
        "avis": "\n\n".join([
            hello,
            f"Je m'occupe de Veanio, un outil récent qui répond par SMS aux appels manqués et laisse les clients réserver seuls. Je cherche quelques {AUDIENCE.get(trade, AUDIENCE[OTHER])}"
            " pour l'essayer et me dire franchement ce qui manque.",
            "L'essai dure 14 jours, sans carte bancaire. Est-ce que vous auriez envie d'y jeter un œil ? https://veanio.fr",
            bye, sign]),
        "relance": "\n\n".join([
            f"Bonjour {first_name(c['full_name'])},",
            "Je reviens une seule fois vers vous, au sujet des appels que vous ne pouvez pas prendre. La démo est ici si vous voulez y jeter un œil : https://veanio.fr/demo",
            "Si ce n'est pas le moment, pas besoin de répondre : je ne vous écrirai plus.", sign]),
    }


# ----------------------------------------------------------------------------- profils et entreprises

PROFILE = re.compile(r"(?:https?://)?(?:[a-z]{2,3}\.)?linkedin\.com/in/([^/?#\s]+)", re.I)


def profile(text: str) -> tuple[str, str]:
    """Lien collé (avec ou sans suivi, avec le texte de partage autour) → lien propre et empreinte."""
    m = PROFILE.search(text or "")
    slug = unquote(m.group(1)).strip().lower() if m else ""
    if not slug or re.search(r"[\s/<>\"']", slug) or len(slug) > 150:
        raise api_error(422, "invalid_profile", "Collez le lien de son profil : il contient « linkedin.com/in/ ».")
    return f"https://www.linkedin.com/in/{quote(slug)}", hashlib.sha256(f"in/{slug}".encode()).hexdigest()


def person(manager: str | None) -> str | None:
    """« Sophie Durand (Gérant) » → « Sophie Durand ». Il faut un prénom et un nom pour chercher quelqu'un."""
    name = re.sub(r"\s*\(.*", "", manager or "").strip()
    return name[:120] if " " in name else None


def company(c: dict[str, Any], name: str) -> str | None:
    """Nom de l'entreprise, sauf quand c'est seulement celui de la personne (entreprise individuelle)."""
    label = prospect_mail.display_name({"name": c["name"]})
    return None if set(label.lower().split()) <= set(name.lower().split()) else label[:200]


async def _purge(conn) -> None:
    # Conservation limitée : 3 mois pour quelqu'un qu'on n'a pas contacté, 3 ans après le dernier échange. Les oppositions restent, vidées.
    await execute(conn, "DELETE FROM linkedin_contact WHERE (step IN ('a_inviter', 'ecarte') AND written_at IS NULL AND updated_at < now() - interval '3 months')"
                        " OR (step <> 'opposition' AND updated_at < now() - interval '3 years')")


async def clean(actor: UUID) -> None:
    """Chaque heure, par le worker."""
    async with tx(user_id=actor) as conn:
        if await lots.ready50(conn):
            await _purge(conn)


# ----------------------------------------------------------------------------- écrans

VIEWS = {"a_inviter": "c.step = 'a_inviter'", "invites": "c.step = 'invite'", "a_ecrire": "c.step = 'a_ecrire'", "suivi": "c.step IN ('ecrit', 'repondu')"}
ORDER = {"a_inviter": "(c.url IS NOT NULL) DESC, c.created_at", "invites": "c.invited_at", "a_ecrire": "c.accepted_at",
         "suivi": "(c.step = 'ecrit' AND c.followed_up_at IS NULL AND c.written_at < :due) DESC, coalesce(c.replied_at, c.followed_up_at, c.written_at) DESC"}
MINE = "(c.owner IS NULL OR c.owner = :me)"
View = Literal["a_inviter", "invites", "a_ecrire", "suivi"]


def _out(c: dict[str, Any], staff: Staff, me: str, now: datetime) -> dict[str, Any]:
    out = {k: prospection._iso(v) for k, v in c.items() if k not in ("url_hash", "owner", "created_by", "siret")}
    out["trade_label"] = TRADES.get(c["trade"], ("Autre métier",))[0]
    out["mine"] = c["owner"] in (None, staff.user_id)
    out["search_url"] = f"https://www.linkedin.com/search/results/people/?keywords={quote(c['full_name'])}"
    out["due"] = c["step"] == "ecrit" and c["followed_up_at"] is None and c["written_at"] < now - FOLLOW_UP_AFTER
    out["note"], out["texts"] = note(c), texts(c, me)
    return out


@router.get("")
async def overview(vue: View = "a_inviter", staff: Staff = Depends(viewer)) -> dict:
    now = datetime.now(timezone.utc)
    midnight = now.astimezone(PARIS).replace(hour=0, minute=0, second=0, microsecond=0)
    async with tx(user_id=staff.user_id) as conn:
        await lots.need50(conn)
        params = {"me": staff.user_id, "due": now - FOLLOW_UP_AFTER}
        n = await fetch_one(conn, "SELECT count(*) FILTER (WHERE c.step = 'a_inviter')::int AS a_inviter,"
                                  f" count(*) FILTER (WHERE c.step = 'invite' AND {MINE})::int AS invites, count(*) FILTER (WHERE c.step = 'a_ecrire' AND {MINE})::int AS a_ecrire,"
                                  f" count(*) FILTER (WHERE c.step IN ('ecrit', 'repondu') AND {MINE})::int AS suivi,"
                                  f" count(*) FILTER (WHERE c.step = 'ecrit' AND c.followed_up_at IS NULL AND c.written_at < :due AND {MINE})::int AS relances,"
                                  " count(*) FILTER (WHERE c.owner = :me AND c.invited_at >= :day)::int AS today FROM linkedin_contact c", **params, day=midnight)
        rows = await fetch_all(conn, "SELECT c.*, u.full_name AS owner_name, p.emailed_at FROM linkedin_contact c LEFT JOIN app_user u ON u.id = c.owner LEFT JOIN prospect p ON p.siret = c.siret"
                                     f" WHERE {VIEWS[vue]} ORDER BY {ORDER[vue]} LIMIT 200", **({"due": params["due"]} if vue == "suivi" else {}))
    me = (await prospection.signature_of(staff))["name"]
    return {"counts": {k: v for k, v in n.items() if k != "today"}, "today": n["today"], "daily": DAILY, "note_max": NOTE_MAX,
            "contacts": [_out(r, staff, me, now) for r in rows], "templates": [{"key": k, "label": v} for k, v in TEMPLATES.items()],
            "trades": [*({"key": k, "label": label} for k, (label, _) in TRADES.items()), {"key": OTHER, "label": "Autre métier"}]}


class SearchIn(BaseModel):
    postal_code: str = Field(pattern=r"^\d{5}$")
    trades: list[str] = Field(min_length=1, max_length=len(TRADES))


@router.post("/search", status_code=201)
async def search(body: SearchIn, staff: Staff = Depends(support)) -> dict:
    """Ajoute les dirigeants du secteur qu'on n'a pas encore, 50 à la fois. Relancer la recherche donne les suivants."""
    if any(t not in TRADES for t in body.trades):
        raise api_error(422, "invalid_trade", "Métier inconnu.")
    async with tx(user_id=staff.user_id) as conn:
        await lots.need50(conn)
        await _purge(conn)
    nafs = sorted({n for t in body.trades for n in TRADES[t][1]})
    seen: set[str] = set()
    companies = unnamed = added = 0
    more = False
    for page in range(1, MAX_PAGES + 1):
        data = await prospection.sirene_search({"code_postal": body.postal_code, "activite_principale": ",".join(nafs), "etat_administratif": "A", "per_page": 25, "page": page})
        found = [c for c in prospection.normalize(data.get("results") or [], {body.postal_code}, set(nafs)) if c["siret"] not in seen]
        seen |= {c["siret"] for c in found}
        companies += len(found)
        async with tx(user_id=staff.user_id) as conn:
            # Déjà client, a dit non ou ne veut plus être contacté : on ne le propose pas.
            closed = {r["siret"] for r in await fetch_all(conn, "SELECT siret FROM prospect WHERE siret = ANY(:s) AND status IN ('opposition', 'refus', 'signe')", s=[c["siret"] for c in found])} if found else set()
            for c in found:
                name = person(c["manager"])
                if not name:
                    unnamed += 1
                    continue
                if c["siret"] in closed:
                    continue
                if added >= BATCH:
                    more = True
                    break
                # Un dirigeant a parfois plusieurs établissements : une seule fiche par personne et par ville.
                row = await fetch_one(conn, "INSERT INTO linkedin_contact (siret, full_name, company, trade, city, postal_code, created_by) SELECT :siret, :n, :co, :t, :city, :cp, :u"
                                            " WHERE NOT EXISTS (SELECT 1 FROM linkedin_contact WHERE lower(full_name) = lower(:n) AND postal_code = :cp) ON CONFLICT DO NOTHING RETURNING id",
                                      siret=c["siret"], n=name, co=company(c, name), t=c["trade"], city=c["city"], cp=c["postal_code"], u=staff.user_id)
                added += 1 if row else 0
        if more or page >= (data.get("total_pages") or 1):
            break
        await asyncio.sleep(0.3)   # l'API publique limite le nombre d'appels par seconde
    return {"added": added, "companies": companies, "unnamed": unnamed, "more": more}


class ContactIn(BaseModel):
    url: str = Field(min_length=5, max_length=2000)
    full_name: str = Field(min_length=2, max_length=120)
    trade: str = Field(max_length=40)
    company: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=100)
    connected: bool = False


async def _free(conn, url_hash: str, contact_id: UUID | None = None) -> None:
    """Un profil n'a qu'une fiche, et une personne qui s'est opposée n'en a plus jamais."""
    other = await fetch_one(conn, "SELECT id, step FROM linkedin_contact WHERE url_hash = :h", h=url_hash)
    if other and other["id"] != contact_id:
        raise (api_error(409, "opposition", "Cette personne a demandé à ne plus être contactée.") if other["step"] == "opposition"
               else api_error(409, "already_there", "Ce profil est déjà dans la liste."))


@router.post("", status_code=201)
async def add(body: ContactIn, staff: Staff = Depends(support)) -> dict:
    if body.trade not in TRADES and body.trade != OTHER:
        raise api_error(422, "invalid_trade", "Métier inconnu.")
    name = " ".join(body.full_name.split())
    if len(name) < 2:
        raise api_error(422, "validation", "Indiquez son prénom et son nom.")
    url, url_hash = profile(body.url)
    async with tx(user_id=staff.user_id) as conn:
        await lots.need50(conn)
        await _purge(conn)
        await _free(conn, url_hash)
        row = await fetch_one(conn, "INSERT INTO linkedin_contact (url, url_hash, full_name, company, trade, city, step, owner, accepted_at, created_by) VALUES (:url, :h, :n, :co, :t, :city, :step,"
                                    " :owner, :at, :u) RETURNING id", url=url, h=url_hash, n=name, co=(body.company or "").strip() or None, t=body.trade, city=(body.city or "").strip() or None,
                              step="a_ecrire" if body.connected else "a_inviter", owner=staff.user_id if body.connected else None,
                              at=datetime.now(timezone.utc) if body.connected else None, u=staff.user_id)
    return {"id": str(row["id"])}


class PatchIn(BaseModel):
    url: str | None = Field(default=None, max_length=2000)
    memo: str | None = Field(default=None, max_length=2000)


@router.patch("/{contact_id}")
async def update(contact_id: UUID, body: PatchIn, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await lots.need50(conn)
        sets: dict[str, Any] = {}
        if body.url:
            sets["url"], sets["url_hash"] = profile(body.url)
            await _free(conn, sets["url_hash"], contact_id)
        if body.memo is not None:
            sets["memo"] = body.memo.strip() or None
        if not sets:
            raise api_error(422, "empty", "Rien à modifier.")
        row = await fetch_one(conn, f"UPDATE linkedin_contact SET {', '.join(f'{k} = :{k}' for k in sets)}, updated_at = now() WHERE id = :i AND step <> 'opposition' RETURNING url, memo", i=contact_id, **sets)
    if not row:
        raise api_error(404, "not_found", "Fiche introuvable.")
    return row


# Étape voulue → étapes d'où l'on peut venir, colonnes à noter.
MOVES: dict[str, tuple[tuple[str, ...], str]] = {
    "invite": (("a_inviter",), "invited_at = now()"),
    "a_ecrire": (("a_inviter", "invite"), "accepted_at = now()"),
    "ecrit": (("a_ecrire",), "written_at = now(), message = :message"),
    "relance": (("ecrit",), "followed_up_at = now()"),
    "repondu": (("ecrit", "repondu"), "replied_at = coalesce(replied_at, now()), outcome = :outcome"),
    "ecarte": (("a_inviter", "invite", "a_ecrire"), ""),
    "a_inviter": (("ecarte", "invite"), "invited_at = NULL, accepted_at = NULL"),   # annuler
}


class StepIn(BaseModel):
    to: Literal["invite", "a_ecrire", "ecrit", "relance", "repondu", "ecarte", "a_inviter"]
    message: str | None = Field(default=None, max_length=3000)
    outcome: Literal["interesse", "plus_tard", "non"] | None = None


@router.post("/{contact_id}/step")
async def move(contact_id: UUID, body: StepIn, staff: Staff = Depends(support)) -> dict:
    """Note ce que la personne de l'équipe vient de faire sur LinkedIn."""
    before, sets = MOVES[body.to]
    if body.to == "ecrit" and not (body.message or "").strip():
        raise api_error(422, "validation", "Le message est vide.")
    if body.to == "repondu" and not body.outcome:
        raise api_error(422, "validation", "Indiquez ce qu'a répondu la personne.")
    owner = ":u" if body.to in ("invite", "a_ecrire", "ecrit") else "NULL" if body.to == "a_inviter" else "owner"
    params = {k: v for k, v in {"message": (body.message or "").strip(), "outcome": body.outcome}.items() if f":{k}" in sets}
    async with tx(user_id=staff.user_id) as conn:
        await lots.need50(conn)
        c = await fetch_one(conn, "SELECT c.step, c.owner, c.followed_up_at, u.full_name AS owner_name FROM linkedin_contact c LEFT JOIN app_user u ON u.id = c.owner WHERE c.id = :i FOR UPDATE OF c", i=contact_id)
        if not c or c["step"] == "opposition":
            raise api_error(404, "not_found", "Fiche introuvable.")
        if c["owner"] not in (None, staff.user_id):
            raise api_error(409, "other_owner", f"{c['owner_name']} s'occupe déjà de cette personne.")
        if c["step"] not in before or (body.to == "relance" and c["followed_up_at"]):
            raise api_error(409, "already_done", "Cette étape est déjà passée. Actualisez la page.")
        await execute(conn, f"UPDATE linkedin_contact SET {sets + ', ' if sets else ''}step = :step, owner = {owner}, updated_at = now() WHERE id = :i",
                      i=contact_id, step="ecrit" if body.to == "relance" else body.to, **({"u": staff.user_id} if owner == ":u" else {}), **params)
    return {"ok": True}


@router.post("/{contact_id}/stop")
async def stop(contact_id: UUID, staff: Staff = Depends(support)) -> dict:
    """La personne ne veut plus être contactée : tout s'efface, et l'entreprise ne recevra pas de mail non plus."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need50(conn)
        c = await fetch_one(conn, "UPDATE linkedin_contact l SET step = 'opposition', full_name = '', company = NULL, url = NULL, message = NULL, memo = NULL, outcome = NULL, owner = NULL,"
                                  " updated_at = now() FROM (SELECT id, company FROM linkedin_contact WHERE id = :i FOR UPDATE) o WHERE l.id = o.id RETURNING l.siret, l.trade, o.company", i=contact_id)
        if not c:
            raise api_error(404, "not_found", "Fiche introuvable.")
        if c["siret"]:
            p = await fetch_one(conn, "INSERT INTO prospect (siret, siren, name, trade, added_by) VALUES (:s, left(:s, 9), :n, :t, :u) ON CONFLICT (siret) DO UPDATE SET updated_at = now() RETURNING id",
                                s=c["siret"], n=c["company"] or "Entreprise individuelle", t=c["trade"], u=staff.user_id)
            await execute(conn, "SELECT prospect_unsubscribe(:p)", p=p["id"])
    return {"ok": True}
