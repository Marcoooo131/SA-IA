"""Instagram des entreprises : cloisonnement, publication à la main ou automatique, sans doublon, résultats, retrait demandé par Meta."""
import base64
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from conftest import signup
from test_crm import _sql, _staff
from test_publications import VIDEO, FakeInstagram

from venio.config import get_settings
from venio.modules import account_mail, instagram, social, trends

ROOT = "/api/instagram"
API = f"{ROOT}/publications"


class FakeClient(FakeInstagram):
    """Un compte d'entreprise : même Instagram simulé, avec des chiffres."""
    revoked = False

    async def __call__(self, method, url, **kw):
        path = httpx.URL(url).path
        if self.revoked:
            return httpx.Response(400, json={"error": {"code": 190}})
        if path.endswith("/17841/insights"):
            return httpx.Response(200, json={"data": [{"name": "views", "total_value": {"value": 100}}, {"name": "reach", "total_value": {"value": 60}}]})
        if path.endswith("/insights"):
            return httpx.Response(200, json={"data": [{"name": "views", "values": [{"value": 340}]}]})
        return await super().__call__(method, url, **kw)


@pytest.fixture(autouse=True)
async def clean(database):
    await _sql(database, "TRUNCATE insta_account, insta_publication, insta_file, insta_day, insta_post")
    account_mail.outbox.clear()


@pytest.fixture
def ig(monkeypatch):
    fake, s = FakeClient(), get_settings()
    for k, v in {"instagram_app_id": "id", "instagram_app_secret": "secret", "instagram_config_id": "conf", "instagram_open": True}.items():
        monkeypatch.setattr(s, k, v)
    monkeypatch.setattr(social, "_http", fake)
    return fake


def _at(**kw):
    return (datetime.now(timezone.utc) + timedelta(**kw)).isoformat()


async def _connect(c, result="ok"):
    r = await c.post(f"{ROOT}/connect")
    assert r.status_code == 200, r.text
    url = httpx.URL(r.json()["url"])
    assert url.host == "www.facebook.com" and url.params["config_id"] == "conf" and "scope" not in url.params
    state = url.params["state"]
    r = await c.get(url.params["redirect_uri"].split("localhost:3000")[1], params={"code": "abc", "state": state}, follow_redirects=False)
    r = await c.get(r.headers["location"].split("localhost:3000")[1], follow_redirects=False)
    assert r.headers["location"].endswith(f"/app/instagram?retour={result}")
    return state


async def _draft(c, caption="Avant, après\n#coiffeur", file=True, **kw):
    p = await c.post(API, json={"caption": caption, **kw})
    assert p.status_code == 201, p.text
    i = p.json()["id"]
    if file:
        f = (await c.post(f"{API}/{i}/fichiers", json={"mime": "video/mp4", "bytes": len(VIDEO)})).json()
        assert (await c.put(f["upload_url"], content=VIDEO)).status_code == 200
        assert (await c.post(f"{API}/{i}/fichiers/{f['id']}/recu")).status_code == 200
    return i


async def _get(c, i):
    return next(p for p in (await c.get(API)).json()["items"] if p["id"] == i)


async def _due(database, i, **cols):
    sets = ", ".join(f"{k} = {v}" for k, v in cols.items())
    await _sql(database, f"UPDATE insta_publication SET {sets} WHERE id = '{i}'")


async def test_each_company_sees_only_its_own(client_factory, database, ig):
    a, b = client_factory(), client_factory()
    await signup(a, "coiffure"), await signup(b, "ongles")
    i = await _draft(a)
    f = (await _get(a, i))["files"][0]
    assert (await a.get(f["url"].split("localhost:3000")[1])).status_code == 200
    assert (await b.get(API)).json()["items"] == []
    for method, path in [("PUT", ""), ("DELETE", ""), ("POST", "/valider"), ("POST", "/reprendre"), ("POST", "/instagram/reessayer"), ("POST", "/instagram/publie"),
                         ("DELETE", f"/fichiers/{f['id']}"), ("GET", f"/fichiers/{f['id']}/contenu"), ("POST", f"/fichiers/{f['id']}/recu")]:
        assert (await b.request(method, f"{API}/{i}{path}", json={"caption": "volé"})).status_code == 404, path
    assert (await _get(a, i))["caption"].startswith("Avant")
    await _connect(a)
    assert (await b.get(ROOT)).json()["connected"] is False and (await a.get(ROOT)).json()["account"]["username"] == "veanio35"


async def test_by_hand_without_any_connection(client_factory, database):
    """Tant que Meta n'a pas donné son accord : rappel à l'heure, partage depuis le téléphone."""
    c = client_factory()
    await signup(c, "coiffure")
    account_mail.outbox.clear()
    d = (await c.get(ROOT)).json()
    assert d["ready"] and not d["available"] and not d["connected"] and "utm_source=instagram" in d["link"] and d["facts"]["services"]
    assert (await c.post(f"{ROOT}/connect")).json()["detail"]["code"] == "not_open"
    i = await _draft(c, scheduled_at=_at(hours=2), brief="1. Filmez l'avant")
    p = (await c.post(f"{API}/{i}/valider", json={})).json()
    assert p["state"] == "programme" and p["targets"][0]["mode"] == "manuel" and p["brief"] == "1. Filmez l'avant"
    assert await instagram.run_due() == 0
    await _due(database, i, scheduled_at="now() - interval '1 minute'")
    assert await instagram.run_due() == 1 and await instagram.run_due() == 0
    assert [m["subject"] for m in account_mail.outbox] == ["C'est l'heure de publier sur Instagram"] and f"publication={i}" in account_mail.outbox[0]["body"]
    assert (await _get(c, i))["state"] == "a_faire"
    assert (await c.post(f"{API}/{i}/instagram/publie", json={"url": "https://exemple.fr/p/1"})).json()["detail"]["code"] == "bad_url"
    p = (await c.post(f"{API}/{i}/instagram/publie", json={"url": "https://www.instagram.com/reel/abc/"})).json()
    assert p["state"] == "publie" and p["targets"][0]["url"].endswith("/abc/")


async def test_draft_rules_and_reminder(client_factory, database):
    c = client_factory()
    await signup(c, "coiffure")
    i = await _draft(c, "Ma réponse : [une phrase]", file=False, scheduled_at=_at(hours=3))
    assert (await c.post(f"{API}/{i}/valider", json={})).json()["detail"]["code"] == "no_file"
    noon = datetime.now(timezone.utc)
    if 8 <= noon.astimezone(social.PARIS).hour <= 20:            # jamais la nuit
        assert await instagram.run_due() == 1 and await instagram.run_due() == 0
        assert account_mail.outbox[-1]["subject"] == "Il manque la photo de votre publication"
    i = await _draft(c, "Ma réponse : [une phrase]", scheduled_at=_at(hours=20))
    assert (await c.post(f"{API}/{i}/valider", json={})).json()["detail"]["code"] == "blank_left"
    assert (await c.put(f"{API}/{i}", json={"caption": "Ma réponse : tous les deux mois", "scheduled_at": _at(hours=20)})).status_code == 200
    assert (await c.post(f"{API}/{i}/valider", json={})).status_code == 200
    assert (await c.put(f"{API}/{i}", json={"caption": "trop tard"})).json()["detail"]["code"] == "validated"
    assert (await c.post(f"{API}/{i}/reprendre")).json()["state"] == "brouillon"
    assert (await c.delete(f"{API}/{i}")).status_code == 200


async def test_automatic_sending_never_twice(client_factory, database, ig):
    c = client_factory()
    await signup(c, "coiffure")
    before = await _draft(c, "Programmée avant la connexion", scheduled_at=_at(days=2))
    assert (await c.post(f"{API}/{before}/valider", json={})).json()["targets"][0]["mode"] == "manuel"
    await _connect(c)
    assert (await _get(c, before))["targets"][0]["mode"] == "auto"
    i = await _draft(c)
    assert (await c.post(f"{API}/{i}/valider", json={"now": True})).status_code == 200      # la préparation part aussitôt
    assert ig.bodies[0]["media_type"] == "REELS" and f"/api/instagram/publications/{i}/fichiers/" in ig.bodies[0]["video_url"]
    assert ig.posted == []
    ig.lost_reply = True                                                                     # publiée, mais la réponse se perd
    await _due(database, i, next_at="now() - interval '1 second'", claimed_at="NULL")
    await instagram.run_due()
    await _due(database, i, next_at="now() - interval '1 second'", claimed_at="NULL")
    await instagram.run_due()
    p = await _get(c, i)
    assert p["state"] == "publie" and len(ig.posted) == 1 and p["targets"][0]["url"].startswith("https://www.instagram.com/")
    # Accès retiré : la suivante échoue clairement, puis passe en partage à la main.
    i = await _draft(c)
    ig.revoked = True
    await c.post(f"{API}/{i}/valider", json={"now": True})
    p = await _get(c, i)
    assert p["state"] == "echec" and "Reconnectez" in p["targets"][0]["error"]
    assert account_mail.outbox[-1]["subject"] == "Votre publication Instagram n'est pas partie"
    assert (await c.post(f"{API}/{i}/instagram/reessayer")).json()["state"] == "a_faire"


async def test_too_late_asks_instead_of_publishing(client_factory, database, ig):
    c = client_factory()
    await signup(c, "coiffure")
    await _connect(c)
    i = await _draft(c, scheduled_at=_at(hours=1))
    await c.post(f"{API}/{i}/valider", json={})
    await _due(database, i, scheduled_at="now() - interval '4 hours'")
    await instagram.run_due()
    assert (await _get(c, i))["state"] == "echec" and ig.posted == [] and ig.bodies == []
    assert "plus de trois heures" in account_mail.outbox[-1]["body"]


async def test_unpaid_or_suspended_company_never_publishes(client_factory, database, ig):
    c = client_factory()
    me = await signup(c, "coiffure")
    await _connect(c)
    i = await _draft(c, scheduled_at=_at(hours=1))
    await c.post(f"{API}/{i}/valider", json={})
    await _due(database, i, scheduled_at="now()")
    tenant = (await _sql(database, "SELECT tenant_id FROM insta_publication", fetch=True))[0]["tenant_id"]
    await _sql(database, "UPDATE tenant SET status = 'suspended' WHERE id = $1", tenant)
    assert await instagram.run_due() == 0
    await _sql(database, "UPDATE tenant SET status = 'active' WHERE id = $1", tenant)
    await _sql(database, "UPDATE subscription SET status = 'canceled', trial_ends_at = now() - interval '40 days' WHERE tenant_id = $1", tenant)
    await instagram.run_due()
    row = (await _sql(database, "SELECT status, error FROM insta_publication", fetch=True))[0]
    assert row["status"] == "echec" and "abonnement" in row["error"] and ig.bodies == [] and me


async def test_results_and_bookings(client_factory, database, ig):
    c = client_factory()
    await signup(c, "coiffure")
    ig.posted.append(("m9", "Balayage"))
    await _connect(c)
    d = (await c.get(ROOT, params={"jours": 28})).json()
    r = d["results"]
    assert r["current"]["followers"] == 10 and r["current"]["views"] == 2800 and r["posts"][0]["views"] == 340 and r["bookings"] == {"current": 0, "previous": 0}
    tenant = (await _sql(database, "SELECT tenant_id FROM insta_account", fetch=True))[0]["tenant_id"]
    assert "secret-ig" not in json.dumps((await c.get("/api/export")).json()) and (await c.get("/api/export")).json()["insta_account"][0]["username"] == "veanio35"
    await _sql(database, "UPDATE insta_account SET claimed_at = now() - interval '7 hours'")
    assert await instagram.run_sync() == 1 and await instagram.run_sync() == 0
    # Déconnexion : accès et chiffres effacés.
    assert (await c.delete(ROOT)).status_code == 200
    left = await _sql(database, "SELECT (SELECT count(*) FROM insta_day WHERE tenant_id = $1) + (SELECT count(*) FROM insta_post WHERE tenant_id = $1) + (SELECT count(*) FROM insta_account) AS n", tenant, fetch=True)
    assert left[0]["n"] == 0


async def test_opening_is_reserved_until_meta_agrees(client_factory, database, ig, monkeypatch):
    monkeypatch.setattr(get_settings(), "instagram_open", False)
    c = client_factory()
    await signup(c, "coiffure")
    assert (await c.get(ROOT)).json()["available"] is False
    slug = (await _sql(database, "SELECT t.slug FROM tenant t ORDER BY t.created_at DESC LIMIT 1", fetch=True))[0]["slug"]
    monkeypatch.setattr(get_settings(), "instagram_pilots", f"autre, {slug.upper()}")
    assert (await c.get(ROOT)).json()["available"] is True
    ig.permissions = ["instagram_basic"]
    state = await _connect(c, "lecture")                        # chiffres seulement : l'envoi reste à la main
    i = await _draft(c, scheduled_at=_at(days=1))
    assert (await c.post(f"{API}/{i}/valider", json={})).json()["targets"][0]["mode"] == "manuel"
    other = client_factory()                                     # un retour volé ne relie rien chez quelqu'un d'autre
    await signup(other, "ongles")
    r = await other.get(f"{ROOT}/callback", params={"code": "abc", "state": state}, follow_redirects=False)
    assert r.headers["location"].endswith("retour=expire") and (await other.get(ROOT)).json()["connected"] is False


def _signed(user, secret="secret"):
    enc = lambda b: base64.urlsafe_b64encode(b).decode().rstrip("=")  # noqa: E731
    body = enc(json.dumps({"algorithm": "HMAC-SHA256", "user_id": user}).encode())
    return f"{enc(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest())}.{body}"


async def test_meta_can_ask_for_removal(client_factory, database, ig):
    a, b, meta = client_factory(), client_factory(), client_factory()
    await signup(a, "coiffure"), await signup(b, "ongles")
    await _connect(a)
    ig.user = "app-2"
    await _connect(b)
    for bad in (_signed("app-1", "faux"), "nimporte.quoi", "abc", _signed("")):
        assert (await meta.post("/api/public/instagram/suppression", data={"signed_request": bad})).status_code == 400
    r = await meta.post("/api/public/instagram/suppression", data={"signed_request": _signed("app-1")})
    assert r.status_code == 200 and r.json()["confirmation_code"] in r.json()["url"]
    assert (await a.get(ROOT)).json()["connected"] is False and (await a.get(ROOT)).json()["results"]["current"]["followers"] is None
    assert (await b.get(ROOT)).json()["connected"] is True
    assert (await meta.post("/api/public/instagram/retrait", data={"signed_request": _signed("app-2")})).json() == {"ok": True}
    assert (await b.get(ROOT)).json()["connected"] is False


async def test_ideas_are_reviewed_first_and_team_view(client_factory, database, ig):
    c = client_factory()
    await signup(c, "coiffure")
    staff, _, _ = await _staff(client_factory, database)
    await _sql(database, "INSERT INTO social_trend (network, url, title, source) VALUES ('youtube', 'https://www.youtube.com/shorts/nonrelue', 'Pas encore relue', 'youtube') ON CONFLICT DO NOTHING")
    shown = [t["title"] for t in (await c.get(ROOT)).json()["trends"]]
    assert "Pas encore relue" not in shown and len(shown) >= 1
    items = (await staff.get("/api/crm/tendances")).json()["items"]
    found = next(t for t in items if t["title"] == "Pas encore relue")
    await staff.put(f"/api/crm/tendances/{found['id']}", json={"status": "gardee"})
    assert (await c.get(ROOT)).json()["trends"][0]["title"] == "Pas encore relue"
    await _sql(database, "DELETE FROM social_trend WHERE title = 'Pas encore relue'")
    await _connect(c)
    d = (await staff.get("/api/crm/instagram-clients")).json()
    assert d["clients"][0]["username"] == "veanio35" and d["deauthorize_uri"].endswith("/api/public/instagram/retrait")
    assert trends.TOP == 10


async def test_files_are_erased_after_publication(client_factory, database):
    c = client_factory()
    await signup(c, "coiffure")
    i = await _draft(c)
    await c.post(f"{API}/{i}/valider", json={"now": True})
    await c.post(f"{API}/{i}/instagram/publie", json={})
    assert await instagram.clean_files() == 0
    await _due(database, i, published_at="now() - interval '3 days'")
    assert await instagram.clean_files() == 1
    p = await _get(c, i)
    assert p["files"] == [] and p["files_gone"] and p["caption"]


async def test_which_account_is_linked(client_factory, database, ig):
    """Liste vide alors que l'accès est donné, compte personnel, plusieurs comptes partagés."""
    c = client_factory()
    await signup(c, "coiffure")
    ig.accounts = []                                             # Meta oublie parfois le compte : retrouvé par ses autorisations
    await _connect(c)
    assert (await c.get(ROOT)).json()["account"]["username"] == "veanio35"
    ig.accounts = [{"id": "999", "username": "autre"}, {"id": "17841", "username": "veanio35"}]
    await _connect(c)                                            # le compte déjà relié reste choisi
    assert (await c.get(ROOT)).json()["account"]["username"] == "veanio35"
    ig.accounts, ig.permissions = [], []
    await _connect(c, "vide")
    r = await c.get("/api/public/instagram/retour", params={"code": "abc", "state": "faux"}, follow_redirects=False)
    assert r.headers["location"].endswith("/app/instagram?retour=expire")
    r = await c.get("/api/public/instagram/retour", params={"error": "access_denied"}, follow_redirects=False)
    assert r.status_code == 303


async def test_expired_access_asks_to_reconnect(client_factory, database, ig):
    c = client_factory()
    await signup(c, "coiffure")
    await _connect(c)
    row = (await _sql(database, "SELECT expires_at, external_id, app_user_id FROM insta_account", fetch=True))[0]
    assert row["expires_at"] > datetime.now(timezone.utc) + timedelta(days=3000) and row["external_id"] == "17841" and row["app_user_id"] == "app-1"
    await _sql(database, "UPDATE insta_account SET expires_at = now() - interval '1 day'")
    assert (await c.post(f"{ROOT}/sync")).status_code == 502
    assert "Reconnectez" in (await c.get(ROOT)).json()["account"]["error"]
