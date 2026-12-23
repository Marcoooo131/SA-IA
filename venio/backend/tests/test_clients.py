"""Fiche client unique : rapprochement prudent, correction, fusion annulable, historique, effacement (migration 0038)."""
import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path

import asyncpg

from conftest import next_open_day, signup

MIGRATION = Path(__file__).parent.parent / "venio" / "migrations" / "0038_socle_fiche_client.sql"


async def _pro(client_factory):
    pro = client_factory()
    me = await signup(pro)
    return pro, me


async def _db(database):
    return await asyncpg.connect(database["admin_url"])


async def _tenant(db, pro):
    slug = (await pro.get("/api/settings/profile")).json()["slug"]
    return await db.fetchval("SELECT id FROM tenant WHERE slug = $1", slug)


async def _contact(db, t, first, last=None, email=None, phone=None):
    return await db.fetchval("INSERT INTO contact (tenant_id, first_name, last_name, email, phone) VALUES ($1, $2, $3, $4, $5) RETURNING client_id", t, first, last, email, phone)


async def _list(pro, **params):
    params = {"totaux": "1", **params}
    r = await pro.get("/api/clients", params=params)
    assert r.status_code == 200, r.text
    return r.json()


async def test_certain_matches_share_one_card(client_factory, database):
    pro, _ = await _pro(client_factory)
    db = await _db(database)
    try:
        t = await _tenant(db, pro)
        a = await _contact(db, t, "Léa", "Durand", "lea@exemple.fr", "06 12 34 56 78")
        assert await _contact(db, t, "lea", None, None, "+33612345678") == a            # sans accent, sans e-mail, autre écriture du numéro
        assert await _contact(db, t, "Léa", "Durand", None, "0033 6 12 34 56 78") == a
        assert await _contact(db, t, "Léa", "Martin", "LEA@exemple.fr", None) == a       # même e-mail : nom d'usage changé
        # Un seul point commun ne suffit pas.
        assert await _contact(db, t, "Paul", "Durand", None, "0612345678") != a          # téléphone partagé
        assert await _contact(db, t, "Léa", "Petit", None, "0612345678") != a            # même prénom et numéro, autre nom
        assert await _contact(db, t, "Léa", "Durand") != a                               # homonyme sans coordonnée
    finally:
        await db.close()
    data = await _list(pro)
    assert data["total"] == 4 and data["counts"]["tous"] == 4
    assert {p["reason"] for p in (await pro.get("/api/clients/duplicates")).json()["pairs"]} == {"Même téléphone", "Même nom et prénom"}


async def test_other_companies_never_match(client_factory, database):
    one, _ = await _pro(client_factory)
    two, _ = await _pro(client_factory)
    db = await _db(database)
    try:
        a = await _contact(db, await _tenant(db, one), "Nora", "Blin", "nora@exemple.fr", "0611111111")
        b = await _contact(db, await _tenant(db, two), "Nora", "Blin", "nora@exemple.fr", "0611111111")
        assert a != b
    finally:
        await db.close()
    assert (await two.get("/api/clients/detail", params={"key": str(a)})).status_code == 404
    assert (await two.patch(f"/api/clients/{a}", json={"first_name": "Pirate"})).status_code == 404
    assert (await two.post("/api/clients/merge", json={"keep": str(b), "drop": str(a)})).status_code == 404
    assert (await two.post("/api/clients/distinct", json={"keep": str(b), "drop": str(a)})).status_code == 404
    assert (await two.post(f"/api/clients/{a}/split", json={"contact_ids": [str(a)]})).status_code == 404
    assert (await two.delete(f"/api/clients/{a}")).status_code == 404
    assert (await one.get("/api/clients/detail", params={"key": str(a)})).json()["first_name"] == "Nora"


async def test_merge_then_undo_gives_back_both_cards(client_factory, database):
    pro, _ = await _pro(client_factory)
    db = await _db(database)
    try:
        t = await _tenant(db, pro)
        a = str(await _contact(db, t, "Marie", "Leroy", "marie@exemple.fr", None))
        b = str(await _contact(db, t, "Mme", "Leroy", None, "0622222222"))
        c = str(await _contact(db, t, "M.", "Leroy", None, "0633333333"))
    finally:
        await db.close()
    await pro.patch(f"/api/clients/{a}", json={"note": "Allée des Lilas", "tags": ["VIP", "vip", " Couleur "]})
    await pro.patch(f"/api/clients/{b}", json={"note": "Sonner deux fois", "favorite": True})
    m1 = (await pro.post("/api/clients/merge", json={"keep": a, "drop": b})).json()["merge_id"]
    d = (await pro.get("/api/clients/detail", params={"key": a})).json()
    assert (d["email"], d["phone"], d["favorite"], d["tags"]) == ("marie@exemple.fr", "0622222222", True, ["VIP", "Couleur"])
    assert d["note"] == "Allée des Lilas\nSonner deux fois" and len(d["identities"]) == 2 and len(d["merges"]) == 1
    assert (await pro.get("/api/clients/detail", params={"key": b})).status_code == 404
    # Fusion en chaîne, puis retour en arrière dans l'ordre inverse.
    m2 = (await pro.post("/api/clients/merge", json={"keep": c, "drop": a})).json()["merge_id"]
    assert (await _list(pro))["total"] == 1
    assert (await pro.post(f"/api/clients/merges/{m2}/undo")).json()["key"] == a
    await pro.patch(f"/api/clients/{a}", json={"last_name": "Leroy-Petit"})   # modifié depuis la fusion : conservé
    assert (await pro.post(f"/api/clients/merges/{m1}/undo")).json()["key"] == b
    a2, b2, c2 = [(await pro.get("/api/clients/detail", params={"key": k})).json() for k in (a, b, c)]
    assert (a2["phone"], a2["favorite"], a2["note"], a2["last_name"]) == (None, False, "Allée des Lilas", "Leroy-Petit")
    assert (b2["phone"], b2["favorite"], b2["note"]) == ("0622222222", True, "Sonner deux fois")
    assert (c2["phone"], c2["email"], c2["note"]) == ("0633333333", None, "")
    assert (await pro.post(f"/api/clients/merges/{m1}/undo")).status_code == 404


async def test_distinct_pairs_are_not_proposed_again(client_factory, database):
    pro, _ = await _pro(client_factory)
    db = await _db(database)
    try:
        t = await _tenant(db, pro)
        a, b = str(await _contact(db, t, "Jean", "Roy", None, "0644444444")), str(await _contact(db, t, "Anne", "Roy", None, "0644444444"))
    finally:
        await db.close()
    assert len((await pro.get("/api/clients/duplicates")).json()["pairs"]) == 1
    assert (await pro.post("/api/clients/distinct", json={"keep": b, "drop": a})).status_code == 200
    assert (await pro.get("/api/clients/duplicates")).json()["pairs"] == []


async def test_corrected_phone_is_used_by_the_next_reminder(client_factory, database):
    pro, _ = await _pro(client_factory)
    p = (await pro.get("/api/settings/profile")).json()
    keys = ("name", "notification_email", "timezone", "holidays_country", "branding", "public_profile", "settings")
    body = {k: p[k] for k in keys}
    body["settings"] = {**p["settings"], "sms_reminders": True}
    assert (await pro.put("/api/settings/profile", json=body)).status_code == 200
    svc = (await pro.get("/api/settings/services")).json()[0]["id"]
    res = (await pro.get("/api/settings/resources")).json()[0]["id"]
    day = next_open_day(5)
    slots = (await pro.get("/api/agenda/slots", params={"service_id": svc, "from": str(day), "days": 7})).json()["days"]
    start = next(iter(slots.values()))[0]["start"] if isinstance(slots, dict) else slots[0]["slots"][0]["start"]
    r = await pro.post("/api/agenda/bookings", json={"service_id": svc, "resource_id": res, "start": start, "first_name": "Iris", "last_name": "Noël",
                                                     "email": "iris@exemple.fr", "phone": "06 55 55 55 55"})
    assert r.status_code == 201, r.text
    key = (await _list(pro))["clients"][0]["key"]
    db = await _db(database)
    try:
        t = await _tenant(db, pro)
        sql = "SELECT channel, to_address, status FROM notification WHERE tenant_id = $1 AND template_key IN ('client_reminder', 'client_reminder_sms') ORDER BY channel, created_at"
        assert [tuple(x) for x in await db.fetch(sql, t)] == [("email", "iris@exemple.fr", "scheduled"), ("sms", "+33655555555", "scheduled")]
        assert (await pro.patch(f"/api/clients/{key}", json={"phone": "06 66 66 66 66", "email": "iris.noel@exemple.fr"})).status_code == 200
        assert [tuple(x) for x in await db.fetch(sql, t)] == [("email", "iris.noel@exemple.fr", "scheduled"), ("sms", "+33666666666", "scheduled")]
        # Le client ne veut plus de SMS : le rappel prévu est annulé, l'e-mail reste.
        assert (await pro.patch(f"/api/clients/{key}", json={"sms_stop": True})).status_code == 200
        assert [x["status"] for x in await db.fetch(sql, t)] == ["scheduled", "cancelled"]
    finally:
        await db.close()
    d = (await pro.get("/api/clients/detail", params={"key": key})).json()
    assert d["sms_stop"] is True and d["phone"] == "+33666666666" and d["next_visit"]
    assert {"booking", "email"} <= {e["kind"] for e in d["events"]}
    assert (await pro.patch(f"/api/clients/{key}", json={"phone": "abc"})).status_code == 422
    assert (await pro.patch(f"/api/clients/{key}", json={"email": "pas-un-mail"})).status_code == 422
    # L'agenda utilise la même fiche.
    row = (await pro.get(f"/api/agenda/bookings/{d['bookings'][0]['id']}")).json()
    assert row["client"]["key"] == key


async def test_segments_search_and_paging(client_factory, database):
    pro, _ = await _pro(client_factory)
    db = await _db(database)
    try:
        t = await _tenant(db, pro)
        svc, res = await db.fetchval("SELECT id FROM service WHERE tenant_id = $1 LIMIT 1", t), await db.fetchval("SELECT id FROM resource WHERE tenant_id = $1 LIMIT 1", t)
        now = datetime.now(timezone.utc)

        async def visit(first, last, days, status="completed", phone=None):
            await _contact(db, t, first, last, f"{first.lower()}@exemple.fr", phone)
            cid = await db.fetchval("SELECT id FROM contact WHERE tenant_id = $1 AND first_name = $2 ORDER BY created_at DESC LIMIT 1", t, first)
            cf = await db.fetchval("INSERT INTO case_file (tenant_id, contact_id, service_id, status) VALUES ($1, $2, $3, 'done') RETURNING id", t, cid, svc)
            s = now + timedelta(days=days)
            await db.execute("INSERT INTO booking (tenant_id, case_file_id, service_id, resource_id, starts_at, ends_at, time_range, status)"
                             " VALUES ($1, $2, $3, $4, $5, $6, tstzrange($5, $6), $7)", t, cf, svc, res, s, s + timedelta(minutes=30), status)
        for d in (-200, -150, -120):
            await visit("Hélène", "Dupré", d)
        await visit("Oscar", "Blanc", -10)
        await visit("Zoé", "Noir", -11, "no_show", "0677777777")
        await visit("Zoé", "Noir", -12, "cancelled")
        await db.execute("INSERT INTO contact_request (tenant_id, kind, name, email, message) VALUES ($1, 'question', 'Oscar', 'oscar@exemple.fr', 'Bonjour')", t)
    finally:
        await db.close()
    c = (await _list(pro))["counts"]
    assert {k: c[k] for k in ("tous", "fideles", "inactifs", "annules", "absents", "a_rappeler")} == {
        "tous": 3, "fideles": 1, "inactifs": 1, "annules": 1, "absents": 1, "a_rappeler": 1}
    for q, first in (("helene dupre", "Hélène"), ("dupre hel", "Hélène"), ("06 77 77", "Zoé"), ("OSCAR@", "Oscar")):
        assert [x["first_name"] for x in (await _list(pro, q=q))["clients"]] == [first], q
    assert (await _list(pro, q="100%"))["clients"] == []
    assert [x["first_name"] for x in (await _list(pro, segment="inactifs"))["clients"]] == ["Hélène"]
    page = await _list(pro, limit=2, offset=2)
    assert len(page["clients"]) == 1 and page["total"] == 3


async def test_split_shared_phone(client_factory, database):
    pro, _ = await _pro(client_factory)
    db = await _db(database)
    try:
        t = await _tenant(db, pro)
        a = str(await _contact(db, t, "Alex", None, None, "0688888888"))
        await _contact(db, t, "Alex", None, "fils@exemple.fr", "0688888888")
    finally:
        await db.close()
    d = (await pro.get("/api/clients/detail", params={"key": a})).json()
    son = next(i for i in d["identities"] if i["email"])
    every = [x for i in d["identities"] for x in i["contact_ids"]]
    assert (await pro.post(f"/api/clients/{a}/split", json={"contact_ids": every})).status_code == 422
    b = (await pro.post(f"/api/clients/{a}/split", json={"contact_ids": son["contact_ids"]})).json()["key"]
    assert (await pro.get("/api/clients/detail", params={"key": b})).json()["email"] == "fils@exemple.fr"
    assert (await pro.get("/api/clients/duplicates")).json()["pairs"] == []


async def test_create_by_hand_and_erase(client_factory, database):
    pro, _ = await _pro(client_factory)
    r = (await pro.post("/api/clients", json={"first_name": "Lina", "last_name": "Fort", "phone": "06 99 99 99 99", "email": "lina@exemple.fr"})).json()
    assert r["existing"] is False
    assert (await pro.post("/api/clients", json={"first_name": "Lina", "phone": "+33699999999"})).json() == {"key": r["key"], "existing": True}
    db = await _db(database)
    try:
        t = await _tenant(db, pro)
        await db.execute("INSERT INTO contact_request (tenant_id, kind, name, email, message) VALUES ($1, 'question', 'Lina', 'lina@exemple.fr', 'Bonjour')", t)
        await db.execute("INSERT INTO external_booking (tenant_id, external_ref, starts_at, first_name, contact_id) SELECT $1, 'x1', now(), 'Lina', id FROM contact WHERE client_id = $2", t, r["key"])
        assert (await pro.delete(f"/api/clients/{r['key']}")).status_code == 200
        for table in ("client", "contact", "contact_request", "external_booking"):
            assert await db.fetchval(f"SELECT count(*) FROM {table} WHERE tenant_id = $1", t) == 0, table
    finally:
        await db.close()


async def test_last_contact_deleted_removes_the_card(client_factory, database):
    pro, _ = await _pro(client_factory)
    key = (await pro.post("/api/clients", json={"first_name": "Seul", "phone": "0610101010"})).json()["key"]
    contact = (await pro.get("/api/clients/detail", params={"key": key})).json()["identities"][0]["contact_ids"][0]
    assert (await pro.delete(f"/api/contacts/{contact}")).status_code == 200
    assert (await _list(pro))["total"] == 0


async def test_one_loyalty_card_per_person(client_factory):
    pro, _ = await _pro(client_factory)
    a = await pro.post("/api/loyalty/cards", json={"first_name": "Rose", "email": "rose@exemple.fr", "phone": "0620202020"})
    b = await pro.post("/api/loyalty/cards", json={"first_name": "Rose", "phone": "0620202020"})
    assert a.status_code == b.status_code == 201 and a.json()["id"] == b.json()["id"]


async def test_migration_groups_existing_data_and_is_repeatable(client_factory, database):
    """Base d'avant : contacts sans fiche, notes par clé. Le regroupement visible et les notes sont conservés, les cas certains réunis."""
    pro, _ = await _pro(client_factory)
    db = await _db(database)
    try:
        t = await _tenant(db, pro)
        await db.execute("ALTER TABLE contact DISABLE TRIGGER contact_client_link")
        for first, last, email, phone in (("Eva", "Lin", "eva@exemple.fr", "06 30 30 30 30"), ("Eva", "Lin", None, "0630303030"),
                                          ("Tom", None, "eva@exemple.fr", None), ("Max", "Sol", None, "0640404040")):
            await db.execute("INSERT INTO contact (tenant_id, first_name, last_name, email, phone) VALUES ($1, $2, $3, $4, $5)", t, first, last, email, phone)
        await db.execute("ALTER TABLE contact ENABLE TRIGGER contact_client_link")
        await db.execute("INSERT INTO client_note (tenant_id, client_key, note, favorite) VALUES ($1, 'e:eva@exemple.fr', 'Thé vert', true), ($1, 'p:0630303030', 'Le jeudi', false)", t)
        for _ in range(2):   # relancé par erreur : aucun changement
            async with db.transaction():
                await db.execute(MIGRATION.read_text(encoding="utf-8"))
            assert await db.fetchval("SELECT count(*) FROM contact WHERE client_id IS NULL") == 0
            rows = await db.fetch("SELECT note, favorite, (SELECT count(*) FROM contact x WHERE x.client_id = c.id) AS n FROM client c WHERE tenant_id = $1 ORDER BY n DESC", t)
            assert [(r["note"], r["favorite"], r["n"]) for r in rows] == [("Thé vert\nLe jeudi", True, 3), ("", False, 1)]
        merge = await db.fetchval("SELECT id FROM client_merge WHERE tenant_id = $1", t)
    finally:
        await db.close()
    assert (await pro.post(f"/api/clients/merges/{merge}/undo")).status_code == 200   # rapprochement automatique annulable
    assert (await _list(pro))["total"] == 3


async def test_simultaneous_requests_do_not_break(client_factory):
    pro, _ = await _pro(client_factory)
    out = await asyncio.gather(*(pro.post("/api/clients", json={"first_name": "Sam", "phone": "0650505050"}) for _ in range(5)))
    assert {r.status_code for r in out} == {201}
    data = await _list(pro)
    pairs = (await pro.get("/api/clients/duplicates")).json()["pairs"]
    assert data["total"] == 1 or pairs   # au pire, un doublon proposé : jamais une erreur ni une demande perdue
