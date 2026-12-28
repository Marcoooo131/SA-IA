"""Vidéos qui marchent dans les métiers de Veanio : dix vidéos repérées, à reprendre à notre façon.

On reprend l'idée et la construction, jamais les images, la musique ni le texte. Trois origines :
- la sélection de départ (migration 0047) ;
- chaque semaine, les vidéos courtes les plus vues du moment, par l'API officielle de YouTube (gratuite, clé à créer) ;
- un lien TikTok, Instagram ou YouTube collé par l'équipe : TikTok et Instagram ne donnent pas accès aux vidéos des autres comptes.

Les règles de YouTube interdisent de garder ses chiffres plus de trente jours sans les relire : une vidéo est relue ou effacée.
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal
from urllib.parse import parse_qs, urlsplit
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from ..errors import api_error
from ..ratelimit import limit
from . import alerts, lots

log = logging.getLogger("venio.trends")
router = APIRouter(prefix="/api/crm/tendances", tags=["back-office"])
viewer, support, admin = (require_staff(r) for r in ("viewer", "support", "admin"))

YT = "https://www.googleapis.com/youtube/v3"
TOP = 10
PER_TRADE = 3                       # de la variété : trois vidéos au plus par métier
RECENT = timedelta(days=90)
KEEP = timedelta(days=28)           # moins que les trente jours permis par YouTube
EVERY = timedelta(days=7)

# Métier : recherche YouTube, et mots qui confirment que la vidéo en parle vraiment.
SEARCHES: dict[str, tuple[str, str]] = {
    "coiffure": ("coiffeur client humour", r"coiff|barbier|barber|salon"),
    "ongles": ("prothésiste ongulaire cliente", r"ongle|ongul|nail|manucure"),
    "artisan": ("artisan plombier électricien client humour", r"artisan|plombi|[ée]lectricien|chantier|ma[çc]on|peintre|menuisier|carreleur"),
    "garage": ("garagiste mécanicien client humour", r"garag|m[ée]cani|m[ée]cano"),
    "menage": ("femme de ménage client humour", r"m[ée]nage|nettoyage"),
    "garde": ("baby-sitter humour parents", r"baby.?sit|nounou|garde d.enfant"),
    "animaux": ("toiletteur chien client humour", r"toilett|dog.?sit|pet.?sit|pension"),
    "tous": ("client rendez-vous retard humour entrepreneur", r"client|rendez.?vous|rdv|entrepreneur"),
}
TRADES = tuple(SEARCHES)

# Ce qui fait marcher la vidéo, d'après son titre. Le premier qui correspond l'emporte ; les idées sont écrites dans web/src/lib/trends.ts.
THEMES: list[tuple[str, str]] = [
    ("lapin", r"\blapin|no.?show|ne vient pas|pas venue?\b|jamais venue?|annul"),
    ("retard", r"retard|\blate\b"),
    ("fermeture", r"fermeture|on ferme|avant de fermer|closing"),
    ("creneau", r"cr[ée]neau|r[ée]serv|rendez.?vous|\brdv\b|disponib|complet|planning|agenda|book"),
    ("reponse", r"t[ée]l[ée]phone|appel|r[ée]pond|message|vocal|\bphone\b|\bcall"),
    ("expert", r"s'y conna[iî]t|expert|conseil du client|ami qui|cousin|beau.?fr[èe]re"),
    ("blague", r"blague|joke|devinette"),
    ("limite", r"d[ée]sagr[ée]able|vir[ée]|insupportable|impoli|relou|refuse|karen"),
    ("personnage", r"parodie|patronn?e?\b|imitation|cam[ée]ra|depuis \d+ ans"),
    ("absurde", r"absurde|sans toucher|bizarre|robot|pigeon"),
]


def theme_of(text: str) -> str:
    return next((name for name, words in THEMES if re.search(words, text, re.I)), "autre")


def trade_of(text: str) -> str:
    return next((name for name, (_, words) in SEARCHES.items() if name != "tous" and re.search(words, text, re.I)), "tous")


async def _http(url: str, **kw: Any) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=15, follow_redirects=False) as c:
        r = await c.get(url, **kw)
        r.raise_for_status()
        return r.json()


# ----------------------------------------------------------------------------- lecture et choix de l'équipe

@router.get("")
async def overview(staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        if not await lots.ready47(conn):
            return {"ready": False, "items": []}
        rows = await fetch_all(conn, "SELECT id, network, url, title, author, trade, theme, views, likes, posted_on, source, status, seen_at FROM social_trend WHERE status <> 'ecartee' AND (source <> 'youtube' OR seen_at > :d)"
                                     " ORDER BY (status = 'gardee') DESC, (source = 'equipe') DESC, (source = 'youtube') DESC, greatest(coalesce(likes, 0), coalesce(views, 0) / 10) DESC, views DESC NULLS LAST, created_at LIMIT 40", d=datetime.now(timezone.utc) - KEEP)
    return {"ready": True, "auto": bool(get_settings().youtube_key), "items": rows[:TOP] + [r for r in rows[TOP:] if r["status"] == "gardee" or r["source"] == "equipe"]}


class LinkIn(BaseModel):
    url: str = Field(min_length=10, max_length=500)
    title: str | None = Field(default=None, max_length=200)
    trade: Literal["tous", "coiffure", "ongles", "artisan", "garage", "menage", "garde", "animaux"] | None = None


def clean_url(raw: str) -> tuple[str, str]:
    """Réseau et adresse de la vidéo, sans ce qui sert à suivre la personne qui a partagé le lien."""
    u = urlsplit(raw.strip())
    host, path = (u.hostname or "").lower().removeprefix("www.").removeprefix("m."), u.path.rstrip("/")
    if u.scheme == "https" and re.fullmatch(r"[\w@.\-/]{2,200}", path):
        if host == "tiktok.com" and "/video/" in path or host in ("vm.tiktok.com", "vt.tiktok.com"):
            return "tiktok", f"https://{'www.' if host == 'tiktok.com' else ''}{host}{path}" + ("" if host == "tiktok.com" else "/")
        if host == "instagram.com" and re.search(r"/(reel|reels|p)/", path + "/"):
            return "instagram", f"https://www.instagram.com{path}/"
        video = path.rsplit("/", 1)[-1] if host == "youtu.be" or path.startswith("/shorts/") else (parse_qs(u.query).get("v") or [""])[0]
        if host in ("youtube.com", "youtu.be") and re.fullmatch(r"[\w-]{11}", video):
            return "youtube", f"https://www.youtube.com/shorts/{video}"
    raise api_error(422, "bad_url", "Collez le lien d'une vidéo TikTok, Instagram ou YouTube.")


@router.post("", status_code=201, dependencies=[Depends(limit("social_trend", 20, 600))])
async def add(body: LinkIn, staff: Staff = Depends(support)) -> dict:
    """Ajoute une vidéo repérée par l'équipe. Titre et auteur viennent de la fiche publique du lien quand elle existe."""
    network, url = clean_url(body.url)
    title, author = " ".join((body.title or "").split()), None
    if network != "instagram":
        try:
            d = await _http("https://www.tiktok.com/oembed" if network == "tiktok" else "https://www.youtube.com/oembed", params={"url": url, "format": "json"})
            title, author = title or " ".join(str(d.get("title") or "").split())[:200], str(d.get("author_name") or "")[:100] or None
        except (httpx.HTTPError, ValueError):
            log.info("fiche publique indisponible (%s)", network)
    if not title:
        raise api_error(422, "no_title", "Le réseau ne donne pas le titre de cette vidéo. Décrivez-la en quelques mots.")
    async with tx(user_id=staff.user_id) as conn:
        await lots.need47(conn)
        row = await fetch_one(conn, "INSERT INTO social_trend (network, url, title, author, trade, theme, source, created_by) VALUES (:n, :u, :t, :a, :m, :h, 'equipe', :by)"
                                    " ON CONFLICT (url) DO UPDATE SET status = 'gardee' RETURNING id", n=network, u=url, t=title[:200], a=author, m=body.trade or trade_of(title), h=theme_of(title), by=staff.user_id)
    return row


class StatusIn(BaseModel):
    status: Literal["nouvelle", "gardee", "ecartee"]


@router.put("/{trend_id}")
async def set_status(trend_id: UUID, body: StatusIn, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await lots.need47(conn)
        if not await fetch_one(conn, "UPDATE social_trend SET status = :s WHERE id = :i RETURNING id", s=body.status, i=trend_id):
            raise api_error(404, "not_found", "Vidéo introuvable.")
    return {"ok": True}


# ----------------------------------------------------------------------------- recherche de la semaine (YouTube)

def seconds(iso: str) -> int:
    """Durée ISO 8601 de YouTube (« PT1M5S ») en secondes."""
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    return sum(int(v or 0) * k for v, k in zip(m.groups(), (86400, 3600, 60, 1))) if m else 0


async def _youtube(path: str, **params: str) -> list[dict[str, Any]]:
    # La clé passe dans l'en-tête : elle n'apparaît dans aucun journal d'adresses.
    return (await _http(f"{YT}/{path}", params=params, headers={"X-Goog-Api-Key": get_settings().youtube_key})).get("items") or []


async def _videos(ids: list[str]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for k in range(0, len(ids), 50):
        out += await _youtube("videos", part="snippet,statistics,contentDetails", id=",".join(ids[k:k + 50]))
    return out


def _row(v: dict[str, Any], trade: str) -> dict[str, Any]:
    s, st = v["snippet"], v.get("statistics") or {}
    title = " ".join(re.sub(r"#\S+", " ", s["title"]).split()) or " ".join(s["title"].split())
    text = f"{s['title']} {s.get('description', '')[:300]} {' '.join(s.get('tags') or [])}"
    return {"url": f"https://www.youtube.com/shorts/{v['id']}", "title": title[:200], "author": str(s.get("channelTitle") or "")[:100] or None, "trade": trade, "theme": theme_of(text),
            "views": int(st.get("viewCount") or 0), "likes": int(st["likeCount"]) if st.get("likeCount") else None, "posted_on": date.fromisoformat(s["publishedAt"][:10])}


def pick(found: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Les dix plus vues, sans laisser un seul métier prendre toute la place."""
    out: list[dict[str, Any]] = []
    for r in sorted(found, key=lambda r: -r["views"]):
        if len(out) < TOP and sum(o["trade"] == r["trade"] for o in out) < PER_TRADE:
            out.append(r)
    return out


async def search() -> list[dict[str, Any]]:
    since, found = (datetime.now(timezone.utc) - RECENT).strftime("%Y-%m-%dT%H:%M:%SZ"), {}
    for trade, (words, proof) in SEARCHES.items():
        hits = await _youtube("search", part="snippet", type="video", order="viewCount", videoDuration="short", publishedAfter=since, regionCode="FR",
                              relevanceLanguage="fr", safeSearch="strict", maxResults="25", q=words)
        for v in await _videos([h["id"]["videoId"] for h in hits if h.get("id", {}).get("videoId")]):
            s = v["snippet"]
            lang = (s.get("defaultAudioLanguage") or s.get("defaultLanguage") or "fr").lower()
            if v["id"] in found or not lang.startswith("fr") or not 3 <= seconds(v.get("contentDetails", {}).get("duration", "")) <= 180:
                continue
            if re.search(proof, f"{s['title']} {' '.join(s.get('tags') or [])}", re.I):
                found[v["id"]] = _row(v, trade)
    return pick(list(found.values()))


async def refresh(actor: UUID) -> int:
    """Remplace la sélection YouTube de la semaine. Les vidéos gardées par l'équipe restent, avec des chiffres relus."""
    top = await search()
    async with tx(user_id=actor) as conn:
        kept = await fetch_all(conn, "SELECT url FROM social_trend WHERE source = 'youtube' AND status = 'gardee'")
    again = {f"https://www.youtube.com/shorts/{v['id']}": v.get("statistics") or {} for v in await _videos([k["url"].rsplit("/", 1)[-1] for k in kept])} if kept else {}
    async with tx(user_id=actor) as conn:
        for url, st in again.items():
            await execute(conn, "UPDATE social_trend SET views = :v, likes = :l, seen_at = now() WHERE url = :u", v=int(st.get("viewCount") or 0), l=int(st["likeCount"]) if st.get("likeCount") else None, u=url)
        for r in top:
            await execute(conn, "INSERT INTO social_trend (network, url, title, author, trade, theme, views, likes, posted_on, source) VALUES ('youtube', :url, :title, :author, :trade, :theme, :views, :likes, :posted_on, 'youtube')"
                                " ON CONFLICT (url) DO UPDATE SET views = EXCLUDED.views, likes = EXCLUDED.likes, title = EXCLUDED.title, seen_at = now() WHERE social_trend.source = 'youtube'", **r)
        # Rien trouvé (panne, quota) : on garde la semaine d'avant, jusqu'à la limite permise.
        await execute(conn, "DELETE FROM social_trend WHERE source = 'youtube' AND (seen_at < :old OR (status = 'nouvelle' AND :any AND NOT url = ANY(:urls)))",
                      old=datetime.now(timezone.utc) - KEEP, any=bool(top), urls=[r["url"] for r in top])
    return len(top)


@router.post("/actualiser", dependencies=[Depends(limit("social_trend_refresh", 4, 3600))])
async def refresh_now(staff: Staff = Depends(admin)) -> dict:
    if not get_settings().youtube_key:
        raise api_error(409, "not_configured", "La clé YouTube n'est pas encore installée.")
    async with tx(user_id=staff.user_id) as conn:
        await lots.need47(conn)
    try:
        return {"found": await refresh(staff.user_id)}
    except httpx.HTTPStatusError as e:
        log.warning("YouTube : HTTP %s", e.response.status_code)
        raise api_error(502, "youtube", "YouTube refuse la clé. Vérifiez qu'elle est bien copiée et que « YouTube Data API v3 » est activée." if e.response.status_code in (400, 403) else "YouTube ne répond pas pour l'instant.") from None
    except (httpx.HTTPError, ValueError, KeyError):
        raise api_error(502, "youtube", "YouTube ne répond pas pour l'instant. Réessayez plus tard.") from None


_last_try = float("-inf")
_running = asyncio.Lock()


async def tick() -> None:
    """Appelé chaque heure : une recherche par semaine, un nouvel essai au bout de six heures en cas de panne."""
    global _last_try
    if not get_settings().youtube_key or _running.locked() or time.monotonic() - _last_try < 6 * 3600:
        return
    async with _running:
        async with tx() as conn:
            actor = (await fetch_one(conn, "SELECT prospect_mail_actor() AS a"))["a"] if await lots.ready47(conn) and await lots.ready43(conn) else None
        if not actor:
            return
        async with tx(user_id=actor) as conn:
            last = (await fetch_one(conn, "SELECT max(seen_at) AS d FROM social_trend WHERE source = 'youtube'"))["d"]
        if last and datetime.now(timezone.utc) - last < EVERY:
            return
        _last_try = time.monotonic()
        try:
            await refresh(actor)
        except (httpx.HTTPError, ValueError, KeyError) as e:
            log.warning("recherche YouTube : %s", type(e).__name__)
        except Exception as e:  # noqa: BLE001
            log.exception("vidéos repérées")
            await alerts.record(e, "vidéos repérées")
