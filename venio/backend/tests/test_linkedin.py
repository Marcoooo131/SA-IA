"""Prospection LinkedIn : qui contacter, étapes notées par l'équipe, une seule relance, opposition commune avec les mails."""
import pytest

from test_crm import _sql, _staff

from venio.modules import linkedin, prospection


def etab(siret, name, managers, cp="35310", naf="96.02A"):
    e = {"siret": siret, "adresse": f"1 RUE X {cp} MORDELLES", "libelle_commune": "MORDELLES", "activite_principale": naf, "etat_administratif": "A"}
    return {"siren": siret[:9], "nom_complet": name, "activite_principale": naf, "matching_etablissements": [e], "siege": e, "dirigeants": managers}


def who(first, last, role="Gérant"):
    return {"type_dirigeant": "personne physique", "prenoms": first, "nom": last, "qualite": role}


PAGES = {1: [etab("11111111100011", "SARL L'ATELIER DE SOPHIE", [who("SOPHIE MARIE", "DURAND")]), etab("22222222200011", "PAUL MARTIN", [who("PAUL", "MARTIN", None)]),
             etab("33333333300011", "HOLDING ZEN", [{"type_dirigeant": "personne morale", "denomination": "ZEN SAS"}]), etab("44444444400011", "HAIR REFUS", [who("LUC", "PETIT")])],
         2: [etab("55555555500011", "COIFF BOURG", [who("INES", "LE GOFF")]), etab("66666666600011", "COIFF BOURG 2", [who("INES", "LE GOFF")])]}


@pytest.fixture
async def ready(client_factory, database, monkeypatch):
    async def clean():
        for t in ("linkedin_contact", "prospect_message", "prospect_stop", "prospect"):
            await _sql(database, f"DELETE FROM {t}")
    await clean()

    async def sirene(params):
        return {"total_pages": 2, "results": PAGES[params["page"]]}
    monkeypatch.setattr(prospection, "sirene_search", sirene)
    c, uid, _ = await _staff(client_factory, database, role="owner")
    yield c, uid
    await clean()


async def _view(c, vue="a_inviter"):
    r = await c.get("/api/crm/linkedin", params={"vue": vue})
    assert r.status_code == 200, r.text
    return r.json()


async def _step(c, contact, to, **body):
    return await c.post(f"/api/crm/linkedin/{contact['id']}/step", json={"to": to, **body})


async def _search(c):
    r = await c.post("/api/crm/linkedin/search", json={"postal_code": "35310", "trades": ["coiffure"]})
    assert r.status_code == 201, r.text
    return r.json()


async def test_search_keeps_named_managers_once(ready, database):
    c, uid = ready
    await _sql(database, "INSERT INTO prospect (siret, siren, name, trade, status) VALUES ('44444444400011', '444444444', 'HAIR REFUS', 'coiffure', 'refus')")
    assert await _search(c) == {"added": 3, "companies": 6, "unnamed": 1, "more": False}
    people = {p["full_name"]: p for p in (await _view(c))["contacts"]}
    assert set(people) == {"Sophie Durand", "Paul Martin", "Ines Le Goff"}   # société dirigeante, refus et doublon laissés de côté
    assert people["Sophie Durand"]["company"] == "L'Atelier De Sophie" and people["Paul Martin"]["company"] is None
    assert people["Sophie Durand"]["search_url"].endswith("keywords=Sophie%20Durand")
    assert (await _search(c))["added"] == 0


async def test_batches(ready, monkeypatch):
    c, _ = ready
    monkeypatch.setattr(linkedin, "BATCH", 1)
    assert (await _search(c))["more"] is True
    monkeypatch.setattr(linkedin, "BATCH", 50)
    r = await _search(c)
    assert r["added"] == 3 and r["more"] is False   # la suite, sans doublon


async def test_from_invitation_to_reply(ready, database):
    c, uid = ready
    await _search(c)
    sophie = next(p for p in (await _view(c))["contacts"] if p["full_name"] == "Sophie Durand")
    assert sophie["note"].startswith("Bonjour Sophie, ") and len(sophie["note"]) <= 200
    assert (await _step(c, sophie, "ecrit", message="Bonjour")).status_code == 409   # pas encore en relation
    assert (await _step(c, sophie, "invite")).status_code == 200
    o = await _view(c, "invites")
    assert o["today"] == 1 and o["counts"] == {"a_inviter": 3, "invites": 1, "a_ecrire": 0, "suivi": 0, "relances": 0}
    assert (await _step(c, sophie, "invite")).status_code == 409   # double appui
    assert (await _step(c, sophie, "a_ecrire")).status_code == 200
    [row] = (await _view(c, "a_ecrire"))["contacts"]
    assert "merci d'avoir accepté" in row["texts"]["decouverte"] and "En pleine coupe" in row["texts"]["decouverte"] and row["texts"]["avis"].endswith("\n\nAlex")
    assert (await _step(c, row, "ecrit", message="  ")).status_code == 422
    assert (await _step(c, row, "ecrit", message=row["texts"]["avis"])).status_code == 200
    [row] = (await _view(c, "suivi"))["contacts"]
    assert row["message"].startswith("Bonjour Sophie") and row["due"] is False
    await _sql(database, "UPDATE linkedin_contact SET written_at = now() - interval '8 days' WHERE step = 'ecrit'")
    o = await _view(c, "suivi")
    assert o["contacts"][0]["due"] is True and o["counts"]["relances"] == 1
    assert (await _step(c, row, "relance")).status_code == 200
    assert (await _step(c, row, "relance")).status_code == 409   # une seule relance
    assert (await _view(c, "suivi"))["contacts"][0]["due"] is False
    assert (await _step(c, row, "repondu")).status_code == 422
    assert (await _step(c, row, "repondu", outcome="interesse")).status_code == 200
    assert (await _view(c, "suivi"))["contacts"][0]["outcome"] == "interesse"


async def test_undo(ready):
    c, _ = ready
    await _search(c)
    p = (await _view(c))["contacts"][0]
    for step in ("ecarte", "invite"):
        assert (await _step(c, p, step)).status_code == 200
        assert (await _step(c, p, "a_inviter")).status_code == 200
    o = await _view(c)
    assert o["counts"]["a_inviter"] == 4 and o["today"] == 0


async def test_profile_link(ready):
    c, _ = ready
    body = {"url": "Regardez ce profil https://fr.linkedin.com/in/Léa-Martin-12?utm_source=share", "full_name": " Léa  Martin ", "trade": "autre", "connected": True}
    assert (await c.post("/api/crm/linkedin", json=body)).status_code == 201
    [p] = (await _view(c, "a_ecrire"))["contacts"]
    assert p["url"] == "https://www.linkedin.com/in/l%C3%A9a-martin-12" and p["full_name"] == "Léa Martin"
    assert "invitation" not in p["texts"]["decouverte"]   # déjà en relation : on ne remercie pas pour une invitation
    again = await c.post("/api/crm/linkedin", json={**body, "url": "linkedin.com/in/l%C3%A9a-martin-12/"})
    assert again.status_code == 409 and again.json()["detail"]["code"] == "already_there"
    for bad in ("https://www.linkedin.com/company/veanio", "https://exemple.fr/in/lea", "javascript:alert(1)//linkedin.com/in/"):
        assert (await c.post("/api/crm/linkedin", json={**body, "url": bad})).status_code == 422
    assert (await c.patch(f"/api/crm/linkedin/{p['id']}", json={"memo": "Rappeler en janvier"})).json()["memo"] == "Rappeler en janvier"


async def test_stop_is_shared_with_mails(ready, database):
    c, _ = ready
    await _search(c)
    people = {p["full_name"]: p for p in (await _view(c))["contacts"]}
    sophie, paul = people["Sophie Durand"], people["Paul Martin"]
    assert (await c.patch(f"/api/crm/linkedin/{sophie['id']}", json={"url": "https://www.linkedin.com/in/sophie-durand"})).status_code == 200
    # Sur LinkedIn : la fiche se vide, l'entreprise est fermée aussi pour les mails, le profil ne revient pas.
    assert (await c.post(f"/api/crm/linkedin/{sophie['id']}/stop")).status_code == 200
    [row] = await _sql(database, "SELECT * FROM linkedin_contact WHERE siret = '11111111100011'", fetch=True)
    assert row["step"] == "opposition" and row["full_name"] == "" and row["url"] is None and row["company"] is None
    assert (await _sql(database, "SELECT status FROM prospect WHERE siret = '11111111100011'", fetch=True))[0]["status"] == "opposition"
    r = await c.post("/api/crm/linkedin", json={"url": "https://www.linkedin.com/in/sophie-durand", "full_name": "Sophie Durand", "trade": "coiffure"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "opposition"
    assert (await _step(c, sophie, "invite")).status_code == 404
    # Par mail : la fiche LinkedIn se vide aussi.
    await _sql(database, "INSERT INTO prospect (siret, siren, name, trade) VALUES ('22222222200011', '222222222', 'PAUL MARTIN', 'coiffure')")
    await _sql(database, "SELECT prospect_unsubscribe(id) FROM prospect WHERE siret = '22222222200011'")
    assert (await _step(c, paul, "invite")).status_code == 404
    assert {p["full_name"] for p in (await _view(c))["contacts"]} == {"Ines Le Goff", "Luc Petit"}
    assert (await _search(c))["added"] == 0


async def test_one_person_of_the_team_per_contact(ready, client_factory, database):
    c, _ = ready
    await _search(c)
    p = (await _view(c))["contacts"][0]
    other, _, _ = await _staff(client_factory, database, role="support")
    assert (await _step(c, p, "invite")).status_code == 200
    r = await _step(other, p, "a_ecrire")
    assert r.status_code == 409 and "Alex Veanio" in r.json()["detail"]["message"]
    o = await _view(other, "invites")
    assert o["counts"]["invites"] == 0 and o["contacts"][0]["mine"] is False and o["contacts"][0]["owner_name"] == "Alex Veanio"


async def test_forgets_people_never_contacted(ready, database):
    c, uid = ready
    await _search(c)
    [first, second, *_] = (await _view(c))["contacts"]
    await _step(c, second, "invite")
    await _sql(database, "UPDATE linkedin_contact SET updated_at = now() - interval '4 months' WHERE id = ANY($1::uuid[])", [first["id"], second["id"]])
    await linkedin.clean(uid)
    left = {r["id"] for r in (await _view(c))["contacts"] + (await _view(c, "invites"))["contacts"]}
    assert first["id"] not in left and second["id"] in left and len(left) == 3


async def test_access(ready, client_factory, database):
    c, _ = ready
    await _search(c)
    p = (await _view(c))["contacts"][0]
    v, _, _ = await _staff(client_factory, database, role="viewer")
    assert (await v.get("/api/crm/linkedin")).status_code == 200
    assert (await _step(v, p, "invite")).status_code == 403 and (await v.post(f"/api/crm/linkedin/{p['id']}/stop")).status_code == 403
    assert (await client_factory().get("/api/crm/linkedin")).status_code in (401, 403)
    assert (await c.post("/api/crm/linkedin/search", json={"postal_code": "353", "trades": ["coiffure"]})).status_code == 422


@pytest.mark.parametrize("trade", sorted([*linkedin.TRADES, "autre"]))
def test_texts_fit_and_stay_honest(trade):
    person = {"full_name": "Marie-Antoinette De La Rochefoucauld", "trade": trade, "invited_at": None}
    assert len(linkedin.note(person)) <= linkedin.NOTE_MAX and trade in linkedin.AUDIENCE
    for key, text in linkedin.texts(person, "Alex Veanio").items():
        assert text.startswith("Bonjour Marie-Antoinette,") and text.endswith("\n\nAlex") and len(text) < 1000
        assert "None" not in text and "je ne vous écrirai plus" in text, key
