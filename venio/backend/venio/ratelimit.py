"""Limitation de débit en mémoire (une instance). Remplacée par Redis quand l'API aura plusieurs instances."""
import hmac
import time
from collections import defaultdict

from fastapi import Request

from .config import get_settings
from .errors import api_error

_hits: dict[str, list[float]] = defaultdict(list)


def client_ip(request: Request) -> str:
    """Adresse du visiteur. Derrière le site (proxy Next.js), l'adresse transmise par celui-ci n'est retenue que si
    la requête porte la clé partagée VENIO_PROXY_KEY : un visiteur ne peut donc pas en inventer une pour contourner
    les limites. Sinon, adresse vue par le serveur."""
    key = get_settings().proxy_key
    if key and hmac.compare_digest(request.headers.get("x-venio-proxy-key", ""), key):
        forwarded = request.headers.get("x-venio-client-ip", "").strip()
        if forwarded:
            return forwarded[:64]
    return request.client.host if request.client else "unknown"


def hit(key: str, max_hits: int, per_seconds: int) -> None:
    """Compte une tentative pour une clé quelconque (adresse, compte visé…) ; 429 au-delà du plafond."""
    now = time.monotonic()
    window = [t for t in _hits[key] if now - t < per_seconds]
    if len(window) >= max_hits:
        _hits[key] = window
        raise api_error(429, "rate_limited", "Trop de requêtes, réessayez dans un instant.")
    window.append(now)
    _hits[key] = window


def limit(bucket: str, max_hits: int, per_seconds: int):
    async def dependency(request: Request) -> None:
        hit(f"{bucket}:{client_ip(request)}", max_hits, per_seconds)

    return dependency


def reset() -> None:
    _hits.clear()
