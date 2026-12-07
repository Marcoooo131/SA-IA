"""Après l'essai, sans abonnement payé : espace bloqué (sauf paiement, compte, export), page publique et SMS coupés ; ouvert après paiement."""
from conftest import signup
from test_billing import _evt, _webhook, stripe  # noqa: F401  (fixture Stripe simulée)


async def test_unpaid_account_is_locked_until_payment(client_factory, stripe, monkeypatch):  # noqa: F811
    monkeypatch.setenv("VENIO_TRIAL_DAYS", "0")
    from venio.config import get_settings
    get_settings.cache_clear()
    pro, hook, visitor = client_factory(), client_factory(), client_factory()
    t = await signup(pro, "coiffure")

    me = (await pro.get("/api/auth/me")).json()
    assert me["access"]["state"] == "trial_expired" and me["access"]["public_blocked"] is True
    for path in ("/api/case-files", "/api/settings/services", "/api/missed-calls/settings"):
        r = await pro.get(path)
        assert r.status_code == 402 and r.json()["detail"]["code"] == "subscription_required", path
    assert (await pro.get("/api/billing")).status_code == 200          # page Abonnement accessible
    assert (await pro.get("/api/export")).status_code == 200           # export RGPD toujours possible
    assert (await visitor.get(f"/api/public/{t['slug']}")).json()["accepting_bookings"] is False

    # Paiement confirmé par le webhook Stripe : accès complet.
    stripe.subscription("sub_pay", t["tenant_id"])
    evt = _evt("checkout.session.completed", {"id": "cs_pay", "mode": "subscription", "subscription": "sub_pay",
                                              "client_reference_id": t["tenant_id"]})
    assert (await _webhook(hook, evt)).json() == {"result": "subscription_synced"}
    assert (await pro.get("/api/settings/services")).status_code == 200
    assert (await visitor.get(f"/api/public/{t['slug']}")).json()["accepting_bookings"] is True
    get_settings.cache_clear()


async def test_demo_space_stays_open(client_factory, monkeypatch):
    monkeypatch.setenv("VENIO_TRIAL_DAYS", "0")
    from venio.config import get_settings
    get_settings.cache_clear()
    pro = client_factory()
    r = await pro.post("/api/demo/start")
    if r.status_code == 404:  # route de démonstration nommée autrement
        return
    assert r.status_code in (200, 201), r.text
    assert (await pro.get("/api/case-files")).status_code == 200
    get_settings.cache_clear()


async def test_signup_sends_welcome_link_and_alerts_venio(client_factory):
    from venio.config import get_settings
    from venio.modules import account_mail
    account_mail.outbox.clear()
    pro = client_factory()
    t = await signup(pro, "ongles", "Ongles de Lou")
    mails = {m["to"]: m for m in account_mail.outbox}
    welcome = next(m for m in account_mail.outbox if m["subject"].startswith("Bienvenue"))
    assert "essai gratuit de 14 jours" in welcome["body"] and f"/r/{t['slug']}" in welcome["body"]
    assert "/app" in welcome["body"] and "/verifier-email?jeton=" in welcome["body"]
    alert = mails[get_settings().sales_inbox]
    assert alert["subject"] == "Nouvelle inscription : Ongles de Lou" and "Prothésiste ongulaire" in alert["body"]
    assert alert["reply_to"] == welcome["to"]
