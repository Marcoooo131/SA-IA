"""Vidéos qui marchent : sélection de départ, liens ajoutés par l'équipe, recherche YouTube de la semaine."""
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from test_crm import _sql, _staff

from venio.config import get_settings
from venio.modules import trends

API = "/api/crm/tendances"


@pytest.fixture(autouse=True)
async def clean(database):
    await _sql(database, "DELETE FROM social_trend WHERE source <> 'selection'")
    await _sql(database, "UPDATE social_trend SET status = 'nouvelle'")


def _video(vid, title, views, duration="PT45S", lang="fr", tags=()):
    return {"id": vid.ljust(11, "x"), "snippet": {"title": title, "description": "", "tags": list(tags), "channelTitle": "Chaîne", "publishedAt": "2026-12-20T10:00:00Z", "defaultAudioLanguage": lang},
            "statistics": {"viewCount": str(views), "likeCount": str(views // 20)}, "contentDetails": {"duration": duration}}


class FakeYouTube:
    """YouTube simulé, aux formats de sa documentation."""

    def __init__(self, videos):
        self.videos, self.searches, self.fail = videos, [], None

    async def __call__(self, url, **kw):
        if self.fail:
            raise self.fail
        assert kw["headers"] == {"X-Goog-Api-Key": "cle"} and "key" not in kw["params"]
        if url.endswith("/search"):
            assert kw["params"]["order"] == "viewCount" and kw["params"]["videoDuration"] == "short"
            self.searches.append(kw["params"]["q"])
            return {"items": [{"id": {"videoId": v["id"]}} for v in self.videos]}
        return {"items": [v for v in self.videos if v["id"] in kw["params"]["id"].split(",")]}


@pytest.fixture
def youtube(monkeypatch):
    fake = FakeYouTube([])
    monkeypatch.setattr(get_settings(), "youtube_key", "cle")
    monkeypatch.setattr(trends, "_http", fake)
    monkeypatch.setattr(trends, "_last_try", float("-inf"))
    return fake


async def test_first_selection_and_choices(client_factory, database):
    c, _, _ = await _staff(client_factory, database, role="support")
    viewer, _, _ = await _staff(client_factory, database, role="viewer")
    assert (await client_factory().get(API)).status_code == 401
    d = (await viewer.get(API)).json()
    assert d["ready"] and d["auto"] is False and len(d["items"]) == 10
    assert len({i["theme"] for i in d["items"]}) == 10 and all(i["url"].startswith("https://www.") and (i["likes"] or i["views"]) for i in d["items"])
    first, last = d["items"][0], d["items"][-1]
    assert (await viewer.put(f"{API}/{last['id']}", json={"status": "gardee"})).status_code == 403
    await c.put(f"{API}/{last['id']}", json={"status": "gardee"})
    await c.put(f"{API}/{first['id']}", json={"status": "ecartee"})
    items = (await c.get(API)).json()["items"]
    assert items[0]["id"] == last["id"] and first["id"] not in [i["id"] for i in items]
    assert (await c.post(f"{API}/actualiser")).status_code == 403


@pytest.mark.parametrize("raw, clean", [
    ("https://www.tiktok.com/@veanio588/video/123?is_from_webapp=1&sender=9", "https://www.tiktok.com/@veanio588/video/123"),
    ("https://vm.tiktok.com/ZMabc12/", "https://vm.tiktok.com/ZMabc12/"),
    ("https://www.instagram.com/reel/Abc_1/?igsh=xyz", "https://www.instagram.com/reel/Abc_1/"),
    ("https://youtu.be/q0al4TFXg1Q?si=1", "https://www.youtube.com/shorts/q0al4TFXg1Q"),
    ("https://m.youtube.com/watch?v=q0al4TFXg1Q&t=3", "https://www.youtube.com/shorts/q0al4TFXg1Q"),
    ("https://youtube.com/shorts/q0al4TFXg1Q", "https://www.youtube.com/shorts/q0al4TFXg1Q")])
def test_links_are_cleaned(raw, clean):
    assert trends.clean_url(raw)[1] == clean


@pytest.mark.parametrize("raw", ["http://www.tiktok.com/@a/video/1", "https://tiktok.com.exemple.fr/@a/video/1", "https://www.tiktok.com/@a", "https://exemple.fr/video", "https://169.254.169.254/video/1", "https://www.youtube.com/watch?v=court"])
def test_other_links_are_refused(raw):
    with pytest.raises(Exception) as e:
        trends.clean_url(raw)
    assert e.value.status_code == 422


async def test_team_adds_a_link(client_factory, database, monkeypatch):
    c, _, _ = await _staff(client_factory, database, role="support")
    asked = []

    async def card(url, **kw):
        asked.append((url, kw["params"]["url"]))
        return {"title": "Ma cliente arrive en retard  #coiffeuse", "author_name": "Léa"}
    monkeypatch.setattr(trends, "_http", card)
    assert (await c.post(API, json={"url": "https://www.tiktok.com/@lea/video/42?x=1"})).status_code == 201
    assert asked == [("https://www.tiktok.com/oembed", "https://www.tiktok.com/@lea/video/42")]
    t = (await c.get(API)).json()["items"][0]
    assert (t["title"], t["author"], t["trade"], t["theme"], t["source"]) == ("Ma cliente arrive en retard #coiffeuse", "Léa", "coiffure", "retard", "equipe")
    # Instagram ne donne pas le titre : on le demande, sans appel extérieur.
    r = await c.post(API, json={"url": "https://www.instagram.com/reel/Abc/"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "no_title" and len(asked) == 1
    assert (await c.post(API, json={"url": "https://www.instagram.com/reel/Abc/", "title": "Le garagiste et le cousin qui s'y connaît", "trade": "garage"})).status_code == 201

    async def down(url, **kw):
        raise httpx.ConnectError("coupure")
    monkeypatch.setattr(trends, "_http", down)
    assert (await c.post(API, json={"url": "https://youtu.be/abcdefghijk"})).json()["detail"]["code"] == "no_title"


async def test_weekly_search(client_factory, database, youtube):
    c, _, _ = await _staff(client_factory, database)
    youtube.videos = [_video(f"coif{i}", f"Le coiffeur et son client {i} #shorts", 900_000 - i) for i in range(5)] + [
        _video("garage", "Le garagiste répond au téléphone", 5_000), _video("hors", "Recette de crêpes", 9_000_000), _video("long", "Coiffeur, le film", 8_000_000, "PT12M"),
        _video("anglais", "Barber and client", 7_000_000, lang="en")]
    assert (await c.post(f"{API}/actualiser")).json() == {"found": 4} and len(youtube.searches) == len(trends.SEARCHES)
    d = (await c.get(API)).json()
    top = [i for i in d["items"] if i["source"] == "youtube"]
    assert d["auto"] and len(d["items"]) == 10 and [i["title"] for i in top] == [f"Le coiffeur et son client {i}" for i in range(3)] + ["Le garagiste répond au téléphone"]   # trois par métier
    assert top[-1]["theme"] == "reponse" and top[-1]["trade"] == "garage" and d["items"][:4] == top
    # La semaine suivante : l'ancienne sélection part, sauf la vidéo gardée, dont les chiffres sont relus.
    await c.put(f"{API}/{top[-1]['id']}", json={"status": "gardee"})
    youtube.videos = [_video("garage", "Le garagiste répond au téléphone", 6_000), _video("neuf", "Ongles : ma cliente annule", 50_000)]
    youtube.videos[0]["snippet"]["title"] = "Le garagiste répond au téléphone"
    await c.post(f"{API}/actualiser")
    rows = await _sql(database, "SELECT title, views FROM social_trend WHERE source = 'youtube' ORDER BY views", fetch=True)
    assert [(r["title"], r["views"]) for r in rows] == [("Le garagiste répond au téléphone", 6_000), ("Ongles : ma cliente annule", 50_000)]


async def test_search_failures_and_thirty_days(client_factory, database, youtube):
    c, _, _ = await _staff(client_factory, database)
    youtube.videos = [_video("garage", "Le garagiste", 5_000)]
    await trends.tick()
    assert len(youtube.searches) == len(trends.SEARCHES)
    await trends.tick()                                                      # une seule recherche par semaine
    assert len(youtube.searches) == len(trends.SEARCHES)
    request = httpx.Request("GET", "https://www.googleapis.com/")
    youtube.fail = httpx.HTTPStatusError("non", request=request, response=httpx.Response(403, request=request))
    r = await c.post(f"{API}/actualiser")
    assert r.status_code == 502 and "clé" in r.json()["detail"]["message"]
    assert any(i["source"] == "youtube" for i in (await c.get(API)).json()["items"])           # une panne n'efface rien
    # Des chiffres YouTube de plus de trente jours ne sont plus montrés, puis sont effacés.
    await _sql(database, "UPDATE social_trend SET seen_at = $1 WHERE source = 'youtube'", datetime.now(timezone.utc) - timedelta(days=29))
    assert not any(i["source"] == "youtube" for i in (await c.get(API)).json()["items"])
    youtube.fail, youtube.videos = None, []
    await c.post(f"{API}/actualiser")
    assert await _sql(database, "SELECT 1 FROM social_trend WHERE source = 'youtube'", fetch=True) == []


def test_durations_and_themes():
    assert [trends.seconds(x) for x in ("PT45S", "PT1M5S", "PT1H", "P1D", "", "faux")] == [45, 65, 3600, 86400, 0, 0]
    assert [trends.theme_of(x) for x in ("Elle annule à la dernière minute", "20 min de retard", "Une recette")] == ["lapin", "retard", "autre"]
