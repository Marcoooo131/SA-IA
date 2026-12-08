"""Back-office interne (CRM) : accès réservé à l'équipe Veanio, indicateurs, fiche, accès des comptes, équipe."""
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import asyncpg
import pytest

from conftest import signup
from test_billing import _evt, _webhook, stripe  # noqa: F401 — fixture Stripe simulé

from venio.modules.crm import benchmarks, health, lifecycle, overview_metrics


async def _sql(database, sql, *args, fetch=False):
    conn = await asyncpg.connect(database["admin_url"])
    try:
        return await (conn.fetch(sql, *args) if fetch else conn.execute(sql, *args))
    finally:
        await conn.close()


async def _staff(client_factory, database, role="owner", with_workspace=False):
    """Membre de l'équipe Veanio connecté. Sans espace entreprise par défaut (cas réel de l'équipe)."""
    c = client_factory()
    email = f"staff-{secrets.token_hex(4)}@venio-tests.fr"
    if with_workspace:
        r = await c.post("/api/auth/signup", json={"email": email, "password": "motdepasse-solide", "full_name": "Équipe Veanio",
                                                  "company_name": "Veanio interne", "vertical": "generique", "accept_terms": True})
        assert r.status_code == 201
        uid = (await _sql(database, "SELECT id FROM app_user WHERE email = $1", email, fetch=True))[0]["id"]
    else:
        from venio.security import hash_password
        uid = (await _sql(database, "INSERT INTO app_user (email, full_name, password_hash) VALUES ($1, 'Alex Veanio', $2) RETURNING id",
                          email, hash_password("motdepasse-solide"), fetch=True))[0]["id"]
    await _sql(database, "INSERT INTO staff_member (user_id, role) VALUES ($1, $2)", uid, role)
    r = await c.post("/api/auth/login", json={"email": email, "password": "motdepasse-solide"})
    assert r.status_code == 200, r.text
    assert r.json()["staff"] is True
    return c, uid, email


async def test_back_office_reserved_to_staff(client_factory, database):
    anonymous, pro = client_factory(), client_factory()
    await signup(pro)
    assert (await anonymous.get("/api/crm/overview")).status_code == 401
    r = await pro.get("/api/crm/overview")
    assert r.status_code == 403 and r.json()["detail"]["code"] == "not_staff"
    # Défense en profondeur : même en SQL direct, le rôle applicatif ne lit rien sans être de l'équipe.
    conn = await asyncpg.connect(database["app_url"].replace("postgresql+asyncpg://", "postgresql://"))
    try:
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await conn.fetch("SELECT * FROM crm_accounts()")
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await conn.fetch("SELECT * FROM crm_monthly(CURRENT_DATE)")
    finally:
        await conn.close()


async def test_staff_without_workspace_can_log_in_but_not_open_a_workspace(client_factory, database):
    c, _, _ = await _staff(client_factory, database, "viewer")
    assert (await c.get("/api/crm/me")).json()["role"] == "viewer"
    assert (await c.get("/api/auth/me")).status_code == 401          # aucun espace entreprise
    assert (await c.get("/api/crm/overview")).status_code == 200
    # Lecture seule : aucune modification possible.
    pro = client_factory()
    t = await signup(pro)
    r = await c.post(f"/api/crm/accounts/{t['tenant_id']}/notes", json={"body": "test"})
    assert r.status_code == 403
    assert (await c.get("/api/crm/staff")).status_code == 403


async def test_owner_emails_from_settings(client_factory, database, monkeypatch):
    from venio.config import get_settings
    pro = client_factory()
    email = f"fondateur-{secrets.token_hex(3)}@venio-tests.fr"
    r = await pro.post("/api/auth/signup", json={"email": email, "password": "motdepasse-solide", "full_name": "Fondateur",
                                                 "company_name": "Démo fondateur", "vertical": "generique", "accept_terms": True})
    assert r.status_code == 201
    assert (await pro.get("/api/crm/me")).status_code == 403
    monkeypatch.setenv("VENIO_STAFF_OWNER_EMAILS", f"autre@x.fr, {email.upper()}")
    get_settings.cache_clear()
    try:
        me = (await pro.get("/api/crm/me")).json()
        assert me["role"] == "owner" and me["can"]["grant_owner"] is True
        assert (await pro.get("/api/crm/overview")).status_code == 200      # reconnu aussi par les fonctions SQL
    finally:
        monkeypatch.delenv("VENIO_STAFF_OWNER_EMAILS")
        get_settings.cache_clear()


async def test_account_file_notes_credits_and_access(client_factory, database):
    staff, _, _ = await _staff(client_factory, database, "admin")
    pro, visitor = client_factory(), client_factory()
    t = await signup(pro, company="Salon Lumière")
    tid = t["tenant_id"]

    rows = (await staff.get("/api/crm/accounts")).json()["accounts"]
    acc = next(a for a in rows if a["id"] == tid)
    assert acc["name"] == "Salon Lumière" and acc["lifecycle"] == "trial" and acc["stage"] == "onboarding"
    assert acc["owner_email"].endswith("@venio-tests.fr") and acc["members"] == 1

    # Fiche CRM, note, geste commercial
    r = await staff.patch(f"/api/crm/accounts/{tid}/crm", json={"stage": "vip", "tags": ["salon", " "], "next_action": "Appeler", "next_action_at": "2030-01-15"})
    assert r.status_code == 200, r.text
    assert (await staff.post(f"/api/crm/accounts/{tid}/notes", json={"kind": "appel", "body": "Appel de bienvenue"})).status_code == 201
    r = await staff.post(f"/api/crm/accounts/{tid}/credits", json={"credits": 50, "reason": "Panne SMS du 3/12"})
    assert r.status_code == 200
    d = (await staff.get(f"/api/crm/accounts/{tid}")).json()
    assert d["account"]["stage"] == "vip" and d["account"]["crm_tags"] == ["salon"]
    assert d["sms"]["extra_balance"] == 50 and d["sms"]["included_per_month"] == 100
    assert [n["kind"] for n in d["notes"]] == ["geste", "appel"]
    assert {h["action"] for h in d["history"]} >= {"crm_update", "note_add", "sms_credits_grant"}
    assert len(d["series"]) == 12 and d["members"][0]["role"] == "owner"
    # Le client voit bien ses crédits offerts dans son espace.
    assert (await pro.get("/api/billing")).json()["credits"]["extra_balance"] == 50

    # Accès : le dernier propriétaire ne peut être ni rétrogradé ni retiré.
    uid = d["members"][0]["id"]
    assert (await staff.patch(f"/api/crm/accounts/{tid}/members/{uid}", json={"role": "member"})).status_code == 409
    assert (await staff.delete(f"/api/crm/accounts/{tid}/members/{uid}")).status_code == 409

    # Suspension : espace et page publique inaccessibles, puis réactivation.
    assert (await staff.post(f"/api/crm/accounts/{tid}/status", json={"status": "suspended", "reason": "Fraude suspectée"})).status_code == 200
    r = await pro.get("/api/auth/me")
    assert r.status_code == 403 and r.json()["detail"]["code"] == "workspace_suspended"
    assert (await visitor.get(f"/api/public/{t['slug']}")).status_code == 404
    assert (await staff.post(f"/api/crm/accounts/{tid}/status", json={"status": "active", "reason": "Vérifié"})).status_code == 200
    assert (await pro.get("/api/auth/me")).status_code == 200

    # Déconnexion de tous les appareils
    r = await staff.post(f"/api/crm/accounts/{tid}/members/{uid}/revoke-sessions")
    assert r.json()["revoked"] >= 1
    assert (await pro.get("/api/auth/me")).status_code == 401

    # Résiliation saisie à la main (pas d'abonnement Stripe) puis réactivation.
    r = await staff.post(f"/api/crm/accounts/{tid}/cancellation", json={"reason": "too_expensive", "comment": "Budget serré"})
    assert r.json() == {"ok": True, "stripe_managed": False}
    acc = next(a for a in (await staff.get("/api/crm/accounts")).json()["accounts"] if a["id"] == tid)
    assert acc["lifecycle"] == "canceled" and acc["cancel_reason_label"] == "Trop cher" and acc["stage"] == "vip"
    assert (await staff.post(f"/api/crm/accounts/{tid}/reactivate")).status_code == 200

    # Les espaces de démonstration n'apparaissent jamais.
    await _sql(database, "UPDATE tenant SET is_demo = true WHERE id = $1", uuid.UUID(tid))
    assert all(a["id"] != tid for a in (await staff.get("/api/crm/accounts")).json()["accounts"])
    assert (await staff.get(f"/api/crm/accounts/{tid}")).status_code == 404


async def test_support_cannot_manage_access_and_staff_rules(client_factory, database):
    sup, _, _ = await _staff(client_factory, database, "support")
    adm, _, _ = await _staff(client_factory, database, "admin")
    own, own_id, _ = await _staff(client_factory, database, "owner", with_workspace=True)
    pro = client_factory()
    t = await signup(pro)
    assert (await sup.post(f"/api/crm/accounts/{t['tenant_id']}/notes", json={"body": "ok"})).status_code == 201
    assert (await sup.post(f"/api/crm/accounts/{t['tenant_id']}/status", json={"status": "suspended", "reason": "non"})).status_code == 403
    assert (await sup.post(f"/api/crm/accounts/{t['tenant_id']}/credits", json={"credits": 5, "reason": "non"})).status_code == 403

    # Équipe : un administrateur ne nomme pas de propriétaire ; un compte doit exister ; pas d'auto-modification.
    email = (await pro.get("/api/auth/me")).json()["user"]["email"]
    assert (await adm.post("/api/crm/staff", json={"email": email, "role": "owner"})).status_code == 403
    assert (await adm.post("/api/crm/staff", json={"email": "inconnu@venio-tests.fr", "role": "viewer"})).status_code == 404
    r = await adm.post("/api/crm/staff", json={"email": email, "role": "support"})
    assert r.status_code == 201
    assert (await pro.get("/api/crm/me")).json()["role"] == "support"     # garde aussi son espace entreprise
    assert (await pro.get("/api/auth/me")).status_code == 200
    new_id = r.json()["user_id"]
    assert (await adm.patch(f"/api/crm/staff/{own_id}", json={"active": False})).status_code == 403
    assert (await own.patch(f"/api/crm/staff/{own_id}", json={"active": False})).status_code == 409
    assert (await adm.patch(f"/api/crm/staff/{new_id}", json={"active": False})).status_code == 200
    assert (await pro.get("/api/crm/me")).status_code == 403              # accès retiré immédiatement
    events = (await own.get("/api/crm/audit")).json()["events"]
    assert {"staff_add", "staff_update", "note_add"} <= {e["action"] for e in events}


async def test_stripe_payments_and_cancellation_feed_the_back_office(client_factory, database, stripe):  # noqa: F811
    staff, _, _ = await _staff(client_factory, database, "viewer")
    pro, hook = client_factory(), client_factory()
    t = await signup(pro)
    stripe.subscription("sub_crm", t["tenant_id"], status="active")
    await _webhook(hook, _evt("customer.subscription.created", {"id": "sub_crm"}))
    paid = {"id": "in_crm1", "subscription": "sub_crm", "amount_paid": 3900, "status_transitions": {"paid_at": 1767225600}}
    await _webhook(hook, _evt("invoice.paid", paid))
    await _webhook(hook, _evt("invoice.paid", paid))         # renvoyé par Stripe : compté une seule fois
    acc = next(a for a in (await staff.get("/api/crm/accounts")).json()["accounts"] if a["id"] == t["tenant_id"])
    assert acc["lifecycle"] == "active" and acc["started_at"] and acc["mrr_cents"] == 3900
    assert acc["revenue_cents"] == 3900

    stripe.subscriptions["sub_crm"].update(status="canceled", canceled_at=1767312000,
                                           cancellation_details={"feedback": "switched_service", "comment": "Concurrent moins cher"})
    await _webhook(hook, _evt("customer.subscription.deleted", {"id": "sub_crm"}))
    acc = next(a for a in (await staff.get("/api/crm/accounts")).json()["accounts"] if a["id"] == t["tenant_id"])
    assert acc["lifecycle"] == "canceled" and acc["cancel_reason_label"] == "Passé à un concurrent"
    assert acc["canceled_at"].startswith("2026-01-02") and acc["mrr_cents"] == 0
    ov = (await staff.get("/api/crm/overview")).json()
    assert ov["kpis"]["revenue_total_cents"] >= 3900
    assert ["Passé à un concurrent", 1] in ov["cancel_reasons"] or any(r[0] == "Passé à un concurrent" for r in ov["cancel_reasons"])


# ----------------------------------------------------------------------------- calculs (sans base)

NOW = datetime(2026, 12, 7, 12, tzinfo=timezone.utc)


def _acc(**kw):
    base = dict(created_at=NOW - timedelta(days=400), sub_status="active", monthly_cents=3900, yearly_cents=39000,
                billing_interval="month", trial_ends_at=None, current_period_end=NOW + timedelta(days=10),
                cancel_at_period_end=False, started_at=NOW - timedelta(days=365), canceled_at=None, cancel_reason=None,
                last_login_at=NOW - timedelta(days=1), bookings_30d=10, bookings_prev_30d=10, sms_month=20,
                sms_credits_month=22, emails_month=40, revenue_cents=0)
    base.update(kw)
    return base


def test_metrics_mrr_churn_and_loyalty():
    accounts = [
        _acc(),                                                                      # 12 mois, toujours là
        _acc(billing_interval="year", started_at=NOW - timedelta(days=182.6)),       # annuel : 3 250 €/mois
        _acc(sub_status="canceled", started_at=NOW - timedelta(days=152.2), canceled_at=NOW - timedelta(days=10),
             cancel_reason="too_expensive"),                                         # 5 mois puis résilié
        _acc(sub_status="trialing", started_at=None, trial_ends_at=NOW + timedelta(days=5), current_period_end=None),
    ]
    m = overview_metrics(accounts, [], NOW)
    k = m["kpis"]
    assert k["paying"] == 2 and k["trials"] == 1
    assert k["mrr_cents"] == 3900 + 3250 and k["arr_cents"] == (3900 + 3250) * 12
    assert k["cancellations_30d"] == 1 and k["churn_rate_30d"] == pytest.approx(1 / 3, abs=1e-3)
    assert k["avg_tenure_months"] == pytest.approx((12 + 6 + 5) / 3, abs=0.2)
    assert k["conversion_rate"] == 1.0
    assert m["cancel_reasons"] == [["Trop cher", 1]]
    assert len(m["series"]) == 12 and m["series"][-1]["cancellations"] == 0
    assert m["series"][-2]["cancellations"] == 1 and m["series"][-2]["lost_mrr_cents"] == 3900
    assert benchmarks(accounts, NOW)["avg_bookings_30d"] == 10


def test_health_flags_accounts_at_risk():
    assert health(_acc(), NOW)["level"] == "good"
    risky = health(_acc(last_login_at=NOW - timedelta(days=45), bookings_30d=0, cancel_at_period_end=True), NOW)
    assert risky["level"] == "risk" and "Résiliation programmée" in risky["reasons"]
    assert lifecycle(_acc(cancel_at_period_end=True), NOW) == "canceling"
    assert health(_acc(sub_status="canceled"), NOW)["level"] == "inactive"
