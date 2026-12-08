"""Formulaires du site vitrine adressés à l'équipe Veanio (et non à une entreprise cliente).

- demande de rendez-vous commercial, en personne ou par téléphone ;
- candidature pour devenir vendeur indépendant.

Rien n'est stocké en base : la demande part par email vers la boîte commerciale (``sales_inbox``), avec
l'adresse du demandeur en « Répondre à ». Si l'envoi échoue, l'erreur est renvoyée au visiteur (503) pour
qu'il réessaie ou écrive directement : une demande ne doit pas se perdre en silence.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, EmailStr, Field

from ..config import get_settings
from ..errors import api_error
from ..ratelimit import limit
from . import account_mail, notifications
from .public import PHONE_RE

log = logging.getLogger("venio.leads")
router = APIRouter(prefix="/api/leads", tags=["leads"])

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


async def _deliver(subject: str, body: str, reply_to: str) -> None:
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
        ("Type", MODE_LABELS[body.mode]), ("Nom", name), ("Entreprise", body.company.strip()),
        ("Métier", body.trade.strip()), ("Ville", city), ("Email", str(body.email)), ("Téléphone", phone),
        ("Disponibilités", body.availability.strip()),
    ])
    if body.message.strip():
        text += f"\n\nMessage :\n{body.message.strip()}"
    await _deliver(f"[Veanio] {MODE_LABELS[body.mode]} : {name}",
                   f"Nouvelle demande de rendez-vous depuis le site Veanio.\n\n{text}\n\nRépondez directement à cet email pour joindre la personne.",
                   str(body.email))
    return {"ok": True}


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
