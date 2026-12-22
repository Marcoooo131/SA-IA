"""Lien de réservation sur la fiche d'établissement Google.

- Bouton guidé : toujours disponible, l'entreprise colle elle-même son lien (aucun échange avec Google ici).
- Bouton automatique : l'entreprise autorise Veanio (OAuth, portée business.manage), choisit sa fiche, et Veanio y
  publie le lien (API « My Business Place Actions »). Réservé aux projets Google Cloud acceptés par Google :
  voir VENIO_GOOGLE_CLIENT_ID, VENIO_GOOGLE_CLIENT_SECRET et VENIO_GOOGLE_BUSINESS_OPEN.

Le jeton Google est chiffré avant d'être stocké, et n'est jamais renvoyé à l'interface. Aucun appel à Google n'est
fait pendant une transaction de base de données.
"""
from __future__ import annotations

import logging
import re
import time
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, Staff, current_auth, require_role, require_staff, staff_role_for
from ..errors import api_error
from ..ratelimit import limit
from ..security import decrypt_secret, encrypt_secret, signed_token, unsign_token
from .privacy import audit

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/google-business", tags=["fiche Google"])
crm_router = APIRouter(prefix="/api/crm/google", tags=["back-office"])
admin = require_role("admin")

SCOPE = "https://www.googleapis.com/auth/business.manage"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
LOCATIONS_URL = "https://mybusinessbusinessinformation.googleapis.com/v1/accounts/-/locations"
ACTIONS_URL = "https://mybusinessplaceactions.googleapis.com/v1"
ACTION_TYPE = "APPOINTMENT"
PURPOSE = "google-business"
STATE_SECONDS = 900
LOCATION_RE = re.compile(r"^locations/[A-Za-z0-9_-]{1,120}$")
LINK_RE = re.compile(r"^locations/[A-Za-z0-9_-]{1,120}/placeActionLinks/[A-Za-z0-9_-]{1,160}$")


# ----------------------------------------------------------------------------- réglages

def configured() -> bool:
    s = get_settings()
    return bool(s.google_client_id and s.google_client_secret)


def _base() -> str:
    return get_settings().public_base_url.rstrip("/")


def redirect_uri() -> str:
    return f"{_base()}/api/google-business/callback"


def booking_link(slug: str) -> str:
    """Lien publié sur Google : le marqueur permet de compter les rendez-vous venus de la fiche."""
    return f"{_base()}/r/{slug}?utm_source=google&utm_medium=fiche"


async def _table_ready(conn) -> bool:
    return (await fetch_one(conn, "SELECT to_regclass('google_business_link') IS NOT NULL AS ok"))["ok"]


async def _available(conn, auth: Auth) -> bool:
    if not configured() or not await _table_ready(conn):
        return False
    return get_settings().google_business_open or bool(await staff_role_for(conn, auth.user_id, auth.email))


async def _require_available(auth: Auth) -> None:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ok = await _available(conn, auth)
    if not ok:
        raise api_error(409, "google_unavailable", "La publication automatique n'est pas encore ouverte : utilisez le bouton guidé.")


# ----------------------------------------------------------------------------- échanges avec Google

async def _google(method: str, url: str, **kw: Any) -> httpx.Response:
    """Point unique de sortie vers Google (remplacé dans les tests)."""
    async with httpx.AsyncClient(timeout=15) as client:
        return await client.request(method, url, **kw)


async def _call(method: str, url: str, **kw: Any) -> httpx.Response:
    try:
        return await _google(method, url, **kw)
    except httpx.HTTPError as e:
        log.warning("Google injoignable (%s)", type(e).__name__)
        raise api_error(502, "google_unreachable", "Google ne répond pas pour l'instant. Réessayez dans quelques minutes.") from None


def _check(r: httpx.Response, what: str) -> dict:
    if r.status_code < 300:
        return r.json() if r.content else {}
    try:
        err = r.json().get("error") or {}
    except ValueError:
        err = {}
    status = err.get("status") if isinstance(err, dict) else None
    # Le message de Google aide au diagnostic ; il ne contient ni jeton ni donnée de client final.
    log.warning("Google Business %s : HTTP %s %s %s", what, r.status_code, status, str(err.get("message", ""))[:300] if isinstance(err, dict) else "")
    if r.status_code == 401:
        raise api_error(409, "google_reconnect", "Google demande de vous reconnecter.")
    if r.status_code == 403:
        raise api_error(409, "google_forbidden", "Google refuse l'accès à cette fiche. Vérifiez que ce compte Google en est propriétaire ou gestionnaire.")
    if r.status_code == 429:
        raise api_error(429, "google_busy", "Google limite les demandes pour l'instant. Réessayez dans quelques minutes.")
    if r.status_code == 400:
        raise api_error(409, "google_refused", "Google n'accepte pas de lien de rendez-vous sur cette fiche (la catégorie ne le permet pas toujours)."
                                               " Utilisez le champ « Site web » de votre fiche.")
    raise api_error(502, "google_error", "Google a renvoyé une erreur. Réessayez plus tard ou utilisez le bouton guidé.")


async def _row(auth: Auth) -> dict | None:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return await fetch_one(conn, "SELECT * FROM google_business_link") if await _table_ready(conn) else None


async def _forget(auth: Auth) -> None:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await execute(conn, "DELETE FROM google_business_link WHERE tenant_id = :t", t=auth.tenant_id)


async def _access(auth: Auth) -> tuple[dict, dict[str, str]]:
    """Ligne de connexion et en-tête d'autorisation (jeton d'accès court, jamais stocké)."""
    row = await _row(auth)
    if not row:
        raise api_error(409, "google_reconnect", "Connectez d'abord votre compte Google.")
    s = get_settings()
    refresh = decrypt_secret(s.secret_key, PURPOSE, row["refresh_token_enc"])
    if refresh:
        r = await _call("POST", TOKEN_URL, data={"client_id": s.google_client_id, "client_secret": s.google_client_secret,
                                                 "grant_type": "refresh_token", "refresh_token": refresh})
        if r.status_code == 200:
            return row, {"Authorization": f"Bearer {r.json()['access_token']}"}
        try:
            reason = r.json().get("error")
        except ValueError:
            reason = None
        if reason != "invalid_grant":
            log.warning("Jeton Google refusé : HTTP %s %s", r.status_code, reason)
            raise api_error(502, "google_error", "Google a renvoyé une erreur. Réessayez plus tard.")
    # Accès retiré par le pro dans son compte Google, expiré, ou illisible : la connexion est à refaire.
    await _forget(auth)
    raise api_error(409, "google_reconnect", "L'accès à votre compte Google a expiré. Reconnectez-vous.")


async def _locations(headers: dict[str, str]) -> list[dict]:
    out: list[dict] = []
    token = None
    for _ in range(5):   # 500 fiches au plus
        params = {"readMask": "name,title,storefrontAddress", "pageSize": "100", "orderBy": "title"}
        if token:
            params["pageToken"] = token
        data = _check(await _call("GET", LOCATIONS_URL, params=params, headers=headers), "liste des fiches")
        for loc in data.get("locations") or []:
            if not LOCATION_RE.match(loc.get("name") or ""):
                continue
            a = loc.get("storefrontAddress") or {}
            line = ", ".join(x for x in [*(a.get("addressLines") or []), " ".join(filter(None, [a.get("postalCode"), a.get("locality")]))] if x)
            out.append({"name": loc["name"], "title": loc.get("title") or "Fiche sans nom", "address": line or None})
        token = data.get("nextPageToken")
        if not token:
            break
    return out


# ----------------------------------------------------------------------------- espace pro

@router.get("")
async def status(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        tenant = await fetch_one(conn, "SELECT slug FROM tenant WHERE id = :t", t=auth.tenant_id)
        available = await _available(conn, auth)
        row = await fetch_one(conn, "SELECT location_title, link_uri, published_at, connected_at FROM google_business_link") if available else None
        n = await fetch_one(conn, "SELECT count(*) AS n FROM booking b JOIN case_file c ON c.id = b.case_file_id"
                                  " WHERE b.status <> 'cancelled' AND c.source->>'utm_source' = 'google'")
    return {"link": booking_link(tenant["slug"]), "available": available, "connected": bool(row),
            "location_title": row["location_title"] if row else None,
            "published_at": row["published_at"] if row else None, "bookings": n["n"]}


@router.post("/connect", dependencies=[Depends(limit("google_connect", 20, 600))])
async def connect(auth: Auth = Depends(admin)) -> dict:
    await _require_available(auth)
    state = signed_token(get_settings().secret_key, "google-oauth", f"{auth.tenant_id}:{auth.user_id}:{int(time.time()) + STATE_SECONDS}")
    return {"url": f"{AUTH_URL}?" + urlencode({
        "client_id": get_settings().google_client_id, "redirect_uri": redirect_uri(), "response_type": "code",
        "scope": SCOPE, "access_type": "offline", "prompt": "consent select_account", "state": state})}


def _back(result: str) -> RedirectResponse:
    return RedirectResponse(f"{_base()}/app/ma-page?etape=partager&google={result}", status_code=303)


@router.get("/callback", dependencies=[Depends(limit("google_callback", 30, 600))])
async def callback(code: str = Query(default="", max_length=2000), state: str = Query(default="", max_length=600),
                   error: str = Query(default="", max_length=200), scope: str = Query(default="", max_length=2000),
                   auth: Auth = Depends(admin)) -> RedirectResponse:
    """Retour de Google. L'état signé doit correspondre à la personne et à l'espace de la session en cours."""
    if error:
        return _back("refuse")
    value = unsign_token(get_settings().secret_key, "google-oauth", state)
    tenant, _, rest = (value or "").partition(":")
    user, _, until = rest.partition(":")
    if not value or tenant != str(auth.tenant_id) or user != str(auth.user_id) or not until.isdigit() or int(until) < time.time():
        return _back("expire")
    await _require_available(auth)
    if SCOPE not in scope.split():   # case « gérer vos fiches » décochée sur l'écran de Google
        return _back("droits")
    s = get_settings()
    try:
        r = await _google("POST", TOKEN_URL, data={"client_id": s.google_client_id, "client_secret": s.google_client_secret, "code": code,
                                                   "grant_type": "authorization_code", "redirect_uri": redirect_uri()})
        refresh = r.json().get("refresh_token") if r.status_code == 200 else None
    except (httpx.HTTPError, ValueError):
        refresh = None
    if not refresh:
        return _back("erreur")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await execute(
            conn, "INSERT INTO google_business_link (tenant_id, refresh_token_enc, connected_by) VALUES (:t, :r, :u)"
                  " ON CONFLICT (tenant_id) DO UPDATE SET refresh_token_enc = excluded.refresh_token_enc,"
                  " connected_by = excluded.connected_by, connected_at = now()",
            t=auth.tenant_id, r=encrypt_secret(s.secret_key, PURPOSE, refresh), u=auth.user_id)
        await audit(conn, auth, "google.connect")
    return _back("ok")


@router.get("/locations", dependencies=[Depends(limit("google_locations", 30, 600))])
async def locations(auth: Auth = Depends(admin)) -> dict:
    await _require_available(auth)
    row, headers = await _access(auth)
    return {"locations": await _locations(headers), "selected": row["location_name"]}


class PublishIn(BaseModel):
    location: str = Field(max_length=200)


@router.post("/publish", dependencies=[Depends(limit("google_publish", 20, 600))])
async def publish(body: PublishIn, auth: Auth = Depends(admin)) -> dict:
    await _require_available(auth)
    row, headers = await _access(auth)
    chosen = next((x for x in await _locations(headers) if x["name"] == body.location), None)
    if not chosen:
        raise api_error(404, "location_not_found", "Cette fiche n'est pas gérée par votre compte Google.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        slug = (await fetch_one(conn, "SELECT slug FROM tenant WHERE id = :t", t=auth.tenant_id))["slug"]
    uri = booking_link(slug)

    base = f"{ACTIONS_URL}/{chosen['name']}/placeActionLinks"
    existing = _check(await _call("GET", base, params={"pageSize": "100"}, headers=headers), "liens existants").get("placeActionLinks") or []
    mine = [x for x in existing if x.get("placeActionType") == ACTION_TYPE and str(x.get("uri", "")).startswith(f"{_base()}/r/")]
    if mine:   # déjà publié (par Veanio ou collé à la main) : on met à jour, sans jamais créer de doublon
        name = mine[0]["name"]
        _check(await _call("PATCH", f"{ACTIONS_URL}/{name}", params={"updateMask": "uri,isPreferred"},
                           json={"name": name, "uri": uri, "placeActionType": ACTION_TYPE, "isPreferred": True}, headers=headers), "mise à jour")
    else:
        name = _check(await _call("POST", base, json={"uri": uri, "placeActionType": ACTION_TYPE, "isPreferred": True}, headers=headers),
                      "publication").get("name")
    # Changement de fiche : l'ancien lien est retiré de la précédente (sans bloquer si elle n'est plus accessible).
    if row["link_name"] and row["location_name"] != chosen["name"]:
        await _delete_link(row["link_name"], headers)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await execute(conn, "UPDATE google_business_link SET location_name = :l, location_title = :ti, link_name = :n, link_uri = :u,"
                            " published_at = now() WHERE tenant_id = :t",
                      l=chosen["name"], ti=chosen["title"][:300], n=name, u=uri, t=auth.tenant_id)
        await audit(conn, auth, "google.publish", chosen["title"][:200])
    return await status(auth)


async def _delete_link(name: str, headers: dict[str, str]) -> bool:
    if not LINK_RE.match(name or ""):
        return False
    r = await _call("DELETE", f"{ACTIONS_URL}/{name}", headers=headers)
    return r.status_code < 300 or r.status_code == 404


@router.delete("/publish")
async def unpublish(auth: Auth = Depends(admin)) -> dict:
    row, headers = await _access(auth)
    if row["link_name"] and not await _delete_link(row["link_name"], headers):
        raise api_error(502, "google_error", "Google n'a pas pu retirer le lien. Réessayez, ou retirez-le depuis votre fiche.")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await execute(conn, "UPDATE google_business_link SET link_name = NULL, link_uri = NULL, published_at = NULL WHERE tenant_id = :t", t=auth.tenant_id)
        await audit(conn, auth, "google.unpublish", row["location_title"])
    return await status(auth)


@router.delete("")
async def disconnect(auth: Auth = Depends(admin)) -> dict:
    """Retire l'accès de Veanio au compte Google. Le lien déjà publié reste sur la fiche."""
    row = await _row(auth)
    if row:
        refresh = decrypt_secret(get_settings().secret_key, PURPOSE, row["refresh_token_enc"])
        if refresh:
            try:
                await _google("POST", REVOKE_URL, data={"token": refresh})
            except httpx.HTTPError:
                log.warning("Révocation Google impossible : accès supprimé côté Veanio uniquement")
        await _forget(auth)
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            await audit(conn, auth, "google.disconnect")
    return await status(auth)


# ----------------------------------------------------------------------------- back-office

# Une adresse où le client se rend est indispensable au programme partenaire : le lien doit pointer vers un lieu
# retrouvé sur Google Maps. Les métiers sans fiche avec adresse restent couverts par les deux boutons ci-dessus.
def _missing(m: dict) -> list[str]:
    return [label for ok, label in [(m["address"], "adresse"), (m["postal_code"], "code postal"), (m["city"], "ville"),
                                    (m["phone"], "téléphone"), (m["services"], "prestations")] if not ok]


@crm_router.get("")
async def overview(staff: Staff = Depends(require_staff("viewer"))) -> dict:
    s = get_settings()
    async with tx(user_id=staff.user_id) as conn:
        ready = await _table_ready(conn)
        rows = await fetch_all(conn, "SELECT * FROM crm_google_merchants()") if ready else []
    return {"migration": ready, "configured": configured(), "open": s.google_business_open, "redirect_uri": redirect_uri(),
            "merchants": [{**r, "id": str(r["id"]), "missing": _missing(r)} for r in rows]}
