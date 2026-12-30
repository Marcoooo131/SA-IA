"""Textes envoyés aux clients : chaque professionnel peut les réécrire, et garder ses réponses rapides.

Seul le corps change. Le lien pour déplacer, annuler ou noter est ajouté s'il manque : un client doit toujours pouvoir agir.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..langues import day_time, lang_of
from ..telephony.sms import economical, segments
from . import lots

router = APIRouter(prefix="/api/templates", tags=["modèles de messages"])
member, admin = require_role("member"), require_role("admin")

VARIABLES = {"prenom": "Prénom du client", "nom": "Nom du client", "date": "Date et heure", "prestation": "Prestation", "entreprise": "Votre entreprise", "lien": "Lien pour gérer le rendez-vous"}
# clé : (titre, quand, canal, texte de départ, lien obligatoire)
EDITABLE: dict[str, tuple[str, str, str, str, bool]] = {
    "client_confirmation": ("Confirmation", "Dès que le rendez-vous est pris", "email",
                            "Bonjour {prenom},\n\nVotre rendez-vous « {prestation} » est confirmé pour le {date}.\n\nPour le reporter ou l'annuler : {lien}", True),
    "client_reminder": ("Rappel par e-mail", "La veille du rendez-vous", "email",
                        "Bonjour {prenom},\n\nNous vous rappelons votre rendez-vous « {prestation} » le {date}.\n\nUn empêchement ? Reportez ou annulez ici : {lien}", True),
    "client_reminder_sms": ("Rappel par SMS", "La veille, si les rappels SMS sont activés", "sms",
                            "Rappel {entreprise} : RDV « {prestation} » le {date}. Empêchement ? {lien}", True),
    "client_rescheduled": ("Rendez-vous déplacé", "Quand la date change", "email",
                           "Bonjour {prenom},\n\nVotre rendez-vous « {prestation} » a été déplacé au {date}.\n\nPour le modifier : {lien}", True),
    "client_cancellation": ("Rendez-vous annulé", "Après une annulation", "email",
                            "Bonjour {prenom},\n\nVotre rendez-vous « {prestation} » du {date} est annulé.\n\nVous pouvez reprendre rendez-vous à tout moment : {lien}", True),
    "client_review_request": ("Demande d'avis", "2 heures après le rendez-vous", "email",
                              "Bonjour {prenom},\n\nMerci pour votre visite. Votre avis aide {entreprise} et ses futurs clients : une note de 1 à 5 étoiles, en 30 secondes.\n{lien}", True),
}
# En portugais : (titre, quand, texte de départ). Le canal et le lien obligatoire sont ceux d'EDITABLE.
EDITABLE_PT: dict[str, tuple[str, str, str]] = {
    "client_confirmation": ("Confirmação", "Assim que a marcação é feita",
                            "Olá {prenom},\n\nA sua marcação «{prestation}» está confirmada para {date}.\n\nPara reagendar ou cancelar: {lien}"),
    "client_reminder": ("Lembrete por e-mail", "Na véspera da marcação",
                        "Olá {prenom},\n\nLembramos a sua marcação «{prestation}»: {date}.\n\nUm imprevisto? Reagende ou cancele aqui: {lien}"),
    "client_reminder_sms": ("Lembrete por SMS", "Na véspera, se os lembretes por SMS estiverem ativos",
                            "Lembrete {entreprise}: «{prestation}», {date}. Imprevisto? {lien}"),
    "client_rescheduled": ("Marcação alterada", "Quando a data muda",
                           "Olá {prenom},\n\nA sua marcação «{prestation}» passou para {date}.\n\nPara alterar: {lien}"),
    "client_cancellation": ("Marcação cancelada", "Depois de um cancelamento",
                            "Olá {prenom},\n\nA sua marcação «{prestation}», {date}, foi cancelada.\n\nPode voltar a marcar quando quiser: {lien}"),
    "client_review_request": ("Pedido de opinião", "2 horas depois da marcação",
                              "Olá {prenom},\n\nObrigado pela sua visita. A sua opinião ajuda {entreprise} e os seus futuros clientes: uma nota de 1 a 5 estrelas, em 30 segundos.\n{lien}"),
}
DEFAULT_REPLIES_PT = [
    ("Já lhe ligo", "Olá {prenom}, recebi a sua mensagem. Ligo-lhe ainda hoje. {entreprise}"),
    ("Marcar online", "Olá {prenom}, pode escolher o seu horário aqui: {lien}. Até breve, {entreprise}"),
]
DEFAULT_REPLIES = [
    ("Je vous rappelle", "Bonjour {prenom}, j'ai bien reçu votre message. Je vous rappelle dans la journée. {entreprise}"),
    ("Réserver en ligne", "Bonjour {prenom}, vous pouvez choisir votre créneau ici : {lien}. À bientôt, {entreprise}"),
]
TOKEN = re.compile(r"\{(\w+)\}")


def editable(key: str, lang: str) -> tuple[str, str, str, str]:
    """(titre, quand, canal, texte de départ) dans la langue de l'entreprise."""
    title, when, channel, start, _ = EDITABLE[key]
    if lang == "pt":
        title, when, start = EDITABLE_PT[key]
    return title, when, channel, start


def fill(text: str, values: dict[str, Any]) -> str:
    """Remplace les variables connues. Une variable vide disparaît proprement, sans laisser d'espace double."""
    out = TOKEN.sub(lambda m: str(values.get(m.group(1)) or "") if m.group(1) in VARIABLES else m.group(0), text)
    return re.sub(r" +([,.])", r"\1", re.sub(r"[ \t]{2,}", " ", out)).strip()


def with_link(text: str) -> str:
    return text if "{lien}" in text else f"{text.rstrip()}\n\n{{lien}}"


async def custom(conn, key: str) -> str | None:
    if key not in EDITABLE or not await lots.ready(conn):
        return None
    row = await fetch_one(conn, "SELECT body FROM message_template WHERE key = :k", k=key)
    return row["body"] if row else None


def _check(text: str) -> str:
    text = text.strip()
    unknown = sorted({m for m in TOKEN.findall(text) if m not in VARIABLES})
    if unknown:
        raise api_error(422, "unknown_variable", f"Mot entre accolades inconnu : {{{unknown[0]}}}. Utilisez les boutons proposés.")
    if not text:
        raise api_error(422, "validation", "Écrivez un message.")
    return text


async def _sample(conn, auth: Auth) -> dict[str, str]:
    t = await fetch_one(conn, "SELECT name, slug, timezone, settings FROM tenant WHERE id = :t", t=auth.tenant_id)
    s = await fetch_one(conn, "SELECT name FROM service WHERE is_active ORDER BY created_at LIMIT 1")
    when = (datetime.now(timezone.utc) + timedelta(days=1)).replace(hour=13, minute=0)
    return {"prenom": "Camille", "nom": "Martin", "date": day_time(when, t["timezone"], lang_of(t)), "prestation": s["name"] if s else "Rendez-vous", "entreprise": t["name"],
            "lien": f"veanio.fr{'/pt' if lang_of(t) == 'pt' else ''}/r/{t['slug']}/rdv/…"}


def _preview(text: str, channel: str, sample: dict[str, str]) -> dict[str, Any]:
    shown = fill(with_link(text), sample)
    if channel == "sms":
        shown = economical(shown)
    return {"text": shown, "sms": segments(shown) if channel == "sms" else None}


@router.get("")
async def read(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        saved = {r["key"]: r for r in await fetch_all(conn, "SELECT key, title, body FROM message_template ORDER BY updated_at")}
        sample = await _sample(conn, auth)
        lang = lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=auth.tenant_id))
    items = [{"key": k, "title": title, "when": when, "channel": ch, "default": start, "body": saved[k]["body"] if k in saved else start, "changed": k in saved,
              "preview": _preview(saved[k]["body"] if k in saved else start, ch, sample)} for k in EDITABLE for title, when, ch, start in [editable(k, lang)]]
    replies = [{"key": k, "title": r["title"], "body": r["body"]} for k, r in saved.items() if k.startswith("reponse:")]
    return {"items": items, "replies": replies or [{"key": None, "title": t, "body": b} for t, b in (DEFAULT_REPLIES_PT if lang == "pt" else DEFAULT_REPLIES)], "variables": VARIABLES}


class BodyIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


@router.post("/{key}/preview")
async def preview(key: str, body: BodyIn, auth: Auth = Depends(member)) -> dict:
    channel = EDITABLE[key][2] if key in EDITABLE else "sms"
    async with tx(tenant_id=auth.tenant_id) as conn:
        return _preview(_check(body.body), channel, await _sample(conn, auth))


@router.put("/{key}")
async def save(key: str, body: BodyIn, auth: Auth = Depends(admin)) -> dict:
    if key not in EDITABLE:
        raise api_error(404, "not_found", "Modèle introuvable.")
    text = _check(body.body)
    if EDITABLE[key][2] == "sms" and len(text) > 480:
        raise api_error(422, "too_long", "Un SMS de rappel doit rester sous 480 caractères.")
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        await execute(conn, "INSERT INTO message_template (tenant_id, key, body) VALUES (:t, :k, :b)"
                            " ON CONFLICT (tenant_id, key) DO UPDATE SET body = :b, updated_at = now()", t=auth.tenant_id, k=key, b=text)
    return {"ok": True}


@router.delete("/{key}")
async def reset(key: str, auth: Auth = Depends(admin)) -> dict:
    """Revient au texte de départ, ou supprime une réponse rapide."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        await execute(conn, "DELETE FROM message_template WHERE key = :k", k=key)
    return {"ok": True}


class ReplyIn(BodyIn):
    title: str = Field(min_length=1, max_length=60)
    key: str | None = Field(default=None, max_length=60)


@router.post("/replies", status_code=201)
async def save_reply(body: ReplyIn, auth: Auth = Depends(member)) -> dict:
    key = body.key if body.key and body.key.startswith("reponse:") else f"reponse:{uuid4()}"
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        count = await fetch_one(conn, "SELECT count(*) AS n FROM message_template WHERE key LIKE 'reponse:%' AND key <> :k", k=key)
        if count["n"] >= 20:
            raise api_error(409, "limit_reached", "Vous avez déjà 20 réponses rapides.")
        if not count["n"] and not body.key:   # première réponse enregistrée : on garde aussi les exemples proposés
            lang = lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=auth.tenant_id))
            for t, b in (DEFAULT_REPLIES_PT if lang == "pt" else DEFAULT_REPLIES):
                await execute(conn, "INSERT INTO message_template (tenant_id, key, title, body) VALUES (:t, :k, :ti, :b)", t=auth.tenant_id, k=f"reponse:{uuid4()}", ti=t, b=b)
        await execute(conn, "INSERT INTO message_template (tenant_id, key, title, body) VALUES (:t, :k, :ti, :b)"
                            " ON CONFLICT (tenant_id, key) DO UPDATE SET title = :ti, body = :b, updated_at = now()",
                      t=auth.tenant_id, k=key, ti=" ".join(body.title.split()), b=_check(body.body))
    return {"key": key}
