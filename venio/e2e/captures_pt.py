"""Captures d'écran de la version portugaise du site, prises dans un vrai salon de démonstration (données fictives).

Usage : e2e/server.py (port 8000) et le site (port 3000) lancés localement, puis
        VENIO_TEST_ADMIN_URL=… python e2e/captures_pt.py && (cd web && npm run images)
"""
import re
import secrets
from pathlib import Path

import psycopg
from playwright.sync_api import sync_playwright
from server import url

SITE = "http://localhost:3000"
OUT = Path(__file__).resolve().parents[1] / "web" / "public" / "captures"
PRICES = {"senhora": 3200, "homem": 1500, "criança": 1200, "Lavagem": 1800, "raiz": 4500, "Madeixas": 7500, "Tratamento": 2000, "Apanhado": 4000}


def main() -> None:
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome")

        def phone():
            c = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="pt-PT", timezone_id="Europe/Lisbon", reduced_motion="reduce")
            c.add_init_script("try{localStorage.setItem('veanio-visite','1')}catch(e){}")
            p = c.new_page()
            p.set_default_timeout(15_000)
            return p

        def shot(p, name: str) -> None:
            p.wait_for_timeout(700)
            p.screenshot(path=OUT / f"{name}.jpg", type="jpeg", quality=82)

        pro = phone()
        head = {"Origin": SITE}
        r = pro.request.post(f"{SITE}/api/auth/signup", headers=head, data={
            "company_name": "Salão Avenida", "vertical": "coiffure", "full_name": "Beatriz Almeida", "email": f"{secrets.token_hex(5)}@venio-tests.fr",
            "password": "motdepasse-solide", "accept_terms": True, "language": "pt", "country": "PT"})
        assert r.ok, r.text()
        slug = pro.request.get(f"{SITE}/api/auth/me").json()["tenant"]["slug"]
        with psycopg.connect(url(), autocommit=True) as db:
            tid = db.execute("SELECT id FROM tenant WHERE slug = %s", (slug,)).fetchone()[0]
            for word, cents in PRICES.items():
                db.execute("UPDATE service SET price_cents = %s WHERE tenant_id = %s AND name LIKE %s AND price_cents IS NULL", (cents, tid, f"%{word}%"))
            db.execute("UPDATE tenant SET city = 'Porto', public_profile = public_profile || %s::jsonb WHERE id = %s",
                       ('{"tagline": "Corte, cor e tratamentos no centro do Porto", "address": "Rua de Cedofeita 210, Porto"}', tid))
        r = pro.request.get(f"{SITE}/api/settings/profile")
        assert r.ok, r.text()

        v = phone()
        v.goto(f"{SITE}/pt/r/{slug}")
        shot(v, "pt-pagina")
        top = "document.querySelector('#reserver').scrollIntoView({block:'start'}); window.scrollBy(0, -12)"
        v.evaluate(top)
        shot(v, "pt-parcours")
        v.locator("#reserver button", has_text="Corte de senhora").first.click()
        days = v.locator("#reserver [role=tablist] button:not([disabled])")
        for _ in range(8):
            v.wait_for_timeout(700)
            if days.count():
                break
            skip, choice = v.get_by_text("Saltar esta pergunta"), v.locator("#reserver .grid.grid-cols-2.gap-3 > button")
            (skip if skip.count() else choice).first.click()
        days.nth(min(3, days.count() - 1)).click()
        v.evaluate(top)
        shot(v, "pt-creneaux")

        # Le lien du SMS : appel manqué simulé depuis l'espace, comme dans la démonstration.
        r = pro.request.post(f"{SITE}/api/missed-calls/lines", headers=head, data={"label": "Teste"})
        assert r.ok, r.text()
        assert pro.request.put(f"{SITE}/api/missed-calls/settings", headers=head, data={"enabled": True, "config": {}}).ok
        r = pro.request.post(f"{SITE}/api/missed-calls/simulate", headers=head, data={"from_number": "912 345 678"})
        assert r.ok, r.text()
        with psycopg.connect(url(), autocommit=True) as db:
            row = db.execute("SELECT code FROM recovery_link WHERE tenant_id = %s LIMIT 1", (tid,)).fetchone()
            if not row:   # la nuit, le SMS attend le matin : le lien est créé tout de suite pour la capture
                row = db.execute("INSERT INTO recovery_link (code, tenant_id, recovery_id) SELECT %s, tenant_id, id"
                                 " FROM missed_call_recovery WHERE tenant_id = %s RETURNING code", (secrets.token_hex(4), tid)).fetchone()
        s = phone()
        s.goto(f"{SITE}/pt/c/{row[0]}")
        s.get_by_role("button", name=re.compile("marca", re.I)).first.wait_for()
        shot(s, "pt-lien-sms")
        b.close()


if __name__ == "__main__":
    main()
