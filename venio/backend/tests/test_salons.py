"""Coiffeurs et prothésistes ongulaires : choix de la prestation par le client, prix et durée, logo et couverture."""
import base64
import io
from datetime import date, timedelta

import pytest
from PIL import Image

from conftest import signup
from venio.flows.schema import FlowDefinition
from venio.pricing import duration_label, euros, service_line


def _salon_day() -> date:
    from venio.scheduling.holidays import is_holiday
    d = date.today() + timedelta(days=3)
    while d.isoweekday() in (1, 7) or is_holiday("FR", d):  # salons ouverts du mardi au samedi
        d += timedelta(days=1)
    return d


def _data_url(fmt: str = "PNG", size=(900, 900)) -> str:
    buf = io.BytesIO()
    Image.new("RGB", size, "purple").save(buf, format=fmt)
    mime = {"PNG": "png", "JPEG": "jpeg"}[fmt]
    return f"data:image/{mime};base64," + base64.b64encode(buf.getvalue()).decode()


def test_price_and_duration_labels():
    assert euros(3500) == "35 €" and euros(4250) == "42,50 €" and euros(120000) == "1 200 €"
    assert duration_label(45) == "45 min" and duration_label(90) == "1 h 30" and duration_label(120) == "2 h"
    assert service_line({"duration_min": 45, "price_cents": 3500, "price_from": True}) == "45 min · dès 35 €"
    assert service_line({"duration_min": 30, "price_cents": None, "price_display": "Gratuit"}) == "30 min · Gratuit"
    assert service_line({"duration_min": 30}) == "30 min"


def test_single_service_step_per_flow():
    step = {"id": "prestation", "type": "service", "title": "Prestation ?"}
    with pytest.raises(ValueError):
        FlowDefinition.model_validate({"steps": [step, {**step, "id": "autre"}], "service_rules": [{"service": "x"}]})
    with pytest.raises(ValueError):  # les choix ne sont jamais écrits dans le parcours
        FlowDefinition.model_validate({"steps": [{**step, "options": [{"value": "a", "label": "A"}, {"value": "b", "label": "B"}]}],
                                       "service_rules": [{"service": "x"}]})


async def test_hair_salon_client_picks_service_with_price(client_factory):
    pro, visitor = client_factory(), client_factory()
    tenant = await signup(pro, "coiffure", "Salon Émeraude")
    slug = tenant["slug"]

    hours = (await pro.get("/api/settings/resources")).json()[0]["rules"]
    assert {r["weekday"] for r in hours} == {2, 3, 4, 5, 6}
    services = (await pro.get("/api/settings/services")).json()
    assert len(services) == 8 and all(s["price_cents"] is None for s in services)

    couleur = next(s for s in services if s["key"] == "couleur")
    r = await pro.put(f"/api/settings/services/{couleur['id']}", json={**couleur, "price_cents": 5500, "price_from": True})
    assert r.status_code == 200, r.text
    soin = next(s for s in services if s["key"] == "soin")
    assert (await pro.put(f"/api/settings/services/{soin['id']}", json={**soin, "is_active": False})).status_code == 200
    assert (await pro.put(f"/api/settings/services/{couleur['id']}", json={**couleur, "price_cents": -1})).status_code == 422

    page = (await visitor.get(f"/api/public/{slug}")).json()
    by_key = {s["key"]: s for s in page["services"]}
    assert by_key["couleur"]["price_label"] == "dès 55 €" and "soin" not in by_key

    s = (await visitor.post(f"/api/public/{slug}/sessions", json={})).json()
    h = {"X-Resume-Token": s["resume_token"]}
    base = f"/api/public/{slug}/sessions/{s['session_id']}"
    step = s["definition"]["steps"][0]
    assert step["type"] == "service" and s["state"]["current_step"] == "prestation"
    options = {o["value"]: o for o in step["options"]}
    assert options["couleur"]["description"] == "1 h 30 · dès 55 €" and "soin" not in options

    assert (await visitor.put(f"{base}/answers", json={"step": "prestation", "value": "soin"}, headers=h)).status_code == 422
    for step_id, value in [("prestation", "couleur"), ("longueur", "mi_longs"), ("premiere_visite", True),
                           ("inspiration", None), ("precisions", None)]:
        r = await visitor.put(f"{base}/answers", json={"step": step_id, "value": value}, headers=h)
        assert r.status_code == 200, r.text
    assert r.json()["state"]["service_key"] == "couleur"  # le choix du client l'emporte sur la règle par défaut

    day = _salon_day()
    slots = (await visitor.get(f"{base}/slots", params={"from": day.isoformat(), "days": 1}, headers=h)).json()
    assert slots["service"]["duration_min"] == 90 and slots["service"]["price_label"] == "dès 55 €"
    times = [x["time"] for x in slots["days"][0]["slots"]]
    assert times[:3] == ["09:00", "09:15", "09:30"] and times[-1] == "17:30"  # pas de 15 min, fin à 19 h

    first = slots["days"][0]["slots"][0]
    assert (await visitor.post(f"{base}/hold", json={"start": first["start"]}, headers=h)).status_code == 200
    done = await visitor.post(f"{base}/confirm", headers=h, json={
        "first_name": "Inès", "email": "ines@venio-tests.fr", "accept_privacy": True})
    assert done.status_code == 200, done.text
    assert done.json()["booking"]["service_name"] == "Couleur racines ou complète"

    cases = (await pro.get("/api/case-files")).json()
    assert "Couleur racines ou complète" in cases[0]["summary"]


async def test_nail_technician_template(client_factory):
    pro, visitor = client_factory(), client_factory()
    tenant = await signup(pro, "ongles", "Ongles de Lou")
    s = (await visitor.post(f"/api/public/{tenant['slug']}/sessions", json={})).json()
    labels = [o["label"] for o in s["definition"]["steps"][0]["options"]]
    assert "Remplissage gel" in labels and len(labels) == 6
    flow = (await pro.get("/api/settings/flow")).json()
    assert flow["published"]["definition"]["steps"][0].get("options") in (None, [])  # rien n'est figé dans le parcours


async def test_logo_and_cover_are_reencoded(client_factory):
    pro, visitor = client_factory(), client_factory()
    tenant = await signup(pro, "coiffure")
    profile = (await pro.get("/api/settings/profile")).json()
    body = {k: profile[k] for k in ("name", "notification_email", "timezone", "holidays_country", "public_profile", "settings")}

    ok = await pro.put("/api/settings/profile", json={**body, "branding": {
        "primary_color": "#2D1B3D", "accent_color": "#D4A373", "logo_url": _data_url("PNG"),
        "cover_url": _data_url("JPEG", (3000, 1500)), "show_prices": False}})
    assert ok.status_code == 200, ok.text
    branding = (await visitor.get(f"/api/public/{tenant['slug']}")).json()["branding"]
    assert branding["logo_url"].startswith("data:image/webp;base64,") and branding["show_prices"] is False
    logo = Image.open(io.BytesIO(base64.b64decode(branding["logo_url"].split(",", 1)[1])))
    cover = Image.open(io.BytesIO(base64.b64decode(branding["cover_url"].split(",", 1)[1])))
    assert max(logo.size) <= 320 and cover.size[0] <= 1600 and cover.size[1] <= 640

    for bad in ("data:image/png;base64,bm9uIGltYWdl", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
                "javascript:alert(1)", "http://exemple.fr/logo.png"):
        r = await pro.put("/api/settings/profile", json={**body, "branding": {"logo_url": bad}})
        assert r.status_code == 422, bad
    url = await pro.put("/api/settings/profile", json={**body, "branding": {"logo_url": "https://exemple.fr/logo.png"}})
    assert url.status_code == 200


async def test_works_before_price_migration(client_factory, monkeypatch):
    """Code déployé avant la migration 0013 : pas de prix, mais la page et la réservation fonctionnent."""
    import time
    from venio.modules import booking_core
    monkeypatch.setitem(booking_core._price_columns, "ok", False)
    monkeypatch.setitem(booking_core._price_columns, "checked", time.monotonic() + 3600)
    pro, visitor = client_factory(), client_factory()
    tenant = await signup(pro, "coiffure")
    svc = (await pro.get("/api/settings/services")).json()[0]
    assert (await pro.put(f"/api/settings/services/{svc['id']}", json={**svc, "price_cents": 3000})).status_code == 200
    page = (await visitor.get(f"/api/public/{tenant['slug']}")).json()
    assert page["services"][0]["price_label"] is None
    s = (await visitor.post(f"/api/public/{tenant['slug']}/sessions", json={})).json()
    assert s["definition"]["steps"][0]["options"][0]["description"] == "45 min"


async def test_cleaning_and_babysitting_templates(client_factory):
    for vertical, company, first, n, days in (("menage", "Ménage Nadia", "Ménage 2 heures", 6, {1, 2, 3, 4, 5, 6}),
                                               ("garde_enfants", "Baby-sitting Léa", "Garde à domicile (3 heures)", 5, {1, 2, 3, 4, 5, 6, 7})):
        pro, visitor = client_factory(), client_factory()
        t = await signup(pro, vertical, company)
        hours = (await pro.get("/api/settings/resources")).json()[0]["rules"]
        assert {r["weekday"] for r in hours} == days
        services = (await pro.get("/api/settings/services")).json()
        assert len(services) == n and all(s["meeting_type"] == "on_site" for s in services)
        s = (await visitor.post(f"/api/public/{t['slug']}/sessions", json={})).json()
        step = s["definition"]["steps"][0]
        assert step["type"] == "service" and step["options"][0]["label"] == first


async def test_creche_and_pet_sitting_templates(client_factory):
    for vertical, first, n, days, meeting in (("creche", "Visite de la crèche (45 min)", 4, {1, 2, 3, 4, 5}, "at_location"),
                                              ("pet_sitting", "Visite à domicile (30 min)", 5, {1, 2, 3, 4, 5, 6, 7}, "on_site"),
                                              ("bien_etre", "Massage dos et nuque (30 min)", 6, {1, 2, 3, 4, 5, 6}, "at_location"),
                                              ("coaching", "Appel découverte (30 min)", 4, {1, 2, 3, 4, 5}, None),
                                              ("sport", "Séance d'essai (45 min)", 5, {1, 2, 3, 4, 5, 6}, None)):
        pro, visitor = client_factory(), client_factory()
        t = await signup(pro, vertical)
        hours = (await pro.get("/api/settings/resources")).json()[0]["rules"]
        assert {r["weekday"] for r in hours} == days
        services = (await pro.get("/api/settings/services")).json()
        assert len(services) == n and (meeting is None or all(s["meeting_type"] == meeting for s in services))
        s = (await visitor.post(f"/api/public/{t['slug']}/sessions", json={})).json()
        assert s["definition"]["steps"][0]["options"][0]["label"] == first
