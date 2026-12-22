"""Parrainage entre entreprises, mois offerts et remises depuis le back-office."""
from datetime import datetime, timezone

from conftest import signup
from test_crm import _sql, _staff

from venio.modules import referrals


async def _tenant_id(client) -> str:
    return (await client.get("/api/auth/me")).json()["tenant"]["id"]


async def _trial_end(database, tid):
    return (await _sql(database, "SELECT trial_ends_at FROM subscription WHERE tenant_id = $1::uuid", tid, fetch=True))[0]["trial_ends_at"]


async def test_referral_code_signup_and_reward(client_factory, database):
    a = client_factory()
    await signup(a)
    me = (await a.get("/api/referral")).json()
    code = me["code"]
    assert referrals.CODE_RE.match(code) and me["link"].endswith(f"/inscription?parrain={code}")
    assert (await a.get("/api/referral")).json()["code"] == code   # stable

    anon = client_factory()
    check = (await anon.get(f"/api/public/code-vendeur/{code.lower()}")).json()
    assert check["valid"] is True and check["sponsor"] and check["seller"] is None
    assert (await anon.get("/api/public/code-vendeur/ZZZZZZ999")).json()["valid"] is False

    b = client_factory()
    r = await b.post("/api/auth/signup", json={"email": "filleul@venio-tests.fr", "password": "motdepasse-solide", "full_name": "Nina Roux",
                                              "company_name": "Garage Roux", "vertical": "generique", "accept_terms": True, "reseller_code": code})
    assert r.status_code == 201, r.text
    me = (await a.get("/api/referral")).json()
    assert me["referrals"] == [{"name": "Garage Roux", "status": "pending", "created_at": me["referrals"][0]["created_at"]}]

    tid_a, tid_b = await _tenant_id(a), await _tenant_id(b)
    before = await _trial_end(database, tid_a)
    assert await referrals.on_invoice_paid(tid_b, {"amount_paid": 0}) is False
    assert await referrals.on_invoice_paid(tid_b, {"amount_paid": 3900}) is True
    assert await referrals.on_invoice_paid(tid_b, {"amount_paid": 3900}) is False   # une seule fois
    after = await _trial_end(database, tid_a)
    assert 29 <= (after - before).days <= 31
    me = (await a.get("/api/referral")).json()
    assert me["months_earned"] == 1 and me["gifts"][0]["kind"] == "free_months" and me["gifts"][0]["source"] == "referral"
    # La filleule ne voit pas les gestes de la marraine.
    assert (await b.get("/api/referral")).json()["gifts"] == []


async def test_staff_free_months_and_discounts(client_factory, database, monkeypatch):
    calls: list[tuple[str, str, dict | None]] = []

    async def fake_stripe(method, path, params=None, idem=None):
        calls.append((method, path, params))
        if path.startswith("/subscriptions/") and method == "GET":
            return {"id": "sub_x", "status": "active", "trial_end": None}
        if path == "/coupons":
            return {"id": "coupon_1"}
        return {"ok": True}
    monkeypatch.setattr(referrals, "_stripe", fake_stripe)

    staff, _, _ = await _staff(client_factory, database)
    pro = client_factory()
    await signup(pro)
    tid = await _tenant_id(pro)

    # Pendant l'essai sans Stripe : l'accès est prolongé, la remise attend la souscription.
    before = await _trial_end(database, tid)
    r = await staff.post(f"/api/crm/accounts/{tid}/free-months", json={"months": 2, "reason": "Geste de lancement"})
    assert r.status_code == 200, r.text
    assert 59 <= ((await _trial_end(database, tid)) - before).days <= 61
    r = await staff.post(f"/api/crm/accounts/{tid}/discount", json={"percent": 20, "duration": "repeating", "months": 3, "reason": "Fidélité"})
    assert r.status_code == 200 and "souscription" in r.json()["detail"]
    assert calls == []
    # Un paiement abandonné ne consomme pas la remise ; la première facture (même à 0 €) la marque utilisée.
    status = "SELECT status FROM billing_gift WHERE tenant_id = $1::uuid AND kind = 'discount'"
    assert (await _sql(database, status, tid, fetch=True))[0]["status"] == "pending"
    await referrals.on_invoice_paid(tid, {"amount_paid": 0})
    assert (await _sql(database, status, tid, fetch=True))[0]["status"] == "applied"
    assert (await staff.post(f"/api/crm/accounts/{tid}/discount", json={"percent": 20, "duration": "repeating", "reason": "x x x"})).status_code == 422

    # Abonnement Stripe payant : avoir sur le compte client, coupon sur l'abonnement.
    await _sql(database, "UPDATE subscription SET status = 'active', stripe_customer_id = 'cus_x', stripe_subscription_id = 'sub_x'"
                         " WHERE tenant_id = $1::uuid", tid)
    r = await staff.post(f"/api/crm/accounts/{tid}/free-months", json={"months": 1, "reason": "Incident SMS"})
    assert r.status_code == 200, r.text
    credit = next(c for c in calls if c[1] == "/customers/cus_x/balance_transactions")
    assert credit[2]["amount"] == -3900 and credit[2]["currency"] == "eur"
    r = await staff.post(f"/api/crm/accounts/{tid}/discount", json={"percent": 50, "duration": "once", "reason": "Retour client"})
    assert r.status_code == 200 and "appliquée à l'abonnement" in r.json()["detail"]
    assert ("POST", "/subscriptions/sub_x", {"discounts": [{"coupon": "coupon_1"}]}) in calls

    gifts = (await staff.get(f"/api/crm/accounts/{tid}/gifts")).json()["gifts"]
    assert [g["kind"] for g in gifts] == ["discount", "free_months", "discount", "free_months"]
    assert (await pro.post(f"/api/crm/accounts/{tid}/free-months", json={"months": 1, "reason": "moi-même"})).status_code in (401, 403)
    assert datetime.now(timezone.utc)
