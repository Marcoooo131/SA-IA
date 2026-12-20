"""Complément Planity : lecture des emails de réservation, mode complément, import dans l'agenda."""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest
from conftest import signup

from venio.config import get_settings
from venio.modules import mail_parse

PARIS = ZoneInfo("Europe/Paris")
NOW = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)


def test_parse_planity_like_email():
    body = """Bonjour,
Vous avez un nouveau rendez-vous !
Client : Léa Moreau
Téléphone : 06 11 22 33 44
Email : lea.moreau@exemple.fr
Prestation : Coupe + brushing
Le lundi 22 décembre 2026 à 14h30
Planity - support@planity.com"""
    p = mail_parse.parse_booking("Nouveau rendez-vous", body, PARIS, NOW)
    assert p.kind == "new" and (p.first_name, p.last_name) == ("Léa", "Moreau")
    assert p.starts_at == datetime(2026, 12, 22, 14, 30, tzinfo=PARIS)
    assert p.phone == "06 11 22 33 44" and p.email == "lea.moreau@exemple.fr" and p.service == "Coupe + brushing"


def test_parse_variants_and_forward_headers():
    # Transfert manuel : la date d'envoi du transfert ne doit pas être prise pour le rendez-vous.
    body = """---------- Message transféré ---------
De : Planity <no-reply@planity.com>
Date : sam. 20 déc. 2026 à 09:12
Objet : Annulation de rendez-vous
Hugo Petit a annulé son rendez-vous du 03/01 à 10:00 (Barbe)."""
    p = mail_parse.parse_booking("TR: Annulation de rendez-vous", body, PARIS, NOW)
    assert p.kind == "cancel" and p.first_name == "Hugo" and p.last_name == "Petit"
    assert p.starts_at == datetime(2027, 1, 3, 10, 0, tzinfo=PARIS)  # année suivante, la date étant passée
    # HTML, heure avant la date, pas de nom : « Client ».
    html = "<p>Réservation confirmée</p><p>À <b>9h</b>, le 5 janvier</p>"
    p = mail_parse.parse_booking("Réservation", mail_parse.html_to_text(html), PARIS, NOW)
    assert p.starts_at == datetime(2027, 1, 5, 9, 0, tzinfo=PARIS) and p.first_name == "Client"
    assert mail_parse.parse_booking("Bonjour", "Merci de votre visite", PARIS, NOW).starts_at is None


def test_gmail_confirmation():
    detail = mail_parse.gmail_confirmation(
        "Gmail Team <forwarding-noreply@google.com>", "(#123456789) Confirmation de transfert Gmail",
        "Code de confirmation : 123456789\nhttps://mail-settings.google.com/mail/vf-abc123 pour confirmer")
    assert "123456789" in detail and "https://mail-settings.google.com/mail/vf-abc123" in detail
    assert mail_parse.gmail_confirmation("planity@planity.com", "Nouveau rdv", "x") is None


@pytest.fixture
def inbound(monkeypatch):
    monkeypatch.setenv("VENIO_INBOUND_DOMAIN", "in.veanio.test")
    monkeypatch.setenv("VENIO_INBOUND_SECRET", "cle-secrete-tests")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def _mail(to: str, subject: str, body: str, sender: str = "Planity <no-reply@planity.com>") -> dict:
    return {"items": [{"Recipients": [{"Address": to}], "To": [{"Address": "pro@gmail.com"}],
                       "From": {"Name": "", "Address": sender.split("<")[-1].rstrip(">")}, "Subject": subject, "RawTextBody": body}]}


async def test_complement_mode_and_import(client_factory, database, inbound):
    c = client_factory()
    me = await signup(c)
    slug = me["tenant"]["slug"] if "tenant" in me else (await c.get("/api/auth/me")).json()["tenant"]["slug"]

    r = await c.put("/api/complement", json={"enabled": True, "booking_url": "www.planity.com/salon-test"})
    assert r.status_code == 200, r.text
    cfg = r.json()
    assert cfg["booking_url"] == "https://www.planity.com/salon-test" and cfg["inbound_address"].endswith("@in.veanio.test")
    assert (await c.get("/api/auth/me")).json()["tenant"]["complement"]["enabled"] is True

    # Page publique : plus de réservation Veanio, un bouton vers Planity.
    anon = client_factory()
    page = (await anon.get(f"/api/public/{slug}")).json()
    assert page["accepting_bookings"] is False and page["external_booking"]["url"] == "https://www.planity.com/salon-test"
    assert (await anon.post(f"/api/public/{slug}/sessions", json={})).status_code == 423

    day = date.today() + timedelta(days=2)
    when = f"{day.day:02d}/{day.month:02d}/{day.year} à 15h00"
    addr = cfg["inbound_address"]
    assert (await anon.post("/api/public/inbound/brevo?key=mauvaise", json=_mail(addr, "x", "y"))).status_code == 403
    body = f"Client : Nina Roux\nTéléphone : 06 98 76 54 32\nPrestation : Couleur\nLe {when}"
    r = await anon.post("/api/public/inbound/brevo?key=cle-secrete-tests", json=_mail(addr, "Nouveau rendez-vous", body))
    assert r.json() == {"processed": 1}
    # Même email reçu deux fois : pas de doublon.
    await anon.post("/api/public/inbound/brevo?key=cle-secrete-tests", json=_mail(addr, "Nouveau rendez-vous", body))

    rows = (await c.get("/api/bookings", params={"from": day.isoformat(), "to": day.isoformat()})).json()
    ext = [x for x in rows if x.get("source") == "planity"]
    assert len(ext) == 1 and ext[0]["first_name"] == "Nina" and ext[0]["service_name"] == "Couleur" and ext[0]["phone"] == "+33698765432"
    assert any(x["first_name"] == "Nina" for x in (await c.get("/api/dashboard")).json()["upcoming"])
    assert any(x["first_name"] == "Nina" for x in (await c.get("/api/clients")).json()["clients"])

    # Annulation, email illisible, confirmation Gmail : tout est journalisé.
    await anon.post("/api/public/inbound/brevo?key=cle-secrete-tests",
                    json=_mail(addr, "Rendez-vous annulé", f"Nina Roux a annulé son rendez-vous du {when}."))
    await anon.post("/api/public/inbound/brevo?key=cle-secrete-tests", json=_mail(addr, "Newsletter", "Bonjour"))
    await anon.post("/api/public/inbound/brevo?key=cle-secrete-tests",
                    json=_mail(addr, "Confirmation de transfert Gmail", "Code : 987654321", "forwarding-noreply@google.com"))
    rows = (await c.get("/api/bookings", params={"from": day.isoformat(), "to": day.isoformat()})).json()
    assert [x["status"] for x in rows if x.get("source") == "planity"] == ["cancelled"]
    outcomes = [x["outcome"] for x in (await c.get("/api/complement")).json()["recent"]]
    assert outcomes[:3] == ["gmail_confirmation", "unreadable", "cancelled"] and outcomes.count("imported") == 2

    # Une autre entreprise ne voit rien ; une adresse inconnue est ignorée.
    other = client_factory()
    await signup(other)
    assert not [x for x in (await other.get("/api/bookings", params={"from": day.isoformat(), "to": day.isoformat()})).json()
                if x.get("source")]
    r = await anon.post("/api/public/inbound/brevo?key=cle-secrete-tests", json=_mail("planity-inconnu12345@in.veanio.test", "x", body))
    assert r.json() == {"processed": 0}

    # Désactivation : la page publique reprend les réservations.
    await c.put("/api/complement", json={"enabled": False})
    assert (await anon.get(f"/api/public/{slug}")).json()["external_booking"] is None
