"""Salon de démonstration des vendeurs : appel en direct vers le numéro démo, SMS de démo envoyé au pro, purge 24 h."""
import uuid

import pytest
from conftest import signup
from test_crm import _sql, _staff
from test_resellers import _seller
from test_twilio import TOKEN, _signed

from venio import config
from venio.db import fetch_all, fetch_one, tx


@pytest.fixture(autouse=True)
def _twilio(monkeypatch):
    monkeypatch.setattr(config.get_settings(), "twilio_auth_token", TOKEN)


async def _demo(client_factory, database):
    staff, _, _ = await _staff(client_factory, database)
    number = "+3315" + str(uuid.uuid4().int)[:7]
    assert (await staff.post("/api/crm/numbers", json={"e164": number})).status_code == 201
    r = await staff.post("/api/crm/vendeurs/demo")
    if r.status_code == 409:   # base partagée entre tests : un seul salon de démo possible
        info = (await staff.get("/api/crm/vendeurs/demo")).json()
        return staff, info["tenant_id"], info["number"]
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["number"] == number
    return staff, out["tenant_id"], out["number"]


async def _sent(tid, template):
    async with tx(tenant_id=tid) as conn:
        return await fetch_all(conn, "SELECT to_address, body FROM notification WHERE template_key = :k ORDER BY created_at",
                               k=template)


async def test_live_call_to_demo_number_and_demo_sms(client_factory, database):
    from venio.modules.notifications import run_due_jobs
    from venio.telephony.service import evaluate
    staff, tid, number = await _demo(client_factory, database)
    assert (await staff.post("/api/crm/vendeurs/demo")).status_code == 409             # un seul salon de démo
    seller, info = await _seller(client_factory, database, staff)

    home = (await seller.get("/api/vendeur/demo")).json()
    assert home["ready"] and home["number"] == number and home["number_display"].startswith("01 5")
    assert "/r/" in home["booking_url"] and home["sms_left_today"] == 20
    page = (await client_factory().get(home["booking_url"].split("/r/")[1].join(["/api/public/", ""]))).json()
    assert page["sales_demo"] is True and page["accepting_bookings"] is True        # jamais bloqué faute d'abonnement

    # 1. Le pro appelle le numéro démo à 23 h un dimanche : personne ne décroche, il reçoit quand même le SMS.
    caller = "+3361" + str(uuid.uuid4().int)[:7]
    params = {"CallSid": "CA" + uuid.uuid4().hex[:10], "From": caller, "To": number, "CallStatus": "ringing", "Direction": "inbound"}
    r = await client_factory().post("/api/telephony/twilio", data=params, headers=_signed(params))
    assert r.status_code == 200 and "Salon Démo Veanio" in r.text
    async with tx(tenant_id=tid) as conn:
        rid = (await fetch_one(conn, "SELECT r.id FROM missed_call_recovery r JOIN call c ON c.id = r.call_id"
                                     " WHERE c.from_number = :n", n=caller))["id"]
        assert await evaluate(conn, rid) == "sent"
        used = await fetch_one(conn, "SELECT coalesce(sum(value), 0) AS v FROM usage_counter WHERE key = 'sms_credits'")
    assert used["v"] == 0                                                               # aucun crédit décompté
    assert any(s["to_address"] == caller for s in await _sent(tid, "missed_call_sms"))

    # 2. Le vendeur envoie le SMS de démo au pro qui n'a pas décroché.
    bad = await seller.post("/api/vendeur/demo/sms", json={"business_name": "Salon Léa", "phone": "01 23 45 67 89"})
    assert bad.status_code == 422 and bad.json()["detail"]["code"] == "not_mobile"
    mobile = "06" + str(uuid.uuid4().int)[:8]
    r = await seller.post("/api/vendeur/demo/sms", json={"business_name": "  Salon   Léa ", "phone": mobile})
    assert r.status_code == 201, r.text
    sms = [s for s in await _sent(tid, "sales_demo_sms") if s["to_address"].endswith(mobile[1:])]
    assert len(sms) == 1
    assert sms[0]["body"].startswith("Bonjour ! Salon Léa n'a pas pu décrocher.") and "?pour=Salon%20L%C3%A9a" in sms[0]["body"]
    assert "Démo Veanio de Kader" in sms[0]["body"]
    again = await seller.post("/api/vendeur/demo/sms", json={"business_name": "Salon Léa", "phone": mobile})
    assert again.status_code == 409 and again.json()["detail"]["code"] == "demo_sms_recent"
    assert (await seller.get("/api/vendeur/demo")).json()["sms_left_today"] == 19
    await run_due_jobs()   # envois payants désactivés en test : le SMS est seulement journalisé

    crm = (await staff.get("/api/crm/vendeurs/demo")).json()
    assert crm["tenant_id"] == str(tid) and any(s["business_name"] == "Salon Léa" and s["seller"] == "Kader Benali" for s in crm["sms"])

    # Accès réservé : un pro n'a pas accès à la démo vendeurs, un vendeur n'a pas accès à la création.
    pro = client_factory()
    await signup(pro)
    assert (await pro.get("/api/vendeur/demo")).status_code == 403
    assert (await seller.post("/api/crm/vendeurs/demo")).status_code == 403


async def test_demo_sms_quota_and_purge(client_factory, database):
    staff, tid, _ = await _demo(client_factory, database)
    seller, _ = await _seller(client_factory, database, staff)
    seller_id = (await _sql(database, "SELECT r.id FROM reseller r JOIN user_session s ON s.user_id = r.user_id"
                                      " ORDER BY r.created_at DESC LIMIT 1", fetch=True))[0]["id"]
    await _sql(database, "INSERT INTO sales_demo_sms (reseller_id, to_number, business_name)"
                         " SELECT $1, '+3360000' || lpad(g::text, 4, '0'), 'Test' FROM generate_series(1, 20) g", seller_id)
    r = await seller.post("/api/vendeur/demo/sms", json={"business_name": "Salon X", "phone": "06" + str(uuid.uuid4().int)[:8]})
    assert r.status_code == 429 and r.json()["detail"]["code"] == "demo_sms_quota"

    # Purge : les données d'un prospect passé par le salon de démo disparaissent après 24 h.
    old = await _sql(database, "INSERT INTO contact (tenant_id, first_name, phone, created_at)"
                               " VALUES ($1, 'Prospect', '+33611111111', now() - interval '25 hours') RETURNING id",
                     uuid.UUID(str(tid)), fetch=True)
    fresh = await _sql(database, "INSERT INTO contact (tenant_id, first_name, phone) VALUES ($1, 'Récent', '+33622222222') RETURNING id",
                       uuid.UUID(str(tid)), fetch=True)
    await seller.get("/api/vendeur/demo")
    left = await _sql(database, "SELECT id FROM contact WHERE id = ANY($1::uuid[])", [old[0]["id"], fresh[0]["id"]], fetch=True)
    assert [r["id"] for r in left] == [fresh[0]["id"]]


PLANITY_LIKE = """<html><head><title>La loge de Mathilde - Vitré | Planity</title>
<meta property="og:image" content="/img/logo.png"><meta name="theme-color" content="#B5651D"></head><body>
<h1>La loge de Mathilde - Vitré</h1><p>48 Rue de la Poterie, 35500 Vitré</p><p>5.0 (351 avis)</p>
<ul><li><span>• Rituel soin curl</span><span>20min</span><span>26 €</span></li>
<li><span>Coupe femme</span><span>45min</span><span>à partir de 38 €</span></li>
<li><span>Coupe homme</span><span>30min</span><span>22 €</span></li></ul>
<button>Réserver</button><script>var x = "Faux 99 €";</script></body></html>"""

JSONLD_SITE = """<html><head><title>Accueil</title><script type="application/ld+json">
{"@context":"https://schema.org","@type":"HairSalon","name":"Coiffure Laëtitia","logo":"https://exemple.fr/logo.svg",
 "address":{"@type":"PostalAddress","streetAddress":"12 Rue Bertrand d'Argentré","postalCode":"35500","addressLocality":"Vitré"},
 "makesOffer":[{"@type":"Offer","price":"29","itemOffered":{"@type":"Service","name":"Brushing"}},
               {"@type":"Offer","priceSpecification":{"price":"55,50"},"itemOffered":{"@type":"Service","name":"Couleur"}}]}
</script></head><body></body></html>"""


def test_site_reader_extracts_planity_like_and_jsonld():
    from venio.modules.site_reader import analyse
    a = analyse(PLANITY_LIKE, "https://www.planity.com/la-loge-de-mathilde-35500-vitre")
    assert a["business_name"] == "La loge de Mathilde - Vitré"
    assert a["logo_url"] == "https://www.planity.com/img/logo.png" and a["color"] == "#b5651d"
    assert [(s["name"], s["duration_min"], s["price_cents"], s["price_from"]) for s in a["services"]] == [
        ("Rituel soin curl", 20, 2600, False), ("Coupe femme", 45, 3800, True), ("Coupe homme", 30, 2200, False)]
    b = analyse(JSONLD_SITE, "https://coiffurelaetitia.com/")
    assert b["business_name"] == "Coiffure Laëtitia" and b["address"] == "12 Rue Bertrand d'Argentré, 35500 Vitré"
    assert [(s["name"], s["price_cents"]) for s in b["services"]] == [("Brushing", 2900), ("Couleur", 5550)]


async def test_site_reader_refuses_private_addresses():
    from venio.modules import site_reader
    for url in ("http://127.0.0.1/admin", "http://localhost:8000/", "ftp://exemple.fr", "https://exemple.fr:8443/"):
        with pytest.raises(site_reader.ReadError):
            await site_reader.fetch(url)


async def test_personalised_demo_page_and_sms(client_factory, database, monkeypatch):
    from venio.modules import site_reader
    staff, tid, _ = await _demo(client_factory, database)
    seller, info = await _seller(client_factory, database, staff)

    async def fake_fetch(url):
        return "https://www.planity.com/la-loge-de-mathilde-35500-vitre", PLANITY_LIKE
    monkeypatch.setattr(site_reader, "fetch", fake_fetch)
    draft = (await seller.post("/api/vendeur/demo/pages/analyse", json={"url": "planity.com/la-loge-de-mathilde"})).json()
    assert draft["business_name"] == "La loge de Mathilde - Vitré" and draft["found"]["services"] == 3

    async def broken(url):
        raise site_reader.ReadError("Le site refuse la lecture de cette page. Complétez la démo à la main.")
    monkeypatch.setattr(site_reader, "fetch", broken)
    r = await seller.post("/api/vendeur/demo/pages/analyse", json={"url": "https://exemple.fr"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "site_unreadable"

    body = {**{k: draft[k] for k in ("business_name", "logo_url", "color", "address", "source_url")},
            "business_name": "La Loge de Mathilde", "services": draft["services"][:2]}
    r = await seller.post("/api/vendeur/demo/pages", json=body)
    assert r.status_code == 201, r.text
    page = r.json()
    assert page["url"].endswith("/d/" + page["code"]) and len(page["services"]) == 2
    assert [p["code"] for p in (await seller.get("/api/vendeur/demo/pages")).json()["pages"]] == [page["code"]]

    pub = (await client_factory().get(f"/api/public/demo-perso/{page['code']}")).json()
    assert pub["business_name"] == "La Loge de Mathilde" and pub["demo_slug"] and "source_url" not in pub
    assert (await client_factory().get("/api/public/demo-perso/inconnu1")).status_code == 404
    await _sql(database, "UPDATE sales_demo_page SET expires_at = now() - interval '1 minute' WHERE code = $1", page["code"])
    assert (await client_factory().get(f"/api/public/demo-perso/{page['code']}")).status_code == 404
    await _sql(database, "UPDATE sales_demo_page SET expires_at = now() + interval '7 days' WHERE code = $1", page["code"])

    mobile = "06" + str(uuid.uuid4().int)[:8]
    r = await seller.post("/api/vendeur/demo/sms", json={"business_name": "La Loge de Mathilde", "phone": mobile, "page_code": page["code"]})
    assert r.status_code == 201, r.text
    sms = [s for s in await _sent(tid, "sales_demo_sms") if s["to_address"].endswith(mobile[1:])]
    assert sms[0]["body"].count("/d/" + page["code"]) == 1

    # Un autre vendeur ne peut pas envoyer la démo d'un collègue.
    other, _ = await _seller(client_factory, database, staff)
    r = await other.post("/api/vendeur/demo/sms", json={"business_name": "X Salon", "phone": "06" + str(uuid.uuid4().int)[:8], "page_code": page["code"]})
    assert r.status_code == 404
