"""Formulaires du site vitrine adressés à l'équipe Veanio (et non à une entreprise cliente).

- demande de rendez-vous commercial, en personne ou par téléphone ;
- coordonnées laissées pendant la démonstration, pour être rappelé (facultatif, avec accord) ;
- candidature pour devenir vendeur indépendant.

Chaque demande part par email vers la boîte commerciale (``sales_inbox``), avec l'adresse du demandeur en « Répondre
à ». Les deux premières rejoignent aussi « Contacts du site » dans le back-office (site_contacts.py). Si rien n'a pu
être gardé ni envoyé, l'erreur est renvoyée au visiteur (503) : une demande ne doit pas se perdre en silence.
"""
from __future__ import annotations

import asyncio
import logging
import re
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, EmailStr, Field

from ..config import get_settings
from ..errors import api_error
from ..ratelimit import limit
from ..security import signed_token, unsign_token
from . import account_mail, notifications, site_contacts
from .audience import source_of
from .public import PHONE_RE

log = logging.getLogger("venio.leads")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
router = APIRouter(prefix="/api/leads", tags=["leads"])

SPEAKS = {"fr": "", "pt": "portugais (demande faite sur le site portugais)"}
MODE_LABELS = {"physique": "Rendez-vous en personne", "telephone": "Appel téléphonique"}
STATUS_LABELS = {"micro": "Micro-entrepreneur", "societe": "Société", "agent": "Agent commercial", "projet": "Pas encore immatriculé"}


class _Base(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=6, max_length=30)
    accept_privacy: bool
    website: str = Field(default="", max_length=200)   # champ piège invisible : rempli = robot


class MeetingIn(_Base):
    mode: Literal["physique", "telephone"]
    company: str = Field(default="", max_length=160)
    trade: str = Field(default="", max_length=120)
    city: str = Field(default="", max_length=120)
    availability: str = Field(default="", max_length=300)
    message: str = Field(default="", max_length=2000)
    language: Literal["fr", "pt"] = "fr"               # langue du site utilisé : celle dans laquelle rappeler
    ref: str = Field(default="", max_length=200)       # d'où vient la visite, ramené au nom du site


class DemoIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    reach: str = Field(min_length=6, max_length=254)   # téléphone ou e-mail, un seul champ
    trade: str = Field(default="", max_length=120)
    language: Literal["fr", "pt"] = "fr"
    done: bool = False                                 # déjà allée au bout de la démonstration
    ref: str = Field(default="", max_length=200)
    accept_privacy: bool
    website: str = Field(default="", max_length=200)


class ResellerIn(_Base):
    city: str = Field(min_length=1, max_length=120)
    status: Literal["micro", "societe", "agent", "projet"]
    experience: str = Field(default="", max_length=2000)


def _check(body: _Base) -> tuple[str, str]:
    if not body.accept_privacy:
        raise api_error(422, "privacy_required", "Merci d'accepter le traitement de vos données pour cette demande.")
    name, phone = body.name.strip(), body.phone.strip()
    if not name:
        raise api_error(422, "validation", "Indiquez votre nom.")
    if not PHONE_RE.match(phone):
        raise api_error(422, "invalid_phone", "Numéro de téléphone invalide.")
    return name, phone


async def _deliver(subject: str, body: str, reply_to: str | None, kept: bool = False) -> None:
    """``kept`` : la demande est déjà dans le back-office, un e-mail en échec ne la perd pas."""
    s = get_settings()
    try:
        if s.email_provider == "smtp":
            await asyncio.to_thread(notifications._send_smtp, s.sales_inbox, subject, body, reply_to)
        elif s.email_provider == "brevo":
            await asyncio.to_thread(notifications._send_brevo, s.sales_inbox, subject, body, reply_to)
        else:
            account_mail.outbox.append({"to": s.sales_inbox, "subject": subject, "body": body, "reply_to": reply_to})
            log.info("[demande commerciale non envoyée — fournisseur log] %s", subject)
    except Exception:
        log.exception("Échec de l'envoi de la demande « %s »", subject)
        if kept:
            return
        raise api_error(503, "send_failed", f"Votre demande n'a pas pu être envoyée. Réessayez dans un instant ou écrivez-nous à {s.sales_inbox}.")


def _lines(pairs: list[tuple[str, str]]) -> str:
    return "\n".join(f"{k} : {v}" for k, v in pairs if v)


@router.post("/meeting", status_code=201, dependencies=[Depends(limit("lead", 5, 600))])
async def request_meeting(body: MeetingIn) -> dict:
    if body.website:
        return {"ok": True}
    name, phone = _check(body)
    city = body.city.strip()
    if body.mode == "physique" and not city:
        raise api_error(422, "city_required", "Indiquez la ville où vous rencontrer.")
    text = _lines([
        ("Type", MODE_LABELS[body.mode]), ("Langue", SPEAKS[body.language]), ("Nom", name), ("Entreprise", body.company.strip()),
        ("Métier", body.trade.strip()), ("Ville", city), ("Email", str(body.email)), ("Téléphone", phone),
        ("Disponibilités", body.availability.strip()),
    ])
    if body.message.strip():
        text += f"\n\nMessage :\n{body.message.strip()}"
    kept = await site_contacts.add(
        "rendez_vous", name=name, phone=phone, email=body.email, company=body.company, trade=body.trade, city=city, source=source_of(body.ref),
        message=_lines([("Langue", SPEAKS[body.language]), ("Souhaite", MODE_LABELS[body.mode]), ("Disponibilités", body.availability.strip()), ("Message", body.message.strip())]),
        consent="Formulaire de rendez-vous : utiliser ces informations pour organiser ce rendez-vous et me recontacter.")
    await _deliver(f"[Veanio] {MODE_LABELS[body.mode]} : {name}",
                   f"Nouvelle demande de rendez-vous depuis le site Veanio.\n\n{text}\n\nRépondez directement à cet email pour joindre la personne.",
                   str(body.email), kept=bool(kept))
    return {"ok": True}


DEMO_CONSENT = "Démonstration : j'accepte que Veanio me recontacte à propos de Veanio."


@router.post("/demo", status_code=201, dependencies=[Depends(limit("lead_demo", 8, 600))])
async def demo_contact(body: DemoIn) -> dict:
    """La démonstration reste libre : seules les personnes qui laissent leurs coordonnées apparaissent dans le back-office."""
    if body.website:
        return {"ok": True, "token": None}
    if not body.accept_privacy:
        raise api_error(422, "privacy_required", "Cochez la case pour que nous puissions vous recontacter.")
    name, reach = body.name.strip(), body.reach.strip()
    if not name:
        raise api_error(422, "validation", "Indiquez votre nom.")
    email = reach if "@" in reach else None
    if email and not EMAIL_RE.match(email):
        raise api_error(422, "invalid_email", "Adresse email invalide.")
    if not email and not (PHONE_RE.match(reach) and len(re.sub(r"\D", "", reach)) >= 9):
        raise api_error(422, "invalid_phone", "Indiquez un numéro de téléphone ou une adresse email valide.")
    phone, trade = None if email else reach, body.trade.strip()
    kept = await site_contacts.add("demo", name=name, phone=phone, email=email, trade=trade, source=source_of(body.ref), consent=DEMO_CONSENT)
    if kept and body.done:
        await site_contacts.demo_done(kept)
    await _deliver(f"[Veanio] Démonstration : {name}",
                   "Une personne qui essaie la démonstration souhaite être recontactée.\n\n"
                   + _lines([("Langue", SPEAKS[body.language]), ("Nom", name), ("Métier", trade), ("Téléphone", phone or ""), ("Email", email or ""),
                             ("Démonstration", "terminée" if body.done else "en cours")])
                   + "\n\nElle est aussi dans le back-office, rubrique Contacts du site.", email, kept=bool(kept))
    return {"ok": True, "token": signed_token(get_settings().secret_key, "demo-contact", str(kept)) if kept else None}


class DoneIn(BaseModel):
    token: str = Field(max_length=200)


@router.post("/demo/done", status_code=204, response_class=Response, response_model=None, dependencies=[Depends(limit("lead_demo_done", 10, 600))])
async def demo_finished(body: DoneIn) -> None:
    contact = unsign_token(get_settings().secret_key, "demo-contact", body.token)
    if not contact:
        raise api_error(404, "not_found", "Lien inconnu.")
    await site_contacts.demo_done(UUID(contact))


@router.post("/reseller", status_code=201, dependencies=[Depends(limit("lead", 5, 600))])
async def apply_reseller(body: ResellerIn) -> dict:
    if body.website:
        return {"ok": True}
    name, phone = _check(body)
    text = _lines([
        ("Nom", name), ("Email", str(body.email)), ("Téléphone", phone), ("Secteur géographique", body.city.strip()),
        ("Statut", STATUS_LABELS[body.status]),
    ])
    if body.experience.strip():
        text += f"\n\nExpérience et motivation :\n{body.experience.strip()}"
    await _deliver(f"[Veanio] Candidature vendeur indépendant : {name}",
                   f"Nouvelle candidature de vendeur indépendant depuis le site Veanio.\n\n{text}\n\nRépondez directement à cet email pour joindre la personne.",
                   str(body.email))
    return {"ok": True}
