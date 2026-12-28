"""Liaison avec Muse : une clé par entreprise, seulement ce qui est validé, jamais deux fois."""
import json

import pytest
from conftest import signup
from test_crm import _sql
from test_instagram import API, _at, _draft, _due, _get

from venio.config import get_settings
from venio.modules import account_mail, instagram
from venio.security import signed_token

MUSE, MCP = "/api/instagram/muse", "/api/mcp"


@pytest.fixture(autouse=True)
async def clean(database):
    await _sql(database, "TRUNCATE insta_account, insta_publication, insta_file, insta_day, insta_post")
    account_mail.outbox.clear()


async def _key(c):
    r = await c.post(MUSE)
    assert r.status_code == 201 and r.json()["url"].endswith("/api/mcp"), r.text
    return r.json()["key"]


async def _rpc(c, key, method, params=None, **headers):
    return await c.post(MCP, json={"jsonrpc": "2.0", "id": 7, "method": method, "params": params or {}}, headers={"Authorization": f"Bearer {key}", **headers})


async def _tool(c, key, name, **args):
    r = await _rpc(c, key, "tools/call", {"name": name, "arguments": args})
    assert r.status_code == 200, r.text
    out = r.json()["result"]
    if out["isError"]:
        return out["content"][0]["text"]
    assert json.loads(out["content"][0]["text"]) == out["structuredContent"]
    return out["structuredContent"]


async def test_protocol(client_factory, database):
    c, muse = client_factory(), client_factory()
    await signup(c, "coiffure")
    assert (await c.get(MUSE)).json() == {"linked": False, "created_at": None, "last_at": None, "url": f"{get_settings().public_base_url}/api/mcp"}
    key = await _key(c)
    r = await _rpc(muse, key, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "muse", "version": "1"}})
    assert r.headers["content-type"].startswith("application/json") and r.json()["id"] == 7
    assert r.json()["result"]["protocolVersion"] == "2025-06-18" and r.json()["result"]["capabilities"] == {"tools": {}}
    assert (await _rpc(muse, key, "initialize", {"protocolVersion": "1999-01-01"})).json()["result"]["protocolVersion"] == "2025-11-25"
    r = await muse.post(MCP, json={"jsonrpc": "2.0", "method": "notifications/initialized"}, headers={"Authorization": f"Bearer {key}"})
    assert r.status_code == 202 and r.content == b""
    tools = {t["name"]: t for t in (await _rpc(muse, key, "tools/list")).json()["result"]["tools"]}
    assert set(tools) == {"publications_a_publier", "commencer_publication", "marquer_publiee", "signaler_echec"} and tools["publications_a_publier"]["annotations"]["readOnlyHint"]
    assert (await _rpc(muse, key, "ping")).json()["result"] == {}
    assert (await _rpc(muse, key, "resources/list")).json()["error"]["code"] == -32601
    assert (await _rpc(muse, key, "tools/call", {"name": "effacer"})).json()["error"]["code"] == -32602
    # Version suivante du protocole : 400 sans corps, le client revient à « initialize ». Aucun flux : 405.
    r = await _rpc(muse, key, "tools/list", **{"MCP-Protocol-Version": "2026-07-28"})
    assert r.status_code == 400 and r.content == b""
    assert (await muse.get(MCP, headers={"Authorization": f"Bearer {key}"})).status_code == 405
    for body in ("{", "[]", '{"jsonrpc": "2.0", "id": 1}'):
        assert (await muse.post(MCP, content=body, headers={"Authorization": f"Bearer {key}"})).status_code == 400
    assert (await muse.post(MCP, content="x" * 20_001, headers={"Authorization": f"Bearer {key}"})).status_code == 413
    # Une origine étrangère ne gêne pas : seule la clé compte, et la session du navigateur n'ouvre rien.
    assert (await _rpc(muse, key, "ping", Origin="https://muse.ai")).status_code == 200
    r = await c.post(MCP, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r.status_code == 401 and r.headers["www-authenticate"] == "Bearer"
    assert (await c.get(MUSE)).json()["last_at"]


async def test_key_is_personal_and_can_be_removed(client_factory, database):
    a, b, muse = client_factory(), client_factory(), client_factory()
    await signup(a, "coiffure"), await signup(b, "ongles")
    i = await _draft(a)
    await a.post(f"{API}/{i}/valider", json={"now": True})
    ka, kb = await _key(a), await _key(b)
    assert [p["id"] for p in (await _tool(muse, ka, "publications_a_publier"))["a_publier"]] == [i]
    assert await _tool(muse, kb, "publications_a_publier") == {"a_publier": [], "a_venir": []}
    for name, args in [("commencer_publication", {}), ("marquer_publiee", {}), ("signaler_echec", {"raison": "x"})]:
        assert "introuvable" in await _tool(muse, kb, name, id=i, **args)
        assert "introuvable" in await _tool(muse, kb, name, id="n'importe quoi", **args)
    assert (await _get(a, i))["state"] == "a_faire"
    # Clé modifiée, d'un autre usage, remplacée, puis retirée.
    tenant = (await a.get("/api/auth/me")).json()["tenant"]["id"].replace("-", "")
    for bad in ("", "vmuse_", ka[:-1] + ("a" if ka[-1] != "a" else "b"), "vmuse_" + signed_token(get_settings().secret_key, "muse", tenant + "0" * 24), "vmuse_" + signed_token(get_settings().secret_key, "autre", tenant + "0" * 24)):
        assert (await _rpc(muse, bad, "ping")).status_code == 401, bad
    assert (await muse.post(MCP, headers=[(b"authorization", "Bearer vmuse_é.é".encode("latin-1"))], json={})).status_code == 401
    new = await _key(a)
    assert (await _rpc(muse, ka, "ping")).status_code == 401 and (await _rpc(muse, new, "ping")).status_code == 200
    assert (await a.delete(MUSE)).status_code == 200 and (await a.get(MUSE)).json()["linked"] is False
    assert (await _rpc(muse, new, "ping")).status_code == 401 and (await _rpc(muse, kb, "ping")).status_code == 200


async def test_only_what_is_validated_and_due(client_factory, database):
    c, muse = client_factory(), client_factory()
    await signup(c, "coiffure")
    draft, later, ready = await _draft(c, "Brouillon secret"), await _draft(c, "Pour demain", scheduled_at=_at(days=1)), await _draft(c, "Avant, après\n#coiffeur")
    await c.post(f"{API}/{later}/valider", json={})
    await c.post(f"{API}/{ready}/valider", json={"now": True})
    key = await _key(c)
    d = await _tool(muse, key, "publications_a_publier")
    assert [p["id"] for p in d["a_publier"]] == [ready] and d["a_publier"][0]["texte"] == "Avant, après\n#coiffeur" and d["a_publier"][0]["type"] == "reel"
    assert [p["id"] for p in d["a_venir"]] == [later] and "Brouillon secret" not in json.dumps(d)
    assert "validée" in await _tool(muse, key, "commencer_publication", id=draft)
    assert "prévue le" in await _tool(muse, key, "commencer_publication", id=later) and "prévue le" in await _tool(muse, key, "marquer_publiee", id=later)
    assert (await _get(c, draft))["state"] == "brouillon" and (await _get(c, later))["state"] == "programme"
    # L'heure venue, sans attendre le rappel.
    await _due(database, later, scheduled_at="now() - interval '1 minute'")
    assert {p["id"] for p in (await _tool(muse, key, "publications_a_publier"))["a_publier"]} == {ready, later}
    # Ce que Veanio envoie déjà tout seul n'est jamais confié à Muse.
    await _due(database, later, mode="'auto'")
    assert [p["id"] for p in (await _tool(muse, key, "publications_a_publier"))["a_publier"]] == [ready]
    assert "tout seul" in await _tool(muse, key, "commencer_publication", id=later)


async def test_never_twice(client_factory, database, monkeypatch):
    c, muse = client_factory(), client_factory()
    await signup(c, "coiffure")
    i = await _draft(c)
    await c.post(f"{API}/{i}/valider", json={"now": True})
    key = await _key(c)

    async def broken(*_):
        raise OSError("stockage")
    with monkeypatch.context() as m:   # stockage en panne : la publication reste disponible
        m.setattr("venio.modules.muse._urls", broken)
        assert "stockage" in await _tool(muse, key, "commencer_publication", id=i)
    assert (await _get(c, i))["muse_at"] is None
    d = await _tool(muse, key, "commencer_publication", id=i)
    assert d["texte"].startswith("Avant") and d["fichiers"][0]["format"] == "video/mp4" and d["fichiers"][0]["adresse"].startswith("http")
    assert (await _get(c, i))["muse_at"]
    # Sans nouvelle de Muse, un second passage demande d'abord à la personne.
    assert "deja_commencee" in (await _tool(muse, key, "publications_a_publier"))["a_publier"][0]
    assert "déjà été confiée" in await _tool(muse, key, "commencer_publication", id=i)
    assert (await _tool(muse, key, "commencer_publication", id=i, deja_verifie=True))["id"] == i
    # Lien étranger ignoré, puis complété ; la marquer deux fois ne change rien.
    assert (await _tool(muse, key, "marquer_publiee", id=i, lien="https://instagram.com.exemple.fr/p/1"))["ok"]
    p = await _get(c, i)
    assert p["state"] == "publie" and p["targets"][0]["url"] is None and p["muse_at"] is None
    assert (await _tool(muse, key, "marquer_publiee", id=i, lien="https://www.instagram.com/p/abc/"))["ok"]
    assert (await _get(c, i))["targets"][0]["url"] == "https://www.instagram.com/p/abc/"
    assert "déjà en ligne" in await _tool(muse, key, "commencer_publication", id=i) and "déjà en ligne" in await _tool(muse, key, "signaler_echec", id=i, raison="x")
    assert (await _tool(muse, key, "publications_a_publier"))["a_publier"] == []


async def test_failure_comes_back_to_the_owner(client_factory, database):
    c, muse = client_factory(), client_factory()
    await signup(c, "coiffure")
    i = await _draft(c)
    await c.post(f"{API}/{i}/valider", json={"now": True})
    key = await _key(c)
    await _tool(muse, key, "commencer_publication", id=i)
    assert (await _tool(muse, key, "signaler_echec", id=i, raison="Vidéo\nrefusée " + "x" * 900))["ok"]
    p = await _get(c, i)
    assert p["state"] == "echec" and p["targets"][0]["error"].startswith("Muse n'a pas pu la publier : Vidéo refusée") and len(p["targets"][0]["error"]) < 300
    assert "Réessayer" in await _tool(muse, key, "commencer_publication", id=i)
    assert (await c.post(f"{API}/{i}/instagram/reessayer")).json()["state"] == "a_faire"
    assert (await _tool(muse, key, "commencer_publication", id=i))["id"] == i   # nouvel essai voulu : plus de question


async def test_reminder_names_muse_and_unpaid_or_suspended_stops(client_factory, database):
    c, muse = client_factory(), client_factory()
    await signup(c, "coiffure")
    key = await _key(c)
    i = await _draft(c, scheduled_at=_at(days=1))
    await c.post(f"{API}/{i}/valider", json={})
    await _due(database, i, scheduled_at="now() - interval '1 minute'")
    account_mail.outbox.clear()
    await instagram.run_due()
    assert "Publie mes publications Veanio" in account_mail.outbox[-1]["body"] and "Pour la partager vous-même, ouvrez cette page" in account_mail.outbox[-1]["body"]
    tenant = (await _sql(database, "SELECT tenant_id FROM insta_publication", fetch=True))[0]["tenant_id"]
    await _sql(database, "UPDATE subscription SET status = 'canceled', trial_ends_at = now() - interval '40 days' WHERE tenant_id = $1", tenant)
    assert "abonnement" in await _tool(muse, key, "publications_a_publier") and "abonnement" in await _tool(muse, key, "commencer_publication", id=i)
    await _sql(database, "UPDATE tenant SET status = 'suspended' WHERE id = $1", tenant)
    assert (await _rpc(muse, key, "ping")).status_code == 401
