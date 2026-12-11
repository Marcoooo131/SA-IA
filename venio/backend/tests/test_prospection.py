"""Générateur de prospects du back-office : recherche SIRENE (simulée), liste, statuts, opposition, accès."""
import pytest

from test_crm import _staff

from venio.modules import prospection

SIRENE = {"total_results": 2, "total_pages": 1, "results": [
    {"siren": "123456789", "nom_complet": "PLOMBERIE DUPONT", "activite_principale": "43.22A", "date_creation": "2015-03-01",
     "tranche_effectif_salarie": "01", "dirigeants": [{"nom": "DUPONT", "prenoms": "JEAN PIERRE", "qualite": "Gérant", "type_dirigeant": "personne physique"}],
     "siege": {"siret": "12345678900011", "adresse": "1 RUE DES LILAS 35310 MORDELLES", "code_postal": "35310", "libelle_commune": "MORDELLES",
               "latitude": "48.07", "longitude": "-1.84", "activite_principale": "43.22A", "etat_administratif": "A"},
     "matching_etablissements": [
         {"siret": "12345678900011", "adresse": "1 RUE DES LILAS 35310 MORDELLES", "libelle_commune": "MORDELLES", "latitude": "48.07",
          "longitude": "-1.84", "activite_principale": "43.22A", "etat_administratif": "A"},
         {"siret": "12345678900029", "adresse": "3 RUE X 35000 RENNES", "libelle_commune": "RENNES", "activite_principale": "43.22A",
          "etat_administratif": "A"}]},
    {"siren": "987654321", "nom_complet": "ELEC MARTIN", "activite_principale": "43.21A",
     "siege": {"siret": "98765432100015", "adresse": "5 PLACE DE LA MAIRIE 35310 MORDELLES", "code_postal": "35310",
               "libelle_commune": "MORDELLES", "activite_principale": "43.21A", "etat_administratif": "A"}},
]}


@pytest.fixture
def fake_sirene(monkeypatch):
    calls = []

    async def fake(params):
        calls.append(params)
        return SIRENE
    monkeypatch.setattr(prospection, "sirene_search", fake)
    return calls


async def test_search_save_and_follow_up(client_factory, database, fake_sirene):
    c, uid, _ = await _staff(client_factory, database, role="support")
    r = await c.post("/api/crm/prospects/search", json={"postal_codes": ["35310"], "trades": ["plombier", "electricien"]})
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    # L'établissement de Rennes (hors code postal) est écarté.
    assert sorted(i["siret"] for i in items) == ["12345678900011", "98765432100015"]
    assert fake_sirene[0]["code_postal"] == "35310" and "43.21A" in fake_sirene[0]["activite_principale"]
    dupont = next(i for i in items if i["siren"] == "123456789")
    assert dupont["trade"] == "plombier" and dupont["manager"] == "Jean Dupont (Gérant)" and dupont["city"] == "Mordelles"
    assert dupont["saved_status"] is None

    r = await c.post("/api/crm/prospects", json={"items": items})
    assert r.status_code == 201 and r.json() == {"added": 2, "skipped": 0}
    r = await c.post("/api/crm/prospects", json={"items": items})
    assert r.json()["added"] == 0
    r = await c.post("/api/crm/prospects/search", json={"postal_codes": ["35310"], "trades": ["plombier"]})
    assert {i["saved_status"] for i in r.json()["items"]} == {"a_visiter"}

    lst = (await c.get("/api/crm/prospects?postal=353")).json()
    assert len(lst["prospects"]) == 2 and lst["counts"]["a_visiter"] == 2
    pid = next(p["id"] for p in lst["prospects"] if p["siren"] == "123456789")
    r = await c.patch(f"/api/crm/prospects/{pid}", json={"status": "interesse", "phone": " 06 12 34 56 78 ", "notes": "Repasser mardi"})
    assert r.status_code == 200 and r.json()["phone"] == "06 12 34 56 78"
    csv = (await c.get("/api/crm/prospects/export.csv")).text
    assert "PLOMBERIE DUPONT" in csv and "06 12 34 56 78" in csv

    # Opposition : coordonnées effacées, l'entreprise n'est plus exportée ni réimportée.
    r = await c.patch(f"/api/crm/prospects/{pid}", json={"status": "opposition"})
    assert r.json()["phone"] is None and r.json()["notes"] is None
    assert "PLOMBERIE DUPONT" not in (await c.get("/api/crm/prospects/export.csv")).text
    assert (await c.post(f"/api/crm/prospects/{pid}/enrich")).status_code in (409,)


async def test_validation_and_access(client_factory, database, fake_sirene):
    v, _, _ = await _staff(client_factory, database, role="viewer")
    assert (await v.post("/api/crm/prospects/search", json={"postal_codes": ["35"], "trades": ["plombier"]})).status_code == 422
    assert (await v.post("/api/crm/prospects/search", json={"postal_codes": ["35310"], "trades": ["astronaute"]})).status_code == 422
    items = (await v.post("/api/crm/prospects/search", json={"postal_codes": ["35310"], "trades": ["plombier"]})).json()["items"]
    assert (await v.post("/api/crm/prospects", json={"items": items})).status_code == 403
    outsider = client_factory()
    assert (await outsider.get("/api/crm/prospects")).status_code in (401, 403)


async def test_enrich_with_google(client_factory, database, fake_sirene, monkeypatch):
    from venio.config import get_settings
    monkeypatch.setattr(get_settings(), "google_places_key", "test-key")

    async def fake_places(query, key):
        assert "ELEC MARTIN" in query and key == "test-key"
        return {"displayName": {"text": "Elec Martin"}, "nationalPhoneNumber": "02 99 00 00 00", "websiteUri": "https://elec.example"}
    monkeypatch.setattr(prospection, "places_lookup", fake_places)
    c, _, _ = await _staff(client_factory, database, role="support")
    items = (await c.post("/api/crm/prospects/search", json={"postal_codes": ["35310"], "trades": ["electricien"]})).json()["items"]
    await c.post("/api/crm/prospects", json={"items": items})
    pid = (await c.get("/api/crm/prospects?trade=electricien")).json()["prospects"][0]["id"]
    r = await c.post(f"/api/crm/prospects/{pid}/enrich")
    assert r.status_code == 200 and r.json()["phone"] == "02 99 00 00 00"
    # Rien n'est enregistré sans confirmation du commercial.
    assert (await c.get("/api/crm/prospects?trade=electricien")).json()["prospects"][0]["phone"] is None


async def test_emails_followup_and_unsubscribe(client_factory, database, fake_sirene):
    from venio.modules import account_mail
    from test_crm import _sql
    await _sql(database, "DELETE FROM prospect")
    c, _, _ = await _staff(client_factory, database, role="support")
    items = (await c.post("/api/crm/prospects/search", json={"postal_codes": ["35310"], "trades": ["plombier"]})).json()["items"]
    await c.post("/api/crm/prospects", json={"items": items})
    pid = (await c.get("/api/crm/prospects?trade=plombier")).json()["prospects"][0]["id"]

    # Sans email : rien ne part.
    r = await c.post("/api/crm/prospects/email", json={"ids": [pid]})
    assert r.json()["sent"] == 0 and r.json()["skipped"]["no_email"] == 1

    await c.patch(f"/api/crm/prospects/{pid}", json={"email": "contact@plomberie-dupont.fr"})
    before = len(account_mail.outbox)
    r = await c.post("/api/crm/prospects/email", json={"ids": [pid]})
    assert r.json()["sent"] == 1
    mail = account_mail.outbox[-1]
    assert len(account_mail.outbox) == before + 1 and mail["to"] == "contact@plomberie-dupont.fr"
    assert mail["reply_to"] == "veniopro.contact@gmail.com" and "Bonjour Jean," in mail["body"]
    assert "Équipe Veanio\nveniopro.contact@gmail.com\nveanio.fr" in mail["body"] and "/api/public/prospects/unsubscribe?t=" in mail["body"]
    assert "logo-veanio.png" in mail["html"] and "se désinscrire" in mail["html"]
    # Jamais deux fois la présentation.
    assert (await c.post("/api/crm/prospects/email", json={"ids": [pid]})).json()["skipped"]["already_sent"] == 1

    # Suivi automatique après la visite, une seule fois.
    r = await c.patch(f"/api/crm/prospects/{pid}", json={"status": "visite"})
    assert r.json()["followup_sent"] is True and account_mail.outbox[-1]["body"].startswith("Bonjour Jean,\n\nMerci pour votre accueil")
    r = await c.patch(f"/api/crm/prospects/{pid}", json={"status": "interesse"})
    assert r.json()["followup_sent"] is False

    # Désinscription en un clic, sans être connecté.
    link = mail["body"].split("unsubscribe?t=")[1].split()[0]
    anon = client_factory()
    assert (await anon.get(f"/api/public/prospects/unsubscribe?t={link}x")).status_code == 400
    r = await anon.get(f"/api/public/prospects/unsubscribe?t={link}")
    assert r.status_code == 200 and "Vous ne recevrez plus" in r.text
    p = next(x for x in (await c.get("/api/crm/prospects")).json()["prospects"] if x["id"] == pid)
    assert p["status"] == "opposition" and p["email"] is None


async def test_signature(client_factory, database):
    c, _, _ = await _staff(client_factory, database, role="viewer")
    r = await c.get("/api/crm/prospects/signature")
    assert r.json()["name"] == "Alex Veanio" and r.json()["phone"] == ""
    r = await c.put("/api/crm/prospects/signature", json={"name": "Bruno Miguel", "title": "Équipe Veanio", "phone": "06 67 17 48 39"})
    assert r.json()["phone"] == "06 67 17 48 39" and 'href="tel:+33667174839"' in r.json()["html"] and "Bruno Miguel" in r.json()["html"]
