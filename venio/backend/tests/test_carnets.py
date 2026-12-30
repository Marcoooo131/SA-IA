"""Suppléments, prix d'un rendez-vous, carnets de séances et sommes à régler."""
import io
import zipfile
from datetime import date, datetime, timedelta, timezone

import pytest

from conftest import qualified_session, signup
from test_exigeant import PARIS, _ask, _day, _salon, _t, _visit, db  # noqa: F401


async def _service(pro, name=None):
    rows = (await pro.get("/api/settings/services")).json()
    return next(s for s in rows if name is None or s["name"] == name)


async def _priced(pro, name, cents):
    s = await _service(pro, name)
    given = {k: s[k] for k in s if k not in ("id", "tenant_id", "promo", "extras", "created_at", "key", "category")}
    assert (await pro.put(f"/api/settings/services/{s['id']}", json={**given, "price_cents": cents})).status_code == 200
    return {**s, "price_cents": cents}


async def _extras(pro, service, *rows):
    r = await pro.put(f"/api/services/{service['id']}/extras", json=[{"name": n, "price_cents": c, "minutes": m} for n, c, m in rows])
    assert r.status_code == 200, r.text
    return r.json()


async def test_supplement_longer_dearer_from_the_public_page(client_factory):
    pro, visitor = client_factory(), client_factory()
    await signup(pro)
    slug = (await pro.get("/api/settings/profile")).json()["slug"]
    sess = await qualified_session(visitor, slug)
    base = f"/api/public/{slug}/sessions/{sess['id']}"
    before = (await visitor.get(f"{base}/slots?days=14", headers=sess["headers"])).json()
    s = await _priced(pro, before["service"]["name"], 4500)
    art, gem = await _extras(pro, s, ("Nail art", 1500, 30), ("Strass", 500, 0))

    page = (await visitor.get(f"/api/public/{slug}")).json()
    assert [x["name"] for x in next(x for x in page["services"] if x["key"] == s["key"])["extras"]] == ["Nail art", "Strass"]
    got = (await visitor.get(f"{base}/slots?days=14&plus={art['id']}&plus={gem['id']}", headers=sess["headers"])).json()
    assert got["service"]["duration_min"] == s["duration_min"] + 30 and got["service"]["price_cents"] == 6500 and len(got["service"]["extras"]) == 2
    day = next(d for d in got["days"] if d["slots"])
    h = await visitor.post(f"{base}/hold", json={"start": day["slots"][0]["start"], "extras": [art["id"], gem["id"]]}, headers=sess["headers"])
    assert h.status_code == 200, h.text
    long = datetime.fromisoformat(h.json()["hold"]["ends_at"]) - datetime.fromisoformat(h.json()["hold"]["starts_at"])
    assert long == timedelta(minutes=s["duration_min"] + 30) and [x["name"] for x in h.json()["hold"]["extras"]] == ["Nail art", "Strass"]
    done = await visitor.post(f"{base}/confirm", json={"first_name": "Rose", "email": "rose@exemple.fr", "phone": "0611223344", "accept_privacy": True,
                                                       "address": {"line": "1 rue Haute", "postal_code": "75001", "city": "Paris"}}, headers=sess["headers"])
    assert done.status_code == 200 and done.json()["booking"]["extras"] == ["Nail art", "Strass"], done.text
    from venio.db import tx
    from venio.modules import notifications
    async with tx(tenant_id=(await pro.get("/api/auth/me")).json()["tenant"]["id"]) as conn:
        n = await notifications.fetch_one(conn, "SELECT * FROM notification WHERE template_key = 'client_confirmation' LIMIT 1")
        assert (await notifications._context(conn, n))["service"]["name"].endswith("avec Nail art, Strass")
    # Un tarif qui change ne touche pas ce qui est pris ; un inconnu est refusé.
    await _extras(pro, s, ("Nail art", 9900, 30))
    b = (await pro.get(f"/api/agenda/bookings/{done.json()['booking']['id']}")).json()
    assert b["price_cents"] == 6500 and [x["name"] for x in b["extras"]] == ["Nail art", "Strass"]
    # Déplacé par le client, il garde sa durée.
    token = done.json()["manage_token"]
    other = (await visitor.get(f"/api/public/{slug}/manage/{token}/slots?days=14")).json()
    start = [x for d in other["days"] for x in d["slots"]][-1]["start"]
    moved = await visitor.post(f"/api/public/{slug}/manage/{token}/reschedule", json={"start": start})
    assert moved.status_code == 200, moved.text
    m = moved.json()["booking"]
    assert datetime.fromisoformat(m["ends_at"]) - datetime.fromisoformat(m["starts_at"]) == long
    bad = await visitor.get(f"{base}/slots?plus={gem['id']}", headers=sess["headers"])
    assert bad.status_code in (409, 410)


async def _book(pro, key, s, day, hour=14, **more):
    from zoneinfo import ZoneInfo
    at = datetime(day.year, day.month, day.day, hour, tzinfo=ZoneInfo("Europe/Paris"))
    r = await pro.post("/api/agenda/bookings", json={"service_id": s["id"], "resource_id": s["resource_ids"][0], "start": at.isoformat(), "client_key": key, "notify": False, **more})
    assert r.status_code == 201, r.text
    return r.json()["created"][0]["id"]


async def _rose(pro):
    return (await pro.get("/api/clients?q=Rose")).json()["clients"][0]["key"]


async def test_extras_and_price_on_a_booking(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    s, rose = await _priced(pro, "Coupe homme", 2800), await _rose(pro)
    beard, wash = await _extras(pro, s, ("Barbe", 1200, 15), ("Soin", 800, 0))
    b = await _book(pro, rose, s, _day(3), extras=[beard["id"]])
    one = lambda: pro.get(f"/api/agenda/bookings/{b}")   # noqa: E731
    now = (await one()).json()
    assert now["price_cents"] == s["price_cents"] + 1200 and [x["name"] for x in now["extras"]] == ["Barbe"]
    r = await pro.put(f"/api/agenda/bookings/{b}/extras", json={"extras": [wash["id"]]})
    assert r.status_code == 200, r.text
    now = (await one()).json()
    long = datetime.fromisoformat(now["ends_at"]) - datetime.fromisoformat(now["starts_at"])
    assert now["price_cents"] == s["price_cents"] + 800 and long == timedelta(minutes=s["duration_min"]) and [x["name"] for x in now["extras"]] == ["Soin"]
    assert (await pro.put(f"/api/agenda/bookings/{b}/price", json={"cents": 6000})).status_code == 200
    assert (await one()).json()["price_cents"] == 6000
    # Le rendez-vous d'après gêne : dit, et rien ne change.
    end = datetime.fromisoformat(now["ends_at"])
    r = await pro.post("/api/agenda/bookings", json={"service_id": s["id"], "resource_id": s["resource_ids"][0], "start": end.isoformat(), "client_key": rose, "notify": False, "force": True})
    assert r.status_code == 201, r.text
    r = await pro.put(f"/api/agenda/bookings/{b}/extras", json={"extras": [wash["id"], beard["id"]]})
    assert r.status_code == 409 and (await one()).json()["price_cents"] == 6000


async def test_a_pack_counts_itself(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    s, rose = await _service(pro, "Coupe homme"), await _rose(pro)
    r = await pro.post(f"/api/carnets/client/{rose}", json={"total": 3, "service_id": s["id"]})
    assert r.status_code == 201, r.text
    pack = r.json()["id"]
    card = lambda: pro.get(f"/api/clients/detail?key={rose}")   # noqa: E731
    p = (await card()).json()["packs"][0]
    assert (p["name"], p["used"], p["left"], p["planned"]) == ("3 × Coupe homme", 0, 3, 0)   # la visite d'il y a 40 jours ne compte pas
    ids = [await _book(pro, rose, s, _day(3), h) for h in (10, 14, 16)]
    b = (await pro.get(f"/api/agenda/bookings/{ids[1]}")).json()
    assert b["pack"]["number"] == 2 and b["pack"]["after"] == 1
    await db.execute("UPDATE client_pack SET since = now() - interval '9 days'")
    await db.execute("UPDATE booking SET starts_at = starts_at - interval '12 days', ends_at = ends_at - interval '12 days', time_range = tstzrange(starts_at - interval '12 days', ends_at - interval '12 days') WHERE id = $1::uuid", ids[0])
    await db.execute("UPDATE client_pack SET since = now() - interval '30 days'")
    p = (await card()).json()["packs"][0]
    assert (p["used"], p["left"], p["planned"]) == (1, 2, 2)
    # Absente : la séance revient d'elle-même. Corrigé à la main : le nombre dit est le bon.
    await db.execute("UPDATE booking SET status = 'no_show' WHERE id = $1::uuid", ids[0])
    assert (await card()).json()["packs"][0]["used"] == 0
    assert (await pro.patch(f"/api/carnets/{pack}", json={"used": 2})).json()["left"] == 1
    low = (await pro.get("/api/carnets")).json()["low"]
    assert low[0]["left"] == 1 and low[0]["name"].startswith("Rose")
    assert (await pro.get("/api/clients?segment=carnets&totaux=true")).json()["counts"]["carnets"] == 1
    assert (await pro.delete(f"/api/carnets/{pack}")).status_code == 200 and (await card()).json()["packs"] == []


async def test_owed_then_settled_and_follows_a_merge(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    rose = await _rose(pro)
    other = (await pro.post("/api/clients", json={"first_name": "Rose", "last_name": "Martin", "phone": "0699887766"})).json()["key"]
    d = await pro.post(f"/api/carnets/client/{other}/doit", json={"cents": 4000, "what": "Couleur"})
    assert d.status_code == 201, d.text
    await pro.post(f"/api/carnets/client/{other}", json={"total": 10, "used": 4})
    m = (await pro.post("/api/clients/merge", json={"keep": rose, "drop": other})).json()
    seen = (await pro.get(f"/api/clients/detail?key={rose}")).json()
    assert seen["dues"][0]["cents"] == 4000 and seen["packs"][0]["used"] == 4
    if (await pro.post(f"/api/clients/merges/{m['merge_id']}/undo")).status_code == 200:
        assert (await pro.get(f"/api/clients/detail?key={rose}")).json()["dues"] == []
        rose = other
    o = (await pro.get("/api/carnets")).json()
    assert o["total_cents"] == 4000 and o["dues"][0]["client"] == rose
    assert (await pro.get("/api/clients?segment=a_regler")).json()["total"] == 1
    assert (await pro.delete(f"/api/carnets/doit/{seen['dues'][0]['id']}")).status_code == 200
    assert (await pro.get("/api/carnets")).json()["total_cents"] == 0


async def test_another_company_sees_nothing(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    rose, s = await _rose(pro), await _service(pro, "Coupe homme")
    (x,) = await _extras(pro, s, ("Barbe", 1200, 15))
    pack = (await pro.post(f"/api/carnets/client/{rose}", json={"total": 5})).json()["id"]
    due = (await pro.post(f"/api/carnets/client/{rose}/doit", json={"cents": 100})).json()["id"]
    thief = client_factory()
    await signup(thief, "coiffure")
    mine = await _service(thief, "Coupe homme")
    assert (await thief.post(f"/api/carnets/client/{rose}", json={"total": 5})).status_code == 404
    assert (await thief.patch(f"/api/carnets/{pack}", json={"used": 1})).status_code == 404
    assert (await thief.delete(f"/api/carnets/doit/{due}")).status_code == 404
    assert (await thief.put(f"/api/services/{s['id']}/extras", json=[])).status_code == 404
    k = (await thief.post("/api/clients", json={"first_name": "Zoé"})).json()["key"]
    at = datetime.now(timezone.utc) + timedelta(days=2)
    r = await thief.post("/api/agenda/bookings", json={"service_id": mine["id"], "resource_id": mine["resource_ids"][0], "start": at.isoformat(), "client_key": k, "extras": [x["id"]], "force": True})
    assert r.status_code == 409 and (await thief.get("/api/carnets")).json()["packs"] == 0


async def test_erasing_someone_erases_it_all_and_the_export_has_it(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    rose = await _rose(pro)
    await pro.post(f"/api/carnets/client/{rose}", json={"total": 5})
    await pro.post(f"/api/carnets/client/{rose}/doit", json={"cents": 100})
    out = (await pro.get("/api/export")).json()
    assert len(out["client_pack"]) == len(out["client_due"]) == 1 and out["service_extra"] == []
    book = zipfile.ZipFile(io.BytesIO((await pro.get("/api/export/classeur")).content))
    text = " ".join(book.read(n).decode() for n in book.namelist() if n.endswith(".xml"))
    assert "Carnets" in text and "À régler" in text and "5 séances" in text
    assert (await pro.delete(f"/api/clients/{rose}")).status_code == 200
    assert (await pro.get("/api/carnets")).json() == {"low": [], "dues": [], "total_cents": 0, "packs": 0}


# ------------------------------------------------------------------ à la voix

async def _say(pro, text, ctx=None):
    out = await _ask(pro, text, ctx)
    if out["actions"]:
        for a in out["actions"]:
            r = await pro.post(f"/api/assistant/actions/{a['id']}/confirm")
            assert r.status_code == 200, (text, r.text)
    return out


async def test_a_pack_said_out_loud(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _say(pro, "Rose a pris 10 séances de coupe homme à 250 €, elle en a déjà fait 3")
    assert "Carnet de 10 séances" in out["actions"][0]["summary"] and "« Coupe homme »" in out["actions"][0]["summary"] and "dont 3 déjà faites" in out["actions"][0]["summary"], out
    for ask in ("il reste combien de séances à Rose ?", "combien de séances il reste à Rose", "combien il reste de séances à Rose", "où en est le carnet de Rose", "Rose a encore des séances ?"):
        out = await _say(pro, ask)
        assert "Il reste 7 séances" in out["text"], (ask, out)
    assert "Il reste 7 séances" in (await _say(pro, "il lui reste combien de séances", out["context"]))["text"]
    assert "Personne n'arrive au bout" in (await _say(pro, "qui a bientôt fini son carnet ?"))["text"]
    out = await _say(pro, "enlève une séance à Rose")
    assert "Il en restera 6" in out["actions"][0]["summary"], out
    await _say(pro, "Rose en est à 9 séances")
    out = await _say(pro, "qui a bientôt fini son carnet ?")
    assert "1 client arrive" in out["text"] and "1 séance restante sur 10" in out["rows"][0]["sub"], out
    day = _day(3)
    out = await _say(pro, f"Mets Rose le {day.day}/{day.month:02d} à 15h pour une coupe homme")
    assert "Séance 10 sur 10 de son carnet, la dernière" in out["text"], out
    out = await _say(pro, "Rose a acheté un forfait")
    assert "Combien de séances" in out["text"] and out["actions"] == []


async def test_who_owes_what(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    assert "Personne ne vous doit rien" in (await _say(pro, "qui me doit de l'argent ?"))["text"]
    out = await _say(pro, "Rose me doit 40 €")
    assert "40\u00a0€" in out["actions"][0]["summary"], out
    for ask in ("qui me doit de l'argent ?", "combien on me doit", "les impayés", "qui n'a pas payé"):
        assert "40\u00a0€" in (await _say(pro, ask))["text"], ask
    day = _day(3)
    assert "Rose vous doit encore 40" in (await _say(pro, f"Mets Rose le {day.day}/{day.month:02d} à 15h pour une coupe homme"))["text"]
    out = await _say(pro, "Rose m'a donné 15 €")
    assert "doit encore 25\u00a0€" in out["actions"][0]["summary"], out
    out = await _say(pro, "Rose a tout réglé")
    assert "ne doit plus 25" in out["actions"][0]["summary"], out
    assert "Rien n'était noté" in (await _say(pro, "Rose a payé"))["text"]
    assert "Combien" in (await _say(pro, "Rose n'a pas payé"))["text"]


async def test_extras_and_prices_said_out_loud(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    s = await _priced(pro, "Coupe homme", 2800)
    out = await _say(pro, "Ajoute un supplément barbe à 12 € et 15 minutes sur la coupe homme")
    assert "« Barbe » pour « Coupe homme »" in out["actions"][0]["summary"] and "+15 minutes" in out["actions"][0]["summary"], out
    await _say(pro, "Ajoute un supplément soin du visage à 8€ pour la coupe homme")
    x = (await _service(pro, "Coupe homme"))["extras"]
    assert [(e["name"], e["price_cents"], e["minutes"]) for e in x] == [("Barbe", 1200, 15), ("Soin du visage", 800, 0)], x
    day = _day(3)
    out = await _say(pro, f"Mets Rose le {day.day}/{day.month:02d} à 14h pour une coupe homme avec barbe")
    assert "« Coupe homme » avec Barbe" in out["actions"][0]["summary"], out
    one = lambda: pro.get("/api/clients/detail?key=" + rose)   # noqa: E731
    rose = await _rose(pro)
    assert (await one()).json()["bookings"][0]["price_cents"] == 4000
    out = await _say(pro, "Rose veut aussi un soin du visage")
    assert "Soin du visage" in out["actions"][0]["summary"] and (await one()).json()["bookings"][0]["price_cents"] == 4800, out
    out = await _say(pro, "fais 10 € de remise à Rose")
    assert "38\u00a0€, au lieu de 48\u00a0€" in out["actions"][0]["summary"], out
    await _say(pro, "fais 50 % à Rose")
    assert (await one()).json()["bookings"][0]["price_cents"] == 1900
    out = await _say(pro, "Rose, c'est 60 €")
    assert (await one()).json()["bookings"][0]["price_cents"] == 6000, out
    assert (await _service(pro, "Coupe homme"))["price_cents"] == s["price_cents"]


async def test_two_bookings_trade_places(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    await _visit(db, t, "Nora", -30, "nora@exemple.fr")
    s, rose, day = await _service(pro, "Coupe homme"), await _rose(pro), _day(3)
    nora = (await pro.get("/api/clients?q=Nora")).json()["clients"][0]["key"]
    a, b = await _book(pro, rose, s, day, 10, duration_min=60), await _book(pro, nora, s, day, 11)
    at = lambda x: pro.get(f"/api/agenda/bookings/{x}")   # noqa: E731
    out = await _say(pro, "Échange Rose et Nora")
    assert "Échanger : Rose" in out["actions"][0]["summary"], out
    ra, rb = (await at(a)).json(), (await at(b)).json()
    assert datetime.fromisoformat(ra["starts_at"]).astimezone(PARIS).hour == 11 and datetime.fromisoformat(rb["starts_at"]).astimezone(PARIS).hour == 10, (ra, rb)
    assert datetime.fromisoformat(ra["ends_at"]) - datetime.fromisoformat(ra["starts_at"]) == timedelta(hours=1)
    # La place de l'un ne suffit pas à l'autre : rien ne bouge.
    await _say(pro, "échange les rendez-vous de Nora et Rose")
    await _book(pro, nora, s, day, start=datetime(day.year, day.month, day.day, 11, 30, tzinfo=PARIS).isoformat())
    r = await pro.post("/api/agenda/swap", json={"a": a, "b": b, "notify": False})
    assert r.status_code == 409 and (await at(b)).json()["starts_at"] == ra["starts_at"], r.text
    out = await _ask(pro, f"Mets Nora le {day.day}/{day.month:02d} à la même heure que Rose")
    assert "à 10:00" in out["text"] and "Coupe homme" in out["text"], out


# ------------------------------------------------------------------ les phrases d'une journée

@pytest.mark.parametrize("said,word", [
    ("Je prends ma pause à 12h30 demain", "Pause : "), ("Mets une heure de ménage tous les lundis à 18h", "tous les lundis de 18h à 19h"), ("Rose vient mardi à 10h", "pour Rose"),
    ("C'est l'anniversaire de Rose le 12 mars", "Anniversaire : 12 mars"), ("Mets Rose en favori", "passe en favori"), ("Rose a changé le code, c'est 4512", "A changé le code, c'est 4512"),
    ("Remercie Rose pour sa visite", "merci pour votre visite"), ("Mets Rose sur liste d'attente pour samedi", "en liste d'attente"), ("Tous les mardis je travaille de 10h à 19h", "Tous les mardis")])
async def test_a_day_in_plain_words(client_factory, db, said, word):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _say(pro, said)
    assert out["actions"] and word in out["actions"][0]["summary"], out


@pytest.mark.parametrize("said,word", [
    ("Quand est venue Rose la dernière fois ?", "il y a 40 jours"), ("Combien je vais faire demain ?", "Rien de prévu"), ("Tu as noté quoi pour Rose ?", "Rien n'est noté"), ("Quel temps il fait demain ?", "pas la météo"),
    ("Combien il me reste de SMS", "SMS"), ("J'ai plus de shampoing", "Racheter du shampoing"), ("Mets un rappel contrôle pour Rose dans 1 an", "Je vous le rappelle le"), ("Qui fait les mèches ?", "Mèches"),
    ("Annule tous les mardis de Rose", "Rien à annuler"), ("Rose me doit combien ?", "ne vous doit rien"), ("t nul", "Pardon"), ("Fais un bon cadeau de 50 €", "Je ne fais pas de bon cadeau")])
async def test_questions_of_the_day(client_factory, db, said, word):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _ask(pro, said)
    assert word in out["text"] and out["actions"] == [], out


async def test_the_series_and_only_the_series(client_factory, db):  # noqa: F811
    """« Annule tous les mardis » ne touche pas au jeudi."""
    pro, _ = await _salon(client_factory, db)
    s, rose = await _service(pro, "Coupe homme"), await _rose(pro)
    day = next(d for d in (date.today() + timedelta(days=k) for k in range(7, 21)) if d.isoweekday() == 2)
    a, b, keep = [await _book(pro, rose, s, d, 10, force=True) for d in (day, day + timedelta(days=7), day + timedelta(days=2))]
    out = await _say(pro, "Annule tous les mardis de Rose")
    assert "2 rendez-vous" in out["actions"][0]["summary"] and "Aucun message ne part" in out["actions"][0]["summary"], out
    state = [(await pro.get(f"/api/agenda/bookings/{x}")).json()["status"] for x in (a, b, keep)]
    assert state == ["cancelled", "cancelled", "confirmed"]


async def test_what_was_said_is_not_lost_and_she_is_still_she(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    day = _day(3)
    out = await _say(pro, f"Mets Rose le {day.day}/{day.month:02d} à 15h coupe homme cheveux très longs")
    assert "Note : Cheveux très longs" in out["actions"][0]["summary"], out
    out = await _say(pro, "merci", out["context"])
    out = await _say(pro, "Fais-lui 10 € de remise", out["context"])
    assert "n'a pas de prix" in out["text"] and "Rose" in out["text"], out
    out = await _say(pro, "Elle vient avec sa fille", out["context"])
    assert "« Avec sa fille »" in out["actions"][0]["summary"], out
    out = await _say(pro, "Note qu'elle aime le thé", out["context"])
    assert "Ajouter à la fiche de Rose" in out["actions"][0]["summary"], out


async def test_a_missed_session_counts_only_if_asked_and_only_once(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    rose = await _rose(pro)
    await pro.post(f"/api/carnets/client/{rose}", json={"total": 10})
    s = await db.fetchrow("SELECT id FROM service WHERE tenant_id = $1 LIMIT 1", t)
    r = await db.fetchval("SELECT id FROM resource WHERE tenant_id = $1 LIMIT 1", t)
    contact = await db.fetchrow("SELECT f.id AS f FROM case_file f JOIN contact c ON c.id = f.contact_id WHERE c.client_id = $1::uuid LIMIT 1", rose)
    now = datetime.now(timezone.utc)
    b = await db.fetchval("INSERT INTO booking (tenant_id, service_id, resource_id, case_file_id, starts_at, ends_at, time_range, status) SELECT $1, $2, $3, $4, $5, $6, tstzrange($5, $6), 'no_show' RETURNING id",
                          t, s["id"], r, contact["f"], now - timedelta(minutes=2), now - timedelta(minutes=1))
    left = lambda d: d["packs"][0]["used"]   # noqa: E731
    card = lambda: pro.get(f"/api/agenda/bookings/{b}")   # noqa: E731
    assert (await card()).json()["missed"] == {"name": "10 séances", "counted": False}
    for _ in range(2):   # un appui de trop ne compte rien de plus
        assert (await pro.put(f"/api/carnets/manquee/{b}", json={"count": True})).status_code == 200
    assert (await card()).json()["missed"]["counted"] is True
    assert left((await pro.get("/api/clients/detail", params={"key": rose})).json()) == 1
    assert "déjà fait" in (await _ask(pro, "Rose a raté sa séance, compte-la quand même"))["text"]
    await pro.put(f"/api/carnets/manquee/{b}", json={"count": False})
    assert left((await pro.get("/api/clients/detail", params={"key": rose})).json()) == 0
    out = await _say(pro, "Rose a raté sa séance, compte-la quand même")
    assert "compter la séance" in out["actions"][0]["summary"] and left((await pro.get("/api/clients/detail", params={"key": rose})).json()) == 1, out
