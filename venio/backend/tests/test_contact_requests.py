"""Formulaire SAV / autre demande, boîte Messages, et « Retrouver mon rendez-vous »."""
import pytest
from conftest import next_open_day, qualified_session, signup


@pytest.fixture(autouse=True)
def outbox():
    from venio.modules import account_mail
    account_mail.outbox.clear()
    yield account_mail.outbox


async def test_public_request_reaches_messages(client_factory, outbox):
    owner = client_factory()
    slug = (await signup(owner))["slug"]
    visitor = client_factory()
    base = f"/api/public/{slug}/requests"
    body = {"kind": "sav", "name": "Léa Durand", "email": "lea@venio-tests.fr", "message": "La porte du meuble frotte.",
            "accept_privacy": True}
    assert (await visitor.post(base, json={**body, "accept_privacy": False})).status_code == 422
    assert (await visitor.post(base, json={**body, "email": None})).json()["detail"]["code"] == "contact_required"
    assert (await visitor.post(base, json={**body, "kind": "spam"})).status_code == 422
    assert (await visitor.post(base, json={**body, "phone": "abc"})).status_code == 422
    r = await visitor.post(base, json=body)
    assert r.status_code == 201, r.text
    assert any("SAV" in m["subject"] and "Léa Durand" in m["subject"] for m in outbox)
    assert (await visitor.post("/api/public/inexistant-xyz/requests", json=body)).status_code == 404
    codes = [(await visitor.post(base, json=body)).status_code for _ in range(3)]
    assert codes[-1] == 429  # anti-abus

    inbox = (await owner.get("/api/requests")).json()
    assert inbox["unread"] == 3
    for extra in inbox["items"][:2]:
        assert (await owner.delete(f"/api/requests/{extra['id']}")).status_code == 204
    inbox = (await owner.get("/api/requests")).json()
    assert inbox["unread"] == 1 and inbox["items"][0]["message"] == "La porte du meuble frotte."
    rid = inbox["items"][0]["id"]
    done = await owner.patch(f"/api/requests/{rid}", json={"status": "handled"})
    assert done.status_code == 200 and done.json()["handled_at"]
    assert (await owner.get("/api/requests")).json()["unread"] == 0
    assert (await owner.get("/api/requests?status=new")).json()["items"] == []

    # Isolation : une autre entreprise ne voit ni ne modifie cette demande.
    other = client_factory()
    await signup(other)
    assert (await other.get("/api/requests")).json()["items"] == []
    assert (await other.patch(f"/api/requests/{rid}", json={"status": "new"})).status_code == 404
    assert (await other.delete(f"/api/requests/{rid}")).status_code == 404

    assert (await owner.delete(f"/api/requests/{rid}")).status_code == 204
    assert (await owner.get("/api/requests")).json()["items"] == []
    assert (await client_factory().get("/api/requests")).status_code == 401


async def test_manage_lookup_emails_links(client_factory, outbox):
    owner = client_factory()
    slug = (await signup(owner))["slug"]
    visitor = client_factory()
    sess = await qualified_session(visitor, slug)
    base = f"/api/public/{slug}/sessions/{sess['id']}"
    day = next_open_day()
    slots = (await visitor.get(f"/api/public/{slug}/sessions/{sess['id']}/slots", params={"from": day.isoformat(), "days": 1},
                               headers=sess["headers"])).json()
    start = slots["days"][0]["slots"][0]["start"]
    assert (await visitor.post(f"{base}/hold", json={"start": start}, headers=sess["headers"])).status_code == 200
    done = await visitor.post(f"{base}/confirm", headers=sess["headers"], json={
        "first_name": "Léa", "email": "lea@venio-tests.fr", "accept_privacy": True})
    assert done.status_code == 200, done.text
    outbox.clear()

    unknown = await visitor.post(f"/api/public/{slug}/manage/lookup", json={"email": "personne@venio-tests.fr"})
    assert unknown.status_code == 200 and unknown.json() == {"ok": True}
    assert len(outbox) == 0
    found = await visitor.post(f"/api/public/{slug}/manage/lookup", json={"email": "LEA@venio-tests.fr"})
    assert found.json() == {"ok": True}
    mail = [m for m in outbox if m["to"].lower() == "lea@venio-tests.fr"]
    assert len(mail) == 1 and f"/r/{slug}/rdv/" in mail[0]["body"]
    token = mail[0]["body"].split("/rdv/")[1].split()[0]
    view = await visitor.get(f"/api/public/{slug}/manage/{token}")
    assert view.status_code == 200 and view.json()["can_modify"]
    # Le client peut annuler grâce au lien reçu.
    assert (await visitor.post(f"/api/public/{slug}/manage/{token}/cancel")).json()["booking"]["status"] == "cancelled"
    outbox.clear()
    await visitor.post(f"/api/public/{slug}/manage/lookup", json={"email": "lea@venio-tests.fr"})
    assert len(outbox) == 0  # plus de rendez-vous à venir
