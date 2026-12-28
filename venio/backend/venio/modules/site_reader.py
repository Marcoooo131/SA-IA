"""Lecture de la page publique d'un pro (son site, sa page de réservation) pour préparer une démo personnalisée.

Récupère, quand la page les affiche : nom, logo, couleur, adresse, prestations (nom, durée, prix).
Sécurité : http(s) seulement, ports 80/443, adresses privées refusées (aussi après redirection), 2 Mo et 8 s au plus.
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import re
import socket
from html import unescape
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

MAX_BYTES = 2_000_000
TIMEOUT = 8.0
MAX_SERVICES = 8
UA = "Mozilla/5.0 (compatible; VeanioDemo/1.0; +https://veanio.fr)"


class ReadError(Exception):
    """Page illisible : message prêt à afficher au vendeur."""


# ----------------------------------------------------------------------------- récupération sûre

def _check_url(url: str) -> str:
    u = urlparse(url.strip())
    if u.scheme not in ("http", "https") or not u.hostname:
        raise ReadError("Collez un lien complet, qui commence par https://")
    if u.port not in (None, 80, 443):
        raise ReadError("Ce lien n'est pas accepté.")
    return u.geturl()


async def _host_is_public(host: str) -> bool:
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except OSError:
        return False
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global or ip.is_multicast:
            return False
    return bool(infos)


async def fetch(url: str, *, kinds: tuple[str, ...] = ("html",), ua: str = UA) -> tuple[str, str]:
    """Renvoie (url finale, contenu). Suit au plus 3 redirections, chacune revérifiée."""
    current = _check_url(url)
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": ua, "Accept-Language": "fr-FR,fr;q=0.9"}) as client:
        for _ in range(4):
            host = urlparse(current).hostname or ""
            if not await _host_is_public(host):
                raise ReadError("Ce site est introuvable. Vérifiez le lien.")
            try:
                async with client.stream("GET", current) as r:
                    if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("location"):
                        current = _check_url(urljoin(current, r.headers["location"]))
                        continue
                    if r.status_code >= 400:
                        raise ReadError("Le site refuse la lecture de cette page. Complétez la démo à la main.")
                    if not any(k in r.headers.get("content-type", "html") for k in kinds):
                        raise ReadError("Ce lien n'est pas une page web.")
                    body = bytearray()
                    async for chunk in r.aiter_bytes():
                        body += chunk
                        if len(body) > MAX_BYTES:
                            break
                    return current, body.decode(r.encoding or "utf-8", errors="replace")
            except httpx.HTTPError as exc:
                raise ReadError("Le site ne répond pas. Réessayez ou complétez la démo à la main.") from exc
    raise ReadError("Trop de redirections sur ce lien.")


# ----------------------------------------------------------------------------- analyse

BLOCKS = {"p", "div", "li", "br", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "td", "th", "section", "article",
          "span", "a", "button", "dt", "dd", "label"}
SKIP = {"script", "style", "noscript", "svg", "template", "head"}


class _Parser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.meta: dict[str, str] = {}
        self.icons: list[tuple[str, str]] = []
        self.title = ""
        self.jsonld: list[str] = []
        self.lines: list[str] = []
        self._buf: list[str] = []
        self._skip = 0
        self._in_title = False
        self._in_jsonld = False

    def _flush(self) -> None:
        text = " ".join("".join(self._buf).split())
        if text:
            self.lines.append(text)
        self._buf = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "meta":
            key = (a.get("property") or a.get("name") or a.get("itemprop") or "").lower()
            if key and a.get("content") and key not in self.meta:
                self.meta[key] = a["content"].strip()
        elif tag == "link" and "icon" in a.get("rel", "").lower() and a.get("href"):
            self.icons.append((a.get("rel", "").lower(), a["href"]))
        elif tag == "title":
            self._in_title = True
        elif tag == "script" and "ld+json" in a.get("type", "").lower():
            self._in_jsonld = True
            self._buf_json: list[str] = []
        if tag in SKIP and not self._in_jsonld:
            self._skip += 1
        if tag in BLOCKS:
            self._flush()

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag == "script" and self._in_jsonld:
            self.jsonld.append("".join(self._buf_json))
            self._in_jsonld = False
            return
        if tag in SKIP and self._skip:
            self._skip -= 1
        if tag in BLOCKS:
            self._flush()

    def handle_data(self, data):
        if self._in_jsonld:
            self._buf_json.append(data)
        elif self._in_title:
            self.title += data
        elif not self._skip:
            self._buf.append(data)


PRICE = re.compile(r"(?:(?:à partir de|dès|de)\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\s?(?:€|eur\b|euros?\b)", re.I)
DURATION = re.compile(r"^(?:(\d{1,2})\s?h(?:\s?(\d{1,2}))?(?:\s?min)?|(\d{1,3})\s?min(?:utes?)?)$", re.I)
NOISE = re.compile(r"(avis|réserver|prendre rdv|offrir|panier|connexion|cookies|€|^\d|choisir|voir plus|ajouter)", re.I)
SITE_SUFFIX = re.compile(r"\s*[|\-–—·:]\s*(planity|fresha|treatwell|accueil|home|site officiel|salon de coiffure.*|.*réservez.*)$", re.I)


def _duration(text: str) -> int | None:
    m = DURATION.match(text.strip())
    if not m:
        return None
    if m.group(3):
        return int(m.group(3))
    return int(m.group(1)) * 60 + int(m.group(2) or 0)


def _cents(text: str) -> tuple[int | None, bool]:
    m = PRICE.search(text)
    if not m:
        return None, False
    value = float(m.group(1).replace(",", "."))
    return (int(round(value * 100)) if 0 < value < 5000 else None), bool(re.search(r"partir|dès|^de\s", text, re.I))


def _walk(obj: Any):
    if isinstance(obj, dict):
        yield obj
        for v in obj.values():
            yield from _walk(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _walk(v)


def _clean_name(name: str) -> str:
    name = SITE_SUFFIX.sub("", unescape(name or "")).strip(" -|·")
    return " ".join(name.split())[:60]


def _color(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip()
    if re.fullmatch(r"#[0-9a-fA-F]{3}", v):
        v = "#" + "".join(c * 2 for c in v[1:])
    return v.lower() if re.fullmatch(r"#[0-9a-fA-F]{6}", v) and v.lower() not in ("#ffffff", "#000000") else None


def analyse(html: str, base_url: str) -> dict[str, Any]:
    p = _Parser()
    try:
        p.feed(html)
        p.close()
    except Exception:  # HTML très abîmé : on garde ce qui a été lu
        pass
    p._flush()

    name = address = logo = None
    services: list[dict[str, Any]] = []
    for raw in p.jsonld:
        try:
            data = json.loads(raw.strip())
        except ValueError:
            continue
        for node in _walk(data):
            types = node.get("@type")
            types = types if isinstance(types, list) else [types]
            business = any(isinstance(t, str) and (t.endswith("Business") or t.endswith("Salon") or t in
                           ("Organization", "HairSalon", "BeautySalon", "DaySpa", "ChildCare", "LocalBusiness", "HealthAndBeautyBusiness"))
                           for t in types)
            if business and not name and isinstance(node.get("name"), str):
                name = node["name"]
            if business and not logo:
                lg = node.get("logo") or node.get("image")
                lg = lg[0] if isinstance(lg, list) and lg else lg
                logo = lg.get("url") if isinstance(lg, dict) else lg if isinstance(lg, str) else None
            if business and not address and isinstance(node.get("address"), dict):
                a = node["address"]
                address = ", ".join(x for x in (a.get("streetAddress"), " ".join(filter(None, (a.get("postalCode"), a.get("addressLocality"))))) if x)
            if "Offer" in types or "Service" in types:
                item = node.get("itemOffered") if isinstance(node.get("itemOffered"), dict) else node
                sname = item.get("name") if isinstance(item, dict) else None
                if isinstance(sname, str) and 2 <= len(sname) <= 60:
                    price, spec = node.get("price"), node.get("priceSpecification")
                    if price in (None, "") and isinstance(spec, dict):
                        price = spec.get("price")
                    try:
                        cents = int(round(float(str(price).replace(",", ".")) * 100)) if price not in (None, "") else None
                    except ValueError:
                        cents = None
                    services.append({"name": sname.strip(), "duration_min": None, "price_cents": cents, "price_from": False})

    if not services:   # Pages type « Coupe femme / 45min / 35 € » : on lit le texte visible dans l'ordre.
        lines = [ln for ln in p.lines if len(ln) <= 90]
        for i, line in enumerate(lines):
            cents, from_ = _cents(line)
            if cents is None or len(line) > 40:
                continue
            duration, label = None, None
            for back in range(1, 4):
                if i - back < 0:
                    break
                prev = lines[i - back].lstrip("•·- ").strip()
                d = _duration(prev)
                if d and duration is None:
                    duration = d
                    continue
                if not NOISE.search(prev) and 3 <= len(prev) <= 60 and _duration(prev) is None:
                    label = prev
                    break
            if label:
                services.append({"name": label, "duration_min": duration, "price_cents": cents, "price_from": from_})

    seen: set[str] = set()
    unique = []
    for s in services:
        key = s["name"].lower()
        if key not in seen:
            seen.add(key)
            unique.append(s)
        if len(unique) >= MAX_SERVICES:
            break

    name = name or p.meta.get("og:site_name") or p.meta.get("og:title") or p.title
    if not logo:
        icons = sorted(p.icons, key=lambda x: ("apple-touch-icon" not in x[0], x[0]))
        logo = p.meta.get("og:image") or (icons[0][1] if icons else None)
    logo = urljoin(base_url, logo) if logo else None
    return {
        "business_name": _clean_name(name or ""),
        "logo_url": logo if logo and logo.startswith("https://") and len(logo) <= 500 else None,
        "color": _color(p.meta.get("theme-color") or p.meta.get("msapplication-tilecolor")),
        "address": (address or "")[:160] or None,
        "services": unique,
    }


async def read(url: str) -> dict[str, Any]:
    final, html = await fetch(url)
    out = analyse(html, final)
    out["source_url"] = final[:500]
    return out
