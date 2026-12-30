"""Parrainage entre entreprises et gestes commerciaux sur l'abonnement.

- Chaque entreprise a un code de parrainage. Une entreprise qui s'inscrit avec ce code est « filleule » :
  à son premier paiement d'abonnement, la marraine reçoit un mois offert.
- Le back-office peut offrir des mois ou appliquer une remise (pourcentage, une fois, N mois ou toujours).

Mois offert : pendant l'essai sans Stripe, l'essai est prolongé ; avec un abonnement Stripe en essai, la date de
fin d'essai est repoussée ; avec un abonnement payant, un avoir du montant mensuel est crédité sur le compte client
Stripe (déduit des prochaines factures). Remise : coupon Stripe appliqué à l'abonnement, ou à la souscription si
l'entreprise n'est pas encore abonnée.
"""
from __future__ import annotations

import asyncio
import logging
import re
import secrets
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..billing import stripe_api
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, Staff, current_auth, require_role, require_staff
from ..errors import api_error
from ..langues import lang_of
from ..traduire import texte
from . import account_mail

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/referral", tags=["parrainage"])
crm_router = APIRouter(prefix="/api/crm/accounts", tags=["back-office"])
admin = require_role("admin")
CODE_RE = re.compile(r"^[A-Z0-9]{5,12}$")
MONTH = timedelta(days=30)


def normalize(raw: str | None) -> str | None:
    if not raw:
        return None
    code = re.sub(r"[^A-Za-z0-9]", "", raw).upper()
    return code if CODE_RE.match(code) else None


async def find_referrer(conn, code: str | None) -> dict | None:
    code = normalize(code)
    if not code:
        return None
    return await fetch_one(conn, "SELECT id, name FROM referral_tenant_by_code(:c)", c=code)


def _base_code(name: str) -> str:
    letters = "".join(c for c in unicodedata.normalize("NFD", name.upper()) if c.isascii() and c.isalnum())
    return (letters or "VEANIO")[:6]


async def ensure_code(conn, tenant_id) -> str:
    row = await fetch_one(conn, "SELECT name, referral_code FROM tenant WHERE id = :t", t=tenant_id)
    if row["referral_code"]:
        return row["referral_code"]
    base = _base_code(row["name"])
    for _ in range(20):
        code = base + "".join(secrets.choice("23456789ABCDEFGHJKMNPQRSTUVWXYZ") for _ in range(3))
        taken = await fetch_one(conn, "SELECT 1 FROM referral_tenant_by_code(:c)", c=code) or \
            await fetch_one(conn, "SELECT 1 FROM reseller WHERE code = :c", c=code)
        if not taken:
            try:
                async with conn.begin_nested():
                    await execute(conn, "UPDATE tenant SET referral_code = :c WHERE id = :t", c=code, t=tenant_id)
                return code
            except Exception:  # noqa: BLE001 — code pris entre-temps : on en tire un autre
                continue
    raise api_error(500, "code_unavailable", "Impossible de créer un code de parrainage, réessayez.")


async def attach(conn, referred_tenant_id, referred_name: str, referrer: dict) -> None:
    """À l'inscription (contexte : la nouvelle entreprise). Les noms sont copiés : chaque entreprise ne lit que la sienne."""
    if str(referred_tenant_id) == str(referrer["id"]):
        return
    await execute(conn, "INSERT INTO referral (referrer_tenant_id, referred_tenant_id, referrer_name, referred_name)"
                        " VALUES (:a, :b, :an, :bn) ON CONFLICT DO NOTHING",
                  a=referrer["id"], b=referred_tenant_id, an=referrer["name"], bn=referred_name)


# ----------------------------------------------------------------------------- application des gestes

async def _stripe(method: str, path: str, params: dict | None = None, idem: str | None = None) -> dict:
    return await asyncio.to_thread(stripe_api.request, method, path, params, idem)


async def _monthly_cents(conn) -> int:
    row = await fetch_one(conn, "SELECT p.monthly_cents FROM subscription s JOIN plan p ON p.id = s.plan_id")
    return int(row["monthly_cents"]) if row else 3900


async def apply_free_months(tenant_id, months: int, *, source: str, reason: str | None = None, staff_user_id=None,
                            referral_id=None) -> str:
    """Offre `months` mois à l'entreprise. Renvoie une phrase décrivant ce qui a été fait."""
    async with tx(tenant_id=tenant_id) as conn:
        sub = await fetch_one(conn, "SELECT status, stripe_customer_id, stripe_subscription_id, trial_ends_at FROM subscription")
        now = datetime.now(timezone.utc)
        detail: str
        if sub and sub["stripe_subscription_id"] and sub["status"] in ("trialing", "active", "past_due", "unpaid"):
            stripe_sub = await _stripe("GET", f"/subscriptions/{sub['stripe_subscription_id']}")
            if stripe_sub.get("status") == "trialing" and stripe_sub.get("trial_end"):
                new_end = int(stripe_sub["trial_end"]) + int(MONTH.total_seconds()) * months
                await _stripe("POST", f"/subscriptions/{sub['stripe_subscription_id']}",
                              {"trial_end": new_end, "proration_behavior": "none"})
                await execute(conn, "UPDATE subscription SET trial_ends_at = to_timestamp(:e), updated_at = now()", e=new_end)
                detail = f"Essai prolongé jusqu'au {datetime.fromtimestamp(new_end, timezone.utc):%d/%m/%Y}"
            else:
                amount = await _monthly_cents(conn) * months
                await _stripe("POST", f"/customers/{sub['stripe_customer_id']}/balance_transactions",
                              {"amount": -amount, "currency": "eur",
                               "description": f"{months} mois offert{'s' if months > 1 else ''} ({'parrainage' if source == 'referral' else 'geste commercial'})"})
                detail = f"Avoir de {amount / 100:.2f} € déduit des prochaines factures".replace(".", ",")
        elif sub:
            start = max(sub["trial_ends_at"] or now, now)
            new_end = start + MONTH * months
            await execute(conn, "UPDATE subscription SET trial_ends_at = :e, status = CASE WHEN status = 'canceled' THEN 'trialing' ELSE status END,"
                                " updated_at = now()", e=new_end)
            detail = f"Accès prolongé jusqu'au {new_end:%d/%m/%Y}"
        else:
            raise api_error(409, "no_subscription", "Ce compte n'a pas d'abonnement.")
        await execute(conn, "INSERT INTO billing_gift (tenant_id, kind, months, source, reason, detail, staff_user_id, referral_id)"
                            " VALUES (:t, 'free_months', :m, :s, :r, :d, :u, :ref)",
                      t=tenant_id, m=months, s=source, r=reason, d=detail, u=staff_user_id, ref=referral_id)
    return detail


async def coupon_for(percent: int, duration: str, months: int | None) -> str:
    params: dict[str, Any] = {"percent_off": percent, "duration": duration, "name": f"Remise Veanio {percent} %"}
    if duration == "repeating":
        params["duration_in_months"] = months
    return (await _stripe("POST", "/coupons", params))["id"]


async def apply_discount(tenant_id, percent: int, duration: str, months: int | None, *, reason: str | None, staff_user_id) -> str:
    async with tx(tenant_id=tenant_id) as conn:
        sub = await fetch_one(conn, "SELECT status, stripe_subscription_id FROM subscription")
        label = {"once": "sur la prochaine facture", "repeating": f"pendant {months} mois", "forever": "sans limite de durée"}[duration]
        if sub and sub["stripe_subscription_id"] and sub["status"] not in ("canceled", "incomplete"):
            coupon = await coupon_for(percent, duration, months)
            await _stripe("POST", f"/subscriptions/{sub['stripe_subscription_id']}", {"discounts": [{"coupon": coupon}]})
            status, detail = "applied", f"Remise de {percent} % {label}, appliquée à l'abonnement"
        else:
            status, detail = "pending", f"Remise de {percent} % {label}, appliquée à la souscription"
        await execute(conn, "INSERT INTO billing_gift (tenant_id, kind, percent, duration, months, source, reason, status, detail, staff_user_id)"
                            " VALUES (:t, 'discount', :p, :du, :m, 'staff', :r, :st, :d, :u)",
                      t=tenant_id, p=percent, du=duration, m=months, r=reason, st=status, d=detail, u=staff_user_id)
    return detail


async def pending_discount(conn) -> dict | None:
    """Remise en attente (contexte : l'entreprise) à appliquer au moment de la souscription."""
    return await fetch_one(conn, "SELECT id, percent, duration, months FROM billing_gift"
                                 " WHERE kind = 'discount' AND status = 'pending' ORDER BY created_at DESC LIMIT 1")


async def on_invoice_paid(tenant_id, invoice: dict[str, Any]) -> bool:
    """Premier paiement d'une filleule : un mois offert à la marraine. Idempotent."""
    async with tx(tenant_id=tenant_id) as conn:   # abonnement souscrit (même en essai, facture à 0 €) : remise utilisée
        await execute(conn, "UPDATE billing_gift SET status = 'applied' WHERE kind = 'discount' AND status = 'pending'")
    if int(invoice.get("amount_paid") or 0) <= 0:
        return False
    async with tx(tenant_id=tenant_id) as conn:
        ref = await fetch_one(conn, "UPDATE referral SET status = 'rewarded', rewarded_at = now()"
                                    " WHERE referred_tenant_id = :t AND status = 'pending' RETURNING id, referrer_tenant_id", t=tenant_id)
        name = (await fetch_one(conn, "SELECT name FROM tenant WHERE id = :t", t=tenant_id))["name"]
    if not ref:
        return False
    try:
        detail = await apply_free_months(ref["referrer_tenant_id"], 1, source="referral", reason=f"Parrainage de {name}",
                                         referral_id=ref["id"])
    except Exception:  # noqa: BLE001 — le parrainage reste acquis ; à reprendre depuis le back-office
        log.exception("mois offert de parrainage non appliqué")
        return True
    async with tx(tenant_id=ref["referrer_tenant_id"]) as conn:
        owner = await fetch_one(conn, "SELECT u.email, u.full_name FROM membership m JOIN app_user u ON u.id = m.user_id"
                                      " WHERE m.tenant_id = :t AND m.role = 'owner' LIMIT 1", t=ref["referrer_tenant_id"])
        lang = lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=ref["referrer_tenant_id"]))
    if owner:
        first = (owner["full_name"] or "").split(" ")[0]
        base = get_settings().public_base_url.rstrip("/")
        try:
            if lang == "pt":
                await account_mail.send(owner["email"], "Um mês grátis graças à sua recomendação",
                                        f"Olá {first},\n\n{name} acabou de subscrever o Veanio com o seu código de recomendação: "
                                        f"obrigado! Oferecemos-lhe um mês de subscrição ({texte(detail).lower()}).\n\n"
                                        f"Continue a recomendar a partir do seu espaço: {base}/app/parrainage{account_mail.SIGNATURE_PT}")
                return True
            await account_mail.send(owner["email"], "Un mois offert grâce à votre parrainage",
                                    f"Bonjour {first},\n\n{name} vient de s'abonner à Veanio avec votre code de parrainage : "
                                    f"merci ! Un mois d'abonnement vous est offert ({detail.lower()}).\n\n"
                                    f"Continuez à parrainer depuis votre espace : {base}/app/parrainage{account_mail.SIGNATURE}")
        except Exception:  # noqa: BLE001
            log.exception("email de parrainage non envoyé")
    return True


# ----------------------------------------------------------------------------- espace entreprise

@router.get("")
async def my_referral(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        code = await ensure_code(conn, auth.tenant_id)
        rows = await fetch_all(conn, "SELECT status, created_at, referred_name AS name FROM referral"
                                     " WHERE referrer_tenant_id = :t ORDER BY created_at DESC", t=auth.tenant_id)
        gifts = await fetch_all(conn, "SELECT kind, months, percent, duration, source, detail, status, created_at FROM billing_gift"
                                      " ORDER BY created_at DESC LIMIT 20")
    base = get_settings().public_base_url.rstrip("/")
    return {
        "code": code, "link": f"{base}/inscription?parrain={code}",
        "referrals": [{"name": r["name"], "status": r["status"], "created_at": r["created_at"].isoformat()} for r in rows],
        "months_earned": sum(1 for r in rows if r["status"] == "rewarded"),
        "gifts": [{**g, "created_at": g["created_at"].isoformat()} for g in gifts],
    }


# ----------------------------------------------------------------------------- back-office

class FreeMonthsIn(BaseModel):
    months: int = Field(ge=1, le=12)
    reason: str = Field(min_length=3, max_length=300)


class DiscountIn(BaseModel):
    percent: int = Field(ge=1, le=100)
    duration: Literal["once", "repeating", "forever"]
    months: int | None = Field(default=None, ge=1, le=24)
    reason: str = Field(min_length=3, max_length=300)


async def _check_account(staff: Staff, tenant_id: UUID) -> None:
    from .crm import _account_or_404
    await _account_or_404(staff, tenant_id)


async def _note_and_audit(staff: Staff, tenant_id: UUID, action: str, text: str, data: dict) -> None:
    from .crm import _audit
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        await execute(conn, "INSERT INTO crm_note (tenant_id, author_id, kind, body) VALUES (:t, :u, 'geste', :b)",
                      t=tenant_id, u=staff.user_id, b=text[:2000])
    await _audit(staff, action, tenant_id, data)


def _stripe_error(exc: Exception) -> None:
    if isinstance(exc, stripe_api.StripeError):
        raise api_error(502, "stripe_error", f"Stripe a refusé l'opération : {exc}") from None
    raise exc


@crm_router.post("/{tenant_id}/free-months")
async def crm_free_months(tenant_id: UUID, body: FreeMonthsIn, staff: Staff = Depends(require_staff("admin"))) -> dict:
    await _check_account(staff, tenant_id)
    try:
        detail = await apply_free_months(tenant_id, body.months, source="staff", reason=body.reason.strip(), staff_user_id=staff.user_id)
    except Exception as exc:  # noqa: BLE001
        _stripe_error(exc)
    await _note_and_audit(staff, tenant_id, "free_months", f"{body.months} mois offert{'s' if body.months > 1 else ''} — {body.reason.strip()} ({detail})",
                          {"months": body.months})
    return {"ok": True, "detail": detail}


@crm_router.post("/{tenant_id}/discount")
async def crm_discount(tenant_id: UUID, body: DiscountIn, staff: Staff = Depends(require_staff("admin"))) -> dict:
    if body.duration == "repeating" and not body.months:
        raise api_error(422, "months_required", "Indiquez le nombre de mois de la remise.")
    await _check_account(staff, tenant_id)
    try:
        detail = await apply_discount(tenant_id, body.percent, body.duration, body.months if body.duration == "repeating" else None,
                                      reason=body.reason.strip(), staff_user_id=staff.user_id)
    except Exception as exc:  # noqa: BLE001
        _stripe_error(exc)
    await _note_and_audit(staff, tenant_id, "discount", f"{detail} — {body.reason.strip()}", {"percent": body.percent, "duration": body.duration})
    return {"ok": True, "detail": detail}


@crm_router.get("/{tenant_id}/gifts")
async def crm_gifts(tenant_id: UUID, staff: Staff = Depends(require_staff("viewer"))) -> dict:
    await _check_account(staff, tenant_id)
    async with tx(tenant_id=tenant_id, user_id=staff.user_id) as conn:
        gifts = await fetch_all(conn, "SELECT kind, months, percent, duration, source, reason, detail, status, created_at FROM billing_gift"
                                      " ORDER BY created_at DESC")
        referrals = await fetch_all(conn, "SELECT status, created_at, (referrer_tenant_id = :t) AS sponsor,"
                                          " CASE WHEN referrer_tenant_id = :t THEN referred_name ELSE referrer_name END AS name"
                                          " FROM referral ORDER BY created_at DESC", t=tenant_id)
        code = (await fetch_one(conn, "SELECT referral_code FROM tenant WHERE id = :t", t=tenant_id))["referral_code"]
    return {"code": code,
            "gifts": [{**g, "created_at": g["created_at"].isoformat()} for g in gifts],
            "referrals": [{**r, "created_at": r["created_at"].isoformat()} for r in referrals]}
