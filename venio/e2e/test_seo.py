"""Garde-fous du référencement : chaque page du plan du site reste lisible par Google et ne concurrence pas les autres.

Le site (port 3000) doit tourner. Sans navigateur : on lit le HTML tel que Google le reçoit, avant tout JavaScript.
"""
import html
import json
import os
import re
import urllib.error
import urllib.request

import pytest

SITE = os.environ.get("VENIO_E2E_URL", "http://localhost:3000")
PUBLIC = "https://veanio.fr"


def get(path: str) -> tuple[int, str]:
    try:
        with urllib.request.urlopen(SITE + path, timeout=30) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def attr(page: str, pattern: str) -> str:
    m = re.search(pattern, page)
    return html.unescape(m.group(1)) if m else ""


@pytest.fixture(scope="module")
def pages() -> dict[str, str]:
    urls = re.findall(r"<loc>(.*?)</loc>", get("/sitemap.xml")[1])
    assert len(urls) > 40 and all(u.startswith(PUBLIC) for u in urls)
    out = {}
    # Les pages des professionnels et de l'annuaire dépendent de ce qu'ils écrivent : elles ne sont pas jugées ici.
    for path in (u.removeprefix(PUBLIC) or "/" for u in urls if not u.startswith((f"{PUBLIC}/r/", f"{PUBLIC}/trouver"))):
        status, body = get(path)
        assert status == 200, path
        out[path] = body
    return out


def test_every_page_has_its_own_title_and_description(pages):
    titles, descriptions = {}, {}
    for path, p in pages.items():
        title, text = attr(p, r"<title>(.*?)</title>"), attr(p, r'<meta name="description" content="(.*?)"')
        assert 20 <= len(title) <= 65, f"{path} : titre de {len(title)} caractères (Google coupe vers 60) : {title}"
        assert "Veanio" in title, f"{path} : le nom de la marque manque dans le titre"
        assert 70 <= len(text) <= 160, f"{path} : description de {len(text)} caractères : {text}"
        assert title not in titles, f"même titre : {path} et {titles[title]}"
        assert text not in descriptions, f"même description : {path} et {descriptions[text]}"
        titles[title] = descriptions[text] = path


def test_pages_can_be_indexed(pages):
    robots = get("/robots.txt")[1]
    blocked = re.findall(r"Disallow: (\S+)", robots)
    for path, p in pages.items():
        assert len(re.findall(r"<h1[ >]", p)) == 1, f"{path} : il faut un seul titre principal (h1)"
        assert "noindex" not in attr(p, r'<meta name="robots" content="(.*?)"'), path
        assert attr(p, r'<link rel="canonical" href="(.*?)"') == PUBLIC + ("" if path == "/" else path), path
        assert not any(path.startswith(b) for b in blocked if "*" not in b), f"{path} : dans le plan du site mais bloquée par robots.txt"


def test_structured_data_is_valid_and_honest(pages):
    for path, p in pages.items():
        for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>', p, re.S):
            data = json.dumps(json.loads(raw))
            assert "FAQPage" not in data, f"{path} : Google n'affiche plus ces résultats depuis mai 2026"
            assert "aggregateRating" not in data and '"review"' not in data, f"{path} : aucun avis sur Veanio ne doit être déclaré"
    home = "".join(re.findall(r'<script type="application/ld\+json">(.*?)</script>', pages["/"], re.S))
    assert all(t in home for t in ('"Organization"', '"WebSite"', '"SoftwareApplication"'))


def test_missing_page_and_merged_guide():
    status, body = get("/une-adresse-qui-n-existe-pas")
    assert status == 404 and "Aller à l" in body and "noindex" in body
    with urllib.request.urlopen(SITE + "/ressources/bouton-reserver-fiche-google", timeout=30) as r:
        assert r.url.endswith("/ressources/fiche-google-lien-de-reservation")


def test_empty_directory_stays_out_of_google():
    """Un métier sans professionnel inscrit s'affiche, mais n'est ni dans le plan du site ni proposé à Google."""
    status, body = get("/trouver/demenageur")
    if "Aucun professionnel" in body:
        assert status == 200 and "noindex" in attr(body, r'<meta name="robots" content="(.*?)"')
        assert "/trouver/demenageur" not in get("/sitemap.xml")[1]
