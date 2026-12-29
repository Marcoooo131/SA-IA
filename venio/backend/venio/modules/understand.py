"""Comprendre une demande écrite sans intelligence artificielle : des mots reconnus, une date, une heure, un client.

Aucun service extérieur, aucun coût. Ce module ne fait que lire le texte ; les réponses viennent des outils de l'assistant.
Ce qui n'est pas reconnu le dit franchement au lieu d'être deviné.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, time, timedelta

DAYS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")
MONTHS = ("janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre")


ACCENTS = {"fevrier": "février", "aout": "août", "decembre": "décembre"}


def day_name(d: date) -> str:
    m = MONTHS[d.month - 1]
    return f"{DAYS[d.weekday()]} {'1er' if d.day == 1 else d.day} {ACCENTS.get(m, m)}"


def plain(text: str) -> str:
    t = unicodedata.normalize("NFKD", text.lower().replace("’", "'").replace("œ", "oe"))
    return " ".join("".join(c for c in t if not unicodedata.combining(c)).split())


@dataclass
class Wish:
    kind: str                                   # rdv, deplacer, annuler, ecrire, groupe, brief, organiser, remplir, appeler, idees, journal, pause, tache, taches, tache_faite, retenir, memoire, oublier, jour, libres, annulations, chiffres, repondre, relances, client, inconnu
    day: date | None = None
    until: date | None = None                   # fin de période, comprise
    at: time | None = None
    label: str = ""                             # la période, en clair
    names: list[str] = field(default_factory=list)   # mots qui peuvent désigner un client
    text: str = ""                              # message dicté après « : »
    channel: str | None = None
    away: tuple[int, str] | None = None         # sans visite depuis : jours, et la durée en clair
    urgent: bool = False
    said_at: time | None = None                 # « celui de 15h » : l'heure du rendez-vous dont on parle
    rank: int | None = None                     # « le premier », « le dernier » (-1)


NUMBERS = {"un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6, "sept": 7, "huit": 8, "neuf": 9, "dix": 10, "douze": 12, "quinze": 15}


def find_away(t: str) -> tuple[int, str] | None:
    """« depuis 2 mois », « depuis plus de six semaines » : la durée en jours, et en clair."""
    m = re.search(r"\bdepuis (?:plus de |au moins |environ )?(\d{1,3}|" + "|".join(NUMBERS) + r") (jour|semaine|mois|an)(?:nee)?s?\b", t)
    if not m:
        return None
    n = int(m[1]) if m[1].isdigit() else NUMBERS[m[1]]
    days = n * {"jour": 1, "semaine": 7, "mois": 30, "an": 365}[m[2]]
    return (days, f"{n} {m[2]}{'s' if n > 1 and m[2] != 'mois' else ''}") if 7 <= days <= 1100 else None


AHEAD = re.compile(r"\bdans (\d{1,2}|" + "|".join(NUMBERS) + r") (jours?|semaines?)\b")


def find_period(t: str, today: date) -> tuple[date | None, date | None, str]:
    """Jour ou période cités, avec son nom en clair."""
    monday = today - timedelta(days=today.weekday())
    if re.search(r"\bapres[- ]demain\b", t):
        d = today + timedelta(days=2)
        return d, d, "après-demain"
    if re.search(r"\bdemain\b", t):
        d = today + timedelta(days=1)
        return d, d, "demain"
    if re.search(r"\bhier\b", t):
        d = today - timedelta(days=1)
        return d, d, "hier"
    if re.search(r"\baujourd'?hui\b|\bce (matin|soir|jour)\b|\bcet apres[- ]midi\b|\bdu jour\b", t):
        return today, today, "aujourd'hui"
    if re.search(r"\bsemaine prochaine\b|\bprochaine semaine\b", t):
        return monday + timedelta(days=7), monday + timedelta(days=13), "la semaine prochaine"
    if re.search(r"\bsemaine (derniere|passee)\b", t):
        return monday - timedelta(days=7), monday - timedelta(days=1), "la semaine dernière"
    if re.search(r"\b(cette|la) semaine\b", t):
        return monday, monday + timedelta(days=6), "cette semaine"
    if re.search(r"\bmois (dernier|passe)\b", t):
        end = today.replace(day=1) - timedelta(days=1)
        return end.replace(day=1), end, "le mois dernier"
    if re.search(r"\b(ce|du) mois\b", t):
        first = today.replace(day=1)
        return first, (first + timedelta(days=32)).replace(day=1) - timedelta(days=1), "ce mois-ci"
    if m := AHEAD.search(t):
        n = int(m[1]) if m[1].isdigit() else NUMBERS[m[1]]
        d = today + timedelta(days=n * 7 if m[2].startswith("semaine") else n)
        return d, d, m[0]
    if m := re.search(r"\b(\d{1,2})(?:er)? (" + "|".join(MONTHS) + r")\b", t):
        return _date(today, int(m[1]), MONTHS.index(m[2]) + 1)
    if m := re.search(r"\b(\d{1,2})/(\d{1,2})\b", t):
        return _date(today, int(m[1]), int(m[2]))
    for i, name in enumerate(DAYS):
        if re.search(rf"\b{name}\b", t):
            d = today + timedelta(days=(i - today.weekday()) % 7 or 7)
            return d, d, f"{name} {d.day}"
    if m := re.search(r"\ble (\d{1,2})(?:er)?\b(?! ?(h|:))", t):
        n, d = int(m[1]), today
        for _ in range(62):
            if d.day == n:
                return d, d, f"le {n}"
            d += timedelta(days=1)
    return None, None, ""


def _date(today: date, day: int, month: int) -> tuple[date | None, date | None, str]:
    try:
        d = date(today.year, month, day)
        if d < today - timedelta(days=90):
            d = date(today.year + 1, month, day)
    except ValueError:
        return None, None, ""
    return d, d, f"le {d.day}/{d.month:02d}"


def find_time(t: str) -> time | None:
    """L'heure, écrite ou dite : « 14h », « 9 heures et demie », « 3 heures de l'après-midi »."""
    if re.search(r"\bmidi\b", t) and not re.search(r"apres[- ]midi", t):
        return time(12, 30 if re.search(r"\bmidi et demie?\b", t) else 0)
    m = re.search(r"\b([01]?\d|2[0-3]) ?(?:h|heures?|:) ?([0-5]\d)?\b(?: ?(et demie?|et quart|moins le quart)\b)?", t)
    if not m:
        return None
    total = int(m[1]) * 60 + int(m[2] or 0) + {"et quart": 15, "moins le quart": -15}.get(m[3] or "", 30 if m[3] else 0)
    if total < 12 * 60 and re.search(r"\bapres[- ]midi\b|\bsoir\b", t[m.end():]) and total < 11 * 60:
        total += 12 * 60
    return time(total // 60 % 24, total % 60) if total >= 0 else None


# Mots qui ne peuvent pas être un nom de client dans une demande.
COMMON = set("""a ai aller as au aux avec avoir bonjour bonsoir ca ce cela ces cet cette chez client cliente clients clientes combien comme comment creneau creneaux dans de demain des dernier derniere derniers
dernieres deja dit dire doit dois donne du elle elles en encore envoie envoyer envoi est et etre fait faire fais fiche heure heures hier il ils j je jour jours l la le les leur lui ma mais mes merci mois mon moi me mail
message messages mais n ne ni non nos notre nous on ont ou oui pas par passe peux peut plus pour prepare preparer prends prendre prend pris prochain prochaine prochains propose proposer qu quand que quel quelle quelles quels qui
quoi rappelle rappeler rdv relance relancer rendez reporte reporter reserve reserver retrouve cherche chercher ouvre montre voir revenir revenu revenue s sa sais se semaine ses si sms son sont sur svp stp ta tes toi ton tous tout toute
toutes tu un une va vers veux vient venir viens voudrais vous vos votre y annule annuler annulation annulations deplace deplacer decale decaler cree creer ajoute ajouter ecris ecrire redige rediger email e aujourd hui apres midi matin
soir cale caler mets mettre met place libre libres dispo disponible disponibles planning agenda appel appels manque manques manquee repondre reponse attente attend etablissement salon entreprise activite numero telephone adresse historique visite visites venu venue
lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre h ete sans rien nouveau nouveaux nouvelle nouvelles veut faut besoin dossier infos info
information informations resume resumer savoir connaitre parle depuis trois deux quatre cinq six longtemps trouve trouver remplis organise occupe appelle appeler appelez telephone coche oublie retiens urgent urgente important importante idee idees tache taches dis previens prevenir reponds demie quart neuf brief briefing point chiffre chiffres resultat resultats bilan statistiques""".split())


CUES = {"pour", "avec", "de", "a", "relance", "relancer", "est", "client", "cliente", "fiche", "appelle", "appeler", "previens", "prevenir", "sur", "et"}


def names_in(raw: str, services: list[str] = ()) -> list[str]:
    """Mots candidats : ceux avec une majuscule, sinon ceux qui suivent « pour », « avec », « de »… Les mots des prestations sont écartés."""
    known = {w for s in services for w in re.findall(r"[a-z]+", plain(s)) if len(w) > 2}
    words = re.findall(r"[^\W\d_]+(?:-[^\W\d_]+)*", raw)

    def usable(w: str) -> bool:
        parts = plain(w).split("-")
        return len(w) > 1 and not any(x in COMMON for x in parts) and parts[0] not in known
    big = [w for w in words if w[0].isupper() and usable(w)]
    if big:
        return big
    out: list[str] = []
    for before, w in zip(words, words[1:]):
        if usable(w) and len(w) > 2 and (plain(before) in CUES or (out and out[-1] == before)):
            out.append(w)
    return out


# « Veanio, … » : on l'appelle par son nom. Les navigateurs l'écrivent de plusieurs façons quand on le dit.
CALLED = re.compile(r"(?i)^\s*(?:(?:dis|ok|okay|hey|hé|eh|salut|bonjour|bonsoir)[ ,]+)?(?:v[ée]a?[ -]?n[iée]o|v[ie]anio|viano|b[ée]anio)s?\b[\s,.!:]*")
# À voix haute, personne ne dit les deux-points : « Dis à Nora que j'ai dix minutes de retard ».
TOLD = re.compile(r"(?is)^((?:(?:[ée]cris|dis|r[ée]ponds|envoie\b[^,:]{0,25}?)\s+(?:à|a|au)|pr[ée]viens)\s+\S.{0,40}?)(?:\s+pour\s+(?:lui\s+)?dire)?\s+(?:que\s+|qu['’])(.{3,})$")
YOURS = {"son": "votre", "sa": "votre", "ses": "vos"}   # « que son rendez-vous est prêt » s'écrit « Votre rendez-vous est prêt »
BRIEF = r"\bbrief\w*\b|\bfais[- ](?:moi )?(?:le|un) point\b|\bquoi de (?:neuf|prevu)\b|\bresume[- ](?:moi )?(?:ma|la) journee\b|\bcommen\w+ (?:ma|la) journee\b"
# Tâches, mémoire, initiatives. Lues sur la demande sans accents, dans l'ordre ; le premier groupe est ce qu'il faut retenir ou faire.
ORDERS: tuple[tuple[str, str], ...] = (
    ("memoire", r"^rappelle[- ]moi (?:ce que|ce qu')(.*)|^qu'est[- ]ce que (?:j'avais|j'ai|tu as|tu sais|tu retiens)(?: (?:decide|dit|note|retenu))?\b(?! fait| remarque| a faire| de prevu| prevu)(.*)|\b(?:ta|la) memoire\b(.*)|^de quoi te souviens[- ]tu(.*)"),
    ("retenir", r"^(?:retiens|memorise|souviens[- ]toi|note bien|note|garde en memoire|n'oublie pas)(?: bien)?(?: que |[- ]?qu'| ?: ?)(.+)"),
    ("oublier", r"^oublie(?:s)? (?:que |qu'|ce que je t'ai dit (?:sur|a propos de|concernant) |la note (?:sur |de |que )?)?(.+)"),
    ("tache_faite", r"^(?:j'ai (?:fini|fait|termine)(?: de| d')?|c'est fait pour|coche|termine la tache|enleve la tache|barre) (.+)|^la tache (.+) est (?:faite|terminee|finie)"),
    ("tache", r"^(?:rappelle[- ]moi|fais[- ]moi penser|pense a me rappeler|n'oublie pas)(?: aussi)? (?:(?:de |d'|a )(?!quoi\b|qui\b|ou\b)|que je dois )(.+)|^(?:ajoute|cree|note|mets)(?:[- ]moi)? (?:une |la |comme )?(?:nouvelle )?tache ?:? ?(?:de |d'|pour )?(.+)|^(?:il faut que je|je dois) (.+)"),
    ("taches", r"\b(?:mes|quelles?|les|liste des|la liste de mes) taches?\b(.*)|\bqu'est[- ]ce que (?:j'ai|je dois|il me reste)(?: encore)? (?:a )?faire\b(.*)|\bquoi a faire\b(.*)"),
    ("journal", r"\bqu'(?:as[- ]tu|est[- ]ce que tu as) fait\b(.*)|\bce que tu as fait\b(.*)|\bton (?:journal|historique)\b(.*)"),
    ("idees", r"\b(?:as[- ]tu|tu as) (?:des |une )?(?:idees?|propositions?|suggestions?|remarques?)\b(.*)|\bqu'(?:as[- ]tu|est[- ]ce que tu as) (?:remarque|a me proposer|a me dire)\b(.*)|\btes (?:idees|propositions|suggestions)\b(.*)"),
    ("pause", r"^(?:mets[- ]toi en pause|arrete tout|stoppe tout|arrete les automatisations|ne fais plus rien)\b(.*)"),
    ("organiser", r"\b(?:organise|organiser|planifie|prepare|optimise|gere|occupe[- ]toi de)[- ]?(?:moi )?(?:bien )?((?:ma|la) (?:journee|matinee|semaine)|mon apres[- ]midi|mon planning)\b"),
    ("remplir", r"\b(?:trouve|cherche|propose|appelle|contacte)(?:[- ]moi)? (?:quelqu'un|un client|des clients|une personne)\b(.*)|\b(?:remplis|remplir|comble|combler|recupere|recuperer|rattrape)\b.*\b(?:creneau|creneaux|place|trou|annulation|heure)s?\b(.*)"),
    ("appeler", r"^(?:appelle|appeler|telephone a|passe un coup de fil a|je veux appeler)(?:[- ]moi)? (.+)"),
)
RANKS = {"premier": 0, "premiere": 0, "1er": 0, "deuxieme": 1, "second": 1, "seconde": 1, "troisieme": 2, "dernier": -1, "derniere": -1}
# Ce qui dit quand, retiré du titre d'une tâche : « appeler le comptable demain à 14h » devient « Appeler le comptable ».
MOMENT = (r"(?:apr[èe]s-demain|demain(?: matin| midi| soir| apr[èe]s-midi)?|aujourd['’]hui|ce soir|ce matin|cet apr[èe]s-midi|(?:(?:ce|le|pour) )?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?: prochain)?(?: matin| midi| soir| apr[èe]s-midi)?"
          r"|(?:pour |avant )?le \d{1,2}(?:er)?(?:/\d{1,2}| (?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre))?|(?:à|a|vers|pour|avant) \d{1,2} ?(?:h|heures?)(?: ?[0-5]\d)?|à midi|dans (?:\d{1,2}|" + "|".join(NUMBERS) + r") (?:jours?|semaines?))")
WHEN = re.compile(rf"(?i)\s*,?\s*\b(?:{MOMENT}|(?:c'est )?(?:tr[èe]s )?urgent)(?![\w/])")
# Un rappel se demande dans tous les sens : « Rappelle-moi demain de… », « Demain, rappelle-moi de… », « Tu peux me rappeler de… ». Tous deviennent « Rappelle-moi de … demain ».
_DAY = r"(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|jour|matin|soir|semaine)"
SPAN = rf"(?:{MOMENT}|la semaine prochaine|(?:chaque|tous les|toutes les) {_DAY}s?)(?![\w/])(?:(?:\s*,\s*|\s+)(?:{MOMENT})(?![\w/])){{0,3}}"   # borné : une longue suite de dates ne doit rien ralentir
REMIND = re.compile(rf"(?is)^(?:(?P<before>{SPAN})(?:\s*,\s*|\s+))?(?:rappelle[- ]moi|fais[- ]moi penser|pense [àa] me rappeler|n['’]oublie pas"
                    rf"|(?:est-ce que )?(?:(?:tu peux|tu pourrais|peux[- ]tu|pourrais[- ]tu|veux[- ]tu|il faut|j'aimerais que tu|je voudrais que tu)(?: bien)? (?:me rappel(?:er|les?)|me fa(?:ire|sses) penser)))"
                    rf"(?: aussi)?(?:,?\s+(?P<after>{SPAN}))?(?:\s*:\s*|(?:\s*,\s*|\s+)(?:(?:de |d['’]|[àa] )(?!quoi\b|qui\b|où\b|ou\b)|qu(?:e |['’])(?:(?:je dois|il faut|il faudra) (?:de |d['’])?)?))(?P<what>\S.*)$")


def remind(raw: str) -> str:
    """La même demande de rappel, avec la date à la fin. Ce qui n'est pas un rappel ressort tel quel."""
    m = REMIND.match(raw.strip())
    if not m or not (m["before"] or m["after"] or re.match(r"(?i)(?!rappelle|fais|pense|n['’]oublie)|[^:]{8,24}:", raw.strip())):
        return raw
    what, end = re.match(r"(?s)(.*?)([\s.!?]*)$", m["what"]).groups()
    link = "Rappelle-moi d'" if re.match(r"[aeiouyh]", plain(what)) else "Rappelle-moi de "
    return " ".join([link + what, *[x for x in (m["before"], m["after"]) if x]]) + end.replace("?", "").strip()


def without_when(text: str) -> str:
    out = re.sub(r"\s+", " ", WHEN.sub(" ", text)).strip(" ,.;:!")
    return (out[0].upper() + out[1:]) if out else text.strip()


RDV = r"\b(rendez[- ]?vous|rdv|creneau|reservation)\b"


def understand(raw: str, today: date, services: list[str] = ()) -> Wish:
    body = ""
    ask = remind(CALLED.sub("", raw).strip() or raw.strip())
    if m := re.match(r"(?s)(.{4,160}?) ?: (.{2,})$", ask):   # « Écris à Nora : à demain »
        if re.search(r"\b(ecri|envoie|envoy|message|sms|mail|dis|repond)", plain(m[1])):
            ask, body = m[1], m[2].strip()
    elif m := TOLD.match(ask):
        first, _, rest = m[2].strip().partition(" ")
        body = f"{YOURS.get(first.lower(), first)} {rest}".strip()
        ask, body = m[1], body[0].upper() + body[1:] + ("" if body[-1] in ".!?" else ".")
    t = plain(ask)
    day, until, label = find_period(t, today)
    w = Wish("inconnu", day, until, find_time(t), label, names_in(ask, list(services)), body, "sms" if re.search(r"\bsms\b|\btexto\b", t) else "email" if re.search(r"\be?-?mail\b|\bcourriel\b", t) else None)
    for kind, rule in ORDERS:   # tâches, mémoire et initiatives : reconnues d'abord, elles commencent autrement que les demandes d'agenda
        if body or not (m := re.search(rule, t)):
            continue
        w.kind, w.names = kind, w.names if kind in ("appeler", "remplir", "tache") else []
        n = next((i for i, g in enumerate(m.groups(), 1) if g is not None), 0)
        w.text = ask[m.start(n):m.end(n)].strip(" .!?") if n and len(ask) == len(t) else (m[n] if n else "").strip(" .!?")   # avec ses accents quand la longueur n'a pas changé
        w.urgent = bool(re.search(r"\burgent|\bimportant|\bpriorit", t))
        return w
    if m := re.search(r"\b(?:celui|celle|le rendez[- ]vous|le rdv) (?:de |d'|a )(\d{1,2} ?(?:h|heures?|:) ?(?:[0-5]\d)?|midi)\b", t):
        w.said_at, rest = find_time(m[1]), t[:m.start()] + t[m.end():]
        w.at = find_time(rest)
        w.day, w.until, w.label = find_period(rest, today)
    w.rank = next((n for word, n in RANKS.items() if re.search(rf"\b(?:le |la )?{word}\b", t)), None)
    group = re.search(r"\b(aux|les|des|mes|tous|toutes)( mes| les)? clients?\b|\bceux qui\b|\bcelles qui\b", t)
    lost = re.search(r"\b(pas|plus|jamais) (re)?ven|\bperdus? de vue\b|\binactifs?\b|\babsents? depuis\b", t)

    if re.search(BRIEF, t):
        w.kind = "brief"
    elif re.search(r"\b(annule|annuler|supprime|supprimer|enleve)\b", t) and (re.search(RDV, t) or w.said_at or re.search(r"\b(annule|supprime)[- ](le|la)\b|\b(celui|celle)\b", t)) and not re.search(r"\b(combien|quels?|qui|liste)\b", t):
        w.kind = "annuler"
    elif re.search(r"\b(deplace|deplacer|decale|decaler|reporte|reporter|avance|avancer|bouge)\b", t):
        w.kind = "deplacer"
    elif body or (re.search(r"\b(ecris|ecrire|envoie|envoyer|redige|prepare|preparer)\b", t) and re.search(r"\b(message|sms|texto|e?-?mail|mot|courriel)s?\b|\becri", t)):
        w.kind = "groupe" if (group or lost) and not w.names else "ecrire"
    elif re.search(r"\b(cree|creer|ajoute|ajouter|prends|prendre|reserve|reserver|cale|caler|mets|mettre|note|programme|planifie)\b", t) and (re.search(RDV, t) or (w.names and (w.at or (w.day and w.day == w.until)))):
        w.kind = "rdv"
    elif re.search(r"\bannul", t):
        w.kind = "annulations"
    elif w.names and re.search(r"\brelanc", t):
        w.kind = "ecrire"
    elif lost or re.search(r"\brelanc", t):
        w.kind, w.away = "relances", find_away(t)
    elif re.search(r"\b(rappeler|repondre|appels? manques?|en attente|attend(ent)?|a traiter|non lus?|messages?)\b", t) and not w.names:
        w.kind = "repondre"
    elif re.search(r"\b(libres?|dispo\w*|creneaux?|place|trous?)\b", t):
        w.kind = "libres"
    elif re.search(r"\b(chiffres?|ventes?|baisse|baisses|resultats?|bilan|statistiques?|stats|performances?|nouveaux clients|activite|comment va)\b", t):
        w.kind = "chiffres"
    elif re.search(RDV + r"|\b(planning|agenda|journee|programme|prevu)\b", t) and not w.names:
        w.kind = "jour"
    elif w.names:
        w.kind = "client"
    elif day and day == until:
        w.kind = "jour"
    return w
