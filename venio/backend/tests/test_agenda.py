"""Agenda du pro : ajout manuel, contrôles d'horaires, répétition, déplacement, fiche client, accès salarié."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from conftest import next_open_day, qualified_session, signup
from test_crm import _sql

from venio.db import execute, tx
from venio.security import hash_password

PARIS = ZoneInfo("Europe/Paris")


def _at(day, h, m=0):
    return datetime(day.year, day.month, day.day, h, m, tzinfo=PARIS).isoformat()


async def _setup(c):
    await signup(c, vertical="coiffure")
    svc = (await c.get("/api/settings/services")).json()[0]
    res = (await c.get("/api/settings/resources")).json()[0]
    # Horaires connus : 9 h – 18 h tous les jours de la semaine.
    r = await c.put(f"/api/settings/resources/{res['id']}/availability",
                    json={"rules": [{"weekday": d, "start_time": "09:00", "end_time": "18:00"} for d in range(1, 8)]})
    assert r.status_code == 200, r.text
    return svc, res


async def _add(c, svc, res, start, **kw):
    return await c.post("/api/agenda/bookings", json={"service_id": svc["id"], "resource_id": res["id"], "start": start,
                                                      "first_name": "Nora", "last_name": "Petit", "phone": "06 11 22 33 44", **kw})


async def _view(c, a, b=None):
    r = await c.get("/api/agenda", params={"from": a.isoformat(), "to": (b or a).isoformat()})
    assert r.status_code == 200, r.text
    return r.json()


async def test_manual_booking_and_agenda_view(client_factory, database):
    c = client_factory()
    svc, res = await _setup(c)
    day = next_open_day()
    r = await _add(c, svc, res, _at(day, 10), email="nora@venio-tests.fr", note="Frange longue", duration_min=75)
    assert r.status_code == 201, r.text
    bid = r.json()["created"][0]["id"]
    assert r.json()["emailed"] is True and r.json()["skipped"] == []

    d = await _view(c, day)
    (b,) = d["bookings"]
    assert b["id"] == bid and b["origin"] == "manual" and b["note"] == "Frange longue" and b["service_id"] == svc["id"]
    assert datetime.fromisoformat(b["ends_at"]) - datetime.fromisoformat(b["starts_at"]) == timedelta(minutes=75)
    assert b["client"]["visits"] == 0 and b["client"]["no_shows"] == 0
    assert d["resources"][0]["rules"][0] == {"weekday": 1, "start": "09:00", "end": "18:00"}

    # Confirmation et rappel partent au client ; l'entreprise ne se prévient pas elle-même. Pas compté comme « nouvelle demande ».
    keys = {x["template_key"] for x in await _sql(database, "SELECT template_key FROM notification WHERE booking_id = $1::uuid", bid, fetch=True)}
    assert keys == {"client_confirmation", "client_reminder", "client_review_request"}
    assert (await c.get("/api/dashboard")).json()["counts"]["new_requests"] == 0

    # Le créneau n'est plus proposé, ni à l'entreprise ni en ligne.
    s = (await c.get("/api/agenda/slots", params={"service_id": svc["id"], "from": day.isoformat(), "days": 1})).json()
    times = [x["time"] for x in s["days"][0]["slots"]]
    assert "10:00" not in times and "11:00" not in times and "09:00" in times

    # Fiche : réglages du client et lien de gestion.
    f = (await c.get(f"/api/agenda/bookings/{bid}")).json()
    assert f["email"] == "nora@venio-tests.fr" and "/rdv/" in f["manage_url"] and f["notes"][0]["body"] == "Frange longue" and f["reminder_at"]
    assert (await c.post(f"/api/agenda/bookings/{bid}/notes", json={"body": "Appeler avant"})).status_code == 201
    assert (await _view(c, day))["bookings"][0]["note"] == "Appeler avant"

    # Recherche par nom complet ou numéro.
    for q in ("nora petit", "Petit", "0611223344", "11 22 33"):
        assert [x["id"] for x in (await c.get("/api/agenda/search", params={"q": q})).json()] == [bid], q
    assert (await c.get("/api/agenda/search", params={"q": "inconnu"})).json() == []


async def test_rules_can_be_overridden_but_never_overlap(client_factory):
    c = client_factory()
    svc, res = await _setup(c)
    day = next_open_day()
    late = await _add(c, svc, res, _at(day, 20))
    assert late.status_code == 409 and late.json()["detail"]["code"] == "outside_hours" and late.json()["detail"]["forceable"] is True
    assert (await _add(c, svc, res, _at(day, 20), force=True)).status_code == 201

    await c.post("/api/settings/time-off", json={"resource_id": res["id"], "starts_at": _at(day, 14), "ends_at": _at(day, 15), "reason": "Fournisseur"})
    off = await _add(c, svc, res, _at(day, 14))
    assert off.json()["detail"]["code"] == "time_off" and "Fournisseur" in off.json()["detail"]["message"]
    assert (await _view(c, day))["time_off"][0]["reason"] == "Fournisseur"

    assert (await _add(c, svc, res, _at(day, 10))).status_code == 201
    busy = await _add(c, svc, res, _at(day, 10), force=True)
    assert busy.status_code == 409 and busy.json()["detail"]["code"] == "slot_busy" and busy.json()["detail"]["forceable"] is False
    # Refus : aucun client fantôme n'est créé.
    assert len((await c.get("/api/clients")).json()["clients"]) == 1
    assert (await _add(c, svc, res, _at(day, 11, 30), first_name="  ")).status_code == 422
    assert (await _add(c, svc, res, _at(day, 11, 30), email="pas-un-mail")).status_code == 422


async def test_buffer_needs_confirmation(client_factory):
    c = client_factory()
    svc, res = await _setup(c)
    r = await c.put(f"/api/settings/services/{svc['id']}", json={**svc, "duration_min": 60, "buffer_after_min": 15, "buffer_before_min": 0})
    assert r.status_code == 200, r.text
    day = next_open_day()
    assert (await _add(c, svc, res, _at(day, 10))).status_code == 201
    r = await _add(c, svc, res, _at(day, 11))
    assert r.json()["detail"]["code"] == "buffer" and r.json()["detail"]["forceable"] is True
    assert len((await _view(c, day))["bookings"]) == 1
    # Accepté par le pro : les deux rendez-vous se suivent, sans jamais se chevaucher.
    r = await _add(c, svc, res, _at(day, 11), force=True)
    assert r.status_code == 201, r.text
    assert (await _add(c, svc, res, _at(day, 9), force=True)).status_code == 201
    assert (await _add(c, svc, res, _at(day, 11, 30), force=True)).json()["detail"]["code"] == "slot_busy"


async def test_repeat_skips_conflicts_and_keeps_local_time(client_factory, database):
    c = client_factory()
    svc, res = await _setup(c)
    day = next_open_day()
    third = day + timedelta(weeks=4)
    await c.post("/api/settings/time-off", json={"resource_id": None, "starts_at": _at(third, 0), "ends_at": _at(third, 23), "reason": "Congés"})
    r = (await _add(c, svc, res, _at(day, 9), email="rep@venio-tests.fr", repeat_weeks=2, repeat_count=12)).json()
    assert len(r["created"]) + len(r["skipped"]) == 12 and any("Congés" in s["reason"] for s in r["skipped"])
    assert {datetime.fromisoformat(b["starts_at"]).astimezone(PARIS).hour for b in r["created"]} == {9}   # malgré le changement d'heure
    n = await _sql(database, "SELECT count(*) AS n FROM notification WHERE to_address = 'rep@venio-tests.fr' AND template_key = 'client_confirmation'", fetch=True)
    assert n[0]["n"] == 1   # une seule confirmation
    assert len((await c.get("/api/clients")).json()["clients"]) == 1


async def test_move_resize_notify_and_reopen(client_factory, database):
    c = client_factory()
    svc, res = await _setup(c)
    day = next_open_day()
    bid = (await _add(c, svc, res, _at(day, 10), email="m@venio-tests.fr")).json()["created"][0]["id"]
    other = (await _add(c, svc, res, _at(day, 15), first_name="Autre")).json()["created"][0]["id"]

    async def sent(key):
        return (await _sql(database, "SELECT count(*) AS n FROM notification WHERE booking_id = $1::uuid AND template_key = $2 AND status <> 'cancelled'", bid, key, fetch=True))[0]["n"]
    # Heure libre (pas seulement sur la grille des créneaux), durée conservée.
    r = await c.patch(f"/api/agenda/bookings/{bid}", json={"start": _at(day, 12, 10), "notify": False})
    assert r.status_code == 200 and r.json()["emailed"] is False and await sent("client_rescheduled") == 0
    due = (await _sql(database, "SELECT scheduled_for FROM notification WHERE booking_id = $1::uuid AND template_key = 'client_reminder' AND status = 'scheduled'", bid, fetch=True))
    assert [x["scheduled_for"].astimezone(PARIS).strftime("%H:%M") for x in due] == ["12:10"]   # le rappel suit
    r = await c.patch(f"/api/agenda/bookings/{bid}", json={"start": _at(day, 13), "duration_min": 90})
    assert r.json()["emailed"] is True and await sent("client_rescheduled") == 1 and await sent("business_rescheduled") == 0
    r = await c.patch(f"/api/agenda/bookings/{bid}", json={"start": _at(day, 15), "force": True})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "slot_busy"
    b = next(x for x in (await _view(c, day))["bookings"] if x["id"] == bid)
    assert datetime.fromisoformat(b["starts_at"]).astimezone(PARIS).hour == 13

    # « Absent » touché par erreur, puis rouvert ; impossible si le créneau a été repris.
    await c.patch(f"/api/bookings/{other}", json={"status": "no_show"})
    b = next(x for x in (await _view(c, day))["bookings"] if x["id"] == other)
    assert b["client"]["no_shows"] == 1
    assert (await c.patch(f"/api/agenda/bookings/{other}", json={"start": _at(day, 16)})).status_code == 409
    assert (await c.post(f"/api/agenda/bookings/{other}/reopen")).status_code == 200
    assert (await c.post(f"/api/agenda/bookings/{other}/reopen")).status_code == 409


async def test_existing_client_history(client_factory, database):
    c = client_factory()
    svc, res = await _setup(c)
    await c.put(f"/api/settings/services/{svc['id']}", json={**svc, "price_cents": 3500})
    day = next_open_day()
    first = (await _add(c, svc, res, _at(day, 10), email="fid@venio-tests.fr")).json()["created"][0]["id"]
    await _sql(database, "UPDATE booking SET starts_at = starts_at - interval '60 days', ends_at = ends_at - interval '60 days',"
                         " time_range = tstzrange(starts_at - interval '60 days', ends_at - interval '60 days'), status = 'completed' WHERE id = $1::uuid", first)
    key = (await c.get("/api/clients")).json()["clients"][0]["key"]
    await c.put("/api/clients/note", json={"key": key, "note": "Couleur 6.3", "favorite": True})
    bid = (await _add(c, svc, res, _at(day, 11), client_key=key, first_name="")).json()["created"][0]["id"]
    b = (await _view(c, day))["bookings"][0]
    assert b["client"]["visits"] == 1 and b["client"]["favorite"] is True and b["price_cents"] == 3500 and b["first_name"] == "Nora"
    f = (await c.get(f"/api/agenda/bookings/{bid}")).json()
    assert f["client_note"] == "Couleur 6.3" and f["spent_cents"] == 3500 and [h["id"] for h in f["history"]] == [first]
    assert (await _add(c, svc, res, _at(day, 14), client_key="e:personne@x.fr")).status_code == 404


async def test_employee_and_other_company_limits(client_factory):
    owner, other, emp, visitor = (client_factory() for _ in range(4))
    svc, res = await _setup(owner)
    await signup(other)
    day = next_open_day()
    mine = (await _add(owner, svc, res, _at(day, 10), note="Pour le patron")).json()["created"][0]["id"]
    sarah = (await owner.post("/api/team", json={"name": "Sarah", "email": "sarah-agenda@venio-tests.fr"})).json()["id"]
    theirs = (await _add(owner, svc, {"id": sarah}, _at(day, 10), first_name="Zoé", force=True)).json()["created"][0]["id"]
    async with tx() as conn:
        await execute(conn, "UPDATE app_user SET password_hash = :h WHERE email = 'sarah-agenda@venio-tests.fr'", h=hash_password("motdepasse-sarah"))
    assert (await emp.post("/api/auth/login", json={"email": "sarah-agenda@venio-tests.fr", "password": "motdepasse-sarah"})).status_code == 200

    d = await _view(emp, day)
    assert [b["id"] for b in d["bookings"]] == [theirs] and [r["id"] for r in d["resources"]] == [sarah]
    assert d["bookings"][0]["price_cents"] is None and d["bookings"][0]["client"]["key"] is None
    f = (await emp.get(f"/api/agenda/bookings/{theirs}")).json()
    assert f["history"] == [] and f["spent_cents"] is None and f["email"] is None and f["manage_url"] is None
    assert (await emp.post(f"/api/agenda/bookings/{theirs}/notes", json={"body": "Fait"})).status_code == 201
    assert (await emp.get(f"/api/agenda/bookings/{mine}")).status_code == 404
    assert (await emp.post(f"/api/agenda/bookings/{mine}/notes", json={"body": "x"})).status_code == 404
    assert (await _add(emp, svc, {"id": sarah}, _at(day, 14))).status_code == 403
    assert (await emp.patch(f"/api/agenda/bookings/{theirs}", json={"start": _at(day, 15)})).status_code == 403
    assert (await emp.get("/api/agenda/search", params={"q": "Nora"})).status_code == 403

    assert (await other.get(f"/api/agenda/bookings/{mine}")).status_code == 404
    assert (await other.patch(f"/api/agenda/bookings/{mine}", json={"start": _at(day, 15)})).status_code == 404
    assert (await _add(other, svc, res, _at(day, 15))).status_code == 404
    assert (await visitor.get("/api/agenda", params={"from": day.isoformat(), "to": day.isoformat()})).status_code == 401
    assert (await owner.get("/api/agenda", params={"from": "2026-01-01", "to": "2026-12-31"})).status_code == 422


async def test_online_booking_shows_origin(client_factory):
    owner, visitor = client_factory(), client_factory()
    t = await signup(owner)
    sess = await qualified_session(visitor, t["slug"])
    base = f"/api/public/{t['slug']}/sessions/{sess['id']}"
    day = next_open_day()
    s = (await visitor.get(f"{base}/slots", params={"from": day.isoformat(), "days": 1}, headers=sess["headers"])).json()
    await visitor.post(f"{base}/hold", json={"start": s["days"][0]["slots"][0]["start"]}, headers=sess["headers"])
    await visitor.post(f"{base}/confirm", headers=sess["headers"], json={"first_name": "Léa", "email": "lea@venio-tests.fr", "accept_privacy": True})
    (b,) = (await _view(owner, day))["bookings"]
    assert b["origin"] == "online" and b["deposit"] is None
    assert (await owner.get(f"/api/agenda/bookings/{b['id']}")).json()["answers"]
