"""Contacts du site : seuls ceux qui laissent leurs coordonnées apparaissent, et seule l'équipe Veanio les voit."""
import secrets

import asyncpg
import pytest

from conftest import signup
from test_crm import _sql, _staff


@pytest.fixture(autouse=True)
def outbox():
    from venio.modules import account_mail
    account_mail.outbox.clear()
    yield account_mail.outbox


def _phone() -> str:
    return "06" + "".join(secrets.choice("0123456789") for _ in range(8))


async def _list(staff) -> list[dict]:
    r = await staff.get("/api/crm/contacts")
    assert r.status_code == 200 and r.json()["ready"] is True, r.text
    return r.json()["contacts"]


async def _find(staff, **k) -> dict:
    return next(c for c in await _list(staff) if all(c[f] == v for f, v in k.items()))


async def test_demo_visitor_leaves_a_phone_number(client_factory, database, outbox):
    boss, _, _ = await _staff(client_factory, database)
    c, phone = client_factory(), _phone()
    demo = {"name": "Nadia Benali", "reach": phone, "trade": "Prothésiste ongulaire", "ref": "l.instagram.com", "accept_privacy": True}
    before = len(await _list(boss))
    r = await c.post("/api/leads/demo", json={**demo, "accept_privacy": False})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "privacy_required"
    assert (await c.post("/api/leads/demo", json={**demo, "reach": "12 34 56"})).json()["detail"]["code"] == "invalid_phone"
    assert (await c.post("/api/leads/demo", json={**demo, "reach": "nadia@rien"})).json()["detail"]["code"] == "invalid_email"
    assert (await c.post("/api/leads/demo", json={**demo, "website": "http://spam"})).json() == {"ok": True, "token": None}
    assert len(await _list(boss)) == before and not outbox          # rien sans accord, rien pour un robot

    r = await c.post("/api/leads/demo", json=demo)
    assert r.status_code == 201, r.text
    row = await _find(boss, phone=phone)
    assert (row["name"], row["trade"], row["source"], row["origins"], row["status"], row["demo_done"], row["email"]) == (
        "Nadia Benali", "Prothésiste ongulaire", "instagram", ["demo"], "nouveau", False, None)
    assert outbox[-1]["subject"] == "[Veanio] Démonstration : Nadia Benali" and phone in outbox[-1]["body"]
    # Elle va au bout de la démonstration : un jeton signé, inutilisable pour une autre fiche.
    assert (await c.post("/api/leads/demo/done", json={"token": f"{row['id']}.faux"})).status_code == 404
    assert (await c.post("/api/leads/demo/done", json={"token": r.json()["token"]})).status_code == 204
    assert (await _find(boss, phone=phone))["demo_done"] is True


async def test_one_card_per_person(client_factory, database):
    """Démonstration, puis rendez-vous, puis inscription : une seule fiche, complétée sans rien écraser."""
    boss, _, _ = await _staff(client_factory, database)
    c, phone, mail = client_factory(), _phone(), f"{secrets.token_hex(5)}@venio-tests.fr"
    assert (await c.post("/api/leads/demo", json={"name": "Paul", "reach": mail.upper(), "accept_privacy": True})).status_code == 201
    r = await c.post("/api/leads/meeting", json={"mode": "telephone", "name": "Paul Martin", "email": mail, "phone": phone, "company": "Martin Rénovation",
                                                 "trade": "Plombier", "availability": "mardi matin", "ref": "google.com", "accept_privacy": True})
    assert r.status_code == 201, r.text
    row = await _find(boss, email=mail)
    assert (row["name"], row["phone"], row["company"], row["origins"], row["source"]) == ("Paul", phone, "Martin Rénovation", ["demo", "rendez_vous"], "direct")
    assert "mardi matin" in row["message"]
    await boss.patch(f"/api/crm/contacts/{row['id']}", json={"status": "sans_suite"})
    r = await c.post("/api/auth/signup", json={"email": mail, "password": "motdepasse-solide", "full_name": "Paul Martin", "company_name": "Martin Rénovation",
                                               "vertical": "generique", "accept_terms": True, "phone": "+33 " + phone[1:]})
    assert r.status_code == 201, r.text
    after = await _find(boss, email=mail)
    assert after["id"] == row["id"] and after["origins"] == ["demo", "rendez_vous", "inscription"]
    assert after["tenant_id"] == r.json()["tenant_id"] and after["phone"] == phone and after["status"] == "nouveau"   # revenu de lui-même
    # Le compte supprimé emporte ses coordonnées.
    await _sql(database, "DELETE FROM tenant WHERE id = $1", r.json()["tenant_id"])
    assert not [x for x in await _list(boss) if x["email"] == mail]


async def test_signup_phone_is_optional_and_checked(client_factory, database, outbox):
    boss, _, _ = await _staff(client_factory, database)
    c, phone = client_factory(), _phone()
    body = {"email": f"{secrets.token_hex(5)}@venio-tests.fr", "password": "motdepasse-solide", "full_name": "Inès", "company_name": "Ongles d'Inès",
            "vertical": "generique", "accept_terms": True}
    assert (await c.post("/api/auth/signup", json={**body, "phone": "abc"})).json()["detail"]["code"] == "invalid_phone"
    assert (await c.post("/api/auth/signup", json={**body, "phone": phone})).status_code == 201
    assert (await _find(boss, email=body["email"]))["phone"] == phone
    assert any(phone in m["body"] and "Ongles d'Inès" in m["subject"] for m in outbox)
    other = await signup(client_factory())
    assert (await _find(boss, tenant_id=other["tenant_id"]))["phone"] is None


async def test_team_follow_up_and_erasure(client_factory, database):
    boss, _, _ = await _staff(client_factory, database, "support")
    reader, _, _ = await _staff(client_factory, database, "viewer")
    pro, c, phone = client_factory(), client_factory(), _phone()
    await signup(pro)
    await c.post("/api/leads/demo", json={"name": "Léa", "reach": phone, "accept_privacy": True, "done": True})
    row = await _find(boss, phone=phone)
    assert row["demo_done"] is True
    path, waiting = f"/api/crm/contacts/{row['id']}", (await boss.get("/api/crm/contacts/new")).json()["count"]
    assert waiting >= 1
    assert (await pro.get("/api/crm/contacts")).status_code == 403 and (await reader.patch(path, json={"status": "contacte"})).status_code == 403
    r = await boss.patch(path, json={"status": "contacte", "note": "  Rappeler après les fêtes ", "callback_on": "2030-01-05"})
    assert r.status_code == 200 and (r.json()["note"], r.json()["callback_on"]) == ("Rappeler après les fêtes", "2030-01-05")
    assert (await boss.get("/api/crm/contacts/new")).json()["count"] == waiting - 1
    await boss.patch(path, json={"callback_on": "2020-01-05"})           # rappel dépassé : la pastille revient
    assert (await boss.get("/api/crm/contacts/new")).json()["count"] == waiting
    r = await boss.patch(path, json={"callback_on": None})
    assert r.json()["callback_on"] is None and r.json()["note"] == "Rappeler après les fêtes"
    assert (await boss.patch(path, json={})).status_code == 422 and (await boss.patch(path, json={"status": "gagné"})).status_code == 422
    # Trois ans sans échange : effacé.
    old = _phone()
    await c.post("/api/leads/demo", json={"name": "Ancien", "reach": old, "accept_privacy": True})
    await _sql(database, "UPDATE site_contact SET updated_at = now() - interval '37 months' WHERE phone = $1", old)
    assert not [x for x in await _list(boss) if x["phone"] == old]
    assert (await boss.delete(path)).status_code == 200 and (await boss.delete(path)).status_code == 404


async def test_contacts_are_closed_in_sql(client_factory, database):
    """Le site peut ajouter une fiche, jamais en lire une."""
    await client_factory().post("/api/leads/demo", json={"name": "Léa", "reach": _phone(), "accept_privacy": True})
    conn = await asyncpg.connect(database["app_url"].replace("postgresql+asyncpg://", "postgresql://"))
    try:
        assert await conn.fetchval("SELECT count(*) FROM site_contact") == 0
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await conn.fetch("SELECT * FROM crm_internal_accounts()")
    finally:
        await conn.close()


async def test_works_before_the_migration(client_factory, database, outbox, monkeypatch):
    from venio.modules import lots
    boss, _, _ = await _staff(client_factory, database)

    async def absent(conn):
        return False
    monkeypatch.setattr(lots, "ready45", absent)
    c = client_factory()
    r = await c.post("/api/leads/demo", json={"name": "Léa", "reach": "lea@venio-tests.fr", "accept_privacy": True})
    assert r.status_code == 201 and r.json()["token"] is None and outbox[-1]["reply_to"] == "lea@venio-tests.fr"   # l'e-mail part quand même
    await signup(c)
    assert (await boss.get("/api/crm/contacts")).json() == {"ready": False, "contacts": []}
    assert (await boss.get("/api/crm/contacts/new")).json() == {"count": 0}
    assert (await boss.delete(f"/api/crm/contacts/{'0' * 8}-0000-0000-0000-{'0' * 12}")).status_code == 503
    assert all(a["internal"] is False for a in (await boss.get("/api/crm/accounts")).json()["accounts"])


async def test_team_accounts_are_not_customers(client_factory, database):
    boss, uid, _ = await _staff(client_factory, database, with_workspace=True)
    pro = await signup(client_factory())
    rows = {a["id"]: a["internal"] for a in (await boss.get("/api/crm/accounts")).json()["accounts"]}
    mine = str((await _sql(database, "SELECT tenant_id FROM membership WHERE user_id = $1", uid, fetch=True))[0]["tenant_id"])
    assert rows[mine] is True and rows[pro["tenant_id"]] is False
    assert (await boss.get("/api/crm/overview")).json()["kpis"]["accounts"] == list(rows.values()).count(False)   # ni dans les indicateurs


async def test_team_visits_are_not_counted(client_factory, database):
    boss, _, _ = await _staff(client_factory, database)
    pro, anyone = client_factory(), client_factory()
    await signup(pro)

    async def seen() -> dict:
        d = (await boss.get("/api/crm/audience?jours=7")).json()
        return {x["key"]: x["count"] for x in d["demo"]}
    before = await seen()
    for c in (boss, pro, anyone):
        for event in ("page", "jeu", "contact"):
            assert (await c.post("/api/public/passage", json={"event": event, "page": "/demo"})).status_code == 204
    robot = {"User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"}
    assert (await anyone.post("/api/public/passage", json={"event": "jeu", "page": "/demo"}, headers=robot)).status_code == 204
    after = await seen()
    await _sql(database, "DELETE FROM site_stat")
    assert {k: after[k] - before[k] for k in after} == {"page": 2, "jeu": 2, "jeu_fin": 0, "demo": 0, "demo_fin": 0, "contact": 2}
