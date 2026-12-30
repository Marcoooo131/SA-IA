"""API publique : page de l'entreprise, parcours, créneaux, réservation, lien de gestion.

Aucun compte n'est demandé au client final. Un parcours est protégé par un jeton de reprise
(conservé par le navigateur) ; un rendez-vous par un lien de gestion signé.
"""
from __future__ import annotations

import asyncio
import re
from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, Query, Response, UploadFile
from pydantic import BaseModel, EmailStr, Field

from .. import storage
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..errors import api_error
from ..flows.engine import (
    WISHED, AnswerError, is_answered, resolve_service_key, summarize, summary_text, validate_answer, walk,
)
from ..flows.schema import FlowDefinition
from ..langues import country_of, day_time, lang_of
from ..pricing import price_label
from ..ratelimit import limit
from ..security import new_token, token_hash, unsign_token
from . import deposits, extras, lots, notifications, page_design, promotions, reviews, staffing
from .complement import complement_of
from ..billing.stripe_api import StripeError, request as stripe_request
from ..telephony import service as missed_call_service
from ..telephony.phone import normalize, use_country
from ..billing import service as billing_service
from ..words import chez
from .booking_core import (
    MAX_DAYS_PER_QUERY, SlotUnavailable, create_hold, group_slots_by_day, load_default_flow,
    load_flow_version, load_public_tenant, price_columns, log_booking_event, reschedule, same_length, service_by_id, service_by_key,
    service_slots, utcnow,
)

router = APIRouter(prefix="/api/public", tags=["public"])
PHONE_RE = re.compile(r"^\+?[0-9 .()-]{6,20}$")
POSTAL_RE = re.compile(r"^[0-9A-Za-z -]{3,10}$")


# ----------------------------------------------------------------------------- utilitaires

async def _tenant_or_404(conn, slug: str) -> dict[str, Any]:
    tenant = await load_public_tenant(conn, slug)
    if not tenant or tenant["status"] in ("suspended", "pending_deletion"):
        raise api_error(404, "not_found", "Cette page n'existe pas.")
    use_country(country_of(tenant))   # « 912 345 678 » est portugais chez une entreprise au Portugal
    return tenant


def _ensure_accepting(tenant: dict[str, Any]) -> None:
    if tenant["status"] != "active" or complement_of(tenant.get("settings"))["enabled"]:
        raise api_error(423, "not_accepting", "Les réservations en ligne sont momentanément indisponibles. Contactez directement l'entreprise.")


async def _session(conn, session_id: UUID, token: str | None) -> dict[str, Any]:
    if not token:
        raise api_error(401, "missing_token", "Lien de reprise manquant.")
    row = await fetch_one(
        conn,
        "SELECT id, flow_version_id, answers, status, case_file_id, expires_at FROM intake_session"
        " WHERE id = :i AND resume_token_hash = :h",
        i=session_id, h=token_hash(token),
    )
    if not row:
        raise api_error(404, "not_found", "Demande introuvable.")
    if row["status"] == "in_progress" and row["expires_at"] < utcnow():
        raise api_error(410, "expired", "Cette demande a expiré, merci de recommencer.")
    return row


def _state(defn: FlowDefinition, answers: dict[str, Any]) -> dict[str, Any]:
    st = walk(defn, answers)
    done = st.current is None
    return {
        "current_step": st.current,
        "visited": st.visited,
        "answered": len(st.visited),
        "estimated_total": st.estimated_total,
        "progress": round(100 * len(st.visited) / max(st.estimated_total, 1)),
        "qualification_done": done,
        "service_key": resolve_service_key(defn, answers) if done else None,
    }


async def _active_hold(conn, session_id: UUID) -> dict[str, Any] | None:
    held = await fetch_one(
        conn,
        "SELECT id, starts_at, ends_at, hold_expires_at, service_id FROM booking"
        " WHERE intake_session_id = :s AND status = 'held' AND hold_expires_at > now()",
        s=session_id,
    )
    return {**held, "extras": (await extras.of_bookings(conn, [held["id"]])).get(str(held["id"]), [])} if held else None


async def _track(conn, tenant_id, session_id, flow_version_id, type_: str, step: str | None = None, props=None):
    await execute(
        conn,
        "INSERT INTO analytics_event (tenant_id, session_id, flow_version_id, type, step_key, props)"
        " VALUES (:t, :s, :f, :ty, :st, CAST(:p AS jsonb))",
        t=tenant_id, s=session_id, f=flow_version_id, ty=type_, st=step, p=j(props or {}),
    )


def _public_service(s: dict[str, Any], lang: str = "fr") -> dict[str, Any]:
    out = {k: s.get(k) for k in ("key", "name", "description", "meeting_type", "duration_min", "price_display",
                                  "price_cents", "price_from", "category")}
    out["price_label"] = price_label(s, lang)
    out["promo"] = s.get("promo")
    return out


def _without_price(s: dict[str, Any]) -> dict[str, Any]:
    """Prix masqués par l'entreprise : la promotion reste annoncée, sans montant."""
    promo = s["promo"] and {**s["promo"], "price_cents": None, "old_price_cents": None, "old_price_label": None}
    return {**s, "price_label": None, "price_cents": None, "price_display": None, "promo": promo, "extras": [{**x, "price_cents": None} for x in s.get("extras") or []]}


# ----------------------------------------------------------------------------- page publique

@router.get("/{slug}", dependencies=[Depends(limit("public_page", 120, 60))])
async def public_page(slug: str) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        flow = await load_default_flow(conn)
        promos = await promotions.active(conn)
        more = await extras.by_service(conn)
        services = [{**_public_service(promotions.apply(r, promos), lang_of(tenant)), "extras": more.get(str(r["id"]), [])} for r in await fetch_all(
            conn,
            "SELECT id, key, name, description, meeting_type, duration_min, price_display,"
            f" {'category' if await lots.ready(conn) else 'NULL AS category'}, {await price_columns(conn)} FROM service WHERE is_active ORDER BY created_at",
        )]
        dep_cfg = await deposits.load_config(conn)
        for svc in services:
            svc["deposit_cents"] = deposits.amount_for(dep_cfg, svc)
        cancel_notice = int((tenant.get("settings") or {}).get("cancel_notice_min", 120))
        rating = await reviews.summary(conn)
        team = await page_design.public_team(conn, (tenant["branding"] or {}).get("page"))
        await _track(conn, tenant["id"], None, flow[0] if flow else None, "page_view")
        billing_blocked = await billing_service.public_blocked(conn)
    external = complement_of(tenant.get("settings"))
    return {
        "slug": tenant["slug"], "name": tenant["name"], "vertical": tenant["vertical"],
        # Langue de la page et des messages reçus par le client ; le pays sert aux numéros de téléphone.
        "language": lang_of(tenant), "country": country_of(tenant),
        # Salon de démonstration des vendeurs : la page peut s'afficher au nom du prospect (?pour=…).
        "sales_demo": bool(tenant.get("sales_demo")),
        "timezone": tenant["timezone"], "branding": tenant["branding"], "profile": _shown_profile(tenant),
        "address_after": _private_address(tenant),
        # Membre de l'annuaire : la page propose de trouver un autre professionnel disponible à proximité.
        "directory": {"listed": True, "postal_code": tenant.get("postal_code"), "city": tenant.get("city"),
                      "alternatives": bool((tenant.get("settings") or {}).get("show_alternatives"))}
        if tenant.get("directory_listed") and not tenant.get("is_demo") else None,
        # Abonnement suspendu (essai terminé sans offre, impayé après le délai de grâce, résiliation) :
        # la page reste visible avec les coordonnées, mais n'accepte plus de nouvelle réservation.
        "accepting_bookings": tenant["status"] == "active" and flow is not None and not billing_blocked and not external["enabled"],
        # Complément Planity : la réservation se fait sur l'outil du professionnel.
        "external_booking": {"provider": external["provider"], "url": external["booking_url"]}
        if external["enabled"] and external["booking_url"] and not billing_blocked else None,
        # Prix masqués si l'entreprise l'a choisi (Paramètres › Page publique).
        "services": services if (tenant["branding"] or {}).get("show_prices", True) is not False
        else [_without_price(x) for x in services],
        "flow": {"version_id": str(flow[0]), "intro": flow[1].intro} if flow else None,
        "cancel_notice_min": cancel_notice, "sms_reminders": notifications.sms_reminders_on(tenant.get("settings")),
        "auto": {"reminder": (tenant.get("settings") or {}).get("auto_reminder", True), "review": (tenant.get("settings") or {}).get("auto_review", True)},
        "rating": rating, "team": team,
    }


# ----------------------------------------------------------------------------- parcours

class StartIn(BaseModel):
    source: dict[str, str] = Field(default_factory=dict)


@router.post("/{slug}/sessions", status_code=201, dependencies=[Depends(limit("session_start", 30, 600))])
async def start_session(slug: str, body: StartIn) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    _ensure_accepting(tenant)
    source = {k[:40]: str(v)[:200] for k, v in list(body.source.items())[:10]}
    token = new_token()
    async with tx(tenant_id=tenant["id"]) as conn:
        if await billing_service.public_blocked(conn):
            raise api_error(423, "not_accepting", "Les réservations en ligne sont momentanément indisponibles. Contactez directement l'entreprise.")
        flow = await load_default_flow(conn)
        if not flow:
            raise api_error(423, "not_accepting", "Aucun parcours n'est publié.")
        version_id, defn = flow
        row = await fetch_one(
            conn,
            "INSERT INTO intake_session (tenant_id, flow_version_id, resume_token_hash, source)"
            " VALUES (:t, :v, :h, CAST(:s AS jsonb)) RETURNING id",
            t=tenant["id"], v=version_id, h=token_hash(token), s=j(source),
        )
        await _track(conn, tenant["id"], row["id"], version_id, "flow_start", props={"device": source.get("device")})
        if source.get("mc"):  # arrivée par le lien d'un SMS d'appel manqué
            await missed_call_service.attach_session(conn, tenant["id"], source["mc"], row["id"])
    return {"session_id": str(row["id"]), "resume_token": token,
            "definition": defn.model_dump(by_alias=True, exclude_none=True), "state": _state(defn, {}), "answers": {}}


@router.get("/{slug}/sessions/{session_id}")
async def get_session(slug: str, session_id: UUID, x_resume_token: str | None = Header(default=None)) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        sess = await _session(conn, session_id, x_resume_token)
        defn = await load_flow_version(conn, sess["flow_version_id"])
        hold = await _active_hold(conn, session_id)
        if hold:
            asked = await staffing.requested_staff(conn, hold["id"])
            hold = {**hold, "staff_name": asked["name"] if asked else None}
        files = await fetch_all(
            conn, "SELECT id, original_name, mime_type FROM file_object WHERE intake_session_id = :s", s=session_id
        )
    return {"session_id": str(session_id), "status": sess["status"],
            "definition": defn.model_dump(by_alias=True, exclude_none=True),
            "answers": sess["answers"], "state": _state(defn, sess["answers"]),
            "hold": hold, "files": [{**f, "id": str(f["id"])} for f in files]}


class AnswerIn(BaseModel):
    step: str = Field(max_length=40)
    value: Any = None


@router.put("/{slug}/sessions/{session_id}/answers", dependencies=[Depends(limit("answers", 300, 600))])
async def answer(slug: str, session_id: UUID, body: AnswerIn, x_resume_token: str | None = Header(default=None)) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        sess = await _session(conn, session_id, x_resume_token)
        if sess["status"] != "in_progress":
            raise api_error(409, "already_completed", "Cette demande est déjà envoyée.")
        defn = await load_flow_version(conn, sess["flow_version_id"])
        answers: dict[str, Any] = dict(sess["answers"])
        if body.step == WISHED:
            if defn.service_step() or not await service_by_key(conn, str(body.value)):
                raise api_error(404, "unknown_step", "Question inconnue.")
            answers[WISHED] = str(body.value)
            await execute(conn, "UPDATE intake_session SET answers = CAST(:a AS jsonb), updated_at = now() WHERE id = :i", a=j(answers), i=session_id)
            state, hold = _state(defn, answers), await _active_hold(conn, session_id)
            if hold and state["service_key"] and (await service_by_key(conn, state["service_key"]))["id"] != hold["service_id"]:
                await execute(conn, "UPDATE booking SET status = 'expired' WHERE id = :b", b=hold["id"])
                hold = None
            return {"answers": answers, "state": state, "hold": hold}
        st = walk(defn, answers)
        # On ne peut répondre qu'à l'étape courante ou modifier une étape déjà vue (récapitulatif).
        if body.step != st.current and body.step not in st.visited:
            raise api_error(409, "step_not_reachable", "Cette question n'est pas encore accessible.")
        try:
            step = defn.step(body.step)
        except KeyError:
            raise api_error(404, "unknown_step", "Question inconnue.") from None
        try:
            value = validate_answer(step, body.value)
        except AnswerError as exc:
            raise api_error(422, "invalid_answer", str(exc), step=exc.step_id) from None
        if step.type == "photos" and value:
            try:
                value = [str(UUID(v)) for v in value]
            except ValueError:
                raise api_error(422, "invalid_answer", "Fichier inconnu.", step=step.id) from None
            owned = await fetch_all(
                conn, "SELECT id FROM file_object WHERE intake_session_id = :s AND id = ANY(:ids)",
                s=session_id, ids=[UUID(v) for v in value],
            )
            if len(owned) != len(value):
                raise api_error(422, "invalid_answer", "Fichier inconnu.", step=step.id)
        answers[step.id] = value
        await execute(
            conn,
            "UPDATE intake_session SET answers = CAST(:a AS jsonb), current_step = :c, updated_at = now() WHERE id = :i",
            a=j(answers), c=walk(defn, answers).current, i=session_id,
        )
        await _track(conn, tenant["id"], session_id, sess["flow_version_id"], "step_answer", step.id)
        # Un changement de réponse peut changer la prestation : le créneau bloqué est alors libéré.
        hold = await _active_hold(conn, session_id)
        state = _state(defn, answers)
        if hold and state["service_key"]:
            svc = await service_by_key(conn, state["service_key"])
            if not svc or svc["id"] != hold["service_id"]:
                await execute(conn, "UPDATE booking SET status = 'expired' WHERE id = :b", b=hold["id"])
                hold = None
    return {"answers": answers, "state": state, "hold": hold}


@router.post("/{slug}/sessions/{session_id}/files", status_code=201, dependencies=[Depends(limit("upload", 30, 600))])
async def upload(slug: str, session_id: UUID, file: UploadFile = File(...),
                 x_resume_token: str | None = Header(default=None)) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    data = await file.read(storage.MAX_BYTES + 1)
    async with tx(tenant_id=tenant["id"]) as conn:
        sess = await _session(conn, session_id, x_resume_token)
        if sess["status"] != "in_progress":
            raise api_error(409, "already_completed", "Cette demande est déjà envoyée.")
        count = await fetch_one(conn, "SELECT count(*) AS n FROM file_object WHERE intake_session_id = :s", s=session_id)
        if count["n"] >= 20:
            raise api_error(422, "too_many_files", "Nombre maximum de fichiers atteint.")
        try:
            key = await asyncio.to_thread(storage.save, str(tenant["id"]), data, file.content_type or "")
        except storage.StorageError as exc:
            raise api_error(422, "invalid_file", str(exc)) from None
        row = await fetch_one(
            conn,
            "INSERT INTO file_object (tenant_id, intake_session_id, storage_key, original_name, mime_type, size_bytes)"
            " VALUES (:t, :s, :k, :n, :m, :z) RETURNING id",
            t=tenant["id"], s=session_id, k=key, n=(file.filename or "fichier")[:120], m=file.content_type, z=len(data),
        )
    return {"id": str(row["id"]), "name": file.filename}


# ----------------------------------------------------------------------------- créneaux et réservation

async def _qualified_service(conn, sess) -> tuple[FlowDefinition, dict[str, Any]]:
    defn = await load_flow_version(conn, sess["flow_version_id"])
    state = _state(defn, sess["answers"])
    if not state["qualification_done"]:
        raise api_error(409, "qualification_incomplete", "Merci de répondre d'abord aux questions.")
    service = await service_by_key(conn, state["service_key"])
    if not service:
        raise api_error(409, "service_unavailable", "Cette prestation n'est plus proposée en ligne.")
    return defn, service


def _chosen(who: dict[str, Any], staff: UUID | None) -> UUID | None:
    """Personne demandée par le client, seulement si l'entreprise la propose pour cette prestation."""
    if staff is None or who["mode"] == "off":
        return None
    if str(staff) not in {m["id"] for m in who["members"]}:
        raise api_error(409, "staff_unavailable", "Cette personne n'est plus proposée. Choisissez-en une autre.")
    return staff


@router.get("/{slug}/sessions/{session_id}/slots", dependencies=[Depends(limit("slots", 120, 600))])
async def slots(slug: str, session_id: UUID, start: date | None = Query(default=None, alias="from"),
                days: int = Query(default=7, ge=1, le=MAX_DAYS_PER_QUERY), staff: UUID | None = None,
                plus: list[UUID] = Query(default=[], max_length=extras.MAX_EXTRAS), x_resume_token: str | None = Header(default=None)) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    _ensure_accepting(tenant)
    async with tx(tenant_id=tenant["id"]) as conn:
        sess = await _session(conn, session_id, x_resume_token)
        _, service = await _qualified_service(conn, sess)
        offered = (await extras.by_service(conn, [service["id"]])).get(str(service["id"]), [])
        service = await extras.pick(conn, service, plus)
        today = datetime.now(ZoneInfo(tenant["timezone"])).date()
        day_from = max(start or today, today)
        day_to = day_from + timedelta(days=days - 1)
        who = await staffing.choices(conn, tenant, service["id"])
        only = _chosen(who, staff)
        # Choix obligatoire : les horaires s'affichent une fois la personne choisie.
        found = [] if who["mode"] == "required" and not only else await service_slots(conn, tenant, service, day_from, day_to, only=only)
        horizon_end = today + timedelta(days=service["max_horizon_days"])
        await _track(conn, tenant["id"], session_id, sess["flow_version_id"], "slots_view", props={"count": len(found)})
    seen = {**_public_service(service, lang_of(tenant)), "extras": offered}
    if (tenant["branding"] or {}).get("show_prices", True) is False:
        seen = _without_price(seen)
    return {"service": seen, "from": day_from.isoformat(), "to": day_to.isoformat(),
            "has_more": day_to < horizon_end, "staff": who, "days": group_slots_by_day(found, tenant["timezone"])}


class HoldIn(BaseModel):
    start: datetime
    staff: UUID | None = None   # personne choisie par le client
    extras: list[UUID] = Field(default=[], max_length=extras.MAX_EXTRAS)   # suppléments choisis


@router.post("/{slug}/sessions/{session_id}/hold", dependencies=[Depends(limit("hold", 30, 600))])
async def hold(slug: str, session_id: UUID, body: HoldIn, x_resume_token: str | None = Header(default=None)) -> dict:
    if body.start.tzinfo is None:
        raise api_error(422, "invalid_start", "Horaire invalide.")
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    _ensure_accepting(tenant)
    async with tx(tenant_id=tenant["id"]) as conn:
        sess = await _session(conn, session_id, x_resume_token)
        if sess["status"] != "in_progress":
            raise api_error(409, "already_completed", "Cette demande est déjà envoyée.")
        _, service = await _qualified_service(conn, sess)
        service = await extras.pick(conn, service, body.extras)
        who = await staffing.choices(conn, tenant, service["id"])
        only = _chosen(who, body.staff)
        if who["mode"] == "required" and not only:
            raise api_error(422, "staff_required", "Choisissez d'abord avec qui vous souhaitez prendre rendez-vous.")
        try:
            booking = await create_hold(conn, tenant, service, body.start, session_id, only=only)
        except SlotUnavailable:
            raise api_error(409, "slot_taken", "Ce créneau vient d'être pris. Choisissez-en un autre.") from None
        await promotions.freeze(conn, booking["id"], service)
        await extras.attach(conn, tenant["id"], booking["id"], service)
        if only:
            await staffing.mark_requested(conn, booking["id"])
        await _track(conn, tenant["id"], session_id, sess["flow_version_id"], "hold")
        added = (await extras.of_bookings(conn, [booking["id"]])).get(str(booking["id"]), [])
    return {"hold": {**{k: booking[k] for k in ("id", "starts_at", "ends_at", "hold_expires_at")}, "extras": added}}


class AddressIn(BaseModel):
    line: str = Field(min_length=3, max_length=200)
    postal_code: str = Field(min_length=3, max_length=10)
    city: str = Field(min_length=1, max_length=100)


class ConfirmIn(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(default="", max_length=80)
    email: EmailStr
    phone: str = Field(default="", max_length=30)
    address: AddressIn | None = None
    preferred_channel: Literal["email", "sms", "phone"] = "email"
    accept_privacy: bool


def _in_area(tenant: dict[str, Any], postal_code: str) -> bool:
    prefixes = (tenant.get("settings") or {}).get("postal_prefixes") or []
    return not prefixes or any(postal_code.replace(" ", "").startswith(p) for p in prefixes)


def _completeness(items: list[dict[str, Any]], has_phone: bool) -> int:
    if not items:
        return 0
    answered = sum(1 for i in items if is_answered(i["value"]))
    return min(100, round(85 * answered / len(items)) + (15 if has_phone else 0))


@router.post("/{slug}/sessions/{session_id}/confirm", dependencies=[Depends(limit("confirm", 20, 600))])
async def confirm(slug: str, session_id: UUID, body: ConfirmIn, x_resume_token: str | None = Header(default=None)) -> dict:
    if not body.accept_privacy:
        raise api_error(422, "privacy_required", "Merci d'accepter le traitement de vos données pour ce rendez-vous.")
    if body.phone and not PHONE_RE.match(body.phone):
        raise api_error(422, "invalid_phone", "Numéro de téléphone invalide.")
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    _ensure_accepting(tenant)
    async with tx(tenant_id=tenant["id"]) as conn:
        sess = await _session(conn, session_id, x_resume_token)
        if sess["status"] == "completed":  # double clic / nouvel essai réseau : réponse idempotente
            booking = await fetch_one(
                conn, "SELECT id FROM booking WHERE intake_session_id = :s AND status = 'confirmed'", s=session_id
            )
            if booking:
                return await _booking_view(conn, tenant, booking["id"], include_link=True)
            raise api_error(409, "already_completed", "Cette demande est déjà envoyée.")
        defn, service = await _qualified_service(conn, sess)
        held = await fetch_one(
            conn,
            "SELECT id, starts_at, ends_at, service_id, case_file_id FROM booking WHERE intake_session_id = :s AND status = 'held'"
            " AND hold_expires_at > now() FOR UPDATE",
            s=session_id,
        )
        if held and held["case_file_id"]:   # acompte déjà demandé : on renvoie vers le même paiement
            pending = await fetch_one(conn, "SELECT checkout_url, amount_cents FROM booking_deposit"
                                            " WHERE booking_id = :b AND status = 'pending'", b=held["id"])
            if pending:
                return {"payment": {"checkout_url": pending["checkout_url"], "amount_cents": pending["amount_cents"]}}
        if not held or held["service_id"] != service["id"]:
            raise api_error(409, "hold_expired", "Le créneau n'est plus réservé pour vous. Merci d'en choisir un nouveau.")
        if service["meeting_type"] == "on_site":
            if not body.address:
                raise api_error(422, "address_required", "L'adresse du rendez-vous est nécessaire.")
            if not POSTAL_RE.match(body.address.postal_code):
                raise api_error(422, "invalid_postal_code", "Code postal invalide.")
            if not _in_area(tenant, body.address.postal_code):
                raise api_error(422, "out_of_area", "Désolé, cette adresse est en dehors de notre zone d'intervention.")
        if service["meeting_type"] in ("on_site", "phone") and not body.phone:
            raise api_error(422, "phone_required", "Un numéro de téléphone est nécessaire pour ce rendez-vous.")

        await _welcome(conn, tenant, body.email, body.phone)
        items = summarize(defn, sess["answers"], lang_of(tenant))
        address = body.address.model_dump() if body.address else None
        contact = await fetch_one(
            conn,
            "INSERT INTO contact (tenant_id, first_name, last_name, email, phone, address, preferred_channel)"
            " VALUES (:t, :f, :l, :e, :p, CAST(:a AS jsonb), :c) RETURNING id, first_name, last_name, email, phone",
            t=tenant["id"], f=body.first_name.strip(), l=body.last_name.strip() or None, e=body.email,
            # Hors de France, le numéro est gardé avec son indicatif : il se relit alors sans connaître le pays.
            p=((normalize(body.phone) if country_of(tenant) != "FR" else None) or body.phone.strip()) or None, a=j(address), c=body.preferred_channel,
        )
        case = await fetch_one(
            conn,
            "INSERT INTO case_file (tenant_id, contact_id, service_id, status, summary, answers, completeness, source)"
            " VALUES (:t, :c, :s, 'new', :sum, CAST(:a AS jsonb), :comp, (SELECT source FROM intake_session WHERE id = :i))"
            " RETURNING id",
            t=tenant["id"], c=contact["id"], s=service["id"], sum=summary_text(items, lang_of(tenant)), a=j(items),
            comp=_completeness(items, bool(body.phone)), i=session_id,
        )
        await execute(conn, "UPDATE file_object SET case_file_id = :c WHERE intake_session_id = :s", c=case["id"], s=session_id)
        proof = {"text": "Acceptation du traitement des données pour la gestion du rendez-vous", "at": utcnow().isoformat()}
        await execute(
            conn,
            "INSERT INTO consent (tenant_id, contact_id, channel, purpose, granted, proof)"
            " VALUES (:t, :c, 'email', 'transactional', true, CAST(:p AS jsonb))",
            t=tenant["id"], c=contact["id"], p=j(proof),
        )
        service = await promotions.with_promised_price(conn, held["id"], service)
        amount = deposits.amount_for(await deposits.load_config(conn), service)
        if amount:
            # Acompte demandé : le rendez-vous sera confirmé au retour du paiement (créneau gardé 35 minutes).
            await execute(conn, "UPDATE booking SET case_file_id = :c, location = CAST(:l AS jsonb) WHERE id = :b",
                          c=case["id"], l=j(address), b=held["id"])
            await execute(conn, "UPDATE intake_session SET case_file_id = :c, updated_at = now() WHERE id = :i",
                          c=case["id"], i=session_id)
            cfg = await deposits.load_config(conn)
            return {"payment": await deposits.start_checkout(conn, tenant, held["id"], service, amount, body.email, cfg)}
        await execute(conn, "UPDATE booking SET case_file_id = :c, location = CAST(:l AS jsonb) WHERE id = :b",
                      c=case["id"], l=j(address), b=held["id"])
        return await _finalize(conn, tenant, session_id, held["id"])


async def _finalize(conn, tenant: dict[str, Any], session_id: UUID, booking_id: UUID) -> dict[str, Any]:
    """Confirme le rendez-vous bloqué (directement, ou après paiement de l'acompte)."""
    booking = await fetch_one(
        conn,
        "UPDATE booking SET status = 'confirmed', hold_expires_at = NULL WHERE id = :b"
        " RETURNING id, starts_at, ends_at, case_file_id",
        b=booking_id,
    )
    case_id = booking["case_file_id"]
    contact = await fetch_one(conn, "SELECT c.id, c.first_name, c.last_name, c.email, c.phone FROM contact c"
                                    " JOIN case_file cf ON cf.contact_id = c.id WHERE cf.id = :c", c=case_id)
    flow_version = (await fetch_one(conn, "SELECT flow_version_id FROM intake_session WHERE id = :i", i=session_id))["flow_version_id"]
    await missed_call_service.attach_booking(conn, tenant["id"], session_id, booking["id"])
    await execute(
        conn, "UPDATE intake_session SET status = 'completed', case_file_id = :c, updated_at = now() WHERE id = :i",
        c=case_id, i=session_id,
    )
    await log_booking_event(conn, tenant["id"], booking["id"], "client", "confirmed")
    await execute(
        conn,
        "INSERT INTO usage_counter (tenant_id, key, period, value) VALUES (:t, 'bookings', date_trunc('month', now())::date, 1)"
        " ON CONFLICT (tenant_id, key, period) DO UPDATE SET value = usage_counter.value + 1",
        t=tenant["id"],
    )
    await _track(conn, tenant["id"], session_id, flow_version, "booking")
    await notifications.on_booking_confirmed(conn, tenant, booking, contact)
    from .waitlist import mark_booked
    await mark_booked(conn, contact["email"])
    return await _booking_view(conn, tenant, booking["id"], include_link=True)


async def settle_deposit(tenant: dict[str, Any], checkout: dict[str, Any]) -> str:
    """Session Stripe payée : confirme le rendez-vous, ou rembourse si le créneau a été perdu entre-temps."""
    if checkout.get("payment_status") != "paid":
        return "not_paid"
    async with tx(tenant_id=tenant["id"]) as conn:
        dep = await fetch_one(conn, "SELECT d.*, b.status AS booking_status, b.intake_session_id FROM booking_deposit d"
                                    " JOIN booking b ON b.id = d.booking_id WHERE d.checkout_session_id = :s FOR UPDATE",
                              s=checkout["id"])
        if not dep:
            return "unknown"
        if dep["status"] != "pending":
            return "already_settled"
        await execute(conn, "UPDATE booking_deposit SET status = 'paid', paid_at = now(), payment_intent_id = :p"
                            " WHERE booking_id = :b", p=checkout.get("payment_intent"), b=dep["booking_id"])
        if dep["booking_status"] == "held":
            await _finalize(conn, tenant, dep["intake_session_id"], dep["booking_id"])
            return "confirmed"
        await deposits.refund(conn, dep["booking_id"])
        return "refunded_slot_lost"


@router.post("/{slug}/sessions/{session_id}/payment", dependencies=[Depends(limit("payment_check", 60, 600))])
async def payment_status(slug: str, session_id: UUID, x_resume_token: str | None = Header(default=None)) -> dict:
    """Retour du paiement : vérifie l'acompte auprès de Stripe (sans attendre le webhook) et confirme."""
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        await _session(conn, session_id, x_resume_token)
        dep = await fetch_one(conn, "SELECT d.checkout_session_id, d.status, d.booking_id, d.checkout_url, d.amount_cents"
                                    " FROM booking_deposit d JOIN booking b ON b.id = d.booking_id"
                                    " WHERE b.intake_session_id = :s ORDER BY d.created_at DESC LIMIT 1", s=session_id)
    if not dep:
        raise api_error(404, "not_found", "Aucun acompte en cours pour cette demande.")
    if dep["status"] == "pending":
        try:
            async with tx(tenant_id=tenant["id"]) as conn:
                cfg = await deposits.load_config(conn)
            checkout = await asyncio.to_thread(stripe_request, "GET", f"/checkout/sessions/{dep['checkout_session_id']}",
                                               account=cfg["stripe_account_id"] if cfg else None)
        except StripeError:
            checkout = {}
        if checkout:
            await settle_deposit(tenant, checkout)
    async with tx(tenant_id=tenant["id"]) as conn:
        b = await fetch_one(conn, "SELECT b.status, d.status AS deposit_status FROM booking b JOIN booking_deposit d"
                                  " ON d.booking_id = b.id WHERE b.id = :b", b=dep["booking_id"])
        if b["status"] == "confirmed":
            return await _booking_view(conn, tenant, dep["booking_id"], include_link=True)
    if b["deposit_status"] == "refunded":
        raise api_error(409, "slot_taken", "Le créneau a été pris pendant le paiement : votre acompte est remboursé. Choisissez un autre créneau.")
    return {"payment": {"checkout_url": dep["checkout_url"], "amount_cents": dep["amount_cents"], "pending": True}}


# ----------------------------------------------------------------------------- lien de gestion

async def _welcome(conn, tenant: dict[str, Any], email: str | None, tel: str | None) -> None:
    """Un client que l'entreprise n'accepte plus : reconnu à son e-mail ou à son numéro, quel que soit le prénom donné."""
    refused = (tenant.get("settings") or {}).get("refuses") or []
    if refused and await fetch_one(conn, "SELECT 1 FROM client k LEFT JOIN contact c ON c.client_id = k.id AND c.deleted_at IS NULL WHERE k.id = ANY(CAST(:r AS uuid[]))"
                                         " AND (lower(k.email::text) = lower(:e) OR lower(c.email::text) = lower(:e) OR phone_key(k.phone) = phone_key(:p) OR phone_key(c.phone) = phone_key(:p)) LIMIT 1",
                                   r=refused, e=email, p=tel):
        raise api_error(409, "not_accepted", "La réservation en ligne n'est pas possible avec ces coordonnées. Contactez directement l'entreprise.")


def _private_address(tenant: dict[str, Any]) -> bool:
    """Le professionnel reçoit chez lui : l'adresse n'est donnée qu'aux personnes qui ont réservé."""
    return bool((tenant.get("settings") or {}).get("hide_address") and (tenant["public_profile"] or {}).get("address"))


def _shown_profile(tenant: dict[str, Any]) -> dict[str, Any]:
    p = tenant["public_profile"] or {}
    return {**p, "address": ""} if _private_address(tenant) else p


async def _booking_view(conn, tenant, booking_id: UUID, include_link: bool = False) -> dict[str, Any]:
    b = await fetch_one(
        conn,
        "SELECT b.id, b.starts_at, b.ends_at, b.status, b.location, s.name AS service_name, s.meeting_type,"
        " round(extract(epoch FROM b.ends_at - b.starts_at) / 60)::int AS duration_min, c.first_name FROM booking b JOIN service s ON s.id = b.service_id"
        " LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id WHERE b.id = :b",
        b=booking_id,
    )
    cutoff = b["starts_at"] - timedelta(minutes=int((tenant.get("settings") or {}).get("cancel_notice_min", 120)))
    view = {
        "booking": {**b, "id": str(b["id"])},
        "tenant": {"name": tenant["name"], "slug": tenant["slug"], "timezone": tenant["timezone"],
                   "phone": (tenant["public_profile"] or {}).get("phone"),
                   # Rendez-vous pris : l'adresse où venir, même si la page ne la montre pas.
                   "address": (tenant["public_profile"] or {}).get("address") if b["meeting_type"] == "at_location" and b["status"] == "confirmed" else None},
        "can_modify": b["status"] == "confirmed" and utcnow() < cutoff,
    }
    asked = await staffing.requested_staff(conn, b["id"])
    view["booking"]["staff_name"] = asked["name"] if asked else None
    promo = await promotions.of_booking(conn, b["id"])
    if promo and (tenant["branding"] or {}).get("show_prices", True) is False:
        promo = {**promo, "price_cents": None, "old_price_cents": None}
    view["booking"]["promo"] = promo
    if (tenant["branding"] or {}).get("show_prices", True) is not False and not view["booking"]["staff_name"] == "":
        view["booking"].update(await fetch_one(conn, f"SELECT {await promotions.revenue_sql(conn)} AS price_cents, s.price_from AND b.promo_price_cents IS NULL AS price_from FROM booking b JOIN service s ON s.id = b.service_id WHERE b.id = :b", b=b["id"]) if await promotions.ready(conn) else {})
    view["booking"]["extras"] = [x["name"] for x in (await extras.of_bookings(conn, [b["id"]])).get(str(b["id"]), [])]
    if include_link:
        view["manage_url"] = notifications.manage_url(tenant["slug"], b["id"], lang_of(tenant))
        view["manage_token"] = view["manage_url"].rsplit("/", 1)[-1]
    return view


def _booking_id_from(token: str) -> UUID:
    value = unsign_token(get_settings().secret_key, "manage", token)
    try:
        return UUID(value) if value else None  # type: ignore[return-value]
    except ValueError:
        return None  # type: ignore[return-value]


async def _managed(conn, tenant, token: str) -> dict[str, Any]:
    booking_id = _booking_id_from(token)
    booking = booking_id and await fetch_one(
        conn, "SELECT id, service_id, resource_id, case_file_id, starts_at, ends_at, status FROM booking WHERE id = :b",
        b=booking_id,
    )
    if not booking:
        raise api_error(404, "not_found", "Rendez-vous introuvable.")
    return booking


@router.get("/{slug}/manage/{token}", dependencies=[Depends(limit("manage", 60, 600))])
async def manage(slug: str, token: str) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        booking = await _managed(conn, tenant, token)
        return {**await _booking_view(conn, tenant, booking["id"]), "sms": await _sms_state(conn, tenant, booking)}


async def _sms_state(conn, tenant, booking) -> str | None:
    """« on » : un rappel SMS peut partir ; « off » : le client l'a arrêté ; None : aucun SMS prévu par ce professionnel."""
    contact = await _contact_of(conn, booking)
    number = normalize(contact["phone"]) if contact and contact["phone"] else None
    if not number:
        return None
    if await notifications.sms_stopped(conn, number):
        return "off"
    return "on" if notifications.sms_reminders_on(tenant.get("settings")) else None


class SmsChoiceIn(BaseModel):
    stop: bool


@router.post("/{slug}/manage/{token}/sms", dependencies=[Depends(limit("manage", 60, 600))])
async def sms_choice(slug: str, token: str, body: SmsChoiceIn) -> dict:
    """Le client arrête (ou reprend) les SMS de cette entreprise, depuis le lien reçu avec son rendez-vous."""
    from .clients import set_sms_stop
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        booking = await _managed(conn, tenant, token)
        contact = await _contact_of(conn, booking)
        number = normalize(contact["phone"]) if contact and contact["phone"] else None
        if not number:
            raise api_error(422, "phone_required", "Aucun numéro de téléphone n'est associé à ce rendez-vous.")
        await set_sms_stop(conn, tenant["id"], number, body.stop, "Demandé par le client")
        return {"sms": await _sms_state(conn, tenant, booking)}


async def _contact_of(conn, booking) -> dict[str, Any] | None:
    if not booking["case_file_id"]:
        return None
    return await fetch_one(
        conn, "SELECT c.id, c.first_name, c.last_name, c.email, c.phone FROM contact c"
        " JOIN case_file cf ON cf.contact_id = c.id WHERE cf.id = :c", c=booking["case_file_id"],
    )


@router.post("/{slug}/manage/{token}/cancel", dependencies=[Depends(limit("manage", 60, 600))])
async def cancel(slug: str, token: str) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        booking = await _managed(conn, tenant, token)
        view = await _booking_view(conn, tenant, booking["id"])
        if not view["can_modify"]:
            raise api_error(409, "too_late", "Ce rendez-vous ne peut plus être modifié en ligne. Contactez l'entreprise.")
        await execute(conn, "UPDATE booking SET status = 'cancelled', cancelled_by = 'client' WHERE id = :b", b=booking["id"])
        await deposits.refund(conn, booking["id"])   # annulation dans les délais : acompte remboursé
        if booking["case_file_id"]:
            await execute(conn, "UPDATE case_file SET status = 'cancelled' WHERE id = :c", c=booking["case_file_id"])
        await log_booking_event(conn, tenant["id"], booking["id"], "client", "cancelled")
        await notifications.on_booking_cancelled(conn, tenant, booking, await _contact_of(conn, booking), by="client")
        return await _booking_view(conn, tenant, booking["id"])


class LookupIn(BaseModel):
    email: EmailStr


@router.post("/{slug}/manage/lookup", dependencies=[Depends(limit("manage_lookup", 5, 600))])
async def manage_lookup(slug: str, body: LookupIn, background: BackgroundTasks) -> dict:
    """« Retrouver mon rendez-vous » : renvoie par email les liens de gestion des rendez-vous à venir.

    La réponse est toujours la même, qu'un rendez-vous existe ou non (pas de divulgation)."""
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        is_demo = (await fetch_one(conn, "SELECT is_demo FROM tenant"))["is_demo"]
        rows = await fetch_all(
            conn,
            "SELECT b.id, b.starts_at, s.name AS service FROM booking b JOIN service s ON s.id = b.service_id"
            " JOIN case_file cf ON cf.id = b.case_file_id JOIN contact c ON c.id = cf.contact_id"
            " WHERE c.email = :e AND b.status = 'confirmed' AND b.starts_at > now() ORDER BY b.starts_at LIMIT 10",
            e=body.email,
        )
    if rows and not is_demo:
        lang = lang_of(tenant)
        lines = "\n\n".join(
            f"{day_time(r['starts_at'], tenant['timezone'], lang)} — {r['service']}\n"
            f"{'Reagendar ou cancelar:' if lang == 'pt' else 'Déplacer ou annuler :'} {notifications.manage_url(tenant['slug'], r['id'], lang)}" for r in rows
        )
        from . import account_mail
        subject, text = (
            f"As suas marcações em {tenant['name']}",
            f"Olá,\n\nEstas são as suas próximas marcações em {tenant['name']}:\n\n{lines}\n\n"
            "Se não foi você que fez este pedido, basta ignorar este e-mail.",
        ) if lang == "pt" else (
            f"Vos rendez-vous {chez(tenant['name'])}",
            f"Bonjour,\n\nVoici vos rendez-vous à venir {chez(tenant['name'])} :\n\n{lines}\n\n"
            "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet email.",
        )
        background.add_task(account_mail.send, body.email, subject, text)
    return {"ok": True}


@router.get("/{slug}/manage/{token}/slots", dependencies=[Depends(limit("slots", 120, 600))])
async def manage_slots(slug: str, token: str, start: date | None = Query(default=None, alias="from"),
                       days: int = Query(default=7, ge=1, le=MAX_DAYS_PER_QUERY)) -> dict:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        booking = await _managed(conn, tenant, token)
        service = same_length(await service_by_id(conn, booking["service_id"]), booking)
        today = datetime.now(ZoneInfo(tenant["timezone"])).date()
        day_from = max(start or today, today)
        day_to = day_from + timedelta(days=days - 1)
        asked = await staffing.requested_staff(conn, booking["id"])   # la personne choisie est gardée
        found = await service_slots(conn, tenant, service, day_from, day_to, ignore_booking_id=booking["id"], only=asked["id"] if asked else None)
    return {"service": _public_service(service, lang_of(tenant)), "from": day_from.isoformat(), "to": day_to.isoformat(),
            "has_more": day_to < today + timedelta(days=service["max_horizon_days"]),
            "days": group_slots_by_day(found, tenant["timezone"])}


@router.post("/{slug}/manage/{token}/reschedule", dependencies=[Depends(limit("manage", 60, 600))])
async def manage_reschedule(slug: str, token: str, body: HoldIn) -> dict:
    if body.start.tzinfo is None:
        raise api_error(422, "invalid_start", "Horaire invalide.")
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        booking = await _managed(conn, tenant, token)
        view = await _booking_view(conn, tenant, booking["id"])
        if not view["can_modify"]:
            raise api_error(409, "too_late", "Ce rendez-vous ne peut plus être modifié en ligne. Contactez l'entreprise.")
        try:
            asked = await staffing.requested_staff(conn, booking["id"])
            updated = await reschedule(conn, tenant, booking, body.start, actor="client", only=asked["id"] if asked else None)
        except SlotUnavailable:
            raise api_error(409, "slot_taken", "Ce créneau n'est plus disponible. Choisissez-en un autre.") from None
        await notifications.on_booking_rescheduled(
            conn, tenant, {**booking, **updated}, await _contact_of(conn, booking)
        )
        return await _booking_view(conn, tenant, booking["id"])


# ----------------------------------------------------------------------------- mesure d'audience

class EventIn(BaseModel):
    session_id: UUID
    type: Literal["step_view"]
    step: str = Field(max_length=40)


@router.post("/{slug}/events", status_code=204, response_class=Response, response_model=None, dependencies=[Depends(limit("events", 600, 600))])
async def event(slug: str, body: EventIn, x_resume_token: str | None = Header(default=None)) -> None:
    async with tx(public_slug=slug) as conn:
        tenant = await _tenant_or_404(conn, slug)
    async with tx(tenant_id=tenant["id"]) as conn:
        sess = await _session(conn, body.session_id, x_resume_token)
        await _track(conn, tenant["id"], body.session_id, sess["flow_version_id"], body.type, body.step)
