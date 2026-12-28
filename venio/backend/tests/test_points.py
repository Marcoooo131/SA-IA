# ruff: noqa: F811
"""Huit points : horaires exceptionnels, fichiers et filtres des fiches, campagnes programmées, accueil au choix, assistant gratuit."""
import io
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest
from PIL import Image

from conftest import next_open_day
from test_lots import _pro, _t, _visit, db, paid, said  # noqa: F401
from venio.brain import adapters
from venio.config import get_settings
from venio.modules import assistant, campaigns
from venio.modules.understand import understand

PARIS = ZoneInfo("Europe/Paris")
WED = date(2026, 12, 23)


# ------------------------------------------------------------------ comprendre sans IA

@pytest.mark.parametrize("text,kind,day,at,names", [
    ("Combien de rendez-vous ai-je aujourd'hui ?", "jour", WED, None, []),
    ("Quels clients dois-je rappeler ?", "repondre", None, None, []),
    ("Quels sont mes créneaux disponibles demain ?", "libres", WED + timedelta(days=1), None, []),
    ("Quels clients ne sont pas revenus depuis trois mois ?", "relances", None, None, []),
    ("Combien de rendez-vous ont été annulés cette semaine ?", "annulations", date(2026, 12, 21), None, []),
    ("Prépare un message pour les clients qui ne sont pas revenus depuis longtemps.", "groupe", None, None, []),
    ("Quels sont les résultats de mon établissement ce mois-ci ?", "chiffres", date(2026, 12, 1), None, []),
    ("Crée un rendez-vous avec ce client demain à 14 h.", "rdv", WED + timedelta(days=1), time(14), []),
    ("prends rdv pour nora jeudi 9h30", "rdv", WED + timedelta(days=1), time(9, 30), ["nora"]),
    ("Annule le rendez-vous de Paul", "annuler", None, None, ["Paul"]),
    ("Décale Nora à vendredi 16h", "deplacer", WED + timedelta(days=2), time(16), ["Nora"]),
    ("Quel temps fait-il ?", "inconnu", None, None, []),
    # Dit à voix haute : par son nom, avec des heures parlées.
    ("Fais-moi mon brief", "brief", None, None, []),
    ("Veanio quoi de neuf aujourd'hui", "brief", WED, None, []),
    ("Véanio, mets Nora jeudi à 9 heures et demie", "rdv", WED + timedelta(days=1), time(9, 30), ["Nora"]),
    ("dis Vianio décale Nora à vendredi 3 heures de l'après-midi", "deplacer", WED + timedelta(days=2), time(15), ["Nora"]),
    ("mets Nora demain à 11h moins le quart", "rdv", WED + timedelta(days=1), time(10, 45), ["Nora"]),
    ("Mets Vivian demain à midi", "rdv", WED + timedelta(days=1), time(12), ["Vivian"]),
])
def test_understands_plain_french(text, kind, day, at, names):
    w = understand(text, WED, ["Coupe homme", "Couleur"])
    assert (w.kind, w.day, w.at, w.names) == (kind, day, at, names)


def test_dictated_text_is_kept_word_for_word():
    w = understand("Écris à Nora : Votre commande est arrivée, annule tout ?", WED)
    assert (w.kind, w.names, w.text) == ("ecrire", ["Nora"], "Votre commande est arrivée, annule tout ?")


@pytest.mark.parametrize("text,body", [
    ("Dis à Nora que j'ai dix minutes de retard", "J'ai dix minutes de retard."),
    ("écris à Nora pour lui dire que son rendez-vous est confirmé", "Votre rendez-vous est confirmé."),
    ("Veanio envoie un SMS à Nora qu'on est ouvert lundi", "On est ouvert lundi."),
    ("Préviens Nora que sa couleur est arrivée !", "Votre couleur est arrivée !"),
])
def test_message_told_aloud_needs_no_colon(text, body):
    w = understand(text, WED)
    assert (w.kind, w.names, w.text) == ("ecrire", ["Nora"], body)


def test_a_question_is_not_a_message():
    assert understand("Dis-moi qui attend une réponse", WED).kind == "repondre"


async def test_daily_brief(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    empty = (await pro.post("/api/assistant/quick", json={"key": "brief"})).json()
    assert empty["text"] == "Aucun rendez-vous aujourd'hui. Personne n'attend de réponse." and empty["rows"] == []
    await _visit(db, t, "Rita", -120, "rita@exemple.fr")
    out = (await pro.post("/api/assistant/ask", json=said("Veanio, fais-moi mon brief"))).json()
    assert out["rows"][0]["title"] == "1 client à relancer" and out["speech"].endswith("Et 1 client à relancer.") and out["suggestions"] and not out["actions"]


async def test_brief_names_who_comes_next(monkeypatch):
    async def day(auth, t, jour=None, **_):
        return {"rendez_vous": [{"id": str(i), "heure": h, "client": c, "prestation": "Coupe", "avec": "Sarah", "statut": "confirmed"} for i, (h, c) in enumerate((("--:--", "Karim H."), ("23:59", "Paul G."), ("23:59", "Nora B."))   # le premier est déjà passé, à toute heure
                                )]}

    async def nothing(*a, **k):
        return {"counts": {"a_traiter": 0}, "items": [], "total": 0, "clients": []}
    monkeypatch.setattr(assistant, "day_bookings", day)
    monkeypatch.setattr(assistant.inbox, "list_items", nothing)
    monkeypatch.setattr(assistant.clients, "list_clients", nothing)
    out = await assistant.brief(None, {"timezone": "Europe/Paris"})
    assert out["text"].startswith("2 rendez-vous encore aujourd'hui, le prochain à 23:59 avec Paul.") and "Ensuite, Nora à 23:59." in out["speech"]


async def test_free_assistant_books_only_after_confirmation(client_factory, db, monkeypatch):
    async def never(*a, **k):
        raise AssertionError("aucun appel extérieur sans accord")
    monkeypatch.setattr(adapters, "_post", never)
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Noralie", -100, "noralie@exemple.fr", "06 39 98 11 22")
    ask = lambda text, **k: pro.post("/api/assistant/ask", json={**said(text), **k})  # noqa: E731
    svc = (await pro.get("/api/settings/services")).json()[0]["id"]
    d = (await pro.get("/api/agenda/slots", params={"service_id": svc, "from": str(next_open_day(4)), "days": 1})).json()["days"][0]
    day, hour = date.fromisoformat(d["date"]), d["slots"][2]["time"]
    out = (await ask(f"Mets Noralie le {day.day}/{day.month} à {hour.replace(':', 'h')}")).json()
    assert len(out["actions"]) == 1 and "Noralie Test" in out["actions"][0]["summary"], out
    before = await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1 AND status = 'confirmed'", t)
    href = (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).json()["href"]
    assert await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1 AND status = 'confirmed'", t) == before + 1
    # la même heure n'est plus libre : d'autres heures sont proposées, sans carte
    again = (await ask(f"Mets Noralie le {day.day}/{day.month} à {hour.replace(':', 'h')}")).json()
    assert not again["actions"] and "n'est pas possible" in again["text"]
    out = (await ask("Annule le rendez-vous de Noralie")).json()
    assert await db.fetchval("SELECT status FROM booking WHERE id = $1::uuid", href.split("=")[1]) == "confirmed"
    await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")
    assert await db.fetchval("SELECT status FROM booking WHERE id = $1::uuid", href.split("=")[1]) == "cancelled"
    assert (await pro.get("/api/assistant")).json()["used"] == 0   # gratuit : jamais décompté


async def test_assistant_knows_the_open_card(client_factory, db):
    pro, slug = await _pro(client_factory)
    other, _ = await _pro(client_factory)
    t = await _t(db, slug)
    for days in (-90, -60, -30):
        key = str(await _visit(db, t, "Maelys", days, "maelys@exemple.fr", "0639981133"))
    await _visit(db, t, "Paul", -20, "paul.a@exemple.fr")
    await _visit(db, t, "Paul", -10, "paul.b@exemple.fr", "0639981199")
    out = (await pro.post("/api/assistant/quick", json={"key": "client_resume", "client_id": key})).json()
    assert "3 visites" in out["text"] and any("30 jours" in r["title"] for r in out["rows"])
    out = (await pro.post("/api/assistant/ask", json={**said("Prépare-lui un message"), "client_id": key})).json()
    assert "Maelys" in out["actions"][0]["summary"] and out["actions"][0]["summary"].startswith("E-mail")   # l'e-mail d'abord : gratuit
    out = (await pro.post("/api/assistant/ask", json=said("Écris à Paul"))).json()
    assert not out["actions"] and len(out["rows"]) == 2   # deux Paul : on ne choisit pas à sa place
    assert (await other.post("/api/assistant/quick", json={"key": "client_resume", "client_id": key})).status_code == 404
    assert "pas trouvé" in (await other.post("/api/assistant/ask", json=said("Qui est Maelys ?"))).json()["text"]
    seen = (await pro.get("/api/assistant/history")).json()
    assert [h["question"] for h in seen][:3] == ["Écris à Paul", "Prépare-lui un message", "Que dois-je savoir ?"] and seen[1]["actions"][0]["state"] == "pending"
    assert [h["question"] for h in (await other.get("/api/assistant/history")).json()] == ["Qui est Maelys ?"]   # seulement sa propre demande
    await pro.delete(f"/api/clients/{key}")   # effacement : l'historique ne garde rien de cette personne
    assert all("Maelys" not in str(h) for h in (await pro.get("/api/assistant/history")).json())
    await pro.delete("/api/assistant/history")
    assert (await pro.get("/api/assistant/history")).json() == []


# ------------------------------------------------------------------ horaires exceptionnels

def _sunday() -> date:
    d = datetime.now(PARIS).date() + timedelta(days=3)
    return d + timedelta(days=(6 - d.weekday()) % 7)


async def test_special_hours_open_and_shorten_a_day(client_factory, db):
    pro, slug = await _pro(client_factory)
    svc = (await pro.get("/api/settings/services")).json()[0]["id"]
    sunday, usual = _sunday(), next_open_day(5)
    async def slots(d):
        days = (await pro.get("/api/agenda/slots", params={"service_id": svc, "from": str(d), "days": 1})).json()["days"]
        return [s["time"] for s in days[0]["slots"]] if days else []
    assert await slots(sunday) == []
    assert (await pro.post("/api/settings/special-days", json={"day": str(sunday), "ranges": [{"start": "10:00", "end": "12:00"}], "note": "Marché de Noël"})).status_code == 201
    got = await slots(sunday)
    assert got and got[0] == "10:00" and max(got) < "12:00"
    full = await slots(usual)
    await pro.post("/api/settings/special-days", json={"day": str(usual), "ranges": [{"start": full[0], "end": "23:00"}]})
    await pro.post("/api/settings/special-days", json={"day": str(usual), "ranges": [{"start": "14:00", "end": "16:00"}]})   # remplace, n'ajoute pas
    assert min(await slots(usual)) == "14:00"
    listed = (await pro.get("/api/settings/special-days")).json()
    assert len(listed) == 2 and {x["note"] for x in listed} == {"Marché de Noël", None}
    a = (await pro.get("/api/agenda", params={"from": str(sunday), "to": str(sunday)})).json()
    assert a["resources"][0]["special"] == [{"day": str(sunday), "start": "10:00", "end": "12:00"}]
    # placement par le pro : dans la plage, sans avertissement ; en dehors, prévenu
    rid = a["resources"][0]["id"]
    at = lambda h: datetime.combine(sunday, time(h), PARIS).isoformat()  # noqa: E731
    body = {"service_id": svc, "resource_id": rid, "first_name": "Zoe", "notify": False}
    assert (await pro.post("/api/agenda/bookings", json={**body, "start": at(10)})).status_code == 201
    assert (await pro.post("/api/agenda/bookings", json={**body, "start": at(18)})).status_code == 409
    await pro.delete(f"/api/settings/special-days/{sunday}")
    assert await slots(sunday) == []


async def test_special_hours_validation_and_isolation(client_factory):
    one, _ = await _pro(client_factory)
    two, _ = await _pro(client_factory)
    d = str(_sunday())
    bad = [{"day": d, "ranges": [{"start": "12:00", "end": "10:00"}]}, {"day": d, "ranges": [{"start": "09:00", "end": "12:00"}, {"start": "11:00", "end": "13:00"}]},
           {"day": "2020-01-01", "ranges": [{"start": "09:00", "end": "12:00"}]}, {"day": d, "ranges": []}]
    for b in bad:
        assert (await one.post("/api/settings/special-days", json=b)).status_code == 422
    rid = (await one.get("/api/settings/resources")).json()[0]["id"]
    assert (await two.post("/api/settings/special-days", json={"resource_id": rid, "day": d, "ranges": [{"start": "09:00", "end": "12:00"}]})).status_code == 404
    await one.post("/api/settings/special-days", json={"day": d, "ranges": [{"start": "09:00", "end": "12:00"}]})
    assert (await two.get("/api/settings/special-days")).json() == []


async def test_one_person_overrides_the_team(client_factory):
    from venio.db import tx
    from venio.modules import hours
    pro, slug = await _pro(client_factory)
    await pro.post("/api/team", json={"name": "Lina Petit"})
    people = (await pro.get("/api/settings/resources")).json()
    d = _sunday()
    await pro.post("/api/settings/special-days", json={"day": str(d), "ranges": [{"start": "09:00", "end": "12:00"}]})
    await pro.post("/api/settings/special-days", json={"day": str(d), "resource_id": people[1]["id"], "ranges": [{"start": "14:00", "end": "15:00"}]})
    from uuid import UUID
    async with tx(public_slug=slug) as conn:
        from venio.db import fetch_one
        tid = (await fetch_one(conn, "SELECT id FROM tenant WHERE slug = :s", s=slug))["id"]
    async with tx(tenant_id=tid) as conn:
        got = await hours.special(conn, [UUID(p["id"]) for p in people], d, d)
    assert [got[UUID(p["id"])][d][0][0].hour for p in people] == [9, 14]


# ------------------------------------------------------------------ fiche client

def _photo() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (60, 40), "#f28c28").save(out, "JPEG")
    return out.getvalue()


async def test_client_files(client_factory, db):
    pro, slug = await _pro(client_factory)
    other, _ = await _pro(client_factory)
    t = await _t(db, slug)
    key, second = str(await _visit(db, t, "Iris", -30, "iris@exemple.fr")), str(await _visit(db, t, "Iris", -20, None, "0639984455"))
    up = lambda c, k, data, mime: c.post(f"/api/clients/{k}/files", files={"file": ("avant.jpg", data, mime)})  # noqa: E731
    r = await up(pro, key, _photo(), "image/jpeg")
    assert r.status_code == 201
    fid = r.json()["id"]
    assert (await up(pro, key, b"<script>", "text/html")).status_code == 422 and (await up(pro, key, b"faux", "image/png")).status_code == 422
    assert (await up(other, key, _photo(), "image/jpeg")).status_code == 404 and (await other.get(f"/api/files/{fid}")).status_code == 404
    assert (await other.delete(f"/api/clients/{key}/files/{fid}")).status_code == 404
    got = await pro.get(f"/api/files/{fid}")
    assert got.headers["content-type"] == "image/jpeg" and "sandbox" in got.headers["content-security-policy"]
    # la photo suit la fusion puis l'annulation de la fusion
    m = (await pro.post("/api/clients/merge", json={"keep": second, "drop": key})).json()
    assert [f["id"] for f in (await pro.get("/api/clients/detail", params={"key": second})).json()["files"]] == [fid]
    back = (await pro.post(f"/api/clients/merges/{m['merge_id']}/undo")).json()["key"]
    assert (await pro.get("/api/clients/detail", params={"key": second})).json()["files"] == []
    assert len((await pro.get("/api/clients/detail", params={"key": back})).json()["files"]) == 1
    assert (await pro.delete(f"/api/clients/{back}")).json()["files"] == 1 and not await db.fetchval("SELECT count(*) FROM file_object WHERE id = $1::uuid", fid)


async def test_client_filters(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    a = str(await _visit(db, t, "Alba", -120, "alba@exemple.fr"))
    services = (await pro.get("/api/clients/filters")).json()["services"]
    first = await db.fetchval("SELECT id::text FROM service WHERE tenant_id = $1 ORDER BY created_at LIMIT 1", t)
    found = await pro.get("/api/clients", params={"prestation": first})
    assert [c["key"] for c in found.json()["clients"]] == [a]
    empty = next(s["id"] for s in services if s["id"] != first)
    assert (await pro.get("/api/clients", params={"prestation": empty})).json()["clients"] == []


# ------------------------------------------------------------------ campagnes programmées, accueil

async def test_scheduled_campaign(client_factory, db, paid, monkeypatch):
    monkeypatch.setattr(get_settings(), "campaigns_open", True)
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Alba", -120, "alba@exemple.fr", "0639985566")
    later = datetime.now(timezone.utc) + timedelta(days=5)
    body = {"channel": "sms", "segment": "inactifs", "body": "Bonjour {prenom}, à bientôt : {lien}", "when": later.isoformat()}
    for bad in (datetime.now(timezone.utc) - timedelta(days=1), datetime.now(timezone.utc) + timedelta(days=90)):
        assert (await pro.post("/api/campaigns/preview", json={**body, "when": bad.isoformat()})).status_code == 422
    p = (await pro.post("/api/campaigns/preview", json=body)).json()
    assert datetime.fromisoformat(p["when"]) >= later - timedelta(seconds=1)
    out = (await pro.post("/api/campaigns/send", json={**body, "expected": 1})).json()
    row = await db.fetchrow("SELECT n.status, n.scheduled_for, j.run_at FROM notification n JOIN job j ON j.ref_id = n.id WHERE n.tenant_id = $1 AND n.template_key = 'campaign'", t)
    local = row["scheduled_for"].astimezone(PARIS)
    assert row["status"] == "scheduled" and row["run_at"] == row["scheduled_for"] >= later - timedelta(seconds=1) and 10 <= local.hour < 19 and local.isoweekday() != 7
    used = "SELECT coalesce(sum(value), 0) FROM usage_counter WHERE tenant_id = $1 AND key = 'sms_credits'"
    assert await db.fetchval(used, t) >= 1
    # la personne refuse avant l'envoi : rien ne part et le crédit est rendu
    code = campaigns.stop_code(slug, "sms", "+33639985566")
    assert (await client_factory().post(f"/api/public/refus/{slug}/{code}", json={"stop": True})).status_code == 200
    assert await db.fetchval("SELECT status FROM notification WHERE tenant_id = $1 AND template_key = 'campaign'", t) == "cancelled"
    assert await db.fetchval(used, t) == 0
    assert (await pro.post(f"/api/campaigns/{out['id']}/cancel")).json()["cancelled"] == 0


async def test_home_is_personal(client_factory, db):
    pro, slug = await _pro(client_factory)
    assert (await pro.get("/api/dashboard")).json()["home"] == {}
    r = await pro.put("/api/dashboard/home", json={"stats": ["to_answer", "coming", "inconnu"], "hidden": ["formulaire"], "shortcuts": ["/app/clients", "/app/parametres?onglet=horaires"]})
    assert r.status_code == 200
    d = (await pro.get("/api/dashboard")).json()
    assert d["home"] == {"stats": ["to_answer", "coming"], "hidden": ["formulaire"], "shortcuts": ["/app/clients", "/app/parametres?onglet=horaires"]} and "to_answer" in d["counts"]
    for bad in ("https://exemple.fr", "//exemple.fr", "javascript:alert(1)", "/crm"):
        assert (await pro.put("/api/dashboard/home", json={"stats": [], "hidden": [], "shortcuts": [bad]})).status_code == 422


def test_absence_length_is_understood():
    from venio.modules.understand import find_away, plain
    assert find_away(plain("Qui n'est pas revenu depuis 2 mois ?")) == (60, "2 mois")
    assert find_away(plain("Clients absents depuis plus de six semaines")) == (42, "6 semaines")
    assert find_away(plain("pas venus depuis un an")) == (365, "1 an")
    assert find_away(plain("pas revenus depuis longtemps")) is None


def test_booby_trapped_images_are_refused():
    """Quelques kilo-octets qui deviendraient des centaines de mégaoctets une fois ouverts, et un format non prévu."""
    from venio import storage
    big, tiff = io.BytesIO(), io.BytesIO()
    Image.new("1", (9000, 9000)).save(big, "PNG")
    Image.new("RGB", (10, 10)).save(tiff, "TIFF")
    assert len(big.getvalue()) < 100_000
    for data in (big.getvalue(), tiff.getvalue()):
        with pytest.raises(storage.StorageError):
            storage.sanitize(data, "image/png")
