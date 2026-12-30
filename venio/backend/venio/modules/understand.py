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
    kind: str                                   # rdv, deplacer, annuler, ecrire, groupe, brief, organiser, remplir, appeler, idees, journal, pause, tache, taches, tache_faite, retenir, memoire, oublier, refus, laisser, politesse, plainte, retard, annuler_tout, bornes, jour, libres, annulations, chiffres, repondre, relances, client, inconnu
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
    part: tuple[time, time, str] | None = None  # « le matin », « après 17h », « en fin de journée » : de, jusqu'à, et les mots pour le dire
    source: date | None = None                  # « de jeudi à vendredi », « annule Nora jeudi » : le jour du rendez-vous dont on parle
    delay: int | None = None                    # « dans 2 heures », « dans 20 minutes » : en minutes, à partir de maintenant
    implied: bool = False                       # « Nora jeudi 14h » : aucun verbe, le rendez-vous est supposé
    asks: str = ""                              # quand, argent : la question précise, pour y répondre d'abord
    instead: bool = False                       # « plutôt » : à la place, pas en plus
    from_at: time | None = None                 # « décale Nora de 15h à 17h » : l'heure du rendez-vous à déplacer
    lasting: int | None = None                  # « pour 2h », « de 14h à 16h » : la durée voulue, en minutes


NUMBERS = {"un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6, "sept": 7, "huit": 8, "neuf": 9, "dix": 10, "onze": 11, "douze": 12, "quinze": 15, "vingt": 20, "trente": 30}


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
    if m := re.search(rf"\b({'|'.join(DAYS)}) (?:de )?(?:la )?(?:semaine prochaine|prochaine semaine)\b|\b(?:semaine prochaine|prochaine semaine),? (?:le )?({'|'.join(DAYS)})\b", t):
        d = monday + timedelta(days=7 + DAYS.index(m[1] or m[2]))
        return d, d, day_name(d)
    if m := re.search(rf"\b({'|'.join(DAYS)}) en (huit|quinze)\b", t):   # une ou deux semaines après le prochain
        d = today + timedelta(days=((DAYS.index(m[1]) - today.weekday()) % 7 or 7) + (7 if m[2] == "huit" else 14))
        return d, d, day_name(d)
    if re.search(r"\bsemaine prochaine\b|\bprochaine semaine\b", t):
        return monday + timedelta(days=7), monday + timedelta(days=13), "la semaine prochaine"
    if m := re.search(rf"\bsemaine d(?:u|e) (?:(?:{'|'.join(DAYS)}) )?(\d{{1,2}})(?:er)?(?:(?: ({'|'.join(MONTHS)}))\b|/(\d{{1,2}})|(?! ?(?:h|:|min|€|euros?)))", t):   # « la semaine du 18 janvier » : du lundi au dimanche
        d = _date(today, int(m[1]), MONTHS.index(m[2]) + 1 if m[2] else int(m[3]))[0] if m[2] or m[3] else next((today + timedelta(days=k) for k in range(62) if (today + timedelta(days=k)).day == int(m[1])), None)
        if d:
            a = d - timedelta(days=d.weekday())
            return a, a + timedelta(days=6), f"la semaine du {a.day}/{a.month:02d}"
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
    if m := re.search(rf"\b(premier|deuxieme|second|troisieme|quatrieme|dernier) ({'|'.join(DAYS)}) (?:de |d'|du mois de |du mois d')({'|'.join(MONTHS)})\b", t):
        month, rank = MONTHS.index(m[3]) + 1, {"premier": 0, "deuxieme": 1, "second": 1, "troisieme": 2, "quatrieme": 3, "dernier": -1}[m[1]]
        year = today.year + (month < today.month)
        days = [d for k in range(31) if (d := date(year, month, 1) + timedelta(days=k)).month == month and d.weekday() == DAYS.index(m[2])]
        return days[rank], days[rank], day_name(days[rank])
    if m := AHEAD.search(t):
        n = int(m[1]) if m[1].isdigit() else NUMBERS[m[1]]
        n = n * 7 if m[2].startswith("semaine") else {8: 7, 15: 14}.get(n, n)   # « dans quinze jours » : deux semaines, le même jour
        d = today + timedelta(days=n)
        if n >= 7 and (w := re.search(rf"\b({'|'.join(DAYS)})\b", t)):   # « dans deux semaines, mardi » : le mardi de cette semaine-là
            d = d - timedelta(days=d.weekday()) + timedelta(days=DAYS.index(w[1]))
            return d, d, day_name(d)
        return d, d, m[0]
    if m := re.search(r"\b(\d{1,2})(?:er)? (" + "|".join(MONTHS) + r")\b", t):
        return _date(today, int(m[1]), MONTHS.index(m[2]) + 1)
    if m := re.search(r"\b(\d{1,2})/(\d{1,2})\b", t):
        return _date(today, int(m[1]), int(m[2]))
    if m := re.search(rf"\b(?:{'|'.join(DAYS)}) (\d{{1,2}})(?:er)?\b(?! ?(?:h|:|/|heures?|min|€|euros?))", t):
        for k in range(62):
            if (d := today + timedelta(days=k)).day == int(m[1]):
                return d, d, day_name(d)
    for i, name in enumerate(DAYS):
        if re.search(rf"\b{name}\b", t):
            d = today + timedelta(days=(i - today.weekday()) % 7 or 7)
            if (d - today).days == 1 and re.search(rf"\b{name} prochain\b", t):   # la veille, on dit « demain » : « jeudi prochain » est le suivant
                d += timedelta(days=7)
            return d, d, f"{name} {d.day}"
    if m := re.search(r"\ble (\d{1,2})(?:er)?\b(?! ?(h|:))", t):
        n, d = int(m[1]), today
        for _ in range(62):
            if d.day == n:
                return d, d, f"le {n}"
            d += timedelta(days=1)
    return None, None, ""


def clash(raw: str, today: date) -> tuple[tuple[int, int], date, date, str] | None:
    """« mercredi 14 janvier » quand le 14 est un jeudi : où c'est écrit, la date dite, et le jour dit le plus proche."""
    for m in re.finditer(rf"(?i)\b({'|'.join(DAYS)}) (\d{{1,2}})(?:er)?(?: ({'|'.join(MONTHS)}|f[ée]vrier|ao[ûu]t|d[ée]cembre))?(?!\w| ?(?:h|:|/|heures?|min|€|euros?))", raw):
        d, want = find_period(plain(m[0]), today)[0], DAYS.index(m[1].lower())
        if d and d.weekday() != want:
            return m.span(), d, d + timedelta(days=(want - d.weekday() + 3) % 7 - 3), m[1].lower()
    return None


def find_delay(t: str) -> int | None:
    if m := re.search(r"\bdans (\d{1,2}) ?h ?([0-5]\d)\b", t):
        return int(m[1]) * 60 + int(m[2])
    m = re.search(r"\bdans (\d{1,3}|une demi|" + "|".join(NUMBERS) + r")[ -]?(heures?|h|minutes?|min)\b(?: et (demie|quart))?", t)
    if not m:
        return None
    n = 30 if m[1] == "une demi" else (int(m[1]) if m[1].isdigit() else NUMBERS[m[1]]) * (60 if m[2].startswith("h") else 1)
    return n + {"demie": 30, "quart": 15}.get(m[3] or "", 0)


def _date(today: date, day: int, month: int) -> tuple[date | None, date | None, str]:
    try:
        d = date(today.year, month, day)
        if d < today - timedelta(days=90):
            d = date(today.year + 1, month, day)
    except ValueError:
        return None, None, ""
    return d, d, f"le {d.day}/{d.month:02d}"


SPOKEN = {**{w: n for w, n in NUMBERS.items() if n != 15}, "onze": 11, "treize": 13, "quatorze": 14, "quinze": 15, "seize": 16, "dix-sept": 17, "dix-huit": 18, "dix-neuf": 19, "vingt": 20, "vingt et une": 21, "vingt-et-une": 21, "vingt-deux": 22}
MINUTES = {"cinq": 5, "dix": 10, "quinze": 15, "vingt": 20, "vingt-cinq": 25, "trente": 30, "quarante": 40, "quarante-cinq": 45, "cinquante": 50}
IN_WORDS = re.compile(r"\b(" + "|".join(sorted(SPOKEN, key=len, reverse=True)) + r") heures?\b(?: (" + "|".join(sorted(MINUTES, key=len, reverse=True)) + r")\b)?")
LASTING = re.compile(r"\b(?:d'|(?:dans|pendant|depuis|durant|il y a) (?:environ )?)\d{1,2} ?(?:h|heures?)(?: ?[0-5]\d)?\b")   # une durée n'est pas une heure


def digits(t: str) -> str:
    """« quatorze heures trente » devient « 14h30 »."""
    return IN_WORDS.sub(lambda m: f"{SPOKEN[m[1]]}h{MINUTES[m[2]]:02d}" if m[2] else f"{SPOKEN[m[1]]}h", t)


def _spell(n: int) -> str:
    """Un nombre de 0 à 99, tel que la dictée l'écrit : « vingt et un », « soixante-dix-huit »."""
    units = ("zero", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf")
    if n < 20:
        return units[n]
    ten, rest = {6: 6, 7: 6, 8: 8, 9: 8}.get(n // 10, n // 10), n - 10 * {7: 6, 9: 8}.get(n // 10, n // 10)
    word = {2: "vingt", 3: "trente", 4: "quarante", 5: "cinquante", 6: "soixante", 8: "quatre-vingt"}[ten]
    return word if not rest else f"{word}{' et ' if rest in (1, 11) and ten != 8 else '-'}{units[rest]}"


SPELLED = {_spell(n): n for n in range(100)} | {"une": 1, "vingt et une": 21, "quatre-vingts": 80}
_NUM = "(?:" + "|".join(re.escape(w).replace(r"\-", "[- ]").replace(r"\ ", "[- ]").replace("zero", "z[ée]ro") for w in sorted(SPELLED, key=len, reverse=True)) + ")"
_CLOCK_WORDS = r"(?:" + "|".join(sorted(SPOKEN, key=len, reverse=True)) + r"|\d{1,2})"
_QUARTERS = r"et demie?|et quart|moins (?:le )?quart|moins (?:vingt-cinq|vingt|dix|cinq)"
DICTATED_HOUR = re.compile(rf"(?i)\b(?:({_CLOCK_WORDS}) ?(?:heures?|h)(?: ({'|'.join(sorted(MINUTES, key=len, reverse=True))}|[0-5]\d)\b(?! (?:minutes?|min|euros?|jours?)))?(?: ({_QUARTERS}))?|(midi) ({_QUARTERS}))(?![\w-])")
DICTATED_PHONE = re.compile(rf"(?i)\bz[ée]ro(?:[ ,.-]+{_NUM}){{4,9}}(?![\w-])")
_MONTH = r"(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)"
DICTATED_DATES = ((re.compile(rf"(?i)\bdu ({_NUM}|premier)( {_MONTH})? au ({_NUM})(?![\w-])"), (1, 3)),
                  (re.compile(rf"(?i)\b(?:le |{'|'.join(d + ' ' for d in DAYS)})({_NUM}|premier)(?= (?:{_MONTH}|[àa]|et|au)(?!\w))"), (1,)),
                  (re.compile(rf"(?i)\b({_NUM}|premier)(?= {_MONTH}\b)"), (1,)), (re.compile(rf"(?i)\b({_NUM})(?= (?:minutes?|min|euros?|€)(?!\w))"), (1,)))
OPENING = re.compile(r"(?i)^(?:(?:bon(?! (?:anniversaire|courage|app|week))|bah|ben|alors|donc|euh|heu|en fait|voil[àa]|allez|[ée]coute|dis donc|du coup)[ ,]+)+(?=\S)")


def _value(words: str) -> int | None:
    w = " ".join(plain(words).replace("-", " ").split())
    return int(w) if w.isdigit() else 1 if w == "premier" else next((n for k, n in SPELLED.items() if k.replace("-", " ") == w), None)


HUNDREDS = re.compile(rf"(?i)\b(?:(?:{_NUM}|deux|trois|quatre|cinq|six|sept|huit|neuf)[ -])?(?:cents?|mille)\b(?:[ -](?:et )?(?:{_NUM}|cents?|mille)\b)*(?= ?(?:euros?|€))")


def _hundreds(m: re.Match) -> str:
    """« six cents euros », « mille deux cent cinquante euros »."""
    def read(w: str) -> int:
        w = w.strip(" -")
        for word, size in (("mille", 1000), ("cents", 100), ("cent", 100)):
            a, found, b = w.partition(word)
            if found:
                return (read(a) if a.strip(" -") else 1) * size + (read(b) if b.strip(" -") else 0)
        return _value(w.removeprefix("et ")) or 0
    return str(read(plain(m[0])))


def _hour(m: re.Match) -> str:
    base, mins, more = 12 if m[4] else _value(m[1]), _value(m[2]) if m[2] else 0, plain(m[3] or m[5] or "")
    if base is None or base > 23 or mins is None:
        return m[0]
    total = base * 60 + mins + (30 if more.startswith("et demi") else 15 if more == "et quart" else 0) - (0 if not more.startswith("moins") else 15 if more.endswith("quart") else MINUTES[more.split()[-1]])
    return m[0] if total < 0 else f"{total // 60}h{f'{total % 60:02d}' if total % 60 else ''}"


def _phone(m: re.Match) -> str:
    out = "".join(str(_value(w)) for w in re.findall(rf"(?i){_NUM}", m[0]))
    return " ".join(out[i:i + 2] for i in range(0, 10, 2)) if len(out) == 10 else m[0]


def _numbers(m: re.Match, groups: tuple[int, ...]) -> str:
    out = m[0]
    for g in reversed(groups):
        n, a, b = _value(m[g]), m.start(g) - m.start(), m.end(g) - m.start()
        out = out if n is None else f"{out[:a]}{'1er' if n == 1 and plain(m[g]) == 'premier' else n}{out[b:]}"
    return out


_YOU = {"ajoutez": "ajoute", "rajoutez": "rajoute", "mettez": "mets", "remettez": "remets", "prenez": "prends", "annulez": "annule", "deplacez": "déplace", "decalez": "décale", "reportez": "reporte", "avancez": "avance", "repoussez": "repousse", "bougez": "bouge",
        "notez": "note", "bloquez": "bloque", "debloquez": "débloque", "fermez": "ferme", "ouvrez": "ouvre", "rouvrez": "rouvre", "creez": "crée", "reservez": "réserve", "calez": "cale", "posez": "pose", "placez": "place", "passez": "passe", "envoyez": "envoie",
        "ecrivez": "écris", "dites": "dis", "prevenez": "préviens", "rappelez": "rappelle", "appelez": "appelle", "supprimez": "supprime", "enlevez": "enlève", "retirez": "retire", "montrez": "montre", "affichez": "affiche", "lancez": "lance", "arretez": "arrête",
        "activez": "active", "coupez": "coupe", "preparez": "prépare", "organisez": "organise", "trouvez": "trouve", "cherchez": "cherche", "repondez": "réponds", "acceptez": "accepte", "refusez": "refuse", "changez": "change", "modifiez": "modifie",
        "marquez": "marque", "oubliez": "oublie", "retenez": "retiens", "faites": "fais", "donnez": "donne", "enregistrez": "enregistre", "programmez": "programme", "inscrivez": "inscris", "masquez": "masque", "confirmez": "confirme", "confiez": "confie", "attribuez": "attribue", "rallongez": "rallonge", "prolongez": "prolonge", "echangez": "échange", "gardez": "garde", "prevoyez": "prévois", "transferez": "transfère"}
POLITELY = re.compile(r"(?i)(^|[,;.] ?|\b(?:et|puis|ensuite|mais|alors|ne|n['’]|voil[àa]|s['’]il vous pla[iî]t|svp) ?)([a-zà-ÿ]+(?:ez|ites))\b")
_SHORT = {"dem1": "demain", "dmn": "demain", "dmin": "demain", "2m1": "demain", "dm1": "demain", "ajd": "aujourd'hui", "auj": "aujourd'hui", "rdv": "rdv", "dmain": "demain", "2main": "demain", "ki": "qui", "koi": "quoi", "kan": "quand", "kel": "quel", "sui": "suis", "cb": "combien", "bjr": "bonjour", "tt": "tout", "ttes": "toutes", "pr": "pour", "g": "j'ai", "jai": "j'ai", "jsuis": "je suis", "chuis": "je suis", "jsui": "je suis", "chui": "je suis", "ke": "que", "kelle": "qu'elle", "kil": "qu'il", "qql": "quelle", "ds": "dans", "bcp": "beaucoup", "qqn": "quelqu'un", "ct": "c'était", "jss": "je suis", "dsl": "désolé", "tjs": "toujours", "tjr": "toujours", "stp": "stp"}
# « Je voudrais changer le prix… » : le souhait se lit comme la demande.
_DO = {"changer": "change", "annuler": "annule", "deplacer": "déplace", "decaler": "décale", "reporter": "reporte", "avancer": "avance", "ajouter": "ajoute", "supprimer": "supprime", "mettre": "mets", "modifier": "modifie", "fermer": "ferme", "bloquer": "bloque", "ouvrir": "ouvre",
       "prendre": "prends", "noter": "note", "creer": "crée", "passer": "passe", "poser": "pose", "augmenter": "augmente", "baisser": "baisse", "donner": "donne", "confier": "confie", "reserver": "réserve", "placer": "place", "caler": "cale", "remettre": "remets", "couper": "coupe", "envoyer": "envoie", "ecrire": "écris"}
WISH = re.compile(r"(?i)^\s*(?:(?:bonjour|bonsoir)[ ,!.]+)?(?:je (?:voudrais?|veux|souhaite(?:rais)?|dois|vais)|j['’]aimerais|il (?:faut|faudrait|me faut))(?: bien)? (changer|annuler|d[ée]placer|d[ée]caler|reporter|avancer|ajouter|supprimer|mettre|modifier|fermer|bloquer|ouvrir|prendre|noter|cr[ée]er|passer|poser|augmenter|baisser|donner|confier|r[ée]server|placer|caler|remettre|couper|envoyer|[ée]crire) ")
SHORTER = re.compile(r"(?i)\b(" + "|".join(k for k, v in _SHORT.items() if k != v) + r")\b")
DAY_SHORT = re.compile(r"(?i)\b(lun|mar|mer|jeu|ven|sam|dim)\.?(?= \d{1,2} ?h)")


def _simple(head: str) -> str:
    """« Ajoutez… » se lit comme « Ajoute… », « dem1 » comme « demain ». Le sens ne change pas."""
    before = head
    head = re.sub(r"(?i)^\s*(?:(?:bonjour|bonsoir)[ ,!.]+)?(?:(?:est-ce que )?(?:vous )?(?:pouvez|pourriez)(?:[- ]vous)?|veuillez|merci de)(?: bien)? (?=[a-zà-ÿ]+(?:er|re|ir)\b)(?!me )", "", head)
    head = WISH.sub(lambda m: _DO[plain(m[1])] + " ", head) if head == before else re.sub(r"(?i)^(" + "|".join(_DO) + r")\b", lambda m: _DO[plain(m[1])], head)
    if head != before:   # « Pourriez-vous annuler Nora ? » est une demande, pas une question
        head = head.rstrip(" ?")
    head = POLITELY.sub(lambda m: m[1] + (_YOU[plain(m[2])].capitalize() if m[2][0].isupper() else _YOU[plain(m[2])]) if plain(m[2]) in _YOU else m[0], head)
    head = re.sub(r"(?i)^met (?=[a-zà-ÿ])|(?<=[,;] )met (?=l[ae]\b)|(?<=\bet )met (?=l[ae]\b)", "mets ", head)
    head = re.sub(r"(?i)\b(l['’ ]|cet )?(?:aprem|aprèm|aprém|aprm)\b", lambda m: f"{m[1] or ''}après-midi", head)
    head = re.sub(r"(?i)\bdix (sept|huit|neuf)\b", r"dix-\1", re.sub(r"(?i)\bvingt (deux|trois)(?= ?(?:h\b|heures?\b))", r"vingt-\1", head))   # la dictée oublie les traits d'union
    head = re.sub(r"(?i)\b(est|sera|suis|serai|soit|tomb[ée]e?) (?:en (?:arr[êe]t(?: maladie| de travail)?|maladie)|arr[êe]t[ée]e?|souffrante?|alit[ée]e?|hospitalis[ée]e?)\b(?! par)", r"\1 malade", head)
    head = re.sub(r"(?i)\b(?:c|ses|cest|c est) (?=(?:ki|koi|qui|quoi|kan|quand)\b)", "c'est ", head)
    head = re.sub(r"(?i)[ ,]*\b(?:s['’ ]il (?:vous|te) pla[iî]t|svp|stp)\b[ ,]*(?=[.!?]*$)", "", head)
    return DAY_SHORT.sub(lambda m: next(d for d in DAYS if d.startswith(m[1].lower())), SHORTER.sub(lambda m: _SHORT[m[1].lower()], head))


def spoken(raw: str) -> str:
    """Ce que la dictée écrit en lettres, remis en chiffres : heures, dates, minutes, euros, numéro de téléphone. Un message dicté pour quelqu'un reste mot pour mot."""
    raw = re.sub(r"(?i)\bke (?=[a-zà-ÿ])", "que ", raw)
    raw = re.sub(r"(?i)\bma (?=(?:pay|donn|r[ée]gl|dit|appel|rembours|envoy|demand|pr[ée]ven|[ée]crit)[a-zà-ÿ]*)", "m'a ", raw)
    raw = re.sub(r"(?i)\bc (?=(?:bon|r[ée]gl|fait|not|pay|ok|combien|la\b|le\b)[a-zà-ÿ]*)", "c'est ", raw)
    raw = re.sub(r"(?i)\b(semaine|mois) pro\b", r"\1 prochaine", raw).replace("mois prochaine", "mois prochain")
    raw = re.sub(r"(?i)\btoute les\b", "toutes les", raw)
    raw = re.sub(r"(?i)\b(?:j['’ ]?ai|g|j'ai chopp?[ée]) (?:chopp?[ée] )?(?:la cr[eèê]ve|la grippe|la gastro|le covid|de la fi[eèê]vre|un rhume|la migraine)\b", "je suis malade", raw)
    raw = re.sub(r"(?i)(?<=je suis malade) (?:et )?(?:je suis|je serai|chui|chuis|jsui)? ?pas (?:l[aà]|au travail|dispo)\b", "", raw)
    raw = re.sub(r"(?i)[ ,]+(?:aussi )?en plus d(?:e|u) (?:celui de |son rendez[- ]?vous de |rdv de )?(?=lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain)\w+", "", raw)   # « le 6 à 15h, en plus de samedi » : le jour est le 6
    raw = re.sub(r"(?i)(\d ?h(?:eures?)?) (0[1-9](?:[ .]?\d\d){4})\b", r"\1, \2", raw)   # « 9h 06 12 34 56 78 » : l'heure, puis un numéro
    cut = len(raw)
    if (m := TOLD.match(raw)) and not DICTATED_HOUR.match(m[2]):
        cut = m.start(2)
    elif (m := re.match(r"(?s)(.{4,160}?) ?: (.{2,})$", raw)) and re.search(r"\b(ecri|envoie|envoy|message|sms|mail|dis|repond|note|retiens)", plain(m[1])):
        cut = m.start(2)
    head, body = _simple(OPENING.sub("", raw[:cut])), raw[cut:]
    head = re.sub(r"(?i)^(?:mai|mé|mait|mets-moi mets) (?=[a-zà-ÿ-]+ .*\d)", "Mets ", re.sub(r"(?i)\b(à|a|vers) (\d|1\d|2[0-2]) ?(?:eur|heur|eure|euh)s?\b(?! ?(?:de |d'))", r"\1 \2h", head))   # la dictée a mal entendu « mets », « heures »
    head = HUNDREDS.sub(_hundreds, DICTATED_HOUR.sub(_hour, DICTATED_PHONE.sub(_phone, head)))
    for rule, groups in DICTATED_DATES:
        head = rule.sub(lambda m, g=groups: _numbers(m, g), head)
    return head + body


LENGTH = re.compile(r"\b(?:(?P<sure>(?:ca |qui |elle |il )?(?:va |vont |peut |doit |devrait )?(?:durer|duree(?: de)?|dure|durera|prendre|prendra)|pendant|j'en ai pour|en a pour|compter?|prevois|prevoir)|pour)(?: environ| a peu pres| bien| au moins)* (?:(?P<h>\d{1,2}) ?h(?:eures?)? ?(?P<m>[0-5]\d)?|(?P<n>\d{1,3}) ?(?:min|mn|minutes?)|(?<=duree )(?P<d>\d{2,3})|(?P<w>une demi[- ]heure|trois quarts d'heure|un quart d'heure))(?![\w/])")


SPARE = re.compile(r"\b([a-z]+|\d{1,2} ?h(?:[0-5]\d)?)\)? ((?:d'|il (?:me |lui )?faut )?([1-6]) ?h ?([0-5]\d)?)(?!\w)")
NOT_LENGTH = {"a", "vers", "pour", "de", "et", "entre", "non", "plutot", "apres", "avant", "des", "finalement", "mais", "ou", "demain", "matin", "midi", "soir", "celui", "celle", "dans", "jusqu", "depuis", "il", "y", *DAYS, *MONTHS}


def find_length(t: str) -> tuple[int | None, str]:
    """« ça va durer 2h », « à 10h pour 2h » : la durée en minutes, et la phrase sans elle. « pour 14h » reste une heure."""
    for m in LENGTH.finditer(t):
        n = {"une demi-heure": 30, "une demi heure": 30, "trois quarts d'heure": 45, "un quart d'heure": 15}[m["w"]] if m["w"] else int(m["n"] or m["d"]) if m["n"] or m["d"] else int(m["h"]) * 60 + int(m["m"] or 0)
        rest = f"{t[:m.start()].rstrip()} {t[m.end():].lstrip()}".strip()
        if 5 <= n <= 720 and (m["sure"] or not m["h"] or (int(m["h"]) <= 6 and (find_time(rest) or find_part(rest)))):
            return n, rest
    if not re.search(MOVE, t):
        for m in SPARE.finditer(t):   # « mercredi 14h brushing d'une heure », « brushing 1h », « il faut 1h » : une petite durée, à côté de l'heure
            rest = f"{t[:m.start(2)].rstrip(' ')} {t[m.end():].lstrip()}".strip()
            if m[1] not in NOT_LENGTH and (at := find_time(rest)) and at.hour >= 7:
                return int(m[3]) * 60 + int(m[4] or 0), re.sub(r"\bil (?:me |lui )?faut$", "", rest).strip()
    return None, t


def find_time(t: str) -> time | None:
    """L'heure, écrite ou dite : « 14h », « 9 heures et demie », « quatorze heures trente », « 3 heures de l'après-midi »."""
    t = LASTING.sub(" ", digits(t))
    if re.search(r"\bmidi\b", t) and not re.search(r"apres[- ]midi", t):
        return time(12, 30 if re.search(r"\bmidi et demie?\b", t) else 0)
    m = re.search(r"\b([01]?\d|2[0-3]) ?(?:h|heures?|:) ?([0-5]\d)?\b(?: ?(et demie?|et quart|moins (?:le )?(?:quart|vingt-cinq|vingt|dix|cinq|\d{1,2}))\b)?", t)
    if not m:
        return None
    less = (m[3] or "").startswith("moins") and m[3].split()[-1]
    total = int(m[1]) * 60 + int(m[2] or 0) + (-(int(less) if less.isdigit() else {"quart": 15}.get(less) or MINUTES[less]) if less else 15 if m[3] == "et quart" else 30 if m[3] else 0)
    if total < 12 * 60 and re.search(r"\bapres[- ]midi\b|\bsoir\b", t[m.end():]) and total < 11 * 60:
        total += 12 * 60
    return time(total // 60 % 24, total % 60) if total >= 0 else None


PARTS: tuple[tuple[str, time, time, str], ...] = (
    (r"\b(?:en )?fin de (?:la )?matinee\b", time(10, 30), time(12, 30), "en fin de matinée"), (r"\bdebut de (?:la )?matinee\b|\bpremiere heure\b", time(0), time(10, 30), "en début de matinée"),
    (r"\bdebut d'?(?:e l')? ?apres[- ]midi\b", time(12), time(15), "en début d'après-midi"), (r"\bfin d'?(?:e l')? ?apres[- ]midi\b|\bfin de (?:la )?journee\b", time(16, 30), time(23, 59), "en fin de journée"),
    (r"\bmat(?:in|inee)\b", time(0), time(12), "le matin"), (r"\bapres[- ]midi\b", time(12), time(23, 59), "l'après-midi"), (r"\bsoir(?:ee)?\b", time(17), time(23, 59), "le soir"))


def find_part(t: str) -> tuple[time, time, str] | None:
    """Un moment plutôt qu'une heure : « après 17h », « avant midi », « entre 14h et 16h », « le matin », « en fin de journée »."""
    t = digits(t)
    clock = r"(\d{1,2} ?(?:h|heures?|:) ?(?:[0-5]\d)?|midi)"
    if (m := re.search(rf"\bentre {clock} et {clock}", t)) and (a := find_time(m[1])) and (b := find_time(m[2])) and a < b:
        return a, b, f"entre {_clock(a)} et {_clock(b)}"
    if (m := re.search(rf"\b(apres|a partir de|pas avant|avant) {clock}", t)) and (a := find_time(m[2])):
        return (time(0), a, f"avant {_clock(a)}") if m[1] == "avant" else (a, time(23, 59), f"après {_clock(a)}")
    return next(((a, b, label) for rule, a, b, label in PARTS if re.search(rule, t)), None)


def _clock(t: time) -> str:
    return f"{t.hour}h{f'{t.minute:02d}' if t.minute else ''}"


# Mots qui ne peuvent pas être un nom de client dans une demande.
COMMON = set("""a ai aller as au aux avec avoir bonjour bonsoir ca ce cela ces cet cette chez client cliente clients clientes combien comme comment creneau creneaux dans de demain des dernier derniere derniers
dernieres deja dit dire doit dois donne du elle elles en encore envoie envoyer envoi est et etre fait faire fais fiche heure heures hier il ils j je jour jours l la le les leur lui ma mais mes merci mois mon moi me mail
message messages mais n ne ni non nos notre nous on ont ou oui pas par passe peux peut plus pour prepare preparer prends prendre prend pris prochain prochaine prochains propose proposer qu quand que quel quelle quelles quels qui
quoi rappelle rappeler rdv relance relancer rendez reporte reporter reserve reserver retrouve cherche chercher ouvre montre voir revenir revenu revenue s sa sais se semaine ses si sms son sont sur svp stp ta tes toi ton tous tout toute
toutes tu un une va vers veux vient venir viens voudrais vous vos votre y annule annuler annulation annulations monsieur madame mademoiselle mr mme rater rate loupe joindre deplace deplacer decale decaler cree creer ajoute ajouter ecris ecrire redige rediger email e aujourd hui apres midi matin
soir cale caler mets mettre met place libre libres dispo disponible disponibles planning agenda appel appels manque manques manquee repondre reponse attente attend etablissement salon entreprise activite numero telephone adresse historique visite visites venu venue
lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre h ete sans rien nouveau nouveaux nouvelle nouvelles veut faut besoin dossier infos info
information informations rajoute pose place chez voir malade possible semaine impossible client resume resumer savoir connaitre parle depuis trois deux quatre cinq six longtemps trouve trouver remplis organise occupe appelle appeler appelez telephone coche oublie retiens urgent urgente important importante idee idees tache taches dis previens prevenir reponds demie quart neuf recule reculer pousse pousser maman papa soeur frere copine copain pourquoi evite arrete temps dure avance avancer repousse repousser retarde retarder bouge bouger programme programmer planifie planifier contacte contacter inscris onze treize quatorze seize vingt trente quarante cinquante brief briefing point retard minute minutes min ok super cool bref euh enfin plutot non fin debut annule appele quoi faudrait fille fils mari mere pere enfant fini finis finir commence commencer salut coucou pardon desole soit soient numeros tel celui celle ceux met mettez decales deplaces reportes
chiffre chiffres resultat resultats bilan statistiques finalement suite voiture voitures vehicule remise reduction noter fois premier premiere equipe quelqu quelque imprime
remercie change changer merci facture devis repare reparee finir fini finie total tarif prix""".split())


CUES = {"ajoute", "rajoute", "pose", "place", "programme", "prends", "inscris", "chez", "rappelle", "pour", "avec", "de", "a", "relance", "relancer", "est", "client", "cliente", "fiche", "appelle", "appeler", "previens", "prevenir", "sur", "et", "mets", "met", "mettre", "mettez", "decale", "decaler", "deplace", "deplacer", "reporte", "reporter",
        "annule", "annuler", "avance", "avancer", "bouge", "reserve", "cale", "caler", "repousse", "repousser", "retarde", "recule", "pousse", "rdv", "vous", "ecris", "dis"}


FIRST = re.compile(rf"^[a-z-]+ (?:(?:pour|le|ce|elle|il|ne|n'|vient|peut|a|veut) )*(?:{'|'.join(DAYS)}|demain|apres[- ]demain|aujourd'hui|\d{{1,2}} ?h|\d{{1,2}}/|vient|viendra|peut|annule|veut|pourra|quand|quel)\b")


def names_in(raw: str, services: list[str] = ()) -> list[str]:
    """Mots candidats : ceux avec une majuscule, sinon ceux qui suivent « pour », « avec », « de »… Les mots des prestations sont écartés."""
    known = {w for s in services for w in re.findall(r"[a-z]+", plain(s)) if len(w) > 2}
    raw = re.sub(r"(?i)\b(?:rue|avenue|boulevard|place|quai|impasse|all[ée]e|chemin|quartier|r[ée]sidence)\s+(?:(?:de la|de l['’]|des|du|de|d['’])\s*)?[^\W\d_][\w-]*", " ", raw)   # « rue Haute » n'est pas quelqu'un
    words = re.findall(r"[^\W\d_]+(?:-[^\W\d_]+)*", raw)

    def usable(w: str) -> bool:
        parts = plain(w).split("-")
        return len(w) > 1 and not any(x in COMMON for x in parts) and parts[0] not in known
    big = [w for w in words if w[0].isupper() and usable(w)]
    if big:
        return big
    out: list[str] = [words[0]] if words and len(words[0]) > 2 and usable(words[0]) and FIRST.match(plain(raw)) else []   # « nora jeudi 14h », « rose elle vient quand »
    for before, w in zip(words, words[1:]):
        if usable(w) and len(w) > 2 and (plain(before) in CUES or (out and out[-1] == before)):
            out.append(w)
    return out


# « Veanio, … » : on l'appelle par son nom. Les navigateurs l'écrivent de plusieurs façons quand on le dit.
CALLED = re.compile(r"(?i)^\s*(?:(?:dis|ok|okay|hey|hé|eh|salut|bonjour|bonsoir)[ ,]+)?(?:v[ée]a?[ -]?n[iée]o|v[ie]anio|viano|b[ée]anio)s?\b[\s,.!:]*")
# À voix haute, personne ne dit les deux-points : « Dis à Nora que j'ai dix minutes de retard ».
TOLD = re.compile(r"(?is)^((?:(?:[ée]cris|dis|r[ée]ponds|envoie\b[^,:]{0,25}?)\s+(?:à|a|au)|pr[ée]viens)\s+\S.{0,40}?)(?:\s+pour\s+(?:lui\s+)?dire)?\s+(?:que\s+|qu['’])(.{3,})$")
# « Écris à Rose je suis en bas » : sans deux-points, le message commence au premier « je », « on », « c'est »…
BARE = re.compile(r"(?is)^((?:[ée]cris|dis|envoie(?: un)? (?:message|mail|sms|texto)|r[ée]ponds) (?:à|a|au) ([a-zà-ÿ-]+(?: [A-ZÀ-Ý][a-zà-ÿ-]+)?)),? ((?:je |j['’]|on |c['’]est |ne |tu |vous |merci|d[ée]sol[ée]|bonjour|ok |oui |non |à |votre |ton |ta |le |la |les )\S.{3,})$")
YOURS = {"son": "votre", "sa": "votre", "ses": "vos"}   # « que son rendez-vous est prêt » s'écrit « Votre rendez-vous est prêt »
BRIEF = r"\bbrief\w*\b|\bfais[- ](?:moi )?(?:le|un) point\b|\bquoi de (?:neuf|prevu)\b|\bresume[- ](?:moi )?(?:ma|la) journee\b|\bcommen\w+ (?:ma|la) journee\b"
# Tâches, mémoire, initiatives. Lues sur la demande sans accents, dans l'ordre ; le premier groupe est ce qu'il faut retenir ou faire.
ORDERS: tuple[tuple[str, str], ...] = (
    ("memoire", r"^rappelle[- ]moi (?:ce que|ce qu')(.*)|^qu'est[- ]ce que (?:j'avais|j'ai|tu as|tu sais|tu retiens)(?: (?:decide|dit|note|retenu))?\b(?! fait| remarque| a faire| de prevu| prevu| (?:le )?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|aujourd|ce |cet |cette |la semaine|\\d))(.*)|\b(?:ta|la) memoire\b(.*)|^de quoi te souviens[- ]tu(.*)"),
    ("retenir", r"^(?:retiens|memorise|souviens[- ]toi|note bien|note|garde en memoire|n'oublie pas)(?: bien)?(?: que |[- ]?qu'| ?: ?)(.+)"),
    ("oublier", r"^oublie(?:s)? (?:que |qu'|ce que je t'ai dit (?:sur|a propos de|concernant) |la note (?:sur |de |que )?)?(.+)"),
    ("tache_faite", r"^(?:j'ai (?:fini|fait|termine)(?: de| d')?|c'est fait pour|coche|termine la tache|enleve la tache|barre) (.+)|^la tache (.+) est (?:faite|terminee|finie)"),
    ("tache_faite", r"^(?:supprime|efface|enleve|retire|annule)(?:[- ]moi)? (?:la |le |ma |mon |cette |ce )?(?:derniere? )?(?:tache|rappel)(?: de| d'| pour| :)? ?(?<=[ ':])(\S.+)"),
    ("taches", r"^(?:supprime|efface|enleve|retire|annule)(?:[- ]moi)? (?:la |le |les |ma |mon |mes |cette |ce )?(?:derniere? )?(?:taches?|rappels?)()$"),
    ("tache", r"^(?:rappelle[- ]moi|fais[- ]moi penser|pense a me rappeler|n'oublie pas)(?: aussi)? (?:(?:de |d'|a )(?!quoi\b|qui\b|ou\b)|que je dois )(.+)|^(?:ajoute|cree|note|mets)(?:[- ]moi)? (?:une |la |comme )?(?:nouvelle )?tache ?:? ?(?:de |d'|pour )?(.+)|^(?:il faut que je|je dois) (.+)"),
    ("taches", r"\b(?:mes|quelles?|les|liste des|la liste de mes) taches?\b(.*)|\bqu'est[- ]ce que (?:j'ai|je dois|il me reste)(?: encore)? (?:a )?faire\b(.*)|\bquoi a faire\b(.*)"),
    ("journal", r"\bqu'(?:as[- ]tu|est[- ]ce que tu as) fait\b(.*)|\bce que tu as fait\b(.*)|\bton (?:journal|historique)\b(.*)"),
    ("idees", r"\b(?:as[- ]tu|tu as) (?:des |une )?(?:idees?|propositions?|suggestions?|remarques?)\b(.*)|\bqu'(?:as[- ]tu|est[- ]ce que tu as) (?:remarque|a me proposer|a me dire)\b(.*)|\btes (?:idees|propositions|suggestions)\b(.*)"),
    ("pause", r"^(?:mets[- ]toi en pause|arrete tout|stoppe tout|arrete les automatisations|ne fais plus rien)\b(.*)"),
    ("organiser", r"\b(?:organise|organiser|planifie|prepare|optimise|gere|occupe[- ]toi de)[- ]?(?:moi )?(?:bien )?((?:ma|la) (?:journee|matinee|semaine)|mon apres[- ]midi|mon planning)\b"),
    ("remplir", r"\b(?:trouve|cherche|propose|appelle|contacte)(?:[- ]moi)? (?:quelqu'un|un client|des clients|une personne)\b(.*)|\b(?:remplis|remplir|comble|combler|recupere|recuperer|rattrape)\b.*\b(?:creneau|creneaux|place|trou|annulation|heure)s?\b(.*)"),
    ("appeler", r"^(?:rappelle (?!moi|le (?:monsieur|gars|type|client|numero|dernier)|la (?:dame|personne|cliente|derniere)|les|qui|tous|tout)|(?:il )?faut que je (?:r)?appelle |appelle|appeler|telephone a|passe un coup de fil a|je veux appeler)(?:[- ]moi)? ?(.+)"),
)
RANKS = {"premier": 0, "premiere": 0, "1er": 0, "deuxieme": 1, "second": 1, "seconde": 1, "troisieme": 2, "dernier": -1, "derniere": -1}
# Ce qui dit quand, retiré du titre d'une tâche : « appeler le comptable demain à 14h » devient « Appeler le comptable ».
MOMENT = (r"(?:apr[èe]s-demain|demain(?: matin| midi| soir| apr[èe]s-midi)?|aujourd['’]hui|ce soir|ce matin|cet apr[èe]s-midi|(?:(?:ce|le|pour) )?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?: \d{1,2}(?:er)?(?!\d| ?(?:h|heures?|:))(?: (?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre))?)?(?: prochain)?(?: matin| midi| soir| apr[èe]s-midi)?"
          r"|(?:pour |avant )?le \d{1,2}(?:er)?(?:/\d{1,2}| (?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre))?|(?:à|a|vers|pour|avant) \d{1,2} ?(?:h|heures?)(?: ?[0-5]\d)?|à midi|dans \d{1,2} ?h ?[0-5]\d|dans (?:\d{1,3}|une demi|" + "|".join(NUMBERS) + r")[ -]?(?:jours?|semaines?|heures?|h|minutes?|min))")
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
# « Ne mets pas Nora jeudi » ne doit jamais préparer l'inverse de ce qui est dit. « Ne travaille pas », « n'est pas venue », « n'oublie pas » ne sont pas des refus.
ACT = (r"(?:mets?|mettre|mettez|cale[rsz]?|reserve[rsz]?|prends|prendre|cree[rsz]?|ajoute[rsz]?|note[rsz]?|programme[rsz]?|annule[rsz]?|supprime[rsz]?|enleve[rsz]?|deplace[rsz]?|decale[rsz]?|reporte[rsz]?|avance[rsz]?|bouge[rsz]?|ecris|ecrire|envoie[sz]?|envoyer|dis|dire"
       r"|previens|prevenir|reponds|repondre|relance[rsz]?|appelle[sz]?|appeler|rappelle[sz]?|rappeler|contacte[rsz]?|ferme[rsz]?|bloque[rsz]?|ouvre[sz]?|ouvrir|change[rsz]?|modifie[rsz]?|augmente[rsz]?|baisse[rsz]?|passe[rsz]?|masque[rsz]?|cache[rsz]?|lance[rsz]?|publie[rsz]?|accepte[rsz]?|refuse[rsz]?|valide[rsz]?|fais|faire|propose[rsz]?|touche[rsz]?|confirme[rsz]?)")
_IT = r"(?:l'|(?:le|la|les|lui|leur|me|moi|y)[ -])*"
REFUSED = re.compile(rf"^(?:(?:non|surtout|attention|finalement|en fait|stop|attends|mais)[ ,]+)*(?:(?:je |on |il )?(?:ne |n')?(?:veux|voudrais|souhaite|faut) (?:surtout )?(?P<a>pas|plus) (?:que (?:tu|vous) )?{_IT}{ACT}\b|(?:il )?(?:ne |n')(?:faut (?:surtout )?)?{_IT}{ACT}(?:[- ](?:le|la|les|lui|leur|moi))? (?:surtout )?(?P<b>pas|plus|rien|jamais)\b"
                     rf"|(?:evite|inutile|pas la peine|pas besoin|abstiens[- ]toi|(?P<d>arrete|cesse)) (?:de |d'){_IT}{ACT}\b"
                     rf"|{ACT}(?:[- ](?:le|la|les|lui|leur|moi))? (?:surtout )?(?P<c>pas|rien)\b)")
LET_GO = re.compile(r"^(?:(?:non|en fait|finalement|bon|ok|ah|oh|euh|bah|ben)[ ,]+)*(?:non(?: merci)?|laisse(?:[- ]tomber|[- ]le|[- ]la)?|laisse[- ]ca|oublie(?:[- ]ca)?|annule(?:[- ]ca|[- ]tout)?|rien(?: du tout)?|tant pis|stop|annule (?:la|cette|ta) carte|pas la peine|non rien|je me suis trompee?|c'est pas (?:ca|elle|lui|bon)|(?:non )?garde(?:[- ](?:la|le|les))?|on (?:la|le) garde)[ !.]*$|^.{4,}[ ,]+(?:non rien|non laisse(?: tomber)?|ah non laisse(?: tomber)?|non oublie(?: ca)?)[ !.]*$")
POLITE = re.compile(r"^(?:(?:ok|super|parfait|top|genial|bon|ah|oh|oui|cool|nickel|bien|tres bien)[ ,!.]*)*(?P<hi>bonjour|bonsoir|salut|coucou|hello|merci(?: (?:beaucoup|bien|a toi|veanio))*|ok|super|parfait|top|genial|cool|nickel|tres bien|bonne (?:journee|soiree)|a demain|au revoir|oui|ouais|d'accord|vas[- ]y|c'est bon)(?:[ ,]+(?:veanio|ca va|c'est (?:bon|tout|parfait)|ca ira|comment (?:ca va|vas[- ]tu)))*[ !.?]*$")
ANGRY = re.compile(r"\b(?:(?:ca|il|elle|rien|tu) (?:ne )?(?:marche|fonctionne|sert|comprends?) (?:pas|a rien|rien)|n'importe quoi|c'est nul|t'es nul|tu es nul|nul a chier|tu (?:ne )?comprends (?:rien|pas)|ca (?:me )?(?:saoule|soule|gonfle|enerve))\b")
LATE = re.compile(r"\b(?:je suis|je serai|je vais etre|j'ai|j'aurai|je vais avoir|on est|on a)\b.*\bretard\b")
# Se reprendre dans la même phrase : « jeudi, non, vendredi », « pas jeudi mais vendredi », « vendredi, pas jeudi ». Seule la dernière intention compte.
_OOPS = r"(?:ah |oh |euh |mais )?(?:non|pardon|plut[ôo]t|ou plut[ôo]t|je veux dire|je voulais dire|attends|attendez|en fait|finalement|mince|enfin|euh|ah|oh|je me trompe|je me suis tromp[ée]e?)"
_SORRY = rf"(?:{_OOPS}[ ,]+)(?:(?:{_OOPS}|bon|mais|c'est|disons)[ ,]+){{0,5}}"
_AT = r"(?:[àa] |vers )?\d{1,2} ?(?:h|heures?)(?: ?[0-5]\d)?(?![\w/])"
_NAME = r"[A-ZÀ-Ý][a-zà-ÿ]+(?:-[A-ZÀ-Ý][a-zà-ÿ]+)*(?: (?:(?:Le|La|De|Du) )?[A-ZÀ-Ý][a-zà-ÿ]+)?"


def _keep_hour(m: re.Match) -> str:
    """« mardi à 10h, non, jeudi » : le jour change, l'heure reste, sauf si une autre suit. « Lundi, plutôt à 11h » : le jour reste."""
    if re.match(rf"(?i)(?:pour )?{_AT}", m.string[m.end():]):
        return "".join(f"{x[0].strip()} " for x in re.finditer(rf"(?i)(?:{MOMENT})(?![\w/])", m[0]) if not re.fullmatch(rf"(?i){_AT}", x[0].strip()))
    return "" if re.search(rf"(?i){_AT}", m.string[m.end():]) else "".join(f"{x.strip()} " for x in re.findall(rf"(?i){_AT}", m[0])[-1:])


def _other_name(m: re.Match) -> str:
    return m[0] if plain(m[1].split()[0]) in COMMON else ""   # « Mets euh Nora » n'est pas une correction


def _keep_link(m: re.Match) -> str:
    return "" if re.match(r"(?i)[àa] |vers ", m.string[m.end():]) else m["link"] or ""   # « de 14h à 16h, non, 17h » : le « à » reste, la plage aussi


FIXED = ((re.compile(rf"(?i)(?<!\w)(?P<link>[àa] |vers )?\d{{1,2}} ?(?:h|heures?)(?: ?[0-5]\d)?(?![\w/])[ ,]+{_SORRY}(?:pas {_AT}[ ,]+(?:mais )?)?(?={_AT})"), _keep_link),
         (re.compile(rf"(?i)\b(?:(?:{MOMENT}|{_AT})[ ,]+){{1,3}}{_SORRY}(?:pas (?:{MOMENT})[ ,]+(?:mais )?)?(?=(?:pour |[àa] )?(?:{MOMENT}))"), _keep_hour),
         (re.compile(rf"(?i)\bpas (?:{MOMENT})[ ,]+mais (?:plut[ôo]t )?"), ""), (re.compile(rf"(?i)\b({MOMENT})[ ,]+(?:et |mais )?(?:surtout )?pas (?:{MOMENT})(?![\w/])"), r"\1"),
         (re.compile(rf"(?<!\w)({_NAME})[ ,]+(?i:{_SORRY})(?=[A-ZÀ-Ý][a-zà-ÿ])"), _other_name),
         (re.compile(rf"(?i:(?:non[ ,]+)?(?:c'est |c’est |ce n'est )?pas )({_NAME})[ ,]+(?i:(?:mais |c'est |c’est )+)(?=[A-ZÀ-Ý][a-zà-ÿ])"), _other_name))


LAST_WORD = re.compile(rf"(?s)^(?P<start>.{{6,160}}?)[ ,]+(?i:{_SORRY})(?P<new>(?i:(?:pour )?(?:{MOMENT}|{_AT}))|{_NAME})[ .!]*$")


def corrected(ask: str) -> str:
    """Quand on se reprend dans la même phrase, seule la dernière intention compte."""
    cannot = re.search(r"\b(?:peu[tx]|pourra|vien[ts]?|viendra) (?:pas|plus)\b.*\bplutot\b", plain(ask))   # « elle peut pas lundi, plutôt mercredi » : lundi est le rendez-vous à déplacer, pas une erreur
    for rule, kept in FIXED:
        if not (cannot and kept is _keep_hour):
            ask = rule.sub(kept, ask)
    if not cannot and (m := LAST_WORD.match(ask)):   # « mets Nora mardi 14h brushing finalement mercredi » : le dernier mot remplace le premier du même genre
        start, new = m["start"], m["new"].strip()
        for kind in (_AT, MOMENT):
            if re.fullmatch(rf"(?i)(?:pour )?(?:{kind})", new) and (old := [x for x in re.finditer(rf"(?i)(?:{kind})(?![\w/])", start) if kind is _AT or not re.fullmatch(rf"(?i){_AT}", x[0].strip())]):
                x, lead = old[-1], "" if re.match(r"(?i)[àa] |vers |le ", new) or not re.match(r"(?i)[àa] ", old[-1][0]) else "à "
                return f"{start[:x.start()]}{lead}{new}{start[x.end():]}"
        if re.fullmatch(_NAME, new) and (x := next((x for x in re.finditer(_NAME, start) if plain(x[0].split()[0]) not in COMMON), None)):
            return f"{start[:x.start()]}{new}{start[x.end():]}"
    return ask


HALF_MORE = re.compile(r"\b(?:de |d')(\d{1,2}) ?h ?([0-5]\d)(?!\w)(?! (?:a|vers|pour)\b)")
EARLIER = r"\bavance|\bplus tot\b|\b(?:heures?|h|min|minutes?) avant\b|\ben avance\b|\d ?h avant\b"
SHIFT = re.compile(r"\b(?:de |d')(\d{1,3}|une demi|un quart d'heure|" + "|".join(NUMBERS) + r")[ -]?(minutes?|mn|min|heures?|h|jours?|semaines?|\b)(?![\w/])")
MOVE = r"\b(?:deplace|decale|reporte|avance|bouge|repousse|retarde|recule|pousse)r?\b|^(?:(?:finalement|non|plutot|en fait)[ ,]+)*remets?[- ](?:la|le)\b"
WHAT_IF = re.compile(r"(?:et |mais |dis )*si (?:j'|je |on |tu )(?:l'|la |le )?(?:annule|deplace|decale|reporte|supprime|bouge)|(?:est[- ]ce qu')?(?:elle|il)s? (?:est|sera|sont|seront) (?:bien )?prevenue?s?\b")
INSTEAD = re.compile(r"(.*?\b(?:peut|pourra|vient|viendra) (?:pas|plus)\b.*?)[,.]? (?:et |mais |alors |donc |du coup )*(?:(?:elle|il|on|ca) )?(?:(?:l')?(?:arrangerait|voudrait|veut|prefere|prefererait|aimerait|demande|souhaite|propose)\b|plutot\b)(.*)$")
LATER = re.compile(r"(.*?\b(?:(?:peut|pourra|vient|viendra) (?:pas|plus)|c'est (?:pas|plus|im) ?possible|annule[rz]?)\b[^,.]*?)[,.]? (?:et |mais |alors |donc |du coup |puis )*(?:re)?(?:mets|met|decale|deplace|reporte|cale|passe)[- ](?:la|le)\b(.*)$")
FROM_DAY = re.compile(rf"\b(?:de |du )((?:{'|'.join(DAYS)})(?: \d{{1,2}}(?:er)?(?! ?(?:h|:)))?(?: (?:{'|'.join(MONTHS)}))?|demain|aujourd'hui|\d{{1,2}}/\d{{1,2}}|\d{{1,2}}(?! ?(?:min|mn|h|heures?|jours?|semaines?))(?: (?:{'|'.join(MONTHS)}))?)(?: (?:a )?\d{{1,2}} ?h(?:[0-5]\d)?)?(?= .*\b(?:a|au|vers|pour|en)\b| d(?:e \d|'une? ))")


_A_DAY = rf"(?:(?:le )?(?:{'|'.join(DAYS)})(?: \d{{1,2}}(?:er)?(?! ?(?:h|:)))?(?: (?:{'|'.join(MONTHS)}))?|demain|apres[- ]demain|aujourd'hui)"
TWO_DAYS = re.compile(rf"\b({_A_DAY}(?: (?:a )?\d{{1,2}} ?h(?:[0-5]\d)?)?) (?:(?:a|au|vers|pour) )({_A_DAY}\b)")


def understand(raw: str, today: date, services: list[str] = ()) -> Wish:
    body, raw = "", spoken(raw)
    ask = remind(CALLED.sub("", raw).strip() or raw.strip())
    if small := _small_talk(plain(ask)):
        return small
    question = "?" in raw or bool(re.match(r"(?:est[- ]ce que?|qui|quand|quel(?:le)?s?|combien|pourquoi)\b", plain(ask)))
    if m := re.match(r"(?s)(.{4,160}?) ?: (.{2,})$", ask):   # « Écris à Nora : à demain »
        if re.search(r"\b(ecri|envoie|envoy|message|sms|mail|dis|repond)", plain(m[1])):
            ask, body = m[1], m[2].strip()
    elif m := TOLD.match(ask):
        first, _, rest = m[2].strip().partition(" ")
        rest = re.sub(r"(?i)\bet ki (?=[a-zà-ÿ])", "et qu'il ", rest)
        body = re.sub(r"(?i)\bje (?:l['’]|la |les? |lui |leur )", "je vous ", f"{YOURS.get(first.lower(), first)} {rest}".strip())   # « que je l'attends » s'écrit « Je vous attends »
        body = re.sub(r"(?i)\bet qu(?:e |['’])(?=\w)", "et ", body)   # « que le vendeur accepte et qu'on peut signer » : « … et on peut signer »
        ask, body = m[1], body[0].upper() + body[1:] + ("" if body[-1] in ".!?" else ".")
    if not body and (m := BARE.match(ask)) and plain(m[2].split()[0]) not in COMMON:
        ask, body = m[1], m[3][0].upper() + m[3][1:]
    ask = corrected(ask)
    (lasting, t), source = find_length(plain(ask)), None
    if not body and WHAT_IF.match(t):   # « si j'annule Rose, elle est prévenue ? » : une question, jamais un ordre
        return Wish("et_si", names=names_in(ask, list(services)))
    if re.search(rf"\b(?:ne |n')?(?:veut|souhaite|faut) (?:plus|pas) {_IT}{ACT}\b|\bn'annule (?:pas|plus)\b", t) and not body:   # « Nora ne veut plus annuler »
        return Wish("refus")
    leaving = None
    if m := re.search(r"[ ,]+(?:au lieu de|et pas|plutot que(?: de)?|a la place de) (?:a )?(\d{1,2} ?(?:h|heures?)(?: ?[0-5]\d)?|midi)(?!\w)", t):   # « à 15h au lieu de 13h30 » : 13h30 est l'heure quittée
        leaving, t = find_time(m[1]), t[:m.start()] + t[m.end():]
    if re.search(MOVE, t) and (m := re.search(r"\b(?:de|du) (?:rendez[- ]?vous de |rdv de )?(\d{1,2} ?(?:h|heures?)(?: ?[0-5]\d)?|midi) (?:a|vers|pour) (?:\d{1,2} ?(?:h|heures?)|midi)", digits(t))):
        leaving = find_time(m[1])
    if re.search(MOVE, t):   # « de 9h à 10h », pour un rendez-vous qu'on déplace : l'heure de départ, puis la nouvelle
        t = re.sub(r"\bde (?:\d{1,2} ?(?:h|heures?)(?: ?[0-5]\d)?|midi) (?=(?:a|vers|pour) (?:\d{1,2} ?(?:h|heures?)|midi))", "", digits(t))
    aside = re.search(r"\b(?:passe|mets|met|remets|remet)[- ](?:la|le)\b|\b(?:veut|voudrait|prefere|prefererait|aimerait|demande)\b.*\b(?:finalement|plutot|en fait)\b|\b(?:finalement|en fait) (?:elle |il )?(?:veut|voudrait|prefere|prefererait|aimerait)\b|\bprefere(?:rait)?\b|^[a-z-]+(?: [a-z-]+)? (?:plutot|finalement) |^[a-z-]+(?: [a-z-]+)? passe (?:a|au|de)\b", t)
    if m := LATER.match(t):   # « Rose ne peut plus demain, mets-la jeudi à 15h » : un déplacement, pas une annulation
        source, t = find_period(m[1], today)[0], f"deplace{m[2]}"
    elif (m := INSTEAD.match(t)) and (find_period(m[2], today)[0] or find_time(m[2])):   # « Rose demain elle peut pas, elle voudrait plutôt mardi » : décaler, pas annuler
        source, t = find_period(m[1], today)[0], f"deplace{m[2]}"
    elif re.search(MOVE, t) and (m := FROM_DAY.search(t)):   # « déplace Nora de lundi à vendredi » : lundi est le départ
        source, t, leaving = find_period(m[1] if not m[1].isdigit() else f"le {m[1]}", today)[0], t[:m.start()] + t[m.end():], leaving or find_time(m[0])
    elif re.search(MOVE, t) and (m := TWO_DAYS.search(t)):
        source, leaving, t = find_period(m[1], today)[0], leaving or find_time(m[1]), f"{t[:m.start()]}deplace {t[m.start(2):]}"
    day, until, label = find_period(t, today)
    w = Wish("inconnu", day, until, find_time(t), label, names_in(ask, list(services)), body, lasting=lasting, channel= "sms" if re.search(r"\bsms\b|\btexto\b", t) else "email" if re.search(r"\be?-?mail\b|\bcourriel\b", t) else None)
    for kind, rule in ORDERS:   # tâches, mémoire et initiatives : reconnues d'abord, elles commencent autrement que les demandes d'agenda
        if body or not (m := re.search(rule, t)):
            continue
        w.kind, w.names, w.delay = kind, w.names if kind in ("appeler", "remplir", "tache") else [], find_delay(t)
        n = next((i for i, g in enumerate(m.groups(), 1) if g is not None), 0)
        w.text = ask[m.start(n):m.end(n)].strip(" .!?") if n and len(ask) == len(t) else (m[n] if n else "").strip(" .!?")   # avec ses accents quand la longueur n'a pas changé
        w.urgent = bool(re.search(r"\burgent|\bimportant|\bpriorit", t))
        return w
    if m := re.search(r"\b(?:celui|celle|le rendez[- ]vous|le rdv) (?:de |d'|a )(\d{1,2} ?(?:h|heures?|:) ?(?:[0-5]\d)?|midi)\b", t):
        w.said_at, rest = find_time(m[1]), t[:m.start()] + t[m.end():]
        w.at = find_time(rest)
        w.day, w.until, w.label = find_period(rest, today)
    w.rank = next((n for word, n in RANKS.items() if re.search(rf"\b(?:le |la )?{word}\b(?! (?:{'|'.join(DAYS)}))", t)), None)
    w.source, w.part, w.instead = source, find_part(t), bool(aside)
    w.from_at = leaving
    w.asks = "quand" if re.search(r"\bquand\b|\bquel(?:le)?s? (?:heure|jour)\b", t) else "numero" if re.search(r"\b(?:numero|telephone|portable|tel)\b", t) and not re.search(r"\d{2}", t) else "argent" if re.search(r"\bcombien\b.*\b(?:gagne|encaisse|rentre|fait)\b|\bchiffre d'affaires\b|\brecettes?\b", t) else ""
    group = re.search(r"\b(aux|les|des|mes|tous|toutes)( mes| les)? client(?:e?s|e)?\b|\bceux qui\b|\bcelles qui\b", t)
    lost = re.search(r"\b(pas|plus|jamais) (re)?ven|\bperdus? de vue\b|\binactifs?\b|\babsents? depuis\b", t)

    if LATE.search(t) and not body and not w.names:
        w.kind = "retard"
    elif not body and (edge := re.search(r"\b(premiere?|derniere?|prochaine?) (?:rendez[- ]?vous|rdv|cliente?)\b", t) or re.search(r"\bquel(?:le)? heure (?:est[- ]ce que )?(?:je|j'|on) (?P<e>commence|attaque|finis|fini|termine|debauche|embauche)", t)) and not w.names and not re.search(r"\b(annule|supprime|decale|deplace|reporte)", t) and not any(edge[0] in plain(x) for x in services):   # « Premier rendez-vous » est aussi un nom de prestation
        w.kind, first = "bornes", edge.groupdict().get("e") or edge[1]
        w.rank = -1 if re.match(r"dernier|fini|termine|debauche", first) else 1 if first.startswith("prochain") else 0   # 1 : le prochain, à partir de maintenant
    elif re.search(BRIEF, t):
        w.kind = "brief"
    elif not body and re.search(r"\b(annule|annuler|supprime|supprimer|enleve)\b.*\b(tout|tous|toutes)\b", t) and not w.names:
        w.kind = "annuler_tout"
    elif not body and not w.names and re.search(r"\bje (?:suis|sui|serai|sera|suis tombee?) (?:malade|empechee?|coincee?|bloquee? chez moi)\b", t):   # « je suis malade demain, préviens tout le monde »
        w.kind = "annuler_tout"
    elif question and w.names and re.search(r"\bannul|\bvient\b|\bviendra\b", t) and not body:
        w.kind, w.asks = "client", "quand"   # « Est-ce que Nora a annulé ? »
    elif not body and w.names and not question and re.search(r"\bje (?:ne |n')?(?:vais|irai|passe|passerai|peux|viens|viendrai) (?:pas|plus|pas pouvoir)(?: aller| passer| venir)?(?: voir)? (?:chez|voir)\b", t):   # « finalement je vais pas chez Sophie lundi »
        w.kind, w.source, w.day, w.until = "annuler", day if day == until else None, None, None
    elif not body and w.names and not question and not re.search(r"\bdepuis\b|\bqui\b|\bquand\b|\b(?:vient|viendra|peut|pourra) (?:pas|plus) (?:venir )?(?:avec|sans|seule?|toute seule|accompagnee?)\b", t) and re.search(r"\b(?:ne |n')?(?:(?:vient|viendra|peut|pourra) (?:pas|plus)|veut (?:pas|plus) venir)\b|\b(?:annule|a annule|veut annuler|doit annuler)\b(?! pas)", t) and not re.match(r"(?:annule|veux|je)\b", t):
        w.kind, w.source, w.day, w.until, w.from_at = "annuler", day if day == until else None, None, None, w.at   # « Nora ne vient pas demain », « Rose a annulé »
    elif re.search(r"\b(annule|annuler|supprime|supprimer|enleve)\b", t) and (re.search(RDV, t) or w.said_at or re.search(rf"\b(annule|supprime)[- ](le|la)\b(?=$|[ ,.!?]*$| (?:stp|svp|s'il|et|pour|demain|apres|ce|cet|aujourd'hui|maintenant|finalement|aussi|elle|il|du|{'|'.join(DAYS)})\b)|\b(celui|celle)\b", t)) and not re.search(r"\b(combien|quels?|qui|liste)\b", t):
        w.kind = "annuler"
    elif re.match(r"(?:annule|annuler|supprime le rendez-vous)\b", t) and w.names and not body:   # « annule Nora », « annule nora demain »
        w.kind = "annuler"
    elif re.search(MOVE, t):
        w.kind = "deplacer"
        if (m := HALF_MORE.search(t)) and not w.said_at and not re.search(r"\b(?:celui|celle|rendez[- ]?vous|rdv)\b", t):   # « repousse Nora d'1h30 »
            w.delay = (int(m[1]) * 60 + int(m[2])) * (-1 if re.search(EARLIER, t) else 1)
            w.at = w.day = w.until = w.part = None
        elif m := SHIFT.search(t):   # « avance Rose de 30 minutes », « repousse Nora d'une semaine »
            n = 30 if m[1] == "une demi" else 15 if m[1].startswith("un quart") else (int(m[1]) if m[1].isdigit() else NUMBERS[m[1]]) * {"m": 1, "h": 60, "j": 1440, "s": 10080}[m[2][0]]
            w.delay, w.at, w.day, w.until, w.part = -n if re.search(EARLIER, t) else n, None, None, None, None
    elif body or (re.search(r"\b(ecris|ecrire|envoie|envoyer|redige|prepare|preparer)\b", t) and re.search(r"\b(message|sms|texto|e?-?mail|mot|courriel)s?\b|\becri", t)):
        w.kind = "groupe" if (group or lost) and not w.names else "ecrire"
    elif re.search(r"\b(cree|creer|ajoute|ajouter|rajoute|pose|place|prends|prendre|reserve|reserver|cale|caler|mets|met|mettre|mettez|note|programme|planifie|passe|passer|inscris)\b", t) and (re.search(RDV, t) or (w.names and (w.at or w.part or (w.day and w.day == w.until)))):
        w.kind = "rdv"
    elif re.search(r"\bannul", t):
        w.kind = "annulations"
    elif w.names and re.search(r"\brelanc", t):
        w.kind = "ecrire"
    elif lost or re.search(r"\brelanc", t):
        w.kind, w.away = "relances", find_away(t)
    elif re.search(r"\bqui (?:a|m'a) (?:appele|telephone)\b|\b(rappeler|repondre|appels? manques?|en attente|attend(ent)?|a traiter|non lus?|messages?)\b", t) and not w.names:
        w.kind = "repondre"
    elif re.search(r"\b(libres?|dispo\w*|creneaux?|place|trous?)\b", t):
        w.kind = "libres"
    elif re.search(r"\b(chiffres?|ventes?|baisse|baisses|resultats?|bilan|statistiques?|stats|performances?|nouveaux clients|activite|comment va)\b", t) or w.asks == "argent":
        w.kind = "chiffres"
    elif re.search(RDV + r"|\b(planning|agenda|journee|programme|prevu)\b|\bj'ai (?:quoi|qui)\b", t) and not w.names:
        w.kind = "jour"
    elif w.names and w.day and w.day == w.until and w.day >= today and (w.at or w.part) and "?" not in raw and not w.asks and not re.search(r"\b(?:vient|viendra|est|etait|avait|sera)\b", t):
        w.kind, w.implied, w.instead = "rdv", True, w.instead or bool(re.search(r"\bfinalement\b", t))   # « une couleur pour Rose vendredi à 10h »
    elif w.names and w.instead and day and day == until and not question:   # « Rose plutôt samedi » : son rendez-vous change de jour
        w.kind = "rdv"
    elif w.names:
        w.kind = "client"
    elif day and day == until:
        w.kind = "jour"
    if w.kind == "annuler" and w.day and w.day == w.until and not w.source:
        w.source = w.day
    if w.kind in ("annuler", "deplacer") and not w.from_at:
        w.from_at = leaving if w.kind == "deplacer" else w.at
    if w.kind in ("rdv", "deplacer"):
        if w.kind == "rdv" and (m := re.search(r"\b(?:de )?(\d{1,2} ?h ?(?:[0-5]\d)?|midi) ?(?:a|-|jusqu'a) ?(\d{1,2} ?h ?(?:[0-5]\d)?|midi)(?!\w)", t)) and (a := find_time(m[1])) and (b := find_time(m[2])) and a < b:   # « de 14h à 16h » : deux heures
            w.at, w.part, w.lasting = a, None, (b.hour - a.hour) * 60 + b.minute - a.minute
        elif w.part and re.search(r"\b(?:apres|avant|a partir de|entre) (?:\d|midi)", digits(t)):
            w.at = None   # « après 17h » n'est pas « à 17h »
        elif w.at is None and (m := re.search(r"\b(?:a|vers) (\d{1,2})\b(?! ?(?:h|:|/|%|€|euros?|min|jours?|semaines?|" + "|".join(MONTHS) + "))", t)) and 7 <= int(m[1]) <= 21:
            w.at = time(int(m[1]))   # « jeudi à 14 »
        if w.at and 1 <= w.at.hour <= 6 and not re.search(r"\b(?:matin|nuit)\b", t):
            w.at = w.at.replace(hour=w.at.hour + 12)   # « à deux heures et demie », pour un rendez-vous : 14h30
    return w


def _small_talk(t: str) -> Wish | None:
    """Ce qui n'est pas une demande : un refus, un « laisse tomber », un bonjour, un agacement. Lu en premier, pour ne jamais agir à contresens."""
    if LET_GO.match(t):
        return Wish("laisser")
    if m := REFUSED.match(t):
        return Wish("refus", text="plus" if "plus" in (m["a"], m["b"]) or m["d"] else "suite" if re.search(rf"(?:,| mais| plutot)\s.*(?:\b{ACT}\b|\d ?h\b)", t[m.end():]) else "")
    if m := POLITE.match(t):
        return Wish("politesse", text=m["hi"])
    return Wish("plainte") if ANGRY.search(t) and len(t) < 90 else None
