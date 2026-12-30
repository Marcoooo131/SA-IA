"""Personnalisation de la page publique : modèle, couleurs, polices, animations, rubriques et photos.

Les réglages sont rangés dans `tenant.branding.page` (aucune table à créer). Les photos sont déposées dans le stockage
de fichiers, dans un dossier propre à chaque entreprise et séparé des photos envoyées par les clients :
`{entreprise}/page/{id}.webp` (grande) et `{id}-s.webp` (petite). Seul ce dossier est servi publiquement.
"""
from __future__ import annotations

import asyncio
import io
import re
import time
from collections import OrderedDict
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Response, UploadFile
from PIL import Image, ImageOps
from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

from .. import storage
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Auth, current_auth, require_role
from ..errors import api_error
from ..ratelimit import limit
from . import staffing
from .booking_core import load_public_tenant

router = APIRouter(prefix="/api/settings/page", tags=["personnalisation"])
public_router = APIRouter(prefix="/api/public", tags=["public"])
admin = require_role("admin")

MAX_PHOTOS = 60
MAX_UPLOAD = 8 * 1024 * 1024
MAX_PIXELS = 40_000_000
UNUSED_AFTER = 24 * 3600      # photo déposée mais jamais enregistrée dans la page

Hex = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
PhotoId = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{32}$")]
SECTIONS = ("reservation", "prestations", "galerie", "avant_apres", "equipe", "presentation", "avis", "questions", "infos")
SectionKey = Annotated[str, StringConstraints(pattern=rf"^({'|'.join(SECTIONS)}|bloc_[a-z0-9]{{1,8}})$")]
MAX_BLOCKS = 8
Tone = Literal["fond", "surface", "marque", "accent"]


class Photo(BaseModel):
    id: PhotoId
    text: str = Field(default="", max_length=120)
    x: int = Field(default=50, ge=0, le=100)   # point à garder visible quand la photo est recadrée
    y: int = Field(default=50, ge=0, le=100)


class BeforeAfter(BaseModel):
    before: Photo
    after: Photo
    text: str = Field(default="", max_length=120)


class TeamCard(BaseModel):
    photo: Photo | None = None
    text: str = Field(default="", max_length=240)


class Section(BaseModel):
    key: SectionKey
    on: bool = True
    title: str = Field(default="", max_length=60)
    # Mise en forme d'une rubrique, pour le modèle libre.
    tone: Tone | None = None
    head: Literal["haut", "centre", "cote", "geant"] | None = None
    wide: Literal["etroit", "normal", "large"] | None = None
    list: Literal["menu", "grand", "fiche", "cartes", "pastilles"] | None = None


class Item(BaseModel):
    t: str = Field(min_length=1, max_length=60)
    d: str = Field(default="", max_length=200)


class Block(BaseModel):
    """Bloc de texte ajouté à la page. Toujours du texte simple : jamais de code."""
    id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9]{1,8}$")]
    kind: Literal["texte", "citation", "etapes", "atouts", "photo"]
    text: str = Field(default="", max_length=900)
    items: Annotated[list[Item], Field(max_length=6)] = []
    photo: Photo | None = None


class Hero(BaseModel):
    """En-tête du modèle libre."""
    place: Literal["gauche", "centre", "droite"] = "gauche"
    height: Literal["plein", "moyen", "court"] = "plein"
    title: Literal["geant", "grand", "sobre"] = "grand"
    media: Literal["fond", "cote", "cadre", "ville", "aucun"] = "fond"
    tone: Tone = "fond"
    over: str = Field(default="", max_length=60)
    plaques: bool = False


class Question(BaseModel):
    q: str = Field(min_length=1, max_length=140)
    a: str = Field(min_length=1, max_length=800)


class Colors(BaseModel):
    bg: Hex
    ink: Hex
    brand: Hex
    accent: Hex


HANDLE = re.compile(r"^[A-Za-z0-9._]{1,40}$")
WEB = re.compile(r"^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(/[^\s\"'<>\\]*)?$")


def _handle(value: str, host: str) -> str:
    """Accepte « @salon », « salon » ou l'adresse complète ; ne garde que l'identifiant."""
    v = value.strip().split("?")[0].rstrip("/")
    v = re.sub(rf"^(https?://)?(www\.|m\.)?{re.escape(host)}/", "", v).lstrip("@")
    if v and not HANDLE.match(v):
        raise ValueError(f"identifiant {host} invalide")
    return v


class Links(BaseModel):
    instagram: str = Field(default="", max_length=120)
    tiktok: str = Field(default="", max_length=120)
    facebook: str = Field(default="", max_length=200)
    site: str = Field(default="", max_length=200)

    @model_validator(mode="after")
    def _clean(self) -> "Links":
        self.instagram, self.tiktok = _handle(self.instagram, "instagram.com"), _handle(self.tiktok, "tiktok.com")
        for k in ("facebook", "site"):
            v = getattr(self, k).strip()
            if v and "://" not in v:
                v = f"https://{v}"
            if v and not WEB.match(v):
                raise ValueError("adresse de site invalide (https:// attendu)")
            if v and k == "facebook" and not re.match(r"^https://([a-z-]+\.)?facebook\.com/", v):
                raise ValueError("adresse Facebook invalide")
            setattr(self, k, v)
        return self


class PageDesign(BaseModel):
    seed: int = Field(default=1, ge=0, le=2_147_483_647)
    template: Literal["classique", "cinema", "magazine", "duo", "mosaique", "carte", "affiche", "atelier", "devanture", "galet", "nuit", "libre"] = "classique"
    palette: Annotated[str, StringConstraints(pattern=r"^[a-z_]{2,24}$")] = "encre"
    colors: Colors | None = None          # palette personnelle
    font: Annotated[str, StringConstraints(pattern=r"^[a-z_]{2,24}$")] = "moderne"
    corners: Literal["net", "doux", "rond"] = "doux"
    mask: Literal["droit", "arche", "cercle", "galet", "biseau"] = "droit"
    texture: Literal["aucun", "points", "quadrillage", "rayures", "grain", "vagues", "terrazzo"] = "aucun"
    intro: Literal["aucune", "rideau", "cercle", "lettres", "developpement", "store", "lumiere"] = "aucune"
    motion: Literal["aucun", "zoom", "bandeau", "parallaxe"] = "aucun"
    gallery_style: Literal["mosaique", "pellicule", "polaroids", "panorama"] = "mosaique"
    covers: list[Photo] = Field(default_factory=list, max_length=6)
    gallery: list[Photo] = Field(default_factory=list, max_length=24)
    before_after: list[BeforeAfter] = Field(default_factory=list, max_length=8)
    team: dict[UUID, TeamCard] = Field(default_factory=dict)
    sections: list[Section] = Field(default_factory=list, max_length=len(SECTIONS) + MAX_BLOCKS)
    cta: str = Field(default="", max_length=28)
    notice: str = Field(default="", max_length=160)
    notice_until: Annotated[str, StringConstraints(pattern=r"^(\d{4}-\d{2}-\d{2})?$")] = ""
    links: Links = Field(default_factory=Links)
    questions: list[Question] = Field(default_factory=list, max_length=10)
    hero: Hero = Field(default_factory=Hero)
    blocks: list[Block] = Field(default_factory=list, max_length=MAX_BLOCKS)

    @field_validator("team")
    @classmethod
    def _few(cls, v: dict) -> dict:
        if len(v) > 40:
            raise ValueError("40 personnes au maximum")
        return v

    @model_validator(mode="after")
    def _sections(self) -> "PageDesign":
        """Chaque rubrique une seule fois ; la réservation reste toujours affichée. Un bloc sans contenu enregistré disparaît."""
        seen: dict[str, Section] = {}
        self.blocks = list({b.id: b for b in self.blocks}.values())
        own = {f"bloc_{b.id}" for b in self.blocks}
        for s in self.sections:
            if s.key in SECTIONS or s.key in own:
                seen.setdefault(s.key, s)
        if self.sections:
            for key in SECTIONS:
                seen.setdefault(key, Section(key=key, on=key == "reservation"))
            seen["reservation"].on = True
        self.sections = list(seen.values())
        return self


class DesignIn(BaseModel):
    design: PageDesign
    # Textes de l'en-tête et de la présentation, modifiables aussi dans « Ma page ». Vide : inchangés.
    tagline: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=1500)
    # Couleurs calculées par le studio : reprises par la carte de fidélité, l'affiche et les pages de gestion.
    primary_color: Hex
    accent_color: Hex


def photo_ids(page: dict[str, Any] | None) -> set[str]:
    """Toutes les photos utilisées par une page."""
    p = page or {}
    out = [*(p.get("covers") or []), *(p.get("gallery") or [])]
    for pair in p.get("before_after") or []:
        out += [pair.get("before"), pair.get("after")]
    out += [(c or {}).get("photo") for c in (p.get("team") or {}).values()]
    out += [(b or {}).get("photo") for b in p.get("blocks") or []]
    return {x["id"] for x in out if x and x.get("id")}


def _key(tenant_id, photo_id: str, small: bool = False) -> str:
    return f"{tenant_id}/page/{photo_id}{'-s' if small else ''}.webp"


def photo_prefix(slug: str) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}/api/public/{slug}/photos/"


def _versions(data: bytes) -> tuple[bytes, bytes, int, int]:
    """Deux tailles en WebP, sans métadonnées (la position GPS d'une photo de téléphone disparaît)."""
    try:
        img = Image.open(io.BytesIO(data), formats=storage.FORMATS)
        if img.format not in ("JPEG", "PNG", "WEBP"):
            raise storage.StorageError("Format accepté : JPEG, PNG ou WebP.")
        if img.width * img.height > MAX_PIXELS:
            raise storage.StorageError("Photo trop grande : réduisez-la avant de l'envoyer.")
        img.draft("RGB", (2000, 2000))
        img = ImageOps.exif_transpose(img)
        if img.mode != "RGB":
            rgba = img.convert("RGBA")
            img = Image.new("RGB", rgba.size, "white")
            img.paste(rgba, mask=rgba.getchannel("A"))
        out = []
        img.thumbnail((1800, 1800))
        size = img.size
        for side, quality in ((1800, 80), (720, 76)):
            img.thumbnail((side, side))
            buf = io.BytesIO()
            img.save(buf, format="WEBP", quality=quality, method=4)
            out.append(buf.getvalue())
        return out[0], out[1], *size
    except storage.StorageError:
        raise
    except Exception as exc:  # image corrompue ou format menteur
        raise storage.StorageError("Photo illisible.") from exc


def _store(tenant_id: str, photo_id: str, data: bytes) -> tuple[int, int]:
    big, small, w, h = _versions(data)
    storage.put(_key(tenant_id, photo_id), big, "image/webp")
    storage.put(_key(tenant_id, photo_id, True), small, "image/webp")
    return w, h


def _remove(tenant_id: str, ids: list[str]) -> None:
    for i in ids:
        for small in (False, True):
            key = _key(tenant_id, i, small)
            _cache.pop(key, None)
            try:
                storage.delete(key)
            except Exception:  # noqa: BLE001 — une photo restée en trop ne doit jamais bloquer l'enregistrement
                pass


# ----------------------------------------------------------------------------- espace pro

async def _team(conn) -> list[dict]:
    ready = await staffing.ready(conn)
    rows = await fetch_all(conn, "SELECT r.id, r.name, r.job_title, r.color, "
                           + ("p.public_name, coalesce(p.public_visible, true) AS visible FROM resource r LEFT JOIN employee_profile p ON p.resource_id = r.id"
                              if ready else "NULL AS public_name, true AS visible FROM resource r")
                           + " WHERE r.is_active ORDER BY r.created_at")
    return [{"id": str(r["id"]), "name": staffing.public_name(r), "job_title": r["job_title"], "color": r["color"], "visible": r["visible"]} for r in rows]


async def public_team(conn, page: dict[str, Any] | None) -> list[dict]:
    """Équipe affichée sur la page, seulement si le professionnel a activé la rubrique."""
    if not any(s.get("key") == "equipe" and s.get("on") for s in (page or {}).get("sections") or []):
        return []
    cards = page.get("team") or {}
    return [{"id": m["id"], "name": m["name"], "job_title": m["job_title"], "color": m["color"], "text": (cards.get(m["id"]) or {}).get("text", ""),
             "photo": (cards.get(m["id"]) or {}).get("photo")} for m in await _team(conn) if m["visible"]]


@router.get("")
async def read(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await fetch_one(conn, "SELECT slug, branding FROM tenant WHERE id = :t", t=auth.tenant_id)
        team = await _team(conn)
    return {"slug": t["slug"], "design": (t["branding"] or {}).get("page"), "team": team, "max_photos": MAX_PHOTOS}


@router.put("")
async def save(body: DesignIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await fetch_one(conn, "SELECT slug, branding, settings, public_profile FROM tenant WHERE id = :t FOR UPDATE", t=auth.tenant_id)
        branding, settings = dict(t["branding"] or {}), dict(t["settings"] or {})
        page = body.design.model_dump(mode="json")
        used, before = photo_ids(page), photo_ids(branding.get("page"))
        known = {u["id"]: u["at"] for u in settings.get("page_uploads") or []}
        unknown = used - known.keys() - before
        if unknown:
            raise api_error(422, "unknown_photo", "Une photo n'est plus disponible : ajoutez-la de nouveau.")
        now = int(time.time())
        gone = {i for i, at in known.items() if i not in used and (i in before or now - at > UNUSED_AFTER)} | (before - used)
        settings["page_uploads"] = [{"id": i, "at": known.get(i, now)} for i in {*known, *used} - gone]
        prefix = photo_prefix(t["slug"])
        if page["covers"]:   # la première photo sert aussi à l'annuaire et au partage du lien
            branding["cover_url"] = prefix + page["covers"][0]["id"]
        elif str(branding.get("cover_url") or "").startswith(prefix):
            branding["cover_url"] = None
        branding.update(page=page, primary_color=body.primary_color, accent_color=body.accent_color)
        profile = {**(t["public_profile"] or {}), **{k: v.strip() for k in ("tagline", "description") if (v := getattr(body, k)) is not None}}
        await execute(conn, "UPDATE tenant SET branding = CAST(:b AS jsonb), settings = CAST(:s AS jsonb), public_profile = CAST(:p AS jsonb) WHERE id = :t",
                      b=j(branding), s=j(settings), p=j(profile), t=auth.tenant_id)
    if gone:
        await asyncio.to_thread(_remove, str(auth.tenant_id), sorted(gone))
    return {"design": page, "cover_url": branding.get("cover_url")}


@router.post("/photos", status_code=201, dependencies=[Depends(limit("page_photo", 80, 600))])
async def upload(file: UploadFile = File(...), auth: Auth = Depends(admin)) -> dict:
    data = await file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise api_error(422, "too_large", "Photo trop lourde (8 Mo maximum).")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await fetch_one(conn, "SELECT settings, is_demo FROM tenant WHERE id = :t", t=auth.tenant_id)
        if t["is_demo"]:   # espace d'essai effacé au bout de deux heures : aucun fichier n'y est gardé
            raise api_error(403, "demo_photos", "L'ajout de photos se fait dans votre vrai espace. L'essai est gratuit pendant 14 jours.")
        if len((t["settings"] or {}).get("page_uploads") or []) >= MAX_PHOTOS:
            raise api_error(409, "too_many_photos", f"{MAX_PHOTOS} photos au maximum. Retirez-en, enregistrez, puis réessayez.")
    photo_id = uuid4().hex
    try:
        w, h = await asyncio.to_thread(_store, str(auth.tenant_id), photo_id, data)
    except storage.StorageError as exc:
        raise api_error(422, "invalid_file", str(exc)) from None
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t FOR UPDATE", t=auth.tenant_id)
        settings = dict(t["settings"] or {})
        settings["page_uploads"] = [*(settings.get("page_uploads") or []), {"id": photo_id, "at": int(time.time())}]
        await execute(conn, "UPDATE tenant SET settings = CAST(:s AS jsonb) WHERE id = :t", s=j(settings), t=auth.tenant_id)
    return {"id": photo_id, "width": w, "height": h}


# ----------------------------------------------------------------------------- photos publiques

_cache: OrderedDict[str, bytes] = OrderedDict()
CACHE_BYTES = 32 * 1024 * 1024


def _remember(key: str, data: bytes) -> None:
    _cache[key] = data
    _cache.move_to_end(key)
    while sum(map(len, _cache.values())) > CACHE_BYTES and len(_cache) > 1:
        _cache.popitem(last=False)


@public_router.get("/{slug}/photos/{name}", dependencies=[Depends(limit("page_photos", 900, 60))])
async def photo(slug: str, name: str) -> Response:
    m = re.fullmatch(r"([0-9a-f]{32})(-s)?", name)
    if not m:
        raise api_error(404, "not_found", "Photo introuvable.")
    async with tx(public_slug=slug) as conn:
        tenant = await load_public_tenant(conn, slug)
    if not tenant:
        raise api_error(404, "not_found", "Photo introuvable.")
    key = _key(tenant["id"], m[1], bool(m[2]))
    data = _cache.get(key)
    if data is None:
        try:
            data = await asyncio.to_thread(storage.read, key)
        except Exception:  # noqa: BLE001 — supprimée, ou stockage momentanément indisponible
            raise api_error(404, "not_found", "Photo introuvable.") from None
        _remember(key, data)
    # Une photo modifiée reçoit un nouvel identifiant : le navigateur peut garder celle-ci sans la redemander.
    return Response(data, media_type="image/webp", headers={"Cache-Control": "public, max-age=31536000, immutable"})
