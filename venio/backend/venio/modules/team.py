"""Équipe : collaborateurs (ressources), accès réduit pour les salariés, prestations de chacun.

Un salarié invité reçoit un compte « employee » : il ne voit que son agenda et ses rendez-vous,
et reçoit les notifications de ses propres rendez-vous. Le responsable attribue les rendez-vous.
"""
from __future__ import annotations

import re
from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..langues import lang_of
from . import account_mail

router = APIRouter(prefix="/api/team", tags=["équipe"])
admin = require_role("admin")
INVITE_TTL = timedelta(days=7)
COLORS = ["#2f6fed", "#e0663a", "#1f8a4c", "#9b51e0", "#d4a017", "#0e9aa7", "#c2185b", "#5d6d7e"]
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


async def _member_view(conn) -> list[dict]:
    rows = await fetch_all(
        conn,
        "SELECT r.id, r.name, r.is_active, r.color, r.job_title, r.user_id, u.email, u.password_hash IS NOT NULL AS activated,"
        " m.role, (SELECT array_agg(sr.service_id) FROM service_resource sr WHERE sr.resource_id = r.id) AS service_ids,"
        " (SELECT count(*) FROM booking b WHERE b.resource_id = r.id AND b.status = 'confirmed' AND b.starts_at >= now()) AS upcoming"
        " FROM resource r LEFT JOIN app_user u ON u.id = r.user_id"
        " LEFT JOIN membership m ON m.user_id = r.user_id AND m.tenant_id = r.tenant_id ORDER BY r.created_at",
    )
    out = []
    for i, r in enumerate(rows):
        access = None
        if r["user_id"] and r["role"]:
            access = "responsable" if r["role"] in ("owner", "admin") else ("actif" if r["activated"] else "invité")
        out.append({"id": str(r["id"]), "name": r["name"], "is_active": r["is_active"], "job_title": r["job_title"],
                    "color": r["color"] or COLORS[i % len(COLORS)], "email": r["email"] if r["role"] else None,
                    "access": access, "upcoming": r["upcoming"],
                    "service_ids": [str(x) for x in (r["service_ids"] or [])]})
    return out


@router.get("")
async def list_team(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        members = await _member_view(conn)
        services = await fetch_all(conn, "SELECT id, name FROM service WHERE is_active ORDER BY name")
    return {"members": members, "services": [{"id": str(s["id"]), "name": s["name"]} for s in services]}


class MemberIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    job_title: str | None = Field(default=None, max_length=60)
    color: str | None = None
    is_active: bool = True
    email: EmailStr | None = None   # pour envoyer un accès salarié


@router.post("", status_code=201)
async def add_member(body: MemberIn, background: BackgroundTasks, auth: Auth = Depends(admin)) -> dict:
    color = body.color if body.color and HEX.match(body.color) else None
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        count = (await fetch_one(conn, "SELECT count(*) AS n FROM resource"))["n"]
        row = await fetch_one(conn, "INSERT INTO resource (tenant_id, name, is_active, color, job_title) VALUES (:t, :n, :a, :c, :j) RETURNING id",
                              t=auth.tenant_id, n=body.name.strip(), a=body.is_active, c=color or COLORS[count % len(COLORS)],
                              j=(body.job_title or "").strip() or None)
        rid = row["id"]
        # Nouveau collaborateur : il reprend les horaires du premier collaborateur et toutes les prestations.
        first = await fetch_one(conn, "SELECT id FROM resource WHERE id <> :r ORDER BY created_at LIMIT 1", r=rid)
        if first:
            await execute(conn, "INSERT INTO availability_rule (tenant_id, resource_id, weekday, start_time, end_time)"
                                " SELECT tenant_id, :r, weekday, start_time, end_time FROM availability_rule WHERE resource_id = :f",
                          r=rid, f=first["id"])
        await execute(conn, "INSERT INTO service_resource (tenant_id, service_id, resource_id) SELECT tenant_id, id, :r FROM service",
                      r=rid)
    if body.email:
        await _invite(rid, body.email, body.name, background, auth)
    return {"id": str(rid)}


class MemberPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    job_title: str | None = Field(default=None, max_length=60)
    color: str | None = None
    is_active: bool | None = None
    service_ids: list[UUID] | None = None


@router.patch("/{resource_id}")
async def update_member(resource_id: UUID, body: MemberPatch, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await fetch_one(conn, "SELECT 1 FROM resource WHERE id = :r", r=resource_id):
            raise api_error(404, "not_found", "Collaborateur introuvable.")
        if body.is_active is False:
            active = (await fetch_one(conn, "SELECT count(*) AS n FROM resource WHERE is_active AND id <> :r", r=resource_id))["n"]
            if active == 0:
                raise api_error(409, "last_member", "Il faut garder au moins un collaborateur actif.")
        for field in ("name", "job_title", "is_active"):
            value = getattr(body, field)
            if value is not None:
                await execute(conn, f"UPDATE resource SET {field} = :v WHERE id = :r", v=value.strip() if isinstance(value, str) else value, r=resource_id)
        if body.color is not None:
            if not HEX.match(body.color):
                raise api_error(422, "invalid_color", "Couleur invalide.")
            await execute(conn, "UPDATE resource SET color = :c WHERE id = :r", c=body.color, r=resource_id)
        if body.service_ids is not None:
            await execute(conn, "DELETE FROM service_resource WHERE resource_id = :r", r=resource_id)
            for sid in body.service_ids:
                await execute(conn, "INSERT INTO service_resource (tenant_id, service_id, resource_id)"
                                    " SELECT tenant_id, id, :r FROM service WHERE id = :s ON CONFLICT DO NOTHING", r=resource_id, s=sid)
        members = await _member_view(conn)
    return next(m for m in members if m["id"] == str(resource_id))


async def _coming(conn, resource_id: UUID) -> list[dict]:
    return await fetch_all(conn, "SELECT b.id, b.starts_at, s.name AS service_name, trim(concat(c.first_name, ' ', c.last_name)) AS client FROM booking b JOIN service s ON s.id = b.service_id"
                                 " LEFT JOIN case_file f ON f.id = b.case_file_id LEFT JOIN contact c ON c.id = f.contact_id WHERE b.resource_id = :r AND b.status = 'confirmed' AND b.starts_at > now()"
                                 " ORDER BY b.starts_at LIMIT 300", r=resource_id)


@router.get("/{resource_id}/coming")
async def coming(resource_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Les rendez-vous encore à son nom, à montrer avant et après un départ."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return {"bookings": await _coming(conn, resource_id)}


class HandoverIn(BaseModel):
    to: UUID


@router.post("/{resource_id}/handover")
async def handover(resource_id: UUID, body: HandoverIn, auth: Auth = Depends(admin)) -> dict:
    """Confier ses rendez-vous à venir à une collègue, un par un, avec les règles de l'agenda. Les heures ne changent pas, aucun message ne part."""
    from . import agenda
    if body.to == resource_id:
        raise api_error(422, "same_person", "Choisissez une autre personne.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = await _coming(conn, resource_id)
    given, stay = 0, []
    for b in rows:
        try:
            await agenda.move(b["id"], agenda.MoveIn(was=b["starts_at"], resource_id=body.to, notify=False), auth)
            given += 1
        except HTTPException as e:
            if e.status_code != 409:
                raise
            stay.append(b)   # la place est déjà prise, ou la personne ne travaille pas à cette heure
    return {"given": given, "stay": stay}


class AccessIn(BaseModel):
    email: EmailStr


async def _invite(resource_id, email: str, name: str, background: BackgroundTasks, auth: Auth) -> None:
    from .identity import _new_account_token
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        res = await fetch_one(conn, "SELECT user_id FROM resource WHERE id = :r", r=resource_id)
        if not res:
            raise api_error(404, "not_found", "Collaborateur introuvable.")
        user = await fetch_one(conn, "SELECT id, password_hash FROM app_user WHERE email = :e", e=email)
        if user:
            other = await fetch_one(conn, "SELECT r.id FROM resource r WHERE r.user_id = :u AND r.id <> :r", u=user["id"], r=resource_id)
            if other:
                raise api_error(409, "already_linked", "Cette adresse est déjà liée à un autre collaborateur.")
            m = await fetch_one(conn, "SELECT role FROM membership WHERE user_id = :u AND tenant_id = :t", u=user["id"], t=auth.tenant_id)
            if m and m["role"] != "employee":
                # Le responsable lui-même : on relie simplement son compte à sa colonne d'agenda.
                await execute(conn, "UPDATE resource SET user_id = :u WHERE id = :r", u=user["id"], r=resource_id)
                return
        else:
            user = await fetch_one(conn, "INSERT INTO app_user (email, full_name) VALUES (:e, :n) RETURNING id, password_hash",
                                   e=email, n=name.strip())
        await execute(conn, "INSERT INTO membership (tenant_id, user_id, role) VALUES (:t, :u, 'employee') ON CONFLICT DO NOTHING",
                      t=auth.tenant_id, u=user["id"])
        await execute(conn, "UPDATE resource SET user_id = :u WHERE id = :r", u=user["id"], r=resource_id)
        token = await _new_account_token(conn, user["id"], "password_reset", INVITE_TTL) if not user["password_hash"] else None
        tenant = await fetch_one(conn, "SELECT name, settings FROM tenant WHERE id = :t", t=auth.tenant_id)
    base = get_settings().public_base_url.rstrip("/")
    first = name.split()[0]
    if lang_of(tenant) == "pt":
        access = (f"Crie a sua palavra-passe (link válido durante 7 dias): {base}/pt/nova-palavra-passe?jeton={token}" if token
                  else f"Inicie sessão com a sua conta Veanio habitual: {base}/pt/entrar")
        background.add_task(
            account_mail.send, email, f"O seu acesso à agenda de {tenant['name']}",
            f"Olá {first},\n\n{auth.full_name} adicionou-o(a) à equipa de {tenant['name']} no Veanio.\n"
            f"Vai ver as suas marcações e receber uma notificação a cada nova marcação.\n\n{access}\n\n"
            f"No Android, a aplicação Veanio: {base}/pt/aplicacao{account_mail.SIGNATURE_PT}")
        return
    access = (f"Créez votre mot de passe (lien valable 7 jours) : {base}/mot-de-passe/nouveau?jeton={token}" if token
              else f"Connectez-vous avec votre compte Veanio habituel : {base}/connexion")
    background.add_task(
        account_mail.send, email, f"Votre accès à l'agenda de {tenant['name']}",
        f"Bonjour {first},\n\n{auth.full_name} vous a ajouté(e) à l'équipe de {tenant['name']} sur Veanio.\n"
        f"Vous verrez vos rendez-vous et recevrez une notification à chaque nouveau rendez-vous.\n\n{access}\n\n"
        f"Sur Android, l'application Veanio : {base}/application{account_mail.SIGNATURE}")


@router.post("/{resource_id}/access")
async def give_access(resource_id: UUID, body: AccessIn, background: BackgroundTasks, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        res = await fetch_one(conn, "SELECT name FROM resource WHERE id = :r", r=resource_id)
    if not res:
        raise api_error(404, "not_found", "Collaborateur introuvable.")
    await _invite(resource_id, str(body.email), res["name"], background, auth)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        members = await _member_view(conn)
    return next(m for m in members if m["id"] == str(resource_id))


@router.delete("/{resource_id}/access")
async def remove_access(resource_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Retire l'accès du salarié (ses rendez-vous restent dans l'agenda)."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        res = await fetch_one(conn, "SELECT user_id FROM resource WHERE id = :r", r=resource_id)
        if not res:
            raise api_error(404, "not_found", "Collaborateur introuvable.")
        if res["user_id"]:
            m = await fetch_one(conn, "SELECT role FROM membership WHERE user_id = :u AND tenant_id = :t", u=res["user_id"], t=auth.tenant_id)
            if m and m["role"] != "employee":
                raise api_error(409, "owner_access", "Impossible de retirer l'accès du responsable.")
            await execute(conn, "DELETE FROM membership WHERE user_id = :u AND tenant_id = :t AND role = 'employee'",
                          u=res["user_id"], t=auth.tenant_id)
            await execute(conn, "DELETE FROM user_session WHERE user_id = :u AND tenant_id = :t", u=res["user_id"], t=auth.tenant_id)
            await execute(conn, "DELETE FROM device_token WHERE user_id = :u", u=res["user_id"])
            await execute(conn, "UPDATE resource SET user_id = NULL WHERE id = :r", r=resource_id)
    return {"ok": True}
