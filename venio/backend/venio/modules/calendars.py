"""Agendas extérieurs.

- Lecture : l'adresse secrète (iCal) d'un agenda Google, Apple ou Outlook bloque les créneaux occupés. Seuls les horaires
  sont gardés, jamais le titre, le lieu ou les invités.
- Abonnement : une adresse secrète à ajouter dans son agenda habituel pour y voir ses rendez-vous Veanio.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime, time, timedelta, timezone
from urllib.parse import urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..ratelimit import limit
from ..security import decrypt_secret, encrypt_secret, new_token, token_hash
from . import clients, lots

router = APIRouter(prefix="/api/calendars", tags=["agendas extérieurs"])
public_router = APIRouter(prefix="/api/public/agenda", tags=["public"])
admin = require_role("admin")
log = logging.getLogger("venio.calendars")
PURPOSE, MAX_BYTES, MAX_EVENTS, AHEAD_DAYS = "calendar", 5_000_000, 2000, 120
# Seuls ces services sont lus : une adresse quelconque permettrait de faire appeler n'importe quel serveur par Veanio.
HOSTS = ("calendar.google.com", "outlook.office365.com", "outlook.live.com", "outlook.office.com")
SUFFIXES = (".icloud.com",)


def check_url(raw: str) -> str:
    url = raw.strip().replace("webcal://", "https://", 1)
    p = urlsplit(url)
    host = (p.hostname or "").lower()
    if p.scheme != "https" or p.username or p.port not in (None, 443) or not (host in HOSTS or host.endswith(SUFFIXES)):
        raise api_error(422, "calendar_url", "Collez l'adresse secrète au format iCal de Google Agenda, Apple Calendrier (iCloud) ou Outlook.")
    if host == "calendar.google.com" and "/ical/" not in p.path:
        raise api_error(422, "calendar_url", "Ce n'est pas la bonne adresse. Dans Google Agenda, copiez « Adresse secrète au format iCal ».")
    return url


async def fetch(url: str) -> bytes:
    """Lecture bornée en taille et en durée ; une redirection n'est suivie que vers un service autorisé."""
    async with httpx.AsyncClient(timeout=15, follow_redirects=False) as c:
        for _ in range(3):
            async with c.stream("GET", url, headers={"User-Agent": "Veanio"}) as r:
                if r.status_code in (301, 302, 307, 308):
                    url = check_url(r.headers.get("location", ""))
                    continue
                if r.status_code != 200:
                    raise ValueError(f"réponse {r.status_code}")
                data = b""
                async for chunk in r.aiter_bytes():
                    data += chunk
                    if len(data) > MAX_BYTES:
                        raise ValueError("agenda trop volumineux")
                return data
    raise ValueError("trop de redirections")


def busy_ranges(data: bytes, tz: str, now: datetime) -> list[tuple[datetime, datetime]]:
    """Périodes occupées à venir, fusionnées. « Disponible » et « annulé » sont ignorés."""
    import icalendar
    import recurring_ical_events
    zone = ZoneInfo(tz)
    try:
        cal = icalendar.Calendar.from_ical(data)
    except ValueError as exc:
        raise ValueError("format non reconnu") from exc
    start, end = now - timedelta(days=1), now + timedelta(days=AHEAD_DAYS)
    out = []
    for e in recurring_ical_events.of(cal, skip_bad_series=True).between(start, end):
        if str(e.get("TRANSP", "")).upper() == "TRANSPARENT" or str(e.get("STATUS", "")).upper() == "CANCELLED" or not e.get("DTSTART"):
            continue
        a = e["DTSTART"].dt
        b = e["DTEND"].dt if e.get("DTEND") else a + e["DURATION"].dt if e.get("DURATION") else (a + timedelta(days=1) if not isinstance(a, datetime) else a)

        def at(v: date | datetime) -> datetime:
            if not isinstance(v, datetime):
                return datetime.combine(v, time(0), zone)
            return v if v.tzinfo else v.replace(tzinfo=zone)
        a, b = at(a), at(b)
        if b > a and b > now:
            out.append((a.astimezone(timezone.utc), b.astimezone(timezone.utc)))
        if len(out) >= MAX_EVENTS:
            break
    out.sort()
    merged: list[tuple[datetime, datetime]] = []
    for a, b in out:
        if merged and a <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else:
            merged.append((a, b))
    return merged


async def sync(tenant_id, link_id) -> str | None:
    """Relit un agenda et remplace ses périodes bloquées. Rend l'erreur en clair, ou None. En cas d'échec, l'ancien état reste."""
    async with tx(tenant_id=tenant_id) as conn:
        link = await fetch_one(conn, "SELECT l.*, t.timezone FROM calendar_link l JOIN tenant t ON t.id = l.tenant_id WHERE l.id = :i", i=link_id)
    if not link:
        return None
    error, ranges = None, []
    url = decrypt_secret(get_settings().secret_key, PURPOSE, link["url_enc"])
    try:
        if not url:
            raise ValueError("adresse illisible, ajoutez de nouveau cet agenda")
        data = await fetch(url)
        ranges = await asyncio.to_thread(busy_ranges, data, link["timezone"], datetime.now(timezone.utc))
    except (ValueError, httpx.HTTPError) as exc:
        error = str(exc)[:150] if isinstance(exc, ValueError) else "agenda injoignable"
        log.warning("agenda %s non relu : %s", link_id, type(exc).__name__)   # jamais l'adresse : elle est secrète
    async with tx(tenant_id=tenant_id) as conn:
        if error:
            await execute(conn, "UPDATE calendar_link SET error = :e WHERE id = :i", e=error, i=link_id)
            return error
        await execute(conn, "DELETE FROM time_off WHERE calendar_link_id = :i", i=link_id)
        if ranges:
            await execute(conn, "INSERT INTO time_off (tenant_id, resource_id, time_range, reason, calendar_link_id)"
                                " SELECT :t, :r, tstzrange(a, b), :l, :i FROM unnest(CAST(:s AS timestamptz[]), CAST(:e AS timestamptz[])) x(a, b)",
                          t=tenant_id, r=link["resource_id"], l=link["label"], i=link_id, s=[a for a, _ in ranges], e=[b for _, b in ranges])
        await execute(conn, "UPDATE calendar_link SET synced_at = now(), error = NULL, events = :n WHERE id = :i", n=len(ranges), i=link_id)
    return None


async def run_due() -> int:
    async with tx() as conn:
        if not await lots.ready(conn):
            return 0
        due = await fetch_all(conn, "SELECT id, tenant_id FROM calendar_links_due(20)")
    for d in due:
        await sync(d["tenant_id"], d["id"])
    return len(due)


class LinkIn(BaseModel):
    resource_id: UUID
    label: str = Field(default="Agenda personnel", min_length=1, max_length=60)
    url: str = Field(min_length=10, max_length=2000)


@router.get("")
async def read(auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        links = await fetch_all(conn, "SELECT l.id, l.label, l.resource_id, r.name AS person, l.synced_at, l.events, l.error FROM calendar_link l JOIN resource r ON r.id = l.resource_id ORDER BY l.created_at")
        feeds = await fetch_all(conn, "SELECT f.resource_id, r.name AS person, f.created_at, f.used_at FROM calendar_feed f LEFT JOIN resource r ON r.id = f.resource_id ORDER BY f.created_at")
        people = await fetch_all(conn, "SELECT id, name FROM resource WHERE is_active ORDER BY created_at")
    return {"links": [clients._row(x) for x in links], "feeds": [clients._row(x) for x in feeds], "people": [clients._row(p) for p in people]}


@router.post("/links", status_code=201, dependencies=[Depends(limit("calendar_link", 20, 3600))])
async def add_link(body: LinkIn, auth: Auth = Depends(admin)) -> dict:
    url = check_url(body.url)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        if not await fetch_one(conn, "SELECT 1 FROM resource WHERE id = :r", r=body.resource_id):
            raise api_error(404, "not_found", "Personne introuvable.")
        if (await fetch_one(conn, "SELECT count(*) AS n FROM calendar_link"))["n"] >= 20:
            raise api_error(409, "limit_reached", "Vous suivez déjà 20 agendas.")
        row = await fetch_one(conn, "INSERT INTO calendar_link (tenant_id, resource_id, label, url_enc, claimed_at) VALUES (:t, :r, :l, :u, now()) RETURNING id",
                              t=auth.tenant_id, r=body.resource_id, l=body.label.strip() or "Agenda personnel", u=encrypt_secret(get_settings().secret_key, PURPOSE, url))
    error = await sync(auth.tenant_id, row["id"])
    if error:   # une adresse qui ne marche pas dès le départ n'est pas gardée
        async with tx(tenant_id=auth.tenant_id) as conn:
            await execute(conn, "DELETE FROM calendar_link WHERE id = :i", i=row["id"])
        raise api_error(422, "calendar_unreadable", f"Cet agenda n'a pas pu être lu ({error}). Vérifiez l'adresse copiée.")
    return {"id": str(row["id"])}


@router.post("/links/{link_id}/sync", dependencies=[Depends(limit("calendar_sync", 30, 600))])
async def sync_now(link_id: UUID, auth: Auth = Depends(admin)) -> dict:
    return {"error": await sync(auth.tenant_id, link_id)}


@router.delete("/links/{link_id}")
async def remove_link(link_id: UUID, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        await execute(conn, "DELETE FROM calendar_link WHERE id = :i", i=link_id)   # les créneaux bloqués partent avec
    return {"ok": True}


class FeedIn(BaseModel):
    resource_id: UUID | None = None


@router.post("/feeds", status_code=201)
async def create_feed(body: FeedIn, auth: Auth = Depends(admin)) -> dict:
    """Nouvelle adresse d'abonnement, affichée une seule fois. L'ancienne de la même personne cesse de fonctionner."""
    token = new_token()
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need(conn)
        if body.resource_id and not await fetch_one(conn, "SELECT 1 FROM resource WHERE id = :r", r=body.resource_id):
            raise api_error(404, "not_found", "Personne introuvable.")
        await execute(conn, "DELETE FROM calendar_feed WHERE resource_id IS NOT DISTINCT FROM CAST(:r AS uuid)", r=body.resource_id)
        await execute(conn, "INSERT INTO calendar_feed (token_hash, tenant_id, resource_id, created_by) VALUES (:h, :t, :r, :u)", h=token_hash(token), t=auth.tenant_id, r=body.resource_id, u=auth.user_id)
    return {"url": f"{get_settings().public_base_url}/api/public/agenda/{token}.ics"}


@router.delete("/feeds")
async def remove_feed(resource_id: UUID | None = None, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id) as conn:
        await lots.need(conn)
        await execute(conn, "DELETE FROM calendar_feed WHERE resource_id IS NOT DISTINCT FROM CAST(:r AS uuid)", r=resource_id)
    return {"ok": True}


@public_router.get("/{token}.ics", dependencies=[Depends(limit("calendar_feed", 60, 600))])
async def feed(token: str) -> Response:
    """Rendez-vous confirmés. Contenu réduit : prénom, initiale, prestation et téléphone, sans note ni réponse au formulaire."""
    from datetime import datetime as dt

    from icalendar import Calendar, Event
    async with tx() as conn:
        found = await fetch_one(conn, "SELECT tenant_id, resource_id FROM calendar_feed_find(:h)", h=token_hash(token)) if await lots.ready(conn) else None
    if not found:
        raise api_error(404, "not_found", "Agenda introuvable.")
    async with tx(tenant_id=found["tenant_id"]) as conn:
        t = await fetch_one(conn, "SELECT name FROM tenant WHERE id = :t", t=found["tenant_id"])
        rows = await fetch_all(conn, "SELECT b.id, b.starts_at, b.ends_at, b.created_at, s.name AS service, r.name AS person, c.first_name, c.last_name, c.phone FROM booking b"
                                     " JOIN service s ON s.id = b.service_id JOIN resource r ON r.id = b.resource_id LEFT JOIN case_file cf ON cf.id = b.case_file_id"
                                     " LEFT JOIN contact c ON c.id = cf.contact_id WHERE b.status = 'confirmed' AND b.starts_at BETWEEN now() - interval '30 days' AND now() + interval '180 days'"
                                     " AND (CAST(:r AS uuid) IS NULL OR b.resource_id = :r) ORDER BY b.starts_at LIMIT 3000", r=found["resource_id"])
    cal = Calendar()
    cal.add("prodid", "-//Veanio//FR")
    cal.add("version", "2.0")
    cal.add("x-wr-calname", f"Veanio, {t['name']}")
    for b in rows:
        e = Event()
        who = f"{b['first_name'] or 'Client'}{' ' + b['last_name'][0] + '.' if b['last_name'] else ''}"
        e.add("uid", f"{b['id']}@veanio.fr")
        e.add("dtstamp", dt.now(timezone.utc))
        e.add("dtstart", b["starts_at"])
        e.add("dtend", b["ends_at"])
        e.add("summary", f"{who}, {b['service']}" + ("" if found["resource_id"] else f" ({b['person'].split()[0]})"))
        if b["phone"]:
            e.add("description", b["phone"])
        cal.add_component(e)
    return Response(cal.to_ical(), media_type="text/calendar; charset=utf-8", headers={"Cache-Control": "private, max-age=600"})
