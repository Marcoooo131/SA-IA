"""Veanio Autonome : remarquer, préparer, faire dans la limite choisie, revenir en arrière, tout tracer. Et la conversation qui suit son fil."""
from datetime import date, datetime, time, timezone
from time import monotonic
from zoneinfo import ZoneInfo

import asyncpg
import pytest

from conftest import next_open_day
from test_lots import _call, _pro, _t, _visit, said
from venio.modules import autonomy
from venio.modules.understand import remind, understand, without_when

WED, PARIS = date(2026, 12, 23), ZoneInfo("Europe/Paris")
PILOT = "/api/assistant/pilot"


@pytest.fixture
async def db(database):
    c = await asyncpg.connect(database["admin_url"])
    yield c
    await c.close()


async def _ask(pro, text, context=None):
    r = await pro.post("/api/assistant/ask", json={**said(text), "context": context})
    assert r.status_code == 200, r.text
    return r.json()


async def _cards(pro, kind=None):
    d = (await pro.get(PILOT)).json()
    return [i for i in d["initiatives"] if not kind or i["kind"] == kind]


async def _level(pro, key, level):
    assert (await pro.put(f"{PILOT}/levels", json={"key": key, "level": level})).status_code == 200


async def _book(pro, db, t, day=None, hour=None):
    """Un vrai rendez-vous, posé par l'agenda."""
    svc = (await pro.get("/api/settings/services")).json()[0]["id"]
    days = (await pro.get("/api/agenda/slots", params={"service_id": svc, "from": str(day or next_open_day(2)), "days": 1})).json()["days"][0]
    slot = next((s for s in days["slots"] if s["time"] == hour), days["slots"][0])
    res = str(await db.fetchval("SELECT id FROM resource WHERE tenant_id = $1 LIMIT 1", t))
    r = await pro.post("/api/agenda/bookings", json={"service_id": svc, "resource_id": res, "start": slot["start"], "client": {"first_name": "Yanis", "last_name": "Morel", "email": "yanis@exemple.fr"}})
    if r.status_code == 422:
        r = await pro.post("/api/agenda/bookings", json={"service_id": svc, "resource_id": res, "start": slot["start"], "first_name": "Yanis", "last_name": "Morel", "email": "yanis@exemple.fr"})
    assert r.status_code == 201, r.text
    return r.json()["created"][0]["id"], slot


async def _run_alone(db, t, hour=11):
    """Le passage du veilleur, à une heure de la journée où il a le droit d'agir."""
    now = datetime.combine(datetime.now(PARIS).date(), time(hour), PARIS).astimezone(timezone.utc)
    return await autonomy.watch(t, now)


# ------------------------------------------------------------------ comprendre

@pytest.mark.parametrize("text,kind,kept", [
    ("Veanio, organise ma journée", "organiser", "ma journée"), ("occupe-toi de ma journée", "organiser", "ma journée"),
    ("J'ai un rendez-vous qui vient d'être annulé, trouve quelqu'un pour récupérer ce créneau", "remplir", None),
    ("Retiens que je ne travaille pas le mercredi après-midi", "retenir", "je ne travaille pas le mercredi après-midi"),
    ("rappelle-moi ce que j'avais décidé concernant mon organisation", "memoire", None), ("Oublie que je ne travaille pas le mercredi", "oublier", None),
    ("qu'est-ce que j'ai à faire aujourd'hui", "taches", None), ("j'ai fini de commander du shampoing", "tache_faite", "commander du shampoing"),
    ("as-tu des idées ?", "idees", None), ("qu'as-tu fait aujourd'hui ?", "journal", None), ("mets-toi en pause", "pause", None), ("appelle Nora", "appeler", "Nora"),
    ("Quels clients dois-je rappeler ?", "repondre", None), ("Mets Nora jeudi à 14h", "rdv", None), ("Prépare un message pour les clients qui ne sont pas revenus", "groupe", None),
])
def test_new_orders_are_understood_without_breaking_the_old_ones(text, kind, kept):
    w = understand(text, WED)
    assert w.kind == kind and (kept is None or w.text == kept)


def test_task_title_loses_its_date():
    w = understand("Rappelle-moi d'appeler le comptable vendredi à 14h, c'est urgent", WED)
    assert (w.kind, w.day, w.at, w.urgent, without_when(w.text)) == ("tache", date(2026, 12, 25), time(14), True, "Appeler le comptable")


@pytest.mark.parametrize("raw,title,day,at", [
    ("Rappelle-moi demain de commander du shampoing", "Commander du shampoing", 24, None), ("Demain, rappelle-moi de commander du shampoing", "Commander du shampoing", 24, None),
    ("Demain rappelle-moi d'appeler Nora", "Appeler Nora", 24, None), ("Rappelle-moi vendredi à 14h d'appeler le comptable", "Appeler le comptable", 25, time(14)),
    ("Rappelle-moi ce soir de fermer la caisse", "Fermer la caisse", 23, None), ("Rappelle-moi dans deux jours de relancer le fournisseur", "Relancer le fournisseur", 25, None),
    ("Rappelle-moi dans une semaine de relancer le fournisseur", "Relancer le fournisseur", 30, None), ("Rappelle-moi demain matin à 9h qu'il faut appeler Nora", "Appeler Nora", 24, time(9)),
    ("Tu peux me rappeler demain de commander du shampoing ?", "Commander du shampoing", 24, None), ("Peux-tu me rappeler de commander du shampoing demain ?", "Commander du shampoing", 24, None),
    ("Fais-moi penser demain à commander du shampoing", "Commander du shampoing", 24, None), ("N'oublie pas demain de commander du shampoing", "Commander du shampoing", 24, None),
    ("Rappelle-moi demain : appeler Nora", "Appeler Nora", 24, None), ("Rappelle-moi : appeler Nora demain", "Appeler Nora", 24, None),
])
def test_a_reminder_is_understood_in_any_order(raw, title, day, at):
    w = understand(raw, WED)
    assert (w.kind, without_when(w.text), w.day, w.at) == ("tache", title, date(2026, 12, day), at)


@pytest.mark.parametrize("raw", ["Rappelle-moi le numéro de Nora", "Rappelle-moi le rendez-vous de Nora", "Rappelle Nora demain", "Rappelle-moi de quoi on a parlé", "Rappelle-moi d'où vient Nora", "Rappelle-moi ce que j'avais décidé", "N'oublie pas que je ne travaille pas le mercredi"])
def test_what_is_not_a_reminder_stays_so(raw):
    assert remind(raw) == raw and understand(raw, WED).kind != "tache"


def test_a_long_run_of_dates_stays_fast():
    from venio.modules import automations, missions
    start = monotonic()
    for raw in ("demain " * 140, "Rappelle-moi " + "demain , " * 110, "tous les lundis " * 60, "Rappelle-moi " + "à 14h " * 160, "demain" + " " * 900 + "x", "rappelle-moi demain" + " ," * 400):
        remind(raw[:1000]), understand(raw[:1000], WED), missions.recognise(raw[:1000]), automations.recognise(raw[:1000])
    assert monotonic() - start < 2


# ------------------------------------------------------------------ créneau libéré

async def test_freed_slot_is_offered_only_after_a_yes(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for name, days in (("Rita", -60), ("Nora", -40), ("Refus", -50)):
        await _visit(db, t, name, days, f"{name.lower()}@exemple.fr")
    await db.execute("INSERT INTO marketing_choice (tenant_id, channel, address, granted, source) VALUES ($1, 'email', 'refus@exemple.fr', false, 'lien_stop')", t)
    bid, _ = await _book(pro, db, t)
    assert await _cards(pro, "creneau") == []
    assert (await pro.patch(f"/api/bookings/{bid}", json={"status": "cancelled"})).status_code == 200
    before = await db.fetchval("SELECT count(*) FROM notification WHERE tenant_id = $1", t)
    [c] = await _cards(pro, "creneau")
    assert {m["name"] for m in c["messages"]} == {"Rita Test", "Nora Test"} and "Rendez-vous annulé : Yanis" in c["why"] and c["action"].startswith("E-mail à ")
    assert len(await _cards(pro, "creneau")) == 1 and await db.fetchval("SELECT count(*) FROM notification WHERE tenant_id = $1", t) == before   # regarder ne fait rien partir
    r = await pro.post(f"{PILOT}/initiatives/{c['id']}/confirm")
    assert r.status_code == 200 and "Rita" in r.json()["result"]
    sent = await db.fetch("SELECT to_address, body FROM notification WHERE tenant_id = $1 AND template_key = 'campaign'", t)
    assert {s["to_address"] for s in sent} == {"rita@exemple.fr", "nora@exemple.fr"} and all("Ne plus en recevoir" in s["body"] for s in sent)
    assert (await pro.post(f"{PILOT}/initiatives/{c['id']}/confirm")).status_code == 409   # jamais deux fois
    assert any("Rita" in (x["result"] or "") and not x["auto"] for x in (await pro.get(f"{PILOT}/journal")).json())


async def test_nothing_is_sent_when_the_slot_was_taken_meanwhile(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Rita", -60, "rita@exemple.fr")
    bid, slot = await _book(pro, db, t)
    await pro.patch(f"/api/bookings/{bid}", json={"status": "cancelled"})
    [c] = await _cards(pro, "creneau")
    await _book(pro, db, t, date.fromisoformat(slot["start"][:10]), slot["time"])
    r = await pro.post(f"{PILOT}/initiatives/{c['id']}/confirm")
    assert r.status_code == 409 and "rien envoyé" in r.json()["detail"]["message"]
    assert await db.fetchval("SELECT count(*) FROM notification WHERE tenant_id = $1 AND template_key = 'campaign'", t) == 0
    assert (await pro.get(f"{PILOT}/journal")).json()[0]["status"] == "failed"   # l'échec est dit, pas caché


async def test_nobody_gets_two_offers_in_two_weeks(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for i in range(2):
        await _visit(db, t, "Rita", -120 - i, "rita@exemple.fr")
    bid, _ = await _book(pro, db, t)
    await pro.patch(f"/api/bookings/{bid}", json={"status": "cancelled"})
    assert await _cards(pro, "relance") == []   # Rita est déjà dans la proposition du créneau
    [c] = await _cards(pro, "creneau")
    assert (await pro.post(f"{PILOT}/initiatives/{c['id']}/confirm")).status_code == 200
    assert await _cards(pro, "relance") == []
    d = next_open_day(4)
    assert "Je n'ai personne" in (await _ask(pro, f"Remplis le créneau du {d.day}/{d.month} à 11h"))["text"]


async def test_fill_a_slot_by_voice(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    assert "Je ne vois pas de créneau libéré" in (await _ask(pro, "Trouve quelqu'un pour ce créneau"))["text"]
    await _visit(db, t, "Rita", -60, "rita@exemple.fr")
    d = next_open_day(2)
    out = await _ask(pro, f"Remplis le créneau du {d.day}/{d.month} à 10h")
    assert out["actions"][0]["path"].startswith("pilot/initiatives/") and "Rita" in out["actions"][0]["summary"], out
    assert (await pro.post(f"/api/assistant/{out['actions'][0]['path']}/confirm")).status_code == 200


# ------------------------------------------------------------------ niveaux, seul, retour arrière

async def test_levels_are_the_only_ones_that_exist(client_factory, db):
    pro, _ = await _pro(client_factory)
    levels = {x["key"]: [c["level"] for c in x["choices"]] for x in (await pro.get(PILOT)).json()["levels"]}
    assert levels["creneau"] == [0, 1, 2, 3] and levels["bilan"] == [0, 1, 2, 3, 4] and levels["journee"] == [0, 1] and levels["brief"] == [0, 4]
    for bad in ({"key": "creneau", "level": 4}, {"key": "journee", "level": 3}, {"key": "virement", "level": 1}):
        assert (await pro.put(f"{PILOT}/levels", json=bad)).status_code == 422


async def test_past_bookings_are_closed_alone_only_when_allowed_and_can_be_undone(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for name in ("Rita", "Paul"):
        await _visit(db, t, name, -2, status="confirmed")
    status = lambda: db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1 AND status = 'completed'", t)   # noqa: E731
    assert await _run_alone(db, t) == 0 and await status() == 0   # niveau par défaut : demander
    await _level(pro, "bilan", 4)
    assert await _run_alone(db, t, hour=23) == 0 and await status() == 0   # jamais la nuit
    assert await _run_alone(db, t) == 1 and await status() == 2
    assert await _run_alone(db, t) == 0
    [row] = (await pro.get(f"{PILOT}/journal")).json()
    assert row["auto"] and row["undo"] and "2 rendez-vous" in row["result"]
    assert (await pro.post(f"{PILOT}/initiatives/{row['id']}/undo")).status_code == 200 and await status() == 0
    assert (await pro.post(f"{PILOT}/initiatives/{row['id']}/undo")).status_code == 409
    assert await db.fetchval("SELECT count(*) FROM audit_log WHERE tenant_id = $1 AND action IN ('autonomie.seul', 'autonomie.retour')", t) == 2


async def test_pause_and_lost_rights_stop_everything(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Rita", -2, status="confirmed")
    await _level(pro, "bilan", 4)
    assert "arrêté" in (await _ask(pro, "Mets-toi en pause"))["text"]
    assert await _run_alone(db, t) == 0 and await _cards(pro) == []
    await pro.put(f"{PILOT}/pause", json={"pause": False})
    await db.execute("UPDATE membership SET role = 'member' WHERE tenant_id = $1", t)   # la personne qui avait autorisé n'est plus responsable
    assert await _run_alone(db, t) == 0
    assert (await pro.put(f"{PILOT}/levels", json={"key": "bilan", "level": 4})).status_code == 403


async def test_unanswered_message_gets_one_answer_and_stays_to_handle(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await db.execute("INSERT INTO contact_request (tenant_id, kind, name, email, message, created_at) VALUES ($1, 'question', 'Nina Roy', 'nina@exemple.fr', 'Une place samedi ?', now() - interval '2 days')", t)
    await _level(pro, "reponse", 4)
    assert await _run_alone(db, t) == 1 and await _run_alone(db, t) == 0
    row = await db.fetchrow("SELECT to_address, body, template_key FROM notification WHERE tenant_id = $1 AND template_key = 'reply'", t)
    assert row["to_address"] == "nina@exemple.fr" and "Bonjour Nina" in row["body"]
    assert (await pro.get("/api/inbox")).json()["counts"]["a_traiter"] == 1   # sa question attend toujours une vraie réponse


async def test_other_company_sees_nothing(client_factory, db):
    one, slug = await _pro(client_factory)
    two, _ = await _pro(client_factory)
    await _visit(db, await _t(db, slug), "Rita", -2, status="confirmed")
    [c] = await _cards(one, "bilan")
    assert await _cards(two) == []
    for what in ("confirm", "undo"):
        assert (await two.post(f"{PILOT}/initiatives/{c['id']}/{what}")).status_code == 409
    note = (await one.post(f"{PILOT}/memory", json={"text": "Fermé le lundi"})).json()
    assert (await two.get(f"{PILOT}/memory")).json() == [] and (await two.put(f"{PILOT}/memory/{note['id']}", json={"text": "changé"})).status_code == 404


async def test_erased_client_disappears_from_proposals(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for i in range(2):
        client = await _visit(db, t, "Rita", -120 - i, "rita@exemple.fr")
    [c] = await _cards(pro, "relance")
    assert "Rita" in c["title"]
    assert (await pro.delete(f"/api/clients/{client}")).status_code == 200
    assert await db.fetchval("SELECT count(*) FROM veanio_initiative WHERE tenant_id = $1 AND kind = 'relance'", t) == 0


# ------------------------------------------------------------------ tâches, mémoire, journée

async def test_tasks_and_memory_by_voice(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    out = await _ask(pro, "Rappelle-moi de commander du shampoing demain")
    assert out["rows"][0]["title"] == "Commander du shampoing" and out["rows"][0]["sub"].startswith("Demain")
    assert "1 tâche" in (await _ask(pro, "Mes tâches"))["text"]
    await db.execute("UPDATE veanio_task SET due_on = current_date - 3 WHERE tenant_id = $1", t)
    [late] = await _cards(pro, "tache")
    assert (await pro.post(f"{PILOT}/initiatives/{late['id']}/confirm")).json()["undo"]
    assert await db.fetchval("SELECT due_on >= current_date - 1 FROM veanio_task WHERE tenant_id = $1", t)
    assert "coché" in (await _ask(pro, "J'ai fini de commander le shampoing"))["text"]
    assert "Aucun" in (await _ask(pro, "Mes tâches"))["text"] or "aucune tâche" in (await _ask(pro, "Mes tâches"))["text"]

    await _ask(pro, "Retiens que je ne travaille pas le mercredi après-midi")
    await _ask(pro, "Retiens que le fournisseur de couleur passe le mardi")
    out = await _ask(pro, "Qu'est-ce que tu sais sur mon fournisseur ?")
    assert [r["title"] for r in out["rows"]] == ["Le fournisseur de couleur passe le mardi"]
    assert (await _ask(pro, "Oublie que je ne travaille pas le mercredi"))["text"] == "C'est oublié."
    assert [m["text"] for m in (await pro.get(f"{PILOT}/memory")).json()] == ["Le fournisseur de couleur passe le mardi"]


async def test_day_is_organised_around_bookings(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    d = next_open_day(2)
    _, slot = await _book(pro, db, t, d, "10:00")
    await pro.post(f"{PILOT}/tasks", json={"title": "Appeler le comptable", "due_on": str(d), "urgent": True})
    out = await _ask(pro, f"Organise ma journée du {d.day}/{d.month}")
    titles = [r["title"] for r in out["rows"]]
    assert any("Yanis" in x for x in titles) and any("Appeler le comptable" in x for x in titles) and "1 rendez-vous" in out["text"], out
    booked, task = (next(x for x in titles if n in x)[:5] for n in ("Yanis", "comptable"))
    assert booked != task   # la tâche ne tombe pas sur le rendez-vous
    free = [(x[:5], x[-5:]) for x in titles if "Libre jusqu" in x]
    assert free and all(a < b for a, b in free) and not any(a < "10:00" < b for a, b in free), titles   # heures de Paris, hors du rendez-vous


async def test_proposals_come_after_the_plan(client_factory, db):
    pro, slug = await _pro(client_factory)
    await _visit(db, await _t(db, slug), "Rita", -2, status="confirmed")
    out = await _ask(pro, "Occupe-toi de ma journée")
    assert "On regarde ?" in out["text"] and not out["actions"]
    assert "plus tard" in (await _ask(pro, "non", out["context"]))["text"]
    assert (await _ask(pro, "oui", out["context"]))["actions"][0]["summary"].startswith("Marquer")


# ------------------------------------------------------------------ suivre une conversation

async def test_conversation_keeps_its_thread(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Noralie", -100, "noralie@exemple.fr")
    d = next_open_day(3)
    out = await _ask(pro, f"Mets Noralie le {d.day}/{d.month}")
    assert out["context"]["intent"] == "rdv" and len(out["context"]["times"]) >= 2, out
    pick = out["context"]["times"][0]
    out = await _ask(pro, "le premier", out["context"])
    assert pick in out["actions"][0]["summary"] and "Noralie" in out["actions"][0]["summary"]
    assert (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 200
    out = await _ask(pro, "Annule-le", out["context"])   # elle : la personne dont on vient de parler
    assert out["actions"][0]["summary"].startswith("Annuler le rendez-vous de Noralie")
    out = await _ask(pro, "Déplace Noralie")
    assert "À quel jour" in out["text"]
    e = next_open_day(5)
    out = await _ask(pro, f"le {e.day}/{e.month}", out["context"])
    out = await _ask(pro, f"{out['context']['times'][-1].replace(':', 'h')}", out["context"])
    assert out["actions"][0]["summary"].startswith("Déplacer le rendez-vous de Noralie")
    # Un contexte inventé ne donne accès à rien.
    r = await _ask(pro, "Annule-le", {"client_id": "00000000-0000-0000-0000-000000000000", "booking_id": "00000000-0000-0000-0000-000000000000"})
    assert not r["actions"]


async def test_calls_are_one_touch_away(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Noralie", -100, phone="06 39 98 11 22")
    assert (await _ask(pro, "Appelle Noralie"))["rows"][0]["href"] == "tel:+33639981122"
    await _call(db, t, "+33639980009")
    out = await _ask(pro, "Appelle-moi les trois derniers clients qui ont demandé un devis")
    assert "ne gère pas encore les devis" in out["text"] and out["rows"][0]["href"] == "tel:+33639980009"
