"""Devis et plans : on parle, le document se fait. Les montants et les cotes sortent toujours du même calcul, avec ou sans IA."""
import base64
import io
import json
import re
import uuid
from decimal import Decimal

import pytest
from conftest import signup
from PIL import Image
from test_brain import _claude, ai  # noqa: F401
from venio.dessin import dessiner
from venio.modules.chantier import concerns, objects, rates
from venio.modules.devis import Company, deduce_basis, line, missing, totals
from venio.plan import Impossible, Objet, Plan, forme

READY = {"nom": "Briand Rénovation", "adresse": "12 rue des Lilas, 35000 Rennes", "telephone": "06 39 98 00 41", "siret": "123 456 789 00012", "regime": "tva", "tva": "FR00123456789"}


async def _pro(client_factory):
    c = client_factory()
    return c, await signup(c)


async def _ask(c, text, context=None, **more):
    r = await c.post("/api/assistant/ask", json={"turns": [{"role": "user", "text": text}], "context": context, **more})
    assert r.status_code == 200, r.text
    return r.json()


def _jpg(w=800, h=600):
    out = io.BytesIO()
    Image.new("RGB", (w, h), (180, 170, 160)).save(out, "JPEG")
    return out.getvalue()


def test_totals_are_exact_per_rate():
    lines = [line("a", "m2", Decimal("7.92"), 4500, Decimal(10)), line("b", "u", Decimal(1), 89000, Decimal(20)), line("c", "m2", Decimal("0.333"), 1000, Decimal("5.5"))]
    t = totals(lines, 5)
    assert lines[0]["total_cents"] == 35640 and lines[2]["qty"] == "0.33" and lines[2]["vat"] == "5.5" and lines[0]["vat"] == "10"
    assert t["ht"] == sum(r["base"] for r in t["rates"]) == t["gross"] - t["discount"] and t["ttc"] == t["ht"] + t["vat"]
    assert [r["rate"] for r in t["rates"]] == ["5.5", "10", "20"] and t["rates"][1] == {"rate": "10", "base": 33858, "vat": 3386}
    assert totals(lines, 0, True)["vat"] == 0


def test_what_a_price_measures_is_read_in_its_name():
    assert [deduce_basis(n, u) for n, u in (("Carrelage au sol", "m2"), ("Faïence", "m2"), ("Peinture des murs", "m2"), ("Peinture plafond", "m2"), ("Plinthes", "ml"), ("Spot", "u"), ("Nettoyage", "m2"))] == ["sol", "murs", "murs", "plafond", "plinthes", "libre", "libre"]
    assert "le régime de TVA" in missing(Company(nom="x")) and missing(Company(**READY)) == []


def test_sentences_about_prices_quotes_and_plans():
    assert [(x["nom"], x["unite"], x["prix_ht"]) for x in rates("Carrelage au sol 45 € du m², dépose 380 € au forfait et peinture des murs à 18 euros le mètre carré")] == [("Carrelage au sol", "m2", "45"), ("dépose", "forfait", "380"), ("peinture des murs", "m2", "18")]
    kinds = {"Devis pour Morel": "devis", "Génère-moi un plan technique": "plan", "Peinture 18€/m²": "tarif", "Passe la coupe à 35 €": None, "Mets Nora jeudi à 14h": None, "Mets Morel mardi à 16h pour un devis": None, "Retrouve le devis Morel sur mon ordinateur": None,
             "Propose-moi un plan d'action": None, "Fais-moi un plan pour relancer mes clients": None, "Rappelle-moi de faire le devis de Nora demain": None, "Fais une facture": None, "Dessine le mur de la cuisine en vue verticale": "plan"}
    assert {k: concerns(k, None) for k in kinds} == kinds
    assert concerns("voilà", None, [uuid.uuid4()]) == "plan"
    got = objects("meuble vasque de 120 à 40 cm du mur de gauche, miroir au-dessus de la vasque, WC à 30 cm de la droite, prise à 10 cm après le meuble vasque à 110 cm du sol, douche 90 x 200 x 90 sur le mur de droite")
    assert [(o.nom, o.mur, o.largeur, o.bas, o.depuis, o.distance) for o in got] == [("meuble vasque", "fond", 120, None, "gauche", 40), ("miroir", "fond", None, None, "au_dessus", 0), ("WC", "fond", None, None, "droite", 30), ("prise", "fond", None, 110, "apres", 10),
                                                                                     ("douche", "droite", 90, None, "gauche", 0)]


def test_plan_places_things_and_says_what_is_wrong():
    room = {"longueur": 300, "largeur": 240, "hauteur": 250}
    r = dessiner(Plan(**room, objets=[Objet(nom="Meuble vasque", largeur=120, hauteur=85, profondeur=50, distance=40), Objet(nom="WC", depuis="droite", distance=30, largeur=38, hauteur=80, profondeur=68), Objet(nom="Miroir", depuis="au_dessus", repere="vasque", hauteur=70, largeur=120)]))
    assert [(s.x, s.y) for s in r.poses] == [(40, 0), (232, 0), (40, 100)] and r.alertes == []
    assert [v.nom for v in r.vues] == ["Vue de face, mur du fond", "Vue de dessus"]
    svg = r.vues[0].svg()
    assert all(f">{n}<" in svg for n in (400, 1200, 720, 380, 300, 3000, 2500))   # la chaîne de cotes, de mur à mur, en millimètres
    with pytest.raises(Impossible, match="dépasse de 30 cm"):
        dessiner(Plan(**room, objets=[Objet(nom="Baignoire", largeur=180, distance=150)]))
    with pytest.raises(Impossible, match="profondeur de la pièce"):
        dessiner(Plan(longueur=300, objets=[Objet(nom="Radiateur", mur="gauche")]))
    bad = dessiner(Plan(**room, objets=[Objet(nom="Douche", mur="droite", depuis="droite"), Objet(nom="Porte", mur="face", distance=20), Objet(nom="Lavabo", distance=10), Objet(nom="Placard", distance=50, hauteur=250)])).alertes
    assert any("bute contre « Douche »" in a for a in bad) and any("se chevauchent" in a for a in bad) and any("à vérifier" in a for a in bad)
    assert [forme(n) for n in ("Meubles hauts", "W.C.", "Sèche-serviettes électrique", "Porte-fenêtre", "Statue")] == ["meuble_haut", "wc", "seche_serviettes", "fenetre", "autre"]
    assert "<script" not in dessiner(Plan(titre="x", longueur=300, objets=[Objet(nom="<script>")])).vues[0].svg()


def _cuisine(**more) -> Plan:
    """La cuisine en exemple dans le guide « Ma cuisine de A à Z », chapitre 20.8."""
    suite = [("Réfrigérateur", 60), ("Évier", 80), ("Lave-vaisselle", 60), ("Plaque", 60), ("Four", 60), ("Tiroirs", 40)]
    low = [Objet(nom=n, largeur=w, **({"depuis": "apres", "repere": suite[i - 1][0]} if i else {})) for i, (n, w) in enumerate(suite)]
    return Plan(longueur=360, largeur=390, hauteur=250, objets=[*low, Objet(nom="Hotte", depuis="au_dessus", repere="Plaque"), Objet(nom="Îlot", mur="sol", largeur=240, profondeur=100, distance=60, recul=182)], **more)


def test_kitchen_supplies_follow_the_guide():
    r = dessiner(_cuisine(alimentations=True))
    at = {(s.nom.split(",")[0] + ("," + s.nom.split(",")[1] if "," in s.nom else ""), s.x): s.y for s in r.poses if s.point and s.mur == "fond"}
    assert at == {("Prise 16 A + T, réfrigérateur", 30): 20, ("Eau chaude + eau froide de l'évier, robinets d'arrêt", 100): 66, ("Eau froide du lave-vaisselle + robinet d'arrêt", 124): 66, ("Évacuation avec siphon double : évier + lave-vaisselle", 100): 45,
                  ("Prise 16 A + T, lave-vaisselle", 210): 30, ("Sortie de câble 32 A, plaque", 230): 55, ("Prise 16 A + T, four", 340): 45, ("Prise 16 A + T, hotte", 230): 200,
                  ("Prises 16 A + T doubles, plan de travail", 170): 110, ("Prises 16 A + T doubles, plan de travail", 340): 110}
    assert [(s.x, s.recul) for s in r.poses if s.point and s.mur == "sol"] == [(180, 232)] and any("à faire valider par l'électricien" in a for a in r.alertes)
    codes = [s.code for s in r.poses if s.nom.startswith("Prises")]
    assert len(codes) == 2 and codes[0] == codes[1]                         # deux sorties identiques, une seule lettre
    assert not any("la norme" in a for a in r.alertes)                      # rien au-dessus de l'évier ni de la plaque
    svg = r.vues[0].svg()
    assert all(f">{n}<" in svg for n in ("16A", "32A", 1000, 1240, 2300, 3400, 660, 550))    # positions et axes
    way = lambda v: next((c for c in re.findall(r'fill="(#\w+)"[^>]*>1220<|fill="(#\w+)"[^>]*>500<', v.svg()) for c in c if c), "")   # noqa: E731
    assert way(r.vues[1]) == "#4f7a3a"                                      # le passage devant l'îlot, en vert ; trop étroit, en rouge
    assert way(dessiner(Plan(longueur=300, largeur=300, hauteur=250, objets=[Objet(nom="Évier"), Objet(nom="Îlot", mur="sol", distance=70, recul=110, profondeur=90)])).vues[1]) == "#b3261e"
    assert not [s for s in dessiner(_cuisine()).poses if s.point]           # sans qu'on le demande, rien n'est ajouté


def test_a_socket_already_placed_is_not_doubled_and_a_bad_one_is_told():
    p = _cuisine(alimentations=True)
    p.objets += [Objet(nom="Prise", depuis="derriere", repere="Réfrigérateur"), Objet(nom="Prise", distance=100, bas=110)]
    r = dessiner(p)
    assert [s.x for s in r.poses if s.forme == "prise" and s.y == 20] == [30]
    assert any("au-dessus de « Évier » : la norme électrique l'interdit" in a for a in r.alertes)
    assert any("Passage de 50 cm" in a for a in dessiner(Plan(longueur=300, largeur=250, hauteur=250, objets=[Objet(nom="Évier"), Objet(nom="Îlot", mur="sol", distance=60, recul=110, profondeur=90)])).alertes)


def test_a_door_opens_from_its_hinge():
    room = {"longueur": 360, "largeur": 390, "hauteur": 250}
    door = lambda **k: Objet(nom="Porte", mur="droite", distance=270, largeur=90, hauteur=204, **k)   # noqa: E731
    isle = Objet(nom="Îlot", mur="sol", largeur=240, hauteur=90, profondeur=100, distance=60, recul=182)
    hits = [any("bute" in a for a in dessiner(Plan(**room, objets=[isle, d])).alertes) for d in (door(), door(charnieres="droite"), door(ouvre="exterieur"))]
    assert hits == [True, False, False]


def test_a_run_of_units_dictated_in_order():
    got = objects("de gauche à droite : réfrigérateur 60, évier 80, tiroirs 595 mm, meuble haut de 140 à 60 cm de la gauche, îlot de 180 x 90 à 1 m 20 des meubles et à 1 m de la gauche")
    assert [(o.forme, o.largeur, o.depuis, o.distance, o.repere) for o in got[:4]] == [("refrigerateur", 60, "gauche", 0, ""), ("evier", 80, "apres", 0, "réfrigérateur"), ("tiroirs", 59.5, "apres", 0, "évier"), ("meuble_haut", 140, "gauche", 60, "")]
    assert (got[4].mur, got[4].largeur, got[4].profondeur, got[4].recul, got[4].distance) == ("sol", 180, 90, 180, 100)
    assert [(o.mur, o.depuis) for o in objects("sur le mur de gauche, de droite à gauche : colonne four, plaque")] == [("gauche", "droite"), ("gauche", "avant")]
    lost: list[str] = []
    assert objects("évier centré, les prises", lost, True)[0].forme == "evier" and lost == []


async def test_a_quote_by_talking_without_ai(client_factory):
    c, _ = await _pro(client_factory)
    out = await _ask(c, "Devis pour Claire Morel, salle de bain 3 m sur 2,40, carrelage au sol")
    assert "Commençons par vos tarifs" in out["text"]
    out = await _ask(c, "Carrelage au sol 45 € du m², faïence murale 52 € du m², peinture du plafond 22 € du m², dépose 380 € au forfait")
    assert "4 tarifs" in out["text"] and out["rows"][0]["sub"] == "45,00 € HT / m², surface au sol"
    out = await _ask(c, "Devis pour Claire Morel, salle de bain 3 m sur 2,40 m avec une porte, carrelage au sol, faïence et peinture plafond")
    assert out["text"] == "Il me manque la hauteur sous plafond pour « Faïence murale »." and "documents" in out and not out["documents"]
    out = await _ask(c, "hauteur 2 m 50", out["context"])
    doc = out["documents"][0]
    # 7,20 × 45 = 324 ; (27 − 1,69) × 52 = 1316,12 ; 7,20 × 22 = 158,40 ; TVA non choisie : 10 % par défaut
    assert [(x["label"], x["qty"], x["total"]) for x in doc["lines"]] == [("Carrelage au sol", "7,20 m²", 32400), ("Faïence murale", "25,31 m²", 131612), ("Peinture du plafond", "7,20 m²", 15840)]
    assert doc["total"] == 197837 and "Claire Morel" in out["text"] and "Porte comptée en 83 × 204 cm" in out["text"] and "le SIRET" in doc["missing"] and out["steps"]
    ctx = out["context"]
    out = await _ask(c, "ajoute la dépose", ctx)
    assert out["documents"][0]["total"] == 239637 and out["documents"][0]["id"] == doc["id"]
    out = await _ask(c, "ajoute déplacement à 45 €", ctx)
    assert out["documents"][0]["lines"][-1] == {"label": "Déplacement", "qty": "1 forfait", "calc": "", "total": 4500}
    out = await _ask(c, "remise de 5 %", ctx)
    out = await _ask(c, "enlève le déplacement", ctx)
    assert out["documents"][0]["total"] == 227655   # 2 178,52 − 5 % + 10 %
    out = await _ask(c, "Envoie-le", ctx)
    assert "ne peut pas partir sans" in out["text"] and not out["actions"]
    r = await c.get(doc["pdf"])
    assert r.status_code == 200 and r.content.startswith(b"%PDF-")
    kept = (await c.get("/api/assistant/history")).json()
    assert kept[0]["documents"] == [] or "documents" in kept[1]


async def test_unknown_work_asks_its_price(client_factory):
    c, _ = await _pro(client_factory)
    await _ask(c, "Peinture des murs 18 € du m²")
    out = await _ask(c, "Devis cuisine 4 par 3, hauteur 2,5, peinture des murs, pose d'une crédence en zellige")
    assert "Je n'ai pas de tarif pour « pose d'une crédence en zellige »" in out["text"] and not out["documents"]
    out = await _ask(c, "650 €", out["context"])
    assert [(x["label"], x["total"]) for x in out["documents"][0]["lines"]] == [("Peinture des murs", 63000), ("Pose d'une crédence en zellige", 65000)]


async def test_the_shortest_answer_is_enough(client_factory):
    c, _ = await _pro(client_factory)
    await _ask(c, "Peinture des murs 18 € du m², pose de prise 35 € l'unité")
    out = await _ask(c, "Devis chambre 4 par 3, peinture des murs et prises")
    assert out["text"] == "Il me manque la hauteur sous plafond pour « Peinture des murs »."
    out = await _ask(c, "2 m 50", out["context"])
    assert out["text"] == "Il me manque le nombre pour « Pose de prise »."
    out = await _ask(c, "4", out["context"])
    assert [(x["qty"], x["total"]) for x in out["documents"][0]["lines"]] == [("35 m²", 63000), ("4 u", 14000)]


async def test_sending_needs_the_company_an_address_and_a_yes(client_factory, database):
    c, _ = await _pro(client_factory)
    who = (await c.post("/api/clients", json={"first_name": "Claire", "last_name": "Morel", "email": "claire@exemple.fr", "phone": "0639980041"})).json()
    item = (await c.post("/api/devis/tarifs", json={"name": "Carrelage au sol", "unit": "m2", "price_cents": 4500})).json()
    body = {"client_id": who.get("id") or who.get("key"), "title": "Salle de bain", "rooms": [{"longueur": 300, "largeur": 240}], "lines": [{"item_id": item["id"]}]}
    q = (await c.post("/api/devis", json=body)).json()
    assert q["number"].endswith("-001") and q["client_name"] == "Claire Morel" and q["totals"]["ht"] == 32400
    assert (await c.put(f"/api/devis/{q['id']}/reponse", json={"status": "envoye"})).status_code == 409
    assert (await c.put("/api/devis/entreprise", json={**READY, "siret": "12"})).status_code == 422
    assert (await c.put("/api/devis/entreprise", json=READY)).json()["missing"] == []
    out = await _ask(c, "Envoie-le", {"intent": "devis", "doc_id": q["id"]})
    assert "claire@exemple.fr" in out["actions"][0]["summary"]
    import asyncpg
    db = await asyncpg.connect(database["admin_url"])
    try:
        token = await db.fetchval("SELECT token FROM quote WHERE id = $1", uuid.UUID(q["id"]))
        other = client_factory()
        assert (await other.get(f"/api/public/devis/{token}")).status_code == 404   # pas encore envoyé : le lien ne donne rien
        assert (await c.post(f"/api/assistant/actions/{out['actions'][0]['id']}/confirm")).status_code == 200
        mail = await db.fetchrow("SELECT to_address, subject, body FROM notification WHERE template_key = 'reply' ORDER BY created_at DESC LIMIT 1")
        assert mail["to_address"] == "claire@exemple.fr" and str(token) in mail["body"] and "356,40 € TTC" in mail["body"]
        assert (await other.get(f"/api/public/devis/{token}")).content.startswith(b"%PDF-")
    finally:
        await db.close()
    assert (await c.put(f"/api/devis/{q['id']}", json=body)).status_code == 409 and (await c.delete(f"/api/devis/{q['id']}")).status_code == 409   # parti : il ne change plus
    assert (await c.post(f"/api/devis/{q['id']}/copie")).json()["number"].endswith("-002")
    # Une autre entreprise ne voit rien.
    x, _ = await _pro(client_factory)
    assert (await x.get(f"/api/devis/{q['id']}")).status_code == 404 and (await x.get("/api/devis")).json()["quotes"] == []


async def test_a_plan_by_talking_with_a_photo(client_factory):
    c, _ = await _pro(client_factory)
    up = await c.post("/api/plans-cotes/photos", files={"file": ("mur.jpg", _jpg(), "image/jpeg")})
    assert up.status_code == 201
    assert (await c.post("/api/plans-cotes/photos", files={"file": ("a.pdf", b"%PDF-1", "application/pdf")})).status_code == 422
    out = await _ask(c, "Fais-moi un plan technique de ce mur pour Morel", photos=[up.json()["id"]])
    assert "Photo bien reçue" in out["text"] and out["context"]["photos"] == [up.json()["id"]]
    out = await _ask(c, "salle de bain 3 m sur 2,40, hauteur 2,50 ; meuble vasque de 120 à 40 cm du mur de gauche, miroir au-dessus de la vasque, WC à 30 cm de la droite", out["context"])
    doc = out["documents"][0]
    assert doc["title"] == "Salle de bain Morel" and [v["name"] for v in doc["views"]] == ["Vue de face, mur du fond", "Vue de dessus"]
    svg = await c.get(doc["views"][0]["svg"])
    assert svg.headers["content-type"].startswith("image/svg+xml") and ">1200<" in svg.text
    p = (await c.get(f"/api/plans-cotes/{doc['id']}")).json()
    assert len(p["photos"]) == 1 and (await c.get(p["photos"][0])).status_code == 200 and (await c.get(doc["pdf"])).content.startswith(b"%PDF-")
    x, _ = await _pro(client_factory)
    assert [(await x.get(u)).status_code for u in (p["photos"][0], doc["pdf"], doc["views"][0]["svg"])] == [404, 404, 404]
    assert (await c.delete(f"/api/plans-cotes/{doc['id']}")).status_code == 200 and (await c.get(p["photos"][0])).status_code == 404


async def test_sizes_given_for_an_object_are_kept(client_factory):
    """« 120 x 85 x 50 » après un meuble mesure ce meuble : ni la pièce, ni une dimension courante à sa place."""
    c, _ = await _pro(client_factory)
    out = await _ask(c, "Plan technique : meuble vasque 120 x 85 x 50 à 40 cm du mur de gauche, miroir 120 x 70 au-dessus de la vasque, douche 90 x 200 x 90 à 0 cm de la droite sur le mur de droite, salle de bain 3 m sur 2,40, hauteur 2,50")
    p = (await c.get(f"/api/plans-cotes/{out['documents'][0]['id']}")).json()
    assert (p["plan"]["longueur"], p["plan"]["largeur"], p["plan"]["hauteur"]) == (300, 240, 250)
    assert [x["taille"] for x in p["legend"]] == ["1200 × 850 × 500 mm", "1200 × 700 mm", "900 × 2000 × 900 mm"] and p["alerts"] == []


async def test_a_place_not_said_is_asked(client_factory):
    c, _ = await _pro(client_factory)
    out = await _ask(c, "Dessine le plan : mur de 3m50, hauteur 2m40, télé 145 x 83 centrée à 90 cm du sol, prise derrière la télé, meuble de 2 mètres sous la télé et radiateur")
    assert out["text"].startswith("Où placer radiateur ?") and not out["documents"]
    out = await _ask(c, "radiateur à 10 cm de la droite", out["context"])
    p = (await c.get(f"/api/plans-cotes/{out['documents'][0]['id']}")).json()
    assert [(x["code"], x["nom"], x["place"].split(", ", 1)[1]) for x in p["legend"]] == [("1", "Meuble", "à 750 mm de la gauche, posé au sol"), ("2", "Radiateur", "à 2600 mm de la gauche, bas à 150 mm du sol"),
                                                                                         ("3", "Télé", "à 1025 mm de la gauche, bas à 900 mm du sol"), ("A", "Prise 16 A + T", "à 1750 mm de la gauche, axe à 1315 mm du sol")]
    assert p["codes"] == ["3", "A", "1", "2"]
    assert not any("« Télé » et « Prise »" in a for a in p["alerts"])


async def test_the_ai_fills_the_tools_and_never_the_amounts(client_factory, ai):  # noqa: F811
    script, seen = ai
    c, _ = await _pro(client_factory)
    await c.put("/api/assistant/settings", json={"enabled": True})
    item = (await c.post("/api/devis/tarifs", json={"name": "Carrelage au sol", "unit": "m2", "price_cents": 4500})).json()
    from venio.config import get_settings
    s = get_settings()
    script[s.ai_model] = [_claude("", ("faire_devis", {"titre": "Salle de bain", "client_nom": "Morel", "pieces": [{"nom": "Salle de bain", "longueur_m": 3, "largeur_m": 2.4}], "lignes": [{"tarif_id": item["id"]}, {"libelle": "Dépose", "unite": "forfait"}]})),
                          _claude("Quel est votre prix pour la dépose ?")]
    out = await _ask(c, "Devis Morel salle de bain 3 par 2,40, carrelage au sol et dépose")
    told = json.loads(seen[-1]["body"]["messages"][-1]["content"][0]["content"])
    assert told["il_manque"] == ["le prix de « Dépose »"] and "documents" not in out and (await c.get("/api/devis")).json()["quotes"] == []
    script[s.ai_model] = [_claude("", ("faire_devis", {"titre": "Salle de bain", "client_nom": "Morel", "pieces": [{"longueur_m": 3, "largeur_m": 2.4}], "lignes": [{"tarif_id": item["id"]}]})), _claude("Votre devis est prêt.")]
    out = await _ask(c, "Devis Morel salle de bain 3 par 2,40, carrelage au sol")
    assert out["documents"][0]["total"] == 35640 and out["steps"] == [f"surfaces et totaux calculés, devis {out['documents'][0]['title'][6:]} créé"] and out["context"]["doc_id"] == out["documents"][0]["id"]
    # La photo part au modèle qui voit, réduite, avec la question ; le plan la garde.
    up = (await c.post("/api/plans-cotes/photos", files={"file": ("mur.jpg", _jpg(4000, 3000), "image/jpeg")})).json()["id"]
    script[s.ai_model_strong] = [_claude("", ("dessiner_plan", {"titre": "Mur de la cuisine", "mur_du_fond_m": 3.2, "hauteur_m": 2.5, "objets": [{"nom": "Évier", "mur": "fond", "depuis": "centre", "largeur_cm": 80}], "photos": ["pirate"]})), _claude("Le plan est prêt.")]
    out = await _ask(c, "Voilà le mur, il fait 3 m 20. Mets l'évier au milieu.", photos=[up])
    first = seen[-2]["body"]["messages"][-1]["content"]
    assert [b["type"] for b in first] == ["image", "text"] and Image.open(io.BytesIO(base64.b64decode(first[0]["source"]["data"]))).size == (1400, 1050)
    assert out["documents"][0]["type"] == "plan" and len((await c.get(f"/api/plans-cotes/{out['documents'][0]['id']}")).json()["photos"]) == 1


async def test_photos_without_a_plan_do_not_stay(client_factory, database):
    c, _ = await _pro(client_factory)
    up = (await c.post("/api/plans-cotes/photos", files={"file": ("mur.jpg", _jpg(), "image/jpeg")})).json()["id"]
    import asyncpg
    from venio.db import tx
    from venio.modules.privacy import purge
    db = await asyncpg.connect(database["admin_url"])
    try:
        await db.execute("UPDATE site_photo SET created_at = now() - interval '8 days' WHERE id = $1", uuid.UUID(up))
    finally:
        await db.close()
    async with tx() as conn:
        assert await purge(conn) >= 1
    assert (await c.get(f"/api/plans-cotes/photos/{up}")).status_code == 404
