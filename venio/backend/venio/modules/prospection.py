"""Générateur de prospects du back-office.

Recherche les entreprises actives d'un ou plusieurs codes postaux, par métier (codes NAF), dans la base publique
SIRENE via l'API Recherche d'entreprises (data.gouv.fr, ouverte, sans clé). Les résultats se gardent dans une liste
de prospection suivie par l'équipe : statut, notes, commercial, prochaine action, itinéraire de tournée, export CSV.

Coordonnées : la base publique ne contient ni téléphone ni email. Si une clé Google Places est configurée
(VENIO_GOOGLE_PLACES_KEY), le bouton « Chercher » interroge Google à la demande pour une fiche : le résultat est
affiché, rien n'est stocké automatiquement (conditions de Google) ; le commercial l'enregistre s'il le confirme.
Les entreprises « non diffusibles » sont exclues par l'API elle-même.
"""
from __future__ import annotations

import csv
import io
import logging
import re
from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from ..errors import api_error

log = logging.getLogger("venio.prospection")
router = APIRouter(prefix="/api/crm/prospects", tags=["back-office"])
viewer, support, admin = (require_staff(r) for r in ("viewer", "support", "admin"))

SIRENE_URL = "https://recherche-entreprises.api.gouv.fr/search"
PLACES_URL = "https://places.googleapis.com/v1/places:searchText"

# Métiers → codes NAF (nomenclature INSEE NAF rév. 2).
TRADES: dict[str, tuple[str, list[str]]] = {
    "plombier": ("Plombier, chauffagiste", ["43.22A", "43.22B"]),
    "electricien": ("Électricien", ["43.21A"]),
    "menuisier": ("Menuisier, serrurier", ["43.32A", "43.32B"]),
    "peintre": ("Peintre, vitrier", ["43.34Z"]),
    "macon": ("Maçon", ["43.99C"]),
    "platrier": ("Plâtrier, plaquiste", ["43.31Z"]),
    "carreleur": ("Carreleur, solier", ["43.33Z"]),
    "couvreur": ("Couvreur, charpentier", ["43.91A", "43.91B"]),
    "paysagiste": ("Paysagiste", ["81.30Z"]),
    "coiffure": ("Coiffeur", ["96.02A"]),
    "beaute": ("Esthétique, ongles", ["96.02B"]),
    "garage": ("Garage automobile", ["45.20A"]),
    "demenagement": ("Déménageur", ["49.42Z"]),
    "immobilier": ("Agence immobilière", ["68.31Z"]),
    "menage": ("Ménage, nettoyage", ["81.21Z"]),
    "creche": ("Crèche", ["88.91A"]),
}
NAF_TO_TRADE = {naf: key for key, (_, nafs) in TRADES.items() for naf in nafs}
STATUSES = ("a_visiter", "visite", "rappeler", "interesse", "signe", "refus", "opposition")
HEADCOUNT = {"NN": None, "00": "0 salarié", "01": "1 à 2 salariés", "02": "3 à 5 salariés", "03": "6 à 9 salariés",
             "11": "10 à 19 salariés", "12": "20 à 49 salariés", "21": "50 à 99 salariés", "22": "100 à 199 salariés"}
POSTAL_RE = re.compile(r"^\d{5}$")
COLUMNS = ("id, siret, siren, name, trade, naf, address, postal_code, city, lat, lng, manager, created_on, headcount,"
           " phone, email, website, status, assigned_to, notes, next_action_at, created_at, updated_at")


def _iso(v: Any) -> Any:
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, UUID):
        return str(v)
    return v


def _float(v: Any) -> float | None:
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def _date(v: Any) -> date | None:
    try:
        return date.fromisoformat(v) if v else None
    except (TypeError, ValueError):
        return None


def _manager(r: dict[str, Any]) -> str | None:
    for d in r.get("dirigeants") or []:
        if d.get("type_dirigeant", "personne physique") == "personne physique" and (d.get("nom") or d.get("prenoms")):
            name = " ".join(x for x in ((d.get("prenoms") or "").split(" ")[0].title(), (d.get("nom") or "").title()) if x)
            return f"{name} ({d['qualite']})" if d.get("qualite") else name
    return None


def normalize(results: list[dict[str, Any]], postal_codes: set[str], nafs: set[str]) -> list[dict[str, Any]]:
    """Une ligne par établissement actif situé dans les codes postaux demandés et exerçant un des métiers."""
    out: dict[str, dict[str, Any]] = {}
    for r in results:
        etabs = list(r.get("matching_etablissements") or []) or [r.get("siege") or {}]
        for e in etabs:
            siret = e.get("siret") or ""
            if not re.fullmatch(r"\d{14}", siret) or siret in out:
                continue
            if e.get("etat_administratif", "A") != "A":
                continue
            address = e.get("adresse") or ""
            cp = e.get("code_postal") or (m.group(0) if (m := re.search(r"\b\d{5}\b", address)) else "")
            if postal_codes and cp not in postal_codes:
                continue
            naf = e.get("activite_principale") or r.get("activite_principale") or ""
            if nafs and naf not in nafs:
                continue
            out[siret] = {
                "siret": siret, "siren": r.get("siren") or siret[:9],
                "name": (r.get("nom_complet") or r.get("nom_raison_sociale") or "Entreprise").strip()[:200],
                "trade": NAF_TO_TRADE.get(naf, "autre"), "naf": naf or None,
                "address": address[:300] or None, "postal_code": cp or None,
                "city": (e.get("libelle_commune") or "").title()[:100] or None,
                "lat": _float(e.get("latitude")), "lng": _float(e.get("longitude")),
                "manager": _manager(r), "created_on": r.get("date_creation"),
                "headcount": HEADCOUNT.get(r.get("tranche_effectif_salarie") or "NN"),
            }
    return list(out.values())


async def sirene_search(params: dict[str, Any]) -> dict[str, Any]:
    """Appel de l'API Recherche d'entreprises (remplacé dans les tests)."""
    async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "Veanio-backoffice"}) as client:
        r = await client.get(SIRENE_URL, params=params)
    if r.status_code == 429:
        raise api_error(429, "rate_limited", "La base publique limite les recherches : réessayez dans quelques secondes.")
    if r.status_code >= 400:
        log.warning("sirene %s: %s", r.status_code, r.text[:300])
        raise api_error(502, "sirene_error", "La base publique des entreprises ne répond pas. Réessayez plus tard.")
    return r.json()


async def places_lookup(query: str, key: str) -> dict[str, Any] | None:
    """Fiche Google correspondant à l'entreprise (remplacé dans les tests)."""
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post(PLACES_URL, json={"textQuery": query, "languageCode": "fr", "regionCode": "FR", "maxResultCount": 1},
                              headers={"X-Goog-Api-Key": key, "X-Goog-FieldMask":
                                       "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,"
                                       "places.websiteUri,places.googleMapsUri"})
    if r.status_code >= 400:
        log.warning("places %s: %s", r.status_code, r.text[:300])
        raise api_error(502, "places_error", "Google ne répond pas pour le moment.")
    places = r.json().get("places") or []
    return places[0] if places else None


async def _purge(conn) -> None:
    # Conservation limitée : 3 ans sans échange (les oppositions restent, réduites au SIRET et au nom).
    await execute(conn, "DELETE FROM prospect WHERE status <> 'opposition' AND updated_at < now() - interval '3 years'")


# ---------------------------------------------------------------- Recherche

@router.get("/trades")
async def trades(staff: Staff = Depends(viewer)) -> dict:
    return {"trades": [{"key": k, "label": label, "naf": nafs} for k, (label, nafs) in TRADES.items()],
            "statuses": list(STATUSES), "enrich": bool(get_settings().google_places_key)}


class SearchIn(BaseModel):
    postal_codes: list[str] = Field(min_length=1, max_length=10)
    trades: list[str] = Field(min_length=1, max_length=len(TRADES))
    page: int = Field(default=1, ge=1, le=40)


@router.post("/search")
async def search(body: SearchIn, staff: Staff = Depends(viewer)) -> dict:
    cps = sorted({c.strip() for c in body.postal_codes if c.strip()})
    if not cps or any(not POSTAL_RE.match(c) for c in cps):
        raise api_error(422, "invalid_postal_code", "Codes postaux à 5 chiffres, séparés par des virgules.")
    unknown = [t for t in body.trades if t not in TRADES]
    if unknown:
        raise api_error(422, "invalid_trade", "Métier inconnu.")
    nafs = sorted({n for t in body.trades for n in TRADES[t][1]})
    data = await sirene_search({"code_postal": ",".join(cps), "activite_principale": ",".join(nafs),
                                "etat_administratif": "A", "per_page": 25, "page": body.page})
    items = normalize(data.get("results") or [], set(cps), set(nafs))
    async with tx(user_id=staff.user_id) as conn:
        known = {r["siret"]: r["status"] for r in await fetch_all(
            conn, "SELECT siret, status FROM prospect WHERE siret = ANY(:s)", s=[i["siret"] for i in items])} if items else {}
    for i in items:
        i["saved_status"] = known.get(i["siret"])
    return {"items": items, "page": body.page, "total_pages": data.get("total_pages") or 1,
            "total_results": data.get("total_results") or len(items)}


class ProspectIn(BaseModel):
    siret: str = Field(pattern=r"^\d{14}$")
    siren: str = Field(pattern=r"^\d{9}$")
    name: str = Field(min_length=1, max_length=200)
    trade: str = Field(max_length=40)
    naf: str | None = Field(default=None, max_length=10)
    address: str | None = Field(default=None, max_length=300)
    postal_code: str | None = Field(default=None, max_length=10)
    city: str | None = Field(default=None, max_length=100)
    lat: float | None = None
    lng: float | None = None
    manager: str | None = Field(default=None, max_length=200)
    created_on: str | None = None
    headcount: str | None = Field(default=None, max_length=60)


class SaveIn(BaseModel):
    items: list[ProspectIn] = Field(min_length=1, max_length=200)


@router.post("", status_code=201)
async def save(body: SaveIn, staff: Staff = Depends(support)) -> dict:
    added = 0
    async with tx(user_id=staff.user_id) as conn:
        await _purge(conn)
        for p in body.items:
            row = await fetch_one(
                conn, "INSERT INTO prospect (siret, siren, name, trade, naf, address, postal_code, city, lat, lng, manager,"
                      " created_on, headcount, added_by, assigned_to) VALUES (:siret, :siren, :name, :trade, :naf, :address,"
                      " :postal_code, :city, :lat, :lng, :manager, :created_on, :headcount, :u, :u)"
                      " ON CONFLICT (siret) DO NOTHING RETURNING id",
                **{**p.model_dump(), "created_on": _date(p.created_on)}, u=staff.user_id)
            added += 1 if row else 0
    return {"added": added, "skipped": len(body.items) - added}


# ---------------------------------------------------------------- Liste de prospection

def _filters(status: str | None, postal: str | None, trade: str | None, mine: bool, staff: Staff) -> tuple[str, dict]:
    where, params = ["true"], {}
    if status:
        where.append("p.status = :status"); params["status"] = status
    if postal:
        where.append("p.postal_code LIKE :postal"); params["postal"] = postal.strip() + "%"
    if trade:
        where.append("p.trade = :trade"); params["trade"] = trade
    if mine:
        where.append("p.assigned_to = :me"); params["me"] = staff.user_id
    return " AND ".join(where), params


@router.get("")
async def list_prospects(status: str | None = Query(default=None), postal: str | None = Query(default=None, max_length=5),
                         trade: str | None = Query(default=None), mine: bool = False, staff: Staff = Depends(viewer)) -> dict:
    where, params = _filters(status, postal, trade, mine, staff)
    async with tx(user_id=staff.user_id) as conn:
        rows = await fetch_all(conn, f"SELECT {', '.join('p.' + c.strip() for c in COLUMNS.split(','))}, u.full_name AS assigned_name"
                                     f" FROM prospect p LEFT JOIN app_user u ON u.id = p.assigned_to WHERE {where}"
                                     " ORDER BY (p.status = 'a_visiter') DESC, p.postal_code, p.name LIMIT 1000", **params)
        counts = {r["status"]: r["n"] for r in await fetch_all(conn, "SELECT status, count(*)::int AS n FROM prospect GROUP BY status")}
        team = await fetch_all(conn, "SELECT s.user_id AS id, u.full_name AS name FROM staff_member s JOIN app_user u ON u.id = s.user_id"
                                     " WHERE s.active ORDER BY u.full_name")
    return {"prospects": [{k: _iso(v) for k, v in r.items()} for r in rows], "counts": counts,
            "team": [{k: _iso(v) for k, v in r.items()} for r in team]}


class PatchIn(BaseModel):
    status: Literal[STATUSES] | None = None  # type: ignore[valid-type]
    notes: str | None = Field(default=None, max_length=5000)
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=200)
    website: str | None = Field(default=None, max_length=300)
    assigned_to: UUID | None = None
    next_action_at: date | None = None


@router.patch("/{prospect_id}")
async def update(prospect_id: UUID, body: PatchIn, staff: Staff = Depends(support)) -> dict:
    fields = body.model_dump(exclude_unset=True)
    if not fields:
        raise api_error(422, "empty", "Rien à modifier.")
    for k in ("notes", "phone", "email", "website"):
        if k in fields and isinstance(fields[k], str):
            fields[k] = fields[k].strip() or None
    if fields.get("status") == "opposition":
        # Opposition à la prospection : on efface tout sauf ce qui sert à ne plus recontacter l'entreprise.
        fields.update(phone=None, email=None, website=None, notes=None, next_action_at=None, assigned_to=None)
    sets = ", ".join(f"{k} = :{k}" for k in fields)
    async with tx(user_id=staff.user_id) as conn:
        row = await fetch_one(conn, f"UPDATE prospect SET {sets}, updated_at = now() WHERE id = :id RETURNING {COLUMNS}",
                              id=prospect_id, **fields)
        if not row:
            raise api_error(404, "not_found", "Prospect introuvable.")
        if fields.get("status") == "opposition":
            await execute(conn, "UPDATE prospect SET manager = NULL, lat = NULL, lng = NULL WHERE id = :id", id=prospect_id)
    return {k: _iso(v) for k, v in row.items()}


@router.delete("/{prospect_id}")
async def delete(prospect_id: UUID, staff: Staff = Depends(admin)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        await execute(conn, "DELETE FROM prospect WHERE id = :id", id=prospect_id)
    return {"ok": True}


@router.post("/{prospect_id}/enrich")
async def enrich(prospect_id: UUID, staff: Staff = Depends(viewer)) -> dict:
    key = get_settings().google_places_key
    if not key:
        raise api_error(409, "not_configured", "Recherche Google non configurée (clé VENIO_GOOGLE_PLACES_KEY).")
    async with tx(user_id=staff.user_id) as conn:
        p = await fetch_one(conn, "SELECT name, address, city, status FROM prospect WHERE id = :id", id=prospect_id)
    if not p:
        raise api_error(404, "not_found", "Prospect introuvable.")
    if p["status"] == "opposition":
        raise api_error(409, "opposition", "Cette entreprise s'est opposée à la prospection.")
    place = await places_lookup(f"{p['name']} {p['address'] or p['city'] or ''}".strip(), key)
    if not place:
        return {"found": False}
    return {"found": True, "name": (place.get("displayName") or {}).get("text"), "address": place.get("formattedAddress"),
            "phone": place.get("nationalPhoneNumber"), "website": place.get("websiteUri"), "maps_url": place.get("googleMapsUri")}


@router.get("/export.csv")
async def export_csv(status: str | None = Query(default=None), postal: str | None = Query(default=None, max_length=5),
                     trade: str | None = Query(default=None), mine: bool = False, staff: Staff = Depends(viewer)) -> Response:
    where, params = _filters(status, postal, trade, mine, staff)
    async with tx(user_id=staff.user_id) as conn:
        rows = await fetch_all(conn, f"SELECT p.name, p.trade, p.manager, p.address, p.postal_code, p.city, p.phone, p.email, p.website,"
                                     f" p.status, p.next_action_at, p.notes, p.siret FROM prospect p WHERE {where} AND p.status <> 'opposition'"
                                     " ORDER BY p.postal_code, p.name", **params)
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["Entreprise", "Métier", "Dirigeant", "Adresse", "Code postal", "Ville", "Téléphone", "Email", "Site", "Statut",
                "Prochaine action", "Notes", "SIRET"])
    for r in rows:
        w.writerow([r["name"], TRADES.get(r["trade"], (r["trade"],))[0], r["manager"] or "", r["address"] or "", r["postal_code"] or "",
                    r["city"] or "", r["phone"] or "", r["email"] or "", r["website"] or "", r["status"],
                    _iso(r["next_action_at"]) or "", (r["notes"] or "").replace("\n", " "), r["siret"]])
    return Response("﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="prospects-veanio.csv"'})
