"""Lire le prix d'un produit sur la page d'un fournisseur, sans service payant.

On ne lit que les informations que la boutique publie pour les machines (schema.org, balises « product:price »), jamais un nombre
trouvé au hasard dans la page : mieux vaut pas de prix qu'un prix faux. Le fichier robots.txt du site est respecté.
Récupération sûre : site_reader.fetch (adresses privées refusées, taille et durée limitées).
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from html import unescape
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

from . import site_reader

BOT = "VeanioPrix"
UA = f"Mozilla/5.0 (compatible; {BOT}/1.0; +https://veanio.fr)"
MANUAL = "Notez le prix vous-même."


class PriceError(Exception):
    """Prix illisible : message prêt à afficher."""


@dataclass(frozen=True)
class Found:
    price_cents: int
    name: str | None = None
    available: bool | None = None


class _Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.meta: dict[str, str] = {}
        self.props: dict[str, list[str]] = {}
        self.jsonld: list[str] = []
        self.title = ""
        self._script: list[str] | None = None
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        value = (a.get("content") or a.get("href") or "").strip()
        if tag == "meta" and value:
            self.meta.setdefault((a.get("property") or a.get("name") or "").lower(), value)
        if a.get("itemprop") and value:
            self.props.setdefault(a["itemprop"].lower(), []).append(value)
        if tag == "script" and "ld+json" in a.get("type", "").lower():
            self._script = []
        self._in_title = tag == "title"

    def handle_endtag(self, tag):
        if tag == "script" and self._script is not None:
            self.jsonld.append("".join(self._script))
            self._script = None
        self._in_title = False

    def handle_data(self, data):
        if self._script is not None:
            self._script.append(data)
        elif self._in_title:
            self.title += data


def cents(value: Any) -> int | None:
    """« 12.90 », « 12,90 € », 12.9, « 1 299,00 » ou « 1,299.00 » → centimes."""
    text = re.sub(r"[^\d.,]", "", str(value if value is not None else "")).strip(".,")
    if not text:
        return None
    last = max(text.rfind("."), text.rfind(","))
    if last >= 0 and text[last] == "," and len(text) - last == 4:
        last = -1        # « 1,299 » : séparateur de milliers
    whole, part = (text[:last], text[last + 1:]) if last >= 0 else (text, "")
    out = int(re.sub(r"\D", "", whole) or 0) * 100 + int((part + "00")[:2]) + (1 if len(part) > 2 and part[2] >= "5" else 0)
    return out if 0 < out <= 10_000_000 else None


def _walk(obj: Any):
    if isinstance(obj, dict):
        yield obj
        for v in obj.values():
            yield from _walk(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _walk(v)


def _is(node: Any, *names: str) -> bool:
    kinds = node.get("@type") if isinstance(node, dict) else None
    return any(isinstance(k, str) and k.rsplit("/", 1)[-1] in names for k in (kinds if isinstance(kinds, list) else [kinds]))


def _stock(value: Any) -> bool | None:
    text = str(value or "").lower()
    return False if any(k in text for k in ("outofstock", "soldout", "discontinued", "out of stock")) else True if any(k in text for k in ("instock", "limitedavailability", "in stock", "onlineonly")) else None


def _offers(product: dict[str, Any], base: str) -> list[tuple[int, str, bool | None, str]]:
    """(centimes, devise, disponible, adresse) de chaque offre du produit."""
    out = []
    for o in _walk(product.get("offers")):
        spec = o.get("priceSpecification")
        spec = next((s for s in spec if isinstance(s, dict)), {}) if isinstance(spec, list) else spec if isinstance(spec, dict) else {}
        low, high = cents(o.get("lowPrice")), cents(o.get("highPrice"))
        value = cents(o.get("price")) or (cents(spec.get("price")) if _is(o, "Offer") else None) or (low if low and (high is None or low == high) else None)
        if value and not _is(o, "UnitPriceSpecification", "PriceSpecification", "CompoundPriceSpecification", "OfferShippingDetails", "DeliveryChargeSpecification"):
            url = o.get("url") if isinstance(o.get("url"), str) else ""
            out.append((value, str(o.get("priceCurrency") or spec.get("priceCurrency") or "EUR").upper(), _stock(o.get("availability")), urljoin(base, url) if url else ""))
    return out


def _same(a: str, b: str) -> bool:
    x, y = urlsplit(a), urlsplit(b)
    return (x.hostname or "").removeprefix("www.") == (y.hostname or "").removeprefix("www.") and x.path.rstrip("/") == y.path.rstrip("/") and (x.query == y.query or not x.query)


def analyse(html: str, url: str) -> Found:
    page = _Page()
    try:
        page.feed(html)
        page.close()
    except Exception:  # noqa: BLE001 — page abîmée : on garde ce qui a été lu
        pass
    products = []
    for raw in page.jsonld:
        try:
            data = json.loads(raw.strip().removeprefix("<!--").removesuffix("-->"), strict=False)
        except ValueError:
            continue
        products += [n for n in _walk(data) if _is(n, "Product", "ProductGroup", "IndividualProduct", "ProductModel")]
    name = page.meta.get("og:title") or page.title
    found: list[tuple[int, str, bool | None, str]] = []
    for p in products:
        offers = _offers(p, url)
        for v in p.get("hasVariant") if isinstance(p.get("hasVariant"), list) else []:
            offers += _offers(v, url) if isinstance(v, dict) else []
        if offers:
            found, name = offers, p.get("name") if isinstance(p.get("name"), str) else name
            break       # le premier est celui de la page ; les suivants sont des suggestions
    if len({f[0] for f in found}) > 1:
        exact = [f for f in found if f[3] and _same(f[3], url)]
        if len({f[0] for f in exact}) != 1:
            raise PriceError(f"Cette page affiche plusieurs prix (tailles ou options). {MANUAL}")
        found = exact
    if not found:
        value = next((c for k in ("product:price:amount", "og:price:amount", "product:sale_price:amount") if (c := cents(page.meta.get(k)))), None)
        currency = page.meta.get("product:price:currency") or page.meta.get("og:price:currency") or "EUR"
        if not value:
            marked = {c for v in page.props.get("price", []) if (c := cents(v))}
            value, currency = (marked.pop() if len(marked) == 1 else None), next(iter(page.props.get("pricecurrency", [])), "EUR")
        if value:
            found = [(value, currency.upper(), _stock(page.meta.get("product:availability") or page.meta.get("og:availability") or next(iter(page.props.get("availability", [])), None)), "")]
    if not found:
        raise PriceError(f"Le prix n'est pas lisible sur cette page (il faut peut-être être connecté). {MANUAL}")
    if found[0][1] not in ("EUR", "€"):
        raise PriceError(f"Ce prix n'est pas en euros ({found[0][1][:3]}). {MANUAL}")
    name = " ".join(unescape(name or "").split())
    return Found(found[0][0], name[:100] or None, next((f[2] for f in found if f[2] is not None), None))


def check_url(url: str) -> str:
    try:
        clean = site_reader._check_url(url)
    except (site_reader.ReadError, ValueError) as e:
        raise PriceError(str(e) if isinstance(e, site_reader.ReadError) else "Ce lien n'est pas valable.") from None
    if len(clean) > 1000:
        raise PriceError("Ce lien est trop long. Copiez l'adresse de la page du produit.")
    return clean


async def _allowed(url: str) -> bool:
    u = urlsplit(url)
    try:
        _, text = await site_reader.fetch(f"{u.scheme}://{u.netloc}/robots.txt", kinds=("text/plain",), ua=UA)
    except (site_reader.ReadError, UnicodeError, ValueError, LookupError):
        return True      # pas de règles publiées
    rules = RobotFileParser()
    rules.parse(text.splitlines())
    return rules.can_fetch(BOT, url)


async def read(url: str) -> Found:
    """Prix affiché sur la page. PriceError, avec un message clair, si le site ne se laisse pas lire."""
    url = check_url(url)
    if not await _allowed(url):
        raise PriceError(f"Ce site n'accepte pas la lecture automatique. {MANUAL}")
    try:
        final, html = await site_reader.fetch(url, ua=UA)
    except (site_reader.ReadError, UnicodeError, ValueError, LookupError):
        raise PriceError(f"Ce site ne se laisse pas lire, ou la page n'existe plus. {MANUAL}") from None
    return analyse(html, final)


def supplier_name(url: str) -> str:
    """« https://www.ma-boutique.fr/… » → « Ma Boutique »."""
    host = (urlsplit(url).hostname or "").removeprefix("www.")
    parts = host.split(".")
    core = parts[-3] if len(parts) > 2 and len(parts[-2]) <= 3 else parts[-2] if len(parts) > 1 else host
    return " ".join(w.capitalize() for w in core.replace("_", "-").split("-") if w)[:80] or "Fournisseur"
