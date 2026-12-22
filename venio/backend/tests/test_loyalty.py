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
        await c.post(f"/api/loyalty/cards/{card['id']}/earn", json={"confirm": True})
    assert (await c.post(f"/api/loyalty/cards/{card['id']}/redeem", json={})).status_code == 409
    r = await c.post(f"/api/loyalty/cards/{card['id']}/earn", json={"confirm": True})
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


async def test_no_double_credit(client_factory, database):
    import asyncio
    c, _ = await _setup(client_factory, "tampons")
    card = (await c.post("/api/loyalty/cards", json={"first_name": "Paul", "email": "paul@exemple.fr"})).json()
    url = f"/api/loyalty/cards/{card['id']}"
    # Même demande envoyée 5 fois en même temps (double toucher, réseau instable) : un seul tampon.
    rs = await asyncio.gather(*[c.post(f"{url}/earn", json={"request_id": "demande-0001"}) for _ in range(5)])
    assert [r.status_code for r in rs] == [200] * 5 and {r.json()["stamps"] for r in rs} == {1}
    assert all(r.json()["credited_stamps"] == 1 for r in rs)
    # Nouvelle demande dans la minute : refusée sauf confirmation explicite.
    r = await c.post(f"{url}/earn", json={"request_id": "demande-0002"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "recent_credit"
    assert (await c.post(f"{url}/earn", json={"request_id": "demande-0002", "confirm": True})).json()["stamps"] == 2
    assert (await c.post(f"{url}/earn", json={"request_id": "demande-0003", "confirm": True})).json()["stamps"] == 3
    # Récompense : la même demande renvoyée ne consomme pas deux fois ; une demande ne change pas d'usage.
    for _ in range(2):
        r = await c.post(f"{url}/redeem", json={"request_id": "recompense-0001"})
        assert r.status_code == 200 and r.json()["stamps"] == 0
    assert (await c.post(f"{url}/earn", json={"request_id": "recompense-0001", "confirm": True})).status_code == 409


async def test_cancel_is_traced(client_factory, database):
    c, me = await _setup(client_factory, "cagnotte")
    card = (await c.post("/api/loyalty/cards", json={"first_name": "Lina", "email": "lina@exemple.fr"})).json()
    url = f"/api/loyalty/cards/{card['id']}"
    first = (await c.post(f"{url}/earn", json={"amount_cents": 45000})).json()["entries"][0]
    assert first["cancellable"] is True and first["author"]
    r = await c.post(f"{url}/entries/{first['id']}/cancel")
    d = r.json()
    assert r.status_code == 200 and d["balance_cents"] == 0 and d["visits"] == 0 and d["last_visit_at"] is None
    assert [e["kind"] for e in d["entries"]] == ["adjust", "earn"] and d["entries"][1]["cancelled"] is True
    assert (await c.post(f"{url}/entries/{first['id']}/cancel")).status_code == 409
    assert (await c.post(f"{url}/entries/{d['entries'][0]['id']}/cancel")).status_code == 409
    # Crédit déjà dépensé, ou trop ancien : pas d'annulation.
    e2 = (await c.post(f"{url}/earn", json={"amount_cents": 1000})).json()["entries"][0]
    await c.post(f"{url}/redeem", json={})
    assert (await c.post(f"{url}/entries/{e2['id']}/cancel")).json()["detail"]["code"] == "already_used"
    e3 = (await c.post(f"{url}/earn", json={"amount_cents": 1000, "confirm": True})).json()["entries"][0]
    await _sql(database, "UPDATE loyalty_entry SET created_at = now() - interval '25 hours' WHERE id = $1::uuid", e3["id"])
    assert (await c.post(f"{url}/entries/{e3['id']}/cancel")).json()["detail"]["code"] == "too_old"
    # Une autre entreprise ne peut rien annuler.
    other, _ = await _setup(client_factory, "cagnotte")
    assert (await other.post(f"{url}/entries/{e2['id']}/cancel")).status_code == 404


async def test_card_number_style_and_public_history(client_factory, database):
    c, _ = await _setup(client_factory, "tampons")
    card = (await c.post("/api/loyalty/cards", json={"first_name": "Noé", "email": "noe@exemple.fr"})).json()
    n = card["number"]
    for typed in (n, f"{n[:4]} {n[4:]}"):
        assert (await c.get("/api/loyalty/scan", params={"c": typed})).json()["id"] == card["id"]
    assert (await c.get("/api/loyalty/scan", params={"c": "bonjour"})).status_code == 404
    other, _ = await _setup(client_factory, "tampons")
    assert (await other.get("/api/loyalty/scan", params={"c": n})).status_code == 404
    base = {"enabled": True, "mode": "tampons", "percent": 5, "stamps_goal": 8, "reward_label": "Un soin offert", "winback_days": 30}
    p = (await c.put("/api/loyalty/program", json={**base, "card_title": " Carte Privilège ", "card_finish": "metal", "card_color": "#7A1F3D",
                                                   "card_pattern": "lignes", "terms": "Hors promotions."})).json()
    assert (p["card_title"], p["card_finish"], p["card_color"], p["terms"]) == ("Carte Privilège", "metal", "#7A1F3D", "Hors promotions.")
    # Un ancien écran qui n'envoie pas l'apparence ne l'efface pas ; un champ vidé revient à la valeur d'origine.
    assert (await c.put("/api/loyalty/program", json=base)).json()["card_finish"] == "metal"
    assert (await c.put("/api/loyalty/program", json={**base, "card_color": "", "terms": ""})).json()["card_color"] is None
    assert (await c.put("/api/loyalty/program", json={**base, "card_color": "rouge"})).status_code == 422
    # Côté client : même apparence, historique sans note interne ni nom d'employé, état relu après validation.
    anon = client_factory()
    assert (await anon.get(f"/api/public/loyalty/{card['token']}/state")).json()["entries"] == []
    await c.post(f"/api/loyalty/cards/{card['id']}/earn", json={"note": "cliente pénible"})
    pub = await anon.get(f"/api/public/loyalty/{card['token']}")
    assert pub.json()["program"]["card_finish"] == "metal" and "pénible" not in pub.text and "author" not in pub.text
    st = (await anon.get(f"/api/public/loyalty/{card['token']}/state")).json()
    assert st["stamps"] == 1 and st["entries"][0]["kind"] == "earn"
    assert (await anon.post(f"/api/loyalty/cards/{card['id']}/earn", json={})).status_code == 401
