"""Demandes hors réservation (SAV, question, autre) : formulaire public et boîte « Messages » de l'entreprise."""
from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Response
from pydantic import BaseModel, EmailStr, Field

from ..db import fetch_all, fetch_one, tx
from ..deps import Auth, current_auth
from ..errors import api_error
from ..langues import lang_of
from ..ratelimit import limit
from . import account_mail
from .public import PHONE_RE, _tenant_or_404

public_router = APIRouter(prefix="/api/public", tags=["public"])
router = APIRouter(prefix="/api", tags=["requests"])

KIND_LABELS = {"sav": "SAV / après-vente", "question": "Question", "autre": "Autre demande"}
KIND_LABELS_PT = {"sav": "Pós-venda", "question": "Pergunta", "autre": "Outro pedido"}


class RequestIn(BaseModel):
    kind: Literal["sav", "question", "autre"]
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr | None = None
    phone: str = Field(default="", max_length=30)
    message: str = Field(min_length=1, max_length=2000)
    accept_privacy: bool


@public_router.post("/{slug}/requests", status_code=201, dependencies=[Depends(limit("contact_request", 8, 600))])
async def create_request(slug: str, body: RequestIn, background: BackgroundTasks) -> dict:
    if not body.accept_privacy:
        raise api_error(422, "privacy_required", "Merci d'accepter le traitement de vos données pour cette demande.")
    phone = body.phone.strip()
    if phone and not PHONE_RE.match(phone):
        raise api_error(422, "invalid_phone", "Numéro de téléphone invalide.")
    if not body.email and not phone:
        raise api_error(422, "contact_required", "Indiquez un email ou un téléphone pour être recontacté.")
    name, message = body.name.strip(), body.message.strip()
    if not name or not message:
        raise api_error(422, "validation", "Indiquez votre nom et votre message.")
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        row = await fetch_one(
            conn,
            "INSERT INTO contact_request (tenant_id, kind, name, email, phone, message)"
            " VALUES (:t, :k, :n, :e, :p, :m) RETURNING id",
            t=tenant["id"], k=body.kind, n=name, e=body.email, p=phone or None, m=message,
        )
        info = await fetch_one(conn, "SELECT notification_email, is_demo FROM tenant")
    if info and info["notification_email"] and not info["is_demo"]:
        contact = " · ".join(x for x in (body.email or "", phone) if x)
        subject, text = (
            f"{KIND_LABELS_PT[body.kind]}: {name}",
            f"Novo pedido recebido a partir da sua página Veanio.\n\nTipo: {KIND_LABELS_PT[body.kind]}\nDe: {name}"
            f"\nContacto: {contact}\n\n{message}\n\nEncontra-o no Veanio, em Mensagens.",
        ) if lang_of(tenant) == "pt" else (
            f"{KIND_LABELS[body.kind]} : {name}",
            f"Nouvelle demande reçue depuis votre page Veanio.\n\nType : {KIND_LABELS[body.kind]}\nDe : {name}"
            f"\nContact : {contact}\n\n{message}\n\nRetrouvez-la dans Veanio, rubrique Messages.",
        )
        background.add_task(account_mail.send, info["notification_email"], subject, text)
    return {"id": str(row["id"]), "ok": True}


@router.get("/requests")
async def list_requests(status: Literal["new", "handled", "all"] = "all", auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        where = "" if status == "all" else "WHERE status = :s"
        rows = await fetch_all(
            conn, "SELECT id, kind, name, email, phone, message, status, created_at, handled_at FROM contact_request"
            f" {where} ORDER BY created_at DESC LIMIT 500", s=status,
        )
        unread = await fetch_one(conn, "SELECT count(*) AS n FROM contact_request WHERE status = 'new'")
    return {"items": [{**r, "id": str(r["id"])} for r in rows], "unread": unread["n"]}


class RequestPatch(BaseModel):
    status: Literal["new", "handled"]


@router.patch("/requests/{request_id}")
async def update_request(request_id: UUID, body: RequestPatch, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        row = await fetch_one(
            conn, "UPDATE contact_request SET status = :s,"
            " handled_at = CASE WHEN :s = 'handled' THEN now() ELSE NULL END WHERE id = :i RETURNING id, status, handled_at",
            s=body.status, i=request_id,
        )
    if not row:
        raise api_error(404, "not_found", "Demande introuvable.")
    return {**row, "id": str(row["id"])}


@router.delete("/requests/{request_id}", status_code=204, response_class=Response, response_model=None)
async def delete_request(request_id: UUID, auth: Auth = Depends(current_auth)) -> None:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        row = await fetch_one(conn, "DELETE FROM contact_request WHERE id = :i RETURNING id", i=request_id)
    if not row:
        raise api_error(404, "not_found", "Demande introuvable.")
