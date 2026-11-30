"""Annexes V2 : 21 fiches, glossaire, dimensions, bibliographie."""
import pathlib

import yaml

import annexes as X
from annexes import _cases, _grille, _table

X.N_FICHES = 21
R = pathlib.Path(__file__).resolve().parents[1]

NOMS = {1: "Mon projet cuisine", 2: "Cahier des charges", 3: "Budget", 4: "Relevé de mesures", 5: "Relevé des réseaux",
        6: "Analyse de la pièce et contraintes", 7: "Plan vierge", 8: "Élévation vierge", 9: "Liste des meubles",
        10: "Liste des appareils", 11: "Comparatif des matériaux", 12: "Liste d'achat", 13: "Liste des outils",
        14: "Checklist de préparation du chantier", 15: "Checklist livraison et avant montage", 16: "Checklist montage",
        17: "Checklist finitions et réception", 18: "Planning du projet", 19: "Entretien", 20: "Fiche SAV",
        21: "Coordonnées et intervenants"}


def _f(n, corps, sous=""):
    return X._fiche(n, NOMS[n], corps, sous)


def fiches():
    v1 = X.fiches()
    # découpe des fiches V1 par identifiant, puis renumérotation
    blocs = {}
    for b in v1.split('<section class="page fiche" id="fiche')[1:]:
        num = int(b.split('"', 1)[0])
        blocs[num] = '<section class="page fiche" id="fiche' + b
    def renum(html, ancien, nouveau, titre=None):
        html = html.replace(f'id="fiche{ancien}"', f'id="fiche{nouveau}"')
        html = html.replace(f">FICHE {ancien}<", f">FICHE {nouveau}<").replace(f"Fiche {ancien}/17", f"Fiche {nouveau}/21")
        if titre:
            import re
            html = re.sub(r'<div class="f-titre">.*?</div>', f'<div class="f-titre">{titre}</div>', html, count=1)
        return html
    v1_v2 = {1: 4, 2: 5, 3: 7, 4: 9, 5: 11, 6: 12, 7: 13, 8: 14, 9: 15, 10: 16, 11: 17, 12: 3, 13: 18, 14: 19, 17: 21}
    F = {}
    for a, b in v1_v2.items():
        F[b] = renum(blocs[a], a, b, NOMS[b])
    F[1] = _f(1, "<h4>Le projet</h4>" + _table(["Question", "Réponse"], premiere_col=[
        "Pièce concernée", "Pourquoi ce projet ?", "Qui utilisera la cuisine ?", "Date souhaitée de fin",
        "Budget maximal, imprévus compris", "Je pose moi-même / je fais poser", "Artisans à prévoir",
        "Style en trois mots", "Les trois priorités"], haut=14)
        + "<h4>Mon dossier</h4>" + _cases(["Intercalaire Besoins", "Intercalaire Mesures", "Intercalaire Plans",
                                            "Intercalaire Devis et achats", "Intercalaire Chantier", "Album photo du projet"], 3))
    F[2] = _f(2, "<h4>Usage</h4>" + _table(["Question", "Réponse", "Exigence pour le projet"], premiere_col=[
        "Nombre d'utilisateurs", "Cuisine tous les jours ?", "À plusieurs ?", "Repas dans la cuisine ?",
        "Petit-déjeuner, télétravail ?", "Vaisselle, ustensiles, appareils", "Stockage alimentaire, vrac, cave",
        "Enfants, animaux, mobilité réduite"], haut=12)
        + "<h4>Priorités <span>classer de 1 à 5</span></h4>" + _table(["Rangement", "Plan de travail", "Électroménager", "Esthétique", "Entretien facile"], 1, haut=12)
        + "<h4>Style</h4>" + _table(["Trois mots", "Trois couleurs", "Inspirations"], 1, haut=14))
    F[6] = _f(6, _table(["Contrainte", "Où", "Fixe / déplaçable / facile", "Qui intervient", "Impact sur le projet"], premiere_col=[
        "Mur porteur", "Cloison", "Angles hors équerre", "Fenêtres (allège)", "Portes (débattement)", "Radiateur",
        "Arrivées d'eau", "Évacuation", "Électricité", "Gaz", "Ventilation, VMC, conduit", "Poutres, coffrages", "Faux plafond",
        "Sol", "Passages obligés"], haut=11))
    F[8] = _f(8, "<h4>Élévation du mur ……… <span>1 carreau de 5 mm = 10 cm · coter les hauteurs depuis le sol fini</span></h4>"
        + _grille(120) + "<h4>Élévation du mur ………</h4>" + _grille(105))
    F[10] = _f(10, _table(["Appareil", "Référence", "Niche L × H × P", "Alimentation", "Ventilation", "Notice ✓"], premiere_col=[
        "Plaque", "Four", "Micro-ondes", "Hotte", "Réfrigérateur", "Congélateur", "Lave-vaisselle", "Évier", "Mitigeur",
        "Cave à vin", "Machine à café", "Autre"], haut=13))
    F[20] = _f(20, "<h4>Références de la cuisine</h4>" + _table(["Élément", "Référence"], premiere_col=[
        "Gamme et coloris des façades", "Charnières", "Coulisses", "Pieds et clips de plinthe", "Filtres de hotte", "Joints"], haut=10)
        + "<h4>Suivi des interventions</h4>" + _table(["Date", "Problème", "Cause", "Solution / pièce", "Garantie ?"], 9, haut=11))
    return "".join(F[n] for n in range(1, 22))


def bibliographie():
    vus, lignes = set(), []
    for f in sorted((R.parent / "recherche" / "sources-chapitres").glob("*.yaml")):
        for s in yaml.safe_load(f.read_text()) or []:
            if s["url"] in vus:
                continue
            vus.add(s["url"])
            lignes.append((s["titre"], s["url"]))
    lignes.sort(key=lambda t: t[0].lower())
    lis = "".join(f'<li><a href="{u}">{t}</a><br><span class="url">{u}</span></li>' for t, u in lignes)
    return (f'<section class="page annexe" id="bibliographie" style="page: fiche;"><span class="repere-partie">Annexes</span>'
            f'<div class="f-entete"><div><div class="f-titre">Bibliographie et sources</div><div class="f-sous">Consultées en novembre 2026 · '
            f'{len(lignes)} références · classées par ordre alphabétique</div></div></div><ol class="biblio">{lis}</ol></section>')


CSS = X.CSS + """
.biblio { font-size: 8.4pt; line-height: 1.3; padding-left: 6mm; } .biblio li { margin-bottom: 1.6mm; break-inside: avoid; }
.biblio a { color: var(--encre); text-decoration: none; font-weight: 600; } .biblio .url { font: 400 7pt "IBM Plex Mono"; color: var(--gris); word-break: break-all; }
"""


def glossaire():
    return X.glossaire().replace(">FICHE 15<", ">ANNEXE<").replace("Fiche 15/21", "Glossaire")


def dimensions():
    h = X.dimensions().replace(">FICHE 16<", ">ANNEXE<").replace("Fiche 16/21", "Dimensions")
    corr = {"<td class='cote'>1, 12</td>": "<td class='cote'>7, 9</td>", "<td class='cote'>1</td>": "<td class='cote'>9</td>",
            "<td class='cote'>1, 4</td>": "<td class='cote'>9, 16</td>", "<td class='cote'>12</td>": "<td class='cote'>7</td>",
            "<td class='cote'>13</td>": "<td class='cote'>20</td>", "<td class='cote'>7, 25</td>": "<td class='cote'>12, 30</td>"}
    for a, b in corr.items():
        h = h.replace(a, b)
    return h.replace('<tr><td class=\'nom\'>Distance plaque / hotte', "<tr><td class='nom'>Évacuation d'évier</td><td>Ø 40 mm minimum, pente ≥ 1 cm/m</td><td>Recommandé (DTU)</td><td class='cote'>13, 21</td></tr><tr><td class='nom'>Distance plaque / hotte")
