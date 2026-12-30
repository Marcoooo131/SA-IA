"""Carnets de séances (« Rose a pris 10 séances ») et sommes qu'un client doit encore (« Rose me doit 40 € »).

Un carnet ne se tient pas à la main : chaque rendez-vous honoré compte une séance, du plus ancien au plus récent. Un rendez-vous annulé,
déplacé ou manqué se recompte tout seul, puisque rien n'est écrit : tout se calcule à la lecture.

Ce que le client doit est un pense-bête du professionnel, effacé une fois réglé. Veanio n'enregistre aucun paiement reçu : ce serait une
caisse, avec ses obligations (article 286 du code général des impôts), et c'est une décision qui n'appartient pas au code."""
from __future__ import annotations

from datetime import datetime, time
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator

from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..langues import lang_of
from . import lots

router = APIRouter(prefix="/api/carnets", tags=["carnets"])
member = require_role("member")
LOW = 2        # « il en reste peu »
MAX_PACKS, MAX_DUES = 20, 30   # par client


# Une séance manquée ne se décompte que si le professionnel l'a demandé : le dernier choix écrit sur ce rendez-vous.
COUNTED = "coalesce((SELECT e.action FROM booking_event e WHERE e.booking_id = b.id AND e.action IN ('missed_counted', 'missed_spared') ORDER BY e.created_at DESC LIMIT 1), '') = 'missed_counted'"


async def packs_of(conn, clients: list[UUID] | None = None) -> dict[str, list[dict[str, Any]]]:
    """Carnets par client, comptés d'après les rendez-vous. `taken` : numéro de séance de chaque rendez-vous."""
    if (clients is not None and not clients) or not await lots.ready55(conn):
        return {}
    rows = await fetch_all(conn, "SELECT p.id, p.client_id, p.name, p.service_id, s.name AS service, p.total, p.used_before, p.since FROM client_pack p LEFT JOIN service s ON s.id = p.service_id"
                                 " WHERE CAST(:c AS uuid[]) IS NULL OR p.client_id = ANY(:c) ORDER BY p.since, p.created_at", c=clients)
    if not rows:
        return {}
    visits = await fetch_all(conn, f"SELECT b.id, b.service_id, b.starts_at, b.ends_at <= now() OR b.status = 'no_show' AS over, c.client_id FROM booking b JOIN case_file f ON f.id = b.case_file_id JOIN contact c ON c.id = f.contact_id"
                                   f" WHERE c.client_id = ANY(:c) AND (b.status IN ('confirmed', 'completed') OR b.status = 'no_show' AND {COUNTED}) AND b.starts_at >= :a ORDER BY b.starts_at", c=list({r["client_id"] for r in rows}), a=min(r["since"] for r in rows))
    out: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        out.setdefault(str(r["client_id"]), []).append({**r, "used": r["used_before"], "planned": 0, "taken": {}})
    for v in visits:   # chaque rendez-vous entame le plus ancien carnet où il reste de la place
        for p in out[str(v["client_id"])]:
            if v["starts_at"] >= p["since"] and p["service_id"] in (None, v["service_id"]) and p["used"] + p["planned"] < p["total"]:
                p["used" if v["over"] else "planned"] += 1
                p["taken"][str(v["id"])] = p["used"] + p["planned"]
                break
    return out


def show(p: dict[str, Any]) -> dict[str, Any]:
    used = min(p["total"], max(0, p["used"]))
    return {"id": str(p["id"]), "name": p["name"], "service": p["service"], "service_id": str(p["service_id"]) if p["service_id"] else None,
            "total": p["total"], "used": used, "left": p["total"] - used, "planned": p["planned"], "since": p["since"].isoformat()}


def seat(packs: list[dict[str, Any]], booking_id: Any) -> dict[str, Any] | None:
    """Le carnet qui couvre ce rendez-vous, et le numéro de la séance."""
    for p in packs:
        if (n := p["taken"].get(str(booking_id))):
            return {"id": str(p["id"]), "name": p["name"], "number": n, "total": p["total"], "after": p["total"] - n}
    return None


async def covered(conn) -> set[str]:
    """Les rendez-vous pris sur un carnet déjà vendu : à ne pas compter une seconde fois dans l'argent attendu."""
    return {i for rows in (await packs_of(conn)).values() for p in rows for i in p["taken"]}


def missed(packs: list[dict[str, Any]], booking: dict[str, Any]) -> dict[str, Any] | None:
    """Rendez-vous manqué d'un client qui a un carnet : la séance est-elle décomptée, et peut-elle l'être ?"""
    if booking["status"] != "no_show":
        return None
    if s := seat(packs, booking["id"]):
        return {"name": s["name"], "counted": True}
    p = next((p for p in packs if booking["starts_at"] >= p["since"] and p["service_id"] in (None, booking["service_id"]) and p["used"] + p["planned"] < p["total"]), None)
    return {"name": p["name"], "counted": False} if p else None


async def dues_of(conn, clients: list[UUID] | None = None) -> dict[str, list[dict[str, Any]]]:
    if (clients is not None and not clients) or not await lots.ready55(conn):
        return {}
    out: dict[str, list[dict[str, Any]]] = {}
    for r in await fetch_all(conn, "SELECT id, client_id, booking_id, cents, what, created_at FROM client_due WHERE CAST(:c AS uuid[]) IS NULL OR client_id = ANY(:c) ORDER BY created_at", c=clients):
        out.setdefault(str(r["client_id"]), []).append({"id": str(r["id"]), "cents": r["cents"], "what": r["what"], "booking_id": str(r["booking_id"]) if r["booking_id"] else None, "created_at": r["created_at"].isoformat()})
    return out


async def of_client(conn, client_id: UUID) -> dict[str, Any]:
    if not await lots.ready55(conn):
        return {"packs": None, "dues": None}   # l'écran ne montre rien tant que la base n'est pas prête
    return {"packs": [show(p) for p in (await packs_of(conn, [client_id])).get(str(client_id), [])], "dues": (await dues_of(conn, [client_id])).get(str(client_id), [])}


async def _client(conn, client_id: UUID) -> None:
    await lots.need55(conn)
    if not await fetch_one(conn, "SELECT 1 FROM client WHERE id = :c FOR UPDATE", c=client_id):
        raise api_error(404, "not_found", "Client introuvable.")


async def summary(conn) -> dict:
    """Carnets presque finis et sommes à régler, tous clients confondus."""
    packs, dues = await packs_of(conn), await dues_of(conn)
    ids = [UUID(k) for k in {*packs, *dues}]
    names = {str(r["id"]): " ".join(x for x in (r["first_name"], r["last_name"]) if x) for r in await fetch_all(conn, "SELECT id, first_name, last_name FROM client WHERE id = ANY(:i)", i=ids)} if ids else {}
    low = []
    for k, rows in packs.items():
        left, last = sum(show(p)["left"] for p in rows), show(rows[-1])
        if left <= LOW:   # un carnet neuf derrière le fini : rien à proposer
            low.append({"client": k, "name": names.get(k, ""), "pack": last["name"], "left": left, "total": last["total"]})
    owed = [{"client": k, "name": names.get(k, ""), "cents": sum(d["cents"] or 0 for d in rows), "count": len(rows), "what": rows[0]["what"], "since": rows[0]["created_at"]} for k, rows in dues.items()]
    return {"low": sorted(low, key=lambda x: (x["left"], x["name"])), "dues": sorted(owed, key=lambda x: -x["cents"]), "total_cents": sum(x["cents"] for x in owed), "packs": sum(len(p) for p in packs.values())}


@router.get("")
async def overview(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return await summary(conn)


# ----------------------------------------------------------------------------- carnets

class PackIn(BaseModel):
    name: str = Field(default="", max_length=60)
    service_id: UUID | None = None
    total: int = Field(ge=1, le=200)
    used: int = Field(default=0, ge=0, le=200)   # séances déjà faites avant Veanio

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        return " ".join(v.split())


@router.post("/client/{client_id}", status_code=201)
async def add(client_id: UUID, body: PackIn, auth: Auth = Depends(member)) -> dict:
    if body.used > body.total:
        raise api_error(422, "invalid", "Plus de séances faites que de séances dans le carnet.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _client(conn, client_id)
        if (await fetch_one(conn, "SELECT count(*)::int AS n FROM client_pack WHERE client_id = :c", c=client_id))["n"] >= MAX_PACKS:
            raise api_error(422, "too_many", "Supprimez d'abord un ancien carnet terminé.")
        s = await fetch_one(conn, "SELECT name FROM service WHERE id = :s", s=body.service_id) if body.service_id else None
        if body.service_id and not s:
            raise api_error(404, "not_found", "Prestation introuvable.")
        tenant = await fetch_one(conn, "SELECT timezone, settings FROM tenant WHERE id = :t", t=auth.tenant_id)
        tz, seats = ZoneInfo(tenant["timezone"]), "sessões" if lang_of(tenant) == "pt" else "séances"
        midnight = datetime.combine(datetime.now(tz).date(), time(0), tz)   # le rendez-vous du jour compte
        # Un carnet pris le même jour qu'un autre passe après lui.
        row = await fetch_one(conn, "INSERT INTO client_pack (tenant_id, client_id, name, service_id, total, used_before, since) VALUES (:t, :c, :n, :s, :k, :u, :a) RETURNING id",
                              t=auth.tenant_id, c=client_id, n=body.name or (f"{body.total} {seats}" if not s else f"{body.total} × {s['name']}")[:60], s=body.service_id, k=body.total, u=body.used, a=midnight)
    return {"id": str(row["id"])}


class PackPatch(BaseModel):
    total: int | None = Field(default=None, ge=1, le=200)
    used: int | None = Field(default=None, ge=0, le=200)   # le nombre juste, aujourd'hui


async def _pack(conn, pack_id: UUID) -> dict[str, Any]:
    await lots.need55(conn)
    r = await fetch_one(conn, "SELECT client_id FROM client_pack WHERE id = :i FOR UPDATE", i=pack_id)
    if not r:
        raise api_error(404, "not_found", "Ce carnet n'existe plus.")
    return next(p for p in (await packs_of(conn, [r["client_id"]]))[str(r["client_id"])] if p["id"] == pack_id)


@router.patch("/{pack_id}")
async def correct(pack_id: UUID, body: PackPatch, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        p = await _pack(conn, pack_id)
        total = body.total or p["total"]
        if body.used is not None and body.used > total:
            raise api_error(422, "invalid", "Plus de séances faites que de séances dans le carnet.")
        counted = p["used"] - p["used_before"]   # comptées d'après les rendez-vous
        await execute(conn, "UPDATE client_pack SET total = :t, used_before = :u WHERE id = :i", t=total, u=p["used_before"] if body.used is None else body.used - counted, i=pack_id)
        return show(await _pack(conn, pack_id))


@router.delete("/{pack_id}")
async def remove(pack_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _pack(conn, pack_id)
        await execute(conn, "DELETE FROM client_pack WHERE id = :i", i=pack_id)
    return {"ok": True}


class MissedIn(BaseModel):
    count: bool


@router.put("/manquee/{booking_id}")
async def count_missed(booking_id: UUID, body: MissedIn, auth: Auth = Depends(member)) -> dict:
    """Compter, ou rendre, la séance d'un rendez-vous manqué."""
    from .booking_core import log_booking_event
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need55(conn)
        b = await fetch_one(conn, "SELECT b.id, b.status, b.starts_at, b.service_id, c.client_id FROM booking b JOIN case_file f ON f.id = b.case_file_id JOIN contact c ON c.id = f.contact_id WHERE b.id = :b FOR UPDATE OF b", b=booking_id)
        if not b or not b["client_id"]:
            raise api_error(404, "not_found", "Rendez-vous introuvable.")
        now = missed((await packs_of(conn, [b["client_id"]])).get(str(b["client_id"]), []), b)
        if not now:
            raise api_error(409, "no_pack", "Aucune séance à compter : ce client n'est pas noté absent, ou son carnet est terminé.")
        if now["counted"] != body.count:
            await log_booking_event(conn, auth.tenant_id, booking_id, f"user:{auth.user_id}", "missed_counted" if body.count else "missed_spared")
    return {"counted": body.count}


# ----------------------------------------------------------------------------- à régler

class DueIn(BaseModel):
    cents: int | None = Field(default=None, ge=1, le=100_000_000)
    what: str = Field(default="", max_length=120)
    booking_id: UUID | None = None


@router.post("/client/{client_id}/doit", status_code=201)
async def owe(client_id: UUID, body: DueIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await _client(conn, client_id)
        if (await fetch_one(conn, "SELECT count(*)::int AS n FROM client_due WHERE client_id = :c", c=client_id))["n"] >= MAX_DUES:
            raise api_error(422, "too_many", "Beaucoup de sommes sont déjà notées pour ce client. Effacez celles qui sont réglées.")
        if body.booking_id and not await fetch_one(conn, "SELECT 1 FROM booking b JOIN case_file f ON f.id = b.case_file_id JOIN contact c ON c.id = f.contact_id WHERE b.id = :b AND c.client_id = :c", b=body.booking_id, c=client_id):
            raise api_error(404, "not_found", "Rendez-vous introuvable.")
        row = await fetch_one(conn, "INSERT INTO client_due (tenant_id, client_id, booking_id, cents, what) VALUES (:t, :c, :b, :m, :w) RETURNING id",
                              t=auth.tenant_id, c=client_id, b=body.booking_id, m=body.cents, w=" ".join(body.what.split()))
    return {"id": str(row["id"])}


@router.delete("/doit/{due_id}")
async def settled(due_id: UUID, auth: Auth = Depends(member)) -> dict:
    """« C'est réglé » : le pense-bête disparaît. Aucun paiement n'est enregistré."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need55(conn)
        if not await fetch_one(conn, "DELETE FROM client_due WHERE id = :i RETURNING id", i=due_id):
            raise api_error(404, "not_found", "C'est déjà effacé.")
    return {"ok": True}
