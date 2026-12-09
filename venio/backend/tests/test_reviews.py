"""Avis clients : demande par e-mail après le rendez-vous, note publiée, moyenne visible, réponse et signalement."""
from uuid import UUID

from conftest import signup
from test_crm import _staff
from test_deposits import _book


async def _due_review_request(tenant_id: str):
    """Avance la demande d'avis à maintenant et l'envoie (fournisseur « log »), en capturant le lien."""
    from venio.db import fetch_one, tx
    from venio.modules import notifications
    captured = {}
    original = notifications.render

    def spy(key, ctx):
        if key == "client_review_request":
            captured["url"] = ctx.get("review_url")
        return original(key, ctx)

    notifications.render = spy
    try:
        async with tx(tenant_id=UUID(tenant_id)) as conn:
            n = await fetch_one(conn, "UPDATE notification SET scheduled_for = now() WHERE template_key = 'client_review_request'"
                                      " AND status = 'scheduled' RETURNING id")
            assert n, "demande d'avis non programmée"
            await notifications.deliver(conn, n["id"])
    finally:
        notifications.render = original
    return captured.get("url")


async def test_review_flow_from_email_to_public_average(client_factory, database):
    pro = client_factory()
    t = await signup(pro)
    slug = t["slug"]
    visitor, sess, base, contact, view = await _book(client_factory, slug)
    assert view["booking"]["status"] == "confirmed"
    url = await _due_review_request(t["tenant_id"])
    assert url and f"/r/{slug}/avis/" in url
    token = url.rsplit("/", 1)[-1]

    client = client_factory()
    form = (await client.get(f"/api/public/{slug}/reviews/token/{token}")).json()
    assert form["done"] is False and form["author"] == "Léa"
    assert (await client.post(f"/api/public/{slug}/reviews/token/{token}", json={"rating": 6})).status_code == 422
    r = await client.post(f"/api/public/{slug}/reviews/token/{token}", json={"rating": 4, "comment": "Très pro, à l'heure."})
    assert r.status_code == 200, r.text
    assert (await client.post(f"/api/public/{slug}/reviews/token/{token}", json={"rating": 1})).status_code == 409
    assert (await client.get(f"/api/public/{slug}/reviews/token/nope")).status_code == 404

    page = (await client_factory().get(f"/api/public/{slug}")).json()
    assert page["rating"] == {"average": 4.0, "count": 1}
    public = (await client.get(f"/api/public/{slug}/reviews")).json()
    assert public["reviews"][0]["comment"] == "Très pro, à l'heure."

    # Le pro répond publiquement et peut signaler, sans pouvoir supprimer
    mine = (await pro.get("/api/reviews")).json()["reviews"][0]
    assert (await pro.put(f"/api/reviews/{mine['id']}/reply", json={"reply": "Merci Léa !"})).json()["reply"] == "Merci Léa !"
    assert (await pro.post(f"/api/reviews/{mine['id']}/report", json={"reason": "Pas de souci, test"})).json()["reported"] is True

    # L'équipe Veanio modère : avis masqué → moyenne recalculée
    staff, _, _ = await _staff(client_factory, database, "support")
    listing = (await staff.get(f"/api/crm/accounts/{t['tenant_id']}/reviews")).json()["reviews"]
    assert listing[0]["reported_at"]
    assert (await staff.post(f"/api/crm/accounts/{t['tenant_id']}/reviews/{mine['id']}", json={"status": "hidden"})).status_code == 200
    assert (await client_factory().get(f"/api/public/{slug}")).json()["rating"] is None


async def test_no_review_request_for_cancelled_booking(client_factory):
    pro = client_factory()
    t = await signup(pro)
    visitor, sess, base, contact, view = await _book(client_factory, t["slug"], offset=1)
    r = await visitor.post(f"/api/public/{t['slug']}/manage/{view['manage_token']}/cancel")
    assert r.status_code == 200
    from venio.db import fetch_one, tx
    async with tx(tenant_id=UUID(t["tenant_id"])) as conn:
        n = await fetch_one(conn, "SELECT status FROM notification WHERE template_key = 'client_review_request'")
    assert n["status"] == "cancelled"
