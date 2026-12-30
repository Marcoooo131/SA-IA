"""Programme de fidélité.

Le professionnel choisit un mode : « tampons » (un tampon par passage, une récompense au bout de N tampons) ou
« cashback » (un pourcentage de chaque achat crédité en euros sur une cagnotte). Il crée une carte pour un client :
le client reçoit un lien personnel (page de sa carte, ajout à Google Wallet ou Apple Wallet) avec un QR code.
En caisse, le professionnel scanne ce QR code avec son téléphone et crédite la carte (ou utilise la récompense).

Fiabilité : tout est décidé ici, jamais sur le téléphone. Une demande porte un identifiant (request_id) : renvoyée après
une coupure réseau, elle ne compte qu'une fois. Un second crédit dans la minute demande une confirmation. Une erreur de
caisse s'annule pendant 24 h par une opération inverse, tracée : l'historique n'est jamais modifié.

Relance : un client qui a quelque chose sur sa carte et qui ne revient pas depuis N jours reçoit un SMS avec sa
cagnotte, une seule fois par absence, s'il a accepté les SMS (désinscription en un clic depuis sa carte), en journée,
hors dimanche, et seulement si aucun rendez-vous n'est déjà prévu.
"""
from __future__ import annotations

import logging
import re
import secrets
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, EmailStr, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..langues import Lang, country_of, lang_of, site_url
from ..ratelimit import limit
from ..telephony.phone import normalize
from ..words import chez

log = logging.getLogger("venio.loyalty")
router = APIRouter(prefix="/api/loyalty", tags=["fidélité"])
public_router = APIRouter(prefix="/api/public/loyalty", tags=["public"])
member, admin = require_role("member"), require_role("admin")

DEFAULT_PROGRAM = {"enabled": False, "mode": "cagnotte", "percent": 5, "stamps_goal": 10,
                   "reward_label": "Une prestation offerte", "winback_enabled": True, "winback_days": 45,
                   "card_title": None, "card_finish": "mat", "card_color": None, "card_pattern": "fil", "terms": None}
STYLE = ("card_title", "card_finish", "card_color", "card_pattern", "terms")
NUMBER_RE = re.compile(r"^[0-9]{8}$")
RECENT_SECONDS, CANCEL_HOURS = 60, 24
TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


def card_url(token: str, lang: Lang = "fr") -> str:
    return site_url(f"/fidelite?c={token}", lang)


def euros(cents: int) -> str:
    return f"{cents / 100:.2f}".replace(".", ",").replace(",00", "") + " €"


async def get_program(conn, tenant_id) -> dict[str, Any]:
    row = await fetch_one(conn, "SELECT enabled, mode, percent, stamps_goal, reward_label, winback_enabled, winback_days,"
                                " card_title, card_finish, card_color, card_pattern, terms"
                                " FROM loyalty_program WHERE tenant_id = :t", t=tenant_id)
    return dict(row) if row else dict(DEFAULT_PROGRAM)


def _iso(v: Any) -> Any:
    return v.isoformat() if isinstance(v, datetime) else str(v) if isinstance(v, UUID) else v


async def _card(conn, card_id: UUID | str) -> dict[str, Any] | None:
    row = await fetch_one(
        conn, "SELECT lc.id, lc.token, lc.number, lc.balance_cents, lc.stamps, lc.visits, lc.last_visit_at, lc.sms_consent,"
              " lc.last_winback_at, lc.created_at, c.id AS contact_id, c.first_name, c.last_name, c.email, c.phone"
              " FROM loyalty_card lc JOIN contact c ON c.id = lc.contact_id WHERE lc.id = :i", i=card_id)
    if not row:
        return None
    card = {k: _iso(v) for k, v in row.items()}
    card["url"] = card_url(row["token"], lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = (SELECT tenant_id FROM loyalty_card WHERE id = :i)", i=card_id)))
    return card


async def _card_detail(conn, card_id) -> dict[str, Any]:
    card = await _card(conn, card_id)
    if not card:
        raise api_error(404, "not_found", "Carte introuvable.")
    entries = await fetch_all(
        conn, "SELECT e.id, e.kind, e.amount_cents, e.stamps, e.note, e.created_at, u.full_name AS author, e.cancels,"
              " EXISTS (SELECT 1 FROM loyalty_entry x WHERE x.cancels = e.id) AS cancelled,"
              " (e.cancels IS NULL AND e.created_at > now() - make_interval(hours => :h)"
              "  AND NOT EXISTS (SELECT 1 FROM loyalty_entry x WHERE x.cancels = e.id)) AS cancellable"
              " FROM loyalty_entry e LEFT JOIN app_user u ON u.id = e.created_by"
              " WHERE e.card_id = :i ORDER BY e.created_at DESC LIMIT 50", i=card_id, h=CANCEL_HOURS)
    card["entries"] = [{k: _iso(v) for k, v in e.items()} for e in entries]
    return card


# ---------------------------------------------------------------- Programme

class ProgramIn(BaseModel):
    enabled: bool
    mode: Literal["cagnotte", "tampons"]
    percent: int = Field(ge=1, le=50)
    stamps_goal: int = Field(ge=2, le=50)
    reward_label: str = Field(min_length=1, max_length=80)
    winback_enabled: bool = True
    winback_days: int = Field(ge=14, le=365)
    # Apparence : un écran qui ne connaît pas ces champs (ancienne application) les laisse inchangés.
    card_title: str | None = Field(default=None, max_length=40)
    card_finish: Literal["mat", "verre", "metal"] = "mat"
    card_color: str | None = Field(default=None, pattern=r"^(#[0-9A-Fa-f]{6})?$")
    card_pattern: Literal["fil", "lignes", "aucun"] = "fil"
    terms: str | None = Field(default=None, max_length=300)


@router.get("/program")
async def read_program(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        program = await get_program(conn, auth.tenant_id)
        stats = await fetch_one(conn, "SELECT count(*)::int AS cards, coalesce(sum(balance_cents), 0)::int AS balance,"
                                      " count(*) FILTER (WHERE sms_consent)::int AS sms FROM loyalty_card")
        tenant = await fetch_one(conn, "SELECT slug, name, branding, settings FROM tenant WHERE id = :t", t=auth.tenant_id)
    branding, slug = tenant["branding"] or {}, tenant["slug"]
    return {**program, "stats": stats, "wallet": wallet_status(), "join_url": join_url(slug, lang_of(tenant)), "slug": slug,
            "business": {"name": tenant["name"], "logo_url": branding.get("logo_url"), "color": branding.get("primary_color")}}


@router.put("/program")
async def save_program(body: ProgramIn, auth: Auth = Depends(admin)) -> dict:
    given = body.model_dump(exclude_unset=True)
    async with tx(tenant_id=auth.tenant_id) as conn:
        current = await get_program(conn, auth.tenant_id)
        style = {k: ((given[k] or "").strip() or DEFAULT_PROGRAM[k]) if k in given else current[k] for k in STYLE}
        values = {**body.model_dump(exclude=set(STYLE)), "reward_label": body.reward_label.strip(), **style}
        columns = list(values)
        await execute(
            conn, f"INSERT INTO loyalty_program (tenant_id, {', '.join(columns)}) VALUES (:t, {', '.join(':' + c for c in columns)})"
                  f" ON CONFLICT (tenant_id) DO UPDATE SET {', '.join(f'{c} = :{c}' for c in columns)}, updated_at = now()",
            t=auth.tenant_id, **values)
        return await get_program(conn, auth.tenant_id)


# ---------------------------------------------------------------- Cartes

class CardIn(BaseModel):
    contact_id: UUID | None = None
    first_name: str | None = Field(default=None, max_length=80)
    last_name: str | None = Field(default=None, max_length=80)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    sms_consent: bool = False


@router.get("/cards")
async def list_cards(q: str | None = Query(default=None, max_length=80), auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        rows = await fetch_all(
            conn, "SELECT lc.id, lc.number, lc.balance_cents, lc.stamps, lc.visits, lc.last_visit_at, lc.sms_consent,"
                  " c.first_name, c.last_name, c.phone, c.email FROM loyalty_card lc JOIN contact c ON c.id = lc.contact_id"
                  " WHERE (CAST(:q AS text) IS NULL OR c.first_name ILIKE :like OR c.last_name ILIKE :like OR c.phone ILIKE :like"
                  "  OR c.email ILIKE :like OR lc.number = :q) ORDER BY lc.last_visit_at DESC NULLS LAST, lc.created_at DESC LIMIT 300",
            q=q.strip() if q else None, like=f"%{q.strip()}%" if q else None)
    return {"cards": [{k: _iso(v) for k, v in r.items()} for r in rows]}


async def ensure_card(conn, tenant_id, *, contact_id=None, first_name=None, last_name=None, email=None, phone=None,
                      sms_consent=False) -> tuple[Any, bool]:
    """Carte du client (créée si besoin, avec la fiche client). Rend (id de la carte, créée ?)."""
    contact = None
    if contact_id:
        contact = await fetch_one(conn, "SELECT id FROM contact WHERE id = :i AND deleted_at IS NULL", i=contact_id)
        if not contact:
            raise api_error(404, "not_found", "Client introuvable.")
        if phone:
            await execute(conn, "UPDATE contact SET phone = :p WHERE id = :i AND phone IS NULL", p=phone, i=contact_id)
    else:
        if not (first_name or "").strip():
            raise api_error(422, "first_name_required", "Le prénom est requis.")
        if not email and not phone:
            raise api_error(422, "contact_required", "Indiquez un téléphone ou un email.")
        contact = await fetch_one(
            conn, "SELECT id FROM contact WHERE deleted_at IS NULL AND ((CAST(:e AS text) IS NOT NULL AND lower(email) = lower(:e))"
                  " OR (CAST(:p AS text) IS NOT NULL AND phone = :p)) ORDER BY created_at LIMIT 1", e=email, p=phone)
        if not contact:
            contact = await fetch_one(
                conn, "INSERT INTO contact (tenant_id, first_name, last_name, email, phone) VALUES (:t, :f, :l, :e, :p) RETURNING id",
                t=tenant_id, f=first_name.strip(), l=(last_name or "").strip() or None, e=email, p=phone)
    # Une seule carte par personne, même si elle a laissé plusieurs demandes.
    from . import clients
    same = "contact_id IN (SELECT id FROM contact WHERE id = :c OR client_id = (SELECT client_id FROM contact WHERE id = :c))" \
        if await clients.ready(conn) else "contact_id = :c"
    existing = await fetch_one(conn, f"SELECT id FROM loyalty_card WHERE {same} ORDER BY created_at LIMIT 1", c=contact["id"])
    if existing:
        if sms_consent:
            await execute(conn, "UPDATE loyalty_card SET sms_consent = true WHERE id = :i", i=existing["id"])
        return existing["id"], False
    number = "00000000"
    for _ in range(5):
        number = f"{secrets.randbelow(10**8):08d}"
        if not await fetch_one(conn, "SELECT 1 FROM loyalty_card WHERE number = :n", n=number):
            break
    row = await fetch_one(
        conn, "INSERT INTO loyalty_card (tenant_id, contact_id, token, number, sms_consent) VALUES (:t, :c, :k, :n, :s) RETURNING id",
        t=tenant_id, c=contact["id"], k=secrets.token_urlsafe(24), n=number, s=sms_consent)
    return row["id"], True


@router.post("/cards", status_code=201)
async def create_card(body: CardIn, auth: Auth = Depends(member)) -> dict:
    phone = normalize(body.phone) if body.phone else None
    if body.phone and not phone:
        raise api_error(422, "invalid_phone", "Numéro de téléphone invalide.")
    if body.sms_consent and not phone:
        raise api_error(422, "phone_required", "Un numéro de mobile est nécessaire pour les SMS de relance.")
    async with tx(tenant_id=auth.tenant_id) as conn:
        card_id, _ = await ensure_card(conn, auth.tenant_id, contact_id=body.contact_id, first_name=body.first_name,
                                       last_name=body.last_name, email=str(body.email) if body.email else None, phone=phone,
                                       sms_consent=body.sms_consent)
        return await _card_detail(conn, card_id)


@router.get("/cards/{card_id}")
async def card_detail(card_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        return await _card_detail(conn, card_id)


@router.get("/scan")
async def scan(c: str = Query(max_length=300), auth: Auth = Depends(member)) -> dict:
    """Le QR code de la carte contient son lien : on accepte le lien complet ou le seul jeton."""
    value = c.strip()
    m = re.search(r"[?&]c=([A-Za-z0-9_-]{16,64})", value)
    token = m.group(1) if m else value
    number = re.sub(r"[\s.-]", "", value)
    async with tx(tenant_id=auth.tenant_id) as conn:
        if NUMBER_RE.match(number):   # numéro imprimé sur la carte, saisi à la main
            row = await fetch_one(conn, "SELECT id FROM loyalty_card WHERE number = :n", n=number)
        elif TOKEN_RE.match(token):
            row = await fetch_one(conn, "SELECT id FROM loyalty_card WHERE token = :k", k=token)
        else:
            raise api_error(404, "not_found", "QR code non reconnu : ce n'est pas une carte de fidélité Veanio.")
        if not row:
            raise api_error(404, "not_found", "Cette carte n'appartient pas à votre établissement.")
        return await _card_detail(conn, row["id"])


REQUEST_ID = Field(default=None, min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


async def _replayed(conn, request_id: str | None, card_id: UUID, kind: str) -> dict | None:
    """Demande déjà traitée (à appeler carte verrouillée) : on rend le résultat sans rien recompter."""
    if not request_id:
        return None
    done = await fetch_one(conn, "SELECT card_id, kind, amount_cents, stamps FROM loyalty_entry WHERE request_id = :r", r=request_id)
    if done and (done["card_id"] != card_id or done["kind"] != kind):
        raise api_error(409, "request_reused", "Cette demande a déjà servi pour une autre opération.")
    return dict(done) if done else None


class EarnIn(BaseModel):
    request_id: str | None = REQUEST_ID
    confirm: bool = False
    amount_cents: int | None = Field(default=None, ge=1, le=10_000_000)
    note: str | None = Field(default=None, max_length=200)


@router.post("/cards/{card_id}/earn")
async def earn(card_id: UUID, body: EarnIn, bg: BackgroundTasks, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        program = await get_program(conn, auth.tenant_id)
        if not program["enabled"]:
            raise api_error(409, "disabled", "Activez d'abord le programme de fidélité.")
        card = await fetch_one(conn, "SELECT id FROM loyalty_card WHERE id = :i FOR UPDATE", i=card_id)
        if not card:
            raise api_error(404, "not_found", "Carte introuvable.")
        done = await _replayed(conn, body.request_id, card_id, "earn")
        if done:
            return {**await _card_detail(conn, card_id), "credited_cents": done["amount_cents"], "credited_stamps": done["stamps"]}
        if program["mode"] == "cagnotte" and not body.amount_cents:
            raise api_error(422, "amount_required", "Indiquez le montant de l'achat.")
        if not body.confirm and await fetch_one(
                conn, "SELECT 1 FROM loyalty_entry e WHERE e.card_id = :i AND e.kind = 'earn'"
                      " AND e.created_at > now() - make_interval(secs => :s)"
                      " AND NOT EXISTS (SELECT 1 FROM loyalty_entry x WHERE x.cancels = e.id) LIMIT 1", i=card_id, s=RECENT_SECONDS):
            raise api_error(409, "recent_credit", "Cette carte vient d'être créditée il y a moins d'une minute.")
        if program["mode"] == "cagnotte":
            if not body.amount_cents:
                raise api_error(422, "amount_required", "Indiquez le montant de l'achat.")
            credit, stamps = body.amount_cents * program["percent"] // 100, 0
        else:
            credit, stamps = 0, 1
        await execute(conn, "INSERT INTO loyalty_entry (tenant_id, card_id, kind, amount_cents, stamps, note, request_id, created_by)"
                            " VALUES (:t, :c, 'earn', :a, :s, :n, :r, :u)", r=body.request_id, u=auth.user_id, t=auth.tenant_id, c=card_id, a=credit, s=stamps,
                      n=(body.note or "").strip() or (f"Achat de {euros(body.amount_cents)}" if body.amount_cents else "Passage"))
        await execute(conn, "UPDATE loyalty_card SET balance_cents = balance_cents + :a, stamps = stamps + :s, visits = visits + 1,"
                            " last_visit_at = now() WHERE id = :i", a=credit, s=stamps, i=card_id)
        out = await _card_detail(conn, card_id)
    bg.add_task(sync_google, auth.tenant_id, card_id)
    return {**out, "credited_cents": credit, "credited_stamps": stamps}


class RedeemIn(BaseModel):
    request_id: str | None = REQUEST_ID
    amount_cents: int | None = Field(default=None, ge=1, le=10_000_000)


@router.post("/cards/{card_id}/redeem")
async def redeem(card_id: UUID, body: RedeemIn, bg: BackgroundTasks, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        program = await get_program(conn, auth.tenant_id)
        card = await fetch_one(conn, "SELECT balance_cents, stamps FROM loyalty_card WHERE id = :i FOR UPDATE", i=card_id)
        if not card:
            raise api_error(404, "not_found", "Carte introuvable.")
        if await _replayed(conn, body.request_id, card_id, "redeem"):
            return await _card_detail(conn, card_id)
        if program["mode"] == "cagnotte":
            amount = body.amount_cents or card["balance_cents"]
            if amount <= 0 or amount > card["balance_cents"]:
                raise api_error(409, "insufficient", f"Cagnotte disponible : {euros(card['balance_cents'])}.")
            stamps, note = 0, f"Cagnotte utilisée : {euros(amount)}"
        else:
            if card["stamps"] < program["stamps_goal"]:
                raise api_error(409, "insufficient", f"Il faut {program['stamps_goal']} tampons pour la récompense.")
            amount, stamps, note = 0, program["stamps_goal"], f"Récompense : {program['reward_label']}"
        await execute(conn, "INSERT INTO loyalty_entry (tenant_id, card_id, kind, amount_cents, stamps, note, request_id, created_by)"
                            " VALUES (:t, :c, 'redeem', :a, :s, :n, :r, :u)", r=body.request_id, u=auth.user_id, t=auth.tenant_id, c=card_id, a=-amount, s=-stamps, n=note)
        await execute(conn, "UPDATE loyalty_card SET balance_cents = balance_cents - :a, stamps = stamps - :s WHERE id = :i",
                      a=amount, s=stamps, i=card_id)
        out = await _card_detail(conn, card_id)
    bg.add_task(sync_google, auth.tenant_id, card_id)
    return out


@router.post("/cards/{card_id}/entries/{entry_id}/cancel")
async def cancel_entry(card_id: UUID, entry_id: UUID, bg: BackgroundTasks, auth: Auth = Depends(member)) -> dict:
    """Erreur de caisse : opération inverse, visible dans l'historique. L'opération d'origine reste intacte."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        card = await fetch_one(conn, "SELECT balance_cents, stamps FROM loyalty_card WHERE id = :i FOR UPDATE", i=card_id)
        entry = card and await fetch_one(
            conn, "SELECT kind, amount_cents, stamps, note, cancels, created_at > now() - make_interval(hours => :h) AS recent,"
                  " EXISTS (SELECT 1 FROM loyalty_entry x WHERE x.cancels = e.id) AS cancelled"
                  " FROM loyalty_entry e WHERE e.id = :e AND e.card_id = :i", e=entry_id, i=card_id, h=CANCEL_HOURS)
        if not entry:
            raise api_error(404, "not_found", "Opération introuvable.")
        if entry["cancels"] or entry["cancelled"]:
            raise api_error(409, "already_cancelled", "Cette opération est déjà annulée.")
        if not entry["recent"]:
            raise api_error(409, "too_old", f"Une opération ne peut plus être annulée après {CANCEL_HOURS} h.")
        if card["balance_cents"] < entry["amount_cents"] or card["stamps"] < entry["stamps"]:
            raise api_error(409, "already_used", "Impossible d'annuler : ce crédit a déjà été utilisé.")
        await execute(conn, "INSERT INTO loyalty_entry (tenant_id, card_id, kind, amount_cents, stamps, note, created_by, cancels)"
                            " VALUES (:t, :c, 'adjust', :a, :s, :n, :u, :e)", t=auth.tenant_id, c=card_id, a=-entry["amount_cents"],
                      s=-entry["stamps"], n=f"Annulation : {entry['note'] or 'opération'}"[:200], u=auth.user_id, e=entry_id)
        await execute(
            conn, "UPDATE loyalty_card SET balance_cents = balance_cents - :a, stamps = stamps - :s, visits = greatest(visits - :v, 0),"
                  " last_visit_at = (SELECT max(e.created_at) FROM loyalty_entry e WHERE e.card_id = :i AND e.kind = 'earn'"
                  "  AND NOT EXISTS (SELECT 1 FROM loyalty_entry x WHERE x.cancels = e.id)) WHERE id = :i",
            a=entry["amount_cents"], s=entry["stamps"], v=1 if entry["kind"] == "earn" else 0, i=card_id)
        out = await _card_detail(conn, card_id)
    bg.add_task(sync_google, auth.tenant_id, card_id)
    return out


class CardPatch(BaseModel):
    sms_consent: bool


@router.patch("/cards/{card_id}")
async def patch_card(card_id: UUID, body: CardPatch, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        if body.sms_consent:
            has_phone = await fetch_one(conn, "SELECT c.phone FROM loyalty_card lc JOIN contact c ON c.id = lc.contact_id WHERE lc.id = :i", i=card_id)
            if not has_phone or not has_phone["phone"]:
                raise api_error(422, "phone_required", "Ce client n'a pas de numéro de mobile.")
        await execute(conn, "UPDATE loyalty_card SET sms_consent = :s WHERE id = :i", s=body.sms_consent, i=card_id)
        return await _card_detail(conn, card_id)


@router.delete("/cards/{card_id}")
async def delete_card(card_id: UUID, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await execute(conn, "DELETE FROM loyalty_card WHERE id = :i", i=card_id)
    return {"ok": True}


# ---------------------------------------------------------------- Page publique de la carte

async def _public(token: str) -> tuple[dict, dict, dict]:
    if not TOKEN_RE.match(token):
        raise api_error(404, "not_found", "Carte introuvable.")
    async with tx() as conn:
        ref = await fetch_one(conn, "SELECT card_id, tenant_id FROM loyalty_card_by_token(:k)", k=token)
    if not ref:
        raise api_error(404, "not_found", "Carte introuvable.")
    async with tx(tenant_id=ref["tenant_id"]) as conn:
        tenant = await fetch_one(conn, "SELECT id, name, slug, branding, public_profile, settings FROM tenant WHERE id = :t", t=ref["tenant_id"])
        program = await get_program(conn, ref["tenant_id"])
        card = await _card(conn, ref["card_id"])
    return tenant, program, card


PUBLIC_PROGRAM = ("enabled", "mode", "percent", "stamps_goal", "reward_label", *STYLE)


async def _public_entries(tenant_id, card_id) -> list[dict]:
    """Historique vu par le client : ni la note saisie par le professionnel, ni le nom de l'employé."""
    async with tx(tenant_id=tenant_id) as conn:
        rows = await fetch_all(
            conn, "SELECT e.id, e.kind, e.amount_cents, e.stamps, e.created_at,"
                  " EXISTS (SELECT 1 FROM loyalty_entry x WHERE x.cancels = e.id) AS cancelled"
                  " FROM loyalty_entry e WHERE e.card_id = :i ORDER BY e.created_at DESC LIMIT 20", i=card_id)
    return [{k: _iso(v) for k, v in r.items()} for r in rows]


def public_view(tenant: dict, program: dict, card: dict) -> dict:
    branding = tenant["branding"] or {}
    return {
        "business": {"name": tenant["name"], "slug": tenant["slug"], "logo_url": branding.get("logo_url"),
                     "color": branding.get("primary_color"),
                     "booking_url": f"{get_settings().public_base_url.rstrip('/')}/r/{tenant['slug']}"},
        "program": {k: program[k] for k in PUBLIC_PROGRAM},
        "card": {"number": card["number"], "first_name": card["first_name"], "balance_cents": card["balance_cents"],
                 "stamps": card["stamps"], "visits": card["visits"], "last_visit_at": card["last_visit_at"], "sms_consent": card["sms_consent"], "url": card["url"]},
        "wallet": wallet_status(),
    }


class JoinIn(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str | None = Field(default=None, max_length=80)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    sms_consent: bool = False
    accept_privacy: bool
    website: str | None = Field(default=None, max_length=200)   # champ piège anti-robots, invisible


async def _join_tenant(slug: str) -> dict:
    from .public import _tenant_or_404
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        program = await get_program(conn, tenant["id"])
        full = await fetch_one(conn, "SELECT id, name, slug, branding, settings FROM tenant WHERE id = :t", t=tenant["id"])
    if not program["enabled"]:
        raise api_error(404, "not_found", "Ce professionnel ne propose pas de carte de fidélité.")
    return {**full, "program": program}


def join_url(slug: str, lang: Lang = "fr") -> str:
    return site_url(f"/fidelite/inscription?slug={slug}", lang)


@public_router.get("/join/{slug}", dependencies=[Depends(limit("loyalty_card", 120, 3600))])
async def join_info(slug: str) -> dict:
    t = await _join_tenant(slug)
    branding = t["branding"] or {}
    p = t["program"]
    return {"business": {"name": t["name"], "slug": t["slug"], "logo_url": branding.get("logo_url"), "color": branding.get("primary_color")},
            "program": {k: p[k] for k in ("mode", "percent", "stamps_goal", "reward_label", "winback_enabled", *STYLE)}}


@public_router.post("/join/{slug}", status_code=201, dependencies=[Depends(limit("loyalty_join", 10, 3600))])
async def join(slug: str, body: JoinIn) -> dict:
    """Le client crée lui-même sa carte (QR code en boutique, lien du professionnel)."""
    from . import account_mail
    if body.website:
        return {"ok": True}
    if not body.accept_privacy:
        raise api_error(422, "consent_required", "Merci d'accepter la politique de confidentialité.")
    phone = normalize(body.phone) if body.phone else None
    if body.phone and not phone:
        raise api_error(422, "invalid_phone", "Numéro de mobile invalide.")
    if body.sms_consent and not phone:
        raise api_error(422, "phone_required", "Indiquez votre mobile pour recevoir les SMS.")
    t = await _join_tenant(slug)
    async with tx(tenant_id=t["id"]) as conn:
        card_id, created = await ensure_card(conn, t["id"], first_name=body.first_name, last_name=body.last_name,
                                             email=str(body.email) if body.email else None, phone=phone, sms_consent=body.sms_consent)
        card = await _card(conn, card_id)
    lang = lang_of(t)
    if created:
        if card["email"] and lang == "pt":
            await account_mail.send(card["email"], f"O seu cartão de fidelidade {t['name']}",
                                    f"Olá {card['first_name']},\n\nO seu cartão de fidelidade {t['name']} está pronto: {card['url']}\n\n"
                                    "Mostre o código QR em cada visita. Pode adicioná-lo ao telemóvel a partir deste link.")
        elif card["email"]:
            await account_mail.send(card["email"], f"Votre carte de fidélité {t['name']}",
                                    f"Bonjour {card['first_name']},\n\nVotre carte de fidélité {t['name']} est prête : {card['url']}\n\n"
                                    "Présentez son QR code à chaque passage. Vous pouvez l'ajouter à votre téléphone depuis ce lien.")
        return {"ok": True, "created": True, "token": card["token"]}
    # Carte déjà existante : on ne l'affiche pas ici (n'importe qui pourrait taper ce numéro), on renvoie le lien.
    sent = None
    if card["email"] and lang == "pt":
        await account_mail.send(card["email"], f"O seu cartão de fidelidade {t['name']}",
                                f"Olá {card['first_name']},\n\nEste é o link do seu cartão de fidelidade {t['name']}: {card['url']}")
        sent = "email"
    elif card["email"]:
        await account_mail.send(card["email"], f"Votre carte de fidélité {t['name']}",
                                f"Bonjour {card['first_name']},\n\nVoici le lien de votre carte de fidélité {t['name']} : {card['url']}")
        sent = "email"
    elif card["phone"] and country_of(t) == "FR":   # ailleurs, Veanio n'envoie pas de SMS payant : le professionnel redonne le lien
        from ..telephony.service import consume_credits
        from .notifications import sms_segments
        body_sms = f"{t['name']} : votre carte de fidélité {card['url']}"
        async with tx(tenant_id=t["id"]) as conn:
            seg = sms_segments(body_sms)["segments"]
            extra = await consume_credits(conn, t["id"], seg)
            if extra is not None:
                notif = await fetch_one(
                    conn, "INSERT INTO notification (tenant_id, contact_id, channel, template_key, to_address, scheduled_for, body, segments,"
                          " extra_segments) VALUES (:t, :c, 'sms', 'loyalty_link', :to, now(), :b, :s, :x) RETURNING id",
                    t=t["id"], c=card["contact_id"], to=card["phone"], b=body_sms, s=seg, x=extra)
                await execute(conn, "INSERT INTO job (tenant_id, kind, ref_id, run_at) VALUES (:t, 'send_notification', :r, now())",
                              t=t["id"], r=notif["id"])
                sent = "sms"
    return {"ok": True, "created": False, "sent": sent}


@public_router.get("/join/{slug}/qr.svg", dependencies=[Depends(limit("loyalty_card", 120, 3600))])
async def join_qr(slug: str, download: bool = False) -> Response:
    """QR code d'inscription à afficher en boutique : le client crée sa carte en le scannant."""
    import io
    import segno
    t = await _join_tenant(slug)
    buf = io.BytesIO()
    segno.make(join_url(slug, lang_of(t)), error="m").save(buf, kind="svg", scale=8, border=2, dark="#14213D", xmldecl=False)
    headers = {"Cache-Control": "public, max-age=3600"}
    if download:
        headers["Content-Disposition"] = f'attachment; filename="qr-fidelite-{slug}.svg"'
    return Response(buf.getvalue(), media_type="image/svg+xml", headers=headers)


@public_router.get("/{token}", dependencies=[Depends(limit("loyalty_card", 120, 3600))])
async def public_card(token: str) -> dict:
    tenant, program, card = await _public(token)
    return {**public_view(tenant, program, card), "entries": await _public_entries(tenant["id"], card["id"])}


@public_router.get("/{token}/state", dependencies=[Depends(limit("loyalty_state", 3000, 3600))])
async def public_state(token: str) -> dict:
    """Interrogé pendant que le client présente son QR code : son écran ne s'anime qu'après la validation réelle.
    Plafond large : plusieurs clients partagent souvent le wifi de la boutique."""
    tenant, _, card = await _public(token)
    entries = await _public_entries(tenant["id"], card["id"])
    return {"balance_cents": card["balance_cents"], "stamps": card["stamps"], "visits": card["visits"],
            "last_visit_at": card["last_visit_at"], "entries": entries}


@public_router.post("/{token}/sms-optout", dependencies=[Depends(limit("loyalty_optout", 20, 3600))])
async def sms_optout(token: str) -> dict:
    tenant, _, card = await _public(token)
    async with tx(tenant_id=tenant["id"]) as conn:
        await execute(conn, "UPDATE loyalty_card SET sms_consent = false WHERE token = :k", k=token)
    return {"ok": True}


@public_router.get("/{token}/google", dependencies=[Depends(limit("loyalty_wallet", 30, 3600))])
async def google_wallet(token: str) -> Response:
    from . import wallet
    if not wallet.google_configured():
        raise api_error(404, "not_configured", "Google Wallet n'est pas encore disponible.")
    tenant, program, card = await _public(token)
    return RedirectResponse(wallet.google_save_url(tenant, program, card), status_code=302)


@public_router.get("/{token}/apple.pkpass", dependencies=[Depends(limit("loyalty_wallet", 30, 3600))])
async def apple_wallet(token: str) -> Response:
    from . import wallet
    if not wallet.apple_configured():
        raise api_error(404, "not_configured", "Apple Wallet n'est pas encore disponible.")
    tenant, program, card = await _public(token)
    data = wallet.apple_pkpass(tenant, program, card)
    return Response(data, media_type="application/vnd.apple.pkpass",
                    headers={"Content-Disposition": f'attachment; filename="carte-{card["number"]}.pkpass"'})


def wallet_status() -> dict:
    from . import wallet
    return {"google": wallet.google_configured(), "apple": wallet.apple_configured()}


async def sync_google(tenant_id, card_id) -> None:
    """Met à jour le solde affiché dans Google Wallet (sans effet si non configuré ou carte jamais ajoutée)."""
    from . import wallet
    if not wallet.google_configured():
        return
    try:
        async with tx(tenant_id=tenant_id) as conn:
            tenant = await fetch_one(conn, "SELECT id, name, slug, branding, public_profile, settings FROM tenant WHERE id = :t", t=tenant_id)
            program = await get_program(conn, tenant_id)
            card = await _card(conn, card_id)
        if card:
            await wallet.google_update(tenant, program, card)
    except Exception:  # noqa: BLE001 — le solde Wallet se rattrape à la prochaine mise à jour
        log.exception("synchronisation Google Wallet")


# ---------------------------------------------------------------- Relance par SMS

def winback_message(first_name: str, business: str, program: dict, card: dict, url: str) -> str:
    if program["mode"] == "cagnotte":
        hook = f"votre cagnotte de {euros(card['balance_cents'])} vous attend {chez(business)} !"
    else:
        left = max(program["stamps_goal"] - card["stamps"], 0)
        hook = (f"votre récompense vous attend {chez(business)} : {program['reward_label']} !" if left == 0
                else f"plus que {left} passage{'s' if left > 1 else ''} {chez(business)} avant : {program['reward_label']} !")
    return f"{first_name}, {hook} Votre carte et réservation : {url}"


async def run_winback(now: datetime | None = None) -> int:
    """Envoie les SMS de relance dus (appelé environ toutes les heures par le worker)."""
    from ..billing.service import public_blocked
    from ..telephony.service import consume_credits
    from .notifications import sms_segments, sms_stopped
    now = now or datetime.now(timezone.utc)
    sent = 0
    async with tx() as conn:
        tenants = [r["tenant_id"] for r in await fetch_all(conn, "SELECT tenant_id FROM loyalty_winback_tenants()")]
    for tenant_id in tenants:
        try:
            async with tx(tenant_id=tenant_id) as conn:
                tenant = await fetch_one(conn, "SELECT id, name, timezone, settings FROM tenant WHERE id = :t", t=tenant_id)
                if country_of(tenant) != "FR":   # aucun SMS payé par Veanio hors de France
                    continue
                local = now.astimezone(ZoneInfo(tenant["timezone"]))
                if local.weekday() == 6 or not 10 <= local.hour < 19:   # en journée, jamais le dimanche
                    continue
                if await public_blocked(conn):
                    continue
                program = await get_program(conn, tenant_id)
                due = await fetch_all(
                    conn, "SELECT lc.id, lc.token, lc.balance_cents, lc.stamps, c.id AS contact_id, c.first_name, c.phone"
                          " FROM loyalty_card lc JOIN contact c ON c.id = lc.contact_id"
                          " WHERE lc.sms_consent AND c.phone IS NOT NULL AND c.deleted_at IS NULL"
                          " AND (lc.balance_cents > 0 OR lc.stamps > 0)"
                          " AND lc.last_visit_at < CAST(:now AS timestamptz) - make_interval(days => :d)"
                          " AND (lc.last_winback_at IS NULL OR lc.last_winback_at < lc.last_visit_at)"
                          " AND NOT EXISTS (SELECT 1 FROM booking b JOIN case_file cf ON cf.id = b.case_file_id"
                          "   WHERE cf.contact_id = c.id AND b.status = 'confirmed' AND b.starts_at > CAST(:now AS timestamptz))"
                          " ORDER BY lc.last_visit_at LIMIT 50", now=now, d=program["winback_days"])
                for card in due:
                    number = normalize(card["phone"])
                    if not number or await sms_stopped(conn, number):
                        continue
                    body = winback_message(card["first_name"], tenant["name"], program, card, card_url(card["token"], lang_of(tenant)))
                    seg = sms_segments(body)["segments"]
                    extra = await consume_credits(conn, tenant_id, seg)
                    if extra is None:
                        break   # crédits SMS épuisés : on reprendra quand il y en aura
                    notif = await fetch_one(
                        conn, "INSERT INTO notification (tenant_id, contact_id, channel, template_key, to_address, scheduled_for,"
                              " body, segments, extra_segments) VALUES (:t, :c, 'sms', 'loyalty_winback', :to, now(), :b, :s, :x)"
                              " RETURNING id", t=tenant_id, c=card["contact_id"], to=number, b=body, s=seg, x=extra)
                    await execute(conn, "INSERT INTO job (tenant_id, kind, ref_id, run_at) VALUES (:t, 'send_notification', :r, now())",
                                  t=tenant_id, r=notif["id"])
                    await execute(conn, "UPDATE loyalty_card SET last_winback_at = now() WHERE id = :i", i=card["id"])
                    sent += 1
        except Exception:  # noqa: BLE001
            log.exception("relance fidélité %s", tenant_id)
    return sent


@public_router.get("/{token}/qr.svg", dependencies=[Depends(limit("loyalty_card", 120, 3600))])
async def card_qr(token: str) -> Response:
    """QR code de la carte, scanné par le professionnel en caisse (il contient le lien de la carte)."""
    import io
    import segno
    _, _, card = await _public(token)
    buf = io.BytesIO()
    segno.make(card["url"], error="m").save(buf, kind="svg", scale=8, border=2, dark="#14213D", xmldecl=False)
    return Response(buf.getvalue(), media_type="image/svg+xml", headers={"Cache-Control": "private, max-age=3600"})
