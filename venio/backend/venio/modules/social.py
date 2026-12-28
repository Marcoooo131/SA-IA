"""Réseaux sociaux de Veanio (back-office) : Instagram et TikTok.

Connexion officielle (OAuth), sur les comptes de l'équipe uniquement : profil, publications, statistiques. L'autorisation de
publier sur Instagram est demandée en même temps ; elle ne sert qu'aux publications validées (voir publications.py).
- Instagram : « connexion unifiée » de Meta (Unified Login), la seule proposée aux applications créées depuis fin octobre 2026.
  Compte professionnel, sans page Facebook. Réglages : VENIO_INSTAGRAM_APP_ID / _SECRET (identifiant et clé de l'application Meta)
  et VENIO_INSTAGRAM_CONFIG_ID (la configuration créée dans « API setup with Unified login », qui porte les autorisations).
- TikTok : Login Kit et Display API (VENIO_TIKTOK_CLIENT_KEY / _SECRET).
Sans ces réglages, les chiffres se saisissent à la main : les écrans et la synthèse fonctionnent de la même façon.

Relevé automatique toutes les 6 heures par le worker. Les jetons sont chiffrés et ne sortent jamais du serveur ;
aucun appel extérieur n'est fait pendant une transaction de base de données.
"""
from __future__ import annotations

import logging
import time
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from statistics import median
from typing import Any, Literal
from urllib.parse import urlencode
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Depends, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from ..errors import api_error
from ..ratelimit import limit
from ..security import decrypt_secret, encrypt_secret, signed_token, unsign_token
from . import lots
from .crm import _audit

log = logging.getLogger("venio.social")
logging.getLogger("httpx").setLevel(logging.WARNING)   # ses messages d'information écriraient les adresses complètes, secrets compris
router = APIRouter(prefix="/api/crm/social", tags=["back-office"])
viewer, support, admin = (require_staff(r) for r in ("viewer", "support", "admin"))

Network = Literal["instagram", "tiktok"]
NETWORKS: tuple[Network, ...] = ("instagram", "tiktok")
PURPOSE = "social"
PARIS = ZoneInfo("Europe/Paris")
IG_API = "https://graph.facebook.com/v27.0"
TT = "https://open.tiktokapis.com/v2"
IG_PUBLISH = "instagram_content_publish"
# Une seule adresse de retour, celle enregistrée dans la configuration de Meta : elle renvoie vers le back-office ou l'espace client (voir instagram.py).
IG_RETURN = "/api/public/instagram/retour"
NEVER = 10 * 365 * 86_400   # jeton sans date de fin : dix ans dans la base
TT_SCOPES = "user.info.basic,user.info.profile,user.info.stats,video.list"
METRICS = ("views", "reach", "likes", "comments", "shares")
_state: dict[str, float | bool] = {"ok": False, "checked": float("-inf")}


class SocialError(Exception):
    """Demande refusée. « reconnect » : l'accès a été retiré ou a expiré. « temporary » : un nouvel essai a des chances d'aboutir.
    « sub » : code détaillé d'Instagram (error_subcode)."""

    def __init__(self, message: str, reconnect: bool = False, temporary: bool = False, sub: int | None = None):
        super().__init__(message)
        self.reconnect, self.temporary, self.sub = reconnect, temporary, sub


class NoAccount(SocialError):
    """La personne s'est connectée, mais aucun compte Instagram professionnel n'a été partagé."""


async def ready(conn) -> bool:
    """La migration 0037 est-elle passée ?"""
    if not _state["ok"] and time.monotonic() - float(_state["checked"]) > 60:
        row = await fetch_one(conn, "SELECT to_regclass('social_account') IS NOT NULL AS ok")
        _state.update(ok=bool(row["ok"]), checked=time.monotonic())
    return bool(_state["ok"])


async def need_ready(conn) -> None:
    if not await ready(conn):
        raise api_error(503, "migration_missing", "Le pilotage demande d'abord le script SQL 0037 dans Supabase.")


def configured(network: str) -> bool:
    s = get_settings()
    return bool(s.instagram_app_id and s.instagram_app_secret and s.instagram_config_id) if network == "instagram" else bool(s.tiktok_client_key and s.tiktok_client_secret)


def _base() -> str:
    return get_settings().public_base_url.rstrip("/")


def redirect_uri(network: str) -> str:
    return f"{_base()}{IG_RETURN}" if network == "instagram" else f"{_base()}/api/crm/social/{network}/callback"


def _today() -> date:
    return datetime.now(PARIS).date()


# ----------------------------------------------------------------------------- appels aux réseaux

async def _http(method: str, url: str, **kw: Any) -> httpx.Response:
    """Point unique de sortie vers Instagram et TikTok (remplacé dans les tests)."""
    async with httpx.AsyncClient(timeout=20) as client:
        return await client.request(method, url, **kw)


async def _json(method: str, url: str, what: str, **kw: Any) -> dict[str, Any]:
    try:
        r = await _http(method, url, **kw)
        data = r.json() if r.content else {}
    except (httpx.HTTPError, ValueError) as e:
        log.warning("%s : réponse illisible (%s)", what, type(e).__name__)
        raise SocialError("Le réseau ne répond pas pour l'instant.", temporary=True) from None
    err = data.get("error") if isinstance(data, dict) else None
    code = err.get("code") if isinstance(err, dict) else err
    if r.status_code >= 300 or (code and code != "ok"):
        sub = err.get("error_subcode") if isinstance(err, dict) else None
        # Le code d'erreur aide au diagnostic ; ni jeton ni secret ne sont journalisés.
        log.warning("%s : HTTP %s, code %s, détail %s", what, r.status_code, code, sub)
        lost = r.status_code == 401 or code in (190, "access_token_invalid", "invalid_grant")
        raise SocialError("L'accès a expiré ou a été retiré. Reconnectez le compte." if lost else "Le réseau a refusé la demande.", reconnect=lost,
                          temporary=not lost and (r.status_code >= 500 or r.status_code == 429 or code in (1, 2, 4, 17, 32, 613)), sub=sub if isinstance(sub, int) else None)
    return data


def _int(v: Any) -> int | None:
    return max(0, int(v)) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _bearer(token: str) -> dict[str, dict[str, str]]:
    return {"headers": {"Authorization": f"Bearer {token}"}}


async def _accounts(token: str, rights: dict[str, Any]) -> list[dict[str, str]]:
    """Comptes Instagram partagés. Quand le compte et l'application appartiennent à la même entreprise, Meta rend parfois une liste
    vide : on relit alors les comptes désignés par les autorisations elles-mêmes."""
    try:
        rows = (await _json("GET", f"{IG_API}/me/assigned_instagram_accounts", "Instagram comptes", params={"fields": "id,username", "limit": "50"}, **_bearer(token))).get("data") or []
    except SocialError as e:
        if e.reconnect or e.temporary:
            raise
        rows = []
    if not rows:
        ids = dict.fromkeys(str(i) for g in rights.get("granular_scopes") or [] if str(g.get("scope", "")).startswith("instagram_") for i in g.get("target_ids") or [])
        for i in list(ids)[:10]:
            try:
                rows.append(await _json("GET", f"{IG_API}/{i}", "Instagram compte", params={"fields": "id,username"}, **_bearer(token)))
            except SocialError:
                continue
    return [{"id": str(r["id"])[:100], "username": str(r["username"])[:100]} for r in rows if r.get("id") and r.get("username")]


async def _exchange(network: str, code: str, prefer: tuple[str | None, ...] = ()) -> dict[str, Any]:
    """Code d'autorisation → jeton durable : accès, renouvellement éventuel, durée en secondes.
    « prefer » : identifiant ou nom du compte Instagram à choisir si la personne en partage plusieurs."""
    s = get_settings()
    if network == "instagram":
        t = await _json("GET", f"{IG_API}/oauth/access_token", "Instagram jeton", params={
            "client_id": s.instagram_app_id, "client_secret": s.instagram_app_secret, "redirect_uri": redirect_uri(network), "code": code})
        token = t.get("access_token")
        if not token:
            raise SocialError("Instagram n'a pas donné d'accès.")
        rights = (await _json("GET", f"{IG_API}/debug_token", "Instagram droits", params={"input_token": token}, **_bearer(f"{s.instagram_app_id}|{s.instagram_app_secret}"))).get("data") or {}
        accounts = await _accounts(token, rights)
        if not accounts:
            raise NoAccount("Aucun compte Instagram professionnel n'a été partagé.")
        until = _int(rights.get("expires_at")) or 0
        return {"access": token, "refresh": None, "expires_in": int(t.get("expires_in") or (until - int(time.time()) if until else NEVER)), "user": str(rights.get("user_id") or "")[:100] or None,
                "publish": IG_PUBLISH in (rights.get("scopes") or []), "account": next((a for a in accounts if a["id"] in prefer or a["username"] in prefer), accounts[0])}
    data = await _json("POST", f"{TT}/oauth/token/", "TikTok jeton", data={
        "client_key": s.tiktok_client_key, "client_secret": s.tiktok_client_secret, "code": code, "grant_type": "authorization_code",
        "redirect_uri": redirect_uri(network)})
    if not data.get("access_token"):
        raise SocialError("TikTok n'a pas donné d'accès.")
    return {"access": data["access_token"], "refresh": data.get("refresh_token"), "expires_in": int(data.get("expires_in") or 86_400)}


async def _renew(refresh: str | None) -> dict[str, Any]:
    """TikTok seulement : l'accès Instagram n'a pas de date de fin, ou se redemande à la personne."""
    s = get_settings()
    d = await _json("POST", f"{TT}/oauth/token/", "TikTok renouvellement", data={
        "client_key": s.tiktok_client_key, "client_secret": s.tiktok_client_secret, "grant_type": "refresh_token", "refresh_token": refresh or ""})
    if not d.get("access_token"):
        raise SocialError("L'accès a expiré. Reconnectez le compte.", reconnect=True)
    return {"access": d["access_token"], "refresh": d.get("refresh_token") or refresh, "expires_in": int(d.get("expires_in") or 86_400)}


async def _read_instagram(token: str, days: int, account: str) -> dict[str, Any]:
    auth, root = _bearer(token), f"{IG_API}/{account}"
    me = await _json("GET", root, "Instagram profil", params={"fields": "id,username,followers_count,media_count"}, **auth)
    media = await _json("GET", f"{root}/media", "Instagram publications", **auth, params={
        "limit": "30", "fields": "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count"})
    posts = []
    for m in media.get("data") or []:
        stats: dict[str, Any] = {}
        try:
            ins = await _json("GET", f"{IG_API}/{m['id']}/insights", "Instagram publication", params={"metric": "views,reach,saved,shares"}, **auth)
            stats = {x["name"]: _int(((x.get("values") or [{}])[0]).get("value")) for x in ins.get("data") or []}
        except SocialError as e:
            if e.reconnect:
                raise
        posts.append({"external_id": str(m["id"]), "posted_at": datetime.fromisoformat(m["timestamp"].replace("Z", "+00:00")),
                      "kind": "reel" if m.get("media_product_type") == "REELS" else {"VIDEO": "vidéo", "CAROUSEL_ALBUM": "carrousel"}.get(m.get("media_type", ""), "photo"),
                      "caption": m.get("caption"), "url": m.get("permalink"), "views": stats.get("views"), "reach": stats.get("reach"),
                      "likes": _int(m.get("like_count")), "comments": _int(m.get("comments_count")), "shares": stats.get("shares"), "saves": stats.get("saved")})
    daily: dict[date, dict[str, int | None]] = {}
    for back in range(days):
        d = _today() - timedelta(days=back)
        start = datetime(d.year, d.month, d.day, tzinfo=PARIS)
        try:
            ins = await _json("GET", f"{root}/insights", "Instagram journée", **auth, params={
                "metric": ",".join(METRICS), "period": "day", "metric_type": "total_value",
                "since": str(int(start.timestamp())), "until": str(int((start + timedelta(days=1)).timestamp()) - 1)})
        except SocialError as e:
            if e.reconnect:
                raise
            break
        daily[d] = {x["name"]: _int((x.get("total_value") or {}).get("value")) for x in ins.get("data") or [] if x.get("name") in METRICS}
    return {"external_id": account, "username": me.get("username"), "followers": _int(me.get("followers_count")), "posts": posts, "daily": daily}


async def _read_tiktok(token: str) -> dict[str, Any]:
    head = {"Authorization": f"Bearer {token}"}
    user = ((await _json("GET", f"{TT}/user/info/", "TikTok profil", headers=head,
                         params={"fields": "open_id,display_name,username,follower_count,likes_count,video_count"})).get("data") or {}).get("user") or {}
    posts: list[dict[str, Any]] = []
    cursor = None
    for _ in range(3):   # 60 vidéos les plus récentes
        data = (await _json("POST", f"{TT}/video/list/", "TikTok vidéos", headers=head, json={"max_count": 20, **({"cursor": cursor} if cursor else {})},
                            params={"fields": "id,create_time,title,video_description,share_url,view_count,like_count,comment_count,share_count"})).get("data") or {}
        for v in data.get("videos") or []:
            posts.append({"external_id": str(v["id"]), "posted_at": datetime.fromtimestamp(int(v["create_time"]), timezone.utc), "kind": "vidéo",
                          "caption": v.get("title") or v.get("video_description"), "url": v.get("share_url"), "views": _int(v.get("view_count")), "reach": None,
                          "likes": _int(v.get("like_count")), "comments": _int(v.get("comment_count")), "shares": _int(v.get("share_count")), "saves": None})
        cursor = data.get("cursor")
        if not data.get("has_more") or not cursor:
            break
    return {"external_id": user.get("open_id"), "username": user.get("username") or user.get("display_name"), "followers": _int(user.get("follower_count")), "posts": posts, "daily": None}


# ----------------------------------------------------------------------------- relevé

def gains(old: dict[str, dict[str, Any]], posts: list[dict[str, Any]], since: datetime | None) -> dict[str, int]:
    """Progression depuis le relevé précédent, publication par publication (TikTok ne donne que des totaux).
    Au premier relevé, les anciennes vidéos servent de point de départ et ne comptent pas."""
    out = dict.fromkeys(("views", "likes", "comments", "shares"), 0)
    for p in posts:
        before = old.get(p["external_id"])
        if before is None and (since is None or p["posted_at"] < since):
            continue
        for k in out:
            out[k] += max(0, (p[k] or 0) - ((before or {}).get(k) or 0))
    return out


UPSERT_DAY = ("INSERT INTO social_day (network, day, followers, views, reach, likes, comments, shares, source)"
              " VALUES (:n, :d, :followers, :views, :reach, :likes, :comments, :shares, 'api') ON CONFLICT (network, day) DO UPDATE SET source = 'api', updated_at = now(),"
              " followers = coalesce(excluded.followers, social_day.followers), reach = coalesce(excluded.reach, social_day.reach), ")
REPLACE = ", ".join(f"{k} = coalesce(excluded.{k}, social_day.{k})" for k in ("views", "likes", "comments", "shares"))
ADD = ", ".join(f"{k} = coalesce(social_day.{k}, 0) + coalesce(excluded.{k}, 0)" for k in ("views", "likes", "comments", "shares"))


async def access_for(network: str, actor: UUID) -> tuple[dict[str, Any], str]:
    """Compte relié et jeton d'accès valable, renouvelé si besoin."""
    secret = get_settings().secret_key
    async with tx(user_id=actor) as conn:
        acc = await fetch_one(conn, "SELECT * FROM social_account WHERE network = :n", n=network)
    if not acc:
        raise SocialError("Compte non connecté.", reconnect=True)
    access = decrypt_secret(secret, PURPOSE, acc["access_enc"])
    refresh = decrypt_secret(secret, PURPOSE, acc["refresh_enc"]) if acc["refresh_enc"] else None
    if not access:
        raise SocialError("L'accès enregistré est illisible. Reconnectez le compte.", reconnect=True)
    now = datetime.now(timezone.utc)
    if network == "instagram":
        if acc["expires_at"] <= now or not acc["external_id"]:
            raise SocialError("L'accès a expiré ou a été retiré. Reconnectez le compte.", reconnect=True)
    elif acc["expires_at"] - now < timedelta(minutes=30):   # TikTok : jeton de 24 h
        t = await _renew(refresh)
        access = t["access"]
        # Enregistré aussitôt : TikTok peut changer le jeton de renouvellement à chaque appel.
        async with tx(user_id=actor) as conn:
            await _store_tokens(conn, network, t)
    return acc, access


async def sync(network: str, actor: UUID) -> None:
    """Relit le compte et enregistre les chiffres du jour. SocialError si le réseau refuse."""
    acc, access = await access_for(network, actor)
    data = await _read_instagram(access, 3 if acc["synced_at"] else 28, acc["external_id"]) if network == "instagram" else await _read_tiktok(access)
    async with tx(user_id=actor) as conn:
        old = {r["external_id"]: r for r in await fetch_all(conn, "SELECT external_id, views, likes, comments, shares FROM social_post WHERE network = :n", n=network)}
        empty = dict.fromkeys(METRICS)
        if data["daily"] is None:
            await execute(conn, UPSERT_DAY + ADD, n=network, d=_today(), **{**empty, **gains(old, data["posts"], acc["synced_at"]), "followers": data["followers"]})
        else:
            for d, values in ({_today(): {}} | data["daily"]).items():
                await execute(conn, UPSERT_DAY + REPLACE, n=network, d=d, **{**empty, **values, "followers": data["followers"] if d == _today() else None})
        for p in data["posts"]:
            await execute(
                conn, "INSERT INTO social_post (network, external_id, posted_at, kind, caption, url, views, reach, likes, comments, shares, saves)"
                      " VALUES (:n, :external_id, :posted_at, :kind, :caption, :url, :views, :reach, :likes, :comments, :shares, :saves)"
                      " ON CONFLICT (network, external_id) DO UPDATE SET caption = excluded.caption, url = excluded.url, updated_at = now(), "
                      + ", ".join(f"{k} = coalesce(excluded.{k}, social_post.{k})" for k in (*METRICS, "saves")),
                n=network, **{**p, "caption": (p["caption"] or "")[:500] or None, "url": p["url"] if str(p["url"] or "").startswith("https://") else None})
        await execute(conn, "UPDATE social_account SET username = coalesce(:u, username), external_id = coalesce(:e, external_id), synced_at = now(),"
                            " claimed_at = now(), error = NULL WHERE network = :n", n=network, u=(data["username"] or "")[:100] or None, e=(data["external_id"] or "")[:100] or None)


async def _store_tokens(conn, network: str, t: dict[str, Any]) -> None:
    secret = get_settings().secret_key
    await execute(conn, "UPDATE social_account SET access_enc = :a, refresh_enc = :r, expires_at = :x, refreshed_at = now() WHERE network = :n",
                  n=network, a=encrypt_secret(secret, PURPOSE, t["access"]), r=encrypt_secret(secret, PURPOSE, t["refresh"]) if t["refresh"] else None,
                  x=datetime.now(timezone.utc) + timedelta(seconds=t["expires_in"]))


async def _note_error(network: str, actor: UUID, message: str) -> None:
    async with tx(user_id=actor) as conn:
        await execute(conn, "UPDATE social_account SET error = :e WHERE network = :n", n=network, e=message[:300])


async def run_due() -> int:
    """Appelé par le worker : relève les comptes connectés, au plus toutes les 6 heures."""
    async with tx() as conn:
        due = await fetch_all(conn, "SELECT * FROM social_sync_due()") if await ready(conn) else []
    for d in due:
        try:
            await sync(d["network"], d["actor"])
        except SocialError as e:
            await _note_error(d["network"], d["actor"], str(e))
        except Exception:
            log.exception("relevé %s impossible", d["network"])
            await _note_error(d["network"], d["actor"], "Relevé impossible pour l'instant.")
    return len(due)


# ----------------------------------------------------------------------------- statistiques

def span(rows: list[dict[str, Any]], start: date, end: date) -> dict[str, Any]:
    """Totaux entre deux jours inclus ; abonnés à la fin et progression depuis le dernier relevé d'avant la période."""
    inside = [r for r in rows if start <= r["day"] <= end]
    out: dict[str, Any] = {k: sum(r[k] for r in inside if r[k] is not None) if any(r[k] is not None for r in inside) else None for k in METRICS}
    known = [r for r in rows if r["followers"] is not None and r["day"] <= end]
    before = [r for r in known if r["day"] < start] or [r for r in known if r["day"] >= start][:1]
    out["followers"] = known[-1]["followers"] if known else None
    out["gained"] = known[-1]["followers"] - before[-1]["followers"] if known and before and known[-1]["day"] >= start else None
    return out


def authorize_url(state: str) -> str:
    """Page de connexion de Meta. Les autorisations viennent de la configuration ; « prompt » propose toujours Facebook et Instagram."""
    st = get_settings()
    return "https://www.facebook.com/dialog/oauth?" + urlencode({
        "client_id": st.instagram_app_id, "config_id": st.instagram_config_id, "redirect_uri": redirect_uri("instagram"), "response_type": "code",
        "override_default_response_type": "true", "prompt": "login", "state": state})


def score(p: dict[str, Any]) -> int:
    return p["views"] or 0


def engagement(p: dict[str, Any]) -> float | None:
    """Réactions (j'aime, commentaires, partages, enregistrements) rapportées aux vues."""
    return round(sum(p[k] or 0 for k in ("likes", "comments", "shares", "saves")) / p["views"], 4) if p["views"] else None


SLOTS = ((0, 11, "le matin"), (11, 14, "le midi"), (14, 18, "l'après-midi"), (18, 24, "le soir"))
WEEKDAYS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")


def best_moments(posts: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Moments qui marchent le mieux : médiane des vues, à partir de 8 publications et de 2 par moment."""
    known = [p for p in posts if p["views"]]
    if len(known) < 8:
        return None
    groups: dict[str, dict[Any, list[int]]] = {"day": defaultdict(list), "slot": defaultdict(list)}
    for p in known:
        at = p["posted_at"].astimezone(PARIS)
        groups["day"][WEEKDAYS[at.weekday()]].append(p["views"])
        groups["slot"][next(name for lo, hi, name in SLOTS if lo <= at.hour < hi)].append(p["views"])
    best = {k: max(((median(v), name) for name, v in g.items() if len(v) >= 2), default=(0, None))[1] for k, g in groups.items()}
    return {**best, "posts": len(known)} if best["day"] and best["slot"] else None


async def load(conn, since: date) -> dict[str, dict[str, Any]]:
    days = await fetch_all(conn, "SELECT * FROM social_day WHERE day >= :d ORDER BY day", d=since)
    posts = await fetch_all(conn, "SELECT * FROM social_post WHERE posted_at >= :d ORDER BY posted_at DESC LIMIT 400", d=datetime(since.year, since.month, since.day, tzinfo=PARIS))
    return {n: {"days": [r for r in days if r["network"] == n], "posts": [p for p in posts if p["network"] == n]} for n in NETWORKS}


HANDLES = {"instagram": ("veanio35", "https://www.instagram.com/veanio35"), "tiktok": ("veanio588", "https://www.tiktok.com/@veanio588")}


@router.get("")
async def overview(jours: int = Query(default=28, ge=7, le=180), staff: Staff = Depends(viewer)) -> dict:
    today = _today()
    async with tx(user_id=staff.user_id) as conn:
        if not await ready(conn):
            return {"ready": False, "networks": []}
        accounts = {a["network"]: a for a in await fetch_all(conn, "SELECT * FROM social_account")}
        data = await load(conn, today - timedelta(days=jours * 2 + 7))
    out = []
    for n in NETWORKS:
        acc, days, posts = accounts.get(n), data[n]["days"], data[n]["posts"]
        start = today - timedelta(days=jours - 1)
        first = datetime(start.year, start.month, start.day, tzinfo=PARIS)
        recent = [p for p in posts if p["posted_at"] >= first]
        prev_first = first - timedelta(days=jours)
        out.append({
            "network": n, "configured": configured(n), "connected": bool(acc), "can_publish": bool(acc and acc.get("can_publish")), "handle": acc["username"] if acc and acc["username"] else HANDLES[n][0], "url": HANDLES[n][1],
            "synced_at": acc["synced_at"] if acc else None, "error": acc["error"] if acc else None, "redirect_uri": redirect_uri(n),
            "current": {**span(days, start, today), "posts": len(recent)},
            "previous": {**span(days, start - timedelta(days=jours), start - timedelta(days=1)), "posts": sum(1 for p in posts if prev_first <= p["posted_at"] < first)},
            "days": [{"day": r["day"], **{k: r[k] for k in ("followers", *METRICS)}, "source": r["source"]} for r in days if r["day"] >= start],
            "posts": [{**{k: p[k] for k in ("external_id", "posted_at", "kind", "caption", "url", *METRICS, "saves")}, "engagement": engagement(p)}
                      for p in sorted(recent, key=score, reverse=True)[:20]],
            "best": best_moments(posts),
        })
    return {"ready": True, "today": today, "networks": out}


# ----------------------------------------------------------------------------- connexion

@router.post("/{network}/connect", dependencies=[Depends(limit("social_connect", 20, 600))])
async def connect(network: Network, staff: Staff = Depends(admin)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await need_ready(conn)
    if not configured(network):
        raise api_error(409, "not_configured", "Les identifiants de l'application ne sont pas encore enregistrés sur Render.")
    s = get_settings()
    state = signed_token(s.secret_key, "social-oauth", f"{network}:{staff.user_id}:{int(time.time()) + 900}")
    if network == "instagram":
        url = authorize_url(state)
    else:
        url = "https://www.tiktok.com/v2/auth/authorize/?" + urlencode({
            "client_key": s.tiktok_client_key, "redirect_uri": redirect_uri(network), "response_type": "code", "scope": TT_SCOPES, "state": state})
    return {"url": url}


@router.get("/{network}/callback", dependencies=[Depends(limit("social_callback", 30, 600))])
async def callback(network: Network, code: str = Query(default="", max_length=2000), state: str = Query(default="", max_length=600),
                   error: str = Query(default="", max_length=200), staff: Staff = Depends(admin)) -> RedirectResponse:
    """Retour du réseau. L'état signé doit correspondre au réseau et à la personne connectée."""
    def back(result: str) -> RedirectResponse:
        return RedirectResponse(f"{_base()}/crm/reseaux?reseau={network}&retour={result}", status_code=303)
    if error or not code:
        return back("refuse")
    value = unsign_token(get_settings().secret_key, "social-oauth", state) or ""
    net, _, rest = value.partition(":")
    user, _, until = rest.partition(":")
    if net != network or user != str(staff.user_id) or not until.isdigit() or int(until) < time.time():
        return back("expire")
    if not configured(network):
        return back("erreur")
    try:
        t = await _exchange(network, code.removesuffix("#_"), (HANDLES[network][0],))
    except NoAccount:
        return back("vide")
    except (SocialError, KeyError):
        return back("erreur")
    secret = get_settings().secret_key
    async with tx(user_id=staff.user_id) as conn:
        await need_ready(conn)
        await execute(
            conn, "INSERT INTO social_account (network, access_enc, refresh_enc, expires_at, connected_by) VALUES (:n, :a, :r, :x, :u)"
                  " ON CONFLICT (network) DO UPDATE SET access_enc = excluded.access_enc, refresh_enc = excluded.refresh_enc, expires_at = excluded.expires_at,"
                  " refreshed_at = now(), connected_by = excluded.connected_by, connected_at = now(), error = NULL",
            n=network, a=encrypt_secret(secret, PURPOSE, t["access"]), r=encrypt_secret(secret, PURPOSE, t["refresh"]) if t["refresh"] else None,
            x=datetime.now(timezone.utc) + timedelta(seconds=t["expires_in"]), u=staff.user_id)
        if t.get("account"):
            await execute(conn, "UPDATE social_account SET external_id = :e, username = :n2 WHERE network = :n", e=t["account"]["id"], n2=t["account"]["username"], n=network)
        if await lots.ready46(conn):
            await execute(conn, "UPDATE social_account SET can_publish = :p WHERE network = :n", p=bool(t.get("publish")), n=network)
    await _audit(staff, "social_connect", None, {"network": network})
    try:
        await sync(network, staff.user_id)
    except SocialError as e:
        await _note_error(network, staff.user_id, str(e))
    return back("ok")


@router.post("/{network}/sync", dependencies=[Depends(limit("social_sync", 12, 600))])
async def sync_now(network: Network, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await need_ready(conn)
    try:
        await sync(network, staff.user_id)
    except SocialError as e:
        await _note_error(network, staff.user_id, str(e))
        raise api_error(502, "social_error", str(e)) from None
    return {"ok": True}


@router.delete("/{network}")
async def disconnect(network: Network, staff: Staff = Depends(admin)) -> dict:
    """Oublie l'accès. Les chiffres déjà relevés restent."""
    async with tx(user_id=staff.user_id) as conn:
        await need_ready(conn)
        await execute(conn, "DELETE FROM social_account WHERE network = :n", n=network)
    await _audit(staff, "social_disconnect", None, {"network": network})
    return {"ok": True}


class ManualIn(BaseModel):
    day: date
    followers: int | None = Field(default=None, ge=0, le=1_000_000_000)
    views: int | None = Field(default=None, ge=0, le=1_000_000_000_000)
    likes: int | None = Field(default=None, ge=0, le=1_000_000_000)
    comments: int | None = Field(default=None, ge=0, le=1_000_000_000)
    shares: int | None = Field(default=None, ge=0, le=1_000_000_000)


@router.put("/{network}/releve")
async def manual(network: Network, body: ManualIn, staff: Staff = Depends(support)) -> dict:
    """Relevé saisi à la main, tant que le compte n'est pas relié. Un champ vide garde la valeur déjà connue."""
    if body.day > _today():
        raise api_error(422, "future_day", "Choisissez aujourd'hui ou un jour passé.")
    values = body.model_dump(exclude={"day"})
    if all(v is None for v in values.values()):
        raise api_error(422, "empty", "Indiquez au moins un chiffre.")
    async with tx(user_id=staff.user_id) as conn:
        await need_ready(conn)
        await execute(
            conn, "INSERT INTO social_day (network, day, followers, views, likes, comments, shares, source) VALUES (:n, :d, :followers, :views, :likes, :comments, :shares, 'manual')"
                  " ON CONFLICT (network, day) DO UPDATE SET updated_at = now(), "
                  + ", ".join(f"{k} = coalesce(excluded.{k}, social_day.{k})" for k in values), n=network, d=body.day, **values)
    return {"ok": True}
