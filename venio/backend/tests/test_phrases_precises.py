"""Les phrases où se tromper coûte cher (coiffeuse, ménage à domicile, garage) : la bonne personne, la bonne heure, le bon agenda."""
from datetime import timedelta

import pytest

from test_carnets import _say
from test_equipe_et_refus import _team
from test_exigeant import _ask, _salon as _shop, _visit, db  # noqa: F401
from test_journee import _dm, _tuesday
from venio.modules.assistant_precis import _last_day, same
from venio.modules.assistant_jour import worth_keeping

COUPE = "pour une coupe homme"


async def _salon(client_factory, db):  # noqa: F811
    pro, t = await _shop(client_factory, db)
    await _visit(db, t, "Nora", -20, "nora@exemple.fr")
    return pro, t


def _cards(out):
    return [a["summary"] for a in out.get("actions", [])]


async def _with(pro, ctx, text):
    r = await pro.post("/api/assistant/ask", json={"turns": [{"role": "user", "text": text}], "context": ctx})
    assert r.status_code == 200, r.text
    return r.json()


async def test_the_person_named_comes_before_the_one_we_talked_about(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    d = _dm(_tuesday())
    await _say(pro, f"Mets Rose le {d} à 15h {COUPE}")
    out = await _ask(pro, "C'est quoi le téléphone de Nora ?")
    assert out["context"]["client_id"], out
    out = await _with(pro, out["context"], f"Rose passe le {d} à 16h au lieu de 15h dis lui")
    assert len(_cards(out)) == 1 and _cards(out)[0].startswith("Déplacer le rendez-vous de Rose") and "16:00" in _cards(out)[0], out


async def test_the_same_hour_is_never_a_move(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    d = _dm(_tuesday())
    await _say(pro, f"Mets Rose le {d} à 9h {COUPE}")
    out = await _ask(pro, f"Mets la coupe de Rose du {d} 9h à 35€")
    assert len(_cards(out)) == 1 and "35\xa0€" in _cards(out)[0] and "Déplacer" not in _cards(out)[0], out
    out = await _ask(pro, f"Déplace Rose du {d} à 9h le {d}")
    assert not _cards(out) and "déjà" in out["text"], out


async def test_a_question_is_answered_and_never_written_down(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    await _team(pro, "Kevin Blanc")
    await _say(pro, "Note pour Rose : allergique au latex")
    for said in ("Rose est allergique à quoi", "rose est allergique à quoi ?"):
        out = await _ask(pro, said)
        assert not _cards(out) and "latex" in out["text"], out
    out = await _ask(pro, "Nora est allergique à quoi")
    assert not _cards(out) and "Rien n'est écrit" in out["text"], out
    d = _dm(_tuesday())
    await _say(pro, f"mets rose le {d} à 14h avec Kevin")
    out = await _ask(pro, f"est ce que kevin est dispo le {d} à 14h")
    assert not _cards(out) and out["text"].startswith("Non, Kevin est pris") and "Rose" in out["text"], out
    out = await _ask(pro, f"kevin est dispo le {d} à 16h ?")
    assert not _cards(out) and out["text"].startswith("Oui, Kevin est libre"), out
    assert worth_keeping("Rose est enceinte de quand ?", "Rose Petit") == ""


async def test_one_diary_closes_not_the_whole_shop(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    d = _dm(_tuesday())
    assert "tout" not in _cards(await _ask(pro, f"Bloque-moi le {d} de 12h à 13h"))[0], "seule, il n'y a qu'un agenda"
    await _team(pro, "Léa Morel")
    assert "l'agenda de" in _cards(await _ask(pro, f"bloque moi le {d} de 12h a 13h"))[0]
    assert "Léa Morel" in _cards(await _ask(pro, f"bloque Léa le {d} de 9h à 11h"))[0]
    assert "tout l'agenda" in _cards(await _ask(pro, f"Ferme le {d}"))[0]
    out = await _ask(pro, f"bloque le pont 2 le {d}")
    assert not _cards(out) and "Rien n'est fermé" in out["text"], out


async def test_a_helper_counts_everywhere(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    await _team(pro, "Christine Petit", "Martine Faure")
    day = _tuesday()
    d = _dm(day)
    await _say(pro, f"Mets Rose le {d} à 9h avec Christine {COUPE}")
    out = await _say(pro, f"Ajoutez Martine au rendez-vous de Rose le {d}")
    assert "Christine Petit et Martine Faure" in _cards(out)[0], out
    assert len(await db.fetch("SELECT 1 FROM time_off WHERE tenant_id = $1 AND booking_id IS NOT NULL", t)) == 1
    out = await _ask(pro, f"Planning de Martine le {d}")
    assert "1 rendez-vous" in out["text"], out
    out = await _ask(pro, f"Martine est malade le {d}")
    assert "en renfort" in out["text"] and "Rose" in out["text"], out
    out = await _ask(pro, f"Heures de Martine du {d} au {_dm(day + timedelta(days=2))}")
    assert "1 rendez-vous" in out["text"] and "h" in out["text"], out
    me = (await pro.get("/api/hr/overview")).json() if (await pro.get("/api/hr/overview")).status_code == 200 else None
    assert me is None or me
    out = await _say(pro, f"Enlève Martine du rendez-vous de Rose le {d}")
    assert "sans renfort" in _cards(out)[0], out
    assert not await db.fetch("SELECT 1 FROM time_off WHERE tenant_id = $1 AND booking_id IS NOT NULL", t)
    out = await _ask(pro, f"Enlève Christine du rendez-vous de Rose le {d}")
    assert not _cards(out) and "tient ce rendez-vous" in out["text"], out


async def test_a_weekly_day_off_is_not_a_departure(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    fatima = (await _team(pro, "Fatima Alaoui"))[0]
    rules = "SELECT weekday, start_time::text AS a FROM availability_rule WHERE resource_id = $1 ORDER BY 1"
    out = await _say(pro, "Fatima ne travaille plus le mercredi")
    assert "ne travaille plus le mercredi" in _cards(out)[0], out
    assert [r["weekday"] for r in await db.fetch(rules, fatima)] == [1, 2, 4, 5, 6, 7]
    await _say(pro, "Fatima travaille le mercredi de 9h à 12h")
    assert [r["weekday"] for r in await db.fetch(rules, fatima)] == [1, 2, 3, 4, 5, 6, 7]
    out = await _ask(pro, "Fatima ne travaille plus chez nous")
    assert not _cards(out) and "départ" in out["text"], out


async def test_a_series_ends_when_said_and_tells_the_missing_dates(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    day = _tuesday()
    end = day + timedelta(weeks=8)
    await _say(pro, f"Ferme le {_dm(day + timedelta(weeks=2))}")
    out = await _ask(pro, f"Rose tous les mardis à 10h {COUPE} jusqu'au {_dm(end)}")
    card = _cards(out)[0]
    first = "10:00" in card and "chaque semaine" in card
    assert first and f"{day + timedelta(weeks=2):%d/%m}" in card.split("Sauf")[1], card
    assert _last_day("fin fevrier", day.replace(month=1, day=3)).month == 2


async def test_moving_to_a_weekday_follows_the_booking(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    day = _tuesday() + timedelta(weeks=2)
    await _say(pro, f"Mets Rose le {_dm(day)} à 10h {COUPE}")
    out = await _ask(pro, f"Reporter Rose du {_dm(day)} à jeudi, même heure")
    assert f"{(day + timedelta(days=2)).day} " in _cards(out)[0].split(" au ")[1], out


async def test_two_services_one_visit(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    d = _dm(_tuesday())
    await _say(pro, "la couleur racines c 65e et la coupe femme 42")
    for said in (f"Mets Rose le {d} à 10h couleur racines avec la coupe femme en plus", f"Rose coupe femme et couleur racines le {d} à 10h"):
        out = await _ask(pro, said)
        assert len(_cards(out)) == 1 and "12:15" in _cards(out)[0] and "107 €" in _cards(out)[0], out
    out = await _ask(pro, f"Mets Rose le {d} à 10h coupe et couleur")
    assert not _cards(out) and "coupe" in out["text"], out
    out = await _with(pro, out["context"], "Coupe femme (shampoing, coupe, brushing)")
    assert "12:15" in _cards(out)[0], out


async def test_everyone_moves_one_card_each(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    day = _tuesday()
    d = _dm(day)
    await _say(pro, f"Mets Rose le {d} à 9h {COUPE}")
    await _say(pro, f"Mets Nora le {d} à 15h {COUPE}")
    before = {b for b in _cards(await _ask(pro, f"Décale tous mes rendez-vous du {d} au {_dm(day + timedelta(days=1))}"))}
    assert any("Rose" in x for x in before) and any("Nora" in x for x in before) and all(x.startswith("Déplacer") for x in before), before


async def test_my_sick_day_leaves_the_team_alone(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    await _team(pro, "Léa Morel")
    d = _tuesday()
    await _say(pro, f"Mets Rose le {_dm(d)} à 9h avec Léa {COUPE}")
    await pro.post("/api/assistant/ask", json={"turns": [{"role": "user", "text": f"Mets Nora le {_dm(d)} à 9h {COUPE}"}]})
    out = await _say(pro, f"Mets Nora le {_dm(d)} à 9h {COUPE}")
    assert "Léa" not in _cards(out)[0], out
    out = await _ask(pro, f"Je suis malade le {_dm(d)}, préviens tout le monde")
    assert _cards(out) and all("Nora" in x for x in _cards(out)), out


async def test_what_is_written_can_be_found(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    await _say(pro, "Note pour Rose : clio 4 immatriculée AB-123-CD")
    for said in ("clio 4", "qui a une clio 4", "AB-123-CD", "ab123cd", "Chez qui il y a une clio ?"):
        out = await _ask(pro, said)
        assert out["rows"] and "Rose" in out["rows"][0]["title"], (said, out)


async def test_picking_up_is_a_reminder_not_a_booking(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    n = await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1", t)
    out = await _ask(pro, "Rose récupère sa voiture à 18h demain, note le")
    assert not _cards(out) and "tâches" in out["text"], out
    assert await db.fetchval("SELECT count(*) FROM booking WHERE tenant_id = $1", t) == n
    assert "récupère sa voiture" in (await db.fetchval("SELECT title FROM veanio_task WHERE tenant_id = $1", t))
    out = await _ask(pro, "rose je lui rends sa voiture quand")
    assert "18h" in out["text"], out


@pytest.mark.parametrize("said, want", [
    ("je pars en vacances du 1er au 15, ferme tout", "Ferme du 1er au 15"),
    ("Remets Nora mardi, elle est pas malade", "Mets Nora mardi"),
    ("ajoute 40€ de main d'oeuvre au rdv de Rose", "Ajoute main d'oeuvre chez Rose 40 €"),
    ("change la formule de Rose en 7.4", "La formule de Rose c'est 7.4"),
    ("mets Rose mardi à 14h", "mets Rose mardi à 14h"),
])
def test_same_meaning(said, want):
    assert same(said, _tuesday()) == want
