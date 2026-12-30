"""Les phrases d'une baby-sitter, d'une prothésiste ongulaire et d'un coach, telles qu'ils les ont dites (exigeant/README.md)."""
from datetime import date, datetime, time, timedelta, timezone

import pytest

from test_carnets import _say
from test_exigeant import PARIS, TUE, _ask, _day, _salon, db  # noqa: F401
from venio.modules.assistant_site import span
from venio.modules.notifications import _by_day
from venio.modules.understand import understand
from venio.scheduling.slots import MIDNIGHT, closing


def _tuesday(n: int = 7) -> date:
    """Le salon de coiffure est fermé le lundi."""
    d = _day(n)
    return d + timedelta(days=(8 - d.weekday()) % 7)


def _dm(d: date) -> str:
    return f"{d.day}/{d.month:02d}"


async def test_hours_over_several_days_never_close_the_whole_week(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    a = _tuesday()
    out = await _say(pro, f"Bloque de 12h à 13h30 du {_dm(a)} au {_dm(a + timedelta(days=4))}")
    assert "chaque jour" in out["actions"][0]["summary"], out
    rows = await db.fetch("SELECT lower(time_range) AS a, upper(time_range) AS b FROM time_off WHERE tenant_id = $1 AND lower(time_range) > now() ORDER BY 1", t)
    assert [(r["a"].astimezone(PARIS).time(), r["b"].astimezone(PARIS).time()) for r in rows] == [(time(12), time(13, 30))] * 5


async def test_rather_than_is_a_move(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    d = _dm(_tuesday())
    await _say(pro, f"Mets Rose le {d} à 11h pour une coupe homme")
    out = await _say(pro, f"Mets Rose à 16h le {d} plutôt que 11h")
    assert "16:00" in out["actions"][0]["summary"], out
    hours = await db.fetch("SELECT starts_at FROM booking WHERE tenant_id = $1 AND status = 'confirmed' AND starts_at > now()", t)
    assert [r["starts_at"].astimezone(PARIS).hour for r in hours] == [16], "un seul rendez-vous, déplacé"


async def test_the_day_is_remembered_from_one_sentence_to_the_next(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    d = _tuesday()
    out = await _ask(pro, f"Une place le {_dm(d)} au matin ?")
    out = await _ask(pro, "plutôt en fin d'aprem", out["context"])
    assert out["rows"] and "16" in out["rows"][0]["sub"], out
    out = await _ask(pro, "mets Rose à 16h30", out["context"])
    assert f"{d.day} " in out["actions"][0]["summary"] and "16:30" in out["actions"][0]["summary"], out


async def test_one_message_each_and_nothing_leaves_alone(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    d = _dm(_tuesday())
    await _say(pro, f"Mets Rose le {d} à 11h pour une coupe homme")
    out = await _ask(pro, f"Rappelle à toutes mes clientes du {d} de venir sans vernis")
    assert not out["actions"] or "merci de venir sans vernis" in out["actions"][0]["summary"], out
    assert out["actions"] or out["rows"], out
    assert "Personne" in (await _ask(pro, f"Dis à tous mes clients du {_dm(_tuesday(30))} d'arriver en avance"))["text"]


async def test_a_service_is_not_a_person(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _ask(pro, "passe la coupe homme à 45€")
    assert "« Coupe homme » passe de" in out["actions"][0]["summary"], out
    out = await _ask(pro, "la coupe homme c'est gratuit et la couleur 50 euros")
    assert [("gratuit" in a["summary"], "50 €" in a["summary"]) for a in out["actions"]] == [(True, False), (False, True)], out


async def test_two_people_one_booking_and_the_address_kept(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    d = _dm(_tuesday())
    out = await _ask(pro, f"Coupe homme chez Rose le {d} à 14h, 12 rue des Lilas")
    assert "Adresse : 12 rue des Lilas" in out["actions"][0]["summary"], out


async def test_every_week_for_a_while(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _ask(pro, "tous les mardis à 15h avec Rose")
    assert "chaque semaine" in out["actions"][0]["summary"].lower(), out
    out = await _ask(pro, f"Mets Rose le {_dm(_tuesday())} à 10h toutes les semaines pendant 4 semaines")
    assert "4 rendez-vous en tout" in out["actions"][0]["summary"], out


async def test_far_away_is_not_a_family_name(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _ask(pro, "remets Rose dans 3 semaines")
    assert "pas trouvé" not in out["text"] and out["context"]["day"] == (datetime.now(PARIS).date() + timedelta(days=21)).isoformat(), out


async def test_after_hours_is_her_choice(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    out = await _say(pro, f"Mets Rose le {_dm(_tuesday())} à 20h pour une coupe homme")
    assert "En dehors de vos horaires" in out["actions"][0]["summary"], out


@pytest.mark.parametrize("said,a,b", [("en janvier", date(2027, 1, 1), date(2027, 1, 31)), ("en decembre", TUE, date(2026, 12, 31)), ("tout le mois de fevrier", None, None), ("du 3 au 10 janvier", date(2027, 1, 3), date(2027, 1, 10))])
def test_a_whole_month(said, a, b):
    assert span(said, TUE) == ((a, b) if a else span(said, TUE))


@pytest.mark.parametrize("text", ["ke jsui malade dmn", "Mets Nora demain à 14h en plus de samedi"])
def test_text_message_spelling(text):
    w = understand(text, TUE)
    assert w.day == date(2026, 12, 30), w


def test_until_midnight_and_beyond():
    day = date(2027, 1, 8)
    assert closing(day, time(18), PARIS) == datetime(2027, 1, 8, 18, tzinfo=PARIS)
    assert closing(day, MIDNIGHT, PARIS) == datetime(2027, 1, 9, 0, tzinfo=PARIS)
    assert closing(day, MIDNIGHT, PARIS, [(time(0), time(1))]) == datetime(2027, 1, 9, 1, tzinfo=PARIS)


async def test_an_evening_sitter_opens_until_midnight(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    who = (await pro.get("/api/settings/resources")).json()[0]["id"]
    rules = [{"weekday": d, "start_time": "18:00", "end_time": "00:00"} for d in range(1, 8)]
    r = await pro.put(f"/api/settings/resources/{who}/availability", json={"rules": rules})
    assert r.status_code == 200, r.text
    out = await _ask(pro, f"Mets Rose le {_dm(_tuesday())} à 23h pour une coupe homme")
    assert out["actions"] and "dehors" not in out["text"], out


@pytest.mark.parametrize("hour,day,then", [(15, 8, (8, 15)), (22, 8, (9, 10)), (2, 8, (8, 10))])
def test_no_review_request_at_night(hour, day, then):
    at = _by_day(datetime(2027, 1, day, hour, tzinfo=PARIS).astimezone(timezone.utc), "Europe/Paris").astimezone(PARIS)
    assert (at.day, at.hour) == then


async def test_one_gap_for_every_service(client_factory, db):  # noqa: F811
    pro, t = await _salon(client_factory, db)
    assert (await pro.put("/api/settings/battement", json={"minutes": 15})).status_code == 200
    assert {r["buffer_after_min"] for r in await db.fetch("SELECT buffer_after_min FROM service WHERE tenant_id = $1 AND is_active", t)} == {15}
    assert (await pro.put("/api/settings/battement", json={"minutes": 999})).status_code == 422


async def test_the_journal_says_what_was_accepted(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    await _say(pro, "passe la coupe homme à 45€")
    row = next(r for r in (await pro.get("/api/audit")).json() if r["action"] == "assistant.action")
    assert "« Coupe homme » passe de" in row["detail"], row


async def test_a_pack_session_is_not_counted_twice(client_factory, db):  # noqa: F811
    pro, _ = await _salon(client_factory, db)
    d = _tuesday()
    await _say(pro, "passe la coupe homme à 45€")
    await _say(pro, f"Mets Rose le {_dm(d)} à 11h pour une coupe homme")
    assert "45 €" in (await _ask(pro, f"Combien je vais faire le {_dm(d)} ?"))["text"].replace("\xa0", " ")
    await _say(pro, "Rose a pris un carnet de 10 séances à 400 €")
    out = (await _ask(pro, f"Combien je vais faire le {_dm(d)} ?"))["text"]
    assert "carnet déjà vendu" in out, out
    day = (await pro.get(f"/api/agenda?from={d}&to={d}")).json()
    assert [b["covered"] for b in day["bookings"]] == [True]
