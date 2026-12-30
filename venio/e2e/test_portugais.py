"""Version portugaise : un professionnel s'inscrit, un client réserve, déplace et annule, sans rencontrer un mot de français.

Mêmes conditions que test_parcours.py : le site (port 3000) et l'API de test (port 8000) doivent tourner.
"""
import json
import re
import secrets
from pathlib import Path
from urllib.parse import urljoin

import pytest
from playwright.sync_api import Page, expect
from test_parcours import PASSWORD, PHONE, SITE, pick_slot, sql

PATHS = json.loads((Path(__file__).resolve().parents[1] / "web" / "src" / "langues" / "pt" / "pages.json").read_text(encoding="utf-8"))["chemins"]
FRENCH = re.compile(r"\b(vous|votre|vos|nous|notre|avec|pour|les|des|du|est|sont|dans|sur|aux|faut|quel|quelle|quels|rendez-vous|créneaux?|prestations?|appels?|retour|suivant|jours?|heures?|mois)\b", re.I)


def no_french(page: Page, where: str) -> None:
    """Textes affichés, mais aussi ceux des lecteurs d'écran, des champs et des images."""
    seen = page.evaluate("""() => { const out = [document.title];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) { const p = walk.currentNode.parentElement; if (!p.closest('script,style,noscript,[lang="fr"]')) out.push(walk.currentNode.textContent); }
      for (const e of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]')) if (!e.closest('[lang="fr"]')) for (const a of ['aria-label','placeholder','title','alt']) if (e.getAttribute(a)) out.push(e.getAttribute(a));
      return out }""")
    left = sorted({t.strip() for t in seen if FRENCH.search(t)})
    assert not left, f"{where} : textes restés en français : {left}"


@pytest.mark.parametrize("path", sorted(PATHS.values()))
def test_page_is_entirely_portuguese(open_page, path):
    p = open_page()
    p.goto(SITE + path)
    p.wait_for_load_state("networkidle")
    no_french(p, path)
    assert p.evaluate("document.documentElement.lang") == "pt-PT"
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{path} déborde en largeur sur téléphone"


def sign_up_pt(page: Page, trade: str = "Cabeleireiro") -> str:
    page.goto(f"{SITE}/pt/criar-conta")
    page.get_by_role("button", name=trade).first.click()
    page.get_by_label("Nome da empresa").fill(f"Salão {secrets.token_hex(3)}")
    page.get_by_label("O seu nome").fill("Beatriz Almeida")
    page.get_by_role("button", name="Continuar").click()
    page.get_by_label("E-mail profissional").fill(f"{secrets.token_hex(5)}@venio-tests.fr")
    page.get_by_label("Palavra-passe", exact=True).fill(PASSWORD)
    page.locator("input[type=checkbox]").first.check()
    page.get_by_role("button", name="Criar o meu espaço").click()
    page.wait_for_url("**/app**")
    return page.request.get(f"{SITE}/api/auth/me").json()["tenant"]["slug"]


def test_portuguese_booking_from_start_to_finish(open_page):
    pro, visitor = open_page(PHONE), open_page()
    slug = sign_up_pt(pro)
    visitor.goto(f"{SITE}/r/{slug}")                         # l'adresse courte mène à la page portugaise
    visitor.wait_for_url(f"**/pt/r/{slug}")
    no_french(visitor, "page de réservation")
    visitor.locator('[data-sec="prestations"] button').first.click()
    days = visitor.locator("#reserver [role=tablist] button")
    for _ in range(10):
        visitor.wait_for_timeout(700)
        no_french(visitor, "questions")
        if days.count():
            break
        skip, choice = visitor.get_by_text("Saltar esta pergunta"), visitor.locator("#reserver .grid.grid-cols-2.gap-3 > button")
        (skip if skip.count() else choice).first.click()
    pick_slot(visitor)
    visitor.get_by_label("Nome próprio").fill("Inês")
    visitor.get_by_label("E-mail").fill(f"{secrets.token_hex(4)}@exemplo.pt")
    visitor.get_by_label("Telefone").fill("912 345 678")
    visitor.locator("#reserver input[type=checkbox]").last.check()
    no_french(visitor, "coordonnées")
    visitor.get_by_role("button", name="Verificar o meu pedido").click()
    no_french(visitor, "récapitulatif")
    visitor.get_by_role("button", name="Confirmar a marcação").click()
    expect(visitor.get_by_role("heading", name=re.compile("confirmada", re.I)).first).to_be_visible()
    no_french(visitor, "confirmation")

    query = "SELECT b.starts_at FROM booking b JOIN tenant t ON t.id = b.tenant_id WHERE t.slug = %s AND b.status = 'confirmed'"
    before = sql(query, slug)[0][0]
    link = visitor.get_by_role("link", name="Reagendar ou cancelar").get_attribute("href")
    assert f"/pt/r/{slug}/rdv/" in link
    visitor.goto(urljoin(SITE, link))
    no_french(visitor, "gestion du rendez-vous")
    visitor.get_by_role("button", name="Reagendar", exact=True).click()
    pick_slot(visitor, "main", 1)
    expect(visitor.get_by_role("button", name="Reagendar", exact=True)).to_be_visible()
    assert sql(query, slug)[0][0] != before
    visitor.get_by_role("button", name="Cancelar", exact=True).click()
    visitor.get_by_role("button", name="Sim, cancelar").click()
    expect(visitor.get_by_text(re.compile("cancelada", re.I)).first).to_be_visible()
    no_french(visitor, "annulation")
    assert not sql(query, slug)


def test_visitor_chooses_the_language(open_page):
    p = open_page()
    p.goto(f"{SITE}/tarifs")
    p.get_by_role("link", name="Ver em português").first.click()
    p.wait_for_url("**/pt/precos")
    p.get_by_role("link", name="Voir en français").first.click()
    p.wait_for_url("**/tarifs")
    assert p.evaluate("document.documentElement.lang") == "fr"


SPACE = ["/app", "/app/agenda", "/app/dossiers", "/app/clients", "/app/appels", "/app/messages", "/app/envois", "/app/promotions", "/app/fidelite", "/app/stock", "/app/employes",
         "/app/etablissements", "/app/parcours", "/app/ma-page", "/app/avis", "/app/parrainage", "/app/profil", "/app/parametres", "/app/abonnement", "/app/contact", "/m", "/m/agenda", "/m/demandes", "/m/clients", "/m/menu"]


def test_professional_space_is_entirely_portuguese(open_page):
    p = open_page(PHONE)
    slug = sign_up_pt(p)
    head = {"X-Veanio-Langue": "pt", "Origin": SITE}
    card = p.request.post(f"{SITE}/api/loyalty/cards", data={"first_name": "Rita", "last_name": "Melo", "phone": "914 222 333", "email": "rita@exemplo.pt", "sms_consent": False}, headers=head)
    assert card.ok, card.text()
    for path in SPACE:
        p.goto(SITE + path)
        p.wait_for_load_state("networkidle")
        p.wait_for_timeout(400)
        no_french(p, path)
        assert p.evaluate("document.documentElement.lang") == "pt-PT", path
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{path} déborde en largeur sur téléphone"
    # Pas encore proposés en portugais : retour à l'accueil de l'espace.
    p.goto(f"{SITE}/app/assistant")
    p.wait_for_url(re.compile(r"/app/?$"))
    for path in (card.json()["url"], f"{SITE}/pt/fidelite/inscription?slug={slug}", f"{SITE}/pt/cartes"):
        p.goto(path)
        p.wait_for_load_state("networkidle")
        no_french(p, path)


def test_language_of_the_space_can_be_changed(open_page):
    p = open_page()
    sign_up_pt(p)
    p.goto(f"{SITE}/app/profil")
    p.get_by_label("Idioma dos ecrãs").select_option("fr")
    expect(p.get_by_label("Langue des écrans")).to_be_visible()
    assert p.evaluate("document.documentElement.lang") == "fr"
    p.goto(f"{SITE}/app")
    p.wait_for_load_state("networkidle")
    assert p.evaluate("document.documentElement.lang") == "fr"
    assert p.request.get(f"{SITE}/api/auth/me").json()["tenant"]["language"] == "pt"      # les clients, eux, gardent le portugais
    p.goto(f"{SITE}/app/profil")
    p.get_by_label("Langue des écrans").select_option("pt")
    expect(p.get_by_label("Idioma dos ecrãs")).to_be_visible()


def test_opening_the_space_without_a_cookie_follows_the_company(open_page):
    p = open_page()
    sign_up_pt(p)
    p.context.clear_cookies(name="veanio_langue")
    p.goto(f"{SITE}/app")
    expect(p.locator("html")).to_have_attribute("lang", "pt-PT")
