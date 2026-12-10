"""Fiches clients : les prospects regroupés par e-mail (ou téléphone), avec historique des rendez-vous et notes du pro."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.exc import DBAPIError

from ..db import execute, fetch_all, tx
from ..deps import Auth, require_role
from ..errors import api_error

router = APIRouter(prefix="/api/clients", tags=["clients"])
member = require_role("member")

KEY = ("CASE WHEN c.email IS NOT NULL THEN 'e:' || lower(c.email::text)"
       " WHEN c.phone IS NOT NULL THEN 'p:' || regexp_replace(c.phone, '[^0-9+]', '', 'g') ELSE 'c:' || c.id::text END")


def _iso(v: Any) -> Any:
    return v.isoformat() if isinstance(v, datetime) else v


async def _notes(conn) -> dict[str, dict]:
    try:
        async with conn.begin_nested():
            rows = await fetch_all(conn, "SELECT client_key, note, favorite FROM client_note")
    except DBAPIError:
        return {}
    return {r["client_key"]: r for r in rows}


@router.get("")
async def list_clients(q: str | None = Query(default=None, max_length=80), auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        rows = await fetch_all(
            conn,
            f"SELECT {KEY} AS key, (array_agg(c.first_name ORDER BY c.created_at DESC))[1] AS first_name,"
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
            f" GROUP BY {KEY} ORDER BY max(c.created_at) DESC LIMIT 300",
            q=q, like=f"%{q}%" if q else None)
        notes = await _notes(conn)
    out = []
    for r in rows:
        n = notes.get(r["key"])
        out.append({**{k: _iso(v) for k, v in r.items()}, "visits": int(r["visits"]), "no_shows": int(r["no_shows"]),
                    "favorite": bool(n and n["favorite"]), "has_note": bool(n and n["note"])})
    out.sort(key=lambda c: not c["favorite"])
    return {"clients": out}


@router.get("/detail")
async def client_detail(key: str = Query(max_length=200), auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        contacts = await fetch_all(conn, f"SELECT c.id, c.first_name, c.last_name, c.email::text AS email, c.phone FROM contact c"
                                         f" WHERE c.deleted_at IS NULL AND {KEY} = :k ORDER BY c.created_at DESC", k=key)
        if not contacts:
            raise api_error(404, "not_found", "Client introuvable.")
        bookings = await fetch_all(
            conn, "SELECT b.id, b.starts_at, b.status, s.name AS service, cf.id AS case_file_id FROM booking b"
                  " JOIN case_file cf ON cf.id = b.case_file_id JOIN service s ON s.id = b.service_id"
                  " WHERE cf.contact_id = ANY(:ids) AND b.status <> 'held' ORDER BY b.starts_at DESC LIMIT 100",
            ids=[c["id"] for c in contacts])
        note = (await _notes(conn)).get(key)
    head = contacts[0]
    return {"key": key, "first_name": head["first_name"], "last_name": head["last_name"],
            "email": next((c["email"] for c in contacts if c["email"]), None),
            "phone": next((c["phone"] for c in contacts if c["phone"]), None),
            "bookings": [{k: (str(v) if k in ("id", "case_file_id") else _iso(v)) for k, v in b.items()} for b in bookings],
            "note": note["note"] if note else "", "favorite": bool(note and note["favorite"])}


class NoteIn(BaseModel):
    key: str = Field(max_length=200)
    note: str = Field(default="", max_length=4000)
    favorite: bool = False


@router.put("/note")
async def save_note(body: NoteIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await execute(conn, "INSERT INTO client_note (tenant_id, client_key, note, favorite) VALUES (:t, :k, :n, :f)"
                            " ON CONFLICT (tenant_id, client_key) DO UPDATE SET note = :n, favorite = :f, updated_at = now()",
                      t=auth.tenant_id, k=body.key, n=body.note.strip(), f=body.favorite)
    return {"ok": True}
