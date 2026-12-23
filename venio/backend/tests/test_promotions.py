"""Promotions : prix remisé partout (page, formulaire, acompte, emails, agenda, bilan), figé à la réservation."""
import uuid
from datetime import date, timedelta

import pytest
from conftest import next_open_day, qualified_session, signup
from test_crm import _sql

from venio.modules.promotions import apply, discounted, label, mail_line


def _p(kind="percent", value=20, **kw):
    return {"id": uuid.uuid4(), "name": "Offre", "kind": kind, "value": value, "all_services": True, "service_ids": [], "ends_on": None, "banner": True, **kw}


def test_price_rules():
    assert discounted(3500, "percent", 20) == 2800 and discounted(3333, "percent", 15) == 2833
    assert discounted(500, "amount", 1000) == 0 and discounted(None, "percent", 20) is None and discounted(None, "price", 900) == 900
    assert label("percent", 20) == "−20\u00a0%" and label("percent", 100) == "Offert" and label("amount", 1050) == "−10,50 €"
    svc = {"id": uuid.uuid4(), "price_cents": 3500, "price_from": False}
    best = apply(svc, [_p(value=10), _p("amount", 1000), _p("price", 9900)])   # la plus avantageuse, jamais plus cher
    assert best["price_cents"] == 2500 and best["promo"]["old_price_cents"] == 3500 and best["promo"]["old_price_label"] == "35 €"
    assert apply(svc, [_p("price", 9900)])["promo"] is None
    assert apply(svc, [_p(all_services=False, service_ids=[uuid.uuid4()])])["promo"] is None
    free = apply({**svc, "price_cents": None}, [_p()])
    assert free["price_cents"] is None and free["promo"]["label"] == "−20\u00a0%" and free["promo"]["old_price_label"] is None
    assert mail_line(None) == "" and "28 € au lieu de 35 €" in mail_line({"name": "Noël", "label": "−20\u00a0%", "price_cents": 2800, "old_price_cents": 3500})
    assert "€" not in mail_line({"name": "Noël", "label": "−20\u00a0%", "price_cents": 2800, "old_price_cents": 3500}, show_prices=False)


async def _priced(c, database, cents=5000):
    me = await signup(c)
    await _sql(database, "UPDATE service SET price_cents = $1 WHERE tenant_id = (SELECT id FROM tenant WHERE slug = $2)", cents, me["slug"])
    return me["slug"], (await c.get("/api/settings/services")).json()


def _body(**kw):
    return {"name": "Offre de Noël", "kind": "percent", "value": 20, "all_services": True, **kw}


async def test_promotion_shown_then_frozen_on_the_booking(client_factory, database):
    c, visitor = client_factory(), client_factory()
    slug, services = await _priced(c, database)
    r = await c.post("/api/promotions", json=_body(ends_on=(date.today() + timedelta(days=9)).isoformat()))
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    page = (await visitor.get(f"/api/public/{slug}")).json()
    s = page["services"][0]
    assert s["price_cents"] == 4000 and s["price_label"] == "40 €" and s["promo"]["old_price_label"] == "50 €" and "id" not in s
    sess = await qualified_session(visitor, slug)
    base = f"/api/public/{slug}/sessions/{sess['id']}"
    days = (await visitor.get(f"{base}/slots", params={"from": next_open_day(4).isoformat(), "days": 1}, headers=sess["headers"])).json()
    assert days["service"]["promo"]["label"] == "−20\u00a0%"
    assert (await visitor.post(f"{base}/hold", json={"start": days["days"][0]["slots"][0]["start"]}, headers=sess["headers"])).status_code == 200
    # La promotion s'arrête pendant que le client remplit ses coordonnées : le prix promis est tenu.
    assert (await c.delete(f"/api/promotions/{pid}")).status_code == 200
    r = await visitor.post(f"{base}/confirm", headers=sess["headers"], json={"first_name": "Léa", "email": "lea@venio-tests.fr", "phone": "0612345678", "accept_privacy": True})
    assert r.status_code == 200, r.text
    b = r.json()["booking"]
    assert b["promo"] == {"name": "Offre de Noël", "label": "−20\u00a0%", "price_cents": 4000, "old_price_cents": 5000}
    assert (await visitor.get(f"/api/public/{slug}")).json()["services"][0]["promo"] is None
    detail = (await c.get(f"/api/agenda/bookings/{b['id']}")).json()
    assert detail["price_cents"] == 4000 and detail["promo"]["old_price_cents"] == 5000
    # Emails au client et au professionnel.
    from venio.db import tx
    from venio.modules import notifications, reports
    tid = (await _sql(database, "SELECT id FROM tenant WHERE slug = $1", slug, fetch=True))[0]["id"]
    async with tx(tenant_id=tid) as conn:
        for key in ("client_confirmation", "client_reminder", "business_new_booking"):
            ctx = await notifications._context(conn, {"booking_id": b["id"], "tenant_id": tid, "template_key": key})
            assert "Offre de Noël (−20\u00a0%), 40 € au lieu de 50 €." in notifications.render(key, ctx)[1], key
        day = date.fromisoformat(b["starts_at"][:10]).replace(day=1)
        assert (await reports.build(conn, {"timezone": "Europe/Paris"}, day))["revenue_cents"] == 4000


async def test_dates_targets_and_hidden_prices(client_factory, database):
    c, visitor = client_factory(), client_factory()
    slug, services = await _priced(c, database)

    async def promo():
        return (await visitor.get(f"/api/public/{slug}")).json()["services"][0]["promo"]
    later = (date.today() + timedelta(days=3)).isoformat()
    past = (date.today() - timedelta(days=3)).isoformat()
    pid = (await c.post("/api/promotions", json=_body(starts_on=later))).json()["id"]
    assert await promo() is None and (await c.get("/api/promotions")).json()["promotions"][0]["status"] == "planned"
    await c.put(f"/api/promotions/{pid}", json=_body(ends_on=past))
    assert await promo() is None and (await c.get("/api/promotions")).json()["promotions"][0]["status"] == "ended"
    await c.put(f"/api/promotions/{pid}", json=_body(is_active=False))
    assert await promo() is None
    first = next(s["id"] for s in services if s["is_active"])
    assert (await c.put(f"/api/promotions/{pid}", json=_body(kind="price", value=2500, all_services=False, service_ids=[first]))).status_code == 200
    assert (await promo())["label"] == "Prix spécial"
    await _sql(database, "UPDATE tenant SET branding = branding || '{\"show_prices\": false}' WHERE slug = $1", slug)
    s = (await visitor.get(f"/api/public/{slug}")).json()["services"][0]
    assert s["price_cents"] is None and s["promo"]["old_price_cents"] is None and s["promo"]["name"] == "Offre de Noël"


@pytest.mark.parametrize("bad", [dict(value=0), dict(value=101), dict(all_services=False), dict(name="  "), dict(kind="price", value=100),
                                 dict(starts_on="2027-02-02", ends_on="2027-02-01"), dict(all_services=False, service_ids=[str(uuid.uuid4())])])
async def test_refused_promotions(client_factory, database, bad):
    c = client_factory()
    await signup(c)
    assert (await c.post("/api/promotions", json=_body(**bad))).status_code == 422


async def test_promotions_stay_in_their_own_company(client_factory, database):
    a, b, visitor = client_factory(), client_factory(), client_factory()
    await _priced(a, database)
    slug_b, _ = await _priced(b, database)
    pid = (await a.post("/api/promotions", json=_body())).json()["id"]
    assert (await b.get("/api/promotions")).json()["promotions"] == []
    assert (await b.put(f"/api/promotions/{pid}", json=_body())).status_code == 404
    assert (await b.delete(f"/api/promotions/{pid}")).status_code == 404
    assert (await visitor.get(f"/api/public/{slug_b}")).json()["services"][0]["promo"] is None


async def test_manual_booking_with_or_without_promotion(client_factory, database):
    c = client_factory()
    _, services = await _priced(c, database)
    await c.post("/api/promotions", json=_body())
    svc = next(s for s in services if s["is_active"] and s["resource_ids"])
    slots = (await c.get("/api/agenda/slots", params={"service_id": svc["id"], "from": next_open_day(4).isoformat(), "days": 1})).json()["days"][0]["slots"]
    prices = []
    for start, promo in ((slots[0]["start"], True), (slots[-1]["start"], False)):
        r = await c.post("/api/agenda/bookings", json={"service_id": svc["id"], "resource_id": svc["resource_ids"][0], "start": start, "first_name": "Ana", "promo": promo, "notify": False})
        assert r.status_code == 201, r.text
        bid = r.json()["created"][0]["id"]
        prices.append((await c.get(f"/api/agenda/bookings/{bid}")).json()["price_cents"])
    assert prices == [4000, 5000]
