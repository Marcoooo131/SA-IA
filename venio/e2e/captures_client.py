"""Captures de ce que voient les clients d'une entreprise : sa page, la réservation, le lien du SMS. Pour le site et le guide, dans des entreprises fictives.

    VENIO_TEST_ADMIN_URL=… python venio/e2e/server.py &  (cd venio/web && npm run build && npm start) &
    VENIO_TEST_ADMIN_URL=… python venio/e2e/captures_client.py [nom…]      puis  cd venio/web && npm run images
"""
import re
import secrets
from datetime import timedelta

import psycopg
from captures_espace import ARGS, JOUR, SITE, Studio
from playwright.sync_api import sync_playwright
from server import url

HAUT = "(y)=>{const e=document.querySelector('#reserver');scrollTo({top:e.getBoundingClientRect().top+scrollY-(y||14),behavior:'instant'})}"


class Client(Studio):
    """Le même outil, dans une entreprise d'un autre métier : `t` est le téléphone d'un client."""

    def __init__(self, pw, metier, nom, accroche, atouts, prix):
        self.metier, self.fiche = metier, (nom, accroche, atouts, prix)
        super().__init__(pw)
        self.tel = self.contexte(390, 844, mobile=True)   # un visiteur, pas le professionnel connecté
        self.t = self.tel.new_page()
        self.t.set_default_timeout(15000)

    def ouvrir(self):
        nom, accroche, atouts, prix = self.fiche
        self.p.goto(f"{SITE}/connexion")
        self.api("POST", "/demo/start", {"vertical": self.metier})
        lu = self.api("GET", "/settings/profile")
        profil = {**{k: "" for k in ("tagline", "description", "phone", "email", "address", "service_area", "opening_hours")}, "tagline": accroche, "reassurance": atouts}
        self.api("PUT", "/settings/profile", {"name": nom, "notification_email": "contact@exemple.fr", "timezone": lu["timezone"], "holidays_country": lu["holidays_country"], "settings": lu["settings"], "public_profile": profil,
                                               "branding": {"primary_color": "#14213d", "accent_color": "#f28c28", "logo_url": None, "cover_url": None, "show_prices": True}})
        self.services = self.api("GET", "/settings/services")
        for s, p in zip(self.services, prix):
            self.api("PUT", f"/settings/services/{s['id']}", {**s, "price_cents": p * 100})
        self.services = self.api("GET", "/settings/services")
        self.slug = self.api("GET", "/settings/page")["slug"]

    def prendre(self, dossier, nom, marques=(), haut=None):
        if haut is not None:
            self.t.evaluate(HAUT, haut)
        self.t.wait_for_timeout(1100)
        if ARGS and nom not in ARGS:
            return
        try:
            self.cliche(self.t, dossier, nom, marques)
            print("ok", nom)
        except Exception as x:   # noqa: BLE001 — une photo manquée n'arrête pas les autres
            print("RATÉ", nom, str(x).split("\n")[0][:140])
        self.t.evaluate("document.querySelectorAll('[data-cadre]').forEach(e=>e.remove())")

    def page(self):
        """Un nouveau visiteur : une réservation commencée ne reprend pas."""
        self.t.context.clear_cookies()
        self.t.goto(f"{SITE}/r/{self.slug}")
        self.t.evaluate("localStorage.clear();sessionStorage.clear()")
        self.t.reload()
        self.t.wait_for_selector("#reserver button:visible")
        self.t.wait_for_timeout(2200)

    def touche(self, texte):
        self.t.locator("#reserver button", has_text=texte).first.click()
        self.t.wait_for_timeout(900)

    def jusqu_aux_creneaux(self, choix=()):
        """Répond à chaque question : le choix voulu, sinon « passer », sinon la première réponse."""
        for _ in range(14):
            if self.t.locator("#reserver [role=tablist] button").count():
                return
            boutons = self.t.locator("#reserver button:visible")
            textes = [b.strip() for b in boutons.all_inner_texts()]
            rang = next((i for i, x in enumerate(textes) if x in choix), None)
            if rang is None:
                rang = next((i for i, x in enumerate(textes) if x.startswith(("Passer", "Continuer"))), None)
            boutons.nth(rang if rang is not None else next(i for i, x in enumerate(textes) if x)).click()
            self.t.wait_for_timeout(1000)
        raise RuntimeError("les créneaux ne s'affichent pas")


def salon(pw):
    s = Client(pw, "coiffure", "Salon Camille", "Coiffure femme, homme et enfant", ["Au salon", "Sur rendez-vous"], (42, 25, 15, 28, 55, 80, 30, 60))
    s.page()
    s.prendre("captures", "mobile-coiffure-page")
    s.prendre("guide", "c09-page-client", [(".pp-hero .pp-cta", "Le client réserve ici")])
    s.prendre("captures", "mobile-coiffure-prestations", haut=14)
    s.t.evaluate("document.querySelector('#avis').scrollIntoView({block:'start',behavior:'instant'});scrollBy({top:-60,behavior:'instant'})")
    s.prendre("captures", "mobile-avis")
    s.touche("Coupe femme")
    s.prendre("guide", "c10-questions", [('#reserver button:has-text("Mi-longs")', "Il répond à vos questions")], haut=14)
    s.jusqu_aux_creneaux(("Mi-longs", "Oui"))
    jour = s.t.locator("#reserver [role=tablist] button:not([disabled])").nth(1)
    jour.click()
    s.t.wait_for_timeout(900)
    s.prendre("captures", "mobile-creneaux", haut=14)
    s.prendre("guide", "c10-creneau", [("#reserver [role=tablist] button[aria-selected=true]", "Il choisit le jour"), ('#reserver button:has-text("14:30"), #reserver button:has-text("10:")', "puis l'heure")])
    s.t.locator("#reserver button", has_text=re.compile(r"^\d\d:\d\d$")).nth(3).click()
    s.t.wait_for_selector("text=Vos coordonnées")
    for champ, valeur in (("given-name", "Léa"), ("family-name", "Moreau"), ("email", "lea.moreau@exemple.fr"), ("tel", "06 39 98 41 27")):
        s.t.locator(f"input[autocomplete={champ}]").fill(valeur)
    s.t.locator("#reserver input[type=checkbox]").first.check(force=True)
    s.prendre("guide", "c11-coordonnees", [("input[autocomplete=given-name]", "Il laisse ses coordonnées"), ('#reserver button:has-text("Vérifier ma demande")', "et vérifie sa demande")], haut=14)
    s.touche("Vérifier ma demande")
    s.t.evaluate("scrollTo({top:document.body.scrollHeight,behavior:'instant'})")
    s.t.locator("#reserver button", has_text="Confirmer le rendez-vous").evaluate("(b)=>scrollTo({top:b.getBoundingClientRect().bottom+scrollY-innerHeight+30,behavior:'instant'})")
    s.prendre("guide", "c11-verifier", [('#reserver button:has-text("Confirmer le rendez-vous")', "Il confirme : c'est réservé")])
    s.touche("Confirmer le rendez-vous")
    s.t.wait_for_selector("text=Rendez-vous confirmé")
    s.prendre("guide", "c11-confirme", haut=14)
    # Le client choisit la personne.
    for x in ("Yasmine Haddad", "Léa Fontaine", "Hugo Morel"):
        s.api("POST", "/settings/resources", {"name": x, "is_active": True})
    equipe = [r["id"] for r in s.api("GET", "/settings/resources") if r["is_active"]]
    for x in s.services:
        s.api("PUT", f"/settings/services/{x['id']}", {**x, "resource_ids": equipe})
    s.api("PUT", "/hr/settings", {"staff_choice": "optional"})
    s.page()
    s.touche("Coupe homme")
    s.jusqu_aux_creneaux()
    s.prendre("guide", "c26-choix", haut=14)
    # Une promotion, telle que le client la voit.
    s.api("POST", "/promotions", {"name": "Offre de rentrée", "kind": "percent", "value": 20, "all_services": False, "service_ids": [s.services[0]["id"]], "starts_on": f"{JOUR:%Y-%m-%d}", "ends_on": f"{JOUR + timedelta(days=20):%Y-%m-%d}", "banner": True, "is_active": True})
    s.page()
    s.prendre("guide", "c28-promotion-client", haut=14)
    s.nav.close()


def artisan(pw):
    s = Client(pw, "renovation", "Atelier Morel", "Salles de bain, cuisines et rénovation intérieure", ["Devis avant travaux", "À domicile"], ())
    s.page()
    s.prendre("captures", "mobile-parcours", haut=14)
    for _ in range(12):   # jusqu'à la question des photos, avec de vraies réponses
        if s.t.get_by_text("Avez-vous des photos").count():
            break
        boutons = [b for b in s.t.locator("#reserver button:visible").all() if b.inner_text().strip()]
        textes = [b.inner_text().strip() for b in boutons]
        rang = next((i for i, x in enumerate(textes) if x.startswith("Continuer") and boutons[i].is_enabled()), 0)
        boutons[rang].click()
        s.t.wait_for_timeout(900)
    s.prendre("captures", "mobile-photos", haut=14)
    s.api("POST", "/missed-calls/simulate", {"from_number": "+33639980041", "scenario": "missed", "line_id": None})
    with psycopg.connect(url(), autocommit=True) as db:
        tid = db.execute("SELECT id FROM tenant WHERE slug = %s", (s.slug,)).fetchone()[0]
        row = db.execute("SELECT code FROM recovery_link WHERE tenant_id = %s LIMIT 1", (tid,)).fetchone() or db.execute(
            "INSERT INTO recovery_link (code, tenant_id, recovery_id) SELECT %s, tenant_id, id FROM missed_call_recovery WHERE tenant_id = %s LIMIT 1 RETURNING code", (secrets.token_hex(4), tid)).fetchone()
    s.t.goto(f"{SITE}/c/{row[0]}")
    s.t.wait_for_selector("text=Merci pour votre appel")
    s.prendre("captures", "mobile-lien-sms")
    s.nav.close()


def ongles(pw):
    s = Client(pw, "ongles", "Nail Studio Inès", "Pose, remplissage et nail art", ["Sur rendez-vous"], (65, 45, 30, 32, 15, 20))
    s.page()
    s.prendre("captures", "mobile-ongles-prestations", haut=14)
    s.t.goto(f"{SITE}/application")
    s.t.wait_for_timeout(3000)
    s.prendre("guide", "c25-application", [('a:has-text("Télécharger l\'application"), button:has-text("Télécharger l\'application")', "Téléchargez l'appli Android")])
    s.nav.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for f in (salon, artisan, ongles):
            f(pw)
