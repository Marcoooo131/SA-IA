"""Les parcours essentiels, dans un vrai navigateur, sur téléphone et sur ordinateur.

Le site (port 3000) et l'API de test (e2e/server.py, port 8000) doivent tourner. Chaque test échoue aussi à la moindre erreur JavaScript.
"""
import io
import os
import re
import secrets
from urllib.parse import urljoin, urlparse

import psycopg
import pytest
from playwright.sync_api import Page, TimeoutError as PlaywrightTimeout, expect
from server import url

SITE = os.environ.get("VENIO_E2E_URL", "http://localhost:3000")
PASSWORD = "motdepasse-solide"
PHONE, DESK = {"width": 390, "height": 844}, {"width": 1280, "height": 860}


def sql(query: str, *args):
    with psycopg.connect(url(), autocommit=True) as db:
        cur = db.execute(query, args)
        return cur.fetchall() if cur.description else None


def sign_up(page: Page, trade: str = "Salon de coiffure") -> dict:
    """Inscription par l'écran, comme un vrai professionnel."""
    who = {"company": f"Salon {secrets.token_hex(3)}", "email": f"{secrets.token_hex(5)}@venio-tests.fr"}
    page.goto(f"{SITE}/inscription")
    page.get_by_role("button", name=trade).first.click()
    page.get_by_label("Nom de l'entreprise").fill(who["company"])
    page.get_by_label("Votre nom").fill("Camille Dupont")
    page.get_by_role("button", name="Continuer").click()
    page.get_by_label("Email professionnel").fill(who["email"])
    page.get_by_label("Mot de passe", exact=True).fill(PASSWORD)
    page.locator("input[type=checkbox]").first.check()
    page.get_by_role("button", name="Créer").click()
    page.wait_for_url("**/app**")
    who["slug"] = page.request.get(f"{SITE}/api/auth/me").json()["tenant"]["slug"]
    return who


def log_in(page: Page, email: str, password: str = PASSWORD) -> None:
    page.goto(f"{SITE}/connexion")
    page.get_by_label("Email").fill(email)
    page.get_by_label("Mot de passe", exact=True).fill(password)
    page.get_by_role("button", name="Se connecter").click()


def reserve(page: Page, name: str = "Inès") -> None:
    """Le client répond aux questions, choisit un jour et une heure, puis confirme."""
    page.locator('[data-sec="prestations"] button').first.click()
    days = page.locator("#reserver [role=tablist] button")
    for _ in range(10):
        page.wait_for_timeout(700)
        if days.count():
            break
        skip, choice = page.get_by_text("Passer cette question"), page.locator("#reserver .grid.grid-cols-2.gap-3 > button")
        if skip.count():
            skip.click()
        elif choice.count():
            choice.first.click()
    pick_slot(page)
    page.get_by_label("Prénom").fill(name)
    page.get_by_label("Email").fill(f"{secrets.token_hex(4)}@exemple.fr")
    page.get_by_label("Téléphone").fill("06 39 98 00 21")
    page.locator("#reserver input[type=checkbox]").last.check()
    page.get_by_role("button", name="Vérifier ma demande").click()
    page.get_by_role("button", name="Confirmer le rendez-vous").click()


def pick_slot(page: Page, box: str = "#reserver", which: int = 0) -> None:
    days, hours = page.locator(f"{box} [role=tablist] button:not([disabled])"), page.locator(f"{box} .grid.grid-cols-3 > button")
    expect(days.first).to_be_visible()
    days.nth(min(3, days.count() - 1)).click()
    expect(hours.first).to_be_visible()
    hours.nth(which).click()


def test_sign_up_book_move_and_cancel(open_page):
    pro, visitor = open_page(DESK), open_page()
    me = sign_up(pro)
    visitor.goto(f"{SITE}/r/{me['slug']}")
    reserve(visitor)
    expect(visitor.get_by_role("heading", name=re.compile("confirmé", re.I)).first).to_be_visible()

    # Le professionnel le retrouve dans ses demandes et dans ses clients.
    pro.goto(f"{SITE}/app/dossiers")
    expect(pro.locator("main").get_by_text("Inès").first).to_be_visible()
    pro.goto(f"{SITE}/app/clients")
    expect(pro.get_by_role("button", name="Inès").first).to_be_visible()

    # Le client déplace puis annule avec son lien personnel.
    visitor.goto(urljoin(SITE, visitor.get_by_role("link", name="Reporter ou annuler").get_attribute("href")))
    query = "SELECT b.starts_at FROM booking b JOIN tenant t ON t.id = b.tenant_id WHERE t.slug = %s AND b.status = 'confirmed'"
    before = sql(query, me["slug"])[0][0]
    visitor.get_by_role("button", name="Déplacer", exact=True).click()
    pick_slot(visitor, "main", 1)
    expect(visitor.get_by_role("button", name="Déplacer", exact=True)).to_be_visible()
    after = sql(query, me["slug"])
    assert len(after) == 1 and after[0][0] != before
    visitor.get_by_role("button", name="Annuler", exact=True).click()
    visitor.get_by_role("button", name="Oui, annuler").click()
    expect(visitor.get_by_text(re.compile("annulé", re.I)).first).to_be_visible()
    assert not sql(query, me["slug"])


def test_missed_call_becomes_a_booking(open_page):
    p = open_page(DESK)
    p.goto(f"{SITE}/demo#vrai")
    p.get_by_role("button", name="Lancer la démonstration").click()
    p.get_by_role("button", name="Simuler un appel manqué").click()
    expect(p.get_by_text("SMS simulé : rien n'a été envoyé.")).to_be_visible()
    p.get_by_role("button", name="Ouvrir le lien").click()
    expect(p.frame_locator("iframe[title*='réservation']").get_by_role("button").first).to_be_visible()
    expect(p.locator("li", has_text="Lien ouvert : fait")).to_be_visible()


def test_wrong_password_then_right_one(open_page):
    me = sign_up(open_page())
    p = open_page()
    log_in(p, me["email"], "mauvais-mot-de-passe")
    expect(p.get_by_role("alert").first).to_be_visible()
    assert "/connexion" in p.url
    log_in(p, me["email"])
    p.wait_for_url("**/app**")


def test_employee_sees_only_his_agenda(open_page):
    boss = open_page(DESK)
    sign_up(boss)
    mail = f"sarah-{secrets.token_hex(3)}@venio-tests.fr"
    r = boss.request.post(f"{SITE}/api/team", data={"name": "Sarah Lemoine", "job_title": "Coiffeuse", "email": mail}, headers={"Origin": SITE})
    assert r.status == 201, r.text()
    sql("UPDATE app_user SET password_hash = (SELECT password_hash FROM app_user WHERE password_hash IS NOT NULL AND email <> %s ORDER BY created_at DESC LIMIT 1) WHERE email = %s", mail, mail)
    sarah = open_page(DESK)
    log_in(sarah, mail)
    sarah.wait_for_url("**/app**")
    menu = sarah.locator("nav").first
    expect(menu.get_by_text("Agenda").first).to_be_visible()
    for hidden in ("Clients", "Campagnes", "Paramètres", "Assistant"):
        expect(sarah.get_by_role("link", name=hidden, exact=True)).to_have_count(0)
    assert sarah.request.get(f"{SITE}/api/clients").status == 403


def test_assistant_waits_for_the_confirmation(open_page):
    p = open_page()
    me = sign_up(p)
    r = p.request.post(f"{SITE}/api/clients", data={"first_name": "Nora", "last_name": "Benali", "phone": "06 39 98 00 22", "email": "nora@exemple.fr"}, headers={"Origin": SITE})
    assert r.ok, r.text()
    count = lambda: sql("SELECT count(*) FROM booking b JOIN tenant t ON t.id = b.tenant_id WHERE t.slug = %s", me["slug"])[0][0]   # noqa: E731
    p.goto(f"{SITE}/app/agenda")
    p.get_by_role("button", name="Parler à Veanio").click()   # la petite icône, présente sur toutes les pages
    p.get_by_label("Votre demande").fill("Mets Nora mercredi à 14h")
    p.get_by_role("button", name="Envoyer", exact=True).click()
    expect(p.get_by_text("À confirmer")).to_be_visible()
    assert count() == 0
    p.get_by_role("button", name="Confirmer", exact=True).click()
    expect(p.get_by_text("Fait", exact=True)).to_be_visible()
    assert count() == 1


# Un micro et une voix de théâtre : __dit("…") parle dans le micro ouvert, __voix garde ce que Veanio a dit.
VOICE = """
window.__voix = []; window.__micro = null;
window.SpeechRecognition = window.webkitSpeechRecognition = class {
  start() { window.__micro = this; } stop() { this.end(); } abort() { this.end(); }
  end() { if (window.__micro === this) { window.__micro = null; this.onend && this.onend(); } }
};
window.__dit = (t) => { const m = window.__micro; m.onresult({ results: [Object.assign([{ transcript: t }], { isFinal: true })] }); m.end(); };
Object.defineProperty(window, "speechSynthesis", { value: { speaking: false, getVoices: () => [], cancel() {},
  speak(u) { if (u.text.trim()) window.__voix.push(u.text); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 20); } } });
"""


def test_talking_to_veanio(open_page):
    p = open_page()
    p.context.add_init_script(VOICE)
    me = sign_up(p)
    r = p.request.post(f"{SITE}/api/clients", data={"first_name": "Nora", "last_name": "Benali", "phone": "06 39 98 00 22", "email": "nora@exemple.fr"}, headers={"Origin": SITE})
    assert r.ok, r.text()
    count = lambda: sql("SELECT count(*) FROM booking b JOIN tenant t ON t.id = b.tenant_id WHERE t.slug = %s AND b.status = 'confirmed'", me["slug"])[0][0]   # noqa: E731

    def until(js: str) -> None:   # la politique de sécurité du site interdit wait_for_function
        for _ in range(100):
            if p.evaluate(js):
                return
            p.wait_for_timeout(100)
        raise AssertionError(f"jamais vrai : {js}")

    def say(text: str) -> None:
        until("!!window.__micro")
        p.evaluate("(t) => window.__dit(t)", text)
    answer = p.request.get(f"{SITE}/app/assistant")
    assert "microphone=(self)" in answer.headers["permissions-policy"]
    p.goto(f"{SITE}/app/assistant")
    p.get_by_role("button", name="Parler à Veanio").first.click()
    voice = p.get_by_role("dialog", name="Parler à Veanio")
    expect(voice.get_by_text("Veanio ne garde aucun enregistrement")).to_be_visible()
    assert p.evaluate("window.__micro") is None   # le micro ne s'ouvre qu'après un toucher
    voice.get_by_role("button", name="Parler", exact=True).click()
    say("Veanio fais-moi mon brief")
    expect(voice.get_by_text("Aucun rendez-vous aujourd'hui.")).to_be_visible()
    say("Mets Nora mercredi à 14 heures")
    expect(voice.get_by_text("À confirmer")).to_be_visible()
    until("window.__voix.join(' ').includes('Je réserve?')")
    say("oui mais plutôt jeudi")   # ce n'est pas un oui
    until("!!window.__micro")
    assert count() == 0
    say("Mets Nora mercredi à 14 heures")
    expect(voice.get_by_text("À confirmer")).to_be_visible()
    say("oui vas-y")
    expect(voice.get_by_text("Fait", exact=True)).to_be_visible()
    until("window.__voix.includes(\"C'est fait\")")
    assert count() == 1
    # Une réponse mise en forme : la voix dit les mots, jamais les signes.
    p.evaluate("window.__voix = []")
    text = "**Mes idées (pour mardi) :**\n1. **Relancer** Mme Petit - avant 9h30.\n- Une offre à 12.50 €… 🎉\n\nOn commence ?"
    p.route("**/api/assistant/ask", lambda r: r.fulfill(json={"text": text, "rows": [], "actions": []}))
    say("Donne-moi des idées pour mardi")
    until("window.__voix.includes('On commence?')")
    assert p.evaluate("window.__voix") == ["Mes idées, pour mardi", "1, Relancer Madame Petit, avant 9 heures 30", "Une offre à 12,50 €", "On commence?"]
    p.unroute("**/api/assistant/ask")
    say("merci")
    expect(voice).to_have_count(0)


def test_yes_and_no_can_be_typed(open_page):
    """Le site promet « Il attend votre oui » : au clavier aussi. Et une carte remplacée ou abandonnée n'a plus de bouton."""
    p = open_page()
    sign_up(p)
    p.goto(f"{SITE}/app/assistant")

    def write(text: str) -> None:
        p.get_by_label("Votre demande").fill(text)
        p.get_by_role("button", name="Envoyer").click()
    write("Ferme demain")
    expect(p.get_by_role("button", name="Confirmer", exact=True)).to_be_visible()
    assert p.get_by_role("button", name="Confirmer", exact=True).bounding_box()["height"] >= 44
    write("oui")
    expect(p.get_by_text("Fait", exact=True)).to_be_visible()
    assert len(p.request.get(f"{SITE}/api/settings/time-off").json()) == 1
    write("Ferme après-demain")
    expect(p.get_by_role("button", name="Confirmer", exact=True)).to_be_visible()
    write("en fait annule")
    expect(p.get_by_text("Abandonné", exact=True)).to_be_visible()
    expect(p.get_by_role("button", name="Confirmer", exact=True)).to_have_count(0)


def test_small_icon_helps_without_interrupting(open_page):
    """Veanio dans un coin : la page reste utilisable, suit ce qu'il change, garde ce qu'on écrivait, et la conversation continue ailleurs."""
    p = open_page()
    p.context.add_init_script(VOICE)
    sign_up(p)
    name = p.request.get(f"{SITE}/api/settings/services").json()[0]["name"]
    p.goto(f"{SITE}/app/parametres?onglet=prestations")
    p.get_by_label("Description").first.fill("Texte pas encore enregistré")
    p.get_by_role("button", name="Parler à Veanio").click()
    box = p.get_by_role("region", name="Veanio")

    def until(js: str) -> None:
        for _ in range(100):
            if p.evaluate(js):
                return
            p.wait_for_timeout(100)
        raise AssertionError(f"jamais vrai : {js}")

    def write(text: str) -> None:
        box.get_by_label("Votre demande").fill(text)
        box.get_by_role("button", name="Envoyer").click()
    write(f"Passe {name} à 35 €")
    expect(box.get_by_text("À confirmer")).to_be_visible()
    price = p.get_by_label("Prix (€)").nth(1)   # le premier champ est celui d'une nouvelle prestation
    expect(price).not_to_have_value("35")
    box.get_by_role("button", name="Confirmer", exact=True).click()
    expect(price).to_have_value("35")
    expect(p.get_by_label("Description").first).to_have_value("Texte pas encore enregistré")
    p.get_by_label("Nom", exact=True).fill("Essai")   # le panneau ouvert ne bloque pas la page
    # À la voix : rien entendu, il le dit ; puis une phrase, et un « oui ».
    box.get_by_role("button", name="Dicter").click()
    until("!!window.__micro")
    p.evaluate("window.__micro.end()")
    expect(box.get_by_text("Je n'ai rien entendu.")).to_be_visible()
    box.get_by_role("button", name="Dicter").click()
    until("!!window.__micro")
    p.evaluate("(t) => window.__dit(t)", "Ferme demain")
    until("window.__voix.join(' ').includes('Je m\\'en occupe?')")
    until("!!window.__micro")
    p.evaluate("(t) => window.__dit(t)", "oui")
    until("window.__voix.includes(\"C'est fait\")")
    assert len(p.request.get(f"{SITE}/api/settings/time-off").json()) == 1
    until("!!window.__micro")
    p.evaluate("(t) => window.__dit(t)", "Ouvre mes avis")
    p.wait_for_url("**/app/avis")
    expect(box).to_have_count(0)   # au téléphone, le panneau se range pour laisser voir la page demandée
    p.get_by_role("button", name="Parler à Veanio").click()
    expect(box.get_by_text("J'ouvre vos avis.")).to_be_visible()   # la conversation a suivi
    box.get_by_role("button", name="Réduire Veanio").click()
    expect(box).to_have_count(0)
    expect(p.get_by_role("button", name="Parler à Veanio")).to_be_visible()
    p.goto(f"{SITE}/app/assistant")
    expect(p.get_by_role("heading", name="Veanio", exact=True, level=1)).to_be_visible()
    expect(p.locator(".companion")).to_have_count(0)   # ici, il est déjà en grand


def test_veanio_notices_prepares_and_remembers(open_page):
    """Un rendez-vous s'annule : Veanio le remarque, prépare, attend le oui, et note ce qu'il a fait. Puis tâche, réglage, mémoire."""
    p = open_page()
    p.context.add_init_script(VOICE)
    me = sign_up(p)
    api = lambda method, path, **data: p.request.fetch(f"{SITE}/api{path}", method=method, headers={"Origin": SITE}, **({"data": data} if data else {}))   # noqa: E731
    t = sql("SELECT id FROM tenant WHERE slug = %s", me["slug"])[0][0]
    # Rita est venue il y a deux mois ; Yanis a rendez-vous et annule.
    api("POST", "/clients", first_name="Rita", last_name="Costa", email="rita@exemple.fr")
    c = sql("SELECT id FROM contact WHERE tenant_id = %s", t)[0][0]
    svc, res = sql("SELECT id FROM service WHERE tenant_id = %s ORDER BY created_at LIMIT 1", t)[0][0], sql("SELECT id FROM resource WHERE tenant_id = %s LIMIT 1", t)[0][0]
    for days, status in ((-60, "completed"), (3, "confirmed")):
        cf = sql("INSERT INTO case_file (tenant_id, contact_id, service_id, status) VALUES (%s, %s, %s, 'done') RETURNING id", t, c, svc)[0][0] if days < 0 else None
        b = sql("INSERT INTO booking (tenant_id, case_file_id, service_id, resource_id, starts_at, ends_at, time_range, status) SELECT %s, %s, %s, %s, s, s + interval '30 min', tstzrange(s, s + interval '30 min'), %s"
                " FROM (SELECT date_trunc('day', now()) + make_interval(days => %s, hours => 9) AS s) x RETURNING id", t, cf, svc, res, status, days)[0][0]
    assert api("PATCH", f"/bookings/{b}", status="cancelled").ok
    p.goto(f"{SITE}/app")
    p.get_by_role("link", name=re.compile("Veanio a remarqué")).click()
    card = p.get_by_role("listitem").filter(has_text="Créneau libéré")
    expect(card.get_by_text("E-mail à Rita Costa")).to_be_visible()
    sent = lambda: sql("SELECT count(*) FROM notification WHERE tenant_id = %s AND template_key = 'campaign'", t)[0][0]   # noqa: E731
    assert sent() == 0
    card.get_by_role("button", name="Envoyer").click()
    expect(p.get_by_text("Message envoyé à Rita.")).to_be_visible()
    assert sent() == 1
    p.get_by_label("Nouvelle tâche").fill("Commander du shampoing")
    p.get_by_role("button", name="Ajouter la tâche").click()
    p.get_by_role("checkbox", name="Commander du shampoing").click()
    expect(p.get_by_role("checkbox", name="Commander du shampoing")).to_have_attribute("aria-checked", "true")
    p.get_by_role("button", name="Autonomie et mémoire").click()
    sheet = p.get_by_role("dialog", name="Autonomie et mémoire")
    sheet.get_by_role("radiogroup", name="Rendez-vous passés").get_by_role("radio", name="Fait seul").click()
    expect(sheet.get_by_role("radiogroup", name="Rendez-vous passés").get_by_role("radio", name="Fait seul")).to_have_attribute("aria-checked", "true")
    expect(sheet.get_by_role("radiogroup", name="Journée trop chargée").get_by_role("radio")).to_have_count(2)   # pas de niveau qui n'existe pas
    sheet.get_by_role("tab", name="Mémoire").click()
    sheet.get_by_label("Nouvelle note").fill("Le fournisseur passe le mardi")
    sheet.get_by_role("button", name="Retenir").click()
    expect(sheet.get_by_role("button", name="Le fournisseur passe le mardi", exact=True)).to_be_visible()
    sheet.get_by_role("tab", name="Journal").click()
    expect(sheet.get_by_text("Message envoyé à Rita.")).to_be_visible()


def test_brain_missions_rules_and_connections(open_page):
    """Le cerveau montre l'état réel, une mission se valide une fois, une règle s'essaie à blanc puis s'arrête, et ce qui n'est pas relié est dit."""
    p = open_page()
    me = sign_up(p)
    name = p.request.get(f"{SITE}/api/settings/services").json()[0]["name"]
    p.goto(f"{SITE}/app/assistant")
    core = p.get_by_role("region", name="Cerveau de Veanio")
    expect(core.get_by_role("button", name="Agenda : 0 rendez-vous aujourd'hui")).to_be_visible()
    core.get_by_role("button", name=re.compile("^Ordinateur : Aucun allumé")).click()
    expect(core.get_by_role("link", name="Ouvrir")).to_have_attribute("href", "/app/assistant?vue=connexions#ordinateur")
    expect(core.locator("canvas")).to_be_visible()

    def ask(text: str) -> None:
        p.get_by_label("Votre demande").fill(text)
        p.get_by_role("button", name="Envoyer", exact=True).click()
    ask(f"Passe {name} à 37 €, puis ferme le 14 juillet")
    expect(p.get_by_text("Mission prête : 2 étapes")).to_be_visible()
    p.get_by_role("tab", name="Missions").click()
    mission = p.get_by_role("listitem").filter(has_text="Attend votre accord").first
    mission.get_by_role("button", name="Valider la mission").click()
    expect(p.get_by_text("2 étapes faites sur 2.").first).to_be_visible()
    assert p.request.get(f"{SITE}/api/settings/services").json()[0]["price_cents"] == 3700
    p.get_by_role("tab", name="Automatisations").click()
    p.get_by_role("button", name="Quand un client annule, préviens-moi").click()
    expect(p.get_by_text("Voici la règle que j'ai comprise.")).to_be_visible()
    p.get_by_role("button", name="Confirmer", exact=True).click()   # la mission validée dans l'autre onglet n'attend plus rien ici
    rule = p.get_by_role("switch", name=re.compile("^Mettre en pause : Quand un rendez-vous est annulé"))
    expect(rule).to_be_visible()
    p.get_by_role("button", name="Essayer à blanc").click()
    expect(p.get_by_text("Essai à blanc, rien n'est parti")).to_be_visible()
    rule.click()
    expect(p.get_by_role("switch", name=re.compile("^Remettre en route"))).to_be_visible()
    assert sql("SELECT active FROM veanio_automation a JOIN tenant t ON t.id = a.tenant_id WHERE t.slug = %s", me["slug"]) == [(False,)]
    p.get_by_role("tab", name="Connexions").click()
    expect(p.get_by_role("button", name=re.compile("^Stripe"))).to_contain_text("À relier")
    expect(p.get_by_text("WhatsApp Business")).to_be_visible()


APP_VOICE = """
window.__app = []; window.__micro = 0;
const say = (d) => window.dispatchEvent(new CustomEvent("veanio-voix", { detail: d }));
window.__entend = (t) => { const id = window.__micro; window.__micro = 0; say({ id, type: "son", niveau: 0.6 }); say({ id, type: "texte", texte: t }); say({ id, type: "fin" }); };
window.__panne = (cause) => { const id = window.__micro; window.__micro = 0; say({ id, type: "erreur", cause }); };
window.ReactNativeWebView = { postMessage: (m) => { const o = JSON.parse(m); window.__app.push(o);
  if (o.voix === "ecoute") say({ id: o.id, type: "demande" });
  if (o.voix === "ecoute" && !window.__lent) setTimeout(() => { window.__micro = o.id; say({ id: o.id, type: "ecoute" }); }, 30);
  if (o.voix === "abandonne" && o.id === window.__micro) window.__micro = 0;
  if (o.voix === "dis") { setTimeout(() => say({ id: o.id, type: "parle" }), 10); setTimeout(() => say({ id: o.id, type: "dit" }), 60); } } };
// La vue web d'Android n'a ni l'un ni l'autre.
for (const k of ["speechSynthesis", "webkitSpeechRecognition", "SpeechRecognition"]) { delete window[k]; delete Window.prototype[k]; }
"""


def _in_app(browser, agent: str, errors: list) -> Page:
    c = browser.new_context(viewport=PHONE, locale="fr-FR", timezone_id="Europe/Paris", reduced_motion="reduce", user_agent=f"Mozilla/5.0 (Linux; Android 15; wv) Chrome/140 Mobile {agent}")
    c.add_init_script("try{localStorage.setItem('veanio-visite','1')}catch(e){}")
    if "Voix" in agent:
        c.add_init_script(APP_VOICE)
    p = c.new_page()
    p.set_default_timeout(15_000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    return p


def test_voice_goes_through_the_phone_in_the_app(browser):
    """Dans l'application Android, la page demande à l'application d'écouter et de parler, et dit ce qui bloque le micro."""
    errors: list = []
    p = _in_app(browser, "VeanioApp/4 VeanioVoix/1", errors)
    sign_up(p)

    def until(js: str) -> None:
        for _ in range(120):
            if p.evaluate(js):
                return
            p.wait_for_timeout(100)
        raise AssertionError(f"jamais vrai : {js} ; {p.evaluate('window.__app')}")
    p.goto(f"{SITE}/app/assistant?parler=1")
    screen = p.get_by_role("dialog", name="Parler à Veanio")
    expect(screen.get_by_text("L'application va demander l'accès au micro.")).to_be_visible()
    expect(screen.get_by_role("switch")).to_have_count(0)   # pas de mains libres dans l'application
    assert p.evaluate("window.__app.filter((o) => o.voix === 'ecoute').length") == 0   # jamais avant qu'on le demande
    p.evaluate("window.__lent = true")   # la personne lit la question d'Android sans se presser : la page patiente
    screen.get_by_role("button", name="Parler", exact=True).click()
    p.wait_for_timeout(8_600)
    expect(screen.get_by_text("L'application ne répond pas.")).to_have_count(0)
    p.evaluate("window.__lent = false; window.__micro = window.__app.filter((o) => o.voix === 'ecoute').pop().id; window.__panne('app-micro')")
    expect(screen.get_by_text("Le micro est coupé pour l'application Veanio.")).to_be_visible()
    p.goto(f"{SITE}/app/assistant?parler=1")   # après un refus, il attend qu'on le lui demande
    expect(screen.get_by_text("L'application va demander l'accès au micro.")).to_be_visible()
    p.wait_for_timeout(700)
    assert p.evaluate("window.__app.filter((o) => o.voix === 'ecoute').length") == 0
    screen.get_by_role("button", name="Parler", exact=True).click()
    until("!!window.__micro")
    p.evaluate("(t) => window.__entend(t)", "Ferme demain")
    until("window.__app.some((o) => o.voix === 'dis' && o.texte.includes('?'))")
    until("!!window.__micro")   # la question posée, il écoute la réponse
    p.evaluate("(t) => window.__entend(t)", "oui")
    until("window.__app.some((o) => o.voix === 'dis' && o.texte === \"C'est fait\")")
    assert len(p.request.get(f"{SITE}/api/settings/time-off").json()) == 1
    # La petite icône marche aussi sur les autres pages ouvertes dans l'application.
    p.goto(f"{SITE}/app/stock")
    p.get_by_role("button", name="Parler à Veanio").click()
    p.get_by_role("region", name="Veanio").get_by_role("button", name="Dicter").click()
    until("!!window.__micro")
    p.evaluate("(t) => window.__entend(t)", "Qui est absent ?")
    expect(p.get_by_role("region", name="Veanio").get_by_text("Qui est absent ?")).to_be_visible()
    assert not errors, errors
    p.context.close()


def test_the_assistant_takes_the_whole_screen(open_page):
    """Ordinateur : la journée, le cerveau, les propositions, sans menu autour. Téléphone : la zone d'écriture reste visible, rien ne dépasse."""
    p = open_page(DESK)
    sign_up(p)
    p.goto(f"{SITE}/app/assistant")
    expect(p.get_by_role("complementary", name="Votre journée").get_by_text("Aucun rendez-vous aujourd'hui.")).to_be_visible()
    expect(p.get_by_role("region", name="Cerveau de Veanio")).to_be_visible()
    expect(p.get_by_role("complementary", name="Ce que Veanio propose").get_by_role("heading", name="Mes tâches")).to_be_visible()
    expect(p.get_by_role("navigation", name="Navigation principale")).to_have_count(0)
    box = p.locator(".cockpit-page").bounding_box()
    assert (box["x"], box["y"], box["width"], box["height"]) == (0, 0, DESK["width"], DESK["height"])
    p.get_by_role("button", name="Agenda : 0 rendez-vous").click()
    p.get_by_role("button", name=re.compile("Mes créneaux libres")).first.click()
    expect(p.get_by_role("region", name="Conversation").get_by_text(re.compile("Créneaux libres pour"))).to_be_visible()
    p.set_viewport_size(PHONE)
    expect(p.get_by_label("Votre demande")).to_be_visible()   # la page change de disposition : la mesurer seulement une fois redessinée
    p.wait_for_timeout(400)
    expect(p.get_by_label("Votre demande")).to_be_visible()
    field = p.get_by_label("Votre demande").bounding_box()
    assert field["y"] + field["height"] <= PHONE["height"] and p.evaluate("document.documentElement.scrollWidth") <= PHONE["width"]
    p.get_by_role("link", name="Revenir à l'accueil").click()
    p.wait_for_url(re.compile(r"/app/?$"))
    expect(p.get_by_role("navigation", name="Onglets")).to_be_visible()


def test_the_site_shows_the_assistant(open_page):
    p = open_page()
    p.goto(f"{SITE}/")
    p.get_by_role("link", name=re.compile("Parlez à Veanio, il s'en occupe")).click()
    expect(p.get_by_role("heading", level=1, name=re.compile("Vous parlez"))).to_be_visible()
    p.get_by_role("button", name=re.compile("Mets Manon jeudi")).click()
    expect(p.get_by_text("Manon, jeudi à 14 h")).to_be_visible()
    p.get_by_role("button", name="Confirmer").click()
    expect(p.get_by_text("C'est réservé.")).to_be_visible()


def test_the_desk_objects_open_their_page(open_page):
    """Accueil : on clique sur l'objet lui-même, il mène à la page qui en parle. Ordinateur et téléphone."""
    for size in (DESK, PHONE):
        for name, path in (("L'assistant", "/assistant"), ("Appels", "/sms-appel-manque"), ("Fonctions", "/fonctionnalites"), ("Votre métier", "/secteurs")):
            p = open_page(size)
            p.goto(f"{SITE}/")
            p.get_by_role("navigation", name="Le bureau, objet par objet").get_by_role("link", name=re.compile(f"^{name}")).click()
            p.wait_for_url(re.compile(f"{path}/?$"))
        for scene, thing, path in (("planning", ".dalle", "/logiciel-planning-equipe"), ("clients", ".fiche-lieu", "/logiciel-gestion-clients"), ("appels", ".tel-ecran .objet-lien", "/sms-appel-manque")):
            p = open_page(size)
            p.goto(f"{SITE}/")
            for _ in range(2):   # les scènes lointaines prennent leur vraie taille à leur approche
                p.locator(f"#{scene} {thing}").evaluate("(e) => { const r = e.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (r.height - innerHeight) / 2, behavior: 'instant' }); }")
                p.wait_for_timeout(600)
            b = p.locator(f"#{scene} {thing}").bounding_box()
            p.mouse.click(b["x"] + min(b["width"], size["width"] - b["x"]) / 2, b["y"] + b["height"] / 2)
            p.wait_for_url(re.compile(f"{path}/?$"))
    p = open_page()
    p.goto(f"{SITE}/")
    p.get_by_role("list", name="Ce que Veanio relie").scroll_into_view_if_needed()
    p.get_by_role("list", name="Ce que Veanio relie").get_by_role("link", name="Stock").click()
    p.wait_for_url(re.compile(r"/fonctionnalites/?#stock$"))
    expect(p.get_by_role("heading", name="Stock et produits à racheter")).to_be_in_viewport()


def test_entering_an_object(browser):
    """Animations permises : la caméra entre dans l'objet, puis sa page est là, sans rideau qui reste. Ctrl + clic garde son effet habituel."""
    c = browser.new_context(viewport=DESK, locale="fr-FR")
    p, errors = c.new_page(), []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 and "/decor/" in r.url else None)
    slow = dict(timeout=25_000)   # les serveurs de test dessinent la 3D sans carte graphique
    p.goto(f"{SITE}/")
    desk = p.get_by_role("navigation", name="Le bureau, objet par objet")
    pc = desk.get_by_role("link", name=re.compile("^L'assistant"))
    for link, path, title in ((pc, "/assistant", "Vous parlez"), (desk.get_by_role("link", name=re.compile("^Fonctions")), "/fonctionnalites", "Du premier contact"),
                              (p.get_by_role("link", name=re.compile("Rendez-vous pris")), "/logiciel-prise-de-rendez-vous", "")):
        link.click()
        expect(p.locator(".plongee")).to_have_count(1)
        p.wait_for_url(re.compile(f"{path}/?$"), **slow)
        expect(p.locator(".plongee, .passage")).to_have_count(0, **slow)
        expect(p.get_by_role("heading", level=1, name=re.compile(title))).to_be_visible()
        p.go_back()
        p.wait_for_url(re.compile(f"{re.escape(SITE)}/?$"))
    pc.click()
    p.wait_for_timeout(500)
    p.mouse.click(300, 300)   # un appui presse le pas
    p.wait_for_url(re.compile("/assistant/?$"), **slow)
    expect(p.locator(".plongee")).to_have_count(0, **slow)
    p.go_back()
    p.wait_for_url(re.compile(f"{re.escape(SITE)}/?$"))
    # Au retour, l'objet se replace encore un instant : on attend qu'il soit posé, comme le ferait une main.
    pc.scroll_into_view_if_needed()
    p.wait_for_function("""(a) => { const r = a.getBoundingClientRect(), ici = [r.x, r.y, r.width, scrollY].map(Math.round).join();
        if (window.__ici !== ici) { window.__ici = ici; window.__depuis = performance.now(); } return performance.now() - window.__depuis > 700; }""", arg=pc.element_handle())
    p.evaluate("""() => { window.__gestes = []; for (const k of ['mousedown', 'mouseup', 'click']) addEventListener(k, (e) => { const g = [k, e.target.closest('a')?.getAttribute('href') ?? e.target.tagName, e.ctrlKey];
        window.__gestes.push(g); setTimeout(() => g.push(e.defaultPrevented)); }, true); }""")
    try:
        with c.expect_page() as other:
            pc.click(modifiers=["ControlOrMeta"])
    except PlaywrightTimeout:
        raise AssertionError(f"Ctrl + clic n'a pas ouvert d'onglet : {p.evaluate('window.__gestes')}")
    other.value.wait_for_url(re.compile("/assistant/?$"))
    expect(p.locator(".plongee")).to_have_count(0)
    assert not errors, errors
    c.close()


def test_the_demo_assistant(open_page):
    """Démo : Veanio fait le geste à la place du visiteur, puis s'ouvre en grand. Ce qu'on lui demande change la journée ; rien ne part au serveur."""
    for size in (DESK, PHONE):
        p, calls = open_page(size), []
        p.on("request", lambda r: calls.append(r.url) if "/api/" in r.url and not r.url.endswith(("/passage", "/auth/me")) else None)
        p.goto(f"{SITE}/demo")
        guide = p.get_by_role("region", name="Veanio vous accompagne")
        for says in ("Oui, ouvrez-le", "Occupez-vous-en"):
            guide.get_by_role("button", name=says).click()
            p.get_by_role("button", name=re.compile("^Aller à")).click()
        guide.get_by_role("button", name=re.compile("^Ouvrir l'écran de Veanio, 1 proposition")).click()
        screen = p.get_by_role("dialog", name="L'écran de Veanio, démonstration")
        expect(screen.get_by_text("attend une réponse", exact=False).first).to_be_visible()
        field = screen.get_by_label("Votre demande")
        field.fill("Décale Emma à 18h")
        field.press("Enter")
        screen.get_by_role("button", name="Confirmer").click()
        expect(screen.get_by_text("Fait", exact=True)).to_be_visible()
        field.fill("Quel temps fait-il à Rennes ?")
        field.press("Enter")
        expect(screen.get_by_text("je ne connais que la journée de Camille")).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0
        p.go_back()   # « Retour » du téléphone ferme l'écran, sans quitter la démo
        expect(screen).to_have_count(0)
        assert p.url.rstrip("/").endswith("/demo")
        expect(p.get_by_text("18:00 Emma").first).to_be_attached()
        assert not calls, calls


def test_an_old_app_says_to_update(browser):
    errors: list = []
    p = _in_app(browser, "VeanioApp/3", errors)
    sign_up(p)
    p.goto(f"{SITE}/app/assistant?parler=1")
    expect(p.get_by_text("Mettez l'application à jour pour me parler")).to_be_visible()
    p.goto(f"{SITE}/app/stock")
    expect(p.get_by_role("button", name="Parler à Veanio")).to_be_hidden()
    assert not errors, errors
    p.context.close()


def test_the_confirm_button_shows_above_the_typing_area(open_page):
    p = open_page()
    sign_up(p)
    p.goto(f"{SITE}/app/assistant")
    p.get_by_label("Votre demande").fill("Rappelle-moi demain de commander du shampoing, puis ferme le 14 juillet")
    p.get_by_role("button", name="Envoyer", exact=True).click()
    expect(p.get_by_text("C'est noté : Commander du shampoing.")).to_be_visible(timeout=20_000)
    p.wait_for_function("""() => { const b = [...document.querySelectorAll('button')].filter((x) => x.textContent.trim() === 'Confirmer').pop(), f = document.querySelector('form:has(textarea)');
        return b && f && b.getBoundingClientRect().bottom <= f.getBoundingClientRect().top; }""", timeout=5_000)


def test_veanio_local_for_real(open_page, tmp_path):
    """Le vrai programme, contre le vrai site : code, recherche dans un dossier choisi, fichier écrit, puis accès retiré."""
    import os
    import subprocess
    import sys
    from pathlib import Path
    docs = tmp_path / "Documents"
    docs.mkdir()
    (tmp_path / "ailleurs.txt").write_text("devis secret")
    (docs / "devis-morel.txt").write_text("Devis pour Madame Morel, 85 euros")
    p = open_page()
    sign_up(p)
    p.goto(f"{SITE}/app/assistant?vue=connexions")
    with p.expect_download() as got:
        p.get_by_role("button", name="Relier un ordinateur").click()
        p.get_by_role("link", name="Veanio Local").click()
    code = p.locator("p.font-mono").inner_text()
    prog = tmp_path / "veanio_local.py"
    got.value.save_as(prog)
    run = subprocess.Popen([sys.executable, str(prog), "--terminal", "--site", SITE, "--dossier", str(docs), "--code", code], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                           env={**os.environ, "VEANIO_LOCAL_HOME": str(tmp_path / "reglages"), "VEANIO_LOCAL_TEST": "1", "no_proxy": "*"})
    try:
        expect(p.get_by_text("Allumé")).to_be_visible(timeout=20_000)
        expect(p.get_by_text("Dossiers ouverts : Documents.")).to_be_visible()

        def ask(text: str) -> None:
            p.get_by_label("Votre demande").fill(text)
            p.get_by_role("button", name="Envoyer", exact=True).click()
        ask("Retrouve le dernier devis sur mon ordinateur")
        expect(p.get_by_text("Le plus récent : « devis-morel.txt ».")).to_be_visible(timeout=20_000)
        expect(p.get_by_text("ailleurs")).to_have_count(0)
        p.get_by_role("button", name="Confirmer", exact=True).click()
        expect(p.get_by_text("Fait", exact=True)).to_be_visible(timeout=20_000)
        ask("Mets mes rendez-vous de demain sur mon ordinateur")
        expect(p.get_by_text("Je peux y copier une liste")).to_be_visible(timeout=20_000)   # aucun rendez-vous : rien à copier, et c'est dit
        ask("Mets mes chiffres du mois sur mon ordinateur")
        p.get_by_role("button", name="Confirmer", exact=True).click()
        expect(p.get_by_text("Fait", exact=True)).to_have_count(2, timeout=20_000)
        [written] = list((docs / "Veanio").iterdir())
        assert "Rendez-vous" in written.read_text("utf-8")
        p.get_by_role("button", name=re.compile("^Retirer ")).click()
        p.get_by_role("dialog").get_by_role("button", name="Retirer", exact=True).click()
        run.wait(timeout=40)   # son jeton ne vaut plus rien : il s'arrête de lui-même
        out = run.stdout.read()
        assert "n'est plus relié" in out and "Recherche" in Path(tmp_path / "reglages/journal.txt").read_text("utf-8")
    finally:
        run.kill()


def test_open_one_sunday(open_page):
    from datetime import date, timedelta
    p = open_page()
    me = sign_up(p)
    sunday = date.today() + timedelta(days=(6 - date.today().weekday()) % 7 + 7)
    p.goto(f"{SITE}/app/parametres?onglet=horaires")
    p.get_by_role("button", name="Ajouter", exact=True).first.click()
    p.get_by_label("Jour", exact=True).fill(sunday.isoformat())
    p.get_by_role("button", name="Enregistrer", exact=True).click()
    expect(p.get_by_text("9 h à 12 h, toute l'équipe")).to_be_visible()
    assert sql("SELECT count(*) FROM special_hours s JOIN tenant t ON t.id = s.tenant_id WHERE t.slug = %s AND s.day = %s", me["slug"], sunday)[0][0] == 1


@pytest.mark.parametrize("trade", ["Coiffure", "Coach sportif", "Bien-être", "Coaching"])
def test_play_the_day(open_page, trade):
    p = open_page()
    p.goto(f"{SITE}/demo")
    p.get_by_role("group", name="Choisissez un métier").get_by_role("button", name=trade, exact=True).click()
    forward = p.get_by_role("button", name=re.compile("^Aller à"))
    for step in ("Voir ma journée", "Laisser sonner", "Rappeler", "slot", "note", "Confirmer", "write", "Scanner la carte"):
        expect(forward).to_have_count(0)   # rien n'avance sans un geste
        if step == "slot":
            p.locator("[aria-live=polite] .grid-cols-3 > button").first.click()
        elif step == "note":
            p.get_by_text("Ajoutez une note").locator("xpath=following-sibling::div").get_by_role("button").first.click()
        elif step == "write":
            p.locator("[aria-live=polite] input[type=checkbox]").first.check()
            p.get_by_role("button", name="Préparer le message").click()
        else:
            p.get_by_role("button", name=step, exact=True).click()
        forward.click()
    expect(p.get_by_text("appel manqué, devenu un rendez-vous")).to_be_visible()
    expect(p.get_by_role("link", name="Essai gratuit", exact=True).last).to_have_attribute("href", re.compile("metier="))


def test_site_pages_and_links(open_page):
    """Tous les liens internes du site répondent, et aucune page principale ne déborde sur un petit téléphone."""
    p = open_page({"width": 360, "height": 740})
    todo, seen = ["/"], set()
    for path in ("/", "/fonctionnalites", "/demo", "/tarifs", "/secteurs", "/faq", "/guide", "/contact"):
        assert p.goto(SITE + path, wait_until="load").ok, path
        p.wait_for_timeout(400)
        assert p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0, path
        todo += p.eval_on_selector_all("a[href]", "l => l.map(a => a.getAttribute('href'))")
    for href in todo:
        u = urlparse(urljoin(SITE, href))
        if f"{u.scheme}://{u.netloc}" == SITE and u.path not in seen:
            seen.add(u.path)
            r = p.request.get(f"{SITE}{u.path}" + (f"?{u.query}" if u.query else ""))
            assert r.status < 400, f"{u.path} : {r.status}"
    assert len(seen) > 40


def test_hold_to_confirm(open_page):
    """Une suppression demande de rester appuyé : un appui court ne fait rien, le clavier reste possible."""
    p = open_page()
    p.emulate_media(reduced_motion="no-preference")
    p.goto(f"{SITE}/design-system/gestes")
    gone, box = p.get_by_role("button", name="Supprimé. Recommencer"), p.locator("#gestes [data-hold]")
    box.click()
    expect(p.locator("#gestes [data-hold=hint]")).to_be_visible()
    expect(gone).to_have_count(0)
    box.hover()
    p.mouse.down()
    p.wait_for_timeout(1100)
    expect(gone).to_be_visible()
    p.mouse.up()
    p.wait_for_timeout(150)
    expect(gone).to_be_visible()   # relâcher ne clique pas sur ce qui vient d'apparaître
    gone.click()
    box.focus()
    p.keyboard.press("Enter")
    expect(gone).to_be_visible()


def test_guided_setup_one_action_at_a_time(open_page):
    """Après l'inscription : cinq écrans, chacun avec sa seule action, et des réglages vraiment enregistrés."""
    p = open_page()
    p.goto(f"{SITE}/logiciel-rendez-vous-plombier")
    p.locator("main").get_by_role("link", name="Essai gratuit", exact=True).first.click()   # le métier suit jusqu'à l'inscription
    expect(p.get_by_text("Plombier, chauffagiste")).to_be_visible()
    me = sign_up(p, "Salon de coiffure")
    expect(p.get_by_role("heading", name="Votre page est prête")).to_be_visible()
    expect(p.get_by_role("dialog")).to_have_count(0)
    p.get_by_role("button", name="Voir ce que reçoit mon client").click()
    expect(p.get_by_text(me["company"]).first).to_be_visible()
    p.get_by_role("button", name="J'ai compris, continuer").click()
    first = p.locator("main li").first
    first.get_by_label("durée en minutes").fill("50")
    p.locator("main li").nth(1).locator("input[type=checkbox]").uncheck()
    p.get_by_role("button", name="Ce sont mes prestations").click()
    p.get_by_role("radio", name=re.compile("Lundi au dimanche")).click()
    p.get_by_role("button", name="Garder ces horaires").click()
    expect(p.get_by_role("heading", name="Envoyez votre lien")).to_be_visible()
    q = "FROM service s JOIN tenant t ON t.id = s.tenant_id WHERE t.slug = %s"
    assert sql(f"SELECT count(*) {q} AND s.duration_min = 50 AND s.is_active", me["slug"])[0][0] == 1
    assert sql(f"SELECT count(*) {q} AND NOT s.is_active", me["slug"])[0][0] == 1
    assert sql("SELECT count(*) FROM availability_rule r JOIN tenant t ON t.id = r.tenant_id WHERE t.slug = %s", me["slug"])[0][0] == 7
    p.get_by_role("button", name=re.compile("^Terminer")).click()
    p.wait_for_url("**/app")
    p.wait_for_timeout(2500)
    expect(p.get_by_role("dialog")).to_have_count(0)   # ni visite guidée ni bandeau par-dessus
    expect(p.get_by_text("Prochaine étape")).to_be_visible()


def test_demo_visitor_reaches_the_back_office(open_page):
    """La démo reste libre ; ceux qui laissent leurs coordonnées arrivent dans le back-office, prêts à être appelés."""
    p, number, name = open_page(), "06" + "".join(secrets.choice("0123456789") for _ in range(8)), f"Nadia {secrets.token_hex(3)}"
    p.goto(f"{SITE}/demo")
    expect(p.get_by_role("banner").get_by_role("link", name="Essai gratuit").first).to_be_visible()   # toujours sous le doigt
    run = p.locator("#vrai")
    run.get_by_label("Votre nom").fill(name)
    run.get_by_label("Téléphone ou e-mail").fill(number)
    run.get_by_role("button", name="Lancer la démonstration").click()
    expect(run.get_by_text("Cochez la case")).to_be_visible()                 # sans accord, rien n'est gardé
    assert sql("SELECT count(*) FROM site_contact WHERE phone = %s", number)[0][0] == 0
    run.get_by_text("J'accepte que Veanio me recontacte").click()
    run.get_by_role("button", name="Lancer la démonstration").click()
    expect(run.get_by_text("Étape 1 sur 7")).to_be_visible()
    # Un autre visiteur ne laisse rien : la démo se lance quand même.
    free = open_page()
    free.goto(f"{SITE}/demo")
    free.locator("#vrai").get_by_role("button", name="Lancer la démonstration").click()
    expect(free.get_by_text("Étape 1 sur 7")).to_be_visible()

    team = open_page()
    me = sign_up(team)
    sql("INSERT INTO staff_member (user_id, role) SELECT id, 'owner' FROM app_user WHERE email = %s", me["email"])
    team.goto(f"{SITE}/crm/contacts")
    card = team.locator("li").filter(has_text=name).last
    expect(card.get_by_role("link", name=re.compile("^Appeler"))).to_have_attribute("href", f"tel:{number}")
    card.get_by_label("Où en êtes-vous ?").select_option("contacte")
    team.get_by_role("tab", name=re.compile("En cours")).click()
    team.locator("li").filter(has_text=name).last.get_by_label("Note de l'équipe").fill("Rappeler mardi")
    team.get_by_role("button", name="Enregistrer la note").first.click()
    expect(team.get_by_text("Note enregistrée")).to_be_visible()
    assert sql("SELECT status, note FROM site_contact WHERE phone = %s", number)[0] == ("contacte", "Rappeler mardi")
    team.goto(f"{SITE}/crm/comptes")                                         # l'espace de l'équipe n'est pas un client
    expect(team.get_by_role("tab", name=re.compile("Équipe et démo"))).to_be_visible()


def test_team_writes_to_someone_on_linkedin(open_page):
    """Back-office : un profil collé, l'invitation, le message copié en ouvrant LinkedIn, puis la réponse. Rien n'est envoyé par Veanio."""
    sql("TRUNCATE linkedin_contact")
    p = open_page()
    me = sign_up(p)
    sql("INSERT INTO staff_member (user_id, role) SELECT id, 'owner' FROM app_user WHERE email = %s", me["email"])
    p.context.grant_permissions(["clipboard-read", "clipboard-write"])
    p.context.route("https://www.linkedin.com/**", lambda r: r.fulfill(body="LinkedIn"))
    p.goto(f"{SITE}/crm/linkedin")
    p.get_by_role("button", name="Coller un profil").click()
    p.get_by_label("Lien du profil").fill("https://fr.linkedin.com/in/lea-martin-exemple?utm_source=share")
    p.get_by_label("Prénom et nom").fill("Léa Martin")
    p.get_by_label("Métier").select_option("immobilier")
    p.get_by_role("button", name="Ajouter", exact=True).click()
    link = p.get_by_role("link", name="Ouvrir son profil")
    expect(link).to_have_attribute("href", "https://www.linkedin.com/in/lea-martin-exemple")
    with p.context.expect_page() as opened:                                       # LinkedIn d'abord, on note ensuite
        link.click()
    opened.value.close()
    p.get_by_role("button", name="C'est invité").click()
    expect(p.get_by_text("Léa Martin : invitation notée.")).to_be_visible()
    p.get_by_role("button", name="Annuler").click()                              # un appui de trop se rattrape
    p.get_by_role("button", name="C'est invité").click()
    p.get_by_role("tab", name=re.compile("Invités")).click()
    p.get_by_role("button", name="A accepté").click()
    p.get_by_role("tab", name=re.compile("À écrire")).click()
    p.get_by_role("button", name="Demander un avis").click()
    box = p.get_by_role("textbox", name=re.compile("^Message"))
    box.fill(box.input_value().replace("Bonjour Léa,", "Bonjour Léa, belle vitrine !"))
    with p.context.expect_page() as opened:
        p.get_by_role("link", name="Copier et ouvrir LinkedIn").click()
    assert opened.value.url == "https://www.linkedin.com/in/lea-martin-exemple"
    opened.value.close()
    copied = p.evaluate("navigator.clipboard.readText()")
    assert copied.startswith("Bonjour Léa, belle vitrine !") and "agences immobilières" in copied
    p.reload()                                                                   # le téléphone recharge souvent la page au retour
    p.get_by_role("tab", name=re.compile("À écrire")).click()
    p.get_by_role("button", name="C'est envoyé").click()
    expect(p.get_by_text("Aucun message à écrire")).to_be_visible()
    p.get_by_role("tab", name=re.compile("Suivi")).click()
    card = p.locator("li").get_by_role("button", name=re.compile("Léa Martin"))
    card.click()
    p.get_by_role("button", name="Intéressé", exact=True).click()
    expect(card.get_by_text("Intéressé")).to_be_visible()
    [(step, outcome, message)] = sql("SELECT step, outcome, message FROM linkedin_contact")
    assert (step, outcome) == ("repondu", "interesse") and message == copied.replace("\r\n", "\n")


def test_team_prepares_and_shares_a_publication(open_page, tmp_path):
    """Back-office : un texte proposé, une photo, une validation, puis le partage à la main sur le téléphone."""
    from PIL import Image
    photo = tmp_path / "salon.png"
    Image.new("RGB", (900, 1600), (242, 140, 40)).save(photo)                  # trop haute pour Instagram : recadrée
    sql("TRUNCATE social_publication, social_file, social_target")
    p = open_page()
    me = sign_up(p)
    sql("INSERT INTO staff_member (user_id, role) SELECT id, 'owner' FROM app_user WHERE email = %s", me["email"])
    p.goto(f"{SITE}/crm/reseaux")
    p.get_by_role("button", name="Nouvelle publication").click()
    sheet = p.get_by_role("dialog", name="Nouvelle publication")
    sheet.get_by_role("button", name="Programmer").click()
    expect(sheet.get_by_text("Ajoutez une vidéo ou une photo.")).to_be_visible()
    sheet.get_by_label("Choisir une vidéo ou des photos", exact=True).set_input_files(photo)
    expect(sheet.get_by_alt_text("Photo 1")).to_be_visible()
    size = sheet.get_by_alt_text("Photo 1").evaluate("i => [i.naturalWidth, i.naturalHeight]")
    assert size == [900, 1125]
    sheet.get_by_role("button", name="Proposer un texte").click()
    sheet.get_by_label("Métier").select_option("coiffure")
    sheet.get_by_role("button", name="Utiliser ce texte").click()
    expect(sheet.get_by_label("Texte de la publication")).to_have_value(re.compile("^Vous coupez, le téléphone sonne"))
    sheet.get_by_role("radio", name="Maintenant").click()
    sheet.get_by_role("button", name="Publier").click()
    p.get_by_role("dialog", name="Publier maintenant ?").get_by_role("button", name="Publier").click()
    share = p.get_by_role("dialog", name="Partager sur Instagram et TikTok")
    expect(share.get_by_role("button", name="Télécharger")).to_be_enabled()
    share.get_by_label("Lien TikTok").fill("https://www.tiktok.com/@veanio588/video/1")
    share.get_by_role("button", name="C'est en ligne sur TikTok").click()
    last = p.get_by_role("dialog", name="Partager sur Instagram")
    last.get_by_role("button", name="C'est en ligne sur Instagram").click()
    expect(last).to_be_hidden()                                                # se ferme une fois enregistrée : pas avant
    expect(p.get_by_role("link", name="Voir sur TikTok")).to_be_visible()
    assert sql("SELECT status, count(*) FROM social_target GROUP BY 1") == [("publie", 2)]
    p.goto(f"{SITE}/crm/marketing")                                            # le calendrier suit tout seul
    expect(p.get_by_role("heading", name="Publié")).to_be_visible()


def test_team_turns_a_viral_video_into_our_own(open_page):
    """Back-office : dix vidéos repérées, notre version dans le bon métier, vers le calendrier puis vers la publication."""
    sql("DELETE FROM pilot_content")
    p = open_page()
    me = sign_up(p)
    sql("INSERT INTO staff_member (user_id, role) SELECT id, 'owner' FROM app_user WHERE email = %s", me["email"])
    p.goto(f"{SITE}/crm/reseaux")
    block = p.get_by_role("region", name="Vidéos qui marchent")
    expect(block.get_by_role("button", name="Notre version")).to_have_count(5)
    block.get_by_role("button", name="Voir les 10 vidéos").click()
    expect(block.get_by_role("button", name="Notre version")).to_have_count(10)
    block.get_by_role("button", name="Notre version").first.click()
    sheet = p.get_by_role("dialog", name="Le client en retard")
    sheet.get_by_label("Métier").select_option("garage")
    expect(sheet.get_by_text("Le garagiste est à l")).to_be_visible()
    sheet.get_by_role("button", name="Calendrier").click()
    expect(p.get_by_text("Ajoutée au calendrier marketing")).to_be_visible()
    assert sql("SELECT status, channel FROM pilot_content") == [("a_faire", "tiktok")]
    # Depuis le calendrier : seul le texte de la publication est repris, pas le plan de tournage.
    p.goto(f"{SITE}/crm/marketing")
    p.get_by_role("button", name=re.compile("Le client en retard")).first.click()
    p.get_by_role("button", name="Préparer la vidéo et le texte").click()
    text = p.get_by_role("dialog", name="Nouvelle publication").get_by_label("Texte de la publication")
    expect(text).to_have_value(re.compile("^Il avait pourtant reçu le rappel"))
    # Directement depuis l'idée.
    p.goto(f"{SITE}/crm/reseaux")
    p.get_by_role("button", name="Notre version").nth(1).click()
    p.get_by_role("button", name="Préparer", exact=True).click()
    expect(p.get_by_role("dialog", name="Nouvelle publication").get_by_label("Texte de la publication")).to_have_value(re.compile(r"Commentez «\sVeanio\s»"))


def test_team_gives_a_pdf_or_a_screenshot_of_the_figures(open_page, tmp_path):
    """Back-office : les statistiques Instagram en PDF ou en capture remplissent les cases, dans le navigateur, sans rien envoyer."""
    from PIL import Image, ImageDraw, ImageFont
    lines = [(40, 740, 14, "@veanio35"), (40, 722, 10, "31 followers"), (300, 740, 14, "27 nov. - 27 dec. 2026"), (40, 640, 10, "Vues de reel"), (40, 590, 44, "7,1 K"),
             (300, 640, 10, "Spectateurs"), (300, 590, 44, "5,9 K"), (40, 540, 10, "J'aime"), (40, 510, 28, "156"), (160, 540, 10, "Commentaires"), (160, 510, 28, "4"), (400, 540, 10, "Partages"), (400, 510, 28, "71")]
    text = "".join(f"BT /F {s} Tf {x} {y} Td ({t}) Tj ET\n" for x, y, s, t in lines)
    parts = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>",
             f"<</Length {len(text)}>>stream\n{text}endstream", "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    (tmp_path / "stats.pdf").write_text("%PDF-1.4\n" + "".join(f"{i} 0 obj{o}endobj\n" for i, o in enumerate(parts, 1)) + "trailer<</Root 1 0 R>>\n%%EOF", encoding="latin-1")
    im = Image.new("RGB", (1080, 1300), "#000")                                 # capture en mode sombre
    d, font = ImageDraw.Draw(im), ImageFont.load_default(44)
    d.text((60, 60), "7 derniers jours", font=font, fill="#fff")
    for i, (a, b) in enumerate([("Vues", "2 480"), ("Followers", "35"), ("J'aime", "93"), ("Partages", "28")]):
        d.text((60, 220 + i * 160), a, font=font, fill="#fff")
        d.text((900 - d.textlength(b, font=font), 220 + i * 160), b, font=font, fill="#fff")
    im.save(tmp_path / "capture.png")
    sql("TRUNCATE social_day")
    p = open_page()
    me = sign_up(p)
    sql("INSERT INTO staff_member (user_id, role) SELECT id, 'owner' FROM app_user WHERE email = %s", me["email"])
    p.goto(f"{SITE}/crm/reseaux")
    outside = []
    p.on("request", lambda r: outside.append(r.url) if r.method != "GET" or not r.url.startswith((SITE, "blob:", "data:")) else None)
    p.get_by_role("button", name="Saisir les chiffres").first.click()
    sheet = p.get_by_role("dialog", name="Chiffres Instagram")
    sheet.get_by_label("Donner une capture ou un PDF").set_input_files(tmp_path / "stats.pdf")
    expect(sheet.get_by_text("5 chiffres lus.")).to_be_visible(timeout=30_000)
    read = lambda: [sheet.get_by_label(x).input_value() for x in ("Du", "Au", "Abonnés", "Vues", "J'aime", "Commentaires", "Partages")]   # noqa: E731
    assert read() == ["2026-11-27", "2026-12-27", "31", "7100", "156", "4", "71"]
    sheet.get_by_label("Donner une capture ou un PDF").set_input_files(tmp_path / "capture.png")
    expect(sheet.get_by_text("4 chiffres lus.")).to_be_visible(timeout=60_000)
    assert read()[2:] == ["35", "2480", "93", "", "28"]
    assert not outside, outside                                                 # rien n'est parti avant d'enregistrer
    sheet.get_by_role("button", name="Enregistrer").click()
    expect(p.get_by_text("Chiffres enregistrés")).to_be_visible()
    assert sql("SELECT count(*), sum(views), max(followers) FROM social_day WHERE network = 'instagram'") == [(7, 2480, 35)]
    expect(p.get_by_text("répartis à parts égales")).to_be_visible()


def test_client_prepares_his_instagram(open_page, tmp_path):
    """Espace client : une semaine d'idées en une touche, un texte à compléter, une photo, puis le partage à la main et le lien de la bio."""
    from PIL import Image
    photo = tmp_path / "coupe.png"
    Image.new("RGB", (900, 1200), (242, 140, 40)).save(photo)
    sql("TRUNCATE insta_publication, insta_file, insta_account")
    p = open_page()
    sign_up(p)
    p.goto(f"{SITE}/app/instagram")
    expect(p.get_by_role("button", name="Relier Muse")).to_be_visible()
    p.get_by_role("button", name="Préparer ma semaine").click()
    week = p.get_by_role("dialog", name="Préparer ma semaine")
    expect(week.get_by_role("listitem")).to_have_count(3)
    week.get_by_role("button", name="Ajouter à mes brouillons").click()
    expect(p.get_by_role("button", name="Continuer")).to_have_count(3)
    assert sql("SELECT count(*), count(brief), count(scheduled_at) FROM insta_publication WHERE status = 'brouillon'") == [(3, 3, 3)]
    # Une idée à compléter : elle ne part pas tant qu'il reste un passage entre crochets.
    p.get_by_role("tab", name="Idées").click()
    p.get_by_role("button", name=re.compile("La question qu'on vous pose")).click()
    p.get_by_role("dialog", name="La question qu'on vous pose").get_by_role("button", name="Préparer").click()
    sheet = p.get_by_role("dialog", name="Nouvelle publication")
    expect(sheet.get_by_text("Ce qu'il faut filmer")).to_be_visible()
    sheet.get_by_label("Choisir une vidéo ou des photos", exact=True).set_input_files(photo)
    expect(sheet.get_by_alt_text("Photo 1")).to_be_visible()
    sheet.get_by_role("radio", name="Maintenant").click()
    sheet.get_by_role("button", name="Publier").click()
    expect(sheet.get_by_text("Il reste un passage à compléter entre crochets.").first).to_be_visible()
    sheet.get_by_label("Texte de la publication").fill("Tous les combien faut-il venir ?\n\nMa réponse : tous les deux mois.")
    sheet.get_by_role("button", name="Publier").click()
    p.get_by_role("dialog", name="Publier maintenant ?").get_by_role("button", name="Publier").click()
    share = p.get_by_role("dialog", name="Partager sur Instagram")
    expect(share.get_by_role("button", name="Télécharger")).to_be_enabled()
    share.get_by_role("button", name="C'est en ligne sur Instagram").click()
    expect(p.get_by_role("heading", name="En ligne", exact=True)).to_be_visible()
    assert sql("SELECT mode, status FROM insta_publication WHERE published_at IS NOT NULL") == [("manuel", "publie")]
    p.get_by_role("tab", name="Résultats").click()
    expect(p.get_by_text("utm_source=instagram")).to_be_visible()


def test_client_links_muse(open_page, tmp_path):
    """Espace client : relier Muse en deux copier-coller, puis Muse publie ce qui est validé. Le site relaie bien ses demandes."""
    import httpx
    from PIL import Image
    photo = tmp_path / "coupe.png"
    Image.new("RGB", (900, 1200), (242, 140, 40)).save(photo)
    sql("TRUNCATE insta_publication, insta_file, insta_account")
    p = open_page()
    sign_up(p)
    p.goto(f"{SITE}/app/instagram")
    with p.expect_response(lambda r: r.url.endswith("/api/instagram/muse") and r.request.method == "POST") as made:
        p.get_by_role("button", name="Relier Muse").click()
    key = made.value.json()["key"]
    sheet = p.get_by_role("dialog", name="Relier Muse")
    expect(sheet.get_by_text("Ajoute un connecteur personnalisé nommé Veanio")).to_be_visible()
    expect(sheet.get_by_text(key)).to_have_count(0)      # jamais affichée, seulement copiée

    def muse(name, **args):
        r = httpx.post(f"{SITE}/api/mcp", headers={"Authorization": f"Bearer {key}", "Accept": "application/json, text/event-stream"},
                       json={"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}})
        assert r.status_code == 200, r.text
        return r.json()["result"]["structuredContent"]

    assert muse("publications_a_publier") == {"a_publier": [], "a_venir": []}
    expect(sheet.get_by_text("Muse est relié à Veanio.")).to_be_visible(timeout=15_000)
    sheet.get_by_role("button", name="Terminé").click()
    expect(p.get_by_text("Dernier passage le")).to_be_visible()
    p.get_by_role("button", name="Nouvelle publication").click()
    sheet = p.get_by_role("dialog", name="Nouvelle publication")
    sheet.get_by_label("Choisir une vidéo ou des photos", exact=True).set_input_files(photo)
    expect(sheet.get_by_alt_text("Photo 1")).to_be_visible()
    sheet.get_by_label("Texte de la publication").fill("Avant, après.")
    sheet.get_by_role("radio", name="Maintenant").click()
    sheet.get_by_role("button", name="Publier").click()
    p.get_by_role("dialog", name="Publier maintenant ?").get_by_role("button", name="Publier").click()
    expect(p.get_by_role("dialog", name="Partager sur Instagram")).to_be_visible()
    todo = muse("publications_a_publier")["a_publier"]
    assert [x["texte"] for x in todo] == ["Avant, après."]
    assert muse("commencer_publication", id=todo[0]["id"])["fichiers"][0]["format"] == "image/jpeg"
    p.reload()
    expect(p.get_by_text("Confiée à Muse le")).to_be_visible()
    muse("marquer_publiee", id=todo[0]["id"], lien="https://www.instagram.com/p/abc/")
    p.reload()
    expect(p.get_by_role("link", name="Voir sur Instagram")).to_have_attribute("href", "https://www.instagram.com/p/abc/")
    p.get_by_role("button", name="Retirer l'accès").click()
    p.get_by_role("dialog", name="Retirer l'accès de Muse ?").get_by_role("button", name="Retirer").click()
    expect(p.get_by_role("button", name="Relier Muse")).to_be_visible()
    assert httpx.post(f"{SITE}/api/mcp", headers={"Authorization": f"Bearer {key}"}, json={}).status_code == 401


def test_stock_goes_down_after_a_visit_and_is_ordered_again(open_page):
    """Un produit, la quantité par prestation, un rendez-vous terminé : le stock baisse, l'alerte apparaît, la commande est suivie puis reçue."""
    p = open_page()
    me = sign_up(p)
    tenant, service, name = sql("SELECT t.id, s.id, s.name FROM tenant t JOIN service s ON s.tenant_id = t.id JOIN membership m ON m.tenant_id = t.id JOIN app_user u ON u.id = m.user_id WHERE u.email = %s ORDER BY s.created_at LIMIT 1", me["email"])[0]
    p.goto(f"{SITE}/app/stock")
    p.get_by_role("button", name="Ajouter un produit").click()
    form = p.get_by_role("dialog", name="Nouveau produit")
    form.get_by_label("Nom du produit").fill("Coloration 60 ml")
    form.get_by_label("Contenu : 1 tube =").fill("60")
    form.get_by_label("En stock aujourd'hui").fill("2,5")
    form.get_by_label("M'alerter à").fill("2")
    form.get_by_label("Stock voulu").fill("6")
    form.get_by_label(name, exact=False).first.fill("45")
    form.get_by_role("button", name="Ajouter un fournisseur").click()
    form.get_by_label("Fournisseur", exact=True).fill("Grossiste")
    form.get_by_label("Prix (€)").fill("8,90")
    form.get_by_role("button", name="Enregistrer").click()
    expect(p.get_by_text("Produit ajouté")).to_be_visible()
    row = p.get_by_role("button", name="Coloration 60 ml")
    expect(row).to_contain_text("2,5 tubes (150 ml)")
    sql("UPDATE stock_use SET since = now() - interval '1 day' WHERE tenant_id = %s", tenant)
    sql("INSERT INTO booking (tenant_id, service_id, resource_id, starts_at, ends_at, time_range, status) SELECT %s, %s, id, now() - interval '2 hours', now() - interval '1 hour',"
        " tstzrange(now() - interval '2 hours', now() - interval '1 hour'), 'confirmed' FROM resource WHERE tenant_id = %s LIMIT 1", tenant, service, tenant)
    sql("SELECT stock_settle()")
    p.reload()
    expect(row).to_contain_text("Stock bas")
    row.click()
    sheet = p.get_by_role("dialog", name="Coloration 60 ml")
    expect(sheet.get_by_text("−45 ml")).to_be_visible()
    sheet.get_by_role("button", name="Utilisé").click()
    sheet.get_by_label("Quantité utilisée, hors rendez-vous").fill("5")
    sheet.get_by_role("button", name="Enregistrer").click()
    expect(sheet.get_by_text("100 ml").first).to_be_visible()
    sheet.get_by_role("button", name="Fermer").click()
    p.get_by_role("tab", name="À commander").click()
    expect(p.get_by_label("Quantité de Coloration 60 ml")).to_have_text("5")      # 360 ml voulus, 100 restants : cinq tubes
    p.get_by_role("button", name="J'ai commandé").click()
    expect(p.get_by_text("En attente")).to_be_visible()
    p.get_by_role("button", name="J'ai reçu").click()
    p.get_by_role("dialog").get_by_label("Coloration 60 ml").fill("4")
    p.get_by_role("button", name="Ajouter au stock").click()
    expect(p.get_by_text("4 reçus sur 5")).to_be_visible()
    p.get_by_role("tab", name="Produits").click()
    expect(row).to_contain_text("(340 ml)")
    p.get_by_role("tab", name="Prestations").click()
    expect(p.get_by_role("button", name=name)).to_contain_text("6,68 €")          # 45 ml d'un tube de 60 ml à 8,90 €


def test_a_promotion_can_be_deleted(open_page):
    """Un bouton placé dans un formulaire fait son action, sans enregistrer le formulaire à la place."""
    p = open_page()
    sign_up(p)
    assert p.request.post(f"{SITE}/api/promotions", data={"name": "Offre de Noël", "kind": "percent", "value": 20, "all_services": True}, headers={"Origin": SITE}).status == 201
    p.goto(f"{SITE}/app/promotions")
    p.get_by_role("button", name="Modifier").click()
    p.get_by_role("button", name="Supprimer cette promotion").click()
    p.get_by_role("button", name="Supprimer", exact=True).click()
    expect(p.get_by_text("Aucune promotion pour le moment")).to_be_visible()


def test_team_follows_the_ai_credit(open_page):
    """Back-office : le solde noté baisse à chaque dépense, l'alerte de crédit bas apparaît, et le tableau de bord le rappelle."""
    sql("TRUNCATE ai_spend")
    sql("DELETE FROM pilot_setting WHERE key = 'ia_credit'")
    p = open_page()
    me = sign_up(p)
    sql("INSERT INTO staff_member (user_id, role) SELECT id, 'owner' FROM app_user WHERE email = %s", me["email"])
    p.goto(f"{SITE}/crm/ia")
    expect(p.get_by_role("heading", name="Coût de l'IA")).to_be_visible()

    def spend(cost: float, days: int = 0, questions: int = 10, model: str = "claude:claude-haiku-5-5"):
        sql("INSERT INTO ai_spend (day, model, questions, tokens_in, tokens_out, cost_usd, last_ok_at) VALUES ((now() AT TIME ZONE 'Europe/Paris')::date - %s, %s, %s, 50000, 4000, %s, now())"
            " ON CONFLICT (day, model) DO UPDATE SET cost_usd = ai_spend.cost_usd + excluded.cost_usd, questions = ai_spend.questions + excluded.questions", days, model, questions, cost)
    for i in range(12):
        spend(0.02 + 0.013 * (i % 4), days=i)
    spend(0.11, model="claude:claude-sonnet-5-6", questions=3)
    p.reload()
    expect(p.get_by_text("Solde à noter")).to_be_visible()
    expect(p.get_by_role("link", name="Voir mon solde Claude")).to_have_attribute("href", "https://platform.claude.com/spending/billing")
    p.get_by_role("button", name="Noter mon solde").click()
    p.get_by_role("button", name="Enregistrer").click()
    expect(p.get_by_text("Notez le solde affiché sur votre compte.")).to_be_visible()
    p.get_by_label("Solde affiché maintenant ($)").fill("5,00")
    p.get_by_role("button", name="Enregistrer").click()
    expect(p.get_by_text("Tout va bien")).to_be_visible()
    gauge = p.get_by_role("meter", name="Crédit Claude restant")
    expect(gauge).to_have_attribute("aria-valuetext", "5,00 $ sur 5,00 $")                 # le solde noté contient déjà les dépenses d'avant
    spend(4.25)
    p.reload()
    expect(gauge).to_have_attribute("aria-valuetext", "0,75 $ sur 5,00 $")
    expect(p.get_by_text("Bientôt épuisé")).to_be_visible()
    expect(p.get_by_text("Claude Sonnet 5.6")).to_be_visible()
    p.get_by_role("button", name="Tableau").click()
    expect(p.get_by_role("columnheader", name="Jour")).to_be_visible()
    p.goto(f"{SITE}/crm")
    p.get_by_role("link", name=re.compile("Crédit bientôt épuisé")).click()
    expect(p.get_by_role("heading", name="Coût de l'IA")).to_be_visible()
    sql("UPDATE ai_spend SET last_refused_at = now(), last_refusal = 'espace'")            # une clé à corriger : l'écran dit laquelle et comment
    p.reload()
    expect(p.get_by_text(re.compile("La clé n'est liée à aucun espace de travail"))).to_be_visible()
    expect(gauge).to_be_visible()
    sql("UPDATE ai_spend SET last_refused_at = now(), last_refusal = 'credit'")            # le fournisseur refuse : son avis passe avant notre calcul
    p.reload()
    expect(p.get_by_text("Claude a refusé une question")).to_be_visible()
    expect(gauge).to_have_count(0)
    p.get_by_role("button", name="Mettre à jour le solde").click()
    p.get_by_label("Solde affiché maintenant ($)").fill("20")
    p.get_by_role("button", name="Enregistrer").click()
    expect(gauge).to_have_attribute("aria-valuetext", "20,00 $ sur 20,00 $")


def test_a_quote_and_a_plan_by_talking(open_page):
    """On parle, le document se fait : tarifs dictés, devis calculé avec les mesures, photo, plan coté."""
    from PIL import Image
    p = open_page()
    sign_up(p)
    p.goto(f"{SITE}/app/assistant")

    def say(text: str) -> None:
        p.get_by_label("Votre demande").fill(text)
        p.get_by_role("button", name="Envoyer", exact=True).click()
        expect(p.get_by_text("Je regarde…")).to_have_count(0, timeout=20_000)
    say("Carrelage au sol 45 € du m², peinture des murs 18 € du m²")
    expect(p.get_by_text("2 tarifs enregistrés")).to_be_visible()
    say("Devis pour Claire Morel, cuisine 4 m sur 3 m, carrelage au sol et peinture des murs")
    expect(p.get_by_text("Il me manque la hauteur sous plafond")).to_be_visible()
    say("2 m 50")
    card = p.get_by_role("article", name=re.compile("^Devis D"))
    expect(card).to_contain_text("12 m²")
    expect(card).to_contain_text("35 m²")                                  # 14 m de tour × 2,50 m
    expect(card).to_contain_text(re.compile(r"1\s287,00"))                 # (540 + 630) + 10 % de TVA
    pdf = p.request.get(SITE + card.get_by_role("link", name="PDF").get_attribute("href"))
    assert pdf.ok and pdf.body().startswith(b"%PDF-")
    photo = io.BytesIO()
    Image.new("RGB", (1200, 900), (200, 190, 180)).save(photo, "JPEG")
    p.get_by_label("Photo du lieu").set_input_files({"name": "mur.jpg", "mimeType": "image/jpeg", "buffer": photo.getvalue()})
    expect(p.get_by_alt_text("Photo à envoyer")).to_be_visible()
    say("Dessine le plan de ce mur : mur de 4 m, hauteur 2,50 ; évier de 80 à 60 cm de la gauche, lave-vaisselle à droite de l'évier")
    plan = p.get_by_role("article", name="Plan")
    expect(plan.get_by_role("img", name=re.compile("Vue de face"))).to_be_visible()
    plan.get_by_role("tab", name="Dessus").click()
    img = plan.get_by_role("img", name=re.compile("Vue de dessus"))
    expect(img).to_be_visible()
    assert img.evaluate("(i) => i.decode().then(() => i.naturalWidth > 0)")
    plan.get_by_role("link", name="Ouvrir").click()
    expect(p.get_by_alt_text("Photo du lieu")).to_be_visible()
    p.get_by_role("button", name="Corriger les mesures").click()
    p.get_by_label("À, en mm").first.fill("3900")
    p.get_by_role("button", name="Redessiner").click()
    expect(p.get_by_text(re.compile("dépasse de"))).to_be_visible()        # ce qui ne rentre pas est refusé, et dit
    p.get_by_role("button", name="Annuler").click()
    p.get_by_role("button", name="Déplacer ou ajouter au doigt").click()   # la vue de dessus se modifie comme dans l'Atelier
    sink, wash = (p.get_by_role("button", name=re.compile(n)) for n in ("^Évier, repère", "^Lave-vaisselle, repère"))
    expect(sink).to_have_accessible_name("Évier, repère 1, à 600 mm de la gauche")
    box = sink.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x - box["width"] * 0.72, y, steps=6)                      # 58 cm vers la gauche : il se colle au mur
    p.mouse.up()
    expect(sink).to_have_accessible_name("Évier, repère 1, à 0 mm de la gauche")
    expect(wash).to_have_accessible_name("Lave-vaisselle, repère 2, à 1400 mm de la gauche")   # le voisin ne bouge pas
    p.get_by_label("Ajouter un élément").select_option("Tiroirs")
    expect(p.get_by_role("button", name="Tiroirs, repère 2, à 800 mm de la gauche")).to_be_visible()   # dans la première place libre
    p.get_by_role("button", name="Annuler").click()
    p.get_by_role("button", name="Annuler").click()
    expect(sink).to_have_accessible_name("Évier, repère 1, à 600 mm de la gauche")


def test_veanio_creates_the_page(open_page):
    """Studio : une phrase suffit, un appui sur l'aperçu ouvre le bon réglage, et rien n'est en ligne avant « Enregistrer »."""
    p = open_page(DESK)
    me = sign_up(p)
    public = lambda: p.request.get(f"{SITE}/api/public/{me['slug']}").json()   # noqa: E731
    assert public()["branding"]["page"].get("auto")
    p.goto(f"{SITE}/r/{me['slug']}")
    assert p.locator(".pp").get_attribute("data-template") == "nuit"   # la page de base

    # Demandée à l'assistant : le studio s'ouvre et compose, sans IA puisqu'elle n'est pas activée.
    p.goto(f"{SITE}/app/assistant")
    r = p.request.post(f"{SITE}/api/assistant/ask", data={"turns": [{"role": "user", "text": "Crée ma page, sombre et chic"}]}, headers={"Origin": SITE}).json()
    assert r["go"].startswith("/app/ma-page/studio?idee=")
    p.goto(SITE + r["go"])
    expect(p.get_by_text("Voici votre page")).to_be_visible()
    page = p.frame_locator("iframe[title='Aperçu de votre page']")
    expect(page.locator(".pp[data-template=libre][data-dark]")).to_be_visible()
    expect(page.get_by_text("Comment ça se passe")).to_be_visible()
    assert public()["branding"]["page"].get("auto")   # rien n'est publié

    # Une page rendue par l'IA : disposition libre et textes, repris tels quels dans l'aperçu.
    design = {"template": "libre", "palette": "aube", "font": "couture", "colors": {"bg": "#f3e9dd", "ink": "#2a1a12", "brand": "#8c3b1e", "accent": "#d99a4e"}, "hero": {"place": "centre", "height": "moyen", "title": "geant", "media": "aucun", "tone": "marque", "over": "Prenez le temps", "plaques": False},
              "blocks": [{"id": "v1", "kind": "citation", "text": "On parle d'abord, on coupe ensuite.", "items": []}], "sections": [{"key": "bloc_v1", "on": True, "tone": "accent", "head": "centre"}, {"key": "reservation", "on": True}, {"key": "prestations", "on": True, "list": "grand"}]}
    p.route("**/api/settings/page/create", lambda x: x.fulfill(json={"design": design, "tagline": "Un salon calme", "idea": "Une page couleur terre.", "steps": ["Votre nom en géant"], "dropped": 1, "ai": {"name": "essai", "place": "essai"}, "why": None}))
    p.get_by_label("Ce que vous voulez").fill("Chaleureux")
    p.get_by_role("button", name="Créer ma page").click()
    expect(p.get_by_text("Une page couleur terre.")).to_be_visible()
    expect(p.get_by_text("J'ai retiré ce que je ne pouvais pas vérifier")).to_be_visible()
    expect(page.get_by_text("On parle d'abord, on coupe ensuite.")).to_be_visible()
    # Toucher l'aperçu ouvre le réglage de cette partie.
    page.get_by_text("On parle d'abord, on coupe ensuite.").click()
    box = p.get_by_label("Votre phrase")
    expect(box).to_have_value("On parle d'abord, on coupe ensuite.")
    box.fill("On prend le temps.")
    expect(page.get_by_text("On prend le temps.")).to_be_visible()
    # Comparer avec la page en ligne, puis enregistrer.
    p.get_by_role("button", name="Voir la page en ligne").click()
    expect(page.locator(".pp[data-template=nuit]")).to_be_visible()
    p.get_by_role("button", name="Voir la page en ligne").click()
    p.get_by_role("button", name="Enregistrer").click()
    expect(p.get_by_text("Votre page est en ligne.")).to_be_visible()
    got = public()
    assert got["branding"]["page"]["template"] == "libre" and got["branding"]["page"]["blocks"][0]["text"] == "On prend le temps." and got["profile"]["tagline"] == "Un salon calme"
    p.goto(f"{SITE}/r/{me['slug']}")
    expect(p.get_by_text("On prend le temps.")).to_be_visible()
    expect(p.get_by_text("Prenez le temps")).to_be_visible()
