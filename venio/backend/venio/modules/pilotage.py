"""Pilotage de Veanio (back-office) : budget, marketing, développement, objectifs et synthèse de la semaine.

La synthèse se calcule seule à partir des comptes clients, des paiements, des demandes, des dépenses, des publications
et du tableau de développement. L'équipe n'y ajoute que ses notes et ses décisions ; les actions décidées
restent visibles d'une réunion à l'autre tant qu'elles ne sont pas faites.
"""
from __future__ import annotations

import calendar
import csv
import io
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response
from pydantic import BaseModel, Field, field_validator, model_validator

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Staff, require_staff
from ..errors import api_error
from ..pricing import euros
from ..ratelimit import limit
from . import account_mail, social
from . import support as contact
from .crm import PAYING, _customers, _add_months, _audit, _month, _monthly, enrich, lifecycle, monthly_cents

router = APIRouter(prefix="/api/crm/pilotage", tags=["back-office"])
viewer, support, admin = (require_staff(r) for r in ("viewer", "support", "admin"))
PARIS = ZoneInfo("Europe/Paris")

CATEGORIES = {"marketing": "Marketing", "developpement": "Développement", "outils": "Outils et hébergement", "envois": "SMS et emails",
              "deplacements": "Déplacements", "administratif": "Administratif", "autre": "Autre"}
CHANNELS = {"instagram": "Instagram", "tiktok": "TikTok", "facebook": "Facebook", "google": "Google", "bouche_a_oreille": "Bouche-à-oreille",
            "terrain": "Terrain", "parrainage": "Parrainage", "vendeur": "Vendeurs", "email": "E-mail", "autre": "Autre"}
GOALS = {"signups": "Nouveaux comptes", "conversions": "Nouveaux abonnés", "revenue": "CA encaissé", "posts": "Publications",
         "followers_instagram": "Abonnés Instagram", "followers_tiktok": "Abonnés TikTok"}
Category = Literal["marketing", "developpement", "outils", "envois", "deplacements", "administratif", "autre"]
Channel = Literal["instagram", "tiktok", "facebook", "google", "bouche_a_oreille", "terrain", "parrainage", "vendeur", "email", "autre"]


def _today() -> date:
    return datetime.now(PARIS).date()


def _at(d: date) -> datetime:
    return datetime(d.year, d.month, d.day, tzinfo=PARIS)


def _out(row: dict[str, Any]) -> dict[str, Any]:
    return {k: str(v) if isinstance(v, UUID) else v for k, v in row.items()}


def monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


# ----------------------------------------------------------------------------- dépenses

def occurrences(e: dict[str, Any], start: date, end: date) -> list[date]:
    """Échéances d'une dépense entre deux jours inclus. Le 31 tombe le dernier jour des mois plus courts."""
    first, last = e["spent_on"], min(end, e["ends_on"] or end)
    if e["recurrence"] == "once":
        return [first] if start <= first <= end else []
    step = 1 if e["recurrence"] == "monthly" else 12
    months = max(0, (start.year - first.year) * 12 + start.month - first.month)
    m = _add_months(_month(first), months - months % step)
    out = []
    while m <= last:
        d = m.replace(day=min(first.day, calendar.monthrange(m.year, m.month)[1]))
        if max(start, first) <= d <= last:
            out.append(d)
        m = _add_months(m, step)
    return out


def spent(expenses: list[dict[str, Any]], start: date, end: date, category: str | None = None) -> int:
    return sum(e["amount_cents"] * len(occurrences(e, start, end)) for e in expenses if category in (None, e["category"]))


def month_end(m: date) -> date:
    return _add_months(m, 1) - timedelta(days=1)


class ExpenseIn(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    category: Category
    channel: Channel | None = None
    amount_cents: int = Field(ge=1, le=100_000_000)
    recurrence: Literal["once", "monthly", "yearly"] = "once"
    spent_on: date
    ends_on: date | None = None
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _check(self) -> "ExpenseIn":
        self.label = " ".join(self.label.split())
        if not self.label:
            raise ValueError("donnez un nom à la dépense")
        if not date(2020, 1, 1) <= self.spent_on <= date(2100, 1, 1):
            raise ValueError("date invalide")
        if self.recurrence == "once":
            self.ends_on = None
        if self.ends_on and self.ends_on < self.spent_on:
            raise ValueError("la dernière échéance doit suivre la première")
        if self.category != "marketing":
            self.channel = None
        return self


async def _setting(conn, key: str, default: Any) -> Any:
    row = await fetch_one(conn, "SELECT value FROM pilot_setting WHERE key = :k", k=key)
    return row["value"] if row else default


async def _save_setting(conn, key: str, value: Any) -> None:
    await execute(conn, "INSERT INTO pilot_setting (key, value) VALUES (:k, CAST(:v AS jsonb))"
                        " ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()", k=key, v=j(value))


async def _expenses(conn) -> list[dict[str, Any]]:
    return await fetch_all(conn, "SELECT * FROM pilot_expense ORDER BY spent_on DESC, created_at DESC")


@router.get("/budget")
async def budget(mois: date | None = None, staff: Staff = Depends(viewer)) -> dict:
    m = _month(mois or _today())
    this = _month(_today())
    async with tx(user_id=staff.user_id) as conn:
        if not await social.ready(conn):
            return {"ready": False}
        expenses = await _expenses(conn)
        budgets = await _setting(conn, "budgets", {})
        rate = (await _setting(conn, "charges", {})).get("rate")
    accounts = await _customers(staff)
    first = _add_months(this, -8)
    revenue = dict.fromkeys((_add_months(first, i) for i in range(9)), 0)
    if m not in revenue:
        revenue[m] = 0
    for r in await _monthly(staff, min(revenue)):
        if r["month"] in revenue:
            revenue[r["month"]] += int(r["revenue_cents"])
    mrr = sum(monthly_cents(a) for a in accounts if a.get("sub_status") in PAYING and not a.get("cancel_at_period_end"))

    def result(income: int, out: int) -> int:
        return income - out - round(income * (rate or 0) / 100)
    series = []
    for i in range(12):   # neuf mois jusqu'à aujourd'hui, puis trois mois prévus : abonnements actuels et dépenses régulières
        x = _add_months(first, i)
        income, out = (revenue.get(x, 0) if x <= this else mrr), spent(expenses, x, month_end(x))
        series.append({"month": x, "forecast": x > this, "revenue_cents": income, "spent_cents": out, "result_cents": result(income, out)})
    started = [a for a in accounts if a.get("started_at") and _month(a["started_at"].astimezone(PARIS)) == m]
    marketing = spent(expenses, m, month_end(m), "marketing")
    income, out = revenue.get(m, 0), spent(expenses, m, month_end(m))
    lines = [{**_out(e), "day": d} for e in expenses for d in occurrences(e, m, month_end(m))]
    return {
        "ready": True, "month": m, "today": _today(), "charges_rate": rate, "mrr_cents": mrr,
        "revenue_cents": income, "spent_cents": out, "charges_cents": round(income * (rate or 0) / 100), "result_cents": result(income, out),
        "recurring_cents": sum(e["amount_cents"] if e["recurrence"] == "monthly" else round(e["amount_cents"] / 12) for e in expenses
                               if e["recurrence"] != "once" and e["spent_on"] <= _today() and (not e["ends_on"] or e["ends_on"] >= _today())),
        "marketing_cents": marketing, "new_paying": len(started), "cac_cents": round(marketing / len(started)) if started and marketing else None,
        "categories": [{"key": k, "label": label, "spent_cents": spent(expenses, m, month_end(m), k), "budget_cents": budgets.get(k)} for k, label in CATEGORIES.items()],
        "expenses": sorted(lines, key=lambda x: x["day"], reverse=True), "series": series}


@router.get("/budget.csv")
async def budget_csv(annee: int = Query(ge=2020, le=2100), staff: Staff = Depends(viewer)) -> Response:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        expenses = await _expenses(conn)
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["Date", "Dépense", "Catégorie", "Canal", "Montant (€)", "Fréquence", "Note"])

    def safe(v: str | None) -> str:   # une cellule qui commence par =, +, - ou @ serait lue comme une formule
        return f"'{v}" if v and v[0] in "=+-@\t\r" else v or ""
    end = min(date(annee, 12, 31), _today())
    for d, e in sorted(((d, e) for e in expenses for d in occurrences(e, date(annee, 1, 1), end)), key=lambda x: x[0]):
        w.writerow([d.strftime("%d/%m/%Y"), safe(e["label"]), CATEGORIES[e["category"]], CHANNELS.get(e["channel"] or "", ""),
                    f"{e['amount_cents'] / 100:.2f}".replace(".", ","), {"once": "Une fois", "monthly": "Mensuelle", "yearly": "Annuelle"}[e["recurrence"]], safe(e["note"])])
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="veanio-depenses-{annee}.csv"'})


@router.post("/depenses", status_code=201)
async def add_expense(body: ExpenseIn, staff: Staff = Depends(admin)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        row = await fetch_one(
            conn, "INSERT INTO pilot_expense (label, category, channel, amount_cents, recurrence, spent_on, ends_on, note, created_by)"
                  " VALUES (:label, :category, :channel, :amount_cents, :recurrence, :spent_on, :ends_on, :note, :u) RETURNING id", **body.model_dump(), u=staff.user_id)
    return {"id": str(row["id"])}


@router.put("/depenses/{expense_id}")
async def edit_expense(expense_id: UUID, body: ExpenseIn, staff: Staff = Depends(admin)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        if not await fetch_one(
                conn, "UPDATE pilot_expense SET label = :label, category = :category, channel = :channel, amount_cents = :amount_cents, recurrence = :recurrence,"
                      " spent_on = :spent_on, ends_on = :ends_on, note = :note WHERE id = :i RETURNING id", **body.model_dump(), i=expense_id):
            raise api_error(404, "not_found", "Dépense introuvable.")
    return {"ok": True}


@router.delete("/depenses/{expense_id}")
async def delete_expense(expense_id: UUID, staff: Staff = Depends(admin)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        if not await fetch_one(conn, "DELETE FROM pilot_expense WHERE id = :i RETURNING id", i=expense_id):
            raise api_error(404, "not_found", "Dépense introuvable.")
    return {"ok": True}


class SettingsIn(BaseModel):
    budgets: dict[Category, int] | None = None                 # centimes par mois ; absent = pas de budget
    charges_rate: float | None = Field(default=None, ge=0, le=100)
    goals: dict[Literal["signups", "conversions", "revenue", "posts", "followers_instagram", "followers_tiktok"], int] | None = None

    @field_validator("budgets", "goals")
    @classmethod
    def _positive(cls, v: dict | None) -> dict | None:
        if v and any(x < 0 or x > 1_000_000_000 for x in v.values()):
            raise ValueError("montant invalide")
        return {k: x for k, x in v.items() if x} if v is not None else None


@router.put("/reglages")
async def save_settings(body: SettingsIn, staff: Staff = Depends(admin)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        if body.budgets is not None:
            await _save_setting(conn, "budgets", body.budgets)
        if "charges_rate" in body.model_fields_set:
            await _save_setting(conn, "charges", {"rate": body.charges_rate})
        if body.goals is not None:
            await _save_setting(conn, "goals", body.goals)
    return {"ok": True}


# ----------------------------------------------------------------------------- marketing

class ContentIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    channel: Channel
    status: Literal["idee", "a_faire", "programme", "publie"] = "idee"
    planned_on: date | None = None
    url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=4000)
    assignee_id: UUID | None = None

    @model_validator(mode="after")
    def _check(self) -> "ContentIn":
        self.title, self.url = " ".join(self.title.split()), (self.url or "").strip() or None
        if not self.title:
            raise ValueError("donnez un titre")
        if self.url and not self.url.startswith(("https://", "http://")):
            raise ValueError("le lien doit commencer par https://")
        return self


async def _check_assignee(conn, user_id: UUID | None) -> None:
    if user_id and not await fetch_one(conn, "SELECT 1 FROM crm_team() WHERE user_id = :u", u=user_id):
        raise api_error(422, "unknown_member", "Cette personne ne fait pas partie de l'équipe.")


async def _acquisition(staff: Staff, conn, accounts: list[dict[str, Any]], since: date, expenses: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Par canal, depuis une date : inscriptions, abonnés, dépense et coût par inscription."""
    sources = {r["tenant_id"]: r["source"] for r in await fetch_all(conn, "SELECT * FROM crm_signup_sources()")}
    rows: dict[str | None, dict[str, int]] = {}
    for a in accounts:
        if a["created_at"] >= _at(since):
            r = rows.setdefault(sources.get(a["id"]), {"signups": 0, "paying": 0, "spent_cents": 0})
            r["signups"] += 1
            r["paying"] += bool(a.get("started_at"))
    for e in expenses:
        n = e["amount_cents"] * len(occurrences(e, since, _today())) if e["category"] == "marketing" else 0
        if n:
            rows.setdefault(e["channel"], {"signups": 0, "paying": 0, "spent_cents": 0})["spent_cents"] += n
    return sorted(({"channel": k, "label": CHANNELS.get(k or "", "Non précisé"), **v, "cost_cents": round(v["spent_cents"] / v["signups"]) if v["signups"] and v["spent_cents"] else None}
                   for k, v in rows.items()), key=lambda r: (-r["signups"], -r["spent_cents"]))


@router.get("/marketing")
async def marketing(staff: Staff = Depends(viewer)) -> dict:
    since = _today() - timedelta(days=89)
    accounts = await _customers(staff)
    async with tx(user_id=staff.user_id) as conn:
        if not await social.ready(conn):
            return {"ready": False}
        items = await fetch_all(conn, "SELECT c.*, u.full_name AS assignee FROM pilot_content c LEFT JOIN crm_team() u ON u.user_id = c.assignee_id"
                                      " WHERE c.status <> 'publie' OR coalesce(c.published_at, c.updated_at) > now() - interval '120 days'"
                                      " ORDER BY c.planned_on NULLS LAST, c.created_at")
        team = await fetch_all(conn, "SELECT user_id, full_name FROM crm_team()")
        acquisition = await _acquisition(staff, conn, accounts, since, await _expenses(conn))
    return {"ready": True, "today": _today(), "items": [_out(i) for i in items], "team": [_out(t) for t in team], "acquisition": acquisition}


PUBLISHED = "published_at = CASE WHEN CAST(:status AS text) = 'publie' THEN coalesce(published_at, now()) END"


@router.post("/contenus", status_code=201)
async def add_content(body: ContentIn, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        await _check_assignee(conn, body.assignee_id)
        row = await fetch_one(
            conn, "INSERT INTO pilot_content (title, channel, status, planned_on, url, notes, assignee_id, created_by, published_at)"
                  " VALUES (:title, :channel, CAST(:status AS text), :planned_on, :url, :notes, :assignee_id, :u, CASE WHEN CAST(:status AS text) = 'publie' THEN now() END) RETURNING id",
            **body.model_dump(), u=staff.user_id)
    return {"id": str(row["id"])}


@router.put("/contenus/{content_id}")
async def edit_content(content_id: UUID, body: ContentIn, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        await _check_assignee(conn, body.assignee_id)
        if not await fetch_one(
                conn, "UPDATE pilot_content SET title = :title, channel = :channel, status = CAST(:status AS text), planned_on = :planned_on, url = :url, notes = :notes,"
                      f" assignee_id = :assignee_id, updated_at = now(), {PUBLISHED} WHERE id = :i RETURNING id", **body.model_dump(), i=content_id):
            raise api_error(404, "not_found", "Publication introuvable.")
    return {"ok": True}


@router.delete("/contenus/{content_id}")
async def delete_content(content_id: UUID, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        await execute(conn, "DELETE FROM pilot_content WHERE id = :i", i=content_id)
    return {"ok": True}


# ----------------------------------------------------------------------------- développement et actions

class TaskIn(BaseModel):
    area: Literal["dev", "action"]
    title: str = Field(min_length=1, max_length=160)
    details: str | None = Field(default=None, max_length=4000)
    kind: Literal["amelioration", "nouveaute", "bug"] = "amelioration"
    status: Literal["idea", "todo", "doing", "done"] = "todo"
    impact: int = Field(default=2, ge=1, le=3)
    effort: int = Field(default=2, ge=1, le=3)
    assignee_id: UUID | None = None
    due_on: date | None = None
    ticket_id: UUID | None = None

    @field_validator("title")
    @classmethod
    def _title(cls, v: str) -> str:
        if not " ".join(v.split()):
            raise ValueError("donnez un titre")
        return " ".join(v.split())


async def _tasks(conn, area: str) -> list[dict[str, Any]]:
    return await fetch_all(conn, "SELECT k.*, u.full_name AS assignee FROM pilot_task k LEFT JOIN crm_team() u ON u.user_id = k.assignee_id WHERE k.area = :a"
                                 " AND (k.status <> 'done' OR k.done_at > now() - interval '120 days')"
                                 " ORDER BY (k.impact::numeric / k.effort) DESC, k.due_on NULLS LAST, k.created_at", a=area)


@router.get("/taches")
async def tasks(zone: Literal["dev", "action"] = "dev", staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        if not await social.ready(conn):
            return {"ready": False}
        rows = await _tasks(conn, zone)
        team = await fetch_all(conn, "SELECT user_id, full_name FROM crm_team()")
        tickets = {t["id"]: t["tenant_name"] for t in await fetch_all(conn, "SELECT id, tenant_name FROM crm_support_tickets()")} if await contact.ready(conn) else {}
    return {"ready": True, "today": _today(), "tasks": [{**_out(r), "requested_by": tickets.get(r["ticket_id"])} for r in rows], "team": [_out(t) for t in team]}


@router.post("/taches", status_code=201)
async def add_task(body: TaskIn, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        await _check_assignee(conn, body.assignee_id)
        if body.ticket_id and (known := await fetch_one(conn, "SELECT id FROM pilot_task WHERE ticket_id = :t", t=body.ticket_id)):
            return {"id": str(known["id"]), "already": True}   # une demande client ne crée qu'une carte
        row = await fetch_one(
            conn, "INSERT INTO pilot_task (area, title, details, kind, status, impact, effort, assignee_id, due_on, ticket_id, created_by, done_at)"
                  " VALUES (:area, :title, :details, :kind, CAST(:status AS text), :impact, :effort, :assignee_id, :due_on, :ticket_id, :u,"
                  " CASE WHEN CAST(:status AS text) = 'done' THEN now() END) RETURNING id", **body.model_dump(), u=staff.user_id)
    return {"id": str(row["id"]), "already": False}


@router.put("/taches/{task_id}")
async def edit_task(task_id: UUID, body: TaskIn, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        await _check_assignee(conn, body.assignee_id)
        values = body.model_dump(exclude={"area", "ticket_id"})
        if not await fetch_one(
                conn, "UPDATE pilot_task SET title = :title, details = :details, kind = :kind, status = CAST(:status AS text), impact = :impact, effort = :effort,"
                      " assignee_id = :assignee_id, due_on = :due_on, updated_at = now(),"
                      " done_at = CASE WHEN CAST(:status AS text) = 'done' THEN coalesce(done_at, now()) END WHERE id = :i RETURNING id", **values, i=task_id):
            raise api_error(404, "not_found", "Tâche introuvable.")
    return {"ok": True}


@router.delete("/taches/{task_id}")
async def delete_task(task_id: UUID, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        await execute(conn, "DELETE FROM pilot_task WHERE id = :i", i=task_id)
    return {"ok": True}


# ----------------------------------------------------------------------------- objectifs du mois

def goal_rows(goals: dict[str, int], accounts: list[dict[str, Any]], revenue: int, nets: dict[str, dict[str, Any]], published: int, today: date) -> list[dict[str, Any]]:
    start = _at(_month(today))

    def followers(n: str) -> int | None:
        return next((r["followers"] for r in reversed(nets[n]["days"]) if r["followers"] is not None), None)
    values = {
        "signups": sum(1 for a in accounts if a["created_at"] >= start), "conversions": sum(1 for a in accounts if a.get("started_at") and a["started_at"] >= start),
        "revenue": revenue, "posts": max(published, sum(1 for n in nets.values() for p in n["posts"] if p["posted_at"] >= start)),
        "followers_instagram": followers("instagram"), "followers_tiktok": followers("tiktok")}
    elapsed = today.day / calendar.monthrange(today.year, today.month)[1]
    out = []
    for k, label in GOALS.items():
        if goals.get(k):
            v = values[k] or 0
            # Objectif de total (abonnés aux comptes) : pas de rythme mensuel à comparer.
            late = not k.startswith("followers") and v < goals[k] * elapsed * 0.8
            out.append({"key": k, "label": label, "value": v, "target": goals[k], "ratio": round(v / goals[k], 3), "late": late, "unit": "eur" if k == "revenue" else None})
    return out


# ----------------------------------------------------------------------------- synthèse de la semaine

def alive_at(a: dict[str, Any], t: datetime) -> bool:
    return bool(a.get("started_at") and a["started_at"] < t and (not a.get("canceled_at") or a["canceled_at"] >= t))


def account_week(accounts: list[dict[str, Any]], start: datetime, end: datetime) -> dict[str, Any]:
    def during(field: str) -> list[dict[str, Any]]:
        return sorted((a for a in accounts if a.get(field) and start <= a[field] < end), key=lambda a: a[field])
    alive = [a for a in accounts if alive_at(a, end)]
    return {"signups": during("created_at"), "conversions": during("started_at"), "cancellations": during("canceled_at"),
            "mrr_cents": sum(monthly_cents(a) for a in alive), "paying": len(alive)}


def highlights(d: dict[str, Any]) -> list[dict[str, str]]:
    """Points à aborder, tirés des chiffres : ce qui va bien, ce qui demande une décision."""
    out: list[dict[str, str]] = []

    def say(tone: str, text: str, href: str) -> None:
        out.append({"tone": tone, "text": text, "href": href})

    def names(rows: list[dict[str, Any]]) -> str:
        shown = [r["name"] for r in rows[:3]]
        return ", ".join(shown) + (f" et {len(rows) - 3} de plus" if len(rows) > 3 else "")
    n, lists = {x["key"]: x for x in d["numbers"]}, d["lists"]
    if lists["conversions"]:
        say("good", f"{len(lists['conversions'])} nouvel abonné : {names(lists['conversions'])}" if len(lists["conversions"]) == 1
            else f"{len(lists['conversions'])} nouveaux abonnés : {names(lists['conversions'])}", "/crm/comptes")
    if lists["cancellations"]:
        say("bad", f"Résiliation : {names(lists['cancellations'])}. Que peut-on corriger ?", "/crm/comptes")
    if lists["past_due"]:
        say("bad", f"Paiement en échec : {names(lists['past_due'])}. Qui les appelle ?", "/crm/comptes?filtre=risque")
    if lists["trials_ending"]:
        say("todo", f"Essai qui se termine bientôt : {names(lists['trials_ending'])}. À appeler cette semaine.", "/crm/comptes")
    if lists["tickets"]:
        say("todo", f"{len(lists['tickets'])} demande{'s' if len(lists['tickets']) > 1 else ''} client sans réponse", "/crm/demandes")
    rev = n["revenue"]
    if rev["previous"] and rev["value"] < rev["previous"] * 0.8:
        say("bad", f"CA encaissé en baisse : {euros(rev['value'])} contre {euros(rev['previous'])} la semaine d'avant", "/crm/budget")
    if not n["signups"]["value"]:
        say("todo", "Aucune inscription cette semaine : quelle action pour la prochaine ?", "/crm/marketing")
    for c in d["budget"]["over"]:
        say("bad", f"Budget {c['label']} dépassé ce mois-ci : {euros(c['spent_cents'])} sur {euros(c['budget_cents'])}", "/crm/budget")
    for s in d["social"]:
        name = CHANNELS[s["network"]]
        if s["current"]["gained"]:
            g = s["current"]["gained"]
            say("good" if g > 0 else "bad", f"{name} : {g:+d} abonné{'s' if abs(g) > 1 else ''}".replace("-", "−"), "/crm/reseaux")
        if s["top"] and (s["top"]["views"] or 0) > 0:
            say("good", f"Meilleure publication {name} : {(s['top']['caption'] or 'sans légende')[:70]} ({s['top']['views']:,} vues)".replace(",", " "), "/crm/reseaux")
    if d["marketing"]["published"] == 0:
        say("todo", "Rien de publié cette semaine : qui s'en charge ?", "/crm/marketing")
    if d["marketing"]["late"]:
        say("todo", f"{len(d['marketing']['late'])} publication{'s' if len(d['marketing']['late']) > 1 else ''} en retard sur le calendrier", "/crm/marketing")
    if d["dev"]["done"]:
        say("good", "Mis en ligne : " + names([{"name": t["title"]} for t in d["dev"]["done"]]), "/crm/developpement")
    if d["dev"]["bugs"]:
        say("bad", f"{len(d['dev']['bugs'])} bug{'s' if len(d['dev']['bugs']) > 1 else ''} à corriger", "/crm/developpement")
    for g in d["goals"]:
        if g["ratio"] >= 1:
            say("good", f"Objectif du mois atteint : {g['label'].lower()}", "/crm")
        elif g["late"]:
            say("todo", f"Objectif en retard : {g['label'].lower()}, {_goal(g)}", "/crm")
    return out


def _goal(g: dict[str, Any]) -> str:
    return f"{euros(g['value'])} sur {euros(g['target'])}" if g["unit"] == "eur" else f"{g['value']} sur {g['target']}"


MONTHS = ("janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre")


def week_label(week: date) -> str:
    end = week + timedelta(days=6)
    def day(d: date) -> str:
        return "1er" if d.day == 1 else str(d.day)
    if week.year != end.year:
        return f"du {day(week)} {MONTHS[week.month - 1]} {week.year} au {day(end)} {MONTHS[end.month - 1]} {end.year}"
    return f"du {day(week)}{'' if week.month == end.month else ' ' + MONTHS[week.month - 1]} au {day(end)} {MONTHS[end.month - 1]} {end.year}"


def summary_text(d: dict[str, Any]) -> str:
    """Synthèse en texte simple, pour l'e-mail ou un groupe de discussion."""
    def value(x: dict[str, Any]) -> str:
        v = euros(x["value"]) if x["unit"] == "eur" else str(x["value"])
        p = euros(x["previous"]) if x["unit"] == "eur" else str(x["previous"])
        return f"{v} (semaine d'avant : {p})"
    parts = [f"Synthèse Veanio, semaine {d['label']}", "", "LES CHIFFRES", *(f"- {x['label']} : {value(x)}" for x in d["numbers"])]
    if d["goals"]:
        parts += ["", "OBJECTIFS DU MOIS", *(f"- {g['label']} : {_goal(g)}" for g in d["goals"])]
    if d["highlights"]:
        parts += ["", "À RETENIR", *(f"- {h['text']}" for h in d["highlights"])]
    b = d["budget"]
    parts += ["", "BUDGET", f"- Dépensé cette semaine : {euros(b['week_cents'])}", f"- Dépensé sur le mois : {euros(b['month_cents'])}" + (f" sur {euros(b['budget_cents'])} prévus" if b["budget_cents"] else "")]
    if d["marketing"]["next"]:
        parts += ["", "PUBLICATIONS À VENIR", *(f"- {c['planned_on'].strftime('%d/%m')} {CHANNELS[c['channel']]} : {c['title']}" for c in d["marketing"]["next"])]
    if d["dev"]["doing"]:
        parts += ["", "DÉVELOPPEMENT EN COURS", *(f"- {t['title']}" for t in d["dev"]["doing"])]
    if d["meeting"]["notes"]:
        parts += ["", "NOTES ET DÉCISIONS", d["meeting"]["notes"]]
    todo = [a for a in d["actions"] if a["status"] != "done"]
    if todo:
        parts += ["", "ACTIONS", *(f"- {a['title']}" + (f" ({a['assignee']})" if a["assignee"] else "") + (f", pour le {a['due_on'].strftime('%d/%m')}" if a["due_on"] else "") for a in todo)]
    return "\n".join(parts)


async def build_week(staff: Staff, week: date) -> dict[str, Any]:
    start, end = _at(week), _at(week + timedelta(days=7))
    before, today, last = _at(week - timedelta(days=7)), _today(), week + timedelta(days=6)
    accounts = await _customers(staff)
    # Mois du dernier jour déjà passé de la semaine : une réunion début janvier regarde encore décembre si besoin.
    ref = min(last, today)
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        cur, prev, month = [await fetch_one(conn, "SELECT * FROM crm_period(:a, :b)", a=a, b=b) for a, b in ((start, end), (before, start), (_at(_month(ref)), _at(_add_months(_month(ref), 1))))]
        expenses, budgets, goals = await _expenses(conn), await _setting(conn, "budgets", {}), await _setting(conn, "goals", {})
        nets = await social.load(conn, min(week - timedelta(days=21), _month(ref)))
        contents = await fetch_all(conn, "SELECT c.*, u.full_name AS assignee FROM pilot_content c LEFT JOIN crm_team() u ON u.user_id = c.assignee_id ORDER BY c.planned_on NULLS LAST, c.created_at")
        dev, actions = await _tasks(conn, "dev"), await _tasks(conn, "action")
        meeting = await fetch_one(conn, "SELECT notes, held_at FROM pilot_meeting WHERE week = :w", w=week)
        team = await fetch_all(conn, "SELECT user_id, full_name FROM crm_team()")
        tickets = await fetch_all(conn, "SELECT id, tenant_name AS name, subject, topic, status, created_at FROM crm_support_tickets()") if await contact.ready(conn) else []
    a, p = account_week(accounts, start, end), account_week(accounts, before, start)
    now = datetime.now(timezone.utc)

    def brief(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return [{"id": str(x["id"]), "name": x["name"], "city": x["city"], "vertical": x["vertical"]} for x in rows]
    risky = sorted((x for x in (enrich(x, now) for x in accounts) if x["health"]["level"] == "risk" and x["lifecycle"] not in ("canceled", "trial_expired")), key=lambda x: x["health"]["score"])
    published = [c for c in contents if c["status"] == "publie" and c["published_at"] and start <= c["published_at"] < end]
    posted = {n: [x for x in v["posts"] if start <= x["posted_at"] < end] for n, v in nets.items()}
    # Une même vidéo peut figurer au calendrier et dans le relevé du réseau : on garde le plus grand des deux comptes par réseau.
    count = sum(max(len(posted.get(ch, [])), sum(1 for c in published if c["channel"] == ch)) for ch in {*posted, *(c["channel"] for c in published)})
    over = [{"label": CATEGORIES[k], "spent_cents": s, "budget_cents": v} for k, v in budgets.items() if (s := spent(expenses, _month(ref), ref, k)) > v]
    d: dict[str, Any] = {
        "ready": True, "week": week, "end": last, "label": week_label(week), "current": week <= today <= last, "today": today,
        "numbers": [
            {"key": "revenue", "label": "CA encaissé", "unit": "eur", "value": int(cur["revenue_cents"]), "previous": int(prev["revenue_cents"])},
            {"key": "mrr", "label": "Revenu mensuel récurrent", "unit": "eur", "value": a["mrr_cents"], "previous": p["mrr_cents"]},
            {"key": "paying", "label": "Abonnés", "unit": None, "value": a["paying"], "previous": p["paying"]},
            {"key": "signups", "label": "Inscriptions", "unit": None, "value": len(a["signups"]), "previous": len(p["signups"])},
            {"key": "conversions", "label": "Nouveaux abonnés", "unit": None, "value": len(a["conversions"]), "previous": len(p["conversions"])},
            {"key": "cancellations", "label": "Résiliations", "unit": None, "value": len(a["cancellations"]), "previous": len(p["cancellations"])},
            {"key": "bookings", "label": "Rendez-vous pris chez nos clients", "unit": None, "value": cur["bookings"], "previous": prev["bookings"]},
            {"key": "sms", "label": "SMS envoyés", "unit": None, "value": cur["sms"], "previous": prev["sms"]}],
        "lists": {
            "signups": brief(a["signups"]), "conversions": brief(a["conversions"]), "cancellations": brief(a["cancellations"]),
            "past_due": brief([x for x in accounts if lifecycle(x, now) == "past_due"]),
            "trials_ending": brief([x for x in accounts if lifecycle(x, now) == "trial" and x.get("trial_ends_at") and now <= x["trial_ends_at"] < now + timedelta(days=7)]),
            "at_risk": [{**b, "reasons": x["health"]["reasons"]} for b, x in zip(brief(risky), risky)][:6],
            "tickets": [_out(t) for t in tickets if t["status"] == "open"], "tickets_received": sum(1 for t in tickets if start <= t["created_at"] < end)},
        "social": [{"network": n, "current": social.span(v["days"], week, last), "previous": social.span(v["days"], week - timedelta(days=7), week - timedelta(days=1)),
                    "posts": len(posted[n]), "top": next(({"caption": x["caption"], "url": x["url"], "views": x["views"]} for x in sorted(posted[n], key=social.score, reverse=True)), None)}
                   for n, v in nets.items()],
        "marketing": {"published": count, "done": [_out(c) for c in published],
                      "late": [_out(c) for c in contents if c["status"] in ("a_faire", "programme") and c["planned_on"] and c["planned_on"] < today],
                      "next": [_out(c) for c in contents if c["status"] != "publie" and c["planned_on"] and today <= c["planned_on"] < today + timedelta(days=10)]},
        "budget": {"week_cents": spent(expenses, week, ref) if ref >= week else 0, "month_cents": spent(expenses, _month(ref), ref), "budget_cents": sum(budgets.values()) or None,
                   "revenue_month_cents": int(month["revenue_cents"]), "over": over,
                   "lines": [{"label": e["label"], "category": CATEGORIES[e["category"]], "amount_cents": e["amount_cents"], "day": x} for e in expenses for x in occurrences(e, week, ref)]},
        "dev": {"done": [_out(t) for t in dev if t["done_at"] and start <= t["done_at"] < end], "doing": [_out(t) for t in dev if t["status"] == "doing"],
                "bugs": [_out(t) for t in dev if t["kind"] == "bug" and t["status"] != "done"], "next": [_out(t) for t in dev if t["status"] == "todo" and t["kind"] != "bug"][:5]},
        "goals": goal_rows(goals, accounts, int(month["revenue_cents"]), nets,
                           sum(1 for c in contents if c["status"] == "publie" and c["published_at"] and c["published_at"] >= _at(_month(ref))), ref) if _month(ref) == _month(today) else [],
        "actions": [_out(t) for t in actions if t["status"] != "done" or t["done_at"] >= start],
        "meeting": {"notes": (meeting or {}).get("notes") or "", "held_at": (meeting or {}).get("held_at")}, "team": [_out(t) for t in team]}
    d["highlights"] = highlights(d)
    return d


def _week(du: date | None) -> date:
    """Semaine demandée ; par défaut, celle qui vient de se terminer jusqu'au mercredi, la semaine en cours ensuite."""
    today = _today()
    w = monday(du or (today - timedelta(days=7) if today.weekday() < 3 else today))
    if w > today or w < date(2024, 1, 1):
        raise api_error(422, "bad_week", "Choisissez la semaine en cours ou une semaine passée.")
    return w


@router.get("/semaine")
async def week(du: date | None = None, staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        if not await social.ready(conn):
            return {"ready": False}
        held = await fetch_all(conn, "SELECT week, held_at FROM pilot_meeting WHERE held_at IS NOT NULL OR coalesce(notes, '') <> '' ORDER BY week DESC LIMIT 12")
    d = await build_week(staff, _week(du))
    return {**d, "text": summary_text(d), "history": held}


class MeetingIn(BaseModel):
    notes: str | None = Field(default=None, max_length=8000)
    held: bool | None = None


@router.put("/semaine/{semaine}")
async def save_meeting(semaine: date, body: MeetingIn, staff: Staff = Depends(support)) -> dict:
    w = _week(semaine)
    async with tx(user_id=staff.user_id) as conn:
        await social.need_ready(conn)
        await execute(
            conn, "INSERT INTO pilot_meeting (week, notes, held_at, updated_by) VALUES (:w, :n, CASE WHEN CAST(:h AS boolean) THEN now() END, :u)"
                  " ON CONFLICT (week) DO UPDATE SET notes = coalesce(excluded.notes, pilot_meeting.notes), updated_by = excluded.updated_by, updated_at = now(),"
                  " held_at = CASE WHEN CAST(:h AS boolean) IS NULL THEN pilot_meeting.held_at WHEN CAST(:h AS boolean) THEN coalesce(pilot_meeting.held_at, now()) END",
            w=w, n=body.notes, h=body.held, u=staff.user_id)
    return {"ok": True}


@router.post("/semaine/{semaine}/envoyer", dependencies=[Depends(limit("week_mail", 6, 3600))])
async def send_week(semaine: date, background: BackgroundTasks, staff: Staff = Depends(support)) -> dict:
    """Envoie la synthèse par e-mail à chaque membre actif de l'équipe."""
    d = await build_week(staff, _week(semaine))
    async with tx(user_id=staff.user_id) as conn:
        team = await fetch_all(conn, "SELECT email FROM crm_team()")
    text = summary_text(d) + f"\n\nOuvrir la synthèse : {get_settings().public_base_url.rstrip('/')}/crm/reunion?du={d['week'].isoformat()}"
    for t in team:
        background.add_task(account_mail.send, t["email"], f"Synthèse Veanio, semaine {d['label']}", text)
    await _audit(staff, "week_sent", None, {"week": d["week"].isoformat(), "recipients": len(team)})
    return {"sent": len(team)}


# ----------------------------------------------------------------------------- tableau de bord

@router.get("/aujourdhui")
async def today(staff: Staff = Depends(viewer)) -> dict:
    """Bandeau du tableau de bord : ce qui attend l'équipe et les objectifs du mois."""
    d = _today()
    accounts = await _customers(staff)
    async with tx(user_id=staff.user_id) as conn:
        if not await social.ready(conn):
            return {"ready": False}
        month = await fetch_one(conn, "SELECT * FROM crm_period(:a, :b)", a=_at(_month(d)), b=_at(d + timedelta(days=1)))
        goals = await _setting(conn, "goals", {})
        nets = await social.load(conn, _month(d) - timedelta(days=40))
        n = await fetch_one(
            conn, "SELECT (SELECT count(*) FROM pilot_content WHERE status IN ('a_faire', 'programme') AND planned_on <= :d)::int AS contents,"
                  " (SELECT count(*) FROM pilot_task WHERE area = 'action' AND status <> 'done')::int AS actions,"
                  " (SELECT count(*) FROM pilot_task WHERE area = 'dev' AND kind = 'bug' AND status <> 'done')::int AS bugs,"
                  " (SELECT count(*) FROM pilot_content WHERE status = 'publie' AND published_at >= :m)::int AS published", d=d, m=_at(_month(d)))
        waiting = await fetch_one(conn, "SELECT count(*)::int AS n FROM crm_support_tickets() WHERE status = 'open'") if await contact.ready(conn) else {"n": 0}
    return {"ready": True, "tickets": waiting["n"], "contents": n["contents"], "actions": n["actions"], "bugs": n["bugs"], "goal_values": goals,
            "goals": goal_rows(goals, accounts, int(month["revenue_cents"]), nets, n["published"], d)}
