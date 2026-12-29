"""Coût de l'IA et crédit restant, pour l'équipe (back-office).

Les fournisseurs ne donnent pas le solde prépayé à un autre logiciel. Veanio compte donc chaque dépense (table `ai_spend`, sans
entreprise ni personne) et la retire du solde que l'équipe relève chez le fournisseur. C'est une estimation, et c'est dit : ce qui est
dépensé ailleurs avec la même clé n'est pas vu, et un appel coupé avant la réponse peut être facturé sans être compté.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..brain import router as brain
from ..config import get_settings
from ..db import fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from . import lots
from .crm import _audit
from .pilotage import _save_setting, _setting, _today

router = APIRouter(prefix="/api/crm/ia", tags=["back-office"])
viewer, admin = (require_staff(r) for r in ("viewer", "admin"))

DAYS, PACE = 30, 14                 # jours affichés ; jours pris en compte pour le rythme
KEY = "ia_credit"                   # pilot_setting : {"claude": {"usd": 5.0, "at": "…", "before": 0.0123}}
BILLING = {"claude": "https://platform.claude.com/spending/billing", "openai": "https://platform.openai.com/settings/organization/billing/overview", "autre": None}


def credit(kept: dict | None, total: float, pace: float | None, refusal: tuple[str, datetime] | None, ok_at: datetime | None) -> dict[str, Any]:
    """Le crédit d'un fournisseur. `before` est la dépense déjà comptée quand le solde a été relevé : seule la suite est retirée."""
    at = datetime.fromisoformat(kept["at"]) if kept else None
    # Un refus ne compte plus dès qu'une réponse est arrivée ; faute de crédit, dès que le solde a été relevé de nouveau.
    kind, when = refusal or (None, None)
    if kind and ((ok_at and when <= ok_at) or (kind == "credit" and at and when <= at)):
        kind = None
    used = max(0.0, total - kept["before"]) if kept else None
    left = max(0.0, kept["usd"] - used) if kept else None
    days = int(left / pace) if left and pace else None
    if kind == "credit" or (kept and left <= 0):
        level = "vide"
    elif not kept:
        level = "inconnu"
    else:
        level = "bas" if left <= kept["usd"] * 0.2 or (days is not None and days < 7) else "ok"
    return {"amount_usd": kept["usd"] if kept else None, "at": at, "used_usd": used, "left_usd": left, "level": level, "refusal": {"kind": kind, "at": when} if kind else None, "days_left": days}


def pace_of(rows: list[dict[str, Any]], today: date) -> float | None:
    """Dépense moyenne par jour, sur deux semaines au plus. Rien à dire avant trois jours d'utilisation."""
    spent = {r["day"] for r in rows if r["cost_usd"] > 0}
    if len(spent) < 3:
        return None
    first = max(min(spent), today - timedelta(days=PACE - 1))
    total = sum(float(r["cost_usd"]) for r in rows if r["day"] >= first)
    return total / ((today - first).days + 1) or None


@router.get("")
async def costs(staff: Staff = Depends(viewer)) -> dict:
    today, s = _today(), get_settings()
    month = today.replace(day=1)
    before = (month - timedelta(days=1)).replace(day=1)
    async with tx(user_id=staff.user_id) as conn:
        if not await lots.ready54(conn):
            return {"ready": False}
        rows = await fetch_all(conn, "SELECT * FROM ai_spend WHERE day >= :d ORDER BY day", d=min(before, today - timedelta(days=DAYS - 1)))
        totals = {r["provider"]: r for r in await fetch_all(conn, "SELECT split_part(model, ':', 1) AS provider, sum(cost_usd)::float8 AS cost, max(last_ok_at) AS ok_at,"
                                                                  " max(last_refused_at) AS refused_at, (array_agg(last_refusal ORDER BY last_refused_at DESC) FILTER (WHERE last_refused_at IS NOT NULL))[1] AS refusal"
                                                                  " FROM ai_spend GROUP BY 1")}
        kept = await _setting(conn, KEY, {})
    known = {m.key: m for m in brain.configured()}
    ready = {m.provider for m in known.values()}
    now, last = [r for r in rows if r["day"] >= month], [r for r in rows if before <= r["day"] < month]

    def add(some: list[dict[str, Any]], key: str) -> float | int:
        n = sum(r[key] for r in some)
        return float(n) if key == "cost_usd" else int(n)
    by_day = {d: [r for r in rows if r["day"] == d] for d in (today - timedelta(days=DAYS - 1 - i) for i in range(DAYS))}
    models = []
    for key in sorted({r["model"] for r in now} | set(known)):
        mine, (provider, _, name) = [r for r in now if r["model"] == key], key.partition(":")
        models.append({"key": key, "name": name, "provider": brain.PROVIDERS.get(provider, (provider, ""))[0], "free": provider == "local", "active": key in known or provider == "local",
                       "usd_in": known[key].usd_in if key in known else None, "usd_out": known[key].usd_out if key in known else None,
                       **{k: add(mine, k) for k in ("questions", "failed", "unpriced", "tokens_in", "tokens_out", "cost_usd")}})
    models.sort(key=lambda m: (-m["cost_usd"], -m["questions"], m["name"]))
    credits = []
    for p in ("claude", "openai", "autre"):
        t = totals.get(p)
        if p in ready or p in kept or t:
            pace = pace_of([r for r in rows if r["model"].startswith(f"{p}:")], today)
            credits.append({"provider": p, "label": brain.PROVIDERS[p][0], "configured": p in ready, "url": BILLING[p],
                            **credit(kept.get(p), t["cost"] if t else 0.0, pace, (t["refusal"], t["refused_at"]) if t and t["refusal"] else None, t["ok_at"] if t else None)})
    asked = add(now, "questions")
    paid = sum(r["questions"] for r in now if r["cost_usd"] > 0)
    return {"ready": True, "today": today, "configured": bool(ready), "cost_today_usd": add(by_day[today], "cost_usd"), "questions_today": add(by_day[today], "questions"),
            "cost_month_usd": add(now, "cost_usd"), "cost_previous_usd": add(last, "cost_usd"), "questions_month": asked, "failed_month": add(now, "failed"), "unpriced_month": add(now, "unpriced"),
            "per_question_usd": add(now, "cost_usd") / paid if paid else None, "days": [{"day": d, "cost_usd": add(r, "cost_usd"), "questions": add(r, "questions")} for d, r in by_day.items()],
            "models": models, "credits": credits, "limit_usd": s.ai_monthly_usd, "limit_questions": s.ai_monthly_questions, "prices_on": brain.PRICES_ON}


class BalanceIn(BaseModel):
    provider: Literal["claude", "openai", "autre"]
    usd: float | None = Field(ge=0, le=100_000, allow_inf_nan=False)   # vide : ne plus suivre ce solde


@router.put("/solde")
async def save_balance(body: BalanceIn, staff: Staff = Depends(admin)) -> dict:
    """Le solde lu chez le fournisseur, à l'instant. Ce qui a été dépensé avant est déjà dedans."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need54(conn)
        kept = await _setting(conn, KEY, {})
        if body.usd is None:
            kept.pop(body.provider, None)
        else:
            total = await fetch_one(conn, "SELECT coalesce(sum(cost_usd), 0)::float8 AS n FROM ai_spend WHERE split_part(model, ':', 1) = :p", p=body.provider)
            kept[body.provider] = {"usd": round(body.usd, 2), "at": datetime.now(timezone.utc).isoformat(), "before": total["n"]}
        await _save_setting(conn, KEY, kept)
    await _audit(staff, "ia.balance", data={"provider": body.provider, "usd": body.usd})
    return {"ok": True}
