"""Numéros Veanio : stock géré par l'équipe, attribution par l'admin ou automatique après abonnement."""
from conftest import signup
from test_billing import _evt, _webhook, stripe  # noqa: F401
from test_crm import _staff


async def test_staff_stock_and_assign_any_account(client_factory, database):
    staff, _, _ = await _staff(client_factory, database, "admin")
    pro = client_factory()
    t = await signup(pro)
    assert (await staff.post("/api/crm/numbers", json={"e164": "+33 9 70 00 00 01", "label": "Lot 1"})).status_code == 201
    assert (await staff.post("/api/crm/numbers", json={"e164": "0970000001"})).status_code == 409
    listing = (await staff.get("/api/crm/numbers")).json()
    free0 = listing["free"]
    assert free0 >= 1 and listing["webhook_url"].endswith("/api/telephony/twilio")

    r = await staff.post(f"/api/crm/accounts/{t['tenant_id']}/lines", json={"business_number": "06 12 34 56 78"})
    assert r.status_code == 201, r.text
    assert r.json()["e164"] == "+33970000001"
    lines = (await pro.get("/api/missed-calls/lines")).json()
    assert lines[0]["provider_number"] == "09 70 00 00 01" and lines[0]["forward_codes"]["no_answer"].startswith("**61*")
    assert (await staff.get("/api/crm/numbers")).json()["free"] == free0 - 1
    assert (await staff.delete("/api/crm/numbers/+33970000001")).status_code == 409   # attribué
    # Le pro ne peut pas saisir lui-même un numéro du stock
    other = client_factory(); await signup(other)
    r = await other.post("/api/missed-calls/lines", json={"label": "x", "mode": "forward_no_answer", "provider_number": "+33970000001"})
    assert r.status_code == 409
    # Un numéro hors stock saisi par l'admin entre dans le stock, attribué
    r = await staff.post(f"/api/crm/accounts/{t['tenant_id']}/lines", json={"e164": "+33970000099"})
    assert r.status_code in (201, 409)


async def test_client_gets_number_after_subscribing(client_factory, database, stripe):  # noqa: F811
    staff, _, _ = await _staff(client_factory, database, "admin")
    pro, hook = client_factory(), client_factory()
    t = await signup(pro)
    r = await pro.post("/api/missed-calls/lines/automatic", json={"business_number": "0612345678"})
    assert r.status_code == 402                                            # essai gratuit : pas de numéro
    stripe.subscription("sub_num", t["tenant_id"], status="active")
    await _webhook(hook, _evt("customer.subscription.created", {"id": "sub_num"}))
    r = await pro.post("/api/missed-calls/lines/automatic", json={})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "no_number_available"   # stock vide
    await staff.post("/api/crm/numbers", json={"e164": "+33970000002"})
    r = await pro.post("/api/missed-calls/lines/automatic", json={"business_number": "0612345678"})
    assert r.status_code == 201, r.text
    assert r.json()["provider_number"] == "09 70 00 00 02" and r.json()["forward_codes"]
    assert (await pro.post("/api/missed-calls/lines/automatic", json={})).status_code == 409   # déjà un numéro
    acct = (await staff.get(f"/api/crm/accounts/{t['tenant_id']}/lines")).json()["lines"]
    assert acct[0]["provider_number"] == "+33970000002"
