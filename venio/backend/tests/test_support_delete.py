"""Contact avec Veanio (demandes, réponses) et suppression définitive d'un compte depuis le back-office."""
import uuid

import asyncpg
import pytest
from conftest import next_open_day, qualified_session, signup
from test_billing import FakeStripe
from test_crm import _sql, _staff
from test_page_design import _save, _up

from venio import storage
from venio.modules import account_mail


async def _tid(database, slug):
    return str((await _sql(database, "SELECT id FROM tenant WHERE slug = $1", slug, fetch=True))[0]["id"])


async def test_request_answer_and_reopen(client_factory, database):
    pro, other = client_factory(), client_factory()
    slug = (await signup(pro))["slug"]
    await signup(other)
    staff, _, _ = await _staff(client_factory, database, role="support")
    account_mail.outbox.clear()
    r = await pro.post("/api/support", json={"topic": "bug", "subject": "Agenda", "body": "Un créneau manque."})
    assert r.status_code == 201, r.text
    tid = r.json()["id"]
    sent = account_mail.outbox[-1]
    assert "Agenda" in sent["subject"] and f"/crm/demandes?id={tid}" in sent["body"] and sent["reply_to"]
    box = (await staff.get("/api/crm/support")).json()
    mine = next(t for t in box["tickets"] if t["id"] == tid)
    assert mine["status"] == "open" and mine["last_body"] == "Un créneau manque." and box["open"] >= 1
    assert (await staff.post(f"/api/crm/support/{tid}/messages", json={"body": "C'est corrigé."})).status_code == 201
    assert "C'est corrigé." in account_mail.outbox[-1]["body"]
    assert (await pro.get("/api/auth/me")).json()["support_unread"] == 1
    thread = (await pro.get(f"/api/support/{tid}")).json()
    assert thread["status"] == "answered" and [m["author"] for m in thread["messages"]] == ["client", "veanio"]
    assert (await pro.get("/api/auth/me")).json()["support_unread"] == 0
    assert (await staff.post(f"/api/crm/support/{tid}/status", json={"status": "closed"})).status_code == 200
    assert (await pro.post(f"/api/support/{tid}/messages", json={"body": "Encore un souci."})).status_code == 201
    assert (await staff.get(f"/api/crm/support/{tid}")).json()["status"] == "open"
    # Cloisonnement : une autre entreprise ne voit rien, un pro n'ouvre pas le back-office.
    assert (await other.get("/api/support")).json()["tickets"] == [] and (await other.get(f"/api/support/{tid}")).status_code == 404
    assert (await other.post(f"/api/support/{tid}/messages", json={"body": "x"})).status_code == 404
    assert (await pro.get("/api/crm/support")).status_code == 403
    assert (await staff.get("/api/crm/support", params={"tenant_id": await _tid(database, slug)})).json()["tickets"][0]["id"] == tid


async def test_contact_stays_open_without_subscription(client_factory, database):
    pro = client_factory()
    slug = (await signup(pro))["slug"]
    await _sql(database, "UPDATE subscription SET status = 'canceled' WHERE tenant_id = $1", uuid.UUID(await _tid(database, slug)))
    assert (await pro.get("/api/promotions")).status_code == 402
    assert (await pro.post("/api/support", json={"subject": "Reprendre", "body": "Je veux revenir."})).status_code == 201
    assert (await pro.post("/api/support", json={"subject": " ", "body": "x"})).status_code == 422


async def _full_account(client_factory, database):
    """Compte rempli : rendez-vous, photo, demande, promotion, parrainage, numéro."""
    pro, visitor = client_factory(), client_factory()
    me = await signup(pro)
    slug = me["slug"]
    photo = (await _up(pro)).json()["id"]
    await _save(pro, template="cinema", covers=[{"id": photo}])
    await pro.post("/api/support", json={"subject": "Aide", "body": "Bonjour"})
    await pro.post("/api/promotions", json={"name": "Offre", "kind": "percent", "value": 10, "all_services": True})
    sess = await qualified_session(visitor, slug)
    base = f"/api/public/{slug}/sessions/{sess['id']}"
    days = (await visitor.get(f"{base}/slots", params={"from": next_open_day(4).isoformat(), "days": 1}, headers=sess["headers"])).json()
    await visitor.post(f"{base}/hold", json={"start": days["days"][0]["slots"][0]["start"]}, headers=sess["headers"])
    r = await visitor.post(f"{base}/confirm", headers=sess["headers"], json={"first_name": "Léa", "email": "lea@venio-tests.fr", "phone": "0612345678", "accept_privacy": True})
    assert r.status_code == 200
    tid = await _tid(database, slug)
    name = (await _sql(database, "SELECT name FROM tenant WHERE slug = $1", slug, fetch=True))[0]["name"]
    return pro, slug, tid, name, photo


async def test_delete_erases_everything_and_nothing_else(client_factory, database):
    pro, slug, tid, name, photo = await _full_account(client_factory, database)
    neighbour = client_factory()
    other = (await signup(neighbour))["slug"]
    staff, _, _ = await _staff(client_factory, database, role="admin")
    number = "+3397" + str(uuid.uuid4().int)[:7]
    await _sql(database, "INSERT INTO twilio_number (e164, tenant_id, assigned_at) VALUES ($1, $2, now())", number, uuid.UUID(tid))
    key = f"{tid}/page/{photo}.webp"
    assert storage.read(key)
    p = (await staff.get(f"/api/crm/accounts/{tid}/deletion")).json()
    assert p["ready"] and p["bookings"] == p["upcoming"] == 1 and p["files"] == 2 and p["members"] == 1 and not p["live_subscription"]
    assert (await staff.post(f"/api/crm/accounts/{tid}/delete", json={"name": "Autre chose"})).status_code == 422
    r = await staff.post(f"/api/crm/accounts/{tid}/delete", json={"name": f" {name.upper()} "})
    assert r.status_code == 200 and r.json()["users_removed"] == 1, r.text
    # Plus aucune ligne de l'entreprise dans aucune table, fichiers effacés, numéro rendu au stock.
    tables = await _sql(database, "SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'tenant_id'", fetch=True)
    left = [t["table_name"] for t in tables if (await _sql(database, f"SELECT count(*) AS n FROM {t['table_name']} WHERE tenant_id = $1", uuid.UUID(tid), fetch=True))[0]["n"]]
    assert left == []
    with pytest.raises(FileNotFoundError):
        storage.read(key)
    assert (await _sql(database, "SELECT tenant_id FROM twilio_number WHERE e164 = $1", number, fetch=True))[0]["tenant_id"] is None
    assert (await client_factory().get(f"/api/public/{slug}")).status_code == 404 and (await pro.get("/api/auth/me")).status_code == 401
    assert (await neighbour.get("/api/auth/me")).status_code == 200 and (await client_factory().get(f"/api/public/{other}")).status_code == 200
    assert (await staff.get(f"/api/crm/accounts/{tid}")).status_code == 404
    log = (await staff.get("/api/crm/audit")).json()
    assert "account_delete" in str(log)


async def test_shared_and_staff_logins_survive(client_factory, database):
    staff, uid, _ = await _staff(client_factory, database, role="owner", with_workspace=True)
    row = (await _sql(database, "SELECT t.id, t.name FROM tenant t JOIN membership m ON m.tenant_id = t.id WHERE m.user_id = $1", uid, fetch=True))[0]
    r = await staff.post(f"/api/crm/accounts/{row['id']}/delete", json={"name": row["name"]})
    assert r.status_code == 200 and r.json()["users_removed"] == 0
    assert (await _sql(database, "SELECT count(*) AS n FROM app_user WHERE id = $1", uid, fetch=True))[0]["n"] == 1


async def test_delete_needs_an_admin(client_factory, database):
    pro, slug, tid, name, _ = await _full_account(client_factory, database)
    helper, _, _ = await _staff(client_factory, database, role="support")
    assert (await helper.post(f"/api/crm/accounts/{tid}/delete", json={"name": name})).status_code == 403
    assert (await pro.post(f"/api/crm/accounts/{tid}/delete", json={"name": name})).status_code == 403
    conn = await asyncpg.connect(database["app_url"].replace("postgresql+asyncpg://", "postgresql://"))
    try:   # même en SQL direct, le rôle applicatif ne peut rien supprimer sans être administrateur de l'équipe
        await conn.execute("SELECT set_config('app.tenant_id', $1, false)", tid)
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await conn.fetch("SELECT crm_delete_tenant($1)", uuid.UUID(tid))
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await conn.execute("DELETE FROM tenant WHERE id = $1", uuid.UUID(tid))
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await conn.fetch("SELECT * FROM crm_support_tickets()")
    finally:
        await conn.close()
    assert (await client_factory().get(f"/api/public/{slug}")).status_code == 200


async def test_subscription_is_stopped_first(client_factory, database, monkeypatch):
    from venio.billing import stripe_api
    from venio.config import get_settings
    pro = client_factory()
    slug = (await signup(pro))["slug"]
    tid = await _tid(database, slug)
    name = (await _sql(database, "SELECT name FROM tenant WHERE slug = $1", slug, fetch=True))[0]["name"]
    await _sql(database, "UPDATE subscription SET status = 'active', stripe_subscription_id = $2 WHERE tenant_id = $1", uuid.UUID(tid), f"sub_{tid[:8]}")
    staff, _, _ = await _staff(client_factory, database, role="owner")
    monkeypatch.setenv("VENIO_STRIPE_SECRET_KEY", "sk_test_fake")
    get_settings.cache_clear()
    calls, status = [], {"code": 500}

    def fake_delete(url, headers=None, timeout=None):
        calls.append(url)
        return FakeStripe()._resp(url, {"id": "sub"}) if status["code"] == 200 else stripe_api.httpx.Response(status["code"], json={"error": {"message": "panne"}})
    monkeypatch.setattr(stripe_api.httpx, "delete", fake_delete)
    try:
        assert (await staff.get(f"/api/crm/accounts/{tid}/deletion")).json()["live_subscription"] is True
        assert (await staff.post(f"/api/crm/accounts/{tid}/delete", json={"name": name})).status_code == 502
        assert (await client_factory().get(f"/api/public/{slug}")).status_code == 200   # rien n'a été supprimé
        status["code"] = 200
        r = await staff.post(f"/api/crm/accounts/{tid}/delete", json={"name": name})
        assert r.status_code == 200 and r.json()["subscription_stopped"] is True
        assert calls[-1].endswith(f"/subscriptions/sub_{tid[:8]}")
    finally:
        get_settings.cache_clear()
