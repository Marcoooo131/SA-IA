"""Missions, automatisations, connexions et Veanio Local : ce qui est compris, ce qui est fait, et ce qui ne doit jamais arriver."""
import asyncio
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from conftest import signup
from test_autonomy import _ask, _book
from test_lots import _call, _pro, _t, _visit, db  # noqa: F401
from test_site import _yes
from venio.config import get_settings
from venio.modules import automations, computers, connect, missions

M, A, C = "/api/assistant/missions", "/api/assistant/automations", "/api/connect"


async def _confirm(pro, out, **body):
    a = out["actions"][0]
    r = await pro.post(f"/api/assistant/{a.get('path') or 'actions/' + a['id']}/confirm", json=body or None)
    assert r.status_code == 200, r.text
    return r.json()


async def _missions(pro):
    return (await pro.get(M)).json()["missions"]


# ------------------------------------------------------------------ comprendre

@pytest.mark.parametrize("raw,n", [
    ("Ferme le 2 janvier, puis passe la coupe à 30 €", 2), ("Ferme le 2 janvier et passe la coupe à 30 € et ajoute une tâche : commander du thé", 3), ("Passe la coupe à 30 € ; ferme lundi", 2),
    ("Rappelle-moi demain de commander du thé, puis ferme vendredi", 2), ("Demain, rappelle-moi d'appeler Nora", 1), ("Demain, rappelle-moi d'appeler Nora et ferme vendredi", 2),
    ("Écris à Nora : c'est prêt, puis on verra, passe quand tu veux", 1), ("Note sur Nora : aime le thé et ajoute du sucre", 1), ("Mets Nora jeudi à 14h et préviens-la", 2), ("Mes rendez-vous de demain et après-demain", 1), ("Accepte le congé de Sarah et Léa", 1),
])
def test_split(raw, n):
    assert len(missions.split(raw)) == n


@pytest.mark.parametrize("raw,kind", [
    ("Ferme le 2 janvier, puis passe la coupe à 30 €", "enchainement"), ("Gère mes appels manqués", "appels"), ("Occupe-toi des messages en attente", "appels"), ("Veanio, retrouve le dernier devis enregistré sur mon ordinateur", "fichier"), ("Cherche facture Morel sur mon PC", "fichier"),
    ("Mets mes rendez-vous de demain sur mon ordinateur", "copie"), ("Où en sont mes missions ?", "missions"), ("Mes rendez-vous de demain", None), ("Combien d'appels manqués ?", None), ("Rappelle-moi d'appeler Nora demain", None), ("Écris à Nora : puis passe me voir", None), ("Qui attend une réponse ?", None),
])
def test_missions_recognised(raw, kind):
    assert (missions.recognise(raw) or (None,))[0] == kind


SERVICES = [{"id": "1", "name": "Coupe femme"}, {"id": "2", "name": "Balayage"}, {"id": "3", "name": "Couleur"}]


@pytest.mark.parametrize("raw,trigger,do", [
    ("Quand un client annule, préviens-moi", {"on": "rdv_annule"}, "prevenir"), ("Préviens-moi quand un client annule", {"on": "rdv_annule"}, "prevenir"), ("À chaque nouveau rendez-vous, ajoute une tâche : préparer la fiche", {"on": "rdv_nouveau"}, "tache"),
    ("Dès qu'un nouveau client arrive, ajoute une tâche : l'appeler", {"on": "client_nouveau"}, "tache"), ("Quand je reçois un avis de 3 étoiles ou moins, préviens-moi", {"on": "avis", "max": 3}, "prevenir"), ("Quand un avis négatif arrive préviens-moi", {"on": "avis", "max": 3}, "prevenir"),
    ("2 jours après un balayage, écris au client : N'oubliez pas le soin", {"on": "rdv_termine", "delay": 2880, "services": ["2"], "service_names": ["Balayage"]}, "ecrire"), ("Le lendemain d'un rendez-vous, envoie un SMS au client : Merci !", {"on": "rdv_termine", "delay": 1440}, "ecrire"),
    ("Tous les lundis à 8h30, envoie-moi mes rendez-vous de la semaine", {"on": "horaire", "days": [1], "at": "08:30"}, "rapport"), ("Fais-moi mon brief tous les matins à 7h", {"on": "horaire", "days": [1, 2, 3, 4, 5, 6, 7], "at": "07:00"}, "rapport"),
    ("Rappelle-moi de commander les serviettes chaque vendredi à 17h", {"on": "horaire", "days": [5], "at": "17:00"}, "tache"), ("Rappelle-moi chaque vendredi à 17h de commander les serviettes", {"on": "horaire", "days": [5], "at": "17:00"}, "tache"), ("Quand un produit est bas dans le stock, préviens-moi", {"on": "stock_bas"}, "prevenir"), ("Lorsqu'un client ne vient pas, ajoute une tâche : le rappeler", {"on": "absence"}, "tache"),
])
def test_rules_understood(raw, trigger, do):
    found = automations.recognise(raw)
    assert found and found[0] == "creer", raw
    when, act, told, _ = found[1]
    got = automations.read_trigger(when, SERVICES)
    assert got == trigger
    assert automations.read_action(act, told, got, [])["do"] == do


@pytest.mark.parametrize("raw", ["Quand suis-je ouvert ?", "Ferme tous les lundis", "Rappelle-moi d'appeler Nora demain", "Écris à Nora : quand tu veux, préviens-moi", "Mets Nora jeudi à 14h", "Quand est mon prochain rendez-vous ?", "Mes rendez-vous de demain"])
def test_ordinary_sentences_are_not_rules(raw):
    assert automations.recognise(raw) is None


def test_offers_never_leave_alone():
    assert automations.offer("Profitez de -20 % ce mois-ci") and automations.offer("Merci !", delay=43200) and not automations.offer("Merci de votre visite, pensez au soin du soir")


# ------------------------------------------------------------------ enchaînements

async def test_chain_asks_once_then_does_everything_in_order(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Nora", -20, "nora@exemple.fr")
    svc = (await pro.get("/api/settings/services")).json()[0]
    out = await _ask(pro, f"Passe {svc['name']} à 33 €, puis ajoute une tâche : commander du thé, puis écris à Nora : À bientôt et passe une bonne journée")
    assert len(out["actions"]) == 1 and out["actions"][0]["path"].startswith("missions/"), out
    s = out["actions"][0]["summary"]
    assert s.count("\n") == 1 and "33" in s and "À bientôt et passe une bonne journée" in s   # la tâche, sans risque, est notée tout de suite
    m = (await _missions(pro))[0]
    assert m["status"] == "validation" and [x["state"] for x in m["steps"]] == ["attente", "fait", "attente"]
    assert (await pro.get("/api/settings/services")).json()[0]["price_cents"] != 3300
    await _confirm(pro, out)
    assert (await pro.get("/api/settings/services")).json()[0]["price_cents"] == 3300
    m = (await _missions(pro))[0]
    assert m["status"] == "verification" and [x["state"] for x in m["steps"]] == ["fait"] * 3
    assert await db.fetchval("SELECT count(*) FROM notification WHERE tenant_id = $1 AND body LIKE 'À bientôt%'", t) == 1
    await db.execute("UPDATE notification SET status = 'sent' WHERE tenant_id = $1", t)
    m = (await _missions(pro))[0]
    assert m["status"] == "termine" and "Vérifié : 1 parti" in m["result"]
    assert (await pro.post(f"{M}/{m['id']}/confirm")).status_code == 409   # jamais deux fois


async def test_chain_stops_at_the_first_failure_and_can_resume(client_factory, db, monkeypatch):  # noqa: F811
    from venio.errors import api_error
    from venio.modules import business

    async def busy(*_):
        raise api_error(409, "busy", "Ce rendez-vous vient de changer.")
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    svc = (await pro.get("/api/settings/services")).json()[0]
    await _book(pro, db, t)
    out = await _ask(pro, f"Annule le rendez-vous de Yanis, puis passe {svc['name']} à 44 €")
    monkeypatch.setattr(business, "patch_booking", busy)
    r = await pro.post(f"/api/assistant/{out['actions'][0]['path']}/confirm")
    assert r.status_code == 409 and "Arrêtée" in r.json()["detail"]["message"]
    m = (await _missions(pro))[0]
    assert m["status"] == "echec" and [x["state"] for x in m["steps"]] == ["echec", "passe"] and m["can_retry"]
    monkeypatch.undo()
    assert (await pro.get("/api/settings/services")).json()[0]["price_cents"] != 4400
    again = (await pro.post(f"{M}/{m['id']}/retry")).json()
    assert len(again["actions"]) == 1 and "44" in again["actions"][0]["summary"] and "Yanis" in again["actions"][0]["summary"]   # l'étape ratée et la suivante
    await _confirm(pro, again)
    assert (await pro.get("/api/settings/services")).json()[0]["price_cents"] == 4400


async def test_a_note_taken_at_once_is_not_presented_as_a_proposal(client_factory):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, "Rappelle-moi demain de commander du shampoing, puis ferme le 14 juillet")
    assert out["text"] == "C'est noté : Commander du shampoing. Pour le reste, rien ne change tant que vous ne confirmez pas."
    assert out["rows"][0]["sub"] == "Demain" and [a["summary"].split(" ")[0] for a in out["actions"]] == ["Fermer"]


async def test_chain_says_what_it_did_not_understand(client_factory):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, "Ferme le 14 juillet, puis ferme, puis ajoute une prestation : Soin visage 40 min 35 €")
    assert "n'en fait pas partie" in out["text"] and len(out["actions"]) == 1
    await pro.post(f"/api/assistant/{out['actions'][0]['path']}/cancel")
    assert (await _missions(pro))[0]["status"] == "annule"


async def test_a_card_older_than_fifteen_minutes_is_read_again(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    svc = (await pro.get("/api/settings/services")).json()[0]
    out = await _ask(pro, f"Passe {svc['name']} à 21 €, puis ajoute une prestation : Soin 30 min 20 €")
    await db.execute("UPDATE assistant_action SET created_at = now() - interval '2 hours' WHERE tenant_id = $1", await _t(db, slug))
    await _confirm(pro, out)
    assert (await pro.get("/api/settings/services")).json()[0]["price_cents"] == 2100 and (await _missions(pro))[0]["status"] == "termine"


async def test_missions_are_private_and_survive_a_restart(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    other, _ = await _pro(client_factory)
    t = await _t(db, slug)
    out = await _ask(pro, "Ferme le 14 juillet, puis ferme le 15 août")
    mid = out["actions"][0]["id"]
    assert (await other.post(f"{M}/{mid}/confirm")).status_code == 409 and await _missions(other) == []
    # coupure au milieu d'une étape : elle n'est pas refaite, et c'est dit
    await db.execute("UPDATE veanio_mission SET status = 'execution', wake_at = now() - interval '1 minute', steps = jsonb_set(steps, '{0,state}', '\"cours\"') WHERE id = $1::uuid", mid)
    await missions.wake(t)
    m = (await _missions(pro))[0]
    assert m["status"] == "echec" and "vérifiez" in m["result"] and m["steps"][0]["state"] == "echec"


# ------------------------------------------------------------------ appels

async def test_calls_mission_writes_calls_back_and_verifies(client_factory, db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(get_settings(), "paid_sending_enabled", False)
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Rita", -30, "rita@exemple.fr", "+33611000001")
    await _call(db, t, "+33611000001")
    await _call(db, t, "+33611000002")
    asked = await _call(db, t, "+33611000003")
    await db.execute("UPDATE missed_call_recovery SET callback_requested_at = now(), callback_name = 'Zoé' WHERE id = $1", asked)
    out = await _ask(pro, "Veanio, gère mes appels manqués")
    s = out["actions"][0]["summary"]
    assert "E-mail à Rita Test" in s and s.count("Tâche pour vous") == 2 and "Rappeler Zoé au 06 11 00 00 03" in s
    assert await db.fetchval("SELECT count(*) FROM notification WHERE tenant_id = $1 AND template_key = 'reply'", t) == 0
    m = (await _missions(pro))[0]
    assert [x["state"] for x in m["steps"]] == ["fait", "fait", "fait", "attente", "attente", "attente"] and m["people"][0]["name"] == "Rita Test"
    await _confirm(pro, out)
    assert await db.fetchval("SELECT count(*) FROM notification WHERE tenant_id = $1 AND to_address = 'rita@exemple.fr'", t) == 1
    assert await db.fetchval("SELECT stage FROM missed_call_recovery WHERE from_number = '+33611000001' AND tenant_id = $1", t) == "contacte"
    assert await db.fetchval("SELECT count(*) FROM veanio_task WHERE tenant_id = $1", t) == 2
    await db.execute("UPDATE notification SET status = 'failed' WHERE tenant_id = $1", t)
    m = (await _missions(pro))[0]
    assert m["status"] == "echec" and "refusé" in m["result"]   # préparé, mis en file, mais pas parti : ce n'est pas une réussite
    assert "déjà dans vos tâches" in (await _ask(pro, "Gère mes appels manqués"))["text"]


async def test_someone_can_be_left_out_before_saying_yes(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for k, n in enumerate(("Rita", "Nora")):
        await _visit(db, t, n, -30, f"{n.lower()}@exemple.fr", f"+3361100000{k}")
        await _call(db, t, f"+3361100000{k}", minutes=5 + k)
    out = await _ask(pro, "Gère mes appels manqués")
    await _confirm(pro, out, skip=[0])
    assert await db.fetchval("SELECT array_agg(to_address) FROM notification WHERE tenant_id = $1 AND template_key = 'reply'", t) == ["nora@exemple.fr"]


# ------------------------------------------------------------------ automatisations

async def _rule(pro, text):
    out = await _ask(pro, text)
    assert out["actions"], out
    await _yes(pro, out)
    return (await pro.get(A)).json()["automations"][0]


async def _turn(t, hour=11, days=1):
    """Le passage de la tâche de fond, un jour prochain à une heure de travail : le test donne le même résultat la nuit."""
    now = datetime.now(ZoneInfo("Europe/Paris")) + timedelta(days=days)
    return await automations.turn(t, now=now.replace(hour=hour, minute=0).astimezone(timezone.utc))


async def test_a_rule_reacts_once_to_what_happens_after_it(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    old, _ = await _book(pro, db, t)
    assert (await pro.patch(f"/api/bookings/{old}", json={"status": "cancelled"})).status_code == 200   # avant la règle : ne compte pas
    out = await _ask(pro, "Quand un client annule, ajoute une tâche : le rappeler")
    assert out["rows"][2]["sub"].startswith("Yanis Morel a annulé") and (await pro.get(A)).json()["automations"] == []
    await _yes(pro, out)
    b, _ = await _book(pro, db, t)
    assert (await pro.patch(f"/api/bookings/{b}", json={"status": "cancelled"})).status_code == 200
    assert await _turn(t) == 1 and await _turn(t) == 0
    assert await db.fetchval("SELECT array_agg(title) FROM veanio_task WHERE tenant_id = $1", t) == ["Le rappeler (Yanis Morel)"]
    d = (await pro.get(A)).json()
    assert d["runs"][0]["status"] == "fait" and d["automations"][0]["runs"] == 1


async def test_a_message_waits_for_yes_unless_allowed_and_an_offer_always_waits(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    r = await _rule(pro, "Quand un nouveau client arrive, écris au client : Bienvenue {prenom} !")
    assert r["can_alone"] and not r["alone"]
    await _visit(db, t, "Rita", 3, "rita@exemple.fr", status="confirmed")
    await _turn(t)
    sent = "SELECT array_agg(body) FROM notification WHERE tenant_id = $1 AND template_key IN ('reply', 'campaign')"
    assert await db.fetchval(sent, t) is None and (await pro.get(A)).json()["runs"][0]["status"] == "demande"
    card = next(i for i in (await pro.get("/api/assistant/pilot")).json()["initiatives"] if i["kind"] == "automatisation")
    assert card["messages"][0]["text"] == "Bienvenue Rita !"
    assert (await pro.post(f"/api/assistant/pilot/initiatives/{card['id']}/confirm")).status_code == 200
    assert (await db.fetchval(sent, t))[0].startswith("Bienvenue Rita !") and (await pro.get(A)).json()["runs"][0]["status"] == "fait"
    assert (await pro.patch(f"{A}/{r['id']}", json={"alone": True})).status_code == 200
    await _visit(db, t, "Nora", 3, "nora@exemple.fr", status="confirmed")
    await _turn(t)
    assert len(await db.fetchval(sent, t)) == 2
    ad = await _rule(pro, "Le lendemain d'un rendez-vous, écris au client : -20 % sur votre prochaine visite")
    assert not ad["can_alone"] and (await pro.patch(f"{A}/{ad['id']}", json={"alone": True})).status_code == 409


async def test_delay_is_kept_and_the_situation_is_read_again(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    r = await _rule(pro, "2 jours après un rendez-vous, ajoute une tâche : prendre des nouvelles")
    await db.execute("UPDATE veanio_automation SET since = now() - interval '1 day' WHERE id = $1::uuid", r["id"])
    for n in ("Rita", "Nora"):
        await _visit(db, t, n, -1 / 24 * 3, f"{n.lower()}@exemple.fr")
    assert await _turn(t) == 0
    runs = (await pro.get(A)).json()["runs"]
    assert [x["status"] for x in runs] == ["prevu", "prevu"]
    await db.execute("UPDATE booking SET status = 'no_show' WHERE id = (SELECT subject::uuid FROM veanio_run WHERE title LIKE '%Nora%' AND tenant_id = $1)", t)
    assert await _turn(t, days=3) == 1
    assert {x["status"] for x in (await pro.get(A)).json()["runs"]} == {"fait", "ignore"}


async def test_schedule_runs_once_a_day_and_sends_the_answer(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _rule(pro, "Tous les jours à 11h, envoie-moi mon brief")
    await db.execute("UPDATE veanio_automation SET since = now() - interval '2 days' WHERE tenant_id = $1", t)
    assert await _turn(t, 11, days=1) == 1 and await _turn(t, 11, days=1) == 0 and await _turn(t, 15, days=1) == 0
    body = await db.fetchval("SELECT body FROM notification WHERE tenant_id = $1 AND subject = 'Mon brief'", t)
    assert "rendez-vous" in body and "automatisations Veanio" in body


async def test_pause_stops_rules_and_a_refusal_is_respected(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    r = await _rule(pro, "Quand un nouveau client arrive, écris au client : Bienvenue !")
    await pro.patch(f"{A}/{r['id']}", json={"alone": True})
    await db.execute("INSERT INTO marketing_choice (tenant_id, channel, address, granted, source) VALUES ($1, 'email', 'rita@exemple.fr', false, 'lien_stop')", t)
    await pro.put("/api/assistant/pilot/pause", json={"pause": True})
    await _visit(db, t, "Rita", 3, "rita@exemple.fr", status="confirmed")
    assert await _turn(t) == 0 and (await pro.get(A)).json()["runs"] == []
    await pro.put("/api/assistant/pilot/pause", json={"pause": False})
    await _turn(t)
    x = (await pro.get(A)).json()["runs"][0]
    assert x["status"] == "ignore" and "refusé" in x["result"]


async def test_rules_already_covered_or_impossible_are_told(client_factory):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, "À chaque nouveau rendez-vous, confirme automatiquement au client")
    assert "déjà automatique" in out["text"] and not out["actions"]
    assert "appel manqué" in (await _ask(pro, "Quand un appel est manqué, envoie un SMS au client : Je vous rappelle"))["text"]
    assert "ne sais pas encore surveiller" in (await _ask(pro, "Quand il pleut, préviens-moi"))["text"]
    assert "Quel message" in (await _ask(pro, "Quand un nouveau client arrive, écris au client"))["text"]
    assert "Je ne sais pas encore préparer" in (await _ask(pro, "Tous les lundis à 8h, envoie-moi la météo"))["text"]


async def test_switch_test_and_delete(client_factory, db):  # noqa: F811
    pro, _ = await _pro(client_factory)
    other, _ = await _pro(client_factory)
    r = await _rule(pro, "Quand un client annule, préviens-moi")
    assert "Rien de semblable" in (await pro.post(f"{A}/{r['id']}/test")).json()["text"]
    assert (await other.post(f"{A}/{r['id']}/test")).status_code == 404 and (await other.delete(f"{A}/{r['id']}")).status_code == 404
    await _yes(pro, await _ask(pro, "Arrête l'automatisation annulation"), )
    assert not (await pro.get(A)).json()["automations"][0]["active"]
    assert (await pro.delete(f"{A}/{r['id']}")).status_code == 200 and (await pro.get(A)).json()["automations"] == []


# ------------------------------------------------------------------ connexions

async def test_registry_tells_the_truth(client_factory):
    pro, _ = await _pro(client_factory)
    d = (await pro.get(C)).json()
    by = {c["key"]: c for c in d["connectors"]}
    assert by["agendas"]["state"] == by["instagram"]["state"] == by["stripe"]["state"] == "a_connecter" and by["email"]["state"] == "attente"   # serveur de test : pas de service d'envoi
    assert all(c["sees"] and c["actions"] and c["auth"] for c in d["connectors"]) and any("WhatsApp" in m["name"] for m in d["missing"])
    out = await _ask(pro, "Connecte ma messagerie")
    assert "pas encore relié" in out["text"] and not out["actions"]
    assert "possible maintenant" in (await _ask(pro, "Connecte Instagram"))["text"]
    mods = {m["key"]: m for m in (await pro.get(f"{C}/modules")).json()}
    assert mods["agenda"]["on"] and not mods["ordinateur"]["on"] and not mods["ia"]["on"] and mods["ia"]["detail"] == "Réponses sans IA"


async def test_custom_connector_is_signed_and_carries_no_contact(client_factory, db, monkeypatch):  # noqa: F811
    got = []

    async def post(url, headers, body):
        got.append((url, headers, body))
        return 200 if len(got) != 2 else 500

    async def public(host):
        return not host.startswith("interne")
    monkeypatch.setattr(connect, "_post", post)
    monkeypatch.setattr(connect, "_host_is_public", public)
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for bad in ("http://hook.exemple.fr/x", "https://interne.exemple.fr/x", "https://a:b@hook.exemple.fr/", "https://hook.exemple.fr:8443/x"):
        assert (await pro.post(f"{C}/hooks", json={"name": "Make", "url": bad})).status_code == 422, bad
    h = (await pro.post(f"{C}/hooks", json={"name": "Make", "url": "https://hook.exemple.fr/abc"})).json()
    assert "secret" in h and "secret" not in (await pro.get(C)).json()["hooks"][0]
    assert (await pro.post(f"{C}/hooks/{h['id']}/test")).json()["ok"]
    r = await _rule(pro, "Quand un nouveau client arrive, envoie-le à Make")
    assert r["do"] == "connecteur"
    await _visit(db, t, "Rita", 3, "rita@exemple.fr", "+33611000001", status="confirmed")
    assert await _turn(t) == 0 and (await pro.get(A)).json()["runs"][0]["status"] == "prevu"   # refusé : il réessaiera
    assert await _turn(t, 12) == 1 and len(got) == 3
    url, head, body = got[-1]
    d = json.loads(body)
    assert d["evenement"] == "client_nouveau" and d["donnees"]["client"] == "Rita Test" and b"rita@" not in body and b"0611" not in body and b"+336" not in body
    assert head["X-Veanio-Signature"] == "sha256=" + hmac.new(h["secret"].encode(), head["X-Veanio-Timestamp"].encode() + b"." + body, hashlib.sha256).hexdigest() and head["X-Veanio-Id"] == json.loads(got[1][2])["id"]
    assert (await pro.delete(f"{C}/hooks/{h['id']}")).status_code == 200 and (await pro.get(A)).json()["automations"] == []


# ------------------------------------------------------------------ Veanio Local

async def _pair(pro, anon, folders=("Documents",), models=()):
    code = (await pro.post(f"{C}/computers")).json()["code"]
    r = await anon.post("/api/local/pair", json={"code": code.lower(), "label": "PC du salon", "system": "Windows 11"})
    assert r.status_code == 201, r.text
    head = {"Authorization": f"Bearer {r.json()['token']}"}
    assert (await anon.post("/api/local/hello", json={"folders": list(folders), "models": list(models), "version": "1.0"}, headers=head)).status_code == 200
    return code, head


async def _serve(anon, head, reply):
    """L'ordinateur, le temps d'une tâche."""
    job = (await anon.get("/api/local/next", headers=head)).json()["job"]
    ok, result = reply(job)
    assert (await anon.post(f"/api/local/jobs/{job['id']}", json={"ok": ok, "result": result}, headers=head)).json()["ok"]
    return job


async def test_pairing_is_single_use_and_personal(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    anon, other = client_factory(), (await _pro(client_factory))[0]
    code, head = await _pair(pro, anon)
    assert (await anon.post("/api/local/pair", json={"code": code, "label": "Pirate"})).status_code == 404
    d = (await pro.get(f"{C}/computers")).json()["computers"]
    assert d[0]["label"] == "PC du salon" and d[0]["online"] and d[0]["folders"] == ["Documents"]
    assert (await other.get(f"{C}/computers")).json()["computers"] == [] and (await other.delete(f"{C}/computers/{d[0]['id']}")).status_code == 404
    assert (await anon.get("/api/local/next", headers={"Authorization": "Bearer faux"})).status_code == 401
    late = (await pro.post(f"{C}/computers")).json()["code"]
    await db.execute("UPDATE veanio_computer SET code_until = now() - interval '1 minute' WHERE token_hash IS NULL")
    assert (await anon.post("/api/local/pair", json={"code": late, "label": "Trop tard"})).status_code == 404
    assert (await pro.delete(f"{C}/computers/{d[0]['id']}")).status_code == 200
    assert (await anon.post("/api/local/hello", json={}, headers=head)).status_code == 401


async def test_find_a_file_then_open_it(client_factory):
    pro, _ = await _pro(client_factory)
    anon = client_factory()
    assert "Aucun ordinateur" in (await _ask(pro, "Retrouve le dernier devis sur mon ordinateur"))["text"]
    _, head = await _pair(pro, anon)
    found = [{"ref": "Documents/devis-morel.pdf", "nom": "devis-morel.pdf", "dossier": "Documents", "modifie": "2026-12-20T10:00+01:00", "extrait": ""}]
    job, out = await asyncio.gather(_serve(anon, head, lambda j: (True, {"trouves": found, "total": 2, "regardes": 40})), _ask(pro, "Retrouve le dernier devis enregistré sur mon ordinateur"))
    assert job["kind"] == "chercher" and job["args"] == {"mots": ["devis"], "dernier": True}
    assert "devis-morel.pdf" in out["text"] and out["rows"][0]["title"] == "devis-morel.pdf"
    m = (await _missions(pro))[0]
    assert m["status"] == "termine" and m["files"]
    job, _ = await asyncio.gather(_serve(anon, head, lambda j: (True, {"nom": "devis-morel.pdf"})), _yes(pro, out))
    assert job["kind"] == "ouvrir" and job["args"] == {"ref": "Documents/devis-morel.pdf"}


async def test_a_computer_failure_is_never_a_success(client_factory, monkeypatch):
    pro, _ = await _pro(client_factory)
    anon = client_factory()
    _, head = await _pair(pro, anon)
    out = await _ask(pro, "Mets mes chiffres du mois sur mon ordinateur")
    assert out["actions"], out
    _, r = await asyncio.gather(_serve(anon, head, lambda j: (False, {"message": "Disque plein."})), pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm"))
    assert r.status_code == 409 and r.json()["detail"]["message"] == "Disque plein."


async def test_a_slow_computer_finishes_the_mission_later(client_factory, db, monkeypatch):  # noqa: F811
    real = computers.result
    monkeypatch.setattr(computers, "result", lambda t, j, s: real(t, j, 0.1))
    pro, slug = await _pro(client_factory)
    anon = client_factory()
    _, head = await _pair(pro, anon)
    assert "cherche encore" in (await _ask(pro, "Cherche facture Morel sur mon PC"))["text"]
    await _serve(anon, head, lambda j: (True, {"trouves": [], "total": 0, "regardes": 12}))
    await missions.wake(await _t(db, slug))
    m = (await _missions(pro))[0]
    assert m["status"] == "termine" and "Aucun document" in m["result"]


async def test_local_model_answers_without_any_provider(client_factory, db):  # noqa: F811
    pro, slug = await _pro(client_factory)
    anon = client_factory()
    _, head = await _pair(pro, anon, models=("petit-modele:3b",))
    d = (await pro.get("/api/assistant/brain")).json()
    assert [(m["name"], m["allowed"], m["usd_in"]) for m in d["models"]] == [("petit-modele:3b", True, 0)]
    reply = {"choices": [{"message": {"content": "Bonjour depuis le PC."}}], "usage": {"prompt_tokens": 5, "completion_tokens": 4}}
    job, out = await asyncio.gather(_serve(anon, head, lambda j: (True, reply)), _ask(pro, "Raconte-moi une blague de coiffeur"))
    assert job["kind"] == "modele" and job["args"]["model"] == "petit-modele:3b" and out["text"] == "Bonjour depuis le PC." and "votre ordinateur" in out["model"]["place"]
    assert await db.fetchval("SELECT count(*) FROM veanio_job WHERE tenant_id = $1", await _t(db, slug)) == 0   # la conversation n'est pas gardée


async def test_demo_space_cannot_link_anything(client_factory):
    c = client_factory()
    r = await c.post("/api/demo/start")
    assert r.status_code in (200, 201), r.text
    assert (await c.post(f"{C}/computers")).status_code == 409
    out = await _ask(c, "Quand un client annule, préviens-moi")
    assert (await c.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 409


async def test_employee_and_member_limits(client_factory):
    pro, _ = await _pro(client_factory)
    await signup(client_factory())
    anon = client_factory()
    for path in (M, A, C, f"{C}/modules", "/api/assistant/brain"):
        assert (await anon.get(path)).status_code == 401
    assert (await pro.get(C)).json()["can_set"]


async def test_with_sms_open_unknown_callers_get_a_text_and_the_program_is_the_published_one(client_factory, db, monkeypatch):  # noqa: F811
    from pathlib import Path
    monkeypatch.setattr(get_settings(), "paid_sending_enabled", True)
    pro, slug = await _pro(client_factory)
    await _call(db, await _t(db, slug), "+33611000002")
    out = await _ask(pro, "Gère mes appels manqués")
    assert "SMS à 06 11 00 00 02" in out["actions"][0]["summary"]
    root = Path(__file__).parents[2]
    if (root / "web").is_dir():   # le programme proposé au téléchargement est bien celui qui est testé
        assert (root / "local/veanio_local.py").read_bytes() == (root / "web/public/veanio-local/veanio_local.py").read_bytes()
