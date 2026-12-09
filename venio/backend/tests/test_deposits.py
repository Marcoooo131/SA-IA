"""Acomptes : compte Stripe Connect de l'entreprise, paiement avant confirmation, remboursement à l'annulation."""
import uuid

import httpx
from urllib.parse import parse_qsl
import pytest

from conftest import next_open_day, qualified_session, signup
from test_billing import FakeStripe, _evt, _webhook


class ConnectStripe(FakeStripe):
    def __init__(self):
        super().__init__()
        self.accounts: dict[str, dict] = {}
        self.sessions: dict[str, dict] = {}
        self.refunds: list[dict] = []

    def post(self, url, data=None, headers=None, timeout=None, content=None):
        if content is not None:
            assert isinstance(content, str) and headers["Content-Type"] == "application/x-www-form-urlencoded"
            data = parse_qsl(content, keep_blank_values=True)
        params = dict(data or [])
        path = url.split("/v1")[1]
        if path == "/accounts":
            assert "type" not in params and params["controller[losses][payments]"] == "stripe"
            aid = f"acct_{uuid.uuid4().hex[:8]}"
            self.accounts[aid] = {"id": aid, "charges_enabled": False}
            return self._resp(url, self.accounts[aid])
        if path == "/account_links":
            return self._resp(url, {"url": f"https://connect.stripe.test/{params['account']}"})
        if path == "/checkout/sessions" and params.get("metadata[venio_deposit]"):
            sid = f"cs_dep_{uuid.uuid4().hex[:8]}"
            self.sessions[sid] = {"id": sid, "url": f"https://checkout.stripe.test/{sid}", "payment_status": "unpaid",
                                  "payment_intent": f"pi_{sid}", "metadata": {k[9:-1]: v for k, v in params.items() if k.startswith("metadata[")},
                                  "params": params, "account": (headers or {}).get("Stripe-Account")}
            return self._resp(url, self.sessions[sid])
        if path == "/refunds":
            self.refunds.append({**params, "_account": (headers or {}).get("Stripe-Account")})
            return self._resp(url, {"id": f"re_{len(self.refunds)}"})
        return super().post(url, data, headers, timeout)

    def get(self, url, params=None, headers=None, timeout=None):
        path = url.split("/v1")[1]
        if path.startswith("/accounts/"):
            return self._resp(url, self.accounts[path.split("/")[-1]])
        if path.startswith("/checkout/sessions/"):
            return self._resp(url, self.sessions[path.split("/")[-1]])
        return super().get(url, params, headers, timeout)


@pytest.fixture
def connect(monkeypatch, database):
    from venio.billing import catalog, stripe_api
    from venio.config import get_settings
    from test_billing import WEBHOOK_SECRET
    catalog.reset_cache()
    fake = ConnectStripe()
    monkeypatch.setattr(stripe_api.httpx, "post", fake.post)
    monkeypatch.setattr(stripe_api.httpx, "get", fake.get)
    monkeypatch.setenv("VENIO_STRIPE_SECRET_KEY", "sk_test_fake")
    monkeypatch.setenv("VENIO_STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    get_settings.cache_clear()
    yield fake
    get_settings.cache_clear()


async def _book(client_factory, slug, offset=0):
    visitor = client_factory()
    sess = await qualified_session(visitor, slug)
    base = f"/api/public/{slug}/sessions/{sess['id']}"
    slots = (await visitor.get(f"{base}/slots", params={"from": next_open_day(4).isoformat(), "days": 1},
                               headers=sess["headers"])).json()
    start = slots["days"][0]["slots"][offset]["start"]
    assert (await visitor.post(f"{base}/hold", json={"start": start}, headers=sess["headers"])).status_code == 200
    contact = {"first_name": "Léa", "email": "lea@venio-tests.fr", "phone": "0612345678", "accept_privacy": True}
    r = await visitor.post(f"{base}/confirm", headers=sess["headers"], json=contact)
    assert r.status_code == 200, r.text
    return visitor, sess, base, contact, r.json()


async def test_deposit_paid_before_confirmation_and_refunded_on_cancel(client_factory, connect):
    pro = client_factory()
    slug = (await signup(pro))["slug"]
    r = await pro.put("/api/deposits", json={"enabled": True, "mode": "fixed", "value": 2000})
    assert r.status_code == 409                                         # compte Stripe pas encore relié
    assert (await pro.post("/api/deposits/connect")).json()["url"].startswith("https://connect.stripe.test/acct_")
    assert (await pro.get("/api/deposits")).json()["charges_enabled"] is False
    acct = next(iter(connect.accounts))
    connect.accounts[acct]["charges_enabled"] = True              # inscription Stripe terminée
    assert (await pro.get("/api/deposits")).json()["charges_enabled"] is True
    assert (await pro.put("/api/deposits", json={"enabled": True, "mode": "fixed", "value": 2000})).status_code == 200
    page = (await client_factory().get(f"/api/public/{slug}")).json()
    assert page["services"][0]["deposit_cents"] == 2000

    visitor, sess, base, contact, out = await _book(client_factory, slug)
    pay = out["payment"]
    assert pay["amount_cents"] == 2000 and pay["checkout_url"].startswith("https://checkout.stripe.test/")
    sid = pay["checkout_url"].rsplit("/", 1)[-1]
    sent = connect.sessions[sid]["params"]
    assert connect.sessions[sid]["account"] == acct                               # paiement direct sur le compte du pro
    assert "payment_intent_data[application_fee_amount]" not in sent
    again = (await visitor.post(f"{base}/confirm", headers=sess["headers"], json=contact)).json()
    assert again["payment"]["checkout_url"] == pay["checkout_url"]                # double clic : même paiement
    pending = (await visitor.post(f"{base}/payment", headers=sess["headers"])).json()
    assert pending["payment"]["pending"] is True

    connect.sessions[sid]["payment_status"] = "paid"
    view = (await visitor.post(f"{base}/payment", headers=sess["headers"])).json()
    assert view["booking"]["status"] == "confirmed"
    # Annulation par le client dans les délais : acompte remboursé
    r = await visitor.post(f"/api/public/{slug}/manage/{view['manage_token']}/cancel")
    assert r.status_code == 200, r.text
    assert connect.refunds and connect.refunds[0]["payment_intent"] == f"pi_{sid}"
    assert connect.refunds[0]["_account"] == acct


async def test_deposit_confirmed_by_webhook_and_percent_needs_price(client_factory, connect):
    pro, hook = client_factory(), client_factory()
    slug = (await signup(pro))["slug"]
    await pro.post("/api/deposits/connect")
    connect.accounts[next(iter(connect.accounts))]["charges_enabled"] = True
    await pro.get("/api/deposits")
    await pro.put("/api/deposits", json={"enabled": True, "mode": "fixed", "value": 1500})
    visitor, sess, base, contact, out = await _book(client_factory, slug, offset=1)
    sid = out["payment"]["checkout_url"].rsplit("/", 1)[-1]
    connect.sessions[sid]["payment_status"] = "paid"
    r = await _webhook(hook, _evt("checkout.session.completed", connect.sessions[sid]))
    assert r.status_code == 200 and r.json()["result"] == "confirmed", r.text
    resumed = (await visitor.get(base, headers=sess["headers"])).json()
    assert resumed["status"] == "completed"
    # Pourcentage sur une prestation sans prix : pas d'acompte
    await pro.put("/api/deposits", json={"enabled": True, "mode": "percent", "value": 30})
    page = (await client_factory().get(f"/api/public/{slug}")).json()
    assert all(s["deposit_cents"] in (None,) or s["price_cents"] for s in page["services"])


def test_amount_rules():
    from venio.modules.deposits import amount_for, fee_estimate
    cfg = {"deposit_enabled": True, "charges_enabled": True, "deposit_mode": "percent", "deposit_value": 30}
    assert amount_for(cfg, {"price_cents": 5000}) == 1500
    assert amount_for(cfg, {"price_cents": None}) is None
    assert amount_for(cfg, {"price_cents": 200}) is None                 # moins de 1 €
    assert amount_for({**cfg, "charges_enabled": False}, {"price_cents": 5000}) is None
    assert amount_for({**cfg, "deposit_mode": "fixed", "deposit_value": 1000}, {}) == 1000
    assert fee_estimate(2000) == 55
    assert httpx  # noqa: B018
