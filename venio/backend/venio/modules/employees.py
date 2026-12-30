"""Employés : fiches, congés et absences, heures supplémentaires, planning et récapitulatif du mois.

- Le responsable (rôle admin ou propriétaire) gère tout.
- Un salarié ne voit que sa propre situation (`/api/hr/me`) : il demande un congé ou déclare des heures, le responsable valide.
- Une absence validée bloque l'agenda (table time_off) : plus aucun client ne peut réserver avec cette personne.
- Les jours se comptent d'après les horaires de la personne : seuls ses jours travaillés, hors jours fériés, sont décomptés.

Le type d'absence n'apparaît jamais dans l'agenda partagé, et aucun motif médical n'est demandé.
"""
from __future__ import annotations

import csv
import io
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response
from pydantic import BaseModel, Field, model_validator

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, current_auth, require_role
from ..errors import api_error
from ..traduire import pour
from ..langues import Lang, country_of, lang_of
from ..ratelimit import limit
from ..scheduling.holidays import is_holiday
from . import account_mail, lots, staffing
from .privacy import audit
from .team import _member_view

router = APIRouter(prefix="/api/hr", tags=["employés"])
admin = require_role("admin")

TYPES = {"cp": "Congés payés", "rtt": "RTT", "recup": "Récupération", "unpaid": "Congé sans solde", "sick": "Arrêt maladie",
         "family": "Événement familial", "training": "Formation", "other": "Autre absence"}
KINDS = {"overtime": "Heures supplémentaires", "recovered": "Heures récupérées", "paid": "Heures payées"}
CONTRACTS = {"cdi": "CDI", "cdd": "CDD", "apprentissage": "Apprentissage", "stage": "Stage", "interim": "Intérim",
             "independant": "Indépendant", "gerant": "Gérant", "autre": "Autre"}
NOON = 13 * 60
Span = tuple[int, int]
AbsenceType = Literal["cp", "rtt", "recup", "unpaid", "sick", "family", "training", "other"]


# ----------------------------------------------------------------------------- calculs (sans base de données)

def day_spans(rules: list[Span | tuple], day: date, country: str | None) -> list[Span]:
    """Plages travaillées ce jour-là, en minutes depuis minuit. `rules` : (jour ISO, début, fin)."""
    if is_holiday(country, day):
        return []
    return [(a, b) for w, a, b in rules if w == day.isoweekday()]


def absent_on(a: dict, day: date) -> Span | None:
    """Partie de la journée couverte par une absence."""
    if not a["start_date"] <= day <= a["end_date"]:
        return None
    start = NOON if day == a["start_date"] and a["start_noon"] else 0
    end = NOON if day == a["end_date"] and a["end_noon"] else 1440
    return (start, end)


def overlap(spans: list[Span], cut: Span) -> int:
    return sum(max(0, min(b, cut[1]) - max(a, cut[0])) for a, b in spans)


def measure(a: dict, rules: list, country: str | None, first: date | None = None, last: date | None = None) -> tuple[Decimal, int]:
    """Jours et minutes de travail couverts par une absence, éventuellement limités à une période.

    Sans horaires enregistrés, on compte du lundi au vendredi (les minutes restent alors à zéro)."""
    days, minutes = Decimal(0), 0
    d, stop = max(a["start_date"], first or a["start_date"]), min(a["end_date"], last or a["end_date"])
    while d <= stop:
        cut = absent_on(a, d)
        spans = day_spans(rules, d, country)
        works = bool(spans) if rules else d.isoweekday() <= 5 and not is_holiday(country, d)
        if works and cut and (not spans or overlap(spans, cut)):   # après-midi libre d'une journée courte : rien à décompter
            days += Decimal(1) if cut == (0, 1440) else Decimal("0.5")
            minutes += overlap(spans, cut)
        d += timedelta(days=1)
    return days, minutes


def leave_period(today: date, month: int = 6) -> tuple[date, date]:
    """Période de congés en cours : du 1er juin au 31 mai en France, l'année civile au Portugal, sauf autre mois choisi par l'entreprise."""
    start = date(today.year if today.month >= month else today.year - 1, month, 1)
    return start, date(start.year + 1, month, 1) - timedelta(days=1)


# ----------------------------------------------------------------------------- lecture

class Context:
    """Données de l'entreprise nécessaires aux calculs, chargées une fois par demande."""

    def __init__(self, tenant: dict, rules: dict[UUID, list], today: date):
        self.tenant, self.rules, self.today = tenant, rules, today
        self.country = tenant["holidays_country"]
        month = (tenant["settings"] or {}).get("leave_period_month")
        self.lang, self.portugal = lang_of(tenant), country_of(tenant) == "PT"
        self.period = leave_period(today, month if month in (1, 4, 6) else 1 if self.portugal else 6)


async def _context(conn, auth: Auth) -> Context:
    if not await staffing.ready(conn):
        raise api_error(409, "migration_needed", "La rubrique Employés n'est pas encore activée : la mise à jour 0035 de la base doit être exécutée.")
    tenant = await fetch_one(conn, "SELECT id, name, timezone, holidays_country, settings, notification_email FROM tenant WHERE id = :t", t=auth.tenant_id)
    rules: dict[UUID, list] = {}
    for r in await fetch_all(conn, "SELECT resource_id, weekday, start_time, end_time FROM availability_rule ORDER BY weekday, start_time"):
        rules.setdefault(r["resource_id"], []).append(
            (r["weekday"], r["start_time"].hour * 60 + r["start_time"].minute, r["end_time"].hour * 60 + r["end_time"].minute))
    return Context(tenant, rules, datetime.now(ZoneInfo(tenant["timezone"])).date())


ABSENCES = ("SELECT a.*, r.name FROM absence a JOIN resource r ON r.id = a.resource_id")
ENTRIES = ("SELECT w.*, r.name FROM work_entry w JOIN resource r ON r.id = w.resource_id")


def _absence(a: dict) -> dict:
    return {"id": str(a["id"]), "resource_id": str(a["resource_id"]), "name": a.get("name"), "type": a["type"], "label": TYPES[a["type"]],
            "start_date": a["start_date"], "end_date": a["end_date"], "start_noon": a["start_noon"], "end_noon": a["end_noon"],
            "days": float(a["days"]), "minutes": a["minutes"], "status": a["status"], "note": a["note"], "answer": a["answer"],
            "created_at": a["created_at"]}


def _entry(w: dict) -> dict:
    return {"id": str(w["id"]), "resource_id": str(w["resource_id"]), "name": w.get("name"), "day": w["day"], "kind": w["kind"],
            "label": KINDS[w["kind"]], "minutes": w["minutes"], "status": w["status"], "note": w["note"], "created_at": w["created_at"]}


async def _balances(conn, ctx: Context, profiles: dict[UUID, dict]) -> dict[UUID, dict]:
    """Congés restants sur la période et compteur d'heures, par employé."""
    a, b = ctx.period
    out: dict[UUID, dict] = {}
    taken = await fetch_all(conn, "SELECT resource_id, sum(days) FILTER (WHERE status = 'approved') AS taken,"
                                  " sum(days) FILTER (WHERE status = 'pending') AS pending FROM absence"
                                  " WHERE type = 'cp' AND start_date BETWEEN :a AND :b GROUP BY resource_id", a=a, b=b)
    hours = await fetch_all(conn, "SELECT resource_id, sum(CASE WHEN kind = 'overtime' THEN minutes ELSE -minutes END) AS n FROM work_entry"
                                  " WHERE status = 'approved' GROUP BY resource_id")
    recup = await fetch_all(conn, "SELECT resource_id, sum(minutes) AS n FROM absence WHERE type = 'recup' AND status = 'approved' GROUP BY resource_id")
    by_taken, by_hours, by_recup = ({r["resource_id"]: r for r in rows} for rows in (taken, hours, recup))
    for rid, p in profiles.items():
        adjust = p["leave_adjust"] if p["leave_adjust_period"] == a else 0
        t = by_taken.get(rid) or {}
        used, waiting = float(t.get("taken") or 0), float(t.get("pending") or 0)
        # Par défaut 5 semaines de congés, comptées en jours travaillés par cette personne (30 si elle travaille 6 jours, 15 si elle en travaille 3).
        auto = p["leave_allowance"] is None
        # Au Portugal : 22 jours ouvrés pour 5 jours par semaine (article 238 du Código do Trabalho).
        week = len({w for w, _, _ in ctx.rules.get(rid, [])}) or 5
        rights = float(p["leave_allowance"]) if not auto else float(min(22, round(22 * week / 5))) if ctx.portugal else 5.0 * week
        out[rid] = {"leave_allowance": rights, "leave_auto": auto, "leave_adjust": float(adjust), "leave_taken": used, "leave_pending": waiting,
                    "leave_left": rights + float(adjust) - used,
                    "overtime_minutes": int((by_hours.get(rid) or {}).get("n") or 0) - int((by_recup.get(rid) or {}).get("n") or 0)}
    return out


BLANK = {"phone": None, "contract_type": None, "start_date": None, "end_date": None, "weekly_minutes": None, "leave_allowance": None,
         "leave_adjust": Decimal(0), "leave_adjust_period": None, "note": None, "agenda_scope": "own", "public_visible": True, "public_name": None}


async def _profiles(conn) -> dict[UUID, dict]:
    rows = await fetch_all(conn, "SELECT r.id AS rid, p.* FROM resource r LEFT JOIN employee_profile p ON p.resource_id = r.id")
    return {r["rid"]: ({k: r[k] for k in BLANK} if r["resource_id"] else dict(BLANK)) for r in rows}


def _profile_out(p: dict) -> dict:
    return {**{k: p[k] for k in BLANK if k not in ("leave_allowance", "leave_adjust", "leave_adjust_period")}, "public_name": p["public_name"] or ""}


async def _today_state(conn, ctx: Context) -> dict[UUID, dict]:
    rows = await fetch_all(conn, "SELECT * FROM absence WHERE status = 'approved' AND start_date <= :d AND end_date >= :d", d=ctx.today)
    out = {}
    for rid, rules in ctx.rules.items():
        if not day_spans(rules, ctx.today, ctx.country):
            out[rid] = {"key": "off", "label": "En repos aujourd'hui"}
    for a in rows:
        out[a["resource_id"]] = {"key": "absent", "label": f"Absence jusqu'au {a['end_date']:%d/%m}" if a["end_date"] > ctx.today else "Absence aujourd'hui"}
    return out


@router.get("/overview")
async def overview(month: str | None = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), auth: Auth = Depends(admin)) -> dict:
    """Tout l'écran Employés : équipe, demandes à valider, planning du mois."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        first, last = _month(month, ctx.today)
        profiles = await _profiles(conn)
        balances = await _balances(conn, ctx, profiles)
        state = await _today_state(conn, ctx)
        members = [{**m, "profile": _profile_out(profiles[UUID(m["id"])]), "balance": balances[UUID(m["id"])],
                    "today": state.get(UUID(m["id"])) or {"key": "present", "label": "Au travail aujourd'hui"}} for m in await _member_view(conn)]
        absences = await fetch_all(conn, ABSENCES + " WHERE a.status IN ('approved', 'pending') AND a.start_date <= :b AND a.end_date >= :a"
                                                    " ORDER BY a.start_date", a=first, b=last)
        entries = await fetch_all(conn, ENTRIES + " WHERE w.day BETWEEN :a AND :b ORDER BY w.day DESC, w.created_at DESC", a=first, b=last)
        pending_a = [{**_absence(a), "bookings": len(await _affected(conn, ctx, a))}
                     for a in await fetch_all(conn, ABSENCES + " WHERE a.status = 'pending' ORDER BY a.start_date")]
        pending_e = await fetch_all(conn, ENTRIES + " WHERE w.status = 'pending' ORDER BY w.day")
        services = await fetch_all(conn, "SELECT id, name FROM service WHERE is_active ORDER BY created_at")
        days = [first + timedelta(days=i) for i in range((last - first).days + 1)]
        off = {str(rid): [d for d in days if not day_spans(ctx.rules.get(rid, []), d, ctx.country)] for rid in profiles}
    s = ctx.tenant["settings"] or {}
    return {"month": f"{first:%Y-%m}", "members": members, "services": [{"id": str(x["id"]), "name": x["name"]} for x in services],
            "absences": [_absence(a) for a in absences], "entries": [_entry(w) for w in entries],
            "pending": {"absences": pending_a, "entries": [_entry(w) for w in pending_e]},
            "days_off": off, "holidays": [d for d in days if is_holiday(ctx.country, d)],
            "period": {"start": ctx.period[0], "end": ctx.period[1]},
            "settings": {"staff_choice": staffing.mode_of(s), "leave_period_month": ctx.period[0].month}}


def _month(month: str | None, today: date) -> tuple[date, date]:
    first = date.fromisoformat(f"{month}-01") if month else today.replace(day=1)
    return first, (first + timedelta(days=32)).replace(day=1) - timedelta(days=1)


async def _resource(conn, resource_id: UUID) -> dict:
    row = await fetch_one(conn, "SELECT r.id, r.name, r.user_id, u.email::text AS email FROM resource r LEFT JOIN app_user u ON u.id = r.user_id"
                                " WHERE r.id = :r", r=resource_id)
    if not row:
        raise api_error(404, "not_found", "Employé introuvable.")
    return row


async def _history(conn, rid: UUID) -> dict:
    absences = await fetch_all(conn, ABSENCES + " WHERE a.resource_id = :r AND a.status <> 'cancelled' ORDER BY a.start_date DESC LIMIT 60", r=rid)
    entries = await fetch_all(conn, ENTRIES + " WHERE w.resource_id = :r ORDER BY w.day DESC, w.created_at DESC LIMIT 60", r=rid)
    return {"absences": [_absence(a) for a in absences], "entries": [_entry(w) for w in entries]}


@router.get("/members/{resource_id}")
async def member(resource_id: UUID, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _context(conn, auth)
        await _resource(conn, resource_id)
        return await _history(conn, resource_id)


# ----------------------------------------------------------------------------- fiche

class ProfileIn(BaseModel):
    phone: str | None = Field(default=None, max_length=30)
    contract_type: Literal["cdi", "cdd", "apprentissage", "stage", "interim", "independant", "gerant", "autre"] | None = None
    start_date: date | None = None
    end_date: date | None = None
    weekly_minutes: int | None = Field(default=None, ge=0, le=6000)
    leave_allowance: float | None = Field(default=None, ge=0, le=100)
    leave_adjust: float | None = Field(default=None, ge=-100, le=100)
    note: str | None = Field(default=None, max_length=2000)
    agenda_scope: Literal["own", "team"] | None = None
    public_visible: bool | None = None
    public_name: str | None = Field(default=None, max_length=60)

    @model_validator(mode="after")
    def _dates(self) -> "ProfileIn":
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("la date de sortie doit suivre la date d'entrée")
        return self


@router.put("/members/{resource_id}")
async def save_profile(resource_id: UUID, body: ProfileIn, auth: Auth = Depends(admin)) -> dict:
    """Enregistre seulement les champs envoyés (null efface un champ facultatif)."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        await _resource(conn, resource_id)
        await execute(conn, "INSERT INTO employee_profile (resource_id, tenant_id) VALUES (:r, :t) ON CONFLICT DO NOTHING", r=resource_id, t=auth.tenant_id)
        sent = body.model_dump(include=body.model_fields_set)
        for k in ("leave_adjust", "agenda_scope", "public_visible"):   # jamais vides
            if k in sent and sent[k] is None:
                del sent[k]
        for k in ("phone", "note", "public_name"):
            if k in sent:
                sent[k] = (sent[k] or "").strip() or None
        if "leave_adjust" in sent:   # la correction ne vaut que pour la période en cours
            sent["leave_adjust_period"] = ctx.period[0]
        if sent:
            now = await fetch_one(conn, "SELECT start_date, end_date FROM employee_profile WHERE resource_id = :r", r=resource_id)
            a, b = sent.get("start_date", now["start_date"]), sent.get("end_date", now["end_date"])
            if a and b and b < a:
                raise api_error(422, "invalid_dates", "La date de sortie doit suivre la date d'entrée.")
            sets = ", ".join(f"{k} = :{k}" for k in sent)   # noms de colonnes issus du modèle ci-dessus, jamais de la requête
            await execute(conn, f"UPDATE employee_profile SET {sets}, updated_at = now() WHERE resource_id = :r", r=resource_id, **sent)
        p = (await _profiles(conn))[resource_id]
        balance = (await _balances(conn, ctx, {resource_id: p}))[resource_id]
    return {"profile": _profile_out(p), "balance": balance}


@router.delete("/members/{resource_id}/data")
async def erase(resource_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Efface la fiche RH, les absences et les heures d'une personne partie. Ses anciens rendez-vous restent."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _context(conn, auth)
        await _resource(conn, resource_id)
        if (await fetch_one(conn, "SELECT is_active FROM resource WHERE id = :r", r=resource_id))["is_active"]:
            raise api_error(409, "still_active", "Désactivez d'abord cette personne.")
        await execute(conn, "DELETE FROM time_off WHERE id IN (SELECT time_off_id FROM absence WHERE resource_id = :r)", r=resource_id)
        for table in ("absence", "work_entry", "employee_profile"):
            await execute(conn, f"DELETE FROM {table} WHERE resource_id = :r", r=resource_id)
        await audit(conn, auth, "employee.erase", str(resource_id))
    return {"ok": True}


class SettingsIn(BaseModel):
    staff_choice: Literal["off", "optional", "required"] | None = None
    leave_period_month: Literal[1, 4, 6] | None = None


@router.get("/settings")
async def read_settings(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
    return {"staff_choice": staffing.mode_of(ctx.tenant["settings"]), "leave_period_month": ctx.period[0].month}


@router.put("/settings")
async def save_settings(body: SettingsIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _context(conn, auth)
        for k, v in body.model_dump(exclude_none=True).items():
            await execute(conn, "UPDATE tenant SET settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object(CAST(:k AS text), to_jsonb(CAST(:v AS "
                          + ("integer" if isinstance(v, int) else "text") + "))) WHERE id = :t", k=k, v=v, t=auth.tenant_id)
    return {"ok": True}


# ----------------------------------------------------------------------------- congés et absences

class AbsenceIn(BaseModel):
    type: AbsenceType
    start_date: date
    end_date: date
    start_noon: bool = False
    end_noon: bool = False
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _order(self) -> "AbsenceIn":
        if self.end_date < self.start_date:
            raise ValueError("la fin doit suivre le début")
        if (self.end_date - self.start_date).days > 730:
            raise ValueError("période limitée à deux ans")
        if self.start_date == self.end_date and self.start_noon and self.end_noon:
            raise ValueError("choisissez le matin ou l'après-midi")
        return self


class AbsenceAdmin(AbsenceIn):
    resource_id: UUID
    days: float | None = Field(default=None, ge=0, le=400)   # correction du décompte par le responsable


def _bounds(ctx: Context, a: dict) -> tuple[datetime, datetime]:
    tz = ZoneInfo(ctx.tenant["timezone"])
    start = datetime.combine(a["start_date"], datetime.min.time(), tz)
    if a["start_noon"]:
        start = start.replace(hour=NOON // 60)
    end = datetime.combine(a["end_date"] + (timedelta(0) if a["end_noon"] else timedelta(days=1)), datetime.min.time(), tz)
    if a["end_noon"]:
        end = end.replace(hour=NOON // 60)
    return start, end


async def _affected(conn, ctx: Context, a: dict) -> list[dict]:
    """Rendez-vous confirmés à venir qui tombent pendant l'absence."""
    start, end = _bounds(ctx, a)
    helps = " OR EXISTS (SELECT 1 FROM time_off o WHERE o.booking_id = b.id AND o.resource_id = :r)" if await lots.ready55(conn) else ""   # venir en renfort compte aussi
    return await fetch_all(
        conn, "SELECT b.id, b.starts_at, s.name AS service_name, c.first_name, c.last_name FROM booking b JOIN service s ON s.id = b.service_id"
              " LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id"
              f" WHERE (b.resource_id = :r{helps}) AND b.status = 'confirmed' AND b.starts_at < :b AND b.ends_at > :a AND b.ends_at > now() ORDER BY b.starts_at",
        r=a["resource_id"], a=start, b=end)


async def _insert(conn, auth: Auth, ctx: Context, resource_id: UUID, body: AbsenceIn) -> dict:
    twin = await fetch_all(conn, "SELECT start_date, end_date, start_noon, end_noon FROM absence WHERE resource_id = :r AND status IN ('pending', 'approved')"
                                 " AND start_date <= :b AND end_date >= :a FOR UPDATE", r=resource_id, a=body.start_date, b=body.end_date)
    new = body.model_dump()
    s, e = _bounds(ctx, new)
    for t in twin:
        a, b = _bounds(ctx, t)
        if a < e and s < b:
            raise api_error(409, "already_absent", "Une absence est déjà enregistrée sur cette période.")
    days, minutes = measure(new, ctx.rules.get(resource_id, []), ctx.country)
    if days == 0:
        raise api_error(422, "no_working_day", "Aucun jour travaillé sur cette période, d'après les horaires de cette personne.")
    return await fetch_one(
        conn, "INSERT INTO absence (tenant_id, resource_id, type, start_date, end_date, start_noon, end_noon, days, minutes, note, requested_by)"
              " VALUES (:t, :r, :ty, :a, :b, :sn, :en, :d, :m, :n, :u) RETURNING *",
        t=auth.tenant_id, r=resource_id, ty=body.type, a=body.start_date, b=body.end_date, sn=body.start_noon, en=body.end_noon,
        d=days, m=minutes, n=(body.note or "").strip() or None, u=auth.user_id)


async def _approve(conn, auth: Auth, ctx: Context, a: dict, answer: str | None = None) -> dict:
    start, end = _bounds(ctx, a)
    # Libellé neutre : l'agenda peut être partagé avec toute l'équipe.
    off = await fetch_one(conn, "INSERT INTO time_off (tenant_id, resource_id, time_range, reason) VALUES (:t, :r, tstzrange(:a, :b), :x) RETURNING id",
                          t=auth.tenant_id, r=a["resource_id"], a=start, b=end, x="Congés" if a["type"] in ("cp", "rtt", "recup", "unpaid") else "Absence")
    return await fetch_one(conn, "UPDATE absence SET status = 'approved', time_off_id = :o, decided_by = :u, decided_at = now(), answer = :an"
                                 " WHERE id = :i RETURNING *", o=off["id"], u=auth.user_id, i=a["id"], an=answer)


def _dates(a: dict, lang: Lang = "fr") -> str:
    if lang == "pt":
        if a["start_date"] == a["end_date"]:
            return f"em {a['start_date']:%d/%m/%Y}{' (tarde)' if a['start_noon'] else ' (manhã)' if a['end_noon'] else ''}"
        return f"de {a['start_date']:%d/%m/%Y}{' à tarde' if a['start_noon'] else ''} a {a['end_date']:%d/%m/%Y}{' ao meio-dia' if a['end_noon'] else ''}"
    half = " (après-midi)" if a["start_noon"] else " (matin)" if a["end_noon"] and a["start_date"] == a["end_date"] else ""
    if a["start_date"] == a["end_date"]:
        return f"le {a['start_date']:%d/%m/%Y}{half}"
    return (f"du {a['start_date']:%d/%m/%Y}{' après-midi' if a['start_noon'] else ''}"
            f" au {a['end_date']:%d/%m/%Y}{' à midi' if a['end_noon'] else ''}")


@router.post("/absences", status_code=201)
async def add_absence(body: AbsenceAdmin, auth: Auth = Depends(admin)) -> dict:
    """Absence saisie par le responsable : validée tout de suite."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        await _resource(conn, body.resource_id)
        a = await _insert(conn, auth, ctx, body.resource_id, AbsenceIn(**body.model_dump(exclude={"resource_id", "days"})))
        if body.days is not None:
            await execute(conn, "UPDATE absence SET days = :d WHERE id = :i", d=body.days, i=a["id"])
        a = await _approve(conn, auth, ctx, a)
        affected = await _affected(conn, ctx, a)
    return {"absence": _absence(a), "bookings": _affected_out(affected)}


def _affected_out(rows: list[dict]) -> list[dict]:
    return [{**r, "id": str(r["id"])} for r in rows]


class DecisionIn(BaseModel):
    status: Literal["approved", "refused", "cancelled"] | None = None
    days: float | None = Field(default=None, ge=0, le=400)
    answer: str | None = Field(default=None, max_length=500)


@router.patch("/absences/{absence_id}")
async def decide(absence_id: UUID, body: DecisionIn, background: BackgroundTasks, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        a = await fetch_one(conn, "SELECT * FROM absence WHERE id = :i FOR UPDATE", i=absence_id)
        if not a:
            raise api_error(404, "not_found", "Absence introuvable.")
        answer = (body.answer or "").strip() or None
        if body.days is not None:
            a = await fetch_one(conn, "UPDATE absence SET days = :d WHERE id = :i RETURNING *", d=body.days, i=absence_id)
        if body.status == "approved" and a["status"] == "pending":
            a = await _approve(conn, auth, ctx, a, answer)
        elif body.status == "refused" and a["status"] == "pending":
            a = await fetch_one(conn, "UPDATE absence SET status = 'refused', decided_by = :u, decided_at = now(), answer = :an WHERE id = :i RETURNING *",
                                u=auth.user_id, i=absence_id, an=answer)
        elif body.status == "cancelled" and a["status"] in ("pending", "approved"):
            if a["time_off_id"]:
                await execute(conn, "DELETE FROM time_off WHERE id = :o", o=a["time_off_id"])   # l'agenda se rouvre
            a = await fetch_one(conn, "UPDATE absence SET status = 'cancelled', decided_by = :u, decided_at = now(), answer = :an WHERE id = :i RETURNING *",
                                u=auth.user_id, i=absence_id, an=answer)
        elif body.status:
            raise api_error(409, "already_decided", "Cette demande a déjà été traitée.")
        who = await _resource(conn, a["resource_id"])
        affected = await _affected(conn, ctx, a) if a["status"] == "approved" else []
    if body.status and who["email"] and who["user_id"] != auth.user_id:
        base = get_settings().public_base_url.rstrip('/')
        if ctx.lang == "pt":
            verb = {"approved": "aceite", "refused": "recusada", "cancelled": "cancelada"}[body.status]
            subject, text = f"A sua ausência foi {verb}", (
                f"Olá {who['name'].split()[0]},\n\nA sua ausência {_dates(a, 'pt')} foi {verb} por {ctx.tenant['name']}."
                + (f"\n\nMensagem: {answer}" if answer else "") + f"\n\nAs suas férias e horas: {base}/app/mon-espace{account_mail.SIGNATURE_PT}")
            background.add_task(account_mail.send, who["email"], subject, text)
            return {"absence": _absence(a), "bookings": _affected_out(affected)}
        verb = {"approved": "acceptée", "refused": "refusée", "cancelled": "annulée"}[body.status]
        background.add_task(account_mail.send, who["email"], f"Votre absence est {verb}",
                            f"Bonjour {who['name'].split()[0]},\n\nVotre absence {_dates(a)} est {verb} par {ctx.tenant['name']}."
                            + (f"\n\nMessage : {answer}" if answer else "")
                            + f"\n\nVos congés et vos heures : {get_settings().public_base_url.rstrip('/')}/app/mon-espace{account_mail.SIGNATURE}")
    return {"absence": _absence(a), "bookings": _affected_out(affected)}


# ----------------------------------------------------------------------------- heures

class EntryIn(BaseModel):
    day: date
    minutes: int = Field(ge=5, le=1440)
    note: str | None = Field(default=None, max_length=300)


class EntryAdmin(EntryIn):
    resource_id: UUID
    kind: Literal["overtime", "recovered", "paid"] = "overtime"
    minutes: int = Field(ge=5, le=30000)


async def _add_entry(conn, auth: Auth, resource_id: UUID, body: EntryIn, kind: str, status: str) -> dict:
    return await fetch_one(
        conn, "INSERT INTO work_entry (tenant_id, resource_id, day, kind, minutes, status, note, created_by, decided_by, decided_at)"
              " VALUES (:t, :r, :d, :k, :m, :s, :n, :u, CASE WHEN :s = 'approved' THEN CAST(:u AS uuid) END, CASE WHEN :s = 'approved' THEN now() END) RETURNING *",
        t=auth.tenant_id, r=resource_id, d=body.day, k=kind, m=body.minutes, s=status, n=(body.note or "").strip() or None, u=auth.user_id)


@router.post("/entries", status_code=201)
async def add_entry(body: EntryAdmin, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _context(conn, auth)
        await _resource(conn, body.resource_id)
        return _entry(await _add_entry(conn, auth, body.resource_id, body, body.kind, "approved"))


class EntryDecision(BaseModel):
    status: Literal["approved", "refused"]


@router.patch("/entries/{entry_id}")
async def decide_entry(entry_id: UUID, body: EntryDecision, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _context(conn, auth)
        row = await fetch_one(conn, "UPDATE work_entry SET status = :s, decided_by = :u, decided_at = now() WHERE id = :i AND status = 'pending' RETURNING *",
                              s=body.status, u=auth.user_id, i=entry_id)
        if not row:
            raise api_error(409, "already_decided", "Ces heures ont déjà été traitées.")
    return _entry(row)


@router.delete("/entries/{entry_id}")
async def delete_entry(entry_id: UUID, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _context(conn, auth)
        await execute(conn, "DELETE FROM work_entry WHERE id = :i", i=entry_id)
    return {"ok": True}


# ----------------------------------------------------------------------------- récapitulatif du mois

async def _recap(conn, ctx: Context, first: date, last: date) -> list[dict]:
    profiles = await _profiles(conn)
    people = await fetch_all(conn, "SELECT id, name, job_title, is_active FROM resource ORDER BY created_at")
    absences = await fetch_all(conn, "SELECT * FROM absence WHERE status = 'approved' AND start_date <= :b AND end_date >= :a ORDER BY start_date", a=first, b=last)
    hours = await fetch_all(conn, "SELECT resource_id, kind, sum(minutes) AS n FROM work_entry WHERE status = 'approved' AND day BETWEEN :a AND :b"
                                  " GROUP BY resource_id, kind", a=first, b=last)
    out = []
    for r in people:
        p, rules = profiles[r["id"]], ctx.rules.get(r["id"], [])
        a, b = max(first, p["start_date"] or first), min(last, p["end_date"] or last)
        planned = sum(y - x for i in range((b - a).days + 1) for x, y in day_spans(rules, a + timedelta(days=i), ctx.country)) if b >= a else 0
        by_type: dict[str, float] = {}
        missing = 0
        for x in (x for x in absences if x["resource_id"] == r["id"]):
            days, minutes = measure(x, rules, ctx.country, first, last)
            if x["start_date"] >= first and x["end_date"] <= last:
                days = x["days"]   # décompte éventuellement corrigé par le responsable
            by_type[x["type"]] = by_type.get(x["type"], 0) + float(days)
            missing += minutes
        h = {x["kind"]: int(x["n"]) for x in hours if x["resource_id"] == r["id"]}
        if not r["is_active"] and not by_type and not h:
            continue
        out.append({"id": str(r["id"]), "name": r["name"], "job_title": r["job_title"],
                    "contract": CONTRACTS.get(p["contract_type"] or "", ""), "planned_minutes": planned, "absent_minutes": missing,
                    "overtime_minutes": h.get("overtime", 0), "recovered_minutes": h.get("recovered", 0), "paid_minutes": h.get("paid", 0),
                    "worked_minutes": max(0, planned - missing + h.get("overtime", 0) - h.get("recovered", 0)), "absences": by_type})
    return out


@router.get("/recap")
async def recap(month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        rows = await _recap(conn, ctx, *_month(month, ctx.today))
    return {"month": month, "rows": rows, "types": TYPES}


def _cell(v: Any) -> Any:
    """Un texte qui commence par = + - @ serait exécuté comme une formule par le tableur."""
    return f"'{v}" if isinstance(v, str) and v[:1] in "=+-@\t\r" and v else v


@router.get("/export")
async def export(month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), auth: Auth = Depends(admin)) -> Response:
    """Récapitulatif du mois pour le comptable (CSV, ouvert directement par Excel en français)."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        first, last = _month(month, ctx.today)
        rows = await _recap(conn, ctx, first, last)
        detail = await fetch_all(conn, ABSENCES + " WHERE a.status = 'approved' AND a.start_date <= :b AND a.end_date >= :a ORDER BY r.name, a.start_date",
                                 a=first, b=last)
        await audit(conn, auth, "employee.export", month)
    num = lambda x: f"{x:.2f}".rstrip("0").rstrip(".").replace(".", ",")  # noqa: E731
    hours = lambda m: num(m / 60)  # noqa: E731
    t = pour(ctx.tenant)
    out = io.StringIO()
    w = csv.writer(out, delimiter=";")
    w.writerow([_cell(ctx.tenant["name"]), t(f"Mois : {first:%m/%Y}")])
    w.writerow([])
    w.writerow([*map(t, ("Employé", "Poste", "Contrat", "Heures prévues", "Heures d'absence", "Heures supp. validées", "Heures récupérées",
                         "Heures supp. payées", "Heures du mois")), *(t(f"{v} (jours)") for v in TYPES.values())])
    for r in rows:
        w.writerow([_cell(r["name"]), _cell(r["job_title"] or ""), r["contract"], hours(r["planned_minutes"]), hours(r["absent_minutes"]),
                    hours(r["overtime_minutes"]), hours(r["recovered_minutes"]), hours(r["paid_minutes"]), hours(r["worked_minutes"]),
                    *(num(r["absences"].get(k, 0)) for k in TYPES)])
    if detail:
        w.writerow([])
        w.writerow([*map(t, ("Détail des absences", "Type", "Début", "Fin", "Jours décomptés"))])
        for a in detail:
            w.writerow([_cell(a["name"]), t(TYPES[a["type"]]), f"{a['start_date']:%d/%m/%Y}{' ' + t('après-midi') if a['start_noon'] else ''}",
                        f"{a['end_date']:%d/%m/%Y}{' ' + t('midi') if a['end_noon'] else ''}", num(float(a["days"]))])
    return Response("\ufeff" + out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="employes-{month}.csv"'})


# ----------------------------------------------------------------------------- espace du salarié

async def _mine(conn, auth: Auth) -> dict:
    row = await fetch_one(conn, "SELECT id, name FROM resource WHERE user_id = :u AND is_active", u=auth.user_id)
    if not row:
        raise api_error(404, "not_linked", "Votre compte n'est pas relié à une fiche employé.")
    return row


@router.get("/me")
async def me(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        mine = await _mine(conn, auth)
        p = (await _profiles(conn))[mine["id"]]
        return {"name": mine["name"], "balance": (await _balances(conn, ctx, {mine["id"]: p}))[mine["id"]],
                "period": {"start": ctx.period[0], "end": ctx.period[1]},
                "rules": [{"weekday": w, "start": f"{a // 60:02d}:{a % 60:02d}", "end": f"{b // 60:02d}:{b % 60:02d}"} for w, a, b in ctx.rules.get(mine["id"], [])],
                **await _history(conn, mine["id"])}


@router.post("/me/absences", status_code=201, dependencies=[Depends(limit("hr_request", 20, 3600))])
async def request_absence(body: AbsenceIn, background: BackgroundTasks, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        mine = await _mine(conn, auth)
        a = await _insert(conn, auth, ctx, mine["id"], body)
    if ctx.tenant["notification_email"] and ctx.lang == "pt":
        background.add_task(account_mail.send, ctx.tenant["notification_email"], f"Pedido de ausência de {mine['name']}",
                            f"Olá,\n\n{mine['name']} pede uma ausência {_dates(a, 'pt')}.\n\nPara aceitar ou recusar:"
                            f" {get_settings().public_base_url.rstrip('/')}/app/employes{account_mail.SIGNATURE_PT}")
    elif ctx.tenant["notification_email"]:
        background.add_task(account_mail.send, ctx.tenant["notification_email"], f"Demande d'absence de {mine['name']}",
                            f"Bonjour,\n\n{mine['name']} demande une absence {_dates(a)}.\n\nPour accepter ou refuser :"
                            f" {get_settings().public_base_url.rstrip('/')}/app/employes{account_mail.SIGNATURE}")
    return _absence(a)


@router.delete("/me/absences/{absence_id}")
async def withdraw(absence_id: UUID, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _context(conn, auth)
        mine = await _mine(conn, auth)
        if not await fetch_one(conn, "UPDATE absence SET status = 'cancelled' WHERE id = :i AND resource_id = :r AND status = 'pending' RETURNING id",
                               i=absence_id, r=mine["id"]):
            raise api_error(409, "already_decided", "Cette demande a déjà été traitée : voyez avec votre responsable.")
    return {"ok": True}


@router.post("/me/entries", status_code=201, dependencies=[Depends(limit("hr_request", 20, 3600))])
async def declare_hours(body: EntryIn, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ctx = await _context(conn, auth)
        mine = await _mine(conn, auth)
        if body.day > ctx.today or body.day < ctx.today - timedelta(days=62):
            raise api_error(422, "invalid_day", "Déclarez vos heures après les avoir faites, dans les deux mois.")
        return _entry(await _add_entry(conn, auth, mine["id"], body, "overtime", "pending"))


@router.delete("/me/entries/{entry_id}")
async def withdraw_hours(entry_id: UUID, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _context(conn, auth)
        mine = await _mine(conn, auth)
        if not await fetch_one(conn, "DELETE FROM work_entry WHERE id = :i AND resource_id = :r AND status = 'pending' RETURNING id", i=entry_id, r=mine["id"]):
            raise api_error(409, "already_decided", "Ces heures ont déjà été traitées.")
    return {"ok": True}
