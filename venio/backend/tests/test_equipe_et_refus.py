"""Un rendez-vous à plusieurs, un client qu'on n'accepte plus, une adresse donnée après la réservation, un prix convenu, un import avec adresses."""
from datetime import datetime, timedelta

import pytest

from conftest import qualified_session, signup
from test_carnets import _say, _service
from test_exigeant import PARIS, _ask, _salon, db  # noqa: F401
from test_journee import _dm, _tuesday

HOURS = [{"weekday": d, "start_time": "09:00", "end_time": "19:00"} for d in range(1, 8)]


async def _team(pro, *names):
    out = []
    for n in names:
        r = (await pro.post("/api/settings/resources", json={"name": n})).json()["id"]
        await pro.put(f"/api/settings/resources/{r}/availability", json={"rules": HOURS})
        out.append(r)
    for s in (await pro.get("/api/settings/services")).json():   # ils savent tout faire
        given = {k: s[k] for k in s if k not in ("id", "tenant_id", "promo", "extras", "created_at", "key", "category")}
        await pro.put(f"/api/settings/services/{s['id']}", json={**given, "resource_ids": [*s["resource_ids"], *out]})
    return out


async def _create(pro, who, start, people=(), **more):
    s, me = await _service(pro, "Coupe homme"), (await pro.get("/api/settings/resources")).json()[0]["id"]
    return await pro.post("/api/agenda/bookings", json={"service_id": s["id"], "resource_id": more.pop("resource", me), "start": start.isoformat(), "client_key": who, "people": list(people), **more})


async def test_the_whole_crew_moves_together(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    hugo, karim = await _team(pro, "Hugo Blanc", "Karim Roux")
    rose = (await pro.get("/api/clients?q=Rose")).json()["clients"][0]["key"]
    at = datetime.combine(_tuesday(), datetime.min.time(), PARIS).replace(hour=10)
    r = await _create(pro, rose, at, (hugo, karim), duration_min=120)
    assert r.status_code == 201, r.text
    b = r.json()["created"][0]["id"]
    seen = (await pro.get(f"/api/agenda/bookings/{b}")).json()
    assert [x["name"] for x in seen["people"]] == ["Hugo Blanc", "Karim Roux"]
    assert (await pro.get("/api/settings/time-off")).json() == [], "ce n'est pas une absence"

    def spans(rows):
        return sorted((x["a"].astimezone(PARIS).hour, x["b"].astimezone(PARIS).hour) for x in rows)
    blocks = "SELECT lower(time_range) AS a, upper(time_range) AS b FROM time_off WHERE tenant_id = $1"
    assert spans(await db.fetch(blocks, t)) == [(10, 12)] * 2
    # Hugo est pris : une autre réservation avec lui, à la même heure, est refusée.
    other = await _create(pro, rose, at + timedelta(minutes=30), resource=hugo)
    assert other.status_code == 409, other.text
    # Le rendez-vous bouge : tout le monde suit. Si Karim est pris ailleurs, c'est dit avant.
    assert (await _create(pro, rose, at.replace(hour=15), resource=karim)).status_code == 201
    r = await pro.patch(f"/api/agenda/bookings/{b}", json={"start": at.replace(hour=14).isoformat()})
    assert r.status_code == 409 and "Karim Roux" in r.text and r.json()["detail"]["forceable"], r.text
    assert (await pro.patch(f"/api/agenda/bookings/{b}", json={"start": at.replace(hour=16).isoformat()})).status_code == 200
    assert spans(await db.fetch(blocks, t)) == [(16, 18)] * 2
    assert (await pro.put(f"/api/agenda/bookings/{b}/equipe", json={"people": [hugo]})).status_code == 200
    assert len(await db.fetch(blocks, t)) == 1
    await pro.patch(f"/api/bookings/{b}", json={"status": "cancelled"})
    assert await db.fetch(blocks, t) == []


async def test_another_company_cannot_touch_the_crew(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    rose = (await pro.get("/api/clients?q=Rose")).json()["clients"][0]["key"]
    b = (await _create(pro, rose, datetime.combine(_tuesday(), datetime.min.time(), PARIS).replace(hour=10))).json()["created"][0]["id"]
    other = client_factory()
    await signup(other, "coiffure")
    assert (await other.put(f"/api/agenda/bookings/{b}/equipe", json={"people": []})).status_code == 404
    assert (await other.put(f"/api/clients/{rose}/refuse", json={"refused": True})).status_code == 404


async def test_a_crew_said_out_loud(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    await _team(pro, "Hugo Blanc", "Lucas Roux")
    d = _dm(_tuesday())
    out = await _ask(pro, f"Mets Rose le {d} à 10h pour une coupe homme avec Hugo et Lucas")
    assert "avec Hugo Blanc et Lucas Roux" in out["actions"][0]["summary"], out
    out = await _ask(pro, f"Ferme le {d} pour Hugo et Lucas")
    assert len(out["actions"]) == 2 and all("tout l'agenda" not in a["summary"] for a in out["actions"]), out
    await _say(pro, f"Mets Rose le {d} à 10h pour une coupe homme avec Hugo et Lucas")
    out = await _ask(pro, f"Hugo est dispo le {d} ?")
    assert "10h" in out["text"] or "09:00" in out["rows"][0]["sub"], out


async def _online(guest, slug, mail, phone="06 39 98 11 22"):
    sess = await qualified_session(guest, slug)
    sid, h = sess["id"], sess["headers"]
    base = f"/api/public/{slug}/sessions/{sid}"
    days = (await guest.get(f"{base}/slots?days=14", headers=h)).json()["days"]
    held = await guest.post(f"{base}/hold", headers=h, json={"start": days[0]["slots"][0]["start"]})
    assert held.status_code == 200, held.text
    return await guest.post(f"{base}/confirm", headers=h, json={"first_name": "Karim", "last_name": "Haddad", "email": mail, "phone": phone, "accept_privacy": True, "address": {"line": "1 rue du Test", "postal_code": "92100", "city": "Boulogne"}})


async def test_a_client_no_longer_accepted(client_factory, db):  # noqa: F811
    pro, guest = client_factory(), client_factory()
    await signup(pro)
    slug = (await pro.get("/api/settings/profile")).json()["slug"]
    r = await _online(guest, slug, "karim@exemple.fr")
    assert r.status_code == 200, r.text
    karim = (await pro.get("/api/clients?q=Karim")).json()["clients"][0]["key"]
    out = await _say(pro, "Bloque Karim Haddad")
    assert "Ne plus accepter" in out["actions"][0]["summary"], out
    assert (await pro.get("/api/clients/detail", params={"key": karim})).json()["refused"] is True
    r = await _online(client_factory(), slug, "karim@exemple.fr")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "not_accepted" and "bloqu" not in r.text, r.text
    r = await _online(client_factory(), slug, "autre@exemple.fr", "06 39 98 55 66")
    assert r.status_code == 200, r.text
    assert (await db.fetchval("SELECT count(*) FROM contact WHERE client_id = $1::uuid", karim)) == 1, "rien n'est gardé de l'essai refusé"
    assert "Lequel" in (await _ask(pro, "Débloque Karim Haddad"))["text"], "deux Karim Haddad : la question est posée"
    await pro.put(f"/api/clients/{karim}/refuse", json={"refused": False})
    assert (await _online(client_factory(), slug, "karim@exemple.fr")).status_code == 200


async def test_the_address_only_after_booking(client_factory, db):  # noqa: F811
    from venio.modules import notifications
    pro, guest = client_factory(), client_factory()
    await signup(pro, "coiffure")
    p = (await pro.get("/api/settings/profile")).json()
    body = {k: p[k] for k in ("name", "notification_email", "timezone", "holidays_country", "branding", "settings")}
    where = {**(p["public_profile"] or {}), "address": "12 rue des Lilas, Brest"}
    r = await pro.put("/api/settings/profile", json={**body, "public_profile": where, "settings": {**(p["settings"] or {}), "hide_address": True}})
    assert r.status_code == 200, r.text
    page = await guest.get(f"/api/public/{p['slug']}")
    assert "Lilas" not in page.text and page.json()["address_after"] is True
    # Un ancien écran, qui ne connaît pas ce réglage, ne le remet pas à zéro.
    old = {k: v for k, v in (p["settings"] or {}).items() if k != "hide_address"}
    await pro.put("/api/settings/profile", json={**body, "public_profile": where, "settings": old})
    assert "Lilas" not in (await guest.get(f"/api/public/{p['slug']}")).text
    ctx = {"tenant": {"name": "Le salon", "slug": "x", "timezone": "Europe/Paris", "public_profile": where}, "booking": {"starts_at": datetime.now(PARIS), "id": "1"},
           "service": {"name": "Coupe", "meeting_type": "at_location"}, "contact": {"first_name": "Rose"}, "manage_url": "https://x"}
    assert "Adresse : 12 rue des Lilas, Brest" in notifications.render("client_confirmation", ctx)[1]
    assert "Adresse" not in notifications.render("client_confirmation", {**ctx, "service": {"name": "Coupe", "meeting_type": "on_site"}})[1]


async def test_a_price_agreed_for_one_booking(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _say(pro, f"Mets Rose le {_dm(_tuesday())} à 14h pour une coupe homme à 45 euros")
    assert "Prix convenu : 45 €" in out["actions"][0]["summary"], out
    assert (await _service(pro, "Coupe homme"))["price_cents"] is None
    assert [r["promo_price_cents"] for r in await db.fetch("SELECT promo_price_cents FROM booking WHERE status = 'confirmed' AND promo_price_cents = 4500")] == [4500]


async def test_an_import_keeps_the_addresses(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    rows = "Prénom;Nom;Téléphone;Adresse;Code postal;Ville\nYann;Le Bras;06 39 98 77 88;5 rue Jean Jaurès;29200;Brest\n"
    r = await pro.post("/api/clients/import", files={"file": ("clients.csv", rows.encode())}, data={"confirm": "1"})
    assert r.status_code == 200 and r.json()["added"] == 1, r.text
    yann = (await pro.get("/api/clients", params={"q": "jean jaur", "notes": "true"})).json()["clients"]
    assert [c["first_name"] for c in yann] == ["Yann"]
    assert "5 rue Jean Jaurès, 29200 Brest" in (await pro.get("/api/clients/detail", params={"key": yann[0]["key"]})).json()["address"]


@pytest.mark.parametrize("said,n", [("Mets Rose le {d} à 10h, puis Nora à 11h, puis Jean-Pierre à 14h", 3), ("Mets Rose à 10h, Nora à 11h et Jean-Pierre à 14h le {d}", 3)])
async def test_nobody_disappears(client_factory, db, said, n):  # noqa: F811
    from test_exigeant import _visit
    pro, t = await _salon(client_factory, db)
    await _visit(db, t, "Nora", -30, "nora@exemple.fr")
    await _visit(db, t, "Jean-Pierre", -20, "jp@exemple.fr")
    out = await _ask(pro, said.format(d=_dm(_tuesday())))
    assert len(out["actions"]) == n and all(f"{x}" in " ".join(a["summary"] for a in out["actions"]) for x in ("Rose", "Nora", "Jean-Pierre")), out
    out = await _ask(pro, said.format(d=_dm(_tuesday())).replace("Nora", "Zoubida"))
    assert "Zoubida" in out["text"], out


@pytest.mark.parametrize("said,word", [
    ("annule le rdv de Rose de demain, elle a vendu avec quelqu'un d'autre", "Rose"), ("Y a-t-il quelqu'un qui peut lire mes notes chez vous ?", "politique de confidentialité"),
    ("Est-ce que je peux avoir toutes mes données si je pars ?", "classeur"), ("faut l'écrire sur ma page que c'est pas du médical", "je n'ai écrit à personne"),
    ("Supprime la demande d'avis juste pour Rose", "Voici ce que je propose"), ("ferme la semaine du 18 janvier", "Voici")])
async def test_said_by_the_three_judges(client_factory, db, said, word):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _ask(pro, said)
    assert word in out["text"], out
    if "semaine du" in said:
        assert "lundi 18 janvier au dimanche 24 janvier" in out["actions"][0]["summary"], out
    if "juste pour" in said:
        assert "seulement pour cette personne" in out["actions"][0]["summary"], out


async def test_forget_one_line_of_the_note(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    rose = (await pro.get("/api/clients?q=Rose")).json()["clients"][0]["key"]
    await pro.patch(f"/api/clients/{rose}", json={"note": "Enceinte de 3 mois\nCafé sans sucre"})
    await _say(pro, "Oublie la note de Rose sur sa grossesse")
    assert (await pro.get("/api/clients/detail", params={"key": rose})).json()["note"] == "Café sans sucre"
