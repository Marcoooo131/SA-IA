"""Lots 2 à 7 : boîte unique, modèles, campagnes, assistant, droits, établissements, agendas extérieurs, double vérification."""
import base64
import json
from datetime import datetime, timedelta, timezone

import asyncpg
import pytest

from conftest import next_open_day, signup
from venio.brain import adapters
from venio.brain import router as brain
from venio.config import get_settings
from venio.modules import calendars, campaigns, notifications, organisation, second_factor


async def _pro(client_factory):
    pro = client_factory()
    await signup(pro)
    p = (await pro.get("/api/settings/profile")).json()
    return pro, p["slug"]


@pytest.fixture
async def db(database):
    c = await asyncpg.connect(database["admin_url"])
    yield c
    await c.close()


@pytest.fixture
def paid(monkeypatch):
    monkeypatch.setattr(get_settings(), "paid_sending_enabled", True)


async def _t(db, slug):
    return await db.fetchval("SELECT id FROM tenant WHERE slug = $1", slug)


async def _call(db, t, number, minutes=5, decision="not_sent"):
    line = await db.fetchval("SELECT id FROM telephony_line WHERE tenant_id = $1", t) or await db.fetchval(
        "INSERT INTO telephony_line (tenant_id, label, mode, provider) VALUES ($1, 'Test', 'simulator', 'simulator') RETURNING id", t)
    call = await db.fetchval("INSERT INTO call (tenant_id, line_id, provider, provider_call_id, from_number, outcome, started_at) VALUES ($1, $2, 'simulator', gen_random_uuid()::text, $3, 'missed',"
                             " now() - make_interval(mins => $4)) RETURNING id", t, line, number, minutes)
    return await db.fetchval("INSERT INTO missed_call_recovery (tenant_id, call_id, from_number, decision, created_at) VALUES ($1, $2, $3, $4, now() - make_interval(mins => $5)) RETURNING id",
                             t, call, number, decision, minutes)


async def _visit(db, t, first, days, email=None, phone=None, status="completed"):
    c = await db.fetchrow("INSERT INTO contact (tenant_id, first_name, last_name, email, phone) VALUES ($1, $2, 'Test', $3, $4) RETURNING id, client_id", t, first, email, phone)
    svc = await db.fetchval("SELECT id FROM service WHERE tenant_id = $1 ORDER BY created_at LIMIT 1", t)
    res = await db.fetchval("SELECT id FROM resource WHERE tenant_id = $1 LIMIT 1", t)
    cf = await db.fetchval("INSERT INTO case_file (tenant_id, contact_id, service_id, status) VALUES ($1, $2, $3, 'done') RETURNING id", t, c["id"], svc)
    n = await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1", t)
    s = datetime.now(timezone.utc) + timedelta(days=days, minutes=40 * n)
    await db.execute("INSERT INTO booking (tenant_id, case_file_id, service_id, resource_id, starts_at, ends_at, time_range, status) VALUES ($1, $2, $3, $4, $5, $6, tstzrange($5, $6), $7)",
                     t, cf, svc, res, s, s + timedelta(minutes=30), status)
    return c["client_id"]


# ------------------------------------------------------------------ boîte unique

async def test_inbox_groups_calls_and_follows_stages(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for m in (50, 30, 10):
        await _call(db, t, "+33611000001", m)
    await db.execute("INSERT INTO contact_request (tenant_id, kind, name, email, message) VALUES ($1, 'question', 'Nina', 'nina@exemple.fr', 'Bonjour ?')", t)
    box = (await pro.get("/api/inbox")).json()
    assert box["counts"]["a_traiter"] == 2 and {i["title"] for i in box["items"]} == {"3 appels manqués", "Question"}
    call, msg = (next(i for i in box["items"] if i["source"] == s)["id"] for s in ("appel", "question"))
    me = box["me"]
    assert (await pro.patch(f"/api/inbox/{call}", json={"assignee_id": me, "stage": "a_rappeler"})).status_code == 200
    assert (await pro.get("/api/inbox", params={"vue": "a_moi"})).json()["items"][0]["id"] == call
    assert (await pro.patch(f"/api/inbox/{call}", json={"stage": "sans_suite"})).status_code == 200
    assert await db.fetchval("SELECT count(*) FROM missed_call_recovery WHERE tenant_id = $1 AND handled_at IS NULL", t) == 0   # les 3 appels avancent ensemble
    # Réponse par e-mail : envoyée, tracée, étape « contacté ».
    assert (await pro.post(f"/api/inbox/{msg}/reply", json={"channel": "email", "body": "Oui, bien sûr."})).status_code == 201
    d = (await pro.get(f"/api/inbox/{msg}")).json()
    assert d["stage"] == "contacte" and [e["text"] for e in d["events"]] == ["Bonjour ?", "Oui, bien sûr."]
    assert await db.fetchval("SELECT status FROM contact_request WHERE tenant_id = $1", t) == "handled"   # l'ancien écran voit la même chose
    n = await db.fetchrow("SELECT to_address, subject, body FROM notification WHERE tenant_id = $1 AND template_key = 'reply'", t)
    assert n["to_address"] == "nina@exemple.fr" and "Réponse de" in n["subject"] and "Oui, bien sûr." in n["body"]
    await notifications.run_due_jobs(2000)   # la base de test est partagée : les envois des autres essais passent avant
    assert (await pro.get(f"/api/inbox/{msg}")).json()["events"][-1]["state"] == "logged"
    # Dans l'autre sens : l'ancien bouton « traité / à traiter » fait bouger l'étape.
    req = msg[2:]
    await pro.patch(f"/api/requests/{req}", json={"status": "new"})
    assert (await pro.get(f"/api/inbox/{msg}")).json()["stage"] == "nouveau"
    # Un inconnu devient client seulement sur demande.
    assert (await pro.get(f"/api/inbox/{call}")).json()["client"] is None
    assert (await pro.post(f"/api/inbox/{call}/client", json={"first_name": "Yann"})).status_code == 201
    assert (await pro.get(f"/api/inbox/{call}")).json()["client"]["first_name"] == "Yann"


async def test_inbox_is_isolated(client_factory, db):
    one, slug = await _pro(client_factory)
    two, _ = await _pro(client_factory)
    ref = await _call(db, await _t(db, slug), "+33611000002")
    assert (await two.get(f"/api/inbox/a-{ref}")).status_code == 404
    assert (await two.patch(f"/api/inbox/a-{ref}", json={"stage": "rdv"})).status_code == 404
    assert (await two.post(f"/api/inbox/a-{ref}/reply", json={"channel": "note", "body": "x"})).status_code == 404
    assert (await one.get("/api/inbox/n-importe-quoi")).status_code == 404


async def test_sms_reply_uses_credits_and_respects_refusal(client_factory, db, paid):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    ref = await _call(db, t, "+33611000003")
    assert (await pro.post(f"/api/inbox/a-{ref}/reply", json={"channel": "sms", "body": "Je vous rappelle."})).status_code == 201
    assert await db.fetchval("SELECT value FROM usage_counter WHERE tenant_id = $1 AND key = 'sms_credits'", t) == 1
    await db.execute("INSERT INTO phone_exclusion (tenant_id, number, kind) VALUES ($1, '+33611000003', 'opt_out')", t)
    r = await pro.post(f"/api/inbox/a-{ref}/reply", json={"channel": "sms", "body": "Encore moi"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "sms_stopped"


# ------------------------------------------------------------------ modèles

async def test_custom_template_is_used_and_keeps_the_link(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    assert (await pro.put("/api/templates/client_confirmation", json={"body": "Coucou {prenom} ! À {date} pour {prestation}."})).status_code == 200
    assert (await pro.put("/api/templates/client_confirmation", json={"body": "Coucou {prénomm}"})).status_code == 422
    assert (await pro.put("/api/templates/inconnu", json={"body": "x"})).status_code == 404
    svc, res = (await pro.get("/api/settings/services")).json()[0], (await pro.get("/api/settings/resources")).json()[0]
    day = next_open_day(5)
    start = (await pro.get("/api/agenda/slots", params={"service_id": svc["id"], "from": str(day), "days": 5})).json()["days"][0]["slots"][0]["start"]
    assert (await pro.post("/api/agenda/bookings", json={"service_id": svc["id"], "resource_id": res["id"], "start": start, "first_name": "Ana", "email": "ana@exemple.fr"})).status_code == 201
    n = await db.fetchrow("SELECT * FROM notification WHERE tenant_id = $1 AND template_key = 'client_confirmation'", t)
    from venio.db import tx
    async with tx(tenant_id=t) as conn:
        subject, body = notifications.render("client_confirmation", await notifications._context(conn, dict(n)))
    assert body.startswith("Coucou Ana ! À ") and "/rdv/" in body and subject.startswith("Rendez-vous confirmé")
    assert (await pro.delete("/api/templates/client_confirmation")).status_code == 200
    assert (await pro.get("/api/templates")).json()["items"][0]["changed"] is False
    assert (await pro.post("/api/templates/replies", json={"title": "Merci", "body": "Merci {prenom}"})).status_code == 201
    assert len((await pro.get("/api/templates")).json()["replies"]) == 3


# ------------------------------------------------------------------ campagnes

async def test_campaign_respects_every_rule(client_factory, db, monkeypatch):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for i, first in enumerate(("Ada", "Bea", "Cleo", "Dina")):
        await _visit(db, t, first, -200 + i, f"{first.lower()}@exemple.fr")
    await _visit(db, t, "Eva", -190)                                        # aucune coordonnée
    await db.execute("INSERT INTO contact (tenant_id, first_name, email) VALUES ($1, 'Jamais', 'jamais@exemple.fr')", t)   # jamais venue
    body = {"channel": "email", "segment": "inactifs", "subject": "Vous nous manquez", "body": "Bonjour {prenom}, revenez !"}
    p = (await pro.post("/api/campaigns/preview", json=body)).json()
    assert p["recipients"] == 4 and p["excluded"]["sans_coordonnee"] == 1 and "/s/" in p["text"]
    r = await pro.post("/api/campaigns/send", json={**body, "expected": 4})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "campaigns_closed"   # fermé tant que Veanio n'a pas ouvert
    monkeypatch.setattr(get_settings(), "campaigns_open", True)
    # Bea refuse par le lien.
    code = campaigns.stop_code(slug, "email", "bea@exemple.fr")
    visitor = client_factory()
    assert (await visitor.get(f"/api/public/refus/{slug}/{code}")).json()["stopped"] is False
    assert (await visitor.post(f"/api/public/refus/{slug}/{code}", json={"stop": True})).json() == {"stopped": True}
    assert (await visitor.post(f"/api/public/refus/{slug}/{code[:-1]}{'y' if code[-1] == 'x' else 'x'}", json={"stop": True})).status_code == 404
    assert (await pro.post("/api/campaigns/send", json={**body, "expected": 4})).status_code == 409   # le groupe a changé
    assert (await pro.post("/api/campaigns/send", json={**body, "expected": 3})).status_code == 201
    sent = [r["to_address"] for r in await db.fetch("SELECT to_address FROM notification WHERE tenant_id = $1 AND template_key = 'campaign' ORDER BY 1", t)]
    assert sent == ["ada@exemple.fr", "cleo@exemple.fr", "dina@exemple.fr"]
    assert (await pro.post("/api/campaigns/preview", json=body)).json()["recipients"] == 0   # pas deux fois en 14 jours
    # Résultat : un rendez-vous pris après l'envoi.
    await notifications.run_due_jobs(50)
    await _visit(db, t, "Ada", 5, "ada@exemple.fr", status="confirmed")
    c = (await pro.get("/api/campaigns")).json()["campaigns"][0]
    assert c["recipients"] == 3 and c["result"]["bookings"] == 1 and c["result"]["clients"] == 1


async def test_sms_campaign_window_and_code(client_factory, db, paid, monkeypatch):
    monkeypatch.setattr(get_settings(), "campaigns_open", True)
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Lou", -150, None, "06 12 12 12 12")
    body = {"channel": "sms", "segment": "tous", "body": "Bonjour {prenom}, à bientôt : {lien}"}
    p = (await pro.post("/api/campaigns/preview", json=body)).json()
    assert p["recipients"] == 1 and p["credits"] == p["segments"] >= 1
    r = (await pro.post("/api/campaigns/send", json={**body, "expected": 1})).json()
    local = datetime.fromisoformat(r["scheduled_for"]).astimezone(__import__("zoneinfo").ZoneInfo("Europe/Paris"))
    assert 10 <= local.hour < 19 and local.isoweekday() != 7
    assert campaigns.read_code(slug, campaigns.stop_code(slug, "sms", "+33612121212")) == ("sms", "+33612121212")
    assert campaigns.read_code("autre", campaigns.stop_code(slug, "sms", "+33612121212")) is None
    used = await db.fetchval("SELECT value FROM usage_counter WHERE tenant_id = $1 AND key = 'sms_credits'", t)
    assert used == p["credits"]
    if await db.fetchval("SELECT status FROM notification WHERE tenant_id = $1 AND template_key = 'campaign'", t) == "scheduled":
        assert (await pro.post(f"/api/campaigns/{r['id']}/cancel")).json() == {"cancelled": 1}
        assert await db.fetchval("SELECT value FROM usage_counter WHERE tenant_id = $1 AND key = 'sms_credits'", t) == 0   # crédits rendus


def test_sms_window_skips_sundays_holidays_and_nights():
    def at(*a):
        return campaigns.next_window(datetime(*a, tzinfo=timezone.utc), "Europe/Paris", "FR").astimezone(__import__("zoneinfo").ZoneInfo("Europe/Paris"))
    assert at(2026, 12, 23, 20, 0).isoformat()[:16] == "2026-12-24T10:00"
    assert at(2026, 12, 24, 20, 0).isoformat()[:16] == "2026-12-26T10:00"   # Noël
    assert at(2026, 12, 26, 20, 0).isoformat()[:16] == "2026-12-28T10:00"   # dimanche
    assert at(2026, 12, 23, 11, 30).isoformat()[:16] == "2026-12-23T12:30"


# ------------------------------------------------------------------ assistant

class FakeModel:
    def __init__(self, *steps):
        self.steps, self.seen = list(steps), []

    async def __call__(self, messages, system):
        self.seen.append(json.loads(json.dumps(messages, default=str)))
        step = self.steps.pop(0)
        content = step if isinstance(step, list) else [{"type": "text", "text": step}]
        return {"content": content, "usage": {"input_tokens": 100, "output_tokens": 20}}


def tool(name, **args):
    return [{"type": "tool_use", "id": f"t{name}", "name": name, "input": args}]


async def _ai(pro, monkeypatch, *steps):
    monkeypatch.setattr(get_settings(), "ai_api_key", "cle-de-test")
    assert (await pro.put("/api/assistant/settings", json={"enabled": True})).status_code == 200
    fake = FakeModel(*steps)

    async def post(url, headers, body):
        return await fake(body["messages"], body["system"])
    monkeypatch.setattr(adapters, "_post", post)
    monkeypatch.setattr(brain, "_state", {})
    return fake


def said(text):
    return {"turns": [{"role": "user", "text": text}]}


async def test_quick_questions_work_without_ai(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Rita", -120, "rita@exemple.fr")
    await _call(db, t, "+33611000009")
    for key in ("aujourdhui", "demain", "a_traiter", "relances", "creneaux", "chiffres"):
        r = await pro.post("/api/assistant/quick", json={"key": key})
        assert r.status_code == 200 and r.json()["text"], key
    assert "Rita" in (await pro.post("/api/assistant/quick", json={"key": "relances"})).json()["rows"][0]["title"]
    out = (await pro.post("/api/assistant/ask", json=said("Bonjour"))).json()   # sans clé : réponse gratuite, sans aucun appel extérieur
    assert out["suggestions"] and not out["actions"]


async def test_assistant_prepares_but_never_executes_alone(client_factory, db, monkeypatch):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    client = str(await _visit(db, t, "Sonia", -100, "sonia@exemple.fr", "0612340000"))
    fake = await _ai(pro, monkeypatch, tool("chercher_client", recherche="Sonia"), tool("preparer_message", client_id=client, canal="email", texte="Bonjour Sonia, à bientôt !"), "Le message est prêt, à vous de confirmer.")
    r = (await pro.post("/api/assistant/ask", json=said("Écris à Sonia"))).json()
    assert len(r["actions"]) == 1 and "Sonia" in r["actions"][0]["summary"]
    assert await db.fetchval("SELECT count(*) FROM notification WHERE tenant_id = $1", t) == 0   # rien n'est parti
    sent_to_model = json.dumps(fake.seen)
    assert "sonia@exemple.fr" not in sent_to_model and "0612340000" not in sent_to_model and "Test" not in sent_to_model   # ni e-mail, ni téléphone, ni nom complet
    other, _ = await _pro(client_factory)
    aid = r["actions"][0]["id"]
    assert (await other.post(f"/api/assistant/actions/{aid}/confirm")).status_code == 409
    assert (await pro.post(f"/api/assistant/actions/{aid}/confirm")).status_code == 200
    assert await db.fetchval("SELECT to_address FROM notification WHERE tenant_id = $1", t) == "sonia@exemple.fr"
    assert (await pro.post(f"/api/assistant/actions/{aid}/confirm")).status_code == 409   # une seule fois
    log = await db.fetchrow("SELECT tools, tokens_in, tokens_out FROM assistant_log WHERE tenant_id = $1", t)
    assert log["tools"] == ["chercher_client", "preparer_message"] and (log["tokens_in"], log["tokens_out"]) == (300, 60)


async def test_assistant_books_through_the_agenda(client_factory, db, monkeypatch):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    client = str(await _visit(db, t, "Marc", -100, "marc@exemple.fr"))
    svc = (await pro.get("/api/settings/services")).json()[0]["id"]
    start = (await pro.get("/api/agenda/slots", params={"service_id": svc, "from": str(next_open_day(4)), "days": 5})).json()["days"][0]["slots"][0]["start"]
    await _ai(pro, monkeypatch, tool("preparer_rendez_vous", prestation_id=svc, debut=start, client_id=client), "À confirmer.")
    a = (await pro.post("/api/assistant/ask", json=said("Prends rendez-vous pour Marc"))).json()["actions"][0]
    out = (await pro.post(f"/api/assistant/actions/{a['id']}/confirm")).json()
    bid = out["href"].split("=")[1]
    assert await db.fetchval("SELECT status FROM booking WHERE id = $1::uuid", bid) == "confirmed"
    await _ai(pro, monkeypatch, tool("preparer_annulation", rendez_vous_id=bid), "À confirmer.")
    a = (await pro.post("/api/assistant/ask", json=said("Annule-le"))).json()["actions"][0]
    assert await db.fetchval("SELECT status FROM booking WHERE id = $1::uuid", bid) == "confirmed"
    assert (await pro.post(f"/api/assistant/actions/{a['id']}/confirm")).status_code == 200
    assert await db.fetchval("SELECT status FROM booking WHERE id = $1::uuid", bid) == "cancelled"


async def test_assistant_guards(client_factory, db, monkeypatch):
    one, slug = await _pro(client_factory)
    two, _ = await _pro(client_factory)
    foreign = str(await _visit(db, await _t(db, slug), "Prive", -100, "prive@exemple.fr"))
    fake = await _ai(two, monkeypatch, tool("historique_client", client_id=foreign), tool("outil_invente", sql="DROP TABLE client"), tool("creneaux_libres", jours="beaucoup"), "Je ne trouve pas.")
    assert (await two.post("/api/assistant/ask", json=said("Montre-moi ce client"))).status_code == 200
    results = [m["content"][0]["content"] for m in fake.seen[-1] if m["role"] == "user" and isinstance(m["content"], list)]
    assert all("erreur" in r for r in results) and "Prive" not in json.dumps(results)
    monkeypatch.setattr(get_settings(), "ai_monthly_questions", 1)
    assert (await two.post("/api/assistant/ask", json=said("Encore"))).status_code == 429
    monkeypatch.setattr(get_settings(), "ai_monthly_questions", 300)

    async def broken(*_):
        raise adapters.Down("panne")
    monkeypatch.setattr(adapters, "_post", broken)
    r = await two.post("/api/assistant/ask", json=said("Que me conseilles-tu ?"))
    assert r.status_code == 200 and r.json()["model"]["name"] is None   # les règles prennent le relais, et c'est dit
    assert (await one.get("/api/assistant")).json()["enabled"] is False


# ------------------------------------------------------------------ droits, activité, établissements

async def test_roles_are_given_by_the_owner_only(client_factory, db):
    boss, slug = await _pro(client_factory)
    t = await _t(db, slug)
    assert (await boss.post("/api/team/access", json={"full_name": "Lisa Accueil", "email": "lisa.accueil@venio-tests.fr", "role": "member"})).status_code == 201
    from venio.security import hash_password
    await db.execute("UPDATE app_user SET password_hash = $1 WHERE email = 'lisa.accueil@venio-tests.fr'", hash_password("motdepasse-solide"))
    lisa = client_factory()
    assert (await lisa.post("/api/auth/login", json={"email": "lisa.accueil@venio-tests.fr", "password": "motdepasse-solide"})).status_code == 200
    me = (await lisa.get("/api/auth/me")).json()["user"]["id"]
    key = str(await _visit(db, t, "Omar", -10, "omar@exemple.fr"))
    assert (await lisa.get("/api/clients/detail", params={"key": key})).json()["spent_cents"] is None   # accueil : sans chiffres
    assert (await lisa.get("/api/inbox")).status_code == 200
    for method, path, body in (("put", f"/api/team/access/{me}", {"role": "admin"}), ("get", "/api/team/activity", None), ("get", "/api/campaigns", None), ("get", "/api/calendars", None),
                               ("put", "/api/templates/client_reminder", {"body": "x"}), ("post", "/api/organisation", {"name": "Pirate", "vertical": "coiffure"})):
        r = await lisa.request(method.upper(), path, json=body)
        assert r.status_code == 403, path
    assert (await lisa.post("/api/assistant/quick", json={"key": "chiffres"})).json()["text"].startswith("Les chiffres sont réservés")
    assert (await boss.put(f"/api/team/access/{me}", json={"role": "admin"})).status_code == 200
    assert (await lisa.get("/api/team/activity")).status_code == 200
    assert (await lisa.put(f"/api/team/access/{me}", json={"role": "member"})).status_code == 403   # même responsable
    owner = (await boss.get("/api/auth/me")).json()["user"]["id"]
    assert (await boss.put(f"/api/team/access/{owner}", json={"role": "member"})).status_code == 409
    assert (await boss.delete(f"/api/team/access/{me}")).status_code == 200
    assert (await lisa.get("/api/inbox")).status_code == 401


def test_open_minutes_counts_overlaps_once():
    from datetime import date, time
    from zoneinfo import ZoneInfo
    z = ZoneInfo("Europe/Paris")
    rules = [{"weekday": 1, "start_time": time(9), "end_time": time(12)}, {"weekday": 1, "start_time": time(14), "end_time": time(18)}]
    monday = date(2026, 12, 14)
    off = [(datetime(2026, 12, 14, 10, tzinfo=z), datetime(2026, 12, 14, 11, tzinfo=z)), (datetime(2026, 12, 14, 10, 30, tzinfo=z), datetime(2026, 12, 14, 15, tzinfo=z))]
    assert organisation.open_minutes(rules, [], monday, monday + timedelta(days=7), "Europe/Paris", "FR") == 420
    assert organisation.open_minutes(rules, off, monday, monday + timedelta(days=7), "Europe/Paris", "FR") == 60 + 180


async def test_several_places_stay_separate(client_factory, db):
    boss, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Ici", -10, "ici@exemple.fr")
    r = await boss.post("/api/organisation", json={"name": "Second salon", "vertical": "coiffure"})
    assert r.status_code == 201, r.text
    o = (await boss.get("/api/organisation")).json()
    assert [p["name"] for p in o["places"]] == sorted(p["name"] for p in o["places"]) and len(o["places"]) == 2 and sum(p["current"] for p in o["places"]) == 1
    ends = await db.fetch("SELECT trial_ends_at FROM subscription WHERE tenant_id = ANY($1)", [t, __import__("uuid").UUID(r.json()["id"])])
    assert ends[0][0] == ends[1][0]   # pas de second essai
    assert (await boss.post("/api/auth/switch", json={"tenant_id": r.json()["id"]})).status_code == 200
    assert (await boss.get("/api/clients")).json()["clients"] == []
    stranger, _ = await _pro(client_factory)
    assert len((await stranger.get("/api/organisation")).json()["places"]) == 1


# ------------------------------------------------------------------ agendas extérieurs

def _ics(*events):
    return ("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:x\r\n" + "".join(f"BEGIN:VEVENT\r\nUID:{i}\r\nSUMMARY:Rendez-vous secret\r\n{e}\r\nEND:VEVENT\r\n" for i, e in enumerate(events)) + "END:VCALENDAR").encode()


def test_only_known_calendar_services():
    ok = "https://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics"
    assert calendars.check_url(ok) == ok and calendars.check_url("webcal://p12-caldav.icloud.com/published/2/abc").startswith("https://")
    for bad in ("http://calendar.google.com/calendar/ical/a", "https://exemple.fr/a.ics", "https://169.254.169.254/ical/", "https://calendar.google.com.pirate.fr/ical/a",
                "https://calendar.google.com/calendar/u/0/r", "https://a:b@calendar.google.com/calendar/ical/a", "https://calendar.google.com:8443/calendar/ical/a", "file:///etc/passwd"):
        with pytest.raises(Exception):
            calendars.check_url(bad)


async def test_external_calendar_blocks_slots(client_factory, db, monkeypatch):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    day = next_open_day(5)
    d = day.strftime("%Y%m%d")
    state = {"data": _ics(f"DTSTART;TZID=Europe/Paris:{d}T000000\r\nDTEND;TZID=Europe/Paris:{d}T235900", f"DTSTART;VALUE=DATE:{d}\r\nTRANSP:TRANSPARENT")}

    async def fake(url):
        if state["data"] is None:
            raise ValueError("réponse 404")
        return state["data"]
    monkeypatch.setattr(calendars, "fetch", fake)
    svc, res = (await pro.get("/api/settings/services")).json()[0]["id"], (await pro.get("/api/settings/resources")).json()[0]["id"]
    q = {"service_id": svc, "from": str(day), "days": 1}
    assert (await pro.get("/api/agenda/slots", params=q)).json()["days"]
    url = "https://calendar.google.com/calendar/ical/secret/basic.ics"
    r = await pro.post("/api/calendars/links", json={"resource_id": res, "label": "Google", "url": url})
    assert r.status_code == 201, r.text
    assert (await pro.get("/api/agenda/slots", params=q)).json()["days"] == []
    row = await db.fetchrow("SELECT url_enc, events FROM calendar_link WHERE tenant_id = $1", t)
    assert "secret" not in row["url_enc"] and row["events"] == 1
    assert await db.fetchval("SELECT reason FROM time_off WHERE tenant_id = $1", t) == "Google"   # le titre du rendez-vous n'est jamais gardé
    assert (await pro.get("/api/settings/time-off")).json() == []
    state["data"] = None   # panne : l'ancien état reste, l'erreur est affichée
    assert (await pro.post(f"/api/calendars/links/{r.json()['id']}/sync")).json()["error"]
    assert (await pro.get("/api/agenda/slots", params=q)).json()["days"] == []
    assert (await pro.post("/api/calendars/links", json={"resource_id": res, "url": url})).status_code == 422
    assert (await pro.delete(f"/api/calendars/links/{r.json()['id']}")).status_code == 200
    assert (await pro.get("/api/agenda/slots", params=q)).json()["days"]


async def test_calendar_feed(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Paula", 3, "paula@exemple.fr", "0612121213", status="confirmed")
    url = (await pro.post("/api/calendars/feeds", json={})).json()["url"]
    path = url[url.index("/api/"):]
    anyone = client_factory()
    r = await anyone.get(path)
    assert r.status_code == 200 and "Paula T." in r.text and "paula@exemple.fr" not in r.text
    new = (await pro.post("/api/calendars/feeds", json={})).json()["url"]
    assert (await anyone.get(path)).status_code == 404 and (await anyone.get(new[new.index("/api/"):])).status_code == 200


# ------------------------------------------------------------------ double vérification

def test_totp_matches_the_standard():
    secret = base64.b32encode(b"12345678901234567890").decode()   # vecteurs de la RFC 6238
    assert [second_factor.code_at(secret, x // 30) for x in (59, 1111111109, 1234567890)] == ["287082", "081804", "005924"]


async def test_second_factor_login(client_factory, db):
    c = client_factory()
    await signup(c)
    email = (await c.get("/api/auth/me")).json()["user"]["email"]
    pwd = {"password": "motdepasse-solide"}
    assert (await c.post("/api/auth/second-factor/start", json={"password": "faux"})).status_code == 403
    secret = (await c.post("/api/auth/second-factor/start", json=pwd)).json()["secret"].replace(" ", "")
    other = client_factory()
    assert (await other.post("/api/auth/login", json={"email": email, **pwd})).status_code == 200   # pas encore active
    import time
    step = int(time.time() // 30)
    assert (await c.post("/api/auth/second-factor/enable", json={"code": "000000"})).status_code == 422
    codes = (await c.post("/api/auth/second-factor/enable", json={"code": second_factor.code_at(secret, step)})).json()["recovery"]
    assert len(codes) == 8 and (await other.get("/api/auth/me")).status_code == 401   # autres appareils déconnectés
    r = await other.post("/api/auth/login", json={"email": email, **pwd})
    assert r.status_code == 401 and r.json()["detail"]["code"] == "second_factor_required"
    r = await other.post("/api/auth/login", json={"email": email, **pwd, "code": second_factor.code_at(secret, step)})
    assert r.json()["detail"]["code"] == "second_factor_invalid"   # un code ne sert qu'une fois
    assert (await other.post("/api/auth/login", json={"email": email, **pwd, "code": second_factor.code_at(secret, step + 1)})).status_code == 200
    assert (await other.post("/api/auth/login", json={"email": email, **pwd, "code": codes[0]})).status_code == 200
    assert (await other.post("/api/auth/login", json={"email": email, **pwd, "code": codes[0]})).status_code == 401
    r = await other.post("/api/auth/login", json={"email": email, "password": "mauvais-mot-de-passe", "code": codes[1]})
    assert r.json()["detail"]["code"] == "invalid_credentials"
    assert (await c.post("/api/auth/second-factor/disable", json=pwd)).status_code == 200


async def test_service_category(client_factory):
    pro, slug = await _pro(client_factory)
    s = (await pro.get("/api/settings/services")).json()[0]
    keep = {k: s[k] for k in ("name", "description", "meeting_type", "duration_min", "resource_ids")}
    assert (await pro.put(f"/api/settings/services/{s['id']}", json={**keep, "category": " Coupes  femme "})).status_code == 200
    assert (await pro.put(f"/api/settings/services/{s['id']}", json=keep)).status_code == 200   # ancien écran : catégorie conservée
    assert next(x for x in (await pro.get(f"/api/public/{slug}")).json()["services"] if x["key"] == s["key"])["category"] == "Coupes femme"


def test_sms_avoids_costly_accents():
    from venio.telephony.sms import economical, segments
    text = economical("Bonjour François, j'ai bien reçu votre message pour « Coupe » : à bientôt…")
    assert text == "Bonjour Francois, j'ai bien recu votre message pour \"Coupe\" : à bientot..." and segments(text)["encoding"] == "GSM-7"
    assert economical("Merci 🙂") == "Merci 🙂"
