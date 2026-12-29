"""Fréquentation du site veanio.fr, sans cookie ni identifiant : uniquement des totaux par jour.

Rien n'est déposé ni lu sur l'appareil du visiteur, et son adresse n'est pas enregistrée. On sait combien de visites
arrivent, d'où, et combien vont jusqu'à la démonstration et à l'inscription ; jamais qui. Après l'inscription, les étapes
franchies sont comptées à partir des comptes eux-mêmes, en totaux (fonction signup_funnel).
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.exc import DBAPIError

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import COOKIE, Staff, current_staff, require_staff
from ..ratelimit import limit
from . import lots

public_router = APIRouter(prefix="/api/public/passage", tags=["public"])
router = APIRouter(prefix="/api/crm/audience", tags=["back-office"])
viewer = require_staff("viewer")

# Pages publiques comptées. Une page d'entreprise (/r/…) a déjà ses propres statistiques, réservées à l'entreprise.
PAGES = re.compile(r"^/(?:aide|alternative-planity|application|contact|demo|devenir-vendeur|faq|fonctionnalites|guide|guide-vendeur|inscription|tarifs|trouver"
                   r"|sms-appel-manque|veanio-vs-calendly|logiciel-[a-z-]{3,60}|(?:ressources|secteurs|legal)(?:/[a-z0-9-]{1,60})?"
                   r"|pt(?:/(?:aplicacao|confirmar-email|contacto|criar-conta|demonstracao|entrar|funcionalidades|perguntas-frequentes|precos|setores|sms-chamada-perdida))?)?$")
SOURCES = {"instagram": "Instagram", "tiktok": "TikTok", "google": "Google", "facebook": "Facebook", "snapchat": "Snapchat", "whatsapp": "WhatsApp",
           "linkedin": "LinkedIn", "youtube": "YouTube", "bing": "Bing", "email": "E-mail", "vendeur": "Vendeur", "affiche": "Affiche, QR code",
           "direct": "Accès direct", "autre": "Autre site"}


def source_of(ref: str) -> str:
    """Site d'arrivée ou étiquette utm_source ramenés à une courte liste : aucune adresse n'est conservée."""
    ref = ref.strip().lower()
    if not ref:
        return "direct"
    if re.search(r"(^|\.)(ig|insta)$", ref):
        return "instagram"
    return next((k for k in SOURCES if k in ref and k not in ("direct", "autre")), "autre")


ROBOTS = re.compile(r"bot\b|bot/|crawl|spider|preview|lighthouse|facebookexternalhit", re.I)   # moteurs et aperçus de liens : pas des visites


class PassageIn(BaseModel):
    event: Literal["visite", "page", "demo", "clic", "metier", "saisie", "acces", "inscription", "app", "jeu", "jeu_fin", "demo_fin", "contact"]
    page: str = Field(max_length=200)
    ref: str = Field(default="", max_length=200)


@public_router.post("", status_code=204, response_class=Response, response_model=None, dependencies=[Depends(limit("passage", 150, 600))])
async def add(body: PassageIn, request: Request) -> None:
    if ROBOTS.search(request.headers.get("user-agent", "")) or await _team(request):
        return
    page = "/" + body.page.split("?")[0].split("#")[0].strip("/").lower()
    if not PAGES.match(page):
        page = "autre"
    today = datetime.now(ZoneInfo("Europe/Paris")).date()
    try:
        async with tx() as conn:
            await execute(conn, "SELECT site_stat_add(:d, :e, :p, :s)", d=today, e=body.event, p=page, s=source_of(body.ref))
    except DBAPIError:   # migration 0038 absente : la mesure attend, le site n'est pas gêné
        pass


async def _team(request: Request) -> bool:
    """L'équipe Veanio connectée visite souvent le site : ses passages fausseraient les totaux, ils ne sont pas comptés."""
    if not request.cookies.get(COOKIE):
        return False
    try:
        await current_staff(request)
        return True
    except HTTPException:
        return False


def _demo(total, since: date, before: date) -> list[dict[str, Any]]:
    """La démonstration, de la page ouverte aux coordonnées laissées."""
    return [{"key": k, "label": label, "count": total(k, since), "before": total(k, before, since)} for k, label in (
        ("jeu", "Journée simulée commencée"), ("jeu_fin", "Journée simulée terminée"), ("demo", "Vrai produit essayé"),
        ("demo_fin", "Vrai produit essayé jusqu'au rendez-vous"), ("contact", "Coordonnées laissées"))]


def _path(total, since: date, before: date) -> list[dict[str, Any]]:
    """Du site au compte créé. Une même personne peut compter plusieurs fois : ce sont des passages, pas des visiteurs."""
    return [{"key": k, "label": label, "count": total(k, since), "before": total(k, before, since)} for k, label in (
        ("visite", "Visites"), ("clic", "Clics vers l'inscription"), ("metier", "Métier choisi"), ("saisie", "Formulaire commencé"),
        ("acces", "Dernière étape atteinte"), ("inscription", "Comptes créés"))]


ACCOUNT_STEPS = (("accounts", "Comptes créés"), ("sms", "SMS d'essai reçu"), ("services", "Prestations vérifiées"), ("hours", "Horaires choisis"), ("calls", "Téléphone relié"), ("shared", "Lien partagé"),
                 ("booked", "Première réservation en ligne"), ("subscribed", "Carte enregistrée"), ("paid", "Premier paiement"))


@router.get("")
async def read(jours: int = Query(default=30, ge=7, le=365), staff: Staff = Depends(viewer)) -> dict[str, Any]:
    today: date = datetime.now(ZoneInfo("Europe/Paris")).date()
    since, before = today - timedelta(days=jours - 1), today - timedelta(days=2 * jours - 1)
    try:
        async with tx(user_id=staff.user_id) as conn:
            rows = await fetch_all(conn, "SELECT day, event, page, source, count FROM site_stat WHERE day >= :d", d=before)
            after = None
            if await lots.ready41(conn):
                start = datetime.combine(since, datetime.min.time(), ZoneInfo("Europe/Paris"))
                after = dict(await fetch_one(conn, "SELECT * FROM signup_funnel(:s)", s=start))
                if await lots.ready42(conn):
                    after["sms"] = (await fetch_one(conn, "SELECT trial_sms_accounts(:s) AS n", s=start))["n"]
    except DBAPIError:
        return {"ready": False}

    def total(event: str, start: date, end: date | None = None) -> int:
        return sum(r["count"] for r in rows if r["event"] == event and r["day"] >= start and (end is None or r["day"] < end))

    now_rows = [r for r in rows if r["day"] >= since]

    def split(event: str, field: str) -> dict[str, int]:
        out: dict[str, int] = {}
        for r in now_rows:
            if r["event"] == event:
                out[r[field]] = out.get(r[field], 0) + r["count"]
        return out

    visits, signups = split("visite", "source"), split("inscription", "source")
    per_day = split("visite", "day")
    pages = split("page", "page")
    return {
        "ready": True, "days": jours,
        "steps": [{"key": k, "label": label, "count": total(k, since), "before": total(k, before, since)}
                  for k, label in (("visite", "Visites"), ("demo", "Démos ouvertes"), ("inscription", "Inscriptions"), ("app", "Téléchargements de l'app"))],
        "path": _path(total, since, before),
        "demo": [{"key": "page", "label": "Page démo ouverte", "count": pages.get("/demo", 0)}, *_demo(total, since, before)],
        "clicks": [{"page": p, "count": n} for p, n in sorted(split("clic", "page").items(), key=lambda x: -x[1])[:8]],
        "accounts": after and {"steps": [{"key": k, "label": label, "count": after[k]} for k, label in ACCOUNT_STEPS if k in after], "booked_7d": after["booked_7d"]},
        "sources": [{"key": k, "label": SOURCES.get(k, k), "visits": n, "signups": signups.get(k, 0)} for k, n in sorted(visits.items(), key=lambda x: -x[1])],
        "pages": [{"page": p, "count": n} for p, n in sorted(pages.items(), key=lambda x: -x[1])[:12]],
        "daily": [{"day": (since + timedelta(days=i)).isoformat(), "count": per_day.get(since + timedelta(days=i), 0)} for i in range(jours)],
    }
