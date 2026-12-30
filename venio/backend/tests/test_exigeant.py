"""Les phrases du client exigeant (exigeant/README.md) : chaque reproche corrigé laisse ici de quoi ne plus jamais casser."""
import re
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import asyncpg
import pytest

from conftest import next_open_day, signup
from test_autonomy import _ask, _book
from test_lots import _pro, _t, _visit
from venio.modules.understand import clash, find_time, spoken, understand

TUE, PARIS = date(2026, 12, 29), ZoneInfo("Europe/Paris")


@pytest.fixture
async def db(database):
    c = await asyncpg.connect(database["admin_url"])
    yield c
    await c.close()


# ------------------------------------------------------------------ ne jamais préparer l'inverse

@pytest.mark.parametrize("text", ["Ne mets pas Nora jeudi", "ne ferme pas vendredi", "N'annule pas Nora", "annule pas Nora", "surtout n'annule pas le rendez-vous de Nora", "je veux pas annuler Nora", "Ne décale pas Nora", "n'envoie rien à Nora",
                                  "Ne change pas le prix de la coupe", "n'envoie plus de SMS à Nora", "Finalement ne mets pas Rose demain", "il ne faut pas fermer samedi"])
async def test_a_no_is_a_no(client_factory, db, text):
    assert understand(text, TUE).kind == "refus"
    pro, slug = await _pro(client_factory)
    await _visit(db, await _t(db, slug), "Nora", -40, "nora@exemple.fr")
    out = await _ask(pro, text)
    assert out["actions"] == [] and "Rien n'a été changé" in out["text"]


@pytest.mark.parametrize("text,kind", [("N'oublie pas d'appeler Nora", "tache"), ("Nora n'est pas venue", None), ("Je ne travaille pas vendredi", None), ("Qui n'est pas revenu ?", "relances"), ("Mets plus de temps pour la coupe", None), ("Appelle Nora", "appeler")])
def test_not_every_negation_is_a_refusal(text, kind):
    w = understand(text, TUE)
    assert w.kind not in ("refus", "laisser") and (kind is None or w.kind == kind)


@pytest.mark.parametrize("text", ["laisse tomber", "Non merci", "en fait annule", "oublie ça", "non laisse", "tant pis", "Annule tout"])
def test_letting_go(text):
    assert understand(text, TUE).kind == "laisser"


# ------------------------------------------------------------------ le bon jour, la bonne heure

@pytest.mark.parametrize("text,day,at", [
    ("Mets Nora pas jeudi mais vendredi à 14h", date(2027, 1, 1), time(14)), ("Mets Nora vendredi, pas jeudi, à 14h", date(2027, 1, 1), time(14)), ("mets nora jeudi euh non vendredi à 14h", date(2027, 1, 1), time(14)),
    ("Mets Nora lundi en huit à 10h", date(2027, 1, 11), time(10)), ("Mets Nora jeudi de la semaine prochaine à 10h", date(2027, 1, 7), time(10)), ("Mets Nora dans quinze jours à 10h", date(2027, 1, 12), time(10)),
    ("mets nora demain à quatorze heures trente", date(2026, 12, 30), time(14, 30)), ("mets nora demain à deux heures et demie", date(2026, 12, 30), time(14, 30)), ("mets Nora demain à 2h", date(2026, 12, 30), time(14)),
    ("mets Nora demain à neuf heures", date(2026, 12, 30), time(9)), ("met nora jeudi 14h stp", date(2026, 12, 31), time(14)), ("nora jeudi 14h", date(2026, 12, 31), time(14)), ("Une couleur pour Nora vendredi à 10h", date(2027, 1, 1), time(10)),
    ("Nora veut venir vendredi à 10h", date(2027, 1, 1), time(10)), ("mets Nora jeudi à 14", date(2026, 12, 31), time(14)),
])
def test_booking_words(text, day, at):
    w = understand(text, TUE)
    assert (w.kind, w.day, w.at, [n.lower() for n in w.names]) == ("rdv", day, at, ["nora"])


@pytest.mark.parametrize("text,day,source", [("Déplace Nora de lundi à vendredi", date(2027, 1, 1), date(2027, 1, 4)), ("Déplace le rendez-vous de Nora de demain à jeudi", date(2026, 12, 31), date(2026, 12, 30)), ("décale nora à jeudi", date(2026, 12, 31), None)])
def test_a_move_goes_to_the_second_day(text, day, source):
    w = understand(text, TUE)
    assert (w.kind, w.day, w.source) == ("deplacer", day, source)


@pytest.mark.parametrize("text,a,b", [("Mets Nora jeudi après 17h", time(17), time(23, 59)), ("Mets Nora demain matin", time(0), time(12)), ("mets nora jeudi en fin de matinée", time(10, 30), time(12, 30)), ("Mets Nora jeudi entre 14h et 16h", time(14), time(16))])
def test_a_moment_is_not_an_hour(text, a, b):
    w = understand(text, TUE)
    assert w.kind == "rdv" and w.at is None and w.part[:2] == (a, b)


def test_a_duration_is_not_an_hour():
    w = understand("Rappelle-moi dans 2 heures d'appeler Nora", TUE)
    assert (w.kind, w.at, w.delay) == ("tache", None, 120) and find_time("dans 2 heures") is None


async def test_a_reminder_in_two_hours_has_its_hour(client_factory):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, "Rappelle-moi dans 2 heures d'appeler Nora")
    due = datetime.now(PARIS) + timedelta(hours=2)
    assert out["rows"][0]["title"] == "Appeler Nora" and "Sans date" not in out["rows"][0]["sub"] and f"{due.hour}" in out["rows"][0]["sub"]


# ------------------------------------------------------------------ la bonne personne, le bon rendez-vous

async def _two(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    for name, last in (("Sophie", "Martin"), ("Sophie", "Le Goff"), ("Rose", "Petit")):
        await _visit(db, t, name, -40, f"{last[:2].lower()}{name.lower()}@exemple.fr")
        await db.execute("UPDATE contact SET last_name = $2 WHERE tenant_id = $1 AND last_name = 'Test'", t, last)
        await db.execute("UPDATE client SET last_name = $2 WHERE tenant_id = $1 AND last_name = 'Test'", t, last)
    return pro, t


async def test_two_sophies_one_question_and_the_request_goes_on(client_factory, db):
    pro, _ = await _two(client_factory, db)
    day = next_open_day(3)
    out = await _ask(pro, f"Mets Sophie le {day.day}/{day.month:02d} à 10h")
    assert out["actions"] == [] and set(out["suggestions"]) == {"Sophie Martin", "Sophie Le Goff"}
    out = await _ask(pro, "Martin", out["context"])
    assert len(out["actions"]) == 1 and "Sophie Martin" in out["actions"][0]["summary"] and "10:00" in out["actions"][0]["summary"], out


async def test_two_people_are_not_one_name(client_factory, db):
    pro, _ = await _two(client_factory, db)
    out = await _ask(pro, "Mets Sophie et Rose demain à 14h")
    assert out["actions"] == [] and "Une personne à la fois" in out["text"]


async def test_a_new_client_is_created_with_the_booking_after_a_yes(client_factory, db):
    pro, slug = await _pro(client_factory)
    t, day = await _t(db, slug), next_open_day(3)
    out = await _ask(pro, f"Mets une nouvelle cliente Julie Roux le {day.day}/{day.month:02d} à 10h, son numéro c'est 06 39 98 01 01")
    [a] = out["actions"]
    assert "Julie Roux (nouvelle fiche, 06 39 98 01 01)" in a["summary"] and await db.fetchval("SELECT count(*) FROM contact WHERE tenant_id = $1", t) == 0
    assert (await pro.post(f"/api/assistant/actions/{a['id']}/confirm")).status_code == 200
    row = await db.fetchrow("SELECT first_name, last_name, phone FROM contact WHERE tenant_id = $1", t)
    assert tuple(row) == ("Julie", "Roux", "+33639980101") and await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1", t) == 1


async def test_a_misheard_name_never_creates_a_client(client_factory, db):
    pro, slug = await _pro(client_factory)
    day = next_open_day(3)
    out = await _ask(pro, f"Mets Norra le {day.day}/{day.month:02d} à 10h")
    assert out["actions"] == [] and "nouvelle personne" in out["text"] and out["suggestions"][0].startswith("Nouveau client Norra")


async def test_cancelling_names_the_right_day(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    first, last = next_open_day(2), next_open_day(9)
    await _book(pro, db, t, first)
    out = await _ask(pro, f"Annule Yanis le {last.day}/{last.month:02d}")
    assert out["actions"] == [] and "n'a pas de rendez-vous" in out["text"]
    out = await _ask(pro, f"Yanis ne vient pas le {first.day}/{first.month:02d}")
    assert len(out["actions"]) == 1 and out["actions"][0]["summary"].startswith("Annuler le rendez-vous de Yanis")


async def test_changing_the_hour_replaces_the_card_and_keeps_the_day(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Nora", -40, "nora@exemple.fr")
    day = next_open_day(3)
    one = await _ask(pro, f"Mets Nora le {day.day}/{day.month:02d} à 10h")
    two = await _ask(pro, "non plutôt 15h", one["context"])
    assert "15:00" in two["actions"][0]["summary"]
    assert (await pro.post(f"/api/assistant/actions/{one['actions'][0]['id']}/confirm")).status_code == 409   # l'ancienne carte ne peut plus réserver en double
    assert (await pro.post(f"/api/assistant/actions/{two['actions'][0]['id']}/confirm")).status_code == 200
    moved = await _ask(pro, "décale Nora à 16h")
    assert "16:00" in moved["actions"][0]["summary"] and moved["actions"][0]["summary"].count(f"{day.day} ") == 2   # le même jour


async def test_another_question_is_not_the_answer_to_the_last_one(client_factory, db):
    pro, slug = await _pro(client_factory)
    await _visit(db, await _t(db, slug), "Nora", -40, "nora@exemple.fr")
    out = await _ask(pro, "Mets Nora demain")
    assert out["context"]["intent"] == "rdv"
    assert "rendez-vous demain" in (await _ask(pro, "Mes rendez-vous de demain", out["context"]))["text"]


# ------------------------------------------------------------------ prix, fermetures : pas de valeur inventée

async def test_a_raise_needs_a_starting_price(client_factory, db):
    pro, slug = await _pro(client_factory)
    svc = (await pro.get("/api/settings/services")).json()[0]["name"]
    out = await _ask(pro, f"Augmente {svc} de 5 euros")
    assert out["actions"] == [] and "pas encore de prix" in out["text"]


async def test_closing_at_an_hour_does_not_close_the_day(client_factory):
    pro, _ = await _pro(client_factory)
    day = next_open_day(3)
    out = await _ask(pro, f"Je ferme à 16h le {day.day}/{day.month:02d}")
    assert "à partir de 16h" in out["actions"][0]["summary"]
    out = await _ask(pro, "Je ferme plus tôt demain")
    assert out["actions"] == [] and "quelle heure" in out["text"]
    out = await _ask(pro, "17h", out["context"])
    assert "à partir de 17h" in out["actions"][0]["summary"]


# ------------------------------------------------------------------ répondre à la question posée

@pytest.mark.parametrize("text,start", [("bonjour", "Bonjour"), ("merci", "Avec plaisir"), ("laisse tomber", "D'accord"), ("ça marche pas ton truc", "Désolé"), ("j'ai 20 min de retard préviens les clientes", "Plus personne n'est attendu")])
async def test_everyday_words_get_an_answer(client_factory, text, start):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, text)
    assert out["text"].startswith(start) and out["actions"] == []


async def test_when_and_how_much(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    day = next_open_day(2)
    await _book(pro, db, t, day, "10:00")
    said = f"le {day.day}/{day.month:02d}"
    assert "à 10h" in (await _ask(pro, "Yanis il vient quand"))["text"]
    assert "Vous finissez à" in (await _ask(pro, f"À quelle heure je finis {said} ?"))["text"]
    assert "Prochain rendez-vous" in (await _ask(pro, "c'est quoi mon prochain rdv"))["text"]
    out = await _ask(pro, f"Annule tout {said}")
    assert out["actions"] == [] and "un par un" in out["text"] and out["suggestions"][0] == "Annule Yanis"
    await _visit(db, t, "Nora", -3, "nora@exemple.fr")
    assert "n'ont pas encore de prix" in (await _ask(pro, "Combien j'ai gagné ?"))["text"]
    assert "Non, " in (await _ask(pro, f"Est-ce que je suis libre {said} à 10h ?"))["text"] and "Oui, " in (await _ask(pro, f"Est-ce que je suis libre {said} à 15h ?"))["text"]


# ------------------------------------------------------------------ manche 1, réplique de Maëlle

SALON = ["Coupe femme (shampoing, coupe, brushing)", "Coupe homme", "Coupe enfant (moins de 12 ans)", "Shampoing et brushing", "Couleur racines ou complète", "Mèches ou balayage", "Soin profond"]


@pytest.mark.parametrize("text,want", [
    ("Mets Jean samedi à 14h30 pour une coupe homme", ["Coupe homme"]), ("une coupe enfant pour Karim jeudi 10h", ["Coupe enfant (moins de 12 ans)"]), ("Mets Nora jeudi 14h pour un brushing", ["Shampoing et brushing"]),
    ("un shampoing brushing pour Nora", ["Shampoing et brushing"]), ("Mets Karim jeudi à 11h moins le quart", []), ("Mets Nora pour une permanente", []), ("des mèches pour Rose", ["Mèches ou balayage"]), ("une couleur pour Rose", ["Couleur racines ou complète"]),
    ("Mets Nora pour une coupe", SALON[:3]),
])
def test_the_service_that_was_said(text, want):
    from venio.modules.assistant_local import _named_services
    assert [s["nom"] for s in _named_services(text, ["Nora", "Rose", "Karim", "Jean"], {"prestations": [{"nom": n} for n in SALON]})[0]] == want


def test_two_services_at_once_are_a_question():
    from venio.modules.assistant_local import _named_services
    assert len(_named_services("Mets Nora jeudi pour couleur et coupe", ["Nora"], {"prestations": [{"nom": n} for n in SALON]})[0]) > 1


def _day(ahead: int) -> date:
    """Un jour où un salon de coiffure est ouvert : ni lundi, ni férié."""
    d = next_open_day(ahead)
    return d if d.isoweekday() != 1 else next_open_day((d - date.today()).days + 1)


async def _salon(client_factory, db):
    from conftest import signup
    pro = client_factory()
    await signup(pro, "coiffure")
    t = await _t(db, (await pro.get("/api/settings/profile")).json()["slug"])
    await _visit(db, t, "Rose", -40, "rose@exemple.fr")
    return pro, t


async def test_an_unknown_service_is_asked_then_the_right_one_is_booked(client_factory, db):
    pro, _ = await _salon(client_factory, db)
    day = _day(3)
    out = await _ask(pro, f"Mets Rose le {day.day}/{day.month:02d} à 15h pour une permanente")
    assert out["actions"] == [] and "« permanente »" in out["text"]
    out = await _ask(pro, "Coupe homme", out["context"])
    assert len(out["actions"]) == 1 and "« Coupe homme »" in out["actions"][0]["summary"] and "15:00" in out["actions"][0]["summary"], out


@pytest.mark.parametrize("text", ["Est-ce que Rose a annulé son rendez-vous ?", "Rose ne veut plus annuler son rendez-vous", "finalement annule pas le rdv de Rose", "ne préviens pas Rose mais décale-la jeudi à 15h", "surtout n'écris pas à Rose"])
async def test_questions_and_opposites_prepare_nothing(client_factory, db, text):
    pro, _ = await _salon(client_factory, db)
    assert (await _ask(pro, text))["actions"] == []


async def test_two_bookings_which_one(client_factory, db):
    pro, t = await _salon(client_factory, db)
    a, b = _day(2), _day(8)
    for d in (a, b):
        await _book(pro, db, t, d, "11:00")
    keys = await db.fetchval("SELECT count(DISTINCT client_id) FROM contact WHERE tenant_id = $1 AND first_name = 'Yanis'", t)
    assert keys == 1
    out = await _ask(pro, "Annule le rendez-vous de Yanis")
    assert out["actions"] == [] and "2 rendez-vous à venir" in out["text"] and len(out["suggestions"]) == 2
    [card] = (await _ask(pro, out["suggestions"][1], out["context"]))["actions"]
    assert f" {b.day} " in card["summary"] and "Le client sera prévenu par e-mail" in card["summary"]
    out = await _ask(pro, "avance Yanis de 30 minutes")
    [card] = (await _ask(pro, "la première", out["context"]))["actions"]
    assert card["summary"].count(f" {a.day} ") == 2, card


async def test_letting_go_takes_the_card_away(client_factory, db):
    pro, _ = await _salon(client_factory, db)
    day = _day(3)
    out = await _ask(pro, f"Mets Rose le {day.day}/{day.month:02d} à 15h pour une coupe homme")
    aid = out["actions"][0]["id"]
    assert (await _ask(pro, "en fait annule", out["context"]))["dropped"] == [aid]
    assert (await pro.post(f"/api/assistant/actions/{aid}/confirm")).status_code == 409


async def test_nobody_is_told_without_an_address_and_it_is_said(client_factory, db):
    pro, t = await _salon(client_factory, db)
    await _visit(db, t, "Yvonne", -20, None, "+33639980005")
    day = _day(3)
    out = await _ask(pro, f"Mets Yvonne le {day.day}/{day.month:02d} à 15h pour une coupe homme")
    assert "aucun message ne partira" in out["actions"][0]["summary"]


async def test_a_holiday_is_said_before_the_yes(client_factory, db):
    pro, t = await _salon(client_factory, db)
    await _book(pro, db, t, _day(2))
    year = date.today().year + 1
    out = await _ask(pro, "Déplace Yanis au 1er mai à 10h" if date(year - 1, 5, 1) > date.today() else "Déplace Yanis au 1er janvier à 10h")
    assert out["actions"] == [] and "férié" in out["text"], out


async def test_thirty_minutes_earlier(client_factory, db):
    pro, t = await _salon(client_factory, db)
    await _book(pro, db, t, _day(2), "11:00")
    out = await _ask(pro, "Avance Yanis de 30 minutes")
    assert out["actions"] and "10:30" in out["actions"][0]["summary"], out


async def test_add_then_book_in_one_card(client_factory, db):
    pro, _ = await _salon(client_factory, db)
    day = _day(3)
    out = await _ask(pro, f"Ajoute la cliente Léa Morin 06 39 98 02 02 puis mets-la le {day.day}/{day.month:02d} à 16h")
    assert len(out["actions"]) == 1 and "Léa Morin (nouvelle fiche, 06 39 98 02 02)" in out["actions"][0]["summary"], out


async def test_writing_to_everyone_writes_to_no_one(client_factory, db):
    pro, t = await _salon(client_factory, db)
    day = _day(2)
    await _book(pro, db, t, day)
    ctx = (await _ask(pro, "Rose"))["context"]
    out = await _ask(pro, f"écris à toutes mes clientes que je ferme le {day.day}/{day.month:02d}", ctx)
    assert out["actions"] == [] and "Je n'ai écrit à personne" in out["text"] and "Yanis" in out["rows"][0]["title"]


def test_chez():
    from venio.words import chez
    assert (chez("Chez Maëlle"), chez("Studio Nora")) == ("chez Maëlle", "chez Studio Nora")


# ------------------------------------------------------------------ manche 1, deuxième réplique

@pytest.mark.parametrize("text,day,at", [("Décale Nora de 9h à 10h demain", date(2026, 12, 30), time(10)), ("Décale Nora demain de 9h à 14h", date(2026, 12, 30), time(14)), ("Décale Nora de 9h30 à 15h jeudi", date(2026, 12, 31), time(15)),
                                         ("Nora ne peut plus demain, mets-la jeudi à 15h", date(2026, 12, 31), time(15))])
def test_from_one_hour_to_another(text, day, at):
    w = understand(text, TUE)
    assert (w.kind, w.names, w.day, w.at, w.delay) == ("deplacer", ["Nora"], day, at, None)


@pytest.mark.parametrize("text", ["recule Nora d'une heure", "pousse Nora d'une heure", "retarde Nora d'une heure", "Décale Nora d'une heure"])
def test_one_hour_later_is_not_one_o_clock(text):
    w = understand(text, TUE)
    assert (w.kind, w.delay, w.at) == ("deplacer", 60, None)


@pytest.mark.parametrize("text", ["évite de mettre Nora jeudi à 14h", "arrête d'écrire à Nora", "pas la peine de prévenir Rose", "Ne décale pas Nora, annule-la"])
def test_other_ways_to_say_no(text):
    assert understand(text, TUE).kind == "refus"


@pytest.mark.parametrize("text", ["Je ferme à quelle heure samedi ?", "On ferme samedi ?", "Je travaille samedi de 9h à 18h ?"])
def test_a_question_never_closes_the_shop(text):
    from venio.modules import assistant_site
    assert assistant_site.recognise(text)[0] == "horaires"


def test_first_saturday_of_february():
    assert understand("Mets Karim le premier samedi de février à 13h", TUE).day == date(2027, 2, 6)


async def test_a_new_question_is_not_a_choice(client_factory, db):
    pro, t = await _salon(client_factory, db)
    for d in (_day(2), _day(8)):
        await _book(pro, db, t, d, "11:00")
    out = await _ask(pro, "Annule le rendez-vous de Yanis")
    assert (await _ask(pro, "c'est quoi mon premier rdv demain", out["context"]))["actions"] == []


async def test_after_a_card_only_the_service_changes(client_factory, db):
    pro, _ = await _salon(client_factory, db)
    day = _day(3)
    one = await _ask(pro, f"Mets Rose le {day.day}/{day.month:02d} à 15h pour une coupe homme")
    two = await _ask(pro, "plutôt une couleur", one["context"])
    assert "« Couleur racines ou complète » pour Rose" in two["actions"][0]["summary"] and "15:00" in two["actions"][0]["summary"] and two["dropped"] == [one["actions"][0]["id"]], two


async def test_what_must_be_said_before_the_yes(client_factory, db):
    pro, t = await _salon(client_factory, db)
    day = _day(2)
    await _book(pro, db, t, day, "11:00")
    said = f"le {day.day}/{day.month:02d}"
    assert "déjà un rendez-vous ce jour-là, à 11h" in (await _ask(pro, f"Mets Yanis {said} à 15h pour une coupe homme"))["text"]
    assert "au nom de Rose Test" in (await _ask(pro, f"Mets la fille de Rose {said} à 16h pour une coupe enfant"))["text"]
    out = await _ask(pro, f"Sans prévenir Yanis, annule son rendez-vous {said}")
    assert "Aucun message ne partira" in out["actions"][0]["summary"]   # le client n'est pas prévenu, et c'est dit
    out = await _ask(pro, f"N'oublie pas de mettre Rose {said} à 14h")
    assert "Rien n'est réservé" in out["text"] and out["suggestions"][0].startswith("Mets Rose")


# ------------------------------------------------------------------ manche 2 : Yann, artisan, tout à la voix

WED = date(2026, 12, 30)


@pytest.mark.parametrize("said,written", [
    ("bloque demain de quatorze heures à seize heures", "bloque demain de 14h à 16h"), ("mardi à dix heures et demie", "mardi à 10h30"), ("à onze heures moins le quart", "à 10h45"), ("demain à midi et quart", "demain à 12h15"),
    ("zéro six douze trente-quatre cinquante-six soixante-dix-huit", "06 12 34 56 78"), ("du quinze au vingt-deux février", "du 15 au 22 février"), ("la coupe passe à cinquante euros", "la coupe passe à 50 euros"),
    ("bon alors euh mets Nora mercredi six à quatorze heures", "mets Nora mercredi 6 à 14h"), ("Dis à Nora que j'arrive à quatorze heures", "Dis à Nora que j'arrive à quatorze heures"), ("Je voudrais une demi-heure de plus", "Je voudrais une demi-heure de plus"),
])
def test_what_dictation_writes_in_words(said, written):
    assert spoken(said) == written and spoken(written) == written


@pytest.mark.parametrize("text,at", [("mets Inès mercredi à dix heures non attends onze heures", time(11)), ("mets Morvan mercredi à neuf heures plutôt dix heures", time(10)), ("mets Inès mercredi à neuf heures ah non pas neuf heures onze heures", time(11)),
                                     ("décale Yvonne à lundi seize heures non dix-sept heures", time(17)), ("Mets Karim mercredi à neuf heures et quart", time(9, 15))])
def test_the_corrected_hour_counts(text, at):
    assert understand(text, WED).at == at


def test_the_corrected_person_counts():
    assert understand("annule Nora euh non Yvonne", WED).names == ["Yvonne"] and understand("c'est pas Nora c'est Rose qui décale à mardi 9h", WED).names == ["Rose"] and understand("Mets euh Nora jeudi à 14h", WED).kind == "rdv"
    w = understand("mets Nora mardi à 10h non jeudi", WED)
    assert (w.day, w.at) == (date(2026, 12, 31), time(10))


@pytest.mark.parametrize("text,at,minutes", [("faut que je passe voir Karim mardi à dix heures et demie pour un devis ça va durer deux heures", time(10, 30), 120), ("mets Karim mardi à 10h pour 2h", time(10), 120), ("mets Karim mardi de 14h à 16h30", time(14), 150),
                                             ("mets Karim mardi pour 14h", time(14), None), ("mets Karim lundi à 14h pour une demi-heure", time(14), 30)])
def test_the_length_that_was_said(text, at, minutes):
    w = understand(text, WED)
    assert (w.kind, w.at, w.lasting) == ("rdv", at, minutes)


@pytest.mark.parametrize("text,kind", [("Rose demain elle peut pas à quinze heures elle voudrait plutôt mardi", "deplacer"), ("si j'annule Rose elle est prévenue ou pas", "et_si"), ("supprime la tâche", "taches"), ("supprime la tâche appeler Nora", "tache_faite"),
                                       ("annule-la", "annuler"), ("merci c'est bon", "politesse"), ("rappelle moi demain à huit heures de commander le placo", "tache")])
def test_words_from_the_building_site(text, kind):
    assert understand(text, WED).kind == kind


def _on(d: date) -> str:
    return f"{d.day}/{d.month:02d}"


async def test_closing_dictated_hours_and_two_days(client_factory):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, "bloque demain de quatorze heures à seize heures")
    assert "de 14h à 16h" in out["actions"][0]["summary"], out
    out = await _ask(pro, "bloque moi lundi et mardi pour un chantier")
    assert "du lundi" in out["actions"][0]["summary"] and "au mardi" in out["actions"][0]["summary"], out
    out = await _ask(pro, "ferme le 15 et le 16 février")
    assert "15 février" in out["actions"][0]["summary"] and "16 février" in out["actions"][0]["summary"], out
    for text in ("ferme lundi et mercredi", "bloque lundi et mardi de 9h à 11h"):   # rien ne se perd en silence
        out = await _ask(pro, text)
        assert out["actions"] == [] and len(out["suggestions"]) == 2 and "Une carte par jour" in out["text"], out
    out = await _ask(pro, "mets une pause mercredi à midi et quart pendant une heure")
    assert "de 12h15 à 13h15" in out["actions"][0]["summary"], out


async def test_another_sentence_never_completes_the_card(client_factory, db):
    pro, _ = await _two(client_factory, db)
    day = next_open_day(3)
    out = await _ask(pro, f"Mets Sophie et Rose le {_on(day)} à 10h")
    for text in ("j'ai des appels en absence", "attends j'ai quelqu'un au téléphone"):
        assert (await _ask(pro, text, out["context"]))["actions"] == [], text
    assert len((await _ask(pro, "Rose", out["context"]))["actions"]) == 1


async def test_the_length_is_booked_and_shown(client_factory, db):
    pro, t = await _two(client_factory, db)
    day = next_open_day(3)
    out = await _ask(pro, f"Mets Rose le {_on(day)} à 9h pour 2h")
    assert "09:00, jusqu'à 11:00" in out["actions"][0]["summary"], out
    assert (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 200
    assert await db.fetchval("SELECT ends_at - starts_at FROM booking WHERE tenant_id = $1 AND status = 'confirmed' AND starts_at > now()", t) == timedelta(hours=2)
    out = await _ask(pro, f"Mets Sophie Martin le {_on(day)} à 10h pour 2h")   # Rose est là jusqu'à 11h : on le dit, et la durée ne se perd pas
    assert out["actions"] == [] and "2 h de suite ne tiennent pas" in out["text"] and out["suggestions"], out
    out = await _ask(pro, out["suggestions"][0], out["context"])
    a, b = [datetime.strptime(x, "%H:%M") for x in re.search(r"à (\d\d:\d\d), jusqu'à (\d\d:\d\d)", out["actions"][0]["summary"]).groups()]
    assert b - a == timedelta(hours=2)


async def test_no_it_is_someone_else_takes_the_first_card_away(client_factory, db):
    pro, _ = await _two(client_factory, db)
    day = next_open_day(3)
    first = await _ask(pro, f"Mets Sophie Martin le {_on(day)} à 10h")
    out = await _ask(pro, "non l'autre", first["context"])
    assert "Sophie Le Goff" in out["actions"][0]["summary"] and first["actions"][0]["id"] in out["dropped"], out
    assert (await pro.post(f"/api/assistant/actions/{first['actions'][0]['id']}/confirm")).status_code != 200
    out = await _ask(pro, "non je me suis trompé c'est Rose", out["context"])
    assert "Rose Petit" in out["actions"][0]["summary"] and "10:00" in out["actions"][0]["summary"], out
    out = await _ask(pro, "et Sophie Martin à seize heures", out["context"])
    assert "Sophie Martin" in out["actions"][0]["summary"] and "16:00" in out["actions"][0]["summary"], out
    out = await _ask(pro, "oui et préviens-la", out["context"])
    assert out["actions"] == [] and "Confirmer" in out["text"]


async def test_what_if_is_answered_not_prepared(client_factory, db):
    pro, _ = await _two(client_factory, db)
    out = await _ask(pro, "si j'annule Rose elle est prévenue ou pas")
    assert out["actions"] == [] and "reçoit un e-mail" in out["text"], out


async def test_a_misheard_name_offers_the_closest(client_factory, db):
    pro, _ = await _two(client_factory, db)
    day = next_open_day(3)
    out = await _ask(pro, f"Mets Rause le {_on(day)} à 10h")
    assert out["actions"] == [] and out["suggestions"][0] == "Rose Petit", out
    assert "Rose Petit" in (await _ask(pro, "Rose Petit", out["context"]))["actions"][0]["summary"]


async def _missed_calls(client_factory, db):
    pro, t = await _two(client_factory, db)
    await db.execute("UPDATE client SET phone = '+33639980000' WHERE tenant_id = $1 AND first_name = 'Rose'", t)
    line = await db.fetchval("INSERT INTO telephony_line (tenant_id, label, mode, provider) VALUES ($1, 'Test', 'simulator', 'simulator') RETURNING id", t)
    for n, m in (("+33611000001", 12), ("+33639980000", 20)):
        call = await db.fetchval("INSERT INTO call (tenant_id, line_id, provider, provider_call_id, from_number, outcome, started_at) VALUES ($1, $2, 'simulator', gen_random_uuid()::text, $3, 'missed', now() - make_interval(mins => $4)) RETURNING id", t, line, n, m)
        await db.execute("INSERT INTO missed_call_recovery (tenant_id, call_id, from_number, decision, created_at) VALUES ($1, $2, $3, 'not_sent', now() - make_interval(mins => $4))", t, call, n, m)
    return pro, t


@pytest.mark.parametrize("text", ["j'ai raté des appels", "qui m'a appelé", "rappelle le monsieur de tout à l'heure", "c'était quoi le numéro de celui qui a appelé il y a dix minutes", "qui a essayé de me joindre", "y a quelqu'un qui a appelé pendant que j'étais sur le chantier",
                                  "est-ce que j'ai raté un appel", "je dois rappeler qui", "j'ai des appels en absence"])
async def test_who_called(client_factory, db, text):
    pro, _ = await _missed_calls(client_factory, db)
    out = await _ask(pro, text)
    assert out["actions"] == [] and [r["href"] for r in out["rows"]] == ["tel:+33611000001", "tel:+33639980000"] and "06 11 00 00 01, il y a 12 minutes" in out["text"], out


async def test_called_back_is_handled_everywhere(client_factory, db):
    pro, t = await _missed_calls(client_factory, db)
    assert "Rose Petit a appelé il y a" in (await _ask(pro, "à quelle heure Rose a appelé"))["text"]
    [a] = (await _ask(pro, "j'ai rappelé Rose"))["actions"]
    assert "Rose Petit" in a["summary"] and (await pro.get("/api/inbox")).json()["counts"]["a_traiter"] == 2
    assert (await pro.post(f"/api/assistant/actions/{a['id']}/confirm")).status_code == 200
    assert (await pro.get("/api/inbox")).json()["counts"]["a_traiter"] == 1
    assert [r["title"] for r in (await _ask(pro, "qui m'a appelé"))["rows"]] == ["06 11 00 00 01"]


async def test_no_line_is_not_no_call(client_factory):
    pro, _ = await _pro(client_factory)
    assert "pas encore relié" in (await _ask(pro, "j'ai raté des appels ?"))["text"]


async def test_new_clients_keep_a_clean_card(client_factory):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, "nouveau client Patrick Tanguy zéro six douze trente-quatre cinquante-six soixante-dix-huit")
    assert out["actions"][0]["summary"] == "Nouveau client : Patrick Tanguy, 06 12 34 56 78."
    assert "Le Bihan" in (await _ask(pro, "nouveau client monsieur Le Bihan"))["actions"][0]["summary"]
    day = next_open_day(3)
    out = await _ask(pro, f"nouveau client Loïc Guéguen 06 45 78 12 40 le {_on(day)} à neuf heures")
    assert "Loïc Guéguen (nouvelle fiche, 06 45 78 12 40)" in out["actions"][0]["summary"], out
    out = await _ask(pro, "j'ai un nouveau client")
    assert out["actions"] == [] and "prénom" in out["text"]


async def test_sms_that_cannot_leave_is_said_before(client_factory, db):
    pro, slug = await _pro(client_factory)
    await _visit(db, await _t(db, slug), "Nora", -40, "nora@exemple.fr")
    await db.execute("UPDATE client SET phone = '+33639980000' WHERE first_name = 'Nora' AND tenant_id = $1", await _t(db, slug))
    out = await _ask(pro, "Écris un SMS à Nora : j'arrive")
    assert out["actions"] == [] and "pas encore activé" in out["text"], out


async def test_plutot_moves_the_booking_instead_of_adding_one(client_factory, db):
    pro, slug = await _pro(client_factory)
    day = next_open_day(3)
    await _book(pro, db, await _t(db, slug), day)
    out = await _ask(pro, f"Yanis le {_on(day)} plutôt à 11h")
    assert out["actions"][0]["summary"].startswith("Déplacer le rendez-vous de Yanis"), out


async def test_a_new_person_with_a_known_name_is_not_the_old_one(client_factory, db):
    pro, t = await _missed_calls(client_factory, db)
    day = _on(next_open_day(3))
    out = await _ask(pro, f"nouveau client Rose 07 55 44 33 24 le {day} à quatorze heures")   # une autre Rose : nouvelle fiche, et c'est dit
    assert "Rose (nouvelle fiche, 07 55 44 33 24)" in out["actions"][0]["summary"] and "vous avez déjà Rose Petit" in out["text"], out
    assert (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 200
    assert await db.fetchval("SELECT count(*) FROM client WHERE tenant_id = $1 AND first_name = 'Rose'", t) == 2
    out = await _ask(pro, f"nouveau client Sophie Martin le {day} à 16h")   # sans numéro : on demande si c'est elle
    assert out["actions"] == [] and out["suggestions"] == ["Sophie Martin"], out
    assert "pour Sophie Martin," in (await _ask(pro, "oui", out["context"]))["actions"][0]["summary"]
    out = await _ask(pro, f"Mets un nouveau rendez-vous à Sophie Le Goff le {day} à 17h")
    assert "pour Sophie Le Goff," in out["actions"][0]["summary"], out


@pytest.mark.parametrize("text,want", [("bloque jeudi en huit de quatorze heures à seize heures non dix-sept heures", ["de 14h à 17h"]), ("ferme lundi à partir de 16h non 17h", ["à partir de 17h"]), ("bloque trois jours à partir de lundi", ["du lundi", "au mercredi"]),
                                       ("ferme deux semaines à partir du 1er février", ["1er février", "14 février"]), ("ferme lundi mardi et mercredi", ["du lundi", "au mercredi"])])
async def test_closing_exactly_what_was_said(client_factory, text, want):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, text)
    assert len(out["actions"]) == 1 and all(w in out["actions"][0]["summary"] for w in want), out


async def test_closing_never_guesses_a_whole_day(client_factory):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, "bloque lundi matin et mardi après-midi")
    assert out["actions"] == [] and out["suggestions"][0].endswith(" matin") and out["suggestions"][1].endswith(" après-midi"), out
    out = await _ask(pro, "bloque lundi 14h 16h")
    assert out["actions"] == [] and "quelle heure" in out["text"], out


def test_the_day_and_the_date_must_agree():
    span_, day, other, said = clash("mets Karim mercredi 14 janvier à 9h", WED)
    assert (day, other, said) == (date(2027, 1, 14), date(2027, 1, 13), "mercredi")
    assert clash("mets Karim jeudi 14 janvier à 9h", WED) is None and clash("mets Karim jeudi 14h", WED) is None


def test_a_reminder_with_a_full_date():
    w = understand("rappelle moi vendredi 8 à 7h30 de prendre deux sacs de ciment", WED)
    assert (w.kind, w.day, w.at) == ("tache", date(2027, 1, 8), time(7, 30)) and w.text.startswith("prendre deux sacs de ciment")


async def test_a_taken_place_is_said_before_the_card(client_factory, db):
    pro, slug = await _pro(client_factory)
    t, day = await _t(db, slug), next_open_day(3)
    await _book(pro, db, t, day, "10:00")
    await _visit(db, t, "Nora", -40, "nora@exemple.fr")
    out = await _ask(pro, f"Mets Nora le {_on(day)} à 15h")
    assert (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 200
    out = await _ask(pro, "décale Nora à 10h")
    assert out["actions"] == [] and "vous avez déjà Yanis" in out["text"] and out["suggestions"], out


async def test_a_nameless_new_client_never_moves_the_last_one(client_factory, db):
    pro, slug = await _pro(client_factory)
    day = next_open_day(3)
    await _book(pro, db, await _t(db, slug), day, "10:00")
    out = await _ask(pro, "avance Yanis de 30 minutes")
    assert out["actions"], out
    out = await _ask(pro, f"mets un nouveau client le {_on(day)} à 15h", out["context"])
    assert out["actions"] == [] and "appelle" in out["text"], out
    out = await _ask(pro, "Paul Roy 06 11 22 33 44", out["context"])
    assert "Paul Roy (nouvelle fiche, 06 11 22 33 44)" in out["actions"][0]["summary"] and "15:00" in out["actions"][0]["summary"], out


def test_cannot_come_rather_another_day():
    w = understand("Sophie Martin peut pas lundi, plutôt mercredi 15h", WED)
    assert (w.kind, w.source, w.day, w.at) == ("deplacer", date(2027, 1, 4), date(2027, 1, 6), time(15))


# ------------------------------------------------------------------ vague 1 : dix clients, dix regards

@pytest.mark.parametrize("said,read", [("Ajoutez une prestation Lessivage à 25 €", "Ajoute une prestation Lessivage à 25 €"), ("Prenez un rendez-vous pour Inès mardi à 10h", "Prends un rendez-vous pour Inès mardi à 10h"), ("Pouvez-vous annuler Nora demain", "annule Nora demain"),
                                       ("mets sophie dem1 18h stp", "mets sophie demain 18h"), ("rdv nora sam 14h", "rdv nora samedi 14h"), ("Dis à Nora : prenez votre temps", "Dis à Nora : prenez votre temps")])
def test_vous_and_short_words(said, read):
    assert spoken(said) == read


@pytest.mark.parametrize("text,names,day,at", [("mets Sophie Le Goff mercredi 14h brushing non Sophie Martin", ["Sophie", "Martin"], date(2027, 1, 6), time(14)), ("mets Nora mardi 14h brushing finalement mercredi", ["Nora"], date(2027, 1, 6), time(14)),
                                               ("mets Inès samedi 14h brushing, plutôt 15h", ["Inès"], date(2027, 1, 2), time(15)), ("mets Nora jeudi prochain 10h", ["Nora"], date(2027, 1, 7), time(10)), ("mets Nora dans deux semaines mardi à 10h", ["Nora"], date(2027, 1, 12), time(10)),
                                               ("ajoute rose mardi à onze heures", ["rose"], date(2027, 1, 5), time(11)), ("Pose un rendez-vous avec Sophie Martin mercredi 6 janvier à 10h", ["Sophie", "Martin"], date(2027, 1, 6), time(10))])
def test_the_last_word_counts(text, names, day, at):
    w = understand(text, WED)
    assert (w.kind, w.names, w.day, w.at) == ("rdv", names, day, at)


@pytest.mark.parametrize("text,kind,source", [("je vais pas chez yvonne lundi annule", "annuler", date(2027, 1, 4)), ("Rose vient pas avec sa fille demain", "client", None), ("annule Nora Benali demain et mets la mercredi 6 à la même heure", "deplacer", date(2026, 12, 31)),
                                              ("nora demain c'est pas possible le matin mets la à seize heures trente", "deplacer", date(2026, 12, 31)), ("je sui malade demain previens tt le monde", "annuler_tout", None), ("rappelle nora", "appeler", None)])
def test_what_the_ten_clients_meant(text, kind, source):
    w = understand(text, WED)
    assert (w.kind, w.source) == (kind, source)


@pytest.mark.parametrize("text,minutes", [("Yvonne mercredi 14h brushing d'une heure", 60), ("mets Yvonne mercredi 14h brushing 1h", 60), ("mets Yvonne mercredi 14h brushing il faut une heure", 60), ("mets Yvonne mercredi à 14h", None)])
def test_a_short_length_beside_the_hour(text, minutes):
    assert understand(text, WED).lasting == minutes


def test_a_message_without_a_colon_is_kept():
    w = understand("écris à Rose je suis en bas de chez vous", WED)
    assert (w.kind, w.names, w.text) == ("ecrire", ["Rose"], "Je suis en bas de chez vous")


async def test_the_booking_that_was_named(client_factory, db):
    pro, slug = await _pro(client_factory)
    t, day = await _t(db, slug), next_open_day(3)
    await _book(pro, db, t, day, "09:00")
    out = await _ask(pro, f"Mets Yanis le {_on(day)} à 15h")
    assert (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 200
    for text in (f"annule le rdv de Yanis le {_on(day)} à 15h", f"Yanis veut plus venir à 15h le {_on(day)}, 9h il garde"):
        assert "15:00" in (await _ask(pro, text))["actions"][0]["summary"], text
    s = (await _ask(pro, f"décale Yanis de 15h à 17h le {_on(day)}"))["actions"][0]["summary"]
    assert "15:00 au" in s and "à 17:00" in s
    out = await _ask(pro, f"annule Yanis le {_on(day)}")
    assert out["actions"] == [] and len(out["suggestions"]) == 2, out
    assert "09:00" in (await _ask(pro, out["suggestions"][0], out["context"]))["actions"][0]["summary"]
    out = await _ask(pro, f"annule Yanis le {_on(day)} à 11h")   # aucun à 11h : on ne prend pas celui de 9h
    assert out["actions"] == [] and "n'a pas de rendez-vous" in out["text"], out


async def test_finally_moves_instead_of_doubling(client_factory, db):
    pro, slug = await _pro(client_factory)
    day = next_open_day(3)
    await _book(pro, db, await _t(db, slug), day, "10:00")
    for text in (f"le rendez-vous de Yanis du {_on(day)}, passe le à 16h", f"Yanis il veut finalement le {_on(day)} à 16h"):
        assert (await _ask(pro, text))["actions"][0]["summary"].startswith("Déplacer le rendez-vous de Yanis"), text


async def test_next_week_with_days(client_factory):
    pro, _ = await _pro(client_factory)
    for text, want in (("bloque moi la semaine prochaine de lundi à mercredi", ("lundi", "mercredi")), ("bloque de lundi à mercredi la semaine prochaine", ("lundi", "mercredi")), ("bloque jeudi et vendredi de la semaine prochaine", ("jeudi", "vendredi"))):
        [a] = (await _ask(pro, text))["actions"]
        assert f"du {want[0]}" in a["summary"] and f"au {want[1]}" in a["summary"], a
    monday = date.today() + timedelta(days=7 - date.today().weekday())
    assert f"du jeudi {(monday + timedelta(days=3)).day} " in a["summary"] or monday.day == 1
    out = await _ask(pro, "bloque toute la semaine prochaine sauf vendredi")
    assert len(out["actions"]) == 2 and "reste ouvert" in out["text"] and all("vendredi" not in c["summary"] for c in out["actions"]), out   # une carte de chaque côté du vendredi


async def test_a_leave_goes_to_the_employee_file(client_factory, db):
    pro, slug = await _pro(client_factory)
    t = await _t(db, slug)
    r = (await pro.post("/api/settings/resources", json={"name": "Fatima Zaoui"})).json()["id"]
    await pro.put(f"/api/settings/resources/{r}/availability", json={"rules": [{"weekday": d, "start_time": "09:00", "end_time": "17:00"} for d in range(1, 6)]})
    monday = date.today() + timedelta(days=7 - date.today().weekday())
    out = await _ask(pro, f"Fatima sera en congé du {_on(monday)} au {_on(monday + timedelta(days=4))}")
    assert out["actions"][0]["summary"].startswith("Congé payé de Fatima Zaoui") and "fiche employé" in out["actions"][0]["summary"], out
    assert (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 200
    assert await db.fetchval("SELECT type || ' ' || status FROM absence WHERE tenant_id = $1", t) == "cp approved"
    assert "Fatima" in (await _ask(pro, "Qui est absent la semaine prochaine ?"))["rows"][0]["title"]
    out = await _ask(pro, f"Est-ce que Fatima est libre le {_on(monday)} ?")
    assert out["text"].startswith("Non, Fatima"), out


async def test_quiet_words_and_honest_answers(client_factory, db):
    pro, _ = await _two(client_factory, db)
    out = await _ask(pro, "Annule le rendez-vous de Nora demain à 9h mais ne la préviens pas")
    assert out["actions"] == [] or "Aucun message ne partira" in out["actions"][0]["summary"], out
    out = await _ask(pro, "N'envoie jamais de demande d'avis à mes clientes")   # une carte, et l'envoi se coupe vraiment
    assert "demandes d'avis" in out["actions"][0]["summary"], out
    assert (await pro.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 200
    assert (await pro.get("/api/outbox/settings")).json()["review"] is False
    assert "aucun rendez-vous n'est venu" in (await _ask(pro, "combien tu m'as fait gagner"))["text"]
    out = await _ask(pro, "combien je paie")
    assert "39 €" in out["text"] and "100 SMS" in out["text"], out


async def test_a_new_price_never_rewrites_the_past(client_factory, db):
    pro, slug = await _pro(client_factory)
    t, day = await _t(db, slug), next_open_day(3)
    s = (await pro.get("/api/settings/services")).json()[0]
    keep = {k: s[k] for k in ("name", "description", "meeting_type", "duration_min", "buffer_before_min", "buffer_after_min", "slot_interval_min", "min_notice_min", "max_horizon_days", "is_active", "price_from", "resource_ids") if k in s}
    assert (await pro.put(f"/api/settings/services/{s['id']}", json={**keep, "price_cents": 4500})).status_code == 200
    booked, _ = await _book(pro, db, t, day)
    assert (await pro.put(f"/api/settings/services/{s['id']}", json={**keep, "price_cents": 45000})).status_code == 200
    rows = (await pro.get("/api/agenda", params={"from": str(day), "to": str(day)})).json()["bookings"]
    assert [b["price_cents"] for b in rows if b["id"] == booked] == [4500]


async def test_erasing_someone_empties_the_assistant_journal(client_factory, db):
    pro, t = await _two(client_factory, db)
    key = str(await db.fetchval("SELECT id FROM client WHERE tenant_id = $1 AND first_name = 'Rose'", t))
    [a] = (await _ask(pro, "Note pour Rose Petit : elle traverse un divorce"))["actions"]
    assert (await pro.post(f"/api/assistant/actions/{a['id']}/confirm")).status_code == 200
    assert (await pro.delete(f"/api/clients/{key}")).status_code == 200
    assert await db.fetchval("SELECT count(*) FROM assistant_action WHERE tenant_id = $1 AND (summary ILIKE '%Rose%' OR payload::text ILIKE '%divorce%')", t) == 0


async def test_the_service_touched_is_the_one_booked(client_factory):
    """« Appel avec un conseiller » touché, « Estimation sur place » réservée : le parcours d'une agence ne pose pas la question."""
    pro = client_factory()
    await signup(pro, vertical="immobilier")
    slug = (await pro.get("/api/settings/profile")).json()["slug"]
    s = (await pro.post(f"/api/public/{slug}/sessions", json={"source": {}})).json()
    h, url = {"X-Resume-Token": s["resume_token"]}, f"/api/public/{slug}/sessions/{s['session_id']}/answers"
    assert (await pro.put(url, headers=h, json={"step": "_prestation", "value": "nimporte"})).status_code == 404
    assert (await pro.put(url, headers=h, json={"step": "_prestation", "value": "appel_conseil"})).status_code == 200
    for step, value in (("projet", "vendre"), ("type_bien", "maison"), ("surface", 100), ("pieces", 4), ("delai", "urgent"), ("photos", []), ("precisions", "")):
        d = (await pro.put(url, headers=h, json={"step": step, "value": value})).json()
        if d.get("state", {}).get("qualification_done"):
            break
        if "state" not in d:   # les valeurs du délai et des précisions changent avec le modèle : on prend la première proposée
            opts = next((x for x in s["definition"]["steps"] if x["id"] == step), {}).get("options") or [{"value": None}]
            d = (await pro.put(url, headers=h, json={"step": step, "value": opts[0]["value"]})).json()
    assert d["state"]["qualification_done"] and d["state"]["service_key"] == "appel_conseil", d


@pytest.mark.parametrize("text,delay", [("décale Yvonne d'une heure plus tôt", -60), ("décale Yvonne de 30 minutes plus tôt", -30), ("avance Yvonne d'une heure", -60), ("repousse Nora d'une heure et demie", 90)])
def test_earlier_is_earlier(text, delay):
    assert understand(text, WED).delay == delay


def test_from_a_day_and_hour_to_another_day():
    w = understand("décale Nora mardi 16h à mercredi", WED)
    assert (w.source, w.from_at, w.day, w.at) == (date(2027, 1, 5), time(16), date(2027, 1, 6), None)
    assert understand("mets Karim samedi 14h coupe homme non rien", WED).kind == understand("non garde la", WED).kind == "laisser"


async def _team_of_two(client_factory):
    pro, slug = await _pro(client_factory)
    for name in ("Fatima Zaoui", "Sylvie Moreau"):
        r = (await pro.post("/api/settings/resources", json={"name": name})).json()["id"]
        await pro.put(f"/api/settings/resources/{r}/availability", json={"rules": [{"weekday": d, "start_time": "08:00", "end_time": "18:00"} for d in range(1, 6)]})
    return pro, slug


async def test_leave_has_its_type_and_can_be_taken_back(client_factory, db):
    pro, slug = await _team_of_two(client_factory)
    t, day = await _t(db, slug), next_open_day(8)
    [a] = (await _ask(pro, f"Fatima est en congé sans solde le {_on(day)}"))["actions"]
    assert a["summary"].startswith("Congé sans solde")
    assert (await pro.post(f"/api/assistant/actions/{a['id']}/confirm")).status_code == 200
    out = await _ask(pro, f"Fatima est malade le {_on(day)}")   # déjà absente : dit avant l'accord
    assert out["actions"] == [] and "a déjà une absence" in out["text"], out
    [a] = (await _ask(pro, f"Annulez l'absence de Fatima du {_on(day)}"))["actions"]
    assert (await pro.post(f"/api/assistant/actions/{a['id']}/confirm")).status_code == 200
    assert await db.fetchval("SELECT type || ' ' || status FROM absence WHERE tenant_id = $1", t) == "unpaid cancelled"


async def test_with_means_the_colleague(client_factory, db):
    pro, slug = await _team_of_two(client_factory)
    t = await _t(db, slug)
    await _visit(db, t, "Sylvie", -40, "sylvie@exemple.fr")
    svc = (await pro.get("/api/settings/services")).json()[0]
    ids = [str(r["id"]) for r in await db.fetch("SELECT id FROM resource WHERE tenant_id = $1", t)]
    for r in ids:
        await db.execute("INSERT INTO service_resource (tenant_id, service_id, resource_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", t, svc["id"], r)
    out = await _ask(pro, f"Mettez Sylvie le {_on(next_open_day(3))} à 10h avec Fatima")
    assert "pour Sylvie" in out["actions"][0]["summary"] and "avec Fatima Zaoui" in out["actions"][0]["summary"], out


# ------------------------------------------------------------------ vague 2 : ce que les dix clients demandaient encore

async def _yes(pro, out, n=0):
    r = await pro.post(f"/api/assistant/actions/{out['actions'][n]['id']}/confirm")
    assert r.status_code == 200, r.text
    return r.json()


async def test_two_people_in_one_sentence(client_factory, db):
    pro, t = await _salon(client_factory, db)
    await _visit(db, t, "Yanis", -30, "yanis@exemple.fr")
    day = _day(3)
    out = await _ask(pro, f"Mets Yanis et Rose le {day.day}/{day.month:02d} à 14h et 16h pour une coupe homme")
    assert len(out["actions"]) == 2 and "14:00" in out["actions"][0]["summary"] and "16:00" in out["actions"][1]["summary"], out
    assert "Yanis" in out["actions"][0]["summary"] and "Rose" in out["actions"][1]["summary"]


async def test_put_back_and_one_hour_later(client_factory, db):
    pro, t = await _salon(client_factory, db)
    day = _day(3)
    await _book(pro, db, t, day, "11:00")
    out = await _ask(pro, f"Annule Yanis le {day.day}/{day.month:02d}")
    await _yes(pro, out)
    out = await _ask(pro, "ah non remets Yanis")
    assert "11:00" in out["actions"][0]["summary"], out                                      # le même jour, la même heure, la même prestation
    later = await _ask(pro, "une heure plus tard", out["context"])
    assert "12:00" in later["actions"][0]["summary"], later


async def test_cancel_without_a_message(client_factory, db):
    pro, t = await _salon(client_factory, db)
    day = _day(3)
    await _book(pro, db, t, day, "11:00")
    out = await _ask(pro, f"Annule Yanis le {day.day}/{day.month:02d} mais ne le préviens pas")
    await _yes(pro, out)
    assert await db.fetchval("SELECT count(*) FROM notification WHERE tenant_id = $1 AND template_key = 'client_cancellation'", t) == 0


@pytest.mark.parametrize("said,word", [("est-ce que tu enregistres ma voix ?", "pas enregistrée"), ("je veux parler à un humain", "une personne vous répond"), ("comment contacter l'équipe Veanio ?", "une personne vous répond"),
                                       ("importe mon fichier de clients", "Excel ou CSV"), ("exporte mes clients dans un fichier excel", "classeur"), ("oublie tout", "ligne par ligne"), ("où sont mes données ?", "Paris")])
async def test_trust_questions_have_an_answer(client_factory, db, said, word):
    pro, _ = await _pro(client_factory)
    out = await _ask(pro, said)
    assert word in out["text"] and out["rows"], out


async def test_the_team_speaks(client_factory, db):
    pro, t = await _salon(client_factory, db)
    rules = [{"weekday": d, "start_time": "08:00", "end_time": "19:00"} for d in range(1, 7)]
    for name in ("Fatima Zaoui", "Martine Duval"):
        r = (await pro.post("/api/settings/resources", json={"name": name})).json()["id"]
        await pro.put(f"/api/settings/resources/{r}/availability", json={"rules": rules})
    everyone = [r["id"] for r in (await pro.get("/api/settings/resources")).json()]
    for s in (await pro.get("/api/settings/services")).json():
        await pro.put(f"/api/settings/services/{s['id']}", json={**s, "resource_ids": everyone})
    day = _day(3)
    said = f"le {day.day}/{day.month:02d}"
    await _yes(pro, await _ask(pro, f"Mets Rose {said} à 10h avec Fatima"))
    out = await _ask(pro, f"Donne le rendez-vous de Rose {said} à Martine")
    assert out["actions"][0]["summary"].startswith("Confier à Martine"), out
    out = await _ask(pro, f"Fatima est malade {said}")
    assert len(out["actions"]) == 2 and "Arrêt maladie" in out["actions"][0]["summary"] and out["actions"][1]["summary"].startswith("Confier à"), out
    await _yes(pro, out)
    await _yes(pro, out, 1)
    who = await db.fetchval("SELECT r.name FROM booking b JOIN resource r ON r.id = b.resource_id WHERE b.tenant_id = $1 AND b.status = 'confirmed' AND b.starts_at::date = $2 LIMIT 1", t, day)
    assert not who.startswith("Fatima")
    assert any("Absent" in r["sub"] for r in (await _ask(pro, f"Planning de toute l'équipe {said}"))["rows"])


async def test_the_place_of_someone_else(client_factory, db):
    """« Mets Rose à la place de Yanis » : une seule carte, la place se libère puis se prend."""
    pro, t = await _salon(client_factory, db)
    day = _day(3)
    said = f"le {day.day}/{day.month:02d}"
    await _book(pro, db, t, day, "11:00")
    out = await _ask(pro, f"Mets Rose à la place de Yanis {said}")
    card = out["actions"][0]
    assert "Annuler le rendez-vous de Yanis" in card["summary"] and "pour Rose" in card["summary"], out
    assert (await pro.post(f"/api/assistant/{card['path']}/confirm")).status_code == 200
    who = await db.fetch("SELECT c.first_name FROM booking b JOIN case_file f ON f.id = b.case_file_id JOIN contact c ON c.id = f.contact_id WHERE b.tenant_id = $1 AND b.status = 'confirmed' AND b.starts_at > now()", t)
    assert [r["first_name"] for r in who] == ["Rose"]


async def test_the_whole_day_shifts_or_not_at_all(client_factory, db):
    pro, t = await _salon(client_factory, db)
    day = _day(3)
    said = f"le {day.day}/{day.month:02d}"
    await _book(pro, db, t, day, "11:00")
    await _yes(pro, await _ask(pro, f"Mets Rose {said} à 12h pour une coupe homme"))
    out = await _ask(pro, f"Décale tous mes rendez-vous d'une heure {said}".replace(f"d'une heure {said}", f"{said} d'une heure"))
    assert (await pro.post(f"/api/assistant/{out['actions'][0]['path']}/confirm")).status_code == 200
    hours = await db.fetch("SELECT to_char(starts_at AT TIME ZONE 'Europe/Paris', 'HH24:MI') AS h FROM booking WHERE tenant_id = $1 AND status = 'confirmed' AND starts_at > now() ORDER BY starts_at", t)
    assert [r["h"] for r in hours] == ["12:00", "13:00"]
    out = await _ask(pro, f"Décale tous mes rendez-vous {said} de 12 heures")   # hors horaires : jamais la moitié d'une journée
    assert out["actions"] == [], out


async def test_the_absence_of_one_is_not_the_absence_of_another(client_factory, db):
    pro, t = await _salon(client_factory, db)
    rules = [{"weekday": d, "start_time": "08:00", "end_time": "19:00"} for d in range(1, 6)]
    for name in ("Fatima Zaoui", "Martine Duval"):
        r = (await pro.post("/api/settings/resources", json={"name": name})).json()["id"]
        await pro.put(f"/api/settings/resources/{r}/availability", json={"rules": rules})
    monday = _day(8) + timedelta(days=(7 - _day(8).weekday()) % 7)
    dm = lambda d: f"{d.day}/{d.month:02d}"   # noqa: E731
    await _yes(pro, await _ask(pro, f"Fatima est malade le {dm(monday)}"))
    out = await _ask(pro, "Annulez l'absence de Martine")
    assert out["actions"] == [] and "Martine Duval n'a aucune absence" in out["text"], out
    out = await _ask(pro, f"Fatima est malade du {dm(monday)} au {dm(monday + timedelta(days=2))}")   # la suite seulement, sans refus après l'accord
    assert "J'ajoute la suite" in out["text"] and len(out["actions"]) >= 1, out
    await _yes(pro, out)
    out = await _ask(pro, f"Fatima est malade le {dm(monday - timedelta(days=1))}")                      # un dimanche : rien à noter, donc pas de carte
    assert out["actions"] == [] and "ne travaille pas" in out["text"], out


@pytest.mark.parametrize("said,word", [("on m'a volé mon téléphone", "mot de passe"), ("supprime Rose", "à la main"), ("Rose a pris 10 séances à 450 €", "Je ne compte pas encore"),
                                       ("promo 20% sur les coupes homme", "propose"), ("Nouvel acquéreur : Paul Garnier 06 12 33 44 55", "propose")])
async def test_words_of_other_trades(client_factory, db, said, word):
    pro, _ = await _salon(client_factory, db)
    out = await _ask(pro, said)
    assert word in out["text"], out


async def test_the_refused_hour_is_kept(client_factory, db):
    """« Dimanche 14h » est fermé : « non, mardi » garde 14 h."""
    pro, _ = await _salon(client_factory, db)
    out = await _ask(pro, "Mets Rose dimanche à 14h")
    assert out["actions"] == [] and out["context"]["asked"] == "14:00", out
    out = await _ask(pro, "non mardi", out["context"])
    assert "14:00" in out["actions"][0]["summary"], out


# ------------------------------------------------------------------ après avoir accepté, et ce qu'on sait d'un client

async def test_after_the_yes_nothing_changed_is_never_said(client_factory, db):
    """« Annule ça » après avoir accepté : le rendez-vous existe, on ne dit pas « rien n'a été changé »."""
    pro, t = await _salon(client_factory, db)
    day = _day(3)
    said = f"le {day.day}/{day.month:02d}"
    assert "rien à annuler" in (await _ask(pro, "annule ce que je viens de faire"))["text"]
    out = await _ask(pro, f"Mets Rose {said} à 15h pour une coupe homme")
    await _yes(pro, out)
    assert "Oui, c'est fait" in (await _ask(pro, "c'est bien noté ?"))["text"]
    moved = await _ask(pro, "non 16h", out["context"])                               # change le rendez-vous accepté, n'en ajoute pas un
    assert moved["actions"][0]["summary"].startswith("Déplacer le rendez-vous de Rose") and "16:00" in moved["actions"][0]["summary"], moved
    await _yes(pro, moved)
    back = await _ask(pro, "annule ça")
    assert "C'était déjà fait" in back["text"] and "15:00" in back["actions"][0]["summary"], back
    await _yes(pro, back)
    assert await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1 AND status = 'confirmed' AND starts_at > now()", t) == 1


async def test_wrong_person_after_the_yes(client_factory, db):
    pro, t = await _salon(client_factory, db)
    await _visit(db, t, "Yanis", -30, "yanis@exemple.fr")
    day = _day(3)
    out = await _ask(pro, f"Mets Rose le {day.day}/{day.month:02d} à 15h pour une coupe homme")
    await _yes(pro, out)
    swap = await _ask(pro, "je me suis trompée c'était Yanis", out["context"])
    assert "Annuler le rendez-vous de Rose" in swap["actions"][0]["summary"] and "pour Yanis" in swap["actions"][0]["summary"], swap


@pytest.mark.parametrize("said,card", [
    ("Rose elle a payé 45 euros", "a payé 45 €"), ("Rose a payé l'acompte de six cents euros", "a payé l'acompte 600 €"), ("Rose a toujours pas payé", "reste à payer"), ("Rose me doit 20 euros", "reste à payer 20 €"),
    ("Rose est allergique à l'ammoniaque", "Allergique à l'ammoniaque"), ("Rose habite 12 rue des Lilas à Nantes", "adresse « 12 rue des Lilas à Nantes »"), ("adresse de rose : 12 rue des lilas nantes", "adresse « 12 rue des lilas nantes »"),
    ("ajoute la cliente anne le bihan 06 11 22 33 55", "Anne le bihan"), ("je ferme samedi aprem", "après-midi"), ("demain je finis à midi", "à partir de 12h"), ("je serai chez rose demain toute la journée", "Chez Rose")])
async def test_said_like_in_real_life(client_factory, db, said, card):
    pro, _ = await _salon(client_factory, db)
    out = await _ask(pro, said)
    assert out["actions"] and card in out["actions"][0]["summary"], out


async def test_the_card_reminds_what_matters(client_factory, db):
    """Une allergie notée revient au moment de réserver ; l'adresse suit le client."""
    pro, t = await _salon(client_factory, db)
    await _yes(pro, await _ask(pro, "Rose est allergique à l'ammoniaque"))
    await _yes(pro, await _ask(pro, "Rose habite 12 rue des Lilas à Nantes"))
    day = _day(3)
    out = await _ask(pro, f"Mets Rose le {day.day}/{day.month:02d} à 15h pour une coupe homme")
    assert "À savoir sur sa fiche : « Allergique à l'ammoniaque »" in out["text"], out
    assert "12 rue des Lilas à Nantes" in (await _ask(pro, "c'est où chez Rose ?"))["text"]
    key = (await pro.get("/api/clients", params={"q": "rose"})).json()["clients"][0]["key"]
    assert (await pro.get("/api/clients/detail", params={"key": key})).json()["address"] == "12 rue des Lilas à Nantes"


async def test_two_services_and_every_week(client_factory, db):
    pro, t = await _salon(client_factory, db)
    day = _day(3)
    out = await _ask(pro, f"Mets Rose le {day.day}/{day.month:02d} à 9h couleur puis brushing")
    assert "puis Shampoing et brushing" in out["actions"][0]["summary"] and "11:00" in out["actions"][0]["summary"], out
    name = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")[day.weekday()]
    out = await _ask(pro, f"Rose tous les {name}s à 17h pendant 4 semaines")
    assert "chaque semaine à la même heure, 4 rendez-vous" in out["actions"][0]["summary"], out
    await _yes(pro, out)
    assert await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1 AND status = 'confirmed' AND starts_at > now()", t) >= 3


async def test_the_right_month(client_factory, db):
    """« Combien j'ai fait en octobre » n'est pas le chiffre des 30 derniers jours."""
    pro, t = await _salon(client_factory, db)
    out = await _ask(pro, "combien j'ai fait l'année dernière")
    assert str(date.today().year - 1) in out["text"] and "30 derniers jours" not in out["text"], out
    assert "depuis le 1er janvier" in (await _ask(pro, "combien j'ai fait cette année"))["text"]


async def test_sick_boss_does_not_cancel_the_team(client_factory, db):
    pro, t = await _salon(client_factory, db)
    r = (await pro.post("/api/settings/resources", json={"name": "Martine Duval"})).json()["id"]
    await pro.put(f"/api/settings/resources/{r}/availability", json={"rules": [{"weekday": d, "start_time": "08:00", "end_time": "19:00"} for d in range(1, 7)]})
    svc = (await pro.get("/api/settings/services")).json()
    for s in svc:
        await pro.put(f"/api/settings/services/{s['id']}", json={**s, "resource_ids": [*s["resource_ids"], r]})
    day = _day(3)
    said = f"le {day.day}/{day.month:02d}"
    await _yes(pro, await _ask(pro, f"Mets Rose {said} à 15h avec Martine"))
    out = await _ask(pro, f"Je suis malade {said}, préviens tout le monde")
    assert out["actions"] == [] and "votre équipe restent en place" in out["text"], out
    out = await _ask(pro, f"Martine Duval est en arrêt maladie {said}")
    assert "Arrêt maladie de Martine Duval" in out["actions"][0]["summary"], out
