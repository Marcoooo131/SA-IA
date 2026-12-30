"""Création de la page par Veanio : liberté de mise en page, textes vérifiés, rien de publié, et la même chose sans IA."""
import json
import re
from pathlib import Path

import pytest
from conftest import signup
from test_brain import _claude, ai  # noqa: F401

from venio.brain.adapters import Down
from venio.modules.page_create import FICHE, FONTS, build, grounded
from venio.modules.page_design import PageDesign

URL = "/api/settings/page/create"
TS = (Path(__file__).parents[2] / "web/src/lib/page-design.ts").read_text()
CARD = {
    "idee": "Une page couleur terre, avec votre nom en très grand.", "changements": ["Votre nom en géant", "Trois étapes pour réserver"], "modele": "libre", "police": "couture", "coins": "net", "matiere": "inconnue",
    "couleurs": {"fond": "#f3e9dd", "texte": "#2a1a12", "principale": "#8c3b1e", "accent": "#d99a4e"},
    "entete": {"place": "droite", "hauteur": "moyen", "titre": "geant", "image": "aucun", "ton": "marque", "surtitre": "Prenez le temps", "plaques": True},
    "blocs": [{"genre": "etapes", "elements": [{"titre": "Choisissez", "detail": "Votre prestation, avec sa durée."}, {"titre": "Réservez", "detail": "Un horaire libre."}, {"titre": "Plus de 500 clientes ravies"}]},
              {"genre": "texte", "texte": "Un accueil simple. Quinze ans d'expérience et diplômée d'État."}, {"genre": "photo", "photo": 4, "texte": "Le salon"}],
    "sections": [{"cle": "bloc_1", "titre": "Comment ça se passe", "ton": "surface", "tete": "cote"}, {"cle": "reservation"}, {"cle": "prestations", "liste": "grand", "ton": "marque", "largeur": "immense"}, {"cle": "bloc_2"}, {"cle": "bloc_3"}, {"cle": "piege"}],
    "bouton": "Réserver", "accroche": "Le meilleur salon de la ville", "presentation": "Un salon pour prendre soin de vous. Ouvert depuis 1998. On vous attend."}


def test_a_text_is_kept_only_if_the_company_said_it():
    known = 'Coupe 42 € 45 minutes "atouts": ["Devis gratuit"]'
    assert grounded("La coupe dure 45 minutes, à 42 €.", known) and grounded("Trois gestes, en 3 étapes.", known) and grounded("Le devis est gratuit.", known)
    for lie in ("Depuis 1998", "10 ans de métier", "Le meilleur salon", "Produits bio", "Coiffeuse diplômée", "Résultat garanti", "Une vraie expérience", "Coupe à 35 €"):
        assert not grounded(lie, known), lie


def test_the_card_becomes_a_valid_page_and_never_more():
    page, words, dropped = build(CARD, PageDesign(palette="craie", texture="grain", notice="Fermé lundi"), "Salon Camille", True)
    assert (page.template, page.font, page.corners, page.texture, page.notice) == ("libre", "couture", "net", "grain", "Fermé lundi")   # une matière inconnue garde l'ancienne
    assert page.colors.brand == "#8c3b1e" and page.hero.title == "geant" and page.hero.over == "Prenez le temps" and page.cta == "Réserver"
    assert [b.id for b in page.blocks] == ["v1", "v2"] and len(page.blocks[0].items) == 2 and page.blocks[1].text == "Un accueil simple."
    keys = [s.key for s in page.sections if s.on]
    assert keys == ["bloc_v1", "reservation", "prestations", "bloc_v2"]
    assert page.sections[2].list == "grand" and page.sections[2].wide is None
    assert words == {"description": "Un salon pour prendre soin de vous. On vous attend."} and dropped == 4
    # Textes refusés par la personne : la mise en page change, pas un mot.
    page, words, _ = build(CARD, PageDesign(cta="Venez"), "", False)
    assert not words and not page.blocks and page.cta == "Venez" and not page.hero.over and not any(s.title for s in page.sections)
    # N'importe quoi : la page de départ ressort, jamais une erreur.
    start = PageDesign(template="duo")
    assert build({"modele": 3, "couleurs": "rouge", "sections": "tout", "blocs": [1, None], "entete": [], "police": "comic"}, start, "", True)[0].template == "duo"


def test_the_team_is_never_made_public_by_the_ai():
    start = PageDesign(sections=[{"key": "equipe", "on": False}, {"key": "reservation"}])
    page = build({"sections": [{"cle": "equipe"}, {"cle": "reservation"}]}, start, "", True)[0]
    assert next(s for s in page.sections if s.key == "equipe").on is False


def test_choices_match_the_studio():
    """Une police, un modèle ou une ouverture ajoutés d'un seul côté se voient ici."""
    def keys(name):
        body = TS.split(f"export const {name}:", 1)[1].split("= {", 1)[1].split("\n};", 1)[0]
        return set(re.findall(r"^  (\w+): \{", body, re.M))
    props = FICHE["properties"]
    assert keys("FONTS") == set(FONTS) and keys("TEMPLATES") == set(props["modele"]["enum"]) and keys("INTROS") == set(props["ouverture"]["enum"])


@pytest.fixture
async def boss(client_factory, database):
    c = client_factory()
    await signup(c)
    return c


async def test_without_agreement_nothing_leaves(boss, ai):  # noqa: F811
    script, seen = ai
    r = await boss.post(URL, json={"wish": "Sombre et chic"})
    assert r.status_code == 200 and r.json() == {"design": None, "ai": None, "why": "accord"} and not seen


async def test_veanio_composes_and_publishes_nothing(boss, ai):  # noqa: F811
    script, seen = ai
    await boss.put("/api/assistant/brain", json={"providers": ["claude"], "mode": "auto"})
    script["claude-haiku-5-5"] = [_claude("", ("composer_page", CARD), a=3000, b=1500)]
    before = (await boss.get("/api/settings/page")).json()["design"]
    r = (await boss.post(URL, json={"wish": "Chaleureux, couleurs terre", "design": {"template": "nuit"}})).json()
    assert r["design"]["template"] == "libre" and r["idea"].startswith("Une page couleur terre") and r["steps"][0] == "Votre nom en géant" and r["dropped"] >= 3 and r["ai"]["name"] == "claude-haiku-5-5"
    assert "tagline" not in r and (await boss.get("/api/settings/page")).json()["design"] == before
    sent = seen[0]["body"]
    assert sent["max_tokens"] == 4000 and sent["tools"][0]["name"] == "composer_page" and "Chaleureux" in json.dumps(sent, ensure_ascii=False)
    assert (await boss.get("/api/assistant/brain")).json()["used"] == 1   # compte dans la limite du mois
    # La personne enregistre : la page et ses textes sont en ligne.
    ok = await boss.put("/api/settings/page", json={"design": r["design"], "primary_color": "#8c3b1e", "accent_color": "#d99a4e", "description": r["description"]})
    assert ok.status_code == 200 and [s["key"] for s in ok.json()["design"]["sections"]][:2] == ["bloc_v1", "reservation"]
    slug = (await boss.get("/api/settings/page")).json()["slug"]
    page = (await boss.get(f"/api/public/{slug}")).json()
    assert page["profile"]["description"].startswith("Un salon") and page["branding"]["page"]["blocks"][0]["items"][0]["t"] == "Choisissez"


async def test_a_silent_model_says_so(boss, ai):  # noqa: F811
    script, _ = ai
    await boss.put("/api/assistant/brain", json={"providers": ["claude"], "mode": "auto"})
    script["claude-haiku-5-5"], script["claude-sonnet-5-6"] = [_claude("Voici mon idée")], [Down("réponse 529")]
    assert (await boss.post(URL, json={"wish": "Clair"})).json()["why"] == "panne"


async def test_blocks_are_checked(boss):
    async def save(**design):
        return await boss.put("/api/settings/page", json={"design": design, "primary_color": "#112233", "accent_color": "#445566"})
    r = await save(blocks=[{"id": "a", "kind": "texte", "text": "<b>Bonjour</b>"}], sections=[{"key": "bloc_a", "tone": "marque"}, {"key": "bloc_perdu"}, {"key": "reservation"}])
    keys = [s["key"] for s in r.json()["design"]["sections"]]
    assert r.status_code == 200 and "bloc_a" in keys and "bloc_perdu" not in keys
    assert (await save(blocks=[{"id": "../x", "kind": "texte"}])).status_code == 422
    assert (await save(blocks=[{"id": str(i), "kind": "texte"} for i in range(9)])).status_code == 422
    assert (await save(sections=[{"key": "autre"}])).status_code == 422
