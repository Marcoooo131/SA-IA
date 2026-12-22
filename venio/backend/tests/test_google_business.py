"""Fiche Google : bouton guidé, autorisation, publication du lien, cloisonnement et back-office."""
import json
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from conftest import signup
from test_crm import _sql, _staff

from venio.config import get_settings
from venio.modules import google_business as gb

LOC = {"name": "locations/111", "title": "Salon Test", "storefrontAddress": {"addressLines": ["1 rue du Test"], "postalCode": "35000", "locality": "Rennes"}}


class FakeGoogle:
    def __init__(self):
        self.links: dict[str, dict] = {}
        self.calls: list[tuple[str, str]] = []
        self.refresh_ok = True
        self.forbid = False
        self.locations = [LOC, {"name": "locations/222", "title": "Autre fiche"}]

    async def __call__(self, method, url, **kw):
        self.calls.append((method, url))
        ok = lambda d, c=200: httpx.Response(c, json=d)  # noqa: E731
        if url == gb.TOKEN_URL:
            if kw["data"]["grant_type"] == "authorization_code":
                return ok({"access_token": "a0", "refresh_token": "secret-refresh-1", "expires_in": 3600})
            assert kw["data"]["refresh_token"] == "secret-refresh-1"
            return ok({"access_token": "a1"}) if self.refresh_ok else ok({"error": "invalid_grant"}, 400)
        if url == gb.REVOKE_URL:
            return ok({})
        assert kw["headers"] == {"Authorization": "Bearer a1"}
        if self.forbid:
            return ok({"error": {"status": "PERMISSION_DENIED", "message": "non"}}, 403)
        if url == gb.LOCATIONS_URL:
            return ok({"locations": self.locations})
        path = url.removeprefix(gb.ACTIONS_URL + "/")
        if method == "GET":
            return ok({"placeActionLinks": [v for k, v in self.links.items() if k.startswith(path + "/")]})
        if method == "POST":
            name = f"{path}/l{len(self.calls)}"
            self.links[name] = {"name": name, **kw["json"]}
            return ok(self.links[name])
        if method == "PATCH":
            self.links[path].update(kw["json"])
            return ok(self.links[path])
        return ok({}) if self.links.pop(path, None) else ok({"error": {"status": "NOT_FOUND"}}, 404)


@pytest.fixture
def google(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "google_client_id", "id.apps.googleusercontent.com")
    monkeypatch.setattr(s, "google_client_secret", "shh")
    monkeypatch.setattr(s, "google_business_open", True)
    fake = FakeGoogle()
    monkeypatch.setattr(gb, "_google", fake)
    return fake


async def _authorize(c, scope=gb.SCOPE):
    url = (await c.post("/api/google-business/connect")).json()["url"]
    q = parse_qs(urlsplit(url).query)
    assert q["scope"] == [gb.SCOPE] and q["access_type"] == ["offline"]
    assert q["redirect_uri"][0].endswith("/api/google-business/callback")
    r = await c.get("/api/google-business/callback", params={"code": "c", "state": q["state"][0], "scope": scope})
    return q["state"][0], r


async def test_guided_link_without_google_configuration(client_factory):
    c = client_factory()
    await signup(c)
    s = (await c.get("/api/google-business")).json()
    assert "/r/" in s["link"] and s["link"].endswith("?utm_source=google&utm_medium=fiche")
    assert s["available"] is False and s["connected"] is False and s["bookings"] == 0
    assert (await c.post("/api/google-business/connect")).status_code == 409


async def test_only_staff_before_opening(client_factory, database, google, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_business_open", False)
    pro = client_factory()
    await signup(pro)
    assert (await pro.get("/api/google-business")).json()["available"] is False
    staff, _, _ = await _staff(client_factory, database, with_workspace=True)
    assert (await staff.get("/api/google-business")).json()["available"] is True


async def test_connect_publish_update_and_remove(client_factory, database, google):
    c = client_factory()
    await signup(c)
    _, r = await _authorize(c)
    assert r.status_code == 303 and r.headers["location"].endswith("google=ok")
    stored = (await _sql(database, "SELECT refresh_token_enc FROM google_business_link ORDER BY connected_at DESC LIMIT 1", fetch=True))[0][0]
    assert "secret-refresh" not in stored   # chiffré en base

    locs = (await c.get("/api/google-business/locations")).json()
    assert locs["locations"][0] == {"name": "locations/111", "title": "Salon Test", "address": "1 rue du Test, 35000 Rennes"}
    assert (await c.post("/api/google-business/publish", json={"location": "locations/999"})).status_code == 404

    d = (await c.post("/api/google-business/publish", json={"location": "locations/111"})).json()
    assert d["published_at"] and d["location_title"] == "Salon Test"
    (link,) = google.links.values()
    assert link["uri"] == d["link"] and link["placeActionType"] == "APPOINTMENT" and link["isPreferred"] is True
    # Publier une seconde fois met à jour, sans doublon ; changer de fiche retire l'ancien lien.
    assert (await c.post("/api/google-business/publish", json={"location": "locations/111"})).status_code == 200
    assert len(google.links) == 1
    assert (await c.post("/api/google-business/publish", json={"location": "locations/222"})).status_code == 200
    assert [k.split("/")[1] for k in google.links] == ["222"]

    assert "secret-refresh" not in json.dumps((await c.get("/api/google-business")).json())
    assert (await c.delete("/api/google-business/publish")).json()["published_at"] is None and not google.links
    assert (await c.delete("/api/google-business")).json()["connected"] is False
    assert ("POST", gb.REVOKE_URL) in google.calls


async def test_state_is_bound_to_the_session(client_factory, google):
    a, b = client_factory(), client_factory()
    await signup(a)
    await signup(b)
    state, _ = await _authorize(a)
    r = await b.get("/api/google-business/callback", params={"code": "c", "state": state, "scope": gb.SCOPE})
    assert r.headers["location"].endswith("google=expire")
    r = await b.get("/api/google-business/callback", params={"code": "c", "state": "faux", "scope": gb.SCOPE})
    assert r.headers["location"].endswith("google=expire")
    assert (await b.get("/api/google-business")).json()["connected"] is False
    _, r = await _authorize(b, scope="openid")
    assert r.headers["location"].endswith("google=droits")
    assert (await b.get("/api/google-business/callback", params={"error": "access_denied"})).headers["location"].endswith("google=refuse")


async def test_revoked_access_and_google_refusal(client_factory, google):
    c = client_factory()
    await signup(c)
    await _authorize(c)
    google.forbid = True
    r = await c.get("/api/google-business/locations")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "google_forbidden"
    google.refresh_ok = False
    r = await c.post("/api/google-business/publish", json={"location": "locations/111"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "google_reconnect"
    assert (await c.get("/api/google-business")).json()["connected"] is False


async def test_back_office_lists_merchants(client_factory, database, google):
    pro = client_factory()
    name = (await signup(pro, company="Salon Annuaire Google"))
    assert name
    assert (await pro.get("/api/crm/google")).status_code == 403
    staff, _, _ = await _staff(client_factory, database, "viewer")
    d = (await staff.get("/api/crm/google")).json()
    m = next(x for x in d["merchants"] if x["name"] == "Salon Annuaire Google")
    assert "adresse" in m["missing"] and m["connected"] is False and d["configured"] is True
    assert "refresh" not in json.dumps(d)
