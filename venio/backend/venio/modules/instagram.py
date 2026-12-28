"""Instagram dans l'espace d'une entreprise : relier son compte, préparer et programmer, publier, voir les résultats, trouver des idées.

Même moteur que les comptes de Veanio (social.py pour la connexion et les chiffres, publications.py pour l'envoi sans doublon), mais
chaque ligne est cloisonnée par entreprise. Rien ne part sans la validation d'un responsable de l'entreprise.

Deux façons de publier :
- automatique : le compte Instagram professionnel est relié. Réservé aux comptes pilotes tant que Meta n'a pas validé
  l'application (VENIO_INSTAGRAM_OPEN et VENIO_INSTAGRAM_PILOTS) ;
- manuelle, ouverte à tous : à l'heure choisie, l'entreprise reçoit un rappel et partage depuis son téléphone.
Le jeton d'accès est chiffré et ne sort jamais du serveur. Aucun appel extérieur pendant une transaction.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import re
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal
from urllib.parse import urlencode, urlsplit
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, Form, Query, Request
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel, Field

from .. import storage
from ..billing.service import public_blocked
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, Staff, require_role, require_staff, staff_role_for
from ..errors import api_error
from ..ratelimit import limit
from ..security import decrypt_secret, encrypt_secret, signed_token, unsign_token
from . import account_mail, alerts, lots, promotions, publications, push, reviews, social
from .privacy import audit
from .publications import MAX_ATTEMPTS, MAX_PHOTOS, MAX_STORED, PREPARING, RETRY, _container, _find, _forget, _ig, _now, _prepare, _refusal, _title, _urls
from .social import METRICS, SocialError

log = logging.getLogger("venio.instagram")
router = APIRouter(prefix="/api/instagram", tags=["Instagram"])
public_router = APIRouter(prefix="/api/public/instagram", tags=["Instagram"])
crm_router = APIRouter(prefix="/api/crm/instagram-clients", tags=["back-office"])
admin = require_role("admin")

PURPOSE = "instagram-client"
FILES = f"{router.prefix}/publications"
STATE_SECONDS = 900
PER_TENANT = 200 * 1024 * 1024       # place des vidéos en attente, par entreprise
PLANNED = 60                         # publications en attente, par entreprise


def _base() -> str:
    return get_settings().public_base_url.rstrip("/")


def _pilots() -> set[str]:
    return {x.strip().lower() for x in get_settings().instagram_pilots.split(",") if x.strip()}


async def _tenant(conn, tenant_id: UUID) -> dict[str, Any]:
    return await fetch_one(conn, "SELECT id, slug, name, vertical, city, timezone, is_demo, settings, notification_email FROM tenant WHERE id = :t", t=tenant_id)


async def _available(conn, auth: Auth, tenant: dict[str, Any]) -> bool:
    """La connexion automatique est-elle ouverte à cette entreprise ?"""
    if not social.configured("instagram") or tenant["is_demo"]:
        return False
    return get_settings().instagram_open or tenant["slug"].lower() in _pilots() or bool(await staff_role_for(conn, auth.user_id, auth.email))


def _link(tenant: dict[str, Any]) -> str:
    """Lien à mettre dans la bio : l'étiquette permet de compter les rendez-vous venus d'Instagram."""
    other = ((tenant["settings"] or {}).get("complement") or {})
    return other["booking_url"] if other.get("enabled") and other.get("booking_url") else f"{_base()}/r/{tenant['slug']}?utm_source=instagram&utm_medium=bio"


# ----------------------------------------------------------------------------- lecture

async def _load(conn, pub_id: UUID, lock: bool = False) -> dict[str, Any]:
    p = await fetch_one(conn, f"SELECT * FROM insta_publication WHERE id = :i{' FOR UPDATE' if lock else ''}", i=pub_id)
    if not p:
        raise api_error(404, "not_found", "Publication introuvable.")
    p["files"] = await fetch_all(conn, "SELECT * FROM insta_file WHERE publication_id = :i ORDER BY position, created_at", i=pub_id)
    return p


def _state(p: dict[str, Any]) -> str:
    return p["status"] if p["validated_at"] else "brouillon"


async def _out(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Même forme que les publications du back-office : l'écran est le même."""
    try:
        urls = await _urls([f for p in items for f in p["files"] if f["uploaded_at"]], root=FILES)
    except Exception:  # noqa: BLE001 — l'aperçu manque, la liste reste lisible
        log.warning("aperçus indisponibles")
        urls = {}
    return [{
        **{k: p[k] for k in ("id", "caption", "brief", "cover_ms", "ai_label", "scheduled_at", "validated_at", "created_at")}, "state": _state(p),
        "files": [{"id": f["id"], "mime": f["mime"], "bytes": f["bytes"], "ready": bool(f["uploaded_at"]), "url": urls.get(f["storage_key"])} for f in p["files"]],
        "files_gone": bool(p["files_gone_at"]),
        "targets": [{"network": "instagram", "mode": p["mode"], "status": _state(p), "url": p["url"], "error": p["error"], "published_at": p["published_at"]}],
    } for p in items]


async def _auto(conn) -> bool:
    """Compte relié, avec le droit de publier, et le dernier échange s'est bien passé."""
    return bool(await fetch_one(conn, "SELECT 1 AS ok FROM insta_account WHERE can_publish AND error IS NULL"))


@router.get("/publications")
async def list_publications(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready48(conn):
            return {"ready": False, "items": []}
        pubs = await fetch_all(conn, "SELECT * FROM insta_publication WHERE status <> 'publie' OR published_at > now() - interval '45 days'"
                                     " ORDER BY scheduled_at NULLS LAST, created_at DESC LIMIT 100")
        files = await fetch_all(conn, "SELECT * FROM insta_file WHERE publication_id = ANY(:i) ORDER BY position, created_at", i=[p["id"] for p in pubs])
        auto = await _auto(conn)
    for p in pubs:
        p["files"] = [f for f in files if f["publication_id"] == p["id"]]
    return {"ready": True, "auto": {"instagram": auto, "tiktok": False}, "items": await _out(pubs)}


async def _results(conn, tenant: dict[str, Any], days: int) -> dict[str, Any]:
    today = social._today()
    start, before = today - timedelta(days=days - 1), today - timedelta(days=days * 2 - 1)

    def at(d: date) -> datetime:
        return datetime(d.year, d.month, d.day, tzinfo=social.PARIS)
    rows = await fetch_all(conn, "SELECT * FROM insta_day WHERE day >= :d ORDER BY day", d=before - timedelta(days=7))
    posts = await fetch_all(conn, "SELECT * FROM insta_post WHERE posted_at >= :d ORDER BY posted_at DESC LIMIT 200", d=at(before))
    recent = [p for p in posts if p["posted_at"] >= at(start)]
    n = await fetch_one(
        conn, "SELECT count(*) FILTER (WHERE b.created_at >= :a)::int AS now, count(*) FILTER (WHERE b.created_at < :a)::int AS before"
              " FROM booking b JOIN case_file c ON c.id = b.case_file_id WHERE b.status IN ('confirmed', 'completed', 'no_show') AND b.created_at >= :b AND c.source->>'utm_source' = 'instagram'",
        a=at(start), b=at(before))
    return {
        "today": today, "bookings": {"current": n["now"], "previous": n["before"]},
        "current": {**social.span(rows, start, today), "posts": len(recent)},
        "previous": {**social.span(rows, before, start - timedelta(days=1)), "posts": len(posts) - len(recent)},
        "days": [{"day": r["day"], **{k: r[k] for k in ("followers", *METRICS)}} for r in rows if r["day"] >= start],
        "posts": [{**{k: p[k] for k in ("external_id", "posted_at", "kind", "caption", "url", *METRICS, "saves")}, "engagement": social.engagement(p)}
                  for p in sorted(recent, key=social.score, reverse=True)[:12]],
        "best": social.best_moments(posts),
    }


@router.get("")
async def overview(jours: int = Query(default=28, ge=7, le=90), auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready48(conn):
            return {"ready": False}
        t = await _tenant(conn, auth.tenant_id)
        acc = await fetch_one(conn, "SELECT username, can_publish, synced_at, error FROM insta_account")
        services = await fetch_all(conn, "SELECT name, price_display FROM service WHERE is_active ORDER BY name LIMIT 12")
        promo = next(iter(await promotions.active(conn)), None)
        return {
            "ready": True, "available": await _available(conn, auth, t), "connected": bool(acc), "account": acc, "link": _link(t),
            "results": await _results(conn, t, jours), "trends": await fetch_all(conn, "SELECT * FROM insta_ideas()"),
            # De quoi écrire des textes vrais, à partir de l'espace de l'entreprise.
            "facts": {"name": t["name"], "vertical": t["vertical"], "city": t["city"], "services": services, "rating": await reviews.summary(conn),
                      "promo": {"name": promo["name"], "label": promotions.label(promo["kind"], promo["value"]), "ends_on": promo["ends_on"]} if promo else None},
        }


# ----------------------------------------------------------------------------- brouillon

class DraftIn(BaseModel):
    caption: str = Field(default="", max_length=2200)
    brief: str | None = Field(default=None, max_length=3000)
    cover_ms: int = Field(default=0, ge=0, le=900_000)
    ai_label: bool = False
    scheduled_at: datetime | None = None


def _values(body: DraftIn) -> dict[str, Any]:
    if body.scheduled_at and body.scheduled_at.tzinfo is None:
        raise api_error(422, "bad_date", "Choisissez une date et une heure.")
    return body.model_dump()


async def _one(auth: Auth, pub_id: UUID) -> dict[str, Any]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        p = await _load(conn, pub_id)
    return (await _out([p]))[0]


async def _draft(conn, pub_id: UUID) -> dict[str, Any]:
    await lots.need48(conn)
    p = await _load(conn, pub_id, lock=True)
    if p["validated_at"]:
        raise api_error(409, "validated", "Cette publication est déjà validée. Repassez-la en brouillon pour la modifier.")
    return p


@router.post("/publications", status_code=201, dependencies=[Depends(limit("insta_create", 60, 600))])
async def create(body: DraftIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
        if (await fetch_one(conn, "SELECT count(*) AS n FROM insta_publication WHERE status <> 'publie'"))["n"] >= PLANNED:
            raise api_error(409, "too_many", f"Vous avez déjà {PLANNED} publications en attente. Supprimez d'anciens brouillons.")
        row = await fetch_one(conn, "INSERT INTO insta_publication (tenant_id, caption, brief, cover_ms, ai_label, scheduled_at, created_by)"
                                    " VALUES (:t, :caption, :brief, :cover_ms, :ai_label, :scheduled_at, :u) RETURNING id", t=auth.tenant_id, u=auth.user_id, **_values(body))
    return await _one(auth, row["id"])


@router.put("/publications/{pub_id}")
async def edit(pub_id: UUID, body: DraftIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _draft(conn, pub_id)
        await execute(conn, "UPDATE insta_publication SET caption = :caption, brief = coalesce(:brief, brief), cover_ms = :cover_ms, ai_label = :ai_label,"
                            " reminded_at = CASE WHEN scheduled_at IS DISTINCT FROM CAST(:scheduled_at AS timestamptz) THEN NULL ELSE reminded_at END,"
                            " scheduled_at = :scheduled_at, updated_at = now() WHERE id = :i", i=pub_id, **_values(body))
    return await _one(auth, pub_id)


@router.delete("/publications/{pub_id}")
async def remove(pub_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Efface la publication de Veanio et ses fichiers. Ce qui est déjà en ligne sur Instagram y reste."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
        p = await _load(conn, pub_id, lock=True)
        if p["status"] == "envoi":
            raise api_error(409, "sending", "L'envoi est en cours. Réessayez dans quelques minutes.")
        await execute(conn, "DELETE FROM insta_publication WHERE id = :i", i=pub_id)
    await _forget([f["storage_key"] for f in p["files"]])
    return {"ok": True}


# ----------------------------------------------------------------------------- fichiers

class FileIn(BaseModel):
    mime: Literal["video/mp4", "video/quicktime", "image/jpeg"]
    bytes: int = Field(ge=1)


@router.post("/publications/{pub_id}/fichiers", status_code=201, dependencies=[Depends(limit("insta_file", 60, 600))])
async def add_file(pub_id: UUID, body: FileIn, auth: Auth = Depends(admin)) -> dict:
    """Réserve la place d'un fichier et donne l'adresse où le navigateur le dépose."""
    if body.bytes > storage.SOCIAL_MAX_BYTES:
        raise api_error(413, "too_big", "Fichier trop lourd : 50 Mo maximum. Raccourcissez la vidéo ou exportez-la en 1080p.")
    file_id = uuid4()
    key = f"entreprises/{auth.tenant_id}/{pub_id}/{file_id}{storage.SOCIAL_MIMES[body.mime]}"
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        p = await _draft(conn, pub_id)
        if (await _tenant(conn, auth.tenant_id))["is_demo"]:
            raise api_error(409, "demo", "Dans l'espace d'essai, les vidéos et photos ne sont pas enregistrées. Créez votre compte pour publier.")
        ready = [f for f in p["files"] if f["uploaded_at"]]
        if ready and (body.mime.startswith("video/") or any(f["mime"].startswith("video/") for f in ready)):
            raise api_error(409, "one_video", "Une publication contient une seule vidéo, ou des photos. Retirez d'abord le fichier en place.")
        if len(ready) >= MAX_PHOTOS:
            raise api_error(409, "too_many", f"{MAX_PHOTOS} photos au maximum par publication.")
        mine = await fetch_one(conn, "SELECT coalesce(sum(bytes), 0)::bigint AS n FROM insta_file")
        if mine["n"] + body.bytes > PER_TENANT:
            raise api_error(409, "full", "Vos publications en attente prennent trop de place. Publiez-en ou supprimez-en une, puis réessayez.")
        if (await fetch_one(conn, "SELECT social_stored() AS n"))["n"] + body.bytes > MAX_STORED:
            await alerts.raise_alert("espace des vidéos plein", "Une entreprise n'a pas pu ajouter sa vidéo : l'espace de stockage des réseaux sociaux est plein. Il faut l'agrandir dans Supabase.")
            raise api_error(409, "full", "L'espace des vidéos est plein pour l'instant. Notre équipe est prévenue, réessayez demain.")
        await execute(conn, "INSERT INTO insta_file (id, tenant_id, publication_id, position, storage_key, mime, bytes) VALUES (:f, :t, :i, :p, :k, :m, :b)",
                      f=file_id, t=auth.tenant_id, i=pub_id, p=max((f["position"] for f in p["files"]), default=-1) + 1, k=key, m=body.mime, b=body.bytes)
    if storage.is_local():
        return {"id": file_id, "upload_url": f"{FILES}/{pub_id}/fichiers/{file_id}/contenu"}
    try:
        return {"id": file_id, "upload_url": await asyncio.to_thread(storage.social_upload_url, key)}
    except Exception:  # noqa: BLE001
        log.exception("adresse de dépôt refusée")
        raise api_error(502, "storage", "Le stockage ne répond pas pour l'instant. Réessayez dans un instant.") from None


async def _file(conn, pub_id: UUID, file_id: UUID) -> dict[str, Any]:
    f = next((f for f in (await _draft(conn, pub_id))["files"] if f["id"] == file_id), None)
    if not f:
        raise api_error(404, "not_found", "Fichier introuvable.")
    return f


@router.put("/publications/{pub_id}/fichiers/{file_id}/contenu")
async def put_file(pub_id: UUID, file_id: UUID, request: Request, auth: Auth = Depends(admin)) -> dict:
    """Dépôt sur le disque, hors Supabase uniquement (ordinateur de développement, tests)."""
    if not storage.is_local():
        raise api_error(404, "not_found", "Fichier introuvable.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        f = await _file(conn, pub_id, file_id)
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > storage.SOCIAL_MAX_BYTES:
            raise api_error(413, "too_big", "Fichier trop lourd : 50 Mo maximum.")
    await asyncio.to_thread(storage.put, f["storage_key"], bytes(data), f["mime"])
    return {"ok": True}


@router.post("/publications/{pub_id}/fichiers/{file_id}/recu")
async def file_received(pub_id: UUID, file_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Le navigateur a fini : on vérifie que le fichier est bien arrivé, en entier."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        f = await _file(conn, pub_id, file_id)
    try:
        size = await asyncio.to_thread(storage.social_size, f["storage_key"])
    except Exception:  # noqa: BLE001
        raise api_error(502, "storage", "Le stockage ne répond pas pour l'instant. Réessayez dans un instant.") from None
    if not size or size != f["bytes"]:
        raise api_error(409, "incomplete", "Le fichier n'est pas arrivé en entier. Renvoyez-le.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        p = await _draft(conn, pub_id)
        others = [x for x in p["files"] if x["uploaded_at"] and x["id"] != file_id]
        if others and (f["mime"].startswith("video/") or any(x["mime"].startswith("video/") for x in others)):
            raise api_error(409, "one_video", "Une publication contient une seule vidéo, ou des photos.")
        await execute(conn, "UPDATE insta_file SET uploaded_at = now() WHERE id = :f", f=file_id)
        await execute(conn, "UPDATE insta_publication SET updated_at = now() WHERE id = :i", i=pub_id)
    return await _one(auth, pub_id)


@router.delete("/publications/{pub_id}/fichiers/{file_id}")
async def remove_file(pub_id: UUID, file_id: UUID, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        f = await _file(conn, pub_id, file_id)
        await execute(conn, "DELETE FROM insta_file WHERE id = :f", f=file_id)
        await execute(conn, "UPDATE insta_publication SET cover_ms = 0, updated_at = now() WHERE id = :i", i=pub_id)
    await _forget([f["storage_key"]])
    return await _one(auth, pub_id)


@router.get("/publications/{pub_id}/fichiers/{file_id}/contenu")
async def get_file(pub_id: UUID, file_id: UUID, auth: Auth = Depends(admin)):
    """Lecture sur le disque, hors Supabase uniquement."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
        f = await fetch_one(conn, "SELECT storage_key, mime FROM insta_file WHERE id = :f AND publication_id = :i", f=file_id, i=pub_id)
    if not f or not storage.is_local() or not (path := storage.storage_root() / f["storage_key"]).is_file():
        raise api_error(404, "not_found", "Fichier introuvable.")
    return FileResponse(path, media_type=f["mime"])


# ----------------------------------------------------------------------------- validation

class ValidateIn(BaseModel):
    now: bool = False


@router.post("/publications/{pub_id}/valider", dependencies=[Depends(limit("insta_validate", 30, 600))])
async def validate(pub_id: UUID, body: ValidateIn, background: BackgroundTasks, auth: Auth = Depends(admin)) -> dict:
    """Programme la publication, ou la lance tout de suite. À partir d'ici, elle part sans autre confirmation."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        p = await _draft(conn, pub_id)
        publications._check({**p, "targets": [{"network": "instagram"}]}, body.now)
        if re.search(r"\[[^\]\n]{2,120}\]", p["caption"]):
            raise api_error(422, "blank_left", "Il reste un passage à compléter entre crochets dans le texte.")
        mode = "auto" if await _auto(conn) else "manuel"
        await execute(conn, "DELETE FROM insta_file WHERE publication_id = :i AND uploaded_at IS NULL", i=pub_id)
        await execute(conn, "UPDATE insta_publication SET validated_at = now(), validated_by = :u, updated_at = now(), mode = :m, status = :s, container_id = NULL, container_at = NULL,"
                            " error = NULL, attempts = 0, next_at = NULL, claimed_at = NULL, scheduled_at = CASE WHEN :now THEN now() ELSE scheduled_at END WHERE id = :i",
                      i=pub_id, u=auth.user_id, m=mode, s="a_faire" if body.now and mode == "manuel" else "programme", now=body.now)
        await audit(conn, auth, "instagram.validate", _title(p["caption"]), {"maintenant": body.now, "automatique": mode == "auto"})
    if body.now and mode == "auto":
        background.add_task(run_due)
    return await _one(auth, pub_id)


async def _settle(auth: Auth, pub_id: UUID) -> None:
    """Avant de retoucher ou de relancer une publication en échec : est-elle déjà en ligne malgré tout ?"""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
        p = await _load(conn, pub_id)
    if p["status"] != "echec" or not p["container_id"]:
        return
    try:
        acc, token = await access_for(auth.tenant_id)
        code, _ = await _container(token, p["container_id"])
    except SocialError as e:
        if not e.reconnect and not e.temporary:   # Instagram ne connaît plus ce conteneur : il n'a pas été publié
            await _save(p, container_id=None, container_at=None)
            return
        raise api_error(502, "social_error", "Instagram ne répond pas : impossible de savoir si la publication est déjà en ligne. " + str(e)) from None
    if code == "PUBLISHED":
        await _published(p, await _find(acc, token, p))
    elif code != "FINISHED":
        await _save(p, container_id=None, container_at=None)


@router.post("/publications/{pub_id}/reprendre")
async def back_to_draft(pub_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Annule la programmation pour modifier la publication."""
    await _settle(auth, pub_id)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        p = await _load(conn, pub_id, lock=True)
        if p["status"] in ("envoi", "publie"):
            raise api_error(409, "too_late", "Trop tard pour la modifier : elle est en cours d'envoi ou déjà en ligne.")
        await execute(conn, "UPDATE insta_publication SET status = 'brouillon', validated_at = NULL, validated_by = NULL, container_id = NULL, container_at = NULL, error = NULL,"
                            " attempts = 0, next_at = NULL, claimed_at = NULL, updated_at = now() WHERE id = :i", i=pub_id)
        await audit(conn, auth, "instagram.unvalidate", _title(p["caption"]))
    return await _one(auth, pub_id)


@router.post("/publications/{pub_id}/instagram/reessayer", dependencies=[Depends(limit("insta_retry", 12, 600))])
async def retry(pub_id: UUID, background: BackgroundTasks, auth: Auth = Depends(admin)) -> dict:
    await _settle(auth, pub_id)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        auto = await _auto(conn)
        # Compte plus relié : la publication se partage à la main.
        await execute(conn, "UPDATE insta_publication SET mode = :m, status = :s, error = NULL, attempts = 0, next_at = now(), claimed_at = NULL WHERE id = :i AND status = 'echec'",
                      i=pub_id, m="auto" if auto else "manuel", s="envoi" if auto else "a_faire")
    if auto:
        background.add_task(run_due)
    return await _one(auth, pub_id)


class DoneIn(BaseModel):
    url: str | None = Field(default=None, max_length=500)


@router.post("/publications/{pub_id}/instagram/publie")
async def mark_done(pub_id: UUID, body: DoneIn, auth: Auth = Depends(admin)) -> dict:
    """L'entreprise l'a publiée elle-même."""
    url = (body.url or "").strip() or None
    host = (urlsplit(url).hostname or "").lower() if url else ""
    if url and (not url.startswith("https://") or not (host == "instagram.com" or host.endswith(".instagram.com"))):
        raise api_error(422, "bad_url", "Collez le lien Instagram de la publication, ou laissez vide.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
        p = await _load(conn, pub_id, lock=True)
        if p["status"] not in ("programme", "a_faire", "echec"):
            raise api_error(409, "bad_state", "Cette publication n'attend rien.")
        await _mark(conn, p, None, url)
    return await _one(auth, pub_id)


# ----------------------------------------------------------------------------- envoi

async def _save(p: dict[str, Any], **values: Any) -> None:
    async with tx(tenant_id=p["tenant_id"]) as conn:
        await execute(conn, f"UPDATE insta_publication SET {', '.join(f'{k} = :{k}' for k in values)} WHERE id = :i", i=p["id"], **values)


async def _mark(conn, p: dict[str, Any], external_id: str | None, url: str | None) -> None:
    await execute(conn, "UPDATE insta_publication SET status = 'publie', external_id = :e, url = :u, error = NULL, published_at = now(), claimed_at = NULL, next_at = NULL WHERE id = :i",
                  i=p["id"], e=external_id, u=url)


async def _published(p: dict[str, Any], found: dict[str, Any]) -> None:
    url = str(found.get("permalink") or "")
    async with tx(tenant_id=p["tenant_id"]) as conn:
        await _mark(conn, p, str(found.get("id") or "")[:100] or None, url[:500] if url.startswith("https://") else None)


async def _send(p: dict[str, Any]) -> None:
    """Une étape de l'envoi : préparer, attendre, publier. Rappelée chaque minute jusqu'au bout (même déroulé que publications.py)."""
    try:
        acc, token = await access_for(p["tenant_id"])
        if not p["container_id"]:
            container = await _prepare(acc, token, p, FILES)
            # Enregistré avant toute publication : c'est ce qui empêche un doublon.
            await _save(p, container_id=container, container_at=_now(), next_at=_now() + timedelta(seconds=30), claimed_at=None)
            return
        code, sub = await _container(token, p["container_id"])
        if code == "PUBLISHED":
            await _published(p, await _find(acc, token, p))
        elif code == "FINISHED":
            done = await _ig("POST", f"{acc['external_id']}/media_publish", "Instagram publication", token, json={"creation_id": p["container_id"]})
            try:
                found = await _ig("GET", str(done["id"]), "Instagram lien", token, params={"fields": "id,permalink"})
            except (SocialError, KeyError):
                found = {"id": done.get("id")}
            await _published(p, found)
        elif code == "IN_PROGRESS":
            if _now() - p["container_at"] > PREPARING:
                raise SocialError("Instagram n'a pas fini de préparer le fichier.")
            await _save(p, next_at=_now() + timedelta(minutes=1), claimed_at=None)
        else:   # ERROR ou EXPIRED : ce conteneur ne sera jamais publié
            await _save(p, container_id=None, container_at=None)
            raise SocialError(_refusal(sub, "Instagram n'a pas réussi à préparer cette publication."), temporary=code == "EXPIRED" or sub in RETRY, sub=sub)
    except SocialError as e:
        await _failed(p, e)


async def _failed(p: dict[str, Any], e: SocialError) -> None:
    tries = p["attempts"] + 1
    if (e.temporary or e.sub in RETRY) and tries < MAX_ATTEMPTS:
        await _save(p, attempts=tries, next_at=_now() + timedelta(minutes=min(2 * tries, 15)), claimed_at=None)
        return
    message = _refusal(e.sub, str(e))
    await _save(p, status="echec", error=message[:300], attempts=tries, claimed_at=None, next_at=None)
    if e.reconnect:
        await _note_error(p["tenant_id"], str(e))
    await _tell(p, "Votre publication Instagram n'est pas partie", f"« {_title(p['caption'])} » n'est pas partie sur Instagram.\n\nPourquoi : {message}\n\nPour corriger ou réessayer :")


async def _tell(p: dict[str, Any], title: str, text: str) -> None:
    """Prévient sur le téléphone et par e-mail la personne qui a validé (à défaut, l'adresse de l'entreprise)."""
    async with tx(tenant_id=p["tenant_id"]) as conn:
        who = await fetch_one(conn, "SELECT u.email FROM membership m JOIN app_user u ON u.id = m.user_id WHERE m.tenant_id = :t AND m.user_id = :u",
                              t=p["tenant_id"], u=p["validated_by"] or p["created_by"])
        tenant = await _tenant(conn, p["tenant_id"])
        try:
            async with conn.begin_nested():
                await push.send_all(conn, title, f"« {_title(p['caption'])[:80]} ». Ouvrez Veanio, rubrique Instagram.", "/app/instagram")
        except Exception:  # noqa: BLE001 — l'e-mail part quand même
            log.warning("notification Instagram non envoyée")
    to = who["email"] if who else tenant["notification_email"]
    if to:
        await account_mail.send(to, title, f"Bonjour,\n\n{text}\n\n{_base()}/app/instagram?publication={p['id']}\n\nL'équipe Veanio")


_running, _reading = asyncio.Lock(), asyncio.Lock()


async def run_due() -> int:
    """Envoie ce qui est arrivé à l'heure, rappelle ce qui se partage à la main. Une seule exécution à la fois."""
    async with _running:
        async with tx() as conn:
            due = await fetch_all(conn, "SELECT * FROM insta_due()") if await lots.ready48(conn) else []
        for d in due:
            try:
                async with tx(tenant_id=d["tenant_id"]) as conn:
                    p = await _load(conn, d["id"])
                    blocked = await public_blocked(conn)
                name = _title(p["caption"])
                if d["what"] == "retard":
                    await _tell(p, "Votre publication Instagram n'est pas partie", f"« {name} » devait partir il y a plus de trois heures. Nous ne l'avons pas publiée en retard sans votre accord.\n\nPour choisir un autre moment :")
                elif blocked:
                    if d["what"] != "rappel":
                        await _save(p, status="echec", error="Votre abonnement Veanio n'est pas actif : la publication n'est pas partie.", claimed_at=None)
                elif d["what"] == "auto":
                    await _send(p)
                elif d["what"] == "manuel":
                    await _tell(p, "C'est l'heure de publier sur Instagram", f"« {name} » est prête. Ouvrez cette page sur votre téléphone, touchez « Partager », et choisissez Instagram :")
                elif any(f["uploaded_at"] for f in p["files"]):
                    await _tell(p, "Votre publication attend votre validation", f"« {name} » est prévue aujourd'hui, mais elle n'est pas encore programmée.\n\nPour la relire et la programmer :")
                else:
                    await _tell(p, "Il manque la photo de votre publication", f"« {name} » est prévue aujourd'hui. Il ne manque qu'une photo ou une vidéo.\n\nPour l'ajouter :")
            except Exception as e:  # noqa: BLE001 — reprise par la prochaine exécution, après le délai de réservation
                log.exception("publication Instagram d'une entreprise")
                await alerts.record(e, "Instagram des entreprises")
        return len(due)


# ----------------------------------------------------------------------------- compte et résultats

async def access_for(tenant_id: UUID) -> tuple[dict[str, Any], str]:
    """Compte relié et jeton valable."""
    secret = get_settings().secret_key
    async with tx(tenant_id=tenant_id) as conn:
        acc = await fetch_one(conn, "SELECT * FROM insta_account")
    access = decrypt_secret(secret, PURPOSE, acc["access_enc"]) if acc else None
    if not acc or not access:
        raise SocialError("Votre compte Instagram n'est plus relié.", reconnect=True)
    if acc["expires_at"] <= datetime.now(timezone.utc) or not acc["external_id"]:
        raise SocialError("L'accès a expiré ou a été retiré. Reconnectez le compte.", reconnect=True)
    return acc, access


async def _note_error(tenant_id: UUID, message: str) -> None:
    async with tx(tenant_id=tenant_id) as conn:
        await execute(conn, "UPDATE insta_account SET error = :e", e=message[:300])


async def sync(tenant_id: UUID) -> None:
    """Relit le compte et enregistre les chiffres. SocialError si Instagram refuse."""
    acc, token = await access_for(tenant_id)
    data = await social._read_instagram(token, 3 if acc["synced_at"] else 28, acc["external_id"])
    today = social._today()
    async with tx(tenant_id=tenant_id) as conn:
        keep = ", ".join(f"{k} = coalesce(excluded.{k}, insta_day.{k})" for k in ("followers", *METRICS))
        for d, values in ({today: {}} | (data["daily"] or {})).items():
            await execute(conn, f"INSERT INTO insta_day (tenant_id, day, followers, views, reach, likes, comments, shares) VALUES (:t, :d, :followers, :views, :reach, :likes, :comments, :shares)"
                                f" ON CONFLICT (tenant_id, day) DO UPDATE SET {keep}, updated_at = now()",
                          t=tenant_id, d=d, **{**dict.fromkeys(METRICS), **values, "followers": data["followers"] if d == today else None})
        for p in data["posts"]:
            await execute(conn, "INSERT INTO insta_post (tenant_id, external_id, posted_at, kind, caption, url, views, reach, likes, comments, shares, saves)"
                                " VALUES (:t, :external_id, :posted_at, :kind, :caption, :url, :views, :reach, :likes, :comments, :shares, :saves)"
                                " ON CONFLICT (tenant_id, external_id) DO UPDATE SET caption = excluded.caption, url = excluded.url, updated_at = now(), "
                                + ", ".join(f"{k} = coalesce(excluded.{k}, insta_post.{k})" for k in (*METRICS, "saves")),
                          t=tenant_id, **{**p, "caption": (p["caption"] or "")[:500] or None, "url": p["url"] if str(p["url"] or "").startswith("https://") else None})
        await execute(conn, "UPDATE insta_account SET username = coalesce(:u, username), external_id = coalesce(:e, external_id), synced_at = now(), claimed_at = now(), error = NULL",
                      u=(data["username"] or "")[:100] or None, e=(data["external_id"] or "")[:100] or None)


async def _try_sync(tenant_id: UUID) -> str | None:
    """Relevé qui n'échoue jamais bruyamment : rend le message à montrer, s'il y en a un."""
    try:
        await sync(tenant_id)
        return None
    except SocialError as e:
        if e.reconnect:   # une panne passagère d'Instagram ne coupe pas l'envoi automatique
            await _note_error(tenant_id, str(e))
        return str(e)


async def run_sync() -> int:
    if _reading.locked():
        return 0
    async with _reading:
        async with tx() as conn:
            due = await fetch_all(conn, "SELECT * FROM insta_sync_due()") if await lots.ready48(conn) else []
        for d in due:
            try:
                await _try_sync(d["tenant_id"])
            except Exception as e:  # noqa: BLE001
                log.exception("relevé Instagram d'une entreprise")
                await alerts.record(e, "relevé Instagram des entreprises")
        return len(due)


async def clean_files() -> int:
    """Efface du stockage les fichiers publiés depuis deux jours et ceux des brouillons oubliés. Le texte reste."""
    async with tx() as conn:
        due = await fetch_all(conn, "SELECT * FROM insta_files_due()") if await lots.ready48(conn) else []
    for d in due:
        async with tx(tenant_id=d["tenant_id"]) as conn:
            keys = [f["storage_key"] for f in await fetch_all(conn, "SELECT storage_key FROM insta_file WHERE publication_id = :i", i=d["id"])]
        if await _forget(keys):
            async with tx(tenant_id=d["tenant_id"]) as conn:
                await execute(conn, "DELETE FROM insta_file WHERE publication_id = :i AND storage_key = ANY(:k)", i=d["id"], k=keys)
                await execute(conn, "UPDATE insta_publication SET files_gone_at = now() WHERE id = :i", i=d["id"])
    return len(due)


async def tick(minute: int) -> None:
    """Appelé chaque minute par le worker, sans le bloquer."""
    try:
        if not _running.locked():
            await run_due()
        if minute % 5 == 2:
            await run_sync()
        if minute % 60 == 9:
            await clean_files()
    except Exception as e:  # noqa: BLE001
        log.exception("Instagram des entreprises")
        await alerts.record(e, "Instagram des entreprises")


@router.post("/connect", dependencies=[Depends(limit("insta_connect", 20, 600))])
async def connect(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
        if not await _available(conn, auth, await _tenant(conn, auth.tenant_id)):
            raise api_error(409, "not_open", "L'envoi automatique n'est pas encore ouvert. En attendant, programmez vos publications : vous recevez un rappel et vous partagez depuis votre téléphone.")
    return {"url": social.authorize_url(signed_token(get_settings().secret_key, "insta-oauth", f"{auth.tenant_id}:{auth.user_id}:{int(time.time()) + STATE_SECONDS}"))}


@router.get("/callback", dependencies=[Depends(limit("insta_callback", 30, 600))])
async def callback(code: str = Query(default="", max_length=2000), state: str = Query(default="", max_length=600), error: str = Query(default="", max_length=200),
                   auth: Auth = Depends(admin)) -> RedirectResponse:
    """Retour d'Instagram. L'état signé doit correspondre à la personne et à l'entreprise de la session en cours."""
    def back(result: str) -> RedirectResponse:
        return RedirectResponse(f"{_base()}/app/instagram?retour={result}", status_code=303)
    if error or not code:
        return back("refuse")
    tenant, _, rest = (unsign_token(get_settings().secret_key, "insta-oauth", state) or "").partition(":")
    user, _, until = rest.partition(":")
    if tenant != str(auth.tenant_id) or user != str(auth.user_id) or not until.isdigit() or int(until) < time.time():
        return back("expire")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
        if not await _available(conn, auth, await _tenant(conn, auth.tenant_id)):
            return back("erreur")
        old = await fetch_one(conn, "SELECT external_id FROM insta_account")
    try:
        t = await social._exchange("instagram", code.removesuffix("#_"), (old["external_id"],) if old else ())
    except social.NoAccount:
        return back("vide")
    except (SocialError, KeyError):
        return back("erreur")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if old and old["external_id"] != t["account"]["id"]:   # un autre compte : les chiffres de l'ancien ne se mélangent pas
            await _erase(conn)
        await execute(
            conn, "INSERT INTO insta_account (tenant_id, app_user_id, external_id, username, access_enc, expires_at, can_publish, connected_by, claimed_at) VALUES (:t, :i, :e, :n, :a, :x, :p, :u, now())"
                  " ON CONFLICT (tenant_id) DO UPDATE SET app_user_id = excluded.app_user_id, external_id = excluded.external_id, username = excluded.username, access_enc = excluded.access_enc, expires_at = excluded.expires_at, can_publish = excluded.can_publish,"
                  " refreshed_at = now(), connected_by = excluded.connected_by, connected_at = now(), claimed_at = now(), error = NULL",
            t=auth.tenant_id, i=t["user"], e=t["account"]["id"], n=t["account"]["username"], a=encrypt_secret(get_settings().secret_key, PURPOSE, t["access"]), x=datetime.now(timezone.utc) + timedelta(seconds=t["expires_in"]),
            p=bool(t["publish"]), u=auth.user_id)
        # Déjà programmées, elles partiront maintenant toutes seules.
        if t["publish"]:
            await execute(conn, "UPDATE insta_publication SET mode = 'auto' WHERE status = 'programme' AND scheduled_at > now()")
        await audit(conn, auth, "instagram.connect")
    await _try_sync(auth.tenant_id)
    return back("ok" if t["publish"] else "lecture")


@router.post("/sync", dependencies=[Depends(limit("insta_sync", 6, 600))])
async def sync_now(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
    message = await _try_sync(auth.tenant_id)
    if message:
        raise api_error(502, "social_error", message)
    return {"ok": True}


async def _erase(conn) -> None:
    for table in ("insta_day", "insta_post", "insta_account"):
        await execute(conn, f"DELETE FROM {table} WHERE tenant_id = current_tenant()")
    await execute(conn, "UPDATE insta_publication SET mode = 'manuel' WHERE status = 'programme'")


@router.delete("")
async def disconnect(auth: Auth = Depends(admin)) -> dict:
    """Oublie l'accès et efface les chiffres relevés. Les publications programmées se partagent à la main."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need48(conn)
        if await fetch_one(conn, "SELECT 1 AS ok FROM insta_publication WHERE status = 'envoi'"):
            raise api_error(409, "sending", "Une publication est en cours d'envoi. Réessayez dans quelques minutes.")
        await _erase(conn)
        await audit(conn, auth, "instagram.disconnect")
    return {"ok": True}


# ----------------------------------------------------------------------------- retour et demandes de Meta

@public_router.get("/retour", dependencies=[Depends(limit("insta_return", 60, 600))])
async def returned(code: str = Query(default="", max_length=2000), state: str = Query(default="", max_length=600), error: str = Query(default="", max_length=200)) -> RedirectResponse:
    """Adresse de retour unique, enregistrée chez Meta. L'état signé dit d'où la personne est partie ; c'est là-bas que tout est vérifié."""
    secret = get_settings().secret_key
    to = next((path for purpose, path in (("social-oauth", "/api/crm/social/instagram/callback"), ("insta-oauth", f"{router.prefix}/callback")) if unsign_token(secret, purpose, state)), None)
    query = urlencode({k: v for k, v in (("code", code), ("state", state), ("error", error)) if v})
    return RedirectResponse(f"{_base()}{to}?{query}" if to else f"{_base()}/app/instagram?retour=expire", status_code=303, headers={"Cache-Control": "no-store"})


def _signed_user(message: str) -> str | None:
    """Lit un « signed_request » de Meta : signature HMAC-SHA256 avec le secret de l'application, puis contenu en base64."""
    secret = get_settings().instagram_app_secret
    sig, _, payload = message.partition(".")
    if not secret or not payload:
        return None

    def raw(x: str) -> bytes:
        return base64.urlsafe_b64decode(x + "=" * (-len(x) % 4))
    try:
        if not hmac.compare_digest(raw(sig), hmac.new(secret.encode(), payload.encode(), hashlib.sha256).digest()):
            return None
        data = json.loads(raw(payload))
        return str(data.get("user_id") or "")[:100] or None
    except (ValueError, AttributeError):
        return None


async def _from_meta(signed_request: str) -> str:
    user = _signed_user(signed_request)
    if not user:
        raise api_error(400, "bad_signature", "Demande non reconnue.")
    async with tx() as conn:
        n = (await fetch_one(conn, "SELECT insta_forget(:u) AS n", u=user))["n"] if await lots.ready48(conn) else 0
    log.info("demande de retrait Instagram : %s compte(s)", n)
    return hashlib.sha256(f"{user}:{time.time_ns()}".encode()).hexdigest()[:12]


@public_router.post("/retrait", dependencies=[Depends(limit("insta_meta", 60, 600))])
async def deauthorized(signed_request: str = Form(max_length=4000)) -> dict:
    """« Deauthorize callback » : la personne a retiré Veanio dans les réglages d'Instagram."""
    await _from_meta(signed_request)
    return {"ok": True}


@public_router.post("/suppression", dependencies=[Depends(limit("insta_meta", 60, 600))])
async def deletion(signed_request: str = Form(max_length=4000)) -> dict:
    """« Data deletion request » : effacement immédiat, avec l'adresse de suivi et le numéro demandés par Meta."""
    code = await _from_meta(signed_request)
    return {"url": f"{_base()}/legal/confidentialite?suppression={code}", "confirmation_code": code}


# ----------------------------------------------------------------------------- back-office

@crm_router.get("")
async def clients(staff: Staff = Depends(require_staff("viewer"))) -> dict:
    s = get_settings()
    async with tx(user_id=staff.user_id) as conn:
        ready = await lots.ready48(conn)
        rows = await fetch_all(conn, "SELECT * FROM crm_insta_clients()") if ready else []
        used = (await fetch_one(conn, "SELECT social_stored() AS n"))["n"] if ready else 0
    return {"ready": ready, "configured": social.configured("instagram"), "open": s.instagram_open, "pilots": sorted(_pilots()), "clients": rows,
            "stored": used, "stored_max": MAX_STORED, "deauthorize_uri": f"{_base()}{public_router.prefix}/retrait", "deletion_uri": f"{_base()}{public_router.prefix}/suppression"}

