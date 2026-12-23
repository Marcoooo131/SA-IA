"""Socle du lot 1 : base à jour, alertes sans donnée personnelle, rappels SMS arrêtables, mesure d'audience."""
import asyncpg
import pytest

from conftest import next_open_day, qualified_session, signup
from venio.config import get_settings
from venio.modules import account_mail, alerts, notifications


async def test_schema_check_sees_a_late_database(database):
    from venio.db import tx
    async with tx() as conn:
        assert await alerts.pending_migrations(conn) == []
    db = await asyncpg.connect(database["admin_url"])
    try:
        await db.execute("ALTER TABLE promotion RENAME TO promotion_x")
        async with tx() as conn:
            assert await alerts.pending_migrations(conn) == ["0036_promotions_contact_suppression.sql"]
        assert await alerts.check_schema() == ["0036_promotions_contact_suppression.sql"]
        assert "0036_promotions" in account_mail.outbox[-1]["body"]
    finally:
        await db.execute("ALTER TABLE promotion_x RENAME TO promotion")
        await db.close()


async def test_ready_endpoint(client_factory):
    r = await client_factory().get("/api/health/ready")
    assert r.status_code == 200 and r.json() == {"status": "ok", "database": True, "missing_migrations": 0}


async def test_alert_once_without_personal_data(client_factory, database):
    pro = client_factory()
    await signup(pro)
    from sqlalchemy.exc import DBAPIError

    from venio.db import execute, tx
    errors = []
    for mail in ("secret.client@exemple.fr", "autre.client@exemple.fr"):
        try:
            async with tx() as conn:
                await execute(conn, f"SELECT '{mail} 0612345678'::integer")
        except DBAPIError as exc:
            errors.append(exc)
    account_mail.outbox.clear()
    for exc in errors:
        await alerts.record(exc, "GET /api/essai")
    assert len(account_mail.outbox) == 1   # même erreur : un seul e-mail
    text = str(account_mail.outbox[0])
    assert "exemple.fr" not in text and "0612345678" not in text and "GET /api/essai" in text
    db = await asyncpg.connect(database["admin_url"])
    try:
        row = await db.fetchrow("SELECT count, message FROM app_error WHERE place LIKE 'GET /api/essai%'")
        assert row["count"] == 2 and "secret" not in row["message"]
        await db.execute("UPDATE app_error SET resolved_at = now()")
        await alerts.record(errors[0], "GET /api/essai")   # revenue après correction : nouvelle alerte
        assert len(account_mail.outbox) == 2
    finally:
        await db.close()


async def test_errors_page_is_for_staff_only(client_factory):
    pro = client_factory()
    await signup(pro)
    assert (await pro.get("/api/crm/pannes")).status_code in (401, 403, 404)
    assert (await pro.get("/api/crm/audience")).status_code in (401, 403, 404)


@pytest.fixture
def paid(monkeypatch):
    monkeypatch.setattr(get_settings(), "paid_sending_enabled", True)


async def _book_online(client_factory, phone="06 12 34 56 78"):
    pro, visitor = client_factory(), client_factory()
    await signup(pro)
    p = (await pro.get("/api/settings/profile")).json()
    slug = p["slug"]
    body = {k: p[k] for k in ("name", "notification_email", "timezone", "holidays_country", "branding", "public_profile", "settings")}
    body["settings"] = {**p["settings"], "sms_reminders": True}
    assert (await pro.put("/api/settings/profile", json=body)).status_code == 200
    s = await qualified_session(visitor, slug)
    day = next_open_day(5)
    base = f"/api/public/{slug}/sessions/{s['id']}"
    r = (await visitor.get(f"{base}/slots", params={"from": str(day), "days": 7}, headers=s["headers"])).json()
    days = r["days"]
    slot = next(x[0] for x in (days.values() if isinstance(days, dict) else [d["slots"] for d in days]) if x)
    assert (await visitor.post(f"{base}/hold", json={"start": slot["start"]}, headers=s["headers"])).status_code in (200, 201)
    out = await visitor.post(f"{base}/confirm", headers=s["headers"], json={
        "first_name": "Lou", "last_name": "Vidal", "email": "lou@exemple.fr", "phone": phone, "accept_privacy": True, "consent_sms_reminders": False,
        "address": {"line": "1 rue du Test", "postal_code": "35000", "city": "Rennes"}})
    assert out.status_code in (200, 201), out.text
    return pro, visitor, slug, out.json()["manage_token"]


async def test_sms_reminder_is_announced_and_can_be_stopped(client_factory, database, paid):
    pro, visitor, slug, token = await _book_online(client_factory)
    assert (await visitor.get(f"/api/public/{slug}")).json()["sms_reminders"] is True
    db = await asyncpg.connect(database["admin_url"])
    try:
        t = await db.fetchval("SELECT id FROM tenant WHERE slug = $1", slug)
        assert await db.fetchval("SELECT count(*) FROM consent WHERE tenant_id = $1 AND channel = 'sms'", t) == 0   # plus de faux refus
        sms = "SELECT status FROM notification WHERE tenant_id = $1 AND template_key = 'client_reminder_sms'"
        assert await db.fetchval(sms, t) == "scheduled"
        url = f"/api/public/{slug}/manage/{token}"
        assert (await visitor.get(url)).json()["sms"] == "on"
        assert (await visitor.post(f"{url}/sms", json={"stop": True})).json() == {"sms": "off"}
        assert await db.fetchval(sms, t) == "cancelled"
        assert (await visitor.get(url)).json()["sms"] == "off"
        assert (await visitor.post(f"{url}/sms", json={"stop": False})).json() == {"sms": "on"}
    finally:
        await db.close()


async def test_stop_after_planning_is_respected_at_sending_time(client_factory, database, paid):
    _, _, slug, _ = await _book_online(client_factory, "06 98 76 54 32")
    from venio.db import tx
    db = await asyncpg.connect(database["admin_url"])
    try:
        t = await db.fetchval("SELECT id FROM tenant WHERE slug = $1", slug)
        n = await db.fetchval("SELECT id FROM notification WHERE tenant_id = $1 AND template_key = 'client_reminder_sms'", t)
        await db.execute("INSERT INTO phone_exclusion (tenant_id, number, kind) VALUES ($1, '+33698765432', 'opt_out')", t)
    finally:
        await db.close()
    async with tx(tenant_id=t) as conn:
        assert await notifications.deliver(conn, n) == "skipped"


async def test_failed_sending_is_visible_to_the_pro(client_factory, database):
    pro, _, slug, _ = await _book_online(client_factory)
    db = await asyncpg.connect(database["admin_url"])
    try:
        await db.execute("UPDATE notification SET status = 'failed', scheduled_for = now() - interval '1 hour' WHERE template_key = 'client_confirmation'"
                         " AND tenant_id = (SELECT id FROM tenant WHERE slug = $1)", slug)
    finally:
        await db.close()
    items = (await pro.get("/api/activity")).json()["items"]
    assert any(i["kind"] == "failure" and "Lou" in i["text"] for i in items)


async def test_audience_counts_without_identifying(client_factory, database):
    c = client_factory()
    for body in ({"event": "visite", "page": "/", "ref": "l.instagram.com"}, {"event": "visite", "page": "/", "ref": "www.instagram.com"},
                 {"event": "page", "page": "/tarifs?x=1", "ref": ""}, {"event": "page", "page": "/app/clients/secret", "ref": "https://intranet.exemple/quelqu-un"}):
        assert (await c.post("/api/public/passage", json=body)).status_code == 204
    assert (await c.post("/api/public/passage", json={"event": "autre", "page": "/"})).status_code == 422
    db = await asyncpg.connect(database["admin_url"])
    try:
        rows = {(r["event"], r["page"], r["source"]): r["count"] for r in await db.fetch("SELECT * FROM site_stat")}
    finally:
        await db.close()
    assert rows == {("visite", "/", "instagram"): 2, ("page", "/tarifs", "direct"): 1, ("page", "autre", "autre"): 1}
