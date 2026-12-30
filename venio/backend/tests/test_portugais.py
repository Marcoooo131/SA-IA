"""Version portugaise : un professionnel au Portugal, de l'inscription au SMS après un appel manqué.

Et la garantie inverse : une entreprise française ne change en rien."""
import re
import secrets
import time
from datetime import date, datetime, timezone

import pytest
from conftest import GENERIC_ANSWERS, next_open_day, qualified_session, signup

from venio import langues
from venio.db import fetch_one, tx
from venio.flows.schema import FlowDefinition
from venio.flows.templates import TEMPLATES
from venio.flows.templates_pt import TEXTS_PT
from venio.modules import account_mail, message_templates, notifications, reports, trial_mail
from venio.modules.phone_app import CONSENT_VERSION
from venio.scheduling.holidays import holidays, is_holiday
from venio.telephony import phone, sms

# Mots français qui trahissent un oubli dans un texte portugais (aucun n'existe en portugais).
FRENCH = re.compile(r"\b(vous|votre|vos|nous|rendez-vous|bonjour|merci|avec|pour|est|les|des|une|créneau|chez)\b", re.I)


def portuguese(text: str) -> None:
    found = FRENCH.search(text)
    assert not found, f"français « {found.group(0)} » dans : {text}"


async def signup_pt(client, vertical="generique") -> dict:
    r = await client.post("/api/auth/signup", json={
        "email": f"{secrets.token_hex(5)}@venio-tests.fr", "password": "palavra-passe-segura", "full_name": "Inês Martins",
        "company_name": f"Oficina {secrets.token_hex(3)}", "vertical": vertical, "accept_terms": True, "language": "pt", "country": "PT"})
    assert r.status_code == 201, r.text
    return r.json()


# ------------------------------------------------------------------ textes

@pytest.mark.parametrize("code", list(TEMPLATES))
def test_every_trade_exists_in_portuguese(code):
    t = langues.localized_template(TEMPLATES[code], "pt")
    flow = FlowDefinition.model_validate(t["flow"])
    original = FlowDefinition.model_validate(TEMPLATES[code]["flow"])
    # Seuls les textes changent : mêmes questions, mêmes réponses possibles, mêmes enchaînements.
    assert [s.id for s in flow.steps] == [s.id for s in original.steps]
    assert [[o.value for o in s.options] for s in flow.steps] == [[o.value for o in s.options] for s in original.steps]
    for text in [t["label"], *(s["name"] for s in t["services"]), *(s.title for s in flow.steps), *(o.label for s in flow.steps for o in s.options)]:
        portuguese(text)


def test_no_leftover_translation():
    def texts(x):
        if isinstance(x, dict):
            for k, v in x.items():
                yield from [v] if k in langues.SHOWN and isinstance(v, str) else texts(v)
        elif isinstance(x, list):
            for v in x:
                yield from texts(v)
    assert {t for tpl in TEMPLATES.values() for t in texts(tpl)} == set(TEXTS_PT)


def test_every_message_is_in_portuguese():
    ctx = {"tenant": {"name": "Oficina Tejo", "slug": "oficina-tejo", "timezone": "Europe/Lisbon", "settings": {"language": "pt", "country": "PT"}},
           "booking": {"starts_at": datetime(2027, 1, 12, 14, 0, tzinfo=timezone.utc), "case_file_id": "1"}, "service": {"name": "Diagnóstico", "meeting_type": "at_location"},
           "contact": {"first_name": "Rui", "last_name": "Costa", "email": "rui@exemplo.pt", "phone": "+351912345678"}, "staff": "Ana", "manage_url": "https://veanio.fr/pt/r/x/rdv/y",
           "promo": {"name": "Natal", "label": "−20 %", "price_cents": 2800, "old_price_cents": 3500}}
    keys = ["client_confirmation", "client_reminder", "client_reminder_sms", "client_review_request", "client_cancellation", "client_rescheduled",
            "business_new_booking", "business_cancellation", "business_rescheduled"]
    for key in keys:
        subject, body = notifications.render(key, ctx)
        portuguese(f"{subject or ''} {body}")
        assert "12 de janeiro de 2027 às 14:00" in f"{subject} {body}", key   # janvier : Lisbonne est à l'heure UTC
    assert set(message_templates.EDITABLE_PT) == set(message_templates.EDITABLE)
    for title, when, start in message_templates.EDITABLE_PT.values():
        portuguese(f"{title} {when} {start}")
        assert "{lien}" in start
    assert set(sms.TEMPLATES_PT) == set(sms.TEMPLATES)
    for t in sms.TEMPLATES_PT.values():
        portuguese(t["text"])
        assert "{entreprise}" in t["text"] and "{lien}" in t["text"]
    end = datetime(2027, 3, 1, 12, tzinfo=timezone.utc)
    for kind in ("j1", "j7", "j12", "fin"):
        subject, body = trial_mail.compose(kind, tenant_id="1", first="Rui", company="Tejo", page_link="veanio.fr/pt/r/x", todo=["page"], bookings=2, trial_end=end, price="39 €", lang="pt")
        portuguese(f"{subject} {re.sub(r'https?://\\S+', '', body)}")
        assert "numéro" not in body and "100 SMS" not in body      # pas encore proposé au Portugal
    r = {"month": "janeiro de 2027", "honored": 3, "no_shows": 1, "cancelled": 1, "revenue_cents": 9000, "online_bookings": 2, "sms_sent": 0, "recovered": 0, "recovered_cents": 0, "reviews": 0, "review_avg": None}
    portuguese(" ".join(reports.render("Tejo", r, "pt")))


def test_paid_sms_stays_in_one_cheap_alphabet():
    text = "Lembrete: a sua marcação de amanhã às 14:00, não falte. José, Início, Óbidos, útil"
    assert sms.encoding(text) == "UCS-2" and sms.encoding(sms.economical(text, "pt")) == "GSM-7"


# ------------------------------------------------------------------ pays

def test_portuguese_numbers():
    phone.use_country(None)
    assert phone.normalize("912 345 678", "PT") == "+351912345678" == phone.normalize("+351 912 345 678") == phone.normalize("00351912345678")
    assert phone.normalize("212 345 678", "PT") == "+351212345678"
    assert phone.is_mobile("+351912345678", "PT") and not phone.is_mobile("+351212345678", "PT")
    assert not phone.is_mobile("+351912345678", "FR") and not phone.is_mobile("+33612345678", "PT")
    assert phone.display("+351912345678") == "912 345 678" and phone.mask("+351912345678") == "912 ••• 678"
    assert phone.normalize("06 12 34 56 78") == "+33612345678"     # la France ne change pas


def test_portuguese_holidays():
    assert len(holidays("PT", 2027)) == 13
    for d in ((1, 1), (3, 26), (3, 28), (4, 25), (5, 1), (5, 27), (6, 10), (8, 15), (10, 5), (11, 1), (12, 1), (12, 8), (12, 25)):
        assert is_holiday("PT", date(2027, *d)), d
    assert not is_holiday("PT", date(2027, 7, 14)) and is_holiday("FR", date(2027, 7, 14))


# ------------------------------------------------------------------ parcours

async def test_portuguese_business_from_signup_to_booking(client_factory):
    pro, visitor = client_factory(), client_factory()
    t = await signup_pt(pro)
    welcome = next(m for m in account_mail.outbox if "Bem-vindo" in m["subject"])
    assert f"/pt/r/{t['slug']}" in welcome["body"] and "/pt/confirmar-email?jeton=" in welcome["body"]
    profile = (await pro.get("/api/settings/profile")).json()
    assert profile["timezone"] == "Europe/Lisbon" and profile["holidays_country"] == "PT"

    page = (await visitor.get(f"/api/public/{t['slug']}")).json()
    assert page["language"] == "pt" and page["country"] == "PT" and page["sms_reminders"] is False
    for text in [page["flow"]["intro"], *(s["name"] for s in page["services"])]:
        portuguese(text)

    s = await qualified_session(visitor, t["slug"], GENERIC_ANSWERS)
    base = f"/api/public/{t['slug']}/sessions/{s['id']}"
    day = next_open_day()
    while is_holiday("PT", day):
        day = next_open_day((day - date.today()).days + 1)
    days = (await visitor.get(f"{base}/slots", params={"from": day.isoformat(), "days": 1}, headers=s["headers"])).json()["days"]
    slot = days[0]["slots"][0]
    start = slot["start"] if isinstance(slot, dict) else slot
    assert (await visitor.post(f"{base}/hold", json={"start": start}, headers=s["headers"])).status_code == 200
    r = await visitor.post(f"{base}/confirm", headers=s["headers"], json={
        "first_name": "Rui", "last_name": "Costa", "email": "rui@venio-tests.fr", "phone": "912 345 678", "accept_privacy": True,
        "address": {"line": "Rua Augusta 10", "postal_code": "1100-053", "city": "Lisboa"}})
    assert r.status_code == 200, r.text
    assert f"/pt/r/{t['slug']}/rdv/" in r.json()["manage_url"]
    token = r.json()["manage_token"]
    assert (await visitor.get(f"/api/public/{t['slug']}/manage/{token}")).status_code == 200
    async with tx(tenant_id=t["tenant_id"]) as conn:
        contact = await fetch_one(conn, "SELECT phone FROM contact")
        case = await fetch_one(conn, "SELECT summary FROM case_file")
    assert contact["phone"] == "+351912345678"      # gardé avec l'indicatif : relu de la même façon partout
    portuguese(case["summary"])

    # Aucun SMS payé à l'unité vers le Portugal, même si le professionnel active le rappel.
    profile["settings"]["sms_reminders"] = True
    assert (await pro.put("/api/settings/profile", json=profile)).status_code == 200
    page = (await visitor.get(f"/api/public/{t['slug']}")).json()
    assert page["language"] == "pt" and page["sms_reminders"] is False      # la langue survit à l'enregistrement du profil


async def test_android_app_answers_portuguese_missed_calls(client_factory, monkeypatch):
    from venio.telephony import rules
    monkeypatch.setattr(rules, "in_window", lambda local, cfg, is_holiday: True)
    pro, tel = client_factory(), client_factory()
    t = await signup_pt(pro)
    r = await pro.post("/api/missed-calls/phone/connect", json={"install_id": "install-0001", "label": "Samsung", "app_version": "2.60", "android_sdk": 36, "consent_version": CONSENT_VERSION, "accept": True})
    headers = {"Authorization": f"Bearer {r.json()['token']}"}
    settings = (await pro.get("/api/missed-calls/settings")).json()
    portuguese(settings["phone_default_text"] + settings["preview"]["text"])
    assert (await pro.put("/api/missed-calls/settings", json={"enabled": True, "config": {"tone": "professionnel"}})).status_code == 200
    now = int(time.time() * 1000)

    async def call(number):
        r = await tel.post("/api/telephony/app/calls", json={"number": number, "at": now - 5000, "now": now}, headers=headers)
        assert r.status_code == 200, r.text
        return r.json()

    sent = await call("912345678")                   # tel que l'écrit le journal d'un téléphone portugais
    assert sent["action"] == "send" and sent["to"] == "+351912345678"
    assert "não conseguimos atender" in sent["text"] and "/pt/c/" in sent["text"]
    assert (await call("212345678"))["reason"] == "not_mobile"       # fixe
    assert (await call("+33612345678"))["reason"] == "not_mobile"    # étranger : pas de surcoût pour le professionnel
    code = sent["text"].split("/c/")[1].split()[0]
    assert (await tel.get(f"/api/public/links/{code}")).json()["language"] == "pt"
    # Le téléphone apprend la langue de l'entreprise (notifications) ; les raisons d'un échec s'affichent traduites.
    ping = (await tel.post("/api/telephony/app/ping", json={"send_mode": "auto"}, headers=headers)).json()
    assert ping["settings"]["language"] == "pt"
    assert (await tel.post("/api/telephony/app/status", json={"recovery_id": sent["recovery_id"], "status": "failed", "error": "Pas de réseau mobile"}, headers=headers)).status_code == 200
    seen = (await pro.get("/api/missed-calls/calls", headers={"X-Veanio-Langue": "pt"})).json()
    assert "Sem rede móvel" in {c["phone_error"] for c in seen}
    async with tx(tenant_id=t["tenant_id"]) as conn:
        assert (await fetch_one(conn, "SELECT count(*) AS n FROM notification WHERE provider = 'app'"))["n"] == 1


async def test_password_and_waitlist_emails_follow_the_language(client_factory):
    pro, visitor = client_factory(), client_factory()
    t = await signup_pt(pro)
    email = (await pro.get("/api/auth/me")).json()["user"]["email"]
    account_mail.outbox.clear()
    assert (await visitor.post("/api/auth/password/forgot", json={"email": email, "language": "pt"})).status_code == 202
    assert "/pt/nova-palavra-passe?jeton=" in account_mail.outbox[-1]["body"]
    r = await visitor.post(f"/api/public/{t['slug']}/waitlist", json={"first_name": "Rui", "email": "rui@venio-tests.fr", "accept_privacy": True})
    assert r.status_code == 201 and f"/pt/r/{t['slug']}/attente/" in account_mail.outbox[-1]["body"]
    r = await visitor.post(f"/api/public/{t['slug']}/requests", json={"kind": "question", "name": "Rui", "email": "rui@venio-tests.fr", "message": "Olá", "accept_privacy": True})
    assert r.status_code == 201
    for m in account_mail.outbox:
        portuguese(m["subject"] + " " + re.sub(r"https?://\S+", "", m["body"]))


async def test_french_business_is_unchanged(client_factory):
    pro = client_factory()
    t = await signup(pro)
    profile = (await pro.get("/api/settings/profile")).json()
    assert profile["timezone"] == "Europe/Paris" and profile["holidays_country"] == "FR" and "language" not in profile["settings"]
    page = (await pro.get(f"/api/public/{t['slug']}")).json()
    assert page["language"] == "fr" and page["country"] == "FR"
    assert not any("/pt/" in m["body"] for m in account_mail.outbox)


async def test_second_place_keeps_language_and_country(client_factory):
    pro = client_factory()
    await signup_pt(pro)
    r = await pro.post("/api/organisation", json={"name": "Oficina Porto", "vertical": "garage"})
    assert r.status_code in (200, 201), r.text
    page = (await pro.get(f"/api/public/{r.json()['slug']}")).json()
    assert page["language"] == "pt"


# Modules réservés à l'équipe Veanio, aux vendeurs, ou pas proposés au Portugal pour le moment.
FRENCH_ONLY = {"crm", "prospection", "prospect_mail", "prospect_box", "prospect_keynote", "prospect_sources", "linkedin", "resellers", "sales_demo", "social", "publications",
               "trends", "pilotage", "ai_costs", "alerts", "instagram", "muse", "assistant", "assistant_local", "assistant_pilot", "assistant_site", "understand", "autonomy",
               "automations", "missions", "connect", "computers", "campaigns", "complement", "demo", "site_reader", "mail_parse", "deposits", "reports", "lots"}


def _messages(node):
    """Textes possibles d'un argument : simple, à variables (« * »), ou choix entre deux."""
    import ast
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        yield node.value
    elif isinstance(node, ast.JoinedStr):
        yield "".join(v.value if isinstance(v, ast.Constant) else "*" for v in node.values)
    elif isinstance(node, ast.IfExp):
        yield from _messages(node.body)
        yield from _messages(node.orelse)


def test_every_error_has_a_translation():
    """Un message d'erreur ajouté sans sa traduction resterait en français sur un écran portugais."""
    import ast
    from pathlib import Path

    from venio.textes_pt import TEXTES
    root = Path(__file__).resolve().parents[1] / "venio"
    missing = set()
    for f in root.rglob("*.py"):
        if f.stem in FRENCH_ONLY or "brain" in f.parts:
            continue
        for n in ast.walk(ast.parse(f.read_text(encoding="utf-8"))):
            if isinstance(n, ast.Call) and getattr(n.func, "id", getattr(n.func, "attr", "")) in ("api_error", "AnswerError", "StorageError") and n.args:
                missing |= {f"{f.stem} : {m}" for m in _messages(n.args[-1]) if m not in TEXTES}
    assert not missing, "Messages sans traduction portugaise (venio/textes_pt.py) :\n" + "\n".join(sorted(missing))
    assert all(v.count("*") == k.count("*") for k, v in TEXTES.items())


async def test_answers_follow_the_language_of_the_screen(client_factory):
    pro = client_factory()
    await signup_pt(pro)
    assert (await pro.get("/api/auth/me")).json()["tenant"]["language"] == "pt"
    french, portuguese_ = await pro.get("/api/onboarding"), await pro.get("/api/onboarding", headers={"X-Veanio-Langue": "pt"})
    assert "Choisir vos horaires" in french.text and "Escolher o seu horário" in portuguese_.text and "Choisir" not in portuguese_.text
    r = await pro.patch("/api/clients/detail?key=inconnu", json={}, headers={"X-Veanio-Langue": "pt"})
    assert r.status_code >= 400
    r = await client_factory().get("/api/auth/me", headers={"X-Veanio-Langue": "pt"})
    assert r.status_code == 401 and r.json()["detail"]["message"] == "É necessário iniciar sessão."


async def test_team_and_leave_follow_the_language_of_the_business(client_factory):
    pro = client_factory()
    await signup_pt(pro)
    account_mail.outbox.clear()
    r = await pro.post("/api/team/access", json={"full_name": "Ana Lopes", "email": "ana@venio-tests.fr", "role": "member"})
    assert r.status_code == 201, r.text
    mail = account_mail.outbox[-1]
    portuguese(mail["subject"] + " " + re.sub(r"https?://\S+", "", mail["body"]))
    assert "/pt/nova-palavra-passe?jeton=" in mail["body"]
    hr = (await pro.get("/api/hr/overview")).json()
    assert hr["settings"]["leave_period_month"] == 1 and hr["members"][0]["balance"]["leave_allowance"] <= 22
    r = await pro.get("/api/hr/export?month=2027-01")
    portuguese(r.text.replace(";", " "))
    assert "Horas previstas" in r.text


def test_portuguese_pages_are_counted():
    import json
    from pathlib import Path

    from venio.modules.audience import PAGES
    paths = json.loads((Path(__file__).resolve().parents[2] / "web" / "src" / "langues" / "pt" / "pages.json").read_text(encoding="utf-8"))["chemins"]
    assert [p for p in paths.values() if not PAGES.match(p)] == ["/pt/palavra-passe-esquecida", "/pt/fidelite", "/pt/fidelite/inscription", "/pt/cartes"]


async def test_team_knows_which_language_to_call_back_in(client_factory):
    visitor = client_factory()
    account_mail.outbox.clear()
    r = await visitor.post("/api/leads/meeting", json={"mode": "telephone", "name": "Rui Costa", "email": "rui@venio-tests.fr", "phone": "912 345 678", "accept_privacy": True, "language": "pt"})
    assert r.status_code == 201, r.text
    assert "Langue : portugais" in account_mail.outbox[-1]["body"]


async def test_screens_follow_the_company_then_the_person(client_factory):
    """Après une connexion depuis l'application, les pages du site s'ouvrent dans la langue de l'entreprise ; un choix fait dans le profil l'emporte."""
    pro, app = client_factory(), client_factory()
    await signup_pt(pro)
    me = (await pro.get("/api/auth/me")).json()
    assert me["language"] == me["tenant"]["language"] == "pt"
    login = {"email": me["user"]["email"], "password": "palavra-passe-segura"}
    assert (await app.post("/api/auth/login", json=login)).status_code == 200
    assert app.cookies.get("veanio_langue") == "pt"
    app.cookies.delete("veanio_langue")
    app.cookies.set("veanio_langue", "fr!")
    assert (await app.get("/api/auth/me")).json()["language"] == "fr"
    r = await app.post("/api/auth/login", json=login)
    assert "veanio_langue" not in r.headers.get("set-cookie", "")

    french = client_factory()
    await signup(french)
    me = (await french.get("/api/auth/me")).json()
    assert me["language"] == "fr"
