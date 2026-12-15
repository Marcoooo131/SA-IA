"""Fidélité : programme (tampons ou cashback), cartes, scan du QR code, récompense, page publique, relance SMS."""
from datetime import datetime, timezone

from conftest import signup
from test_crm import _sql

from venio.modules import loyalty


async def _setup(client_factory, mode="cagnotte"):
    c = client_factory()
    me = await signup(c)
    r = await c.put("/api/loyalty/program", json={"enabled": True, "mode": mode, "percent": 10, "stamps_goal": 3,
                                                   "reward_label": "Une coupe offerte", "winback_enabled": True, "winback_days": 30})
    assert r.status_code == 200, r.text
    return c, me


async def test_cashback_scan_and_redeem(client_factory, database):
    c, _ = await _setup(client_factory, "cagnotte")
    r = await c.post("/api/loyalty/cards", json={"first_name": "Léa", "last_name": "Moreau", "phone": "06 11 22 33 44", "sms_consent": True})
    assert r.status_code == 201, r.text
    card = r.json()
    assert card["url"].endswith(f"/fidelite?c={card['token']}") and card["sms_consent"] is True
    # Même client : la carte existante est rendue, pas de doublon.
    again = await c.post("/api/loyalty/cards", json={"first_name": "Léa", "phone": "0611223344"})
    assert again.json()["id"] == card["id"]

    # Scan du QR code (lien complet) puis achat de 45 € → 4,50 € crédités.
    scanned = await c.get("/api/loyalty/scan", params={"c": card["url"]})
    assert scanned.status_code == 200 and scanned.json()["id"] == card["id"]
    assert (await c.post(f"/api/loyalty/cards/{card['id']}/earn", json={})).status_code == 422
    r = await c.post(f"/api/loyalty/cards/{card['id']}/earn", json={"amount_cents": 4500})
    assert r.json()["credited_cents"] == 450 and r.json()["balance_cents"] == 450 and r.json()["visits"] == 1
    assert (await c.post(f"/api/loyalty/cards/{card['id']}/redeem", json={"amount_cents": 1000})).status_code == 409
    r = await c.post(f"/api/loyalty/cards/{card['id']}/redeem", json={})
    assert r.json()["balance_cents"] == 0 and r.json()["entries"][0]["kind"] == "redeem"

    # Page publique de la carte, sans connexion.
    anon = client_factory()
    pub = (await anon.get(f"/api/public/loyalty/{card['token']}")).json()
    assert pub["card"]["first_name"] == "Léa" and pub["program"]["mode"] == "cagnotte" and "phone" not in pub["card"]
    assert (await anon.get("/api/public/loyalty/inconnu-inconnu-inconnu")).status_code == 404
    assert (await anon.post(f"/api/public/loyalty/{card['token']}/sms-optout")).json()["ok"] is True
    assert (await c.get(f"/api/loyalty/cards/{card['id']}")).json()["sms_consent"] is False


async def test_stamps_and_isolation(client_factory, database):
    c, _ = await _setup(client_factory, "tampons")
    card = (await c.post("/api/loyalty/cards", json={"first_name": "Hugo", "email": "hugo@exemple.fr"})).json()
    for _ in range(2):
        await c.post(f"/api/loyalty/cards/{card['id']}/earn", json={})
    assert (await c.post(f"/api/loyalty/cards/{card['id']}/redeem", json={})).status_code == 409
    r = await c.post(f"/api/loyalty/cards/{card['id']}/earn", json={})
    assert r.json()["stamps"] == 3
    r = await c.post(f"/api/loyalty/cards/{card['id']}/redeem", json={})
    assert r.json()["stamps"] == 0 and "Une coupe offerte" in r.json()["entries"][0]["note"]
    # Une autre entreprise ne peut ni scanner ni lire cette carte.
    other, _ = await _setup(client_factory, "tampons")
    assert (await other.get("/api/loyalty/scan", params={"c": card["token"]})).status_code == 404
    assert (await other.get(f"/api/loyalty/cards/{card['id']}")).status_code == 404
    # SMS impossible sans numéro.
    assert (await c.patch(f"/api/loyalty/cards/{card['id']}", json={"sms_consent": True})).status_code == 422


async def test_winback_sms(client_factory, database):
    c, me = await _setup(client_factory, "cagnotte")
    card = (await c.post("/api/loyalty/cards", json={"first_name": "Inès", "phone": "06 55 44 33 22", "sms_consent": True})).json()
    await c.post(f"/api/loyalty/cards/{card['id']}/earn", json={"amount_cents": 12000})
    # Dernier passage il y a 40 jours (relance à 30 jours).
    await _sql(database, "UPDATE loyalty_card SET last_visit_at = now() - interval '40 days' WHERE id = $1::uuid", card["id"])
    monday_11h = datetime(2027, 3, 1, 10, 0, tzinfo=timezone.utc)   # 11 h à Paris
    sunday = datetime(2027, 2, 28, 10, 0, tzinfo=timezone.utc)
    assert await loyalty.run_winback(sunday) == 0
    assert await loyalty.run_winback(monday_11h) >= 1
    rows = await _sql(database, "SELECT body, template_key FROM notification WHERE template_key = 'loyalty_winback'"
                                " AND contact_id = (SELECT contact_id FROM loyalty_card WHERE id = $1::uuid)", card["id"], fetch=True)
    assert len(rows) == 1 and rows[0]["body"].startswith("Inès, votre cagnotte de 12 € vous attend chez")
    assert card["token"] in rows[0]["body"]
    # Une seule relance par absence.
    before = await loyalty.run_winback(monday_11h)
    rows = await _sql(database, "SELECT 1 FROM notification WHERE template_key = 'loyalty_winback'"
                                " AND contact_id = (SELECT contact_id FROM loyalty_card WHERE id = $1::uuid)", card["id"], fetch=True)
    assert len(rows) == 1 and before == 0 or len(rows) == 1


async def test_client_self_enrollment(client_factory, database):
    from venio.modules import account_mail
    c, me = await _setup(client_factory, "tampons")
    slug = (await c.get("/api/loyalty/program")).json()["slug"]
    anon = client_factory()
    info = (await anon.get(f"/api/public/loyalty/join/{slug}")).json()
    assert info["program"]["mode"] == "tampons" and info["program"]["reward_label"] == "Une coupe offerte"
    assert (await anon.post(f"/api/public/loyalty/join/{slug}", json={"first_name": "Zoé", "email": "zoe@exemple.fr"})).status_code == 422
    r = await anon.post(f"/api/public/loyalty/join/{slug}", json={"first_name": "Zoé", "email": "zoe@exemple.fr", "phone": "06 77 88 99 00",
                                                                  "sms_consent": True, "accept_privacy": True})
    assert r.status_code == 201 and r.json()["created"] is True
    token = r.json()["token"]
    assert account_mail.outbox[-1]["to"] == "zoe@exemple.fr" and token in account_mail.outbox[-1]["body"]
    assert (await anon.get(f"/api/public/loyalty/{token}")).json()["card"]["sms_consent"] is True
    # Deuxième fois : la carte n'est pas affichée, son lien est renvoyé par email.
    r = await anon.post(f"/api/public/loyalty/join/{slug}", json={"first_name": "Zoé", "email": "ZOE@exemple.fr", "accept_privacy": True})
    assert r.json() == {"ok": True, "created": False, "sent": "email"} and "token" not in r.json()
    # Le pro la retrouve et peut la scanner.
    assert (await c.get("/api/loyalty/scan", params={"c": token})).status_code == 200
    # Programme désactivé : plus d'inscription.
    await c.put("/api/loyalty/program", json={"enabled": False, "mode": "tampons", "percent": 5, "stamps_goal": 3, "reward_label": "x",
                                              "winback_enabled": True, "winback_days": 30})
    assert (await anon.get(f"/api/public/loyalty/join/{slug}")).status_code == 404
