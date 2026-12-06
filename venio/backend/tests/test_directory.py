"""Annuaire public : inscription volontaire, recherche par métier et ville, images et QR code."""
from conftest import signup


async def _profile(client, **extra):
    p = (await client.get("/api/settings/profile")).json()
    body = {k: p[k] for k in ("name", "notification_email", "timezone", "holidays_country", "branding", "public_profile", "settings")}
    return await client.put("/api/settings/profile", json={**body, **extra})


async def test_directory_opt_in_and_search(client_factory):
    pro = client_factory()
    t = await signup(pro, "coiffure", company="Salon Élise")
    anon = client_factory()
    assert all(i["slug"] != t["slug"] for i in (await anon.get("/api/directory/search?metier=coiffure")).json()["items"])

    # Ville obligatoire pour apparaître ; les réglages internes sont conservés.
    await pro.post("/api/onboarding", json={"seen": "horaires"})
    assert (await _profile(pro, directory_listed=True)).json()["detail"]["code"] == "city_required"
    r = await _profile(pro, directory_listed=True, city="Évry-Courcouronnes", postal_code="91000")
    assert r.status_code == 200, r.text
    assert "horaires" in (await pro.get("/api/settings/profile")).json()["settings"]["onboarding_seen"]
    # Un ancien écran qui n'envoie pas ces champs ne désinscrit pas.
    assert (await _profile(pro)).status_code == 200
    prof = (await pro.get("/api/settings/profile")).json()
    assert prof["directory_listed"] and prof["city"] == "Évry-Courcouronnes"

    async def slugs(q):
        r = await anon.get(f"/api/directory/search?{q}")
        assert r.status_code == 200, r.text
        return [i["slug"] for i in r.json()["items"]]
    assert t["slug"] in await slugs("metier=coiffure&ville=evry")
    assert t["slug"] in await slugs("ville=EVRY courcouronnes")
    assert t["slug"] in await slugs("metier=coiffure&ville=91")
    assert t["slug"] not in await slugs("metier=coiffure&ville=Lyon")
    assert t["slug"] not in await slugs("metier=garage&ville=evry")
    assert (await anon.get("/api/directory/search?metier=pirate")).status_code == 422
    item = next(i for i in (await anon.get("/api/directory/search?ville=evry")).json()["items"] if i["slug"] == t["slug"])
    assert item["trade"] == "Salon de coiffure" and item["services"] > 0 and "notification_email" not in item
    places = (await anon.get("/api/directory/places?metier=coiffure")).json()
    assert any(p["city"] == "Évry-Courcouronnes" for p in places)

    # Désinscription : disparaît.
    assert (await _profile(pro, directory_listed=False)).status_code == 200
    assert t["slug"] not in await slugs("ville=evry")


async def test_demo_tenants_never_listed(client_factory):
    c = client_factory()
    r = await c.post("/api/demo/start", json={"vertical": "coiffure"})
    if r.status_code not in (200, 201):
        return  # démonstration désactivée dans cette configuration
    await _profile(c, directory_listed=True, city="Paris")
    items = (await client_factory().get("/api/directory/search?ville=paris")).json()["items"]
    me = (await c.get("/api/auth/me")).json()
    assert all(i["slug"] != me["tenant"]["slug"] for i in items)


async def test_qr_and_images(client_factory):
    pro = client_factory()
    t = await signup(pro)
    anon = client_factory()
    qr = await anon.get(f"/api/public/{t['slug']}/qr.svg")
    assert qr.status_code == 200 and qr.headers["content-type"].startswith("image/svg+xml") and b"<svg" in qr.content
    assert "attachment" in (await anon.get(f"/api/public/{t['slug']}/qr.svg?download=1")).headers["content-disposition"]
    assert (await anon.get("/api/public/n-existe-pas/qr.svg")).status_code == 404
    assert (await anon.get(f"/api/public/{t['slug']}/logo")).status_code == 404
