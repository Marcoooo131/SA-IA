"""Acomptes à la réservation, encaissés via Stripe Connect sur le compte de l'entreprise.

L'entreprise relie son compte Stripe (Express) puis choisit un acompte (pourcentage du prix ou montant fixe).
Le client paie sur Stripe ; le rendez-vous n'est confirmé qu'une fois l'acompte payé. Paiement « direct » sur le compte
Stripe de l'entreprise (Managed Risk : Stripe porte le risque et prélève ses frais à l'entreprise ; Veanio ne prend rien).
Annulation dans les délais (par le client) ou par l'entreprise : remboursement intégral automatique.
"""
from __future__ import annotations

import asyncio
import math
from datetime import timedelta
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.exc import DBAPIError
from pydantic import BaseModel, Field

from ..billing.stripe_api import BillingNotConfigured, StripeError, request as stripe
from ..config import get_settings
from ..db import execute, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..langues import lang_of
from .booking_core import utcnow

router = APIRouter(prefix="/api/deposits", tags=["acomptes"])
admin = require_role("admin")

MIN_CENTS = 100
PAY_WINDOW_MIN = 35        # créneau gardé pendant le paiement (session Stripe : 30 min, minimum imposé)


def fee_estimate(amount_cents: int) -> int:
    """Frais Stripe estimés pour une carte européenne (1,5 % + 0,25 €), déduits de l'acompte."""
    return math.ceil(amount_cents * 0.015) + 25


def amount_for(cfg: dict[str, Any] | None, service: dict[str, Any]) -> int | None:
    """Montant de l'acompte pour une prestation, ou None si aucun acompte n'est demandé."""
    if not cfg or not cfg.get("deposit_enabled") or not cfg.get("charges_enabled"):
        return None
    if cfg["deposit_mode"] == "fixed":
        amount = int(cfg["deposit_value"])
    else:
        price = service.get("price_cents")
        if not price:
            return None
        amount = round(int(price) * min(int(cfg["deposit_value"]), 100) / 100)
    return amount if amount >= MIN_CENTS else None


async def load_config(conn) -> dict[str, Any] | None:
    # Tolère une base où la migration 0020 n'est pas encore passée : pas d'acompte, la réservation continue.
    try:
        async with conn.begin_nested():
            return await fetch_one(conn, "SELECT * FROM tenant_payment")
    except DBAPIError:
        return None


async def _stripe(*args, **kwargs) -> dict:
    try:
        return await asyncio.to_thread(stripe, *args, **kwargs)
    except BillingNotConfigured as exc:
        raise api_error(503, "billing_not_configured", str(exc))
    except StripeError as exc:
        raise api_error(502, "stripe_error", f"Le service de paiement a refusé la demande : {exc}")


def _url(path: str) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}{path}"


# ----------------------------------------------------------------------------- réglages (espace entreprise)

def _out(cfg: dict[str, Any] | None) -> dict[str, Any]:
    cfg = cfg or {}
    return {"connected": bool(cfg.get("stripe_account_id")), "charges_enabled": bool(cfg.get("charges_enabled")),
            "enabled": bool(cfg.get("deposit_enabled")), "mode": cfg.get("deposit_mode", "percent"),
            "value": cfg.get("deposit_value", 30), "fee_note": "Frais Stripe prélevés par Stripe sur chaque acompte (environ 1,5 % + 0,25 € par carte européenne)."}


@router.get("")
async def get_config(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        cfg = await load_config(conn)
    if cfg and cfg["stripe_account_id"] and not cfg["charges_enabled"]:
        # Retour de l'inscription Stripe : l'état du compte est relu à la demande (pas de webhook Connect).
        try:
            acct = await asyncio.to_thread(stripe, "GET", f"/accounts/{cfg['stripe_account_id']}")
        except StripeError:
            acct = None
        if acct and acct.get("charges_enabled"):
            async with tx(tenant_id=auth.tenant_id) as conn:
                cfg = await fetch_one(conn, "UPDATE tenant_payment SET charges_enabled = true, updated_at = now()"
                                            " WHERE tenant_id = :t RETURNING *", t=auth.tenant_id)
    return _out(cfg)


class ConfigIn(BaseModel):
    enabled: bool
    mode: Literal["percent", "fixed"] = "percent"
    value: int = Field(ge=1, le=100000)


@router.put("")
async def set_config(body: ConfigIn, auth: Auth = Depends(admin)) -> dict:
    if body.mode == "percent" and body.value > 100:
        raise api_error(422, "invalid_value", "Le pourcentage doit être compris entre 1 et 100.")
    if body.mode == "fixed" and body.value < MIN_CENTS:
        raise api_error(422, "invalid_value", "L'acompte minimum est de 1 €.")
    async with tx(tenant_id=auth.tenant_id) as conn:
        cfg = await load_config(conn)
        if body.enabled and not (cfg and cfg["charges_enabled"]):
            raise api_error(409, "stripe_not_ready", "Reliez d'abord votre compte Stripe pour encaisser les acomptes.")
        cfg = await fetch_one(
            conn, "INSERT INTO tenant_payment (tenant_id, deposit_enabled, deposit_mode, deposit_value) VALUES (:t, :e, :m, :v)"
                  " ON CONFLICT (tenant_id) DO UPDATE SET deposit_enabled = :e, deposit_mode = :m, deposit_value = :v,"
                  " updated_at = now() RETURNING *", t=auth.tenant_id, e=body.enabled, m=body.mode, v=body.value)
    return _out(cfg)


@router.post("/connect")
async def connect(auth: Auth = Depends(admin)) -> dict:
    """Crée (une fois) le compte Stripe de l'entreprise et renvoie le lien d'inscription Stripe."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        tenant = await fetch_one(conn, "SELECT name, is_demo FROM tenant WHERE id = :t", t=auth.tenant_id)
        if tenant["is_demo"]:
            raise api_error(403, "demo", "Indisponible dans la démonstration.")
        cfg = await load_config(conn)
    account_id = cfg and cfg["stripe_account_id"]
    if not account_id:
        acct = await _stripe("POST", "/accounts", {
            "country": "FR", "email": auth.email, "default_currency": "eur",
            # Plateforme SaaS en « Managed Risk » : Stripe porte les pertes et facture ses frais au compte de l'entreprise.
            "controller": {"fees": {"payer": "account"}, "losses": {"payments": "stripe"},
                           "requirement_collection": "stripe", "stripe_dashboard": {"type": "full"}},
            "capabilities": {"card_payments": {"requested": True}, "transfers": {"requested": True}},
            "business_profile": {"name": tenant["name"], "product_description": "Acomptes de rendez-vous"},
            "metadata": {"tenant_id": str(auth.tenant_id)},
        }, idempotency_key=f"connect-{auth.tenant_id}")
        account_id = acct["id"]
        async with tx(tenant_id=auth.tenant_id) as conn:
            await execute(conn, "INSERT INTO tenant_payment (tenant_id, stripe_account_id) VALUES (:t, :a)"
                                " ON CONFLICT (tenant_id) DO UPDATE SET stripe_account_id = :a, updated_at = now()",
                          t=auth.tenant_id, a=account_id)
    link = await _stripe("POST", "/account_links", {
        "account": account_id, "type": "account_onboarding",
        "refresh_url": _url("/app/parametres?onglet=acomptes&acompte=relancer"), "return_url": _url("/app/parametres?onglet=acomptes&acompte=retour"),
    })
    return {"url": link["url"]}


@router.post("/dashboard")
async def dashboard(auth: Auth = Depends(admin)) -> dict:
    """Lien de connexion au tableau de bord Stripe de l'entreprise (versements, remboursements)."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        cfg = await load_config(conn)
    if not (cfg and cfg["charges_enabled"]):
        raise api_error(409, "stripe_not_ready", "Votre compte Stripe n'est pas encore activé.")
    return {"url": "https://dashboard.stripe.com/"}   # compte Stripe complet : l'entreprise s'y connecte elle-même


# ----------------------------------------------------------------------------- paiement (page publique)

async def start_checkout(conn, tenant: dict[str, Any], booking_id: UUID, service: dict[str, Any], amount: int,
                         email: str, cfg: dict[str, Any]) -> dict[str, Any]:
    """Session de paiement Stripe pour l'acompte ; le créneau reste bloqué pendant le paiement."""
    fee = 0   # frais Stripe prélevés directement à l'entreprise par Stripe
    pt = lang_of(tenant) == "pt"
    page = f"{'/pt' if pt else ''}/r/{tenant['slug']}"
    session = await _stripe("POST", "/checkout/sessions", {
        "mode": "payment", "customer_email": email, "locale": "pt" if pt else "fr",
        "line_items": [{"quantity": 1, "price_data": {
            "currency": "eur", "unit_amount": amount,
            "product_data": {"name": f"{'Sinal' if pt else 'Acompte'} — {service['name']}", "description": tenant["name"]}}}],
        "payment_intent_data": {"metadata": {"venio_deposit": "1", "booking_id": str(booking_id), "tenant_id": str(tenant["id"])}},
        "metadata": {"venio_deposit": "1", "booking_id": str(booking_id), "tenant_id": str(tenant["id"])},
        "expires_at": int((utcnow() + timedelta(minutes=30)).timestamp()) + 60,
        "success_url": _url(f"{page}?paiement=ok"),
        "cancel_url": _url(f"{page}?paiement=annule"),
    }, idempotency_key=f"deposit-{booking_id}", account=cfg["stripe_account_id"])
    await execute(conn, "UPDATE booking SET hold_expires_at = now() + make_interval(mins => :m) WHERE id = :b",
                  m=PAY_WINDOW_MIN, b=booking_id)
    await execute(
        conn, "INSERT INTO booking_deposit (booking_id, tenant_id, amount_cents, fee_cents, checkout_session_id, checkout_url)"
              " VALUES (:b, :t, :a, :f, :s, :u) ON CONFLICT (booking_id) DO UPDATE SET checkout_session_id = :s,"
              " checkout_url = :u, amount_cents = :a, fee_cents = :f, status = 'pending'",
        b=booking_id, t=tenant["id"], a=amount, f=fee, s=session["id"], u=session["url"])
    return {"checkout_url": session["url"], "amount_cents": amount}


async def refund(conn, booking_id: UUID) -> bool:
    """Rembourse intégralement l'acompte payé d'un rendez-vous (frais compris). Sans effet s'il n'y en a pas."""
    dep = await fetch_one(conn, "SELECT * FROM booking_deposit WHERE booking_id = :b AND status = 'paid' FOR UPDATE", b=booking_id)
    if not dep or not dep["payment_intent_id"]:
        return False
    cfg = await load_config(conn)
    try:
        await asyncio.to_thread(stripe, "POST", "/refunds", {"payment_intent": dep["payment_intent_id"]},
                                idempotency_key=f"refund-{booking_id}", account=cfg["stripe_account_id"])
    except StripeError as exc:
        raise api_error(502, "refund_failed", f"Le remboursement de l'acompte a échoué, réessayez dans un instant : {exc}")
    await execute(conn, "UPDATE booking_deposit SET status = 'refunded', refunded_at = now() WHERE booking_id = :b", b=booking_id)
    return True


async def mark_kept(conn, booking_id: UUID) -> None:
    await execute(conn, "UPDATE booking_deposit SET status = 'kept' WHERE booking_id = :b AND status = 'paid'", b=booking_id)
