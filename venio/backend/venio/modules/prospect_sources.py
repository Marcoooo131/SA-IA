"""Où trouver l'adresse mail d'une entreprise : ce qu'elle publie elle-même, rien d'autre.

1. Liste des entreprises RGE de l'ADEME (Licence Ouverte) : artisans du bâtiment, avec leur SIRET.
2. OpenStreetMap (données ouvertes, licence ODbL) : adresse mail et site des commerces et artisans d'un secteur.
3. Le site de l'entreprise : page d'accueil, contact et mentions légales (3 pages au plus).

Limites voulues : le fichier robots.txt est respecté, une adresse masquée contre les robots n'est pas décodée, un site
qui refuse le démarchage est laissé de côté, et une adresse n'est jamais devinée.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx

from . import site_reader

log = logging.getLogger("venio.prospect_sources")
# OpenStreetMap, extrait mensuel des commerces et artisans de France (Opendatasoft, licence ODbL). Les serveurs Overpass ne
# conviennent pas : le principal refuse les hébergeurs et l'usage commercial, l'autre est souvent saturé.
OSM_URL = "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/osm-france-shop-craft-office/records"
RGE_URL = "https://data.ademe.fr/data-fair/api/v1/datasets/liste-des-entreprises-rge-2/lines"
RGE_PAGE = "https://data.ademe.fr/datasets/liste-des-entreprises-rge-2"
RGE_TRADES = {"plombier", "electricien", "menuisier", "peintre", "macon", "platrier", "carreleur", "couvreur"}
PAUSES = (20, 60)   # secondes avant le 2e puis le 3e essai
UA = "Veanio-backoffice/1.0 (+https://veanio.fr; veniopro.contact@gmail.com)"

EMAIL = re.compile(r"(?<![\w.+-])[A-Za-z0-9][\w.+-]{0,63}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,10}(?![\w-])")
MAILTO = re.compile(r"""mailto:([^"'?>\s]+)""", re.I)
LINK = re.compile(r"""<a\b[^>]*?href\s*=\s*["']([^"'#]+)["'][^>]*>(.*?)</a>""", re.I | re.S)
USEFUL_PAGE = re.compile(r"contact|mentions|legal|légal|propos", re.I)
REFUSAL = re.compile(r"(?:pas de|refus\w*|aucune?|stop(?: au)?|non au|interdi\w*)\s[^.\n]{0,40}(?:d[ée]marchage|prospection|sollicitation)"
                     r"|(?:d[ée]marchage|prospection|sollicitations?)[^.\n]{0,40}(?:interdit|refus|pas accept)", re.I)
PERSONAL_BOX = {"gmail.com", "googlemail.com", "orange.fr", "wanadoo.fr", "hotmail.fr", "hotmail.com", "outlook.fr", "outlook.com", "live.fr",
                "free.fr", "sfr.fr", "neuf.fr", "laposte.net", "yahoo.fr", "yahoo.com", "icloud.com", "me.com", "bbox.fr", "msn.com", "protonmail.com", "proton.me", "aol.com"}
NOT_A_PERSON = re.compile(r"^(?:no-?reply|ne-?pas-?repondre|webmaster|postmaster|abuse|dpo|rgpd|gdpr|privacy|exemple|example|email|nom|votre)", re.I)
# Pages qui ne sont pas le site de l'entreprise : on ne les lit pas.
DIRECTORIES = ("qualit-enr.org", "qualibat.", "qualifelec.", "france-renov.gouv.fr")
PLATFORMS = ("facebook.com", "instagram.com", "tiktok.com", "google.", "pagesjaunes.fr", "linktr.ee", "wa.me")
BOOKING = {"planity.com": "Planity", "treatwell.": "Treatwell", "fresha.com": "Fresha", "booksy.com": "Booksy", "kiute.": "Kiute", "calendly.com": "Calendly",
           "doctolib.fr": "Doctolib", "salonkee.": "Salonkee", "simplybook.": "SimplyBook", "reservio.": "Reservio", "veanio.fr/r/": "Veanio"}
BOOKING_WORDS = re.compile(r"(?:r[ée]serv\w+|rendez-vous|rdv)\s+en\s+ligne|r[ée]server\s+(?:maintenant|un\s+cr[ée]neau)|prendre\s+(?:un\s+)?(?:rendez-vous|rdv)\s*$", re.I)

# Métier Veanio → étiquettes OpenStreetMap correspondantes.
OSM_TAGS: dict[str, set[str]] = {
    "plombier": {"plumber", "hvac", "heating_engineer"}, "electricien": {"electrician"}, "menuisier": {"carpenter", "joiner", "locksmith", "cabinet_maker", "window_construction"},
    "peintre": {"painter", "glaziery"}, "macon": {"stonemason", "builder", "bricklayer"}, "platrier": {"plasterer"}, "carreleur": {"tiler", "floorer"},
    "couvreur": {"roofer"}, "paysagiste": {"gardener", "landscaper"}, "coiffure": {"hairdresser"}, "beaute": {"beauty", "nails", "cosmetics"},
    "garage": {"car_repair"}, "demenagement": {"moving_company"}, "immobilier": {"estate_agent"}, "menage": {"cleaning"}, "creche": {"childcare", "kindergarten"},
}
GENERIC = set("""sarl sas sasu eurl eirl snc ets etablissements entreprise societe monsieur madame les des aux the and chez pour par sur
salon coiffure coiffeur coiffeuse coiff hair barber institut beaute esthetique ongles ongle nails nail garage auto autos automobile automobiles
plomberie plombier chauffage chauffagiste sanitaire electricite electricien elec menuiserie menuisier serrurerie peinture peintre couverture couvreur
charpente maconnerie macon carrelage carreleur platrerie paysage paysagiste paysages jardins immobilier immobiliere agence immo nettoyage services
service creche micro demenagement demenagements atelier batiment renovation multi""".split())


@dataclass
class Poi:
    name: str
    kinds: set[str]
    lat: float | None
    lng: float | None
    email: str | None = None
    website: str | None = None
    siret: str | None = None
    phone: str | None = None
    url: str = ""


@dataclass
class Found:
    email: str | None = None
    source: str | None = None       # adresse de la page où l'email est publié
    website: str | None = None
    booking_tool: str | None = None  # None : site non lu ; "" : rien trouvé
    refused: bool = False
    pages: list[str] = field(default_factory=list)


# ----------------------------------------------------------------------------- OpenStreetMap

def _site(url: str | None) -> str | None:
    """Adresse du site de l'entreprise ; None si c'est sa fiche dans un annuaire ou un réseau social."""
    url = (url or "").split(";")[0].strip()
    if url and not re.match(r"https?://", url, re.I):
        url = f"https://{url}"
    return url[:300] if url and "." in _host(url) and not any(p in _host(url) for p in DIRECTORIES) else None


def _phone(value: str | None) -> str | None:
    return (value or "").split(";")[0].strip()[:30] or None


def _osm(r: dict[str, Any]) -> Poi | None:
    m, where = EMAIL.search(r.get("email") or ""), r.get("meta_geo_point") or {}
    website = _site(r.get("website"))
    if not r.get("name") or not (m or website):
        return None
    return Poi(name=r["name"][:200], kinds={r.get("type") or ""}, lat=where.get("lat"), lng=where.get("lon"), email=m.group(0).lower() if m else None, website=website,
               siret=re.sub(r"\D", "", r.get("siret") or "") or None, phone=_phone(r.get("phone")), url=r.get("meta_osm_url") or "https://www.openstreetmap.org")


async def _json(url: str, params: dict[str, Any]) -> dict[str, Any]:
    """Appel d'une base publique : trois essais si elle est occupée, un seul si elle refuse la requête."""
    for pause in (*PAUSES, None):
        try:
            async with httpx.AsyncClient(timeout=45, headers={"User-Agent": UA}) as client:
                r = await client.get(url, params=params)
            r.raise_for_status()
            return r.json()
        except (httpx.HTTPError, ValueError) as e:
            refused = isinstance(e, httpx.HTTPStatusError) and e.response.status_code < 500 and e.response.status_code != 429
            if pause is None or refused:
                raise
            log.warning("%s ne répond pas (%s), nouvel essai dans %s s", urlparse(url).hostname, type(e).__name__, pause)
            await asyncio.sleep(pause)
    return {}


async def osm_places(south: float, west: float, north: float, east: float, trades: list[str]) -> list[Poi]:
    """Commerces et artisans du secteur, pour ces métiers, qui publient un site ou une adresse mail."""
    kinds = sorted(set().union(*(OSM_TAGS.get(t, set()) for t in trades)))
    if not kinds:
        return []
    where = (f"in_bbox(meta_geo_point,{south:.5f},{west:.5f},{north:.5f},{east:.5f}) and type in ({','.join(json.dumps(k) for k in kinds)})"
             " and (email is not null or website is not null)")
    out: list[Poi] = []
    for offset in range(0, 1000, 100):   # 100 lignes par appel
        data = await _json(OSM_URL, {"select": "type,name,email,website,siret,phone,meta_geo_point,meta_osm_url", "where": where, "order_by": "meta_osm_id", "limit": 100, "offset": offset})
        rows = data.get("results") or []
        out += [p for r in rows if (p := _osm(r))]
        if len(rows) < 100:
            break
    return out


# ----------------------------------------------------------------------------- artisans RGE (ADEME)

async def rge_places(postal_code: str, trades: list[str]) -> list[Poi]:
    """Artisans du bâtiment reconnus RGE : coordonnées professionnelles publiées chaque jour par l'ADEME (Licence Ouverte)."""
    if not RGE_TRADES & set(trades):
        return []
    data = await _json(RGE_URL, {"qs": f"code_postal:{postal_code}", "size": 5000, "select": "siret,nom_entreprise,email,telephone,site_internet"})
    out: dict[str, Poi] = {}
    for r in data.get("results") or []:   # une ligne par qualification : la même entreprise revient plusieurs fois
        siret = re.sub(r"\D", "", str(r.get("siret") or ""))
        m = EMAIL.search(r.get("email") or "")
        if len(siret) != 14 or not m or not r.get("nom_entreprise"):
            continue
        p = out.setdefault(siret, Poi(name=r["nom_entreprise"].strip()[:200], kinds=set(), lat=None, lng=None, email=m.group(0).lower(), siret=siret, url=RGE_PAGE))
        p.website = p.website or _site(r.get("site_internet"))
        p.phone = p.phone or _phone(r.get("telephone"))
    return list(out.values())


def match_rge(companies: list[dict[str, Any]], pois: list[Poi]) -> dict[str, Poi]:
    """SIRET de l'entreprise → ses coordonnées. Même SIRET, ou même entreprise (SIREN) quand elle n'a qu'une adresse dans le secteur."""
    by_siret = {p.siret: p for p in pois}
    by_siren: dict[str, list[Poi]] = {}
    for p in pois:
        by_siren.setdefault(p.siret[:9], []).append(p)
    count = Counter(c["siret"][:9] for c in companies)
    out = {}
    for c in companies:
        same = by_siren.get(c["siret"][:9], [])
        p = by_siret.get(c["siret"]) or (same[0] if len(same) == 1 and count[c["siret"][:9]] == 1 else None)
        if p:
            out[c["siret"]] = p
    return out


def fold(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def words(name: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]{3,}", fold(name)) if w not in GENERIC}


def meters(a_lat, a_lng, b_lat, b_lng) -> float | None:
    if None in (a_lat, a_lng, b_lat, b_lng):
        return None
    x = math.radians(b_lng - a_lng) * math.cos(math.radians((a_lat + b_lat) / 2))
    return 6_371_000 * math.hypot(x, math.radians(b_lat - a_lat))


def match(companies: list[dict[str, Any]], pois: list[Poi]) -> list[tuple[dict[str, Any], Poi]]:
    """Associe chaque entreprise au lieu qui lui correspond : même SIRET, même nom à proximité, ou seul commerce du même
    métier à la même adresse. Dans le doute, rien n'est associé."""
    scored: list[tuple[float, int, int]] = []
    for i, c in enumerate(companies):
        mine = set().union(*(words(n) for n in c["names"])) if c["names"] else set()
        near: list[int] = []
        for k, p in enumerate(pois):
            if p.siret and p.siret == c["siret"]:
                scored.append((3.0, i, k))
                continue
            d = meters(c.get("lat"), c.get("lng"), p.lat, p.lng)
            same_trade = bool(p.kinds & OSM_TAGS.get(c["trade"], set()))
            theirs = words(p.name)
            common = len(mine & theirs) / len(theirs) if theirs else 0.0
            if common >= 0.5 and d is not None and d <= (600 if same_trade else 120):
                scored.append((1 + common - d / 10_000, i, k))
            elif same_trade and d is not None and d <= 40:
                near.append(k)
        if len(near) == 1:
            scored.append((0.5, i, near[0]))
    out, used_c, used_p = [], set(), set()
    for _, i, k in sorted(scored, key=lambda x: -x[0]):
        if i not in used_c and k not in used_p:
            used_c.add(i)
            used_p.add(k)
            out.append((companies[i], pois[k]))
    return out


# ----------------------------------------------------------------------------- site de l'entreprise

def _host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.")


def pick_email(html: str, lines: list[str], host: str) -> str | None:
    """Adresse de l'entreprise : du même domaine que le site, ou une messagerie courante. Celle de l'agence web est ignorée."""
    raw = MAILTO.findall(html) + EMAIL.findall("\n".join(lines))
    seen: list[str] = []
    for r in raw:
        m = EMAIL.fullmatch(r.replace("%40", "@").strip())
        e = m.group(0).lower() if m else ""
        if not e or e in seen or NOT_A_PERSON.match(e) or re.search(r"\.(?:png|jpe?g|gif|webp|svg)$", e):
            continue
        domain = e.split("@")[1]
        if domain in PERSONAL_BOX or domain == host or host.endswith("." + domain) or domain.endswith("." + host):
            seen.append(e)
    seen.sort(key=lambda e: (e.split("@")[1] in PERSONAL_BOX, not re.match(r"contact|info|bonjour|accueil|rdv|salon|agence", e)))
    return seen[0] if seen else None


def booking_of(html: str, lines: list[str]) -> str | None:
    low = html.lower()
    for needle, label in BOOKING.items():
        if needle in low:
            return label
    if any(BOOKING_WORDS.search(line) for line in lines):
        return "autre"
    # Page presque vide sans JavaScript : on ne sait pas, donc on n'affirme rien.
    return "" if sum(map(len, lines)) >= 300 else None


async def _allowed(url: str) -> bool:
    root = urlparse(url)
    try:
        _, body = await site_reader.fetch(f"{root.scheme}://{root.netloc}/robots.txt", kinds=("text/plain",))
    except site_reader.ReadError:
        return True   # pas de robots.txt
    rules = RobotFileParser()
    rules.parse(body.splitlines())
    return rules.can_fetch("VeanioDemo", url)


async def read_site(url: str) -> Found:
    """Lit la page d'accueil, puis au plus deux pages (contact, mentions légales) : adresse, prise de rendez-vous, refus du démarchage."""
    out = Found(website=url)
    host = _host(url)
    for needle, label in BOOKING.items():
        if needle in url.lower():
            out.booking_tool = label
            return out
    if any(p in host for p in PLATFORMS):
        return out
    try:
        if not await _allowed(url):
            return out
        final, html = await site_reader.fetch(url)
    except site_reader.ReadError:
        return out
    host = _host(final)
    todo = [(final, html)]
    more = list(dict.fromkeys(u for href, label in LINK.findall(html) if USEFUL_PAGE.search(href + " " + re.sub(r"<[^>]+>", " ", label))
                              and _host(u := urljoin(final, href.strip())) == host and u.startswith("http") and u != final))
    while todo:
        page, content = todo.pop(0)
        p = site_reader._Parser()
        try:
            p.feed(content)
            p.close()
        except Exception:  # HTML abîmé : on garde ce qui a été lu  # noqa: BLE001
            pass
        p._flush()
        out.pages.append(page)
        if REFUSAL.search("\n".join(p.lines)):
            out.refused, out.email, out.source = True, None, None
            return out
        tool = booking_of(content, p.lines)
        if tool and not out.booking_tool:
            out.booking_tool = tool
        elif tool == "" and out.booking_tool is None:
            out.booking_tool = ""
        if not out.email and (e := pick_email(content, p.lines, host)):
            out.email, out.source = e, page[:400]
        if len(out.pages) < 3 and more:
            nxt = more.pop(0)
            try:
                if await _allowed(nxt):
                    todo.append(await site_reader.fetch(nxt))
            except site_reader.ReadError:
                pass
    return out
