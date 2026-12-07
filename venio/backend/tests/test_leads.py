"""Formulaires du site vitrine : rendez-vous commercial et candidature de vendeur indépendant."""
import pytest


@pytest.fixture(autouse=True)
def outbox():
    from venio.modules import account_mail
    account_mail.outbox.clear()
    yield account_mail.outbox


MEETING = {"mode": "telephone", "name": "Paul Martin", "email": "paul@venio-tests.fr", "phone": "06 12 34 56 78",
           "company": "Martin Rénovation", "trade": "Plombier", "availability": "mardi matin", "accept_privacy": True}


async def test_meeting_request_goes_to_sales_inbox(client_factory, outbox):
    c = client_factory()
    assert (await c.post("/api/leads/meeting", json={**MEETING, "accept_privacy": False})).status_code == 422
    assert (await c.post("/api/leads/meeting", json={**MEETING, "phone": "abc"})).status_code == 422
    r = await c.post("/api/leads/meeting", json={**MEETING, "mode": "physique"})
    assert r.json()["detail"]["code"] == "city_required"
    r = await c.post("/api/leads/meeting", json=MEETING)
    assert r.status_code == 201, r.text
    mail = outbox[-1]
    assert mail["to"] == "veniopro.contact@gmail.com" and mail["reply_to"] == "paul@venio-tests.fr"
    assert "Appel téléphonique" in mail["subject"] and "mardi matin" in mail["body"] and "Plombier" in mail["body"]


async def test_honeypot_and_rate_limit(client_factory, outbox):
    c = client_factory()
    assert (await c.post("/api/leads/meeting", json={**MEETING, "website": "http://spam"})).status_code == 201
    assert not outbox
    codes = [(await c.post("/api/leads/reseller", json={"name": "Inès", "email": "ines@venio-tests.fr", "phone": "0612345678",
                                                       "city": "Lyon", "status": "micro", "experience": "Vente B2B",
                                                       "accept_privacy": True})).status_code for _ in range(6)]
    assert codes[0] == 201 and codes[-1] == 429
    mail = outbox[0]
    assert "vendeur indépendant" in mail["subject"] and "Micro-entrepreneur" in mail["body"] and "Lyon" in mail["body"]
