"""Pilotage du back-office : budget, marketing, développement, synthèse de la semaine et réseaux sociaux."""
import json
import uuid
from datetime import date, datetime, timedelta, timezone

import httpx
import pytest
from conftest import signup
from test_crm import _sql, _staff

from venio.config import get_settings
from venio.modules import account_mail, social
from venio.modules.pilotage import _today, monday, occurrences, spent, week_label

API = "/api/crm/pilotage"


@pytest.fixture(autouse=True)
async def clean(database):
    """Tables de plateforme : communes à toute la base, vidées entre deux tests."""
    await _sql(database, "TRUNCATE pilot_expense, pilot_setting, pilot_content, pilot_task, pilot_meeting, social_account, social_day, social_post, social_target")


def _e(**kw):
    return {"category": "outils", "amount_cents": 1000, "recurrence": "monthly", "spent_on": date(2026, 1, 31), "ends_on": None, **kw}


def test_recurring_expenses():
    assert occurrences(_e(), date(2026, 2, 1), date(2026, 4, 30)) == [date(2026, 2, 28), date(2026, 3, 31), date(2026, 4, 30)]
    assert occurrences(_e(), date(2025, 1, 1), date(2025, 12, 31)) == []
    assert occurrences(_e(ends_on=date(2026, 3, 15)), date(2026, 1, 1), date(2026, 12, 31)) == [date(2026, 1, 31), date(2026, 2, 28)]
    yearly = _e(recurrence="yearly", spent_on=date(2024, 2, 29))
    assert occurrences(yearly, date(2026, 1, 1), date(2028, 12, 31)) == [date(2026, 2, 28), date(2027, 2, 28), date(2028, 2, 29)]
    assert occurrences(_e(recurrence="once"), date(2026, 1, 31), date(2026, 1, 31)) == [date(2026, 1, 31)]
    assert spent([_e(), _e(category="marketing", recurrence="once")], date(2026, 1, 1), date(2026, 2, 28)) == 3000
    assert week_label(date(2026, 12, 28)) == "du 28 décembre 2026 au 3 janvier 2027" and week_label(date(2026, 6, 1)) == "du 1er au 7 juin 2026"


async def test_reserved_to_staff_and_by_role(client_factory, database):
    pro = client_factory()
    await signup(pro)
    viewer, _, _ = await _staff(client_factory, database, role="viewer")
    support, _, _ = await _staff(client_factory, database, role="support")
    expense = {"label": "Pub", "category": "marketing", "amount_cents": 1000, "spent_on": _today().isoformat()}
    for path in ("/budget", "/marketing", "/taches", "/semaine", "/aujourdhui"):
        assert (await pro.get(API + path)).status_code == 403 and (await client_factory().get(API + path)).status_code == 401
        assert (await viewer.get(API + path)).json()["ready"] is True, path
    assert (await viewer.post(API + "/contenus", json={"title": "x", "channel": "tiktok"})).status_code == 403
    assert (await support.post(API + "/depenses", json=expense)).status_code == 403
    assert (await support.put(API + "/reglages", json={"goals": {"signups": 3}})).status_code == 403
    assert (await support.post("/api/crm/social/tiktok/connect")).status_code == 403
    assert (await pro.get("/api/crm/social")).status_code == 403


async def test_budget_month(client_factory, database):
    c, _, _ = await _staff(client_factory, database)
    today = _today()
    first = today.replace(day=1)
    slug = (await signup(client_factory()))["slug"]
    tid = (await _sql(database, "SELECT id FROM tenant WHERE slug = $1", slug, fetch=True))[0]["id"]
    before = (await c.get(API + "/budget")).json()
    await _sql(database, "UPDATE subscription SET status = 'active', started_at = now() WHERE tenant_id = $1", tid)
    await _sql(database, "INSERT INTO billing_payment (tenant_id, kind, amount_cents) VALUES ($1, 'subscription', 10000)", tid)
    await c.put(API + "/reglages", json={"budgets": {"marketing": 5000, "outils": 0}, "charges_rate": 20})
    for e in ({"label": "Pub Insta", "category": "marketing", "channel": "instagram", "amount_cents": 6000, "spent_on": today.isoformat()},
              {"label": "Render", "category": "outils", "channel": "instagram", "amount_cents": 1400, "recurrence": "monthly", "spent_on": first.isoformat()}):
        assert (await c.post(API + "/depenses", json=e)).status_code == 201
    b = (await c.get(API + "/budget")).json()
    assert b["revenue_cents"] == before["revenue_cents"] + 10000 and b["spent_cents"] == 7400
    assert b["charges_cents"] == round(b["revenue_cents"] * 0.2) and b["result_cents"] == b["revenue_cents"] - 7400 - b["charges_cents"]
    assert b["cac_cents"] == round(6000 / b["new_paying"]) and b["recurring_cents"] == 1400
    assert next(x for x in b["categories"] if x["key"] == "marketing") == {"key": "marketing", "label": "Marketing", "spent_cents": 6000, "budget_cents": 5000}
    assert next(e for e in b["expenses"] if e["label"] == "Render")["channel"] is None   # canal réservé au marketing
    assert [s["forecast"] for s in b["series"]] == [False] * 9 + [True] * 3 and b["series"][-1]["spent_cents"] == 1400
    text = (await c.get(API + "/budget.csv", params={"annee": today.year})).text
    assert "Pub Insta" in text and "60,00" in text
    eid = next(e for e in b["expenses"] if e["label"] == "Render")["id"]
    assert (await c.put(f"{API}/depenses/{eid}", json={"label": "Render", "category": "outils", "amount_cents": 1400, "recurrence": "monthly", "spent_on": first.isoformat(), "ends_on": first.isoformat()})).status_code == 200
    assert (await c.get(API + "/budget")).json()["series"][-1]["spent_cents"] == 0
    assert (await c.delete(f"{API}/depenses/{eid}")).status_code == 200 and (await c.delete(f"{API}/depenses/{eid}")).status_code == 404
    acq = {r["channel"]: r for r in (await c.get(API + "/marketing")).json()["acquisition"]}
    assert acq["instagram"]["spent_cents"] == 6000


@pytest.mark.parametrize("bad", [{"amount_cents": 0}, {"category": "x"}, {"label": " "}, {"recurrence": "monthly", "ends_on": "2020-02-01"}, {"spent_on": "1999-01-01"}])
async def test_refused_expenses(client_factory, database, bad):
    c, _, _ = await _staff(client_factory, database)
    assert (await c.post(API + "/depenses", json={"label": "Pub", "category": "outils", "amount_cents": 100, "spent_on": "2026-01-01", **bad})).status_code == 422


async def test_signup_source(client_factory, database):
    c, _, _ = await _staff(client_factory, database)

    async def count():
        return {r["channel"]: r["signups"] for r in (await c.get(API + "/marketing")).json()["acquisition"]}.get("tiktok", 0)
    n = await count()
    body = {"email": f"{uuid.uuid4().hex[:8]}@venio-tests.fr", "password": "motdepasse-solide", "full_name": "Zoé Test", "company_name": "Salon Zoé", "vertical": "coiffure", "accept_terms": True}
    assert (await client_factory().post("/api/auth/signup", json={**body, "source": "pirate"})).status_code == 422
    assert (await client_factory().post("/api/auth/signup", json={**body, "source": "tiktok"})).status_code == 201
    assert await count() == n + 1


async def test_week_summary(client_factory, database):
    c, uid, _ = await _staff(client_factory, database)
    pro = client_factory()
    slug = (await signup(pro))["slug"]
    t = (await _sql(database, "SELECT id, name FROM tenant WHERE slug = $1", slug, fetch=True))[0]
    w = monday(_today())
    r0 = (await c.get(API + "/semaine", params={"du": _today().isoformat()})).json()
    base = {x["key"]: x["value"] for x in r0["numbers"]}
    await _sql(database, "UPDATE subscription SET status = 'active', started_at = now() WHERE tenant_id = $1", t["id"])
    await _sql(database, "INSERT INTO billing_payment (tenant_id, kind, amount_cents) VALUES ($1, 'subscription', 3900)", t["id"])
    ticket = (await pro.post("/api/support", json={"topic": "idea", "subject": "Export PDF", "body": "Ce serait bien."})).json()["id"]
    card = {"area": "dev", "title": "Export PDF", "kind": "nouveaute", "status": "idea", "ticket_id": ticket}
    first = (await c.post(API + "/taches", json=card)).json()
    assert first["already"] is False and (await c.post(API + "/taches", json=card)).json() == {"id": first["id"], "already": True}
    board = (await c.get(API + "/taches")).json()
    assert board["tasks"][0]["requested_by"] == t["name"] and str(uid) in [m["user_id"] for m in board["team"]]
    assert (await c.put(f"{API}/taches/{first['id']}", json={**card, "status": "done"})).status_code == 200
    await c.post(API + "/taches", json={"area": "action", "title": "Appeler Léa", "assignee_id": str(uid), "due_on": _today().isoformat()})
    assert (await c.post(API + "/taches", json={"area": "action", "title": "x", "assignee_id": str(uuid.uuid4())})).status_code == 422
    await c.post(API + "/contenus", json={"title": "Coulisses", "channel": "tiktok", "status": "publie"})
    await c.post(API + "/contenus", json={"title": "Reel avant après", "channel": "instagram", "status": "a_faire", "planned_on": (_today() - timedelta(days=1)).isoformat()})
    await c.put("/api/crm/social/tiktok/releve", json={"day": (w - timedelta(days=2)).isoformat(), "followers": 100})
    await c.put("/api/crm/social/tiktok/releve", json={"day": _today().isoformat(), "followers": 130, "views": 900})
    await c.put(API + "/reglages", json={"goals": {"signups": 100, "followers_tiktok": 120}, "budgets": {"marketing": 1000}})
    await c.post(API + "/depenses", json={"label": "Pub", "category": "marketing", "channel": "tiktok", "amount_cents": 2500, "spent_on": _today().isoformat()})
    assert (await c.put(f"{API}/semaine/{w}", json={"notes": "On teste une offre de rentrée."})).status_code == 200
    d = (await c.get(API + "/semaine", params={"du": _today().isoformat()})).json()
    n = {x["key"]: x["value"] for x in d["numbers"]}
    assert n["revenue"] == base["revenue"] + 3900 and n["conversions"] == base["conversions"] + 1 and n["paying"] == base["paying"] + 1
    assert any(x["name"] == t["name"] for x in d["lists"]["signups"]) and any(x["id"] == ticket for x in d["lists"]["tickets"])
    tiktok = next(s for s in d["social"] if s["network"] == "tiktok")
    assert tiktok["current"]["gained"] == 30 and tiktok["current"]["views"] == 900
    assert d["marketing"]["published"] == 1 and len(d["marketing"]["late"]) == 1 and d["dev"]["done"][0]["title"] == "Export PDF"
    assert d["budget"]["over"][0]["spent_cents"] == 2500 and d["actions"][0]["title"] == "Appeler Léa"
    goals = {g["key"]: g for g in d["goals"]}
    assert goals["followers_tiktok"]["ratio"] > 1 and goals["signups"]["target"] == 100
    texts = " | ".join(h["text"] for h in d["highlights"])
    assert "+30 abonnés" in texts and "Budget Marketing dépassé" in texts and "Mis en ligne : Export PDF" in texts and "Objectif du mois atteint : abonnés tiktok" in texts
    assert "On teste une offre de rentrée." in d["text"] and "Appeler Léa (Alex Veanio)" in d["text"]
    # Terminer la réunion garde les notes ; l'envoi part à toute l'équipe active.
    await c.put(f"{API}/semaine/{w}", json={"held": True})
    d = (await c.get(API + "/semaine", params={"du": w.isoformat()})).json()
    assert d["meeting"]["held_at"] and d["meeting"]["notes"] and d["history"][0]["week"] == w.isoformat()
    account_mail.outbox.clear()
    sent = (await c.post(f"{API}/semaine/{w}/envoyer")).json()["sent"]
    assert sent >= 1 and any("Synthèse Veanio" in m["subject"] and f"/crm/reunion?du={w}" in m["body"] for m in account_mail.outbox)
    assert (await c.get(API + "/semaine", params={"du": (w + timedelta(days=7)).isoformat()})).status_code == 422
    now = (await c.get(API + "/aujourdhui")).json()
    assert now["actions"] == 1 and now["contents"] == 1 and now["tickets"] >= 1


# ----------------------------------------------------------------------------- réseaux sociaux

NOW = datetime.now(timezone.utc)


class FakeNet:
    """Instagram et TikTok simulés, aux formats de leur documentation."""

    def __init__(self):
        self.calls, self.views, self.fail, self.renewed = [], 100, None, 0

    async def __call__(self, method, url, **kw):
        self.calls.append((method, url, kw))
        p = kw.get("params") or {}
        if self.fail:
            return httpx.Response(self.fail, json={"error": {"code": 190, "message": "expired"}})
        if url.endswith("api.instagram.com/oauth/access_token"):
            return httpx.Response(200, json={"data": [{"access_token": "court", "user_id": "1", "permissions": "x"}]})
        if url.endswith("graph.instagram.com/access_token"):
            assert p["access_token"] == "court"
            return httpx.Response(200, json={"access_token": "secret-ig", "token_type": "bearer", "expires_in": 5183944})
        if url.endswith("/refresh_access_token"):
            self.renewed += 1
            return httpx.Response(200, json={"access_token": "secret-ig-2", "expires_in": 5183944})
        if url.endswith("/me"):
            return httpx.Response(200, json={"user_id": "1", "username": "veanio35", "followers_count": 210, "media_count": 1})
        if url.endswith("/me/media"):
            return httpx.Response(200, json={"data": [{"id": "m1", "caption": "Un reel", "media_type": "VIDEO", "media_product_type": "REELS", "permalink": "https://www.instagram.com/reel/x/",
                                                       "timestamp": NOW.strftime("%Y-%m-%dT%H:%M:%S+0000"), "like_count": 8, "comments_count": 2}]})
        if url.endswith("/m1/insights"):
            return httpx.Response(200, json={"data": [{"name": "views", "values": [{"value": 400}]}, {"name": "saved", "values": [{"value": 5}]}]})
        if url.endswith("/me/insights"):
            return httpx.Response(200, json={"data": [{"name": "views", "total_value": {"value": 50}}, {"name": "reach", "total_value": {"value": 30}}]})
        if url.endswith("/oauth/token/"):
            self.renewed += kw["data"]["grant_type"] == "refresh_token"
            return httpx.Response(200, json={"access_token": "act.1", "refresh_token": f"rft.{self.renewed}", "expires_in": 86400, "refresh_expires_in": 31536000, "open_id": "o1", "scope": "x"})
        if url.endswith("/user/info/"):
            return httpx.Response(200, json={"data": {"user": {"open_id": "o1", "username": "veanio588", "follower_count": 77}}, "error": {"code": "ok"}})
        if url.endswith("/video/list/"):
            return httpx.Response(200, json={"data": {"videos": [{"id": "v1", "create_time": int((NOW - timedelta(days=3)).timestamp()), "title": "Ancienne", "share_url": "https://www.tiktok.com/@v/video/1",
                                                                  "view_count": self.views, "like_count": 4, "comment_count": 0, "share_count": 1}], "has_more": False, "cursor": 1}, "error": {"code": "ok"}})
        raise AssertionError(url)


@pytest.fixture
def net(monkeypatch):
    fake, s = FakeNet(), get_settings()
    for k in ("instagram_app_id", "instagram_app_secret", "tiktok_client_key", "tiktok_client_secret"):
        monkeypatch.setattr(s, k, f"test-{k}")
    monkeypatch.setattr(social, "_http", fake)
    return fake


async def _connect(c, network):
    url = httpx.URL((await c.post(f"/api/crm/social/{network}/connect")).json()["url"])
    assert url.params["redirect_uri"].endswith(f"/api/crm/social/{network}/callback")
    return await c.get(f"/api/crm/social/{network}/callback", params={"code": "abc", "state": url.params["state"]}, follow_redirects=False)


def _net(d, name):
    return next(n for n in d["networks"] if n["network"] == name)


async def test_instagram(client_factory, database, net):
    c, _, _ = await _staff(client_factory, database)
    other, _, _ = await _staff(client_factory, database)
    state = httpx.URL((await c.post("/api/crm/social/instagram/connect")).json()["url"]).params["state"]
    for who, q in ((other, {"code": "a", "state": state}), (c, {"code": "a", "state": state + "x"})):   # état d'une autre personne, ou modifié
        r = await who.get("/api/crm/social/instagram/callback", params=q, follow_redirects=False)
        assert r.headers["location"].endswith("retour=expire")
    r = await c.get("/api/crm/social/tiktok/callback", params={"code": "a", "state": state}, follow_redirects=False)
    assert r.headers["location"].endswith("retour=expire") and not net.calls
    assert (await _connect(c, "instagram")).headers["location"].endswith("reseau=instagram&retour=ok")
    d = await c.get("/api/crm/social")
    ig = _net(d.json(), "instagram")
    assert ig["connected"] and ig["handle"] == "veanio35" and ig["error"] is None
    assert ig["current"]["followers"] == 210 and ig["current"]["views"] == 28 * 50 and ig["current"]["posts"] == 1
    assert ig["posts"][0]["views"] == 400 and ig["posts"][0]["engagement"] == round(15 / 400, 4)
    # Les jetons sont chiffrés en base et jamais renvoyés.
    row = (await _sql(database, "SELECT access_enc FROM social_account", fetch=True))[0]
    assert "secret-ig" not in row["access_enc"] and "secret-ig" not in d.text and "enc" not in json.dumps(d.json())
    await _sql(database, "UPDATE social_account SET expires_at = now() + interval '10 days', refreshed_at = now() - interval '50 days'")
    assert (await c.post("/api/crm/social/instagram/sync")).status_code == 200 and net.renewed == 1
    net.fail = 400
    assert (await c.post("/api/crm/social/instagram/sync")).status_code == 502
    assert "Reconnectez" in _net((await c.get("/api/crm/social")).json(), "instagram")["error"]
    assert (await c.delete("/api/crm/social/instagram")).status_code == 200
    ig = _net((await c.get("/api/crm/social")).json(), "instagram")
    assert not ig["connected"] and ig["current"]["followers"] == 210   # l'historique reste


async def test_tiktok_counts_only_new_views(client_factory, database, net):
    c, _, _ = await _staff(client_factory, database)
    await _connect(c, "tiktok")
    assert _net((await c.get("/api/crm/social")).json(), "tiktok")["current"]["views"] == 0   # premier relevé : point de départ
    net.views = 160
    await c.post("/api/crm/social/tiktok/sync")
    net.views = 200
    await _sql(database, "UPDATE social_account SET claimed_at = now() - interval '7 hours', expires_at = now() - interval '1 hour'")
    assert await social.run_due() == 1 and await social.run_due() == 0 and net.renewed == 1   # relevé automatique, une fois toutes les 6 heures
    tt = _net((await c.get("/api/crm/social")).json(), "tiktok")
    assert tt["current"]["views"] == 100 and tt["current"]["followers"] == 77 and tt["posts"][0]["views"] == 200


async def test_without_configuration(client_factory, database):
    c, _, _ = await _staff(client_factory, database)
    d = (await c.get("/api/crm/social")).json()
    assert not any(n["configured"] or n["connected"] for n in d["networks"])
    assert (await c.post("/api/crm/social/tiktok/connect")).status_code == 409
    assert (await c.put("/api/crm/social/tiktok/releve", json={"day": (_today() + timedelta(days=1)).isoformat(), "followers": 3})).status_code == 422
    assert (await c.put("/api/crm/social/tiktok/releve", json={"day": _today().isoformat()})).status_code == 422


def test_best_moments_need_enough_posts():
    def post(d, h, v):
        return {"posted_at": datetime(2026, 6, d, h, tzinfo=social.PARIS), "views": v}
    posts = [post(1, 19, 900), post(8, 19, 1000), post(2, 9, 10), post(9, 9, 20), post(3, 12, 30), post(10, 12, 40), post(4, 15, 50), post(11, 15, 9000)]
    assert social.best_moments(posts[:7]) is None
    assert social.best_moments(posts)["day"] == "jeudi"
    assert social.best_moments([post(d, 19, 100) for d in (1, 8, 15, 22)] + [post(d, 9, 5) for d in (2, 9, 16, 23)]) == {"day": "lundi", "slot": "le soir", "posts": 8}


def test_share_out_keeps_the_exact_total():
    assert social.share_out(7100, [0] * 31) and sum(social.share_out(7100, [0] * 31)) == 7100
    assert social.share_out(10, [1, 0, 3]) == [2, 0, 8] and social.share_out(2, [0, 0, 0]) == [0, 1, 1]


async def test_period_totals_are_spread_and_never_counted_twice(client_factory, database):
    """Statistiques données pour 30 jours (capture ou PDF) : réparties, sans double compte quand deux périodes se chevauchent."""
    c, _, _ = await _staff(client_factory, database)
    await _sql(database, "DELETE FROM social_day")
    url, today = "/api/crm/social/instagram/releve", _today()
    ago = lambda n: (today - timedelta(days=n)).isoformat()   # noqa: E731

    async def total(a, b, k="views"):
        rows = await _sql(database, f"SELECT coalesce(sum({k}), 0) AS n FROM social_day WHERE network = 'instagram' AND day BETWEEN $1 AND $2",
                          today - timedelta(days=a), today - timedelta(days=b), fetch=True)
        return int(rows[0]["n"])

    first = {"start": ago(31), "day": ago(1), "followers": 31, "views": 7100, "likes": 156, "comments": 4, "shares": 71}
    assert (await c.put(url, json=first)).status_code == 200
    assert (await total(31, 1), await total(31, 1, "likes"), await total(31, 1, "comments")) == (7100, 156, 4)
    x = next(n for n in (await c.get("/api/crm/social", params={"jours": 7})).json()["networks"] if n["network"] == "instagram")
    assert 1300 < x["current"]["views"] < 1450 and x["current"]["followers"] == 31 and x["previous"]["views"] > 1300
    x = next(n for n in (await c.get("/api/crm/social")).json()["networks"] if n["network"] == "instagram")
    assert x["previous"]["views"] is None                    # quatre jours seulement avant : pas de comparaison trompeuse
    await c.put(url, json=first)                             # le même fichier une seconde fois
    assert await total(31, 1) == 7100
    await c.put(url, json={"start": ago(10), "day": ago(0), "views": 3000})   # chevauchement : seul le jour nouveau reçoit le reste
    assert await total(10, 0) == 3000 and await total(31, 11) == 7100 - await total(10, 1)
    await c.put(url, json={"start": ago(10), "day": ago(0), "views": 1000})   # correction à la baisse
    assert await total(10, 0) == 1000
    await _sql(database, "UPDATE social_day SET source = 'api', views = 50 WHERE day = $1", today)
    await c.put(url, json={"start": ago(1), "day": ago(0), "views": 80})
    assert await total(0, 0) == 50 and await total(1, 1) == 30                # le chiffre venu d'Instagram ne bouge pas
    for bad in ({"start": ago(0), "day": ago(1)}, {"start": ago(120), "day": ago(1)}):
        assert (await c.put(url, json={**bad, "views": 5})).status_code == 422
    await _sql(database, "DELETE FROM social_day")
