"""Boîte unique : appels manqués et messages de la page, au même endroit, avec un responsable, une étape et des réponses.

Rien n'est recopié : chaque élément reste dans sa table d'origine (missed_call_recovery, contact_request). Les réponses et
les notes sont dans « exchange ». Les appels d'un même numéro forment une seule conversation.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..langues import country_of, lang_of
from ..telephony import phone
from ..telephony.sms import economical, segments
from . import clients, lots, message_templates

router = APIRouter(prefix="/api/inbox", tags=["boîte de réception"])
member = require_role("member")
Stage = Literal["nouveau", "a_rappeler", "contacte", "rdv", "sans_suite"]
OPEN = ("nouveau", "a_rappeler")
KIND = {"sav": "SAV", "question": "Question", "autre": "Demande"}

# Le dernier appel de chaque numéro représente la conversation ; `n` compte les appels encore ouverts.
CALLS = """SELECT DISTINCT ON (r.from_number) 'a-' || r.id AS id, 'appel' AS source, r.id AS ref, r.from_number AS phone, NULL::text AS email,
    coalesce(r.callback_name, (SELECT concat_ws(' ', k.first_name, k.last_name) FROM client k WHERE phone_key(k.phone) = r.from_number ORDER BY k.created_at LIMIT 1)) AS name,
    r.callback_note AS preview, r.created_at AS at, r.stage, r.assignee_id, r.decision, r.booked_at, r.callback_requested_at IS NOT NULL AS wants_callback,
    count(*) FILTER (WHERE r.stage IN ('nouveau', 'a_rappeler')) OVER (PARTITION BY r.from_number)::int AS n
  FROM missed_call_recovery r WHERE r.from_number IS NOT NULL AND r.decision <> 'pending' AND r.created_at > now() - interval '120 days'
  ORDER BY r.from_number, r.created_at DESC"""
MESSAGES = """SELECT 'm-' || q.id AS id, q.kind AS source, q.id AS ref, q.phone, q.email::text AS email, q.name, q.message AS preview, q.created_at AS at, q.stage, q.assignee_id,
    NULL::text AS decision, NULL::timestamptz AS booked_at, q.phone IS NOT NULL AND q.email IS NULL AS wants_callback, 1 AS n
  FROM contact_request q WHERE q.created_at > now() - interval '365 days'"""


def _iso(v: Any) -> Any:
    return v.isoformat() if isinstance(v, datetime) else str(v) if isinstance(v, UUID) else v


def _item(r: dict) -> dict:
    out = {k: _iso(v) for k, v in r.items() if k != "ref"}
    if r["source"] == "appel":
        out["name"] = r["name"] or phone.display(r["phone"])
        out["preview"] = r["preview"] or ("A réservé ensuite" if r["booked_at"] else "SMS envoyé avec le lien de réservation" if r["decision"] == "sent" else "Personne n'a encore répondu" if r["stage"] in OPEN else "Aucun SMS envoyé")
        out["title"] = f"{r['n']} appels manqués" if r["n"] > 1 else "Appel manqué"
    else:
        out["title"], out["preview"] = KIND.get(r["source"], "Message"), r["preview"][:200]
    out["display"] = phone.display(phone.normalize(r["phone"])) if r["phone"] and phone.normalize(r["phone"]) else r["phone"]
    return out


@router.get("")
async def list_items(vue: Literal["a_traiter", "a_moi", "termines", "tous"] = "a_traiter", q: str | None = Query(default=None, max_length=80),
                     auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        rows = await fetch_all(conn, f"SELECT * FROM (({CALLS}) UNION ALL ({MESSAGES})) x ORDER BY at DESC LIMIT 600")
        team = await _team(conn)
    items = [_item(r) for r in rows]
    counts = {"a_traiter": sum(i["stage"] in OPEN for i in items), "a_moi": sum(i["stage"] in OPEN and i["assignee_id"] == str(auth.user_id) for i in items),
              "termines": sum(i["stage"] not in OPEN for i in items), "tous": len(items)}
    if vue == "a_traiter":
        items = [i for i in items if i["stage"] in OPEN]
    elif vue == "a_moi":
        items = [i for i in items if i["stage"] in OPEN and i["assignee_id"] == str(auth.user_id)]
    elif vue == "termines":
        items = [i for i in items if i["stage"] not in OPEN]
    if q and q.strip():
        needle = q.strip().lower()
        digits = "".join(c for c in needle if c.isdigit()).lstrip("0")
        items = [i for i in items if needle in f"{i['name']} {i['email'] or ''} {i['preview']}".lower() or (len(digits) >= 3 and digits in (i["phone"] or "").replace(" ", ""))]
    return {"items": items[:200], "counts": counts, "team": team, "me": str(auth.user_id)}


async def _team(conn) -> list[dict]:
    rows = await fetch_all(conn, "SELECT u.id, u.full_name FROM membership m JOIN app_user u ON u.id = m.user_id"
                                 " WHERE m.tenant_id = current_tenant() AND m.role <> 'employee' ORDER BY u.full_name")
    return [{"id": str(r["id"]), "name": r["full_name"]} for r in rows]


def _parse(item: str) -> tuple[str, UUID]:
    try:
        kind, raw = item[0], UUID(item[2:])
        if item[1] != "-" or kind not in "am":
            raise ValueError
    except (ValueError, IndexError):
        raise api_error(404, "not_found", "Conversation introuvable.") from None
    return kind, raw


async def _load(conn, item: str) -> dict:
    kind, ref = _parse(item)
    if kind == "a":
        row = await fetch_one(conn, "SELECT id, from_number AS phone, NULL::text AS email, callback_name AS name, stage, assignee_id, booking_id FROM missed_call_recovery WHERE id = :i", i=ref)
    else:
        row = await fetch_one(conn, "SELECT id, phone, email::text AS email, name, stage, assignee_id, NULL::uuid AS booking_id FROM contact_request WHERE id = :i", i=ref)
    if not row:
        raise api_error(404, "not_found", "Conversation introuvable.")
    return {**row, "kind": kind}


async def _card(conn, row: dict) -> dict | None:
    """Fiche client déjà connue avec ce numéro ou cette adresse (la plus ancienne s'il y en a plusieurs)."""
    k = await fetch_one(conn, "SELECT id, first_name, last_name, note, favorite FROM client WHERE phone_key(phone) = phone_key(:p) OR lower(email::text) = lower(:e)"
                              " ORDER BY (lower(email::text) = lower(:e)) DESC NULLS LAST, created_at LIMIT 1", p=row["phone"], e=row["email"])
    return {**k, "key": str(k["id"]), "id": None} if k else None


@router.get("/{item}")
async def detail(item: str, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        row = await _load(conn, item)
        col = "recovery_id" if row["kind"] == "a" else "request_id"
        events: list[dict] = []
        if row["kind"] == "a":
            calls = await fetch_all(conn, "SELECT r.id, r.created_at, r.decision, r.booked_at, r.clicked_at, r.callback_requested_at, r.callback_note, n.body, n.status FROM missed_call_recovery r"
                                          " LEFT JOIN notification n ON n.id = r.notification_id WHERE r.from_number = :p AND r.created_at > now() - interval '120 days'"
                                          " ORDER BY r.created_at DESC LIMIT 20", p=row["phone"])
            ids = [c["id"] for c in calls]
            for c in calls:
                events.append({"kind": "appel", "at": c["created_at"], "mine": False, "text": "Appel manqué", "state": None})
                if c["decision"] == "sent" and c["body"]:
                    events.append({"kind": "sms", "at": c["created_at"], "mine": True, "text": c["body"], "state": c["status"], "author": "Automatique"})
                if c["callback_requested_at"]:
                    events.append({"kind": "message", "at": c["callback_requested_at"], "mine": False, "text": c["callback_note"] or "Demande à être rappelé", "state": None})
                if c["booked_at"]:
                    events.append({"kind": "rdv", "at": c["booked_at"], "mine": False, "text": "A réservé en ligne", "state": None})
        else:
            ids = [row["id"]]
            m = await fetch_one(conn, "SELECT kind, message, created_at FROM contact_request WHERE id = :i", i=row["id"])
            events.append({"kind": "message", "at": m["created_at"], "mine": False, "text": m["message"], "state": None})
        for x in await fetch_all(conn, f"SELECT x.kind, x.body, x.created_at, u.full_name, n.status, n.last_error FROM exchange x LEFT JOIN app_user u ON u.id = x.author_id"
                                       f" LEFT JOIN notification n ON n.id = x.notification_id WHERE x.{col} = ANY(:ids)", ids=ids):
            events.append({"kind": x["kind"], "at": x["created_at"], "mine": True, "text": x["body"], "state": x["status"], "author": x["full_name"], "error": x["last_error"]})
        events.sort(key=lambda e: e["at"])
        card = await _card(conn, row)
        t = await fetch_one(conn, "SELECT name, slug, notification_email, settings FROM tenant WHERE id = :t", t=auth.tenant_id)
        saved = await fetch_all(conn, "SELECT title, body FROM message_template WHERE key LIKE 'reponse:%' ORDER BY updated_at")
        number = phone.normalize(row["phone"])
        from .notifications import sms_stopped
        blocked = await sms_stopped(conn, number)
        team = await _team(conn)
    name = " ".join(x for x in (card["first_name"], card["last_name"]) if x) if card else row["name"]
    first = card["first_name"] if card else (row["name"] or "").split(" ")[0]
    values = {"prenom": first, "nom": "", "entreprise": t["name"], "lien": f"{get_settings().public_base_url}/r/{t['slug']}", "date": "", "prestation": ""}
    replies = [(r["title"], r["body"]) for r in saved] or (message_templates.DEFAULT_REPLIES_PT if lang_of(t) == "pt" else message_templates.DEFAULT_REPLIES)
    return {"id": item, "name": name or (phone.display(number) if number else "Inconnu"), "phone": number or row["phone"], "display": phone.display(number) if number else row["phone"],
            "email": row["email"], "stage": row["stage"], "assignee_id": _iso(row["assignee_id"]), "events": [{**e, "at": _iso(e["at"])} for e in events],
            "client": {k: card[k] for k in ("key", "first_name", "last_name", "note", "favorite")} if card else None,
            "can_sms": bool(phone.is_fr_mobile(number)) and country_of(t) == "FR" and get_settings().paid_sending_enabled and not blocked, "sms_blocked": blocked, "reply_to": t["notification_email"], "team": team,
            "replies": [{"title": a, "body": message_templates.fill(b, values)} for a, b in replies]}


class PatchIn(BaseModel):
    stage: Stage | None = None
    assignee_id: UUID | None = None


async def _set(conn, row: dict, **values: Any) -> None:
    """Un appel : toute la conversation avance ensemble (les autres appels encore ouverts du même numéro)."""
    sets = ", ".join(f"{k} = :{k}" for k in values)
    if row["kind"] == "m":
        await execute(conn, f"UPDATE contact_request SET {sets} WHERE id = :i", i=row["id"], **values)
    else:
        await execute(conn, f"UPDATE missed_call_recovery SET {sets} WHERE id = :i OR (from_number = :p AND stage IN ('nouveau', 'a_rappeler'))", i=row["id"], p=row["phone"], **values)


@router.patch("/{item}")
async def update(item: str, body: PatchIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        row = await _load(conn, item)
        if "assignee_id" in body.model_fields_set:
            if body.assignee_id and str(body.assignee_id) not in {m["id"] for m in await _team(conn)}:
                raise api_error(422, "unknown_member", "Cette personne ne fait pas partie de l'équipe.")
            await _set(conn, row, assignee_id=body.assignee_id)
        if body.stage:
            await _set(conn, row, stage=body.stage)
    return {"ok": True}


class ReplyIn(BaseModel):
    channel: Literal["email", "sms", "note"]
    body: str = Field(min_length=1, max_length=4000)


async def send_message(conn, tenant_id, *, channel: str, to: str, body: str, subject: str | None, key: str, contact_id=None, when: datetime | None = None) -> UUID:
    """Met un message libre en file d'envoi. Pour un SMS : refus du client, abonnement et crédits sont vérifiés avant."""
    from ..billing.service import public_blocked
    from ..telephony.service import consume_credits
    from .notifications import sms_stopped
    seg = extra = None
    if channel == "sms":
        if await sms_stopped(conn, to):
            raise api_error(409, "sms_stopped", "Ce client ne souhaite plus recevoir de SMS.")
        if not get_settings().paid_sending_enabled:
            raise api_error(409, "sms_disabled", "L'envoi de SMS n'est pas encore activé.")
        if await public_blocked(conn):
            raise api_error(402, "subscription_required", "Un abonnement actif est nécessaire pour envoyer des SMS.")
        body = economical(body)
        seg = segments(body)["segments"]
        extra = await consume_credits(conn, tenant_id, seg)
        if extra is None:
            raise api_error(402, "no_credits", "Vous n'avez plus assez de crédits SMS.")
    now = when or datetime.now(timezone.utc)
    n = await fetch_one(conn, "INSERT INTO notification (tenant_id, contact_id, channel, template_key, to_address, scheduled_for, body, subject, segments, extra_segments)"
                              " VALUES (:t, :c, :ch, :k, :to, :w, :b, :s, :g, :x) RETURNING id", t=tenant_id, c=contact_id, ch=channel, k=key, to=to, w=now, b=body, s=subject, g=seg, x=extra)
    await execute(conn, "INSERT INTO job (tenant_id, kind, ref_id, run_at) VALUES (:t, 'send_notification', :r, :w)", t=tenant_id, r=n["id"], w=now)
    return n["id"]


@router.post("/{item}/reply", status_code=201)
async def reply(item: str, body: ReplyIn, auth: Auth = Depends(member)) -> dict:
    text = body.body.strip()
    if not text:
        raise api_error(422, "validation", "Écrivez votre message.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        row = await _load(conn, item)
        sent = None
        if body.channel != "note":
            t = await fetch_one(conn, "SELECT name, settings FROM tenant WHERE id = :t", t=auth.tenant_id)
            to = row["email"] if body.channel == "email" else phone.normalize(row["phone"])
            if not to or (body.channel == "sms" and (not phone.is_fr_mobile(to) or country_of(t) != "FR")):
                raise api_error(422, "no_address", "Pas d'adresse e-mail pour ce contact." if body.channel == "email" else "Ce numéro ne reçoit pas de SMS.")
            sent = await send_message(conn, auth.tenant_id, channel=body.channel, to=to, body=text if body.channel == "sms" else f"{text}\n\n— {t['name']}",
                                      subject=f"{'Resposta de' if lang_of(t) == 'pt' else 'Réponse de'} {t['name']}" if body.channel == "email" else None, key="reply")
        await execute(conn, f"INSERT INTO exchange (tenant_id, {'recovery_id' if row['kind'] == 'a' else 'request_id'}, kind, body, author_id, notification_id)"
                            " VALUES (:t, :r, :k, :b, :u, :n)", t=auth.tenant_id, r=row["id"], k=body.channel, b=text, u=auth.user_id, n=sent)
        if sent and row["stage"] in OPEN:
            await _set(conn, row, stage="contacte", **({} if row["assignee_id"] else {"assignee_id": auth.user_id}))
    return {"ok": True}


class ProspectIn(BaseModel):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str | None = Field(default=None, max_length=80)


@router.post("/{item}/client", status_code=201)
async def to_client(item: str, body: ProspectIn, auth: Auth = Depends(member)) -> dict:
    """Un appelant inconnu devient un client seulement si le professionnel le demande."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        row = await _load(conn, item)
    return await clients.create(clients.ClientIn(first_name=body.first_name, last_name=body.last_name, email=row["email"], phone=row["phone"]), auth)
