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


async def test_nearby_by_postal_code_name_and_availability(client_factory):
    a, b, far = client_factory(), client_factory(), client_factory()
    ta = await signup(a, "coiffure", company="Coiffure Mercière")
    tb = await signup(b, "coiffure", company="L'Atelier de Léa")
    tf = await signup(far, "coiffure", company="Salon du Nord")
    assert (await _profile(a, directory_listed=True, city="Lyon", postal_code="69002")).status_code == 200
    assert (await _profile(b, directory_listed=True, city="Lyon", postal_code="69007")).status_code == 200
    assert (await _profile(far, directory_listed=True, city="Lille", postal_code="59000")).status_code == 200
    anon = client_factory()

    res = (await anon.get("/api/directory/search?metier=coiffure&ville=69003")).json()["items"]
    slugs = [i["slug"] for i in res]
    assert ta["slug"] in slugs and tb["slug"] in slugs and tf["slug"] not in slugs
    assert slugs.index(ta["slug"]) < slugs.index(tb["slug"])  # 69002 plus proche de 69003 que 69007
    item = next(i for i in res if i["slug"] == ta["slug"])
    assert item["next_slot"] and item["next_service"]  # horaires par défaut : un créneau dans les 14 jours

    # Par nom de boutique (sans accents ni majuscules)
    named = (await anon.get("/api/directory/search?nom=atelier de lea")).json()["items"]
    assert [i["slug"] for i in named] == [tb["slug"]]
    # Alternative depuis la page d'un pro : il n'apparaît pas lui-même.
    alt = (await anon.get(f"/api/directory/search?metier=coiffure&ville=69002&exclure={ta['slug']}&dispo=7j")).json()["items"]
    assert ta["slug"] not in [i["slug"] for i in alt] and tb["slug"] in [i["slug"] for i in alt]

    # Sans aucun horaire : pas disponible, filtré par « dispo ».
    for r in (await b.get("/api/settings/resources")).json():
        assert (await b.put(f"/api/settings/resources/{r['id']}/availability", json={"rules": []})).status_code == 200
    res = (await anon.get("/api/directory/search?metier=coiffure&ville=69007")).json()["items"]
    assert next(i for i in res if i["slug"] == tb["slug"])["next_slot"] is None
    res = (await anon.get("/api/directory/search?metier=coiffure&ville=69007&dispo=48h")).json()["items"]
    assert tb["slug"] not in [i["slug"] for i in res]

    # La page publique d'un membre de l'annuaire propose l'alternative ; pas celle d'un non-membre.
    page = (await anon.get(f"/api/public/{ta['slug']}")).json()
    assert page["directory"]["postal_code"] == "69002"
    assert page["directory"]["alternatives"] is False  # « autres pros à proximité » : désactivé tant que le pro ne l'active pas
    settings = (await a.get("/api/settings/profile")).json()["settings"]
    assert (await _profile(a, settings={**settings, "show_alternatives": True})).status_code == 200
    assert (await anon.get(f"/api/public/{ta['slug']}")).json()["directory"]["alternatives"] is True
    other = client_factory()
    to = await signup(other, "coiffure")
    assert (await anon.get(f"/api/public/{to['slug']}")).json()["directory"] is None
