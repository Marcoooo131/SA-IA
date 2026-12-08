"""Ligne « téléphone de l'entreprise » : MacroDroid signale l'appel manqué, Veanio renvoie le SMS à envoyer."""
import uuid

import asyncpg
import pytest
from conftest import signup


@pytest.fixture(autouse=True)
def _open_hours(monkeypatch):
    from venio.telephony import rules
    monkeypatch.setattr(rules, "in_window", lambda local, cfg, is_holiday: True)


@pytest.fixture
def no_network(monkeypatch):
    from venio.modules import notifications

    def forbidden(*a, **k):
        raise AssertionError("aucun appel réseau ne doit partir")
    monkeypatch.setattr(notifications.httpx, "post", forbidden)


async def _phone_tenant(client_factory, config=None):
    pro = client_factory()
    await signup(pro, company=f"Renov {uuid.uuid4().hex[:6]}")
    assert (await pro.put("/api/missed-calls/settings", json={"enabled": True, "config": config or {}})).status_code == 200
    # La ligne de test ne compte pas dans les lignes de l'offre : on peut ajouter le téléphone ensuite.
    assert (await pro.post("/api/missed-calls/lines", json={"label": "Test"})).status_code == 201
    r = await pro.post("/api/missed-calls/lines", json={"label": "Mon téléphone", "mode": "phone", "business_number": "06 99 99 99 99"})
    assert r.status_code == 201, r.text
    line = r.json()
    assert line["is_phone"] and line["phone_url"].endswith("?from=") and "/api/telephony/phone/" in line["phone_url"]
    return pro, line, line["phone_url"].split("://", 1)[1].split("/", 1)[1]   # chemin relatif /api/…?from=


async def test_missed_call_returns_sms_text_once(client_factory, no_network, database):
    pro, line, path = await _phone_tenant(client_factory)
    caller = client_factory()
    # Essai depuis MacroDroid, sans numéro : connexion confirmée, aucun SMS.
    test = await caller.get("/" + path.split("?")[0])
    assert test.status_code == 200 and "OK" in test.text and "http" not in test.text
    # « + » non encodé dans l'adresse : reçu comme une espace, reconstitué.
    r = await caller.get("/" + path + "+33612345678")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")
    assert "http" in r.text and "/c/" in r.text and "Renov" in r.text
    # Le même appel signalé deux fois (nouvel essai de MacroDroid) renvoie le même texte, sans second envoi.
    again = await caller.post("/" + path.split("?")[0], json={"from": "06 12 34 56 78"})
    assert again.text == r.text
    calls = (await pro.get("/api/missed-calls/calls")).json()
    phone_calls = [c for c in calls if not c["is_test"]]
    assert len(phone_calls) == 1 and phone_calls[0]["decision"] == "sent"
    assert phone_calls[0]["sms_provider"] == "phone" and phone_calls[0]["sms_status"] == "sent" and phone_calls[0]["credits"] == 0
    # Aucun crédit SMS Veanio consommé, aucun envoi programmé côté serveur.
    conn = await asyncpg.connect(database["admin_url"])
    try:
        used = await conn.fetchval("SELECT coalesce(sum(value), 0) FROM usage_counter WHERE key = 'sms_credits'"
                                   " AND tenant_id = (SELECT tenant_id FROM telephony_line WHERE id = $1)", uuid.UUID(line["id"]))
        assert used == 0
    finally:
        await conn.close()
    from venio.modules.notifications import run_due_jobs
    await run_due_jobs()   # la tâche d'évaluation restante ne fait rien (décision déjà prise)
    assert len([c for c in (await pro.get("/api/missed-calls/calls")).json() if not c["is_test"]]) == 1


@pytest.mark.parametrize("number,expected", [
    ("", "OK"),                         # numéro absent : simple essai de connexion
    ("0140000000", "fixe"),             # pas un mobile
    ("0162000000", "marchage"),         # préfixe de démarchage
    ("0699999999", "exclu"),            # le numéro de l'entreprise elle-même
])
async def test_no_sms_cases_never_contain_a_link(client_factory, no_network, number, expected):
    _, _, path = await _phone_tenant(client_factory)
    r = await client_factory().get("/" + path + number)
    assert r.status_code == 200 and "http" not in r.text and expected in r.text


async def test_outside_hours_is_skipped_not_deferred(client_factory, no_network, monkeypatch):
    from venio.telephony import rules
    monkeypatch.setattr(rules, "in_window", lambda local, cfg, is_holiday: False)
    pro, _, path = await _phone_tenant(client_factory)
    r = await client_factory().get("/" + path + "0611111111")
    assert "http" not in r.text and "horaires" in r.text
    call = [c for c in (await pro.get("/api/missed-calls/calls")).json() if not c["is_test"]][0]
    assert call["decision"] == "not_sent" and call["reason"] == "outside_hours_phone"


async def test_paused_line_unknown_token_and_rotation(client_factory, no_network):
    pro, line, path = await _phone_tenant(client_factory)
    visitor = client_factory()
    assert (await visitor.get("/api/telephony/phone/inconnu?from=0611111111")).status_code == 404
    await pro.patch(f"/api/missed-calls/lines/{line['id']}", json={"status": "paused"})
    assert "pause" in (await visitor.get("/" + path + "0622222222")).text
    await pro.patch(f"/api/missed-calls/lines/{line['id']}", json={"status": "active"})
    new = (await pro.post(f"/api/missed-calls/lines/{line['id']}/token")).json()
    assert new["phone_url"] != line["phone_url"]
    assert (await visitor.get("/" + path + "0633333333")).status_code == 404          # l'ancienne adresse ne marche plus
    new_path = new["phone_url"].split("://", 1)[1].split("/", 1)[1]
    assert "http" in (await visitor.get("/" + new_path + "0633333333")).text
    # Une seule ligne réelle dans l'offre.
    assert (await pro.post("/api/missed-calls/lines", json={"label": "Autre", "mode": "phone"})).status_code == 409
