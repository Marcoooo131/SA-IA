"""Notifications de l'application native (Firebase Cloud Messaging)."""
from types import SimpleNamespace

from venio.db import fetch_all, tx
from venio.modules import push
from conftest import signup


class FakeResponse:
    def __init__(self, status: int, text: str = ""):
        self.status_code, self.text = status, text


async def test_device_registration_and_send(client_factory, database, monkeypatch):
    c = client_factory()
    await signup(c)
    me = (await c.get("/api/auth/me")).json()
    tenant_id = me["tenant"]["id"]

    r = await c.post("/api/push/device", json={"token": "jeton-telephone-" + "a" * 40})
    assert r.status_code == 200 and r.json()["configured"] is False
    await c.post("/api/push/device", json={"token": "jeton-telephone-" + "a" * 40})  # pas de doublon
    await c.post("/api/push/device", json={"token": "jeton-expire-" + "b" * 40})

    sent: list[dict] = []

    class FakeClient:
        def __init__(self, *a, **k): ...
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def post(self, url, headers=None, json=None, data=None):
            sent.append(json)
            return FakeResponse(404, '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}') \
                if "expire" in json["message"]["token"] else FakeResponse(200)

    async def fake_token(sa): return "jeton-acces"
    monkeypatch.setattr(push, "_fcm_account", lambda: {"project_id": "veanio-test", "client_email": "x@y", "private_key": "k"})
    monkeypatch.setattr(push, "_fcm_access_token", fake_token)
    monkeypatch.setattr(push, "httpx", SimpleNamespace(AsyncClient=FakeClient))

    async with tx(tenant_id=tenant_id) as conn:
        n = await push.send_devices(conn, "Nouveau rendez-vous", "Léa · Coupe · mardi 14:00")
    assert n == 1 and len(sent) == 2
    assert sent[0]["message"]["notification"]["title"] == "Nouveau rendez-vous"
    assert sent[0]["message"]["android"]["notification"]["channel_id"] == "rendez-vous"
    async with tx(tenant_id=tenant_id) as conn:
        left = await fetch_all(conn, "SELECT token FROM device_token")
    assert [x["token"] for x in left] == ["jeton-telephone-" + "a" * 40]   # jeton expiré supprimé

    # Une autre entreprise ne reçoit rien.
    other = client_factory()
    await signup(other)
    tid2 = (await other.get("/api/auth/me")).json()["tenant"]["id"]
    sent.clear()
    async with tx(tenant_id=tid2) as conn:
        assert await push.send_devices(conn, "x", "y") == 0
    assert sent == []

    await c.post("/api/push/device/remove", json={"token": "jeton-telephone-" + "a" * 40})
    async with tx(tenant_id=tenant_id) as conn:
        assert await fetch_all(conn, "SELECT token FROM device_token") == []
