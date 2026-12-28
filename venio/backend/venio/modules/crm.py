"""Back-office interne (CRM Veanio) : suivi des comptes clients de Veanio.

Réservé à l'équipe Veanio (table staff_member, rôles viewer < support < admin < owner) :
- tableau de bord : MRR, CA encaissé, essais, conversions, résiliations, taux d'attrition, fidélité moyenne ;
- liste des comptes avec santé du compte (risque de résiliation) et filtres ;
- fiche détaillée : abonnement, utilisation, consommation SMS / emails, comparaison avec la moyenne Veanio,
  accès (membres, sessions, suspension), notes et historique, gestes commerciaux, résiliation ;
- équipe : qui a accès au back-office, avec quel rôle ; journal de toutes les actions de l'équipe.

Les données d'un compte sont lues dans le contexte RLS de ce compte, après vérification du rôle par l'API ;
les vues transverses passent par les fonctions crm_accounts() et crm_monthly() (migration 0017).
"""
from __future__ import annotations

import asyncio
import csv
import io
import logging
import statistics
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response
from pydantic import BaseModel, EmailStr, Field

from ..billing.service import EXTRA_PERIOD
from ..billing.stripe_api import BillingNotConfigured, StripeError, request as stripe
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import STAFF_LEVEL, Staff, current_staff, require_staff
from ..errors import api_error
from . import lots

router = APIRouter(prefix="/api/crm", tags=["back-office"])

viewer, support, admin, owner = (require_staff(r) for r in ("viewer", "support", "admin", "owner"))

DAYS_PER_MONTH = 30.44
PAYING = ("active", "past_due")
STAGES = ("auto", "onboarding", "actif", "a_risque", "vip", "perdu")
CANCEL_REASONS = {
    "too_expensive": "Trop cher", "missing_features": "Fonctionnalités manquantes", "switched_service": "Passé à un concurrent",
    "unused": "N'utilise pas l'outil", "customer_service": "Service client", "too_complex": "Trop compliqué",
    "low_quality": "Qualité insuffisante", "cessation": "Cessation d'activité", "other": "Autre",
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(v: Any) -> Any:
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, UUID):
        return str(v)
    return v


def _month(d: date | datetime) -> date:
    return date(d.year, d.month, 1)


def _add_months(d: date, n: int) -> date:
    m = d.month - 1 + n
    return date(d.year + m // 12, m % 12 + 1, 1)


def monthly_cents(a: dict[str, Any]) -> int:
    """Valeur mensuelle de l'abonnement (annuel ramené au mois)."""
    if a.get("monthly_cents") is None:
        return 0
    return round(a["yearly_cents"] / 12) if a.get("billing_interval") == "year" else a["monthly_cents"]


def lifecycle(a: dict[str, Any], now: datetime | None = None) -> str:
    now = now or _now()
    st = a.get("sub_status")
    if st is None:
        return "none"
    if st == "trialing":
        if a.get("trial_ends_at") and a["trial_ends_at"] < now and not a.get("current_period_end"):
            return "trial_expired"
        return "trial"
    if st in PAYING and a.get("cancel_at_period_end"):
        return "canceling"
    if st == "active":
        return "active"
    if st in ("past_due", "unpaid"):
        return "past_due"
    if st == "canceled":
        return "canceled"
    return "incomplete"


def tenure_months(a: dict[str, Any], now: datetime | None = None) -> float | None:
    """Ancienneté payante : de la mise en service à la résiliation (ou à aujourd'hui)."""
    if not a.get("started_at"):
        return None
    end = a.get("canceled_at") or now or _now()
    return max(0.0, (end - a["started_at"]).total_seconds() / 86400 / DAYS_PER_MONTH)


def health(a: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    """Santé du compte (0-100) et raisons lisibles : sert à repérer les comptes à risque de résiliation."""
    now = now or _now()
    life = lifecycle(a, now)
    if life in ("canceled", "none"):
        return {"score": None, "level": "inactive", "reasons": []}
    score, reasons = 100, []
    last = a.get("last_login_at")
    if not last or (now - last).days > 30:
        score -= 30; reasons.append("Aucune connexion depuis plus de 30 jours")
    elif (now - last).days > 14:
        score -= 15; reasons.append("Pas de connexion depuis 2 semaines")
    if not a.get("bookings_30d"):
        score -= 25; reasons.append("Aucun rendez-vous sur 30 jours")
    elif a.get("bookings_prev_30d") and a["bookings_30d"] < a["bookings_prev_30d"] * 0.5:
        score -= 15; reasons.append("Rendez-vous en baisse de plus de moitié")
    if life == "past_due":
        score -= 25; reasons.append("Paiement en échec")
    if life == "canceling":
        score -= 40; reasons.append("Résiliation programmée")
    if life == "trial_expired":
        score -= 30; reasons.append("Essai terminé sans abonnement")
    elif life == "trial" and a.get("trial_ends_at") and (a["trial_ends_at"] - now).days <= 3:
        score -= 10; reasons.append("Fin d'essai dans moins de 3 jours")
    score = max(0, score)
    return {"score": score, "level": "good" if score >= 70 else "watch" if score >= 40 else "risk", "reasons": reasons}


def stage_of(a: dict[str, Any], h: dict[str, Any], life: str) -> str:
    if a.get("crm_stage") and a["crm_stage"] != "auto":
        return a["crm_stage"]
    if life in ("canceled", "trial_expired"):
        return "perdu"
    if life == "trial":
        return "onboarding"
    if h["level"] == "risk" or life in ("canceling", "past_due"):
        return "a_risque"
    return "actif"


def enrich(a: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    now = now or _now()
    life = lifecycle(a, now)
    h = health(a, now)
    out = {k: _iso(v) for k, v in a.items()}
    out.update(
        lifecycle=life, paying=a.get("sub_status") in PAYING, mrr_cents=monthly_cents(a) if a.get("sub_status") in PAYING else 0,
        price_cents=monthly_cents(a), tenure_months=round(tenure_months(a, now) or 0, 1) if a.get("started_at") else None,
        health=h, stage=stage_of(a, h, life), cancel_reason_label=CANCEL_REASONS.get(a.get("cancel_reason") or "", a.get("cancel_reason")),
        account_age_days=(now - a["created_at"]).days,
    )
    return out


def _avg(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 1) if values else None


def benchmarks(accounts: list[dict[str, Any]], now: datetime | None = None) -> dict[str, Any]:
    """Moyennes Veanio servant de référence dans chaque fiche (calculées sur les comptes payants)."""
    now = now or _now()
    paying = [a for a in accounts if a.get("sub_status") in PAYING]
    ever = [tenure_months(a, now) for a in accounts if a.get("started_at")]
    ever = [t for t in ever if t is not None]
    return {
        "paying_accounts": len(paying),
        "avg_tenure_months": _avg(ever),
        "median_tenure_months": round(statistics.median(ever), 1) if ever else None,
        "avg_bookings_30d": _avg([a["bookings_30d"] for a in paying]),
        "avg_sms_month": _avg([a["sms_month"] for a in paying]),
        "avg_sms_credits_month": _avg([a["sms_credits_month"] for a in paying]),
        "avg_emails_month": _avg([a["emails_month"] for a in paying]),
        "avg_revenue_cents": round(sum(a["revenue_cents"] for a in accounts if a.get("started_at")) / len(ever)) if ever else None,
        "arpa_cents": round(sum(monthly_cents(a) for a in paying) / len(paying)) if paying else None,
    }


def overview_metrics(accounts: list[dict[str, Any]], monthly: list[dict[str, Any]], now: datetime | None = None,
                     months: int = 12) -> dict[str, Any]:
    """Indicateurs du tableau de bord. Calcul pur (testé sans base de données)."""
    now = now or _now()
    paying = [a for a in accounts if a.get("sub_status") in PAYING]
    mrr = sum(monthly_cents(a) for a in paying)
    since30 = now - timedelta(days=30)
    canceled_30 = [a for a in accounts if a.get("canceled_at") and a["canceled_at"] >= since30]
    started_30 = [a for a in accounts if a.get("started_at") and a["started_at"] >= since30]
    base = len(paying) + len(canceled_30) - len(started_30)
    churn_30 = len(canceled_30) / base if base > 0 else None
    lost_mrr = sum(monthly_cents(a) for a in canceled_30)
    trials = [a for a in accounts if lifecycle(a, now) == "trial"]
    ended_trials = [a for a in accounts if a.get("started_at") or lifecycle(a, now) in ("trial_expired",)
                    or (a.get("sub_status") == "canceled")]
    converted = [a for a in ended_trials if a.get("started_at")]
    bench = benchmarks(accounts, now)
    arpa = bench["arpa_cents"]
    lifetime = (1 / churn_30) if churn_30 else None
    revenue_total = sum(a["revenue_cents"] for a in accounts)

    # Séries mensuelles
    first = _add_months(_month(now), -(months - 1))
    by_month: dict[date, dict[str, Any]] = {}
    for i in range(months):
        m = _add_months(first, i)
        end = datetime(*(_add_months(m, 1).timetuple()[:3]), tzinfo=timezone.utc)
        alive = [a for a in accounts if a.get("started_at") and a["started_at"] < end
                 and (not a.get("canceled_at") or a["canceled_at"] >= end)]
        by_month[m] = {
            "month": m.isoformat(), "signups": 0, "conversions": 0, "cancellations": 0, "lost_mrr_cents": 0,
            "paying_end": len(alive), "mrr_cents": sum(monthly_cents(a) for a in alive),
            "revenue_cents": 0, "bookings": 0, "sms": 0, "sms_credits": 0, "emails": 0,
        }
    for a in accounts:
        for key, field in (("signups", "created_at"), ("conversions", "started_at"), ("cancellations", "canceled_at")):
            if a.get(field) and _month(a[field]) in by_month:
                by_month[_month(a[field])][key] += 1
                if key == "cancellations":
                    by_month[_month(a[field])]["lost_mrr_cents"] += monthly_cents(a)
    for r in monthly:
        if r["month"] in by_month:
            row = by_month[r["month"]]
            for k in ("revenue_cents", "bookings", "sms", "sms_credits", "emails"):
                row[k] += int(r[k])
    series = list(by_month.values())
    this_month = series[-1] if series else None

    reasons: dict[str, int] = {}
    for a in accounts:
        if a.get("canceled_at") or a.get("cancel_at_period_end"):
            label = CANCEL_REASONS.get(a.get("cancel_reason") or "", a.get("cancel_reason") or "Non renseigné")
            reasons[label] = reasons.get(label, 0) + 1
    states: dict[str, int] = {}
    for a in accounts:
        states[lifecycle(a, now)] = states.get(lifecycle(a, now), 0) + 1

    return {
        "kpis": {
            "accounts": len(accounts), "paying": len(paying), "trials": len(trials),
            "mrr_cents": mrr, "arr_cents": mrr * 12, "arpa_cents": arpa,
            "revenue_total_cents": revenue_total,
            "revenue_month_cents": this_month["revenue_cents"] if this_month else 0,
            "cancellations_30d": len(canceled_30), "lost_mrr_30d_cents": lost_mrr,
            "churn_rate_30d": round(churn_30, 4) if churn_30 is not None else None,
            "conversion_rate": round(len(converted) / len(ended_trials), 4) if ended_trials else None,
            "avg_tenure_months": bench["avg_tenure_months"], "median_tenure_months": bench["median_tenure_months"],
            "expected_lifetime_months": round(lifetime, 1) if lifetime else None,
            "ltv_cents": round(arpa * lifetime) if arpa and lifetime else None,
            "canceling": sum(1 for a in accounts if lifecycle(a, now) == "canceling"),
            "past_due": sum(1 for a in accounts if lifecycle(a, now) == "past_due"),
            "sms_month": this_month["sms"] if this_month else 0,
            "sms_credits_month": this_month["sms_credits"] if this_month else 0,
            "emails_month": this_month["emails"] if this_month else 0,
        },
        "series": series,
        "cancel_reasons": sorted(([k, v] for k, v in reasons.items()), key=lambda x: -x[1]),
        "states": states,
        "benchmarks": bench,
    }


# ----------------------------------------------------------------------------- accès aux données

async def _accounts(staff: Staff) -> list[dict[str, Any]]:
    async with tx(user_id=staff.user_id) as conn:
        return await fetch_all(conn, "SELECT * FROM crm_accounts()")


async def _internal(staff: Staff) -> set[UUID]:
    """Comptes qui ne sont pas des clients : salon de démonstration des vendeurs, espaces de l'équipe Veanio."""
    async with tx(user_id=staff.user_id) as conn:
        if not await lots.ready45(conn):
            return set()
        return {r["id"] for r in await fetch_all(conn, "SELECT id FROM crm_internal_accounts()")}


async def _customers(staff: Staff) -> list[dict[str, Any]]:
    """Comptes sans ceux de l'équipe : la base de tous les indicateurs."""
    internal = await _internal(staff)
    return [a for a in await _accounts(staff) if a["id"] not in internal]


async def _phones(staff: Staff) -> dict[UUID, str]:
    """Téléphone laissé à l'inscription, pour appeler depuis la liste des comptes."""
    async with tx(user_id=staff.user_id) as conn:
        if not await lots.ready45(conn):
            return {}
        return {r["tenant_id"]: r["phone"] for r in await fetch_all(conn, "SELECT tenant_id, phone FROM site_contact WHERE tenant_id IS NOT NULL AND phone IS NOT NULL")}


async def _monthly(staff: Staff, since: date) -> list[dict[str, Any]]:
    async with tx(user_id=staff.user_id) as conn:
        return await fetch_all(conn, "SELECT * FROM crm_monthly(:d)", d=since)


async def _audit(staff: Staff, action: str, tenant_id: UUID | None = None, data: dict | None = None) -> None:
    async with tx(user_id=staff.user_id) as conn:
        await execute(conn, "INSERT INTO staff_audit (actor_user_id, action, target_tenant_id, data) VALUES (:u, :a, :t, CAST(:d AS jsonb))",
                      u=staff.user_id, a=action, t=tenant_id, d=j(data or {}))


async def _account_or_404(staff: Staff, tenant_id: UUID) -> dict[str, Any]:
    for a in await _accounts(staff):
        if a["id"] == tenant_id:
            return a
    raise api_error(404, "not_found", "Compte introuvable.")


def _staff_out(staff: Staff) -> dict[str, Any]:
    lvl = STAFF_LEVEL[staff.role]
    return {"user_id": str(staff.user_id), "email": staff.email, "full_name": staff.full_name, "role": staff.role,
            "can": {"edit": lvl >= 2, "manage_access": lvl >= 3, "manage_staff": lvl >= 3, "grant_owner": lvl >= 4}}


# ----------------------------------------------------------------------------- lecture

@router.get("/me")
async def me(staff: Staff = Depends(current_staff)) -> dict:
    return _staff_out(staff)


@router.get("/overview")
async def overview(months: int = Query(default=12, ge=3, le=36), staff: Staff = Depends(viewer)) -> dict:
    now = _now()
    accounts, internal = await _customers(staff), await _internal(staff)
    monthly = [r for r in await _monthly(staff, _add_months(_month(now), -(months - 1))) if r["tenant_id"] not in internal]
    data = overview_metrics(accounts, monthly, now, months)
    enriched = [enrich(a, now) for a in accounts]
    data["at_risk"] = sorted([a for a in enriched if a["health"]["level"] in ("risk", "watch") and a["lifecycle"] not in ("canceled", "trial_expired")],
                             key=lambda a: a["health"]["score"] if a["health"]["score"] is not None else 999)[:8]
    data["recent_cancellations"] = sorted([a for a in enriched if a.get("canceled_at")], key=lambda a: a["canceled_at"], reverse=True)[:6]
    data["follow_ups"] = sorted([a for a in enriched if a.get("next_action_at")], key=lambda a: a["next_action_at"])[:8]
    return data


@router.get("/accounts")
async def accounts(staff: Staff = Depends(viewer)) -> dict:
    now = _now()
    rows, internal, phones = await _accounts(staff), await _internal(staff), await _phones(staff)
    return {"accounts": [{**enrich(a, now), "internal": a["id"] in internal, "owner_phone": phones.get(a["id"])} for a in rows],
            "benchmarks": benchmarks([a for a in rows if a["id"] not in internal], now)}


@router.get("/accounts.csv")
async def accounts_csv(staff: Staff = Depends(viewer)) -> Response:
    now = _now()
    rows = [enrich(a, now) for a in await _customers(staff)]
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["Entreprise", "Adresse page", "Activité", "Ville", "Contact", "Email", "Offre", "État", "Étape",
                "Prix mensuel (€)", "MRR (€)", "CA encaissé (€)", "Créé le", "Client depuis", "Résilié le", "Motif",
                "Ancienneté (mois)", "RDV 30 j", "SMS du mois", "Crédits SMS du mois", "Emails du mois", "Santé", "Chargé de compte"])
    for a in rows:
        w.writerow([a["name"], a["slug"], a["vertical"], a["city"] or "", a["owner_name"] or "", a["owner_email"] or "",
                    a["plan_name"] or "", a["lifecycle"], a["stage"], a["price_cents"] / 100, a["mrr_cents"] / 100,
                    a["revenue_cents"] / 100, (a["created_at"] or "")[:10], (a["started_at"] or "")[:10],
                    (a["canceled_at"] or "")[:10], a["cancel_reason_label"] or "", a["tenure_months"] or "",
                    a["bookings_30d"], a["sms_month"], a["sms_credits_month"], a["emails_month"],
                    a["health"]["score"] if a["health"]["score"] is not None else "", a["crm_owner_name"] or ""])
    await _audit(staff, "export_csv", data={"rows": len(rows)})
    return Response("﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="venio-comptes.csv"'})


@router.get("/accounts/{tenant_id}")
async def account_detail(tenant_id: UUID, staff: Staff = Depends(viewer)) -> dict:
    now = _now()
    rows = await _accounts(staff)
    raw = next((a for a in rows if a["id"] == tenant_id), None)
    if not raw:
        raise api_error(404, "not_found", "Compte introuvable.")
    since = _add_months(_month(now), -11)
    monthly = [r for r in await _monthly(staff, since) if r["tenant_id"] == tenant_id]
    by_month = {r["month"]: r for r in monthly}
    series = []
    for i in range(12):
        m = _add_months(since, i)
        r = by_month.get(m, {})
        series.append({"month": m.isoformat(), **{k: int(r.get(k, 0)) for k in ("bookings", "sms", "sms_credits", "emails", "revenue_cents")}})

    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        tenant = await fetch_one(conn, "SELECT id, slug, name, vertical, city, postal_code, status, notification_email,"
                                       " directory_listed, created_at, timezone FROM tenant WHERE id = :t", t=tenant_id)
        members = await fetch_all(
            conn,
            "SELECT u.id, u.full_name, u.email, m.role, m.created_at, u.last_login_at, u.email_verified_at,"
            " (SELECT count(*) FROM user_session s WHERE s.user_id = u.id AND s.expires_at > now())::int AS sessions"
            " FROM membership m JOIN app_user u ON u.id = m.user_id WHERE m.tenant_id = :t"
            " ORDER BY (m.role = 'owner') DESC, m.created_at", t=tenant_id)
        sub = await fetch_one(conn, "SELECT s.status, s.billing_interval, s.trial_ends_at, s.current_period_end,"
                                    " s.cancel_at_period_end, s.past_due_since, s.started_at, s.canceled_at, s.cancel_reason,"
                                    " s.cancel_comment, s.stripe_customer_id IS NOT NULL AS has_stripe, p.name AS plan_name"
                                    " FROM subscription s JOIN plan p ON p.id = s.plan_id")
        grants = await fetch_all(conn, "SELECT credits, source, amount_cents, created_at FROM sms_credit_grant ORDER BY created_at DESC LIMIT 50")
        payments = await fetch_all(conn, "SELECT kind, amount_cents, paid_at FROM billing_payment ORDER BY paid_at DESC LIMIT 50")
        notes = await fetch_all(conn, "SELECT n.id, n.kind, n.body, n.created_at, u.full_name AS author FROM crm_note n"
                                      " LEFT JOIN app_user u ON u.id = n.author_id ORDER BY n.created_at DESC LIMIT 200")
        usage = await fetch_one(
            conn,
            "SELECT (SELECT count(*) FROM service WHERE is_active)::int AS services,"
            " (SELECT count(*) FROM resource)::int AS resources,"
            " (SELECT count(*) FROM case_file)::int AS case_files,"
            " (SELECT count(*) FROM contact)::int AS contacts,"
            " (SELECT count(*) FROM booking WHERE status = 'cancelled')::int AS cancelled_bookings,"
            " (SELECT count(*) FROM booking WHERE status = 'no_show')::int AS no_shows,"
            " (SELECT count(*) FROM analytics_event WHERE type = 'page_view' AND occurred_at >= now() - interval '30 days')::int AS page_views_30d,"
            " (SELECT count(*) FROM call WHERE created_at >= now() - interval '30 days')::int AS calls_30d,"
            " (SELECT count(*) FROM missed_call_recovery WHERE decision = 'sent' AND created_at >= now() - interval '30 days')::int AS recoveries_30d,"
            " (SELECT max(created_at) FROM booking) AS last_booking_at,"
            " (SELECT enabled FROM missed_call_settings) AS missed_calls_enabled")
        notif = await fetch_all(
            conn,
            "SELECT channel, template_key, status, count(*)::int AS n FROM notification"
            " WHERE created_at >= date_trunc('month', now()) - interval '2 months' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3")
        failures = await fetch_all(
            conn, "SELECT channel, template_key, last_error, created_at FROM notification WHERE status = 'failed'"
                  " ORDER BY created_at DESC LIMIT 10")
        sms_left = await fetch_one(
            conn, "SELECT (SELECT value FROM usage_counter WHERE key = 'sms_credits_extra' AND period = :p) AS extra,"
                  " (SELECT (e.value)::int FROM plan_entitlement e JOIN subscription s ON s.plan_id = e.plan_id"
                  "   WHERE e.key = 'limit.sms_credits_per_month') AS included",
            p=date.fromisoformat(EXTRA_PERIOD))
    async with tx(user_id=staff.user_id) as conn:
        history = await fetch_all(
            conn, "SELECT a.action, a.data, a.created_at, u.full_name AS actor FROM staff_audit a"
                  " LEFT JOIN app_user u ON u.id = a.actor_user_id WHERE a.target_tenant_id = :t AND a.action <> 'view'"
                  " ORDER BY a.created_at DESC LIMIT 100", t=tenant_id)
        staff_list = await fetch_all(conn, "SELECT s.user_id, u.full_name FROM staff_member s JOIN app_user u ON u.id = s.user_id"
                                           " WHERE s.active AND s.role <> 'viewer' ORDER BY u.full_name")
    await _audit(staff, "view", tenant_id)

    account = enrich(raw, now)
    bench = benchmarks(rows, now)

    def compare(value: float | None, avg: float | None) -> dict[str, Any]:
        return {"value": value, "avg": avg, "ratio": round(value / avg, 2) if value is not None and avg else None}

    included = (sms_left or {}).get("included") or 0
    return {
        "account": account,
        "tenant": {k: _iso(v) for k, v in tenant.items()},
        "subscription": {k: _iso(v) for k, v in sub.items()} if sub else None,
        "members": [{k: _iso(v) for k, v in m.items()} for m in members],
        "usage": {k: _iso(v) for k, v in (usage or {}).items()},
        "sms": {"included_per_month": included, "used_this_month": raw["sms_credits_month"],
                "left_this_month": max(0, included - raw["sms_credits_month"]), "extra_balance": (sms_left or {}).get("extra") or 0},
        "notifications": notif,
        "failures": [{k: _iso(v) for k, v in f.items()} for f in failures],
        "series": series,
        "credit_grants": [{k: _iso(v) for k, v in g.items()} for g in grants],
        "payments": [{k: _iso(v) for k, v in p.items()} for p in payments],
        "notes": [{k: _iso(v) for k, v in n.items()} for n in notes],
        "history": [{k: _iso(v) for k, v in h.items()} for h in history],
        "staff": [{"user_id": str(s["user_id"]), "full_name": s["full_name"]} for s in staff_list],
        "comparison": {
            "tenure_months": compare(account["tenure_months"], bench["avg_tenure_months"]),
            "bookings_30d": compare(raw["bookings_30d"], bench["avg_bookings_30d"]),
            "sms_month": compare(raw["sms_month"], bench["avg_sms_month"]),
            "emails_month": compare(raw["emails_month"], bench["avg_emails_month"]),
            "revenue_cents": compare(raw["revenue_cents"], bench["avg_revenue_cents"]),
        },
        "benchmarks": bench,
        "cancel_reasons": CANCEL_REASONS,
    }


# ----------------------------------------------------------------------------- fiche CRM, notes

class CrmIn(BaseModel):
    stage: Literal["auto", "onboarding", "actif", "a_risque", "vip", "perdu"] | None = None
    owner_user_id: UUID | None = None
    clear_owner: bool = False
    tags: list[str] | None = Field(default=None, max_length=12)
    phone: str | None = Field(default=None, max_length=30)
    next_action: str | None = Field(default=None, max_length=200)
    next_action_at: date | None = None
    clear_next_action: bool = False


@router.patch("/accounts/{tenant_id}/crm")
async def update_crm(tenant_id: UUID, body: CrmIn, staff: Staff = Depends(support)) -> dict:
    await _account_or_404(staff, tenant_id)
    if body.owner_user_id:
        async with tx() as conn:
            if not await fetch_one(conn, "SELECT 1 FROM staff_member WHERE user_id = :u AND active", u=body.owner_user_id):
                raise api_error(422, "invalid_owner", "Le chargé de compte doit faire partie de l'équipe Veanio.")
    tags = [t.strip()[:30] for t in body.tags if t.strip()] if body.tags is not None else None
    changes = body.model_dump(exclude_none=True, mode="json")
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        await execute(conn, "INSERT INTO crm_account (tenant_id) VALUES (:t) ON CONFLICT DO NOTHING", t=tenant_id)
        await execute(
            conn,
            "UPDATE crm_account SET stage = COALESCE(:stage, stage),"
            " owner_user_id = CASE WHEN :clear_owner THEN NULL ELSE COALESCE(:owner, owner_user_id) END,"
            " tags = COALESCE(CAST(:tags AS text[]), tags), phone = COALESCE(:phone, phone),"
            " next_action = CASE WHEN :clear_next THEN NULL ELSE COALESCE(:na, next_action) END,"
            " next_action_at = CASE WHEN :clear_next THEN NULL ELSE COALESCE(:nat, next_action_at) END,"
            " updated_at = now() WHERE tenant_id = :t",
            stage=body.stage, clear_owner=body.clear_owner, owner=body.owner_user_id, tags=tags,
            phone=body.phone.strip() if body.phone is not None else None, clear_next=body.clear_next_action,
            na=body.next_action.strip() if body.next_action else None, nat=body.next_action_at, t=tenant_id)
    await _audit(staff, "crm_update", tenant_id, changes)
    return {"ok": True}


class NoteIn(BaseModel):
    kind: Literal["note", "appel", "email", "rdv", "resiliation", "geste", "acces"] = "note"
    body: str = Field(min_length=1, max_length=5000)


@router.post("/accounts/{tenant_id}/notes", status_code=201)
async def add_note(tenant_id: UUID, body: NoteIn, staff: Staff = Depends(support)) -> dict:
    await _account_or_404(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        row = await fetch_one(conn, "INSERT INTO crm_note (tenant_id, author_id, kind, body) VALUES (:t, :u, :k, :b) RETURNING id",
                              t=tenant_id, u=staff.user_id, k=body.kind, b=body.body.strip())
    await _audit(staff, "note_add", tenant_id, {"kind": body.kind})
    return {"id": str(row["id"])}


@router.delete("/accounts/{tenant_id}/notes/{note_id}")
async def delete_note(tenant_id: UUID, note_id: UUID, staff: Staff = Depends(admin)) -> dict:
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        row = await fetch_one(conn, "DELETE FROM crm_note WHERE id = :n RETURNING kind", n=note_id)
    if not row:
        raise api_error(404, "not_found", "Note introuvable.")
    await _audit(staff, "note_delete", tenant_id, {"kind": row["kind"]})
    return {"ok": True}


# ----------------------------------------------------------------------------- gestes commerciaux, résiliation

class CreditsIn(BaseModel):
    credits: int = Field(ge=1, le=5000)
    reason: str = Field(min_length=3, max_length=300)


@router.post("/accounts/{tenant_id}/credits")
async def grant_credits(tenant_id: UUID, body: CreditsIn, staff: Staff = Depends(admin)) -> dict:
    """Geste commercial : crédits SMS offerts (sans expiration), tracés dans l'historique du compte."""
    await _account_or_404(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        await execute(conn, "INSERT INTO sms_credit_grant (tenant_id, credits, source, amount_cents) VALUES (:t, :c, 'geste_commercial', 0)",
                      t=tenant_id, c=body.credits)
        await execute(
            conn,
            "INSERT INTO usage_counter (tenant_id, key, period, value) VALUES (:t, 'sms_credits_extra', :p, :v)"
            " ON CONFLICT (tenant_id, key, period) DO UPDATE SET value = usage_counter.value + :v",
            t=tenant_id, p=date.fromisoformat(EXTRA_PERIOD), v=body.credits)
        await execute(conn, "INSERT INTO crm_note (tenant_id, author_id, kind, body) VALUES (:t, :u, 'geste', :b)",
                      t=tenant_id, u=staff.user_id, b=f"{body.credits} crédits SMS offerts — {body.reason.strip()}")
    await _audit(staff, "sms_credits_grant", tenant_id, {"credits": body.credits, "reason": body.reason.strip()})
    return {"ok": True}


class CancelIn(BaseModel):
    reason: Literal["too_expensive", "missing_features", "switched_service", "unused", "customer_service",
                    "too_complex", "low_quality", "cessation", "other"]
    comment: str | None = Field(default=None, max_length=1000)
    canceled_at: date | None = None


@router.post("/accounts/{tenant_id}/cancellation")
async def record_cancellation(tenant_id: UUID, body: CancelIn, staff: Staff = Depends(admin)) -> dict:
    """Enregistre le motif d'une résiliation. Sans abonnement Stripe (essai, offre manuelle), le compte est aussi
    marqué résilié ; avec Stripe, la résiliation elle-même se fait dans Stripe (synchronisée par webhook)."""
    await _account_or_404(staff, tenant_id)
    when = datetime.combine(body.canceled_at, datetime.min.time(), timezone.utc) if body.canceled_at else None
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        sub = await fetch_one(conn, "SELECT status, stripe_subscription_id FROM subscription")
        if not sub:
            raise api_error(409, "no_subscription", "Ce compte n'a pas d'abonnement.")
        managed = bool(sub["stripe_subscription_id"])
        if managed:
            await execute(conn, "UPDATE subscription SET cancel_reason = :r, cancel_comment = :c, updated_at = now()",
                          r=body.reason, c=body.comment)
        else:
            await execute(conn, "UPDATE subscription SET status = 'canceled', cancel_reason = :r, cancel_comment = :c,"
                                " canceled_at = COALESCE(:w, now()), cancel_at_period_end = false, updated_at = now()",
                          r=body.reason, c=body.comment, w=when)
        await execute(conn, "INSERT INTO crm_note (tenant_id, author_id, kind, body) VALUES (:t, :u, 'resiliation', :b)",
                      t=tenant_id, u=staff.user_id,
                      b=f"Résiliation — {CANCEL_REASONS[body.reason]}" + (f" : {body.comment.strip()}" if body.comment else ""))
    await _audit(staff, "cancellation_record", tenant_id, {"reason": body.reason, "stripe": managed})
    return {"ok": True, "stripe_managed": managed}


@router.post("/accounts/{tenant_id}/reactivate")
async def reactivate(tenant_id: UUID, staff: Staff = Depends(admin)) -> dict:
    """Annule une résiliation saisie à la main (compte sans Stripe) : nouvel essai de 14 jours."""
    await _account_or_404(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        sub = await fetch_one(conn, "SELECT status, stripe_subscription_id FROM subscription")
        if not sub or sub["stripe_subscription_id"] or sub["status"] != "canceled":
            raise api_error(409, "not_reactivable", "Seul un compte résilié hors Stripe peut être réactivé ici.")
        await execute(conn, "UPDATE subscription SET status = 'trialing', trial_ends_at = now() + interval '14 days',"
                            " canceled_at = NULL, updated_at = now()")
        await execute(conn, "INSERT INTO crm_note (tenant_id, author_id, kind, body) VALUES (:t, :u, 'resiliation', 'Compte réactivé (essai de 14 jours)')",
                      t=tenant_id, u=staff.user_id)
    await _audit(staff, "reactivate", tenant_id)
    return {"ok": True}


# ----------------------------------------------------------------------------- accès au compte client

class StatusIn(BaseModel):
    status: Literal["active", "suspended"]
    reason: str = Field(min_length=3, max_length=300)


@router.post("/accounts/{tenant_id}/status")
async def set_status(tenant_id: UUID, body: StatusIn, staff: Staff = Depends(admin)) -> dict:
    """Suspension : l'espace et la page de réservation deviennent inaccessibles (données conservées)."""
    await _account_or_404(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        await execute(conn, "UPDATE tenant SET status = :s WHERE id = :t", s=body.status, t=tenant_id)
        await execute(conn, "INSERT INTO crm_note (tenant_id, author_id, kind, body) VALUES (:t, :u, 'acces', :b)",
                      t=tenant_id, u=staff.user_id,
                      b=("Espace suspendu" if body.status == "suspended" else "Espace réactivé") + f" — {body.reason.strip()}")
    await _audit(staff, "status_" + body.status, tenant_id, {"reason": body.reason.strip()})
    return {"ok": True}


# ----------------------------------------------------------------------------- suppression définitive

LIVE_STRIPE = ("trialing", "active", "past_due", "unpaid", "incomplete")


async def _delete_ready(conn) -> bool:
    row = await fetch_one(conn, "SELECT to_regprocedure('crm_delete_tenant(uuid)') IS NOT NULL AS ok")
    return bool(row["ok"])


async def _insta_keys(conn) -> list[str]:
    """Vidéos et photos préparées pour Instagram : dans un autre espace de stockage que le reste."""
    return [f["storage_key"] for f in await fetch_all(conn, "SELECT storage_key FROM insta_file")] if await lots.ready48(conn) else []


async def _file_keys(conn, tenant_id: UUID) -> list[str]:
    """Fichiers de l'entreprise dans le stockage : pièces jointes des clients et photos de la page."""
    from .page_design import _key
    keys = [f["storage_key"] for f in await fetch_all(conn, "SELECT storage_key FROM file_object")]
    t = await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=tenant_id)
    for photo in ((t or {}).get("settings") or {}).get("page_uploads") or []:
        keys += [_key(tenant_id, photo["id"]), _key(tenant_id, photo["id"], True)]
    return keys


@router.get("/accounts/{tenant_id}/deletion")
async def deletion_preview(tenant_id: UUID, staff: Staff = Depends(admin)) -> dict:
    """Ce que la suppression va effacer, montré avant de confirmer."""
    a = await _account_or_404(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        n = await fetch_one(
            conn, "SELECT (SELECT count(*) FROM booking WHERE status IN ('confirmed', 'completed', 'no_show', 'cancelled'))::int AS bookings,"
                  " (SELECT count(*) FROM booking WHERE status = 'confirmed' AND starts_at > now())::int AS upcoming,"
                  " (SELECT count(*) FROM contact)::int AS contacts, (SELECT count(*) FROM membership WHERE tenant_id = :t)::int AS members,"
                  " (SELECT count(*) FROM subscription WHERE stripe_subscription_id IS NOT NULL AND status = ANY(:live))::int AS live",
            live=list(LIVE_STRIPE), t=tenant_id)
        files = len(await _file_keys(conn, tenant_id)) + len(await _insta_keys(conn))
        ready = await _delete_ready(conn)
    return {"ready": ready, "name": a["name"], "bookings": n["bookings"], "upcoming": n["upcoming"], "contacts": n["contacts"],
            "members": n["members"], "files": files, "live_subscription": bool(n["live"]), "revenue_cents": int(a["revenue_cents"])}


class DeleteIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)   # nom de l'entreprise, retapé pour confirmer


def _same(a: str, b: str) -> bool:
    return " ".join(a.split()).casefold() == " ".join(b.split()).casefold()


@router.post("/accounts/{tenant_id}/delete")
async def delete_account(tenant_id: UUID, body: DeleteIn, background: BackgroundTasks, staff: Staff = Depends(admin)) -> dict:
    """Suppression définitive : abonnement Stripe arrêté d'abord, puis toutes les données et tous les fichiers.
    Si Stripe refuse l'arrêt, rien n'est supprimé (sinon l'entreprise continuerait d'être prélevée)."""
    a = await _account_or_404(staff, tenant_id)
    if not _same(body.name, a["name"]):
        raise api_error(422, "name_mismatch", "Le nom saisi ne correspond pas à celui de l'entreprise.")
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        if not await _delete_ready(conn):
            raise api_error(503, "migration_missing", "La suppression demande d'abord le script SQL 0036 dans Supabase.")
        sub = await fetch_one(conn, "SELECT status, stripe_subscription_id FROM subscription")
        keys, videos = await _file_keys(conn, tenant_id), await _insta_keys(conn)
    stopped = False
    if sub and sub["stripe_subscription_id"] and sub["status"] in LIVE_STRIPE:
        try:
            await asyncio.to_thread(stripe, "DELETE", f"/subscriptions/{sub['stripe_subscription_id']}")
            stopped = True
        except BillingNotConfigured as exc:
            raise api_error(503, "billing_not_configured", str(exc)) from None
        except StripeError as exc:
            if exc.status != 404:   # 404 : abonnement déjà arrêté chez Stripe
                raise api_error(502, "stripe_error", f"Stripe n'a pas arrêté l'abonnement, rien n'a été supprimé : {exc}") from None
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        row = await fetch_one(conn, "SELECT crm_delete_tenant(:t) AS n", t=tenant_id)
        if row["n"] < 0:
            raise api_error(404, "not_found", "Compte introuvable.")
        # Trace sans donnée personnelle : qui a supprimé quoi, et quand.
        await execute(conn, "INSERT INTO staff_audit (actor_user_id, action, data) VALUES (:u, 'account_delete', CAST(:d AS jsonb))",
                      u=staff.user_id, d=j({"name": a["name"], "users_removed": row["n"], "subscription_stopped": stopped}))
    background.add_task(_erase_files, keys)
    if videos:
        from .publications import _forget
        background.add_task(_forget, videos)
    return {"ok": True, "users_removed": row["n"], "subscription_stopped": stopped}


def _erase_files(keys: list[str]) -> None:
    from .. import storage
    for key in keys:
        try:
            storage.delete(key)
        except Exception:
            logging.getLogger("venio.crm").exception("fichier non supprimé du stockage : %s", key)


class MemberRoleIn(BaseModel):
    role: Literal["owner", "admin", "member"]


async def _owners(conn) -> int:
    row = await fetch_one(conn, "SELECT count(*)::int AS n FROM membership WHERE role = 'owner'")
    return row["n"]


@router.patch("/accounts/{tenant_id}/members/{user_id}")
async def member_role(tenant_id: UUID, user_id: UUID, body: MemberRoleIn, staff: Staff = Depends(admin)) -> dict:
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        cur = await fetch_one(conn, "SELECT role FROM membership WHERE tenant_id = :t AND user_id = :u", t=tenant_id, u=user_id)
        if not cur:
            raise api_error(404, "not_found", "Membre introuvable.")
        if cur["role"] == "owner" and body.role != "owner" and await _owners(conn) <= 1:
            raise api_error(409, "last_owner", "Un espace doit garder au moins un propriétaire.")
        await execute(conn, "UPDATE membership SET role = :r WHERE tenant_id = :t AND user_id = :u", r=body.role, t=tenant_id, u=user_id)
    await _audit(staff, "member_role", tenant_id, {"user_id": str(user_id), "from": cur["role"], "to": body.role})
    return {"ok": True}


@router.delete("/accounts/{tenant_id}/members/{user_id}")
async def member_remove(tenant_id: UUID, user_id: UUID, staff: Staff = Depends(admin)) -> dict:
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        cur = await fetch_one(conn, "SELECT role FROM membership WHERE tenant_id = :t AND user_id = :u", t=tenant_id, u=user_id)
        if not cur:
            raise api_error(404, "not_found", "Membre introuvable.")
        if cur["role"] == "owner" and await _owners(conn) <= 1:
            raise api_error(409, "last_owner", "Impossible de retirer le dernier propriétaire de l'espace.")
        await execute(conn, "DELETE FROM membership WHERE tenant_id = :t AND user_id = :u", t=tenant_id, u=user_id)
        await execute(conn, "DELETE FROM user_session WHERE user_id = :u AND tenant_id = :t", u=user_id, t=tenant_id)
    await _audit(staff, "member_remove", tenant_id, {"user_id": str(user_id), "role": cur["role"]})
    return {"ok": True}


@router.post("/accounts/{tenant_id}/members/{user_id}/revoke-sessions")
async def member_revoke(tenant_id: UUID, user_id: UUID, staff: Staff = Depends(support)) -> dict:
    """Déconnecte un utilisateur de tous ses appareils (compte compromis, départ d'un salarié…)."""
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        if not await fetch_one(conn, "SELECT 1 FROM membership WHERE tenant_id = :t AND user_id = :u", t=tenant_id, u=user_id):
            raise api_error(404, "not_found", "Membre introuvable.")
        row = await fetch_one(conn, "WITH d AS (DELETE FROM user_session WHERE user_id = :u RETURNING 1) SELECT count(*)::int AS n FROM d", u=user_id)
    await _audit(staff, "member_revoke_sessions", tenant_id, {"user_id": str(user_id), "sessions": row["n"]})
    return {"revoked": row["n"]}


# ----------------------------------------------------------------------------- équipe Veanio

class StaffIn(BaseModel):
    email: EmailStr
    role: Literal["owner", "admin", "support", "viewer"]


class StaffPatch(BaseModel):
    role: Literal["owner", "admin", "support", "viewer"] | None = None
    active: bool | None = None


def _check_grant(staff: Staff, role: str) -> None:
    if role == "owner" and staff.role != "owner":
        raise api_error(403, "forbidden", "Seul un propriétaire peut nommer un autre propriétaire.")


@router.get("/staff")
async def staff_list(staff: Staff = Depends(admin)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        rows = await fetch_all(
            conn, "SELECT s.user_id, u.full_name, u.email, s.role, s.active, s.created_at, u.last_login_at,"
                  " c.full_name AS created_by FROM staff_member s JOIN app_user u ON u.id = s.user_id"
                  " LEFT JOIN app_user c ON c.id = s.created_by ORDER BY s.active DESC, u.full_name")
    return {"staff": [{k: _iso(v) for k, v in r.items()} for r in rows]}


@router.post("/staff", status_code=201)
async def staff_add(body: StaffIn, staff: Staff = Depends(admin)) -> dict:
    _check_grant(staff, body.role)
    async with tx(user_id=staff.user_id) as conn:
        user = await fetch_one(conn, "SELECT id FROM app_user WHERE email = :e", e=body.email)
        if not user:
            raise api_error(404, "user_not_found", "Aucun compte Veanio avec cet email : la personne doit d'abord créer un compte.")
        await execute(
            conn, "INSERT INTO staff_member (user_id, role, created_by) VALUES (:u, :r, :c)"
                  " ON CONFLICT (user_id) DO UPDATE SET role = :r, active = true, updated_at = now()",
            u=user["id"], r=body.role, c=staff.user_id)
    await _audit(staff, "staff_add", data={"email": body.email, "role": body.role})
    return {"user_id": str(user["id"])}


@router.patch("/staff/{user_id}")
async def staff_update(user_id: UUID, body: StaffPatch, staff: Staff = Depends(admin)) -> dict:
    if body.role:
        _check_grant(staff, body.role)
    if user_id == staff.user_id:
        raise api_error(409, "self", "Vous ne pouvez pas modifier votre propre accès.")
    async with tx(user_id=staff.user_id) as conn:
        cur = await fetch_one(conn, "SELECT role FROM staff_member WHERE user_id = :u", u=user_id)
        if not cur:
            raise api_error(404, "not_found", "Membre de l'équipe introuvable.")
        if cur["role"] == "owner" and staff.role != "owner":
            raise api_error(403, "forbidden", "Seul un propriétaire peut modifier un autre propriétaire.")
        await execute(conn, "UPDATE staff_member SET role = COALESCE(:r, role), active = COALESCE(:a, active), updated_at = now()"
                            " WHERE user_id = :u", r=body.role, a=body.active, u=user_id)
    await _audit(staff, "staff_update", data={"user_id": str(user_id), **body.model_dump(exclude_none=True)})
    return {"ok": True}


@router.get("/audit")
async def audit(limit: int = Query(default=200, ge=1, le=1000), staff: Staff = Depends(admin)) -> dict:
    names = {a["id"]: a["name"] for a in await _accounts(staff)}
    async with tx(user_id=staff.user_id) as conn:
        rows = await fetch_all(
            conn, "SELECT a.action, a.data, a.created_at, a.target_tenant_id, u.full_name AS actor"
                  " FROM staff_audit a LEFT JOIN app_user u ON u.id = a.actor_user_id"
                  " ORDER BY a.created_at DESC LIMIT :n", n=limit)
    return {"events": [{**{k: _iso(v) for k, v in r.items()}, "account": names.get(r["target_tenant_id"])} for r in rows]}


# ----------------------------------------------------------------------------- numéros Veanio (Twilio)

class NumberIn(BaseModel):
    e164: str = Field(min_length=6, max_length=20)
    label: str | None = Field(default=None, max_length=80)


class AssignIn(BaseModel):
    e164: str | None = Field(default=None, max_length=20)   # vide : premier numéro libre du stock
    business_number: str | None = Field(default=None, max_length=30)


def _e164(raw: str) -> str:
    from ..telephony import phone
    n = phone.normalize(raw)
    if not n:
        raise api_error(422, "invalid_number", "Numéro invalide : format +33…")
    return n


@router.get("/numbers")
async def numbers_list(staff: Staff = Depends(viewer)) -> dict:
    from .missed_calls import twilio_webhook_url
    async with tx(user_id=staff.user_id) as conn:
        rows = await fetch_all(
            conn, "SELECT n.e164, n.label, n.created_at, n.assigned_at, n.tenant_id, n.line_id, t.name AS tenant_name"
                  " FROM twilio_number n LEFT JOIN tenant t ON t.id = n.tenant_id"
                  " ORDER BY (n.line_id IS NULL) DESC, n.created_at")
    return {"numbers": [{k: _iso(v) for k, v in r.items()} for r in rows], "webhook_url": twilio_webhook_url(),
            "free": sum(1 for r in rows if r["line_id"] is None)}


@router.post("/numbers", status_code=201)
async def numbers_add(body: NumberIn, staff: Staff = Depends(admin)) -> dict:
    n = _e164(body.e164)
    async with tx(user_id=staff.user_id) as conn:
        if await fetch_one(conn, "SELECT 1 FROM twilio_number WHERE e164 = :n", n=n):
            raise api_error(409, "exists", "Ce numéro est déjà dans le stock.")
        await execute(conn, "INSERT INTO twilio_number (e164, label, added_by) VALUES (:n, :l, :u)",
                      n=n, l=(body.label or "").strip() or None, u=staff.user_id)
    await _audit(staff, "number_add", data={"e164": n})
    return {"e164": n}


@router.delete("/numbers/{e164}")
async def numbers_remove(e164: str, staff: Staff = Depends(admin)) -> dict:
    n = _e164(e164)
    async with tx(user_id=staff.user_id) as conn:
        row = await fetch_one(conn, "SELECT line_id FROM twilio_number WHERE e164 = :n", n=n)
        if not row:
            raise api_error(404, "not_found", "Numéro introuvable.")
        if row["line_id"]:
            raise api_error(409, "assigned", "Ce numéro est attribué à une entreprise : retirez d'abord sa ligne.")
        await execute(conn, "DELETE FROM twilio_number WHERE e164 = :n", n=n)
    await _audit(staff, "number_remove", data={"e164": n})
    return {"ok": True}


@router.get("/accounts/{tenant_id}/lines")
async def account_lines(tenant_id: UUID, staff: Staff = Depends(viewer)) -> dict:
    await _account_or_404(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        rows = await fetch_all(conn, "SELECT id, label, mode, provider, provider_number, business_number, status, created_at"
                                     " FROM telephony_line WHERE tenant_id = :t ORDER BY created_at", t=tenant_id)
    return {"lines": [{k: _iso(v) for k, v in r.items()} for r in rows]}


@router.post("/accounts/{tenant_id}/lines", status_code=201)
async def account_assign_number(tenant_id: UUID, body: AssignIn, staff: Staff = Depends(admin)) -> dict:
    """Attribue un numéro Veanio à une entreprise (numéro précis, ou premier libre du stock) : ligne « renvoi d'appel »."""
    from .missed_calls import add_twilio_line
    await _account_or_404(staff, tenant_id)
    business = _e164(body.business_number) if body.business_number else None
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        if body.e164:
            n = _e164(body.e164)
            taken = await fetch_one(conn, "SELECT line_id FROM twilio_number WHERE e164 = :n", n=n)
            if taken and taken["line_id"]:
                raise api_error(409, "provider_number_taken", "Ce numéro est déjà attribué.")
        else:
            free = await fetch_one(conn, "SELECT e164 FROM twilio_number WHERE line_id IS NULL ORDER BY created_at"
                                         " LIMIT 1 FOR UPDATE SKIP LOCKED")
            if not free:
                raise api_error(409, "no_number_available", "Le stock est vide : ajoutez d'abord un numéro.")
            n = free["e164"]
        row = await add_twilio_line(conn, tenant_id, "Numéro Veanio", business, n)
    await _audit(staff, "number_assign", tenant_id, {"e164": n})
    return {"line_id": str(row["id"]), "e164": n}


# ----------------------------------------------------------------------------- avis clients (modération)

@router.get("/accounts/{tenant_id}/reviews")
async def account_reviews(tenant_id: UUID, staff: Staff = Depends(viewer)) -> dict:
    await _account_or_404(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        rows = await fetch_all(conn, "SELECT id, author_name, rating, comment, reply, status, reported_at, report_reason,"
                                     " submitted_at, service_name FROM review WHERE tenant_id = :t AND status <> 'requested'"
                                     " ORDER BY (reported_at IS NULL), submitted_at DESC LIMIT 200", t=tenant_id)
    return {"reviews": [{k: _iso(v) for k, v in r.items()} for r in rows]}


class ModerateIn(BaseModel):
    status: Literal["published", "hidden"]


@router.post("/accounts/{tenant_id}/reviews/{review_id}")
async def moderate_review(tenant_id: UUID, review_id: UUID, body: ModerateIn, staff: Staff = Depends(support)) -> dict:
    """Masque un avis contraire aux règles (injurieux, hors sujet, faux) ou le rétablit. Le signalement est clos."""
    await _account_or_404(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        row = await fetch_one(conn, "UPDATE review SET status = :s, reported_at = NULL WHERE id = :i AND tenant_id = :t"
                                    " AND status <> 'requested' RETURNING id", s=body.status, i=review_id, t=tenant_id)
    if not row:
        raise api_error(404, "not_found", "Avis introuvable.")
    await _audit(staff, "review_" + body.status, tenant_id, {"review_id": str(review_id)})
    return {"ok": True}
