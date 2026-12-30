"""Photos d'écran des pages métier : la vraie page de réservation d'une entreprise d'exemple, métier par métier. Données fictives, jamais de faux écran.

    python e2e/server.py &  et le site construit sur http://localhost:3000, puis :
    python e2e/captures_metiers.py            # écrit web/public/captures/mobile-<métier>.jpg
    (cd web && node scripts/images.mjs)       # en tire les versions légères
"""
import os
import secrets
import sys
from pathlib import Path

import httpx
from playwright.sync_api import sync_playwright

API, SITE = os.environ.get("VENIO_API", "http://localhost:8000"), os.environ.get("VENIO_SITE", "http://localhost:3000")
OUT = Path(__file__).resolve().parents[1] / "web/public/captures"
SHOPS = {"menage": "Maison Claire", "creche": "Les Petits Pas", "garage": "Garage des Tilleuls", "demenagement": "Morin Déménagements", "immobilier": "Agence du Parc",
         "garde_enfants": "Les gardes de Lila", "pet_sitting": "Pattes et Moustaches", "sport": "Léo Coaching", "bien_etre": "Les mains de Jade"}


def shop(trade: str, name: str) -> str:
    with httpx.Client(base_url=API, timeout=30) as c:
        c.post("/api/auth/signup", json={"email": f"{secrets.token_hex(6)}@venio-tests.fr", "password": "motdepasse-solide", "full_name": "Claire Exemple", "company_name": name, "vertical": trade, "accept_terms": True}).raise_for_status()
        return c.get("/api/settings/profile").json()["slug"]


def main(only: list[str]) -> None:
    with sync_playwright() as p:
        page = p.chromium.launch().new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="fr-FR", timezone_id="Europe/Paris", reduced_motion="reduce").new_page()
        for trade in only or SHOPS:
            page.goto(f"{SITE}/r/{shop(trade, SHOPS[trade])}/")
            zone = page.locator('section[aria-label="Prise de rendez-vous"]')
            zone.wait_for()
            page.wait_for_timeout(1200)
            page.evaluate("window.scrollTo(0, document.querySelector('section[aria-label=\"Prise de rendez-vous\"]').getBoundingClientRect().top + scrollY - 12)")
            page.wait_for_timeout(500)
            page.screenshot(path=OUT / f"mobile-{trade}.jpg", type="jpeg", quality=80)
            print(trade)


if __name__ == "__main__":
    main(sys.argv[1:])
