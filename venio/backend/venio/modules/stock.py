"""Stock d'une entreprise : produits, quantité utilisée par prestation, fournisseurs, commandes d'achat, alertes.

- Un rendez-vous terminé sort du stock ce que sa prestation consomme (stock_settle, en base) ; annulé ou client absent, la quantité revient.
- Les quantités sont toujours dans l'unité consommée (ml, pièce…). « per_pack » dit combien en contient un tube, une boîte…
- Veanio ne commande ni ne paie rien à la place du pro : il prépare la liste, ouvre le lien du fournisseur, puis suit la commande.
- Prix : relus une fois par jour sur les liens donnés (stock_prices.py). Aucun appel extérieur pendant une transaction.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import date
from math import ceil
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, EmailStr, Field, field_validator

from ..billing.service import public_blocked
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..traduire import pour
from ..ratelimit import limit
from . import account_mail, alerts, lots, push, stock_prices
from .privacy import audit
from .stock_prices import PriceError

log = logging.getLogger("venio.stock")
router = APIRouter(prefix="/api/stock", tags=["stock"])
member, admin = require_role("member"), require_role("admin")

MAX_ITEMS = 500
AHEAD = 14                    # jours de rendez-vous regardés pour prévoir un manque
DROP_CENTS, DROP_SHARE = 10, 0.02   # baisse signalée à partir de dix centimes et 2 %
ODD = 0.4                     # un prix lu 60 % moins cher ressemble à une erreur de lecture : on demande de vérifier


# ----------------------------------------------------------------------------- entrées

class UseIn(BaseModel):
    service_id: UUID
    amount: float = Field(gt=0, le=1_000_000)


class OfferIn(BaseModel):
    id: UUID | None = None
    supplier: str = Field(min_length=1, max_length=80)
    url: str | None = Field(default=None, max_length=1000)
    packs: int = Field(default=1, ge=1, le=1000)
    price_cents: int | None = Field(default=None, ge=1, le=10_000_000)
    watch: bool = True

    @field_validator("supplier")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Indiquez le nom du fournisseur.")
        return v


class ItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    pack_label: str = Field(default="pièce", min_length=1, max_length=30)
    unit: Literal["piece", "utilisation", "ml", "g", "cm"] = "piece"
    per_pack: float = Field(default=1, gt=0, le=1_000_000)
    alert_at: float | None = Field(default=None, ge=0, le=100_000_000)
    target: float | None = Field(default=None, gt=0, le=100_000_000)
    uses: list[UseIn] = Field(default_factory=list, max_length=200)
    offers: list[OfferIn] = Field(default_factory=list, max_length=6)

    @field_validator("name", "pack_label")
    @classmethod
    def _text(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Ce champ ne peut pas être vide.")
        return v


class NewItemIn(ItemIn):
    quantity: float = Field(default=0, ge=0, le=100_000_000)


class MoveIn(BaseModel):
    kind: Literal["utilisation", "reception", "inventaire"]
    quantity: float = Field(ge=0, le=100_000_000)      # retiré, ajouté, ou compté


class ServiceUseIn(BaseModel):
    item_id: UUID
    amount: float = Field(gt=0, le=1_000_000)


class LinkIn(BaseModel):
    url: str = Field(min_length=4, max_length=1000)


class SupplierIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr | None = None


class OrderLineIn(BaseModel):
    item_id: UUID
    offer_id: UUID | None = None
    lots: int = Field(ge=1, le=1000)


class OrderIn(BaseModel):
    supplier_id: UUID | None = None
    expected_on: date | None = None
    lines: list[OrderLineIn] = Field(min_length=1, max_length=100)


class ReceivedIn(BaseModel):
    id: UUID
    lots: int = Field(ge=0, le=10_000)


class ReceiveIn(BaseModel):
    lines: list[ReceivedIn] = Field(min_length=1, max_length=100)


# ----------------------------------------------------------------------------- lecture

def best_offer(offers: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Le moins cher à l'unité achetée ; un produit en rupture ou sans prix passe après."""
    return min(offers, key=lambda o: (o["available"] is False, o["price_cents"] is None, (o["price_cents"] or 0) / o["packs"]), default=None)


def to_order(item: dict[str, Any]) -> int:
    """Nombre d'unités achetées (tubes, boîtes…) à commander maintenant ; 0 si le stock suffit."""
    here, alert = item["quantity"] + item["on_order"], item["alert_at"]
    if not ((alert is not None and here <= alert) or here < item["need"]):
        return 0
    goal = item["target"] or (max(alert * 2, alert + item["per_pack"]) if alert else item["per_pack"])
    return max(1, ceil(round((max(goal, item["need"] + (alert or 0)) - here) / item["per_pack"], 6)))


async def _items(conn, only: UUID | None = None) -> list[dict[str, Any]]:
    where = " AND i.id = :i" if only else ""
    p = {"i": only} if only else {}
    items = await fetch_all(conn, "SELECT i.id, i.name, i.pack_label, i.unit, i.per_pack, i.quantity, i.alert_at, i.target,"
                                  " coalesce((SELECT sum(l.lots * l.units) FROM stock_order_line l JOIN stock_order o ON o.id = l.order_id WHERE l.item_id = i.id AND o.status = 'commandee'), 0) AS on_order,"
                                  " coalesce((SELECT sum(u.amount) FROM stock_use u JOIN booking b ON b.service_id = u.service_id"
                                  f"   WHERE u.item_id = i.id AND b.status = 'confirmed' AND b.ends_at > now() AND b.starts_at < now() + interval '{AHEAD} days'), 0) AS need"
                                  f" FROM stock_item i WHERE i.archived_at IS NULL{where} ORDER BY lower(i.name)", **p)
    uses = await fetch_all(conn, f"SELECT i.item_id, i.service_id, i.amount FROM stock_use i{' WHERE i.item_id = :i' if only else ''}", **p)
    offers = await fetch_all(conn, "SELECT i.id, i.item_id, i.supplier_id, s.name AS supplier, i.url, i.packs, i.price_cents, i.was_cents, i.changed_at, i.source, i.watch, i.available, i.checked_at, i.error"
                                   f" FROM stock_offer i JOIN stock_supplier s ON s.id = i.supplier_id{' WHERE i.item_id = :i' if only else ''} ORDER BY i.created_at", **p)
    out = []
    for i in items:
        i = {k: float(v) if k in ("per_pack", "quantity", "alert_at", "target", "on_order", "need") and v is not None else v for k, v in i.items()}
        i["uses"] = [{"service_id": u["service_id"], "amount": float(u["amount"])} for u in uses if u["item_id"] == i["id"]]
        i["offers"] = [{k: v for k, v in o.items() if k != "item_id"} for o in offers if o["item_id"] == i["id"]]
        best = best_offer(i["offers"])
        out.append({**i, "best_offer_id": best["id"] if best else None, "to_order": to_order(i),
                    "level": "vide" if i["quantity"] <= 0 else "bas" if i["alert_at"] is not None and i["quantity"] <= i["alert_at"] else "ok"})
    return out


@router.get("")
async def overview(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready52(conn):
            return {"ready": False, "items": [], "suppliers": [], "services": [], "orders": []}
        items = await _items(conn)
        suppliers = await fetch_all(conn, "SELECT id, name, email FROM stock_supplier ORDER BY lower(name)")
        services = await fetch_all(conn, "SELECT id, name, price_cents, is_active FROM service WHERE is_active OR id IN (SELECT service_id FROM stock_use) ORDER BY is_active DESC, created_at")
        orders = await fetch_all(conn, "SELECT id, supplier_id, supplier_name, status, expected_on, created_at, closed_at FROM stock_order ORDER BY (status = 'commandee') DESC, created_at DESC LIMIT 40")
        lines = await fetch_all(conn, "SELECT l.id, l.order_id, l.item_id, l.label, l.lots, l.units, l.price_cents, l.received FROM stock_order_line l WHERE l.order_id = ANY(:o) ORDER BY lower(l.label)", o=[o["id"] for o in orders])
    return {"ready": True, "items": items, "suppliers": suppliers, "services": services,
            "orders": [{**o, "lines": [{**{k: v for k, v in ln.items() if k != "order_id"}, "units": float(ln["units"])} for ln in lines if ln["order_id"] == o["id"]]} for o in orders]}


# ----------------------------------------------------------------------------- produits

async def _save_uses(conn, auth: Auth, item_id: UUID, uses: list[UseIn]) -> None:
    wanted = {u.service_id: u.amount for u in uses}
    known = {r["id"] for r in await fetch_all(conn, "SELECT id FROM service WHERE id = ANY(:s)", s=list(wanted))}
    if set(wanted) - known:
        raise api_error(404, "not_found", "Prestation introuvable.")
    await execute(conn, "DELETE FROM stock_use WHERE item_id = :i AND NOT (service_id = ANY(:s))", i=item_id, s=list(wanted))
    for service, amount in wanted.items():
        await execute(conn, "INSERT INTO stock_use (tenant_id, item_id, service_id, amount) VALUES (:t, :i, :s, :a)"
                            " ON CONFLICT (item_id, service_id) DO UPDATE SET amount = excluded.amount", t=auth.tenant_id, i=item_id, s=service, a=amount)


async def _supplier(conn, auth: Auth, name: str) -> UUID:
    row = await fetch_one(conn, "INSERT INTO stock_supplier (tenant_id, name) VALUES (:t, :n) ON CONFLICT (tenant_id, lower(name)) DO UPDATE SET name = stock_supplier.name RETURNING id", t=auth.tenant_id, n=name)
    return row["id"]


async def _save_offers(conn, auth: Auth, item_id: UUID, offers: list[OfferIn]) -> None:
    old = {o["id"]: o for o in await fetch_all(conn, "SELECT * FROM stock_offer WHERE item_id = :i FOR UPDATE", i=item_id)}
    keep = {o.id for o in offers if o.id}
    if keep - set(old):
        raise api_error(404, "not_found", "Ce lien fournisseur n'existe plus. Rechargez la page.")
    await execute(conn, "DELETE FROM stock_offer WHERE item_id = :i AND NOT (id = ANY(:k))", i=item_id, k=list(keep))
    for o in offers:
        try:
            url = stock_prices.check_url(o.url) if o.url and o.url.strip() else None
        except PriceError as e:
            raise api_error(422, "bad_link", str(e)) from None
        v = {"s": await _supplier(conn, auth, o.supplier), "u": url, "n": o.packs, "p": o.price_cents, "w": o.watch}
        was = old.get(o.id) if o.id else None
        if was is None:
            await execute(conn, "INSERT INTO stock_offer (tenant_id, item_id, supplier_id, url, packs, price_cents, watch) VALUES (:t, :i, :s, :u, :n, :p, :w)", t=auth.tenant_id, i=item_id, **v)
            continue
        moved = url != was["url"] or o.packs != was["packs"]      # autre page ou autre lot : l'ancien prix ne se compare plus
        priced = o.price_cents != was["price_cents"]
        await execute(conn, "UPDATE stock_offer SET supplier_id = :s, url = :u, packs = :n, price_cents = :p, watch = :w"
                            + (", was_cents = NULL, changed_at = NULL, available = NULL, checked_at = NULL, claimed_at = NULL, error = NULL, source = 'main'" if moved
                               else ", was_cents = CASE WHEN CAST(:p AS integer) IS NULL THEN NULL ELSE price_cents END, changed_at = now(), source = 'main'" if priced else "")
                            + " WHERE id = :o", o=o.id, **v)


async def _one(conn, item_id: UUID) -> dict[str, Any]:
    rows = await _items(conn, item_id)
    if not rows:
        raise api_error(404, "not_found", "Produit introuvable.")
    return rows[0]


@router.post("/items", status_code=201)
async def create_item(body: NewItemIn, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        if (await fetch_one(conn, "SELECT count(*) AS n FROM stock_item WHERE archived_at IS NULL"))["n"] >= MAX_ITEMS:
            raise api_error(409, "too_many", f"Vous avez atteint {MAX_ITEMS} produits. Retirez ceux que vous n'utilisez plus.")
        row = await fetch_one(conn, "INSERT INTO stock_item (tenant_id, name, pack_label, unit, per_pack, quantity, alert_at, target) VALUES (:t, :n, :l, :u, :p, :q, :a, :g) RETURNING id",
                              t=auth.tenant_id, n=body.name, l=body.pack_label, u=body.unit, p=body.per_pack, q=body.quantity, a=body.alert_at, g=body.target)
        if body.quantity:
            await _log(conn, auth, row["id"], "inventaire", body.quantity, body.quantity)
        await _save_uses(conn, auth, row["id"], body.uses)
        await _save_offers(conn, auth, row["id"], body.offers)
        return await _one(conn, row["id"])


@router.put("/items/{item_id}")
async def update_item(item_id: UUID, body: ItemIn, auth: Auth = Depends(admin)) -> dict:
    """La quantité ne se change pas ici, mais par un mouvement : elle a pu bouger pendant la saisie."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        if not await fetch_one(conn, "UPDATE stock_item SET name = :n, pack_label = :l, unit = :u, per_pack = :p, alert_at = :a, target = :g, updated_at = now() WHERE id = :i AND archived_at IS NULL RETURNING id",
                               i=item_id, n=body.name, l=body.pack_label, u=body.unit, p=body.per_pack, a=body.alert_at, g=body.target):
            raise api_error(404, "not_found", "Produit introuvable.")
        await _save_uses(conn, auth, item_id, body.uses)
        await _save_offers(conn, auth, item_id, body.offers)
        return await _one(conn, item_id)


@router.delete("/items/{item_id}")
async def remove_item(item_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Retiré des listes ; l'historique et les commandes passées restent."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        row = await fetch_one(conn, "UPDATE stock_item SET archived_at = now() WHERE id = :i AND archived_at IS NULL RETURNING name", i=item_id)
        if not row:
            raise api_error(404, "not_found", "Produit introuvable.")
        await execute(conn, "DELETE FROM stock_use WHERE item_id = :i", i=item_id)
        await execute(conn, "DELETE FROM stock_offer WHERE item_id = :i", i=item_id)
        await audit(conn, auth, "stock.remove", row["name"], {})
    return {"ok": True}


async def _log(conn, auth: Auth, item_id: UUID, kind: str, delta: float, after: float, order_id: UUID | None = None) -> None:
    await execute(conn, "INSERT INTO stock_move (tenant_id, item_id, kind, delta, after, user_id, order_id) VALUES (:t, :i, :k, :d, :a, :u, :o)",
                  t=auth.tenant_id, i=item_id, k=kind, d=delta, a=after, u=auth.user_id, o=order_id)


@router.post("/items/{item_id}/move")
async def move(item_id: UUID, body: MoveIn, auth: Auth = Depends(member)) -> dict:
    """Produit utilisé hors rendez-vous, reçu sans commande, ou stock recompté."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        row = await fetch_one(conn, "SELECT quantity FROM stock_item WHERE id = :i AND archived_at IS NULL FOR UPDATE", i=item_id)
        if not row:
            raise api_error(404, "not_found", "Produit introuvable.")
        old, q = float(row["quantity"]), round(body.quantity, 2)
        new = q if body.kind == "inventaire" else round(old + q, 2) if body.kind == "reception" else max(0.0, round(old - q, 2))
        if new > 9_000_000_000:
            raise api_error(422, "too_big", "Cette quantité est trop grande.")
        await execute(conn, "UPDATE stock_item SET quantity = :q, updated_at = now() WHERE id = :i", q=new, i=item_id)
        await _log(conn, auth, item_id, body.kind, round(new - old, 2), new)
        return await _one(conn, item_id)


@router.get("/items/{item_id}/moves")
async def moves(item_id: UUID, auth: Auth = Depends(member)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        rows = await fetch_all(conn, "SELECT m.id, m.kind, m.delta, m.after, m.created_at, u.full_name AS by, s.name AS service, b.starts_at, o.supplier_name AS supplier FROM stock_move m"
                                     " LEFT JOIN app_user u ON u.id = m.user_id LEFT JOIN booking b ON b.id = m.booking_id LEFT JOIN service s ON s.id = b.service_id"
                                     " LEFT JOIN stock_order o ON o.id = m.order_id WHERE m.item_id = :i ORDER BY m.id DESC LIMIT 40", i=item_id)
    return [{**r, "delta": float(r["delta"]), "after": float(r["after"])} for r in rows]


@router.put("/services/{service_id}")
async def service_uses(service_id: UUID, body: list[ServiceUseIn], auth: Auth = Depends(admin)) -> dict:
    """Même réglage, vu depuis une prestation : tous les produits qu'elle consomme."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        if not await fetch_one(conn, "SELECT 1 AS ok FROM service WHERE id = :s", s=service_id):
            raise api_error(404, "not_found", "Prestation introuvable.")
        wanted = {u.item_id: u.amount for u in body}
        if len(await fetch_all(conn, "SELECT id FROM stock_item WHERE id = ANY(:i) AND archived_at IS NULL", i=list(wanted))) != len(wanted):
            raise api_error(404, "not_found", "Produit introuvable.")
        await execute(conn, "DELETE FROM stock_use WHERE service_id = :s AND NOT (item_id = ANY(:i))", s=service_id, i=list(wanted))
        for item, amount in wanted.items():
            await execute(conn, "INSERT INTO stock_use (tenant_id, item_id, service_id, amount) VALUES (:t, :i, :s, :a)"
                                " ON CONFLICT (item_id, service_id) DO UPDATE SET amount = excluded.amount", t=auth.tenant_id, i=item, s=service_id, a=amount)
    return {"ok": True}


# ----------------------------------------------------------------------------- prix et fournisseurs

@router.post("/link", dependencies=[Depends(limit("stock_link", 30, 600))])
async def read_link(body: LinkIn, auth: Auth = Depends(admin)) -> dict:
    """Lien collé : nom du fournisseur, du produit, et prix quand la page le publie."""
    try:
        url = stock_prices.check_url(body.url)
    except PriceError as e:
        raise api_error(422, "bad_link", str(e)) from None
    out: dict[str, Any] = {"url": url, "supplier": stock_prices.supplier_name(url), "name": None, "price_cents": None, "available": None, "error": None}
    try:
        f = await stock_prices.read(url)
        out.update(name=f.name, price_cents=f.price_cents, available=f.available)
    except PriceError as e:
        out["error"] = str(e)
    return out


def _eur(c: int) -> str:
    return f"{c / 100:.2f}".replace(".", ",").replace(",00", "") + " €"


async def _refresh(tenant_id: UUID, offer_id: UUID) -> dict[str, Any] | None:
    """Relit un prix. Rend la baisse à signaler, s'il y en a une."""
    async with tx(tenant_id=tenant_id) as conn:
        o = await fetch_one(conn, "SELECT o.url, o.price_cents FROM stock_offer o WHERE o.id = :o", o=offer_id)
    if not o or not o["url"]:
        return None
    try:
        found = await stock_prices.read(o["url"])
    except PriceError as e:
        async with tx(tenant_id=tenant_id) as conn:
            await execute(conn, "UPDATE stock_offer SET error = :e, claimed_at = now() WHERE id = :o AND url = :u", e=str(e)[:300], o=offer_id, u=o["url"])
        return None
    async with tx(tenant_id=tenant_id) as conn:
        row = await fetch_one(conn, "SELECT o.price_cents, o.url, i.name, s.name AS supplier FROM stock_offer o JOIN stock_item i ON i.id = o.item_id JOIN stock_supplier s ON s.id = o.supplier_id WHERE o.id = :o FOR UPDATE OF o", o=offer_id)
        if not row or row["url"] != o["url"]:       # lien changé pendant la lecture
            return None
        old, new = row["price_cents"], found.price_cents
        if old and new < old * ODD:
            await execute(conn, "UPDATE stock_offer SET error = :e, claimed_at = now(), checked_at = now() WHERE id = :o",
                          e=f"Prix lu très différent ({_eur(new)}). Ouvrez le lien pour vérifier, puis corrigez le prix.", o=offer_id)
            return None
        await execute(conn, "UPDATE stock_offer SET price_cents = :p, source = 'site', available = :a, checked_at = now(), claimed_at = now(), error = NULL,"
                            " was_cents = CASE WHEN price_cents IS DISTINCT FROM :p THEN price_cents ELSE was_cents END, changed_at = CASE WHEN price_cents IS DISTINCT FROM :p THEN now() ELSE changed_at END WHERE id = :o",
                      p=new, a=found.available, o=offer_id)
    if old and old - new >= max(DROP_CENTS, old * DROP_SHARE) and found.available is not False:
        return {"tenant_id": tenant_id, "name": row["name"], "supplier": row["supplier"], "old": old, "new": new}
    return None


@router.post("/offers/{offer_id}/check", dependencies=[Depends(limit("stock_check", 30, 600))])
async def check_offer(offer_id: UUID, auth: Auth = Depends(admin)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        o = await fetch_one(conn, "SELECT item_id, url FROM stock_offer WHERE id = :o", o=offer_id)
        if not o:
            raise api_error(404, "not_found", "Ce lien fournisseur n'existe plus.")
        if not o["url"]:
            raise api_error(409, "no_link", "Ajoutez d'abord le lien du produit chez ce fournisseur.")
    await _refresh(auth.tenant_id, offer_id)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return await _one(conn, o["item_id"])


@router.put("/suppliers/{supplier_id}")
async def update_supplier(supplier_id: UUID, body: SupplierIn, auth: Auth = Depends(admin)) -> dict:
    name = " ".join(body.name.split())
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        if not name or await fetch_one(conn, "SELECT 1 AS x FROM stock_supplier WHERE lower(name) = lower(:n) AND id <> :s", n=name, s=supplier_id):
            raise api_error(409, "exists", "Un autre fournisseur porte déjà ce nom.")
        if not await fetch_one(conn, "UPDATE stock_supplier SET name = :n, email = :e WHERE id = :s RETURNING id", n=name, e=body.email, s=supplier_id):
            raise api_error(404, "not_found", "Fournisseur introuvable.")
    return {"ok": True}


# ----------------------------------------------------------------------------- commandes d'achat

@router.post("/orders", status_code=201)
async def create_order(body: OrderIn, auth: Auth = Depends(admin)) -> dict:
    """Commande passée chez le fournisseur, notée ici pour la suivre."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        supplier = await fetch_one(conn, "SELECT id, name FROM stock_supplier WHERE id = :s", s=body.supplier_id) if body.supplier_id else None
        if body.supplier_id and not supplier:
            raise api_error(404, "not_found", "Fournisseur introuvable.")
        order = await fetch_one(conn, "INSERT INTO stock_order (tenant_id, supplier_id, supplier_name, expected_on, created_by) VALUES (:t, :s, :n, :d, :u) RETURNING id",
                                t=auth.tenant_id, s=supplier["id"] if supplier else None, n=supplier["name"] if supplier else "Sans fournisseur", d=body.expected_on, u=auth.user_id)
        for ln in body.lines:
            i = await fetch_one(conn, "SELECT i.name, i.pack_label, i.per_pack, o.packs, o.price_cents, o.id AS offer FROM stock_item i LEFT JOIN stock_offer o ON o.item_id = i.id AND o.id = CAST(:o AS uuid)"
                                      " WHERE i.id = :i AND i.archived_at IS NULL", i=ln.item_id, o=ln.offer_id)
            if not i or (ln.offer_id and not i["offer"]):
                raise api_error(404, "not_found", "Un produit de cette commande n'existe plus. Rechargez la page.")
            packs = i["packs"] or 1
            await execute(conn, "INSERT INTO stock_order_line (tenant_id, order_id, item_id, label, lots, units, price_cents) VALUES (:t, :o, :i, :l, :n, :u, :p)",
                          t=auth.tenant_id, o=order["id"], i=ln.item_id, l=i["name"] + (f" (lot de {packs})" if packs > 1 else ""), n=ln.lots, u=i["per_pack"] * packs, p=i["price_cents"])
    return {"id": order["id"]}


async def _open_order(conn, order_id: UUID) -> dict[str, Any]:
    o = await fetch_one(conn, "SELECT id, status FROM stock_order WHERE id = :o FOR UPDATE", o=order_id)
    if not o:
        raise api_error(404, "not_found", "Commande introuvable.")
    if o["status"] != "commandee":
        raise api_error(409, "closed", "Cette commande est déjà terminée.")
    return o


@router.post("/orders/{order_id}/receive")
async def receive_order(order_id: UUID, body: ReceiveIn, auth: Auth = Depends(member)) -> dict:
    """Colis reçu : ce qui est arrivé entre en stock, et la commande se termine."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        await _open_order(conn, order_id)
        got = {ln.id: ln.lots for ln in body.lines}
        lines = {ln["id"]: ln for ln in await fetch_all(conn, "SELECT * FROM stock_order_line WHERE order_id = :o ORDER BY item_id", o=order_id)}
        if set(got) - set(lines):
            raise api_error(404, "not_found", "Une ligne de cette commande n'existe plus. Rechargez la page.")
        for i, ln in lines.items():
            n = got.get(i, 0)
            await execute(conn, "UPDATE stock_order_line SET received = :n WHERE id = :i", n=n, i=i)
            if not n or not ln["item_id"]:
                continue
            added = float(ln["units"]) * n
            row = await fetch_one(conn, "UPDATE stock_item SET quantity = quantity + CAST(:q AS numeric), updated_at = now() WHERE id = :i AND archived_at IS NULL RETURNING quantity", q=added, i=ln["item_id"])
            if row:
                await _log(conn, auth, ln["item_id"], "reception", added, float(row["quantity"]), order_id)
        await execute(conn, "UPDATE stock_order SET status = 'recue', closed_at = now() WHERE id = :o", o=order_id)
    return {"ok": True}


@router.post("/orders/{order_id}/cancel")
async def cancel_order(order_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Retire la commande du suivi. Le fournisseur, lui, doit être prévenu par le pro."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need52(conn)
        await _open_order(conn, order_id)
        await execute(conn, "UPDATE stock_order SET status = 'annulee', closed_at = now() WHERE id = :o", o=order_id)
    return {"ok": True}


# ----------------------------------------------------------------------------- tâches de fond

def amount(value: float, unit: str) -> str:
    n = f"{value:g}".replace(".", ",") if value < 1e6 else f"{value:.0f}"
    many = abs(value) >= 2
    return f"{n} " + {"piece": "pièces" if many else "pièce", "utilisation": "utilisations" if many else "utilisation"}.get(unit, unit)


async def _tell(tenant_id: UUID, title: str, short: str, lines: list[str], closing: str, tab: str) -> None:
    """Un seul message par passage, sur le téléphone et par e-mail."""
    async with tx(tenant_id=tenant_id) as conn:
        if await public_blocked(conn):
            return
        t = await fetch_one(conn, "SELECT t.notification_email, t.settings, (SELECT u.email FROM membership m JOIN app_user u ON u.id = m.user_id WHERE m.tenant_id = t.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) AS owner FROM tenant t WHERE t.id = :t", t=tenant_id)
        tr = pour(t)
        title, short, lines, closing = tr(title), tr(short), [tr(x) for x in lines], tr(closing)
        try:
            async with conn.begin_nested():
                await push.send_all(conn, title, short[:160], "/app/stock")
        except Exception:  # noqa: BLE001 — l'e-mail part quand même
            log.warning("notification de stock non envoyée")
    to = t["notification_email"] or t["owner"]
    if to:
        await account_mail.send(to, title, tr("Bonjour,") + "\n\n" + "\n".join(f"- {x}" for x in lines) + f"\n\n{closing}\n{get_settings().public_base_url.rstrip('/')}/app/stock?onglet={tab}\n\n{tr("L'équipe Veanio")}")


async def warn_low() -> int:
    async with tx() as conn:
        due = await fetch_all(conn, "SELECT * FROM stock_low_due()")
    groups: dict[UUID, list[UUID]] = {}
    for d in due:
        groups.setdefault(d["tenant_id"], []).append(d["item_id"])
    for tenant_id, ids in groups.items():
        try:
            async with tx(tenant_id=tenant_id) as conn:
                rows = await fetch_all(conn, "SELECT name, quantity, unit FROM stock_item WHERE id = ANY(:i) ORDER BY quantity, lower(name)", i=ids)
            left = [f"{r['name']} : " + (f"il reste {amount(float(r['quantity']), r['unit'])}" if r["quantity"] > 0 else "plus rien en stock") for r in rows]
            title = left[0].split(" : ")[0][:60] + ", bientôt fini" if len(rows) == 1 else f"{len(rows)} produits bientôt finis"
            await _tell(tenant_id, title, ", ".join(r["name"] for r in rows), left, "Voir quoi commander, et chez qui :", "commander")
        except Exception as e:  # noqa: BLE001
            log.exception("alerte de stock bas")
            await alerts.record(e, "stock bas")
    return len(due)


async def read_prices() -> int:
    async with tx() as conn:
        due = await fetch_all(conn, "SELECT * FROM stock_offers_due()")
    drops: dict[UUID, list[dict[str, Any]]] = {}
    for d in due:
        try:
            if drop := await _refresh(d["tenant_id"], d["offer_id"]):
                drops.setdefault(d["tenant_id"], []).append(drop)
        except Exception as e:  # noqa: BLE001 — le lien suivant est lu quand même ; celui-ci attendra demain
            log.exception("lecture d'un prix")
            await alerts.record(e, "prix des fournisseurs")
    for tenant_id, found in drops.items():
        lines = [f"{x['name']} chez {x['supplier']} : {_eur(x['new'])} au lieu de {_eur(x['old'])} (−{round((x['old'] - x['new']) / x['old'] * 100)} %)" for x in found]
        try:
            await _tell(tenant_id, "Prix en baisse chez un fournisseur" if len(found) == 1 else f"{len(found)} prix en baisse chez vos fournisseurs", ", ".join(lines), lines,
                        "Prix lus aujourd'hui sur le site du fournisseur, à vérifier avant de commander :", "produits")
        except Exception as e:  # noqa: BLE001
            log.exception("alerte de prix")
            await alerts.record(e, "prix des fournisseurs")
    return len(due)


_running = asyncio.Lock()


async def tick(minute: int) -> None:
    """Appelé chaque minute par le worker, sans le bloquer."""
    if _running.locked():
        return
    async with _running:
        try:
            async with tx() as conn:
                if not await lots.ready52(conn):
                    return
                await fetch_all(conn, "SELECT stock_settle()")
            if minute % 15 == 6:
                await warn_low()
            if minute % 5 == 3:
                await read_prices()
        except Exception as e:  # noqa: BLE001
            log.exception("stock")
            await alerts.record(e, "stock")
