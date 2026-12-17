"""Salon de démonstration des vendeurs : prouver l'appel manqué en direct, devant le pro.

Deux scénarios, sur un vrai espace Veanio au nom fictif (« Salon Démo Veanio ») :
1. le pro appelle lui-même le numéro Veanio du salon : personne ne décroche, il reçoit le vrai SMS et réserve ;
2. le vendeur l'a appelé sans réponse : depuis son espace, il lui envoie le SMS que sa cliente aurait reçu,
   au nom de son entreprise, avec un lien vers la page de réservation de démonstration.

Garde-fous : réservé aux vendeurs actifs et à l'équipe ; mobiles français uniquement ; 20 SMS par vendeur et par jour,
un par numéro et par 24 h (SMS unique, signalé comme tel) ; numéros en opposition exclus ; données des prospects effacées du salon après 24 h.
"""
from __future__ import annotations

import re
import secrets
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..errors import api_error
from ..ratelimit import limit
from ..security import hash_password, new_token
from ..telephony import phone, sms
from .resellers import Seller, Staff, _audit, admin, current_seller, viewer

router = APIRouter(prefix="/api/vendeur/demo", tags=["espace vendeur — démonstration"])
public_router = APIRouter(prefix="/api/public/demo-perso", tags=["public — démo personnalisée"])
crm_router = APIRouter(prefix="/api/crm/vendeurs/demo", tags=["back-office — salon de démonstration"])

DEMO_NAME = "Salon Démo Veanio"
OWNER_EMAIL = "salon-demo@vendeurs.veanio.invalid"   # domaine réservé (RFC 2606) : aucun email ne peut y être livré
SMS_PER_SELLER_PER_DAY = 20
SENDER = "VEANIODEMO"


def page_url(code: str) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}/d/{code}"


def booking_url(slug: str, business: str | None = None) -> str:
    base = f"{get_settings().public_base_url.rstrip('/')}/r/{slug}"
    return f"{base}?pour={quote(business)}" if business else base


def demo_sms_text(business: str, seller_first: str, url: str) -> str:
    return (f"Bonjour ! {business} n'a pas pu décrocher. Réservez votre rendez-vous ici : {url}\n"
            f"(Démo Veanio de {seller_first} : voici ce que reçoit votre cliente quand vous ratez son appel. SMS unique.)")


def _fmt(e164: str | None) -> str | None:
    if not e164 or not e164.startswith("+33") or len(e164) != 12:
        return e164
    d = "0" + e164[3:]
    return " ".join(d[i:i + 2] for i in range(0, 10, 2))


async def _info(conn) -> dict[str, Any] | None:
    return await fetch_one(conn, "SELECT * FROM sales_demo_info()")


async def _state(conn, minutes: int) -> dict[str, Any]:
    await fetch_one(conn, "SELECT sales_demo_purge()")
    info = await _info(conn)
    recent = await fetch_all(conn, "SELECT * FROM sales_demo_recent(:m)", m=minutes) if info else []
    return {
        "ready": bool(info and info["provider_number"]),
        "exists": bool(info),
        "name": info["name"] if info else None,
        "number": info["provider_number"] if info else None,
        "number_display": _fmt(info["provider_number"]) if info else None,
        "booking_url": booking_url(info["slug"]) if info else None,
        "bookings": [{"id": str(r["id"]), "first_name": r["first_name"], "service": r["service"],
                      "starts_at": r["starts_at"].isoformat() if r["starts_at"] else None,
                      "created_at": r["created_at"].isoformat(), "phone_end": r["phone_end"] or None} for r in recent],
    }


# ----------------------------------------------------------------------------- espace vendeur

@router.get("")
async def seller_demo(seller: Seller = Depends(current_seller)) -> dict:
    async with tx(user_id=seller.user_id) as conn:
        out = await _state(conn, 120)
        used = await fetch_one(conn, "SELECT count(*) AS n FROM sales_demo_sms WHERE reseller_id = :r"
                                     " AND created_at > now() - interval '24 hours'", r=seller.reseller_id)
    out["sms_left_today"] = max(0, SMS_PER_SELLER_PER_DAY - used["n"])
    out["sms_preview"] = demo_sms_text("[Nom de son entreprise]", seller.full_name.split()[0], "veanio.fr/r/…")
    return out


class DemoSmsIn(BaseModel):
    business_name: str = Field(min_length=2, max_length=60)
    phone: str = Field(min_length=6, max_length=30)
    page_code: str | None = Field(default=None, max_length=12)   # démo personnalisée à envoyer à la place de la page générique


@router.post("/sms", status_code=201, dependencies=[Depends(limit("sales_demo_sms", 30, 3600))])
async def send_demo_sms(body: DemoSmsIn, seller: Seller = Depends(current_seller)) -> dict:
    business = " ".join(body.business_name.split())
    if len(business) < 2:
        raise api_error(422, "business_name", "Indiquez le nom de l'entreprise du pro.")
    number = phone.normalize(body.phone)
    if not phone.is_fr_mobile(number):
        raise api_error(422, "not_mobile", "Saisissez un numéro de mobile français (06 ou 07).")
    async with tx(user_id=seller.user_id) as conn:
        info = await _info(conn)
        if not info:
            raise api_error(409, "demo_not_ready", "Le salon de démonstration n'est pas encore prêt : prévenez l'équipe Veanio.")
        used = await fetch_one(conn, "SELECT count(*) AS n FROM sales_demo_sms WHERE reseller_id = :r"
                                     " AND created_at > now() - interval '24 hours'", r=seller.reseller_id)
        if used["n"] >= SMS_PER_SELLER_PER_DAY:
            raise api_error(429, "demo_sms_quota", f"Limite atteinte : {SMS_PER_SELLER_PER_DAY} SMS de démo par jour.")
        if await fetch_one(conn, "SELECT 1 FROM sales_demo_sms WHERE to_number = :n AND created_at > now() - interval '24 hours'",
                           n=number):
            raise api_error(409, "demo_sms_recent", "Ce numéro a déjà reçu un SMS de démo dans les dernières 24 h.")
    url = booking_url(info["slug"], business)
    if body.page_code:
        async with tx(user_id=seller.user_id) as conn:
            page = await fetch_one(conn, "SELECT code FROM sales_demo_page WHERE code = :c AND reseller_id = :r AND expires_at > now()",
                                   c=body.page_code.lower(), r=seller.reseller_id)
        if not page:
            raise api_error(404, "page_not_found", "Cette démo personnalisée n'existe plus : recréez-la.")
        url = page_url(page["code"])
    tenant_id = info["tenant_id"]
    text = demo_sms_text(business, seller.full_name.split()[0], url)
    seg = sms.segments(text)["segments"]
    async with tx(tenant_id=tenant_id) as conn:
        if await fetch_one(conn, "SELECT 1 FROM phone_exclusion WHERE number = :n AND kind = 'opt_out'", n=number):
            raise api_error(409, "opted_out", "Ce numéro a demandé à ne plus recevoir de SMS.")
        notif = await fetch_one(
            conn,
            "INSERT INTO notification (tenant_id, channel, template_key, to_address, scheduled_for, body, segments, extra_segments)"
            " VALUES (:t, 'sms', 'sales_demo_sms', :to, now(), :b, :s, 0) RETURNING id",
            t=tenant_id, to=number, b=text, s=seg)
        await execute(conn, "INSERT INTO job (tenant_id, kind, ref_id) VALUES (:t, 'send_notification', :r)",
                      t=tenant_id, r=notif["id"])
    async with tx(user_id=seller.user_id) as conn:
        await execute(conn, "INSERT INTO sales_demo_sms (reseller_id, to_number, business_name, notification_id)"
                            " VALUES (:r, :n, :b, :i)", r=seller.reseller_id, n=number, b=business, i=notif["id"])
    return {"sent": True, "to": _fmt(number), "segments": seg}


# ----------------------------------------------------------------------------- démos personnalisées

class AnalyseIn(BaseModel):
    url: str = Field(min_length=8, max_length=500)


class DemoServiceIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    duration_min: int | None = Field(default=None, ge=5, le=600)
    price_cents: int | None = Field(default=None, ge=0, le=500000)
    price_from: bool = False


class DemoPageIn(BaseModel):
    business_name: str = Field(min_length=2, max_length=60)
    source_url: str | None = Field(default=None, max_length=500)
    logo_url: str | None = Field(default=None, max_length=500)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    address: str | None = Field(default=None, max_length=160)
    services: list[DemoServiceIn] = Field(default_factory=list, max_length=8)
    prospect_id: UUID | None = None


def _page_out(r: dict[str, Any]) -> dict[str, Any]:
    return {"code": r["code"], "url": page_url(r["code"]), "business_name": r["business_name"], "logo_url": r["logo_url"],
            "color": r["color"], "address": r["address"], "services": r["services"], "source_url": r["source_url"],
            "prospect_id": str(r["prospect_id"]) if r.get("prospect_id") else None,
            "created_at": r["created_at"].isoformat(), "expires_at": r["expires_at"].isoformat()}


@router.post("/pages/analyse", dependencies=[Depends(limit("demo_page_read", 40, 3600))])
async def analyse_site(body: AnalyseIn, seller: Seller = Depends(current_seller)) -> dict:
    """Lit le site ou la page de réservation du pro et propose un brouillon de démo (rien n'est enregistré)."""
    from . import site_reader
    url = body.url.strip()
    if not url.lower().startswith(("http://", "https://")):
        url = "https://" + url
    try:
        draft = await site_reader.read(url)
    except site_reader.ReadError as exc:
        raise api_error(422, "site_unreadable", str(exc)) from exc
    draft["found"] = {"name": bool(draft["business_name"]), "logo": bool(draft["logo_url"]),
                      "services": len(draft["services"])}
    return draft


@router.post("/pages", status_code=201)
async def create_page(body: DemoPageIn, seller: Seller = Depends(current_seller)) -> dict:
    if body.logo_url and not body.logo_url.startswith("https://"):
        body.logo_url = None
    services = [s.model_dump() for s in body.services]
    async with tx(user_id=seller.user_id) as conn:
        if body.prospect_id and not await fetch_one(conn, "SELECT 1 FROM prospect WHERE id = :p AND assigned_to = :u",
                                                    p=body.prospect_id, u=seller.user_id):
            raise api_error(404, "not_found", "Lead introuvable ou non attribué.")
        row = await fetch_one(
            conn,
            "INSERT INTO sales_demo_page (code, reseller_id, prospect_id, source_url, business_name, logo_url, color, address, services)"
            " VALUES (:c, :r, :p, :s, :n, :l, :col, :a, CAST(:sv AS jsonb)) RETURNING *",
            c=secrets.token_hex(4)[:7] + secrets.choice("abcdefghjkmnpqrstuvwxyz"), r=seller.reseller_id, p=body.prospect_id,
            s=body.source_url, n=" ".join(body.business_name.split()), l=body.logo_url, col=(body.color or "").lower() or None,
            a=body.address, sv=j(services))
    return _page_out(row)


@router.get("/pages")
async def my_pages(seller: Seller = Depends(current_seller)) -> dict:
    async with tx(user_id=seller.user_id) as conn:
        rows = await fetch_all(conn, "SELECT * FROM sales_demo_page WHERE reseller_id = :r AND expires_at > now()"
                                     " ORDER BY created_at DESC LIMIT 20", r=seller.reseller_id)
    return {"pages": [_page_out(r) for r in rows]}


@public_router.get("/{code}")
async def public_page(code: str) -> dict:
    if not re.fullmatch(r"[a-z0-9]{6,12}", code):
        raise api_error(404, "not_found", "Démo introuvable.")
    async with tx() as conn:
        row = await fetch_one(conn, "SELECT * FROM sales_demo_page WHERE code = :c AND expires_at > now()", c=code)
        demo = await fetch_one(conn, "SELECT sales_demo_slug() AS slug") if row else None
    if not row or not demo or not demo["slug"]:
        raise api_error(404, "not_found", "Cette démonstration a expiré.")
    out = _page_out(row)
    out.pop("source_url"); out.pop("prospect_id")
    out["demo_slug"] = demo["slug"]
    return out


# ----------------------------------------------------------------------------- back-office

@crm_router.get("")
async def crm_demo(staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        out = await _state(conn, 1440)
        sent = await fetch_all(conn, "SELECT d.business_name, d.to_number, d.created_at, u.full_name AS seller"
                                     " FROM sales_demo_sms d LEFT JOIN reseller r ON r.id = d.reseller_id"
                                     " LEFT JOIN app_user u ON u.id = r.user_id ORDER BY d.created_at DESC LIMIT 50")
        info = await _info(conn)
    out["tenant_id"] = str(info["tenant_id"]) if info else None
    out["sms"] = [{"business_name": r["business_name"], "to": _fmt(r["to_number"]), "seller": r["seller"] or "—",
                   "created_at": r["created_at"].isoformat()} for r in sent]
    return out


@crm_router.post("", status_code=201)
async def crm_demo_create(staff: Staff = Depends(admin)) -> dict:
    """Crée le salon de démonstration (une seule fois) et lui attribue le premier numéro libre du stock, s'il y en a un."""
    from .missed_calls import add_twilio_line
    from .provisioning import create_tenant
    async with tx(user_id=staff.user_id) as conn:
        if await _info(conn):
            raise api_error(409, "demo_exists", "Le salon de démonstration existe déjà.")
    async with tx() as conn:
        user = await fetch_one(conn, "SELECT id FROM app_user WHERE email = :e", e=OWNER_EMAIL)
        if not user:
            user = await fetch_one(conn, "INSERT INTO app_user (email, full_name, password_hash) VALUES (:e, :n, :p) RETURNING id",
                                   e=OWNER_EMAIL, n="Salon de démonstration", p=hash_password(new_token()))
        tenant_id, slug = await create_tenant(conn, name=DEMO_NAME, vertical="coiffure", owner_id=user["id"],
                                              owner_name="Démo Veanio", owner_email=OWNER_EMAIL)
        profile = {"tagline": "Salon de démonstration Veanio : vos informations sont effacées sous 24 h.",
                   "reassurance": ["Démonstration", "Données effacées sous 24 h"]}
        await execute(conn, "UPDATE tenant SET sales_demo = true, directory_listed = false, notification_email = NULL,"
                            " public_profile = public_profile || CAST(:p AS jsonb) WHERE id = :t", p=j(profile), t=tenant_id)
        # Jamais bloqué faute d'abonnement, jamais facturé : un essai qui ne se termine pas.
        await execute(conn, "UPDATE subscription SET status = 'trialing', trial_ends_at = '2099-12-31' WHERE tenant_id = :t", t=tenant_id)
        await execute(conn, "INSERT INTO missed_call_settings (tenant_id, enabled, config) VALUES (:t, true, CAST(:c AS jsonb))"
                            " ON CONFLICT (tenant_id) DO UPDATE SET enabled = true", t=tenant_id,
                      c=j({"tone": "chaleureux", "sender": SENDER}))
        free = await fetch_one(conn, "SELECT e164 FROM twilio_number WHERE line_id IS NULL ORDER BY created_at"
                                     " LIMIT 1 FOR UPDATE SKIP LOCKED")
        number = None
        if free:
            await add_twilio_line(conn, tenant_id, "Numéro Veanio (démo vendeurs)", None, free["e164"])
            number = free["e164"]
    await _audit(staff, "sales_demo_create", {"tenant_id": str(tenant_id), "e164": number})
    return {"tenant_id": str(tenant_id), "slug": slug, "number": number, "number_display": _fmt(number)}
