"""Annexes : fiches imprimables, glossaire, tableau des dimensions courantes."""
import composants as C

N_FICHES = 17


def _entete(n, titre, sous=""):
    return (f'<div class="f-entete"><div><div class="cote" style="color:var(--terra);font-size:9pt">FICHE {n}</div>'
            f'<div class="f-titre">{titre}</div>{f"<div class=f-sous>{sous}</div>" if sous else ""}</div>'
            f'<div class="f-projet">Projet : ________________________<br>Date : ______________</div></div>')


def _pied(n):
    return (f'<div class="f-pied"><span>Ma cuisine de A à Z · Fiche {n}/{N_FICHES}</span>'
            f'<span>Imprimer en A4, échelle 100 %</span></div>')


def _table(entetes, lignes=0, premiere_col=None, haut=9):
    th = "".join(f"<th>{h}</th>" for h in entetes)
    rows = ""
    vals = premiere_col or [""] * lignes
    for v in vals:
        rows += f'<tr><td class="nom" style="height:{haut}mm">{v}</td>' + "<td></td>" * (len(entetes) - 1) + "</tr>"
    return f'<table class="f-table"><tr>{th}</tr>{rows}</table>'


def _cases(items, cols=1):
    lis = "".join(f'<div class="f-case">☐ {i}</div>' for i in items)
    return f'<div class="f-cases" style="column-count:{cols}">{lis}</div>'


def _grille(h_mm, legende=""):
    return (f'<svg width="182mm" height="{h_mm}mm" viewBox="0 0 182 {h_mm}"><defs><pattern id="g{h_mm}" width="5" height="5" patternUnits="userSpaceOnUse">'
            f'<path d="M5 0 H0 V5" fill="none" stroke="#C9D9DD" stroke-width=".25"/></pattern></defs>'
            f'<rect width="182" height="{h_mm}" fill="url(#g{h_mm})" stroke="#2E6E7E" stroke-width=".5"/></svg>'
            + (f'<div class="f-legende">{legende}</div>' if legende else ""))


def _fiche(n, titre, corps, sous=""):
    return (f'<section class="page fiche" id="fiche{n}" style="page: fiche;">'
            f'<span class="repere-partie">Annexes</span>'
            f'{_entete(n, titre, sous)}{corps}{_pied(n)}</section>')


def fiches():
    F = []
    F.append(_fiche(1, "Prise de mesures",
        "<h4>1. Croquis de la pièce <span>1 carreau = 10 cm · murs A, B, C, D dans le sens des aiguilles d'une montre</span></h4>" + _grille(62)
        + "<h4>2. Les murs <span>en millimètres · mesurer trois fois, retenir la plus petite</span></h4>"
        + _table(["Mur", "Longueur en bas", "Au milieu", "En haut", "Hauteur sous plafond", "Remarques"], premiere_col=["Mur A", "Mur B", "Mur C", "Mur D"])
        + "<h4>3. Portes, fenêtres et obstacles</h4>"
        + _table(["Élément", "Mur", "Distance à l'angle", "Largeur", "Hauteur", "Allège"], 3)
        + "<h4>4. Contrôles</h4>" + _cases(["Diagonales relevées", "Angles vérifiés à l'équerre", "Point haut du sol repéré",
                                             "Aplomb des murs contrôlé", "Photos de chaque mur", "Réseaux notés sur la fiche 2"], 3)))
    F.append(_fiche(2, "Relevé des réseaux", "<h4>Position de chaque réseau <span>distances depuis l'angle et depuis le sol fini, en mm</span></h4>"
        + _table(["Réseau", "Mur", "Distance à l'angle", "Hauteur du sol", "Remarques"],
                 premiere_col=["Eau froide", "Eau chaude", "Évacuation", "Robinet d'arrêt", "Prise", "Prise", "Prise", "Prise",
                               "Sortie de câble plaque", "Sortie four", "Lave-vaisselle", "Robinet de gaz", "Bouche de VMC", "Conduit hotte", "Tableau électrique"], haut=10)
        + "<h4>À faire valider</h4>" + _cases(["Plan remis à l'électricien", "Plan remis au plombier", "Travaux gaz confiés à un professionnel"], 3)))
    F.append(_fiche(3, "Conception de cuisine", "<h4>Plan au 1/20 <span>1 carreau de 5 mm = 10 cm</span></h4>"
        + _grille(190, "Symboles : ○E arrivée d'eau · ⊘ évacuation · ◡ prise · ▢→ sortie de câble · △G gaz · ▦ ventilation · porte = trait + arc")
        + "<h4>Implantation choisie</h4>" + _cases(["Linéaire", "En L", "En U", "Parallèle", "Îlot", "Péninsule"], 3)))
    murs = "".join(f"<h4>Mur {m} <span>longueur retenue : ____________ mm</span></h4>" + _table(["Ordre", "Élément", "Largeur (mm)", "Remarque"], 7, haut=8) for m in "AB")
    F.append(_fiche(4, "Calcul des meubles", murs + "<h4>Contrôle</h4>" + _cases(["Somme des largeurs = longueur du mur", "Fileurs prévus contre chaque mur", "Fileur d'angle prévu", "Appareils : niches conformes aux notices"], 2)))
    F.append(_fiche(5, "Comparaison des matériaux", "<h4>Comparer trois options <span>noter de 1 à 3</span></h4>"
        + _table(["Critère", "Option 1 : ……………", "Option 2 : ……………", "Option 3 : ……………"],
                 premiere_col=["Aspect", "Résistance aux chocs", "Résistance aux rayures", "Résistance à la chaleur", "Résistance à l'humidité",
                               "Entretien", "Pose soi-même possible", "Délai", "Prix", "Garantie", "Total"], haut=12)))
    F.append(_fiche(6, "Liste d'achat", _table(["Catégorie", "Désignation / référence", "Dimensions", "Qté", "Prix", "✓"], 20, haut=10)))
    outils = ["Mètre ruban", "Mètre laser", "Niveau 60 cm", "Niveau 1,20 m ou laser", "Équerre", "Crayon", "Détecteur de matériaux", "Perceuse à percussion ou perforateur",
              "Visseuse sans fil", "Forets bois, métal, béton", "Embouts", "Scie sauteuse et lames", "Scie circulaire et rail", "Cutter", "Serre-joints (2 ou plus)",
              "Tréteaux", "Pistolet à silicone", "Clés et pince multiprise", "Gants", "Lunettes", "Masque anti-poussière", "Protections auditives", "Genouillères"]
    F.append(_fiche(7, "Liste des outils", _table(["Outil", "J'ai", "À emprunter", "À louer", "À acheter"], premiere_col=outils, haut=9)))
    F.append(_fiche(8, "Checklist avant livraison", _cases(["Plan validé avec toutes les cotes", "Commande vérifiée ligne par ligne", "Notices des appareils récupérées",
        "Électricité et plomberie terminées ou planifiées", "Ancienne cuisine déposée", "Murs rebouchés et peints", "Sol terminé ou protégé", "Accès dégagé jusqu'à la pièce",
        "Pièce de stockage des colis prévue", "Présence de deux personnes le jour de la livraison", "Bon de commande imprimé pour le contrôle"])
        + "<h4>Notes</h4>" + _table(["Date", "Remarque"], 6)))
    F.append(_fiche(9, "Checklist avant montage", _cases(["Colis comptés devant le livreur", "Réserves écrites et photographiées", "Inventaire complet par meuble",
        "Manques signalés au vendeur", "Visserie triée par meuble", "Sol protégé", "Ligne de niveau tracée", "Point haut du sol repéré", "Outils prêts et chargés",
        "Circuits électriques identifiés"]) + "<h4>Pièces manquantes ou abîmées</h4>" + _table(["Colis / pièce", "Problème", "Signalé le", "Réponse"], 6)))
    F.append(_fiche(10, "Checklist pendant l'installation", _table(["Étape", "Contrôle", "✓", "Date"], premiere_col=[
        "Caissons", "Meubles bas", "Meubles hauts", "Colonnes", "Plan de travail", "Évier", "Électroménager", "Crédence", "Finitions"], haut=14)
        + "<p class='f-aide'>Contrôles : caissons d'équerre · meubles de niveau et liés · fixations adaptées au mur · découpes protégées · aucune fuite après 24 h · ventilations libres · joints continus · façades alignées.</p>"))
    F.append(_fiche(11, "Checklist de fin de chantier", _cases(["Toutes les portes ferment sans frotter", "Espaces réguliers entre façades", "Tiroirs réglés",
        "Poignées alignées", "Plinthes posées, tranches protégées", "Joues et fileurs posés", "Joints de silicone continus", "Aucune fuite (contrôle à 24 h et 1 semaine)",
        "Chaque appareil fonctionne", "Hotte et filtres installés", "Éclairage fonctionnel", "Films de protection retirés", "Meubles aspirés et nettoyés",
        "Notices et pièces de rechange rangées", "Factures et garanties classées"], 2)))
    postes = ["Meubles", "Façades", "Plan(s) de travail", "Crédence", "Électroménager", "Évier et robinetterie", "Quincaillerie", "Fixations", "Éclairage",
              "Livraison", "Outillage", "Consommables", "Travaux annexes", "Marge pour imprévus", "TOTAL"]
    F.append(_fiche(12, "Tableau de budget", _table(["Poste", "Devis 1", "Devis 2", "Devis 3", "Retenu", "Payé"], premiere_col=postes, haut=11)))
    etapes = ["Relevé des mesures", "Plan et implantation", "Plan des réseaux validé", "Devis et commande", "Électricité", "Plomberie", "Dépose",
              "Murs et sols", "Livraison", "Montage des caissons", "Meubles bas", "Meubles hauts et colonnes", "Plan de travail (ou relevé de gabarit)",
              "Évier et électroménager", "Crédence", "Finitions", "Réception"]
    F.append(_fiche(13, "Planning des travaux", _table(["Étape", "Qui", "Date prévue", "Durée", "Fait le"], premiere_col=etapes, haut=10)))
    entretien = ["Plan de travail", "Façades", "Évier", "Robinetterie", "Plaque", "Four", "Hotte : filtres à graisse", "Hotte : filtres à charbon",
                 "Réfrigérateur", "Lave-vaisselle : filtre", "Joints de silicone", "Raccords sous évier", "Flexible de gaz : date", "Charnières et coulisses"]
    F.append(_fiche(14, "Fiche d'entretien", _table(["Élément", "Fréquence", "Produit", "Dernière fois", "Prochaine fois"], premiere_col=entretien, haut=11)))
    F.append(_fiche(17, "Coordonnées et intervenants", _table(["Rôle", "Nom / entreprise", "Téléphone", "Courriel", "Dates"],
        premiere_col=["Vendeur de la cuisine", "Livreur", "Électricien", "Plombier", "Professionnel du gaz", "Poseur de plan de travail", "Autre"], haut=16)
        + "<h4>Références de commande</h4>" + _table(["Document", "Numéro", "Date"], premiere_col=["Devis", "Bon de commande", "Facture", "Bon de livraison"], haut=10)))
    return "".join(F)


GLOSSAIRE = [
    ("Allège", "Hauteur entre le sol et le bas d'une fenêtre."),
    ("Aplomb", "Verticalité parfaite d'un mur ou d'un meuble."),
    ("Caisson", "Boîte formée par les panneaux d'un meuble, sans sa façade."),
    ("Casserolier", "Tiroir profond destiné aux casseroles et aux plats."),
    ("Chant", "Bande collée sur la tranche d'un panneau pour la protéger."),
    ("Charnière invisible", "Charnière encastrée dans la porte, réglable dans trois directions."),
    ("Circuit spécialisé", "Circuit électrique réservé à un seul appareil (plaque, four, lave-vaisselle…)."),
    ("Colonne", "Meuble haut posé au sol, qui monte jusqu'en haut de la cuisine."),
    ("Corniche", "Moulure de finition en haut des meubles hauts."),
    ("Cote", "Dimension inscrite sur un plan."),
    ("Coulisse", "Rail qui guide un tiroir."),
    ("Crédence", "Revêtement mural entre le plan de travail et les meubles hauts."),
    ("Débord", "Partie du plan de travail qui dépasse des meubles."),
    ("Embase", "Partie de la charnière fixée sur le côté du caisson."),
    ("Encastrable", "Appareil logé dans un meuble mais qui reste visible."),
    ("Entraxe", "Distance entre les deux points de fixation d'une poignée."),
    ("Équerrage", "Fait d'avoir des angles parfaitement droits."),
    ("Façade", "Partie visible d'un meuble : porte, face de tiroir, fileur, joue."),
    ("Fileur", "Pièce de finition qui comble un espace entre deux meubles ou entre un meuble et le mur."),
    ("Fond", "Panneau mince à l'arrière du caisson, qui le garde d'équerre."),
    ("Gabarit", "Modèle en papier ou en carton qui sert à tracer une découpe."),
    ("Hotte à évacuation", "Hotte qui rejette l'air à l'extérieur par un conduit dédié."),
    ("Hotte à recyclage", "Hotte qui filtre l'air et le renvoie dans la pièce."),
    ("Implantation", "Forme générale de la cuisine : linéaire, en L, en U…"),
    ("Intégrable", "Appareil caché derrière une façade de cuisine."),
    ("Joue", "Panneau de finition placé sur le côté visible d'un meuble."),
    ("Linéaire", "Longueur de mur occupée par des meubles ; aussi, cuisine sur un seul mur."),
    ("MDF", "Panneau de fibres de bois de moyenne densité, homogène."),
    ("Mélaminé", "Revêtement en papier décor imprégné de résine, pressé sur un panneau."),
    ("Niveau (mettre de)", "Rendre parfaitement horizontal."),
    ("Panneau de particules", "Panneau de copeaux de bois collés et pressés, appelé aussi aggloméré."),
    ("Péninsule", "Prolongement d'un linéaire, rattaché à un mur, souvent avec coin repas."),
    ("Placage", "Fine feuille de bois naturel collée sur un panneau."),
    ("Plinthe", "Bande qui cache les pieds des meubles bas."),
    ("Point haut du sol", "Endroit où le sol est le plus haut ; référence pour régler les meubles."),
    ("ROAI", "Robinet à obturation automatique intégrée : coupe le gaz si le tuyau se débranche."),
    ("Stratifié", "Revêtement épais fait de couches de papier imprégné pressées à haute pression."),
    ("Suspente", "Pièce réglable qui accroche un meuble haut à son rail."),
    ("Traverse", "Barre horizontale qui relie les deux côtés d'un caisson."),
    ("Triangle d'activité", "Liaison entre les trois postes : froid, eau et chaud."),
    ("VMC", "Ventilation mécanique contrôlée : renouvelle l'air du logement."),
]


def glossaire():
    lignes = "".join(f"<dt>{m}</dt><dd>{d}</dd>" for m, d in GLOSSAIRE)
    return (f'<section class="page annexe" id="glossaire" style="page: fiche;"><span class="repere-partie">Annexes</span>'
            f'{_entete(15, "Glossaire des termes techniques")}<dl class="glossaire">{lignes}</dl>{_pied(15)}</section>')


def dimensions():
    rows = [
        ("Hauteur du plan de travail", "85 à 95 cm", "Recommandé : selon la taille", "1, 12"),
        ("Hauteur courante du caisson bas", "72 cm (64 cm dans certaines gammes)", "Habituel", "1"),
        ("Hauteur des pieds", "environ 15 cm (réglables)", "Habituel", "1"),
        ("Profondeur du caisson bas", "57 à 58 cm", "Habituel", "1"),
        ("Profondeur du plan de travail", "60 à 65 cm", "Habituel", "1, 4"),
        ("Épaisseur du plan stratifié ou bois", "28 à 40 mm", "Habituel", "1, 4"),
        ("Hauteur de plinthe", "10 ou 15 cm", "Habituel", "1"),
        ("Espace plan / meubles hauts", "50 à 60 cm", "Recommandé", "1, 12"),
        ("Profondeur des meubles hauts", "32 à 40 cm", "Habituel", "1"),
        ("Hauteur des colonnes (sans pieds)", "216 ou 234 cm", "Habituel", "1"),
        ("Largeurs des modules", "15 à 120 cm, 60 cm le plus courant", "Habituel", "1"),
        ("Passage entre deux meubles", "90 cm minimum, 120 cm idéal", "Recommandé", "12"),
        ("Prises (cuisine de plus de 4 m²)", "6 dont 4 au-dessus du plan", "Obligatoire (NF C 15-100)", "13"),
        ("Prises (cuisine de 4 m² ou moins)", "3 minimum", "Obligatoire (NF C 15-100)", "13"),
        ("Hauteur des prises au-dessus du plan", "8 cm minimum", "Obligatoire (NF C 15-100)", "13"),
        ("Circuit plaque de cuisson", "6 mm², disjoncteur 32 A", "Obligatoire (NF C 15-100)", "13"),
        ("Circuits four, lave-vaisselle", "2,5 mm², disjoncteur 20 A, un par appareil", "Obligatoire (NF C 15-100)", "13"),
        ("Distance plaque / hotte", "Selon la notice de la hotte", "Fabricant", "7, 25"),
    ]
    tr = "".join(f"<tr><td class='nom'>{a}</td><td>{b}</td><td>{c}</td><td class='cote'>{d}</td></tr>" for a, b, c, d in rows)
    return (f'<section class="page annexe" id="dimensions" style="page: fiche;"><span class="repere-partie">Annexes</span>'
            f'{_entete(16, "Dimensions courantes", "Habituel = usage des fabricants · Recommandé = confort · Obligatoire = texte applicable")}'
            f'<table class="f-table dims"><tr><th>Élément</th><th>Valeur</th><th>Statut</th><th>Chapitre</th></tr>{tr}</table>'
            f'<p class="f-aide">Valeurs relevées en novembre 2026. Vérifiez toujours la notice de vos meubles et appareils, et faites valider l\'électricité par un professionnel.</p>{_pied(16)}</section>')


CSS = """
.fiche { position: relative; height: 266mm; }
.annexe { position: relative; }
.annexe .f-pied { position: static; margin-top: 5mm; }
.f-entete { background: var(--sable); padding: 3.5mm 5mm; display: flex; justify-content: space-between; align-items: center; margin-bottom: 2mm; }
.f-titre { font: 800 17pt "Bricolage Grotesque"; } .f-sous { font-size: 8.5pt; color: var(--gris); }
.f-projet { font-size: 9pt; line-height: 2; }
.fiche h4, .annexe h4 { margin: 3.5mm 0 1.5mm; font-size: 10.5pt; } .fiche h4 span { font: 400 8.5pt "Source Sans 3"; color: var(--gris); }
.f-table { font-size: 9pt; } .f-table td { border: .6pt solid #BFC9CC; padding: 1mm 2mm; } .f-table th { font-size: 7.5pt; border-bottom: 1.2pt solid var(--encre); }
.f-cases { font-size: 10.5pt; line-height: 2.4; margin: 2mm 0; } .f-case { break-inside: avoid; }
.f-legende, .f-aide { font-size: 8.5pt; color: var(--gris); margin-top: 1.5mm; }
.f-pied { position: absolute; bottom: 0; left: 0; right: 0; font: 400 7.5pt "IBM Plex Mono"; color: var(--gris); display: flex; justify-content: space-between; }
.glossaire { column-count: 2; column-gap: 8mm; font-size: 9pt; line-height: 1.3; margin-top: 3mm; }
.glossaire dt { font-weight: 700; break-after: avoid; margin-top: 1.6mm; } .glossaire dd { margin: 0; break-before: avoid; }
.dims td { padding: 1.8mm 2mm; }
"""
