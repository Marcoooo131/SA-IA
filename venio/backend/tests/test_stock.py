"""Stock : consommation par rendez-vous, retour si annulé, commandes, alertes, lecture des prix sans service payant."""
import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from conftest import signup
from test_crm import _sql

from venio.modules import account_mail, stock, stock_prices
from venio.modules.stock_prices import PriceError, analyse, cents, supplier_name

URL = "https://www.gouiran-pro.fr/produits/couleur-60ml"


def _page(*blocks, head=""):
    return f"<html><head><title>Couleur</title>{head}" + "".join(f'<script type="application/ld+json">{json.dumps(b)}</script>' for b in blocks) + "</head><body>Livraison dès 4,90 €</body></html>"


def _product(price, currency="EUR", name="Couleur 60 ml", **kw):
    return {"@context": "https://schema.org", "@type": "Product", "name": name, "offers": {"@type": "Offer", "price": price, "priceCurrency": currency, **kw}}


def test_amounts_and_names():
    assert [cents(v) for v in ("12.90", "12,90 €", 12.9, "1 299,00", "1.299,00", "1,299.00", "1,299", "12.900000", 7, "0", "", None, "gratuit")] == [1290, 1290, 1290, 129900, 129900, 129900, 129900, 1290, 700, None, None, None, None]
    assert supplier_name(URL) == "Gouiran Pro" and supplier_name("https://shop.beaute.co.uk/x") == "Beaute" and supplier_name("https://a.b.metro.fr") == "Metro"


def test_price_is_read_only_when_published():
    f = analyse(_page({"@type": "Organization", "name": "X"}, {"@graph": [_product("8.90", availability="https://schema.org/InStock")]}), URL)
    assert (f.price_cents, f.name, f.available) == (890, "Couleur 60 ml", True)
    assert analyse(_page(_product("8.90", availability="http://schema.org/OutOfStock")), URL).available is False
    assert analyse(_page(_product("8.90"), _product("3.00", name="Autre produit conseillé")), URL).price_cents == 890
    assert analyse(_page(head='<meta property="product:price:amount" content="7,50"><meta property="product:price:currency" content="EUR">'), URL).price_cents == 750
    assert analyse('<div itemscope><span itemprop="price" content="6.20">6,20 €</span><meta itemprop="priceCurrency" content="EUR"></div>', URL).price_cents == 620
    ship = _product("8.90", shippingDetails={"@type": "OfferShippingDetails", "shippingRate": {"@type": "MonetaryAmount", "value": 4.9}}, priceSpecification=[{"@type": "UnitPriceSpecification", "price": "14.83"}])
    assert analyse(_page(ship), URL).price_cents == 890
    variants = {"@type": "Product", "name": "V", "offers": [{"@type": "Offer", "price": "5", "url": "/produits/petit"}, {"@type": "Offer", "price": "9", "url": "/produits/couleur-60ml"}]}
    assert analyse(_page(variants), URL).price_cents == 900
    variants["offers"][1]["url"] = "/autre"
    for page, words in ((_page(variants), "plusieurs prix"), (_page(_product("8.90", "USD")), "pas en euros"), (_page(), "pas lisible"),
                        (_page({"@type": "Product", "offers": {"@type": "AggregateOffer", "lowPrice": 5, "highPrice": 9, "priceCurrency": "EUR"}}), "pas lisible")):
        with pytest.raises(PriceError, match=words):
            analyse(page, URL)      # « 4,90 € » de livraison n'est jamais pris pour le prix


async def test_reading_respects_the_site(monkeypatch):
    asked = []

    async def fetch(url, *, kinds=("html",), ua=""):
        asked.append(url)
        assert "VeanioPrix" in ua
        return (url, "User-agent: *\nDisallow: /prive/") if url.endswith("/robots.txt") else (url, _page(_product("8.90")))
    monkeypatch.setattr(stock_prices.site_reader, "fetch", fetch)
    assert (await stock_prices.read(URL)).price_cents == 890
    with pytest.raises(PriceError, match="lecture automatique"):
        await stock_prices.read("https://www.gouiran-pro.fr/prive/x")
    assert asked == ["https://www.gouiran-pro.fr/robots.txt", URL, "https://www.gouiran-pro.fr/robots.txt"]
    for bad in ("ftp://x.fr/a", "javascript:alert(1)", "https://x.fr:8080/a", "bonjour"):
        with pytest.raises(PriceError):
            stock_prices.check_url(bad)
    monkeypatch.undo()
    with pytest.raises(PriceError):
        await stock_prices.read("http://127.0.0.1/prix")        # adresse privée


async def _shop(client_factory, database):
    c = client_factory()
    me = await signup(c)
    tenant = (await _sql(database, "SELECT id FROM tenant WHERE slug = $1", me["slug"], fetch=True))[0]["id"]
    return c, tenant, (await c.get("/api/settings/services")).json()


async def _noon(database, tenant):
    """Les messages ne partent qu'en journée : l'entreprise est placée là où il est midi, quelle que soit l'heure du test."""
    h = datetime.now(timezone.utc).hour
    await _sql(database, "UPDATE tenant SET timezone = $1 WHERE id = $2", f"Etc/GMT{h - 12:+d}" if h != 12 else "UTC", tenant)


async def _visit(database, tenant, service, start=-90, minutes=60, status="confirmed"):
    bid, now = uuid.uuid4(), datetime.now(timezone.utc)
    a, z = now + timedelta(minutes=start), now + timedelta(minutes=start + minutes)
    res = (await _sql(database, "SELECT id FROM resource WHERE tenant_id = $1 LIMIT 1", tenant, fetch=True))[0]["id"]
    await _sql(database, "INSERT INTO booking (id, tenant_id, service_id, resource_id, starts_at, ends_at, time_range, status) VALUES ($1, $2, $3, $4, $5, $6, tstzrange($5, $6), $7)", bid, tenant, uuid.UUID(service), res, a, z, status)
    return bid


def _item(**kw):
    return {"name": "Couleur 60 ml", "pack_label": "tube", "unit": "ml", "per_pack": 60, "quantity": 150, "alert_at": 60, **kw}


async def _get(c, name="Couleur 60 ml"):
    return next(i for i in (await c.get("/api/stock")).json()["items"] if i["name"] == name)


async def test_a_finished_visit_uses_the_products_once(client_factory, database):
    c, tenant, services = await _shop(client_factory, database)
    s = services[0]["id"]
    r = await c.post("/api/stock/items", json=_item(uses=[{"service_id": s, "amount": 40}]))
    assert r.status_code == 201, r.text
    item = r.json()
    assert (item["quantity"], item["level"], item["to_order"], item["need"]) == (150, "ok", 0, 0)
    await _sql(database, "UPDATE stock_use SET since = now() - interval '1 hour'")
    old = await _visit(database, tenant, s, start=-240)          # terminé avant le réglage : jamais déduit
    done, later = await _visit(database, tenant, s), await _visit(database, tenant, s, start=600)
    assert (await _get(c))["need"] == 40
    for _ in range(2):
        await _sql(database, "SELECT stock_settle()")
    assert (await _get(c))["quantity"] == 110
    log = (await c.get(f"/api/stock/items/{item['id']}/moves")).json()
    assert [(m["kind"], m["delta"], m["after"]) for m in log] == [("rendez-vous", -40, 110), ("inventaire", 150, 150)] and log[0]["service"] == services[0]["name"]
    await c.post(f"/api/stock/items/{item['id']}/move", json={"kind": "utilisation", "quantity": 10})
    # Le client n'est pas venu : la quantité revient, et l'historique reste juste.
    await _sql(database, "UPDATE booking SET status = 'no_show' WHERE id = $1", done)
    await _sql(database, "SELECT stock_settle()")
    assert (await _get(c))["quantity"] == 140
    assert [(m["delta"], m["after"]) for m in (await c.get(f"/api/stock/items/{item['id']}/moves")).json()] == [(-10, 140), (150, 150)]
    await _sql(database, "UPDATE booking SET status = 'completed' WHERE id = $1", done)
    await _sql(database, "SELECT stock_settle()")
    assert (await _get(c))["quantity"] == 100
    # Recompté depuis : le comptage fait foi, même si le rendez-vous est annulé ensuite.
    await c.post(f"/api/stock/items/{item['id']}/move", json={"kind": "inventaire", "quantity": 20})
    await _sql(database, "UPDATE booking SET status = 'cancelled' WHERE id = $1", done)
    await _sql(database, "SELECT stock_settle()")
    assert (await _get(c))["quantity"] == 20
    # Jamais sous zéro.
    await _sql(database, "UPDATE booking SET starts_at = now() - interval '2 hours', ends_at = now() - interval '1 minute', time_range = tstzrange(now() - interval '2 hours', now() - interval '1 minute') WHERE id = $1", later)
    await _sql(database, "SELECT stock_settle()")
    now = await _get(c)
    assert now["quantity"] == 0 and now["level"] == "vide" and now["to_order"] == 2
    assert (await c.get(f"/api/stock/items/{item['id']}/moves")).json()[0]["delta"] == -20
    assert old


async def test_buying_from_the_cheapest_supplier(client_factory, database):
    c, _, services = await _shop(client_factory, database)
    offers = [{"supplier": "Gouiran", "url": URL, "price_cents": 990}, {"supplier": "Grossiste", "packs": 6, "price_cents": 4800}, {"supplier": "gouiran", "url": URL + "?b", "price_cents": None}]
    item = (await c.post("/api/stock/items", json=_item(quantity=30, target=360, offers=offers))).json()
    assert item["level"] == "bas" and item["to_order"] == 6                       # 360 ml voulus, 30 en stock, par tube de 60
    data = (await c.get("/api/stock")).json()
    assert [s["name"] for s in data["suppliers"]] == ["Gouiran", "Grossiste"]
    best = next(o for o in item["offers"] if o["id"] == item["best_offer_id"])
    assert best["supplier"] == "Grossiste"                                        # 8 € le tube, contre 9,90 €
    assert (await c.put(f"/api/stock/suppliers/{best['supplier_id']}", json={"name": "Gouiran"})).status_code == 409
    assert (await c.put(f"/api/stock/suppliers/{best['supplier_id']}", json={"name": "Grossiste", "email": "commande@venio-tests.fr"})).status_code == 200
    r = await c.post("/api/stock/orders", json={"supplier_id": best["supplier_id"], "lines": [{"item_id": item["id"], "offer_id": best["id"], "lots": 2}]})
    assert r.status_code == 201, r.text
    now = await _get(c)
    assert now["on_order"] == 720 and now["to_order"] == 0 and now["level"] == "bas"
    order = (await c.get("/api/stock")).json()["orders"][0]
    line = order["lines"][0]
    assert (order["status"], line["label"], line["lots"], line["units"], line["price_cents"]) == ("commandee", "Couleur 60 ml (lot de 6)", 2, 360, 4800)
    assert (await c.post(f"/api/stock/orders/{order['id']}/receive", json={"lines": [{"id": line["id"], "lots": 1}]})).status_code == 200
    assert (await _get(c))["quantity"] == 390 and (await _get(c))["on_order"] == 0
    assert (await c.post(f"/api/stock/orders/{order['id']}/receive", json={"lines": [{"id": line["id"], "lots": 1}]})).status_code == 409   # pas deux fois
    r = await c.post("/api/stock/orders", json={"lines": [{"item_id": item["id"], "lots": 1}]})
    assert (await c.post(f"/api/stock/orders/{r.json()['id']}/cancel")).status_code == 200 and (await _get(c))["quantity"] == 390
    # Vu depuis une prestation, puis produit retiré.
    assert (await c.put(f"/api/stock/services/{services[0]['id']}", json=[{"item_id": item["id"], "amount": 12.5}])).status_code == 200
    assert (await _get(c))["uses"] == [{"service_id": services[0]["id"], "amount": 12.5}]
    assert (await c.delete(f"/api/stock/items/{item['id']}")).status_code == 200
    data = (await c.get("/api/stock")).json()
    assert data["items"] == [] and len(data["orders"]) == 2


async def test_bad_input_and_other_companies(client_factory, database):
    c, _, services = await _shop(client_factory, database)
    other, _, theirs = await _shop(client_factory, database)
    item = (await c.post("/api/stock/items", json=_item(offers=[{"supplier": "A", "url": URL}]))).json()
    assert (await other.get("/api/stock")).json()["items"] == []
    for method, path, body in (("post", f"items/{item['id']}/move", {"kind": "inventaire", "quantity": 1}), ("put", f"items/{item['id']}", _item()), ("delete", f"items/{item['id']}", None),
                               ("post", f"offers/{item['offers'][0]['id']}/check", None), ("post", "orders", {"lines": [{"item_id": item["id"], "lots": 1}]}),
                               ("put", f"services/{theirs[0]['id']}", [{"item_id": item["id"], "amount": 1}])):
        assert (await other.request(method.upper(), f"/api/stock/{path}", json=body)).status_code == 404, path
    for bad in (_item(name=" "), _item(per_pack=0), _item(quantity=-1), _item(offers=[{"supplier": "A", "url": "http://x.fr:22/a"}]), _item(uses=[{"service_id": services[0]["id"], "amount": 0}])):
        assert (await c.post("/api/stock/items", json=bad)).status_code == 422
    assert (await c.post("/api/stock/items", json=_item(uses=[{"service_id": theirs[0]["id"], "amount": 1}]))).status_code == 404
    export = (await c.get("/api/export")).json()
    assert len(export["stock_item"]) == 1 and export["stock_offer"][0]["url"] == URL


async def test_low_stock_is_told_once(client_factory, database, monkeypatch):
    c, tenant, _ = await _shop(client_factory, database)
    await _noon(database, tenant)
    a = (await c.post("/api/stock/items", json=_item(quantity=30))).json()
    await c.post("/api/stock/items", json=_item(name="Gants", unit="piece", pack_label="boîte", per_pack=100, quantity=0, alert_at=20))
    await c.post("/api/stock/items", json=_item(name="Sans alerte", quantity=0, alert_at=None))
    account_mail.outbox.clear()
    await stock.warn_low()
    assert not account_mail.outbox                                              # saisie toute récente : on attend
    await _sql(database, "UPDATE stock_item SET updated_at = now() - interval '1 hour'")
    for _ in range(2):
        await stock.warn_low()
    mails = [m for m in account_mail.outbox if "Gants" in m["body"]]             # d'autres entreprises vivent dans cette base
    assert len(mails) == 1 and mails[0]["subject"] == "2 produits bientôt finis"
    assert "Couleur 60 ml : il reste 30 ml" in mails[0]["body"] and "Gants : plus rien en stock" in mails[0]["body"] and "onglet=commander" in mails[0]["body"]
    await c.post(f"/api/stock/items/{a['id']}/move", json={"kind": "reception", "quantity": 100})   # remonté, puis redescendu : on prévient de nouveau
    await c.post(f"/api/stock/items/{a['id']}/move", json={"kind": "inventaire", "quantity": 10})
    await _sql(database, "UPDATE stock_item SET updated_at = now() - interval '1 hour'")
    await stock.warn_low()
    assert account_mail.outbox[-1]["subject"] == "Couleur 60 ml, bientôt fini"


async def test_a_lower_price_is_told(client_factory, database, monkeypatch):
    c, tenant, _ = await _shop(client_factory, database)
    await _sql(database, "UPDATE stock_offer SET watch = false")
    price = {"now": 990, "error": None}

    async def read(url):
        if price["error"]:
            raise PriceError(price["error"])
        return stock_prices.Found(price["now"], "Couleur 60 ml", True)
    monkeypatch.setattr(stock_prices, "read", read)
    r = (await c.post("/api/stock/link", json={"url": URL})).json()
    assert (r["supplier"], r["name"], r["price_cents"], r["error"]) == ("Gouiran Pro", "Couleur 60 ml", 990, None)
    item = (await c.post("/api/stock/items", json=_item(offers=[{"supplier": "Gouiran Pro", "url": URL, "price_cents": 990}]))).json()
    offer = item["offers"][0]["id"]
    account_mail.outbox.clear()

    async def daily():
        await _sql(database, "UPDATE stock_offer SET claimed_at = NULL")
        await _noon(database, tenant)
        await stock.read_prices()
        return (await _get(c))["offers"][0]

    o = await daily()
    assert (o["price_cents"], o["source"], o["was_cents"]) == (990, "site", None) and not account_mail.outbox
    price["now"] = 985
    assert (await daily())["price_cents"] == 985 and not account_mail.outbox     # cinq centimes : on ne dérange pas
    price["now"] = 790
    o = await daily()
    assert (o["price_cents"], o["was_cents"]) == (790, 985) and len(account_mail.outbox) == 1
    assert "Couleur 60 ml chez Gouiran Pro : 7,90 € au lieu de 9,85 € (−20 %)" in account_mail.outbox[0]["body"]
    price["now"] = 850
    assert (await daily())["price_cents"] == 850 and len(account_mail.outbox) == 1   # hausse : visible, sans message
    price["now"] = 79
    o = await daily()
    assert o["price_cents"] == 850 and "très différent" in o["error"] and len(account_mail.outbox) == 1
    price["error"] = "Ce site ne se laisse pas lire."
    o = await daily()
    assert o["price_cents"] == 850 and o["error"] == price["error"]
    price.update(error=None, now=800)
    r = await c.post(f"/api/stock/offers/{offer}/check")
    assert r.status_code == 200 and r.json()["offers"][0]["price_cents"] == 800 and r.json()["offers"][0]["error"] is None
    # Nouveau lien : l'ancien prix ne sert plus de comparaison.
    body = {**_item(), "offers": [{"id": offer, "supplier": "Gouiran Pro", "url": URL + "-bis", "price_cents": 500}]}
    o = (await c.put(f"/api/stock/items/{item['id']}", json=body)).json()["offers"][0]
    assert (o["price_cents"], o["was_cents"], o["checked_at"]) == (500, None, None)
