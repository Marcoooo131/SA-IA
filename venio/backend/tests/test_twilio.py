"""Renvoi d'appel vers un numéro Veanio chez Twilio : l'appel qui arrive est un appel manqué."""
import uuid

import pytest
from conftest import signup

from venio import config
from venio.telephony.adapters import twilio_signature

TOKEN = "jeton-twilio-de-test"
URL = "http://localhost:3000/api/telephony/twilio"   # public_base_url par défaut en test


@pytest.fixture(autouse=True)
def _twilio(monkeypatch):
    from venio.telephony import rules
    monkeypatch.setattr(rules, "in_window", lambda local, cfg, is_holiday: True)
    monkeypatch.setattr(config.get_settings(), "twilio_auth_token", TOKEN)


def _signed(params: dict, token: str = TOKEN) -> dict:
    return {"x-twilio-signature": twilio_signature(URL, params, token)}


async def _forward_tenant(client_factory, venio_number="+33159000001"):
    pro = client_factory()
    await signup(pro, company=f"Coiffure {uuid.uuid4().hex[:6]}")
    assert (await pro.put("/api/missed-calls/settings", json={"enabled": True, "config": {}})).status_code == 200
    r = await pro.post("/api/missed-calls/lines", json={"label": "Mon mobile", "mode": "forward_no_answer",
                                                         "business_number": "06 11 22 33 44", "provider_number": venio_number})
    assert r.status_code == 201, r.text
    return pro, r.json()


async def test_forwarded_call_becomes_missed_call(client_factory):
    pro, line = await _forward_tenant(client_factory)
    assert line["is_forward"] and line["twilio_webhook_url"] == URL
    assert line["forward_codes"]["no_answer"] == "**61*+33159000001**20#" and line["forward_codes"]["cancel"] == "##004#"
    twilio = client_factory()
    params = {"CallSid": "CA123", "From": "+33612345678", "To": "+33159000001", "ForwardedFrom": "+33611223344",
              "CallStatus": "ringing", "Direction": "inbound"}
    r = await twilio.post("/api/telephony/twilio", data=params, headers=_signed(params))
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/xml")
    assert "<Say language=\"fr-FR\">" in r.text and "Coiffure" in r.text and "<Hangup/>" in r.text
    # Rejeu du même webhook : un seul appel.
    assert (await twilio.post("/api/telephony/twilio", data=params, headers=_signed(params))).status_code == 200
    calls = [c for c in (await pro.get("/api/missed-calls/calls")).json() if not c["is_test"]]
    assert len(calls) == 1 and calls[0]["outcome"] == "missed" and calls[0]["recovery_id"]


async def test_twilio_signature_and_routing(client_factory, monkeypatch):
    await _forward_tenant(client_factory, "+33159000002")
    twilio = client_factory()
    params = {"CallSid": "CA9", "From": "+33612345678", "To": "+33159000002"}
    assert (await twilio.post("/api/telephony/twilio", data=params)).status_code == 403                       # sans signature
    assert (await twilio.post("/api/telephony/twilio", data=params, headers=_signed(params, "faux"))).status_code == 403
    forged = {**params, "From": "+33700000000"}
    assert (await twilio.post("/api/telephony/twilio", data=forged, headers=_signed(params))).status_code == 403  # modifié
    unknown = {"CallSid": "CA10", "From": "+33612345678", "To": "+33159999999"}
    r = await twilio.post("/api/telephony/twilio", data=unknown, headers=_signed(unknown))
    assert r.status_code == 200 and "pas attribué" in r.text
    monkeypatch.setattr(config.get_settings(), "twilio_auth_token", "")
    assert (await twilio.post("/api/telephony/twilio", data=params, headers=_signed(params))).status_code == 403  # non configuré


async def test_venio_number_belongs_to_one_line(client_factory):
    await _forward_tenant(client_factory, "+33159000003")
    other = client_factory()
    await signup(other)
    r = await other.post("/api/missed-calls/lines", json={"label": "x", "mode": "forward_no_answer", "provider_number": "01 59 00 00 03"})
    assert r.status_code == 409
    r = await other.post("/api/missed-calls/lines", json={"label": "x", "mode": "forward_no_answer"})
    assert r.status_code == 422
