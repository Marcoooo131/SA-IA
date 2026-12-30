"""Avis clients vérifiés.

Après chaque rendez-vous honoré, le client reçoit un e-mail avec un lien personnel pour noter le professionnel
(1 à 5 étoiles, commentaire facultatif). Un avis par rendez-vous : seuls de vrais clients peuvent noter.
La moyenne s'affiche sur la page de réservation et dans l'annuaire. Le professionnel peut répondre publiquement
et signaler un avis à l'équipe Veanio ; il ne peut ni le modifier ni le supprimer (Code de la consommation, L111-7-2).
"""
from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel, Field
from sqlalchemy.exc import DBAPIError

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..langues import Lang, lang_of, site_url
from ..ratelimit import limit
from ..security import new_token, token_hash

router = APIRouter(prefix="/api/reviews", tags=["avis"])
public_router = APIRouter(prefix="/api/public", tags=["public"])
admin = require_role("admin")
member = require_role("member")


def _iso(v: Any) -> Any:
    return v.isoformat() if isinstance(v, datetime) else v


def _author(first: str | None, last: str | None) -> str:
    first = (first or "").strip() or "Client"
    return f"{first} {last.strip()[0]}." if last and last.strip() else first


async def summary(conn) -> dict[str, Any] | None:
    """Moyenne et nombre d'avis publiés de l'entreprise courante (None si aucun, ou base sans la migration 0021)."""
    try:
        async with conn.begin_nested():
            row = await fetch_one(conn, "SELECT round(avg(rating)::numeric, 1) AS average, count(*) AS count"
                                        " FROM review WHERE status = 'published'")
    except DBAPIError:
        return None
    if not row or not row["count"]:
        return None
    return {"average": float(row["average"]), "count": int(row["count"])}


async def create_request(conn, tenant_slug: str, booking_id: UUID, lang: Lang = "fr") -> str | None:
    """Prépare l'avis d'un rendez-vous (appelé à l'envoi de l'e-mail) et renvoie le lien personnel, ou None."""
    b = await fetch_one(
        conn, "SELECT b.id, b.tenant_id, b.starts_at, b.status, s.name AS service, c.first_name, c.last_name"
              " FROM booking b JOIN service s ON s.id = b.service_id LEFT JOIN case_file cf ON cf.id = b.case_file_id"
              " LEFT JOIN contact c ON c.id = cf.contact_id WHERE b.id = :b", b=booking_id)
    if not b or b["status"] not in ("confirmed", "completed"):
        return None
    if await fetch_one(conn, "SELECT 1 FROM review WHERE booking_id = :b", b=booking_id):
        return None
    token = new_token()
    await execute(
        conn, "INSERT INTO review (tenant_id, booking_id, token_hash, author_name, service_name, visit_at)"
              " VALUES (:t, :b, :h, :a, :s, :v)",
        t=b["tenant_id"], b=booking_id, h=token_hash(token), a=_author(b["first_name"], b["last_name"]),
        s=b["service"], v=b["starts_at"])
    return site_url(f"/r/{tenant_slug}/avis/{token}", lang)


def _public(r: dict) -> dict:
    return {"id": str(r["id"]), "author": r["author_name"], "rating": r["rating"], "comment": r["comment"],
            "service": r["service_name"], "visit_at": _iso(r["visit_at"]), "submitted_at": _iso(r["submitted_at"]),
            "reply": r["reply"], "replied_at": _iso(r["replied_at"])}


async def published(conn, limit_n: int = 20) -> list[dict]:
    try:
        async with conn.begin_nested():
            rows = await fetch_all(conn, "SELECT * FROM review WHERE status = 'published' ORDER BY submitted_at DESC LIMIT :n",
                                   n=limit_n)
    except DBAPIError:
        return []
    return [_public(r) for r in rows]


# ----------------------------------------------------------------------------- pages publiques

async def _tenant(slug: str) -> dict:
    from .public import _tenant_or_404
    async with tx(public_slug=slug) as conn:
        return await _tenant_or_404(conn, slug)


@public_router.get("/{slug}/reviews")
async def list_public(slug: str) -> dict:
    tenant = await _tenant(slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        return {"summary": await summary(conn), "reviews": await published(conn)}


async def _by_token(conn, token: str) -> dict:
    row = await fetch_one(conn, "SELECT * FROM review WHERE token_hash = :h", h=token_hash(token))
    if not row:
        raise api_error(404, "not_found", "Ce lien d'avis n'est pas valide.")
    return row


@public_router.get("/{slug}/reviews/token/{token}", dependencies=[Depends(limit("review", 60, 600))])
async def review_form(slug: str, token: str) -> dict:
    tenant = await _tenant(slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        r = await _by_token(conn, token)
    return {"tenant_name": tenant["name"], "service": r["service_name"], "visit_at": _iso(r["visit_at"]),
            "author": r["author_name"], "done": r["status"] != "requested", "rating": r["rating"], "comment": r["comment"]}


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)


@public_router.post("/{slug}/reviews/token/{token}", dependencies=[Depends(limit("review", 20, 600))])
async def submit(slug: str, token: str, body: ReviewIn, background: BackgroundTasks) -> dict:
    tenant = await _tenant(slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        r = await _by_token(conn, token)
        if r["status"] != "requested":
            raise api_error(409, "already_reviewed", "Vous avez déjà donné votre avis pour ce rendez-vous. Merci !")
        await execute(conn, "UPDATE review SET rating = :r, comment = :c, status = 'published', submitted_at = now()"
                            " WHERE id = :i", r=body.rating, c=(body.comment or "").strip() or None, i=r["id"])
        notify = await fetch_one(conn, "SELECT notification_email FROM tenant WHERE id = :t", t=tenant["id"])
    if notify and notify["notification_email"]:
        from . import account_mail
        stars = "★" * body.rating + "☆" * (5 - body.rating)
        said, where = (body.comment or "").strip(), f"{get_settings().public_base_url}/app/avis"
        subject, text = (
            f"Nova opinião de cliente: {stars}",
            f"{r['author_name']} deixou uma opinião ({body.rating}/5) depois de «{r['service_name']}».\n\n{said}\n\nResponder publicamente: {where}",
        ) if lang_of(tenant) == "pt" else (
            f"Nouvel avis client : {stars}",
            f"{r['author_name']} a laissé un avis ({body.rating}/5) après « {r['service_name']} ».\n\n{said}\n\nRépondre publiquement : {where}",
        )
        background.add_task(account_mail.send, notify["notification_email"], subject, text)
    return {"ok": True}


# ----------------------------------------------------------------------------- espace professionnel

def _pro(r: dict) -> dict:
    return {**_public(r), "status": r["status"], "reported": r["reported_at"] is not None, "report_reason": r["report_reason"]}


@router.get("")
async def list_mine(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        rows = await fetch_all(conn, "SELECT * FROM review WHERE status <> 'requested' ORDER BY submitted_at DESC LIMIT 200")
        return {"summary": await summary(conn), "reviews": [_pro(r) for r in rows]}


class ReplyIn(BaseModel):
    reply: str = Field(max_length=1000)


@router.put("/{review_id}/reply")
async def reply(review_id: UUID, body: ReplyIn, auth: Auth = Depends(admin)) -> dict:
    text = body.reply.strip() or None
    async with tx(tenant_id=auth.tenant_id) as conn:
        row = await fetch_one(conn, "UPDATE review SET reply = CAST(:r AS text), replied_at = CASE WHEN CAST(:r AS text) IS NULL THEN NULL ELSE now() END"
                                    " WHERE id = :i AND status <> 'requested' RETURNING *", r=text, i=review_id)
    if not row:
        raise api_error(404, "not_found", "Avis introuvable.")
    return _pro(row)


class ReportIn(BaseModel):
    reason: str = Field(min_length=5, max_length=500)


@router.post("/{review_id}/report")
async def report(review_id: UUID, body: ReportIn, background: BackgroundTasks, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        row = await fetch_one(conn, "UPDATE review SET reported_at = now(), report_reason = :r WHERE id = :i"
                                    " AND status = 'published' RETURNING *", r=body.reason.strip(), i=review_id)
        tenant = await fetch_one(conn, "SELECT name FROM tenant WHERE id = :t", t=auth.tenant_id)
    if not row:
        raise api_error(404, "not_found", "Avis introuvable.")
    s = get_settings()
    if s.sales_inbox:
        from . import account_mail
        background.add_task(
            account_mail.send, s.sales_inbox, f"Avis signalé : {tenant['name']}",
            f"{tenant['name']} signale l'avis de {row['author_name']} ({row['rating']}/5) :\n\n« {row['comment'] or ''} »\n\n"
            f"Motif : {body.reason}\n\nÀ examiner dans le back-office : {s.public_base_url}/crm/compte?id={auth.tenant_id}")
    return _pro(row)
