"""Modèles métier prêts à l'emploi : prestations, parcours et horaires par défaut.

Le moteur est générique ; ces modèles servent de point de départ et restent entièrement
modifiables par l'entreprise. Un modèle peut fixer ses propres horaires (clé « hours »).
Aucun contenu commercial (avis, labels, prix) n'est inventé :
ces éléments sont saisis par l'entreprise elle-même.
"""
from __future__ import annotations

from typing import Any

from .schema import FlowDefinition

DEFAULT_HOURS = [  # (jour ISO, début, fin)
    *[(d, "08:30", "12:00") for d in range(1, 6)],
    *[(d, "13:30", "18:00") for d in range(1, 6)],
]

DELAI_OPTIONS = [
    {"value": "au_plus_vite", "label": "Au plus vite", "icon": "zap"},
    {"value": "moins_3_mois", "label": "Dans les 3 mois", "icon": "calendar"},
    {"value": "trois_six_mois", "label": "Dans 3 à 6 mois", "icon": "calendar-range"},
    {"value": "plus_6_mois", "label": "Plus tard", "icon": "hourglass"},
    {"value": "je_me_renseigne", "label": "Je me renseigne", "icon": "lightbulb"},
]


def _photos(step_id: str = "photos") -> dict[str, Any]:
    return {
        "id": step_id, "type": "photos", "required": False, "max_files": 6,
        "title": "Avez-vous des photos ou des documents ?",
        "help": "Facultatif, mais très utile pour préparer le rendez-vous.",
        "next": "precisions",
    }


PRECISIONS = {
    "id": "precisions", "type": "long_text", "required": False,
    "title": "Souhaitez-vous ajouter une précision ?",
    "placeholder": "Accès, contraintes, questions…",
}

RENOVATION: dict[str, Any] = {
    "code": "renovation",
    "label": "Rénovation de l'habitat",
    "services": [
        {"key": "visite_technique", "name": "Visite technique et devis", "meeting_type": "on_site",
         "duration_min": 60, "buffer_after_min": 30, "min_notice_min": 1440, "max_horizon_days": 45,
         "description": "Nous venons chez vous pour étudier votre projet et établir un devis."},
        {"key": "appel_decouverte", "name": "Appel découverte", "meeting_type": "phone",
         "duration_min": 20, "min_notice_min": 120, "max_horizon_days": 30,
         "description": "Un premier échange téléphonique pour répondre à vos questions."},
    ],
    "flow": {
        "intro": "Bonjour ! Décrivez votre projet en quelques questions, puis choisissez votre rendez-vous.",
        "steps": [
            {"id": "projet", "type": "single_choice", "title": "Quel est votre projet ?",
             "options": [
                 {"value": "salle_de_bain", "label": "Salle de bain", "icon": "bath"},
                 {"value": "cuisine", "label": "Cuisine", "icon": "cooking-pot"},
                 {"value": "menuiseries", "label": "Fenêtres et portes", "icon": "app-window"},
                 {"value": "isolation", "label": "Isolation", "icon": "brick-wall"},
                 {"value": "autre", "label": "Autre projet", "icon": "wrench"}],
             "routes": [
                 {"when": {"field": "projet", "op": "eq", "value": "salle_de_bain"}, "goto": "sdb_travaux"},
                 {"when": {"field": "projet", "op": "eq", "value": "cuisine"}, "goto": "cuisine_travaux"},
                 {"when": {"field": "projet", "op": "eq", "value": "menuiseries"}, "goto": "menuiseries_type"},
                 {"when": {"field": "projet", "op": "eq", "value": "isolation"}, "goto": "isolation_type"}],
             "next": "autre_description"},
            {"id": "sdb_travaux", "type": "multi_choice", "title": "Quels travaux envisagez-vous ?",
             "help": "Plusieurs choix possibles.",
             "options": [
                 {"value": "renovation_complete", "label": "Rénovation complète", "icon": "sparkles"},
                 {"value": "douche_italienne", "label": "Douche à l'italienne", "icon": "shower-head"},
                 {"value": "baignoire", "label": "Baignoire", "icon": "bath"},
                 {"value": "meuble_vasque", "label": "Meuble vasque", "icon": "droplet"},
                 {"value": "carrelage", "label": "Carrelage / faïence", "icon": "grid-3x3"},
                 {"value": "accessibilite", "label": "Accessibilité / sécurité", "icon": "accessibility"}],
             "next": "surface"},
            {"id": "cuisine_travaux", "type": "single_choice", "title": "Quel type de projet cuisine ?",
             "options": [
                 {"value": "cuisine_complete", "label": "Cuisine neuve complète", "icon": "sparkles"},
                 {"value": "renovation_partielle", "label": "Rénovation partielle", "icon": "hammer"},
                 {"value": "pose_seule", "label": "Pose d'une cuisine déjà achetée", "icon": "package"}],
             "next": "surface"},
            {"id": "menuiseries_type", "type": "multi_choice", "title": "Que souhaitez-vous remplacer ou installer ?",
             "options": [
                 {"value": "fenetres", "label": "Fenêtres", "icon": "app-window"},
                 {"value": "porte_entree", "label": "Porte d'entrée", "icon": "door-open"},
                 {"value": "baie_vitree", "label": "Baie vitrée", "icon": "rectangle-horizontal"},
                 {"value": "volets", "label": "Volets", "icon": "blinds"}],
             "next": "menuiseries_nombre"},
            {"id": "menuiseries_nombre", "type": "number", "title": "Combien d'éléments au total ?",
             "min": 1, "max": 60, "unit": "élément(s)", "next": "logement"},
            {"id": "isolation_type", "type": "multi_choice", "title": "Quelles parties isoler ?",
             "options": [
                 {"value": "combles", "label": "Combles / toiture", "icon": "house"},
                 {"value": "murs_interieur", "label": "Murs par l'intérieur", "icon": "brick-wall"},
                 {"value": "murs_exterieur", "label": "Murs par l'extérieur", "icon": "fence"},
                 {"value": "planchers", "label": "Planchers", "icon": "layers"}],
             "next": "surface"},
            {"id": "autre_description", "type": "long_text", "title": "Décrivez votre projet en quelques mots",
             "placeholder": "Ex. : rénovation d'un séjour de 30 m²…", "next": "logement"},
            {"id": "surface", "type": "slider", "title": "Quelle est la surface approximative concernée ?",
             "min": 1, "max": 200, "step": 1, "unit": "m²", "next": "logement"},
            {"id": "logement", "type": "single_choice", "title": "Il s'agit…",
             "options": [
                 {"value": "maison", "label": "D'une maison", "icon": "house"},
                 {"value": "appartement", "label": "D'un appartement", "icon": "building-2"},
                 {"value": "local_pro", "label": "D'un local professionnel", "icon": "store"}],
             "next": "anciennete"},
            {"id": "anciennete", "type": "yes_no", "title": "Le bâtiment a-t-il plus de 2 ans ?",
             "help": "Cela peut changer le taux de TVA applicable aux travaux.", "next": "delai"},
            {"id": "delai", "type": "single_choice", "title": "Quand souhaitez-vous réaliser les travaux ?",
             "options": DELAI_OPTIONS, "next": "budget"},
            {"id": "budget", "type": "single_choice", "required": False,
             "title": "Avez-vous une enveloppe budgétaire en tête ?",
             "help": "Facultatif : cela nous aide à vous proposer des solutions adaptées.",
             "options": [
                 {"value": "moins_5k", "label": "Moins de 5 000 €"},
                 {"value": "de_5_a_15k", "label": "5 000 à 15 000 €"},
                 {"value": "de_15_a_30k", "label": "15 000 à 30 000 €"},
                 {"value": "plus_30k", "label": "Plus de 30 000 €"},
                 {"value": "ne_sait_pas", "label": "Je ne sais pas encore"}],
             "next": "photos"},
            _photos(),
            PRECISIONS,
        ],
        "service_rules": [
            {"when": {"field": "delai", "op": "eq", "value": "je_me_renseigne"}, "service": "appel_decouverte"},
            {"service": "visite_technique"},
        ],
    },
}

DEMENAGEMENT: dict[str, Any] = {
    "code": "demenagement",
    "label": "Déménagement",
    "services": [
        {"key": "visite_estimation", "name": "Visite d'estimation du volume", "meeting_type": "on_site",
         "duration_min": 45, "buffer_after_min": 30, "min_notice_min": 1440, "max_horizon_days": 45,
         "description": "Un conseiller évalue le volume à déménager et prépare votre devis."},
        {"key": "visio_estimation", "name": "Estimation en visio", "meeting_type": "video",
         "duration_min": 30, "min_notice_min": 240, "max_horizon_days": 30,
         "description": "Faites-nous visiter votre logement par vidéo depuis votre téléphone."},
    ],
    "flow": {
        "intro": "Bonjour ! Quelques questions sur votre déménagement, puis choisissez votre rendez-vous d'estimation.",
        "steps": [
            {"id": "client", "type": "single_choice", "title": "Vous déménagez…",
             "options": [
                 {"value": "particulier", "label": "Votre logement", "icon": "house"},
                 {"value": "entreprise", "label": "Des locaux professionnels", "icon": "building-2"}],
             "next": "logement_depart"},
            {"id": "logement_depart", "type": "single_choice", "title": "Quel est le logement de départ ?",
             "options": [
                 {"value": "studio", "label": "Studio / T1", "icon": "bed-double"},
                 {"value": "t2", "label": "T2", "icon": "sofa"},
                 {"value": "t3", "label": "T3", "icon": "armchair"},
                 {"value": "t4_plus", "label": "T4 ou plus", "icon": "building"},
                 {"value": "maison", "label": "Maison", "icon": "house"}],
             "next": "surface"},
            {"id": "surface", "type": "slider", "title": "Quelle est la surface approximative ?",
             "min": 10, "max": 400, "step": 5, "unit": "m²", "next": "etage_depart"},
            {"id": "etage_depart", "type": "number", "title": "À quel étage se trouve le logement de départ ?",
             "help": "0 pour un rez-de-chaussée ou une maison de plain-pied.", "min": 0, "max": 40,
             "routes": [{"when": {"field": "etage_depart", "op": "gt", "value": 0}, "goto": "ascenseur_depart"}],
             "next": "distance"},
            {"id": "ascenseur_depart", "type": "yes_no", "title": "Y a-t-il un ascenseur au départ ?", "next": "distance"},
            {"id": "distance", "type": "single_choice", "title": "Où déménagez-vous ?",
             "options": [
                 {"value": "meme_ville", "label": "Dans la même ville", "icon": "map-pin"},
                 {"value": "moins_100km", "label": "À moins de 100 km", "icon": "truck"},
                 {"value": "plus_100km", "label": "À plus de 100 km", "icon": "route"},
                 {"value": "international", "label": "À l'étranger", "icon": "globe"}],
             "next": "etage_arrivee"},
            {"id": "etage_arrivee", "type": "number", "required": False, "title": "À quel étage emménagez-vous ?",
             "help": "0 pour un rez-de-chaussée. Passez si vous ne savez pas encore.", "min": 0, "max": 40,
             "routes": [{"when": {"field": "etage_arrivee", "op": "gt", "value": 0}, "goto": "ascenseur_arrivee"}],
             "next": "date_souhaitee"},
            {"id": "ascenseur_arrivee", "type": "yes_no", "title": "Y a-t-il un ascenseur à l'arrivée ?", "next": "date_souhaitee"},
            {"id": "date_souhaitee", "type": "date", "title": "À quelle date souhaitez-vous déménager ?", "next": "flexibilite"},
            {"id": "flexibilite", "type": "single_choice", "title": "Cette date est-elle flexible ?",
             "options": [
                 {"value": "date_fixe", "label": "Date fixe", "icon": "pin"},
                 {"value": "plus_ou_moins_semaine", "label": "À une semaine près", "icon": "move-horizontal"},
                 {"value": "flexible", "label": "Très flexible", "icon": "leaf"}],
             "next": "prestations"},
            {"id": "prestations", "type": "multi_choice", "required": False,
             "title": "Avez-vous besoin de services complémentaires ?",
             "options": [
                 {"value": "emballage", "label": "Emballage des cartons", "icon": "package"},
                 {"value": "demontage", "label": "Démontage / remontage des meubles", "icon": "nut"},
                 {"value": "garde_meuble", "label": "Garde-meuble", "icon": "warehouse"},
                 {"value": "objets_lourds", "label": "Piano ou objets lourds", "icon": "piano"},
                 {"value": "nettoyage", "label": "Nettoyage", "icon": "spray-can"}],
             "next": "photos"},
            _photos(),
            PRECISIONS,
        ],
        "service_rules": [
            {"when": {"field": "logement_depart", "op": "in", "value": ["studio", "t2"]}, "service": "visio_estimation"},
            {"service": "visite_estimation"},
        ],
    },
}

GENERIQUE: dict[str, Any] = {
    "code": "generique",
    "label": "Autre activité",
    "services": [
        {"key": "rendez_vous", "name": "Premier rendez-vous", "meeting_type": "at_location",
         "duration_min": 45, "min_notice_min": 240, "max_horizon_days": 60,
         "description": "Un premier échange pour comprendre votre besoin."},
        {"key": "appel", "name": "Appel téléphonique", "meeting_type": "phone",
         "duration_min": 20, "min_notice_min": 120, "max_horizon_days": 30,
         "description": "Un échange rapide par téléphone."},
    ],
    "flow": {
        "intro": "Bonjour ! Je vais vous aider à organiser votre rendez-vous. Pour commencer, quel est votre besoin ?",
        "steps": [
            {"id": "besoin", "type": "single_choice", "title": "Quel est l'objet de votre demande ?",
             "options": [
                 {"value": "premier_rdv", "label": "Un premier rendez-vous", "icon": "hand"},
                 {"value": "devis", "label": "Une demande de devis", "icon": "notebook-pen"},
                 {"value": "suivi", "label": "Le suivi d'une demande en cours", "icon": "repeat"},
                 {"value": "autre", "label": "Autre", "icon": "message-circle"}],
             "next": "description"},
            {"id": "description", "type": "long_text", "title": "Décrivez votre besoin en quelques mots",
             "next": "delai"},
            {"id": "delai", "type": "single_choice", "title": "Dans quel délai ?", "options": DELAI_OPTIONS,
             "next": "photos"},
            _photos(),
            PRECISIONS,
        ],
        "service_rules": [
            {"when": {"field": "besoin", "op": "eq", "value": "suivi"}, "service": "appel"},
            {"service": "rendez_vous"},
        ],
    },
}

GARAGE: dict[str, Any] = {
    "code": "garage",
    "label": "Garage et atelier automobile",
    "services": [
        {"key": "rdv_atelier", "name": "Rendez-vous atelier", "meeting_type": "at_location",
         "duration_min": 60, "min_notice_min": 240, "max_horizon_days": 30,
         "description": "Déposez votre véhicule à l'atelier à l'heure convenue."},
        {"key": "diagnostic", "name": "Diagnostic", "meeting_type": "at_location",
         "duration_min": 45, "min_notice_min": 120, "max_horizon_days": 21,
         "description": "Nous identifions l'origine du problème et vous remettons un devis."},
        {"key": "appel_conseil", "name": "Appel conseil", "meeting_type": "phone",
         "duration_min": 15, "min_notice_min": 60, "max_horizon_days": 14,
         "description": "Un échange rapide pour vous orienter avant de venir."},
    ],
    "flow": {
        "intro": "Bonjour ! Dites-nous ce dont votre véhicule a besoin, puis choisissez votre créneau.",
        "steps": [
            {"id": "besoin", "type": "single_choice", "title": "De quoi votre véhicule a-t-il besoin ?",
             "options": [
                 {"value": "entretien", "label": "Entretien / révision", "icon": "wrench"},
                 {"value": "panne", "label": "Panne ou bruit anormal", "icon": "circle-help"},
                 {"value": "pneus", "label": "Pneus", "icon": "car"},
                 {"value": "freins", "label": "Freins", "icon": "shield-check"},
                 {"value": "climatisation", "label": "Climatisation", "icon": "snowflake"},
                 {"value": "carrosserie", "label": "Carrosserie", "icon": "paint-roller"},
                 {"value": "controle_technique", "label": "Préparation au contrôle technique", "icon": "check"}],
             "routes": [{"when": {"field": "besoin", "op": "eq", "value": "panne"}, "goto": "symptomes"}],
             "next": "vehicule"},
            {"id": "symptomes", "type": "long_text", "title": "Décrivez ce que vous constatez",
             "placeholder": "Ex. : voyant moteur allumé, bruit en freinant, démarrage difficile…", "next": "roulant"},
            {"id": "roulant", "type": "yes_no", "title": "Le véhicule peut-il rouler jusqu'au garage ?",
             "help": "Si ce n'est pas le cas, nous vous rappelons pour organiser la suite.", "next": "vehicule"},
            {"id": "vehicule", "type": "text", "title": "Quel est votre véhicule ?",
             "placeholder": "Marque, modèle et année (ex. : Peugeot 208, 2019)", "next": "kilometrage"},
            {"id": "kilometrage", "type": "number", "required": False, "title": "Kilométrage approximatif",
             "min": 0, "max": 999999, "unit": "km", "next": "delai"},
            {"id": "delai", "type": "single_choice", "title": "Pour quand ?",
             "options": [
                 {"value": "au_plus_vite", "label": "Au plus vite", "icon": "zap"},
                 {"value": "cette_semaine", "label": "Cette semaine", "icon": "calendar"},
                 {"value": "flexible", "label": "Je suis flexible", "icon": "leaf"}],
             "next": "photos"},
            _photos(),
            PRECISIONS,
        ],
        "service_rules": [
            {"when": {"field": "roulant", "op": "eq", "value": False}, "service": "appel_conseil"},
            {"when": {"field": "besoin", "op": "eq", "value": "panne"}, "service": "diagnostic"},
            {"service": "rdv_atelier"},
        ],
    },
}

IMMOBILIER: dict[str, Any] = {
    "code": "immobilier",
    "label": "Agence immobilière",
    "services": [
        {"key": "estimation", "name": "Estimation sur place", "meeting_type": "on_site",
         "duration_min": 60, "buffer_after_min": 30, "min_notice_min": 1440, "max_horizon_days": 30,
         "description": "Un conseiller visite votre bien et vous remet une estimation argumentée."},
        {"key": "rdv_agence", "name": "Rendez-vous en agence", "meeting_type": "at_location",
         "duration_min": 45, "min_notice_min": 240, "max_horizon_days": 30,
         "description": "Un échange en agence pour préparer votre projet."},
        {"key": "visite_bien", "name": "Visite d'un bien", "meeting_type": "at_location",
         "duration_min": 45, "buffer_after_min": 30, "min_notice_min": 240, "max_horizon_days": 30,
         "description": "Rendez-vous à l'agence, puis visite avec votre conseiller. Dites-nous quel bien vous intéresse."},
        {"key": "appel_conseil", "name": "Appel avec un conseiller", "meeting_type": "phone",
         "duration_min": 20, "min_notice_min": 120, "max_horizon_days": 21,
         "description": "Un premier échange téléphonique."},
    ],
    "flow": {
        "intro": "Bonjour ! Quelques questions sur votre projet immobilier, puis choisissez votre rendez-vous.",
        "steps": [
            {"id": "projet", "type": "single_choice", "title": "Quel est votre projet ?",
             "options": [
                 {"value": "vendre", "label": "Vendre un bien", "icon": "euro"},
                 {"value": "mettre_en_location", "label": "Mettre un bien en location", "icon": "key-round"},
                 {"value": "acheter", "label": "Acheter", "icon": "house"},
                 {"value": "louer", "label": "Louer un logement", "icon": "building"}],
             "routes": [{"when": {"field": "projet", "op": "in", "value": ["acheter", "louer"]}, "goto": "recherche"}],
             "next": "type_bien"},
            {"id": "type_bien", "type": "single_choice", "title": "De quel type de bien s'agit-il ?",
             "options": [
                 {"value": "appartement", "label": "Appartement", "icon": "building-2"},
                 {"value": "maison", "label": "Maison", "icon": "house"},
                 {"value": "terrain", "label": "Terrain", "icon": "trees"},
                 {"value": "local", "label": "Local professionnel", "icon": "store"}],
             "next": "surface"},
            {"id": "surface", "type": "slider", "title": "Quelle est sa surface approximative ?",
             "min": 10, "max": 500, "step": 5, "unit": "m²", "next": "pieces"},
            {"id": "pieces", "type": "number", "required": False, "title": "Combien de pièces ?",
             "min": 1, "max": 20, "next": "delai"},
            {"id": "recherche", "type": "long_text", "title": "Quel bien vous intéresse, ou que cherchez-vous ?",
             "placeholder": "Référence ou adresse de l'annonce, sinon secteur, surface, budget…", "next": "delai"},
            {"id": "delai", "type": "single_choice", "title": "Dans quel délai ?", "options": DELAI_OPTIONS,
             "next": "photos"},
            _photos(),
            PRECISIONS,
        ],
        "service_rules": [
            {"when": {"field": "delai", "op": "eq", "value": "je_me_renseigne"}, "service": "appel_conseil"},
            {"when": {"field": "projet", "op": "in", "value": ["vendre", "mettre_en_location"]}, "service": "estimation"},
            {"service": "rdv_agence"},
        ],
    },
}

SALON_HOURS = [  # mardi au samedi, journée continue
    *[(d, "09:00", "19:00") for d in range(2, 7)],
]


def _salon(key: str, name: str, duration: int, description: str) -> dict[str, Any]:
    # Prix laissés vides : chaque salon saisit ses propres tarifs dans Paramètres › Prestations.
    return {"key": key, "name": name, "meeting_type": "at_location", "duration_min": duration,
            "slot_interval_min": 15, "min_notice_min": 60, "max_horizon_days": 60, "description": description}


def _choix_prestation(title: str, next_step: str) -> dict[str, Any]:
    return {"id": "prestation", "type": "service", "title": title,
            "help": "La durée est indiquée pour chaque prestation.", "next": next_step}


COIFFURE: dict[str, Any] = {
    "code": "coiffure",
    "label": "Salon de coiffure",
    "hours": SALON_HOURS,
    "services": [
        _salon("coupe_femme", "Coupe femme (shampoing, coupe, brushing)", 45, "Shampoing, coupe et coiffage."),
        _salon("coupe_homme", "Coupe homme", 30, "Shampoing, coupe et coiffage."),
        _salon("coupe_enfant", "Coupe enfant (moins de 12 ans)", 20, "Coupe adaptée aux plus jeunes."),
        _salon("brushing", "Shampoing et brushing", 30, "Mise en forme sans coupe."),
        _salon("couleur", "Couleur racines ou complète", 90, "Coloration avec shampoing et coiffage."),
        _salon("meches", "Mèches ou balayage", 120, "Éclaircissement par mèches ou balayage."),
        _salon("soin", "Soin profond", 30, "Soin nourrissant ou réparateur."),
        _salon("chignon", "Chignon et coiffure de soirée", 60, "Coiffure pour un mariage ou un événement."),
    ],
    "flow": {
        "intro": "Bonjour ! Choisissez votre prestation, puis le créneau qui vous convient.",
        "steps": [
            {**_choix_prestation("Quelle prestation souhaitez-vous ?", "longueur"),   # la longueur ne change rien à une coupe homme ou enfant : droit au créneau
             "routes": [{"when": {"field": "prestation", "op": "in", "value": ["coupe_homme", "coupe_enfant"]}, "goto": "precisions"}]},
            {"id": "longueur", "type": "single_choice", "title": "Quelle est la longueur de vos cheveux ?",
             "options": [
                 {"value": "courts", "label": "Courts", "icon": "scissors"},
                 {"value": "mi_longs", "label": "Mi-longs", "icon": "scissors"},
                 {"value": "longs", "label": "Longs", "icon": "scissors"},
                 {"value": "tres_longs", "label": "Très longs", "icon": "scissors"}],
             "next": "premiere_visite"},
            {"id": "premiere_visite", "type": "yes_no", "title": "Est-ce votre première visite au salon ?",
             "next": "inspiration"},
            {"id": "inspiration", "type": "photos", "required": False, "max_files": 3,
             "title": "Une photo d'inspiration ?",
             "help": "Facultatif : la coupe ou la couleur que vous aimeriez.", "next": "precisions"},
            {"id": "precisions", "type": "long_text", "required": False,
             "title": "Souhaitez-vous ajouter une précision ?",
             "placeholder": "Allergie, cheveux abîmés, coiffeur ou coiffeuse préféré(e)…"},
        ],
        "service_rules": [{"service": "coupe_femme"}],
    },
}

ONGLES: dict[str, Any] = {
    "code": "ongles",
    "label": "Prothésiste ongulaire",
    "hours": SALON_HOURS,
    "services": [
        _salon("pose_gel", "Pose complète gel ou capsules (mains)", 120, "Pose de gel ou de capsules avec mise en forme."),
        _salon("remplissage", "Remplissage gel", 90, "Entretien d'une pose existante (3 à 4 semaines)."),
        _salon("semi_permanent", "Vernis semi-permanent (mains)", 45, "Préparation des ongles et pose de vernis semi-permanent."),
        _salon("semi_permanent_pieds", "Vernis semi-permanent (pieds)", 45, "Préparation des ongles des pieds et pose."),
        _salon("depose", "Dépose seule", 30, "Retrait du gel, des capsules ou du semi-permanent."),
        _salon("manucure", "Manucure (sans vernis)", 30, "Soin des ongles et des cuticules."),
    ],
    "flow": {
        "intro": "Bonjour ! Choisissez votre prestation, puis le créneau qui vous convient.",
        "steps": [
            _choix_prestation("Quelle prestation souhaitez-vous ?", "ongles_actuels"),
            {"id": "ongles_actuels", "type": "single_choice", "title": "Qu'avez-vous actuellement sur les ongles ?",
             "help": "Une dépose peut demander un peu plus de temps.",
             "options": [
                 {"value": "rien", "label": "Rien, ongles naturels", "icon": "hand"},
                 {"value": "semi_permanent", "label": "Du vernis semi-permanent", "icon": "droplet"},
                 {"value": "gel_capsules", "label": "Du gel ou des capsules", "icon": "gem"}],
             "next": "decoration"},
            {"id": "decoration", "type": "single_choice", "required": False,
             "title": "Souhaitez-vous une décoration ?",
             "options": [
                 {"value": "aucune", "label": "Non, une couleur unie", "icon": "palette"},
                 {"value": "french", "label": "French", "icon": "sparkles"},
                 {"value": "nail_art", "label": "Nail art", "icon": "brush"}],
             "next": "inspiration"},
            {"id": "inspiration", "type": "photos", "required": False, "max_files": 3,
             "title": "Une photo d'inspiration ?",
             "help": "Facultatif : la forme, la couleur ou le décor que vous aimeriez.", "next": "precisions"},
            {"id": "precisions", "type": "long_text", "required": False,
             "title": "Souhaitez-vous ajouter une précision ?",
             "placeholder": "Forme souhaitée, longueur, couleur…"},
        ],
        "service_rules": [{"service": "semi_permanent"}],
    },
}

def _domicile(key: str, name: str, duration: int, description: str, notice: int = 720) -> dict[str, Any]:
    # Prestation au domicile du client (adresse demandée) ; prix laissés vides, saisis par le professionnel.
    return {"key": key, "name": name, "meeting_type": "on_site", "duration_min": duration, "slot_interval_min": 30,
            "min_notice_min": notice, "max_horizon_days": 60, "buffer_after_min": 30, "description": description}


MENAGE: dict[str, Any] = {
    "code": "menage",
    "label": "Ménage à domicile",
    "hours": [(d, "08:00", "19:00") for d in range(1, 7)],  # lundi au samedi
    "services": [
        _domicile("menage_2h", "Ménage 2 heures", 120, "Entretien courant : sols, poussière, cuisine, salle de bain."),
        _domicile("menage_3h", "Ménage 3 heures", 180, "Entretien complet d'un logement familial."),
        _domicile("grand_menage", "Grand ménage (4 heures)", 240, "Nettoyage en profondeur : vitres, placards, électroménager."),
        _domicile("repassage", "Repassage (2 heures)", 120, "Repassage du linge au domicile."),
        _domicile("fin_de_bail", "Ménage de fin de bail (5 heures)", 300, "Logement vide remis propre pour l'état des lieux."),
        _domicile("visite", "Première visite (30 min)", 30, "Rencontre et visite du logement avant une prestation régulière."),
    ],
    "flow": {
        "intro": "Bonjour ! Choisissez votre prestation, puis le créneau qui vous convient.",
        "steps": [
            _choix_prestation("Quelle prestation souhaitez-vous ?", "frequence"),
            {"id": "frequence", "type": "single_choice", "title": "À quelle fréquence ?",
             "options": [
                 {"value": "une_fois", "label": "Une seule fois", "icon": "calendar"},
                 {"value": "hebdo", "label": "Chaque semaine", "icon": "calendar"},
                 {"value": "quinzaine", "label": "Toutes les deux semaines", "icon": "calendar"},
                 {"value": "mensuel", "label": "Une fois par mois", "icon": "calendar"}],
             "next": "surface"},
            {"id": "surface", "type": "slider", "title": "Quelle est la surface du logement ?",
             "min": 10, "max": 300, "step": 5, "unit": "m²", "next": "logement"},
            {"id": "logement", "type": "single_choice", "title": "Il s'agit…",
             "options": [
                 {"value": "appartement", "label": "D'un appartement", "icon": "building"},
                 {"value": "maison", "label": "D'une maison", "icon": "house"}],
             "next": "produits"},
            {"id": "produits", "type": "single_choice", "title": "Pour les produits et le matériel…",
             "options": [
                 {"value": "client", "label": "J'ai tout sur place", "icon": "house"},
                 {"value": "pro", "label": "Merci d'apporter les vôtres", "icon": "package"}],
             "next": "animaux"},
            {"id": "animaux", "type": "yes_no", "title": "Y a-t-il des animaux dans le logement ?", "next": "precisions"},
            {"id": "precisions", "type": "long_text", "required": False,
             "title": "Souhaitez-vous ajouter une précision ?",
             "placeholder": "Accès, code, pièces prioritaires, remise des clés…"},
        ],
        "service_rules": [{"service": "menage_2h"}],
    },
}

GARDE_ENFANTS: dict[str, Any] = {
    "code": "garde_enfants",
    "label": "Baby-sitting et garde d'enfants",
    "hours": [(d, "07:00", "23:00") for d in range(1, 8)],  # tous les jours, soirées comprises
    "services": [
        _domicile("garde_3h", "Garde à domicile (3 heures)", 180, "Garde des enfants à la maison : jeux, repas, coucher."),
        _domicile("sortie_ecole", "Sortie d'école et goûter (2 heures)", 120, "Récupération à l'école, goûter, devoirs."),
        _domicile("soiree", "Soirée baby-sitting (4 heures)", 240, "Garde en soirée, repas et coucher des enfants."),
        _domicile("journee", "Journée complète (8 heures)", 480, "Garde sur la journée, vacances ou jour sans école."),
        _domicile("rencontre", "Rencontre avec la famille (30 min)", 30, "Faire connaissance avant une première garde."),
    ],
    "flow": {
        "intro": "Bonjour ! Choisissez le type de garde, puis le créneau qui vous convient.",
        "steps": [
            _choix_prestation("De quel type de garde avez-vous besoin ?", "enfants"),
            {"id": "enfants", "type": "number", "title": "Combien d'enfants faut-il garder ?",
             "min": 1, "max": 6, "unit": "enfant(s)", "next": "ages"},
            {"id": "ages", "type": "multi_choice", "title": "Quel âge ont-ils ?",
             "options": [
                 {"value": "bebe", "label": "Moins de 1 an", "icon": "baby"},
                 {"value": "1_3", "label": "1 à 3 ans", "icon": "baby"},
                 {"value": "3_6", "label": "3 à 6 ans", "icon": "smile"},
                 {"value": "6_10", "label": "6 à 10 ans", "icon": "smile"},
                 {"value": "10_plus", "label": "Plus de 10 ans", "icon": "smile"}],
             "next": "regulier"},
            {"id": "regulier", "type": "single_choice", "title": "C'est pour…",
             "options": [
                 {"value": "ponctuel", "label": "Une garde ponctuelle", "icon": "calendar"},
                 {"value": "regulier", "label": "Une garde régulière", "icon": "calendar"}],
             "next": "animaux"},
            {"id": "animaux", "type": "yes_no", "title": "Y a-t-il des animaux à la maison ?", "next": "infos"},
            {"id": "infos", "type": "long_text", "required": False,
             "title": "Des informations utiles pour la garde ?",
             "placeholder": "Habitudes, repas, sortie d'école à prévoir, consignes…"},
        ],
        "service_rules": [{"service": "garde_3h"}],
    },
}

def _structure(key: str, name: str, duration: int, description: str) -> dict[str, Any]:
    # Rendez-vous dans les locaux (visite, inscription) ; prix laissés vides.
    return {"key": key, "name": name, "meeting_type": "at_location", "duration_min": duration, "slot_interval_min": 15,
            "min_notice_min": 1440, "max_horizon_days": 90, "description": description}


CRECHE: dict[str, Any] = {
    "code": "creche",
    "label": "Crèche et micro-crèche",
    "hours": [(d, "09:00", "18:00") for d in range(1, 6)],  # lundi au vendredi
    "services": [
        _structure("visite", "Visite de la crèche (45 min)", 45, "Découverte des lieux, de l'équipe et du projet pédagogique."),
        _structure("inscription", "Rendez-vous d'inscription (1 heure)", 60, "Dossier d'inscription, contrat et calendrier d'accueil."),
        _structure("adaptation", "Premier temps d'adaptation (1 heure)", 60, "Premier moment de l'enfant à la crèche, avec un parent."),
        _structure("occasionnel", "Accueil occasionnel (demi-journée)", 240, "Une demi-journée d'accueil ponctuel, selon les places disponibles."),
    ],
    "flow": {
        "intro": "Bonjour ! Choisissez le rendez-vous souhaité, puis le créneau qui vous convient.",
        "steps": [
            _choix_prestation("Quel rendez-vous souhaitez-vous ?", "age"),
            {"id": "age", "type": "single_choice", "title": "Quel âge a votre enfant ?",
             "options": [
                 {"value": "a_naitre", "label": "Il n'est pas encore né", "icon": "heart"},
                 {"value": "0_6_mois", "label": "Moins de 6 mois", "icon": "baby"},
                 {"value": "6_12_mois", "label": "6 à 12 mois", "icon": "baby"},
                 {"value": "1_2_ans", "label": "1 à 2 ans", "icon": "smile"},
                 {"value": "2_3_ans", "label": "2 à 3 ans", "icon": "smile"}],
             "next": "entree"},
            {"id": "entree", "type": "date", "title": "À partir de quand souhaitez-vous un accueil ?", "next": "jours"},
            {"id": "jours", "type": "multi_choice", "title": "Quels jours souhaitez-vous ?",
             "options": [
                 {"value": "lundi", "label": "Lundi", "icon": "calendar"},
                 {"value": "mardi", "label": "Mardi", "icon": "calendar"},
                 {"value": "mercredi", "label": "Mercredi", "icon": "calendar"},
                 {"value": "jeudi", "label": "Jeudi", "icon": "calendar"},
                 {"value": "vendredi", "label": "Vendredi", "icon": "calendar"}],
             "next": "rythme"},
            {"id": "rythme", "type": "single_choice", "title": "Quel type d'accueil ?",
             "options": [
                 {"value": "regulier", "label": "Accueil régulier", "icon": "repeat"},
                 {"value": "occasionnel", "label": "Accueil occasionnel", "icon": "calendar"},
                 {"value": "ne_sais_pas", "label": "Je ne sais pas encore", "icon": "circle-help"}],
             "next": "infos"},
            {"id": "infos", "type": "long_text", "required": False,
             "title": "Souhaitez-vous ajouter une précision ?",
             "placeholder": "Horaires souhaités, frères et sœurs, questions pour l'équipe…"},
        ],
        "service_rules": [{"service": "visite"}],
    },
}

PET_SITTING: dict[str, Any] = {
    "code": "pet_sitting",
    "label": "Pet sitting et garde d'animaux",
    "hours": [(d, "07:00", "21:00") for d in range(1, 8)],  # tous les jours
    "services": [
        _domicile("visite_30", "Visite à domicile (30 min)", 30, "Repas, eau, litière, câlins et nouvelles en photo.", notice=360),
        _domicile("visite_60", "Visite à domicile (1 heure)", 60, "Visite longue : repas, jeux, soins simples.", notice=360),
        _domicile("promenade", "Promenade du chien (1 heure)", 60, "Promenade avec récupération et retour au domicile.", notice=360),
        _domicile("soiree", "Garde en soirée (4 heures)", 240, "Présence au domicile en soirée auprès de l'animal.", notice=360),
        _domicile("rencontre", "Rencontre avec l'animal (30 min)", 30, "Faire connaissance, remise des clés et consignes.", notice=360),
    ],
    "flow": {
        "intro": "Bonjour ! Choisissez la prestation, puis le créneau qui vous convient.",
        "steps": [
            _choix_prestation("Quelle prestation souhaitez-vous ?", "animaux"),
            {"id": "animaux", "type": "multi_choice", "title": "Quel(s) animal(aux) faut-il garder ?",
             "options": [
                 {"value": "chien", "label": "Chien", "icon": "dog"},
                 {"value": "chat", "label": "Chat", "icon": "cat"},
                 {"value": "lapin_rongeur", "label": "Lapin ou rongeur", "icon": "rabbit"},
                 {"value": "oiseau", "label": "Oiseau", "icon": "bird"},
                 {"value": "autre", "label": "Autre animal", "icon": "paw-print"}],
             "next": "nombre"},
            {"id": "nombre", "type": "number", "title": "Combien d'animaux ?", "min": 1, "max": 10, "unit": "animal(aux)",
             "next": "periode"},
            {"id": "periode", "type": "single_choice", "title": "C'est pour…",
             "options": [
                 {"value": "une_fois", "label": "Une seule fois", "icon": "calendar"},
                 {"value": "vacances", "label": "Plusieurs jours (vacances)", "icon": "calendar-range"},
                 {"value": "regulier", "label": "Chaque semaine", "icon": "repeat"}],
             "next": "cles"},
            {"id": "cles", "type": "single_choice", "title": "Pour l'accès au logement…",
             "options": [
                 {"value": "main_propre", "label": "Remise des clés en main propre", "icon": "key-round"},
                 {"value": "boite", "label": "Boîte à clés ou digicode", "icon": "key-round"},
                 {"value": "voisin", "label": "Un voisin ou le gardien", "icon": "users"}],
             "next": "consignes"},
            {"id": "consignes", "type": "long_text", "required": False,
             "title": "Des consignes pour votre animal ?",
             "placeholder": "Nom, caractère, repas, promenade, traitement à donner…"},
        ],
        "service_rules": [{"service": "visite_30"}],
    },
}

# Aucune question de santé dans ces trois modèles : ce sont des données sensibles, à échanger de vive voix.
BIEN_ETRE: dict[str, Any] = {
    "code": "bien_etre",
    "label": "Bien-être et massage",
    "hours": [(d, "09:30", "19:30") for d in range(1, 7)],  # lundi au samedi
    "services": [
        _salon("massage_30", "Massage dos et nuque (30 min)", 30, "Une pause courte, dos et nuque."),
        _salon("massage_60", "Massage relaxant (1 heure)", 60, "Corps entier, à l'huile ou au sec."),
        _salon("massage_90", "Massage relaxant (1 h 30)", 90, "Le temps long, corps entier."),
        _salon("reflexologie", "Réflexologie plantaire (1 heure)", 60, "Séance de détente par les pieds."),
        _salon("soin_visage", "Soin du visage (1 heure)", 60, "Nettoyage, massage et masque."),
        _salon("duo", "Massage en duo (1 heure)", 60, "À deux, dans la même pièce."),
    ],
    "flow": {
        "intro": "Bonjour ! Choisissez votre moment, puis le créneau qui vous convient.",
        "steps": [
            _choix_prestation("Quelle séance souhaitez-vous ?", "pour_qui"),
            {"id": "pour_qui", "type": "single_choice", "title": "C'est pour…",
             "options": [
                 {"value": "moi", "label": "Moi", "icon": "smile"},
                 {"value": "cadeau", "label": "Un cadeau", "icon": "heart"},
                 {"value": "deux", "label": "Nous deux", "icon": "users"}],
             "next": "ambiance"},
            {"id": "ambiance", "type": "single_choice", "required": False, "title": "Quelle pression préférez-vous ?",
             "options": [
                 {"value": "douce", "label": "Douce", "icon": "leaf"},
                 {"value": "moyenne", "label": "Moyenne", "icon": "hand"},
                 {"value": "appuyee", "label": "Appuyée", "icon": "zap"}],
             "next": "premiere_visite"},
            {"id": "premiere_visite", "type": "yes_no", "title": "Est-ce votre première séance ici ?", "next": "precisions"},
            {"id": "precisions", "type": "long_text", "required": False,
             "title": "Souhaitez-vous ajouter une précision ?",
             "help": "N'écrivez pas d'information de santé ici : nous en parlerons ensemble sur place.",
             "placeholder": "Musique, parfum d'huile, arrivée un peu en avance…"},
        ],
        "service_rules": [{"service": "massage_60"}],
    },
}

COACHING: dict[str, Any] = {
    "code": "coaching",
    "label": "Coaching et accompagnement",
    "hours": [(d, "09:00", "19:00") for d in range(1, 6)],  # lundi au vendredi
    "services": [
        {"key": "decouverte", "name": "Appel découverte (30 min)", "meeting_type": "phone", "duration_min": 30,
         "slot_interval_min": 30, "min_notice_min": 240, "max_horizon_days": 45, "description": "Faire connaissance et voir si l'accompagnement vous convient."},
        {"key": "seance_visio", "name": "Séance en visio (1 heure)", "meeting_type": "video", "duration_min": 60, "buffer_after_min": 15,
         "slot_interval_min": 30, "min_notice_min": 720, "max_horizon_days": 90, "description": "Séance individuelle à distance."},
        {**_salon("seance_cabinet", "Séance au cabinet (1 heure)", 60, "Séance individuelle, en face à face."), "buffer_after_min": 15, "min_notice_min": 720},
        {**_salon("bilan", "Séance de bilan (1 h 30)", 90, "Faire le point et fixer la suite."), "buffer_after_min": 15, "min_notice_min": 720},
    ],
    "flow": {
        "intro": "Bonjour ! Quelques questions pour préparer notre échange, puis vous choisissez votre créneau.",
        "steps": [
            _choix_prestation("Quel rendez-vous souhaitez-vous ?", "sujet"),
            {"id": "sujet", "type": "single_choice", "title": "Sur quoi souhaitez-vous avancer ?",
             "options": [
                 {"value": "carriere", "label": "Carrière, reconversion", "icon": "route"},
                 {"value": "equipe", "label": "Équipe, management", "icon": "users"},
                 {"value": "entreprise", "label": "Mon entreprise", "icon": "store"},
                 {"value": "organisation", "label": "Organisation, équilibre", "icon": "calendar-days"},
                 {"value": "autre", "label": "Autre sujet", "icon": "message-circle"}],
             "next": "deja"},
            {"id": "deja", "type": "yes_no", "title": "Avez-vous déjà été accompagné par un coach ?", "next": "objectif"},
            {"id": "objectif", "type": "long_text", "required": False, "title": "Qu'aimeriez-vous avoir changé dans trois mois ?",
             "help": "Quelques mots suffisent. Gardez ce qui est intime pour notre échange.",
             "placeholder": "Avoir choisi ma voie, déléguer davantage…"},
        ],
        "service_rules": [{"service": "decouverte"}],
    },
}

SPORT: dict[str, Any] = {
    "code": "sport",
    "label": "Coach sportif et cours particuliers",
    "hours": [*[(d, "07:00", "20:30") for d in range(1, 6)], (6, "08:00", "13:00")],
    "services": [
        _salon("essai", "Séance d'essai (45 min)", 45, "Faire connaissance et fixer un objectif."),
        _salon("seance_salle", "Séance individuelle en salle (1 heure)", 60, "Échauffement, travail ciblé, retour au calme."),
        _domicile("seance_domicile", "Séance à domicile (1 heure)", 60, "Le matériel est apporté.", notice=720),
        _salon("duo", "Séance en duo (1 heure)", 60, "À deux, même créneau, même objectif."),
        _salon("yoga_pilates", "Yoga ou Pilates, cours particulier (1 heure)", 60, "Cours adapté à votre niveau."),
    ],
    "flow": {
        "intro": "Bonjour ! Choisissez votre séance, puis le créneau qui vous convient.",
        "steps": [
            _choix_prestation("Quelle séance souhaitez-vous ?", "objectif"),
            {"id": "objectif", "type": "single_choice", "title": "Quel est votre objectif ?",
             "options": [
                 {"value": "reprise", "label": "Reprendre en douceur", "icon": "leaf"},
                 {"value": "forme", "label": "Garder la forme", "icon": "heart"},
                 {"value": "force", "label": "Prendre en force", "icon": "dumbbell"},
                 {"value": "course", "label": "Préparer une course", "icon": "route"}],
             "next": "niveau"},
            {"id": "niveau", "type": "single_choice", "title": "Aujourd'hui, vous bougez…",
             "options": [
                 {"value": "peu", "label": "Rarement", "icon": "sofa"},
                 {"value": "un_peu", "label": "Une fois par semaine", "icon": "calendar"},
                 {"value": "souvent", "label": "Deux fois ou plus", "icon": "zap"}],
             "next": "precisions"},
            {"id": "precisions", "type": "long_text", "required": False,
             "title": "Souhaitez-vous ajouter une précision ?",
             "help": "N'écrivez pas d'information de santé ici : nous en parlerons ensemble avant la séance.",
             "placeholder": "Matériel sur place, date d'une course, horaires préférés…"},
        ],
        "service_rules": [{"service": "essai"}],
    },
}

TEMPLATES: dict[str, dict[str, Any]] = {
    t["code"]: t for t in (RENOVATION, DEMENAGEMENT, GARAGE, IMMOBILIER, COIFFURE, ONGLES, MENAGE, GARDE_ENFANTS, CRECHE, PET_SITTING, BIEN_ETRE, COACHING, SPORT, GENERIQUE)
}


def get_template(code: str) -> dict[str, Any]:
    return TEMPLATES.get(code, GENERIQUE)


def template_flow(code: str) -> FlowDefinition:
    return FlowDefinition.model_validate(get_template(code)["flow"])
