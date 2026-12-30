"""API abonnement (Stripe) et assistant de configuration.

Le paiement est hébergé par Stripe (Checkout) ; factures, carte, changement d'offre et résiliation passent
par le portail client Stripe. L'activation vient toujours du webhook vérifié, jamais du navigateur.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from ..billing import catalog
from ..billing.service import EXTRA_PERIOD, access_state, load_subscription, process_event
from ..billing.stripe_api import BillingNotConfigured, StripeError, request as stripe, verify_signature
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Auth, current_auth, require_role
from ..errors import api_error
from ..ratelimit import limit
from ..langues import country_of
from ..telephony import phone, sms

router = APIRouter(prefix="/api/billing", tags=["abonnement"])
public_router = APIRouter(tags=["abonnement — webhook"])
admin = require_role("admin")
onboarding_router = APIRouter(prefix="/api/onboarding", tags=["assistant"])


def _app_url(path: str) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}{path}"


async def _stripe(*args, **kwargs) -> dict:
    try:
        return await asyncio.to_thread(stripe, *args, **kwargs)
    except BillingNotConfigured as exc:
        raise api_error(503, "billing_not_configured", str(exc))
    except StripeError as exc:
        raise api_error(502, "stripe_error", f"Le service de paiement a refusé la demande : {exc}")


async def _catalog(conn) -> dict[str, Any]:
    """Offres, packs et portail chez Stripe — créés automatiquement au premier besoin."""
    plans = await fetch_all(conn, "SELECT code, name, monthly_cents, yearly_cents FROM plan WHERE is_active ORDER BY monthly_cents")
    try:
        return await asyncio.to_thread(catalog.ensure_catalog, plans)
    except BillingNotConfigured as exc:
        raise api_error(503, "billing_not_configured", str(exc))
    except StripeError as exc:
        raise api_error(502, "stripe_error", f"Le service de paiement a refusé la demande : {exc}")


async def _credits(conn) -> dict[str, Any]:
    tz = (await fetch_one(conn, "SELECT timezone FROM tenant"))["timezone"]
    lim = await fetch_one(conn, "SELECT pe.value FROM subscription s JOIN plan_entitlement pe ON pe.plan_id = s.plan_id"
                                " AND pe.key = 'limit.sms_credits_per_month'")
    used = await fetch_one(conn, "SELECT value FROM usage_counter WHERE key = 'sms_credits'"
                                 " AND period = date_trunc('month', now() AT TIME ZONE :tz)::date", tz=tz)
    extra = await fetch_one(conn, "SELECT value FROM usage_counter WHERE key = 'sms_credits_extra' AND period = :p",
                            p=datetime.fromisoformat(EXTRA_PERIOD).date())
    return {"monthly_limit": lim["value"] if lim else 0, "monthly_used": int(used["value"]) if used else 0,
            "extra_balance": int(extra["value"]) if extra else 0}


async def _refuse_demo(auth: Auth) -> None:
    async with tx(tenant_id=auth.tenant_id) as conn:
        t = await fetch_one(conn, "SELECT is_demo FROM tenant")
    if t and t["is_demo"]:
        raise api_error(403, "demo", "Espace de démonstration : aucun paiement n'est possible.")


@router.get("")
async def billing(auth: Auth = Depends(current_auth)) -> dict:
    s = get_settings()
    async with tx(tenant_id=auth.tenant_id) as conn:
        sub = await load_subscription(conn)
        plans = await fetch_all(
            conn, "SELECT id, code, name, monthly_cents, yearly_cents"
                  " FROM plan WHERE is_public AND is_active ORDER BY monthly_cents")
        ents = await fetch_all(conn, "SELECT p.code, e.key, e.value FROM plan_entitlement e JOIN plan p ON p.id = e.plan_id")
        credits = await _credits(conn)
        grants = await fetch_all(conn, "SELECT credits, source, amount_cents, created_at FROM sms_credit_grant ORDER BY created_at DESC LIMIT 20")
    by_plan: dict[str, dict[str, Any]] = {}
    for e in ents:
        by_plan.setdefault(e["code"], {})[e["key"]] = e["value"]
    return {
        "configured": bool(s.stripe_secret_key), "test_mode": not s.stripe_live_enabled,
        "subscription": {k: sub[k] for k in ("status", "plan_code", "plan_name", "billing_interval", "trial_ends_at",
                                              "current_period_end", "cancel_at_period_end", "past_due_since")} | {
            "has_stripe": bool(sub["stripe_subscription_id"]), "has_customer": bool(sub["stripe_customer_id"])} if sub else None,
        "access": access_state(sub),
        "plans": [{**{k: p[k] for k in ("code", "name", "monthly_cents", "yearly_cents")}, "purchasable": bool(s.stripe_secret_key),
                   "entitlements": by_plan.get(p["code"], {})} for p in plans],
        "packs": [{"code": c, **v} for c, v in catalog.PACKS.items()],
        "credits": credits, "grants": grants,
    }


async def _ensure_customer(conn, auth: Auth, sub: dict[str, Any]) -> str:
    if sub["stripe_customer_id"]:
        return sub["stripe_customer_id"]
    tenant = await fetch_one(conn, "SELECT name FROM tenant")
    customer = await _stripe("POST", "/customers", {
        "email": auth.email, "name": tenant["name"], "metadata": {"tenant_id": str(auth.tenant_id)}},
        idempotency_key=f"venio-customer-{auth.tenant_id}")
    await execute(conn, "UPDATE subscription SET stripe_customer_id = :c, updated_at = now()", c=customer["id"])
    return customer["id"]


class CheckoutIn(BaseModel):
    plan: Literal["unique"] = "unique"
    interval: Literal["month", "year"] = "month"


@router.post("/checkout")
async def checkout(body: CheckoutIn, auth: Auth = Depends(admin)) -> dict:
    await _refuse_demo(auth)
    async with tx(tenant_id=auth.tenant_id) as conn:
        sub = await load_subscription(conn)
        if sub["stripe_subscription_id"] and sub["status"] not in ("canceled", "incomplete"):
            raise api_error(409, "already_subscribed", "Vous avez déjà un abonnement : changez d'offre depuis « Gérer mon abonnement ».")
        price = (await _catalog(conn))["prices"].get(catalog.plan_lookup(body.plan, body.interval))
        if not price:
            raise api_error(503, "billing_not_configured", "Cette offre n'est pas encore disponible au paiement en ligne.")
        customer = await _ensure_customer(conn, auth, sub)
        from .referrals import pending_discount
        discount = await pending_discount(conn)
    now = datetime.now(timezone.utc)
    sub_data: dict[str, Any] = {"metadata": {"tenant_id": str(auth.tenant_id)}}
    # L'essai en cours est conservé : la carte est enregistrée maintenant, le premier prélèvement a lieu à la fin de l'essai.
    if sub["status"] == "trialing" and sub["trial_ends_at"] and (sub["trial_ends_at"] - now).total_seconds() > 48 * 3600:
        sub_data["trial_end"] = int(sub["trial_ends_at"].timestamp())
    # Remise accordée par le back-office avant l'abonnement : appliquée ici (Stripe interdit alors les codes promo).
    # Elle reste « en attente » jusqu'à la première facture : un paiement abandonné ne la fait pas perdre.
    promo: dict[str, Any] = {"allow_promotion_codes": True}
    if discount:
        from .referrals import coupon_for
        promo = {"discounts": [{"coupon": await coupon_for(discount["percent"], discount["duration"], discount["months"])}]}
    session = await _stripe("POST", "/checkout/sessions", {
        "mode": "subscription", "customer": customer, "client_reference_id": str(auth.tenant_id),
        "line_items": [{"price": price, "quantity": 1}], "subscription_data": sub_data,
        **promo, "billing_address_collection": "required",
        "tax_id_collection": {"enabled": True}, "customer_update": {"name": "auto", "address": "auto"},
        "locale": "fr",
        "success_url": _app_url("/app/abonnement?retour=succes"),
        "cancel_url": _app_url("/app/abonnement?retour=annule"),
    })
    return {"url": session["url"]}


@router.post("/portal")
async def portal(auth: Auth = Depends(admin)) -> dict:
    await _refuse_demo(auth)
    async with tx(tenant_id=auth.tenant_id) as conn:
        sub = await load_subscription(conn)
        if not sub or not sub["stripe_customer_id"]:
            raise api_error(409, "no_customer", "Aucun moyen de paiement enregistré : choisissez d'abord une offre.")
        cat = await _catalog(conn)
    params: dict[str, Any] = {"customer": sub["stripe_customer_id"], "return_url": _app_url("/app/abonnement"),
                              "locale": "fr", "configuration": cat["portal"]}
    return {"url": (await _stripe("POST", "/billing_portal/sessions", params))["url"]}


class PackIn(BaseModel):
    pack: Literal["sms_100", "sms_500"]


@router.post("/sms-pack")
async def buy_pack(body: PackIn, auth: Auth = Depends(admin)) -> dict:
    await _refuse_demo(auth)
    pack = catalog.PACKS[body.pack]
    async with tx(tenant_id=auth.tenant_id) as conn:
        price_id = (await _catalog(conn))["prices"][catalog.pack_lookup(body.pack)]
        customer = await _ensure_customer(conn, auth, await load_subscription(conn))
    session = await _stripe("POST", "/checkout/sessions", {
        "mode": "payment", "customer": customer, "client_reference_id": str(auth.tenant_id),
        "line_items": [{"price": price_id, "quantity": 1}], "locale": "fr",
        "metadata": {"tenant_id": str(auth.tenant_id), "venio_pack": body.pack, "credits": pack["credits"]},
        "invoice_creation": {"enabled": True},
        "success_url": _app_url("/app/abonnement?retour=pack"), "cancel_url": _app_url("/app/abonnement?retour=annule"),
    })
    return {"url": session["url"]}


@public_router.get("/api/plans")
async def public_plans() -> dict:
    """Offres publiques pour la page Tarifs de la vitrine (même source que l'abonnement)."""
    async with tx() as conn:
        plans = await fetch_all(conn, "SELECT code, name, monthly_cents, yearly_cents FROM plan WHERE is_public AND is_active ORDER BY monthly_cents")
        ents = await fetch_all(conn, "SELECT p.code, e.key, e.value FROM plan_entitlement e JOIN plan p ON p.id = e.plan_id")
    by_plan: dict[str, dict[str, Any]] = {}
    for e in ents:
        by_plan.setdefault(e["code"], {})[e["key"]] = e["value"]
    return {"plans": [{**p, "entitlements": by_plan.get(p["code"], {})} for p in plans],
            "packs": [{"code": c, **v} for c, v in catalog.PACKS.items()],
            "trial_days": get_settings().trial_days, "currency": "EUR", "taxes": "HT"}


@public_router.post("/api/billing/webhook")
async def webhook(request: Request) -> dict:
    payload = await request.body()
    s = get_settings()
    event = None
    for secret in (s.stripe_webhook_secret, s.stripe_connect_webhook_secret):
        if not secret:
            continue
        try:
            verify_signature(payload, request.headers.get("stripe-signature"), secret)
            event = json.loads(payload)
            break
        except (StripeError, ValueError):
            continue
    if event is None:
        raise api_error(400, "invalid_signature", "Signature Stripe invalide.")
    if bool(event.get("livemode")) and not get_settings().stripe_live_enabled:
        raise api_error(400, "live_refused", "Événement réel refusé : Stripe est en mode test uniquement.")
    return {"result": await process_event(event)}


# ----------------------------------------------------------------------------- assistant de configuration

SEEN = ("page", "appels", "prestations", "horaires", "partage")   # étapes du parcours guidé, validées par l'entreprise


async def onboarding_steps(conn) -> list[dict]:
    """Étapes calculées à partir de l'état réel de l'espace (rien à cocher à la main)."""
    t = await fetch_one(conn, "SELECT vertical, public_profile, branding, settings FROM tenant")
    services = (await fetch_one(conn, "SELECT count(*) AS n FROM service WHERE is_active"))["n"]
    rules = (await fetch_one(conn, "SELECT count(*) AS n FROM availability_rule"))["n"]
    mc = await fetch_one(conn, "SELECT enabled FROM missed_call_settings")
    bookings = (await fetch_one(conn, "SELECT count(*) AS n FROM booking WHERE status IN ('confirmed','completed')"))["n"]
    prof, brand, settings = t["public_profile"] or {}, t["branding"] or {}, t["settings"] or {}
    seen, skipped = set(settings.get("onboarding_seen", [])), set(settings.get("onboarding_skipped", []))
    return [
        {"key": "modele", "label": "Choisir votre modèle métier", "done": bool(t["vertical"]), "href": "/app/parcours"},
        # Les comptes d'avant le parcours guidé n'ont pas l'étape « prestations » : avoir vérifié ses horaires suffit.
        {"key": "prestations", "label": "Vérifier vos prestations", "done": services > 0 and ("prestations" in seen or ("horaires" in seen and "onboarding_flow" not in settings)), "href": "/app/parametres?onglet=prestations"},
        {"key": "horaires", "label": "Choisir vos horaires", "done": rules > 0 and "horaires" in seen, "href": "/app/parametres?onglet=horaires"},
        {"key": "appels", "label": "Répondre aux appels manqués", "done": bool(mc and mc["enabled"]) or "appels" in skipped, "href": "/app/parametres?onglet=appels", "optional": True},
        {"key": "page", "label": "Personnaliser votre page (accroche, coordonnées, logo)", "done": bool(prof.get("tagline") or prof.get("phone") or brand.get("logo_url")), "href": "/app/ma-page"},
        {"key": "publier", "label": "Partager votre lien et recevoir une première réservation", "done": bookings > 0, "href": "/app/demarrage?etape=partage"},
    ]


async def _in_france(conn) -> bool:
    """Le SMS d'essai est payé par Veanio et part d'un expéditeur français : proposé en France seulement."""
    return country_of(await fetch_one(conn, "SELECT settings FROM tenant")) == "FR"


async def _trial_call(conn) -> str | None:
    """Numéro à appeler pour recevoir le vrai SMS, si l'équipe l'a ouvert (VENIO_TRIAL_CALL_OPEN) et qu'un numéro est relié au salon de démonstration."""
    from . import lots
    if not get_settings().trial_call_open or not await lots.ready41(conn) or not await _in_france(conn):
        return None
    return (await fetch_one(conn, "SELECT trial_call_number() AS n"))["n"]


async def _trial_sms(conn, auth: Auth) -> bool:
    """Peut-on proposer le SMS d'essai à cette personne ? Pendant l'essai seulement, deux fois par compte."""
    from . import lots
    from .notifications import trial_sms_possible
    if auth.role not in ("owner", "admin") or not trial_sms_possible() or not await lots.ready42(conn):
        return False
    if access_state(await load_subscription(conn))["state"] not in ("trial", "trial_paid"):
        return False
    if not await _in_france(conn):
        return False
    return (await fetch_one(conn, "SELECT count(*) AS n FROM trial_sms"))["n"] < 2


class TrialSmsIn(BaseModel):
    phone: str = Field(min_length=6, max_length=30)


def trial_sms_text(company: str, slug: str) -> str:
    """Le message que recevra un client, avec la vraie page de l'entreprise ; version courte s'il ne tient pas en un SMS."""
    link, note = _app_url(f"/r/{slug}"), " (SMS d'essai Veanio)"
    texts = [sms.render(sms.TEMPLATES[k]["text"], company, link, None) + note for k in ("professionnel", "court")]
    return next((t for t in texts if sms.segments(t)["segments"] == 1), texts[1])


@onboarding_router.post("/sms", status_code=201, dependencies=[Depends(limit("trial_sms", 6, 3600))])
async def send_trial_sms(body: TrialSmsIn, auth: Auth = Depends(admin)) -> dict:
    """Envoie, par Brevo, le SMS d'appel manqué sur le mobile du professionnel. À la charge de Veanio, d'où les limites."""
    from . import alerts, notifications
    number = phone.normalize(body.phone)
    if not phone.is_fr_mobile(number):
        raise api_error(422, "not_mobile", "Saisissez un numéro de mobile français (06 ou 07).")
    settings = get_settings()
    async with tx(tenant_id=auth.tenant_id) as conn:
        if not await _trial_sms(conn, auth):
            raise api_error(409, "trial_sms_closed", "L'envoi d'essai n'est pas disponible pour le moment.")
        tenant = await fetch_one(conn, "SELECT name, slug FROM tenant")
        digest = hmac.new(settings.secret_key.encode(), f"trial-sms:{number}".encode(), hashlib.sha256).hexdigest()
        claim = (await fetch_one(conn, "SELECT trial_sms_claim(:h, :d) AS c", h=digest, d=settings.trial_sms_daily))["c"]
    if not claim.startswith("ok:"):
        raise api_error(429 if claim == "jour" else 409, f"trial_sms_{claim}", {
            "compte": "Vous avez déjà reçu vos deux SMS d'essai.", "numero": "Ce numéro a déjà reçu des SMS d'essai ces 30 derniers jours.",
            "jour": "Trop d'essais aujourd'hui : réessayez demain."}[claim])
    try:
        await notifications.send_trial_sms(number, trial_sms_text(tenant["name"], tenant["slug"]))
    except Exception as exc:  # noqa: BLE001
        async with tx(tenant_id=auth.tenant_id) as conn:   # rien n'est parti : l'essai n'est pas décompté
            await execute(conn, "DELETE FROM trial_sms WHERE id = CAST(:i AS uuid)", i=claim[3:])
        await alerts.record(exc, "SMS d'essai (crédits Brevo ?)")
        raise api_error(502, "trial_sms_failed", "Le SMS n'est pas parti. Continuez, vous pourrez réessayer plus tard.") from exc
    return {"sent": True, "to": phone.display(number)}


@onboarding_router.get("")
async def onboarding(auth: Auth = Depends(current_auth)) -> dict:
    """Assistant de démarrage, reprenable à tout moment."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        steps = await onboarding_steps(conn)
        settings = (await fetch_one(conn, "SELECT settings FROM tenant"))["settings"] or {}
        number, sms = await _trial_call(conn), await _trial_sms(conn, auth)
    return {"steps": steps, "done": sum(s["done"] for s in steps), "total": len(steps),
            "dismissed": bool(settings.get("onboarding_dismissed")), "flow": settings.get("onboarding_flow"),
            "seen": sorted(settings.get("onboarding_seen", [])), "test_number": number, "test_sms": sms}


class OnboardingIn(BaseModel):
    seen: str | None = None
    skip: str | None = None
    dismiss: bool | None = None
    flow: Literal["en_cours", "fait"] | None = None


@onboarding_router.post("")
async def onboarding_update(body: OnboardingIn, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        t = await fetch_one(conn, "SELECT settings FROM tenant FOR UPDATE")
        settings = dict(t["settings"] or {})
        for key, value, known in (("onboarding_seen", body.seen, SEEN), ("onboarding_skipped", body.skip, ("horaires", "appels"))):
            if value in known:
                settings[key] = sorted(set(settings.get(key, [])) | {value})
        if body.dismiss is not None:
            settings["onboarding_dismissed"] = body.dismiss
        if body.flow is not None:
            settings["onboarding_flow"] = body.flow
        await execute(conn, "UPDATE tenant SET settings = CAST(:s AS jsonb) WHERE id = :t", s=j(settings), t=auth.tenant_id)
    return await onboarding(auth)
