"""Réponse automatique depuis l'application Android : le téléphone signale l'appel, Veanio décide, le téléphone rend compte.

Aucun SMS réel : le serveur n'en envoie jamais pour cette ligne, et ``no_network`` interdit tout appel réseau."""
import time
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from conftest import signup

from venio.modules.phone_app import CONSENT_VERSION

DEFAULT = "Bonjour {prenom}, nous sommes actuellement indisponibles. Nous vous recontacterons rapidement."


@pytest.fixture(autouse=True)
def _open_hours(monkeypatch):
    from venio.telephony import rules
    monkeypatch.setattr(rules, "in_window", lambda local, cfg, is_holiday: True)


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    from venio.modules import notifications

    def forbidden(*a, **k):
        raise AssertionError("aucun appel réseau ne doit partir")
    monkeypatch.setattr(notifications.httpx, "post", forbidden)


def ms(ago: float = 5) -> int:
    return int((time.time() - ago) * 1000)


class Phone:
    """Le téléphone du professionnel, vu du serveur."""

    def __init__(self, client, token):
        self.client, self.headers = client, {"Authorization": f"Bearer {token}"}

    async def call(self, number="06 12 34 56 78", at=None, **extra):
        r = await self.client.post("/api/telephony/app/calls", json={"number": number, "at": at or ms(), "now": ms(0), **extra}, headers=self.headers)
        assert r.status_code == 200, r.text
        return r.json()

    async def status(self, recovery_id, status, error=None):
        r = await self.client.post("/api/telephony/app/status", json={"recovery_id": recovery_id, "status": status, "error": error}, headers=self.headers)
        assert r.status_code == 200, r.text
        return r.json()["status"]


def connect_body(install="install-0001", **extra):
    return {"install_id": install, "label": "Samsung SM-A546B", "app_version": "2.60", "android_sdk": 36, "consent_version": CONSENT_VERSION, "accept": True, **extra}


async def _pro(client_factory, config=None, enabled=True):
    pro = client_factory()
    await signup(pro, company=f"Renov {uuid.uuid4().hex[:6]}")
    r = await pro.post("/api/missed-calls/phone/connect", json=connect_body())
    assert r.status_code == 201, r.text
    r2 = await pro.put("/api/missed-calls/settings", json={"enabled": enabled, "config": {"tone": "personnalise", "custom_text": DEFAULT, **(config or {})}})
    assert r2.status_code == 200, r2.text
    return pro, Phone(client_factory(), r.json()["token"])


async def _calls(pro):
    return (await pro.get("/api/missed-calls/calls")).json()


async def test_missed_call_is_answered_then_reported(client_factory):
    pro, tel = await _pro(client_factory)
    r = await tel.call()
    assert r["action"] == "send" and r["to"] == "+33612345678"
    assert r["text"] == "Bonjour, nous sommes actuellement indisponibles. Nous vous recontacterons rapidement."
    # Rien n'est dit « envoyé » tant que le téléphone ne l'a pas confirmé.
    [row] = await _calls(pro)
    assert row["sms_status"] == "sending" and row["phone_status"] == "to_send" and row["sms_provider"] == "app" and row["credits"] == 0
    assert await tel.status(r["recovery_id"], "sent") == "sent"
    assert await tel.status(r["recovery_id"], "delivered") == "delivered"
    assert await tel.status(r["recovery_id"], "failed", "trop tard") == "delivered"       # un compte rendu tardif ne fait jamais reculer
    [row] = await _calls(pro)
    assert row["sms_status"] == "sent" and row["phone_status"] == "delivered" and row["kind"] == "missed" and row["client_key"] is None
    st = (await pro.get("/api/missed-calls/stats")).json()
    assert st["sent"] == 1 and st["credits"]["used"] == 0
    from venio.modules.notifications import run_due_jobs
    await run_due_jobs()       # le serveur n'a rien à envoyer lui-même
    assert len(await _calls(pro)) == 1


async def test_same_call_never_gives_two_sms(client_factory):
    pro, tel = await _pro(client_factory)
    at = ms(30)
    first = await tel.call(at=at)
    # Coupure avant la réponse : le téléphone redemande, même texte, même lien, même décision.
    again = await tel.call("+33612345678", at=at)
    assert again["action"] == "send" and again["recovery_id"] == first["recovery_id"] and again["text"] == first["text"]
    await tel.status(first["recovery_id"], "sent")
    assert (await tel.call(at=at))["action"] == "done"
    assert len(await _calls(pro)) == 1


async def test_two_calls_in_a_row_give_one_sms(client_factory):
    pro, tel = await _pro(client_factory)
    first = await tel.call(at=ms(60))
    await tel.status(first["recovery_id"], "sent")
    second = await tel.call(at=ms(10))
    assert second["action"] == "skip" and second["reason"] == "burst"
    assert len(await _calls(pro)) == 2       # les deux appels restent dans l'historique
    # Le SMS n'est pas parti du tout : l'appel suivant a droit à sa réponse.
    other = await tel.call("0611111111", at=ms(60))
    await tel.status(other["recovery_id"], "failed", "Pas de réseau mobile")
    assert (await tel.call("0611111111", at=ms(10)))["action"] == "send"
    failed = next(r for r in await _calls(pro) if r["phone_status"] == "failed")
    assert failed["sms_status"] == "failed" and failed["phone_error"] == "Pas de réseau mobile"


@pytest.mark.parametrize("extra,config,reason", [
    ({"number": None}, {}, "masked"),
    ({"number": "anonymous"}, {}, "masked"),
    ({"number": "3639"}, {}, "invalid"),
    ({"number": "0140000000"}, {}, "not_mobile"),
    ({"number": "0162000000"}, {}, "telemarketing"),
    ({"kind": "rejected"}, {}, "rejected_off"),
    ({"kind": "rejected"}, {"rejected_calls": "send"}, "sent"),
    ({"ring_seconds": 1.5}, {}, "too_short"),
    ({"ring_seconds": 12}, {}, "sent"),
    ({"is_contact": True}, {}, "phone_contact"),
    ({"is_contact": True}, {"phone_contacts": "send"}, "sent"),
    ({"is_contact": False}, {"unknown_numbers": "skip", "phone_contacts": "send"}, "unknown_number"),
    ({"talked_since": True}, {}, "called_back"),
])
async def test_who_gets_an_answer(client_factory, extra, config, reason):
    pro, tel = await _pro(client_factory, config)
    r = await tel.call(**extra)
    assert (r["reason"], r["action"]) == (reason, "send" if reason == "sent" else "skip")
    assert (r["text"] is not None) == (reason == "sent") and r["reason_label"]
    [row] = await _calls(pro)
    assert row["reason"] == reason


async def test_known_client_is_named_and_never_duplicated(client_factory):
    pro, tel = await _pro(client_factory, {"known_contacts": "send"})
    made = (await pro.post("/api/clients", json={"first_name": "Léa", "last_name": "Roux", "phone": "06 12 34 56 78"})).json()
    r = await tel.call("+33612345678")
    assert r["text"].startswith("Bonjour Léa, nous")
    await tel.status(r["recovery_id"], "sent")
    [row] = await _calls(pro)
    assert row["client_key"] == made["key"] and row["client_name"] == "Léa Roux"
    fiche = (await pro.get("/api/clients/detail", params={"key": made["key"]})).json()
    kinds = {e["kind"]: e for e in fiche["events"]}
    assert kinds["call"]["text"] == "SMS envoyé" and kinds["sms"]["text"] == "SMS envoyé"
    # Appelant inconnu : la fiche n'est créée que si le professionnel le demande, et une seule fois.
    unknown = await tel.call("07 11 22 33 44")
    assert (await pro.get("/api/clients")).json()["total"] == 1
    item = f"/api/inbox/a-{unknown['recovery_id']}/client"
    a = (await pro.post(item, json={"first_name": "Paul"})).json()
    b = (await pro.post(item, json={"first_name": "Paul"})).json()
    assert a["existing"] is False and b == {"key": a["key"], "existing": True}
    assert next(r for r in await _calls(pro) if r["number_tel"] == "+33711223344")["client_name"] == "Paul"
    assert (await pro.get("/api/clients")).json()["total"] == 2


async def test_known_client_is_left_to_the_professional_by_default(client_factory):
    pro, tel = await _pro(client_factory)
    await pro.post("/api/clients", json={"first_name": "Léa", "phone": "0612345678"})
    assert (await tel.call())["reason"] == "known_contact"


async def test_stop_and_off_apply_at_once(client_factory):
    pro, tel = await _pro(client_factory)
    await pro.post("/api/missed-calls/exclusions", json={"number": "0612345678", "kind": "opt_out"})
    assert (await tel.call())["reason"] == "opted_out"
    s = (await pro.get("/api/missed-calls/settings")).json()
    await pro.put("/api/missed-calls/settings", json={"enabled": False, "config": s["config"]})
    r = await tel.call("0611111111")
    assert r["reason"] == "disabled" and r["settings"]["enabled"] is False


async def test_limits_are_configurable(client_factory):
    _, tel = await _pro(client_factory, {"max_per_day": 2})
    for i in range(2):
        r = await tel.call(f"061111111{i}")
        assert r["action"] == "send"
        await tel.status(r["recovery_id"], "sent")
    assert (await tel.call("0611111119"))["reason"] == "daily_safety"


async def test_outside_hours_waits_for_opening_then_rules_apply_again(client_factory, monkeypatch):
    from venio.telephony import rules
    opening = datetime.now(timezone.utc) + timedelta(hours=9)
    monkeypatch.setattr(rules, "in_window", lambda local, cfg, is_holiday: False)
    from venio.telephony import service
    monkeypatch.setattr(rules, "next_window_start", lambda local, cfg, h: opening.astimezone(local.tzinfo))
    monkeypatch.setattr(service, "next_window_start", rules.next_window_start)
    pro, tel = await _pro(client_factory)
    at = ms()
    r = await tel.call(at=at)
    assert r["action"] == "wait" and abs(r["until"] - opening.timestamp() * 1000) < 1000 and r["text"] is None
    [row] = await _calls(pro)
    assert row["decision"] == "pending" and row["deferred_until"]
    from venio.modules.notifications import run_due_jobs
    await run_due_jobs()
    assert (await _calls(pro))[0]["decision"] == "pending"        # le serveur ne décide jamais sans le téléphone
    monkeypatch.setattr(rules, "in_window", lambda local, cfg, is_holiday: True)
    monkeypatch.setattr(service, "next_window_start", lambda local, cfg, h: local)
    assert (await tel.call(at=at, talked_since=True))["reason"] == "called_back"   # rappelé entre-temps : plus de SMS


async def test_phone_back_online_too_late(client_factory):
    _, tel = await _pro(client_factory)
    assert (await tel.call(at=ms(3 * 3600)))["reason"] == "too_late"
    assert (await tel.call("0611111111", at=ms(20 * 60)))["action"] == "send"


async def test_wrong_phone_clock_does_not_matter(client_factory):
    pro, tel = await _pro(client_factory)
    late = 6 * 3600 * 1000                       # téléphone en retard de six heures
    r = await tel.client.post("/api/telephony/app/calls", json={"number": "0612345678", "at": ms() - late, "now": ms(0) - late}, headers=tel.headers)
    assert r.json()["action"] == "send"
    started = datetime.fromisoformat((await _calls(pro))[0]["started_at"])
    assert abs(datetime.now(timezone.utc) - started) < timedelta(minutes=1)


async def test_prepared_is_never_counted_as_sent(client_factory):
    pro, tel = await _pro(client_factory)
    r = await tel.call()
    await tel.status(r["recovery_id"], "prepared")
    [row] = await _calls(pro)
    assert row["phone_status"] == "prepared" and row["sms_status"] == "logged"
    assert (await pro.get("/api/missed-calls/stats")).json()["sent"] == 0
    r = await tel.call("0611111111")
    await tel.status(r["recovery_id"], "cancelled")
    row = next(x for x in await _calls(pro) if x["number_tel"] == "+33611111111")
    assert row["decision"] == "not_sent" and row["reason"] == "called_back" and row["phone_status"] is None


async def test_one_phone_at_a_time(client_factory):
    pro, tel = await _pro(client_factory)
    r = await pro.post("/api/missed-calls/phone/connect", json=connect_body("install-0002"))
    assert r.status_code == 409 and r.json()["detail"]["code"] == "other_phone" and "Samsung" in r.json()["detail"]["message"]
    new = await pro.post("/api/missed-calls/phone/connect", json=connect_body("install-0002", replace=True))
    assert new.status_code == 201
    old = await tel.client.post("/api/telephony/app/ping", json={}, headers=tel.headers)
    assert old.status_code == 401 and old.json()["detail"]["code"] == "phone_unknown"
    # Une seule ligne, l'historique est resté.
    assert [x["provider"] for x in (await pro.get("/api/missed-calls/lines")).json()] == ["app"]


async def test_the_app_is_the_only_way_to_answer_from_a_phone(client_factory):
    """MacroDroid est retiré : plus de ligne « téléphone » à la main, et son ancienne adresse ne répond plus."""
    pro = client_factory()
    await signup(pro)
    r = await pro.post("/api/missed-calls/lines", json={"label": "Mon téléphone", "mode": "phone"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "use_app" and "application Veanio" in r.json()["detail"]["message"]
    old = client_factory()
    assert (await old.get("/api/telephony/phone/jeton?from=0612345678")).status_code in (404, 405)
    assert (await old.post("/api/telephony/phone/jeton", json={"from": "0612345678"})).status_code == 404


async def test_forwarded_line_keeps_the_job(client_factory, database):
    pro = client_factory()
    await signup(pro)
    assert (await pro.post("/api/missed-calls/lines", json={"label": "Renvoi", "mode": "forward_no_answer", "provider_number": "0159000077"})).status_code == 201
    assert (await pro.get("/api/missed-calls/phone")).json()["other"] == "forward"
    r = await pro.post("/api/missed-calls/phone/connect", json=connect_body())
    assert r.status_code == 409 and r.json()["detail"]["code"] == "forward_active"


async def test_ping_status_and_disconnect(client_factory):
    pro, tel = await _pro(client_factory, {"rejected_calls": "send"})
    r = await tel.client.post("/api/telephony/app/ping", json={"send_mode": "auto", "health": {"call_log": True, "sms": True}}, headers=tel.headers)
    assert r.json() == {"settings": {"enabled": True, "rejected_calls": True, "language": "fr"}}
    s = (await pro.get("/api/missed-calls/phone", params={"install_id": "install-0001"})).json()
    assert s["available"] and s["device"]["this_phone"] and s["device"]["send_mode"] == "auto" and s["device"]["health"]["sms"] is True
    assert (await pro.get("/api/missed-calls/phone", params={"install_id": "install-9999"})).json()["device"]["this_phone"] is False
    call = await tel.call()
    assert (await tel.client.post("/api/telephony/app/disconnect", headers=tel.headers)).status_code == 200
    assert (await tel.client.post("/api/telephony/app/calls", json={"number": "0611111111", "at": ms(), "now": ms(0)}, headers=tel.headers)).status_code == 401
    assert (await pro.get("/api/missed-calls/phone")).json()["device"] is None
    assert (await _calls(pro))[0]["recovery_id"] == call["recovery_id"]                    # l'historique reste
    assert (await pro.post("/api/missed-calls/phone/connect", json=connect_body())).status_code == 201


async def test_a_phone_only_sees_its_own_company(client_factory):
    _, a = await _pro(client_factory)
    _, b = await _pro(client_factory)
    mine = await a.call()
    r = await b.client.post("/api/telephony/app/status", json={"recovery_id": mine["recovery_id"], "status": "sent"}, headers=b.headers)
    assert r.status_code == 404
    for h in ({}, {"Authorization": "Bearer inconnu"}, {"Authorization": "Basic abc"}):
        assert (await client_factory().post("/api/telephony/app/calls", json={"number": "0612345678", "at": ms(), "now": ms(0)}, headers=h)).status_code == 401


async def test_consent_is_required_and_kept(client_factory, database):
    pro, _ = await _pro(client_factory)
    assert (await pro.post("/api/missed-calls/phone/connect", json={**connect_body(), "accept": False})).status_code == 422
    r = await pro.post("/api/missed-calls/phone/connect", json={**connect_body(), "consent_version": "2020-01-01"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "app_outdated"
    journal = (await pro.get("/api/audit")).json()
    assert any(x["action"] == "phone.connect" and x["data"]["consentement"] == CONSENT_VERSION for x in journal)
    export = (await pro.get("/api/export")).json()
    assert export["phone_device"][0]["consent_version"] == CONSENT_VERSION


async def test_message_settings(client_factory):
    pro, tel = await _pro(client_factory)
    s = (await pro.get("/api/missed-calls/settings")).json()
    assert s["configured"] and s["phone_default_text"].startswith("Bonjour, nous avons bien vu votre appel.") and "{prenom}" not in s["preview"]["text"]
    assert s["preview"]["text"].startswith("Bonjour Camille,") and s["preview"]["text_unknown"].startswith("Bonjour, nous")
    # Le message demandé par défaut est accepté tel quel, accents compris.
    ok = await pro.put("/api/missed-calls/settings", json={"enabled": True, "config": {"tone": "personnalise", "custom_text": s["phone_default_text"]}})
    assert ok.status_code == 200 and (await tel.call())["text"] == s["phone_default_text"]
    bad = await pro.put("/api/missed-calls/settings", json={"enabled": True, "config": {"tone": "personnalise", "custom_text": "Bonjour {prénom}"}})
    assert bad.status_code == 422 and bad.json()["detail"]["code"] == "unknown_variable"
    prev = (await pro.post("/api/missed-calls/preview", json={"tone": "personnalise", "custom_text": "Réservez : {lien}"})).json()
    assert "/r/" in prev["test_text"] and "/c/" in prev["text"]


async def test_forwarding_always_gets_a_link(client_factory, monkeypatch):
    """Un message sans lien reste réservé à l'application : ailleurs, l'appelant s'attend à recevoir un lien."""
    from venio.modules.notifications import run_due_jobs
    from venio.telephony import service
    monkeypatch.setattr(service, "SIMULATOR_DELAY_S", 0)
    pro = client_factory()
    await signup(pro)
    await pro.put("/api/missed-calls/settings", json={"enabled": True, "config": {"tone": "personnalise", "custom_text": "Bonjour {prenom}, je vous rappelle."}})
    await pro.post("/api/missed-calls/lines", json={"label": "Test"})
    assert (await pro.post("/api/missed-calls/simulate", json={"from_number": "0612345678"})).status_code == 201
    for _ in range(10):
        if not await run_due_jobs():
            break
    [row] = await _calls(pro)
    assert row["sms_body"].startswith("Bonjour, je vous rappelle. http") and "/c/" in row["sms_body"]


async def test_code_works_before_the_migration(client_factory, monkeypatch):
    """Le serveur peut être mis en ligne avant le script de base : l'historique reste lisible, l'activation attend."""
    from venio.modules import lots
    pro = client_factory()
    await signup(pro)

    async def late(conn):
        return False
    monkeypatch.setattr(lots, "ready44", late)
    assert (await pro.get("/api/missed-calls/calls")).json() == []
    assert (await pro.get("/api/missed-calls/phone")).json()["available"] is False
    assert (await pro.post("/api/missed-calls/phone/connect", json=connect_body())).status_code == 503
