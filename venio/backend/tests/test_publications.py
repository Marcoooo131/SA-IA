"""Publications Instagram et TikTok : brouillon, validation, envoi sans doublon, rappel et partage à la main."""
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from test_crm import _sql, _staff

from venio import storage
from venio.config import get_settings
from venio.modules import account_mail, publications, social

API = "/api/crm/publications"
VIDEO = b"\x00\x00\x00\x18ftypmp42" + b"v" * 5000


@pytest.fixture(autouse=True)
async def clean(database):
    await _sql(database, "TRUNCATE social_publication, social_file, social_target, social_account, social_day, social_post, pilot_content")


class FakeInstagram:
    """Instagram simulé, aux formats de la connexion unifiée de Meta."""
    user = "app-1"

    def __init__(self):
        self.containers, self.posted, self.bodies = {}, [], []
        self.state, self.status = "FINISHED", ""
        self.publish_error = None      # réponse au prochain media_publish
        self.lost_reply = False        # publié, mais la réponse se perd en route
        self.permissions = ["instagram_basic", "instagram_content_publish", "instagram_manage_insights"]
        self.accounts = [{"id": "17841", "username": "veanio35"}]

    async def __call__(self, method, url, **kw):
        path, body = httpx.URL(url).path, kw.get("json") or {}
        assert httpx.URL(url).host == "graph.facebook.com"
        if path.endswith("/oauth/access_token"):
            p = kw["params"]
            assert p["redirect_uri"].endswith("/api/public/instagram/retour") and p["client_id"] == "id" and p["client_secret"] == "secret"
            return httpx.Response(200, json={"access_token": "secret-ig", "token_type": "bearer"})
        if path.endswith("/debug_token"):
            assert kw["params"]["input_token"] == "secret-ig" and kw["headers"]["Authorization"] == "Bearer id|secret"
            return httpx.Response(200, json={"data": {"is_valid": True, "expires_at": 0, "user_id": self.user, "scopes": self.permissions, "granular_scopes": [{"scope": x, "target_ids": ["17841"]} for x in self.permissions]}})
        assert kw["headers"]["Authorization"] == "Bearer secret-ig" and "access_token" not in (kw.get("params") or {})
        if path.endswith("/me/assigned_instagram_accounts"):
            return httpx.Response(200, json={"data": self.accounts})
        if path.endswith("/insights"):
            return httpx.Response(200, json={"data": []})
        if path.endswith("/17841"):
            return httpx.Response(200, json={"id": "17841", "username": "veanio35", "followers_count": 10})
        if path.endswith("/17841/media") and method == "GET":
            return httpx.Response(200, json={"data": [{"id": m, "caption": c, "permalink": f"https://www.instagram.com/reel/{m}/", "timestamp": "2026-12-27T10:00:00+0000", "media_type": "VIDEO"} for m, c in self.posted]})
        if path.endswith("/17841/media"):
            self.bodies.append(body)
            cid = f"c{len(self.containers) + 1}"
            self.containers[cid] = {"caption": body.get("caption", ""), "published": False}
            return httpx.Response(200, json={"id": cid})
        if path.endswith("/17841/media_publish"):
            c = self.containers[body["creation_id"]]
            if self.publish_error:
                error, self.publish_error = self.publish_error, None
                return httpx.Response(400, json={"error": error})
            assert not c["published"], "publié deux fois"
            c["published"] = True
            self.posted.insert(0, (f"m{len(self.posted) + 1}", c["caption"]))
            if self.lost_reply:
                self.lost_reply = False
                raise httpx.ReadTimeout("perdu")
            return httpx.Response(200, json={"id": self.posted[0][0]})
        name = path.rsplit("/", 1)[-1]
        if name in self.containers:
            return httpx.Response(200, json={"status_code": "PUBLISHED" if self.containers[name]["published"] else self.state, "status": self.status, "id": name})
        if name.startswith("m"):
            return httpx.Response(200, json={"id": name, "permalink": f"https://www.instagram.com/reel/{name}/"})
        raise AssertionError(url)


@pytest.fixture
def ig(monkeypatch):
    fake, s = FakeInstagram(), get_settings()
    monkeypatch.setattr(s, "instagram_app_id", "id")
    monkeypatch.setattr(s, "instagram_app_secret", "secret")
    monkeypatch.setattr(s, "instagram_config_id", "conf")
    monkeypatch.setattr(social, "_http", fake)
    return fake


async def _connect(c):
    url = httpx.URL((await c.post("/api/crm/social/instagram/connect")).json()["url"])
    assert url.params["config_id"] == "conf" and url.params["prompt"] == "login" and "scope" not in url.params
    r = await c.get("/api/crm/social/instagram/callback", params={"code": "abc", "state": url.params["state"]}, follow_redirects=False)
    assert r.headers["location"].endswith("retour=ok")


async def _file(c, pub_id, data=VIDEO, mime="video/mp4", size=None):
    f = await c.post(f"{API}/{pub_id}/fichiers", json={"mime": mime, "bytes": size or len(data)})
    if f.status_code != 201:
        return f
    assert (await c.put(f.json()["upload_url"], content=data)).status_code == 200
    return await c.post(f"{API}/{pub_id}/fichiers/{f.json()['id']}/recu")


async def _draft(c, networks=("instagram", "tiktok"), caption="Je laisse sonner un appel\n#artisan", **kw):
    p = await c.post(API, json={"caption": caption, "networks": list(networks), **kw})
    assert p.status_code == 201, p.text
    r = await _file(c, p.json()["id"])
    assert r.status_code == 200, r.text
    return p.json()["id"]


async def _get(c, pub_id):
    return next(p for p in (await c.get(API)).json()["items"] if p["id"] == pub_id)


def _target(p, network):
    return next(t for t in p["targets"] if t["network"] == network)


async def _soon(database):
    """Avance l'horloge : ce qui attend un nouvel essai est à l'heure."""
    await _sql(database, "UPDATE social_target SET next_at = now() - interval '1 second', claimed_at = NULL WHERE status = 'envoi'")


def _at(**kw):
    return (datetime.now(timezone.utc) + timedelta(**kw)).isoformat()


async def test_roles_and_draft_rules(client_factory, database):
    c, _, _ = await _staff(client_factory, database)
    helper, _, _ = await _staff(client_factory, database, role="support")
    viewer, _, _ = await _staff(client_factory, database, role="viewer")
    assert (await client_factory().get(API)).status_code == 401
    assert (await viewer.post(API, json={"networks": ["tiktok"]})).status_code == 403
    assert (await c.post(API, json={"networks": []})).status_code == 422
    p = (await helper.post(API, json={"networks": ["tiktok"]})).json()["id"]
    assert (await helper.post(f"{API}/{p}/valider", json={"now": True})).status_code == 403      # seul un administrateur publie
    assert (await c.post(f"{API}/{p}/valider", json={"now": True})).json()["detail"]["code"] == "no_file"
    assert (await helper.post(f"{API}/{p}/fichiers", json={"mime": "video/mp4", "bytes": storage.SOCIAL_MAX_BYTES + 1})).status_code == 413
    assert (await helper.post(f"{API}/{p}/fichiers", json={"mime": "application/pdf", "bytes": 10})).status_code == 422
    assert (await _file(helper, p, size=len(VIDEO) + 7)).json()["detail"]["code"] == "incomplete"
    r = await _file(helper, p)
    assert [f["ready"] for f in r.json()["files"]].count(True) == 1
    assert (await _file(helper, p)).json()["detail"]["code"] == "one_video"
    assert (await c.post(f"{API}/{p}/valider", json={"now": True})).json()["detail"]["code"] == "no_caption"
    body = {"caption": "Bonjour", "networks": ["tiktok"]}
    await c.put(f"{API}/{p}", json=body)
    assert (await c.post(f"{API}/{p}/valider", json={})).json()["detail"]["code"] == "no_date"
    await c.put(f"{API}/{p}", json={**body, "scheduled_at": _at(hours=-1)})
    assert (await c.post(f"{API}/{p}/valider", json={})).json()["detail"]["code"] == "past_date"
    await c.put(f"{API}/{p}", json={**body, "caption": " ".join(f"#mot{i}" for i in range(31)), "scheduled_at": _at(hours=1)})
    assert (await c.post(f"{API}/{p}/valider", json={})).json()["detail"]["code"] == "too_many_tags"
    await c.put(f"{API}/{p}", json={"caption": "a #b #c #d #e #f #g", "networks": ["instagram"], "scheduled_at": _at(hours=1)})
    assert (await c.post(f"{API}/{p}/valider", json={})).json()["detail"]["code"] == "too_many_tags"        # cinq pour Instagram
    # Le fichier ne se lit qu'en étant connecté à l'équipe.
    url = httpx.URL(next(f for f in (await _get(c, p))["files"] if f["ready"])["url"]).path
    assert (await viewer.get(url)).content == VIDEO
    assert (await client_factory().get(url)).status_code == 401


async def test_manual_reminder_then_done(client_factory, database):
    """Aucun réseau relié : rappel à l'heure, partage depuis le téléphone, calendrier tenu à jour."""
    c, email, _ = await _staff(client_factory, database)
    p = await _draft(c, scheduled_at=_at(hours=2))
    r = (await c.post(f"{API}/{p}/valider", json={})).json()
    assert r["state"] == "programme" and {t["mode"] for t in r["targets"]} == {"manuel"}
    assert (await c.put(f"{API}/{p}", json={"caption": "x", "networks": ["tiktok"]})).status_code == 409
    items = (await c.get("/api/crm/pilotage/marketing")).json()["items"]
    assert {(i["title"], i["channel"], i["status"]) for i in items} == {("Je laisse sonner un appel", "instagram", "programme"), ("Je laisse sonner un appel", "tiktok", "programme")}
    assert await publications.run_due() == 0
    await _sql(database, "UPDATE social_publication SET scheduled_at = now() - interval '1 minute'")
    account_mail.outbox.clear()
    assert await publications.run_due() == 2 and await publications.run_due() == 0
    assert len(account_mail.outbox) == 1                                                            # un seul rappel pour les deux réseaux
    assert "Instagram et TikTok" in account_mail.outbox[0]["subject"] and p in account_mail.outbox[0]["body"]
    assert (await _get(c, p))["state"] == "a_faire"
    assert (await c.post(f"{API}/{p}/tiktok/publie", json={"url": "https://exemple.fr/tiktok.com"})).status_code == 422
    r = (await c.post(f"{API}/{p}/tiktok/publie", json={"url": "https://www.tiktok.com/@veanio588/video/1"})).json()
    assert _target(r, "tiktok")["status"] == "publie" and r["state"] == "a_faire"
    assert (await c.post(f"{API}/{p}/tiktok/publie", json={})).status_code == 409
    assert (await c.post(f"{API}/{p}/reprendre")).status_code == 409                                  # déjà en ligne sur un réseau
    assert (await c.post(f"{API}/{p}/instagram/publie", json={})).json()["state"] == "publie"
    items = (await c.get("/api/crm/pilotage/marketing")).json()["items"]
    assert {i["status"] for i in items} == {"publie"} and any(i["url"] == "https://www.tiktok.com/@veanio588/video/1" for i in items)


async def test_instagram_publishes_alone(client_factory, database, ig):
    c, _, _ = await _staff(client_factory, database)
    await _connect(c)
    assert (await c.get(API)).json()["auto"] == {"instagram": True, "tiktok": False}
    p = await _draft(c, networks=["instagram"], cover_ms=1500, ai_label=True)
    r = await c.post(f"{API}/{p}/valider", json={"now": True})
    assert _target(r.json(), "instagram")["mode"] == "auto"
    body = ig.bodies[0]                                                                             # préparé aussitôt, en tâche de fond
    assert body["media_type"] == "REELS" and body["thumb_offset"] == 1500 and body["is_ai_generated"] is True and "/fichiers/" in body["video_url"]
    assert ig.posted == [] and (await _get(c, p))["state"] == "envoi"
    assert (await c.delete(f"{API}/{p}")).status_code == 409                                          # pas pendant l'envoi
    ig.state = "IN_PROGRESS"
    await _soon(database)
    await publications.run_due()
    assert ig.posted == []
    ig.state = "FINISHED"
    await _soon(database)
    await publications.run_due()
    t = _target(await _get(c, p), "instagram")
    assert len(ig.posted) == 1 and t["status"] == "publie" and t["url"] == "https://www.instagram.com/reel/m1/"
    await _soon(database)
    assert await publications.run_due() == 0 and len(ig.posted) == 1


async def test_lost_reply_never_posts_twice(client_factory, database, ig):
    """La réponse d'Instagram se perd après la publication : l'état relu montre qu'elle est en ligne."""
    c, _, _ = await _staff(client_factory, database)
    await _connect(c)
    p = await _draft(c, networks=["instagram"])
    await c.post(f"{API}/{p}/valider", json={"now": True})
    ig.lost_reply = True
    await _soon(database)
    await publications.run_due()
    assert (await _get(c, p))["state"] == "envoi" and len(ig.posted) == 1
    await _soon(database)
    await publications.run_due()
    t = _target(await _get(c, p), "instagram")
    assert t["status"] == "publie" and t["url"].endswith("/m1/") and len(ig.posted) == 1 and len(ig.containers) == 1


async def test_refusal_is_explained_and_retry_is_safe(client_factory, database, ig):
    c, email, _ = await _staff(client_factory, database)
    await _connect(c)
    p = await _draft(c, networks=["instagram"])
    await c.post(f"{API}/{p}/valider", json={"now": True})
    ig.state, ig.status = "ERROR", "Error: Media upload has failed with error code 2207026"
    account_mail.outbox.clear()
    await _soon(database)
    await publications.run_due()
    t = _target(await _get(c, p), "instagram")
    assert t["status"] == "echec" and "MP4" in t["error"] and "n'est pas partie" in account_mail.outbox[0]["subject"]
    ig.state, ig.status = "FINISHED", ""
    # Nouvel essai : un conteneur neuf, puis un refus définitif à la publication.
    await c.post(f"{API}/{p}/instagram/reessayer")
    ig.publish_error = {"code": 9, "error_subcode": 2207042, "message": "limit"}
    await _soon(database)
    await publications.run_due()
    assert "par jour" in _target(await _get(c, p), "instagram")["error"] and len(ig.containers) == 2
    # Elle est en ligne malgré tout (réponse trompeuse) : réessayer le constate au lieu de republier.
    ig.containers["c2"]["published"] = True
    ig.posted.insert(0, ("m9", "Je laisse sonner un appel\n#artisan"))
    r = (await c.post(f"{API}/{p}/instagram/reessayer")).json()
    assert r["state"] == "publie" and _target(r, "instagram")["url"].endswith("/m9/") and len(ig.containers) == 2


async def test_temporary_errors_retry_then_stop(client_factory, database, ig):
    c, _, _ = await _staff(client_factory, database)
    await _connect(c)
    p = await _draft(c, networks=["instagram"])
    await c.post(f"{API}/{p}/valider", json={"now": True})
    for i in range(publications.MAX_ATTEMPTS):
        assert (await _get(c, p))["state"] == "envoi", i
        ig.publish_error = {"code": 2, "message": "temporary"}
        await _soon(database)
        await publications.run_due()
    assert (await _get(c, p))["state"] == "echec" and ig.posted == []
    r = (await c.post(f"{API}/{p}/reprendre")).json()
    assert r["state"] == "brouillon" and _target(r, "instagram")["error"] is None


async def test_too_late_and_lost_access(client_factory, database, ig):
    c, _, _ = await _staff(client_factory, database)
    await _connect(c)
    p = await _draft(c, networks=["instagram"], scheduled_at=_at(hours=1))
    await c.post(f"{API}/{p}/valider", json={})
    await _sql(database, "UPDATE social_publication SET scheduled_at = now() - interval '4 hours'")
    await publications.run_due()
    assert (await _get(c, p))["state"] == "echec" and ig.containers == {}                             # jamais en pleine nuit sans accord
    await _sql(database, "UPDATE social_account SET error = 'Reconnectez'")
    assert (await c.get(API)).json()["auto"]["instagram"] is False
    r = (await c.post(f"{API}/{p}/instagram/reessayer")).json()
    assert _target(r, "instagram")["mode"] == "manuel" and r["state"] == "a_faire"


async def test_read_only_access_stays_manual(client_factory, database, ig):
    ig.permissions = ["instagram_basic"]
    c, _, _ = await _staff(client_factory, database)
    await _connect(c)
    assert (await c.get(API)).json()["auto"]["instagram"] is False


async def test_carousel_calendar_and_cleaning(client_factory, database, ig):
    c, _, _ = await _staff(client_factory, database)
    await _connect(c)
    line = (await c.post("/api/crm/pilotage/contenus", json={"title": "Carrousel", "channel": "instagram", "status": "a_faire"})).json()["id"]
    p = (await c.post(API, json={"caption": "Trois photos", "networks": ["instagram"], "content_id": line})).json()["id"]
    for k in range(3):
        assert (await _file(c, p, data=b"\xff\xd8\xff" + bytes([k]) * 50, mime="image/jpeg")).status_code == 200
    assert (await _file(c, p)).json()["detail"]["code"] == "one_video"                                  # pas de vidéo au milieu des photos
    await c.post(f"{API}/{p}/valider", json={"now": True})
    assert [b.get("is_carousel_item") for b in ig.bodies[:3]] == [True] * 3 and ig.bodies[3]["children"] == ["c1", "c2", "c3"] and ig.bodies[3]["media_type"] == "CAROUSEL"
    await _soon(database)
    await publications.run_due()
    items = (await c.get("/api/crm/pilotage/marketing")).json()["items"]
    assert [(i["id"], i["status"]) for i in items] == [(line, "publie")]                              # la ligne du calendrier, pas un doublon
    key = (await _sql(database, "SELECT storage_key FROM social_file LIMIT 1", fetch=True))[0]["storage_key"]
    assert await publications.clean_files() == 0 and storage.social_size(key)
    await _sql(database, "UPDATE social_target SET published_at = now() - interval '8 days'")
    assert await publications.clean_files() == 1 and storage.social_size(key) is None
    assert (await _get(c, p))["files_gone"] is True
    assert (await c.delete(f"{API}/{p}")).status_code == 200


async def test_supabase_storage(monkeypatch):
    """Adresses signées : dépôt par le navigateur, lecture par Instagram, sans la clé du serveur."""
    monkeypatch.setenv("VENIO_STORAGE_BACKEND", "supabase")
    monkeypatch.setenv("VENIO_SUPABASE_URL", "https://x.supabase.co")
    monkeypatch.setenv("VENIO_SUPABASE_SERVICE_KEY", "cle-serveur")
    calls = []

    def post(url, **kw):
        calls.append((url, kw))
        if "/upload/sign/" in url:
            return httpx.Response(200, json={"url": "/object/upload/sign/venio-social/publications/a.mp4?token=t"})
        return httpx.Response(200, json=[{"path": "publications/a.mp4", "signedURL": "/object/sign/venio-social/publications/a.mp4?token=r", "error": None}, {"path": "b", "signedURL": None, "error": "absent"}])
    monkeypatch.setattr(storage.httpx, "post", post)
    monkeypatch.setattr(storage.httpx, "head", lambda url, **kw: httpx.Response(200, headers={"content-length": "12"}) if url.endswith("a.mp4") else httpx.Response(400))
    up = storage.social_upload_url("publications/a.mp4")
    assert calls[0][0] == "https://x.supabase.co/storage/v1/object/upload/sign/venio-social/publications/a.mp4"
    assert up == "https://x.supabase.co/storage/v1/object/upload/sign/venio-social/publications/a.mp4?token=t" and "cle-serveur" not in up
    assert storage.social_read_urls(["publications/a.mp4", "b"], 60) == {"publications/a.mp4": "https://x.supabase.co/storage/v1/object/sign/venio-social/publications/a.mp4?token=r"}
    assert calls[1][0].endswith("/object/sign/venio-social") and calls[1][1]["json"] == {"expiresIn": 60, "paths": ["publications/a.mp4", "b"]}
    assert storage.social_size("publications/a.mp4") == 12 and storage.social_size("b") is None
