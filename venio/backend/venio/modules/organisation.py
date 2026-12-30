"""Veanio Management : droits de chacun, activité par personne, plusieurs établissements.

Chaque établissement reste un espace séparé (données cloisonnées par la base). La vue d'ensemble additionne seulement les
espaces dont la personne est propriétaire ou responsable, en les lisant un par un dans leur propre contexte.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from pydantic import BaseModel, EmailStr, Field

from ..billing.service import access_state, load_subscription
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..flows.templates import TEMPLATES
from ..langues import country_of, lang_of
from ..ratelimit import limit
from ..scheduling.holidays import is_holiday
from ..traduire import texte
from . import account_mail, clients, hours, lots, promotions
from .provisioning import create_tenant

router = APIRouter(prefix="/api/organisation", tags=["établissements"])
team_router = APIRouter(prefix="/api/team", tags=["équipe"])
admin, owner = require_role("admin"), require_role("owner")
ROLES = {
    "admin": ("Responsable", "Tout, sauf l'abonnement et la suppression de l'espace"),
    "member": ("Accueil", "Agenda, clients, messages, sans les réglages ni le chiffre d'affaires"),
    "employee": ("Salarié", "Ses rendez-vous, ses congés et ses heures"),
}


# ----------------------------------------------------------------------------- droits

@team_router.get("/access")
async def access(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = await fetch_all(conn, "SELECT u.id, u.full_name, u.email, u.password_hash IS NOT NULL AS activated, u.last_login_at, m.role, r.name AS person FROM membership m"
                                     " JOIN app_user u ON u.id = m.user_id LEFT JOIN resource r ON r.user_id = u.id AND r.tenant_id = m.tenant_id"
                                     " WHERE m.tenant_id = :t ORDER BY (m.role = 'owner') DESC, u.full_name", t=auth.tenant_id)
    return {"people": [{**clients._row(r), "me": r["id"] == auth.user_id} for r in rows], "roles": [{"key": k, "label": a, "help": b} for k, (a, b) in ROLES.items()], "can_manage": auth.role == "owner"}


class RoleIn(BaseModel):
    role: Literal["admin", "member", "employee"]


@team_router.put("/access/{user_id}")
async def set_role(user_id: UUID, body: RoleIn, auth: Auth = Depends(owner)) -> dict:
    """Réservé au propriétaire : personne ne peut s'accorder des droits, ni toucher à ceux du propriétaire."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        m = await fetch_one(conn, "SELECT role FROM membership WHERE tenant_id = :t AND user_id = :u FOR UPDATE", t=auth.tenant_id, u=user_id)
        if not m:
            raise api_error(404, "not_found", "Cette personne n'a pas d'accès.")
        if m["role"] == "owner":
            raise api_error(409, "owner_access", "Les droits du propriétaire ne se modifient pas ici.")
        if body.role == "employee" and not await fetch_one(conn, "SELECT 1 FROM resource WHERE user_id = :u", u=user_id):
            raise api_error(409, "no_schedule", "Un salarié doit être relié à une fiche employé : ajoutez-la d'abord dans Équipe.")
        await execute(conn, "UPDATE membership SET role = :r WHERE tenant_id = :t AND user_id = :u", r=body.role, t=auth.tenant_id, u=user_id)
        await clients._audit(conn, auth, "team.role", user_id, {"avant": m["role"], "après": body.role})
    return {"ok": True}


class InviteIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    role: Literal["admin", "member"]


@team_router.post("/access", status_code=201, dependencies=[Depends(limit("team_invite", 20, 3600))])
async def invite(body: InviteIn, background: BackgroundTasks, auth: Auth = Depends(owner)) -> dict:
    """Accès sans agenda (secrétariat, associé). Pour quelqu'un qui reçoit des rendez-vous, passer par sa fiche employé."""
    from .identity import _new_account_token
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        user = await fetch_one(conn, "SELECT id, password_hash FROM app_user WHERE email = :e", e=body.email)
        if not user:
            user = await fetch_one(conn, "INSERT INTO app_user (email, full_name) VALUES (:e, :n) RETURNING id, password_hash", e=body.email, n=" ".join(body.full_name.split()))
        if await fetch_one(conn, "SELECT 1 FROM membership WHERE tenant_id = :t AND user_id = :u", t=auth.tenant_id, u=user["id"]):
            raise api_error(409, "already_member", "Cette personne a déjà un accès. Changez ses droits dans la liste.")
        await execute(conn, "INSERT INTO membership (tenant_id, user_id, role) VALUES (:t, :u, :r)", t=auth.tenant_id, u=user["id"], r=body.role)
        token = None if user["password_hash"] else await _new_account_token(conn, user["id"], "password_reset", timedelta(days=7))
        tenant = await fetch_one(conn, "SELECT name, settings FROM tenant WHERE id = :t", t=auth.tenant_id)
        name = tenant["name"]
        await clients._audit(conn, auth, "team.role", user["id"], {"après": body.role})
    base = get_settings().public_base_url.rstrip("/")
    if lang_of(tenant) == "pt":
        how = f"Crie a sua palavra-passe (link válido durante 7 dias): {base}/pt/nova-palavra-passe?jeton={token}" if token else f"Inicie sessão com a sua conta Veanio habitual: {base}/pt/entrar"
        background.add_task(account_mail.send, body.email, f"O seu acesso a {name} no Veanio",
                            f"Olá {body.full_name.split()[0]},\n\n{auth.full_name} deu-lhe acesso ({texte(ROLES[body.role][0])}) a {name}.\n\n{how}{account_mail.SIGNATURE_PT}")
        return {"ok": True}
    how = f"Créez votre mot de passe (lien valable 7 jours) : {base}/mot-de-passe/nouveau?jeton={token}" if token else f"Connectez-vous avec votre compte Veanio habituel : {base}/connexion"
    background.add_task(account_mail.send, body.email, f"Votre accès à {name} sur Veanio",
                        f"Bonjour {body.full_name.split()[0]},\n\n{auth.full_name} vous a donné un accès « {ROLES[body.role][0]} » à {name}.\n\n{how}{account_mail.SIGNATURE}")
    return {"ok": True}


@team_router.delete("/access/{user_id}")
async def remove(user_id: UUID, auth: Auth = Depends(owner)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        m = await fetch_one(conn, "SELECT role FROM membership WHERE tenant_id = :t AND user_id = :u", t=auth.tenant_id, u=user_id)
        if not m or m["role"] == "owner":
            raise api_error(409, "owner_access", "Cet accès ne peut pas être retiré ici.")
        await execute(conn, "DELETE FROM membership WHERE tenant_id = :t AND user_id = :u", t=auth.tenant_id, u=user_id)
        await execute(conn, "DELETE FROM user_session WHERE tenant_id = :t AND user_id = :u", t=auth.tenant_id, u=user_id)
        await execute(conn, "UPDATE resource SET user_id = NULL WHERE user_id = :u", u=user_id)
        await clients._audit(conn, auth, "team.role", user_id, {"avant": m["role"], "après": "retiré"})
    return {"ok": True}


# ----------------------------------------------------------------------------- activité par personne

def open_minutes(rules: list[dict], off: list[tuple[datetime, datetime]], start: date, end: date, tz: str, country: str | None,
                 special: dict[date, list[tuple[time, time]]] | None = None) -> int:
    """Minutes ouvertes selon les horaires, moins les absences et fermetures (chevauchements comptés une fois)."""
    zone, total = ZoneInfo(tz), 0
    for i in range((end - start).days):
        day = start + timedelta(days=i)
        windows = (special or {}).get(day) or ([] if is_holiday(country, day) else [(r["start_time"], r["end_time"]) for r in rules if r["weekday"] == day.isoweekday()])
        for opens, closes in windows:
            a, b = datetime.combine(day, opens, zone), datetime.combine(day, closes, zone)
            free, cursor = 0.0, a
            for x, y in sorted(off):
                if y <= cursor or x >= b:
                    continue
                free += max(0.0, (x - cursor).total_seconds())
                cursor = max(cursor, y)
            free += max(0.0, (b - cursor).total_seconds())
            total += int(free // 60)
    return total


@team_router.get("/activity")
async def team_activity(jours: int = Query(default=30, ge=7, le=180), auth: Auth = Depends(admin)) -> dict:
    """Constats par personne, dans l'ordre de l'équipe : aucun classement."""
    from .agenda import _price_sql
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await fetch_one(conn, "SELECT timezone, holidays_country FROM tenant WHERE id = :t", t=auth.tenant_id)
        zone = ZoneInfo(t["timezone"])
        end = datetime.now(zone).date() + timedelta(days=1)
        start = end - timedelta(days=jours)
        a, b = (datetime.combine(d, datetime.min.time(), zone) for d in (start, end))
        people = await fetch_all(conn, "SELECT id, name, job_title, color FROM resource WHERE is_active ORDER BY created_at")
        rows = await fetch_all(conn, f"SELECT b.resource_id, b.status, b.starts_at, b.ends_at, {await _price_sql(conn)} FROM booking b JOIN service s ON s.id = b.service_id"
                                     " WHERE b.starts_at >= :a AND b.starts_at < :b AND b.status NOT IN ('held', 'expired')", a=a, b=b)
        rules = await fetch_all(conn, "SELECT resource_id, weekday, start_time, end_time FROM availability_rule")
        extra = await hours.special(conn, [p["id"] for p in people], start, end)
        link = " AND calendar_link_id IS NULL" if await lots.ready(conn) else ""
        off = await fetch_all(conn, f"SELECT resource_id, lower(time_range) AS s, upper(time_range) AS e FROM time_off WHERE time_range && tstzrange(:a, :b){link} AND to_jsonb(time_off)->>'booking_id' IS NULL", a=a, b=b)
    out = []
    now = datetime.now(timezone.utc)
    for p in people:
        mine = [promotions.fold(dict(r)) for r in rows if r["resource_id"] == p["id"]]
        kept = [r for r in mine if r["status"] in ("confirmed", "completed")]
        done = [r for r in kept if r["starts_at"] < now]
        opened = open_minutes([r for r in rules if r["resource_id"] == p["id"]], [(o["s"], o["e"]) for o in off if o["resource_id"] in (p["id"], None)], start, end, t["timezone"], t["holidays_country"], extra.get(p["id"]))
        booked = sum(int((r["ends_at"] - r["starts_at"]).total_seconds() // 60) for r in kept)
        out.append({"id": str(p["id"]), "name": p["name"], "job_title": p["job_title"], "color": p["color"], "bookings": len(kept), "cancelled": sum(r["status"] == "cancelled" for r in mine),
                    "no_shows": sum(r["status"] == "no_show" for r in mine), "booked_min": booked, "open_min": opened, "fill": round(min(1.0, booked / opened), 3) if opened else None,
                    "value_cents": sum(r["price_cents"] or 0 for r in done)})
    return {"days": jours, "people": out}


# ----------------------------------------------------------------------------- établissements

@router.get("")
async def overview(auth: Auth = Depends(admin)) -> dict:
    """Vue d'ensemble de mes établissements : aujourd'hui, les 7 prochains jours, ce qui attend une réponse."""
    from .agenda import _price_sql
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        mine = await fetch_all(conn, "SELECT t.id, t.name, t.slug, t.city, m.role FROM membership m JOIN tenant t ON t.id = m.tenant_id"
                                     " WHERE m.user_id = :u AND m.role IN ('owner', 'admin') AND t.status = 'active' ORDER BY t.name LIMIT 50", u=auth.user_id)
    out = []
    for m in mine:
        async with tx(tenant_id=m["id"], user_id=auth.user_id) as conn:   # contexte propre à chaque établissement
            tz = ZoneInfo((await fetch_one(conn, "SELECT timezone FROM tenant WHERE id = :t", t=m["id"]))["timezone"])
            day = datetime.combine(datetime.now(tz).date(), datetime.min.time(), tz)
            rows = [promotions.fold(dict(r)) for r in await fetch_all(
                conn, f"SELECT b.starts_at, b.status, {await _price_sql(conn)} FROM booking b JOIN service s ON s.id = b.service_id"
                      " WHERE b.status IN ('confirmed', 'completed') AND b.starts_at >= :a AND b.starts_at < :b", a=day - timedelta(days=30), b=day + timedelta(days=7))]
            wait = await fetch_one(conn, "SELECT (SELECT count(*) FROM contact_request WHERE status = 'new')::int AS messages,"
                                         " (SELECT count(DISTINCT from_number) FROM missed_call_recovery WHERE handled_at IS NULL AND booked_at IS NULL AND from_number IS NOT NULL"
                                         "   AND decision <> 'pending' AND created_at > now() - interval '30 days')::int AS calls")
            blocked = access_state(await load_subscription(conn))["public_blocked"]
        out.append({"id": str(m["id"]), "name": m["name"], "slug": m["slug"], "city": m["city"], "role": m["role"], "current": m["id"] == auth.tenant_id, "blocked": blocked, **wait,
                    "today": sum(day <= r["starts_at"] < day + timedelta(days=1) for r in rows), "week": sum(r["starts_at"] >= day for r in rows),
                    "value_30d_cents": sum(r["price_cents"] or 0 for r in rows if r["starts_at"] < datetime.now(timezone.utc))})
    keys = ("today", "week", "messages", "calls", "value_30d_cents")
    return {"places": out, "total": {k: sum(p[k] for p in out) for k in keys}, "can_add": auth.role == "owner", "verticals": [{"code": t["code"], "label": t["label"]} for t in TEMPLATES.values()]}


class PlaceIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    vertical: str = Field(max_length=40)


@router.post("", status_code=201, dependencies=[Depends(limit("new_place", 5, 86400))])
async def add_place(body: PlaceIn, auth: Auth = Depends(owner)) -> dict:
    """Nouvel établissement, avec sa page, son agenda et son propre abonnement. Pas de second essai gratuit : la date de fin
    d'essai est celle de l'établissement actuel, déjà passée si l'essai est terminé."""
    if body.vertical not in TEMPLATES:
        raise api_error(422, "invalid_vertical", "Choisissez un métier dans la liste.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        count = await fetch_one(conn, "SELECT count(*) AS n FROM membership WHERE user_id = :u AND role = 'owner'", u=auth.user_id)
        if count["n"] >= 10:
            raise api_error(409, "limit_reached", "Contactez Veanio pour ouvrir plus de 10 établissements.")
        trial = await fetch_one(conn, "SELECT trial_ends_at FROM subscription WHERE tenant_id = :t", t=auth.tenant_id)
        here = await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=auth.tenant_id)
    async with tx(user_id=auth.user_id) as conn:
        tid, slug = await create_tenant(conn, name=" ".join(body.name.split()), vertical=body.vertical, owner_id=auth.user_id, owner_name=auth.full_name, owner_email=auth.email,
                                        language=lang_of(here), country=country_of(here))   # même langue et même pays que l'établissement actuel
        await execute(conn, "UPDATE subscription SET trial_ends_at = coalesce(:e, now()) WHERE tenant_id = :t", e=trial["trial_ends_at"] if trial else None, t=tid)
    return {"id": str(tid), "slug": slug}
