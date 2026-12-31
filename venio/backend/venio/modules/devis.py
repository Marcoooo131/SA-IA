"""Devis : les tarifs du professionnel, le calcul avec les mesures de la pièce, le document.

- Les quantités et les totaux sont calculés ici, en centimes et en décimales. Une IA peut choisir les lignes, jamais un montant.
- Un devis naît en brouillon : rien ne part au client. L'envoi est une action confirmée, et refusée tant qu'une mention obligatoire manque.
- Veanio ne fait pas de facture.
"""
from __future__ import annotations

import asyncio
import re
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field, field_validator

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..metre import UNITS, Ouverture, Piece, absurde, fr, quantite
from ..ratelimit import limit
from . import clients, lots
from .privacy import audit
from .understand import plain

router = APIRouter(prefix="/api/devis", tags=["devis"])
public = APIRouter(prefix="/api/public/devis", tags=["public"])
member, admin = require_role("member"), require_role("admin")
MAX_ITEMS, MAX_LINES = 400, 120
VAT = (Decimal("0"), Decimal("5.5"), Decimal("10"), Decimal("20"))
Unit = Literal["m2", "ml", "u", "h", "jour", "forfait"]
Basis = Literal["sol", "murs", "plafond", "plinthes", "libre"]


# ----------------------------------------------------------------------------- calcul

def cents(v: Decimal) -> int:
    return int(v.quantize(Decimal("1"), ROUND_HALF_UP))


def euros(c: int) -> str:
    return f"{fr(Decimal(c) / 100)} €"


def rate(v: Any) -> str:
    """« 10 », « 5.5 » : jamais « 1E+1 »."""
    return f"{Decimal(v).normalize():f}"


def deduce_basis(name: str, unit: str) -> str:
    """Ce qu'on mesure, lu dans le nom : « Peinture plafond » se compte au plafond."""
    t = plain(name)
    if unit == "ml" and re.search(r"\bplinthes?\b", t):
        return "plinthes"
    if unit != "m2":
        return "libre"
    for basis, words in (("plafond", r"plafonds?"), ("murs", r"murs?|murales?|faiences?|papier peint|tapisserie|crepi|credence|cloisons?|lambris"), ("sol", r"sols?|parquets?|chapes?|ragreages?|moquettes?|stratifies?|lino\w*|dalles?")):
        if re.search(rf"\b(?:{words})\b", t):
            return basis
    return "libre"


def line(label: str, unit: str, qty: Decimal, price_cents: int, vat: Decimal, calc: str = "", item_id: str | None = None) -> dict:
    qty = Decimal(qty).quantize(Decimal("0.01"), ROUND_HALF_UP)
    return {"label": label[:200], "unit": unit, "qty": str(qty), "price_cents": int(price_cents), "vat": rate(vat), "calc": calc[:200], "item_id": item_id, "total_cents": cents(qty * price_cents)}


def totals(lines: list[dict], discount_pct: Decimal | float | int = 0, franchise: bool = False) -> dict:
    """Total par taux, remise appliquée à chaque taux. La TVA se calcule sur la somme du taux, pas ligne par ligne."""
    groups: dict[Decimal, int] = {}
    for x in lines:
        key = Decimal(0) if franchise else Decimal(x["vat"])
        groups[key] = groups.get(key, 0) + x["total_cents"]
    gross, rows, pct = sum(groups.values()), [], Decimal(str(discount_pct))
    for v in sorted(groups):
        base = groups[v] - cents(groups[v] * pct / 100)
        rows.append({"rate": rate(v), "base": base, "vat": cents(base * v / 100)})
    ht, vat = sum(r["base"] for r in rows), sum(r["vat"] for r in rows)
    return {"gross": gross, "discount": gross - ht, "ht": ht, "vat": vat, "ttc": ht + vat, "rates": rows}


# ----------------------------------------------------------------------------- réglages de l'entreprise

class Company(BaseModel):
    nom: str = Field(default="", max_length=120)
    statut: str = Field(default="", max_length=120)         # « Entreprise individuelle », « SARL au capital de 5 000 € »
    adresse: str = Field(default="", max_length=300)
    telephone: str = Field(default="", max_length=30)
    email: str = Field(default="", max_length=160)
    siret: str = Field(default="", max_length=20)
    tva: str = Field(default="", max_length=20)             # numéro de TVA
    regime: Literal["", "franchise", "tva"] = ""            # à choisir par le professionnel : jamais supposé
    taux: Literal["5.5", "10", "20"] = "10"
    assurance: str = Field(default="", max_length=300)      # assureur, contrat, zone couverte
    validite: int = Field(default=30, ge=1, le=365)
    acompte: int = Field(default=30, ge=0, le=100)
    gratuit: bool = True                                    # le devis lui-même est-il gratuit ? Mention obligatoire
    conditions: str = Field(default="", max_length=600)

    @field_validator("siret")
    @classmethod
    def _siret(cls, v: str) -> str:
        v = re.sub(r"\s", "", v)
        if v and not re.fullmatch(r"\d{14}", v):
            raise ValueError("un SIRET a 14 chiffres")
        return v


def missing(c: Company) -> list[str]:
    """Ce qui manque pour qu'un devis puisse partir. Un brouillon s'affiche quand même, marqué comme tel."""
    need = {"le nom de l'entreprise": c.nom, "l'adresse": c.adresse, "un téléphone ou un e-mail": c.telephone or c.email, "le SIRET": c.siret, "le régime de TVA": c.regime}
    if c.regime == "tva":
        need["le numéro de TVA"] = c.tva
    return [k for k, v in need.items() if not v]


async def company(conn, tenant_id) -> Company:
    t = await fetch_one(conn, "SELECT name, settings FROM tenant WHERE id = :t", t=tenant_id)
    kept = {k: v for k, v in ((t["settings"] or {}).get("devis") or {}).items() if k in Company.model_fields}
    return Company(**{"nom": t["name"][:120], **kept})


# ----------------------------------------------------------------------------- tarifs

class ItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    unit: Unit
    basis: Basis | None = None
    price_cents: int = Field(ge=0, le=100_000_000)
    vat: Literal["0", "5.5", "10", "20"] | None = None
    waste_pct: int = Field(default=0, ge=0, le=50)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("nom vide")
        return v[0].upper() + v[1:]


def item_row(r: dict) -> dict:
    return {"id": str(r["id"]), "name": r["name"], "unit": r["unit"], "basis": r["basis"], "price_cents": r["price_cents"], "vat": rate(r["vat"]) if r["vat"] is not None else None, "waste_pct": r["waste_pct"]}


async def items(conn) -> list[dict]:
    return [item_row(r) for r in await fetch_all(conn, "SELECT * FROM quote_item WHERE archived_at IS NULL ORDER BY lower(name)")]


async def put_item(conn, auth: Auth, body: ItemIn, item_id: UUID | None = None) -> dict:
    """Ajoute un tarif, ou met à jour celui qui porte déjà ce nom."""
    basis = body.basis if body.basis and (body.basis == "libre" or body.unit in ("m2", "ml")) else deduce_basis(body.name, body.unit)
    same = await fetch_one(conn, "SELECT id FROM quote_item WHERE lower(name) = lower(:n) AND archived_at IS NULL", n=body.name)
    if item_id and same and same["id"] != item_id:
        raise api_error(409, "duplicate", "Un tarif porte déjà ce nom.")
    target = item_id or (same["id"] if same else None)
    values = {"n": body.name, "u": body.unit, "b": basis, "p": body.price_cents, "v": Decimal(body.vat) if body.vat is not None else None, "w": body.waste_pct}
    if target:
        row = await fetch_one(conn, "UPDATE quote_item SET name = :n, unit = :u, basis = :b, price_cents = :p, vat = :v, waste_pct = :w WHERE id = :i AND archived_at IS NULL RETURNING *", i=target, **values)
        if not row:
            raise api_error(404, "not_found", "Tarif introuvable.")
        return {**item_row(row), "changed": bool(same)}
    n = await fetch_one(conn, "SELECT count(*)::int AS n FROM quote_item WHERE archived_at IS NULL")
    if n["n"] >= MAX_ITEMS:
        raise api_error(409, "limit_reached", f"{MAX_ITEMS} tarifs au plus.")
    return {**item_row(await fetch_one(conn, "INSERT INTO quote_item (tenant_id, name, unit, basis, price_cents, vat, waste_pct) VALUES (:t, :n, :u, :b, :p, :v, :w) RETURNING *", t=auth.tenant_id, **values)), "changed": False}


# ----------------------------------------------------------------------------- devis

class HoleIn(BaseModel):
    genre: Literal["porte", "fenetre"] = "porte"
    largeur: int = Field(ge=10, le=2000)
    hauteur: int = Field(ge=10, le=2000)
    nombre: int = Field(default=1, ge=1, le=50)


class RoomIn(BaseModel):
    nom: str = Field(default="", max_length=60)
    longueur: int | None = Field(default=None, ge=20, le=10_000)
    largeur: int | None = Field(default=None, ge=20, le=10_000)
    hauteur: int | None = Field(default=None, ge=20, le=2_000)
    surface: int | None = Field(default=None, ge=1, le=1_000_000_000)
    seul: bool = False
    ouvertures: list[HoleIn] = Field(default_factory=list, max_length=20)
    suppositions: list[str] = Field(default_factory=list, max_length=10)

    def piece(self) -> Piece:
        return Piece(self.nom, self.longueur, self.largeur, self.hauteur, self.surface, self.seul, [Ouverture(**o.model_dump()) for o in self.ouvertures], list(self.suppositions))


class LineIn(BaseModel):
    """Un tarif, avec ou sans quantité ; ou une ligne libre dont la personne a donné le prix."""
    item_id: UUID | None = None
    label: str | None = Field(default=None, max_length=200)
    unit: Unit | None = None
    qty: Decimal | None = Field(default=None, ge=0, le=1_000_000)
    price_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    vat: Literal["0", "5.5", "10", "20"] | None = None
    room: int = Field(default=0, ge=0, le=20)
    calc: str = Field(default="", max_length=200)


class QuoteIn(BaseModel):
    client_id: UUID | None = None
    client_name: str = Field(default="", max_length=160)
    client_address: str = Field(default="", max_length=300)
    site_address: str = Field(default="", max_length=300)
    title: str = Field(default="Travaux", min_length=1, max_length=160)
    rooms: list[RoomIn] = Field(default_factory=list, max_length=20)
    lines: list[LineIn] = Field(default_factory=list, max_length=MAX_LINES)
    discount_pct: Decimal = Field(default=Decimal(0), ge=0, le=100, decimal_places=1)
    notes: str = Field(default="", max_length=2000)


class Incomplete(Exception):
    """Il manque une mesure, une quantité ou un prix : on demande, on n'invente pas."""

    def __init__(self, needs: list[str]):
        super().__init__(" ; ".join(needs))
        self.needs = needs


def build(body: QuoteIn, known: list[dict], c: Company) -> list[dict]:
    """Les lignes du devis. Lève `Incomplete` avec tout ce qu'il faut demander."""
    by_id, out, needs = {x["id"]: x for x in known}, [], []
    rooms = [r.piece() for r in body.rooms]
    for r in rooms:
        if odd := absurde(r):
            needs.append(odd)
    for x in body.lines:
        it = by_id.get(str(x.item_id)) if x.item_id else None
        if x.item_id and not it and (x.label is None or x.price_cents is None):
            needs.append("un tarif qui existe encore dans votre liste")
            continue
        name, unit = x.label or (it["name"] if it else ""), x.unit or (it["unit"] if it else "u")
        price = x.price_cents if x.price_cents is not None else it["price_cents"] if it else None
        vat = Decimal(x.vat if x.vat is not None else it["vat"] if it and it["vat"] is not None else c.taux if c.regime != "franchise" else 0)
        if not name or price is None:
            needs.append(f"le prix de « {name or 'cette ligne'} »")
            continue
        qty, calc = x.qty, x.calc
        if qty is None and unit == "forfait":
            qty = Decimal(1)
        if qty is None and it and it["basis"] != "libre":
            q = quantite(rooms[x.room], it["basis"]) if x.room < len(rooms) else None
            if q and q.valeur is not None:
                qty, calc = q.valeur, q.calcul
                if it["waste_pct"]:
                    qty, calc = (qty * (100 + it["waste_pct"]) / 100).quantize(Decimal("0.01"), ROUND_HALF_UP), f"{calc}, + {it['waste_pct']} % de chutes"
            else:
                needs.append(f"{q.manque if q else 'les dimensions de la pièce'} pour « {name} »")
                continue
        if qty is None:
            needs.append(f"la quantité pour « {name} » (en {UNITS[unit]})" if unit != "u" else f"le nombre pour « {name} »")
            continue
        out.append(line(name, unit, qty, price, vat, calc, it["id"] if it else None))
    if not body.lines:
        needs.append("au moins une prestation")
    if needs:
        raise Incomplete(list(dict.fromkeys(needs)))
    return out


def number(r: dict) -> str:
    return f"D{r['year']}-{r['seq']:03d}"


def view(r: dict, c: Company) -> dict:
    t = totals(r["lines"], r["discount_pct"], c.regime == "franchise")
    return {"id": str(r["id"]), "number": number(r), "client_id": str(r["client_id"]) if r["client_id"] else None, "client_name": r["client_name"], "client_address": r["client_address"], "site_address": r["site_address"],
            "title": r["title"], "rooms": r["rooms"], "lines": r["lines"], "discount_pct": float(r["discount_pct"]), "notes": r["notes"], "status": r["status"], "totals": t,
            "valid_until": r["valid_until"].isoformat() if r["valid_until"] else None, "created_at": r["created_at"].isoformat(), "sent_at": r["sent_at"].isoformat() if r["sent_at"] else None,
            "missing": missing(c), "pdf": f"/api/devis/{r['id']}/pdf"}


async def load(conn, quote_id: UUID) -> dict:
    r = await fetch_one(conn, "SELECT * FROM quote WHERE id = :i", i=quote_id)
    if not r:
        raise api_error(404, "not_found", "Devis introuvable.")
    return r


async def _who(conn, body: QuoteIn) -> str:
    if not body.client_id:
        return " ".join(body.client_name.split())
    return clients.fullname(await clients._load(conn, str(body.client_id)))


async def write(conn, auth: Auth, body: QuoteIn, quote_id: UUID | None = None) -> dict:
    """Crée ou remplace un devis. Un devis déjà envoyé ne se modifie plus : on le duplique, le client garde ce qu'il a reçu."""
    c, name = await company(conn, auth.tenant_id), await _who(conn, body)
    lines = build(body, await items(conn), c)
    t = totals(lines, body.discount_pct, c.regime == "franchise")
    zone = (await fetch_one(conn, "SELECT timezone FROM tenant WHERE id = :t", t=auth.tenant_id))["timezone"]
    today = datetime.now(ZoneInfo(zone)).date()
    v = {"c": body.client_id, "n": name[:160], "a": body.client_address.strip(), "s": body.site_address.strip(), "ti": body.title.strip() or "Travaux", "r": j([r.model_dump() for r in body.rooms]), "l": j(lines), "d": body.discount_pct,
         "no": body.notes.strip(), "ht": t["ht"], "va": t["vat"], "tt": t["ttc"], "vu": today + timedelta(days=c.validite)}
    if quote_id:
        if (await load(conn, quote_id))["status"] != "brouillon":
            raise api_error(409, "quote_sent", "Ce devis est déjà parti : dupliquez-le pour le modifier.")
        row = await fetch_one(conn, "UPDATE quote SET client_id = :c, client_name = :n, client_address = :a, site_address = :s, title = :ti, rooms = CAST(:r AS jsonb), lines = CAST(:l AS jsonb), discount_pct = :d, notes = :no,"
                                    " total_ht = :ht, total_vat = :va, total_ttc = :tt, valid_until = :vu, updated_at = now() WHERE id = :i RETURNING *", i=quote_id, **v)
    else:
        await execute(conn, "SELECT pg_advisory_xact_lock(hashtextextended('quote' || CAST(:t AS text), 0))", t=str(auth.tenant_id))   # deux devis au même instant : deux numéros
        row = await fetch_one(conn, "INSERT INTO quote (tenant_id, year, seq, client_id, client_name, client_address, site_address, title, rooms, lines, discount_pct, notes, total_ht, total_vat, total_ttc, valid_until, created_by)"
                                    " VALUES (:t, :y, (SELECT coalesce(max(seq), 0) + 1 FROM quote WHERE year = :y), :c, :n, :a, :s, :ti, CAST(:r AS jsonb), CAST(:l AS jsonb), :d, :no, :ht, :va, :tt, :vu, :u) RETURNING *",
                              t=auth.tenant_id, y=today.year, u=auth.user_id, **v)
    return view(row, c)


def again(r: dict) -> QuoteIn:
    """Un devis enregistré, relu comme une saisie : pour le modifier par la conversation ou le dupliquer. Prix et quantités restent ceux du devis."""
    return QuoteIn(client_id=r["client_id"], client_name=r["client_name"], client_address=r["client_address"], site_address=r["site_address"], title=r["title"], rooms=[RoomIn(**x) for x in r["rooms"]], discount_pct=r["discount_pct"], notes=r["notes"],
                   lines=[LineIn(item_id=x["item_id"], label=x["label"], unit=x["unit"], qty=Decimal(x["qty"]), price_cents=x["price_cents"], vat=x["vat"], calc=x["calc"]) for x in r["lines"]])


def _need(exc: Incomplete):
    return api_error(422, "quote_incomplete", "Il me manque " + " ; ".join(exc.needs) + "." if not exc.needs[0].endswith("?") else exc.needs[0])


# ----------------------------------------------------------------------------- écrans

@router.get("")
async def everything(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready56(conn):
            return {"ready": False, "quotes": [], "items": [], "company": Company().model_dump(), "missing": [], "can_set": False}
        c = await company(conn, auth.tenant_id)
        rows = await fetch_all(conn, "SELECT id, year, seq, client_name, title, status, total_ttc, created_at FROM quote ORDER BY created_at DESC LIMIT 200")
        return {"ready": True, "quotes": [{"id": str(r["id"]), "number": number(r), "client_name": r["client_name"], "title": r["title"], "status": r["status"], "total_ttc": r["total_ttc"], "created_at": r["created_at"].isoformat()} for r in rows],
                "items": await items(conn), "company": c.model_dump(), "missing": missing(c), "can_set": auth.role in ("admin", "owner")}


@router.put("/entreprise")
async def set_company(body: Company, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        await execute(conn, "UPDATE tenant SET settings = settings || jsonb_build_object('devis', CAST(:v AS jsonb)) WHERE id = :t", v=j(body.model_dump()), t=auth.tenant_id)
        await audit(conn, auth, "devis.entreprise", None)
    return {"ok": True, "missing": missing(body)}


@router.post("/tarifs", status_code=201)
async def add_item(body: ItemIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        return await put_item(conn, auth, body)


@router.put("/tarifs/{item_id}")
async def edit_item(item_id: UUID, body: ItemIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        return await put_item(conn, auth, body, item_id)


@router.delete("/tarifs/{item_id}")
async def drop_item(item_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Retiré de la liste ; les devis déjà faits gardent leurs lignes."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        await execute(conn, "UPDATE quote_item SET archived_at = now() WHERE id = :i", i=item_id)
    return {"ok": True}


@router.post("", status_code=201, dependencies=[Depends(limit("quote_write", 120, 600))])
async def create(body: QuoteIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        try:
            return await write(conn, auth, body)
        except Incomplete as exc:
            raise _need(exc) from None


@router.get("/{quote_id}")
async def read(quote_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        return view(await load(conn, quote_id), await company(conn, auth.tenant_id))


@router.put("/{quote_id}", dependencies=[Depends(limit("quote_write", 120, 600))])
async def replace(quote_id: UUID, body: QuoteIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        try:
            return await write(conn, auth, body, quote_id)
        except Incomplete as exc:
            raise _need(exc) from None


@router.post("/{quote_id}/copie", status_code=201)
async def copy(quote_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        return await write(conn, auth, again(await load(conn, quote_id)))


@router.delete("/{quote_id}")
async def remove(quote_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        if (await load(conn, quote_id))["status"] in ("envoye", "accepte"):
            raise api_error(409, "quote_sent", "Ce devis est parti chez le client : il reste dans votre liste.")
        await execute(conn, "DELETE FROM quote WHERE id = :i", i=quote_id)
        await audit(conn, auth, "devis.supprime", str(quote_id))
    return {"ok": True}


class DecisionIn(BaseModel):
    status: Literal["accepte", "refuse", "envoye"]


@router.put("/{quote_id}/reponse")
async def decide(quote_id: UUID, body: DecisionIn, auth: Auth = Depends(member)) -> dict:
    """Ce que le client a répondu, noté par le professionnel. « envoye » : remis en main propre ou partagé depuis le téléphone."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        r, c = await load(conn, quote_id), await company(conn, auth.tenant_id)
        if r["status"] == "brouillon" and missing(c):
            raise api_error(409, "company_incomplete", f"Avant de donner ce devis à un client, complétez : {', '.join(missing(c))}.")
        await execute(conn, "UPDATE quote SET status = :s, sent_at = coalesce(sent_at, now()), decided_at = CASE WHEN :s = 'envoye' THEN NULL ELSE now() END, updated_at = now() WHERE id = :i", s=body.status, i=quote_id)
        await audit(conn, auth, "devis.reponse", str(quote_id), {"statut": body.status})
    return {"ok": True}


def link(r: dict) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}/api/public/devis/{r['token']}"


async def send_mail(conn, auth: Auth, quote_id: UUID) -> None:
    """Envoi par e-mail, après l'accord de la personne. Le client reçoit un lien vers le PDF."""
    from .inbox import send_message
    r, c = await load(conn, quote_id), await company(conn, auth.tenant_id)
    if gaps := missing(c):
        raise api_error(409, "company_incomplete", f"Avant d'envoyer un devis, complétez : {', '.join(gaps)}.")
    who = await clients._load(conn, str(r["client_id"])) if r["client_id"] else None
    if not who or not who["email"]:
        raise api_error(409, "no_address", "Ce client n'a pas d'adresse e-mail. Partagez le PDF depuis votre téléphone.")
    contact = await fetch_one(conn, "SELECT id FROM contact WHERE client_id = :c ORDER BY created_at DESC LIMIT 1", c=r["client_id"])
    await execute(conn, "UPDATE quote SET status = CASE WHEN status = 'brouillon' THEN 'envoye' ELSE status END, sent_at = coalesce(sent_at, now()), updated_at = now() WHERE id = :i", i=quote_id)
    await send_message(conn, auth.tenant_id, channel="email", to=who["email"], key="reply", contact_id=contact["id"] if contact else None, subject=f"Votre devis {number(r)}, {c.nom}",
                       body=f"Bonjour {who['first_name']},\n\nVoici votre devis « {r['title']} », d'un montant de {euros(r['total_ttc'])}{'' if c.regime == 'franchise' else ' TTC'}, valable jusqu'au {r['valid_until']:%d/%m/%Y} :\n{link(r)}\n\n"
                            f"Pour l'accepter, renvoyez-le signé ou répondez à ce message.\n\n— {c.nom}")
    await audit(conn, auth, "devis.envoi", str(quote_id))


async def pdf_of(conn, r: dict, c: Company) -> bytes:
    from ..devis_pdf import render
    return await asyncio.to_thread(render, view(r, c), c)


def _file(data: bytes, name: str) -> Response:
    return Response(content=data, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{name}.pdf"', "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"})


@router.get("/{quote_id}/pdf")
async def pdf(quote_id: UUID, auth: Auth = Depends(member)) -> Response:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        r, c = await load(conn, quote_id), await company(conn, auth.tenant_id)
    return _file(await pdf_of(conn, r, c), f"Devis-{number(r)}")


@public.get("/{token}", dependencies=[Depends(limit("quote_public", 60, 600))])
async def public_pdf(token: UUID) -> Response:
    """Le lien reçu par le client : un seul devis, et seulement après son envoi."""
    async with tx() as conn:
        found = await fetch_one(conn, "SELECT tenant_id, id FROM quote_by_token(:t)", t=token) if await lots.ready56(conn) else None
    if not found:
        raise api_error(404, "not_found", "Ce devis n'est plus disponible.")
    async with tx(tenant_id=found["tenant_id"]) as conn:
        r, c = await load(conn, found["id"]), await company(conn, found["tenant_id"])
    return _file(await pdf_of(conn, r, c), f"Devis-{number(r)}")


BASES_FR = {"sol": "surface au sol", "murs": "surface des murs", "plafond": "surface du plafond", "plinthes": "tour de la pièce", "libre": "quantité donnée"}


def when(d: Any) -> str:
    return (d if isinstance(d, date) else date.fromisoformat(d[:10])).strftime("%d/%m/%Y")
