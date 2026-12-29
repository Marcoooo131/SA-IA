"""Contact avec Veanio : l'entreprise envoie ses demandes depuis son espace, l'équipe répond depuis le back-office.

Chaque demande est un échange suivi (ouverte, répondue, fermée). Un email prévient l'autre partie à chaque message.
"""
from __future__ import annotations

import time
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel, Field, field_validator

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, Staff, require_role, require_staff
from ..errors import api_error
from ..langues import lang_of
from ..ratelimit import limit
from . import account_mail, push
from .crm import _audit

router = APIRouter(prefix="/api/support", tags=["contact"])
crm_router = APIRouter(prefix="/api/crm/support", tags=["back-office"])
member = require_role("member")
viewer, support = require_staff("viewer"), require_staff("support")

TOPICS = {"question": "Question", "bug": "Problème technique", "billing": "Abonnement et facture", "idea": "Idée d'amélioration", "other": "Autre demande"}
MAX_OPEN = 20
_state: dict[str, float | bool] = {"ok": False, "checked": float("-inf")}


async def ready(conn) -> bool:
    """La migration 0036 est-elle passée ?"""
    if not _state["ok"] and time.monotonic() - float(_state["checked"]) > 60:
        row = await fetch_one(conn, "SELECT to_regclass('support_ticket') IS NOT NULL AS ok")
        _state.update(ok=bool(row["ok"]), checked=time.monotonic())
    return bool(_state["ok"])


async def _need_ready(conn) -> None:
    if not await ready(conn):
        raise api_error(503, "migration_missing", "Le contact sera disponible dans quelques minutes (mise à jour en cours).")


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)

    @field_validator("body")
    @classmethod
    def _strip(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("écrivez votre message")
        return v.strip()


class TicketIn(MessageIn):
    topic: Literal["question", "bug", "billing", "idea", "other"] = "question"
    subject: str = Field(min_length=1, max_length=120)

    @field_validator("subject")
    @classmethod
    def _subject(cls, v: str) -> str:
        if not " ".join(v.split()):
            raise ValueError("indiquez un sujet")
        return " ".join(v.split())


def _out(row: dict[str, Any]) -> dict[str, Any]:
    return {k: str(v) if isinstance(v, UUID) else v for k, v in row.items()}


async def _thread(conn, ticket_id: UUID) -> dict[str, Any]:
    t = await fetch_one(conn, "SELECT id, topic, subject, status, unread_by_client, created_at, updated_at FROM support_ticket WHERE id = :i", i=ticket_id)
    if not t:
        raise api_error(404, "not_found", "Demande introuvable.")
    messages = await fetch_all(conn, "SELECT m.id, m.author, m.body, m.created_at, u.full_name AS name FROM support_message m"
                                     " LEFT JOIN app_user u ON u.id = m.user_id WHERE m.ticket_id = :i ORDER BY m.created_at", i=ticket_id)
    return {**_out(t), "messages": [_out(m) for m in messages]}


async def _add(conn, tenant_id: UUID, ticket_id: UUID, author: str, user_id: UUID, body: str) -> None:
    await execute(conn, "INSERT INTO support_message (ticket_id, tenant_id, author, user_id, body) VALUES (:i, :t, :a, :u, :b)",
                  i=ticket_id, t=tenant_id, a=author, u=user_id, b=body)


def _tell_team(background: BackgroundTasks, auth: Auth, tenant: dict, ticket_id: UUID, topic: str, subject: str, body: str) -> None:
    background.add_task(
        account_mail.send, get_settings().sales_inbox, f"[{TOPICS[topic]}] {tenant['name']} : {subject}",
        f"{auth.full_name} ({tenant['name']}) vous écrit depuis son espace Veanio.\n\n{body}\n\n"
        f"Répondre dans le back-office : {get_settings().public_base_url.rstrip('/')}/crm/demandes?id={ticket_id}", auth.email)


# ----------------------------------------------------------------------------- espace entreprise

@router.get("")
async def my_tickets(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await ready(conn):
            return {"ready": False, "tickets": []}
        rows = await fetch_all(conn, "SELECT id, topic, subject, status, unread_by_client, created_at, updated_at FROM support_ticket ORDER BY updated_at DESC LIMIT 100")
    return {"ready": True, "tickets": [_out(r) for r in rows]}


@router.post("", status_code=201, dependencies=[Depends(limit("support_new", 10, 3600))])
async def new_ticket(body: TicketIn, background: BackgroundTasks, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        tenant = await fetch_one(conn, "SELECT name, is_demo FROM tenant WHERE id = :t", t=auth.tenant_id)
        if tenant["is_demo"]:
            raise api_error(403, "demo", "Dans la démonstration, les demandes ne sont pas envoyées.")
        n = await fetch_one(conn, "SELECT count(*) AS n FROM support_ticket WHERE status = 'open'")
        if n["n"] >= MAX_OPEN:
            raise api_error(409, "too_many", "Vous avez déjà beaucoup de demandes en attente. Complétez une demande existante.")
        row = await fetch_one(conn, "INSERT INTO support_ticket (tenant_id, user_id, topic, subject) VALUES (:t, :u, :o, :s) RETURNING id",
                              t=auth.tenant_id, u=auth.user_id, o=body.topic, s=body.subject)
        await _add(conn, auth.tenant_id, row["id"], "client", auth.user_id, body.body)
    _tell_team(background, auth, tenant, row["id"], body.topic, body.subject, body.body)
    return {"id": str(row["id"])}


@router.get("/{ticket_id}")
async def my_ticket(ticket_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        await execute(conn, "UPDATE support_ticket SET unread_by_client = false WHERE id = :i AND unread_by_client", i=ticket_id)
        return await _thread(conn, ticket_id)


@router.post("/{ticket_id}/messages", status_code=201, dependencies=[Depends(limit("support_msg", 30, 3600))])
async def my_reply(ticket_id: UUID, body: MessageIn, background: BackgroundTasks, auth: Auth = Depends(member)) -> dict:
    """Un nouveau message rouvre la demande."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        t = await fetch_one(conn, "UPDATE support_ticket SET status = 'open', updated_at = now() WHERE id = :i RETURNING topic, subject", i=ticket_id)
        if not t:
            raise api_error(404, "not_found", "Demande introuvable.")
        await _add(conn, auth.tenant_id, ticket_id, "client", auth.user_id, body.body)
        tenant = await fetch_one(conn, "SELECT name FROM tenant WHERE id = :t", t=auth.tenant_id)
    _tell_team(background, auth, tenant, ticket_id, t["topic"], t["subject"], body.body)
    return {"ok": True}


# ----------------------------------------------------------------------------- back-office

async def _tickets(staff: Staff) -> list[dict[str, Any]]:
    async with tx(user_id=staff.user_id) as conn:
        return [_out(r) for r in await fetch_all(conn, "SELECT * FROM crm_support_tickets()")] if await ready(conn) else []


async def _ticket_or_404(staff: Staff, ticket_id: UUID) -> dict[str, Any]:
    for t in await _tickets(staff):
        if t["id"] == str(ticket_id):
            return t
    raise api_error(404, "not_found", "Demande introuvable.")


@crm_router.get("")
async def inbox(tenant_id: UUID | None = None, staff: Staff = Depends(viewer)) -> dict:
    rows = await _tickets(staff)
    return {"tickets": [t for t in rows if tenant_id is None or t["tenant_id"] == str(tenant_id)], "open": sum(1 for t in rows if t["status"] == "open")}


@crm_router.get("/{ticket_id}")
async def inbox_ticket(ticket_id: UUID, staff: Staff = Depends(viewer)) -> dict:
    t = await _ticket_or_404(staff, ticket_id)
    async with tx(tenant_id=t["tenant_id"], user_id=staff.user_id) as conn:
        thread = await _thread(conn, ticket_id)
    return {**thread, **{k: t[k] for k in ("tenant_id", "tenant_name", "author_name", "author_email")}}


@crm_router.post("/{ticket_id}/messages", status_code=201)
async def answer(ticket_id: UUID, body: MessageIn, background: BackgroundTasks, staff: Staff = Depends(support)) -> dict:
    t = await _ticket_or_404(staff, ticket_id)
    async with tx(tenant_id=t["tenant_id"], user_id=staff.user_id) as conn:
        await _add(conn, UUID(t["tenant_id"]), ticket_id, "veanio", staff.user_id, body.body)
        await execute(conn, "UPDATE support_ticket SET status = 'answered', unread_by_client = true, updated_at = now() WHERE id = :i", i=ticket_id)
        to = t["author_email"]
        if not to:   # la personne n'a plus de compte : propriétaire de l'espace
            owner = await fetch_one(conn, "SELECT u.email::text AS email FROM membership m JOIN app_user u ON u.id = m.user_id"
                                          " WHERE m.role = 'owner' ORDER BY m.created_at LIMIT 1")
            to = owner["email"] if owner else None
        lang = lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = CAST(:t AS uuid)", t=t["tenant_id"]))
    if to and lang == "pt":
        background.add_task(
            account_mail.send, to, f"Resposta do Veanio: {t['subject']}",
            f"Olá {(t['author_name'] or '').split(' ')[0]},\n\nRespondemos ao seu pedido «{t['subject']}»:\n\n{body.body}\n\n"
            f"Para responder: {get_settings().public_base_url.rstrip('/')}/app/contact?id={ticket_id}\n\n— A equipa Veanio")
    elif to:
        background.add_task(
            account_mail.send, to, f"Réponse de Veanio : {t['subject']}",
            f"Bonjour {(t['author_name'] or '').split(' ')[0]},\n\nNous avons répondu à votre demande « {t['subject']} » :\n\n{body.body}\n\n"
            f"Pour répondre : {get_settings().public_base_url.rstrip('/')}/app/contact?id={ticket_id}\n\n— L'équipe Veanio")
    background.add_task(_notify_phone, t["tenant_id"], t["subject"])
    await _audit(staff, "support_answer", UUID(t["tenant_id"]), {"subject": t["subject"]})
    return {"ok": True}


async def _notify_phone(tenant_id: str, subject: str) -> None:
    """Notification dans l'app Android, si elle est installée."""
    try:
        async with tx(tenant_id=tenant_id) as conn:
            lang = lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = CAST(:t AS uuid)", t=tenant_id))
            await push.send_devices(conn, "O Veanio respondeu-lhe" if lang == "pt" else "Veanio vous a répondu", subject, url="/app/contact")
    except Exception:
        push.log.exception("notification de réponse non envoyée")


class StatusIn(BaseModel):
    status: Literal["open", "closed"]


@crm_router.post("/{ticket_id}/status")
async def set_status(ticket_id: UUID, body: StatusIn, staff: Staff = Depends(support)) -> dict:
    t = await _ticket_or_404(staff, ticket_id)
    async with tx(tenant_id=t["tenant_id"], user_id=staff.user_id) as conn:
        await execute(conn, "UPDATE support_ticket SET status = :s, updated_at = now() WHERE id = :i", s=body.status, i=ticket_id)
    await _audit(staff, "support_" + body.status, UUID(t["tenant_id"]), {"subject": t["subject"]})
    return {"ok": True}
