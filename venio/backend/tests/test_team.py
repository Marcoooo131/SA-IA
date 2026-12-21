"""Équipe : ajout de collaborateurs, accès salarié limité, attribution des rendez-vous."""
from conftest import next_open_day, qualified_session, signup

from venio.db import execute, fetch_one, tx
from venio.security import hash_password


async def _book(client, slug, slot_index=-1):
    sess = await qualified_session(client, slug)
    base = f"/api/public/{slug}/sessions/{sess['id']}"
    slots = (await client.get(f"{base}/slots", params={"from": next_open_day().isoformat(), "days": 1}, headers=sess["headers"])).json()
    await client.post(f"{base}/hold", json={"start": slots["days"][0]["slots"][slot_index]["start"]}, headers=sess["headers"])
    r = await client.post(f"{base}/confirm", headers=sess["headers"], json={
        "first_name": "Léa", "email": "lea@venio-tests.fr", "accept_privacy": True})
    assert r.status_code == 200, r.text


async def test_team_employee_access_and_assignment(client_factory, database):
    owner, visitor = client_factory(), client_factory()
    t = await signup(owner)
    team = (await owner.get("/api/team")).json()
    assert len(team["members"]) == 1
    me_res = team["members"][0]["id"]

    r = await owner.post("/api/team", json={"name": "Sarah Lemoine", "job_title": "Coiffeuse", "email": "sarah@venio-tests.fr"})
    assert r.status_code == 201, r.text
    sarah_res = r.json()["id"]
    team = (await owner.get("/api/team")).json()
    sarah = next(m for m in team["members"] if m["id"] == sarah_res)
    assert sarah["access"] == "invité" and sarah["email"] == "sarah@venio-tests.fr" and sarah["service_ids"]

    # Le salarié crée son mot de passe (ici directement) puis se connecte.
    async with tx() as conn:
        await execute(conn, "UPDATE app_user SET password_hash = :h WHERE email = 'sarah@venio-tests.fr'", h=hash_password("motdepasse-sarah"))
    emp = client_factory()
    assert (await emp.post("/api/auth/login", json={"email": "sarah@venio-tests.fr", "password": "motdepasse-sarah"})).status_code == 200
    me = (await emp.get("/api/auth/me")).json()
    assert me["role"] == "employee" and me["tenant"]["slug"] == t["slug"]
    for path in ("/api/clients", "/api/case-files", "/api/team", "/api/settings/profile", "/api/loyalty/program"):
        assert (await emp.get(path)).status_code == 403, path

    # Deux rendez-vous : le moteur les répartit ; on les attribue explicitement.
    await _book(visitor, t["slug"], -1)
    await _book(visitor, t["slug"], 0)
    day = next_open_day().isoformat()
    rows = (await owner.get("/api/bookings", params={"from": day, "to": day})).json()
    assert len(rows) == 2
    for b in rows:
        r = await owner.patch(f"/api/bookings/{b['id']}", json={"resource_id": me_res})
        assert r.status_code == 200, r.text
    assert (await emp.get("/api/bookings", params={"from": day, "to": day})).json() == []
    r = await owner.patch(f"/api/bookings/{rows[0]['id']}", json={"resource_id": sarah_res})
    assert r.json()["resource_name"] == "Sarah Lemoine"
    mine = (await emp.get("/api/bookings", params={"from": day, "to": day})).json()
    assert [b["id"] for b in mine] == [rows[0]["id"]]
    dash = (await emp.get("/api/dashboard")).json()
    assert dash["new_cases"] == [] and dash["counts"]["new_requests"] == 0

    # Le salarié peut marquer son rendez-vous terminé, pas le déplacer ni l'attribuer, ni toucher celui d'un autre.
    assert (await emp.patch(f"/api/bookings/{rows[0]['id']}", json={"resource_id": me_res})).status_code == 403
    assert (await emp.patch(f"/api/bookings/{rows[0]['id']}", json={"status": "cancelled"})).status_code == 403
    assert (await emp.patch(f"/api/bookings/{rows[1]['id']}", json={"status": "completed"})).status_code == 403

    # Retrait de l'accès : session fermée, rendez-vous conservés.
    assert (await owner.delete(f"/api/team/{sarah_res}/access")).status_code == 200
    assert (await emp.get("/api/auth/me")).status_code in (401, 403)
    rows = (await owner.get("/api/bookings", params={"from": day, "to": day})).json()
    assert len(rows) == 2

    # Prestations par collaborateur et désactivation.
    r = await owner.patch(f"/api/team/{sarah_res}", json={"service_ids": [], "is_active": False, "color": "#123456"})
    assert r.json()["service_ids"] == [] and r.json()["is_active"] is False and r.json()["color"] == "#123456"
    assert (await owner.patch(f"/api/team/{me_res}", json={"is_active": False})).status_code == 409

    # Les salariés ne peuvent pas gérer l'équipe d'une autre entreprise.
    other = client_factory()
    await signup(other)
    assert (await other.patch(f"/api/team/{sarah_res}", json={"name": "x"})).status_code == 404
    async with tx() as conn:
        assert await fetch_one(conn, "SELECT 1 FROM app_user WHERE email = 'sarah@venio-tests.fr'")
