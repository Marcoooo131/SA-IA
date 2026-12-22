"""Personnalisation de la page : réglages, photos, équipe affichée, page unique dès l'inscription."""
import io

from conftest import signup
from PIL import Image

from venio import storage


def _photo(color="red", size=(2400, 1600), fmt="JPEG", exif=False):
    img, buf = Image.new("RGB", size, color), io.BytesIO()
    kw = {}
    if exif:
        e = Image.Exif()
        e[0x010F] = "Telephone de Camille"
        e.get_ifd(0x8825)[2] = (48.0, 51.0, 24.0)   # latitude
        kw["exif"] = e
    img.save(buf, format=fmt, **kw)
    return buf.getvalue()


async def _up(c, data=None, mime="image/jpeg"):
    return await c.post("/api/settings/page/photos", files={"file": ("photo.jpg", data or _photo(), mime)})


async def _save(c, **design):
    return await c.put("/api/settings/page", json={"primary_color": "#224433", "accent_color": "#FFAA00", "design": design})


async def test_new_pages_start_with_their_own_composition(client_factory, database):
    seeds = set()
    for _ in range(3):
        c = client_factory()
        slug = (await signup(c))["slug"]
        page = (await c.get(f"/api/public/{slug}")).json()["branding"]["page"]
        assert page["auto"] is True
        seeds.add(page["seed"])
    assert len(seeds) == 3


async def test_photo_upload_is_cleaned_and_served(client_factory, database):
    c, visitor = client_factory(), client_factory()
    slug = (await signup(c))["slug"]
    r = await _up(c, _photo(exif=True))
    assert r.status_code == 201 and (r.json()["width"], r.json()["height"]) == (1800, 1200)
    pid = r.json()["id"]
    assert (await _save(c, template="cinema", covers=[{"id": pid, "x": 20, "y": 80}])).status_code == 200
    big = await visitor.get(f"/api/public/{slug}/photos/{pid}")
    small = await visitor.get(f"/api/public/{slug}/photos/{pid}-s")
    assert big.status_code == small.status_code == 200 and "immutable" in big.headers["cache-control"]
    img = Image.open(io.BytesIO(big.content))
    assert img.format == "WEBP" and not img.getexif() and b"Camille" not in big.content
    assert max(Image.open(io.BytesIO(small.content)).size) == 720
    page = (await visitor.get(f"/api/public/{slug}")).json()
    assert page["branding"]["page"]["covers"][0]["y"] == 80 and page["branding"]["primary_color"] == "#224433"
    assert page["branding"]["cover_url"].endswith(f"/photos/{pid}")   # annuaire et partage du lien
    # Fichier qui n'est pas une photo, format menteur, nom inventé.
    assert (await _up(c, b"<svg onload=alert(1)>")).status_code == 422
    assert (await _up(c, _photo(fmt="GIF", size=(10, 10)))).status_code == 422
    for bad in ("x", "0" * 32, f"{pid}.webp", "..%2F..%2Fsecret"):
        assert (await visitor.get(f"/api/public/{slug}/photos/{bad}")).status_code == 404


async def test_removed_photo_is_deleted_and_other_company_cannot_use_it(client_factory, database):
    a, b = client_factory(), client_factory()
    slug, other = (await signup(a))["slug"], (await signup(b))["slug"]
    pid = (await _up(a)).json()["id"]
    r = await _save(b, covers=[{"id": pid}])
    assert r.status_code == 422 and r.json()["detail"]["code"] == "unknown_photo"
    assert (await b.get(f"/api/public/{other}/photos/{pid}")).status_code == 404
    await _save(a, gallery=[{"id": pid, "text": "Le salon"}])
    assert (await b.get(f"/api/public/{slug}/photos/{pid}")).status_code == 200
    tid = (await a.get("/api/auth/me")).json()["tenant"]["id"]
    await _save(a, gallery=[])
    assert (await b.get(f"/api/public/{slug}/photos/{pid}")).status_code == 404
    assert not (storage.storage_root() / tid / "page" / f"{pid}.webp").exists()


async def test_design_values_are_checked(client_factory, database):
    c = client_factory()
    await signup(c)
    for bad in ({"template": "inconnu"}, {"colors": {"bg": "red", "ink": "#000000", "brand": "#000000", "accent": "#000000"}},
                {"links": {"site": "javascript:alert(1)"}}, {"links": {"facebook": "https://exemple.fr/x"}}, {"links": {"instagram": "a b<c"}},
                {"covers": [{"id": "../../etc"}]}, {"palette": "x;y"}, {"cta": "x" * 40}):
        assert (await _save(c, **bad)).status_code == 422, bad
    r = await _save(c, links={"instagram": "https://www.instagram.com/salon.camille/?hl=fr", "tiktok": "@camille", "site": "camille.fr"},
                    sections=[{"key": "galerie", "on": False}, {"key": "reservation", "on": False}, {"key": "galerie", "on": True}])
    d = r.json()["design"]
    assert d["links"] == {"instagram": "salon.camille", "tiktok": "camille", "facebook": "", "site": "https://camille.fr"}
    assert [s["key"] for s in d["sections"]][:2] == ["galerie", "reservation"] and len(d["sections"]) == 9
    assert next(s for s in d["sections"] if s["key"] == "reservation")["on"] is True   # toujours réservable


async def test_settings_form_keeps_the_design(client_factory, database):
    c = client_factory()
    await signup(c)
    pid = (await _up(c)).json()["id"]
    await _save(c, template="affiche", covers=[{"id": pid}])
    p = (await c.get("/api/settings/profile")).json()
    p["branding"].pop("page")
    r = await c.put("/api/settings/profile", json={**p, "public_profile": {**p["public_profile"], "tagline": "Coiffure à Lyon"}})
    assert r.status_code == 200, r.text
    d = (await c.get("/api/settings/page")).json()
    assert d["design"]["template"] == "affiche" and d["design"]["covers"][0]["id"] == pid
    # Photo déposée mais pas encore enregistrée : l'autre formulaire ne la fait pas disparaître.
    assert (await _save(c, covers=[{"id": pid}, {"id": (await _up(c)).json()["id"]}])).status_code == 200


async def test_team_shown_only_when_enabled(client_factory, database):
    c, visitor = client_factory(), client_factory()
    slug = (await signup(c))["slug"]
    sid = (await c.post("/api/team", json={"name": "Sarah Lemoine", "job_title": "Coiffeuse"})).json()["id"]
    pid = (await _up(c)).json()["id"]
    team = {sid: {"photo": {"id": pid}, "text": "Spécialiste des boucles"}}
    await _save(c, team=team)
    assert (await visitor.get(f"/api/public/{slug}")).json()["team"] == []
    await _save(c, team=team, sections=[{"key": "equipe", "on": True}])
    t = (await visitor.get(f"/api/public/{slug}")).json()["team"]
    sarah = next(m for m in t if m["id"] == sid)
    assert sarah["name"] == "Sarah" and sarah["photo"]["id"] == pid and "Lemoine" not in str(t)
    await c.put(f"/api/hr/members/{sid}", json={"public_visible": False})
    assert sid not in str((await visitor.get(f"/api/public/{slug}")).json()["team"])


async def test_only_a_manager_can_change_the_page(client_factory, database):
    assert (await client_factory().get("/api/settings/page")).status_code == 401
    assert (await _up(client_factory())).status_code == 401
