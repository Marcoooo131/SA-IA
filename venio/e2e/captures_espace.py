"""Captures de l'espace pro pour le site (public/captures) et le guide (public/guide), dans une entreprise fictive.
Jamais de faux écran : une démonstration est ouverte sur le vrai produit, remplie par l'API, puis photographiée.

    VENIO_STRIPE_SECRET_KEY=sk_test_captures VENIO_STRIPE_LIVE_ENABLED=true python venio/e2e/server.py &  (cd venio/web && npm run build && npm start) &
    python venio/e2e/captures_espace.py [http://localhost:3000] [nom…]      puis  cd venio/web && npm run images
"""
import os
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

ARGS = [a for a in sys.argv[1:] if not a.startswith("http")]
SITE = next((a for a in sys.argv[1:] if a.startswith("http")), "http://localhost:3000")
STATIQUE = "/SA-IA/venio" in SITE   # démonstration sans serveur : elle montre les acomptes comme un compte relié à Stripe
PUBLIC = Path(__file__).parent.parent / "web/public"
PARIS = ZoneInfo("Europe/Paris")
JOUR = datetime.now(PARIS).replace(hour=0, minute=0, second=0, microsecond=0)
CALME = "try{localStorage.setItem('veanio-visite','1');sessionStorage.setItem('veanio-intro-vue','1')}catch(e){}"
# Cadres numérotés du guide, posés sur la vraie page au moment de la photo.
CADRES = """(m)=>{document.querySelectorAll('[data-cadre]').forEach(e=>e.remove());m.forEach(([x,y,w,h,t,n])=>{const b=document.createElement('div'),l=document.createElement('div');b.dataset.cadre=l.dataset.cadre='';
b.style.cssText=`position:fixed;z-index:2147483647;left:${x-6}px;top:${y-6}px;width:${w+12}px;height:${h+12}px;border:3px solid #ff5a3c;border-radius:14px;box-shadow:0 0 0 4px rgb(255 90 60/.25);pointer-events:none`;
l.innerHTML=`<b style="display:inline-grid;place-items:center;width:20px;height:20px;margin-right:8px;border-radius:50%;background:#fff;color:#b32d12;font-size:12px">${n}</b>${t}`;
l.style.cssText=`position:fixed;z-index:2147483647;left:${Math.max(8,Math.min(x,innerWidth-t.length*8-60))}px;top:${y+h+12>innerHeight-40?y-46:y+h+12}px;padding:7px 14px 7px 8px;border-radius:10px;background:#c7371a;color:#fff;font:600 14px/20px Inter Variable,system-ui;pointer-events:none;box-shadow:0 8px 24px rgb(0 0 0/.5)`;(document.querySelector('dialog[open]')||document.body).append(b,l)})}"""


class Studio:
    def __init__(self, pw):
        self.nav = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--lang=fr-FR"], env={**os.environ, "LANGUAGE": "fr_FR", "LANG": "fr_FR.UTF-8"})
        self.pc = self.contexte(1280, 800)
        self.p = self.pc.new_page()
        self.ouvrir()
        etat = self.pc.storage_state()
        self.tel = self.contexte(390, 844, mobile=True, storage_state=etat)
        self.t = self.tel.new_page()

    def contexte(self, w, h, mobile=False, **k):
        c = self.nav.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=mobile, has_touch=mobile, locale="fr-FR", timezone_id="Europe/Paris", **k)
        c.add_init_script(CALME)
        return c

    def api(self, methode, chemin, corps=None, utile=True):
        r = self.p.evaluate("""async([m,u,d])=>{const c=document.cookie.match(/csrf[^=]*=([^;]+)/i),h={'Content-Type':'application/json'};if(c)h['X-CSRF-Token']=decodeURIComponent(c[1]);
            const r=await fetch('/api'+u,{method:m,headers:h,body:d?JSON.stringify(d):undefined}),t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return [r.status,j,t.slice(0,200)]}""", [methode, chemin, corps])
        if utile and r[0] >= 400:
            print("  !", methode, chemin, r[0], r[2])
        return r[1]

    def ouvrir(self):
        p = self.p
        p.goto(f"{SITE}/connexion")
        self.api("POST", "/demo/start", {"vertical": "coiffure"})
        self.api("PUT", "/auth/me", {"full_name": "Camille Dupont"})
        lu = self.api("GET", "/settings/profile")
        moi = lu.get("tenant") or lu
        profil = {**(moi.get("public_profile") or {}), "tagline": "Coiffure femme, homme et enfant", "phone": "02 61 91 42 10", "address": "12 rue du Port, Rennes"}
        marque = {"primary_color": "#14213d", "accent_color": "#f28c28", "logo_url": None, "cover_url": None, "show_prices": True, **(moi.get("branding") or {})}
        self.api("PUT", "/settings/profile", {"name": "Salon Camille", "notification_email": "camille@exemple.fr", "branding": marque, "public_profile": {k: profil.get(k) or ([] if k == "reassurance" else "") for k in ("tagline", "description", "phone", "email", "address", "service_area", "opening_hours", "reassurance")}, "settings": {"postal_prefixes": [], "cancel_notice_min": 120, "show_alternatives": True, "sms_reminders": False}})
        a = self.api("GET", f"/agenda?start={JOUR:%Y-%m-%d}&days=7", utile=False) or {}
        services = self.api("GET", "/settings/services")
        services = services if isinstance(services, list) else services.get("items") or services.get("services")
        res = (a.get("resources") or self.api("GET", "/settings/resources"))
        res = (res if isinstance(res, list) else res.get("items"))[0]["id"]
        trouve = lambda m: next((s["id"] for s in services if re.search(m, s["name"], re.I)), services[0]["id"])   # noqa: E731
        self.api("PUT", f"/settings/resources/{res}", {"name": "Camille Dupont", "is_active": True}, utile=False)
        for x, prix in zip(services, (42, 25, 15, 28, 55, 80, 30, 60)):
            self.api("PUT", f"/settings/services/{x['id']}", {**x, "price_cents": prix * 100}, utile=False)
        for n, (prenom, nom, jour, h, m, quoi) in enumerate((
            ("Inès", "Moreau", 0, 9, 0, "femme"), ("Hugo", "Bernard", 0, 11, 30, "homme"), ("Manon", "Petit", 0, 15, 30, "enfant"), ("Karim", "Haddad", 0, 16, 40, "shamp"), ("Emma", "Roux", 0, 18, 0, "racine"),
            ("Zoé", "Lambert", 1, 9, 30, "racine"), ("Rita", "Costa", 1, 14, 0, "racine"), ("Paul", "Nguyen", 1, 11, 30, "homme"), ("Lina", "Marchal", 2, 10, 0, "femme"), ("Tom", "Leroy", 2, 14, 30, "enfant"), ("Alice", "Girard", 3, 9, 0, "balay|mèche"), ("Nora", "Benali", 3, 16, 0, "femme"),
        )):
            self.api("POST", "/agenda/bookings", {"service_id": trouve(quoi), "resource_id": res, "start": (JOUR + timedelta(days=jour, hours=h, minutes=m)).isoformat(), "first_name": prenom, "last_name": nom, "phone": f"06 12 34 57 {n:02d}", "email": "", "address": "", "note": "", "notify": False, "promo": False, "force": True, "repeat_weeks": 0, "repeat_count": 1})
        for n in ("+33639980041", "+33639980017"):
            self.api("POST", "/missed-calls/simulate", {"from_number": n, "scenario": "missed", "line_id": None})
        for x in ("Yasmine Haddad", "Léa Fontaine", "Hugo Morel"):
            self.api("POST", "/settings/resources", {"name": x, "is_active": True})
        self.api("PUT", "/loyalty/program", {"enabled": True, "mode": "tampons", "percent": 5, "stamps_goal": 10, "reward_label": "Une coupe offerte", "winback_days": 60, "card_title": "Carte de fidélité", "card_finish": "verre", "card_color": "#14213D", "card_pattern": "fil", "terms": None})
        tube = lambda nom, pack, unite, par, alerte, cible, q, qui, prix: {"name": nom, "pack_label": pack, "unit": unite, "per_pack": par, "alert_at": alerte, "target": cible, "quantity": q, "uses": [], "offers": [{"supplier": qui, "price_cents": prix}]}   # noqa: E731
        for d in (tube("Oxydant 20 volumes", "bouteille", "ml", 1000, 500, 3000, 1850, "Fournisseur A", 890), tube("Coloration châtain 6.3", "tube", "ml", 60, 180, 600, 120, "Fournisseur A", 640), tube("Shampoing doux", "bidon", "ml", 5000, 1000, 10000, 4200, "Fournisseur B", 2450),
                  tube("Poudre décolorante", "pot", "g", 500, 150, 1000, 640, "Fournisseur A", 1590), tube("Gants jetables", "boîte", "piece", 100, 40, 300, 212, "Fournisseur B", 720)):
            self.api("POST", "/stock/items", d)
        for x in ("Commander du shampoing", "Rappeler le fournisseur"):
            self.api("POST", "/assistant/pilot/tasks", {"title": x})

        self.demande()

    def demande(self):
        """Une cliente réserve sur la page du salon, comme une vraie : la fiche de la demande montre ses réponses."""
        lien = self.api("GET", "/auth/me")["public_url"].split("/r/")[-1]
        c = self.contexte(390, 844, mobile=True)
        p = c.new_page()
        p.goto(f"{SITE}/r/{lien}")
        zone = p.locator('section[aria-label="Prise de rendez-vous"]')
        vu = lambda t: zone.get_by_text(t).locator("visible=true").count() > 0   # noqa: E731
        for _ in range(18):
            p.wait_for_timeout(900)
            if vu("Rendez-vous confirmé"):
                break
            if vu("Vérifiez votre demande"):
                p.get_by_role("button", name=re.compile("Confirmer le rendez-vous")).click()
            elif vu("Vos coordonnées"):
                for k, v in (("given-name", "Zoé"), ("family-name", "Martin"), ("email", "zoe@exemple.fr"), ("tel", "06 39 98 41 27")):
                    if p.locator(f"input[autocomplete={k}]").count():
                        p.locator(f"input[autocomplete={k}]").first.fill(v)
                p.get_by_text(re.compile("J'accepte que")).first.click()
                p.get_by_role("button", name=re.compile("Vérifier ma demande")).click()
            elif vu("Choisissez votre rendez-vous"):
                zone.get_by_role("button", name=re.compile(r"\d{2}:\d{2}")).nth(3).click()
            elif vu("Passer cette question"):
                zone.get_by_text("Passer cette question").first.click()
            else:
                choix = zone.locator("button").filter(has_text=re.compile("Couleur racines|Longs|Oui"))
                choix.first.click()
        c.close()

    def cliche(self, p, dossier, nom, marques=()):
        """La photo elle-même, de la page telle qu'elle est."""
        # Adresse du serveur d'essai remplacée par la vraie : c'est celle que voit un professionnel.
        p.evaluate("(u)=>{const w=document.createTreeWalker(document.body,4);while(w.nextNode())w.currentNode.data=w.currentNode.data.replaceAll(u,'https://veanio.fr');document.querySelectorAll('input').forEach(i=>{if(i.value.includes(u))i.value=i.value.replaceAll(u,'https://veanio.fr')})}", SITE)
        p.add_style_tag(content="[role=note]{display:none!important}") if STATIQUE else None
        boites = []
        for n, (ou, texte) in enumerate(marques, 1):
            e = p.locator(ou).locator("visible=true").first
            b = e.bounding_box(timeout=5000)
            boites.append([b["x"], b["y"], b["width"], b["height"], texte, n])
        p.evaluate(CADRES, boites)
        p.screenshot(path=PUBLIC / dossier / f"{nom}.jpg", type="jpeg", quality=82)

    def photo(self, dossier, nom, chemin, attendre=None, marques=(), avant=None, tel=False, bas=0):
        if ARGS and nom not in ARGS:
            return
        p = self.t if tel else self.p
        try:
            p.goto(f"{SITE}{chemin}")
            p.wait_for_selector(attendre or "main h1", timeout=20000)
            p.wait_for_timeout(1500)
            if avant:
                avant(p)
                p.wait_for_timeout(1100)
            if bas:
                p.evaluate("(y)=>scrollTo(0,y)", bas)
                p.wait_for_timeout(500)
            self.cliche(p, dossier, nom, marques)
            print("ok", nom)
        except Exception as x:   # noqa: BLE001 — une photo manquée n'arrête pas les autres
            print("RATÉ", nom, str(x).split("\n")[0][:140])


def clic(quoi, exact=False):
    return lambda p: p.get_by_text(quoi, exact=exact).locator("visible=true").first.click()


def bouton(nom):
    return lambda p: p.get_by_role("button", name=re.compile(nom)).locator("visible=true").first.click()


def suite(*f):
    def tout(p):
        for g in f:
            g(p)
            p.wait_for_timeout(700)
    return tout


def statique(pw):
    """Les acomptes dépendent d'un compte Stripe relié : pris dans la démonstration statique (NEXT_PUBLIC_VENIO_DEMO=1)."""
    s = Studio.__new__(Studio)
    s.nav = pw.chromium.launch(args=["--lang=fr-FR"], env={**os.environ, "LANGUAGE": "fr_FR", "LANG": "fr_FR.UTF-8"})
    s.pc = s.contexte(1280, 800)
    s.p = p = s.pc.new_page()
    p.goto(f"{SITE}/inscription")
    p.get_by_role("button", name=re.compile("Salon de coiffure")).last.click()
    p.locator("input[autocomplete=organization]").fill("Salon Camille")
    p.locator("input[autocomplete=name]").fill("Camille Dupont")
    bouton("Continuer")(p)
    p.locator("input[type=email]").fill("camille@exemple.fr")
    p.locator("input[type=password]").fill("mot-de-passe-long")
    p.get_by_text("J'accepte les").first.click()
    p.get_by_role("button", name=re.compile("Créer mon espace")).click()
    p.wait_for_url(re.compile("/app"))
    p.wait_for_timeout(2500)
    onglet = lambda t: [(f'main button:has-text("{t}"), main [role=tab]:has-text("{t}")', f"Onglet « {t} »")]   # noqa: E731
    s.photo("captures", "app-acomptes", "/app/parametres?onglet=acomptes")
    s.photo("guide", "c19-acomptes", "/app/parametres?onglet=acomptes", None, onglet("Acomptes"))
    s.nav.close()


def main():
    with sync_playwright() as pw:
        if STATIQUE:
            return statique(pw)
        s = Studio(pw)
        onglet = lambda x: f'button:has-text("{x}"), a:has-text("{x}")'   # noqa: E731
        c = lambda *a, **k: s.photo("captures", *a, **k)   # noqa: E731
        g = lambda *a, **k: s.photo("guide", *a, **k)   # noqa: E731
        # ------------------------------------------------ site
        c("app-tableau", "/app", "text=prochains jours", avant=lambda p: p.locator("main button:has(svg.lucide-x)").first.click(timeout=4000))
        c("app-appels", "/app/appels")
        c("app-assistant", "/app/assistant", "text=voici ce que je vous propose", avant=lambda p: p.wait_for_timeout(2500))
        c("app-avis", "/app/avis")
        c("app-acomptes", "/app/parametres?onglet=acomptes")
        c("app-reglages-sms", "/app/parametres?onglet=appels")
        c("app-campagnes", "/app/campagnes")
        c("app-clients", "/app/clients", "text=Camille Roux", avant=clic("Camille Roux"))
        c("app-dossier", "/app/dossiers", "text=Zoé Martin", avant=clic("Zoé Martin"))
        c("app-stock", "/app/stock", "text=Oxydant")
        c("app-messages", "/app/messages", "text=06 39 98 00", avant=clic("06 39 98 00"))
        c("mobile-clients", "/app/clients", "text=Camille Roux", tel=True)
        c("mobile-employes", "/app/employes", "text=Yasmine", tel=True)
        c("mobile-fidelite", "/app/fidelite?onglet=carte", tel=True, avant=lambda p: p.get_by_role("tab", name="Ma carte").click())
        # ------------------------------------------------ guide
        g("c02-tableau", "/app", "text=prochains jours", [('button:has-text("Mon lien")', "Votre lien à partager"), ('[data-tour="fil"]', "Votre journée sur un fil")])
        g("c21-tableau-demande", "/app", "text=prochains jours", [('[data-tour="cloche"]', "Les nouveautés arrivent ici")])
        g("c24-aide", "/app", "text=prochains jours", [('a:has-text("Guide et aide")', "Le guide, à tout moment")], avant=lambda p: p.locator('aside button[aria-haspopup="menu"]').click())
        for nom, etape in (("c03-ma-page-infos", "Infos pratiques"), ("c03-ma-page-prestations", "Prestations et prix"), ("c03-ma-page-partager", "Partager")):
            g(nom, "/app/ma-page", "text=Quatre étapes", [(f'button:has-text("{etape}")', f"Étape « {etape} »")], avant=lambda p, e=etape: p.locator(f'button:has-text("{e}")').first.click())
        g("c03-ma-page", "/app/ma-page", "text=Quatre étapes", [('button:has-text("Enregistrer et continuer")', "Puis étape suivante")])
        g("c04-page-publique", "/app/parametres", None, [(onglet("Page publique"), "Onglet « Page publique »")])
        g("c04-page-publique-bas", "/app/parametres", None, [('button:has-text("Enregistrer")', "N'oubliez pas d'enregistrer")], avant=lambda p: p.locator('button:has-text("Enregistrer")').first.scroll_into_view_if_needed())
        for nom, cle, titre in (("c05-horaires", "horaires", "Horaires"), ("c06-prestations", "prestations", "Prestations"), ("c07-absences", "absences", "Absences"), ("c13-appels-reglages", "appels", "Appels manqués"), ("c19-acomptes", "acomptes", "Acomptes")):
            g(nom, f"/app/parametres?onglet={cle}", None, [(f'main button:has-text("{titre}"), main [role=tab]:has-text("{titre}")', f"Onglet « {titre} »")])
        g("c08-parcours", "/app/parcours", None, [('button:has-text("Publier")', "Mettre en ligne")])
        g("c12-agenda", "/app/agenda", "text=Manon", [('main button:has-text("Rendez-vous")', "Ajouter"), ('main button:has-text("Semaine")', "Jour, semaine, mois ou liste")])
        g("c14-appels", "/app/appels")
        g("c16-clients", "/app/clients", "text=Camille Roux", avant=clic("Camille Roux"))
        g("c17-attente", "/app/clients", "text=Camille Roux", [('[role=tab]:has-text("attente")', "Ceux qui attendent une place")], avant=lambda p: p.get_by_role("tab", name=re.compile("attente")).click())
        g("c18-avis", "/app/avis")
        g("c20-compte", "/app/profil", "text=Notifications sur ce", [('h2:has-text("Notifications sur ce")', "Être prévenu à chaque rendez-vous")])
        g("c21-demandes", "/app/dossiers", "text=Camille Roux", [('main button:has-text("Nouvelles")', "Filtrer les demandes")])
        g("c21-dossier", "/app/dossiers", "text=Zoé Martin", avant=clic("Zoé Martin"))
        g("c22-envois", "/app/envois")
        g("c23-abonnement", "/app/abonnement")
        g("c26-employes", "/app/employes", "text=Yasmine", [('main button:has-text("Employé")', "Ajouter une personne")])
        g("c26-fiche", "/app/employes", "text=Yasmine", avant=clic("Yasmine"))
        g("c26-planning", "/app/employes", "text=Yasmine", avant=lambda p: p.get_by_role("tab", name="Planning").click())
        g("c27-studio", "/app/ma-page/studio", "text=Décrivez votre page", avant=lambda p: p.wait_for_timeout(2500))
        g("c29-messages", "/app/messages", "text=06 39 98 00", [('[role=tab]:has-text("À traiter")', "Ce qui attend une réponse")])
        g("c29-modeles", "/app/messages", "text=06 39 98 00", [('main button:has-text("Confirmation")', "Touchez un modèle pour le modifier")], avant=lambda p: p.get_by_role("tab", name=re.compile("Modèles")).click())
        g("c31-campagnes", "/app/campagnes", None, [('main button:has-text("Tous les clients")', "Touchez un groupe")])
        g("c12-ajouter", "/app/agenda?nouveau=1", "dialog[open]", tel=True)
        g("c27-photos", "/app/ma-page/studio", "text=Décrivez votre page", tel=True, avant=lambda p: p.get_by_role("tab", name="Photos").click())
        g("c28-contact", "/app/contact", tel=True)
        g("c28-promotion", "/app/promotions", None, tel=True, avant=suite(bouton("première promotion|Nouvelle promotion|Ajouter"), lambda p: p.locator("dialog[open] input").first.fill("Offre de Noël")))
        g("c30-assistant", "/app/assistant", "text=voici ce que je vous propose", tel=True, avant=lambda p: (p.get_by_label("Votre demande").fill("Mets Nora jeudi à 16h"), p.get_by_role("button", name="Envoyer", exact=True).click(), p.wait_for_timeout(2500)))
        g("c33-accueil", "/app", "text=prochains jours", tel=True, avant=bouton("Personnaliser"))
        g("c33-exceptionnel", "/app/parametres?onglet=horaires", "text=Horaires exceptionnels", tel=True, avant=bouton("^Ajouter$"))
        # Deux établissements : en dernier, car le compte change.
        s.api("POST", "/organisation", {"name": "Camille Saint-Malo", "vertical": "coiffure"})
        c("app-etablissements", "/app/etablissements", "text=Saint-Malo")
        g("c32-lieux", "/app/etablissements", "text=Saint-Malo", [('button:has-text("Ajouter un lieu")', "Ajoutez un établissement"), ('main button:has-text("Ouvrir ce lieu")', "Passez d'un lieu à l'autre")])
        # Avant le compte : métier et accès.
        n = s.contexte(1280, 800).new_page()
        s.p = n
        g("c01-metier", "/inscription", "text=Quel est votre métier", [('button:has-text("Salon de coiffure")', "Touchez votre métier")])
        g("c01-inscription", "/inscription", "text=Quel est votre métier", [('input[autocomplete="new-password"], input[type=password]', "10 caractères minimum")],
          avant=suite(clic("Salon de coiffure"), lambda p: p.locator('input[autocomplete=organization]').fill("Salon Camille"), lambda p: p.locator('input[autocomplete=name]').fill("Camille Dupont"), bouton("Continuer"), lambda p: p.locator("input[type=email]").fill("camille@exemple.fr"), lambda p: p.locator("input[type=password]").fill("mot-de-passe-long")))
        g("v01-accueil", "/", "h1", [('header a:has-text("Tarifs")', "Les prix"), ('header a:has-text("Démo")', "La démo, devant le client")], avant=lambda p: p.wait_for_timeout(3500))
        g("v03-tarifs", "/tarifs", "h1")
        s.nav.close()


if __name__ == "__main__":
    main()
