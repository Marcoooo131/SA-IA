"""Vendeurs indépendants : code vendeur à l'inscription, commissions automatiques, espace vendeur, back-office."""
import secrets
import time
from datetime import date, timedelta

import pytest

from conftest import signup
from test_billing import FakeStripe, _evt, _webhook, WEBHOOK_SECRET
from test_crm import _sql, _staff


@pytest.fixture
def stripe(monkeypatch, database):
    from venio.billing import catalog, stripe_api
    from venio.config import get_settings
    catalog.reset_cache()
    fake = FakeStripe()
    monkeypatch.setattr(stripe_api.httpx, "post", fake.post)
    monkeypatch.setattr(stripe_api.httpx, "get", fake.get)
    monkeypatch.setenv("VENIO_STRIPE_SECRET_KEY", "sk_test_fake")
    monkeypatch.setenv("VENIO_STRIPE_WEBHOOK_SECRET", WEBHOOK_SECRET)
    get_settings.cache_clear()
    yield fake
    catalog.reset_cache()
    get_settings.cache_clear()


async def _seller(client_factory, database, staff):
    """Crée un vendeur depuis le back-office puis le connecte (mot de passe posé comme via le lien d'invitation)."""
    email = f"kader-{secrets.token_hex(3)}@venio-tests.fr"
    r = await staff.post("/api/crm/vendeurs", json={"email": email, "full_name": "Kader Benali", "phone": "0611223344", "sector": "Rennes"})
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["code"].startswith("KADER") and out["invited"] is True and out["link"].endswith(f"/inscription?code={out['code']}")
    from venio.security import hash_password
    await _sql(database, "UPDATE app_user SET password_hash = $2 WHERE email = $1", email, hash_password("motdepasse-solide"))
    c = client_factory()
    r = await c.post("/api/auth/login", json={"email": email, "password": "motdepasse-solide"})
    assert r.status_code == 200, r.text
    assert r.json()["seller"] is True and r.json()["workspace"] is False
    return c, out


async def _signup_with(client, code, company="Salon Léa"):
    return await client.post("/api/auth/signup", json={
        "email": f"{secrets.token_hex(5)}@venio-tests.fr", "password": "motdepasse-solide", "full_name": "Léa Martin",
        "company_name": company, "vertical": "generique", "accept_terms": True, "reseller_code": code})


async def _invoice(hook, sub_id, inv_id, amount):
    obj = {"id": inv_id, "subscription": sub_id, "amount_paid": amount, "status_transitions": {"paid_at": int(time.time())}}
    r = await _webhook(hook, _evt("invoice.paid", obj))
    assert r.status_code == 200, r.text


async def test_code_at_signup_and_access_rules(client_factory, database):
    staff, _, _ = await _staff(client_factory, database)
    seller, info = await _seller(client_factory, database, staff)
    anon = client_factory()
    ok = (await anon.get(f"/api/public/code-vendeur/{info['code'].lower()}")).json()
    assert ok == {"valid": True, "seller": "Kader", "sponsor": None}
    assert (await anon.get("/api/public/code-vendeur/NIMPORTE")).json()["valid"] is False

    r = await _signup_with(client_factory(), "FAUX1234")
    assert r.status_code == 422 and r.json()["detail"]["code"] == "reseller_code_invalid"
    pro = client_factory()
    r = await _signup_with(pro, " " + info["code"][:3].lower() + "-" + info["code"][3:].lower() + " ")  # saisie approximative
    assert r.status_code == 201, r.text
    r.json()
    # Sans code : inscription normale, aucun rattachement.
    assert (await _signup_with(client_factory(), None, "Sans vendeur")).status_code == 201

    home = (await seller.get("/api/vendeur")).json()
    assert home["seller"]["code"] == info["code"] and home["seller"]["first_name"] == "Kader"
    assert [c["name"] for c in home["clients"]] == ["Salon Léa"] and home["clients"][0]["state"] == "essai"
    assert home["totals"]["clients"] == 1 and home["totals"]["earned_cents"] == 0
    assert home["periods"]["week"]["signups"] == 1 and len(home["periods"]["week"]["series"]) == 7

    # Cloisonnement : un pro n'accède ni à l'espace vendeur ni au back-office ; l'équipe sans fiche vendeur non plus.
    assert (await pro.get("/api/vendeur")).status_code == 403
    assert (await pro.get("/api/crm/vendeurs")).status_code == 403
    assert (await staff.get("/api/vendeur")).status_code == 403
    assert (await seller.get("/api/crm/vendeurs")).status_code == 403
    # Le vendeur n'a pas d'espace entreprise : l'application pro lui reste fermée.
    assert (await seller.get("/api/billing")).status_code == 401
    # Fonction transverse protégée : impossible de lire les clients d'un autre vendeur.
    other_staff, _, _ = await _staff(client_factory, database)
    other, other_info = await _seller(client_factory, database, other_staff)
    assert (await other.get("/api/vendeur")).json()["clients"] == []
    lst = (await staff.get("/api/crm/vendeurs")).json()["sellers"]
    assert {s["code"] for s in lst} >= {info["code"], other_info["code"]}


async def test_commissions_monthly_and_yearly(client_factory, database, stripe):
    staff, _, _ = await _staff(client_factory, database)
    seller, info = await _seller(client_factory, database, staff)
    hook = client_factory()

    monthly = (await _signup_with(client_factory(), info["code"], "Plomberie Durand")).json()
    stripe.subscription("sub_m", monthly["tenant_id"], interval="month")
    await _invoice(hook, "sub_m", "in_trial", 0)               # facture d'essai à 0 € : rien
    await _invoice(hook, "sub_m", "in_m1", 3900)
    await _invoice(hook, "sub_m", "in_m1", 3900)               # même facture renvoyée par Stripe : pas de doublon
    home = (await seller.get("/api/vendeur")).json()
    assert [(c["installment"], c["amount_cents"]) for c in home["commissions"]] == [(1, 4000)]
    await _invoice(hook, "sub_m", "in_m2", 3900)
    await _invoice(hook, "sub_m", "in_m3", 3900)               # 3e mois : plus de commission
    home = (await seller.get("/api/vendeur")).json()
    assert sorted(c["amount_cents"] for c in home["commissions"]) == [4000, 4000]

    yearly = (await _signup_with(client_factory(), info["code"], "Ongles & Co")).json()
    stripe.subscription("sub_y", yearly["tenant_id"], interval="year")
    await _invoice(hook, "sub_y", "in_y1", 39000)
    home = (await seller.get("/api/vendeur")).json()
    y = sorted((c["installment"], c["amount_cents"], c["plan_kind"], c["earned_on"]) for c in home["commissions"] if c["tenant_name"] == "Ongles & Co")
    today = date.today()
    assert [x[:3] for x in y] == [(1, 6000, "engagement_12m"), (2, 6000, "engagement_12m")]
    assert date.fromisoformat(y[1][3]) - date.fromisoformat(y[0][3]) == timedelta(days=30)
    t = home["totals"]
    assert t["earned_cents"] == 4000 + 4000 + 6000 and t["upcoming_cents"] == 6000 and t["to_pay_cents"] == 14000
    assert t["paying"] == 2 and home["periods"]["month"]["conversions"] >= 1 or today.day == 1
    ongles = next(c for c in home["clients"] if c["name"] == "Ongles & Co")
    assert ongles["plan_kind"] == "engagement_12m" and ongles["expected_cents"] == 12000 and ongles["earned_cents"] == 6000

    # Un client non rattaché ne crée aucune commission.
    solo = (await signup(client_factory()))
    stripe.subscription("sub_s", solo["tenant_id"], interval="month")
    await _invoice(hook, "sub_s", "in_s1", 3900)
    due = (await staff.get("/api/crm/vendeurs/commissions")).json()["commissions"]
    assert all(c["tenant_name"] != solo.get("slug") for c in due) and len([c for c in due if c["code"] == info["code"]]) == 4

    # L'équipe marque un versement : il passe de « à payer » à « versé » chez le vendeur.
    first = next(c for c in due if c["code"] == info["code"] and c["earned"])
    assert (await staff.post(f"/api/crm/vendeurs/commissions/{first['id']}/versee")).status_code == 200
    t = (await seller.get("/api/vendeur")).json()["totals"]
    assert t["paid_cents"] == first["amount_cents"] and t["to_pay_cents"] == 14000 - first["amount_cents"]


async def test_manual_attach_and_seller_prospects(client_factory, database):
    staff, staff_uid, _ = await _staff(client_factory, database)
    seller, info = await _seller(client_factory, database, staff)
    lst = (await staff.get("/api/crm/vendeurs")).json()["sellers"]
    sid = next(s["id"] for s in lst if s["code"] == info["code"])

    t = await signup(client_factory(), company="Garage Le Bihan")
    r = await staff.post(f"/api/crm/vendeurs/{sid}/clients", json={"account": t["slug"]})
    assert r.status_code == 201, r.text
    assert (await staff.post(f"/api/crm/vendeurs/{sid}/clients", json={"account": "introuvable"})).status_code == 404
    home = (await seller.get("/api/vendeur")).json()
    assert [(c["name"], c["source"]) for c in home["clients"]] == [("Garage Le Bihan", "crm")]
    detail = (await staff.get(f"/api/crm/vendeurs/{sid}")).json()
    assert detail["seller"]["code"] == info["code"] and len(detail["clients"]) == 1

    # Code modifiable par l'équipe, unique, et désactivation du vendeur. Trois chiffres : jamais tiré au hasard par un autre test (KADER10 à KADER99).
    assert (await staff.patch(f"/api/crm/vendeurs/{sid}", json={"code": "kader 135"})).status_code == 200
    assert (await client_factory().get("/api/public/code-vendeur/KADER135")).json()["valid"] is True

    seller_uid = (await _sql(database, "SELECT user_id FROM reseller WHERE id = $1", __import__("uuid").UUID(sid), fetch=True))[0]["user_id"]
    s1, s2 = (str(secrets.randbelow(10**14)).zfill(14) for _ in range(2))
    rows = await _sql(database, "INSERT INTO prospect (siret, siren, name, trade, city, assigned_to) VALUES"
                                " ($1, $2, 'Coiff & Style', 'coiffure', 'Rennes', $3), ($4, $5, 'Autre salon', 'coiffure', 'Rennes', $6) RETURNING id",
                      s1, s1[:9], seller_uid, s2, s2[:9], staff_uid, fetch=True)
    mine, theirs = rows[0]["id"], rows[1]["id"]
    home = (await seller.get("/api/vendeur")).json()
    assert [p["name"] for p in home["prospects"]] == ["Coiff & Style"]
    assert (await seller.patch(f"/api/vendeur/prospects/{mine}", json={"status": "interesse", "notes": "Démo jeudi"})).status_code == 200
    assert (await seller.patch(f"/api/vendeur/prospects/{theirs}", json={"status": "refus"})).status_code == 404
    p = (await seller.get("/api/vendeur")).json()["prospects"][0]
    assert p["status"] == "interesse" and p["notes"] == "Démo jeudi"
    # Le vendeur ajoute le numéro trouvé sur la fiche Google du lead.
    assert (await seller.patch(f"/api/vendeur/prospects/{mine}", json={"phone": "02 99 00 11 22 33"})).status_code == 422
    assert (await seller.patch(f"/api/vendeur/prospects/{mine}", json={"phone": "06 12 34 56 78"})).status_code == 200
    assert (await seller.get("/api/vendeur")).json()["prospects"][0]["phone"] == "+33612345678"

    assert (await staff.patch(f"/api/crm/vendeurs/{sid}", json={"active": False})).status_code == 200
    assert (await seller.get("/api/vendeur")).status_code == 403
    assert (await client_factory().get("/api/public/code-vendeur/KADER135")).json()["valid"] is False


async def test_delete_deactivated_seller(client_factory, database, stripe):
    staff, _, _ = await _staff(client_factory, database)
    seller, info = await _seller(client_factory, database, staff)
    sid = next(s["id"] for s in (await staff.get("/api/crm/vendeurs")).json()["sellers"] if s["code"] == info["code"])
    t = (await _signup_with(client_factory(), info["code"], "Salon Delta")).json()
    stripe.subscription("sub_d", t["tenant_id"], interval="month")
    await _invoice(client_factory(), "sub_d", "in_d1", 3900)

    assert (await staff.delete(f"/api/crm/vendeurs/{sid}")).status_code == 409          # encore actif
    assert (await staff.patch(f"/api/crm/vendeurs/{sid}", json={"active": False})).status_code == 200
    r = await staff.delete(f"/api/crm/vendeurs/{sid}")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "commissions_pending"   # 40 € encore dus
    com = (await staff.get("/api/crm/vendeurs/commissions")).json()["commissions"]
    cid = next(c["id"] for c in com if c["code"] == info["code"])
    assert (await staff.post(f"/api/crm/vendeurs/commissions/{cid}/versee")).status_code == 200

    pro, _, _ = await _staff(client_factory, database, role="viewer")
    assert (await pro.delete(f"/api/crm/vendeurs/{sid}")).status_code == 403             # lecture seule
    r = await staff.delete(f"/api/crm/vendeurs/{sid}")
    assert r.status_code == 200 and r.json() == {"ok": True, "clients_detached": 1, "account_deleted": True}
    assert all(s["id"] != sid for s in (await staff.get("/api/crm/vendeurs")).json()["sellers"])
    hist = (await staff.get("/api/crm/vendeurs/commissions?status=versee")).json()["commissions"]
    assert any(c["id"] == cid and c["seller"] == "Kader Benali (supprimé)" for c in hist)   # historique conservé
    assert (await client_factory().get(f"/api/public/code-vendeur/{info['code']}")).json()["valid"] is False
    assert (await seller.get("/api/vendeur")).status_code == 401                         # compte et sessions supprimés
    await _invoice(client_factory(), "sub_d", "in_d2", 3900)                             # client détaché : plus de commission
    left = await _sql(database, "SELECT count(*) AS n FROM reseller_commission WHERE tenant_id = $1", __import__("uuid").UUID(t["tenant_id"]), fetch=True)
    assert left[0]["n"] == 1
