"""Pendant l'essai : parcours guidé, e-mails de conseil et de fin, suivi des étapes, numéro d'essai."""
import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import asyncpg

from conftest import signup
from venio.modules import account_mail, trial_mail

PARIS = ZoneInfo("Europe/Paris")


def noon(days: float = 0) -> datetime:
    """Midi à Paris, dans `days` jours."""
    return (datetime.now(PARIS) + timedelta(days=days)).replace(hour=12, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


async def _run(database, sql, *args):
    db = await asyncpg.connect(database["admin_url"])
    try:
        return await db.fetch(sql, *args)
    finally:
        await db.close()


async def _alone(database):
    """Les autres comptes de la base de test ne reçoivent rien : on ne regarde que le nôtre."""
    await _run(database, "UPDATE tenant SET created_at = now() - interval '300 days'")
    await _run(database, "UPDATE subscription SET trial_ends_at = now() - interval '200 days' WHERE status = 'trialing'")


async def _aged(database, tenant_id, now, days):
    await _run(database, "UPDATE tenant SET created_at = $2 WHERE id = $1::uuid", tenant_id, now - timedelta(days=days))
    await _run(database, "UPDATE subscription SET trial_ends_at = $2 WHERE tenant_id = $1::uuid", tenant_id, now - timedelta(days=days) + timedelta(days=14))


async def test_guided_setup_is_resumed_and_ends(client_factory):
    pro = client_factory()
    await signup(pro, "coiffure")
    o = (await pro.get("/api/onboarding")).json()
    assert o["flow"] == "en_cours" and o["test_number"] is None
    todo = {s["key"]: s["done"] for s in o["steps"]}
    assert todo == {"modele": True, "prestations": False, "horaires": False, "appels": False, "page": False, "publier": False}
    for step in ("prestations", "horaires", "inconnue"):
        o = (await pro.post("/api/onboarding", json={"seen": step})).json()
    assert o["seen"] == ["horaires", "prestations"]
    assert {s["key"] for s in o["steps"] if s["done"]} == {"modele", "prestations", "horaires"}
    assert (await pro.post("/api/onboarding", json={"flow": "fait"})).json()["flow"] == "fait"
    assert (await pro.post("/api/onboarding", json={"flow": "autre"})).status_code == 422
    # Les réglages de la page ne font pas perdre l'avancement.
    p = (await pro.get("/api/settings/profile")).json()
    p["settings"] = {}
    assert (await pro.put("/api/settings/profile", json={**p, "notification_email": p["notification_email"] or "a@venio-tests.fr"})).status_code == 200
    assert (await pro.get("/api/onboarding")).json()["flow"] == "fait"


async def test_trial_mails_follow_the_real_state(client_factory, database):
    await _alone(database)
    pro = client_factory()
    t = await signup(pro, "coiffure", "Salon Fil")
    now = noon()
    account_mail.outbox.clear()
    await _aged(database, t["tenant_id"], now, 1)
    assert await trial_mail.run(now) == 1 and await trial_mail.run(now) == 0      # une seule fois
    first = account_mail.outbox[-1]
    assert "prestations" in first["subject"] and "/api/public/essai/stop?t=" in first["body"] and first["reply_to"]
    await pro.post("/api/onboarding", json={"seen": "prestations"})
    await _aged(database, t["tenant_id"], now, 3.5)
    assert await trial_mail.run(now) == 1
    assert "Quand vos clients" in account_mail.outbox[-1]["subject"]              # l'étape suivante, pas la même
    assert await trial_mail.run(noon().replace(hour=1)) == 0                      # jamais la nuit

    # Le lien d'arrêt coupe les conseils, pas l'annonce de la fin.
    link = re.search(r"/api/public/essai/stop\?t=\S+", first["body"]).group(0)
    assert (await client_factory().get(link)).status_code == 200
    assert (await client_factory().get("/api/public/essai/stop?t=faux")).status_code == 400
    await _aged(database, t["tenant_id"], now, 7.5)
    assert await trial_mail.run(now) == 0
    await _aged(database, t["tenant_id"], now, 12.5)
    assert await trial_mail.run(now) == 1
    end = account_mail.outbox[-1]
    assert end["subject"].startswith("Votre essai se termine le") and "Rien ne sera prélevé" in end["body"] and "39 € par mois" in end["body"]
    assert "essai/stop" not in end["body"]
    await _aged(database, t["tenant_id"], now, 14.5)
    assert await trial_mail.run(now) == 1 and "terminé" in account_mail.outbox[-1]["subject"]
    assert await trial_mail.run(now) == 0


async def test_no_trial_mail_for_subscribers_old_or_finished_accounts(client_factory, database, monkeypatch):
    await _alone(database)
    now = noon()
    assert await trial_mail.run(now) == 0                                         # mise en service : aucun message en retard
    pro = client_factory()
    t = await signup(pro, "ongles")
    await _aged(database, t["tenant_id"], now, 12.5)
    await _run(database, "UPDATE subscription SET stripe_subscription_id = 'sub_essai' WHERE tenant_id = $1::uuid", t["tenant_id"])
    assert await trial_mail.run(now) == 0
    await _run(database, "UPDATE subscription SET stripe_subscription_id = NULL WHERE tenant_id = $1::uuid", t["tenant_id"])

    # Panne du fournisseur : rien n'est perdu, le message part au passage suivant.
    async def down(*a, **k):
        return False
    with monkeypatch.context() as m:
        m.setattr(account_mail, "send", down)
        assert await trial_mail.run(now) == 0
    assert await trial_mail.run(now) == 1


async def test_funnel_counts_accounts_not_people(client_factory, database):
    await _alone(database)
    a, b, staff = client_factory(), client_factory(), client_factory()
    await signup(a, "coiffure")
    await signup(b, "garage")
    await a.post("/api/onboarding", json={"seen": "prestations"})
    await a.post("/api/onboarding", json={"seen": "partage"})
    anyone = client_factory()
    for event in ("clic", "metier", "saisie", "acces"):
        assert (await anyone.post("/api/public/passage", json={"event": event, "page": "/inscription"})).status_code == 204
    assert (await a.get("/api/crm/audience")).status_code in (401, 403, 404)
    s = await signup(staff, "generique")
    await _run(database, "UPDATE tenant SET created_at = now() - interval '300 days' WHERE id = $1::uuid", s["tenant_id"])
    await _run(database, "INSERT INTO staff_member (user_id, role) VALUES ($1::uuid, 'viewer')", s["user_id"])
    d = (await staff.get("/api/crm/audience?jours=30")).json()
    steps = {x["key"]: x["count"] for x in d["accounts"]["steps"]}
    assert steps["accounts"] == 2 and steps["services"] == 1 and steps["shared"] == 1 and steps["booked"] == steps["paid"] == 0
    path = {x["key"]: x["count"] for x in d["path"]}
    assert all(path[k] >= 1 for k in ("clic", "metier", "saisie", "acces")) and d["clicks"][0]["page"] == "/inscription"
    await _run(database, "DELETE FROM site_stat")


async def test_real_call_number_only_when_opened(client_factory, database, monkeypatch):
    from venio.config import get_settings
    pro, demo = client_factory(), client_factory()
    await signup(pro, "coiffure")
    salon = await signup(demo, "coiffure")
    await _run(database, "UPDATE tenant SET sales_demo = true WHERE id = $1::uuid", salon["tenant_id"])
    await _run(database, "INSERT INTO telephony_line (tenant_id, label, mode, provider, provider_number) VALUES ($1::uuid, 'Démo', 'forward_no_answer', 'twilio', '+33939000001')", salon["tenant_id"])
    try:
        assert (await pro.get("/api/onboarding")).json()["test_number"] is None
        monkeypatch.setenv("VENIO_TRIAL_CALL_OPEN", "true")
        get_settings.cache_clear()
        assert (await pro.get("/api/onboarding")).json()["test_number"] == "+33939000001"
    finally:
        await _run(database, "DELETE FROM telephony_line WHERE tenant_id = $1::uuid", salon["tenant_id"])
        await _run(database, "UPDATE tenant SET sales_demo = false WHERE id = $1::uuid", salon["tenant_id"])
        monkeypatch.undo()
        get_settings.cache_clear()


async def test_trial_sms_through_brevo(client_factory, database, monkeypatch):
    from venio import ratelimit
    from venio.config import get_settings
    from venio.modules import notifications
    pro, other, sent = client_factory(), client_factory(), []
    await signup(pro, "coiffure", "Salon Fil")
    await signup(other, "coiffure")
    post = lambda c, n: c.post("/api/onboarding/sms", json={"phone": n})  # noqa: E731
    assert (await pro.get("/api/onboarding")).json()["test_sms"] is False                  # envois payants coupés : rien n'est proposé
    assert (await post(pro, "06 39 98 00 41")).status_code == 409
    for k, v in (("PAID_SENDING_ENABLED", "true"), ("BREVO_API_KEY", "cle-de-test"), ("TRIAL_SMS_DAILY", "3")):
        monkeypatch.setenv(f"VENIO_{k}", v)
    get_settings.cache_clear()
    monkeypatch.setattr(notifications, "_send_brevo_sms", lambda to, body, sender: sent.append((to, body, sender)) or "1")
    try:
        assert (await pro.get("/api/onboarding")).json()["test_sms"] is True
        assert (await post(pro, "01 39 98 00 41")).status_code == 422 and not sent         # mobile français seulement
        r = await post(pro, "06 39 98 00 41")
        assert r.status_code == 201 and sent[0][0] == "+33639980041" and sent[0][2] == "Veanio"
        assert "Salon Fil" in sent[0][1] and "/r/salon-fil" in sent[0][1] and notifications.sms_segments(sent[0][1])["segments"] == 1
        assert "39980041" not in str(await _run(database, "SELECT * FROM trial_sms"))          # le numéro n'est pas gardé

        # Panne chez Brevo : l'essai n'est pas décompté.
        def down(*a):
            raise RuntimeError("Brevo SMS 402")
        with monkeypatch.context() as m:
            m.setattr(notifications, "_send_brevo_sms", down)
            assert (await post(pro, "06 39 98 00 41")).status_code == 502
        assert (await post(pro, "06 39 98 00 41")).status_code == 201
        assert (await post(pro, "06 39 98 00 42")).status_code == 409                       # deux par compte
        assert (await pro.get("/api/onboarding")).json()["test_sms"] is False
        ratelimit.reset()
        assert (await post(other, "06 39 98 00 41")).json()["detail"]["code"] == "trial_sms_numero"   # deux par numéro, tous comptes confondus
        assert (await post(other, "06 39 98 00 43")).status_code == 201
        assert (await post(other, "06 39 98 00 44")).status_code == 429                     # plafond du jour
        assert len(sent) == 3
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()
