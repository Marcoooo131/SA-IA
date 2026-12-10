"""La démo en ligne montre des avis, des fiches clients et une liste d'attente."""


async def test_demo_showcase(client_factory):
    c = client_factory()
    r = await c.post("/api/demo/start", json={})
    assert r.status_code == 201, r.text
    slug = r.json()["slug"]
    page = (await client_factory().get(f"/api/public/{slug}")).json()
    assert page["rating"]["count"] == 5
    assert len((await c.get("/api/clients")).json()["clients"]) >= 5
    assert len((await c.get("/api/waitlist")).json()["entries"]) == 2
    assert (await c.get("/api/reviews")).json()["reviews"][0]["reply"]
