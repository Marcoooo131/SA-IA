"""Corrections issues du test d'intrusion : adresse client falsifiée, CSRF, jokers SQL, brute force par compte."""
from conftest import signup

from venio import config, ratelimit


async def test_cross_site_writes_are_refused(client_factory):
    c = client_factory()
    await signup(c)
    evil = {"origin": "https://site-malveillant.example"}
    assert (await c.post("/api/auth/logout", headers=evil)).status_code == 403
    assert (await c.post("/api/auth/logout", headers={"sec-fetch-site": "cross-site"})).status_code == 403
    assert (await c.post("/api/auth/logout", headers={"origin": "null"})).status_code == 403
    assert (await c.get("/api/auth/me", headers=evil)).status_code == 200      # lecture : non concernée
    assert (await c.post("/api/auth/logout", headers={"origin": "http://test"})).status_code == 200
    assert (await c.post("/api/auth/logout")).status_code == 200                # sans Origin (webhooks, outils)


async def test_forged_client_ip_does_not_bypass_limits(client_factory, monkeypatch):
    c = client_factory()
    body = {"email": "personne@venio-tests.fr", "password": "mauvais-mot-de-passe"}
    codes = [(await c.post("/api/auth/login", json=body, headers={"x-forwarded-for": f"10.0.0.{i}",
                                                                   "x-venio-client-ip": f"10.1.0.{i}"})).status_code
             for i in range(12)]
    assert codes[-1] == 429  # adresse inventée ignorée : même compteur

    ratelimit.reset()
    monkeypatch.setattr(config.get_settings(), "proxy_key", "cle-partagee-de-test")
    good = {"x-venio-proxy-key": "cle-partagee-de-test"}
    codes = [(await c.post("/api/auth/login", json={**body, "email": f"p{i}@venio-tests.fr"},
                           headers={**good, "x-venio-client-ip": f"10.2.0.{i}"})).status_code for i in range(12)]
    assert 429 not in codes  # le site transmet l'adresse réelle de chaque visiteur
    codes = [(await c.post("/api/auth/login", json={**body, "email": f"q{i}@venio-tests.fr"},
                           headers={"x-venio-proxy-key": "mauvaise", "x-venio-client-ip": f"10.3.0.{i}"})).status_code
             for i in range(12)]
    assert codes[-1] == 429


async def test_login_is_limited_per_account_across_addresses(client_factory, monkeypatch):
    monkeypatch.setattr(config.get_settings(), "proxy_key", "k")
    c = client_factory()
    body = {"email": "cible@venio-tests.fr", "password": "mauvais-mot-de-passe"}
    codes = [(await c.post("/api/auth/login", json=body, headers={"x-venio-proxy-key": "k", "x-venio-client-ip": f"10.9.{i}.1"})).status_code
             for i in range(22)]
    assert codes[:20] == [401] * 20 and codes[-1] == 429


async def test_directory_ignores_sql_wildcards(client_factory):
    c = client_factory()
    for q in ("%", "_", "\\", "%%_"):
        r = await c.get("/api/directory/search", params={"nom": q})
        assert r.status_code == 200
        r2 = await c.get("/api/directory/search")
        assert r.json()["items"] == r2.json()["items"]  # aucun filtre appliqué, pas d'injection de motif
