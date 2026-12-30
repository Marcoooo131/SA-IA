"""Tout l'espace à la voix : fermetures, horaires, prestations, prix, clients, avis, fidélité, promotions, congés, appels manqués, page, publications.

Une phrase est reconnue par une règle lisible (ORDERS), sans intelligence artificielle. Une lecture répond tout de suite ; un changement devient une carte,
et `run` ne l'exécute qu'après l'accord de la personne, par la fonction de l'écran habituel. Les droits sont vérifiés deux fois : en préparant et en faisant.
L'argent, l'abonnement et les suppressions définitives ne se font pas d'ici : Veanio ouvre la bonne page, la personne décide.
"""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import BackgroundTasks, HTTPException
from pydantic import ValidationError

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import ROLE_LEVEL, Auth
from ..errors import api_error
from ..telephony import phone
from ..words import chez
from . import billing, business, clients, employees, hours, instagram, lots, loyalty, missed_calls, promotions, referrals, reviews, settings_api, stock, support, waitlist
from .understand import CALLED, COMMON, DAYS, MONTHS, NUMBERS, TOLD, day_name, digits, find_length, find_period, find_time, plain, spoken

NOON = time(employees.NOON // 60)
WEEKDAY = "|".join(DAYS)
P = r"(?:la |le |les |l'|ma |mon |mes |ta |ton |tes |cette |une |un |des )?"
CREATE = r"(?:ajoute|ajouter|cree|creer|enregistre|fais|prepare|lance|mets|redige)(?:[- ]moi)?"
CHANGE = r"(?:passe|mets|change|changer|fixe|augmente|baisse|modifie|remplace|corrige)"

# Lues dans l'ordre, sur la demande sans accents. Les lectures d'abord quand leur début est plus précis.
ORDERS: tuple[tuple[str, str], ...] = (
    ("aide", r"\bque (?:sais|peux)[- ]tu faire\b|\bqu'est[- ]ce que tu (?:sais|peux) faire\b|\ba quoi (?:tu sers|sers[- ]tu)\b|\btu (?:sais|peux) faire quoi\b|^aide(?:[- ]moi)?$"),
    ("argent", r"^(?!.*\bcombien\b).*\b(?:resilie|resilier|rembourse|rembourser|paie|paye|payer|achete|acheter)\b|\bsupprime\w* (?:mon compte|mon espace|la fiche|le client|la cliente|tous les)\b|\bchange\w* (?:de forfait|ma carte bancaire)\b"),
    ("devis", rf"^(?:{CREATE}|ecris|envoie)\b.*\b(?:devis|factures?)\b(?: (?:pour|a|de) (.+))?"),
    ("semaine", rf"^(?:ferme|fermer|je ferme|on ferme|ouvre|ouvrir|j'ouvre|on ouvre|je travaille|je bosse|je (?:ne )?(?:travaille|bosse) (?:pas|plus))\b.*\b(?:tous les|chaque|le) ({WEEKDAY})s?\b(?! \d)(.*)|\bhoraires? (?:du|de|des|le) ({WEEKDAY})s?\b(?! \d)(.*\d.*)"),
    ("aller", r"^(?:ouvre|ouvrir|va|aller|emmene[- ]moi)\b(?: (?:dans|sur|a|aux?|vers))? (.+)$"),
    ("absence", r"^(?!qui\b|elle\b|il\b)([a-z-]+) (?:est|sera) (?:absente?|en conges?|en vacances|malade|indisponible)\b(.*)"),
    ("fermer", r"^(?:ferme|fermer|bloque|bloquer|je ferme|on ferme|on est fermes?|(?:le |l'|mon )?(?:salon|institut|garage|etablissement|entreprise|cabinet) (?:est|sera) fermee?|je bloque|je (?:suis|serai) (?:en conges?|en vacances|absente?|indisponible)|je (?:ne )?(?:travaille|travaillerai|bosse|serai) pas(?: la)?|je pars en (?:vacances|conges?)|(?:mets|mettre|cale|note|prends|ajoute)(?:[- ]moi)? (?:une |ma )?pause|je prends (?:un |mes |des |quelques )?(?:conges?|vacances|jours?)|mets[- ]moi en (?:conges?|vacances)|pose(?:[- ]moi)? (?:un |mes |des )?conges?)\b(.*)"),
    ("fermer", r"^(?=.*\d ?h)(?:je (?:suis|serai) .+|j'ai .+)[, ]+(?:donc |alors |du coup )?(?:bloque|ferme)(?:[- ]moi)?(?: (?:ca|ce creneau|l'agenda|mon agenda|le creneau))?$()"),
    ("rouvrir", r"^(?:rouvre|rouvrir|reouvre|reouvrir|debloque|debloquer|(?:annule|supprime|enleve) (?:la |ma |mes |l'|mon )?(?:fermeture|absence|vacances|conges?|blocage))\b(.*)"),
    ("ouvrir", rf"^(?:ouvre|ouvrir|j'ouvre|on ouvre|je travaille)\b(?=.*(?:\d ?h|\b(?:{WEEKDAY}|demain|{'|'.join(MONTHS)})\b))(.*)"),
    ("employe_nouveau", r"^(?:ajoute|ajouter|cree|creer|enregistre|inscris|invite)(?:[- ]moi)? (?:une? |la |le )?(?:nouve(?:l|lle|au) )?(?:employee?|salariee?|collegue|collaborat(?:eur|rice)|apprentie?|intervenante?|coiffeu(?:r|se))\b(.*)|^(?:(?:une? )?nouve(?:l|lle|au) )(?:employee?|salariee?|collaborat(?:eur|rice))\b(.*)"),
    ("equipe_planning", r"^(?:quel est |montre(?:[- ]moi)? |donne(?:[- ]moi)? )?(?:le |l')?(?:planning|agenda|programme|journee) (?:de |d')([a-z-]+)\b(?= |$)(.*)$"),
    ("client_nouveau", r"^(?:ajoute|ajouter|enregistre) (.+) comme (?:nouve(?:au|lle) )?cliente?$|^(?:(?:ajoute|ajouter|cree|creer|enregistre)(?:[- ]moi)? (?:une? |le |la )?(?:nouve(?:au|lle) )?|(?:(?:j'ai|c'est|il y a|y a) )?(?:une? )?nouve(?:au|lle) )(?:client|cliente|fiche(?: client)?)\b(?!.*\d ?h(?:\d\d)?\b)(?: pour)? ?:? ?(.*)"),
    ("prestation_nouvelle", rf"^{CREATE} (?:une |la )?(?:nouvelle )?prestation ?:? ?(.+)"),
    ("prestation_cacher", r"^(?:masque|cache|desactive|retire|supprime|enleve) (?:la |ma )?prestation (.+)"),
    ("prestation_montrer", r"^(?:reactive|remets|affiche|active) (?:la |ma )?prestation (.+)"),
    ("prix", rf"^({CHANGE})\b (.+?) (a|de|par) (\d+(?:[.,]\d{{1,2}})?) ?(?:€|euros?)(?!\w)|^{CHANGE}\b {P}(?:prix|tarif) (?:de |du |d')(.+)$|^{P}(.+?) (?:passe|passera|coute|coutera|c'est) (?:maintenant |desormais )?(?:a )?(\d+(?:[.,]\d{{1,2}})?) ?(?:€|euros?)(?!\w)|^(?:(?:mets|passe|rends|laisse) )?(?:la|le|les|l') ?(?P<free>.+?) (?:c'est |est |sont |devient |a |en )?(?:maintenant |desormais )?(?:gratuit(?:e|s|es)?|offert(?:e|s|es)?)$"),
    ("duree", rf"^({CHANGE})\b (.+?) (a|de|par) (\d{{1,3}}) ?(?:min|mins|minutes?)\b"),
    ("abonnement_detail", r"\b(?:paye|paie|payer|abonnement|prix|combien|coute)\b.*\b(?:a l'annee|par an|annuel\w*)\b|\b(?:sms|credits?) (?:en plus|de plus|supplementaires?|au[- ]dela)\b|\bcombien (?:coutent?|c'est|valent?) (?:les |un |le |des )?sms\b|\bsms\b.*\b(?:mange\w*|compt\w+|pris|decompt\w+|utilis\w+|consomm\w+)\b.*\b(?:mes|les|dans)\b.*\b(?:100|cent|sms|credits?|forfait)\b"),
    ("abonnement", r"\bcombien (?:coute|vaut) (?:l'|mon |votre |ton )?(?:abonnement|veanio|application|appli)\b|^(?:et )?(?:si )?j'arrete\b|\bresili(?:er|ation)\b|\b(?:un|sans) engagement\b|\bcombien de (?:sms|credits)\b(?=.*\breste)"),
    ("prestations", r"\b(?:mes|les|quelles?(?: sont)?(?: mes)?|liste (?:des|de mes)) (?:prestations?|tarifs?|prix)\b|\bcombien (?:coute|vaut|je facture|je prends)\b|\bquel est le (?:prix|tarif)\b"),
    ("horaires", r"\b(?:mes|les|quels? sont mes) horaires\b|\bquand (?:suis[- ]je|est[- ]ce que je suis|je suis|on est) (?:ouvert|ferme)|\b(?:mes|quelles sont mes) (?:prochaines? )?(?:fermetures?|absences?|vacances)\b|\ba quelle heure (?:j'ouvre|je ferme|on ouvre|on ferme)"),
    ("avis_repondre", r"^(?:reponds?|repondre|prepare une reponse|remercie)\b.*\bavis\b(?: (?:de |d'))?(.*)"),
    ("avis", r"\b(?:mes|les|derniers?|nouveaux|des) (?:derniers? |nouveaux )?avis\b|\bma note\b(?! )|\bquelle est ma note\b|\bmon dernier avis\b"),
    ("carte", rf"^(?:{CREATE}|donne|ouvre) (?:une |la )?(?:nouvelle )?carte (?:de |d')?fidelite (?:a|pour|de) (.+)"),
    ("stock_bouger", r"^(?:ajoute|mets|rentre|enregistre) (\d+(?:[.,]\d+)?|une?|deux|trois|quatre|cinq|six|dix) (.+?) (?:au|en|dans le) stock$|^(?:retire|enleve|sors) (\d+(?:[.,]\d+)?|une?|deux|trois|quatre|cinq|six|dix) (.+?) (?:du|au) stock$"
                     r"|^j'ai (recu|utilise|compte) (\d+(?:[.,]\d+)?|une?|deux|trois|quatre|cinq|six|dix) (.+?)(?: (?:en|au|dans le) stock)?$"),
    ("stock", r"\b(?:mon|le|du|en) stock\b|\bstock (?:de|d')|\bil (?:me )?reste combien\b|\bcombien (?:il )?(?:me )?reste[- ]?(?:t[- ])?(?:il )?(?:de (?!temps)|d')|\bque (?:dois[- ]je|faut[- ]il) commander\b|\bqu'est[- ]ce (?:que je dois|qu'il faut) commander\b|\bcombien (?:de|d') (?!temps).+ (?:en stock|il me reste|me reste)"),
    ("tampon", r"^(?:ajoute|mets|donne|valide|enregistre)(?:[- ]moi)? (?:un |le )?(?:tampon|passage) (?:a|pour|sur la carte de) (.+)|^(?:credite|enregistre (?:un )?achat de|ajoute) (\d+(?:[.,]\d{1,2})?) ?(?:€|euros?) (?:a|pour|sur la carte de|sur la cagnotte de) (.+)"),
    ("fidelite", r"\b(?:carte|solde|cagnotte|tampons?|fidelite)\b(?:.*\b(?:de|d'|pour)\b (.+))?"),
    ("promo_arreter", r"^(?:mets fin a|arrete|arreter|stoppe|coupe|supprime|termine|enleve|desactive) (?:la |les |ma |mes |l')?(?:promo|promotion|remise|reduction|offre)s?\b(.*)"),
    ("promo_creer", rf"^(?:(?:{CREATE}|lancer) |(?=promo.*\d))(?:une |la |des )?(?:nouvelle )?(?:promo|promotion|remise|reduction|offre)s?\b(.*)|^{CREATE} (-?\d.*(?:%|pour ?cent|€|euros?).*\b(?:sur|de remise|de reduction)\b.*)"),
    ("promos", r"\b(?:mes|les|quelles?(?: sont)?(?: mes)?) (?:promos?|promotions?|remises?|offres?)\b"),
    ("attente", r"\bliste d'attente\b"),
    ("conge", r"^(accepte|accepter|valide|valider|refuse|refuser)\b.*\b(?:conges?|absence|vacances|demande)\b(?: (?:de |d'))?(.*)"),
    ("equipe", r"\bqui (?:est|sera) (?:absent|en conges?|en vacances|la|present)|\bdemandes? de conges?\b|\b(?:mon|l') ?equipe\b"),
    ("appels_auto", r"\b(active|activer|remets|allume|relance|desactive|desactiver|coupe|couper|arrete|arreter|eteins)\b.*\b(?:reponse|reponses|sms|messages?|repondeur)\b.*\bappels?\b"),
    ("appel_traite", r"^(?:marque|coche|classe|mets|note)\b.*\bappels?\b(?: (?:de |d'|du )(.+?))? (?:comme |en )?(?:traites?|faits?|regles?|rappeles?)$|^j'ai (?:bien |deja )?rappele (.+)$"),
    ("appels", r"\bcombien d'appels\b|\bappels? (?:recuperes?|rattrapes?)\b|\bstatistiques? d(?:es|e mes) appels\b"),
    ("parrainage", r"\bparrain"),
    ("lien_envoyer", r"^(?:envoie|partage|donne)(?:[- ]lui)? (?:le |mon )?lien(?: de (?:reservation|rendez[- ]vous))?(?: a (.+))?$"),
    ("lien", r"^(?!envoie|ecris|dis).*\b(?:mon|le) lien\b|\blien de (?:reservation|ma page)\b|\bl'adresse de ma page\b"),
    ("abonnement", r"\bmon (?:abonnement|essai|forfait)\b|\b(?:mes|ma) factures?\b|\bcombien (?:je paie|me coute)"),
    ("publication", rf"^(?:{CREATE}|ecris) (?:une |un )?(?:nouve(?:au|lle) )?(?:publication|post|legende)(?: (?:sur |pour )?instagram)?(?: ?: ?| qui dit(?: que)? )(.+)|^(?:{CREATE}|ecris) (?:une |un )?(?:nouve(?:au|lle) )?(?:publication|post|legende)\b|^(?:publie|poste)\b"),
    ("publications", r"\bmes (?:publications?|posts?)\b"),
    ("page", rf"^(?:{CHANGE}|ecris) (?:ma |mon |la |l'|le )?(phrase d'accueil|phrase d'accroche|accroche|slogan|description|presentation|telephone|numero|adresse|ville)(?: de (?:ma |la )?page| affichee?s?| du salon| publique?| de l'entreprise)? ?(?::|en|par|c'est) ?(.+)"),
    ("support", r"^(?:contacte|contacter|ecris a|envoie un message a|demande a|previens|signale a) (?:l'equipe (?:de )?)?(?:veanio|support|le support|l'assistance)(?: ?: ?| que | pour | )?(.*)|^(j'ai un (?:probleme|bug|souci) (?:avec|sur|dans) (?:le site|veanio|l'app\w*|l'espace|mon espace|la page).*)"),
    ("coordonnees", rf"^(?:{CHANGE} )?(?:le |l'|son )?(?:nouveau )?(numero(?: de telephone)?|telephone|portable|mobile|adresse e-?mail|e-?mail|mail) (?:de |d')(.+?) (?:est|c'est|:|par|en|a) (?:le )?(.+)"),
    ("note", r"^(?:note|ajoute une note|mets une note|ecris une note) (?:sur|pour|a|dans|(?:sur|dans) la fiche de|(?:sur|dans) la fiche d') ?(.+?) ?(?::| que | qu')(.+)"),
    ("absent", r"^(?!qui\b)(.*?)\b ?(?:(?:(?:elle|il) )?(?:n'|ne )?est (?:pas|jamais) venue?|n'est pas la|ne s'est pas presente?e?|a pose un lapin|m'a pose un lapin|etait absente?)\b(?!.*\bdepuis\b)"),
    ("venu", r"^(?!qui\b|.*\bcombien\b)(.*?)\b ?(?:est (?:bien )?venue?|est (?:bien )?passee?|a termine|est partie?)\b(?!.*\b(?:depuis|combien)\b)"),
    ("aller", r"^(?:montre(?:[- ]moi)?|affiche|je veux (?:voir|aller)|ou (?:est|sont|se trouvent?))\b(?: (?:dans|sur|a|aux?|vers))? (.+)$"),
)

PAGES: tuple[tuple[str, str, str, bool], ...] = (   # mots, adresse, ce qui est dit, réservé au responsable
    (r"accueil|tableau de bord", "/app", "l'accueil", False), (r"agenda|planning|calendrier", "/app/agenda", "votre agenda", False), (r"demandes?|dossiers?", "/app/dossiers", "vos demandes", False),
    (r"doublons?", "/app/clients", "vos clients", False), (r"clients?", "/app/clients", "vos clients", False), (r"appels? manques?|appels?", "/app/appels", "vos appels manqués", False),
    (r"modeles?", "/app/messages?onglet=modeles", "vos modèles de messages", False), (r"messages?|boite|conversations?", "/app/messages", "vos messages", False), (r"envois?", "/app/envois", "vos envois", False),
    (r"studio|couleurs?|photos?", "/app/ma-page/studio", "le studio de votre page", False), (r"ma page|page|site|vitrine", "/app/ma-page", "votre page", False), (r"promos?|promotions?|remises?|offres?", "/app/promotions", "vos promotions", False),
    (r"instagram|publications?|reseaux|posts?", "/app/instagram", "Instagram", True), (r"campagnes?|marketing", "/app/campagnes", "vos campagnes", True), (r"avis|notes", "/app/avis", "vos avis", False),
    (r"fidelite|cartes?|tampons?", "/app/fidelite", "la fidélité", False), (r"parrainage", "/app/parrainage", "le parrainage", False), (r"employes?|equipe|salaries?|conges?|heures", "/app/employes", "votre équipe", True),
    (r"etablissements?|salons", "/app/etablissements", "vos établissements", True), (r"parcours|questionnaire|questions", "/app/parcours", "votre parcours de réservation", False), (r"horaires?", "/app/parametres?onglet=horaires", "vos horaires", False),
    (r"stock|fournisseurs?|commandes?|produits?", "/app/stock", "votre stock", False),
    (r"prestations?|tarifs?|prix", "/app/parametres?onglet=prestations", "vos prestations", False), (r"absences?|vacances|fermetures?", "/app/parametres?onglet=absences", "vos fermetures", False), (r"acomptes?", "/app/parametres?onglet=acomptes", "les acomptes", False),
    (r"google|outlook|synchronis\w+", "/app/parametres?onglet=agendas", "la liaison d'agendas", False), (r"parametres?|reglages?", "/app/parametres", "vos paramètres", False), (r"abonnement|factures?|forfait|paiement", "/app/abonnement", "votre abonnement", False),
    (r"profil|mot de passe|compte|securite", "/app/profil", "votre profil", False), (r"support|contact|aide", "/app/contact", "le contact avec Veanio", False), (r"autonomie|memoire|journal", "/app/assistant?reglages=1", "mes réglages", False),
)
MANAGE = {"semaine", "ouvrir", "prestation_nouvelle", "prestation_cacher", "prestation_montrer", "prix", "duree", "avis_repondre", "promo_creer", "promo_arreter", "conge", "appels_auto", "publication", "publications", "page", "equipe"}


Found = tuple[str, re.Match, str, str]


def recognise(raw: str) -> Found | None:
    """La règle qui correspond, la demande telle qu'elle a été dite (sans « Veanio, » au début), et sa ponctuation finale."""
    full = CALLED.sub("", raw).strip() or raw.strip()
    ask = full.rstrip(" .!?")
    t = plain(ask)
    head = re.match(r"(?s)(.{4,160}?) ?: .{2,}$", ask)   # un message dicté n'est pas une consigne : « Écris à Nora : voici mon lien »
    told = bool(TOLD.match(ask) or (head and re.search(r"\b(ecri|envoie|envoy|message|sms|mail|dis|repond)", plain(head[1]))))
    for name, rule in ORDERS:
        if (told and name not in DICTATED) or not (m := re.search(rule, t)):
            continue
        if name == "aller" and (re.search(r"\bpour\b", m[1]) or not (_page(m[1]) or re.match(rf"{P}fiche (?:de|d')", m[1]))):
            continue
        if name == "equipe_planning" and m[1] in COMMON:   # « le planning de demain »
            continue
        if name == "devis" and re.search(r"^(?:mets|cale|prends|note|programme|reserve)\b.*\d ?h", t):   # « Mets Morel mardi à 16h pour un devis » : une visite, pas un document
            continue
        if name == "ouvrir" and re.search(r"\b(?:rendez[- ]?vous|rdv)\b", t):
            continue
        if name in ("fermer", "ouvrir", "semaine") and re.match(r"(?:je|j'|on|nous|le|l'|mon|a quelle heure|est[- ]ce)\b", t) and ("?" in full[len(ask):] or re.search(r"\bquel(?:le)? (?:heure|jour)\b", t)):   # « On ferme samedi ? »
            name = "horaires"
        return name, m, ask, full[len(ask):]
    return None


DICTATED = {"avis_repondre", "support", "note", "publication", "page"}   # celles qui portent elles-mêmes un texte


def _page(words: str) -> tuple[str, str, bool] | None:
    return next(((href, label, boss) for rule, href, label, boss in PAGES if re.search(rf"^(?:{P})(?:page (?:des |de |du |d')?|rubrique (?:des |de |du |d')?|onglet )?{P}(?:{rule})\b", words)), None)


def nearest(raw: str) -> dict | None:
    """Quand la demande n'est pas comprise : la page qui en parle, plutôt que rien."""
    t = plain(raw)
    return next((_row(label[0].upper() + label[1:], "", href) for rule, href, label, _ in PAGES if re.search(rf"\b(?:{rule})\b", t)), None)


def _said(m: re.Match, n: int, ask: str) -> str:
    """Le groupe avec ses accents et ses majuscules, quand la longueur n'a pas changé."""
    if m[n] is None:
        return ""
    return (ask[m.start(n):m.end(n)] if len(ask) == len(plain(ask)) else m[n]).strip(" .,;:!?«»\"")


def _reply(text: str, rows: list[dict] | None = None, ask: list[str] | None = None, **more) -> dict:
    return {"text": text, "rows": rows or [], "actions": [], "suggestions": ask or [], **more}


def _row(title: str, sub: str = "", href: str | None = None) -> dict:
    return {"title": title, "sub": sub, "href": href}


def _missing(text: str, said: str, ask: list[str] | None = None) -> dict:
    """Il manque une information : la réponse suivante viendra compléter la phrase."""
    return _reply(text, ask=ask, context={"intent": "site", "said": said[:200]})


def _s(n: int) -> str:
    return "s" if n > 1 else ""


def _h(t: time) -> str:
    return f"{t.hour}h{f'{t.minute:02d}' if t.minute else ''}"


def _boss(auth: Auth) -> bool:
    return ROLE_LEVEL[auth.role] >= ROLE_LEVEL["admin"]


def _euros(cents: int) -> str:
    return f"{cents // 100}{f',{cents % 100:02d}' if cents % 100 else ''} €"


def _cents(v: str) -> int:
    return round(float(v.replace(",", ".")) * 100)


def _names(said: str) -> list[str]:
    return [w for w in re.findall(r"[^\W\d_]+(?:-[^\W\d_]+)*", said) if len(w) > 1 and not any(x in COMMON for x in plain(w).split("-"))][:3]


# ----------------------------------------------------------------------------- dates et heures

HOUR, FROM = r"(\d{1,2}) ?(?:h|heures?|:) ?([0-5]\d)?|(midi)", r"(\d{1,2})(?: ?(?:h|heures?|:) ?([0-5]\d)?)?|(midi)"


def ranges(t: str) -> list[tuple[time, time]]:
    """« de 9h à 12h et de 14h à 19h », « 9h-18h », « entre 14h et 16h »."""
    out = []
    for m in re.finditer(rf"(?:{FROM}) ?(?:a|-|et|jusqu'a) ?(?:{HOUR})", t):
        a, b = (time(12) if m[i + 2] else time(int(m[i]) % 24, int(m[i + 1] or 0)) for i in (1, 4))
        if a < b:
            out.append((a, b))
    return out


def _one_day(part: str, today: date, month: int | None = None) -> date | None:
    m = re.match(r"(?:le )?(?:(?:" + WEEKDAY + r") )?(\d{1,2})(?:er)?$", part.strip())
    if m and month:
        try:
            d = date(today.year, month, int(m[1]))
            return d if d >= today - timedelta(days=31) else d.replace(year=today.year + 1)
        except ValueError:
            return None
    return find_period(part if not m else f"le {m[1]}", today)[0]


_ONE = rf"(?:apres[- ]demain|demain|aujourd'hui|(?:le )?(?:{WEEKDAY})(?: (?:le )?\d{{1,2}}(?:er)?(?!\d))?(?! ?(?:h|:|\d))|le \d{{1,2}}(?:er)?(?! ?(?:h|:|\d)))(?: (?:{'|'.join(MONTHS)}))?(?: (?:le )?(?:matin|apres[- ]midi|soir))?(?!\w)"
SEVERAL = re.compile(rf"\b{_ONE}(?:(?: ?, ?| et | puis | et puis | )(?:aussi )?{_ONE})+")
HALF = re.compile(r" (?:le )?(matin|apres[- ]midi|soir)$")
DAYS_LONG = re.compile(r"(?<!dans )\b(\d{1,2}|" + "|".join(NUMBERS) + r") (jour|semaine)s?\b(?! (?:par|de la|sur)\b)")


def listed(t: str, today: date) -> list[date]:
    """« lundi et mardi », « le 15 et le 16 février » : tous les jours cités, dans l'ordre. Vide s'il n'y en a qu'un."""
    if not (m := SEVERAL.search(t)):
        return []
    if re.search(r"\b(?:semaine prochaine|prochaine semaine)\b", t) and not re.search(r"\d", m[0]):   # « jeudi et vendredi de la semaine prochaine »
        monday = today + timedelta(days=7 - today.weekday())
        return sorted({monday + timedelta(days=DAYS.index(d)) for d in re.findall(WEEKDAY, m[0])})
    parts, month = [re.sub(r"(?<=[a-z]) le (?=\d)", " ", HALF.sub("", x[0])) for x in re.finditer(_ONE, m[0])], None
    for x in reversed(parts):   # « le 15 et le 16 février » : le mois vaut pour les deux
        month = next((i + 1 for i, name in enumerate(MONTHS) if x.endswith(name)), month)
    found = [(_one_day(x, today, month) if month and re.search(r"\d", x) else None) or find_period(x, today)[0] for x in parts]
    return sorted({d for d in found if d}) if all(found) else []


def span(t: str, today: date) -> tuple[date, date] | None:
    """« du 3 au 10 janvier », « jusqu'à vendredi », « la semaine prochaine », « demain »."""
    if re.search(r"\b(?:semaine prochaine|prochaine semaine)\b", t):   # « la semaine prochaine, de lundi à mercredi »
        monday = today + timedelta(days=7 - today.weekday())
        if m := re.search(rf"\b(?:de|du) ({WEEKDAY}) (?:a|au|jusqu'a|jusqu'au) ({WEEKDAY})\b", t):
            a, b = monday + timedelta(days=DAYS.index(m[1])), monday + timedelta(days=DAYS.index(m[2]))
            return (a, b) if a <= b else None
    if re.search(r"\bsemaine d[ue] (?:\w+ )?\d", t):
        a, b, _ = find_period(t, today)
        return (max(a, today), b) if a and b and b >= today else None
    t = re.sub(rf"\bde ({WEEKDAY})( \d{{1,2}})? (?:a|jusqu'a|jusqu'au) ({WEEKDAY})\b", lambda m: f"du {m[1]}{m[2] or ''} au {m[3]}", t)
    end = rf"((?:le )?(?:{WEEKDAY})?(?: ?\d{{1,2}}(?:er)?)?(?: (?:{'|'.join(MONTHS)})|/\d{{1,2}})?|demain|la semaine prochaine|la fin d\w+ mois)"
    if (m := re.search(rf"\b(?:en|tout|au mois d(?:e |')|pendant|pour (?:le mois de )?)(?: mois de)? ?({'|'.join(MONTHS)})\b", t)) and not re.search(rf"\d (?:{'|'.join(MONTHS)})\b", t):   # « en janvier » : tout le mois, à partir d'aujourd'hui s'il a commencé
        month = MONTHS.index(m[1]) + 1
        first = date(today.year + (month < today.month), month, 1)
        return max(first, today), (first + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    if m := re.search(rf"\bdu (.+?) (?:au|jusqu'au) {end}(?=$|[ ,.])", t):
        b = _one_day(m[2], today)
        if b:
            a = _one_day(m[1], today, b.month) or _one_day(m[1], today)
            if a and a > b:   # « du 28 au 3 janvier », « du vendredi au lundi »
                if re.search(r"\d", m[1]):
                    a = _one_day(m[1], today, b.month - 1 or 12)
                else:
                    b += timedelta(days=7)
            if a and a <= b:
                return a, b
    if m := re.search(rf"\bjusqu'?(?:au|a) {end}(?=$|[ ,.])", t):
        if b := _one_day(m[1], today):
            return (today, b) if b >= today else None
    if (m := DAYS_LONG.search(t)) and "jusqu" not in t and not re.search(r"\bdu .+ au\b", t):   # « trois jours à partir de lundi » : trois, pas un
        n = (int(m[1]) if m[1].isdigit() else NUMBERS[m[1]]) * (7 if m[2] == "semaine" else 1)
        a, b, _ = find_period(t[:m.start()] + t[m.end():], today)
        return (a, a + timedelta(days=n - 1)) if a and a == b and 0 < n <= 90 else None
    if days := listed(t, today):
        return (days[0], days[-1]) if (days[-1] - days[0]).days == len(days) - 1 else (days[0], days[0])
    if re.search(r"\bweek[- ]?end\b", t):
        a = today + timedelta(days=(5 - today.weekday()) % 7)
        return a, a + timedelta(days=1)
    a, b, _ = find_period(t, today)
    return (a, b) if a and b else None


def _dates(a: date, b: date) -> str:
    return day_name(a) if a == b else f"du {day_name(a)} au {day_name(b)}"


# ----------------------------------------------------------------------------- répondre

async def answer(auth: Auth, t: dict, tools, found: Found, today: date, client_id: str | None) -> dict:
    name, m, ask, end = found
    if name in MANAGE and not _boss(auth):
        return _reply("Ce réglage est réservé au responsable de l'entreprise.")
    try:
        return await HANDLERS[name](Say(auth, t, tools, name, m, ask, end, today, client_id))
    except HTTPException as exc:
        return _reply(exc.detail.get("message", "Action impossible.") if isinstance(exc.detail, dict) else "Action impossible.")
    except ValueError as exc:   # règle d'un formulaire : le même refus que l'écran
        errors = getattr(exc, "errors", None)
        if errors and errors()[0]["type"] != "value_error":
            return _reply("Une des informations est trop longue ou n'est pas à sa place. Redites-la plus simplement, une chose à la fois.")
        return _reply(str(errors()[0]["msg"]).replace("Value error, ", "").capitalize() + "." if errors else "Je n'ai pas compris une des valeurs. Redites-la-moi autrement.")


class Say:
    """Ce qui a été dit, et de quoi répondre."""

    def __init__(self, auth: Auth, t: dict, tools, name: str, m: re.Match, ask: str, end: str, today: date, client_id: str | None):
        self.auth, self.t, self.tools, self.name, self.m, self.ask, self.text, self.end, self.today, self.client_id = auth, t, tools, name, m, ask, plain(ask), end, today, client_id
        self.tz = ZoneInfo(t["timezone"])

    def part(self, *groups: int) -> str:
        return next((p for g in groups if (p := _said(self.m, g, self.ask))), "")

    def told(self, *groups: int) -> str:
        """Un texte dicté : mot pour mot, avec sa majuscule et sa ponctuation finale."""
        text = self.part(*groups)
        return text[:1].upper() + text[1:] + (self.end if text else "")

    async def card(self, what: str, args: dict, summary: str, text: str = "Voici ce que je propose. Rien ne change tant que vous ne confirmez pas.", **more) -> dict:
        res = await self.tools._prepare(self.auth, "site", {"do": what, **args}, summary)
        return {**_reply(text, **more), "actions": [{"id": res["action_id"], "summary": res["resume"][:500]}]}

    async def client(self, said: str) -> tuple[dict | None, dict | None]:
        from .assistant_local import _who
        return await _who(self.auth, _names(said), self.client_id)

    async def people(self) -> list[dict]:
        async with tx(tenant_id=self.auth.tenant_id, user_id=self.auth.user_id) as conn:
            return await fetch_all(conn, "SELECT id, name, user_id FROM resource WHERE is_active ORDER BY created_at")

    async def service(self, said: str) -> tuple[dict | None, dict | None]:
        """La prestation nommée, ou la question à poser. Une prestation masquée se retrouve aussi."""
        rows, want = await settings_api.list_services(self.auth), {x for w in re.findall(r"[a-z0-9]+", plain(said)) for x in (w, w.rstrip("s"))}   # « les brushings » : le brushing
        hits = lambda x: len({w for w in re.findall(r"[a-z0-9]+", plain(x)) if len(w) > 2 and w in want})   # noqa: E731
        scored = [(hits(s["name"]) + hits(s["name"].partition("(")[0]) / 10, s) for s in rows]   # le nom compte plus que sa parenthèse
        top = max((n for n, _ in scored), default=0)
        best = [s for n, s in scored if n == top]
        if not top:
            return None, None
        if len(best) > 1:
            bare = lambda x: re.sub(r"[^a-z0-9]+", " ", plain(spoken(x)))   # « 2 heures » et « 2h » sont le même nom   # noqa: E731
            exact = [s for s in best if bare(s["name"]).strip() in bare(said)]
            if len(exact) != 1:
                return None, _reply("Laquelle ? Dites son nom en entier.", [_row(s["name"], _price(s)) for s in best[:6]])
            best = exact
        return best[0], None


def _price(s: dict) -> str:
    return (("à partir de " if s.get("price_from") else "") + _euros(s["price_cents"])) if s.get("price_cents") is not None else s.get("price_display") or "Sans prix affiché"


async def _help(q: Say) -> dict:
    first = next((s["name"].partition("(")[0].strip() for s in await settings_api.list_services(q.auth) if s["is_active"]), "Visite")   # des exemples de son métier, pas de celui du voisin
    return _reply("Je peux presque tout faire ici. Dites-le avec vos mots ; je vous montre une carte avant chaque changement.", [
        _row("Agenda", "« Mets Nora jeudi à 14h », « Organise ma journée », « Nora n'est pas venue »"), _row("Horaires", "« Ferme vendredi », « Je suis en vacances du 3 au 10 janvier », « Ouvre samedi de 9h à 13h »"),
        _row("Prestations", f"« Passe {first} à 35 € », « Ajoute une prestation Déplacement à 25 € 30 minutes »"), _row("Clients", "« Ajoute le client Paul Roy 06 12 34 56 78 », « Écris à Nora : à demain »"),
        _row("Avis et fidélité", "« Réponds à l'avis de Camille », « Ajoute un tampon à Nora »"), _row("Stock", "« Que dois-je commander ? », « J'ai reçu 3 cartons »"), _row("Plusieurs choses à la suite", "« Ferme le 2 janvier, puis écris à Nora : à lundi »", "/app/assistant?vue=missions"),
             _row("Faire tout seul", "« Quand un client annule, préviens-moi »", "/app/assistant?vue=automatisations"), _row("Votre ordinateur", "« Retrouve le dernier devis sur mon ordinateur »", "/app/assistant?vue=connexions"), _row("Promotions", "« Lance une promo de 20 % jusqu'à dimanche »"),
        _row("Équipe et appels", "« Accepte le congé de Sarah », « Coupe la réponse aux appels manqués »"), _row("Aller quelque part", "« Ouvre mes avis »")], ask=["Organise ma journée", "As-tu des idées ?"],
        speech="Je peux gérer votre agenda, vos horaires, vos prix, vos clients, vos avis, la fidélité, vos promotions, votre stock et votre équipe. Dites-le avec vos mots : je vous demande toujours avant de changer quelque chose.")


async def _money(q: Say) -> dict:
    where = _row("Vos clients", "La suppression se fait sur la fiche", "/app/clients") if re.search(r"\bfiche|\bclient", q.text) else _row("Votre profil", "", "/app/profil") if re.search(r"\bcompte|\bespace", q.text) \
        else _row("L'agenda", "Le remboursement d'un acompte suit l'annulation du rendez-vous", "/app/agenda") if "rembours" in q.text else _row("Votre abonnement", "", "/app/abonnement")
    return _reply("Je ne touche ni à l'argent ni aux suppressions définitives : c'est à vous de le faire. Voici la bonne page.", [where])


async def _go(q: Say) -> dict:
    if m := re.match(rf"{P}fiche (?:de |d')(.+)", q.m[1]):
        c, problem = await q.client(q.ask[-len(m[1]):])
        return problem or _reply(f"J'ouvre la fiche de {clients.fullname(c)}.", [_row(clients.fullname(c), "", f"/app/clients?fiche={c['key']}")], go=f"/app/clients?fiche={c['key']}", context={"client_id": c["key"]})
    href, label, boss = _page(q.m[1])
    if href == "/app/agenda" and (days := span(q.text, q.today)):
        href, label = f"{href}?jour={days[0].isoformat()}", f"votre agenda, {day_name(days[0])}"
    if boss and not _boss(q.auth):
        return _reply("Cette page est réservée au responsable de l'entreprise.")
    return _reply(f"J'ouvre {label}.", [_row(label[0].upper() + label[1:], "", href)], go=href)


# ---- horaires et fermetures

async def _week(q: Say) -> dict:
    """Un jour de la semaine, toutes les semaines. « Pas le mercredi après-midi » garde le matin."""
    day = q.m[1] or q.m[3]
    n, shut = DAYS.index(day) + 1, not q.m[3] and not re.match(r"ouvre|ouvrir|j'ouvre|on ouvre|je (?:travaille|bosse)(?! pas| plus)", q.text)
    new = [] if shut else ranges(q.text)
    if not shut and not new:
        return _missing(f"De quelle heure à quelle heure le {day} ?", f"Ouvre tous les {day}s de")
    team = [r for r in await settings_api.list_resources(q.auth) if r["is_active"]]
    who = [r for r in team if r["user_id"] == str(q.auth.user_id)] if re.match(r"je ", q.text) and len(team) > 1 else team
    if not who:
        return _reply("Je ne sais pas de quel agenda il s'agit. Réglez les horaires de chacun ici.", [_row("Mes horaires", "", "/app/parametres?onglet=horaires")])
    half = "matin" if re.search(r"\bmatins?\b", q.text) else "apres-midi" if re.search(r"\bapres[- ]midis?\b", q.text) else None
    plans = {}
    for r in who:
        kept = new
        if shut and half:
            now = [(time.fromisoformat(x["start_time"]), time.fromisoformat(x["end_time"])) for x in r["rules"] if x["weekday"] == n]
            kept = [(max(a, NOON), b) for a, b in now if b > NOON] if half == "matin" else [(a, min(b, NOON)) for a, b in now if a < NOON]
        plans[r["id"]] = [[f"{a:%H:%M}", f"{b:%H:%M}"] for a, b in kept]
    first = next(iter(plans.values()))
    plan = " et ".join(f"{_h(time.fromisoformat(a))} à {_h(time.fromisoformat(b))}" for a, b in first) if first else "fermé"
    names = f" ({', '.join(r['name'] for r in who)})" if len(team) > 1 else ""
    return await q.card("semaine", {"plans": plans, "weekday": n}, f"Tous les {day}s, chaque semaine : {plan}{names}. Les rendez-vous déjà pris ne bougent pas.",
                        ask=[f"Ferme {day}"] if shut and not half else None)


async def _busy(q: Say, a: datetime, b: datetime, person) -> int:
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        r = await fetch_one(conn, "SELECT count(*)::int AS n FROM booking WHERE status = 'confirmed' AND starts_at < :b AND ends_at > :a AND ends_at > now() AND (CAST(:r AS uuid) IS NULL OR resource_id = CAST(:r AS uuid))",
                            a=a, b=b, r=str(person) if person else None)
    return r["n"]


async def _shut(q: Say, person: dict | None = None, rest: str | None = None) -> dict:
    text = q.text if rest is None else rest
    said = q.ask if len(q.ask) < 60 else "Ferme"
    if m := re.search(rf"\b(?:sauf|excepte|a part|mais pas)(?: (?:le |la |les )?)((?:{WEEKDAY})(?: \d{{1,2}})?|demain)\b", text):   # « toute la semaine prochaine sauf vendredi »
        whole = span(text[:m.start()].strip(), q.today)
        skip = next((d for k in range((whole[1] - whole[0]).days + 1) if (d := whole[0] + timedelta(days=k)).weekday() == DAYS.index(m[1].split()[0])), None) if whole and m[1] != "demain" else None
        if not skip:
            return _missing("Quels jours, exactement ?", "Ferme")
        parts = [(a, b) for a, b in ((max(whole[0], q.today), skip - timedelta(days=1)), (skip + timedelta(days=1), whole[1])) if a <= b]
        cards = [c for a, b in parts for c in (await _shut(q, person, plain(f"ferme {_dates(a, b)}")))["actions"]]
        return {**_reply(f"{day_name(skip).capitalize()} reste ouvert. " + ("Une carte par période. " if len(cards) > 1 else "") + "Rien ne change tant que vous ne confirmez pas."), "actions": cards}
    days = span(text, q.today)
    if not days:
        return _missing("Quel jour, ou de quelle date à quelle date ?", said, ["Demain"])
    first, last = days
    many = listed(text, q.today)
    if len(many) > 1 and ((last - first).days != len(many) - 1 or ranges(text) or re.search(r"\bmat(?:in|inee)s?\b|\bapres[- ]midis?\b|\bsoirs?\b|\d ?h\b", text)):   # deux jours séparés, ou des heures : rien ne doit se perdre
        when = re.sub(SEVERAL, " ", text).split(None, 1)
        rest_ = f" {when[1]}" if len(when) > 1 and re.search(r"\d ?h|matin|midi|soir", when[1]) else ""
        half = {(find_period(HALF.sub("", x[0]), q.today)[0]): f" {h[1].replace('apres', 'après')}" for x in re.finditer(_ONE, text) if (h := HALF.search(x[0]))}
        return _reply(f"Une carte par jour, pour ne rien oublier : {', '.join(day_name(d) + half.get(d, '') for d in many)}. Je commence par lequel ?", ask=[f"Ferme {day_name(d)}{half.get(d) or rest_}".replace(" a ", " à ")[:80] for d in many[:4]])
    if last < q.today:
        return _missing("Cette date est passée. Quel jour ?", "Ferme")
    first = max(first, q.today)
    hours_ = ranges(re.sub(r"\bdu .+? au [^ ]+(?: \d{1,2}(?! ?h))?(?: (?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre))?", " ", text) if first != last else text)
    a, b, detail = datetime.combine(first, time(0), q.tz), datetime.combine(last + timedelta(days=1), time(0), q.tz), ""
    if first != last and hours_:   # « bloque de 12h à 13h30 du lundi 11 au vendredi 15 » : ces heures-là, chaque jour, jamais la semaine entière
        days_ = [first + timedelta(days=k) for k in range(min(62, (last - first).days + 1))]
        spans = [[datetime.combine(d, x, q.tz).isoformat(), datetime.combine(d, y, q.tz).isoformat()] for d in days_ for x, y in hours_]
        people = await q.people()
        if person is None and len(people) > 1:
            person = _whose(q, people) or (next((p for p in people if p["user_id"] == q.auth.user_id), None) if q.text.startswith("bloque") else None)
        n = sum([await _busy(q, datetime.fromisoformat(x), datetime.fromisoformat(y), person["id"] if person else None) for x, y in spans])
        show = " et ".join(f"de {_h(x)} à {_h(y)}" for x, y in hours_)
        return await q.card("fermer_serie", {"resource_id": str(person["id"]) if person else None, "spans": spans, "reason": "Fermé"},
                            f"Fermer {show}, chaque jour {_dates(first, last)}{f', agenda de {person["name"]}' if person else ''}. Le reste de la journée reste ouvert." + (f" {n} rendez-vous déjà pris rest{'ent' if n > 1 else 'e'} en place." if n else ""))
    lasting, _ = find_length(digits(text))
    if not lasting and (m := re.search(r"\b(?:de|d'une?) (\d{1,3}) ?(?:min|minutes?|mn)\b|\bd'une (demi[- ]heure|heure)\b", digits(text))):   # « une pause à 13h de 30 min »
        lasting = int(m[1]) if m[1] else 30 if m[2].startswith("demi") else 60
    if first == last:
        if not hours_ and lasting and (at := find_time(find_length(digits(text))[1])):   # « une pause mercredi à midi, pendant une heure »
            end = datetime.combine(first, at) + timedelta(minutes=lasting)
            hours_ = [(at, end.time())] if end.date() == first else []
        if not hours_ and re.search(r"\bpause\b", text):
            at = find_time(text)
            return _missing("La pause, de quelle heure à quelle heure ?" if not at else "Jusqu'à quelle heure ?", f"Bloque {day_name(first)} de" if not at else f"Bloque {day_name(first)} de {_h(at)} à")
        if hours_:
            a, b, detail = datetime.combine(first, hours_[0][0], q.tz), datetime.combine(first, hours_[0][1], q.tz), f", de {_h(hours_[0][0])} à {_h(hours_[0][1])}"
        elif m := re.search(r"\b(?:a partir de|des|a) (\d{1,2}) ?h ?([0-5]\d)?|\b(?:a partir de|des|a) (midi)\b", digits(text)):   # « je ferme à 16h vendredi » : la suite de la journée, pas la journée
            a = datetime.combine(first, time(12) if m[3] else time(int(m[1]) % 24, int(m[2] or 0)), q.tz)
            detail = f", à partir de {_h(a.time())}"
        elif re.search(r"\bplus tot\b|\bsoir\b", text):   # « je ferme plus tôt ce soir » : fermer toute la journée serait une erreur
            return _missing("À partir de quelle heure ?", f"Ferme {day_name(first)} à partir de", ["17h", "18h"])
        elif re.search(r"\bapres[- ]midi\b", text):
            a, detail = datetime.combine(first, NOON, q.tz), " après-midi"
        elif re.search(r"\bmatin(?:ee)?\b", text):
            b, detail = datetime.combine(first, NOON, q.tz), " matin"
        elif re.search(r"\b\d{1,2} ?h", text):   # une heure a été dite et n'a pas été comprise : ne jamais fermer toute la journée à la place
            return _missing("De quelle heure à quelle heure ?", f"Bloque {day_name(first)} de")
    if b <= datetime.now(timezone.utc):
        return _missing("C'est déjà passé. Quel jour ?", "Ferme")
    people = await q.people()
    if person is None and len(people) > 1:
        person = _whose(q, people)
    n = await _busy(q, a, b, person["id"] if person else None)
    who = f"l'agenda de {person['name']}" if person else "tout l'agenda" if len(people) > 1 else "votre agenda"
    leave = await _leave_kind(q, person, a, b, detail) if person else None
    warn = f" {n} rendez-vous déjà pris rest{'ent' if n > 1 else 'e'} en place : à vous de prévenir ces clients." if n else ""
    if leave:
        async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
            twin = await fetch_one(conn, "SELECT start_date, end_date FROM absence WHERE resource_id = :r AND status IN ('pending', 'approved') AND start_date <= :b AND end_date >= :a ORDER BY start_date LIMIT 1", r=person["id"], a=date.fromisoformat(leave["start_date"]), b=date.fromisoformat(leave["end_date"]))
            team = await employees._context(conn, q.auth)
            worked = employees.measure({**leave, "start_date": date.fromisoformat(leave["start_date"]), "end_date": date.fromisoformat(leave["end_date"])}, team.rules.get(person["id"], []), team.country)[0]
        if not worked:   # une carte qui serait refusée ne se propose pas
            return _reply(f"{person['name']} ne travaille pas {_dates(first, last)}, d'après ses horaires : il n'y a rien à noter.", [_row("Voir ses horaires", "", "/app/employes")])
        if twin:   # dit avant l'accord, avec la suite
            told = f"{person['name']} a déjà une absence notée {_dates(twin['start_date'], twin['end_date'])}."
            if twin["end_date"] >= date.fromisoformat(leave["end_date"]):
                return _reply(told, [_row("Voir ses absences", "", "/app/employes")])
            first = twin["end_date"] + timedelta(days=1)
            leave |= {"start_date": first.isoformat(), "start_noon": False}
            return await q.card("absence", leave, f"{ABSENCES[leave['type']]} de {person['name']}, {_dates(first, last)}. Ce sera noté dans sa fiche employé, et aucun client ne pourra réserver avec cette personne.", f"{told} J'ajoute la suite. Rien ne change tant que vous ne confirmez pas.")
        return await q.card("absence", leave, f"{ABSENCES[leave['type']]} de {person['name']}, {_dates(first, last)}{detail}. Ce sera noté dans sa fiche employé, et aucun client ne pourra réserver avec cette personne.{warn.split(' :')[0] + '.' if warn else ''}")
    return await q.card("fermer", {"resource_id": str(person["id"]) if person else None, "a": a.isoformat(), "b": b.isoformat()},
                        f"Fermer {who} {_dates(first, last)}{detail}. Aucun client ne pourra réserver sur ce temps.{warn}")


def _whose(q: Say, people: list[dict]) -> dict | None:
    """À plusieurs, « bloque-moi samedi midi » et « bloque Léa samedi matin » ne ferment qu'un agenda. « Ferme samedi » ferme tout."""
    said = set(re.findall(r"[a-z-]+", re.sub(r"\b(?:avec|pour voir|chez) [a-z-]+", " ", q.text)))
    named = [p for p in people if plain(p["name"]).split()[0] in said]
    if len(named) == 1:
        return named[0]
    return next((p for p in people if p["user_id"] == q.auth.user_id), None) if re.match(r"je |j'|pose|[a-z]+[- ]moi\b", q.text) else None


ABSENCES = {"cp": "Congé payé", "unpaid": "Congé sans solde", "rtt": "RTT", "recup": "Récupération", "sick": "Arrêt maladie", "other": "Absence"}


async def _leave_kind(q: Say, person: dict, a: datetime, b: datetime, detail: str) -> dict | None:
    """Le congé d'un employé, quand il peut être noté dans sa fiche : jours entiers, matin ou après-midi, et accord du responsable. Sinon, l'agenda seulement."""
    if not _boss(q.auth) or ", de " in detail or "à partir" in detail:
        return None
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        if not await employees.staffing.ready(conn):
            return None
    last = (b - timedelta(minutes=1)).astimezone(q.tz).date()
    kind = "unpaid" if re.search(r"\bsans solde\b", q.text) else "rtt" if re.search(r"\brtt\b", q.text) else "recup" if re.search(r"\brecup", q.text) else "sick" if re.search(r"\bmalade\b|\barret\b", q.text) else "cp" if re.search(r"\bconges?\b|\bvacances\b", q.text) else "other"
    return {"resource_id": str(person["id"]), "type": kind, "start_date": a.astimezone(q.tz).date().isoformat(), "end_date": last.isoformat(), "start_noon": "après-midi" in detail, "end_noon": "matin" in detail}


async def _new_employee(q: Say) -> dict:
    if not _boss(q.auth):
        return _reply("L'équipe se gère par le responsable.")
    return _reply("Un nouvel employé s'ajoute depuis la rubrique Employés : son nom, ses horaires et son accès. Je ne sais pas encore le faire en parlant.", [_row("Ajouter un employé", "Employés, puis « Ajouter »", "/app/employes")])


async def _their_day(q: Say) -> dict:
    """« Le planning de Fatima demain » : ses rendez-vous à elle."""
    p = next((p for p in await q.people() if plain(p["name"].split()[0]) == q.m[1]), None)
    days = span(q.text, q.today) or (q.today, q.today)
    if not p:
        return _reply(f"Je ne trouve pas « {q.part(1)} » dans votre équipe.", [_row("Votre équipe", "", "/app/employes")])
    from .assistant_local import _booking_row, _coming
    from .assistant_precis import goes
    rows = [b for b in await _coming(q.auth, q.t, *days) if goes(b, p["id"])]
    noon = datetime.combine(days[0], time(12), q.tz)
    away = days[0] == days[1] and any(str(o["resource_id"]) == str(p["id"]) and o["starts_at"] <= noon < o["ends_at"] for o in await settings_api.list_time_off(q.auth))
    return _reply(f"{len(rows) or 'Aucun'} rendez-vous pour {p['name']}, {_dates(*days)}." + (" Attention : cette personne est absente ce jour-là." if away else ""), [_booking_row(b, q.tz, days[0] != days[1]) for b in rows[:12]])


async def _away(q: Say) -> dict:
    who = plain(q.m[1])
    p = next((p for p in await q.people() if plain(p["name"].split()[0]) == who), None)
    if not p and (c := (await q.client(q.part(1)))[0]) and _names(q.part(1)):
        return _reply(f"Que faire du rendez-vous de {clients.fullname(c)} ? Rien n'est changé pour l'instant.", ask=[f"Déplace {clients.fullname(c)}", f"Annule {clients.fullname(c)}"])
    if not p:
        return _reply(f"Je ne trouve pas « {q.part(1)} » dans votre équipe.", [_row("Votre équipe", "", "/app/employes")])
    if not _boss(q.auth) and p["user_id"] != q.auth.user_id:
        return _reply("L'absence d'un collègue se note par le responsable.")
    out, days = await _shut(q, p, q.m[2]), span(q.m[2] or "", q.today)
    if not (out["actions"] and days and "h" not in re.sub(r"[a-z]{2,}", "", q.m[2] or "")):
        return out
    from . import assistant_suite
    more, text, ask = await assistant_suite.after_absence(assistant_suite.Ask(q.auth, q.t, q.tools, q.ask, {}, q.today, None), p, max(days[0], q.today), days[1])
    return {**out, "text": out["text"] + text, "actions": [*out["actions"], *more], "suggestions": [*ask, *(out.get("suggestions") or [])][:4]}


async def _reopen(q: Say) -> dict:
    off = [o for o in await settings_api.list_time_off(q.auth)]
    if not off:
        return _reply("Aucune fermeture n'est prévue : tout est ouvert selon vos horaires.")
    people = await q.people()
    names = {str(p["id"]): p["name"] for p in people}
    days = span(q.m[1] or "", q.today)
    said = set(re.findall(r"[a-z-]+", q.text))
    who = [p for p in people if plain(p["name"]).split()[0] in said] if len(people) > 1 else []
    if len(who) == 1:   # « l'absence de Martine » : jamais celle d'une autre
        off = [o for o in off if str(o["resource_id"]) == str(who[0]["id"])]
        if not off:
            return _reply(f"{who[0]['name']} n'a aucune absence prévue.", [_row("Voir l'équipe", "", "/app/employes")])
    hit = [o for o in off if not days or (o["starts_at"].astimezone(q.tz).date() <= days[1] and o["ends_at"].astimezone(q.tz) > datetime.combine(days[0], time(0), q.tz))]

    def cap(x: str) -> str:
        return x[:1].upper() + x[1:]

    def label(o: dict) -> str:
        a, b = o["starts_at"].astimezone(q.tz), o["ends_at"].astimezone(q.tz)
        whole = a.time() == b.time() == time(0)
        return (_dates(a.date(), (b - timedelta(minutes=1)).date()) if whole else f"{day_name(a.date())} de {_h(a.time())} à {_h(b.time())}") + (f" ({names.get(str(o['resource_id']), 'une personne')})" if o["resource_id"] else "")
    if not hit:
        return _reply("Rien n'est fermé à cette date.", [_row(cap(label(o)), o["reason"] or "") for o in off[:6]])
    if len(hit) > 1:
        return _reply("Laquelle ? Dites sa date.", [_row(cap(label(o)), o["reason"] or "", "/app/parametres?onglet=absences") for o in hit[:6]])
    return await q.card("rouvrir", {"id": str(hit[0]["id"])}, f"Rouvrir {label(hit[0])}. Les clients pourront de nouveau réserver.")


async def _open_day(q: Say) -> dict:
    days, new = span(q.text, q.today), ranges(q.text)
    if not days or days[0] != days[1]:
        return _missing("Quel jour faut-il ouvrir ?", f"{q.ask[:80]}")
    if not new:
        return _missing("De quelle heure à quelle heure ?", f"Ouvre {day_name(days[0])} de")
    hours.SpecialIn(day=days[0], ranges=[hours.RangeIn(start=a, end=b) for a, b in new])
    return await q.card("ouvrir", {"day": days[0].isoformat(), "ranges": [[f"{a:%H:%M}", f"{b:%H:%M}"] for a, b in new]},
                        f"Ouvrir {day_name(days[0])} de {' et de '.join(f'{_h(a)} à {_h(b)}' for a, b in new)}, ce jour-là seulement.")


async def _hours(q: Say) -> dict:
    people = [r for r in await settings_api.list_resources(q.auth) if r["is_active"]]
    off = await settings_api.list_time_off(q.auth)
    rows = []
    for r in people[:3]:
        by: dict[int, list[str]] = {}
        for x in r["rules"]:
            by.setdefault(x["weekday"], []).append(f"{x['start_time']} à {x['end_time']}")
        head = f"{r['name']}, " if len(people) > 1 else ""
        rows += [_row(f"{head}{DAYS[d - 1]}" if head else DAYS[d - 1].capitalize(), " et ".join(by[d]) if d in by else "Fermé", "/app/parametres?onglet=horaires") for d in range(1, 8) if d in by or len(people) == 1]
    for o in off[:4]:
        a, b = o["starts_at"].astimezone(q.tz), o["ends_at"].astimezone(q.tz)
        rows.append(_row(f"Fermé {_dates(a.date(), (b - timedelta(minutes=1)).date())}", o["reason"] or "", "/app/parametres?onglet=absences"))
    text = f"Voici vos horaires{f', et {len(off)} fermeture{_s(len(off))} à venir' if off else ''}."
    return _reply(text, rows, ask=["Ferme demain"], speech=text)


# ---- prestations

async def _services(q: Say) -> dict:
    rows = await settings_api.list_services(q.auth)
    if re.search(r"\bcombien\b|\bprix (?:de|du|d')|\btarif (?:de|du|d')", q.text):
        s, problem = await q.service(re.sub(r"\b(?:prix|tarif|combien|coute|facture)\b", " ", q.text))
        if problem:
            return problem
        if s:
            return _reply(f"« {s['name']} » : {_price(s)}, {s['duration_min']} minutes." + (f" En promotion : {s['promo']['label']}." if s.get("promo") else ""), ask=["Mes prestations"])
    on, off = [s for s in rows if s["is_active"]], [s for s in rows if not s["is_active"]]
    return _reply(f"Vous avez {len(on)} prestation{_s(len(on))} en ligne{f' et {len(off)} masquée{_s(len(off))}' if off else ''}.",
                  [_row(s["name"], f"{_price(s)}, {s['duration_min']} min{'' if s['is_active'] else ', masquée'}", "/app/parametres?onglet=prestations") for s in [*on, *off][:14]])


def _moved(q: Say, now: int, value: int) -> int:
    """« à 35 € » fixe la valeur ; « augmente de 5 € » l'ajoute à celle d'aujourd'hui."""
    return max(0, now + value * (1 if q.m[1] == "augmente" else -1)) if q.m[1] in ("augmente", "baisse") and q.m[3] == "de" else value


async def _set_price(q: Say) -> dict:
    free = q.m["free"]
    s, problem = await q.service(free or re.sub(r"\b(?:prix|tarif)\b", " ", plain(q.part(2, 5, 6))))
    if problem:
        return problem
    if not s:
        return _reply("Je ne reconnais pas cette prestation.", [_row(x["name"], _price(x)) for x in (await settings_api.list_services(q.auth))[:8]])
    if free:
        return await q.card("prestation", {"id": s["id"], "set": {"price_cents": 0, "price_display": "Gratuit"}}, f"« {s['name']} » passe de {_price(s)} à gratuit. Votre page l'affiche comme cela.")
    if not (q.m[4] or q.m[7]):
        return _missing(f"À quel prix ? Aujourd'hui : {_price(s)}.", f"Passe {s['name']} à")
    if s["price_cents"] is None and _moved(q, 100_000, 1) != 1:   # « augmente de 5 € » sans prix de départ : surtout pas « 5 € »
        return _missing(f"« {s['name']} » n'a pas encore de prix. Quel est le nouveau prix ?", f"Passe {s['name']} à")
    cents = _moved(q, s["price_cents"] or 0, _cents(q.m[4] or q.m[7]))
    return await q.card("prestation", {"id": s["id"], "set": {"price_cents": cents, "price_display": None}}, f"« {s['name']} » passe de {_price(s)} à {_euros(cents)}. " + ("Les rendez-vous déjà pris gardent leur prix." if s.get("price_cents") is not None else "Les rendez-vous déjà pris n'avaient pas de prix : ils prendront celui-ci."))


async def _set_length(q: Say) -> dict:
    s, problem = await q.service(re.sub(r"\b(?:duree|temps)\b", " ", plain(q.part(2))))
    if not s:
        return problem or _reply("Je ne reconnais pas cette prestation.", [_row(x["name"], f"{x['duration_min']} min") for x in (await settings_api.list_services(q.auth))[:8]])
    n = _moved(q, s["duration_min"], int(q.m[4]))
    if not 5 <= n <= 600:
        return _reply("La durée doit être comprise entre 5 minutes et 10 heures.")
    return await q.card("prestation", {"id": s["id"], "set": {"duration_min": n}}, f"« {s['name']} » passe de {s['duration_min']} à {n} minutes. Les rendez-vous déjà pris gardent leur durée.")


async def _hide(q: Say) -> dict:
    s, problem = await q.service(q.part(1))
    if not s:
        return problem or _reply("Je ne reconnais pas cette prestation.", ask=["Mes prestations"])
    show = q.name == "prestation_montrer"
    if s["is_active"] == show:
        return _reply(f"« {s['name']} » est déjà {'en ligne' if show else 'masquée'}.")
    return await q.card("prestation", {"id": str(s["id"]), "set": {"is_active": show}}, f"« {s['name']} » {'revient sur votre page' if show else 'disparaît de votre page. Elle n’est pas supprimée, vous pourrez la remettre'}.")


async def _new_service(q: Say) -> dict:
    said, t = q.part(1), plain(q.part(1))
    price, length = re.search(r"(\d+(?:[.,]\d{1,2})?) ?(?:€|euros?)", t), re.search(r"\b(\d{1,3}) ?(?:min|mins|minutes?)\b", t)
    hour = re.search(r"\b(\d) ?(?:h|heures?) ?([0-5]\d)?(?: et demie?)?\b", t)
    minutes = int(length[1]) if length else int(hour[1]) * 60 + (int(hour[2]) if hour[2] else 30 if "demi" in t else 0) if hour else None
    name = re.split(r"(?i)\s*(?:,|\bà\b|\ba\b|\bde\b|\bpour\b|\ben\b)?\s*\d", said)[0].strip(" ,:")
    if len(name) < 2:
        return _missing("Comment s'appelle cette prestation ?", "Ajoute une prestation")
    if not minutes:
        return _missing(f"Combien de temps dure « {name} » ? Dites par exemple « 30 minutes ».", f"Ajoute une prestation {name}{f' à {price[0]}' if price else ''},")
    rows = await settings_api.list_services(q.auth)
    if any(plain(s["name"]) == plain(name) for s in rows):
        return _reply(f"« {name} » existe déjà.", ask=["Mes prestations"])
    if not rows:
        return _reply("Ajoutez d'abord une première prestation dans vos paramètres : les suivantes reprendront ses réglages.", [_row("Mes prestations", "", "/app/parametres?onglet=prestations")])
    return await q.card("prestation_nouvelle", {"name": name[0].upper() + name[1:120], "minutes": minutes, "cents": _cents(price[1]) if price else None},
                        f"Nouvelle prestation « {name[0].upper() + name[1:]} » : {minutes} minutes, {_euros(_cents(price[1])) if price else 'sans prix affiché'}. Les autres réglages suivent ceux de « {rows[0]['name']} ».")


# ---- clients

PHONE, MAIL = re.compile(r"(?:\+33|0)[\s.\-]?[1-9](?:[\s.\-]?\d{2}){4}"), re.compile(r"[^@\s,;:]+@[^@\s,;:]+\.[^@\s,;:]+")


async def _new_client(q: Say) -> dict:
    said = q.part(1, 2)
    tel, mail = PHONE.search(said), MAIL.search(said)
    more = ""
    if tel and re.search(r"[A-Za-zÀ-ÿ]{2}", said[:tel.start()]):   # « Marc Lebrun 06…, budget 250 000, cherche un T3 » : la suite va sur sa fiche
        more = " ".join(MAIL.sub(" ", said[tel.end():]).split()).strip(" ,;:.-")
        if len(more) >= 4 and not re.fullmatch(r"(?i)(?:stp|svp|merci|s'il te pla[iî]t)", more):
            said = said[:tel.end()] + (f" {mail[0]}" if mail else "")
        else:
            more = ""
    name = " ".join(re.sub(r"[,;:]|\b(?:au|avec|(?i:numéro|téléphone|tel|mail|e-mail|email)|son|le(?=\s*(?:$|\d))|c'est|qui s'appelle|s'appelle)(?!\w)", " ", MAIL.sub(" ", PHONE.sub(" ", said))).split())   # « le » en minuscule : « Le Bihan » garde le sien
    if len(name) > 60 or len(name.split()) > 5:
        return _missing("Je n'ai pas bien séparé le nom du reste. Dites seulement son prénom, son nom et son numéro.", "Ajoute le client")
    if not name or re.search(r"\d", name) or plain(name) in ("client", "cliente", "nouveau client"):
        return _missing("Quel est son prénom, et son numéro ou son e-mail ?", "Ajoute le client")
    name = name[0].upper() + name[1:]
    first, _, last = name.partition(" ")
    first, last = first[0].upper() + first[1:], (last[0].upper() + last[1:]) if last else None
    body = clients.ClientIn(first_name=first, last_name=last, phone=tel[0] if tel else None, email=mail[0] if mail else None)
    detail = ", ".join(x for x in (phone.display(body.phone) if body.phone else "", body.email or "") if x)
    more = more[:1].upper() + more[1:900]
    return await q.card("client", {**body.model_dump(), **({"note": more} if more else {})}, f"Nouveau client : {name.title() if name.islower() else name}{f', {detail}' if detail else ', sans numéro ni e-mail pour l’instant'}.{f' Note : {more}.' if more else ''}")


async def _contact(q: Say) -> dict:
    c, problem = await q.client(q.part(2))
    if problem:
        return problem
    raw = q.part(3)
    if "mail" in q.m[1]:
        value, field = MAIL.search(raw.replace(" arobase ", "@").replace(" point ", ".")), "email"
    else:
        value, field = PHONE.search(raw), "phone"
    if not value:
        return _reply("Je n'ai pas compris cette adresse." if field == "email" else "Je n'ai pas compris ce numéro. Dites-le en entier, par exemple 06 12 34 56 78.")
    body = clients.ClientPatch(**{field: value[0]})
    new = getattr(body, field)
    return await q.card("client_modifier", {"id": c["key"], "set": {field: new}}, f"{clients.fullname(c)} : {'son e-mail devient' if field == 'email' else 'son numéro devient'} {phone.display(new) if field == 'phone' else new}. Les rappels déjà prévus suivront.")


async def _note(q: Say) -> dict:
    c, problem = await q.client(q.part(1))
    if problem:
        return problem
    text = q.part(2) + q.end
    from .assistant_suite import warn_health
    return await q.card("client_note", {"id": c["key"], "text": text[:1000]}, f"Ajouter à la fiche de {clients.fullname(c)} : « {text[:300]} »", "Voici ce que je propose. Rien ne change tant que vous ne confirmez pas." + warn_health(text))


async def _came(q: Say) -> dict:
    missed, now = q.name == "absent", datetime.now(timezone.utc)
    if m := re.search(r"\b(\d{1,2}) ?(?:h|heures?) ?([0-5]\d)?\b", q.m[1]):   # « le client de 15h n'est pas venu »
        hour = f"{int(m[1]):02d}:{m[2] or '00'}"
        hit = [b for b in (await q.tools.day_bookings(q.auth, q.t, q.today.isoformat()))["rendez_vous"] if b["heure"] == hour and b["statut"] in (("confirmed", "completed") if missed else ("confirmed",))]
        if len(hit) != 1:
            return _reply(f"Je vois {len(hit)} rendez-vous à {_h(time.fromisoformat(hour))} aujourd'hui. Dites le prénom." if hit else f"Je ne vois pas de rendez-vous à {_h(time.fromisoformat(hour))} aujourd'hui.")
        return await q.card("statut", {"id": hit[0]["id"], "status": "no_show" if missed else "completed"}, f"Marquer {hit[0]['client']} « {'absent' if missed else 'terminé'} » : {hit[0]['prestation']}, aujourd'hui à {_h(time.fromisoformat(hour))}.")
    c, problem = await q.client("" if re.fullmatch(r"(?:elle|il|le client|la cliente)?", plain(q.part(1))) else q.part(1))
    if problem:
        return problem
    d = await clients.client_detail(c["key"], q.auth)
    ok = ("confirmed", "completed") if missed else ("confirmed",)
    past = [b for b in d["bookings"] if b["status"] in ok and not b.get("external") and now - timedelta(days=7) < datetime.fromisoformat(b["starts_at"]) < now + timedelta(minutes=15)]
    if not past:
        return _reply(f"Je ne vois pas de rendez-vous {'à marquer' if missed else 'à terminer'} pour {c['first_name']} ces derniers jours.")
    b = max(past, key=lambda b: b["starts_at"])
    at = datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)
    return await q.card("statut", {"id": str(b["id"]), "status": "no_show" if missed else "completed"}, f"Marquer {c['first_name']} « {'absent' if missed else 'terminé'} » : {b['service']}, {day_name(at.date())} à {_h(at.time())}.")


# ---- avis, fidélité, promotions

def thanks(r: dict, salon: str) -> str:
    first = (r["author"] or "").split(" ")[0]
    if r["rating"] >= 4:
        return f"Merci {first} pour votre avis et votre confiance. À très bientôt {chez(salon)} !"
    return f"Bonjour {first}, merci d'avoir pris le temps de nous écrire. Je suis désolé que votre visite n'ait pas été à la hauteur. Contactez-moi directement, je tiens à trouver une solution avec vous."


async def _reviews(q: Say) -> dict:
    d = await reviews.list_mine(q.auth)
    if not d["reviews"]:
        return _reply("Vous n'avez pas encore d'avis. Chaque client reçoit un lien pour en laisser un après son rendez-vous.")
    s, wait = d["summary"], [r for r in d["reviews"] if not r["reply"] and r["status"] == "published"]
    head = f"Votre note est de {str(s['average']).replace('.', ',')} sur 5, avec {s['count']} avis. " if s else ""
    return _reply(head + (f"{len(wait)} attend{'ent' if len(wait) > 1 else ''} une réponse." if wait else "Vous avez répondu à tous."),
                  [_row(f"{r['author']}, {r['rating']} sur 5", (r["comment"] or "Sans commentaire")[:160] + ("" if r["reply"] else " · sans réponse"), "/app/avis") for r in d["reviews"][:6]],
                  ask=[f"Réponds à l'avis de {wait[0]['author'].split(' ')[0]}"] if wait and _boss(q.auth) else [])


async def _answer_review(q: Say) -> dict:
    who, _, told = (q.ask[q.m.start(1):q.m.end(1)] if len(q.ask) == len(q.text) else q.m[1]).partition(":")
    rows = [r for r in (await reviews.list_mine(q.auth))["reviews"] if r["status"] == "published"]
    want = _names(who)
    hit = [r for r in rows if want and plain(want[0]) in plain(r["author"] or "")] if want else [r for r in rows if not r["reply"]]
    if not hit:
        return _reply(f"Je ne trouve pas d'avis de « {' '.join(want)} »." if want else "Tous vos avis ont déjà une réponse.", ask=["Mes avis"])
    r = next((x for x in hit if not x["reply"]), hit[0])
    text = (told.strip()[:1].upper() + told.strip()[1:] + q.end) if told.strip() else thanks(r, q.t["name"])
    return await q.card("avis", {"id": r["id"], "text": text[:1000]}, f"Réponse publique à {r['author']} ({r['rating']} sur 5) : « {text[:360]} »",
                        "Voici ma proposition. Pour changer le texte, dites « Réponds à l'avis de " + r["author"].split(" ")[0] + " : votre texte ».")


async def _card_of(q: Say, c: dict) -> dict | None:
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        return await fetch_one(conn, "SELECT lc.id, lc.balance_cents, lc.stamps, lc.visits FROM loyalty_card lc JOIN contact k ON k.id = lc.contact_id WHERE k.client_id = CAST(:c AS uuid) ORDER BY lc.created_at LIMIT 1", c=c["key"])


async def _program(q: Say) -> dict:
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        return await loyalty.get_program(conn, q.auth.tenant_id)


OFF = "Votre programme de fidélité n'est pas activé."


async def _loyalty(q: Say) -> dict:
    p = await _program(q)
    if not p["enabled"]:
        return _reply(OFF, [_row("Fidélité", "L'activer et choisir la récompense", "/app/fidelite")])
    names = [] if plain(q.part(1)) in ("fidelite", "tampons", "tampon") else _names(q.part(1))
    if names:
        c, problem = await q.client(" ".join(names))
        if problem:
            return problem
        k = await _card_of(q, c)
        if not k:
            return _reply(f"{c['first_name']} n'a pas encore de carte.", ask=[f"Crée une carte de fidélité pour {c['first_name']}"])
        return _reply(f"{c['first_name']} a " + (f"{k['stamps']} tampon{_s(k['stamps'])} sur {p['stamps_goal']}." if p["mode"] == "tampons" else f"{_euros(k['balance_cents'])} sur sa cagnotte."), [_row(clients.fullname(c), f"{k['visits']} passage{_s(k['visits'])}", "/app/fidelite")])
    d = await loyalty.read_program(q.auth)
    n = d["stats"]["cards"]
    return _reply(f"{n} carte{_s(n)} de fidélité. " + (f"Récompense : {p['reward_label'].lower()} au bout de {p['stamps_goal']} tampons." if p["mode"] == "tampons" else f"{p['percent']} % de chaque achat va sur la cagnotte."), [_row("Fidélité", "Toutes les cartes", "/app/fidelite")])


async def _new_card(q: Say) -> dict:
    if not (await _program(q))["enabled"]:
        return _reply(OFF, [_row("Fidélité", "L'activer et choisir la récompense", "/app/fidelite")])
    c, problem = await q.client(q.part(1))
    if problem:
        return problem
    if await _card_of(q, c):
        return _reply(f"{c['first_name']} a déjà une carte.", ask=[f"Ajoute un tampon à {c['first_name']}"])
    return await q.card("carte", {"client": c["key"]}, f"Créer la carte de fidélité de {clients.fullname(c)}.")


async def _stamp(q: Say) -> dict:
    p = await _program(q)
    if not p["enabled"]:
        return _reply(OFF, [_row("Fidélité", "L'activer et choisir la récompense", "/app/fidelite")])
    c, problem = await q.client(q.part(1, 3))
    if problem:
        return problem
    k = await _card_of(q, c)
    if not k:
        return _reply(f"{c['first_name']} n'a pas encore de carte.", ask=[f"Crée une carte de fidélité pour {c['first_name']}"])
    if p["mode"] == "tampons":
        return await q.card("tampon", {"card": str(k["id"])}, f"Ajouter un tampon à {clients.fullname(c)} : {k['stamps'] + 1} sur {p['stamps_goal']}.")
    if not q.m[2]:
        return _missing(f"De combien était l'achat de {c['first_name']} ?", f"Enregistre un achat de … pour {c['first_name']}")
    cents = _cents(q.m[2])
    return await q.card("tampon", {"card": str(k["id"]), "cents": cents}, f"Enregistrer un achat de {_euros(cents)} pour {clients.fullname(c)} : {_euros(cents * p['percent'] // 100)} de plus sur sa cagnotte.")


async def _promos(q: Say) -> dict:
    d = await promotions.list_promotions(q.auth)
    live = [p for p in d["promotions"] if p["status"] in ("running", "planned")]
    word = {"running": "en cours", "planned": "à venir"}
    return _reply(f"{len(live)} promotion{_s(len(live))} en cours ou à venir." if live else "Aucune promotion en cours.",
                  [_row(p["name"], f"{p['label']}, {word[p['status']]}" + (f", jusqu'au {p['ends_on']:%d/%m}" if p["ends_on"] else ", sans date de fin"), "/app/promotions") for p in live], ask=[] if live else ["Lance une promo de 20 % sur tout jusqu'à dimanche"])


async def _new_promo(q: Say) -> dict:
    t = plain(q.part(1, 2))
    pct, amount = re.search(r"(\d{1,3}) ?(?:%|pour ?cent)", t), re.search(r"(\d+(?:[.,]\d{1,2})?) ?(?:€|euros?)", t)
    said = q.ask[:120]
    if not pct and not amount:
        return _missing("De combien ? Dites par exemple « 20 % » ou « 5 € ».", said + " de")
    if pct and not 1 <= int(pct[1]) <= 100:
        return _reply("La remise doit être comprise entre 1 et 100 %.")
    everything = re.search(r"\bsur (?:tout|toutes?|l'ensemble)\b|\btoutes (?:mes|les) prestations\b", t)
    s = None
    if not everything:
        s, problem = await q.service(re.sub(r"\b(?:jusqu'\w+|du|au|le) .*$", " ", t.split(" sur ", 1)[1]) if " sur " in t else "")
        if problem:
            return problem
        if not s:
            return _missing("Sur quelle prestation, ou sur tout ?", f"{said} sur", ["Tout"])
    days = span(t, q.today)
    a, b = days if days else (q.today, None)
    kind, value = ("percent", int(pct[1])) if pct else ("amount", _cents(amount[1]))
    label = promotions.label(kind, value)
    bare = s if s and s["price_cents"] is None else None
    body = promotions.PromotionIn(name=f"{label} {'sur tout' if everything else 'sur ' + s['name']}"[:60], kind=kind, value=value, all_services=bool(everything), service_ids=[] if everything else [s["id"]], starts_on=a, ends_on=b)
    return await q.card("promo", body.model_dump(mode="json"), f"Promotion {label} sur {'toutes vos prestations' if everything else '« ' + s['name'] + ' »'}, {_dates(a, b) if b else 'dès aujourd’hui, sans date de fin'}. Elle s'affichera sur votre page.",
                        **({"text": f"Voici ce que je propose. Attention : « {bare['name']} » n'a pas de prix affiché, la remise ne se verra donc pas. Donnez d'abord son prix, puis confirmez.", "ask": [f"Change le prix de {bare['name']}"]} if bare else {}))


async def _stop_promo(q: Say) -> dict:
    live = [p for p in (await promotions.list_promotions(q.auth))["promotions"] if p["status"] in ("running", "planned")]
    want = {w for w in re.findall(r"[a-z0-9]+", plain(q.part(1))) if len(w) > 2 and w not in ("sur", "les", "des", "tout", "toutes")}
    hit = [p for p in live if want & set(re.findall(r"[a-z0-9]+", plain(p["name"])))] if want else live
    if not hit:
        return _reply("Aucune promotion en cours." if not live else "Je ne trouve pas cette promotion.", [_row(p["name"], p["label"], "/app/promotions") for p in live[:6]])
    if len(hit) > 1:
        return _reply("Laquelle ? Dites son nom.", [_row(p["name"], p["label"], "/app/promotions") for p in hit[:6]])
    return await q.card("promo_arreter", {"id": hit[0]["id"]}, f"Arrêter la promotion « {hit[0]['name']} ». Les rendez-vous déjà pris gardent leur prix.")


# ---- stock

COUNT = {"un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6, "dix": 10}


async def _product(q: Say, said: str) -> tuple[dict | None, dict | None]:
    """Le produit nommé. Au singulier comme au pluriel : « 3 shampoings »."""
    d = await stock.overview(q.auth)
    if not d["ready"]:
        raise api_error(503, "migration_missing", "Le stock sera disponible dans quelques minutes (mise à jour en cours).")
    if not d["items"]:
        return None, _reply("Votre stock est vide pour l'instant. Ajoutez un premier produit.", [_row("Stock", "Ajouter un produit", "/app/stock")])

    def words(t: str) -> set[str]:
        return {w.rstrip("sx") for w in re.findall(r"[a-z0-9]+", plain(t)) if len(w) > 2 and w not in COMMON and w not in ("stock", "commander", "tube", "tubes", "boite", "boites", "flacon", "flacons")}
    want = words(said)
    scored = [(len(want & words(i["name"])), i) for i in d["items"]]
    top = max(n for n, _ in scored)
    best = [i for n, i in scored if n == top]
    if not top:
        return None, None
    return (best[0], None) if len(best) == 1 else (None, _reply("Lequel ? Dites son nom en entier.", [_row(i["name"], stock.amount(i["quantity"], i["unit"]), "/app/stock") for i in best[:6]]))


async def _stock(q: Say) -> dict:
    i, problem = await _product(q, q.text)
    if problem:
        return problem
    if i:
        return _reply(f"Il vous reste {stock.amount(i['quantity'], i['unit'])} de « {i['name']} »." + (f" À commander : {i['to_order']} {i['pack_label']}." if i["to_order"] else ""), [_row(i["name"], "Voir dans le stock", "/app/stock")])
    items = (await stock.overview(q.auth))["items"]
    need = [x for x in items if x["to_order"]]
    return _reply(f"{len(need)} produit{_s(len(need))} à commander sur {len(items)}." if need else f"Rien à commander : vos {len(items)} produits suffisent pour les rendez-vous prévus." if len(items) > 1 else "Rien à commander.",
                  [_row(x["name"], f"Il reste {stock.amount(x['quantity'], x['unit'])}, à commander : {x['to_order']} {x['pack_label']}", "/app/stock?onglet=commander") for x in need[:8]])


async def _stock_move(q: Say) -> dict:
    kind = {"recu": "reception", "utilise": "utilisation", "compte": "inventaire"}[q.m[5]] if q.m[5] else "reception" if q.m[1] else "utilisation"
    n, said = q.m[1] or q.m[3] or q.m[6], q.part(2, 4, 7)
    i, problem = await _product(q, said)
    if not i:
        return problem or _reply(f"Je ne trouve pas « {said} » dans votre stock.", [_row("Stock", "Vos produits", "/app/stock")])
    count = float(COUNT.get(n) or n.replace(",", "."))
    raw = re.match(r"(?:ml|g|cm|pieces?|utilisations?)\b", plain(said))   # « 30 ml de shampoing » ; sinon on compte en flacons, boîtes…
    value = round(count if raw else count * i["per_pack"], 2)
    after = value if kind == "inventaire" else i["quantity"] + value if kind == "reception" else max(0.0, i["quantity"] - value)
    what = {"reception": "Ajouter", "utilisation": "Retirer", "inventaire": "Compter"}[kind]
    packs = f"{count:g}".replace(".", ",") + f" {i['pack_label']}{'s' if count > 1 and not i['pack_label'].endswith('s') else ''}"
    detail = stock.amount(value, i["unit"]) if raw or i["per_pack"] == 1 else f"{packs}, soit {stock.amount(value, i['unit'])}"
    return await q.card("stock", {"id": str(i["id"]), "kind": kind, "quantity": value}, f"{what} « {i['name']} » : {detail}. Il en restera {stock.amount(after, i['unit'])}.")


# ---- équipe, appels, liens, page

async def _waiting(q: Say) -> dict:
    rows = (await waitlist.list_entries(q.auth))["entries"]
    return _reply(f"{len(rows)} personne{_s(len(rows))} en liste d'attente. Dès qu'un créneau se libère, les premières sont prévenues par e-mail." if rows else "Personne n'est en liste d'attente.",
                  [_row(r["first_name"], " · ".join(x for x in (r["service"], r["note"]) if x), "/app/clients") for r in rows[:10]])


async def pending_leave(conn) -> list[dict]:
    return await fetch_all(conn, employees.ABSENCES + " WHERE a.status = 'pending' ORDER BY a.start_date LIMIT 20")


async def _team(q: Say) -> dict:
    asked = span(q.text, q.today)
    if not asked and (m := re.search(rf"\ben ({'|'.join(MONTHS)})\b", q.text)):
        n = MONTHS.index(m[1]) + 1
        a = date(q.today.year + (n < q.today.month), n, 1)
        asked = (a, (a + timedelta(days=32)).replace(day=1) - timedelta(days=1))
    lo, hi = (max(asked[0], q.today), asked[1]) if asked and asked[1] >= q.today else (q.today, q.today + timedelta(days=14))
    label = _dates(lo, hi) if asked else "dans les deux semaines"
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        wait = await pending_leave(conn)
        away = await fetch_all(conn, employees.ABSENCES + " WHERE a.status = 'approved' AND a.end_date >= :d AND a.start_date <= :e ORDER BY a.start_date LIMIT 12", d=lo, e=hi)
        others = await fetch_all(conn, "SELECT r.name, lower(o.time_range) AS a, upper(o.time_range) AS b FROM time_off o JOIN resource r ON r.id = o.resource_id WHERE r.is_active AND upper(o.time_range) > :d AND lower(o.time_range) < :e"
                                       " AND NOT EXISTS (SELECT 1 FROM absence x WHERE x.time_off_id = o.id) AND to_jsonb(o)->>'booking_id' IS NULL ORDER BY 2 LIMIT 12", d=datetime.combine(lo, time(0), q.tz), e=datetime.combine(hi + timedelta(days=1), time(0), q.tz))
    away = [*away, *({"name": o["name"], "start_date": o["a"].astimezone(q.tz).date(), "end_date": (o["b"] - timedelta(minutes=1)).astimezone(q.tz).date()} for o in others)]
    rows = [_row(f"{a['name']} demande un congé", _dates(a["start_date"], a["end_date"]).capitalize(), "/app/employes") for a in wait] + [_row(f"{a['name']} absent", _dates(a["start_date"], a["end_date"]).capitalize(), "/app/employes") for a in away]
    return _reply((f"{len(wait)} demande{_s(len(wait))} de congé à traiter. " if wait else "") + (f"{len(away)} absence{_s(len(away))} {label}." if away else f"Personne n'est absent {label}."), rows,
                  ask=[f"Accepte le congé de {wait[0]['name'].split(' ')[0]}"] if wait else [])


async def _leave(q: Say) -> dict:
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        wait = await pending_leave(conn)
    want = _names(q.part(2))
    hit = [a for a in wait if not want or plain(want[0]) in plain(a["name"])]
    if not hit:
        return _reply("Aucune demande de congé n'attend votre réponse." if not wait else f"Pas de demande au nom de « {' '.join(want)} ».", [_row(a["name"], _dates(a["start_date"], a["end_date"]), "/app/employes") for a in wait[:6]])
    if len(hit) > 1:
        return _reply("Laquelle ?", [_row(a["name"], _dates(a["start_date"], a["end_date"]), "/app/employes") for a in hit[:6]])
    a, yes = hit[0], q.m[1].startswith(("accept", "valid"))
    return await leave_card(q.card, a, yes)


async def leave_card(card, a: dict, yes: bool) -> dict:
    return await card("conge", {"id": str(a["id"]), "status": "approved" if yes else "refused"}, f"{'Accepter' if yes else 'Refuser'} l'absence de {a['name']}, {_dates(a['start_date'], a['end_date'])} ({float(a['days']):g} jour{_s(int(a['days']))}). Un e-mail lui sera envoyé.")


async def _auto_reply(q: Say) -> dict:
    on, now = q.m[1].startswith(("activ", "remets", "allum", "relanc")), await missed_calls.get_settings_(q.auth)
    if now["enabled"] == on:
        return _reply(f"La réponse aux appels manqués est déjà {'activée' if on else 'coupée'}.", [_row("Appels manqués", "Réglages", "/app/appels")])
    return await q.card("appels", {"on": on}, "Activer la réponse automatique aux appels manqués." if on else "Couper la réponse automatique : un appel manqué ne recevra plus de SMS.")


async def _handled(q: Say) -> dict:
    """« J'ai rappelé Nora » : ses appels manqués ne sont plus à traiter. Sans nom sûr, on demande lequel."""
    left = [c for c in await missed_calls.list_calls(q.auth) if c["recovery_id"] and c["number_tel"] and not c["handled_at"] and c["outcome"] in ("missed", "abandoned")]
    if not left:
        return _reply("Aucun appel manqué n'attend : tout est déjà traité.")
    tel, want = PHONE.search(q.ask), {plain(n) for n in _names(q.part(1, 2))}
    if tel:
        hit = {c["number_tel"] for c in left if c["number_tel"] == phone.normalize(tel[0])}
    else:
        hit = {c["number_tel"] for c in left if want and want & set(plain(c["client_name"] or c["callback_name"] or "").split())}
    if len(hit) != 1:
        seen = list({c["number_tel"]: c for c in reversed(left)}.values())[::-1][:4]
        return _reply("Quel appel ?", [_row(c["client_name"] or c["number_display"], c["number_display"] if c["client_name"] else "Numéro inconnu") for c in seen], ask=[f"J'ai rappelé {c['client_name']}" if c["client_name"] else f"J'ai rappelé le {c['number_display']}" for c in seen])
    mine = [c for c in left if c["number_tel"] in hit]
    return await q.card("appel_traite", {"ids": [c["recovery_id"] for c in mine]}, f"Marquer {'les ' + str(len(mine)) + ' appels' if len(mine) > 1 else 'l’appel'} de {mine[0]['client_name'] or mine[0]['number_display']} comme traité{_s(len(mine))}.")


async def _calls(q: Say) -> dict:
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        r = await fetch_one(conn, "SELECT count(*)::int AS n, count(*) FILTER (WHERE decision = 'sent')::int AS sent, count(*) FILTER (WHERE booked_at IS NOT NULL)::int AS booked FROM missed_call_recovery WHERE created_at > now() - interval '30 days'")
    return _reply(f"Ces 30 derniers jours : {r['n']} appel{_s(r['n'])} manqué{_s(r['n'])}, {r['sent']} SMS envoyé{_s(r['sent'])}, {r['booked']} rendez-vous pris grâce à eux.", [_row("Appels manqués", "Le détail", "/app/appels")])


async def _link(q: Say) -> dict:
    url = f"{get_settings().public_base_url.rstrip('/')}/r/{q.t['slug']}"
    return _reply("Voici votre lien de réservation. Partagez-le par message, sur Instagram ou sur votre fiche Google.", [_row(url.split("://")[-1], "Votre page de réservation", url)], speech="Votre lien de réservation est à l'écran.")


async def _send_link(q: Say) -> dict:
    from .assistant_local import write_to
    c, problem = await q.client(q.part(1))
    if problem:
        return problem
    return {**await write_to(q.auth, q.t, q.tools, c, f"Bonjour {c['first_name']}, voici le lien pour réserver {chez(q.t['name'])} : {get_settings().public_base_url.rstrip('/')}/r/{q.t['slug']}"), "context": {"client_id": c["key"]}}


async def _quote(q: Say) -> dict:
    who = f" de {q.part(1)}" if q.part(1) else ""
    return _reply("Veanio ne fait pas encore les devis ni les factures. Je peux vous le rappeler, pour qu'il ne soit pas oublié.", ask=[f"Rappelle-moi de faire le devis{who} demain"])


async def _referral(q: Say) -> dict:
    d = await referrals.my_referral(q.auth)
    n = d["months_earned"]
    return _reply(f"Votre code de parrainage est {d['code']}." + (f" Il vous a déjà rapporté {n} mois offert{_s(n)}." if n else ""), [_row(d["link"].split("://")[-1], "Lien à envoyer à un confrère", "/app/parrainage")], speech="Votre lien de parrainage est à l'écran.")


async def _plan(q: Say) -> dict:
    a = (await billing.billing(q.auth))["access"]
    text = {"trial": f"Votre essai gratuit se termine dans {a['days_left']} jour{_s(a['days_left'] or 0)}.", "active": "Votre abonnement est actif.", "past_due": "Le dernier paiement a échoué : mettez votre carte à jour.",
            "trial_expired": "Votre essai est terminé."}.get(a["state"], "Voici votre abonnement.")
    if re.search(r"\bcombien (?:de (?:sms|credits))\b", q.text):
        used = (await missed_calls.get_settings_(q.auth))["credits"]
        left = None if used["limit"] is None else max(0, used["limit"] - used["used"])
        return _reply(f"Il vous reste {left} SMS ce mois-ci, sur {used['limit']}." if left is not None else f"{used['used']} SMS utilisés ce mois-ci.", [_row("Abonnement et factures", "", "/app/abonnement")])
    text += " Veanio coûte 39 € par mois, sans engagement, avec 100 SMS inclus. À l'année, le prix est réduit et l'engagement est de 12 mois."
    if re.search(r"\barrete|\bresili", q.text):
        text += " Pour arrêter, passez par la page Abonnement : je ne le fais pas à votre place. Vos données restent exportables depuis « Mon profil »."
    return _reply(text, [_row("Abonnement et factures", "Changer d'offre, carte, factures", "/app/abonnement")])


async def _plan_detail(q: Say) -> dict:
    """Le prix à l'année, les SMS en plus, ce que les rappels consomment : les chiffres de la page Abonnement, dits simplement."""
    page = [_row("Abonnement et factures", "Changer d'offre, acheter des SMS", "/app/abonnement")]
    b = await billing.billing(q.auth)
    plan = next(iter(b.get("plans") or []), None)
    if re.search(r"annee|par an|annuel", q.text) and plan and plan.get("yearly_cents"):
        y, m = plan["yearly_cents"], plan["monthly_cents"]
        return _reply(f"À l'année : {_euros(y)}, soit {_euros(round(y / 12))} par mois au lieu de {_euros(m)}. Vous gagnez {_euros(m * 12 - y)}. L'engagement est alors de 12 mois.", page)
    used, packs = b.get("credits") or {}, b.get("packs") or []
    text = f"{used.get('monthly_limit') or 100} SMS sont compris chaque mois."
    if re.search(r"rappel", q.text):
        text += " Oui, un rappel par SMS en utilise un, comme une réponse à un appel manqué. Les e-mails, eux, ne comptent jamais."
    text += " Au-delà, rien n'est facturé tout seul : les SMS s'arrêtent" + (", ou vous achetez " + " ou ".join(f"{p['credits']} SMS pour {_euros(p['cents'])}" for p in packs) if packs else "") + "."
    return _reply(text, page)


FIELDS = {"phrase d'accueil": "tagline", "phrase d'accroche": "tagline", "accroche": "tagline", "slogan": "tagline", "description": "description", "presentation": "description", "telephone": "phone", "numero": "phone", "adresse": "address", "ville": "service_area"}


async def _page_text(q: Say) -> dict:
    key, value = FIELDS[q.m[1]], q.told(2)
    label = {"tagline": "la phrase d'accueil", "description": "la description", "phone": "le téléphone affiché", "address": "l'adresse affichée", "service_area": "la zone affichée"}[key]
    if key == "phone":
        n = phone.normalize(value)
        if not n:
            return _reply("Je n'ai pas compris ce numéro.")
        value = phone.display(n)
    settings_api.PublicProfile(**{key: value})
    return await q.card("page", {"key": key, "value": value}, f"Sur votre page, {label} devient : « {value[:360]} »")


async def _post(q: Say) -> dict:
    text = q.told(1)
    if len(text) < 12:
        return _reply("Dites-moi le texte, par exemple « Prépare une publication : deux places samedi matin ». Vous pouvez aussi choisir une idée toute prête.", [_row("Instagram", "Idées et textes proposés", "/app/instagram")])
    return await q.card("publication", {"caption": text}, f"Brouillon Instagram : « {text[:360]} ». Rien n'est publié : vous ajouterez la photo, puis vous validerez.")


async def _posts(q: Say) -> dict:
    d = await instagram.list_publications(q.auth)
    word = {"brouillon": "Brouillon", "programme": "Programmée", "a_faire": "À publier maintenant", "publie": "Publiée", "echec": "À reprendre", "envoi": "En cours"}
    rows = d["items"][:8]
    return _reply(f"{len(d['items'])} publication{_s(len(d['items']))}." if rows else "Aucune publication pour l'instant.", [_row((p["caption"] or "Sans texte")[:80], word.get(p["state"], p["state"]), "/app/instagram") for p in rows])


async def _write_us(q: Say) -> dict:
    text = q.told(1, 2)
    if len(text) < 5:
        return _missing("Que dois-je dire à l'équipe Veanio ?", "Contacte Veanio :")
    return await q.card("support", {"subject": text[:80], "body": text}, f"Message à l'équipe Veanio : « {text[:360]} »")


HANDLERS = {
    "aide": _help, "argent": _money, "aller": _go, "semaine": _week, "absence": _away, "fermer": _shut, "rouvrir": _reopen, "ouvrir": _open_day, "horaires": _hours, "prestations": _services, "prix": _set_price, "duree": _set_length,
    "prestation_cacher": _hide, "prestation_montrer": _hide, "prestation_nouvelle": _new_service, "client_nouveau": _new_client, "coordonnees": _contact, "note": _note, "absent": _came, "venu": _came, "avis": _reviews, "avis_repondre": _answer_review,
    "employe_nouveau": _new_employee, "equipe_planning": _their_day, "appel_traite": _handled, "stock": _stock, "stock_bouger": _stock_move, "carte": _new_card, "tampon": _stamp, "fidelite": _loyalty, "promos": _promos, "promo_creer": _new_promo, "promo_arreter": _stop_promo, "attente": _waiting, "equipe": _team, "conge": _leave, "appels_auto": _auto_reply, "appels": _calls,
    "lien": _link, "lien_envoyer": _send_link, "devis": _quote, "parrainage": _referral, "abonnement": _plan, "abonnement_detail": _plan_detail, "page": _page_text, "publication": _post, "publications": _posts, "support": _write_us,
}


# ----------------------------------------------------------------------------- faire, après l'accord

ADMIN_ONLY = {"envois_auto", "absence", "semaine", "ouvrir", "prestation", "prestation_nouvelle", "avis", "promo", "promo_arreter", "conge", "appels", "page", "publication", "supplement", "battement"}


def complete(said: str, raw: str) -> str:
    """La réponse à une question de Veanio, remise à sa place dans la phrase de départ."""
    raw = raw.strip().rstrip(".!?")
    if re.fullmatch(r"\d+(?:[.,]\d{1,2})?", raw) and re.search(r"(?: à| de ….*)$", said):
        raw += " €"
    return said.replace("…", raw) if "…" in said else f"{said} {raw}"


async def run(auth: Auth, action_id: UUID, p: dict[str, Any], background: BackgroundTasks) -> str:
    """Exécute la carte confirmée par la fonction de l'écran, sur l'état du moment. Rend la page où voir le résultat."""
    try:
        return await _run(auth, action_id, p, background)
    except ValidationError as exc:
        raise api_error(422, "invalid", str(exc.errors()[0]["msg"]).replace("Value error, ", "").capitalize() + ".") from None


async def _confide(auth: Auth, p: dict[str, Any]) -> str:
    """Chaque rendez-vous change de main séparément : ce qui n'est plus possible est dit, le reste est fait."""
    from . import agenda
    done, missed = [], []
    for i in p["ids"]:
        try:
            await agenda.move(UUID(i), agenda.MoveIn(resource_id=UUID(p["to"]), notify=False), auth)
            done.append(i)
        except HTTPException as exc:
            async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
                b = await agenda._load(conn, auth, UUID(i))
            missed.append(f"{b['first_name'] or 'un client'} ({exc.detail.get('message', 'impossible') if isinstance(exc.detail, dict) else 'impossible'})")
    if missed:
        raise api_error(409, "partly", (f"{len(done)} rendez-vous confié{_s(len(done))}. " if done else "") + f"Pas confié{_s(len(missed))} : {', '.join(missed)}")
    return f"/app/agenda?rdv={done[0]}"


async def _run(auth: Auth, action_id: UUID, p: dict[str, Any], background: BackgroundTasks) -> str:
    what = p["do"]
    if what in ADMIN_ONLY and not _boss(auth):
        raise api_error(403, "forbidden", "Action réservée au responsable de l'entreprise.")
    if what == "semaine":
        now = {r["id"]: r["rules"] for r in await settings_api.list_resources(auth)}
        for rid, plan in p["plans"].items():
            keep = [settings_api.RuleIn(**x) for x in now.get(rid, []) if x["weekday"] != p["weekday"]]
            await settings_api.put_availability(UUID(rid), settings_api.AvailabilityIn(rules=[*keep, *(settings_api.RuleIn(weekday=p["weekday"], start_time=a, end_time=b) for a, b in plan)]), auth)
        return "/app/parametres?onglet=horaires"
    if what == "absence":
        await employees.add_absence(employees.AbsenceAdmin(**{k: v for k, v in p.items() if k != "do"}), auth)
        return "/app/employes"
    if what == "appel_traite":
        for i in p["ids"]:
            await missed_calls.mark_handled(UUID(i), auth)
        return "/app/appels"
    if what == "fermer":
        await settings_api.create_time_off(settings_api.TimeOffIn(resource_id=p["resource_id"], starts_at=p["a"], ends_at=p["b"], reason=p.get("reason") or "Fermé"), auth)
        return "/app/agenda?jour=" + datetime.fromisoformat(p["a"]).date().isoformat()
    if what == "rouvrir":
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            leave = await fetch_one(conn, "SELECT id FROM absence WHERE time_off_id = :i AND status = 'approved'", i=UUID(p["id"])) if await employees.staffing.ready(conn) else None
        if leave:   # congé noté dans la fiche d'un employé : annulé là-bas, l'agenda se rouvre avec
            if not _boss(auth):
                raise api_error(403, "forbidden", "L'absence d'un employé s'annule par le responsable.")
            await employees.decide(leave["id"], employees.DecisionIn(status="cancelled"), background, auth)
            return "/app/employes"
        await settings_api.delete_time_off(UUID(p["id"]), auth)
        return "/app/agenda"
    if what == "ouvrir":
        await hours.save(hours.SpecialIn(day=p["day"], ranges=[{"start": a, "end": b} for a, b in p["ranges"]]), auth)
        return f"/app/agenda?jour={p['day']}"
    if what == "prestation":
        s = next((x for x in await settings_api.list_services(auth) if x["id"] == p["id"]), None)
        if not s:
            raise api_error(404, "not_found", "Cette prestation n'existe plus.")
        given = {k: s[k] for k in settings_api.ServiceIn.model_fields if k in s and k != "category"}
        await settings_api.update_service(UUID(p["id"]), settings_api.ServiceIn(**{**given, **p["set"]}), auth)
        return "/app/parametres?onglet=prestations"
    if what == "prestation_nouvelle":
        rows = await settings_api.list_services(auth)
        if not rows:
            raise api_error(409, "no_model", "Ajoutez d'abord une première prestation dans vos paramètres.")
        given = {k: rows[0][k] for k in ("meeting_type", "buffer_before_min", "buffer_after_min", "slot_interval_min", "min_notice_min", "max_horizon_days", "resource_ids")}
        key = "v_" + re.sub(r"[^a-z0-9]+", "_", plain(p["name"])).strip("_")[:28] + "_" + str(action_id)[:6]
        await settings_api.create_service(settings_api.ServiceCreate(**given, key=key, name=p["name"], duration_min=p["minutes"], price_cents=p["cents"]), auth)
        return "/app/parametres?onglet=prestations"
    if what == "client":
        out = await clients.create(clients.ClientIn(**{k: v for k, v in p.items() if k not in ("do", "note")}), auth)
        if p.get("note"):
            await clients.update(UUID(out["key"]), clients.ClientPatch(note=p["note"]), auth)
        return f"/app/clients?fiche={out['key']}"
    if what == "client_modifier":
        await clients.update(UUID(p["id"]), clients.ClientPatch(**p["set"]), auth)
        return f"/app/clients?fiche={p['id']}"
    if what == "client_note":
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            old = (await clients._load(conn, p["id"]))["note"] or ""
        await clients.update(UUID(p["id"]), clients.ClientPatch(note=f"{old}\n{p['text']}".strip()[:4000]), auth)
        return f"/app/clients?fiche={p['id']}"
    if what in ("envois_auto", "envois_client", "envois_rdv"):
        from . import assistant_suite
        return await assistant_suite.run_messages(auth, p)
    if what == "rallonger":
        from . import agenda
        await agenda.move(UUID(p["id"]), agenda.MoveIn(duration_min=p["minutes"], notify=False), auth)
        if p.get("note"):
            await agenda.add_note(UUID(p["id"]), agenda.NoteIn(body=p["note"]), auth)
        return f"/app/agenda?rdv={p['id']}"
    if what == "confier":
        return await _confide(auth, p)
    if what == "echanger":
        from . import agenda
        await agenda.swap(agenda.SwapIn(a=UUID(p["a"]), b=UUID(p["b"]), notify=p.get("notify", True)), auth)
        return f"/app/agenda?rdv={p['a']}"
    from . import assistant_carnet, assistant_jour, assistant_precis
    if what in assistant_precis.KINDS:
        return await assistant_precis.run(auth, p)
    if what in assistant_jour.KINDS:
        return await assistant_jour.run(auth, p)
    if what in assistant_carnet.KINDS:
        return await assistant_carnet.run(auth, p)
    if what == "statut":
        await business.patch_booking(UUID(p["id"]), business.BookingPatch(status=p["status"]), auth)
        return f"/app/agenda?rdv={p['id']}"
    if what == "avis":
        await reviews.reply(UUID(p["id"]), reviews.ReplyIn(reply=p["text"]), auth)
        return "/app/avis"
    if what in ("ouvrir_fichier", "ecrire_fichier"):
        from . import missions
        return await missions.on_computer(auth, p)
    if what in ("automatisation", "automatisation_changer"):
        from . import automations
        return await (automations.create(auth, p) if what == "automatisation" else automations.change(auth, p["id"], p["to"]))
    if what == "stock":
        await stock.move(UUID(p["id"]), stock.MoveIn(kind=p["kind"], quantity=p["quantity"]), auth)
        return "/app/stock"
    if what == "carte":
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            k = await fetch_one(conn, "SELECT id FROM contact WHERE client_id = CAST(:c AS uuid) AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1", c=p["client"])
        if not k:
            raise api_error(404, "not_found", "Client introuvable.")
        await loyalty.create_card(loyalty.CardIn(contact_id=k["id"]), auth)
        return "/app/fidelite"
    if what == "tampon":
        await loyalty.earn(UUID(p["card"]), loyalty.EarnIn(request_id=str(action_id), confirm=True, amount_cents=p.get("cents")), background, auth)
        return "/app/fidelite"
    if what == "promo":
        await promotions.create_promotion(promotions.PromotionIn(**{k: v for k, v in p.items() if k != "do"}), auth)
        return "/app/promotions"
    if what == "promo_arreter":
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            if not await fetch_one(conn, "UPDATE promotion SET is_active = false, updated_at = now() WHERE id = CAST(:i AS uuid) RETURNING id", i=p["id"]):
                raise api_error(404, "not_found", "Cette promotion n'existe plus.")
        return "/app/promotions"
    if what == "conge":
        await employees.decide(UUID(p["id"]), employees.DecisionIn(status=p["status"]), background, auth)
        return "/app/employes"
    if what == "appels":
        now = await missed_calls.get_settings_(auth)
        await missed_calls.put_settings(missed_calls.SettingsIn(enabled=p["on"], config=now["config"]), auth)
        return "/app/appels"
    if what == "page":
        settings_api.PublicProfile(**{p["key"]: p["value"]})
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            await execute(conn, "UPDATE tenant SET public_profile = public_profile || jsonb_build_object(CAST(:k AS text), CAST(:v AS text)) WHERE id = :t", k=p["key"], v=p["value"], t=auth.tenant_id)
        return "/app/ma-page"
    if what == "publication":
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            await lots.need48(conn)
        await instagram.create(instagram.DraftIn(caption=p["caption"]), auth)
        return "/app/instagram"
    if what == "support":
        await support.new_ticket(support.TicketIn(subject=p["subject"], body=p["body"]), background, auth)
        return "/app/contact"
    raise api_error(409, "unknown_action", "Cette action n'existe plus. Redemandez-la-moi.")
