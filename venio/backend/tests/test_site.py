"""Tout l'espace à la voix : ce qui est reconnu, ce qui est préparé, et ce qui change vraiment après l'accord."""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import asyncpg
import pytest

from conftest import next_open_day
from test_autonomy import _ask, _book
from test_lots import _pro, _t, _visit
from venio.modules import assistant_site as site
from venio.modules.understand import understand

WED, PARIS = date(2026, 12, 23), ZoneInfo("Europe/Paris")


@pytest.fixture
async def db(database):
    c = await asyncpg.connect(database["admin_url"])
    yield c
    await c.close()


async def _yes(pro, out):
    """Confirme la seule carte préparée."""
    [a] = out["actions"]
    r = await pro.post(f"/api/assistant/actions/{a['id']}/confirm")
    assert r.status_code == 200, r.text
    return r.json()["href"]


def _kind(text):
    found = site.recognise(text)
    return found[0] if found else None


@pytest.mark.parametrize("text,kind", [
    ("Crée ma page", "page_creer"), ("Refais-moi ma page, sombre et chic", "page_creer"), ("Veanio, rends ma page plus chaleureuse", "page_creer"), ("Compose une nouvelle page de réservation : douce, dans les verts", "page_creer"),
    ("Change la description de ma page : un salon calme", "page"), ("Ouvre ma page", "aller"),
    ("Veanio, que sais-tu faire ?", "aide"), ("Ferme vendredi", "fermer"), ("je suis en vacances du 3 au 10 janvier", "fermer"), ("Je ne travaille pas mercredi", "fermer"),
    ("je ne travaille pas le mercredi après-midi", "semaine"), ("Ferme tous les lundis", "semaine"), ("change mes horaires du mardi : 9h à 19h", "semaine"), ("Ouvre samedi de 9h à 13h", "ouvrir"),
    ("Rouvre vendredi", "rouvrir"), ("annule mes vacances", "rouvrir"), ("Sarah est absente demain", "absence"), ("Passe la coupe femme à 35 €", "prix"), ("augmente la coupe de 5 euros", "prix"),
    ("change le prix de la coupe", "prix"), ("Mets la coupe à 45 minutes", "duree"), ("Ajoute une prestation Brushing à 25 € 30 minutes", "prestation_nouvelle"), ("masque la prestation Couleur", "prestation_cacher"),
    ("Combien coûte la coupe ?", "prestations"), ("Quels sont mes horaires ?", "horaires"), ("Ajoute le client Paul Roy 06 12 34 56 78", "client_nouveau"), ("nouvelle cliente : Inès Faure", "client_nouveau"),
    ("Le numéro de Nora est le 06 12 34 56 78", "coordonnees"), ("Note sur Nora : préfère le matin", "note"), ("Nora n'est pas venue", "absent"), ("le client de 15h n'est pas venu", "absent"), ("Nora est venue", "venu"),
    ("Réponds à l'avis de Camille", "avis_repondre"), ("Mes derniers avis", "avis"), ("Crée une carte de fidélité pour Nora", "carte"), ("ajoute un tampon à Nora", "tampon"), ("la carte de fidélité de Nora", "fidelite"),
    ("Lance une promo de 20 % sur la coupe jusqu'à dimanche", "promo_creer"), ("arrête la promo", "promo_arreter"), ("mes promotions", "promos"), ("Accepte le congé de Sarah", "conge"), ("Qui est absent ?", "equipe"),
    ("Coupe la réponse aux appels manqués", "appels_auto"), ("mon lien de réservation", "lien"), ("Change ma phrase d'accueil : le salon qui prend son temps", "page"), ("Prépare une publication : deux places samedi matin", "publication"),
    ("Contacte Veanio : le bouton ne marche pas", "support"), ("résilie mon abonnement", "argent"), ("supprime la fiche de Nora", "argent"), ("Mon abonnement", "abonnement"), ("combien je paie", "abonnement"),
    ("Ouvre mes avis", "aller"), ("va dans les paramètres", "aller"), ("ouvre l'agenda de vendredi", "aller"), ("ouvre la fiche de Nora", "aller"), ("qui est en liste d'attente ?", "attente"),
    ("on est fermé lundi", "fermer"), ("je prends des vacances du 1er au 15 février", "fermer"), ("je bosse pas samedi", "fermer"), ("la coupe homme passe à 22 euros", "prix"), ("ajoute Julien Petit comme client", "client_nouveau"),
    ("mets fin à la promo", "promo_arreter"), ("envoie mon lien à Nora", "lien_envoyer"), ("crée un devis pour Nora", "devis"), ("j'ai un problème avec le site", "support"), ("combien je facture un balayage", "prestations"),
    ("Mon stock", "stock"), ("Qu'est-ce que je dois commander ?", "stock"), ("combien il me reste de shampoing", "stock"), ("J'ai reçu 3 shampoings", "stock_bouger"), ("retire 2 tubes de couleur du stock", "stock_bouger"), ("ouvre le stock", "aller"),
    # Ce qui marchait avant continue d'aller au même endroit.
    ("Mets Nora jeudi à 14h", None), ("Annule le rendez-vous de Nora", None), ("Déplace celui de 15h à demain", None), ("Mes rendez-vous de demain", None), ("Qui n'est pas revenu ?", None), ("Mes créneaux libres", None),
    ("Quels appels manqués dois-je rappeler ?", None), ("Mes chiffres du mois", None), ("Écris à Nora : voici mon lien de réservation", None), ("Dis à Nora que je ferme vendredi et que mes horaires changent", None), ("J'ai fini d'appeler le comptable", None),
])
def test_every_part_of_the_site_is_recognised(text, kind):
    assert _kind(text) == kind


@pytest.mark.parametrize("text", ["Rappelle-moi de changer mes horaires", "Retiens que je ne travaille pas le mercredi", "Organise ma journée", "As-tu des idées ?", "Mes tâches"])
def test_tasks_and_memory_keep_their_meaning(text):
    from venio.modules import assistant_pilot
    assert understand(text, WED).kind in assistant_pilot.KINDS


@pytest.mark.parametrize("text,a,b", [
    ("du 3 au 10 janvier", date(2027, 1, 3), date(2027, 1, 10)), ("du 28 au 3 janvier", date(2026, 12, 28), date(2027, 1, 3)), ("jusqu'a vendredi", WED, date(2026, 12, 25)), ("vendredi", date(2026, 12, 25), date(2026, 12, 25)),
    ("du vendredi au lundi", date(2026, 12, 25), date(2026, 12, 28)), ("ce week-end", date(2026, 12, 26), date(2026, 12, 27)), ("la semaine prochaine", date(2026, 12, 28), date(2027, 1, 3)),
])
def test_periods(text, a, b):
    assert site.span(text, WED) == (a, b)


def test_hours_and_answers_to_a_question():
    assert site.ranges("de 9h a 12h et de 14h30 a 19h") == [(time(9), time(12)), (time(14, 30), time(19))] and site.ranges("9h-18h") == [(time(9), time(18))]
    assert site.complete("Passe Coupe à", "35") == "Passe Coupe à 35 €" and site.complete("Enregistre un achat de … pour Nora", "42") == "Enregistre un achat de 42 € pour Nora" and site.complete("Ferme", "vendredi") == "Ferme vendredi"


# ------------------------------------------------------------------ horaires

async def test_close_then_reopen_a_day(client_factory, db):
    pro, slug = await _pro(client_factory)
    t, day = await _t(db, slug), next_open_day(3)
    await _book(pro, db, t, day)
    ask = await _ask(pro, "Ferme")
    assert "Quel jour" in ask["text"] and not ask["actions"]
    out = await _ask(pro, f"le {day.day}/{day.month}", ask["context"])   # la réponse complète la phrase
    assert "1 rendez-vous déjà pris reste" in out["actions"][0]["summary"]
    assert await db.fetchval("SELECT count(*) FROM time_off WHERE tenant_id = $1", t) == 0   # rien avant l'accord
    assert (await _yes(pro, out)).startswith(f"/app/agenda?jour={day}")
    svc = (await pro.get("/api/settings/services")).json()[0]["id"]
    slots = lambda: pro.get("/api/agenda/slots", params={"service_id": svc, "from": str(day), "days": 1})   # noqa: E731
    assert not any(d["slots"] for d in (await slots()).json()["days"])
    assert await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1 AND status = 'confirmed'", t) == 1   # le rendez-vous reste
    await _yes(pro, await _ask(pro, f"Rouvre le {day.day}/{day.month}"))
    assert any(d["slots"] for d in (await slots()).json()["days"])


async def test_weekly_hours_keep_the_other_days(client_factory, db):
    pro, slug = await _pro(client_factory)
    before = (await pro.get("/api/settings/resources")).json()[0]["rules"]
    out = await _ask(pro, "Je ne travaille pas le mercredi après-midi")
    assert "chaque semaine" in out["actions"][0]["summary"]
    await _yes(pro, out)
    after = (await pro.get("/api/settings/resources")).json()[0]["rules"]
    assert [r for r in after if r["weekday"] != 3] == [r for r in before if r["weekday"] != 3]
    assert after != before and all(r["end_time"] <= "13:00" for r in after if r["weekday"] == 3)
    await _yes(pro, await _ask(pro, "Change mes horaires du mercredi : 9h à 12h et de 14h à 18h"))
    assert [(r["start_time"], r["end_time"]) for r in (await pro.get("/api/settings/resources")).json()[0]["rules"] if r["weekday"] == 3] == [("09:00", "12:00"), ("14:00", "18:00")]


async def test_open_one_day(client_factory, db):
    pro, slug = await _pro(client_factory)
    d = datetime.now(PARIS).date() + timedelta(days=(6 - datetime.now(PARIS).weekday()) % 7 or 7)
    await _yes(pro, await _ask(pro, "Ouvre dimanche de 10h à 13h"))
    assert await db.fetchrow("SELECT day, start_time, end_time FROM special_hours WHERE tenant_id = $1", await _t(db, slug)) == (d, time(10), time(13))


# ------------------------------------------------------------------ prestations

async def test_prices_and_services(client_factory):
    pro, _ = await _pro(client_factory)
    first = (await pro.get("/api/settings/services")).json()[0]
    ask = await _ask(pro, f"Change le prix de {first['name']}")
    assert "À quel prix" in ask["text"]
    out = await _ask(pro, "35", ask["context"])
    assert "35 €" in out["actions"][0]["summary"]
    await _yes(pro, out)
    await _yes(pro, await _ask(pro, f"Augmente {first['name']} de 5 €"))
    await _yes(pro, await _ask(pro, f"Mets {first['name']} à 50 minutes"))
    now = next(s for s in (await pro.get("/api/settings/services")).json() if s["id"] == first["id"])
    assert (now["price_cents"], now["duration_min"]) == (4000, 50)
    assert {k: now[k] for k in ("meeting_type", "min_notice_min", "resource_ids", "category")} == {k: first[k] for k in ("meeting_type", "min_notice_min", "resource_ids", "category")}
    ask = await _ask(pro, "Ajoute une prestation Massage du crâne à 18,50 €")
    assert "Combien de temps" in ask["text"]
    await _yes(pro, await _ask(pro, "20 minutes", ask["context"]))
    new = next(s for s in (await pro.get("/api/settings/services")).json() if s["name"] == "Massage du crâne")
    assert (new["price_cents"], new["duration_min"], new["is_active"]) == (1850, 20, True)
    assert "18,50 €" in (await _ask(pro, "Combien coûte le massage du crâne ?"))["text"]
    await _yes(pro, await _ask(pro, "Masque la prestation Massage du crâne"))
    assert not next(s for s in (await pro.get("/api/settings/services")).json() if s["id"] == new["id"])["is_active"]


# ------------------------------------------------------------------ clients

async def test_clients_by_voice(client_factory, db):
    pro, slug = await _pro(client_factory)
    href = await _yes(pro, await _ask(pro, "Ajoute la cliente inès faure 06 39 98 11 22"))
    key = href.split("fiche=")[1]
    d = (await pro.get("/api/clients/detail", params={"key": key})).json()
    assert (d["first_name"], d["last_name"], d["phone"]) == ("Inès", "Faure", "+33639981122")
    await _yes(pro, await _ask(pro, "Note sur Inès : préfère le matin"))
    await _yes(pro, await _ask(pro, "Note sur Inès : allergique aux longues attentes"))
    await _yes(pro, await _ask(pro, "Le mail d'Inès est ines@exemple.fr"))
    d = (await pro.get("/api/clients/detail", params={"key": key})).json()
    assert d["note"] == "préfère le matin\nallergique aux longues attentes" and d["email"] == "ines@exemple.fr"
    t = await _t(db, slug)
    await _visit(db, t, "Marc", 0, status="confirmed")
    await db.execute("UPDATE booking SET starts_at = now() - interval '2 hours', ends_at = now() - interval '90 minutes', time_range = tstzrange(now() - interval '2 hours', now() - interval '90 minutes') WHERE tenant_id = $1", t)
    out = await _ask(pro, "marc n'est pas venu")
    assert "absent" in out["actions"][0]["summary"]
    await _yes(pro, out)
    assert await db.fetchval("SELECT status FROM booking WHERE tenant_id = $1", t) == "no_show"


# ------------------------------------------------------------------ avis, fidélité, promotions

async def test_review_reply_waits_for_agreement(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Camille", -3)
    b = await db.fetchval("SELECT id FROM booking WHERE tenant_id = $1", t)
    await db.execute("INSERT INTO review (tenant_id, booking_id, token_hash, author_name, service_name, visit_at, rating, comment, status, submitted_at) VALUES ($1, $2, '\x01'::bytea, 'Camille R.', 'Coupe', now(), 5, 'Parfait', 'published', now())", t, b)
    assert "1 attend une réponse" in (await _ask(pro, "Mes avis"))["text"]
    out = await _ask(pro, "Réponds à l'avis de Camille : Merci, à bientôt !")
    assert await db.fetchval("SELECT reply FROM review WHERE tenant_id = $1", t) is None
    await _yes(pro, out)
    assert await db.fetchval("SELECT reply FROM review WHERE tenant_id = $1", t) == "Merci, à bientôt !"


async def test_loyalty_counts_once(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    assert "n'est pas activé" in (await _ask(pro, "Ajoute un tampon à Nora"))["text"]
    await db.execute("INSERT INTO loyalty_program (tenant_id, enabled, mode, stamps_goal, reward_label) VALUES ($1, true, 'tampons', 10, 'Un soin offert')", t)
    await _visit(db, t, "Nora", -5, email="nora@exemple.fr")
    await _yes(pro, await _ask(pro, "Crée une carte de fidélité pour Nora"))
    out = await _ask(pro, "Ajoute un tampon à Nora")
    assert "1 sur 10" in out["actions"][0]["summary"]
    await _yes(pro, out)
    assert (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 409   # une seule fois
    assert "1 tampon sur 10" in (await _ask(pro, "La carte de fidélité de Nora"))["text"]


async def test_promotion_from_start_to_stop(client_factory):
    pro, _ = await _pro(client_factory)
    name = (await pro.get("/api/settings/services")).json()[0]["name"]
    ask = await _ask(pro, "Lance une promo")
    assert "De combien" in ask["text"]
    ask = await _ask(pro, "20 %", ask["context"])
    assert "quelle prestation" in ask["text"]
    await _yes(pro, await _ask(pro, name, ask["context"]))
    [p] = (await pro.get("/api/promotions")).json()["promotions"]
    assert (p["kind"], p["value"], p["status"], len(p["service_ids"])) == ("percent", 20, "running", 1)
    await _yes(pro, await _ask(pro, "Arrête la promo"))
    assert (await pro.get("/api/promotions")).json()["promotions"][0]["status"] == "off"


# ------------------------------------------------------------------ équipe, appels, page

async def test_leave_calls_page_and_draft(client_factory, db):
    pro, slug = await _pro(client_factory)
    t, day = await _t(db, slug), next_open_day(6)
    res = await db.fetchrow("SELECT id, name FROM resource WHERE tenant_id = $1 LIMIT 1", t)
    await db.execute("INSERT INTO absence (tenant_id, resource_id, type, start_date, end_date, days, minutes, status) VALUES ($1, $2, 'cp', $3, $3, 1, 420, 'pending')", t, res["id"], day)
    assert "demande de congé" in (await _ask(pro, "Qui est absent ?"))["text"]
    await _yes(pro, await _ask(pro, f"Accepte le congé de {res['name'].split()[0].capitalize()}"))
    assert await db.fetchval("SELECT status FROM absence WHERE tenant_id = $1", t) == "approved"
    was = (await pro.get("/api/missed-calls/settings")).json()["enabled"]
    await _yes(pro, await _ask(pro, f"{'Coupe' if was else 'Active'} la réponse aux appels manqués"))
    assert (await pro.get("/api/missed-calls/settings")).json()["enabled"] is not was
    old = (await pro.get("/api/settings/profile")).json()["public_profile"]
    await _yes(pro, await _ask(pro, "Change ma phrase d'accueil : Le salon qui prend son temps"))
    assert (await pro.get("/api/settings/profile")).json()["public_profile"] == {**old, "tagline": "Le salon qui prend son temps"}
    await _yes(pro, await _ask(pro, "Prépare une publication : deux places samedi matin, qui vient ?"))
    [post] = (await pro.get("/api/instagram/publications")).json()["items"]
    assert post["state"] == "brouillon" and post["caption"].startswith("Deux places")


async def test_stock_by_voice(client_factory):
    pro, _ = await _pro(client_factory)
    assert "vide" in (await _ask(pro, "Mon stock"))["text"]
    r = await pro.post("/api/stock/items", json={"name": "Shampoing doux", "pack_label": "flacon", "unit": "ml", "per_pack": 500, "alert_at": 600, "quantity": 500})
    assert r.status_code == 201, r.text
    assert "1 produit à commander" in (await _ask(pro, "Que dois-je commander ?"))["text"] and "500 ml" in (await _ask(pro, "Combien il me reste de shampoing ?"))["text"]
    left = lambda d: d["items"][0]["quantity"]   # noqa: E731
    out = await _ask(pro, "J'ai reçu 3 shampoings")
    assert "3 flacons, soit 1500 ml. Il en restera 2000 ml" in out["actions"][0]["summary"] and left((await pro.get("/api/stock")).json()) == 500
    await _yes(pro, out)
    await _yes(pro, await _ask(pro, "J'ai utilisé 30 ml de shampoing"))
    assert left((await pro.get("/api/stock")).json()) == 1970
    assert (await _ask(pro, "je dois commander du shampoing"))["text"].startswith("C'est noté")   # une tâche, pas une question


# ------------------------------------------------------------------ limites

async def test_money_and_deletion_stay_with_the_person(client_factory):
    pro, _ = await _pro(client_factory)
    for text, href in (("Résilie mon abonnement", "/app/abonnement"), ("Supprime mon compte", "/app/profil"), ("Supprime la fiche de Nora", "/app/clients")):
        out = await _ask(pro, text)
        assert not out["actions"] and out["rows"][0]["href"] == href


async def test_what_it_cannot_do_is_said(client_factory):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, "Crée une facture pour Nora")
    assert "ne fait pas de factures" in out["text"] and out["suggestions"] == ["Rappelle-moi de faire la facture de Nora demain"]
    out = await _ask(pro, "refais-moi la décoration de la vitrine")
    assert out["rows"][0]["href"] == "/app/ma-page" and not out["actions"]


async def test_opening_a_page(client_factory, db):
    pro, slug = await _pro(client_factory)
    assert (await _ask(pro, "Ouvre mes avis"))["go"] == "/app/avis" and (await _ask(pro, "Va dans mes horaires"))["go"] == "/app/parametres?onglet=horaires"
    key = await _visit(db, await _t(db, slug), "Nora", -5)
    assert (await _ask(pro, "Ouvre la fiche de Nora"))["go"] == f"/app/clients?fiche={key}"


async def test_rights_are_checked_when_asking_and_when_doing(client_factory, db):
    pro, slug = await _pro(client_factory)
    name = (await pro.get("/api/settings/services")).json()[0]["name"]
    card = (await _ask(pro, f"Passe {name} à 10 €"))["actions"][0]["id"]
    await db.execute("UPDATE membership SET role = 'member' WHERE tenant_id = $1", await _t(db, slug))
    assert (await pro.post(f"/api/assistant/actions/{card}/confirm")).status_code == 403   # le droit a été retiré entre-temps
    out = await _ask(pro, f"Passe {name} à 10 €")
    assert not out["actions"] and "réservé au responsable" in out["text"]
    assert (await _ask(pro, "Ferme demain"))["actions"]   # l'accueil peut bloquer l'agenda, comme à l'écran


async def test_one_business_never_touches_another(client_factory, db):
    a, slug_a = await _pro(client_factory)
    b, _ = await _pro(client_factory)
    key = await _visit(db, await _t(db, slug_a), "Nora", -5)
    assert not (await _ask(b, "Note sur Nora : essai"))["actions"]
    card = (await _ask(a, "Note sur Nora : essai"))["actions"][0]["id"]
    assert (await b.post(f"/api/assistant/actions/{card}/confirm")).status_code == 409
    assert await db.fetchval("SELECT note FROM client WHERE id = $1", key) == ""


# ------------------------------------------------------------------ ce qu'il remarque tout seul

async def _seen(pro, kind):
    return [i for i in (await pro.get("/api/assistant/pilot")).json()["initiatives"] if i["kind"] == kind]


async def test_notices_a_review_and_a_leave_request(client_factory, db):
    pro, slug = await _pro(client_factory)
    t, day = await _t(db, slug), next_open_day(6)
    await _visit(db, t, "Camille", -3)
    b = await db.fetchval("SELECT id FROM booking WHERE tenant_id = $1", t)
    await db.execute("INSERT INTO review (tenant_id, booking_id, token_hash, author_name, service_name, visit_at, rating, comment, status, submitted_at) VALUES ($1, $2, '\\x02'::bytea, 'Camille R.', 'Coupe', now(), 2, 'Trop long', 'published', now())", t, b)
    res = await db.fetchval("SELECT id FROM resource WHERE tenant_id = $1 LIMIT 1", t)
    await db.execute("INSERT INTO absence (tenant_id, resource_id, type, start_date, end_date, days, minutes, status) VALUES ($1, $2, 'cp', $3, $3, 1, 420, 'pending')", t, res, day)
    [r], [c] = await _seen(pro, "avis"), await _seen(pro, "conge")
    assert "Je suis désolé" in r["action"] and "2 sur 5" in r["title"] and "Aucun rendez-vous" in c["why"]
    await db.execute("UPDATE membership SET role = 'member' WHERE tenant_id = $1", t)   # l'accueil ne voit ni ne valide ces sujets
    assert not await _seen(pro, "avis") and not await _seen(pro, "conge")
    assert (await pro.post(f"/api/assistant/pilot/initiatives/{c['id']}/confirm")).status_code == 403
    await db.execute("UPDATE membership SET role = 'owner' WHERE tenant_id = $1", t)
    for i in (r, c):
        assert (await pro.post(f"/api/assistant/pilot/initiatives/{i['id']}/confirm")).status_code == 200
    assert (await db.fetchval("SELECT reply FROM review WHERE tenant_id = $1", t)).startswith("Bonjour Camille") and await db.fetchval("SELECT status FROM absence WHERE tenant_id = $1", t) == "approved"
    assert (await pro.put("/api/assistant/pilot/levels", json={"key": "avis", "level": 4})).status_code == 422   # une réponse publique garde toujours l'accord


async def test_forgotten_stamps_alone_then_undone(client_factory, db):
    from test_autonomy import _level, _run_alone
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await db.execute("INSERT INTO loyalty_program (tenant_id, enabled, mode, stamps_goal, reward_label) VALUES ($1, true, 'tampons', 10, 'Un soin offert')", t)
    await _visit(db, t, "Nora", -1)
    await db.execute("INSERT INTO loyalty_card (tenant_id, contact_id, token, number, created_at) SELECT tenant_id, id, gen_random_uuid()::text, '12345678', now() - interval '9 days' FROM contact WHERE tenant_id = $1", t)
    [i] = await _seen(pro, "tampon")
    assert i["title"] == "1 client n'a pas eu son tampon." and not i["alone"]
    await _level(pro, "tampon", 4)
    assert await _run_alone(db, t) == 1 and await db.fetchval("SELECT stamps FROM loyalty_card WHERE tenant_id = $1", t) == 1
    assert await _run_alone(db, t) == 0 and not await _seen(pro, "tampon")   # une seule fois
    r = await pro.post(f"/api/assistant/pilot/initiatives/{i['id']}/undo")
    assert r.json()["result"] == "Annulé : 1 tampon retiré." and await db.fetchval("SELECT stamps FROM loyalty_card WHERE tenant_id = $1", t) == 0
    assert not await _seen(pro, "tampon")   # annulé : il ne le repropose pas
