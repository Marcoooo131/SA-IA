"""Réponses de l'API en portugais quand l'écran est en portugais (en-tête « X-Veanio-Langue: pt »).

Seuls les textes connus de textes_pt.py sont remplacés, et seulement quand ils correspondent en entier : ce qu'écrivent
les clients et les professionnels n'est jamais modifié. Un écran français ne passe pas par ici.
"""
import json
import re
from collections.abc import Callable
from typing import Any

from .langues import lang_of
from .textes_pt import TEXTES

HEADER = b"x-veanio-langue"
MODELES = [(re.compile("^" + "(.+?)".join(map(re.escape, k.split("*"))) + "$", re.S), v) for k, v in sorted(TEXTES.items(), key=lambda kv: -len(kv[0])) if "*" in k]
LONGUEUR = 400


def texte(s: str) -> str:
    if s in TEXTES:
        return TEXTES[s]
    if len(s) > LONGUEUR or " " not in s:
        return s
    for motif, cible in MODELES:
        if m := motif.match(s):
            parts = iter(texte(g) for g in m.groups())
            return re.sub(r"\*", lambda _: next(parts, ""), cible)
    return s


def pour(tenant: dict | None) -> Callable[[str], str]:
    """Traduit vers la langue de l'entreprise, pour ce qui part vers elle ou ses clients (mail, carte de fidélité, export)."""
    return texte if lang_of(tenant) == "pt" else (lambda s: s)


def valeur(v: Any) -> Any:
    if isinstance(v, str):
        return texte(v)
    if isinstance(v, list):
        return [valeur(x) for x in v]
    if isinstance(v, dict):
        return {k: valeur(x) for k, x in v.items()}
    return v


class Traduction:
    """Couche ASGI : relit la réponse JSON avant de l'envoyer. Fichiers, flux et réponses françaises passent sans être touchés."""

    def __init__(self, app: Any):
        self.app = app

    async def __call__(self, scope: dict, receive: Any, send: Any) -> None:
        if scope["type"] != "http" or dict(scope["headers"]).get(HEADER) != b"pt":
            await self.app(scope, receive, send)
            return
        start: dict | None = None
        body = bytearray()

        async def relay(message: dict) -> None:
            nonlocal start
            if message["type"] == "http.response.start":
                kind = next((v for k, v in message["headers"] if k.lower() == b"content-type"), b"")
                if kind.startswith(b"application/json"):
                    start = message
                    return
            elif message["type"] == "http.response.body" and start is not None:
                body.extend(message.get("body", b""))
                if message.get("more_body"):
                    return
                try:
                    out = json.dumps(valeur(json.loads(bytes(body))), ensure_ascii=False, separators=(",", ":")).encode()
                except ValueError:
                    out = bytes(body)
                headers = [(k, v) for k, v in start["headers"] if k.lower() != b"content-length"]
                await send({**start, "headers": [*headers, (b"content-length", str(len(out)).encode())]})
                await send({"type": "http.response.body", "body": out})
                return
            await send(message)

        await self.app(scope, receive, relay)
