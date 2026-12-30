"""Agenda du professionnel : vue complète d'une période, rendez-vous ajoutés à la main (téléphone, comptoir),
déplacement libre, répétition, notes, recherche.

Différence avec la réservation en ligne : le professionnel est maître de son agenda. Il peut placer un rendez-vous
en dehors de ses horaires ou d'une absence, mais seulement après confirmation (`force`). En revanche, deux
rendez-vous ne se chevauchent jamais pour une même personne : la base l'interdit.

Un salarié ne voit que ses propres rendez-vous, sans prix ni données commerciales, et ne modifie rien ici sauf
les notes de ses rendez-vous.
"""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.exc import DBAPIError, IntegrityError

from ..db import execute, fetch_all, fetch_one, is_sqlstate, j, tx
from ..deps import Auth, current_auth, require_role
from ..errors import api_error
from ..langues import lang_of
from ..scheduling.holidays import is_holiday
from ..scheduling.slots import closing
from . import carnets, extras, hours, lots, notifications, promotions, renforts, staffing
from .booking_core import group_slots_by_day, log_booking_event, one_at_a_time, price_columns, service_by_id, service_slots, spec_of
from .clients import key_sql, marks
from .complement import external_rows

router = APIRouter(prefix="/api/agenda", tags=["agenda"])
member = require_role("member")
MAX_RANGE_DAYS = 45


def _out(row: dict) -> dict:
    return {k: (str(v) if isinstance(v, UUID) else v) for k, v in row.items()}


async def _tenant(conn, auth: Auth) -> dict[str, Any]:
    return await fetch_one(conn, "SELECT id, slug, name, timezone, holidays_country, settings, notification_email FROM tenant WHERE id = :t",
                           t=auth.tenant_id)




def _source_label(source: dict | None) -> str | None:
    s = source or {}
    if s.get("manual"):
        return "manual"
    if s.get("mc"):
        return "missed_call"
    if s.get("utm_source") == "google":
        return "google"
    if s.get("utm_source") == "instagram":
        return "instagram"
    return "online"


BOOKING_SQL = (
    "SELECT b.id, b.starts_at, b.ends_at, b.status, b.case_file_id, b.service_id, b.resource_id, b.location,"
    " r.name AS resource_name, r.color AS resource_color, r.user_id AS staff_user, {asked}, s.name AS service_name, s.meeting_type, {price},"
    " c.first_name, c.last_name, c.phone, cf.source,"
    " CASE WHEN c.id IS NULL THEN NULL ELSE {key} END AS client_key,"
    " (SELECT n.body FROM note n WHERE n.case_file_id = b.case_file_id ORDER BY n.created_at DESC LIMIT 1) AS note"
    " FROM booking b JOIN service s ON s.id = b.service_id JOIN resource r ON r.id = b.resource_id"
    " LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id"
    " WHERE b.status NOT IN ('held', 'expired')"
    " AND (CAST(:me AS uuid) IS NULL OR r.user_id = CAST(:me AS uuid))"
)


async def _price_sql(conn) -> str:
    """Colonnes de prix de la prestation « s » (valeurs vides si la migration 0013 manque)."""
    cols = await price_columns(conn)
    return ("s.price_cents, s.price_from" if cols == "price_cents, price_from" else cols) + ", " + await promotions.booking_columns(conn)


async def _booking_sql(conn) -> str:
    asked = "b.staff_requested" if await staffing.ready(conn) else "false AS staff_requested"
    return BOOKING_SQL.replace("{price}", await _price_sql(conn)).replace("{asked}", asked).replace("{key}", await key_sql(conn))


async def _client_stats(conn, keys: list[str]) -> dict[str, dict]:
    """Ce qui qualifie un client : passages, absences, première et dernière visite, favori."""
    if not keys:
        return {}
    key = await key_sql(conn)
    rows = await fetch_all(
        conn,
        f"SELECT {key} AS key,"
        " count(b.id) FILTER (WHERE b.status IN ('confirmed', 'completed') AND b.starts_at < now()) AS visits,"
        " count(b.id) FILTER (WHERE b.status = 'no_show') AS no_shows,"
        " count(b.id) FILTER (WHERE b.status = 'cancelled') AS cancelled,"
        " max(b.starts_at) FILTER (WHERE b.status IN ('confirmed', 'completed') AND b.starts_at < now()) AS last_visit"
        " FROM contact c JOIN case_file cf ON cf.contact_id = c.id JOIN booking b ON b.case_file_id = cf.id"
        f" WHERE c.deleted_at IS NULL AND {key} = ANY(:keys) GROUP BY {key}", keys=keys)
    out = {r["key"]: {"visits": r["visits"], "no_shows": r["no_shows"], "cancelled": r["cancelled"], "last_visit": r["last_visit"],
                      "favorite": False} for r in rows}
    for k, m in (await marks(conn, keys)).items():
        if k in out:
            out[k]["favorite"] = m["favorite"]
    return out


async def _deposits(conn, ids: list[UUID]) -> dict[UUID, dict]:
    try:
        async with conn.begin_nested():
            rows = await fetch_all(conn, "SELECT booking_id, amount_cents, status FROM booking_deposit"
                                         " WHERE booking_id = ANY(:ids) AND status IN ('paid', 'kept', 'refunded')", ids=ids)
    except DBAPIError:
        return {}
    return {r["booking_id"]: {"amount_cents": r["amount_cents"], "status": r["status"]} for r in rows}


async def _decorate(conn, auth: Auth, rows: list[dict]) -> list[dict]:
    stats = await _client_stats(conn, sorted({r["client_key"] for r in rows if r["client_key"]}))
    deposits = await _deposits(conn, [r["id"] for r in rows]) if rows and auth.role != "employee" else {}
    more = await extras.of_bookings(conn, [r["id"] for r in rows])
    seats = await carnets.covered(conn) if rows else set()
    team = await renforts.of_bookings(conn, [r["id"] for r in rows])
    out = []
    for r in map(promotions.fold, rows):
        key, source, mine = r.pop("client_key"), r.pop("source"), r.pop("staff_user") == auth.user_id
        item = {**_out(r), "client": {"key": key, **stats[key]} if key in stats else None, "origin": _source_label(source),
                "deposit": deposits.get(r["id"]), "extras": more.get(str(r["id"]), []), "covered": str(r["id"]) in seats, "people": team.get(str(r["id"]), []), "can_act": auth.role != "employee" or mine}
        if auth.role == "employee":
            item.update(price_cents=None, price_from=False, origin=None, promo=None, extras=[{**x, "price_cents": None} for x in item["extras"]])
            if item["client"]:
                item["client"]["key"] = None   # la fiche client complète reste réservée au responsable
        out.append(item)
    return out


# ----------------------------------------------------------------------------- lecture

@router.get("")
async def agenda(start: date = Query(alias="from"), end: date = Query(alias="to"), auth: Auth = Depends(current_auth)) -> dict:
    """Tout ce qu'il faut pour dessiner une période, en un seul appel."""
    if end < start or (end - start).days > MAX_RANGE_DAYS:
        raise api_error(422, "range_too_large", f"Période limitée à {MAX_RANGE_DAYS} jours.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        tenant = await _tenant(conn, auth)
        tz = ZoneInfo(tenant["timezone"])
        a = datetime.combine(start, datetime.min.time(), tz)
        b = datetime.combine(end + timedelta(days=1), datetime.min.time(), tz)
        me = await staffing.agenda_owner(conn, auth)
        rows = await fetch_all(conn, await _booking_sql(conn) + " AND b.starts_at < :b AND b.ends_at > :a ORDER BY b.starts_at", me=me, a=a, b=b)
        bookings = await _decorate(conn, auth, rows)
        if auth.role != "employee":
            bookings += [{**r, "external": True} for r in await external_rows(conn, a, b)]
            bookings.sort(key=lambda r: r["starts_at"])
        resources = await fetch_all(
            conn, "SELECT id, name, color, is_active FROM resource WHERE (CAST(:me AS uuid) IS NULL OR user_id = CAST(:me AS uuid))"
                  " ORDER BY created_at", me=me)
        ids = [r["id"] for r in resources]
        rules = await fetch_all(conn, "SELECT resource_id, weekday, start_time, end_time FROM availability_rule"
                                      " WHERE resource_id = ANY(:ids) ORDER BY weekday, start_time", ids=ids)
        off = await fetch_all(conn, "SELECT id, resource_id, lower(time_range) AS starts_at, upper(time_range) AS ends_at, reason" + (", booking_id" if await lots.ready55(conn) else "") + " FROM time_off"
                                    " WHERE time_range && tstzrange(:a, :b) AND (resource_id IS NULL OR resource_id = ANY(:ids))"
                                    " ORDER BY lower(time_range)", a=a, b=b, ids=ids)
        extra = await hours.special(conn, ids, start, end)
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    return {
        "bookings": bookings,
        "resources": [{**_out(r), "rules": [{"weekday": x["weekday"], "start": f"{x['start_time']:%H:%M}", "end": f"{x['end_time']:%H:%M}"}
                                            for x in rules if x["resource_id"] == r["id"]],
                       "special": [{"day": d.isoformat(), "start": f"{a:%H:%M}", "end": f"{b:%H:%M}"} for d, w in extra.get(r["id"], {}).items() for a, b in w]} for r in resources],
        "time_off": [_out(o) for o in off],
        "holidays": [d.isoformat() for d in days if is_holiday(tenant["holidays_country"], d)],
    }


@router.get("/search")
async def search(q: str = Query(min_length=2, max_length=80), auth: Auth = Depends(member)) -> list[dict]:
    """Retrouver un rendez-vous par le nom ou le téléphone du client : d'abord ceux à venir."""
    digits = "".join(ch for ch in q if ch.isdigit())
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = await fetch_all(
            conn, await _booking_sql(conn) +
            " AND (concat_ws(' ', c.first_name, c.last_name) ILIKE :like OR concat_ws(' ', c.last_name, c.first_name) ILIKE :like"
            "  OR (:d <> '' AND regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') LIKE :dl))"
            " ORDER BY (b.starts_at >= now()) DESC, abs(extract(epoch FROM b.starts_at - now())) LIMIT 20",
            me=None, like=f"%{q.strip()}%", d=digits if len(digits) >= 4 else "", dl=f"%{digits.lstrip('0')}%")
        return await _decorate(conn, auth, rows)


async def _load(conn, auth: Auth, booking_id: UUID) -> dict:
    row = await fetch_one(conn, await _booking_sql(conn) + " AND b.id = :id", me=await staffing.agenda_owner(conn, auth), id=booking_id)
    if not row:
        raise api_error(404, "not_found", "Rendez-vous introuvable.")
    return row


@router.get("/bookings/{booking_id}")
async def detail(booking_id: UUID, auth: Auth = Depends(current_auth)) -> dict:
    """Fiche d'un rendez-vous : client, historique, réponses au questionnaire, notes."""
    employee = auth.role == "employee"
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        tenant = await _tenant(conn, auth)
        row = await _load(conn, auth, booking_id)
        key, case_id = row["client_key"], row["case_file_id"]
        item = (await _decorate(conn, auth, [row]))[0]
        case = await fetch_one(conn, "SELECT answers FROM case_file WHERE id = :c", c=case_id) if case_id else None
        notes = await fetch_all(conn, "SELECT n.id, n.body, n.created_at, u.full_name AS author FROM note n LEFT JOIN app_user u ON u.id = n.author_id"
                                      " WHERE n.case_file_id = :c ORDER BY n.created_at DESC LIMIT 20", c=case_id) if case_id else []
        files = await fetch_one(conn, "SELECT count(*) AS n FROM file_object WHERE case_file_id = :c", c=case_id) if case_id else None
        history: list[dict] = []
        email, client_note, spent = None, "", 0
        if key and not employee:
            history = await fetch_all(
                conn, f"SELECT b.id, b.starts_at, b.status, s.name AS service_name, {await _price_sql(conn)}"
                      " FROM booking b JOIN case_file cf ON cf.id = b.case_file_id JOIN contact c ON c.id = cf.contact_id JOIN service s ON s.id = b.service_id"
                      f" WHERE c.deleted_at IS NULL AND {await key_sql(conn)} = :k AND b.status NOT IN ('held', 'expired') ORDER BY b.starts_at DESC LIMIT 100", k=key)
            history = [promotions.fold(h) for h in history]
            now = datetime.now(timezone.utc)
            spent = sum(h["price_cents"] or 0 for h in history if h["status"] in ("confirmed", "completed") and h["starts_at"] < now)
            contact = await fetch_one(conn, "SELECT c.email::text AS email FROM contact c JOIN case_file cf ON cf.contact_id = c.id WHERE cf.id = :c", c=case_id)
            email = contact["email"] if contact else None
            client_note = (await marks(conn, [key])).get(key, {}).get("note") or ""
        upcoming_reminder = await fetch_one(
            conn, "SELECT min(scheduled_for) AS at FROM notification WHERE booking_id = :b AND status = 'scheduled'"
                  " AND template_key IN ('client_reminder', 'client_reminder_sms')", b=booking_id)
        from .outbox import of_booking
        messages = await of_booking(conn, booking_id) if not employee else []
        person = await fetch_one(conn, "SELECT c.client_id FROM contact c JOIN case_file cf ON cf.contact_id = c.id WHERE cf.id = :c AND c.client_id IS NOT NULL", c=case_id) if case_id else None
        offered = (await extras.by_service(conn, [row["service_id"]])).get(str(row["service_id"]), []) if not employee else []
        packs = (await carnets.packs_of(conn, [person["client_id"]])).get(str(person["client_id"]), []) if person else []
        dues = (await carnets.dues_of(conn, [person["client_id"]])).get(str(person["client_id"]), []) if person and not employee else []
    return {**item, "email": email, "client_note": client_note, "spent_cents": spent if not employee else None,
            "answers": (case or {}).get("answers") or [], "files": files["n"] if files else 0,
            "notes": [_out(n) for n in notes], "pack": carnets.seat(packs, booking_id), "missed": carnets.missed(packs, row) if not employee else None, "dues": dues, "offered": offered,
            "client_id": str(person["client_id"]) if person and not employee else None,
            "history": [_out(h) for h in history if str(h["id"]) != str(booking_id)][:8],
            "reminder_at": upcoming_reminder["at"] if upcoming_reminder else None, "messages": messages,
            "manage_url": None if employee else notifications.manage_url(tenant["slug"], booking_id, lang_of(tenant))}


@router.get("/slots")
async def slots(service_id: UUID, start: date = Query(alias="from"), days: int = Query(default=7, ge=1, le=31),
                resource_id: UUID | None = None, online: bool = False, ignore: UUID | None = None, auth: Auth = Depends(member)) -> dict:
    """Créneaux libres. Par défaut avec les règles du pro (sans délai de prévenance) ; `online` : ce que voit un client."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        tenant = await _tenant(conn, auth)
        service = await service_by_id(conn, service_id)
        if not service:
            raise api_error(404, "not_found", "Prestation introuvable.")
        if not online:
            service = {**service, "min_notice_min": 0, "max_horizon_days": 365}
        found = await service_slots(conn, tenant, service, start, start + timedelta(days=days - 1), ignore_booking_id=ignore)
    if resource_id:
        found = [s for s in found if str(resource_id) in s.resource_ids]
    return {"days": group_slots_by_day(found, tenant["timezone"])}


# ----------------------------------------------------------------------------- placement

class Refused(Exception):
    def __init__(self, code: str, message: str, forceable: bool):
        super().__init__(message)
        self.code, self.message, self.forceable = code, message, forceable

    def http(self):
        return api_error(409, self.code, self.message, forceable=self.forceable)


async def _outside(conn, tenant: dict, resource_id: UUID, start: datetime, end: datetime) -> Refused | None:
    """Raison pour laquelle ce placement sort de l'ordinaire (le pro peut passer outre), sinon None."""
    off = await fetch_one(conn, "SELECT reason FROM time_off WHERE (resource_id IS NULL OR resource_id = :r)"
                                " AND time_range && tstzrange(:a, :b) LIMIT 1", r=resource_id, a=start, b=end)
    if off:
        return Refused("time_off", f"Cette période est bloquée{' (' + off['reason'] + ')' if off['reason'] else ''}.", True)
    tz = ZoneInfo(tenant["timezone"])
    s, e = start.astimezone(tz), end.astimezone(tz)
    special = (await hours.special(conn, [resource_id], s.date(), s.date())).get(resource_id, {}).get(s.date())
    if special and s.date() == e.date() and any(x <= s.time() and e.time() <= y for x, y in special):
        return None
    if special:
        return Refused("outside_hours", "Ce créneau est en dehors des horaires exceptionnels de ce jour.", True)
    if is_holiday(tenant["holidays_country"], s.date()):
        return Refused("holiday", "Ce jour est férié.", True)
    rules = await fetch_all(conn, "SELECT start_time, end_time FROM availability_rule WHERE resource_id = :r AND weekday = :w",
                            r=resource_id, w=s.isoweekday())
    night = await fetch_all(conn, "SELECT start_time, end_time FROM availability_rule WHERE resource_id = :r AND weekday = :w AND start_time = '00:00'", r=resource_id, w=(s.date() + timedelta(days=1)).isoweekday()) if s.date() != e.date() or e.time() > time(23, 58) else []
    if not any(x["start_time"] <= s.time() and end <= closing(s.date(), x["end_time"], tz, [(y["start_time"], y["end_time"]) for y in night]) for x in rules):
        return Refused("outside_hours", "Ce créneau est en dehors des horaires d'ouverture.", True)
    return None


async def _place(conn, tenant: dict, service: dict, resource_id: UUID, start: datetime, end: datetime, force: bool,
                 write, ignore: UUID | None = None) -> dict:
    """Vérifie puis écrit. `write(bloc_début, bloc_fin)` fait l'insertion ou la mise à jour."""
    if not force and (why := await _outside(conn, tenant, resource_id, start, end)):
        raise why
    spec = spec_of(service)
    a, b = start - timedelta(minutes=spec.buffer_before_min), end + timedelta(minutes=spec.buffer_after_min)
    await one_at_a_time(conn, tenant["id"])
    # Un créneau bloqué par un visiteur qui n'est jamais allé au bout ne doit pas gêner.
    await execute(conn, "UPDATE booking SET status = 'expired' WHERE resource_id = :r AND status = 'held' AND hold_expires_at <= now()"
                        " AND time_range && tstzrange(:a, :b)", r=resource_id, a=a, b=b)
    near = await fetch_all(conn, "SELECT id, starts_at, ends_at FROM booking WHERE resource_id = :r AND status IN ('confirmed', 'held')"
                                 " AND time_range && tstzrange(:a, :b) AND (CAST(:i AS uuid) IS NULL OR id <> CAST(:i AS uuid)) FOR UPDATE",
                           r=resource_id, a=a, b=b, i=ignore)
    busy = Refused("slot_busy", "Il y a déjà un rendez-vous sur ce créneau.", False)
    if any(n["starts_at"] < end and start < n["ends_at"] for n in near):
        raise busy
    if near:
        if not force:
            raise Refused("buffer", "Le temps de battement avec le rendez-vous voisin n'est pas respecté.", True)
        # Le pro l'accepte : seuls les battements sont réduits, jamais les rendez-vous eux-mêmes.
        await execute(conn, "UPDATE booking SET time_range = tstzrange(starts_at, ends_at) WHERE id = ANY(:ids)", ids=[n["id"] for n in near])
        a, b = start, end
    try:
        async with conn.begin_nested():
            return await write(a, b)
    except IntegrityError as exc:   # réservation arrivée au même instant
        if not is_sqlstate(exc, "23P01"):
            raise
        raise busy from None


async def _active_resource(conn, resource_id: UUID) -> dict:
    r = await fetch_one(conn, "SELECT id, name FROM resource WHERE id = :r AND is_active", r=resource_id)
    if not r:
        raise api_error(404, "not_found", "Collaborateur introuvable.")
    return r


class BookingIn(BaseModel):
    service_id: UUID
    resource_id: UUID
    start: datetime
    duration_min: int | None = Field(default=None, ge=5, le=720)
    client_key: str | None = Field(default=None, max_length=200)   # client existant
    first_name: str = Field(default="", max_length=80)
    last_name: str = Field(default="", max_length=80)
    phone: str = Field(default="", max_length=30)
    email: str = Field(default="", max_length=200)
    address: str = Field(default="", max_length=300)
    note: str = Field(default="", max_length=2000)
    notify: bool = True
    promo: bool = True   # appliquer la promotion en cours
    force: bool = False
    repeat_weeks: int = Field(default=0, ge=0, le=12)   # 0 = pas de répétition
    repeat_count: int = Field(default=1, ge=1, le=26)
    price_cents: int | None = Field(default=None, ge=0, le=100_000_000)   # prix convenu pour ce rendez-vous ; le tarif ne change pas
    people: list[UUID] = Field(default=[], max_length=renforts.MOST)   # viennent aussi : leur agenda est pris au même moment
    extras: list[UUID] = Field(default=[], max_length=extras.MAX_EXTRAS)   # suppléments ; `duration_min`, s'il est donné, les comprend déjà

    @field_validator("start")
    @classmethod
    def _aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("fuseau horaire manquant")
        return v

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip()
        if v and ("@" not in v or " " in v or "." not in v.rpartition("@")[2]):
            raise ValueError("adresse e-mail invalide")
        return v


async def _contact(conn, auth: Auth, body: BookingIn) -> dict:
    cols = "c.id, c.first_name, c.last_name, c.email::text AS email, c.phone"
    if body.client_key:
        row = await fetch_one(conn, f"SELECT {cols} FROM contact c WHERE c.deleted_at IS NULL AND {await key_sql(conn)} = :k ORDER BY c.created_at DESC LIMIT 1",
                              k=body.client_key)
        if not row:
            raise api_error(404, "not_found", "Client introuvable.")
        return row
    if not body.first_name.strip():
        raise api_error(422, "name_required", "Indiquez au moins le prénom ou le nom du client.")
    address = {"line": body.address.strip()} if body.address.strip() else None
    return await fetch_one(
        conn, "INSERT INTO contact (tenant_id, first_name, last_name, email, phone, address) VALUES (:t, :f, :l, :e, :p, CAST(:a AS jsonb))"
              " RETURNING id, first_name, last_name, email::text AS email, phone",
        t=auth.tenant_id, f=body.first_name.strip(), l=body.last_name.strip() or None, e=body.email or None,
        p=body.phone.strip() or None, a=j(address) if address else None)


@router.post("/bookings", status_code=201)
async def create(body: BookingIn, auth: Auth = Depends(member)) -> dict:
    """Rendez-vous pris au téléphone ou au comptoir, éventuellement répété toutes les N semaines."""
    now = datetime.now(timezone.utc)
    if body.start < now - timedelta(days=31) or body.start > now + timedelta(days=730):
        raise api_error(422, "invalid_date", "Cette date est trop éloignée.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        tenant = await _tenant(conn, auth)
        service = await service_by_id(conn, body.service_id)
        if not service:
            raise api_error(404, "not_found", "Prestation introuvable.")
        service = await extras.pick(conn, service, body.extras)
        resource = await _active_resource(conn, body.resource_id)
        contact = await _contact(conn, auth, body)
        location = {"line": body.address.strip()} if body.address.strip() else None
        if body.client_key and re.fullmatch(r"[0-9a-f-]{36}", body.client_key):   # chez un client connu : son adresse suit, et une nouvelle adresse reste sur sa fiche
            from .clients import address_of
            known = await address_of(conn, body.client_key)
            if location and not known:
                await execute(conn, "UPDATE contact SET address = CAST(:a AS jsonb) WHERE id = :c", a=j(location), c=contact["id"])
            elif not location and service.get("meeting_type") == "on_site":
                location = known
        tz = ZoneInfo(tenant["timezone"])
        first_local = body.start.astimezone(tz)
        length = timedelta(minutes=body.duration_min or service["duration_min"])
        created, skipped = [], []
        for i in range(body.repeat_count if body.repeat_weeks else 1):
            # Même heure affichée chaque fois, y compris après un changement d'heure.
            local = datetime.combine(first_local.date() + timedelta(weeks=i * body.repeat_weeks), first_local.time(), tz)
            start = local.astimezone(timezone.utc)
            end = start + length

            async def write(a: datetime, b: datetime, start=start, end=end) -> dict:
                return await fetch_one(
                    conn, "INSERT INTO booking (tenant_id, service_id, resource_id, starts_at, ends_at, time_range, status, location)"
                          " VALUES (:t, :s, :r, :st, :en, tstzrange(:a, :b), 'confirmed', CAST(:l AS jsonb)) RETURNING id, starts_at, ends_at",
                    t=auth.tenant_id, s=service["id"], r=resource["id"], st=start, en=end, a=a, b=b, l=j(location) if location else None)
            try:
                row = await _place(conn, tenant, service, resource["id"], start, end, body.force, write)
            except Refused as why:
                if i == 0:
                    raise why.http() from None
                skipped.append({"start": start, "reason": why.message})
                continue
            if body.promo:
                await promotions.freeze(conn, row["id"], service)
            await extras.attach(conn, auth.tenant_id, row["id"], service, promo=body.promo)
            if body.price_cents is not None and await promotions.ready(conn):
                await execute(conn, "UPDATE booking SET promo_price_cents = :p, promo_name = NULL, promo_label = NULL, promo_base_cents = NULL WHERE id = :b", p=body.price_cents, b=row["id"])
            case = await fetch_one(
                conn, "INSERT INTO case_file (tenant_id, contact_id, service_id, status, summary, answers, source)"
                      " VALUES (:t, :c, :s, 'confirmed', 'Rendez-vous ajouté depuis l''agenda', '[]', CAST(:src AS jsonb)) RETURNING id",
                t=auth.tenant_id, c=contact["id"], s=service["id"], src=j({"manual": True}))
            await execute(conn, "UPDATE booking SET case_file_id = :c WHERE id = :b", c=case["id"], b=row["id"])
            if body.note.strip():
                await execute(conn, "INSERT INTO note (tenant_id, case_file_id, author_id, body) VALUES (:t, :c, :u, :b)",
                              t=auth.tenant_id, c=case["id"], u=auth.user_id, b=body.note.strip())
            if body.people:
                await lots.need55(conn)
                await renforts.attach(conn, auth, row["id"], body.people, body.force)
            await log_booking_event(conn, auth.tenant_id, row["id"], f"user:{auth.user_id}", "created_by_business")
            if body.notify and start > now:
                if i == 0:   # une seule confirmation, puis un rappel avant chaque rendez-vous
                    await notifications._enqueue(conn, auth.tenant_id, row["id"], contact["id"], "client_confirmation", contact["email"], now)
                await notifications.schedule_reminders(conn, tenant, row, contact)
            created.append(_out(row))
        await execute(
            conn, "INSERT INTO usage_counter (tenant_id, key, period, value) VALUES (:t, 'bookings', date_trunc('month', now())::date, :n)"
                  " ON CONFLICT (tenant_id, key, period) DO UPDATE SET value = usage_counter.value + :n", t=auth.tenant_id, n=len(created))
    return {"created": created, "skipped": skipped, "emailed": bool(body.notify and contact["email"] and body.start > now)}


class MoveIn(BaseModel):
    was: datetime | None = None   # l'heure affichée quand la personne a ouvert la fiche
    start: datetime | None = None
    resource_id: UUID | None = None
    duration_min: int | None = Field(default=None, ge=5, le=720)
    notify: bool = True
    force: bool = False


@router.patch("/bookings/{booking_id}")
async def move(booking_id: UUID, body: MoveIn, auth: Auth = Depends(member)) -> dict:
    """Changer l'heure, la durée ou la personne, en une seule fois."""
    if body.start is not None and body.start.tzinfo is None:
        raise api_error(422, "invalid_date", "Fuseau horaire manquant.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return await _move(conn, auth, await _tenant(conn, auth), booking_id, body)


async def _move(conn, auth: Auth, tenant: dict, booking_id: UUID, body: MoveIn) -> dict:
    b = await fetch_one(conn, "SELECT id, service_id, resource_id, case_file_id, starts_at, ends_at, status FROM booking WHERE id = :b"
                              " AND status NOT IN ('held', 'expired') FOR UPDATE", b=booking_id)
    if not b:
        raise api_error(404, "not_found", "Rendez-vous introuvable.")
    if b["status"] != "confirmed":
        raise api_error(409, "not_confirmed", "Seul un rendez-vous confirmé peut être déplacé.")
    if body.was is not None and body.was.tzinfo and body.was != b["starts_at"] and body.start != b["starts_at"]:
        at = b["starts_at"].astimezone(ZoneInfo(tenant["timezone"]))
        raise api_error(409, "moved_meanwhile", f"Ce rendez-vous vient d'être déplacé sur un autre écran : il est maintenant le {at:%d/%m} à {at:%H:%M}. Rouvrez sa fiche avant de le changer.")
    resource_id = body.resource_id or b["resource_id"]
    if resource_id != b["resource_id"]:
        await _active_resource(conn, resource_id)
    service = await service_by_id(conn, b["service_id"])
    start = body.start.astimezone(timezone.utc) if body.start else b["starts_at"]
    end = start + (timedelta(minutes=body.duration_min) if body.duration_min else b["ends_at"] - b["starts_at"])
    if (start, end, resource_id) == (b["starts_at"], b["ends_at"], b["resource_id"]):
        return {"ok": True, "emailed": False}

    team = [UUID(p["id"]) for p in (await renforts.of_bookings(conn, [booking_id])).get(str(booking_id), [])]
    if resource_id in team:   # la personne qui venait en renfort tient maintenant le rendez-vous
        await execute(conn, "DELETE FROM time_off WHERE booking_id = :b AND resource_id = :r", b=booking_id, r=resource_id)
        team.remove(resource_id)
    if team and not body.force and (why := await renforts.conflict(conn, team, start, end, booking_id)):
        raise api_error(409, "helper_busy", why, forceable=True)

    async def write(x: datetime, y: datetime) -> dict:
        return await fetch_one(conn, "UPDATE booking SET starts_at = :st, ends_at = :en, time_range = tstzrange(:a, :b), resource_id = :r"
                                     " WHERE id = :id RETURNING id, starts_at, ends_at", st=start, en=end, a=x, b=y, r=resource_id, id=booking_id)
    try:
        row = await _place(conn, tenant, service, resource_id, start, end, body.force, write, ignore=booking_id)
    except Refused as why:
        raise why.http() from None
    moved = start != b["starts_at"]
    await log_booking_event(conn, auth.tenant_id, booking_id, f"user:{auth.user_id}", "rescheduled" if moved else "reassigned" if resource_id != b["resource_id"] else "resized",
                            {"from": b["starts_at"], "to": start} if moved else None)
    contact = await fetch_one(conn, "SELECT c.id, c.first_name, c.last_name, c.email::text AS email, c.phone FROM contact c"
                                    " JOIN case_file cf ON cf.contact_id = c.id WHERE cf.id = :c", c=b["case_file_id"]) if b["case_file_id"] else None
    emailed = False
    if moved and contact:
        if body.notify and start > datetime.now(timezone.utc):
            # L'entreprise est à l'origine du déplacement : inutile de lui écrire.
            await notifications.on_booking_rescheduled(conn, {**tenant, "notification_email": None}, {**b, **row}, contact)
            emailed = bool(contact["email"])
        else:
            had = await fetch_one(conn, "SELECT 1 FROM notification WHERE booking_id = :b AND status = 'scheduled'"
                                        " AND template_key = ANY(:k) LIMIT 1", b=booking_id,
                                  k=["client_reminder", "client_reminder_sms", "client_review_request"])
            if had:   # les rappels déjà prévus suivent la nouvelle heure
                await notifications.cancel_pending(conn, booking_id, reminders_only=True)
                await notifications.schedule_reminders(conn, tenant, {**b, **row}, contact)
    return {"ok": True, "emailed": emailed}


class SwapIn(BaseModel):
    a: UUID
    b: UUID
    notify: bool = True


@router.post("/swap")
async def swap(body: SwapIn, auth: Auth = Depends(member)) -> dict:
    """Échanger deux rendez-vous à venir : chacun prend la place de l'autre et garde sa durée. Les deux, ou rien."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        tenant, now = await _tenant(conn, auth), datetime.now(timezone.utc)
        two = {r["id"]: r for r in await fetch_all(conn, "SELECT id, starts_at, resource_id FROM booking WHERE id = ANY(:i) AND status = 'confirmed' AND starts_at > :n ORDER BY id FOR UPDATE", i=[body.a, body.b], n=now)}
        if len(two) != 2:
            raise api_error(409, "not_confirmed", "Ces deux rendez-vous ne peuvent plus être échangés.")
        a, b = two[body.a], two[body.b]
        await one_at_a_time(conn, auth.tenant_id)
        await execute(conn, "UPDATE booking SET time_range = 'empty' WHERE id = ANY(:i)", i=[body.a, body.b])   # les deux places se libèrent, le temps de l'échange
        told = [await _move(conn, auth, tenant, x["id"], MoveIn(start=y["starts_at"], resource_id=y["resource_id"], notify=body.notify)) for x, y in ((a, b), (b, a))]
    return {"ok": True, "emailed": any(r["emailed"] for r in told)}


@router.post("/bookings/{booking_id}/reopen")
async def reopen(booking_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Annule un « terminé » ou un « absent » touché par erreur."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        try:
            async with conn.begin_nested():
                row = await fetch_one(conn, "UPDATE booking SET status = 'confirmed' WHERE id = :b AND status IN ('completed', 'no_show')"
                                            " RETURNING id, case_file_id", b=booking_id)
        except IntegrityError as exc:
            if not is_sqlstate(exc, "23P01"):
                raise
            raise api_error(409, "slot_busy", "Un autre rendez-vous a pris ce créneau.") from None
        if not row:
            raise api_error(409, "invalid_status", "Ce rendez-vous ne peut pas être rouvert.")
        if row["case_file_id"]:
            await execute(conn, "UPDATE case_file SET status = 'confirmed' WHERE id = :c", c=row["case_file_id"])
        try:
            async with conn.begin_nested():
                await execute(conn, "UPDATE booking_deposit SET status = 'paid' WHERE booking_id = :b AND status = 'kept'", b=booking_id)
        except DBAPIError:
            pass
        await log_booking_event(conn, auth.tenant_id, booking_id, f"user:{auth.user_id}", "reopened")
    return {"ok": True}


class NoteIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


@router.post("/bookings/{booking_id}/notes", status_code=201)
async def add_note(booking_id: UUID, body: NoteIn, auth: Auth = Depends(current_auth)) -> dict:
    """Note d'équipe sur le rendez-vous (jamais visible par le client)."""
    if not body.body.strip():
        raise api_error(422, "empty_note", "La note est vide.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        b = await _load(conn, auth, booking_id)
        if auth.role == "employee" and b["staff_user"] != auth.user_id:
            raise api_error(403, "employee_forbidden", "Vous pouvez annoter seulement vos propres rendez-vous.")
        if not b["case_file_id"]:
            raise api_error(409, "no_case", "Impossible d'ajouter une note à ce rendez-vous.")
        row = await fetch_one(conn, "INSERT INTO note (tenant_id, case_file_id, author_id, body) VALUES (:t, :c, :u, :b)"
                                    " RETURNING id, body, created_at", t=auth.tenant_id, c=b["case_file_id"], u=auth.user_id, b=body.body.strip())
    return {**_out(row), "author": auth.full_name}
