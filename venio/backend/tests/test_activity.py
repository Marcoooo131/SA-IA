"""Fil d'activité (cloche), état des services sur l'accueil, nom du compte."""
from conftest import next_open_day, qualified_session, signup
from test_employees import _team


async def _book(visitor, slug, email="lea@venio-tests.fr"):
    sess = await qualified_session(visitor, slug)
    base = f"/api/public/{slug}/sessions/{sess['id']}"
    slots = (await visitor.get(f"{base}/slots", params={"from": next_open_day(4).isoformat(), "days": 1}, headers=sess["headers"])).json()
    await visitor.post(f"{base}/hold", json={"start": slots["days"][0]["slots"][0]["start"]}, headers=sess["headers"])
    r = await visitor.post(f"{base}/confirm", headers=sess["headers"], json={"first_name": "Léa", "last_name": "Durand", "email": email, "accept_privacy": True})
    assert r.status_code == 200, r.text
    return r.json()


async def test_feed_follows_what_clients_do(client_factory):
    pro, other, visitor = client_factory(), client_factory(), client_factory()
    slug = (await signup(pro))["slug"]
    await signup(other)
    assert (await pro.get("/api/activity")).json()["items"] == []
    view = await _book(visitor, slug)
    (item,) = (await pro.get("/api/activity")).json()["items"]
    assert item["kind"] == "confirmed" and item["text"].startswith("Léa Durand, ") and item["href"] == f"/app/agenda?rdv={item['booking_id']}"
    assert not item["todo"] and item["starts_at"]
    assert (await visitor.post(f"/api/public/{slug}/manage/{view['manage_token']}/cancel")).status_code == 200
    await visitor.post(f"/api/public/{slug}/requests", json={"kind": "sav", "name": "Paul", "email": "paul@venio-tests.fr", "message": "Porte à régler", "accept_privacy": True})
    items = (await pro.get("/api/activity")).json()["items"]
    assert [i["kind"] for i in items] == ["message", "cancelled", "confirmed"] and items[0]["todo"]
    assert len({i["id"] for i in items}) == 3
    assert (await other.get("/api/activity")).json()["items"] == []   # cloisonnement


async def test_employee_feed_has_only_own_bookings(client_factory):
    owner, emp, _, _, _, slug = await _team(client_factory)
    day = next_open_day(10)
    assert (await emp.post("/api/hr/me/absences", json={"type": "cp", "start_date": f"{day}", "end_date": f"{day}"})).status_code == 201
    assert [i["kind"] for i in (await owner.get("/api/activity")).json()["items"]] == ["absence"]
    assert (await emp.get("/api/activity")).json()["items"] == []
    assert (await emp.get("/api/activity/status")).status_code == 403


async def test_status_and_name(client_factory):
    pro = client_factory()
    await signup(pro)
    s = {x["key"]: x for x in (await pro.get("/api/activity/status")).json()["services"]}
    assert s["page"]["state"] == "on" and s["calls"]["state"] == "off" and s["push"]["state"] == "off"
    assert (await pro.put("/api/auth/me", json={"full_name": "  Camille   Petit "})).json() == {"full_name": "Camille Petit"}
    assert (await pro.get("/api/auth/me")).json()["user"]["full_name"] == "Camille Petit"
    assert (await pro.put("/api/auth/me", json={"full_name": "  a  "})).status_code == 422
    assert (await client_factory().put("/api/auth/me", json={"full_name": "Intrus"})).status_code == 401
