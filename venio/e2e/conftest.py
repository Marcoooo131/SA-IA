"""Navigateur et visiteurs partagés par les parcours français et portugais."""
import os

import pytest
from playwright.sync_api import Page, sync_playwright

PHONE = {"width": 390, "height": 844}


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        yield b
        b.close()


@pytest.fixture
def open_page(browser, request):
    """Un visiteur neuf. À la fin, aucune erreur JavaScript n'est tolérée ; une capture est gardée si le test échoue."""
    pages, errors = [], []

    def make(size=PHONE) -> Page:
        c = browser.new_context(viewport=size, locale="fr-FR", timezone_id="Europe/Paris", reduced_motion="reduce")
        c.add_init_script("try{localStorage.setItem('veanio-visite','1')}catch(e){}")   # visite guidée déjà vue
        p = c.new_page()
        p.set_default_timeout(15_000)
        p.on("pageerror", lambda e: errors.append(f"{p.url} : {e}"))
        pages.append(p)
        return p
    yield make
    os.makedirs("test-results", exist_ok=True)
    for i, p in enumerate(pages):
        p.screenshot(path=f"test-results/{request.node.name}-{i}.png")
        p.context.close()
    assert not errors, errors
