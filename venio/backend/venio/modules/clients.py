"""Fiches clients : une fiche par personne, corrigeable, avec tout ce qui s'est passé avec elle.

Depuis la migration 0038, chaque demande (`contact`) est reliée à une fiche (`client`) par la base elle-même. Le
rapprochement automatique se limite aux cas certains ; les autres sont proposés au professionnel, qui peut aussi
annuler une fusion. Tant que la migration n'est pas passée, l'ancien regroupement par e-mail ou téléphone est utilisé.
"""
from __future__ import annotations

import asyncio
import json
import re
import time
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.exc import DBAPIError

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..ratelimit import limit
from ..telephony.phone import normalize

router = APIRouter(prefix="/api/clients", tags=["clients"])
member, admin = require_role("member"), require_role("admin")

LEGACY_KEY = ("CASE WHEN c.email IS NOT NULL THEN 'e:' || lower(c.email::text)"
              " WHEN c.phone IS NOT NULL THEN 'p:' || regexp_replace(c.phone, '[^0-9+]', '', 'g') ELSE 'c:' || c.id::text END")
CLIENT_KEY = "coalesce(c.client_id::text, 'c:' || c.id::text)"
INACTIVE_DAYS, NEW_DAYS, LOYAL_VISITS = 90, 30, 3
_state: dict[str, float | bool] = {"ok": False, "checked": float("-inf")}


async def ready(conn) -> bool:
    """La migration 0038 est-elle passée ? Revérifié chaque minute tant que ce n'est pas le cas."""
    if not _state["ok"] and time.monotonic() - float(_state["checked"]) > 60:
        row = await fetch_one(conn, "SELECT to_regclass('client_merge') IS NOT NULL AS ok")
        _state.update(ok=bool(row["ok"]), checked=time.monotonic())
    return bool(_state["ok"])


async def key_sql(conn) -> str:
    """Expression SQL de l'identifiant de fiche pour un contact « c »."""
    return CLIENT_KEY if await ready(conn) else LEGACY_KEY


async def marks(conn, keys: list[str] | None = None) -> dict[str, dict]:
    """Note privée et favori, par identifiant de fiche."""
    if await ready(conn):
        sql, where = "SELECT id::text AS key, note, favorite FROM client", " WHERE id::text = ANY(:keys)"
    else:
        sql, where = "SELECT client_key AS key, note, favorite FROM client_note", " WHERE client_key = ANY(:keys)"
    try:
        async with conn.begin_nested():
            rows = await fetch_all(conn, sql + (where if keys is not None else ""), **({"keys": keys} if keys is not None else {}))
    except DBAPIError:   # table absente (migration 0022)
        return {}
    return {r["key"]: r for r in rows}


def fullname(c: dict) -> str:
    return " ".join(x for x in (c["first_name"], c["last_name"]) if x)


def _iso(v: Any) -> Any:
    return v.isoformat() if isinstance(v, datetime) else str(v) if isinstance(v, UUID) else v


def _row(r: dict) -> dict:
    return {k: _iso(v) for k, v in r.items()}


async def _need_ready(conn) -> None:
    if not await ready(conn):
        raise api_error(503, "migration_missing", "Cette fonction sera disponible dans quelques minutes (mise à jour en cours).")


# ----------------------------------------------------------------------------- liste

# Une ligne par fiche, avec ce qui la qualifie. Les rendez-vous importés de Planity comptent comme les autres.
STATS = """WITH visit AS (
    SELECT cf.contact_id, b.starts_at, CASE WHEN b.status = 'cancelled' AND b.cancelled_by = 'business' THEN 'closed' ELSE b.status END AS status FROM booking b JOIN case_file cf ON cf.id = b.case_file_id WHERE b.status NOT IN ('held', 'expired')
    UNION ALL SELECT contact_id, starts_at, status FROM external_booking WHERE contact_id IS NOT NULL
), stat AS (
    SELECT c.client_id AS id,
      count(v.starts_at) FILTER (WHERE v.status IN ('confirmed', 'completed') AND v.starts_at < now())::int AS visits,
      count(v.starts_at) FILTER (WHERE v.status = 'no_show')::int AS no_shows,
      count(v.starts_at) FILTER (WHERE v.status = 'cancelled')::int AS cancelled,
      max(v.starts_at) FILTER (WHERE v.status IN ('confirmed', 'completed') AND v.starts_at < now()) AS last_visit,
      min(v.starts_at) FILTER (WHERE v.status IN ('confirmed', 'completed') AND v.starts_at < now()) AS first_visit,
      min(v.starts_at) FILTER (WHERE v.status = 'confirmed' AND v.starts_at >= now()) AS next_visit,
      max(c.created_at) AS last_seen
    FROM contact c LEFT JOIN visit v ON v.contact_id = c.id WHERE c.deleted_at IS NULL AND c.client_id IS NOT NULL GROUP BY c.client_id
), waiting AS (
    SELECT from_number AS phone, NULL::text AS email FROM missed_call_recovery
      WHERE handled_at IS NULL AND booked_at IS NULL AND from_number IS NOT NULL AND created_at > now() - interval '30 days'
    UNION SELECT phone_key(phone), lower(email::text) FROM contact_request WHERE status = 'new'
), wait_phone AS (SELECT DISTINCT phone FROM waiting WHERE phone IS NOT NULL
), wait_mail AS (SELECT DISTINCT email FROM waiting WHERE email IS NOT NULL
), fiche AS (
    SELECT k.id, k.first_name, k.last_name, k.email::text AS email, k.phone, k.favorite, k.tags, k.created_at, k.note AS note_text, k.note <> '' AS has_note, s.visits, s.no_shows,
      s.cancelled, s.last_visit, s.first_visit, s.next_visit, s.last_seen,
      (phone_key(k.phone) IN (SELECT phone FROM wait_phone) OR lower(k.email::text) IN (SELECT email FROM wait_mail)) IS TRUE AS to_call
    FROM client k JOIN stat s ON s.id = k.id
)"""
SEGMENTS = {
    "nouveaux": f"created_at > now() - interval '{NEW_DAYS} days'",
    "fideles": f"visits >= {LOYAL_VISITS}",
    "inactifs": f"visits > 0 AND next_visit IS NULL AND last_visit < now() - interval '{INACTIVE_DAYS} days'",
    "annules": "cancelled > 0",
    "absents": "no_shows > 0",
    "a_rappeler": "to_call",
}
LATER = {   # après la migration 0055
    "a_regler": "id IN (SELECT client_id FROM client_due)",
    "carnets": "id IN (SELECT client_id FROM client_pack)",
}
Segment = Literal["tous", "nouveaux", "fideles", "inactifs", "annules", "absents", "a_rappeler", "a_regler", "carnets"]


async def _segments(conn) -> dict[str, str]:
    from .lots import ready55
    return {**SEGMENTS, **LATER} if await ready55(conn) else SEGMENTS


def _like(value: str) -> str:
    return "%" + re.sub(r"([\\%_])", r"\\\1", value) + "%"


def _search(q: str | None, notes: bool = False) -> tuple[str, dict[str, Any]]:
    """Nom sans accent ni ordre imposé, e-mail, étiquette, ou numéro tapé avec ou sans indicatif. `notes` : aussi dans la note privée."""
    q = (q or "").strip()
    if not q:
        return "", {}
    digits = re.sub(r"\D", "", q)
    digits = digits[2:] if digits.startswith("33") else digits.lstrip("0")
    sql = (" AND (name_key(concat(first_name, last_name)) LIKE '%' || name_key(:q) || '%' OR name_key(concat(last_name, first_name)) LIKE '%' || name_key(:q) || '%'"
           " OR email ILIKE :like" + (" OR note_text ILIKE :like OR id IN (SELECT client_id FROM contact WHERE address->>'line' ILIKE :like AND deleted_at IS NULL)" if notes else "") + " OR EXISTS (SELECT 1 FROM unnest(tags) t WHERE t ILIKE :like)")
    params: dict[str, Any] = {"q": re.sub(r"[%_\\]", "", q), "like": _like(q)}
    if len(digits) >= 3 and not re.search(r"[A-Za-z@]", q):
        sql += " OR phone_key(phone) LIKE :digits"
        params["digits"] = f"%{digits}%"
    return sql + ")", params


@router.get("")
async def list_clients(q: str | None = Query(default=None, max_length=80), segment: Segment = "tous",
                       limit: int = Query(default=300, ge=1, le=300), offset: int = Query(default=0, ge=0, le=100_000), totaux: bool = False,
                       auth: Auth = Depends(member), prestation: UUID | None = None, campagne: UUID | None = None,
                       sans_visite: int | None = Query(default=None, ge=7, le=1100), notes: bool = False, tri: Literal["recent", "nom"] = "recent") -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        if not await ready(conn):
            return await _legacy_list(conn, q)
        where, params = _search(q, notes)
        kinds = await _segments(conn)
        if segment != "tous":
            where += f" AND ({kinds.get(segment, 'false')})"
        if prestation:   # venu, ou attendu, pour cette prestation
            where += (" AND EXISTS (SELECT 1 FROM contact c JOIN case_file cf ON cf.contact_id = c.id JOIN booking b ON b.case_file_id = cf.id"
                      " WHERE c.client_id = fiche.id AND b.service_id = :prestation AND b.status IN ('confirmed', 'completed'))")
            params["prestation"] = prestation
        if campagne:
            where += " AND EXISTS (SELECT 1 FROM campaign_recipient cr WHERE cr.client_id = fiche.id AND cr.campaign_id = :campagne)"
            params["campagne"] = campagne
        if isinstance(sans_visite, int):   # durée demandée à l'assistant ; appelé en Python, le défaut est un objet Query
            where += " AND visits > 0 AND next_visit IS NULL AND last_visit < now() - make_interval(days => :absence)"
            params["absence"] = sans_visite
        rows = await fetch_all(
            conn, f"{STATS} SELECT *, count(*) OVER ()::int AS total FROM fiche WHERE true{where}"
                  f" ORDER BY {'lower(coalesce(last_name, first_name)), lower(first_name)' if tri == 'nom' else 'favorite DESC, last_seen DESC'}, id LIMIT :n OFFSET :o", n=limit, o=offset, **params)
        counts = None
        if totaux:   # l'écran Clients les demande ; pas les recherches pendant la frappe
            counts = await fetch_one(conn, f"{STATS} SELECT count(*)::int AS tous, "
                                     + ", ".join(f"count(*) FILTER (WHERE {c})::int AS {n}" for n, c in kinds.items()) + " FROM fiche")
            counts["doublons"] = len(await _duplicates(conn))
        from . import carnets
        ids = [r["id"] for r in rows]
        packs, dues = await carnets.packs_of(conn, ids), await carnets.dues_of(conn, ids)
        follow = {k: {"pack_left": sum(carnets.show(p)["left"] for p in packs[k]) if k in packs else None, "owes_cents": sum(d["cents"] or 0 for d in dues.get(k, [])) or None} for k in {*packs, *dues}}
    total = rows[0]["total"] if rows else 0
    return {"clients": [{"key": str(r["id"]), **follow.get(str(r["id"]), {}), **{k: _iso(v) for k, v in r.items() if k not in ("total", "created_at", "note_text")}, **({"found": _excerpt(r["note_text"], q)} if notes and q else {})} for r in rows],
            "total": total, "counts": counts}


def _excerpt(note: str, q: str) -> str | None:
    """Le bout de la note où le mot cherché apparaît."""
    at = note.lower().find(q.strip().lower())
    return None if at < 0 else ("… " if at > 20 else "") + " ".join(note[max(0, at - 20):at + 60].split())


@router.get("/filters")
async def filters(auth: Auth = Depends(member)) -> dict:
    """Prestations et campagnes proposées pour filtrer la liste."""
    from . import lots
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        services = await fetch_all(conn, "SELECT id, name FROM service ORDER BY is_active DESC, created_at")
        sent = await fetch_all(conn, "SELECT id, name, created_at FROM campaign WHERE recipients > 0 ORDER BY created_at DESC LIMIT 30") if await lots.ready(conn) else []
    return {"services": [_row(s) for s in services], "campaigns": [_row(c) for c in sent]}


# ----------------------------------------------------------------------------- doublons possibles

REASONS = {"phone": "Même téléphone", "email": "Même adresse e-mail", "name": "Même nom et prénom"}


async def _duplicates(conn, client_id: UUID | None = None, limit: int = 100) -> list[dict]:
    """Paires de fiches qui se ressemblent sans que ce soit certain, hors paires déjà écartées par le pro."""
    return await fetch_all(conn, "SELECT a, b, rank FROM client_pairs(:c, :n)", c=client_id, n=limit)


async def _pairs(conn, client_id: UUID | None = None) -> list[dict]:
    pairs = await _duplicates(conn, client_id, 20 if client_id else 100)
    if not pairs:
        return []
    ids = list({x for p in pairs for x in (p["a"], p["b"])})
    cards = {r["id"]: r for r in await fetch_all(
        conn, f"{STATS} SELECT id, first_name, last_name, email, phone, visits, last_visit, next_visit FROM fiche WHERE id = ANY(:ids)", ids=ids)}
    out = []
    for p in pairs:
        two = [cards.get(p["a"]), cards.get(p["b"])]
        if all(two):
            two.sort(key=lambda c: (-c["visits"], c["email"] is None, c["phone"] is None))   # la plus complète est proposée à garder
            out.append({"reason": REASONS[("email", "phone", "name")[p["rank"] - 1]], "clients": [_row(c) for c in two]})
    return out


@router.get("/duplicates")
async def duplicates(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        return {"pairs": await _pairs(conn) if await ready(conn) else []}


class PairIn(BaseModel):
    keep: UUID
    drop: UUID


async def _audit(conn, auth: Auth, action: str, target: Any, data: dict | None = None) -> None:
    from .privacy import audit
    await audit(conn, auth, action, str(target), data)


@router.post("/merge")
async def merge(body: PairIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        row = await fetch_one(conn, "SELECT client_absorb(:k, :d, :u) AS id", k=body.keep, d=body.drop, u=auth.user_id)
        if not row["id"]:
            raise api_error(404, "not_found", "Une de ces fiches n'existe plus. Rechargez la page.")
        for kept in ("sans_messages", "refuses"):   # ce qui était décidé pour l'une vaut pour la fiche réunie
            await execute(conn, f"UPDATE tenant SET settings = jsonb_set(settings, '{{{kept}}}', ((settings->'{kept}') - CAST(:d AS text) - CAST(:k AS text)) || to_jsonb(CAST(:k AS text))) WHERE id = :t AND settings->'{kept}' ? :d",
                          d=str(body.drop), k=str(body.keep), t=auth.tenant_id)
        await _audit(conn, auth, "client.merge", body.keep)
    return {"key": str(body.keep), "merge_id": str(row["id"])}


@router.post("/merges/{merge_id}/undo")
async def undo_merge(merge_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        row = await fetch_one(conn, "SELECT client_undo_merge(:m) AS id", m=merge_id)
        if not row["id"]:
            raise api_error(404, "not_found", "Cette fusion ne peut plus être annulée.")
        await _audit(conn, auth, "client.unmerge", row["id"])
    return {"key": str(row["id"])}


@router.post("/distinct")
async def mark_distinct(body: PairIn, auth: Auth = Depends(member)) -> dict:
    a, b = sorted((body.keep, body.drop))
    async with tx(tenant_id=auth.tenant_id) as conn:
        await _need_ready(conn)
        found = await fetch_one(conn, "SELECT count(*) AS n FROM client WHERE id IN (:a, :b)", a=a, b=b)
        if a == b or found["n"] != 2:
            raise api_error(404, "not_found", "Une de ces fiches n'existe plus. Rechargez la page.")
        await execute(conn, "INSERT INTO client_distinct (tenant_id, a, b) VALUES (:t, :a, :b) ON CONFLICT DO NOTHING", t=auth.tenant_id, a=a, b=b)
    return {"ok": True}


# ----------------------------------------------------------------------------- fiche

TEMPLATES = {
    "client_confirmation": "Confirmation du rendez-vous", "client_reminder": "Rappel du rendez-vous", "client_reminder_sms": "Rappel du rendez-vous",
    "client_review_request": "Demande d'avis", "client_cancellation": "Annulation du rendez-vous", "client_rescheduled": "Rendez-vous déplacé",
    "missed_call_sms": "Réponse à un appel manqué", "loyalty_winback": "Relance fidélité", "loyalty_card": "Carte de fidélité", "reply": "Votre réponse", "campaign": "Campagne",
}
SEND_STATE = {"sent": "envoyé", "logged": "enregistré, non envoyé", "failed": "échec de l'envoi", "scheduled": "prévu", "sending": "en cours", "skipped": "non envoyé"}
PHONE_STATE = "préparé sur votre téléphone, envoi non confirmé"
KIND = {"sav": "SAV", "question": "Question", "autre": "Demande"}


async def _safe(conn, sql: str, **params: Any) -> list[dict]:
    """Une source indisponible ne doit jamais empêcher d'ouvrir la fiche."""
    try:
        async with conn.begin_nested():
            return await fetch_all(conn, sql, **params)
    except DBAPIError:
        return []


OLD = {"first_name": "ancien prénom", "last_name": "ancien nom", "phone": "ancien numéro", "email": "ancien e-mail"}


def _show_phone(v: str) -> str:
    return " ".join(re.findall("..", "0" + v[3:])) if re.fullmatch(r"\+33\d{9}", v) else v


async def _timeline(conn, ids: list[UUID], phones: list[str], emails: list[str], bookings: list[dict], keys: tuple = ()) -> list[dict]:
    events: list[dict] = []

    def add(kind: str, at: datetime | None, title: str, text: str = "", href: str | None = None, state: str = "neutral", message: str | None = None) -> None:
        if at:
            events.append({"kind": kind, "at": at, "title": title, "text": text, "href": href, "state": state, "message": message})

    labels = {"confirmed": "Rendez-vous", "completed": "Rendez-vous honoré", "cancelled": "Rendez-vous annulé", "no_show": "Absence au rendez-vous"}
    for b in bookings:
        add("booking", b["starts_at"], labels.get(b["status"], "Rendez-vous"), b["service"], f"/app/dossiers/{b['case_file_id']}" if b["case_file_id"] else None,
            "bad" if b["status"] in ("cancelled", "no_show") else "good" if b["status"] == "completed" else "neutral")
    for r in await _safe(conn, "SELECT r.id, c.started_at AS created_at, r.decision, r.booked_at, r.handled_at, n.status AS sms FROM missed_call_recovery r"
                               " JOIN call c ON c.id = r.call_id LEFT JOIN notification n ON n.id = r.notification_id WHERE r.from_number = ANY(:p)"
                               " ORDER BY c.started_at DESC LIMIT 50", p=phones):
        sms = {"failed": "SMS non parti, à rappeler", "sending": "SMS en cours d'envoi"}.get(r["sms"], "SMS envoyé")
        text = "a réservé ensuite" if r["booked_at"] else "traité" if r["handled_at"] else sms if r["decision"] == "sent" else "à rappeler"
        add("call", r["created_at"], "Appel manqué", text, f"/app/messages?id=a-{r['id']}", "good" if r["booked_at"] else "neutral" if r["handled_at"] or (r["decision"] == "sent" and r["sms"] != "failed") else "warn")
    for r in await _safe(conn, "SELECT id, channel, template_key, status, provider, last_error, coalesce(sent_at, scheduled_for) AS at FROM notification"
                               " WHERE status <> 'cancelled' AND (contact_id = ANY(:ids) OR (channel = 'sms' AND to_address = ANY(:p)))"
                               " ORDER BY at DESC LIMIT 60", ids=ids, p=phones):
        add("sms" if r["channel"] == "sms" else "email", r["at"], TEMPLATES.get(r["template_key"], "Message"),
            f"{'SMS' if r['channel'] == 'sms' else 'E-mail'} {PHONE_STATE if r['provider'] == 'app' and r['status'] == 'logged' else SEND_STATE.get(r['status'], r['status'])}"
            + (f" ({r['last_error']})" if r["status"] == "skipped" and r["last_error"] else ""), None, "bad" if r["status"] == "failed" else "neutral", str(r["id"]))
    for r in await _safe(conn, "SELECT id, created_at, kind, message, status FROM contact_request WHERE phone_key(phone) = ANY(:p) OR lower(email::text) = ANY(:e)"
                               " ORDER BY created_at DESC LIMIT 30", p=phones, e=emails):
        add("message", r["created_at"], KIND.get(r["kind"], "Message"), r["message"][:240], f"/app/messages?id=m-{r['id']}", "warn" if r["status"] == "new" else "neutral")
    for r in await _safe(conn, "SELECT e.created_at, e.kind, e.amount_cents, e.stamps FROM loyalty_entry e JOIN loyalty_card l ON l.id = e.card_id"
                               " WHERE l.contact_id = ANY(:ids) ORDER BY e.created_at DESC LIMIT 50", ids=ids):
        gain = f"{abs(r['amount_cents']) / 100:.2f} €".replace(".", ",") if r["amount_cents"] else f"{abs(r['stamps'])} tampon{'s' if abs(r['stamps']) > 1 else ''}"
        add("loyalty", r["created_at"], {"earn": "Fidélité cumulée", "redeem": "Récompense utilisée"}.get(r["kind"], "Fidélité corrigée"), gain, "/app/fidelite")
    for r in await _safe(conn, "SELECT v.submitted_at, v.rating, v.comment FROM review v JOIN booking b ON b.id = v.booking_id JOIN case_file cf ON cf.id = b.case_file_id"
                               " WHERE cf.contact_id = ANY(:ids) AND v.submitted_at IS NOT NULL", ids=ids):
        add("review", r["submitted_at"], f"Avis {r['rating']} sur 5", (r["comment"] or "")[:240], "/app/avis", "good" if r["rating"] >= 4 else "warn")
    for r in await _safe(conn, "SELECT n.created_at, n.body, n.case_file_id FROM note n JOIN case_file cf ON cf.id = n.case_file_id"
                               " WHERE cf.contact_id = ANY(:ids) ORDER BY n.created_at DESC LIMIT 30", ids=ids):
        add("note", r["created_at"], "Note", r["body"][:240], f"/app/dossiers/{r['case_file_id']}")
    for r in await _safe(conn, "SELECT a.created_at, a.data, u.full_name FROM audit_log a LEFT JOIN app_user u ON u.id = a.actor_user_id WHERE a.action = 'client.update' AND a.target = ANY(:k)"
                               " ORDER BY a.created_at DESC LIMIT 30", k=[str(k) for k in keys]):
        old = (r["data"] or {}).get("avant") or {}
        if old:
            add("note", r["created_at"], "Fiche corrigée", ", ".join(f"{OLD.get(k, k)} : {_show_phone(v) if k == 'phone' else v}" for k, v in old.items()) + (f". Par {r['full_name']}" if r["full_name"] else ""))
    events.sort(key=lambda e: e["at"], reverse=True)
    return events[:150]


@router.get("/detail")
async def client_detail(key: str = Query(max_length=200), auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        if not await ready(conn):
            return await _legacy_detail(conn, key)
        head = await _load(conn, key)
        contacts = await fetch_all(conn, "SELECT id, first_name, last_name, email::text AS email, phone, created_at FROM contact"
                                         " WHERE client_id = :c AND deleted_at IS NULL ORDER BY created_at DESC", c=head["id"])
        ids = [c["id"] for c in contacts]
        phones = sorted({n for n in (normalize(c["phone"]) for c in [head, *contacts]) if n})
        emails = sorted({c["email"].lower() for c in [head, *contacts] if c["email"]})
        from . import promotions
        from .agenda import _price_sql
        found = await fetch_all(
            conn, f"SELECT b.id, b.starts_at, b.status, b.cancelled_by, s.name AS service, cf.id AS case_file_id, {await _price_sql(conn)} FROM booking b"
                  " JOIN case_file cf ON cf.id = b.case_file_id JOIN service s ON s.id = b.service_id"
                  " WHERE cf.contact_id = ANY(:ids) AND b.status NOT IN ('held', 'expired') ORDER BY b.starts_at DESC LIMIT 200", ids=ids)
        bookings = [{**{k: b[k] for k in ("id", "starts_at", "status", "cancelled_by", "service", "case_file_id")}, "price_cents": promotions.fold(b).get("price_cents")}
                    for b in map(dict, found)]
        bookings += [{**r, "service": r["service"] or "Rendez-vous Planity", "case_file_id": None, "price_cents": None, "external": True} for r in await _safe(
            conn, "SELECT id, starts_at, status, service_name AS service FROM external_booking WHERE contact_id = ANY(:ids) ORDER BY starts_at DESC LIMIT 200", ids=ids)]
        bookings.sort(key=lambda b: b["starts_at"], reverse=True)
        now = datetime.now(timezone.utc)
        done = [b for b in bookings if b["status"] in ("confirmed", "completed") and b["starts_at"] < now]
        coming = [b for b in bookings if b["status"] == "confirmed" and b["starts_at"] >= now]
        cards = await _safe(conn, "SELECT balance_cents, stamps, visits, number FROM loyalty_card WHERE contact_id = ANY(:ids)", ids=ids)
        stopped = await _safe(conn, "SELECT number FROM phone_exclusion WHERE kind = 'opt_out' AND number = ANY(:p)", p=phones)
        merges = await fetch_all(conn, "SELECT m.id, m.merged_at, m.removed->>'first_name' AS first_name, m.removed->>'last_name' AS last_name,"
                                       " coalesce(m.removed->>'phone', m.removed->>'email') AS reach, m.merged_by IS NULL AS automatic"
                                       " FROM client_merge m WHERE m.kept_id = :c ORDER BY m.merged_at DESC LIMIT 20", c=head["id"])
        pairs = await _pairs(conn, head["id"])
        events = await _timeline(conn, ids, phones, emails, bookings, (head["id"],))
        files = await _files(conn, ids)
        where, said = place(await address_of(conn, head["id"])), await told(conn, head["id"])
        from .carnets import of_client
        more = await of_client(conn, head["id"])
        chosen = (await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=auth.tenant_id))["settings"] or {}
        quiet, refused = chosen.get("sans_messages", []), chosen.get("refuses", [])
    return {
        **_row({k: v for k, v in head.items() if k != "id"}), "key": str(head["id"]),
        "visits": len(done), "no_shows": sum(b["status"] == "no_show" for b in bookings), "cancelled": sum(b["status"] == "cancelled" and b.get("cancelled_by") != "business" for b in bookings),   # une annulation du professionnel ne compte pas contre le client
        "last_visit": _iso(done[0]["starts_at"]) if done else None, "next_visit": _iso(coming[-1]["starts_at"]) if coming else None,
        "spent_cents": sum(b["price_cents"] or 0 for b in done) if auth.role != "member" else None,   # accueil : sans les chiffres
        "has_note": bool(head["note"]), "address": where or None, "told": said,
        "bookings": [_row(b) for b in bookings[:100]], "events": [_row(e) for e in events], "loyalty": cards, "sms_stop": bool(stopped), "quiet": str(head["id"]) in quiet, "refused": str(head["id"]) in refused,
        "identities": _identities(contacts), "merges": [_row(m) for m in merges], "duplicates": pairs, "files": files, **more,
    }


# ----------------------------------------------------------------------------- photos et documents

MAX_FILES, MAX_SPACE = 40, 200 * 1024 * 1024   # par client, et pour toute l'entreprise (fichiers ajoutés par l'équipe)


async def _files(conn, ids: list[UUID]) -> list[dict] | None:
    """Fichiers envoyés par le client dans ses demandes, et ceux ajoutés par l'équipe."""
    from . import lots
    own = await lots.ready40(conn)
    rows = await _safe(conn, "SELECT f.id, f.original_name AS name, f.mime_type AS mime, f.size_bytes AS size, f.created_at, f.case_file_id" + (", f.contact_id IS NOT NULL" if own else ", false") + " AS added"
                             " FROM file_object f LEFT JOIN case_file cf ON cf.id = f.case_file_id WHERE cf.contact_id = ANY(:ids)" + (" OR f.contact_id = ANY(:ids)" if own else "")
                             + " ORDER BY f.created_at DESC LIMIT 200", ids=ids)
    return [_row(r) for r in rows]


@router.post("/{client_id}/files", status_code=201, dependencies=[Depends(limit("client_file", 60, 600))])
async def add_file(client_id: UUID, file: UploadFile = File(...), auth: Auth = Depends(member)) -> dict:
    """Photo (JPEG, PNG, WebP, réenregistrée sans sa position GPS) ou PDF, visible par l'équipe seulement."""
    from .. import storage
    from . import lots
    data = await file.read(storage.MAX_BYTES + 1)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need40(conn)
        await _load(conn, str(client_id))
        contact = await fetch_one(conn, "SELECT id FROM contact WHERE client_id = :c AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1", c=client_id)
        used = await fetch_one(conn, "SELECT count(*) FILTER (WHERE c.client_id = :c)::int AS n, coalesce(sum(f.size_bytes), 0)::bigint AS size FROM file_object f JOIN contact c ON c.id = f.contact_id", c=client_id)
        if not contact:
            raise api_error(404, "not_found", "Client introuvable.")
        if used["n"] >= MAX_FILES:
            raise api_error(409, "limit_reached", f"{MAX_FILES} fichiers au plus par client. Supprimez-en pour en ajouter.")
        if used["size"] + len(data) > MAX_SPACE:
            raise api_error(409, "storage_full", "L'espace pour vos fichiers est plein. Supprimez-en quelques-uns.")
        try:
            key = await asyncio.to_thread(storage.save, str(auth.tenant_id), data, file.content_type or "")
        except storage.StorageError as exc:
            raise api_error(422, "invalid_file", str(exc)) from None
        row = await fetch_one(conn, "INSERT INTO file_object (tenant_id, contact_id, added_by, storage_key, original_name, mime_type, size_bytes) VALUES (:t, :c, :u, :k, :n, :m, :z) RETURNING id",
                              t=auth.tenant_id, c=contact["id"], u=auth.user_id, k=key, n=(file.filename or "fichier")[:120], m=file.content_type, z=len(data))
        await _audit(conn, auth, "client.file.add", client_id)
    return {"id": str(row["id"])}


@router.delete("/{client_id}/files/{file_id}")
async def remove_file(client_id: UUID, file_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Seulement un fichier ajouté par l'équipe : ceux envoyés par le client restent dans sa demande."""
    from .privacy import _delete_files
    from . import lots
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need40(conn)
        row = await fetch_one(conn, "DELETE FROM file_object f USING contact c WHERE c.id = f.contact_id AND c.client_id = :c AND f.id = :f RETURNING f.storage_key", c=client_id, f=file_id)
        if not row:
            raise api_error(404, "not_found", "Fichier introuvable.")
        await _audit(conn, auth, "client.file.delete", client_id)
    await asyncio.to_thread(_delete_files, [row["storage_key"]])
    return {"ok": True}


async def _load(conn, key: str) -> dict:
    try:
        cid = UUID(key)
    except ValueError:
        raise api_error(404, "not_found", "Client introuvable.") from None
    row = await fetch_one(conn, "SELECT id, first_name, last_name, email::text AS email, phone, note, favorite, tags, created_at FROM client WHERE id = :c", c=cid)
    if not row:
        raise api_error(404, "not_found", "Client introuvable.")
    return row


def _identities(contacts: list[dict]) -> list[dict]:
    """Coordonnées telles que saisies à chaque demande, regroupées quand elles sont identiques."""
    groups: dict[tuple, dict] = {}
    for c in contacts:
        k = (c["first_name"].strip().lower(), (c["last_name"] or "").strip().lower(), (c["email"] or "").lower(), normalize(c["phone"]) or c["phone"] or "")
        g = groups.setdefault(k, {"first_name": c["first_name"], "last_name": c["last_name"], "email": c["email"], "phone": c["phone"], "contact_ids": []})
        g["contact_ids"].append(str(c["id"]))
    return list(groups.values())


# ----------------------------------------------------------------------------- écriture

def _clean_phone(v: str | None) -> str | None:
    v = (v or "").strip()
    if not v:
        return None
    number = normalize(v)
    if not number:
        raise ValueError("numéro de téléphone invalide")
    return number


def _clean_email(v: str | None) -> str | None:
    v = (v or "").strip()
    if v and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s.]+", v):
        raise ValueError("adresse e-mail invalide")
    return v or None


class ClientIn(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str | None = Field(default=None, max_length=80)
    email: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=30)

    _p = field_validator("phone")(lambda v: _clean_phone(v))
    _e = field_validator("email")(lambda v: _clean_email(v))

    @field_validator("first_name")
    @classmethod
    def _first(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("indiquez un prénom ou un nom")
        return v.strip()


def place(a: dict | None) -> str:
    """Une adresse sur une ligne, telle qu'on l'écrit."""
    return ", ".join(x for x in ((a or {}).get("line"), " ".join(y for y in ((a or {}).get("postal_code"), (a or {}).get("city")) if y)) if x)


async def address_of(conn, client_id) -> dict | None:
    """Où aller chez ce client : l'adresse de sa fiche, sinon celle de son dernier rendez-vous chez lui."""
    r = await fetch_one(conn, "SELECT x.a FROM (SELECT address AS a, created_at AS at, 0 AS o FROM contact WHERE client_id = CAST(:c AS uuid) AND deleted_at IS NULL AND address IS NOT NULL"
                              " UNION ALL SELECT b.location, b.created_at, 1 FROM booking b JOIN case_file f ON f.id = b.case_file_id JOIN contact k ON k.id = f.contact_id WHERE k.client_id = CAST(:c AS uuid) AND b.location IS NOT NULL) x"
                              " WHERE coalesce(x.a->>'line', '') <> '' ORDER BY x.o, x.at DESC LIMIT 1", c=str(client_id))
    return r["a"] if r else None


async def told(conn, client_id) -> dict | None:
    """Ce que la personne a répondu à sa dernière demande : son véhicule, son projet, sa surface…"""
    r = await fetch_one(conn, "SELECT f.id, f.created_at, f.answers FROM case_file f JOIN contact k ON k.id = f.contact_id WHERE k.client_id = CAST(:c AS uuid) AND k.deleted_at IS NULL"
                              " AND jsonb_array_length(f.answers) > 0 ORDER BY f.created_at DESC LIMIT 1", c=str(client_id))
    if not r:
        return None
    rows = [{"question": a.get("question") or "", "display": str(a["display"])} for a in r["answers"] if a.get("display") and a["display"] != "—" and a.get("type") != "photos"]
    return {"case_file_id": str(r["id"]), "at": _iso(r["created_at"]), "answers": rows} if rows else None


class ClientPatch(ClientIn):
    address: str | None = Field(default=None, max_length=300)
    note_was: str | None = Field(default=None, max_length=4000)   # la note affichée quand la personne a commencé à écrire
    first_name: str | None = Field(default=None, min_length=1, max_length=80)
    note: str | None = Field(default=None, max_length=4000)
    favorite: bool | None = None
    tags: list[str] | None = Field(default=None, max_length=20)
    sms_stop: bool | None = None

    @field_validator("tags")
    @classmethod
    def _tags(cls, v: list[str] | None) -> list[str] | None:
        out: list[str] = []
        for t in v or []:
            t = " ".join(t.split())[:30]
            if t and t.lower() not in (x.lower() for x in out):
                out.append(t)
        return out if v is not None else None


@router.post("", status_code=201)
async def create(body: ClientIn, auth: Auth = Depends(member)) -> dict:
    """Client ajouté à la main. S'il est déjà connu avec certitude, sa fiche est ouverte au lieu d'en créer une seconde."""
    async with tx(tenant_id=auth.tenant_id) as conn:
        await _need_ready(conn)
        known = await fetch_one(conn, "SELECT client_match(:t, :f, :l, :e, :p) AS id", t=auth.tenant_id, f=body.first_name, l=(body.last_name or "").strip() or None,
                                e=body.email, p=body.phone)
        if known["id"]:
            return {"key": str(known["id"]), "existing": True}
        row = await fetch_one(conn, "INSERT INTO contact (tenant_id, first_name, last_name, email, phone) VALUES (:t, :f, :l, :e, :p) RETURNING client_id",
                              t=auth.tenant_id, f=body.first_name, l=(body.last_name or "").strip() or None, e=body.email, p=body.phone)
    return {"key": str(row["client_id"]), "existing": False}


@router.patch("/{client_id}")
async def update(client_id: UUID, body: ClientPatch, auth: Auth = Depends(member)) -> dict:
    """Corrige la fiche. Les demandes et les messages encore à envoyer suivent : un numéro corrigé sert dès le prochain rappel."""
    given = body.model_dump(exclude_unset=True)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        old = await _load(conn, str(client_id))
        await execute(conn, "SELECT 1 FROM client WHERE id = :c FOR UPDATE", c=client_id)
        if "note" in given:
            _same_note((await fetch_one(conn, "SELECT note FROM client WHERE id = :c", c=client_id))["note"], given["note"], given.get("note_was"))
        new = {k: given[k] for k in ("first_name", "last_name", "email", "phone", "note", "favorite", "tags") if k in given}
        for k in ("first_name", "note", "favorite", "tags"):
            if new.get(k, 0) is None:
                new.pop(k)
        if "last_name" in new:
            new["last_name"] = (new["last_name"] or "").strip() or None
        if "note" in new:
            new["note"] = new["note"].strip()
        if new:
            await execute(conn, f"UPDATE client SET {', '.join(f'{k} = :{k}' for k in new)}, updated_at = now() WHERE id = :c", c=client_id, **new)
        ids = [r["id"] for r in await fetch_all(conn, "SELECT id FROM contact WHERE client_id = :c", c=client_id)]
        for k in ("first_name", "last_name"):
            if k in new and new[k] != old[k]:
                await execute(conn, f"UPDATE contact SET {k} = :v WHERE id = ANY(:ids) AND {k} IS NOT DISTINCT FROM CAST(:o AS text)", v=new[k], ids=ids, o=old[k])
        if "email" in new and (new["email"] or "").lower() != (old["email"] or "").lower():
            await execute(conn, "UPDATE contact SET email = :v WHERE id = ANY(:ids) AND lower(email::text) IS NOT DISTINCT FROM lower(CAST(:o AS text))", v=new["email"], ids=ids, o=old["email"])
            await _redirect(conn, "email", ids, old["email"], new["email"])
        if "phone" in new and new["phone"] != normalize(old["phone"]):
            await execute(conn, "UPDATE contact SET phone = :v WHERE id = ANY(:ids) AND phone_key(phone) IS NOT DISTINCT FROM phone_key(CAST(:o AS text))", v=new["phone"], ids=ids, o=old["phone"])
            await _redirect(conn, "sms", ids, normalize(old["phone"]), new["phone"])
        if "address" in given and (line := " ".join((given["address"] or "").split())) != place(await address_of(conn, client_id)):
            await execute(conn, "UPDATE contact SET address = NULL WHERE client_id = :c", c=client_id)
            if line:
                await execute(conn, "UPDATE contact SET address = CAST(:a AS jsonb) WHERE id = (SELECT id FROM contact WHERE client_id = :c AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1)", a=json.dumps({"line": line}, ensure_ascii=False), c=client_id)
            await _audit(conn, auth, "client.update", client_id, {"champs": ["address"]})
        if given.get("sms_stop") is not None:
            number = normalize((await _load(conn, str(client_id)))["phone"])
            if not number:
                raise api_error(422, "phone_required", "Ajoutez d'abord un numéro de téléphone.")
            await set_sms_stop(conn, auth.tenant_id, number, given["sms_stop"], "Demandé au professionnel")
        changed = sorted(k for k in new if new[k] != old[k] and k in ("first_name", "last_name", "email", "phone"))
        if changed:
            await _audit(conn, auth, "client.update", client_id, {"champs": changed, "avant": {k: old[k] for k in changed if old[k]}})
    return {"ok": True}


def _same_note(now: str, new: str | None, was: str | None) -> None:
    """Deux écrans ouverts sur la même fiche : la seconde note n'efface jamais la première sans le dire."""
    if was is not None and now.strip() not in (was.strip(), (new or "").strip()):
        raise api_error(409, "note_changed", "Cette note a changé sur un autre écran. Les deux textes sont réunis : relisez, puis enregistrez.", current=now)


async def _redirect(conn, channel: str, ids: list[UUID], old: str | None, new: str | None) -> None:
    """Messages déjà prévus : nouvelle adresse, ou annulation si la coordonnée est retirée."""
    if not old:
        return
    await execute(conn, "UPDATE notification SET to_address = coalesce(CAST(:n AS text), to_address), status = CASE WHEN CAST(:n AS text) IS NULL THEN 'cancelled' ELSE status END"
                        " WHERE status = 'scheduled' AND channel = :ch AND contact_id = ANY(:ids) AND lower(to_address) = lower(:o)", n=new, ch=channel, ids=ids, o=old)


async def set_sms_stop(conn, tenant_id, number: str, stop: bool, label: str) -> None:
    """Refus de recevoir des SMS : même liste que pour les appels manqués, respectée par tous les envois."""
    if stop:
        await execute(conn, "INSERT INTO phone_exclusion (tenant_id, number, kind, label) VALUES (:t, :n, 'opt_out', :l)"
                            " ON CONFLICT (tenant_id, number) DO UPDATE SET kind = 'opt_out'", t=tenant_id, n=number, l=label)
        await execute(conn, "UPDATE notification SET status = 'cancelled' WHERE status = 'scheduled' AND channel = 'sms' AND to_address = :n", n=number)
    else:
        await execute(conn, "DELETE FROM phone_exclusion WHERE number = :n AND kind = 'opt_out'", n=number)


class SplitIn(BaseModel):
    contact_ids: list[UUID] = Field(min_length=1, max_length=500)


@router.post("/{client_id}/split")
async def split(client_id: UUID, body: SplitIn, auth: Auth = Depends(member)) -> dict:
    """Sort de la fiche des demandes qui appartiennent à quelqu'un d'autre (même numéro partagé, par exemple)."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        await _load(conn, str(client_id))
        rows = await fetch_all(conn, "SELECT id, first_name, last_name, email::text AS email, phone, created_at FROM contact WHERE client_id = :c"
                                     " ORDER BY created_at DESC", c=client_id)
        chosen = [r for r in rows if r["id"] in set(body.contact_ids)]
        if not chosen or len(chosen) == len(rows):
            raise api_error(422, "nothing_to_split", "Gardez au moins une demande dans la fiche d'origine.")
        pick = {k: next((r[k] for r in chosen if r[k]), None) for k in ("first_name", "last_name", "email", "phone")}
        new = await fetch_one(conn, "INSERT INTO client (tenant_id, first_name, last_name, email, phone, created_at) VALUES (:t, :first_name, :last_name, :email, :phone, :at)"
                                    " RETURNING id", t=auth.tenant_id, at=min(r["created_at"] for r in chosen), **pick)
        await execute(conn, "UPDATE contact SET client_id = :n WHERE id = ANY(:ids)", n=new["id"], ids=[r["id"] for r in chosen])
        a, b = sorted((client_id, new["id"]))
        await execute(conn, "INSERT INTO client_distinct (tenant_id, a, b) VALUES (:t, :a, :b) ON CONFLICT DO NOTHING", t=auth.tenant_id, a=a, b=b)
        await _audit(conn, auth, "client.split", client_id, {"demandes": len(chosen)})
    return {"key": str(new["id"])}


@router.delete("/{client_id}")
async def erase(client_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Droit à l'effacement, pour la personne entière : toutes ses demandes, ses rendez-vous, ses messages et ses appels."""
    from .privacy import _delete_files, erase_contacts
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _need_ready(conn)
        head = await _load(conn, str(client_id))
        contacts = await fetch_all(conn, "SELECT id, email::text AS email, phone FROM contact WHERE client_id = :c", c=client_id)
        people = [head, *contacts]
        phones = sorted({n for n in (normalize(c["phone"]) for c in people) if n})
        emails = sorted({c["email"].lower() for c in people if c["email"]})
        # Coordonnées partagées avec une autre fiche (couple, parent) : ses appels et messages ne sont pas effacés.
        others = await fetch_all(conn, "SELECT phone_key(phone) AS p, lower(email::text) AS e FROM contact WHERE client_id <> :c", c=client_id)
        phones = [p for p in phones if p not in {o["p"] for o in others}]
        emails = [e for e in emails if e not in {o["e"] for o in others}]
        gone = [str(r["id"]) for r in await fetch_all(conn, "SELECT b.id FROM booking b JOIN case_file cf ON cf.id = b.case_file_id WHERE cf.contact_id = ANY(:c)", c=[c["id"] for c in contacts])]
        done, keys = await erase_contacts(conn, [c["id"] for c in contacts], phones)
        await execute(conn, "DELETE FROM contact_request WHERE phone_key(phone) = ANY(:p) OR lower(email::text) = ANY(:e)", p=phones, e=emails)
        await execute(conn, "DELETE FROM notification WHERE to_address = ANY(:a) OR lower(to_address) = ANY(:a)", a=[*phones, *emails])
        from . import lots
        if await lots.ready(conn):   # le refus de publicité est gardé : l'effacer reviendrait à pouvoir réécrire à la personne
            await execute(conn, "DELETE FROM marketing_choice WHERE granted AND address = ANY(:a)", a=[*phones, *emails])
        if await lots.ready40(conn):   # réponses de l'assistant qui citent cette personne
            await execute(conn, "UPDATE assistant_log SET question = NULL, answer = NULL WHERE answer::text LIKE :k OR answer::text ILIKE :n OR question ILIKE :n",
                          k=f"%{client_id}%", n=_like(head["first_name"]))
            names = [n for n in {head["first_name"], head["last_name"]} if n]
            whole = " ".join(n for n in (head["first_name"], head["last_name"]) if n)
            short = f"{head['first_name']} {head['last_name'][0]}." if head["last_name"] else whole
            await execute(conn, "DELETE FROM assistant_action WHERE payload::text LIKE :k OR payload->>'booking_id' = ANY(:b) OR summary ILIKE :w OR summary ILIKE :s", k=f"%{client_id}%", b=gone, w=_like(whole), s=_like(short))
            if await lots.ready51(conn):   # ce que Veanio avait préparé, retenu ou noté à son sujet
                await execute(conn, "DELETE FROM veanio_initiative WHERE :c = ANY(client_ids)", c=client_id)
                if len(names) > 1:
                    await execute(conn, "DELETE FROM veanio_task WHERE title ILIKE :w", w=_like(whole))
                    await execute(conn, "DELETE FROM veanio_memory WHERE text ILIKE :w", w=_like(whole))
        await execute(conn, "DELETE FROM waitlist_entry WHERE lower(email::text) = ANY(:e)", e=emails)
        await execute(conn, "DELETE FROM client WHERE id = :c", c=client_id)
        for kept in ("sans_messages", "refuses"):
            await execute(conn, f"UPDATE tenant SET settings = jsonb_set(settings, '{{{kept}}}', (settings->'{kept}') - CAST(:c AS text)) WHERE id = :t AND settings->'{kept}' ? :c", c=str(client_id), t=auth.tenant_id)
        await execute(conn, "UPDATE audit_log SET data = data - 'avant' WHERE target = :c AND data ? 'avant'", c=str(client_id))   # les anciennes coordonnées aussi
        await _audit(conn, auth, "contact.delete", client_id, {"rendez_vous": done["bookings"], "fichiers": len(keys), "appels": done["calls"]})
    await asyncio.to_thread(_delete_files, keys)
    return {"deleted": True, "files": len(keys), **done}


class RefuseIn(BaseModel):
    refused: bool


@router.put("/{client_id}/refuse")
async def refuse(client_id: UUID, body: RefuseIn, auth: Auth = Depends(admin)) -> dict:
    """Ne plus accepter les réservations en ligne de cette personne. Ses rendez-vous déjà pris restent ; le professionnel peut toujours lui en donner un."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await fetch_one(conn, "SELECT 1 FROM client WHERE id = :c", c=client_id):
            raise api_error(404, "not_found", "Client introuvable.")
        s = (await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t FOR UPDATE", t=auth.tenant_id))["settings"] or {}
        people = [x for x in s.get("refuses", []) if x != str(client_id)]
        if body.refused:
            if len(people) >= 500:
                raise api_error(409, "too_many", "Trop de clients refusés : retirez-en d'abord.")
            people.append(str(client_id))
        await execute(conn, "UPDATE tenant SET settings = CAST(:s AS jsonb) WHERE id = :t", s=json.dumps({**s, "refuses": people}), t=auth.tenant_id)
        await _audit(conn, auth, "client.refuse" if body.refused else "client.accept", client_id)
    return {"refused": body.refused}


class NoteIn(BaseModel):
    key: str = Field(max_length=200)
    note: str = Field(default="", max_length=4000)
    favorite: bool = False
    was: str | None = Field(default=None, max_length=4000)


@router.put("/note")
async def save_note(body: NoteIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        if await ready(conn):
            head = await _load(conn, body.key)
            _same_note((await fetch_one(conn, "SELECT note FROM client WHERE id = :c FOR UPDATE", c=head["id"]))["note"], body.note, body.was)
            await execute(conn, "UPDATE client SET note = :n, favorite = :f, updated_at = now() WHERE id = :c", n=body.note.strip(), f=body.favorite, c=head["id"])
        else:
            await execute(conn, "INSERT INTO client_note (tenant_id, client_key, note, favorite) VALUES (:t, :k, :n, :f)"
                                " ON CONFLICT (tenant_id, client_key) DO UPDATE SET note = :n, favorite = :f, updated_at = now()",
                          t=auth.tenant_id, k=body.key, n=body.note.strip(), f=body.favorite)
    return {"ok": True}


# ----------------------------------------------------------------------------- avant la migration 0038

async def _legacy_list(conn, q: str | None) -> dict:
    rows = await fetch_all(
        conn,
        f"SELECT {LEGACY_KEY} AS key, (array_agg(c.first_name ORDER BY c.created_at DESC))[1] AS first_name,"
        " (array_agg(c.last_name ORDER BY c.created_at DESC))[1] AS last_name,"
        " (array_agg(c.email::text ORDER BY c.created_at DESC) FILTER (WHERE c.email IS NOT NULL))[1] AS email,"
        " (array_agg(c.phone ORDER BY c.created_at DESC) FILTER (WHERE c.phone IS NOT NULL))[1] AS phone,"
        " count(b.id) FILTER (WHERE b.status IN ('confirmed', 'completed') AND b.starts_at < now()) AS visits,"
        " count(b.id) FILTER (WHERE b.status = 'no_show') AS no_shows,"
        " max(b.starts_at) FILTER (WHERE b.status IN ('confirmed', 'completed') AND b.starts_at < now()) AS last_visit,"
        " min(b.starts_at) FILTER (WHERE b.status = 'confirmed' AND b.starts_at >= now()) AS next_visit,"
        " max(c.created_at) AS last_seen"
        " FROM contact c LEFT JOIN case_file cf ON cf.contact_id = c.id LEFT JOIN booking b ON b.case_file_id = cf.id"
        " WHERE c.deleted_at IS NULL AND (CAST(:q AS text) IS NULL OR c.first_name ILIKE :like OR c.last_name ILIKE :like"
        "   OR c.email::text ILIKE :like OR c.phone ILIKE :like)"
        f" GROUP BY {LEGACY_KEY} ORDER BY max(c.created_at) DESC LIMIT 300",
        q=q, like=f"%{q}%" if q else None)
    notes = await marks(conn)
    out = []
    for r in rows:
        n = notes.get(r["key"])
        out.append({**{k: _iso(v) for k, v in r.items()}, "visits": int(r["visits"]), "no_shows": int(r["no_shows"]),
                    "favorite": bool(n and n["favorite"]), "has_note": bool(n and n["note"])})
    out.sort(key=lambda c: not c["favorite"])
    return {"clients": out}


async def _legacy_detail(conn, key: str) -> dict:
    contacts = await fetch_all(conn, f"SELECT c.id, c.first_name, c.last_name, c.email::text AS email, c.phone FROM contact c"
                                     f" WHERE c.deleted_at IS NULL AND {LEGACY_KEY} = :k ORDER BY c.created_at DESC", k=key)
    if not contacts:
        raise api_error(404, "not_found", "Client introuvable.")
    bookings = await fetch_all(
        conn, "SELECT b.id, b.starts_at, b.status, s.name AS service, cf.id AS case_file_id FROM booking b"
              " JOIN case_file cf ON cf.id = b.case_file_id JOIN service s ON s.id = b.service_id"
              " WHERE cf.contact_id = ANY(:ids) AND b.status <> 'held' ORDER BY b.starts_at DESC LIMIT 100",
        ids=[c["id"] for c in contacts])
    note = (await marks(conn)).get(key)
    head = contacts[0]
    return {"key": key, "first_name": head["first_name"], "last_name": head["last_name"],
            "email": next((c["email"] for c in contacts if c["email"]), None),
            "phone": next((c["phone"] for c in contacts if c["phone"]), None),
            "bookings": [{k: (str(v) if k in ("id", "case_file_id") else _iso(v)) for k, v in b.items()} for b in bookings],
            "note": note["note"] if note else "", "favorite": bool(note and note["favorite"])}
