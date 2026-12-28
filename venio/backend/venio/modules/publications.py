"""Publications de Veanio sur Instagram et TikTok, préparées dans le back-office.

Une publication : un texte, une vidéo ou des photos, un ou deux réseaux, une date. Elle reste un brouillon tant qu'un
administrateur ne l'a pas validée. À l'heure dite :
- mode automatique (Instagram relié avec l'autorisation de publier) : l'envoi passe par l'API officielle ;
- mode manuel (TikTok, ou Instagram pas encore relié) : l'équipe reçoit un rappel et partage la vidéo depuis le téléphone.

Jamais deux fois la même publication : Instagram prépare d'abord un « conteneur », qui ne peut être publié qu'une fois. Son
état est relu avant chaque envoi, y compris après une coupure. Aucun appel extérieur pendant une transaction.
"""
from __future__ import annotations

import asyncio
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .. import storage
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from ..errors import api_error
from ..ratelimit import limit
from . import account_mail, alerts, lots, social
from .crm import _audit
from .social import PARIS, SocialError

log = logging.getLogger("venio.publications")
router = APIRouter(prefix="/api/crm/publications", tags=["back-office"])
viewer, support, admin = (require_staff(r) for r in ("viewer", "support", "admin"))

IG_API = f"{social.IG}/v27.0"
Network = Literal["instagram", "tiktok"]
NAMES = {"instagram": "Instagram", "tiktok": "TikTok"}
HOSTS = {"instagram": "instagram.com", "tiktok": "tiktok.com"}
MAX_PHOTOS = 10
MAX_STORED = 800 * 1024 * 1024        # l'offre gratuite s'arrête à 1 Go pour tout Veanio
KEEP_FILES = timedelta(days=7)        # après publication, le fichier est effacé du stockage
TOO_LATE = timedelta(hours=3)         # serveur arrêté à l'heure prévue : au-delà, on redemande au lieu de publier en pleine nuit
PREPARING = timedelta(minutes=30)
MAX_ATTEMPTS = 8
LEASE = "5 minutes"

# Refus d'Instagram expliqués (error_subcode).
REFUSALS = {
    2207003: "Instagram n'a pas réussi à télécharger le fichier.",
    2207004: "La photo est trop lourde pour Instagram (8 Mo maximum).",
    2207005: "Instagram ne lit pas le format de cette photo.",
    2207009: "Le format de la photo est trop étroit ou trop large pour Instagram.",
    2207010: "Le texte est trop long pour Instagram.",
    2207026: "Instagram ne lit pas cette vidéo. Exportez-la en MP4 (H.264), entre 3 secondes et 15 minutes.",
    2207042: "Instagram limite le nombre de publications par jour. Réessayez demain.",
    2207050: "Le compte Instagram est limité pour l'instant. Ouvrez l'application Instagram pour voir pourquoi.",
    2207051: "Instagram a bloqué cette publication, qu'il prend pour un envoi indésirable.",
    2207052: "Instagram n'a pas réussi à télécharger le fichier.",
}
RETRY = {2207001, 2207003, 2207008, 2207020, 2207027, 2207032, 2207053}


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ----------------------------------------------------------------------------- lecture

async def _load(conn, pub_id: UUID, lock: bool = False) -> dict[str, Any]:
    p = await fetch_one(conn, f"SELECT * FROM social_publication WHERE id = :i{' FOR UPDATE' if lock else ''}", i=pub_id)
    if not p:
        raise api_error(404, "not_found", "Publication introuvable.")
    p["files"] = await fetch_all(conn, "SELECT * FROM social_file WHERE publication_id = :i ORDER BY position, created_at", i=pub_id)
    p["targets"] = await fetch_all(conn, f"SELECT * FROM social_target WHERE publication_id = :i ORDER BY network{' FOR UPDATE' if lock else ''}", i=pub_id)
    return p


def state(p: dict[str, Any]) -> str:
    """L'état le plus pressant des réseaux visés."""
    if not p["validated_at"]:
        return "brouillon"
    seen = {t["status"] for t in p["targets"]}
    return next((s for s in ("echec", "a_faire", "envoi", "programme") if s in seen), "publie")


async def _urls(files: list[dict[str, Any]], seconds: int = 3600, root: str = router.prefix) -> dict[str, str]:
    """Adresse de lecture de chaque fichier : signée et temporaire chez Supabase, réservée à l'équipe connectée en local."""
    if storage.is_local():
        base = get_settings().public_base_url.rstrip("/")
        return {f["storage_key"]: f"{base}{root}/{f['publication_id']}/fichiers/{f['id']}/contenu" for f in files}
    return await asyncio.to_thread(storage.social_read_urls, [f["storage_key"] for f in files], seconds)


async def _out(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    try:
        urls = await _urls([f for p in items for f in p["files"] if f["uploaded_at"] and not p["files_gone_at"]])
    except Exception:  # noqa: BLE001 — l'aperçu manque, la liste reste lisible
        log.warning("aperçus indisponibles")
        urls = {}
    return [{
        **{k: p[k] for k in ("id", "caption", "cover_ms", "ai_label", "scheduled_at", "validated_at", "created_at")}, "state": state(p),
        "files": [{"id": f["id"], "mime": f["mime"], "bytes": f["bytes"], "ready": bool(f["uploaded_at"]), "url": urls.get(f["storage_key"])} for f in p["files"]],
        "files_gone": bool(p["files_gone_at"]),
        "targets": [{k: t[k] for k in ("network", "mode", "status", "url", "error", "published_at")} for t in p["targets"]],
    } for p in items]


async def _auto(conn) -> bool:
    """Instagram est relié, avec le droit de publier, et le dernier échange s'est bien passé."""
    return bool(await fetch_one(conn, "SELECT 1 AS ok FROM social_account WHERE network = 'instagram' AND can_publish AND error IS NULL"))


@router.get("")
async def overview(staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        if not await lots.ready46(conn):
            return {"ready": False, "items": []}
        pubs = await fetch_all(
            conn, "SELECT p.* FROM social_publication p WHERE p.validated_at IS NULL OR p.scheduled_at > now() - interval '45 days'"
                  " OR EXISTS (SELECT 1 FROM social_target t WHERE t.publication_id = p.id AND t.status <> 'publie') ORDER BY p.scheduled_at NULLS LAST, p.created_at DESC LIMIT 100")
        ids = [p["id"] for p in pubs]
        files = await fetch_all(conn, "SELECT * FROM social_file WHERE publication_id = ANY(:i) ORDER BY position, created_at", i=ids)
        targets = await fetch_all(conn, "SELECT * FROM social_target WHERE publication_id = ANY(:i) ORDER BY network", i=ids)
        auto = await _auto(conn)
    for p in pubs:
        p["files"] = [f for f in files if f["publication_id"] == p["id"]]
        p["targets"] = [t for t in targets if t["publication_id"] == p["id"]]
    return {"ready": True, "auto": {"instagram": auto, "tiktok": False}, "items": await _out(pubs)}


# ----------------------------------------------------------------------------- brouillon

class DraftIn(BaseModel):
    caption: str = Field(default="", max_length=2200)
    networks: list[Network] = Field(min_length=1, max_length=2)
    cover_ms: int = Field(default=0, ge=0, le=900_000)
    ai_label: bool = False
    scheduled_at: datetime | None = None


class NewIn(DraftIn):
    content_id: UUID | None = None      # ligne du calendrier marketing à l'origine de la publication


FIELDS = "caption = :caption, cover_ms = :cover_ms, ai_label = :ai_label, scheduled_at = :scheduled_at"


def _values(body: DraftIn) -> dict[str, Any]:
    if body.scheduled_at and body.scheduled_at.tzinfo is None:
        raise api_error(422, "bad_date", "Choisissez une date et une heure.")
    return body.model_dump(include={"caption", "cover_ms", "ai_label", "scheduled_at"})


async def _set_networks(conn, pub_id: UUID, networks: list[str]) -> None:
    await execute(conn, "DELETE FROM social_target WHERE publication_id = :i AND NOT network = ANY(:n)", i=pub_id, n=networks)
    for n in dict.fromkeys(networks):
        await execute(conn, "INSERT INTO social_target (publication_id, network) VALUES (:i, :n) ON CONFLICT DO NOTHING", i=pub_id, n=n)


async def _one(staff: Staff, pub_id: UUID) -> dict[str, Any]:
    async with tx(user_id=staff.user_id) as conn:
        p = await _load(conn, pub_id)
    return (await _out([p]))[0]


async def _draft(conn, pub_id: UUID) -> dict[str, Any]:
    await lots.need46(conn)
    p = await _load(conn, pub_id, lock=True)
    if p["validated_at"]:
        raise api_error(409, "validated", "Cette publication est déjà validée. Repassez-la en brouillon pour la modifier.")
    return p


@router.post("", status_code=201)
async def create(body: NewIn, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await lots.need46(conn)
        row = await fetch_one(conn, "INSERT INTO social_publication (caption, cover_ms, ai_label, scheduled_at, created_by) VALUES (:caption, :cover_ms, :ai_label, :scheduled_at, :u) RETURNING id",
                              **_values(body), u=staff.user_id)
        await _set_networks(conn, row["id"], body.networks)
        if body.content_id:
            await execute(conn, "UPDATE social_target t SET content_id = c.id FROM pilot_content c WHERE c.id = :c AND t.publication_id = :i AND t.network = c.channel"
                                " AND NOT EXISTS (SELECT 1 FROM social_target x WHERE x.content_id = c.id)", c=body.content_id, i=row["id"])
    return await _one(staff, row["id"])


@router.put("/{pub_id}")
async def edit(pub_id: UUID, body: DraftIn, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await _draft(conn, pub_id)
        await execute(conn, f"UPDATE social_publication SET {FIELDS}, updated_at = now() WHERE id = :i", i=pub_id, **_values(body))
        await _set_networks(conn, pub_id, body.networks)
    return await _one(staff, pub_id)


@router.delete("/{pub_id}")
async def remove(pub_id: UUID, staff: Staff = Depends(support)) -> dict:
    """Efface la publication du back-office et ses fichiers. Ce qui est déjà en ligne sur les réseaux y reste."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need46(conn)
        p = await _load(conn, pub_id, lock=True)
        if any(t["status"] == "envoi" for t in p["targets"]):
            raise api_error(409, "sending", "L'envoi est en cours. Réessayez dans quelques minutes.")
        if p["validated_at"] and staff.role not in ("owner", "admin"):
            raise api_error(403, "forbidden", "Seul un administrateur peut supprimer une publication validée.")
        # La ligne du calendrier redevient « à faire » si rien n'est sorti.
        await execute(conn, "UPDATE pilot_content SET status = 'a_faire', updated_at = now() WHERE status = 'programme' AND id = ANY(:c)", c=[t["content_id"] for t in p["targets"] if t["content_id"]])
        await execute(conn, "DELETE FROM social_publication WHERE id = :i", i=pub_id)
    if not p["files_gone_at"]:
        await _forget([f["storage_key"] for f in p["files"]])
    return {"ok": True}


async def _forget(keys: list[str]) -> bool:
    try:
        await asyncio.to_thread(storage.social_delete, keys)
        return True
    except Exception as e:  # noqa: BLE001
        log.warning("fichiers non effacés (%s)", type(e).__name__)
        return False


# ----------------------------------------------------------------------------- fichiers

class FileIn(BaseModel):
    mime: Literal["video/mp4", "video/quicktime", "image/jpeg"]
    bytes: int = Field(ge=1)


@router.post("/{pub_id}/fichiers", status_code=201, dependencies=[Depends(limit("social_file", 60, 600))])
async def add_file(pub_id: UUID, body: FileIn, staff: Staff = Depends(support)) -> dict:
    """Réserve la place d'un fichier et donne l'adresse où le navigateur le dépose."""
    if body.bytes > storage.SOCIAL_MAX_BYTES:
        raise api_error(413, "too_big", "Fichier trop lourd : 50 Mo maximum. Raccourcissez la vidéo ou exportez-la en 1080p.")
    file_id = uuid4()
    key = f"publications/{pub_id}/{file_id}{storage.SOCIAL_MIMES[body.mime]}"
    async with tx(user_id=staff.user_id) as conn:
        p = await _draft(conn, pub_id)
        ready = [f for f in p["files"] if f["uploaded_at"]]
        video = body.mime.startswith("video/")
        if ready and (video or any(f["mime"].startswith("video/") for f in ready)):
            raise api_error(409, "one_video", "Une publication contient une seule vidéo, ou des photos. Retirez d'abord le fichier en place.")
        if len(ready) >= MAX_PHOTOS:
            raise api_error(409, "too_many", f"{MAX_PHOTOS} photos au maximum par publication.")
        used = await fetch_one(conn, "SELECT social_stored() AS n" if await lots.ready48(conn) else   # vidéos des entreprises comprises
                               "SELECT coalesce(sum(f.bytes), 0)::bigint AS n FROM social_file f JOIN social_publication x ON x.id = f.publication_id WHERE x.files_gone_at IS NULL")
        if used["n"] + body.bytes > MAX_STORED:
            raise api_error(409, "full", "L'espace des vidéos est plein. Supprimez d'anciens brouillons, puis réessayez.")
        await execute(conn, "INSERT INTO social_file (id, publication_id, position, storage_key, mime, bytes) VALUES (:f, :i, :p, :k, :m, :b)",
                      f=file_id, i=pub_id, p=max((f["position"] for f in p["files"]), default=-1) + 1, k=key, m=body.mime, b=body.bytes)
    if storage.is_local():
        return {"id": file_id, "upload_url": f"/api/crm/publications/{pub_id}/fichiers/{file_id}/contenu"}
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


@router.put("/{pub_id}/fichiers/{file_id}/contenu")
async def put_file(pub_id: UUID, file_id: UUID, request: Request, staff: Staff = Depends(support)) -> dict:
    """Dépôt sur le disque, hors Supabase uniquement (ordinateur de développement, tests)."""
    if not storage.is_local():
        raise api_error(404, "not_found", "Fichier introuvable.")
    async with tx(user_id=staff.user_id) as conn:
        f = await _file(conn, pub_id, file_id)
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > storage.SOCIAL_MAX_BYTES:
            raise api_error(413, "too_big", "Fichier trop lourd : 50 Mo maximum.")
    await asyncio.to_thread(storage.put, f["storage_key"], bytes(data), f["mime"])
    return {"ok": True}


@router.post("/{pub_id}/fichiers/{file_id}/recu")
async def file_received(pub_id: UUID, file_id: UUID, staff: Staff = Depends(support)) -> dict:
    """Le navigateur a fini : on vérifie que le fichier est bien arrivé, en entier."""
    async with tx(user_id=staff.user_id) as conn:
        f = await _file(conn, pub_id, file_id)
    try:
        size = await asyncio.to_thread(storage.social_size, f["storage_key"])
    except Exception:  # noqa: BLE001
        raise api_error(502, "storage", "Le stockage ne répond pas pour l'instant. Réessayez dans un instant.") from None
    if not size or size != f["bytes"]:
        raise api_error(409, "incomplete", "Le fichier n'est pas arrivé en entier. Renvoyez-le.")
    async with tx(user_id=staff.user_id) as conn:
        p = await _draft(conn, pub_id)
        others = [x for x in p["files"] if x["uploaded_at"] and x["id"] != file_id]
        if others and (f["mime"].startswith("video/") or any(x["mime"].startswith("video/") for x in others)):
            raise api_error(409, "one_video", "Une publication contient une seule vidéo, ou des photos.")
        await execute(conn, "UPDATE social_file SET uploaded_at = now() WHERE id = :f", f=file_id)
        await execute(conn, "UPDATE social_publication SET updated_at = now() WHERE id = :i", i=pub_id)
    return await _one(staff, pub_id)


@router.delete("/{pub_id}/fichiers/{file_id}")
async def remove_file(pub_id: UUID, file_id: UUID, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        f = await _file(conn, pub_id, file_id)
        await execute(conn, "DELETE FROM social_file WHERE id = :f", f=file_id)
        await execute(conn, "UPDATE social_publication SET cover_ms = 0, updated_at = now() WHERE id = :i", i=pub_id)
    await _forget([f["storage_key"]])
    return await _one(staff, pub_id)


@router.get("/{pub_id}/fichiers/{file_id}/contenu")
async def get_file(pub_id: UUID, file_id: UUID, staff: Staff = Depends(viewer)):
    """Lecture sur le disque, hors Supabase uniquement."""
    async with tx(user_id=staff.user_id) as conn:
        await lots.need46(conn)
        f = await fetch_one(conn, "SELECT storage_key, mime FROM social_file WHERE id = :f AND publication_id = :i", f=file_id, i=pub_id)
    if not f or not storage.is_local() or not (path := storage.storage_root() / f["storage_key"]).is_file():
        raise api_error(404, "not_found", "Fichier introuvable.")
    return FileResponse(path, media_type=f["mime"])


# ----------------------------------------------------------------------------- validation

class ValidateIn(BaseModel):
    now: bool = False


def _check(p: dict[str, Any], now: bool) -> None:
    files = [f for f in p["files"] if f["uploaded_at"]]
    if not files:
        raise api_error(422, "no_file", "Ajoutez une vidéo ou une photo.")
    if not p["caption"].strip():
        raise api_error(422, "no_caption", "Écrivez le texte de la publication.")
    tags = 5 if any(t["network"] == "instagram" for t in p["targets"]) else 30   # Instagram : 5 au lieu de 30 depuis décembre 2025
    if len(re.findall(r"#\w+", p["caption"])) > tags:
        raise api_error(422, "too_many_tags", f"{tags} mots-dièse au maximum. Gardez les plus précis.")
    if len(re.findall(r"(?<!\w)@\w+", p["caption"])) > 20:
        raise api_error(422, "too_many_mentions", "Instagram accepte 20 comptes cités au maximum.")
    if not now:
        if not p["scheduled_at"]:
            raise api_error(422, "no_date", "Choisissez une date et une heure.")
        if p["scheduled_at"] < _now() - timedelta(minutes=1):
            raise api_error(422, "past_date", "Cette heure est déjà passée. Choisissez-en une autre.")
        if p["scheduled_at"] > _now() + timedelta(days=180):
            raise api_error(422, "far_date", "Choisissez une date dans les six prochains mois.")


def _title(caption: str) -> str:
    return (next((x.strip() for x in caption.splitlines() if x.strip()), "") or "Publication")[:160]


@router.post("/{pub_id}/valider", dependencies=[Depends(limit("social_validate", 30, 600))])
async def validate(pub_id: UUID, body: ValidateIn, background: BackgroundTasks, staff: Staff = Depends(admin)) -> dict:
    """Programme la publication, ou la lance tout de suite. À partir d'ici, elle part sans autre confirmation."""
    async with tx(user_id=staff.user_id) as conn:
        p = await _draft(conn, pub_id)
        _check(p, body.now)
        auto = await _auto(conn)
        await execute(conn, "DELETE FROM social_file WHERE publication_id = :i AND uploaded_at IS NULL", i=pub_id)
        row = await fetch_one(conn, "UPDATE social_publication SET validated_at = now(), validated_by = :u, updated_at = now(),"
                                    " scheduled_at = CASE WHEN :now THEN now() ELSE scheduled_at END WHERE id = :i RETURNING scheduled_at", i=pub_id, u=staff.user_id, now=body.now)
        day = row["scheduled_at"].astimezone(PARIS).date()
        for t in p["targets"]:
            mode = "auto" if t["network"] == "instagram" and auto else "manuel"
            content = t["content_id"]
            if content:
                await execute(conn, "UPDATE pilot_content SET status = 'programme', planned_on = :d, updated_at = now() WHERE id = :c AND status <> 'publie'", c=content, d=day)
            else:
                content = (await fetch_one(conn, "INSERT INTO pilot_content (title, channel, status, planned_on, assignee_id, created_by) VALUES (:t, :n, 'programme', :d, :u, :u) RETURNING id",
                                           t=_title(p["caption"]), n=t["network"], d=day, u=staff.user_id))["id"]
            await execute(conn, "UPDATE social_target SET mode = :m, status = :s, content_id = :c, container_id = NULL, container_at = NULL, error = NULL, attempts = 0, next_at = NULL, claimed_at = NULL"
                                " WHERE publication_id = :i AND network = :n", i=pub_id, n=t["network"], m=mode, c=content, s="a_faire" if body.now and mode == "manuel" else "programme")
    await _audit(staff, "social_validate", None, {"publication": str(pub_id), "networks": [t["network"] for t in p["targets"]], "now": body.now})
    if body.now:
        background.add_task(run_due)
    return await _one(staff, pub_id)


async def _settle(actor: UUID, pub_id: UUID) -> None:
    """Avant de retoucher ou de relancer une publication en échec : est-elle déjà en ligne malgré tout ?"""
    async with tx(user_id=actor) as conn:
        await lots.need46(conn)
        p = await _load(conn, pub_id)
    for t in p["targets"]:
        if t["status"] != "echec" or not t["container_id"]:
            continue
        try:
            acc, token = await social.access_for("instagram", actor)
            code, _ = await _container(token, t["container_id"])
        except SocialError as e:
            if not e.reconnect and not e.temporary:   # Instagram ne connaît plus ce conteneur : il n'a pas été publié
                await _save(actor, t, container_id=None, container_at=None)
                continue
            raise api_error(502, "social_error", "Instagram ne répond pas : impossible de savoir si la publication est déjà en ligne. " + str(e)) from None
        if code == "PUBLISHED":
            await _published(actor, p, t, await _find(token, p))
        elif code != "FINISHED":
            await _save(actor, t, container_id=None, container_at=None)


@router.post("/{pub_id}/reprendre")
async def back_to_draft(pub_id: UUID, staff: Staff = Depends(admin)) -> dict:
    """Annule la programmation pour modifier la publication."""
    await _settle(staff.user_id, pub_id)
    async with tx(user_id=staff.user_id) as conn:
        p = await _load(conn, pub_id, lock=True)
        if any(t["status"] in ("envoi", "publie") for t in p["targets"]):
            raise api_error(409, "too_late", "Trop tard pour la modifier : elle est en cours d'envoi ou déjà en ligne sur un réseau.")
        await execute(conn, "UPDATE social_target SET status = 'brouillon', container_id = NULL, container_at = NULL, error = NULL, attempts = 0, next_at = NULL, claimed_at = NULL WHERE publication_id = :i", i=pub_id)
        await execute(conn, "UPDATE social_publication SET validated_at = NULL, validated_by = NULL, updated_at = now() WHERE id = :i", i=pub_id)
        await execute(conn, "UPDATE pilot_content SET status = 'a_faire', updated_at = now() WHERE status = 'programme' AND id = ANY(:c)", c=[t["content_id"] for t in p["targets"] if t["content_id"]])
    await _audit(staff, "social_unvalidate", None, {"publication": str(pub_id)})
    return await _one(staff, pub_id)


@router.post("/{pub_id}/{network}/reessayer", dependencies=[Depends(limit("social_retry", 12, 600))])
async def retry(pub_id: UUID, network: Network, background: BackgroundTasks, staff: Staff = Depends(admin)) -> dict:
    await _settle(staff.user_id, pub_id)
    async with tx(user_id=staff.user_id) as conn:
        auto = await _auto(conn)
        # Instagram n'est plus relié : la publication passe en partage à la main.
        await execute(conn, "UPDATE social_target SET mode = :m, status = :s, error = NULL, attempts = 0, next_at = now(), claimed_at = NULL WHERE publication_id = :i AND network = :n AND status = 'echec'",
                      i=pub_id, n=network, m="auto" if auto and network == "instagram" else "manuel", s="envoi" if auto and network == "instagram" else "a_faire")
    background.add_task(run_due)
    return await _one(staff, pub_id)


class DoneIn(BaseModel):
    url: str | None = Field(default=None, max_length=500)


@router.post("/{pub_id}/{network}/publie")
async def mark_done(pub_id: UUID, network: Network, body: DoneIn, staff: Staff = Depends(support)) -> dict:
    """L'équipe l'a publiée elle-même."""
    url = (body.url or "").strip() or None
    if url:
        host = (urlsplit(url).hostname or "").lower()
        if not url.startswith("https://") or not (host == HOSTS[network] or host.endswith("." + HOSTS[network])):
            raise api_error(422, "bad_url", f"Collez le lien {NAMES[network]} de la publication, ou laissez vide.")
    async with tx(user_id=staff.user_id) as conn:
        await lots.need46(conn)
        p = await _load(conn, pub_id, lock=True)
        t = next((t for t in p["targets"] if t["network"] == network), None)
        if not t or t["status"] not in ("programme", "a_faire", "echec"):
            raise api_error(409, "bad_state", "Cette publication n'attend rien sur ce réseau.")
        await _mark(conn, p, t, None, url)
    return await _one(staff, pub_id)


# ----------------------------------------------------------------------------- envoi

async def _save(actor: UUID, t: dict[str, Any], **values: Any) -> None:
    async with tx(user_id=actor) as conn:
        await execute(conn, f"UPDATE social_target SET {', '.join(f'{k} = :{k}' for k in values)} WHERE publication_id = :i AND network = :n", i=t["publication_id"], n=t["network"], **values)


async def _mark(conn, p: dict[str, Any], t: dict[str, Any], external_id: str | None, url: str | None) -> None:
    await execute(conn, "UPDATE social_target SET status = 'publie', external_id = :e, url = :u, error = NULL, published_at = now(), claimed_at = NULL, next_at = NULL WHERE publication_id = :i AND network = :n",
                  i=p["id"], n=t["network"], e=external_id, u=url)
    if t["content_id"]:
        await execute(conn, "UPDATE pilot_content SET status = 'publie', published_at = coalesce(published_at, now()), url = coalesce(:u, url), updated_at = now() WHERE id = :c", c=t["content_id"], u=url)


async def _published(actor: UUID, p: dict[str, Any], t: dict[str, Any], found: dict[str, Any]) -> None:
    url = str(found.get("permalink") or "")
    async with tx(user_id=actor) as conn:
        await _mark(conn, p, t, str(found.get("id") or "")[:100] or None, url[:500] if url.startswith("https://") else None)


async def _ig(method: str, path: str, what: str, token: str, **kw: Any) -> dict[str, Any]:
    return await social._json(method, f"{IG_API}/{path}", what, headers={"Authorization": f"Bearer {token}"}, **kw)


async def _container(token: str, container: str) -> tuple[str, int | None]:
    """État du conteneur, et code du refus s'il y en a un (« Error: … 2207026 »)."""
    d = await _ig("GET", container, "Instagram conteneur", token, params={"fields": "status_code,status"})
    m = re.search(r"\b22\d{5}\b", str(d.get("status") or ""))
    return str(d.get("status_code") or ""), int(m.group()) if m else None


async def _find(token: str, p: dict[str, Any]) -> dict[str, Any]:
    """Retrouve la publication qui vient de sortir (son lien), sans certitude : jamais bloquant."""
    try:
        rows = (await _ig("GET", "me/media", "Instagram dernières publications", token, params={"fields": "id,caption,permalink", "limit": "5"})).get("data") or []
    except SocialError:
        return {}
    return next((m for m in rows if (m.get("caption") or "").strip() == p["caption"].strip()), {})


async def _prepare(acc: dict[str, Any], token: str, p: dict[str, Any], root: str = router.prefix) -> str:
    """Crée le conteneur Instagram : reel, photo, ou carrousel."""
    ig = acc["external_id"] or str((await _ig("GET", "me", "Instagram profil", token, params={"fields": "user_id"})).get("user_id") or "me")
    files = [f for f in p["files"] if f["uploaded_at"]]
    urls = await _urls(files, 7200, root)
    if not files or len(urls) < len(files):
        raise SocialError("Le fichier n'est plus disponible.")
    common = {"caption": p["caption"], **({"is_ai_generated": True} if p["ai_label"] else {})}
    first = urls[files[0]["storage_key"]]
    if files[0]["mime"].startswith("video/"):
        body = {"media_type": "REELS", "video_url": first, "share_to_feed": True, "thumb_offset": p["cover_ms"], **common}
    elif len(files) == 1:
        body = {"image_url": first, **common}
    else:
        children = [str((await _ig("POST", f"{ig}/media", "Instagram photo", token, json={"image_url": urls[f["storage_key"]], "is_carousel_item": True}))["id"]) for f in files]
        body = {"media_type": "CAROUSEL", "children": children, **common}
    return str((await _ig("POST", f"{ig}/media", "Instagram préparation", token, json=body))["id"])


def _refusal(sub: int | None, fallback: str) -> str:
    return REFUSALS.get(sub or 0, fallback)


async def _send(actor: UUID, pub_id: UUID) -> None:
    """Une étape de l'envoi sur Instagram : préparer, attendre, publier. Rappelée chaque minute jusqu'au bout."""
    async with tx(user_id=actor) as conn:
        p = await _load(conn, pub_id)
    t = next(t for t in p["targets"] if t["network"] == "instagram")
    try:
        acc, token = await social.access_for("instagram", actor)
        if not t["container_id"]:
            container = await _prepare(acc, token, p)
            # Enregistré avant toute publication : c'est ce qui empêche un doublon.
            await _save(actor, t, container_id=container, container_at=_now(), next_at=_now() + timedelta(seconds=30), claimed_at=None)
            return
        code, sub = await _container(token, t["container_id"])
        if code == "PUBLISHED":
            await _published(actor, p, t, await _find(token, p))
        elif code == "FINISHED":
            done = await _ig("POST", f"{acc['external_id'] or 'me'}/media_publish", "Instagram publication", token, json={"creation_id": t["container_id"]})
            try:
                found = await _ig("GET", str(done["id"]), "Instagram lien", token, params={"fields": "id,permalink"})
            except (SocialError, KeyError):
                found = {"id": done.get("id")}
            await _published(actor, p, t, found)
        elif code == "IN_PROGRESS":
            if _now() - t["container_at"] > PREPARING:
                raise SocialError("Instagram n'a pas fini de préparer le fichier.")
            await _save(actor, t, next_at=_now() + timedelta(minutes=1), claimed_at=None)
        else:   # ERROR ou EXPIRED : ce conteneur ne sera jamais publié
            await _save(actor, t, container_id=None, container_at=None)
            raise SocialError(_refusal(sub, "Instagram n'a pas réussi à préparer cette publication."), temporary=code == "EXPIRED" or sub in RETRY, sub=sub)
    except SocialError as e:
        await _failed(actor, p, t, e)


async def _failed(actor: UUID, p: dict[str, Any], t: dict[str, Any], e: SocialError) -> None:
    tries = t["attempts"] + 1
    if (e.temporary or e.sub in RETRY) and tries < MAX_ATTEMPTS:
        await _save(actor, t, attempts=tries, next_at=_now() + timedelta(minutes=min(2 * tries, 15)), claimed_at=None)
        return
    message = _refusal(e.sub, str(e))
    await _save(actor, t, status="echec", error=message[:300], attempts=tries, claimed_at=None, next_at=None)
    if e.reconnect:
        await social._note_error("instagram", actor, str(e))
    await _mail(actor, p, "Une publication Instagram n'est pas partie", f"« {_title(p['caption'])} » n'est pas partie sur Instagram.\n\nPourquoi : {message}\n\nPour corriger ou réessayer :")


async def _mail(actor: UUID, p: dict[str, Any], subject: str, text: str) -> None:
    """À la personne qui a validé ; à défaut, à la boîte de l'équipe."""
    async with tx(user_id=actor) as conn:
        who = await fetch_one(conn, "SELECT email FROM crm_team() WHERE user_id = :u", u=p["validated_by"])
    s = get_settings()
    await account_mail.send(who["email"] if who else s.sales_inbox, subject, f"Bonjour,\n\n{text}\n\n{s.public_base_url.rstrip('/')}/crm/reseaux?publication={p['id']}\n\nL'équipe Veanio")


CLAIM = f"""UPDATE social_target t SET status = CASE WHEN t.mode = 'auto' THEN 'envoi' ELSE 'a_faire' END, claimed_at = now()
FROM (SELECT x.publication_id, x.network FROM social_target x JOIN social_publication p ON p.id = x.publication_id
      WHERE p.validated_at IS NOT NULL AND ((x.status = 'programme' AND p.scheduled_at <= now())
        OR (x.status = 'envoi' AND coalesce(x.next_at, now()) <= now() AND (x.claimed_at IS NULL OR x.claimed_at < now() - interval '{LEASE}')))
      ORDER BY p.scheduled_at LIMIT 20 FOR UPDATE OF x SKIP LOCKED) due
WHERE t.publication_id = due.publication_id AND t.network = due.network RETURNING t.publication_id, t.network, t.mode"""

_running = asyncio.Lock()


async def run_due() -> int:
    """Envoie ce qui est arrivé à l'heure et rappelle ce qui se partage à la main. Une seule exécution à la fois."""
    async with _running:
        async with tx() as conn:
            actor = (await fetch_one(conn, "SELECT prospect_mail_actor() AS a"))["a"] if await lots.ready46(conn) and await lots.ready43(conn) else None
        if not actor:
            return 0
        async with tx(user_id=actor) as conn:
            late = await fetch_all(conn, "UPDATE social_target t SET status = 'echec', error = :e FROM social_publication p WHERE p.id = t.publication_id AND p.validated_at IS NOT NULL"
                                         " AND t.status = 'programme' AND t.mode = 'auto' AND p.scheduled_at < :d RETURNING t.publication_id",
                                   e="L'heure prévue est passée de plus de trois heures. Choisissez un autre moment, ou réessayez pour publier maintenant.", d=_now() - TOO_LATE)
            due = await fetch_all(conn, CLAIM)
        for r in late:
            async with tx(user_id=actor) as conn:
                p = await _load(conn, r["publication_id"])
            await _mail(actor, p, "Une publication Instagram n'est pas partie", f"« {_title(p['caption'])} » devait partir il y a plus de trois heures. Nous ne l'avons pas publiée en retard sans votre accord.\n\nPour choisir un autre moment :")
        for pub_id in dict.fromkeys(d["publication_id"] for d in due if d["mode"] == "manuel"):
            async with tx(user_id=actor) as conn:
                p = await _load(conn, pub_id)
            names = " et ".join(NAMES[d["network"]] for d in due if d["publication_id"] == pub_id and d["mode"] == "manuel")
            await _mail(actor, p, f"C'est l'heure de publier sur {names}", f"« {_title(p['caption'])} » est prête. Ouvrez cette page sur votre téléphone, touchez « Partager », et choisissez {names} :")
        for d in due:
            if d["mode"] == "auto":
                try:
                    await _send(actor, d["publication_id"])
                except Exception as e:  # noqa: BLE001 — reprise par la prochaine exécution, après le délai de réservation
                    log.exception("envoi Instagram")
                    await alerts.record(e, "publication Instagram")
        return len(due)


async def clean_files() -> int:
    """Efface du stockage les vidéos publiées partout depuis une semaine : l'offre gratuite est limitée."""
    async with tx() as conn:
        actor = (await fetch_one(conn, "SELECT prospect_mail_actor() AS a"))["a"] if await lots.ready46(conn) and await lots.ready43(conn) else None
    if not actor:
        return 0
    async with tx(user_id=actor) as conn:
        old = await fetch_all(conn, "SELECT p.id, array_agg(DISTINCT f.storage_key) AS keys FROM social_publication p JOIN social_file f ON f.publication_id = p.id WHERE p.files_gone_at IS NULL AND p.validated_at IS NOT NULL"
                                    " AND NOT EXISTS (SELECT 1 FROM social_target t WHERE t.publication_id = p.id AND (t.status <> 'publie' OR t.published_at > :d)) GROUP BY p.id LIMIT 20", d=_now() - KEEP_FILES)
    for o in old:
        if await _forget(o["keys"]):
            async with tx(user_id=actor) as conn:
                await execute(conn, "UPDATE social_publication SET files_gone_at = now() WHERE id = :i", i=o["id"])
    return len(old)


async def tick(minute: int) -> None:
    """Appelé chaque minute par le worker, sans le bloquer."""
    if _running.locked():
        return
    try:
        await run_due()
        if minute % 60 == 7:
            await clean_files()
    except Exception as e:  # noqa: BLE001
        log.exception("publications")
        await alerts.record(e, "publications Instagram et TikTok")
