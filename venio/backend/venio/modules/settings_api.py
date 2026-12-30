"""Paramètres de l'entreprise : page publique, prestations, disponibilités, absences, parcours."""
from __future__ import annotations

import re
from datetime import datetime, time
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, EmailStr, Field, ValidationError, model_validator

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Auth, current_auth, require_role
from ..errors import api_error
from ..flows.schema import FlowDefinition
from ..images import ImageError, normalize_data_url
from ..scheduling.slots import MIDNIGHT
from . import extras, lots, promotions, staffing
from .booking_core import price_columns
from .business import _sid

router = APIRouter(prefix="/api/settings", tags=["paramètres"])
admin = require_role("admin")
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


# ----------------------------------------------------------------------------- page publique

URL_RE = re.compile(r"^https://[^\s\"'<>]{4,490}$")


def _image(value: str | None, max_w: int, max_h: int) -> str | None:
    """Image de la page publique : adresse https:// ou image déposée (data URL ré-encodée côté serveur)."""
    if not value:
        return None
    if value.startswith("data:"):
        try:
            return normalize_data_url(value, max_w, max_h)
        except ImageError as exc:
            raise ValueError(str(exc)) from None
    if not URL_RE.match(value) and not value.startswith(f"{get_settings().public_base_url.rstrip('/')}/api/public/"):
        raise ValueError("adresse d'image invalide (https:// attendu)")
    return value


class Branding(BaseModel):
    primary_color: str = "#14213D"
    accent_color: str = "#F28C28"
    logo_url: str | None = Field(default=None, max_length=4_000_000)
    cover_url: str | None = Field(default=None, max_length=4_000_000)  # photo de couverture (bandeau)
    show_prices: bool = True  # afficher les prix des prestations sur la page publique

    @model_validator(mode="after")
    def _check(self) -> "Branding":
        for c in (self.primary_color, self.accent_color):
            if not COLOR_RE.match(c):
                raise ValueError("couleur attendue au format #RRGGBB")
        self.logo_url = _image(self.logo_url, 320, 320)
        self.cover_url = _image(self.cover_url, 1600, 640)
        return self


class PublicProfile(BaseModel):
    tagline: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1500)
    phone: str = Field(default="", max_length=30)
    email: str = Field(default="", max_length=120)
    address: str = Field(default="", max_length=200)
    service_area: str = Field(default="", max_length=200)
    opening_hours: str = Field(default="", max_length=300)
    reassurance: list[str] = Field(default_factory=list, max_length=6)


class TenantSettings(BaseModel):
    postal_prefixes: list[str] = Field(default_factory=list, max_length=200)
    cancel_notice_min: int = Field(default=120, ge=0, le=10080)
    # Sur sa page, proposer d'autres professionnels disponibles à proximité (choix du pro, désactivé par défaut).
    show_alternatives: bool = False
    # Rappel par SMS la veille du rendez-vous (décompte des crédits SMS ; désactivé par défaut).
    sms_reminders: bool = False
    # Reçoit chez soi : l'adresse part avec la confirmation, la page ne montre que la ville. None = inchangé (anciens écrans).
    hide_address: bool | None = None


class ProfileIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    notification_email: EmailStr
    timezone: str = "Europe/Paris"
    holidays_country: Literal["FR", "PT"] | None = "FR"
    branding: Branding
    public_profile: PublicProfile
    settings: TenantSettings
    # Annuaire : None = inchangé (les anciens écrans n'envoient pas ces champs).
    directory_listed: bool | None = None
    city: str | None = Field(default=None, max_length=80)
    postal_code: str | None = Field(default=None, max_length=10, pattern=r"^([0-9A-Za-z -]{3,10})?$")


@router.get("/profile")
async def get_profile(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        row = await fetch_one(
            conn,
            "SELECT name, slug, vertical, notification_email, timezone, holidays_country, branding, public_profile, settings,"
            " directory_listed, city, postal_code FROM tenant WHERE id = :t", t=auth.tenant_id,
        )
    return row


@router.put("/profile")
async def put_profile(body: ProfileIn, auth: Auth = Depends(admin)) -> dict:
    try:
        from zoneinfo import ZoneInfo
        ZoneInfo(body.timezone)
    except Exception:  # noqa: BLE001
        raise api_error(422, "invalid_timezone", "Fuseau horaire inconnu.") from None
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        current = await fetch_one(conn, "SELECT settings, branding, directory_listed, city, postal_code FROM tenant WHERE id = :t FOR UPDATE",
                                  t=auth.tenant_id)
        # Les réglages internes (assistant de démarrage…) ne sont pas dans le formulaire : on les conserve.
        settings = {**(current["settings"] or {}), **body.settings.model_dump(exclude_none=True)}
        branding = body.branding.model_dump()
        if page := (current["branding"] or {}).get("page"):   # personnalisation : enregistrée par le studio
            branding["page"] = page
            if not page.get("auto"):   # un formulaire ouvert avant le passage au studio ne ramène pas les anciennes couleurs
                branding.update({k: current["branding"].get(k) for k in ("primary_color", "accent_color", "cover_url") if k in current["branding"]})
        listed = current["directory_listed"] if body.directory_listed is None else body.directory_listed
        city = current["city"] if body.city is None else (body.city.strip() or None)
        postal = current["postal_code"] if body.postal_code is None else (body.postal_code.strip() or None)
        if listed and not city:
            raise api_error(422, "city_required", "Indiquez votre ville pour apparaître dans l'annuaire.")
        await execute(
            conn,
            "UPDATE tenant SET name = :n, notification_email = :e, timezone = :tz, holidays_country = :h,"
            " branding = CAST(:b AS jsonb), public_profile = CAST(:p AS jsonb), settings = CAST(:s AS jsonb),"
            " directory_listed = :dl, city = :c, postal_code = :pc WHERE id = :t",
            n=body.name, e=body.notification_email, tz=body.timezone, h=body.holidays_country,
            b=j(branding), p=body.public_profile.model_dump_json(),
            s=j(settings), dl=listed, c=city, pc=postal, t=auth.tenant_id,
        )
    return {"ok": True}


# ----------------------------------------------------------------------------- prestations

class ServiceIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    meeting_type: Literal["on_site", "at_location", "video", "phone"]
    duration_min: int = Field(ge=5, le=600)
    buffer_before_min: int = Field(default=0, ge=0, le=240)
    buffer_after_min: int = Field(default=0, ge=0, le=240)
    slot_interval_min: int = Field(default=30, ge=5, le=240)
    min_notice_min: int = Field(default=120, ge=0, le=43200)
    max_horizon_days: int = Field(default=60, ge=1, le=365)
    price_display: str | None = Field(default=None, max_length=80)
    price_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    price_from: bool = False
    is_active: bool = True
    category: str | None = Field(default=None, max_length=60)   # absent : inchangée (anciens écrans)
    resource_ids: list[UUID] = Field(min_length=1)


class ServiceCreate(ServiceIn):
    key: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")


async def _set_service_resources(conn, tenant_id, service_id, resource_ids: list[UUID]) -> None:
    found = await fetch_all(conn, "SELECT id FROM resource WHERE id = ANY(:ids)", ids=resource_ids)
    if len(found) != len(set(resource_ids)):
        raise api_error(422, "unknown_resource", "Collaborateur inconnu.")
    await execute(conn, "DELETE FROM service_resource WHERE service_id = :s", s=service_id)
    for rid in set(resource_ids):
        await execute(conn, "INSERT INTO service_resource (tenant_id, service_id, resource_id) VALUES (:t, :s, :r)",
                      t=tenant_id, s=service_id, r=rid)


async def _fields(conn) -> list[str]:
    """Champs enregistrés : sans les prix tant que la migration 0013 n'est pas appliquée."""
    if (await price_columns(conn)).startswith("NULL"):
        return [f for f in SERVICE_FIELDS if f not in ("price_cents", "price_from")]
    return SERVICE_FIELDS


SERVICE_FIELDS = ["name", "description", "meeting_type", "duration_min", "buffer_before_min", "buffer_after_min",
                  "slot_interval_min", "min_notice_min", "max_horizon_days", "price_display", "price_cents", "price_from",
                  "is_active"]


async def _set_category(conn, service_id: UUID, body: ServiceIn) -> None:
    if "category" in body.model_fields_set and await lots.ready(conn):
        await execute(conn, "UPDATE service SET category = :c WHERE id = :i", c=" ".join((body.category or "").split()) or None, i=service_id)


@router.get("/services")
async def list_services(auth: Auth = Depends(current_auth)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = await fetch_all(
            conn,
            "SELECT s.*, coalesce(array_agg(sr.resource_id) FILTER (WHERE sr.resource_id IS NOT NULL), '{}') AS resource_ids"
            " FROM service s LEFT JOIN service_resource sr ON sr.service_id = s.id GROUP BY s.id ORDER BY s.created_at",
        )
        promos, more, can = await promotions.active(conn), await extras.by_service(conn), await lots.ready55(conn)
    # price_cents reste le tarif habituel (celui qu'on modifie) ; « promo » donne le prix remisé du moment.
    return [{**r, "promo": promotions.apply(r, promos)["promo"], "extras": more.get(str(r["id"]), []) if can else None, "id": str(r["id"]), "tenant_id": None, "resource_ids": [str(x) for x in r["resource_ids"]]} for r in rows]


@router.post("/services", status_code=201)
async def create_service(body: ServiceCreate, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if await fetch_one(conn, "SELECT 1 FROM service WHERE key = :k", k=body.key):
            raise api_error(409, "key_taken", "Cet identifiant de prestation existe déjà.")
        fields = await _fields(conn)
        cols = ", ".join(fields)
        vals = ", ".join(f":{f}" for f in fields)
        row = await fetch_one(
            conn, f"INSERT INTO service (tenant_id, key, {cols}) VALUES (:t, :key, {vals}) RETURNING id",
            t=auth.tenant_id, key=body.key, **body.model_dump(include=set(fields)),
        )
        await _set_service_resources(conn, auth.tenant_id, row["id"], body.resource_ids)
        await _set_category(conn, row["id"], body)
    return {"id": str(row["id"])}


@router.put("/services/{service_id}")
async def update_service(service_id: UUID, body: ServiceIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        fields = await _fields(conn)
        sets = ", ".join(f"{f} = :{f}" for f in fields)
        await promotions.keep_prices(conn, service_id, body.price_cents)
        row = await fetch_one(
            conn, f"UPDATE service SET {sets} WHERE id = :id RETURNING id",
            id=service_id, **body.model_dump(include=set(fields)),
        )
        if not row:
            raise api_error(404, "not_found", "Prestation introuvable.")
        await _set_service_resources(conn, auth.tenant_id, service_id, body.resource_ids)
        await _set_category(conn, service_id, body)
    return {"ok": True}


class SpacingIn(BaseModel):
    minutes: int = Field(ge=0, le=240)


@router.put("/battement")
async def spacing(body: SpacingIn, auth: Auth = Depends(admin)) -> dict:
    """Le temps libre après chaque rendez-vous, pour toutes les prestations à la fois. Les rendez-vous déjà pris ne bougent pas."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await execute(conn, "UPDATE service SET buffer_after_min = :m WHERE is_active", m=body.minutes)
    return {"minutes": body.minutes}


# ----------------------------------------------------------------------------- collaborateurs et horaires

WEEK = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")


class RuleIn(BaseModel):
    weekday: int = Field(ge=1, le=7)
    start_time: time
    end_time: time

    @model_validator(mode="after")
    def _order(self) -> "RuleIn":
        if self.end_time == time(0):   # « jusqu'à minuit »
            self.end_time = MIDNIGHT
        if self.end_time <= self.start_time:
            raise ValueError(f"{WEEK[self.weekday - 1]} : l'heure de fin ({self.end_time:%H:%M}) doit être après l'heure de début ({self.start_time:%H:%M})")
        return self


class AvailabilityIn(BaseModel):
    rules: list[RuleIn] = Field(max_length=50)
    was: list[RuleIn] | None = Field(default=None, max_length=50)   # les horaires affichés avant la saisie

    @model_validator(mode="after")
    def _no_overlap(self) -> "AvailabilityIn":
        for d in range(1, 8):
            day = sorted((r.start_time, r.end_time) for r in self.rules if r.weekday == d)
            for (_, e1), (s2, _) in zip(day, day[1:]):
                if s2 < e1:
                    raise ValueError(f"{WEEK[d - 1]} : deux plages se chevauchent, corrigez l'une des deux")
        return self


class ResourceIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    is_active: bool = True


@router.get("/resources")
async def list_resources(auth: Auth = Depends(current_auth)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        resources = await fetch_all(conn, "SELECT id, name, is_active, user_id, color FROM resource ORDER BY created_at")
        rules = await fetch_all(
            conn, "SELECT resource_id, weekday, start_time, end_time FROM availability_rule ORDER BY weekday, start_time"
        )
    out = []
    for r in resources:
        out.append({"id": str(r["id"]), "name": r["name"], "is_active": r["is_active"], "color": r["color"],
                    "user_id": str(r["user_id"]) if r["user_id"] else None,
                    "rules": [{"weekday": x["weekday"], "start_time": x["start_time"].strftime("%H:%M"),
                               "end_time": x["end_time"].strftime("%H:%M")} for x in rules if x["resource_id"] == r["id"]]})
    return out


@router.post("/resources", status_code=201)
async def create_resource(body: ResourceIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        row = await fetch_one(
            conn, "INSERT INTO resource (tenant_id, name, is_active) VALUES (:t, :n, :a) RETURNING id",
            t=auth.tenant_id, n=body.name, a=body.is_active,
        )
    return {"id": str(row["id"])}


@router.put("/resources/{resource_id}")
async def update_resource(resource_id: UUID, body: ResourceIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        row = await fetch_one(conn, "UPDATE resource SET name = :n, is_active = :a WHERE id = :r RETURNING id",
                              n=body.name, a=body.is_active, r=resource_id)
    if not row:
        raise api_error(404, "not_found", "Collaborateur introuvable.")
    return {"ok": True}


@router.put("/resources/{resource_id}/availability")
async def put_availability(resource_id: UUID, body: AvailabilityIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await fetch_one(conn, "SELECT 1 FROM resource WHERE id = :r", r=resource_id):
            raise api_error(404, "not_found", "Collaborateur introuvable.")
        rules = body.rules
        if body.was is not None:   # deux écrans ouverts : seuls les jours changés ici sont écrits, les autres gardent leur dernière version
            now = [RuleIn(**r) for r in await fetch_all(conn, "SELECT weekday, start_time, end_time FROM availability_rule WHERE resource_id = :r FOR UPDATE", r=resource_id)]
            day = lambda rows, d: sorted((x.start_time, x.end_time) for x in rows if x.weekday == d)   # noqa: E731
            rules = [x for d in range(1, 8) for x in (body.rules if day(body.rules, d) != day(body.was, d) else now) if x.weekday == d]
        await execute(conn, "DELETE FROM availability_rule WHERE resource_id = :r", r=resource_id)
        for rule in rules:
            await execute(
                conn, "INSERT INTO availability_rule (tenant_id, resource_id, weekday, start_time, end_time)"
                " VALUES (:t, :r, :w, :s, :e)", t=auth.tenant_id, r=resource_id, w=rule.weekday,
                s=rule.start_time, e=rule.end_time,
            )
    return {"ok": True}


# ----------------------------------------------------------------------------- absences et blocages

class TimeOffIn(BaseModel):
    resource_id: UUID | None = None  # None = toute l'entreprise
    starts_at: datetime
    ends_at: datetime
    reason: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _order(self) -> "TimeOffIn":
        if self.starts_at.tzinfo is None or self.ends_at.tzinfo is None:
            raise ValueError("dates avec fuseau horaire attendues")
        if self.ends_at <= self.starts_at:
            raise ValueError("la fin doit suivre le début")
        return self


@router.get("/time-off")
async def list_time_off(auth: Auth = Depends(current_auth)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = await fetch_all(
            conn, "SELECT id, resource_id, (SELECT r.name FROM resource r WHERE r.id = time_off.resource_id) AS resource_name, "
            + ("EXISTS (SELECT 1 FROM absence a WHERE a.time_off_id = time_off.id AND a.status = 'approved')" if await staffing.ready(conn) else "false") + " AS hr, lower(time_range) AS starts_at, upper(time_range) AS ends_at, reason"
            # Les créneaux repris d'un agenda extérieur se gèrent avec cet agenda, pas un par un.
            " FROM time_off WHERE upper(time_range) > now()" + (" AND calendar_link_id IS NULL" if await lots.ready(conn) else "") + (" AND booking_id IS NULL" if await lots.ready55(conn) else "") + " ORDER BY lower(time_range)",
        )
    return _sid(rows)


@router.post("/time-off", status_code=201)
async def create_time_off(body: TimeOffIn, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if body.resource_id and not await fetch_one(conn, "SELECT 1 FROM resource WHERE id = :r", r=body.resource_id):
            raise api_error(404, "not_found", "Collaborateur introuvable.")
        row = await fetch_one(
            conn, "INSERT INTO time_off (tenant_id, resource_id, time_range, reason) VALUES (:t, :r, tstzrange(:a, :b), :x)"
            " RETURNING id", t=auth.tenant_id, r=body.resource_id, a=body.starts_at, b=body.ends_at, x=body.reason,
        )
    return {"id": str(row["id"])}


@router.delete("/time-off/{time_off_id}", status_code=204, response_class=Response, response_model=None)
async def delete_time_off(time_off_id: UUID, auth: Auth = Depends(current_auth)) -> None:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if await staffing.ready(conn) and await fetch_one(conn, "SELECT 1 FROM absence WHERE time_off_id = :i AND status = 'approved'", i=time_off_id):
            raise api_error(409, "hr_absence", "Cette absence se gère dans la rubrique Employés.")
        await execute(conn, "DELETE FROM time_off WHERE id = :i", i=time_off_id)


# ----------------------------------------------------------------------------- parcours

async def _default_flow(conn) -> dict[str, Any]:
    flow = await fetch_one(conn, "SELECT id, name, published_version_id FROM flow WHERE is_default")
    if not flow:
        raise api_error(404, "not_found", "Aucun parcours.")
    return flow


@router.get("/flow")
async def get_flow(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        flow = await _default_flow(conn)
        versions = await fetch_all(
            conn, "SELECT id, version, definition, published_at, created_at FROM flow_version WHERE flow_id = :f"
            " ORDER BY version DESC LIMIT 10", f=flow["id"],
        )
    published = next((v for v in versions if v["id"] == flow["published_version_id"]), None)
    draft = versions[0] if versions and versions[0]["published_at"] is None else None
    return {"name": flow["name"],
            "published": _sid([published])[0] if published else None,
            "draft": _sid([draft])[0] if draft else None,
            "history": [{"version": v["version"], "published_at": v["published_at"]} for v in versions]}


class DraftIn(BaseModel):
    definition: dict[str, Any]


async def _validate_definition(conn, raw: dict[str, Any]) -> FlowDefinition:
    try:
        defn = FlowDefinition.model_validate(raw)
    except ValidationError as exc:
        errors = [{"loc": ".".join(str(x) for x in e["loc"]), "message": e["msg"]} for e in exc.errors()]
        raise api_error(422, "invalid_flow", "Le parcours contient des erreurs.", errors=errors) from None
    keys = {r["key"] for r in await fetch_all(conn, "SELECT key FROM service WHERE is_active")}
    missing = defn.service_keys() - keys
    if missing:
        raise api_error(422, "invalid_flow", f"Prestation inconnue ou désactivée : {', '.join(sorted(missing))}.")
    if defn.service_step() is not None and not keys:
        raise api_error(422, "invalid_flow", "Activez au moins une prestation pour la question « choix de la prestation ».")
    return defn


@router.put("/flow/draft")
async def save_draft(body: DraftIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        flow = await _default_flow(conn)
        defn = await _validate_definition(conn, body.definition)
        payload = defn.model_dump_json(by_alias=True, exclude_none=True)
        draft = await fetch_one(
            conn, "SELECT id FROM flow_version WHERE flow_id = :f AND published_at IS NULL ORDER BY version DESC LIMIT 1",
            f=flow["id"],
        )
        if draft:
            await execute(conn, "UPDATE flow_version SET definition = CAST(:d AS jsonb) WHERE id = :i", d=payload, i=draft["id"])
            version_id = draft["id"]
        else:
            row = await fetch_one(
                conn, "INSERT INTO flow_version (tenant_id, flow_id, version, definition, created_by)"
                " VALUES (:t, :f, (SELECT coalesce(max(version), 0) + 1 FROM flow_version WHERE flow_id = :f),"
                " CAST(:d AS jsonb), :u) RETURNING id", t=auth.tenant_id, f=flow["id"], d=payload, u=auth.user_id,
            )
            version_id = row["id"]
    return {"draft_id": str(version_id)}


@router.post("/flow/publish")
async def publish(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        flow = await _default_flow(conn)
        draft = await fetch_one(
            conn, "SELECT id, version, definition FROM flow_version WHERE flow_id = :f AND published_at IS NULL"
            " ORDER BY version DESC LIMIT 1 FOR UPDATE", f=flow["id"],
        )
        if not draft:
            raise api_error(409, "no_draft", "Aucun brouillon à publier.")
        await _validate_definition(conn, draft["definition"])  # les prestations ont pu changer depuis
        await execute(conn, "UPDATE flow_version SET published_at = now() WHERE id = :i", i=draft["id"])
        await execute(conn, "UPDATE flow SET published_version_id = :v WHERE id = :f", v=draft["id"], f=flow["id"])
        await execute(
            conn, "INSERT INTO audit_log (tenant_id, actor_user_id, actor_kind, action, target) VALUES (:t, :u, 'user', 'flow.publish', :v)",
            t=auth.tenant_id, u=auth.user_id, v=str(draft["version"]),
        )
    return {"published_version": draft["version"]}
