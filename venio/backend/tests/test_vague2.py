"""Vague 2 du client exigeant : partir et arriver avec ses données, ne rien écraser entre deux écrans, savoir ce que Veanio rapporte."""
import io
import zipfile
from datetime import timedelta

from conftest import next_open_day, signup

from venio import classeur


async def _pro(client_factory):
    pro = client_factory()
    await signup(pro)
    return pro


def test_classeur_se_relit():
    data = classeur.write([("Clients", ["Prénom", "Nom", "Note"], [["Inès", "=1+1", "a & b <c>"], ["Paul", None, ""]])])
    assert classeur.read("x.xlsx", data) == [["Prénom", "Nom", "Note"], ["Inès", "=1+1", "a & b <c>"], ["Paul"]]
    assert classeur.read("x.csv", "Prénom;Nom\nInès;Faure".encode("cp1252")) == [["Prénom", "Nom"], ["Inès", "Faure"]]


async def test_import_essaie_puis_ajoute(client_factory):
    pro = await _pro(client_factory)
    csv = "Nom;Prénom;Téléphone;Mail;Commentaire\nFaure;Inès;06 11 22 33 44;ines@exemple.fr;aime le calme\nRoy;Paul;12;;\n;;;;\nMorvan;;;;\n"
    send = lambda ok, body=csv, name="clients.csv": pro.post("/api/clients/import", files={"file": (name, body)}, data={"confirm": ok})   # noqa: E731
    r = (await send("0")).json()
    assert (r["added"], r["known"], r["done"]) == (3, 0, False) and r["problems"][0]["line"] == 3 and r["problems"][0]["kept"]
    assert (await pro.get("/api/clients")).json()["total"] == 0                       # un essai n'enregistre rien
    assert (await send("1")).json()["added"] == 3
    r = (await send("1")).json()
    assert (r["added"], r["known"]) == (0, 3)                                         # la même liste deux fois : personne en double
    found = (await pro.get("/api/clients", params={"q": "calme", "notes": "1"})).json()["clients"]
    assert [c["first_name"] for c in found] == ["Inès"] and "calme" in found[0]["found"]
    assert (await pro.get("/api/clients", params={"q": "calme"})).json()["total"] == 0  # l'assistant cherche un nom, pas un mot de note
    assert [c["last_name"] for c in (await pro.get("/api/clients", params={"tri": "nom"})).json()["clients"]] == ["Faure", None, "Roy"]
    bad = await send("0", b"\xd0\xcf\x11\xe0rien", "vieux.xls")
    assert bad.status_code == 422 and ".xlsx" in bad.json()["detail"]["message"]
    assert "première ligne" in (await send("0", "a;b\n1;2")).json()["detail"]["message"]


async def test_classeur_complet(client_factory):
    pro = await _pro(client_factory)
    await pro.post("/api/clients", json={"first_name": "Nora", "last_name": "Benali", "phone": "0612345678"})
    r = await pro.get("/api/export/classeur")
    assert r.status_code == 200 and classeur.read("c.xlsx", r.content)[1][:3] == ["Nora", "Benali", "+33612345678"]
    z = zipfile.ZipFile(io.BytesIO((await pro.get("/api/export/classeur", params={"photos": "1"})).content))
    assert "Classeur.xlsx" in z.namelist()


async def test_deux_ecrans_ne_s_ecrasent_pas(client_factory):
    pro = await _pro(client_factory)
    key = (await pro.post("/api/clients", json={"first_name": "Karim", "phone": "0611111111"})).json()["key"]
    assert (await pro.patch(f"/api/clients/{key}", json={"note": "Opéré du genou", "note_was": ""})).status_code == 200
    r = await pro.patch(f"/api/clients/{key}", json={"note": "Préfère le matin", "note_was": ""})
    assert r.status_code == 409 and r.json()["detail"]["current"] == "Opéré du genou"
    # Horaires : chaque écran n'écrit que le jour qu'il a changé.
    res = (await pro.get("/api/settings/resources")).json()[0]
    was, day = res["rules"], lambda d, end: [{"weekday": d, "start_time": "09:00", "end_time": end}]
    a = [x for x in was if x["weekday"] != 1] + day(1, "21:00")
    b = [x for x in was if x["weekday"] != 2] + day(2, "15:00")
    for rules in (a, b):
        assert (await pro.put(f"/api/settings/resources/{res['id']}/availability", json={"rules": rules, "was": was})).status_code == 200
    now = (await pro.get("/api/settings/resources")).json()[0]["rules"]
    assert [x["end_time"] for x in now if x["weekday"] in (1, 2)] == ["21:00", "15:00"]
    r = await pro.put(f"/api/settings/resources/{res['id']}/availability", json={"rules": [{"weekday": 2, "start_time": "19:00", "end_time": "08:00"}]})
    assert "mardi" in r.json()["detail"][0]["msg"]


async def test_deplace_sur_un_autre_ecran(client_factory):
    pro = await _pro(client_factory)
    service, who = (await pro.get("/api/settings/services")).json()[0], (await pro.get("/api/settings/resources")).json()[0]
    slots = [s["start"] for d in (await pro.get("/api/agenda/slots", params={"service_id": service["id"], "from": str(next_open_day()), "days": 7})).json()["days"] for s in d["slots"]]
    b = (await pro.post("/api/agenda/bookings", json={"service_id": service["id"], "resource_id": who["id"], "start": slots[0], "first_name": "Rose", "last_name": "", "phone": "", "email": ""})).json()["created"][0]
    move = lambda to: pro.patch(f"/api/agenda/bookings/{b['id']}", json={"start": to, "was": slots[0]})   # noqa: E731
    assert (await move(slots[-1])).status_code == 200
    r = await move(slots[-9])
    assert r.status_code == 409 and "autre écran" in r.json()["detail"]["message"]


async def test_ancien_numero_garde(client_factory):
    pro = await _pro(client_factory)
    key = (await pro.post("/api/clients", json={"first_name": "Jean", "last_name": "Morvan", "phone": "0611111111"})).json()["key"]
    await pro.patch(f"/api/clients/{key}", json={"phone": "0622222222"})
    events = (await pro.get("/api/clients/detail", params={"key": key})).json()["events"]
    assert any("06 11 11 11 11" in e["text"] for e in events)
    log = (await pro.get("/api/audit")).json()
    assert log[0]["detail"] == "Jean Morvan : téléphone"
    assert (await pro.delete(f"/api/clients/{key}")).status_code == 200
    assert "611111111" not in (await pro.get("/api/audit")).text                      # effacé, l'ancien numéro aussi


async def test_accueil_dit_ce_que_veanio_rapporte(client_factory):
    pro = await _pro(client_factory)
    g = (await pro.get("/api/dashboard")).json()["gain"]
    assert (g["count"], g["cents"], g["cost_cents"], g["bookings"]) == (0, 0, 3900, [])
    service, who = (await pro.get("/api/settings/services")).json()[0], (await pro.get("/api/settings/resources")).json()[0]
    slot = next(s["start"] for d in (await pro.get("/api/agenda/slots", params={"service_id": service["id"], "from": str(next_open_day() + timedelta(days=1)), "days": 7})).json()["days"] for s in d["slots"])
    await pro.post("/api/agenda/bookings", json={"service_id": service["id"], "resource_id": who["id"], "start": slot, "first_name": "Rose", "last_name": "", "phone": "", "email": ""})
    assert (await pro.get("/api/dashboard")).json()["gain"]["count"] == 0              # posé par le professionnel : jamais compté


async def _booked(pro, first="Rose", email="rose@exemple.fr", days=8):
    service, who = (await pro.get("/api/settings/services")).json()[0], (await pro.get("/api/settings/resources")).json()[0]
    slot = next(s["start"] for d in (await pro.get("/api/agenda/slots", params={"service_id": service["id"], "from": str(next_open_day() + timedelta(days=days)), "days": 7})).json()["days"] for s in d["slots"])
    r = await pro.post("/api/agenda/bookings", json={"service_id": service["id"], "resource_id": who["id"], "start": slot, "first_name": first, "last_name": "", "phone": "", "email": email})
    assert r.status_code == 201, r.text
    return r.json()["created"][0]["id"], slot


async def _messages(pro, bid):
    return {m["label"]: m for m in (await pro.get(f"/api/agenda/bookings/{bid}")).json()["messages"]}


async def test_ce_que_rose_va_recevoir(client_factory):
    pro = await _pro(client_factory)
    bid, slot = await _booked(pro)
    m = await _messages(pro, bid)
    assert {"Confirmation du rendez-vous", "Rappel du rendez-vous", "Demande d'avis"} == set(m)
    text = (await pro.get(f"/api/notifications/{m['Rappel du rendez-vous']['id']}")).json()
    assert "Rose" in text["text"] and text["to"] == "rose@exemple.fr"
    # Coupé à la main : il ne part pas, il ne revient pas quand le rendez-vous bouge, et il se remet.
    assert (await pro.post(f"/api/notifications/{m['Demande d' + chr(39) + 'avis']['id']}/stop")).status_code == 200
    other = [s["start"] for d in (await pro.get("/api/agenda/slots", params={"service_id": (await pro.get("/api/settings/services")).json()[0]["id"], "from": slot[:10], "days": 7})).json()["days"] for s in d["slots"]][-1]
    assert (await pro.patch(f"/api/agenda/bookings/{bid}", json={"start": other})).status_code == 200
    m = await _messages(pro, bid)
    assert m["Demande d'avis"]["status"] == "cancelled" and m["Rappel du rendez-vous"]["status"] == "scheduled"
    assert (await pro.post(f"/api/notifications/{m['Demande d' + chr(39) + 'avis']['id']}/resume")).status_code == 200
    assert (await _messages(pro, bid))["Demande d'avis"]["status"] == "scheduled"


async def test_couper_pour_tous_ou_pour_un_client(client_factory):
    pro = await _pro(client_factory)
    a, _ = await _booked(pro)
    r = await pro.put("/api/outbox/settings", json={"review": False})
    assert r.json() == {"stopped": 1}
    b, _ = await _booked(pro, "Nora", "nora@exemple.fr")
    assert "Demande d'avis" not in await _messages(pro, b) and "Rappel du rendez-vous" in await _messages(pro, b)
    key = (await pro.get(f"/api/agenda/bookings/{b}")).json()["client"]["key"]
    assert (await pro.put(f"/api/clients/{key}/quiet", json={"quiet": True})).json() == {"stopped": 1}
    assert (await pro.get("/api/clients/detail", params={"key": key})).json()["quiet"] is True
    c, _ = await _booked(pro, "Nora", "nora@exemple.fr", 12)
    assert list(await _messages(pro, c)) == ["Confirmation du rendez-vous"]


async def test_annuler_sans_message(client_factory):
    pro = await _pro(client_factory)
    bid, _ = await _booked(pro)
    assert (await pro.patch(f"/api/bookings/{bid}", json={"status": "cancelled", "notify": False})).status_code == 200
    assert "Annulation du rendez-vous" not in await _messages(pro, bid)
    key = (await pro.get(f"/api/agenda/bookings/{bid}")).json()["client"]["key"]
    assert (await pro.get("/api/clients/detail", params={"key": key})).json()["cancelled"] == 0   # annulé par le professionnel


async def test_sms_accentue_ne_coute_pas_plus(client_factory):
    pro = await _pro(client_factory)
    p = (await pro.get("/api/settings/profile")).json()
    p["branding"] = {}; p["public_profile"] = {}; p["name"] = "Garage Benoît"   # noqa: E702
    assert (await pro.put("/api/settings/profile", json=p)).status_code == 200
    r = (await pro.post("/api/missed-calls/preview", json={"tone": "court"})).json()
    assert r["segments"] == 1 and "Benoit" in r["text"]


async def test_une_personne_part_ses_rendez_vous_se_confient(client_factory):
    """Les heures ne changent pas, personne n'est prévenu, et ce qui ne tient pas chez la collègue reste visible."""
    pro = await _pro(client_factory)
    first = (await pro.get("/api/settings/resources")).json()[0]
    other = (await pro.post("/api/team", json={"name": "Martine", "job_title": ""})).json()["id"]
    await pro.put(f"/api/settings/resources/{other}/availability", json={"rules": [{k: r[k] for k in ("weekday", "start_time", "end_time")} for r in first["rules"]]})
    bid = (await _booked(pro))[0]
    assert [b["client"].split()[0] for b in (await pro.get(f"/api/team/{first['id']}/coming")).json()["bookings"]] == ["Rose"]
    before = len(await _messages(pro, bid))
    r = await pro.post(f"/api/team/{first['id']}/handover", json={"to": other})
    assert r.status_code == 200 and (r.json()["given"], r.json()["stay"]) == (1, []), r.text
    assert (await pro.get(f"/api/team/{first['id']}/coming")).json()["bookings"] == [] and len(await _messages(pro, bid)) == before
    await pro.put(f"/api/settings/resources/{first['id']}/availability", json={"rules": []})
    r = (await pro.post(f"/api/team/{other}/handover", json={"to": first["id"]})).json()
    assert r["given"] == 0 and len(r["stay"]) == 1                                   # il ne travaille plus : rien n'est forcé
