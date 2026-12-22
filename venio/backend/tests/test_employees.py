"""Employés : fiche, congés (demande, validation, agenda bloqué), heures, récapitulatif, choix de la personne par le client."""
import secrets
from datetime import date, timedelta
from decimal import Decimal

from conftest import next_open_day, qualified_session, signup
from test_agenda import _add, _at, _setup, _view

from venio.db import execute, fetch_one, tx
from venio.modules import account_mail, notifications
from venio.modules.employees import leave_period, measure
from venio.security import hash_password

WEEK = [(d, 9 * 60, 12 * 60) for d in range(1, 6)] + [(d, 14 * 60, 18 * 60) for d in range(1, 6)]


def _abs(a, b, **kw):
    return {"start_date": a, "end_date": b, "start_noon": False, "end_noon": False, **kw}


def test_days_counted_on_worked_days_only():
    # Du vendredi 1er au dimanche 10 mai 2026 : le 1er et le 8 mai sont fériés, restent lundi 4 à jeudi 7.
    assert measure(_abs(date(2026, 5, 1), date(2026, 5, 10)), WEEK, "FR") == (Decimal(4), 4 * 7 * 60)
    # Demi-journées : l'après-midi du lundi (4 h) jusqu'au mercredi midi (3 h).
    assert measure(_abs(date(2026, 5, 4), date(2026, 5, 6), start_noon=True, end_noon=True), WEEK, "FR") == (Decimal(2), (4 + 7 + 3) * 60)
    # Sans horaires : du lundi au vendredi, sans minutes.
    assert measure(_abs(date(2026, 5, 9), date(2026, 5, 11)), [], None) == (Decimal(1), 0)
    # Journée courte : l'après-midi du mercredi n'est pas travaillé, rien à décompter.
    short = [x for x in WEEK if x[0] != 3 or x[1] < 780]
    assert measure(_abs(date(2026, 5, 6), date(2026, 5, 6), start_noon=True), short, "FR") == (Decimal(0), 0)
    # Limité au mois demandé.
    assert measure(_abs(date(2026, 6, 29), date(2026, 7, 3)), WEEK, "FR", date(2026, 7, 1), date(2026, 7, 31))[0] == 3


def test_leave_period():
    assert leave_period(date(2026, 5, 31)) == (date(2025, 6, 1), date(2026, 5, 31))
    assert leave_period(date(2026, 6, 1)) == (date(2026, 6, 1), date(2027, 5, 31))
    assert leave_period(date(2026, 3, 1), 4) == (date(2025, 4, 1), date(2026, 3, 31))


async def _team(client_factory):
    """Responsable + Sarah, salariée connectée."""
    owner, emp = client_factory(), client_factory()
    svc, res = await _setup(owner)
    mail = f"{secrets.token_hex(4)}@venio-tests.fr"
    sid = (await owner.post("/api/team", json={"name": "Sarah Lemoine", "job_title": "Coiffeuse", "email": mail})).json()["id"]
    async with tx() as conn:
        await execute(conn, "UPDATE app_user SET password_hash = :h WHERE email = :m", h=hash_password("motdepasse-sarah"), m=mail)
    assert (await emp.post("/api/auth/login", json={"email": mail, "password": "motdepasse-sarah"})).status_code == 200
    slug = (await owner.get("/api/auth/me")).json()["tenant"]["slug"]
    return owner, emp, svc, res, sid, slug


async def test_employee_requests_leave_and_manager_decides(client_factory, database):
    owner, emp, svc, res, sid, _ = await _team(client_factory)
    account_mail.outbox.clear()
    day = next_open_day(10)
    r = await emp.post("/api/hr/me/absences", json={"type": "cp", "start_date": f"{day}", "end_date": f"{day}", "note": "Mariage"})
    assert r.status_code == 201, r.text
    aid = r.json()["id"]
    assert r.json()["status"] == "pending" and r.json()["days"] == 1
    assert "Sarah Lemoine" in str(account_mail.outbox[-1])
    # En attente : l'agenda n'est pas bloqué, et le doublon est refusé.
    assert (await _view(owner, day))["time_off"] == []
    dup = await emp.post("/api/hr/me/absences", json={"type": "rtt", "start_date": f"{day}", "end_date": f"{day}"})
    assert dup.status_code == 409 and dup.json()["detail"]["code"] == "already_absent"

    # Un rendez-vous tombe ce jour-là : le responsable est prévenu avant d'accepter.
    assert (await _add(owner, svc, {"id": sid}, _at(day, 10))).status_code == 201
    o = (await owner.get("/api/hr/overview", params={"month": f"{day:%Y-%m}"})).json()
    assert o["pending"]["absences"][0]["bookings"] == 1
    r = await owner.patch(f"/api/hr/absences/{aid}", json={"status": "approved", "answer": "Bon mariage !"})
    assert r.status_code == 200 and len(r.json()["bookings"]) == 1
    assert "acceptée" in str(account_mail.outbox[-1]) and "Bon mariage" in str(account_mail.outbox[-1])
    (off,) = (await _view(owner, day))["time_off"]
    assert off["resource_id"] == sid and off["reason"] == "Congés"
    # Ce blocage se gère dans Employés, pas depuis l'agenda.
    assert (await owner.delete(f"/api/settings/time-off/{off['id']}")).json()["detail"]["code"] == "hr_absence"
    assert (await owner.patch(f"/api/hr/absences/{aid}", json={"status": "refused"})).status_code == 409

    mine = (await emp.get("/api/hr/me")).json()
    assert mine["balance"]["leave_allowance"] == 35 and mine["balance"]["leave_auto"] is True and mine["absences"][0]["status"] == "approved"
    assert (await emp.delete(f"/api/hr/me/absences/{aid}")).status_code == 409   # déjà validée
    # Annulation : l'agenda se rouvre.
    assert (await owner.patch(f"/api/hr/absences/{aid}", json={"status": "cancelled"})).status_code == 200
    assert (await _view(owner, day))["time_off"] == []


async def test_sick_leave_stays_private_in_agenda(client_factory, database):
    owner, _, _, _, sid, _ = await _team(client_factory)
    day = next_open_day(5)
    r = await owner.post("/api/hr/absences", json={"resource_id": sid, "type": "sick", "start_date": f"{day}", "end_date": f"{day}"})
    assert r.status_code == 201 and r.json()["absence"]["status"] == "approved"
    (off,) = (await _view(owner, day))["time_off"]
    assert off["reason"] == "Absence" and "alad" not in str(off)


async def test_balance_adjustment_and_overtime_counter(client_factory, database):
    owner, emp, _, _, sid, _ = await _team(client_factory)
    r = await owner.put(f"/api/hr/members/{sid}", json={"leave_allowance": 30, "leave_adjust": 2.5, "contract_type": "cdi",
                                                        "start_date": "2024-09-01", "weekly_minutes": 2100, "note": "Clé n°2"})
    assert r.status_code == 200, r.text
    assert r.json()["balance"]["leave_left"] == 32.5 and r.json()["profile"]["contract_type"] == "cdi"
    # Un champ non envoyé n'est pas effacé ; une sortie avant l'entrée est refusée.
    assert (await owner.put(f"/api/hr/members/{sid}", json={"phone": "06"})).json()["profile"]["note"] == "Clé n°2"
    assert (await owner.put(f"/api/hr/members/{sid}", json={"end_date": "2024-01-01"})).status_code == 422

    today = date.today()
    r = await emp.post("/api/hr/me/entries", json={"day": f"{today}", "minutes": 120, "note": "Fermeture tardive"})
    assert r.status_code == 201 and r.json()["status"] == "pending"
    assert (await emp.post("/api/hr/me/entries", json={"day": f"{today + timedelta(days=3)}", "minutes": 60})).status_code == 422
    assert (await emp.get("/api/hr/me")).json()["balance"]["overtime_minutes"] == 0
    assert (await owner.patch(f"/api/hr/entries/{r.json()['id']}", json={"status": "approved"})).status_code == 200
    await owner.post("/api/hr/entries", json={"resource_id": sid, "day": f"{today}", "kind": "paid", "minutes": 45})
    assert (await emp.get("/api/hr/me")).json()["balance"]["overtime_minutes"] == 75
    recap = (await owner.get("/api/hr/recap", params={"month": f"{today:%Y-%m}"})).json()["rows"]
    row = next(x for x in recap if x["id"] == sid)
    assert row["overtime_minutes"] == 120 and row["paid_minutes"] == 45 and row["worked_minutes"] == row["planned_minutes"] + 120
    csv = await owner.get("/api/hr/export", params={"month": f"{today:%Y-%m}"})
    assert csv.status_code == 200 and csv.text.startswith("\ufeff") and "Sarah Lemoine;Coiffeuse;CDI" in csv.text


async def test_employee_sees_only_own_data_unless_team_agenda(client_factory, database):
    owner, emp, svc, res, sid, _ = await _team(client_factory)
    day = next_open_day()
    bid = (await _add(owner, svc, res, _at(day, 10))).json()["created"][0]["id"]
    for method, path in (("GET", "/api/hr/overview"), ("GET", f"/api/hr/members/{sid}"), ("GET", "/api/hr/recap?month=2026-12"),
                         ("PUT", "/api/hr/settings"), ("POST", "/api/hr/absences")):
        assert (await emp.request(method, path, json={})).status_code == 403, path
    assert (await _view(emp, day))["bookings"] == []
    await owner.put(f"/api/hr/members/{sid}", json={"agenda_scope": "team"})
    (b,) = (await _view(emp, day))["bookings"]
    assert b["id"] == bid and b["can_act"] is False and b["price_cents"] is None
    # Voir n'est pas modifier.
    assert (await emp.patch(f"/api/bookings/{bid}", json={"status": "no_show"})).status_code == 403
    assert (await emp.put(f"/api/agenda/bookings/{bid}/note", json={"note": "x"})).status_code in (403, 404, 405)


async def test_data_erased_only_after_departure(client_factory, database):
    owner, _, _, _, sid, _ = await _team(client_factory)
    day = next_open_day(5)
    await owner.post("/api/hr/absences", json={"resource_id": sid, "type": "cp", "start_date": f"{day}", "end_date": f"{day}"})
    assert (await owner.delete(f"/api/hr/members/{sid}/data")).status_code == 409
    await owner.patch(f"/api/team/{sid}", json={"is_active": False})
    assert (await owner.delete(f"/api/hr/members/{sid}/data")).status_code == 200
    assert (await owner.get(f"/api/hr/members/{sid}")).json() == {"absences": [], "entries": []}
    assert (await _view(owner, day))["time_off"] == []


async def test_other_company_cannot_reach_employees(client_factory, database):
    owner, _, _, _, sid, _ = await _team(client_factory)
    other = client_factory()
    await signup(other)
    day = next_open_day(5)
    assert (await other.get(f"/api/hr/members/{sid}")).status_code == 404
    assert (await other.put(f"/api/hr/members/{sid}", json={"note": "x"})).status_code == 404
    assert (await other.post("/api/hr/absences", json={"resource_id": sid, "type": "cp", "start_date": f"{day}", "end_date": f"{day}"})).status_code == 404


async def test_client_chooses_employee(client_factory, database):
    owner, visitor = client_factory(), client_factory()
    slug = (await signup(owner))["slug"]
    sid = (await owner.post("/api/team", json={"name": "Sarah Lemoine"})).json()["id"]
    first = (await owner.get("/api/team")).json()["members"][0]["id"]
    sess = await qualified_session(visitor, slug)
    base, h = f"/api/public/{slug}/sessions/{sess['id']}", sess["headers"]
    q = {"from": next_open_day().isoformat(), "days": 7}
    # Désactivé par défaut : rien n'est montré, et une demande forcée est ignorée.
    assert (await visitor.get(f"{base}/slots", params=q, headers=h)).json()["staff"] == {"mode": "off", "members": []}

    await owner.put("/api/hr/settings", json={"staff_choice": "required"})
    s = (await visitor.get(f"{base}/slots", params=q, headers=h)).json()
    assert s["staff"]["mode"] == "required" and "Sarah" in [m["name"] for m in s["staff"]["members"]] and "Lemoine" not in str(s["staff"])
    assert not any(d["slots"] for d in s["days"])
    s = (await visitor.get(f"{base}/slots", params={**q, "staff": sid}, headers=h)).json()
    start = next(d for d in s["days"] if d["slots"])["slots"][0]["start"]
    assert (await visitor.post(f"{base}/hold", json={"start": start}, headers=h)).json()["detail"]["code"] == "staff_required"
    assert (await visitor.post(f"{base}/hold", json={"start": start, "staff": sid}, headers=h)).status_code in (200, 201)
    r = await visitor.post(f"{base}/confirm", headers=h, json={"first_name": "Léa", "email": "lea@venio-tests.fr", "accept_privacy": True})
    assert r.status_code == 200 and r.json()["booking"]["staff_name"] == "Sarah", r.text
    token = r.json()["manage_url"].rsplit("/", 1)[1]

    # La confirmation envoyée au client nomme la personne choisie, sans son nom de famille.
    async with tx(tenant_id=(await owner.get("/api/auth/me")).json()["tenant"]["id"]) as conn:
        n = await fetch_one(conn, "SELECT * FROM notification WHERE template_key = 'client_confirmation'")
        text = notifications.render("client_confirmation", await notifications._context(conn, n))[1]
    assert "» avec Sarah " in text and "Lemoine" not in text

    # En déplaçant son rendez-vous, le client garde Sarah, même si l'autre personne est libre.
    m = (await visitor.get(f"/api/public/{slug}/manage/{token}/slots", params=q)).json()
    new = [x["start"] for d in m["days"] for x in d["slots"] if x["start"] != start][3]
    r = await visitor.post(f"/api/public/{slug}/manage/{token}/reschedule", json={"start": new})
    assert r.status_code == 200, r.text
    day = date.fromisoformat(new[:10])
    (b,) = (await _view(owner, day))["bookings"]
    assert b["resource_id"] == sid and b["staff_requested"] is True
    # Confié à quelqu'un d'autre par le responsable : la mention disparaît.
    await owner.patch(f"/api/bookings/{b['id']}", json={"resource_id": first})
    assert (await _view(owner, day))["bookings"][0]["staff_requested"] is False

    # Personne masquée : elle n'est plus proposée ni acceptée.
    await owner.put(f"/api/hr/members/{sid}", json={"public_visible": False})
    s2 = await qualified_session(client_factory(), slug)
    r = await visitor.get(f"/api/public/{slug}/sessions/{s2['id']}/slots", params={**q, "staff": sid}, headers=s2["headers"])
    assert r.status_code == 409 and r.json()["detail"]["code"] == "staff_unavailable"
    # Le profil enregistré ensuite dans Paramètres ne remet pas le choix à zéro.
    p = (await owner.get("/api/settings/profile")).json()
    assert p["settings"]["staff_choice"] == "required"


async def test_everything_works_before_the_migration(client_factory, database, monkeypatch):
    from venio.modules import staffing

    async def absent(conn):
        return False
    owner = client_factory()
    await signup(owner)
    monkeypatch.setattr(staffing, "ready", absent)
    assert (await owner.get("/api/hr/overview")).json()["detail"]["code"] == "migration_needed"
    d = next_open_day()
    assert (await owner.get("/api/agenda", params={"from": f"{d}", "to": f"{d}"})).status_code == 200
    assert (await owner.get("/api/team")).status_code == 200
