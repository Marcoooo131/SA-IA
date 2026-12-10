"""Rappel SMS la veille, bilan mensuel, liste d'attente, fiches clients et notifications Web Push."""
from datetime import date
from uuid import UUID

import pytest

from conftest import signup
from test_deposits import _book


@pytest.fixture
def outbox():
    from venio.modules import account_mail
    account_mail.outbox.clear()
    yield account_mail.outbox
    account_mail.outbox.clear()


async def _sql(tenant_id, sql, **kw):
    from venio.db import fetch_all, tx
    async with tx(tenant_id=UUID(tenant_id)) as conn:
        return await fetch_all(conn, sql, **kw)


async def test_sms_reminder_scheduled_when_enabled(client_factory):
    pro = client_factory()
    t = await signup(pro)
    await _sql(t["tenant_id"], "UPDATE tenant SET settings = settings || '{\"sms_reminders\": true}'::jsonb WHERE id = :t RETURNING id",
               t=UUID(t["tenant_id"]))
    await _book(client_factory, t["slug"])
    rows = await _sql(t["tenant_id"], "SELECT id, channel, to_address FROM notification WHERE template_key = 'client_reminder_sms'")
    assert rows and rows[0]["channel"] == "sms" and rows[0]["to_address"] == "+33612345678"
    from venio.db import tx
    from venio.modules import notifications
    async with tx(tenant_id=UUID(t["tenant_id"])) as conn:
        result = await notifications.deliver(conn, rows[0]["id"])
    assert result in ("logged", "skipped")   # envois payants coupés en test : rien ne part, crédits rendus


async def test_monthly_report_sent_and_rescheduled(client_factory, outbox):
    from venio.db import tx
    from venio.modules import reports
    pro = client_factory()
    t = await signup(pro)
    await _book(client_factory, t["slug"])
    async with tx(tenant_id=UUID(t["tenant_id"])) as conn:
        r = await reports.build(conn, {"timezone": "Europe/Paris"}, date.today().replace(day=1))
        assert r["online_bookings"] >= 1
        assert await reports.run(conn, UUID(t["tenant_id"])) == "sent"
    assert any("bilan Veanio" in m["subject"] for m in outbox)
    jobs = await _sql(t["tenant_id"], "SELECT count(*) AS n FROM job WHERE tenant_id = :t AND kind = 'monthly_report'"
                                      " AND status = 'pending'", t=UUID(t["tenant_id"]))
    assert jobs[0]["n"] >= 2   # celui de l'inscription + le suivant


async def test_waitlist_notified_when_booking_cancelled(client_factory, outbox):
    pro = client_factory()
    t = await signup(pro)
    slug = t["slug"]
    anon = client_factory()
    r = await anon.post(f"/api/public/{slug}/waitlist", json={"first_name": "Zoé", "email": "zoe@venio-tests.fr", "accept_privacy": True})
    assert r.status_code == 201, r.text
    assert any("Liste d'attente" in m["subject"] for m in outbox)
    assert len((await pro.get("/api/waitlist")).json()["entries"]) == 1

    visitor, sess, base, contact, view = await _book(client_factory, slug)
    assert (await visitor.post(f"/api/public/{slug}/manage/{view['manage_token']}/cancel")).status_code == 200
    jobs = await _sql(t["tenant_id"], "SELECT ref_id FROM job WHERE tenant_id = :t AND kind = 'waitlist_notify'", t=UUID(t["tenant_id"]))
    assert len(jobs) == 1
    from venio.db import tx
    from venio.modules import waitlist
    async with tx(tenant_id=UUID(t["tenant_id"])) as conn:
        assert await waitlist.send_notice(conn, jobs[0]["ref_id"]) == "sent"
    mail = next(m for m in outbox if "créneau s'est libéré" in m["subject"])
    token = mail["body"].rsplit("/attente/", 1)[1].split()[0]
    assert (await anon.post(f"/api/public/{slug}/waitlist/leave/{token}")).json()["ok"] is True
    assert (await anon.post(f"/api/public/{slug}/waitlist/leave/abc.def")).status_code == 404
    assert (await pro.get("/api/waitlist")).json()["entries"] == []


async def test_client_file_with_history_and_note(client_factory):
    pro = client_factory()
    t = await signup(pro)
    await _book(client_factory, t["slug"])
    clients = (await pro.get("/api/clients")).json()["clients"]
    lea = next(c for c in clients if c["first_name"] == "Léa")
    assert lea["next_visit"] and lea["key"] == "e:lea@venio-tests.fr"
    assert (await pro.put("/api/clients/note", json={"key": lea["key"], "note": "Préfère le matin", "favorite": True})).status_code == 200
    d = (await pro.get("/api/clients/detail", params={"key": lea["key"]})).json()
    assert d["note"] == "Préfère le matin" and d["favorite"] and d["bookings"][0]["status"] == "confirmed"
    assert (await pro.get("/api/clients", params={"q": "lea@"})).json()["clients"][0]["favorite"] is True


async def test_push_subscription_and_new_booking_alert(client_factory, monkeypatch):
    from venio.config import get_settings
    from venio.modules import push
    pro = client_factory()
    t = await signup(pro)
    sub = {"endpoint": "https://push.example/abc", "keys": {"p256dh": "k", "auth": "a"}}
    assert (await pro.post("/api/push/subscribe", json=sub)).status_code == 503   # clés VAPID absentes
    monkeypatch.setenv("VENIO_VAPID_PUBLIC_KEY", "pub")
    monkeypatch.setenv("VENIO_VAPID_PRIVATE_KEY", "priv")
    get_settings.cache_clear()
    sent = []
    monkeypatch.setattr(push, "_send", lambda s, payload: sent.append(payload) or 201)
    try:
        assert (await pro.post("/api/push/subscribe", json=sub)).status_code == 200
        await _book(client_factory, t["slug"])
        jobs = await _sql(t["tenant_id"], "SELECT ref_id FROM job WHERE tenant_id = :t AND kind = 'push_new_booking'", t=UUID(t["tenant_id"]))
        from venio.db import tx
        async with tx(tenant_id=UUID(t["tenant_id"])) as conn:
            assert await push.send_booking(conn, jobs[0]["ref_id"]) == 1
        assert "Nouveau rendez-vous" in sent[0] and "Léa" in sent[0]
    finally:
        get_settings.cache_clear()
