"""Mails de prospection : recherche d'adresses, validation obligatoire, envoi espacé, réponses, relance, opposition."""
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

import pytest

from test_crm import _sql, _staff

from venio.modules import prospect_box, prospect_mail, prospect_sources, prospection
from venio.modules.prospect_sources import Found, Poi

MONDAY = datetime(2027, 1, 11, 9, 30, tzinfo=timezone.utc)   # lundi, 10 h 30 à Paris


def etab(siret, name, lat, lng, cp="35310", sign=None):
    e = {"siret": siret, "adresse": f"1 RUE X {cp} MORDELLES", "libelle_commune": "MORDELLES", "latitude": str(lat), "longitude": str(lng),
         "activite_principale": "96.02A", "etat_administratif": "A", "liste_enseignes": [sign] if sign else None, "nom_commercial": None}
    return {"siren": siret[:9], "nom_complet": name, "activite_principale": "96.02A", "matching_etablissements": [e], "siege": e}


SIRENE = {"total_pages": 1, "total_results": 4, "results": [
    etab("11111111100011", "SARL DURAND SOPHIE (L'ATELIER DE SOPHIE)", 48.0720, -1.8500), etab("22222222200011", "HAIR MORDELLES", 48.0750, -1.8450),
    etab("33333333300011", "MARTIN PAUL", 48.0800, -1.8400), etab("44444444400011", "SALON ZEN", 48.0850, -1.8300)]}
PLACES = [
    Poi("L'Atelier de Sophie", {"hairdresser"}, 48.0721, -1.8501, None, "https://atelier-sophie.example", None, url="https://www.openstreetmap.org/node/1"),
    Poi("Chez Paulo", {"hairdresser"}, 48.0801, -1.8401, "paulo@orange.fr", None, None, url="https://www.openstreetmap.org/node/2"),
    Poi("Zen Coiffure", {"hairdresser"}, 48.0851, -1.8301, None, "https://zen.example", "44444444400011", url="https://www.openstreetmap.org/node/3"),
    Poi("Boulangerie", {"bakery"}, 48.0750, -1.8450, "pain@orange.fr", None, None, url="https://www.openstreetmap.org/node/4")]
SITES = {"https://atelier-sophie.example": Found("contact@atelier-sophie.example", "https://atelier-sophie.example/contact", "https://atelier-sophie.example", ""),
         "https://zen.example": Found(None, None, "https://zen.example", None, refused=True)}


@pytest.fixture
async def ready(client_factory, database, monkeypatch):
    """Une équipe, des sources et une boîte mail simulées."""
    async def clean():
        for t in ("prospect_message", "prospect_zone", "prospect_stop", "prospect"):
            await _sql(database, f"DELETE FROM {t}")
    await clean()
    await _sql(database, "UPDATE prospect_mailbox SET paused = false, daily_cap = 15, uidvalidity = 1, last_uid = 10, error = NULL, reminded_on = NULL")
    sent, inbox = [], []

    async def sirene(params):
        return SIRENE

    async def places(*box):
        return PLACES

    async def rge(postal_code, trades):
        return []

    async def site(url):
        return SITES[url]

    def send(prospect_id, to, subject, text, html, *, sender, answer_to=None, unsubscribe=None):
        sent.append({"id": prospect_id, "to": to, "subject": subject, "text": text, "html": html, "sender": sender, "answer_to": answer_to})
        return f"<m{len(sent)}@veanio.fr>"

    def poll(validity, last, known):
        items = [prospect_box.Incoming(known.emails[a], kind, mid, "Re: Veanio", body, MONDAY) for a, kind, mid, body in inbox]
        inbox.clear()
        return prospect_box.Poll(1, last + 5, items)
    monkeypatch.setattr(prospection, "sirene_search", sirene)
    monkeypatch.setattr(prospect_sources, "osm_places", places)
    monkeypatch.setattr(prospect_sources, "rge_places", rge)
    monkeypatch.setattr(prospect_sources, "read_site", site)
    monkeypatch.setattr(prospect_box, "configured", lambda: True)
    monkeypatch.setattr(prospect_box, "send", send)
    monkeypatch.setattr(prospect_box, "poll", poll)
    c, uid, _ = await _staff(client_factory, database, role="owner")
    yield c, uid, sent, inbox
    await clean()


async def _explore(c, uid):
    r = await c.post("/api/crm/prospect-mails/zones", json={"postal_codes": ["35310"], "trades": ["coiffure"]})
    assert r.status_code == 201, r.text
    assert await prospect_mail.scan_next(uid) is True
    return (await c.get("/api/crm/prospect-mails/messages")).json()["messages"]


async def _approve(c, m, **changes):
    return await c.post(f"/api/crm/prospect-mails/messages/{m['id']}/approve", json={"subject": m["subject"], "body": m["body"], **changes})


async def test_postal_code_to_drafts_then_validation(ready, database):
    c, uid, sent, _ = ready
    drafts = await _explore(c, uid)
    # Zen refuse le démarchage, Hair Mordelles ne publie rien, la boulangerie n'a rien à voir : deux messages seulement.
    assert {m["email"] for m in drafts} == {"contact@atelier-sophie.example", "paulo@orange.fr"}
    sophie = next(m for m in drafts if m["email"].startswith("contact"))
    assert sophie["display_name"] == "L'Atelier de Sophie" and "atelier-sophie.example et je n'y ai pas vu" in sophie["body"] and "à Mordelles" in sophie["body"]
    paulo = next(m for m in drafts if m["email"].startswith("paulo"))
    assert paulo["observation"] is None and "J'ai regardé" not in paulo["body"]   # pas de site lu : rien n'est affirmé
    assert await _sql(database, "SELECT count(*) AS n FROM prospect", fetch=True) and (await _sql(database, "SELECT count(*) AS n FROM prospect", fetch=True))[0]["n"] == 2
    zone = (await c.get("/api/crm/prospect-mails")).json()["zones"][0]
    assert (zone["status"], zone["companies"], zone["with_email"]) == ("termine", 4, 2)

    # Rien ne part sans validation.
    assert await prospect_mail.send_next(uid, MONDAY) is False and sent == []
    assert (await _approve(c, sophie, body=sophie["body"] + "\n\nBelle vitrine de Noël !")).status_code == 200
    assert (await _approve(c, sophie)).status_code == 409
    for closed in (MONDAY.replace(hour=20), MONDAY - timedelta(days=1), datetime(2027, 1, 1, 10, tzinfo=timezone.utc)):   # soir, dimanche, jour férié
        assert await prospect_mail.send_next(uid, closed) is False
    assert await prospect_mail.send_next(uid, MONDAY) is True
    m = sent[0]
    assert m["to"] == "contact@atelier-sophie.example" and "Belle vitrine" in m["text"] and m["sender"] == "Alex Veanio, Veanio"
    assert "Votre adresse est publiée sur atelier-sophie.example" in m["text"] and "répondez STOP" in m["text"] and "/legal/confidentialite" in m["html"]

    # Une seconde recherche ne réécrit à personne.
    assert len(await _explore(c, uid)) == 1


async def test_spacing_and_daily_limit(ready):
    c, uid, sent, _ = ready
    for m in await _explore(c, uid):
        await _approve(c, m)
    assert await prospect_mail.send_next(uid, MONDAY) is True
    assert await prospect_mail.send_next(uid, MONDAY + timedelta(minutes=2)) is False
    await c.patch("/api/crm/prospect-mails/mailbox", json={"daily_cap": 1})
    assert await prospect_mail.send_next(uid, MONDAY + timedelta(minutes=30)) is False
    await c.patch("/api/crm/prospect-mails/mailbox", json={"daily_cap": 5, "paused": True})
    assert await prospect_mail.send_next(uid, MONDAY + timedelta(minutes=30)) is False
    await c.patch("/api/crm/prospect-mails/mailbox", json={"paused": False})
    assert await prospect_mail.send_next(uid, MONDAY + timedelta(minutes=30)) is True and len(sent) == 2
    assert (await c.patch("/api/crm/prospect-mails/mailbox", json={"daily_cap": 500})).status_code == 422


async def _contacted(c, uid):
    for m in await _explore(c, uid):
        await _approve(c, m)
    await prospect_mail.send_next(uid, MONDAY)
    await prospect_mail.send_next(uid, MONDAY + timedelta(minutes=5))


async def test_replies_are_shown_and_answered(ready):
    c, uid, sent, inbox = ready
    await _contacted(c, uid)
    inbox += [("paulo@orange.fr", "auto", "<a1@x>", "Je suis absent."), ("contact@atelier-sophie.example", "reponse", "<r1@x>", "Oui, ça m'intéresse. Appelez-moi mardi.")]
    assert await prospect_mail.fetch_replies(uid) == 2
    assert (await c.get("/api/crm/prospect-mails/unread")).json() == {"unread": 1}   # l'absence automatique ne compte pas
    first = (await c.get("/api/crm/prospect-mails/threads")).json()["threads"][0]
    assert first["display_name"] == "L'Atelier de Sophie" and first["unread"] and first["preview"].startswith("Oui") and first["status"] == "rappeler"
    t = (await c.get(f"/api/crm/prospect-mails/threads/{first['id']}")).json()
    assert [m["kind"] for m in t["messages"]] == ["recu", "premier"] or [m["kind"] for m in t["messages"]] == ["premier", "recu"]
    assert (await c.get("/api/crm/prospect-mails/unread")).json() == {"unread": 0}
    r = await c.post(f"/api/crm/prospect-mails/threads/{first['id']}/reply", json={"body": "Parfait, mardi 10 h ?"})
    assert r.status_code == 201
    assert sent[-1]["to"] == "contact@atelier-sophie.example" and "<r1@x>" in sent[-1]["answer_to"] and "STOP" not in sent[-1]["text"]
    # Relance : seulement pour celui qui n'a pas répondu (une absence automatique n'est pas une réponse), et une seule fois.
    assert await prospect_mail.prepare_follow_ups(uid, MONDAY + timedelta(days=6)) == 0
    assert await prospect_mail.prepare_follow_ups(uid, MONDAY + timedelta(days=8)) == 1
    assert await prospect_mail.prepare_follow_ups(uid, MONDAY + timedelta(days=9)) == 0
    f = (await c.get("/api/crm/prospect-mails/messages")).json()["messages"][0]
    assert f["kind"] == "relance" and f["email"] == "paulo@orange.fr" and "11 janvier" in f["body"]


async def test_stop_erases_and_blocks_for_good(ready, database):
    c, uid, sent, inbox = ready
    await _contacted(c, uid)
    inbox.append(("paulo@orange.fr", "reponse", "<s1@x>", "STOP merci"))
    await prospect_mail.fetch_replies(uid)
    row = (await _sql(database, "SELECT status, email, email_source, (SELECT count(*) FROM prospect_message m WHERE m.prospect_id = p.id) AS n FROM prospect p WHERE siret = '33333333300011'", fetch=True))[0]
    assert (row["status"], row["email"], row["email_source"], row["n"]) == ("opposition", None, None, 0)
    # La même adresse sous un autre SIRET, ou une nouvelle recherche : toujours bloquée.
    await _sql(database, "DELETE FROM prospect WHERE siret = '33333333300011'")
    assert await _explore(c, uid) == [] and len(sent) == 2


async def test_bounce_and_box_failure(ready, monkeypatch, database):
    c, uid, sent, inbox = ready
    drafts = await _explore(c, uid)
    await _approve(c, drafts[0])

    def refused(*a, **k):
        raise prospect_box.BoxError("Gmail refuse le mot de passe d'application.")
    good = prospect_box.send
    monkeypatch.setattr(prospect_box, "send", refused)
    assert await prospect_mail.send_next(uid, MONDAY) is False
    o = (await c.get("/api/crm/prospect-mails")).json()
    assert o["counts"]["en_file"] == 1 and "mot de passe" in o["mailbox"]["error"]   # le mail attend, il n'est pas perdu
    monkeypatch.setattr(prospect_box, "send", good)
    assert await prospect_mail.send_next(uid, MONDAY + timedelta(minutes=5)) is True
    inbox.append((drafts[0]["email"], "retour", "<b1@x>", ""))
    await prospect_mail.fetch_replies(uid)
    o = (await c.get("/api/crm/prospect-mails")).json()
    assert o["counts"]["echec"] == 1 and o["unread"] == 0


async def test_morning_reminder_once_and_nothing_leaves_alone(ready):
    from venio.modules import account_mail
    c, uid, sent, _ = ready
    early = MONDAY.replace(hour=7, minute=30)   # 8 h 30 à Paris
    assert await prospect_mail.remind(uid, early) is False   # rien à relire
    await _explore(c, uid)
    assert await prospect_mail.remind(uid, early - timedelta(days=1)) is False   # dimanche
    assert await prospect_mail.remind(uid, early) is True and await prospect_mail.remind(uid, early) is False
    assert "2 mails à relire" in account_mail.outbox[-1]["subject"] and "/crm/mails-prospects" in account_mail.outbox[-1]["body"]
    assert await prospect_mail.send_next(uid, MONDAY) is False and sent == []


async def test_access(ready, client_factory, database):
    c, uid, _, _ = ready
    drafts = await _explore(c, uid)
    v, _, _ = await _staff(client_factory, database, role="viewer")
    assert (await v.get("/api/crm/prospect-mails/messages")).status_code == 200
    assert (await _approve(v, drafts[0])).status_code == 403
    assert (await client_factory().get("/api/crm/prospect-mails")).status_code in (401, 403)
    assert (await c.post("/api/crm/prospect-mails/zones", json={"postal_codes": ["353"], "trades": ["coiffure"]})).status_code == 422


async def test_found_address_never_goes_through_brevo(ready, monkeypatch):
    c, uid, sent, _ = ready
    drafts = await _explore(c, uid)
    monkeypatch.setattr(prospect_box, "configured", lambda: False)
    assert (await c.post("/api/crm/prospects/email", json={"ids": [drafts[0]["prospect_id"]]})).status_code == 502
    assert sent == []


# ----------------------------------------------------------------------------- lecture du site et de la boîte, sans réseau

def test_email_picked_from_site():
    pick = prospect_sources.pick_email
    assert pick('<a href="mailto:contact@salon.fr?subject=x">', ["Site créé par hello@agence-web.com"], "salon.fr") == "contact@salon.fr"
    assert pick("", ["salon.zen@orange.fr", "noreply@salon.fr"], "salon.fr") == "salon.zen@orange.fr"
    assert pick("", ["hello@agence-web.com", "logo@2x.png"], "salon.fr") is None
    assert prospect_sources.REFUSAL.search("Pas de démarchage commercial SVP") and prospect_sources.REFUSAL.search("Démarchage téléphonique interdit")
    assert not prospect_sources.REFUSAL.search("Nous ne faisons pas de couleur sans diagnostic. Prospection de nouveaux talents")


def test_booking_is_only_denied_when_the_page_was_read():
    text = ["Un salon chaleureux au centre de Mordelles."] * 10
    assert prospect_sources.booking_of("<p>", text) == "" and prospect_sources.booking_of("<p>", ["Accueil"]) is None
    assert prospect_sources.booking_of('<a href="https://www.planity.com/x">', text) == "Planity" and prospect_sources.booking_of("", ["Prendre rendez-vous"]) == "autre"


async def test_read_site_follows_contact_page_and_robots(monkeypatch):
    pages = {"https://salon.fr/robots.txt": "User-agent: *\nDisallow: /prive", "https://salon.fr": "<p>" + "Bienvenue au salon. " * 30 + "</p><a href='/contact'>Contact</a><a href='/prive/mentions'>Mentions</a>",
             "https://salon.fr/contact": "<p>Écrivez-nous : bonjour@salon.fr</p>"}
    seen = []

    async def fetch(url, kinds=("html",)):
        seen.append(url)
        return url, pages[url]
    monkeypatch.setattr(prospect_sources.site_reader, "fetch", fetch)
    f = await prospect_sources.read_site("https://salon.fr")
    assert (f.email, f.source, f.booking_tool, f.refused) == ("bonjour@salon.fr", "https://salon.fr/contact", "", False)
    assert "https://salon.fr/prive/mentions" not in seen


def _answers(monkeypatch, answers):
    """Bases publiques simulées : rend la liste des requêtes reçues."""
    import httpx
    seen = []

    def handler(request):
        seen.append(request)
        a = answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return a if isinstance(a, httpx.Response) else httpx.Response(200, json=a)
    real = httpx.AsyncClient
    monkeypatch.setattr(prospect_sources.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(handler), **k))
    monkeypatch.setattr(prospect_sources, "PAUSES", (0, 0))
    return seen


async def test_openstreetmap_extract(monkeypatch):
    import httpx
    row = {"type": "hairdresser", "name": "Salon Zen", "email": "Zen@orange.fr", "website": "zen.example", "siret": None, "phone": "+33 2 99 00 00 00",
           "meta_geo_point": {"lon": -1.85, "lat": 48.07}, "meta_osm_url": "https://www.openstreetmap.org/node/9"}
    seen = _answers(monkeypatch, [httpx.ConnectError("refus"), httpx.Response(504), {"results": [row, {**row, "email": None, "website": None}]}, httpx.Response(400)])
    [p] = await prospect_sources.osm_places(48.0, -1.9, 48.1, -1.8, ["coiffure"])
    assert (p.name, p.email, p.website, p.phone, p.url) == ("Salon Zen", "zen@orange.fr", "https://zen.example", "+33 2 99 00 00 00", row["meta_osm_url"])
    where = seen[0].url.params["where"]
    assert len(seen) == 3 and "in_bbox(meta_geo_point,48.00000,-1.90000,48.10000,-1.80000)" in where and 'type in ("hairdresser")' in where
    with pytest.raises(httpx.HTTPStatusError):   # requête refusée : un seul essai
        await prospect_sources.osm_places(48.0, -1.9, 48.1, -1.8, ["coiffure"])


async def test_rge_list(monkeypatch):
    line = {"siret": "48512932400011", "nom_entreprise": "PLOMBERIE CHAUFFAGE GRUEL", "email": "gruel@yahoo.example", "telephone": "06 00 00 00 00"}
    seen = _answers(monkeypatch, [{"results": [{**line, "site_internet": "https://www.qualit-enr.org/entreprises/x"}, {**line, "site_internet": "http://gruel.example"},
                                               {"siret": "1", "nom_entreprise": "X", "email": "x@x.fr"}, {**line, "siret": "91426905500010", "email": ""}]}])
    [p] = await prospect_sources.rge_places("35310", ["plombier"])
    assert (p.siret, p.email, p.website, p.url) == ("48512932400011", "gruel@yahoo.example", "http://gruel.example", prospect_sources.RGE_PAGE)
    assert seen[0].url.params["qs"] == "code_postal:35310" and await prospect_sources.rge_places("35310", ["coiffure"]) == []
    moved = [{"siret": "48512932400029"}]   # déménagée : même entreprise, nouvel établissement
    assert prospect_sources.match_rge(moved, [p]) == {"48512932400029": p}
    assert prospect_sources.match_rge([*moved, {"siret": "48512932400037"}], [p]) == {}


async def test_craftsman_from_rge_even_if_openstreetmap_is_down(ready, monkeypatch):
    import httpx
    c, uid, sent, _ = ready

    async def down(*a):
        raise httpx.ConnectError("panne")

    async def rge(postal_code, trades):
        return [Poi("SARL DURAND SOPHIE", set(), None, None, "durand@orange.fr", None, "11111111100011", "02 99 00 00 00", prospect_sources.RGE_PAGE)]
    monkeypatch.setattr(prospect_sources, "osm_places", down)
    monkeypatch.setattr(prospect_sources, "rge_places", rge)
    [m] = await _explore(c, uid)
    assert m["display_name"] == "Durand Sophie" and m["email_source"] == prospect_sources.RGE_PAGE
    zone = (await c.get("/api/crm/prospect-mails")).json()["zones"][0]
    assert zone["status"] == "termine" and "OpenStreetMap" in zone["detail"]
    await _approve(c, m)
    await prospect_mail.send_next(uid, MONDAY)
    assert "liste publique des entreprises RGE (data.ademe.fr)" in sent[0]["text"]


def _mail(body, **headers):
    m = EmailMessage()
    for k, v in headers.items():
        m[k.replace("_", "-")] = v
    m.set_content(body)
    return m


class FakeImap:
    mails: dict[int, EmailMessage] = {}
    bodies_read: list[int] = []

    def __init__(self, *a, **k): ...
    def __enter__(self): return self
    def __exit__(self, *a): ...
    def login(self, *a): ...
    def select(self, box, readonly=False): assert readonly is True
    def response(self, _): return "OK", [b"7"]
    def status(self, *a): return "OK", [b'"INBOX" (UIDNEXT 42)']

    def uid(self, cmd, *a):
        if cmd == "SEARCH":
            return "OK", [" ".join(map(str, self.mails)).encode()]
        uid = int(a[0])
        if "HEADER" not in a[1]:
            self.bodies_read.append(uid)
        return "OK", [(b"x", self.mails[uid].as_bytes()), b")"]


def test_only_replies_are_read_in_the_mailbox(monkeypatch):
    from uuid import uuid4

    from venio.config import get_settings
    monkeypatch.setattr(get_settings(), "prospect_mailbox", "equipe@gmail.com")
    monkeypatch.setattr(prospect_box.imaplib, "IMAP4_SSL", FakeImap)
    a, b = uuid4(), uuid4()
    known = prospect_box.Known({prospect_box.token(a): a, prospect_box.token(b): b}, {"<m1@veanio.fr>": a}, {"b@orange.fr": b})
    FakeImap.bodies_read = []
    FakeImap.mails = {
        43: _mail("Privé", From="ami@free.fr", To="equipe@gmail.com", Subject="Coucou"),
        44: _mail("Oui, avec plaisir.\n\nLe lun. 11 janv. 2027 à 10:30, Alex\n<equipe@gmail.com> a écrit :\n> Bonjour", From="perso@free.fr", To=prospect_box.reply_address(a), Subject="Re: x", Message_ID="<z@x>"),
        45: _mail("Ok", From="autre@free.fr", To="equipe@gmail.com", Subject="Re: x", In_Reply_To="<m1@veanio.fr>"),
        46: _mail("Absent", From="b@orange.fr", To="equipe@gmail.com", Subject="Absence", Auto_Submitted="auto-replied"),
        47: _mail("", From="mailer-daemon@googlemail.com", To="equipe@gmail.com", Subject="Delivery Status Notification (Failure)", X_Failed_Recipients="b@orange.fr")}
    assert prospect_box.poll(None, None, known) == prospect_box.Poll(7, 41, [])   # premier passage : l'historique n'est pas lu
    p = prospect_box.poll(7, 42, known)
    assert [(i.prospect_id, i.kind) for i in p.items] == [(a, "reponse"), (a, "reponse"), (b, "auto"), (b, "retour")] and p.last_uid == 47
    assert p.items[0].body == "Oui, avec plaisir." and 43 not in FakeImap.bodies_read


# ----------------------------------------------------------------------------- modèles de mail

async def test_template_can_be_changed_for_one_mail(ready):
    c, uid, sent, _ = ready
    m, other = await _explore(c, uid)
    r = await c.post(f"/api/crm/prospect-mails/messages/{m['id']}/template", json={"template": "presentation"})
    assert r.status_code == 200, r.text
    new = r.json()
    assert "Plus de chiffre d'affaires.\nUn exemple" in new["body"] and "Plus de temps.\nUn exemple" in new["body"] and new["subject"] != m["subject"]
    rows = {x["id"]: x for x in (await c.get("/api/crm/prospect-mails/messages")).json()["messages"]}
    assert rows[m["id"]]["template"] == "presentation" and rows[other["id"]]["template"] == "direct" and rows[other["id"]]["body"] == other["body"]
    p = (await c.post(f"/api/crm/prospect-mails/messages/{m['id']}/preview", json={"body": new["body"], "template": "presentation"})).json()["html"]
    assert "Voir la démo en 2 minutes</a>" in p and "STOP" in p and "unsubscribe?t=" not in p
    # Retour au premier modèle : le même texte qu'au départ.
    assert (await c.post(f"/api/crm/prospect-mails/messages/{m['id']}/template", json={"template": "direct"})).json()["body"] == m["body"]
    await c.post(f"/api/crm/prospect-mails/messages/{m['id']}/template", json={"template": "presentation"})
    await _approve(c, {**m, **new})
    assert (await c.post(f"/api/crm/prospect-mails/messages/{m['id']}/template", json={"template": "direct"})).status_code == 409   # déjà validé
    assert await prospect_mail.send_next(uid, MONDAY) is True
    assert "border-radius:999px" in sent[0]["html"] and "STOP" in sent[0]["text"] and "https://veanio.fr/demo" in sent[0]["text"]


async def test_template_for_all_waiting_mails_and_the_next_ones(ready, database, client_factory):
    c, uid, sent, _ = ready
    first, second = await _explore(c, uid)
    await _approve(c, first)
    assert (await c.put("/api/crm/prospect-mails/template", json={"template": "presentation"})).json() == {"ok": True, "rewritten": 1}
    assert (await c.get("/api/crm/prospect-mails")).json()["templates"]["choice"] == "presentation"
    [left] = (await c.get("/api/crm/prospect-mails/messages")).json()["messages"]
    assert left["id"] == second["id"] and left["template"] == "presentation"
    await _sql(database, "DELETE FROM prospect_message WHERE status = 'a_valider'")
    assert (await c.post("/api/crm/prospect-mails/prepare", json={"ids": [second["prospect_id"]]})).json()["prepared"] == 1
    assert (await c.get("/api/crm/prospect-mails/messages")).json()["messages"][0]["template"] == "presentation"
    await prospect_mail.send_next(uid, MONDAY)
    assert "border-radius:999px" not in sent[0]["html"]   # validé avant le changement : il part tel qu'il a été relu
    v, _, _ = await _staff(client_factory, database, role="viewer")
    assert (await v.put("/api/crm/prospect-mails/template", json={"template": "direct"})).status_code == 403
    assert (await c.put("/api/crm/prospect-mails/template", json={"template": "autre"})).status_code == 422


@pytest.mark.parametrize("trade", sorted(prospect_mail.TRADES))
def test_presentation_for_every_trade(trade):
    p = {"trade": trade, "name": "SARL DURAND", "public_name": None, "city": "Mordelles", "website": None, "booking_tool": None}
    subject, body = prospect_mail.compose(p, "presentation")
    assert "Durand" in subject and "secrétaire digitale" in subject and "None" not in body and body.count("Plus de ") == 2
    assert all(x in body for x in ("SMS :", "Planning :", "Réseaux sociaux :")) and ("Fidélité :" in body) != ("Avis :" in body)
    page = prospect_mail.prospect_keynote.to_html(body)
    assert "SMS</p>" in page and "Réseaux sociaux</p>" in page


def test_presentation_layout_escapes_what_is_typed():
    page = prospect_mail.prospect_keynote.to_html("Un titre.\nUne explication <b>.\n\n<script>x</script>\n\nLa démo : https://veanio.fr/demo?a=1&b=2")
    assert "<script>" not in page and "&lt;b&gt;" in page and 'href="https://veanio.fr/demo?a=1&amp;b=2"' in page
