"""Réponses de l'assistant sans intelligence artificielle : gratuites, à partir des mêmes outils et des mêmes droits.

`understand` lit la demande, ce module choisit l'outil et met en forme. Une action reste une carte à confirmer.
"""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from difflib import SequenceMatcher
from statistics import median
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from ..config import get_settings
from ..db import fetch_all, tx
from ..deps import Auth
from ..telephony import phone
from ..words import chez
from . import agenda, assistant_carnet, assistant_pilot, assistant_precis, assistant_reprise, assistant_site, assistant_suite, automations, clients, connect, extras, gains, inbox, missed_calls, missions, promotions
from .understand import CALLED, COMMON, DAYS, Wish, clash, corrected, day_name, digits, find_part, find_period, plain, spoken, understand

TALK = ("refus", "laisser", "politesse", "plainte", "retard", "annuler_tout", "bornes")
EXAMPLES = [("Fais-moi mon brief", "brief"), ("Mes rendez-vous de demain", "demain"), ("Qui attend une réponse ?", "a_traiter"), ("Qui n'est pas revenu ?", "relances"), ("Mes créneaux libres", "creneaux")]


def _h(hhmm: str) -> str:
    return f"{int(hhmm[:2])}h{hhmm[3:] if hhmm[3:] != '00' else ''}"


def _reply(text: str, rows: list[dict] | None = None, actions: list[dict] | None = None, ask: list[str] | None = None) -> dict:
    return {"text": text, "rows": rows or [], "actions": actions or [], "suggestions": ask or []}


def _client_row(c: dict) -> dict:
    last = datetime.fromisoformat(c["last_visit"]) if c.get("last_visit") else None
    return {"title": clients.fullname(c), "sub": f"Dernière visite le {last:%d/%m/%Y}" if last else "Pas encore venu", "href": f"/app/clients?fiche={c['key']}"}


def _hole(raw: str, names: list[str]) -> str:
    """La demande, avec un trou à la place du nom : « Mets … mardi à 11h »."""
    spot = re.compile(r"\b" + r"[\s,]+(?:(?i:et|le|la|de|du|des|ben|van)\s+)?".join(map(re.escape, names)) + r"\b")
    return spot.sub("…", raw, count=1) if spot.search(raw) else re.sub(rf"\b{re.escape(names[0])}\b", "…", raw, count=1)


def _sound(name: str) -> str:
    """Un prénom comme on l'entend : « Carime » et « Karim », « Norra » et « Nora » se ressemblent."""
    w = re.sub(r"[^a-z]", "", plain(name))
    for a, b in (("eau", "o"), ("au", "o"), ("ph", "f"), ("qu", "k"), ("ch", "S"), ("c", "k"), ("y", "i"), ("h", ""), ("z", "s")):
        w = w.replace(a, b)
    w = re.sub(r"(.)\1+", r"\1", w)
    return re.sub(r"(?<=..)[et]$", "", w)


async def _close(auth: Auth, names: list[str]) -> list[str]:
    """Les clients dont le nom ressemble à ce qui a été entendu, trois au plus."""
    want, seen = [_sound(n) for n in names[:3]], []
    for c in (await clients.list_clients(None, "tous", 200, 0, False, auth))["clients"]:
        has = [_sound(x) for x in (c["first_name"], c["last_name"]) if x]
        score = min((max((SequenceMatcher(None, w, h).ratio() for h in has), default=0) for w in want), default=0)
        if score >= 0.8:
            seen.append((score, clients.fullname(c)))
    return [n for _, n in sorted(seen, key=lambda x: -x[0])[:3]]


async def _who(auth: Auth, names: list[str], client_id: str | None, raw: str = "") -> tuple[dict | None, dict | None]:
    """Le client désigné, ou la réponse à donner s'il n'est pas identifié avec certitude. `raw` : la demande, pour la reprendre dès que le nom est précisé."""
    if names:
        found, each = None, []
        for w in names[:3]:
            hits = {c["key"]: c for c in (await clients.list_clients(w, "tous", 60, 0, False, auth))["clients"]}
            each.append(hits)
            found = hits if found is None else {k: c for k, c in found.items() if k in hits}
        found = found or {}
        if client_id in found:
            return found[client_id], None
        if len(found) == 1:
            return next(iter(found.values())), None
        who, again = " ".join(names), {"context": {"intent": "qui", "said": _hole(raw, names)[:200]}} if raw else {}
        if found:
            full = [clients.fullname(c) for c in list(found.values())[:4]]
            if again:
                again["context"]["choices"] = [x[:80] for x in full]
            return None, {**_reply(f"J'ai {len(found)} clients pour « {who} ». Lequel ? Dites son nom de famille.", [_client_row(c) for c in list(found.values())[:8]], ask=full if len(set(full)) == len(full) else None), **again}
        if len(names) > 1 and all(each):   # « Mets Nora et Rose jeudi » : chacun existe, mais ce sont deux personnes
            return None, {**_reply(f"Une personne à la fois : je commence par {' ou '.join(n.capitalize() for n in names)} ?", ask=[n.capitalize() for n in names[:3]]), **again}
        return None, {**_reply(f"Je n'ai pas trouvé de client « {who} ». Vérifiez l'orthographe, ou dites « Nouveau client » avec son nom et son numéro."), "unknown": True}
    if client_id:
        d = await clients.client_detail(client_id, auth)
        return {**{k: d[k] for k in ("key", "first_name", "last_name", "email", "phone", "last_visit", "next_visit", "visits")}}, None
    return None, _reply("Pour quel client ? Écrivez son nom, ou ouvrez sa fiche et demandez-le-moi de là.")


NO_ROOM = "ce n'est pas possible."


async def _next_booking(auth: Auth, key: str) -> dict | None:
    d = await clients.client_detail(key, auth)
    now = datetime.now(timezone.utc).isoformat()
    coming = [b for b in d["bookings"] if b["status"] == "confirmed" and b["starts_at"] > now and not b.get("external")]
    return min(coming, key=lambda b: b["starts_at"]) if coming else None


def _card(res: dict, text: str, **context) -> dict:
    if res.get("erreur"):
        return _reply(res["erreur"])
    return {**_reply(text, actions=[{"id": res["action_id"], "summary": res["resume"]}]), "context": context}


async def _that_one(auth: Auth, t: dict, tools, w: Wish, c: dict | None, ctx: dict, today: date) -> tuple[dict | None, dict | None]:
    """Le rendez-vous dont on parle : « celui de 15h », celui de la question précédente, ou le prochain de ce client."""
    if w.said_at:
        for day in ((w.source,) if w.source else (today, today + timedelta(days=1))):
            hits = [b for b in (await tools.day_bookings(auth, t, day.isoformat()))["rendez_vous"] if b["heure"] == f"{w.said_at:%H:%M}" and b["statut"] == "confirmed"]
            if len(hits) > 1:
                return None, _reply(f"Il y a {len(hits)} rendez-vous à {w.said_at:%H:%M}. Lequel ? Dites son prénom.", [{"title": f"{b['heure']} {b['client']}", "sub": f"{b['prestation']}, avec {b['avec']}", "href": f"/app/agenda?rdv={b['id']}"} for b in hits])
            if hits:
                return await tools._booking(auth, hits[0]["id"]), None
        return None, _reply(f"Je ne vois pas de rendez-vous à {w.said_at:%H:%M}, {day_name(w.source) if w.source else "ni aujourd'hui ni demain"}.")
    if ctx.get("booking_id"):
        return await tools._booking(auth, ctx["booking_id"]), None
    b = await _next_booking(auth, c["key"]) if c else None
    return (await tools._booking(auth, b["id"]), None) if b else (None, _reply(f"{c['first_name']} n'a pas de rendez-vous à venir." if c else "Quel rendez-vous ? Dites le prénom, ou par exemple « celui de 15h »."))


async def _which_booking(auth: Auth, t: dict, w: Wish, c: dict, b: dict, raw: str, today: date) -> tuple[dict | None, dict | None]:
    """Parmi ses rendez-vous à venir, celui qui est désigné : le jour, l'heure, la prestation dite. Plusieurs possibles, ou aucun : on le dit, on ne prend jamais le premier venu."""
    from . import assistant as tools
    tz, first, act = ZoneInfo(t["timezone"]), c["first_name"], "Annule" if w.kind == "annuler" else "Déplace"
    mine = sorted(({**x, "starts_at": at, "service_name": x["service"]} for x in (await clients.client_detail(c["key"], auth))["bookings"]
                   if x["status"] == "confirmed" and not x.get("external") and (at := datetime.fromisoformat(x["starts_at"])) > datetime.now(timezone.utc)), key=lambda x: x["starts_at"])

    def when(x: dict) -> str:
        at = x["starts_at"].astimezone(tz)
        return f"{day_name(at.date())} à {_h(f'{at:%H:%M}')}"
    kept = [x for x in mine if not w.source or x["starts_at"].astimezone(tz).date() == w.source]
    if w.from_at:
        kept = [x for x in kept if x["starts_at"].astimezone(tz).time() == w.from_at]
    said = _words(raw) - _words(" ".join(w.names))
    if len(kept) > 1 and (named := [x for x in kept if (_words(x["service_name"].partition("(")[0]) - {"rendez"}) & said]) and len(named) < len(kept):   # « annule le brushing de Nora »
        kept = named
    if len(kept) > 1 and w.kind == "deplacer" and not w.source and w.day and w.day == w.until:   # « le rendez-vous d'Inès de mardi, passe-le à 16h »
        kept = [x for x in kept if x["starts_at"].astimezone(tz).date() == w.day] or kept
    if len(kept) == 1:
        return await tools._booking(auth, kept[0]["id"]), None
    rows = [{"title": when(x)[0].upper() + when(x)[1:], "sub": x["service_name"], "href": f"/app/agenda?rdv={x['id']}"} for x in (kept or mine)[:4]]
    if not kept:
        what = f" {day_name(w.source)}" if w.source else ""
        what += f" à {_h(f'{w.from_at:%H:%M}')}" if w.from_at else ""
        if not mine:
            return None, _reply(f"{first} n'a pas de rendez-vous à venir.")
        text = f"{first} n'a pas de rendez-vous{what}. " + (f"Son prochain est {when(mine[0])}." if len(mine) == 1 else "Voici les siens.")
        return None, {**_reply(text, rows if len(mine) > 1 else [], ask=[f"{act} {first}"] if len(mine) == 1 else None), "context": {"client_id": c["key"]}}
    labels = [when(x) for x in kept[:4]]
    who = clients.fullname(c)
    again = f"Annule {who} …" if w.kind == "annuler" else f"{_hole(raw, w.names).replace('…', who + ' de …', 1)}" if w.names else f"Déplace {who} de …"
    if w.kind == "deplacer":   # le jour ou l'heure d'arrivée, sans ce qui désignait le départ
        to = " ".join(x for x in (f"à {day_name(w.day)}" if w.day and w.day == w.until else "", f"à {_h(f'{w.at:%H:%M}')}" if w.at else "") if x)
        again = f"Déplace {who} du … {to}".strip() if to else f"Déplace {who} du …"
    return None, {**_reply(f"{first} a {len(kept)} rendez-vous{' ce jour-là' if w.source else ' à venir'}. Lequel ?", rows, ask=labels), "context": {"intent": "qui", "said": again[:200], "choices": labels, "client_id": c["key"]}}


async def _offer_times(auth: Auth, t: dict, service: dict, day: date, near: time, person: str | None, ctx: dict, what: str, part: tuple[time, time, str] | None = None) -> dict:
    """Deux ou trois heures libres ce jour-là, pour choisir de vive voix."""
    found = await _slots(auth, service["id"], day, 1, person)
    hours, lead = [h["time"] for h in found[0]["slots"]] if found else [], ""
    if part and hours:
        fit = [h for h in hours if part[0] <= time.fromisoformat(h) < part[1]]
        lead, hours = "" if fit else f"Rien de libre {part[2]}. ", fit or hours
        near = max(part[0], time(8)) if fit else near
    if not hours:
        return {**_reply(f"Rien de libre {day_name(day)}. Un autre jour ?", ask=["Mes créneaux libres"]), "context": {**ctx, "day": None, "times": []}}
    close = sorted(hours, key=lambda h: abs(int(h[:2]) * 60 + int(h[3:]) - near.hour * 60 - near.minute))
    pick = [close[0]]
    for h in close:
        if len(pick) < 3 and all(abs((int(h[:2]) - int(p[:2])) * 60 + int(h[3:]) - int(p[3:])) >= 90 for p in pick):
            pick.append(h)
    pick.sort()
    said = " ou ".join([", ".join(pick[:-1]), pick[-1]]) if len(pick) > 1 else pick[0]
    return {**_reply(f"{lead}{day_name(day).capitalize()}, je vous propose {said} pour {what}.", ask=[_h(h) for h in pick]), "context": {**ctx, "day": day.isoformat(), "times": pick}}


def _together(raw: str, names: list[str], known: dict) -> tuple[list[dict], tuple[str, list[dict]] | None]:
    """Les prestations demandées ensemble, dans l'ordre où elles sont dites ; ou le mot qui en désigne plusieurs."""
    out: list[dict] = []
    raw = re.sub(r"\([^)]*\)", " ", raw)
    for part in re.split(r"(?i)\s*(?:\+|,|\bet\b|\bpuis\b|\bavec\b|\bplus\b|\bsuivie? d(?:e|u|'une?)\b)\s*", raw):
        rows, words, _ = _named_services(part, names, known)
        if not rows or not words:
            continue
        if len(rows) > 1:
            if any(x["id"] in {y["id"] for y in rows} for x in out):   # « shampoing et brushing » : le nom d'une seule prestation
                continue
            word = next((w for w in re.findall(r"[^\W\d_]+", part) if plain(w).rstrip("sx") in words), "")
            return out, (word, rows) if word else None
        if rows[0]["id"] not in {x["id"] for x in out}:
            out.append(rows[0])
    return out[:4], None


NOISE = {"moins", "plus", "ans", "les", "des", "une", "avec", "pour", "sans", "par", "premier", "premiere", "prochain", "prochaine", "rendez", "vous"}   # « 11h moins le quart » n'est pas la coupe « moins de 12 ans »
WANTED = re.compile(r"\bpour (?:une?|des|sa|son|ses) ([a-z]{4,})|^(?:une?|des) ([a-z]{4,}) pour\b")


def _words(text: str) -> set[str]:
    return {w.rstrip("sx") for w in re.findall(r"[a-z]+", plain(text)) if len(w) > 2 and w not in NOISE}


def _named_services(raw: str, names: list[str], known: dict) -> tuple[list[dict], set[str], bool]:
    """Les prestations que la phrase désigne aussi bien l'une que l'autre, les mots qui les désignent, et si elle en demande plusieurs à la fois. Le nom compte avant ce qui est entre parenthèses."""
    said, rows, wanted = _words(raw) - _words(" ".join(names)), [], set()
    said |= {w for s in known["prestations"] for w in _words(s["nom"]) for x in said if len(x) >= 5 and w.startswith(x)}   # « brush » pour brushing
    for s in known["prestations"]:
        main, _, more = s["nom"].partition("(")
        a, b = _words(main) or _words(s["nom"]), _words(more)
        wanted |= a & said
        rows.append((s, a & said, (a | b) & said, len(a - said)))
    if not wanted:
        rows, wanted = [r for r in rows if r[2]], set().union(*(r[2] for r in rows)) if rows else set()
    full = [r for r in rows if r[2] >= wanted] if wanted else []
    if not full:
        return [r[0] for r in rows if r[1]] if wanted else [], wanted, bool(wanted)   # « couleur et coupe »
    top = max((len(r[1]), -r[3]) for r in full)
    best = [r[0] for r in full if (len(r[1]), -r[3]) == top]
    return _by_length(raw, best) if len(best) > 1 else best, wanted, False


def _by_length(raw: str, rows: list[dict]) -> list[dict]:
    """« Massage relaxant (1 heure) » et « Massage relaxant (1 h 30) » : le nom entier, ou la durée dite, les départage."""
    bare = lambda t: re.sub(r"[^a-z0-9]+", "", re.sub(r"(\d) ?(?:heures?|h)\b", r"\1h", plain(t)))   # noqa: E731
    whole = [s for s in rows if bare(s["nom"]) in bare(raw)]
    if len(whole) == 1:
        return whole
    said = re.sub(r"\b(?:a|vers|pour|de|des|avant|apres) \d{1,2} ?h(?: ?[0-5]\d)?\b", " ", digits(plain(raw)))   # « à 14h » est une heure, pas une durée
    long = {90 if re.search(r"heure et demie|1 ?h et demie", said) else 0}
    for m in re.finditer(r"\b(\d{1,2}) ?(?:h|heures?) ?([0-5]\d)?(?!\d)|\b(\d{1,3}) ?(?:min|minutes?|mn)\b", said):
        long.add(int(m[3]) if m[3] else int(m[1]) * 60 + int(m[2] or 0))
    if re.search(r"\bune heure\b(?! et)", plain(raw)):
        long.add(60)
    hit = [s for s in rows if s.get("duree_min") in long]
    return hit if len(hit) == 1 else rows


SMALL = {"de", "du", "la", "le", "les", "des", "et", "a", "au", "aux", "avec", "pour", "sa", "son", "ses", "d", "l", "un", "une", "en", "sur", "sans", "pas", "tres", "plus"}
IDLE = COMMON | NOISE | SMALL | set("""faudrait voudrait aimerait prefere remets prevu normalement environ toujours meme memes comme habitude celui celle aussi alors bien juste plait exceptionnellement tranquille debut matinee soiree
journee minutes minute demie quart suivant suivante autre autres plutot marque programme bloque note noter enregistre garde pendant durant apres avant entre tard vite maximum minimum seance passage seul seule personne inscris inscrire
telephone portable mail adresse chaque quinzaine sauf partir jusqu ouverture fermeture midi soir vers place dessus dedans elle vois voila donc genre truc chose choses rendez rendezvous pris prise prends reserve reserver bonne bonjour
euros euro prix fixe moi nous leur leurs quel aujourd aprem maintenant tout toute tous toutes fait faire refaire vienne viendra passera arrive arrivera reprendre reprise lendemain semaines mois annee annees dixieme deuxieme troisieme demi puis importe attends attend annule oublie laisse septieme sept huit neuf quinze seize vingt trente quarante cinquante semaine demain lundis mardis mercredis jeudis vendredis samedis dimanches
plait silteplait merci salut coucou priori sinon laquelle lequel n'importe tranquillement rapidement rapide direct directement""".split())


def leftover(raw: str, names: list[str], known: dict) -> str:
    """Ce qui a été dit en plus et que rien d'autre ne garde : « plaquettes et vidange », « cheveux très longs ». Écrit en note, pour ne rien perdre."""
    said = re.sub(r"\S+@\S+|(?:\+33|0)\d(?:[ .-]?\d\d){4}|\([^)]*\)", lambda m: " " * len(m[0]), raw)
    said = re.sub(r"(?i)\b\d{1,4} ?(?:bis |ter )?,? ?(?:rue|avenue|av|boulevard|bd|all[ée]es?|impasse|chemin|route|place|quai|cours|square)\b.*$", lambda m: " " * len(m[0]), said)
    flat = plain(said)
    if len(flat) != len(said):
        return ""
    gone = {w for x in [*names, *(p["nom"] for p in known["equipe"])] for w in re.findall(r"[a-z]+", plain(x))} | {w for s in known["prestations"] for w in _words(s["nom"])}
    marks = [(m.start(), m.end(), m[0]) for m in re.finditer(r"[a-z]+|\d+", flat)]
    keep = [len(w) >= 4 and not w.isdigit() and w not in IDLE and w not in gone and w.rstrip("sx") not in gone and not any(len(w) >= 5 and g.startswith(w) for g in gone) and w not in DAYS for _, _, w in marks]
    runs, k = [], 0
    while k < len(marks):
        if keep[k]:
            j = k
            while True:   # deux mots gardés, reliés par « et », « de la »… : un seul morceau
                n = next((x for x in range(j + 1, min(j + 5, len(marks))) if keep[x]), None)
                if n is None or any(marks[x][2] not in SMALL for x in range(j + 1, n)) or re.search(r"[,;.]", flat[marks[j][1]:marks[n][0]]):
                    break
                j = n
            a = k
            while a and marks[a - 1][2] in {"pas", "sans", "tres", "plus"} and flat[marks[a - 1][1]:marks[a][0]] == " ":
                a -= 1
            runs.append(said[marks[a][0]:marks[j][1]])
            k = j
        k += 1
    return ", ".join(runs)[:200]


async def _habit(auth: Auth, key: str | None, among: list[dict]) -> dict | None:
    """À défaut d'être nommée : ce que ce client prend d'habitude."""
    last = next((b["service"] for b in (await clients.client_detail(key, auth))["bookings"] if b["status"] in ("confirmed", "completed")), None) if key else None
    return next((s for s in among if s["nom"] == last), None)


async def _pick_service(auth: Auth, t: dict, raw: str, key: str | None, known: dict) -> dict | None:
    named, _, _ = _named_services(raw, [], known)
    return (named[0] if len(named) == 1 else None) or await _habit(auth, key, named or known["prestations"]) or next(iter(named or known["prestations"]), None)


async def _which_service(auth: Auth, raw: str, names: list[str], key: str | None, known: dict) -> tuple[dict | None, dict | None]:
    """La prestation à réserver, ou la question à poser : une mauvaise prestation, c'est une mauvaise durée."""
    named, words, several = _named_services(raw, names, known)
    m = WANTED.search(plain(raw))
    odd = next((g for g in (m.groups() if m else ()) if g), None)
    if not named and odd and odd not in COMMON and odd not in {plain(n) for n in names} and odd not in ("demi", "seance", "visite"):
        named, words, lead = known["prestations"], {odd.rstrip("sx")}, f"Je ne trouve pas « {odd} » dans vos prestations. Laquelle ?"
    elif len(named) > 1:
        if not several and (s := await _habit(auth, key, named)):
            return s, None
        lead = "Je réserve une prestation à la fois. Laquelle d'abord ?" if several else "Laquelle ?"
    else:
        return (named[0] if named else await _habit(auth, key, known["prestations"]) or next(iter(known["prestations"]), None)), None
    rest = " ".join(w for w in raw.split() if not ({x.rstrip("sx") for x in re.findall(r"[a-z]+", plain(w))} & words))
    return None, {**_reply(lead, [{"title": s["nom"], "sub": f"{s['duree_min']} minutes", "href": None} for s in named[:8]], ask=[s["nom"] for s in named[:4]]), "context": {"intent": "qui", "said": f"{rest}, …"[:200], "first": raw[:200], "choices": [s["nom"][:80] for s in named[:6]]}}


async def _reask(auth: Auth, t: dict, tools, raw: str, client_id: str | None) -> dict:
    return await answer(auth, t, tools, raw, client_id, {})


async def _slots(auth: Auth, service_id: str, start: date, days: int, person: str | None = None) -> list[dict]:
    d = await agenda.slots(UUID(service_id), start, days, UUID(person) if person else None, False, None, auth)
    return [x for x in d["days"] if x["slots"]]


RANKED = re.compile(r"(?:c'est |non |plutot |oui )*(?:le |la |celui |celle )*(?:1er|premiere?|deuxieme|seconde?|troisieme|derniere?)(?: rdv| rendez[- ]?vous)?(?: stp| s'il te plait| s'il vous plait)?")
FAMILY = re.compile(r"\b(?:la|le|les|sa|son|ses|leur) (fille|fils|mari|femme|maman|mere|papa|pere|enfants?|soeur|frere|copine|copain|amie?|belle[- ]mere)\b")
QUIET = re.compile(r"\bne (?:la |le |lui |les |l')?(?:previen[st]|avertis?|envoie|ecris|dis|notifie)(?: (?:la|le|lui|les))? (?:pas|rien)\b|\b(?:previens|envoie|ecris|dis)[- ](?:la|le|lui) (?:pas|rien)\b|\bsans (?:(?:la|le|les|lui|leur|l') ?)?(?:prevenir|avertir|notifier|ecrire|envoyer|message)")
NEW = re.compile(r"\bnouve(?:au|lle)s?\b(?: (?:client|cliente|personne))?")


SURELY_NEW = re.compile(r"\bnouve(?:au|lle) (?:client|cliente|personne)\b")   # « un nouveau rendez-vous pour Nora » n'en est pas une


def _new_person(raw: str, names: list[str]) -> dict | None:
    """Le nom et les coordonnées dits avec le rendez-vous : « Nouvelle cliente Julie Roux samedi 10h, 06 39 98 01 01 »."""
    if not names:
        return None
    tel, mail = assistant_site.PHONE.search(raw), assistant_site.MAIL.search(raw)
    first, *last = [n[0].upper() + n[1:] for n in names]
    if len(names) == 2 and (m := re.search(rf"\b((?:Le|La|De|Du|Des|Ben|Van) ){re.escape(names[0])} {re.escape(names[1])}\b", raw)):   # « Le Goff Patrick » : le nom d'abord
        first, last = last[0], [m[1] + first]
    elif m := re.search(rf"\b((?:Le|La|De|Du|Des|Ben|Van) ){re.escape(names[-1])}\b", raw):   # « Le Bihan » garde son « Le »
        first, last = (first, [m[1] + names[-1]]) if last else (m[1] + first, last)
    if not last and (m := re.search(r"(?i)\b(monsieur|madame|mademoiselle)\b", raw)):
        first, last = m[1].capitalize(), [first]
    return {"first_name": first, "last_name": " ".join(last) or None, "phone": phone.normalize(tel[0]) if tel else None, "email": mail[0].rstrip(".") if mail else None}


def _rest(raw: str, names: list[str]) -> str:
    return re.sub(r"^[\s,]+|[\s,]+$", "", _hole(raw, names).partition("…")[2])


async def _book_new(auth: Auth, t: dict, tools, raw: str, w: Wish, known: dict, staff: list[dict], new: dict, today: date, plus: dict = {}) -> dict:
    who = clients.fullname(new)
    s, problem = await _which_service(auth, raw, w.names, None, known)
    if problem:
        return problem
    if not s:
        return _reply("Ajoutez d'abord une prestation dans Paramètres.")
    if not (w.day and w.day == w.until and w.day >= today and w.at):
        return _reply(f"Pour {who}, dites aussi le jour et l'heure, par exemple « Nouveau client {who} samedi à 10h ».", ask=[f"Ajoute le client {who}"])
    start, person, near = await _find_start(auth, t, s, w.day, w.at, staff or known["equipe"], w.lasting)
    if not start:
        said = re.sub(r"(?i)(?:\b[àa] |\bvers )?\b\d{1,2} ?(?:h|heures?)(?: ?[0-5]\d\b)?", " à …", raw, count=1)
        return {**_reply(f"{day_name(w.day).capitalize()} à {w.at:%H:%M}, « {s['nom']} » n'est pas possible." + await _why(auth, t, known, w.day, near), ask=[_h(h) for h in near[:3]]),
                **({"context": {"intent": "qui", "said": said[:200], "choices": [_h(h) for h in near]}} if "…" in said else {})}
    return _card(await tools.prepare_booking(auth, t, s["id"], person, start, nouveau=new, minutes=w.lasting, **{k: v for k, v in plus.items() if k != "fresh"}), "Voici ce que je propose : la fiche et le rendez-vous. Rien n'est créé tant que vous ne confirmez pas.")


async def _shut_day(auth: Auth, t: dict, person: str, day: date) -> str:
    """Pourquoi personne ne peut venir ce jour-là : férié, fermé. Vide si le jour est ouvert."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        shop, whys = await agenda._tenant(conn, auth), []
        for hour in (10, 15):
            at = datetime.combine(day, time(hour), ZoneInfo(t["timezone"]))
            whys.append(await agenda._outside(conn, shop, UUID(person), at, at + timedelta(minutes=5)))
    return "" if not all(whys) else "C'est un jour férié." if whys[0].code == "holiday" else "Vous avez bloqué ce jour." if whys[0].code == "time_off" else "Vous êtes fermé ce jour-là."


async def _why(auth: Auth, t: dict, known: dict, day: date, near: list[str]) -> str:
    if near:
        return f" Heures libres les plus proches : {', '.join(near)}."
    shut = await _shut_day(auth, t, known["equipe"][0]["id"], day) if known["equipe"] else ""
    return f" {shut or 'Aucune heure libre ce jour-là.'}"


async def _fits(auth: Auth, t: dict, person: str, start: datetime, end: datetime) -> bool:
    """Une heure hors de la grille (9h15), ou une durée dite : ouvert, et personne d'autre à ce moment-là."""
    if start <= datetime.now(timezone.utc):
        return False
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if await agenda._outside(conn, await agenda._tenant(conn, auth), UUID(person), start, end):
            return False
    return not any(str(b["resource_id"]) == str(person) and b["starts_at"] < end and b["ends_at"] > start and b["status"] in ("confirmed", "held", "pending") for b in (await agenda.agenda(start.date(), start.date(), auth))["bookings"])


FROM_TO = re.compile(r"\b(?:de )?(\d{1,2}) ?h ?([0-5]\d)? ?(?:a|jusqu'a|-) ?(?:(\d{1,2}) ?h ?([0-5]\d)?|(minuit))(?: du matin)?\b")
EACH_WEEK = re.compile(r"\b(?:toutes les (?P<two>deux |2 )?semaines|chaque semaine)(?:.*?\b(?:pendant|pour|sur) (?P<n>\d{1,2}) (?P<unit>semaines?|mois|fois))?")


async def _after_hours(auth: Auth, t: dict, w: Wish, service: dict, people: list[dict]) -> tuple[str, str, str] | None:
    """L'heure dite déborde des horaires ou de la pause, un jour ouvert, et personne d'autre n'est prévu : (début, personne, ce qui est dépassé)."""
    start = datetime.combine(w.day, w.at, ZoneInfo(t["timezone"]))
    end = start + timedelta(minutes=w.lasting or service["duree_min"])
    if start <= datetime.now(timezone.utc):
        return None
    for p in people:
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            opens = await fetch_all(conn, "SELECT start_time, end_time FROM availability_rule WHERE resource_id = CAST(:r AS uuid) AND weekday = :d", r=p["id"], d=w.day.isoweekday())
            why = await agenda._outside(conn, await agenda._tenant(conn, auth), UUID(p["id"]), start, end)
        early, late = opens and w.at < min(x["start_time"] for x in opens), opens and (end.date() > start.date() or end.time() > max(x["end_time"] for x in opens))
        if not opens or not why or why.code != "outside_hours" or w.at.hour < 6:   # un jour fermé, « à 4 h » : on le dit, on ne force pas
            continue
        if not any(str(b["resource_id"]) == p["id"] and b["starts_at"] < end and b["ends_at"] > start and b["status"] in ("confirmed", "held") for b in (await agenda.agenda(start.date(), end.date(), auth))["bookings"]):
            return start.isoformat(), p["id"], "vos horaires" if early or late else "vos horaires, sur votre pause"   # un déménagement de huit heures passe forcément par midi
    return None


async def _find_start(auth: Auth, t: dict, service: dict, day: date, at: time, people: list[dict], minutes: int | None = None) -> tuple[str | None, str | None, list[str]]:
    """Début exact et personne disponible ; sinon les heures libres ce jour-là. `minutes` : la durée dite, si ce n'est pas celle de la prestation."""
    hours: set[str] = set()
    start = datetime.combine(day, at, ZoneInfo(t["timezone"]))
    if (minutes and minutes != service["duree_min"]) or at.minute % 30:
        for p in people:
            if await _fits(auth, t, p["id"], start, start + timedelta(minutes=minutes or service["duree_min"])):
                return start.isoformat(), p["id"], []
    for p in people:
        for x in await _slots(auth, service["id"], day, 1, p["id"]):
            for s in x["slots"]:
                if s["time"] == f"{at:%H:%M}" and (not minutes or minutes <= service["duree_min"]):
                    return s["start"], p["id"], []
                hours.add(s["time"])
    return None, None, sorted(hours, key=lambda h: abs(int(h[:2]) * 60 + int(h[3:]) - at.hour * 60 - at.minute))[:6]


async def _period(auth: Auth, t: dict, a: date, b: date) -> dict:
    tz = ZoneInfo(t["timezone"])
    lo, hi = datetime.combine(a, time(0), tz), datetime.combine(b + timedelta(days=1), time(0), tz)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = [promotions.fold(dict(r)) for r in await fetch_all(
            conn, f"SELECT b.id, b.status, b.starts_at, s.name AS service, c.first_name, c.last_name, {await agenda._price_sql(conn)} FROM booking b JOIN service s ON s.id = b.service_id"
                  " LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id WHERE b.starts_at >= :a AND b.starts_at < :b AND b.status NOT IN ('held', 'expired')"
                  " ORDER BY b.starts_at", a=lo, b=hi)]
        new = (await fetch_all(conn, "SELECT count(*)::int AS n FROM client WHERE created_at >= :a AND created_at < :b", a=lo, b=hi))[0]["n"]
    now = datetime.now(timezone.utc)
    return {"rows": rows, "rendez_vous": sum(r["status"] in ("confirmed", "completed") for r in rows), "annulations": sum(r["status"] == "cancelled" for r in rows),
            "absences": sum(r["status"] == "no_show" for r in rows), "nouveaux": new, "valeur": sum(r["price_cents"] or 0 for r in rows if r["status"] in ("confirmed", "completed") and r["starts_at"] < now)}


def _euros(cents: int) -> str:
    return f"{cents // 100:,}".replace(",", "\u202f") + (f",{cents % 100:02d}" if cents % 100 else "") + " €"


async def _day(auth: Auth, t: dict, tools, d: date, label: str, part: tuple[time, time, str] | None = None) -> dict:
    rows = [r for r in (await tools.day_bookings(auth, t, d.isoformat()))["rendez_vous"] if not part or part[0] <= time.fromisoformat(r["heure"]) < part[1]]
    word = (label or day_name(d)) + (f", {part[2]}" if part else "")
    known = await tools.services(auth, t) if not rows else None
    shut = await _shut_day(auth, t, known["equipe"][0]["id"], d) if known and known["equipe"] else ""
    return _reply(f"{len(rows)} rendez-vous {word}." if rows else f"Aucun rendez-vous {word}." + (f" {shut}" if shut else ""),
                  [{"title": f"{r['heure']} {r['client']}", "sub": f"{r['prestation']}, avec {r['avec']}", "href": f"/app/agenda?rdv={r['id']}"} for r in rows])


async def client_card(auth: Auth, key: str, tz: ZoneInfo | None = None, quand: bool = False) -> dict:
    """Ce qu'il faut savoir avant d'accueillir ou d'appeler ce client. `quand` : la question porte sur sa prochaine venue, elle passe en premier."""
    d, tz = await clients.client_detail(key, auth), tz or ZoneInfo("Europe/Paris")
    done = sorted(datetime.fromisoformat(b["starts_at"]) for b in d["bookings"] if b["status"] in ("confirmed", "completed") and datetime.fromisoformat(b["starts_at"]) < datetime.now(timezone.utc))
    name = d["first_name"]
    if not done:
        text = f"{clients.fullname(d)} n'est pas encore venu."
    else:
        last = next((b for b in d["bookings"] if datetime.fromisoformat(b["starts_at"]) == done[-1]), None)
        text = f"{clients.fullname(d)} : {len(done)} visite{'s' if len(done) > 1 else ''}, la dernière le {done[-1]:%d/%m/%Y}" + (f" ({last['service']})." if last else ".")
    rows = []
    if d["next_visit"]:
        due = datetime.fromisoformat(d["next_visit"]).astimezone(tz)
        when, what = f"{day_name(due.date())} à {_h(f'{due:%H:%M}')}", next((b["service"] for b in d["bookings"] if b["status"] == "confirmed" and datetime.fromisoformat(b["starts_at"]) == due), "")
        if quand:
            return _reply(f"{clients.fullname(d)} vient {when}{f', pour « {what} »' if what else ''}.", ask=[f"Déplace {name}", f"Écris à {name}"])
        rows.append({"title": f"Prochain rendez-vous {when}", "sub": what, "href": None})
    elif quand:
        return _reply(f"{clients.fullname(d)} n'a aucun rendez-vous à venir.", ask=[f"Propose un créneau à {name}"])
    gaps = [(b - a).days for a, b in zip(done, done[1:]) if (b - a).days > 0]
    if len(gaps) >= 2:
        rhythm = round(median(gaps))
        due = done[-1] + timedelta(days=rhythm)
        rows.append({"title": f"Revient tous les {rhythm} jours environ", "sub": f"Estimation : prochaine venue vers le {due:%d/%m}" if not d["next_visit"] else "Estimation d'après ses visites", "href": None})
    if d["no_shows"] or d["cancelled"]:
        rows.append({"title": f"{d['no_shows']} absence{'s' if d['no_shows'] > 1 else ''}, {d['cancelled']} annulation{'s' if d['cancelled'] > 1 else ''}", "sub": "", "href": None})
    if d["note"]:
        rows.append({"title": "Votre note", "sub": d["note"][:300], "href": None})
    wait = next((e for e in d["events"] if e["kind"] in ("call", "message") and e["state"] == "warn"), None)
    if wait:
        rows.append({"title": "Attend une réponse", "sub": f"{wait['title']} : {wait['text'][:120]}", "href": wait["href"]})
    return _reply(text, rows, ask=[f"Propose un créneau à {name}", f"Écris à {name}"])


async def write_to(auth: Auth, t: dict, tools, c: dict, body: str = "", channel: str | None = None) -> dict:
    """Prépare le message ; sans texte dicté, une invitation simple avec le lien de réservation. L'e-mail d'abord : il ne coûte rien."""
    mobile = phone.is_fr_mobile(phone.normalize(c.get("phone")) or "") if c.get("phone") else False
    channel = channel or ("email" if c.get("email") else "sms" if mobile else "email")
    text = body or (f"Bonjour {c['first_name']}, cela fait un moment ! Un créneau vous attend {chez(t['name'])} : {get_settings().public_base_url}/r/{t['slug']}" if not c.get("next_visit")
                    else f"Bonjour {c['first_name']}, un petit mot de {t['name']} avant votre prochain rendez-vous. À bientôt !")
    return _card(await tools.prepare_message(auth, t, c["key"], channel, text), "Voici ce que je propose. Relisez, puis confirmez. Pour changer le texte, écrivez par exemple « Écris à "
                 f"{c['first_name']} : votre texte ».")


async def propose_slots(auth: Auth, t: dict, tools, c: dict | None, raw: str = "", start: date | None = None, person: dict | None = None, until: date | None = None, part: tuple | None = None) -> dict:
    known = await tools.services(auth, t)
    s = await _pick_service(auth, t, raw, c["key"] if c else None, known)
    if not s:
        return _reply("Ajoutez une prestation pour voir vos créneaux libres.")
    first = start or datetime.now(ZoneInfo(t["timezone"])).date()
    several = bool(start and until and until > start)   # « la semaine prochaine » : ces jours-là, pas les sept qui viennent
    days = await _slots(auth, s["id"], first, min(14, (until - start).days + 1) if several else 1 if start else 7, person["id"] if person else None)
    if part:   # « samedi matin », « en fin de journée »
        kept = [{**x, "slots": [h for h in x["slots"] if part[0] <= time.fromisoformat(h["time"]) < part[1]]} for x in days]
        kept = [x for x in kept if x["slots"]]
        if days and not kept:
            return {**_reply(f"Rien de libre {part[2]}. Autres heures : {', '.join(_h(h['time']) for h in days[0]['slots'][:4])}, {day_name(date.fromisoformat(days[0]['date']))}."), "context": {"day": days[0]["date"]}}
        days = kept
    if not days and person:
        shut = await _shut_day(auth, t, person["id"], first) if start else ""
        return _reply(f"Non, {person['nom'].split()[0]} n'a aucune heure libre pour « {s['nom']} » {day_name(first) if start else 'sur les 7 prochains jours'}." + (" Cette personne est absente ou ne travaille pas ce jour-là." if shut else ""))
    if not days:
        return _reply(f"Aucun créneau libre pour « {s['nom']} » {'ces jours-là' if several else 'ce jour-là' if start else 'sur les 7 prochains jours'}.")
    link = f"&client={c['key']}" if c else ""
    tip = f" Pour réserver, écrivez « Mets {c['first_name']} {DAYS[date.fromisoformat(days[0]['date']).weekday()]} {days[0]['slots'][0]['time'].replace(':', 'h')} »." if c else ""
    return _reply(f"Créneaux libres{' de ' + person['nom'].split()[0] if person else ''} pour « {s['nom']} » {f'du {start:%d/%m} au {until:%d/%m}' if several else day_name(first) if start else 'sur 7 jours'}{f', {part[2]}' if part else ''}.{tip}",
                  [{"title": day_name(date.fromisoformat(x["date"])).capitalize(), "sub": f"{len(x['slots'])} {'créneaux, dont' if len(x['slots']) > 1 else 'créneau :'} {', '.join(h['time'] for h in x['slots'][:5])}",
                    "href": f"/app/agenda?nouveau=1{link}" if c else f"/app/agenda?jour={x['date']}"} for x in days])


ADD_THEN_BOOK = re.compile(r"(?i)^(?:ajoute|cr[ée]e|enregistre)(?:[- ]moi)? (?:la |le |une |un )?(?:nouve(?:au|lle) )?cliente? (.{2,80}?),? (?:puis|et(?: puis)?|ensuite) (?:mets|cale|prends|place|note|r[ée]serve)[- ](?:la|le|lui)\b(.*\d ?h.*)$")


def bigger(raw: str) -> bool:
    """Automatisation, mission, ordinateur ou connexion : compris ici par des règles, sans IA."""
    return bool(automations.recognise(raw) or missions.recognise(raw)) or connect.recognise(raw) is not None


async def larger(auth: Auth, t: dict, tools, raw: str, client_id: str | None) -> dict | None:
    try:
        if found := automations.recognise(raw):
            return await automations.answer(auth, t, tools, found)
        if found := missions.recognise(raw):
            return await missions.answer(auth, t, tools, found, raw, client_id)
        if (what := connect.recognise(raw)) is not None:
            return await connect.answer(auth, what)
    except HTTPException as exc:
        return _reply(exc.detail.get("message", "Action impossible.") if isinstance(exc.detail, dict) else "Action impossible.")
    return None


_CALLED = r"(?:appelee?s?|telephone|sonne|joindre|cherche a m'appeler)"
CALLS = re.compile(rf"\bappels? (?:manques?|rates?|en absence|perdus?)\b|\b(?:rate|manque|loupe) (?:un |des |d'|mes |les |quelques |plusieurs )?(?:appels?|coups? de (?:fil|telephone))\b|\b(?:qui|quelqu'un|personne|on)\b(?: \S+){{0,4}} (?:a|m'a|ont|m'ont|avait|essaye de me|essaye de m')(?: \S+){{0,3}} ?{_CALLED}\b"
                   rf"|\b(?:j'ai|j'avais|y a|il y a|y avait|j'ai eu|y a eu|il y a eu)(?: \S+)? (?:des|un|combien d')? ?appels?\b|\b(?:celui|celle|monsieur|dame|personne|gars|type|client|cliente|numero)\b.*\b(?:qui (?:a|m'a|vient de|avait) (?:\S+ ){{0,3}}?{_CALLED}|de tout a l'heure)\b"
                   r"|^(?:rappelle[rsz]?|appelle[rsz]?)[- ](?:le |la |moi le |ce )?(?:dernier (?:appel|numero)|numero inconnu|inconnu)\b|\brappell?er? qui\b|\bqui (?:est[- ]ce que )?(?:je (?:dois|devrais)|dois[- ]je|faut[- ]il que je|il faut que je|il faut) (?:rappeler|rappelle)\b|\ba quelle heure\b.*\ba (?:r)?appele\b")
NOT_CALLS = re.compile(r"^(?:rappelle[- ]moi (?!le |la )|fais[- ]moi penser|n'oublie pas|ecris|dis |envoie|previens|reponds|note|quand|si |des que|des qu')|\b(?:marque|annul)")


def _ago(at: datetime, tz: ZoneInfo) -> str:
    now, here = datetime.now(tz), at.astimezone(tz)
    n = int((now - here).total_seconds() // 60)
    if n < 60:
        return f"il y a {max(n, 1)} minute{'s' if n > 1 else ''}"
    day = "aujourd'hui" if here.date() == now.date() else "hier" if here.date() == now.date() - timedelta(days=1) else day_name(here.date())
    return f"{day} à {_h(f'{here:%H:%M}')}"


async def _missed(auth: Auth, t: dict, raw: str, w: Wish, today: date) -> dict:
    """« Qui m'a appelé ? », « J'ai raté des appels ce matin », « Rappelle le monsieur de tout à l'heure » : qui, quand, et le numéro à toucher."""
    tz, said = ZoneInfo(t["timezone"]), plain(raw)
    everyone = [c for c in await missed_calls.list_calls(auth) if c["outcome"] in ("missed", "abandoned") and c["number_tel"]]
    if not everyone:
        if not await missed_calls.list_lines(auth):
            return _reply("Je ne vois pas vos appels : votre téléphone n'est pas encore relié à Veanio.", [{"title": "Relier mon téléphone", "sub": "Appels manqués, dans les paramètres", "href": "/app/parametres?onglet=appels"}])
        return _reply("Aucun appel manqué.")
    wants = {plain(n) for n in w.names if len(n) > 2}
    named = [c for c in everyone if wants and wants & set(plain(c["client_name"] or "").split())]
    day, until, label = find_period(re.sub(r"\btout a l'heure\b", " ", said), today)
    part = find_part(said) if day and day == until else None
    kept = [c for c in named or everyone if not day or (day <= c["started_at"].astimezone(tz).date() <= until and (not part or part[0] <= c["started_at"].astimezone(tz).time() < part[1]))]
    waiting = {i["phone"] for i in (await inbox.list_items("a_traiter", None, auth))["items"] if i["source"] == "appel"}
    seen, rows = set(), []
    for c in sorted(kept or named or everyone, key=lambda c: c["started_at"], reverse=True):
        if c["number_tel"] in seen or (c["number_tel"] not in waiting and not named and not day):
            continue
        seen.add(c["number_tel"])
        who = c["client_name"] or c["callback_name"]
        rows.append({"title": who or c["number_display"], "sub": f"{_ago(c['started_at'], tz)}{', ' + c['number_display'] if who else ', numéro inconnu'}. Touchez pour rappeler", "href": f"tel:{c['number_tel']}", "when": _ago(c["started_at"], tz)})
    when = "" if not day else " ce matin" if re.search(r"\bce matin\b", said) else f" {label}{', ' + part[2] if part else ''}"
    if not rows:
        return _reply("Tous vos appels manqués sont traités.", [{"title": "Voir les appels", "sub": "", "href": "/app/appels"}])
    last = f"{rows[0]['title']}, {rows[0]['when']}"
    if day and not kept:
        text = f"Aucun appel manqué{when}. Le dernier : {last}."
    elif named and re.search(r"\bquelle heure\b|\bquand\b", said):
        text = f"{rows[0]['title']} a appelé {rows[0]['when']}."
    else:
        n = len(rows)
        text = f"{n} personne{'s ont' if n > 1 else ' a'} appelé sans réponse{when}. {'La dernière : ' if n > 1 else ''}{last}." if n > 1 else f"Un appel manqué{when} : {last}."
    return {**_reply(text, [{k: v for k, v in r.items() if k != "when"} for r in rows[:8]]), "speech": text}


def _brief_answer(raw: str) -> bool:
    """Une vraie réponse à « Laquelle ? » : un nom ou un mot, pas une autre phrase. « J'ai des appels en absence » n'est pas un nom."""
    said = [w for w in re.findall(r"[a-z]+", plain(raw)) if w not in ("c", "est", "non", "plutot", "avec", "pour", "la", "le", "l", "oui", "euh", "alors", "ben", "de", "du")]
    return 0 < len(said) <= 4 and not {"j", "je", "ai", "tu", "il", "elle", "on", "y", "a", "attends", "attend", "attendez", "qui", "quand", "combien", "comment", "ou", "que", "quoi", "pourquoi", "mes", "mon", "ma"} & set(said) and "?" not in raw


_WHO = r"[A-ZÀ-Ý][a-zà-ÿ]+(?:[- ](?:(?:Le|La|De|Du) )?[A-ZÀ-Ý][a-zà-ÿ]+){0,2}"
SWAP = re.compile(rf"^(?i:(?:(?:non|nan|ah|oh|euh|mince|pardon|attends|mais|pas (?:elle|lui)|c'est pas (?:elle|lui|{_WHO})|pas [A-Za-zÀ-ÿ-]+|je me (?:suis )?tromp[ée]e?|tu t'es tromp[ée]|erreur)[ ,]+)+(?:(?:c'est|pour|plut[ôo]t|mais|je voulais dire|je parlais de)[ ,]+)*)({_WHO})$")
OTHER = re.compile(r"^(?:non |pas (?:elle|lui|celle|celui)[- ]?(?:la|ci)? |c'est |plutot |mais )+l'autre\b.*$")
ALSO = re.compile(rf"^(?i:et (?:puis )?(?:aussi )?)({_WHO})(?: (.+))?$")
AND_TELL = re.compile(r"^(?:oui|ok|d'accord|vas[- ]y|c'est bon)\b.*\b(?:previens|prevenir|avertis|dis[- ]lui)")


async def _after_card(auth: Auth, t: dict, tools, raw: str, ctx: dict) -> tuple[str | None, list[str], dict | None]:
    """La suite d'une carte : « non, Rose », « non, l'autre », « et Karim à 16h », « oui et préviens-la ». Rend la demande complète, les cartes retirées, ou la réponse."""
    said, ask = ctx.get("said") or "", raw.strip(" .!?")
    if "…" not in said or ctx.get("intent") in ("qui", "site"):
        return None, [], None
    if AND_TELL.match(plain(ask)) and ctx.get("client_id"):
        c, _ = await _who(auth, [], ctx["client_id"])
        return None, [], {**_reply(f"Touchez « Confirmer » : {c['first_name']} recevra un e-mail en même temps." if c["email"] else f"Touchez « Confirmer ». {c['first_name']} n'a pas d'adresse e-mail sur sa fiche : prévenez cette personne vous-même."), "context": ctx}
    if (m := SWAP.match(ask)) and plain(m[1].split()[0]) not in COMMON:
        return said.replace("…", m[1]), await tools.supersede(auth), None
    if OTHER.match(plain(ask)) and ctx.get("client_id"):
        c, _ = await _who(auth, [], ctx["client_id"])
        same = [x for x in (await clients.list_clients(c["first_name"], "tous", 10, 0, False, auth))["clients"] if x["key"] != c["key"] and plain(x["first_name"] or "") == plain(c["first_name"] or "")]
        gone = await tools.supersede(auth)
        if len(same) == 1:
            return said.replace("…", clients.fullname(same[0])), gone, None
        return None, gone, {**_reply("D'accord, j'ai retiré la carte. C'est pour qui ? Dites son nom.", [_client_row(x) for x in same[:4]], ask=[clients.fullname(x) for x in same[:4]] or None), "context": {"intent": "qui", "said": said, "choices": [clients.fullname(x)[:80] for x in same[:4]]}, "dropped": gone}
    if ctx.get("intent") == "rdv" and ctx.get("day") and (m := ALSO.match(ask)) and plain(m[1].split()[0]) not in COMMON and (m[2] and re.search(r"\d ?h|matin|midi|soir", plain(m[2]))):
        rest, day = m[2], date.fromisoformat(ctx["day"])
        return f"Mets {m[1]} {rest}" + ("" if find_period(plain(rest), day)[0] else f" le {day.day}/{day.month:02d}"), [], None
    return None, [], None


def _follow(w: Wish, ctx: dict, raw: str) -> bool:
    """« 10 h », « plutôt jeudi », « le premier » : la suite de la question que Veanio vient de poser."""
    return bool(ctx.get("intent")) and len(raw.split()) <= 9 and w.kind in ("jour", "inconnu", "libres") and not w.names and bool(w.at or w.part or w.rank is not None or (w.day and w.day == w.until))


OTHER_TOPIC = re.compile(r"^(?:combien|qui|quand|comment|pourquoi|est[- ]ce|tu |j'ai (?:un|une|des) |attends|y a )|\bappels?\b|\bmanques?\b")   # une autre phrase, pas la réponse à « quel jour ? »
FRESH = re.compile(r"\b(?:mes|qui|quoi|combien|planning|agenda|journee|creneaux|rendez[- ]?vous|rdv)\b")   # « Mes rendez-vous de demain » n'est pas la réponse à « quelle heure ? »


async def _by_first_name(auth: Auth, raw: str, team: list[dict]) -> str:
    """« Martine Duval est malade » : le nom entier d'une collègue se lit comme son prénom, sauf si un client porte ce nom."""
    said = plain(raw)
    if len(said) != len(raw):
        return raw
    for p in team:
        full, first = plain(p["nom"]), p["nom"].split()[0]
        if " " in full and (m := re.search(rf"\b{re.escape(full)}\b", said)) and sum(plain(x["nom"].split()[0]) == plain(first) for x in team) == 1:
            if not any(plain(clients.fullname(c)) == full for c in (await clients.list_clients(p["nom"], "tous", 5, 0, False, auth))["clients"]):
                raw = f"{raw[:m.start()]}{first}{raw[m.end():]}"
                said = plain(raw)
        if (m := re.search(rf"\b(avec )({re.escape(first)})\b", raw)) and not re.search(r"(?<!^)\b[A-ZÀ-Ý]", raw[:m.start()] + raw[m.end():]) and re.match(r"[a-zà-ÿ]", raw[re.match(r"\S*\s*", raw).end():] or "A"):   # « mets sophie martin lundi avec Christine » : la seule majuscule est celle de la collègue
            raw, said = f"{raw[:m.start(2)]}{first.lower()}{raw[m.end():]}", said
    return raw


async def answer(auth: Auth, t: dict, tools, raw: str, client_id: str | None = None, ctx: dict | None = None, solo: bool = False) -> dict:
    """`solo` : un morceau d'une demande plus grande, ni mission ni automatisation. `ctx` : de quoi on parlait (client, rendez-vous, question posée). Il ne donne aucun droit : tout est relu dans l'entreprise courante."""
    today, ctx = datetime.now(ZoneInfo(t["timezone"])).date(), dict(ctx or {})
    plus = {k: ctx.pop(k) for k in ("note", "address", "weekly", "fresh", "price", "people") if k in ctx}   # dit avec le rendez-vous, posé avec lui. Vient d'une autre règle, jamais de l'écran
    raw = CALLED.sub("", raw).strip() or raw   # « Veanio, … »
    head = spoken(raw)
    raw = head if ":" in head or assistant_site.TOLD.match(head) else corrected(head)   # un message dicté reste mot pour mot
    made = await assistant_reprise.just_booked(auth, ctx) if ctx.get("intent") == "rdv" and ctx.get("card") else None
    if re.match(r"(?i)(?:non|nan)[ ,]+pas [a-zà-ÿ-]+[ ,]+(?:mais )?[a-zà-ÿ-]+$", raw.strip(" .!?")):   # dicté sans majuscule : « non pas nora, rose »
        raw = re.sub(r"([a-zà-ÿ-]+)([ .!?]*)$", lambda m: m[1].capitalize() + m[2], raw)
    if made and (SWAP.match(raw.strip(" .!?")) or OTHER.match(plain(raw.strip(" .!?")))):   # « non, Sophie Martin », après avoir accepté : le rendez-vous change de nom, il ne se dédouble pas
        m = SWAP.match(raw.strip(" .!?"))
        if m and plain(m[1].split()[0]) not in COMMON and (out := await assistant_suite.answer(auth, t, tools, f"c'était {m[1]}", {}, today, client_id)):
            return out
    again, gone, said_ = await _after_card(auth, t, tools, raw, ctx)
    if said_:
        return said_
    if again:
        out = await answer(auth, t, tools, again, client_id, {}, solo)
        return {**out, "dropped": [*gone, *(out.get("dropped") or [])]}
    if made:   # accepté : « finalement mercredi 16h » déplace ce rendez-vous
        ctx = {**{k: v for k, v in ctx.items() if k not in ("said", "service_id", "minutes")}, "intent": "deplacer", "booking_id": str(made["id"])}
    known = await tools.services(auth, t)
    raw = await _by_first_name(auth, raw, known["equipe"])
    if ctx.get("intent") == "qui":   # « Laquelle ? » : le nom vient compléter la demande
        said, ctx_names, first, ctx = ctx.get("said") or "", ctx.get("choices") or [], ctx.get("first") or "", {}
        w = understand(raw, today)
        if first and (w.at or (w.day and w.day == w.until)) and re.match(r"(?:ah |euh )?(?:non|en fait|finalement|plutot|enfin|pardon|ou)\b", plain(raw)):   # « non, plutôt 15h » : la question reste, seule l'heure change
            if w.at:
                first = re.sub(r"(?i)(?:\b(?:[àa]|vers) )?\b\d{1,2} ?h ?(?:[0-5]\d)?\b(?! ?(?:de |par ))", " ", first, count=1) + f" à {w.at:%H}h{w.at:%M}"
            if w.day and w.day == w.until:
                first = re.sub(rf"(?i)\b(?:demain|apr[èe]s[- ]demain|aujourd['’]hui|(?:{'|'.join(DAYS)})(?: \d{{1,2}}(?! ?h))?)\b", " ", first, count=1) + f" le {w.day.day}/{w.day.month:02d}"
            return await _reask(auth, t, tools, " ".join(first.split()), client_id)
        near = [x for x in ctx_names if set(plain(raw.strip(" .!?")).split()) - {"celui", "celle", "de", "du", "le", "la", "c'est"} <= set(plain(x).split())]
        if len(ctx_names) == 1 and re.match(r"(?:oui|ouais|ok|d'accord|exact(?:ement)?|c'est (?:ca|lui|elle|bon))\b", plain(raw)):
            near = ctx_names
        if "…" in said and (len(near) == 1 or (w.rank is not None and ctx_names and RANKED.fullmatch(plain(raw.strip(" .!?"))))):   # « samedi », « la première »
            raw = said.replace("…", near[0] if len(near) == 1 else ctx_names[w.rank if w.rank < len(ctx_names) else -1])
        elif "…" in said and w.kind in ("client", "inconnu") and _brief_answer(raw):
            raw = said.replace("…", re.sub(r"(?i)^(?:c'est|non|plut[ôo]t|avec|pour|la|le)\s+(?=\w)", "", raw.strip(" .!?")))
    if out := await assistant_precis.first(auth, t, tools, raw, ctx, today, client_id):   # « dis à Nora que son rendez-vous est décalé à 14h »
        return out
    told = bool(assistant_site.TOLD.match(raw)) or bool((m := re.match(r"(?s)(.{4,160}?) ?: .{2,}$", raw)) and re.search(r"\b(ecri|envoie|envoy|message|sms|mail|dis|repond)", plain(m[1])))
    if told and (out := await assistant_suite.answer(auth, t, tools, raw, ctx, today, client_id, told=True)):
        return out
    if not told:   # un message dicté n'est pas une consigne
        raw = assistant_precis.same(raw, today)
        new = assistant_suite.rewrite(raw, today, ctx)
        if new == raw and (out := await assistant_suite.answer(auth, t, tools, raw, ctx, today, client_id)):
            return out
        raw = new
    if m := ADD_THEN_BOOK.match(raw.strip()):   # « Ajoute la cliente Léa Morin 06…, puis mets-la jeudi à 16h » : une seule carte
        raw = f"Nouveau client {m[1]} {m[2]}"
    bare_ = raw   # « Massage relaxant (1 h 30) » : 1 h 30 fait partie du nom, ce n'est pas une heure de rendez-vous
    for s_ in known["prestations"]:
        if "(" in s_["nom"] and len(plain(bare_)) == len(bare_) and (m := re.search(re.escape(plain(s_["nom"].partition("(")[0].strip())) + r" ?\([^)]*\)", plain(bare_))):
            bare_ = bare_[:m.start()] + s_["nom"].partition("(")[0].strip() + bare_[m.end():]
    w = understand(bare_, today, [s["nom"] for s in known["prestations"]])
    w.instead = w.instead or (w.implied and bool(re.search(r"\bplutot\b", plain(head))))
    if ctx.get("intent") == "idees":   # « On regarde ? »
        if re.match(r"(oui|ouais|ok|d'accord|vas[- ]y|montre|allez|volontiers|dis[- ]moi)\b", plain(raw)):
            w.kind = "idees"
        elif re.match(r"(non|pas maintenant|plus tard)\b", plain(raw)):
            return _reply("Très bien, je les garde pour plus tard.")
        ctx = {}
    site = assistant_site.recognise(raw)
    if ctx.get("intent") == "site":   # il manquait une date, un prix, une heure : la réponse complète la phrase
        if not site and ctx.get("said") and w.kind in ("jour", "inconnu", "libres", "client", "chiffres") and not OTHER_TOPIC.search(plain(raw)):
            site, w.kind = assistant_site.recognise(assistant_site.complete(ctx["said"], raw)), "inconnu"
        ctx = {k: v for k, v in ctx.items() if k == "client_id"}
    if w.kind == "et_si":
        return await _what_if(auth, w)
    if not ctx.get("intent") and auth.role != "member" and (m := BROUGHT.search(plain(raw))):
        return await _brought(auth, t, w, today, online=bool(m["online"]))
    if not site and not w.names and (w.at or w.day) and (m := SURELY_NEW.search(plain(raw))) and len(raw) == len(plain(raw)):   # « mets un nouveau client lundi à 10h » : on demande son nom, on ne touche pas au rendez-vous d'avant
        return {**_reply("Comment s'appelle cette personne ? Dites son prénom, son nom et son numéro."), "context": {"intent": "qui", "said": f"Nouveau client … {raw[m.end():].strip()}"[:200]}}
    if ((site and site[0] in ("fermer", "ouvrir", "absence")) or (not site and w.kind in ("rdv", "deplacer", "annuler"))) and (odd := clash(raw, today)):
        (a, b), day, other, said_day = odd
        near = [day_name(day), day_name(other)]
        return {**_reply(f"Le {near[0].split(' ', 1)[1]} est un {DAYS[day.weekday()]}, pas un {said_day}. Quel jour ?", ask=near), "context": {"intent": "qui", "said": f"{raw[:a]}…{raw[b:]}"[:200], "choices": near}}
    if w.kind in TALK and (not site or w.kind in ("refus", "laisser")):
        return await _talk(auth, t, tools, w, today, plain(raw))
    if not solo and not ctx.get("intent") and (more := await larger(auth, t, tools, raw, client_id)):
        return more
    if not site and w.kind not in ("ecrire", "retenir", "rdv", "deplacer", "annuler") and CALLS.search(plain(raw)) and not NOT_CALLS.search(plain(raw)):
        return await _missed(auth, t, raw, w, today)
    if site and not (ctx.get("intent") == "rdv" and re.match(r"(?:non |en fait |finalement )*plutot\b", plain(raw))) and (w.kind not in assistant_pilot.KINDS or site[0] == "aide"):
        return await assistant_site.answer(auth, t, tools, site, today, client_id or ctx.get("client_id"))
    if ctx.get("intent") == "rdv" and plain(raw.strip(" .!?")) in {plain(s["nom"]) for s in known["prestations"]}:
        w.at = w.lasting = w.day = None   # « Massage relaxant (1 h 30) » : un nom, pas une heure
    swap = _named_services(raw, [], known) if ctx.get("intent") == "rdv" and ctx.get("day") and ctx.get("client_id") and w.kind in ("inconnu", "client", "rdv") and not w.names and len(raw) < 60 and not w.day and not w.at else None
    if swap and len(swap[0]) == 1 and not swap[2] and not NEW.search(plain(raw)) and not re.search(r"\bpour (?:[A-ZÉ]|elle|lui)", raw):   # « plutôt une couleur » : le même rendez-vous, une autre prestation
        w.kind, w.names, w.day = "rdv", [], date.fromisoformat(ctx["day"])
        w.until, w.at, client_id = w.day, time.fromisoformat(ctx["times"][0]) if len(ctx.get("times") or []) == 1 else None, client_id or ctx["client_id"]
        ctx = {**ctx, "service_id": swap[0][0]["id"]}
        site = None
    elif _follow(w, ctx, raw) and not FRESH.search(plain(raw)):
        times = [time.fromisoformat(x) for x in ctx.get("times") or []]
        if w.at is None and w.rank is not None and times:
            w.at = times[w.rank if w.rank < len(times) else -1]
        if w.day and w.day == w.until and ctx.get("day") and re.fullmatch(rf"(?:.* )?(?:le |ce )?(?:{'|'.join(DAYS)})(?: (?:a )?\d{{1,2}} ?h.*)?", plain(raw.strip(" .!?"))):   # « non, jeudi », après une carte du 6 janvier : le jeudi de cette semaine-là
            there = date.fromisoformat(ctx["day"])
            near = there + timedelta(days=w.day.weekday() - there.weekday())
            w.day = w.until = near if near >= today else w.day
        w.kind, w.day = ctx["intent"], w.day if w.day and w.day == w.until else date.fromisoformat(ctx["day"]) if ctx.get("day") else None
        if not w.at and not w.part and ctx.get("card") and len(times) == 1 and w.day != (date.fromisoformat(ctx["day"]) if ctx.get("day") else None):   # « non, vendredi » : à la même heure
            w.at = times[0]
        if not w.at and not w.part and ctx.get("asked") and w.day != (date.fromisoformat(ctx["day"]) if ctx.get("day") else None):   # l'heure refusée un jour reste l'heure voulue l'autre jour
            w.at = time.fromisoformat(ctx["asked"])
        w.until, w.lasting = w.day, w.lasting or ctx.get("minutes")
        client_id = client_id or ctx.get("client_id")
    elif not w.names and w.kind in ("rdv", "deplacer", "annuler", "ecrire", "client") and not w.said_at:
        client_id = client_id or ctx.get("client_id")   # « annule-le », « écris-lui » : la personne dont on vient de parler
        ctx = {k: v for k, v in ctx.items() if k == "booking_id" and w.kind in ("deplacer", "annuler") or k == "day" and not ctx.get("intent")}
    else:
        ctx = {k: v for k, v in ctx.items() if k == "day" and not ctx.get("intent")}
    beside = re.search(r"\bavec ([a-z-]+)(?: [a-z-]+)?$|\bavec ([a-z-]+)\b", plain(raw))
    staff = [p for p in known["equipe"] if plain(p["nom"].split()[0]) == next(g for g in beside.groups() if g)] if beside and w.kind in ("rdv", "libres", "deplacer") else []
    staff = staff or [p for p in known["equipe"] if plain(p["nom"].split()[0]) in {plain(n) for n in w.names}] if w.kind in ("rdv", "libres", "deplacer") else []
    if staff and (len(w.names) > 1 or client_id or w.kind == "libres"):   # « avec Sarah » désigne la personne, pas le client
        gone_ = {plain(x) for p in staff for x in p["nom"].split()}
        w.names = [n for n in w.names if plain(n) not in gone_] or w.names
    else:
        staff = []
    try:
        if w.kind in assistant_pilot.KINDS:
            return await assistant_pilot.answer(auth, t, tools, w, today)
        return await _answer(auth, t, tools, raw, client_id, w, known, staff, today, ctx, plus)
    except HTTPException as exc:
        return _reply(exc.detail.get("message", "Action impossible.") if isinstance(exc.detail, dict) else "Action impossible.")


BROUGHT = re.compile(r"\b(?:tu m'as|veanio m'a|tu m'a|ca m'a|m'as[- ]tu) (?:fait gagner|rapporte|ramene|apporte|fait economiser)\b|\bcombien .*\b(?P<online>(?:pris|reserves?|prises?) en ligne|reservations? en ligne)\b")


async def _brought(auth: Auth, t: dict, w: Wish, today: date, online: bool) -> dict:
    """Seulement ce qui est venu de la page en ligne ou d'un appel manqué : jamais le travail entier de la personne."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        calls, page = await gains.brought(conn, ZoneInfo(t["timezone"]), w.day or today - timedelta(days=29), w.until or today)
        price = await gains.cost(conn)
    label = w.label or "sur les 30 derniers jours"
    if online:
        n = len(calls) + len(page)
        return _reply(f"{n or 'Aucun'} rendez-vous pris en ligne {label}." + (f" Dont {len(calls)} après un appel manqué." if calls else ""))
    cents = sum(r["cents"] or 0 for r in [*calls, *page])
    if not calls and not page:
        return _reply(f"Rien pour l'instant {label} : aucun rendez-vous n'est venu de votre page en ligne ni d'un appel manqué. Partagez votre lien pour que cela commence.", ask=["Quel est mon lien ?"])
    return _reply(f"{len(calls) + len(page)} rendez-vous venus par Veanio {label} : {len(page)} par votre page en ligne, {len(calls)} après un appel manqué." + (f" Environ {_euros(cents)} à vos prix affichés." if cents else " Mettez vos prix pour en voir la valeur.") + f" Veanio vous coûte {_euros(price)} par mois. Je ne compte pas ceux que vous avez posés vous-même.")


async def _what_if(auth: Auth, w: Wish) -> dict:
    """« Si j'annule Rose, elle est prévenue ? » : la vraie réponse, sans rien préparer."""
    c = (await _who(auth, w.names, None))[0] if w.names else None
    if c:
        return _reply(f"Oui : quand vous confirmez, {c['first_name']} reçoit un e-mail. Rien n'est changé pour l'instant." if c["email"] else f"Non : {c['first_name']} n'a pas d'adresse e-mail sur sa fiche, aucun message ne partirait. Rien n'est changé pour l'instant.", ask=[f"Annule {c['first_name']}", f"Déplace {c['first_name']}"])
    return _reply("La personne est prévenue par e-mail quand vous confirmez, si son adresse est sur sa fiche. Rien n'est changé pour l'instant.")


async def _coming(auth: Auth, t: dict, a: date, b: date) -> list[dict]:
    """Les rendez-vous confirmés d'une période, dans l'ordre, tels que l'agenda les montre à cette personne."""
    return sorted((x for x in (await agenda.agenda(a, b, auth))["bookings"] if x["status"] == "confirmed" and not x.get("external")), key=lambda x: x["starts_at"])


def _booking_row(b: dict, tz: ZoneInfo, day: bool = False) -> dict:
    at = b["starts_at"].astimezone(tz)
    return {"title": f"{day_name(at.date()).capitalize() + ', ' if day else ''}{at:%H:%M} {' '.join(x for x in (b['first_name'], b['last_name']) if x) or 'Client'}", "sub": f"{b['service_name']}, avec {b['resource_name']}", "href": f"/app/agenda?rdv={b['id']}"}


async def _talk(auth: Auth, t: dict, tools, w: Wish, today: date, said: str = "") -> dict:
    """Ce qui n'est pas une demande de changement, ou ce que Veanio ne fait pas d'un bloc : il le dit, et donne la suite."""
    tz, now = ZoneInfo(t["timezone"]), datetime.now(timezone.utc)
    if w.kind == "refus":
        stop = [{"title": "Ce que Veanio fait tout seul", "sub": "Pour couper un envoi ou un rappel automatique", "href": "/app/assistant?vue=automatisations"}] if w.text == "plus" else []
        return _reply("D'accord, je n'y touche pas. Rien n'a été changé." + (" Dites-moi maintenant, en une phrase à part, ce qu'il faut faire." if w.text == "suite" else ""), stop)
    if w.kind == "laisser":
        gone = await tools.supersede(auth)
        return {**_reply("D'accord, on laisse. " + ("La carte est retirée, rien n'a été changé." if gone else "Rien n'a été changé.")), "dropped": gone}
    if w.kind == "politesse":
        if re.match(r"oui|ouais|d'accord|vas[- ]y|c'est bon", w.text):
            return _reply("Pour valider une carte, touchez « Confirmer ». Sinon, dites-moi ce que vous voulez faire.")
        bye = re.match(r"bonne|a demain|au revoir", w.text)
        return _reply("Avec plaisir." if w.text.startswith("merci") else "Bonjour ! Que puis-je faire pour vous ?" if re.match(r"bonjour|bonsoir|salut|coucou|hello", w.text) else "À bientôt !" if bye else "Très bien.",
                      ask=[x for x, _ in EXAMPLES[:3]] if not bye else None)
    if w.kind == "plainte":
        return _reply("Désolé, je vous ai mal compris. Dites-le en une phrase, avec le prénom, le jour et l'heure, par exemple « Mets Nora jeudi à 14h ». Si quelque chose est cassé, l'équipe Veanio lit vos messages.",
                      [{"title": "Écrire à l'équipe Veanio", "sub": "", "href": "/app/contact"}], ask=["Que sais-tu faire ?"])
    if w.kind == "retard":
        left = [b for b in await _coming(auth, t, today, today) if b["starts_at"] > now]
        if not left:
            return _reply("Plus personne n'est attendu aujourd'hui : il n'y a personne à prévenir.")
        first = [b["first_name"] for b in left if b["first_name"]][:3]
        return _reply(f"{len(left)} client{'s' if len(left) > 1 else ''} encore attendu{'s' if len(left) > 1 else ''} aujourd'hui. Je préviens une personne à la fois : laquelle ?", [_booking_row(b, tz) for b in left[:8]], ask=[f"Préviens {n} que j'ai un peu de retard" for n in first])
    if w.kind == "annuler_tout":
        a, b = w.day or today, w.until or w.day or today
        rows = [x for x in await _coming(auth, t, a, b) if x["starts_at"] > now]
        word = w.label or "aujourd'hui"
        if not rows:
            return _reply(f"Aucun rendez-vous à annuler {word}.")
        return _reply(f"{len(rows)} rendez-vous {word}. Je les annule un par un, pour que chaque client soit prévenu comme il faut. Par qui commencer ?", [_booking_row(x, tz, a != b) for x in rows[:8]],
                      ask=[*[f"Annule {x['first_name']}" for x in rows[:3] if x["first_name"]], *([f"Ferme {word}"] if a == b else [])])
    # bornes : le premier, le dernier, le prochain rendez-vous
    day = w.day if w.day and w.day == w.until else None
    rows = [x for x in await _coming(auth, t, day or today, day or today + timedelta(days=30)) if (day and day != today and w.rank != 1) or x["ends_at"] > now]
    if not day and w.rank == -1:   # « je finis à quelle heure ? » : aujourd'hui
        rows = [x for x in rows if x["starts_at"].astimezone(tz).date() == today]
    if not rows:
        return _reply(f"Aucun rendez-vous {w.label or ('pour le reste de la journée' if w.rank == -1 else 'dans les 30 prochains jours')}.", ask=["Mes créneaux libres"])
    b = rows[-1 if w.rank == -1 else 0]
    at, end = b["starts_at"].astimezone(tz), b["ends_at"].astimezone(tz)
    when = "aujourd'hui" if at.date() == today else "demain" if at.date() == today + timedelta(days=1) else day_name(at.date())
    head = {0: "Premier", 1: "Prochain", -1: "Dernier"}[w.rank or 0]
    out = _reply(f"{head} rendez-vous {when} à {_h(f'{at:%H:%M}')}, avec {b['first_name'] or 'un client'}" + (f". Vous finissez à {_h(f'{end:%H:%M}')}." if w.rank == -1 else "."), [_booking_row(b, tz)])
    return {**out, "context": {"client_id": b["client"]["key"]}} if (b.get("client") or {}).get("key") else out


async def _answer(auth: Auth, t: dict, tools, raw: str, client_id: str | None, w: Wish, known: dict, staff: list[dict], today: date, ctx: dict, plus: dict) -> dict:
    if ctx.get("day") and not ctx.get("intent") and not w.day:   # « une place mardi matin ? », puis « plutôt en fin d'après-midi », puis « mets Inès à 16h30 »
        there = date.fromisoformat(str(ctx["day"]))
        if there >= today and w.kind == "rdv" and w.at:
            w.day = w.until = there
        elif there >= today and w.part and not w.names and w.kind in ("inconnu", "libres"):
            w.kind, w.day, w.until = "libres", there, there
    if w.kind == "brief":
        return {**_reply("", ask=["Qui attend une réponse ?", "Mes rendez-vous de demain"]), **await tools.quick_answer(auth, t, "brief")}
    if w.kind == "jour":
        d = w.day or today
        if w.until and w.until != w.day:
            p = await _period(auth, t, w.day, w.until)
            by: dict[date, int] = {}
            for r in p["rows"]:
                if r["status"] in ("confirmed", "completed"):
                    k = r["starts_at"].astimezone(ZoneInfo(t["timezone"])).date()
                    by[k] = by.get(k, 0) + 1
            return _reply(f"{p['rendez_vous'] or 'Aucun'} rendez-vous {w.label}.", [{"title": day_name(k).capitalize(), "sub": f"{n} rendez-vous", "href": f"/app/agenda?jour={k}"} for k, n in sorted(by.items())])
        return await _day(auth, t, tools, d, w.label or "aujourd'hui", w.part)
    if w.kind == "repondre":
        return {**_reply(""), **await tools.quick_answer(auth, t, "a_traiter")}
    if w.kind == "relances":
        return {**_reply("", ask=["Prépare un message pour ces clients"]), **await tools.quick_answer(auth, t, "relances", w.away)}
    if w.kind == "groupe" and w.text and (day := (w.day if w.day and w.day == w.until else None) or find_period(plain(w.text), today)[0]) and day >= today:   # « écris à toutes mes clientes que je ferme samedi » : d'abord celles qui viennent ce jour-là
        rows = await _coming(auth, t, day, day)
        some = f"{len(rows)} personne{'s ont' if len(rows) > 1 else ' a'} rendez-vous {day_name(day)} : ce sont elles qu'il faut prévenir en premier." if rows else f"Personne n'a rendez-vous {day_name(day)}."
        return _reply(f"Je n'ai écrit à personne : ici, j'écris à une personne à la fois. {some}", [*[_booking_row(b, ZoneInfo(t["timezone"])) for b in rows[:8]], *([{"title": "Écrire à tous vos clients", "sub": "Par une campagne : la liste, le texte et le coût avant d'envoyer", "href": "/app/campagnes"}] if auth.role != "member" else [])],
                      ask=[f"Dis à {b['first_name']} : {w.text}"[:120] for b in rows[:3] if b["first_name"]])
    if w.kind == "groupe":
        n = (await tools.to_win_back(auth, t))["nombre"]
        if auth.role == "member":
            return _reply(f"{n} client{'s' if n > 1 else ''} pas revenu{'s' if n > 1 else ''} depuis 3 mois. Les campagnes sont réservées au responsable.")
        return _reply(f"Pour écrire à plusieurs clients, passez par une campagne : vous voyez la liste, le texte et le coût avant d'envoyer. {n} client{'s ne sont' if n > 1 else ' n’est'} pas revenu{'s' if n > 1 else ''} depuis 3 mois.",
                      [{"title": "Préparer la campagne « Pas revenus »", "sub": "Un texte vous est proposé", "href": "/app/campagnes?groupe=inactifs"}])
    if w.kind in ("chiffres", "annulations"):
        a, b, label = w.day or today - timedelta(days=29), w.until or today, w.label or "sur les 30 derniers jours"
        if auth.role == "member":
            return _reply("Les chiffres sont réservés au responsable.")
        if w.kind == "annulations" and not w.day:
            b, label = today + timedelta(days=60), "sur les 30 derniers jours et à venir"
        p, size = await _period(auth, t, a, b), (b - a).days + 1
        if w.kind == "annulations":
            rows = [r for r in p["rows"] if r["status"] == "cancelled"]
            return _reply(f"{len(rows)} rendez-vous annulé{'s' if len(rows) > 1 else ''} {label}." if rows else f"Aucune annulation {label}.",
                          [{"title": f"{r['starts_at'].astimezone(ZoneInfo(t['timezone'])):%d/%m à %H:%M}, {tools._short(r['first_name'], r['last_name'])}", "sub": r["service"], "href": f"/app/agenda?rdv={r['id']}"} for r in rows[:12]])
        before = await _period(auth, t, a - timedelta(days=size), a - timedelta(days=1))
        names = (("rendez_vous", "Rendez-vous"), ("annulations", "Annulations"), ("absences", "Absences"), ("nouveaux", "Nouveaux clients"))
        rows = [{"title": f"{lbl} : {p[k]}", "sub": f"{before[k]} sur la période d'avant", "href": None} for k, lbl in names]
        rows.append({"title": f"Prix affichés des rendez-vous honorés : {_euros(p['valeur'])}", "sub": f"{_euros(before['valeur'])} sur la période d'avant. Ce ne sont pas les encaissements", "href": None})
        if w.asks == "argent":
            past = [r for r in p["rows"] if r["status"] in ("confirmed", "completed") and r["starts_at"] < datetime.now(timezone.utc)]
            bare = sum(r["price_cents"] is None for r in past)
            if not past:
                return _reply(f"Aucun rendez-vous honoré {label} pour l'instant.", rows)
            if bare == len(past):
                return _reply(f"Je ne peux pas le dire : vos prestations n'ont pas encore de prix. {len(past)} rendez-vous honoré{'s' if len(past) > 1 else ''} {label}.", [{"title": "Mettre vos prix", "sub": "Dans vos prestations", "href": "/app/parametres?onglet=prestations"}])
            return _reply(f"Environ {_euros(p['valeur'])} {label}, d'après vos prix affichés, pour {len(past)} rendez-vous. Ce n'est pas votre caisse." + (f" {bare} rendez-vous sans prix ne sont pas comptés." if bare else ""), rows)
        return _reply(f"Vos chiffres {label}, comparés à la même durée juste avant.", rows)

    quiet = w.kind in ("rdv", "annuler", "deplacer") and bool(QUIET.search(plain(raw)))
    c, problem = (None, None)
    aimed = w.kind in ("deplacer", "annuler") and (w.said_at or ctx.get("booking_id"))   # le rendez-vous est déjà désigné
    if not aimed and (w.kind in ("rdv", "deplacer", "annuler", "ecrire", "client") or (w.kind == "libres" and (w.names or client_id))):
        c, problem = await _who(auth, w.names, client_id, raw)
        unknown = bool(problem and problem.pop("unknown", False))
        if problem and not unknown and w.source and w.kind in ("annuler", "deplacer"):   # deux Sophie, mais une seule vient ce jour-là
            there = {(b.get("client") or {}).get("key") for b in await _coming(auth, t, w.source, w.source) if all(plain(n) in plain(f"{b['first_name']} {b['last_name']}") for n in w.names)} - {None}
            if len(there) == 1:
                c, problem = await _who(auth, [], there.pop())
        if w.kind == "rdv" and not unknown and w.names and SURELY_NEW.search(plain(raw)):   # « nouveau client Nora 07 55… » alors qu'une Nora existe : jamais l'ancienne sans le dire
            new, same = _new_person(raw, w.names), c
            other = len(w.names) > 1 and not (same or (problem or {}).get("suggestions") and any(plain(" ".join(w.names)) == plain(x) for x in problem["suggestions"]))
            if new["phone"] or new["email"] or other:
                if not (same and ((new["phone"] and new["phone"] == phone.normalize(same.get("phone") or "")) or (new["email"] and new["email"].lower() == (same.get("email") or "").lower()))):
                    out = await _book_new(auth, t, tools, raw, w, known, staff, new, today, plus)
                    if other and not (new["phone"] or new["email"]):
                        return {**out, "text": f"{out['text']} C'est une nouvelle fiche, à part de {' et '.join(clients.fullname(x) for x in (await clients.list_clients(w.names[0], 'tous', 3, 0, False, auth))['clients']) or 'celles que vous avez'}."}
                    old = clients.fullname(same) if same else " et ".join((problem or {}).get("suggestions") or [new["first_name"]])
                    return {**out, "text": f"{out['text']} Attention : vous avez déjà {old}, avec un autre numéro ou e-mail. Si c'est la même personne, refusez cette carte."}
            else:
                old, bare = problem["suggestions"] if problem else [clients.fullname(c)], re.sub(r"(?i)\b(?:une? )?nouve(?:au|lle) (?:cliente?|personne)\b", "Mets", raw, count=1)
                return {**_reply(f"Vous avez déjà {' et '.join(old) or 'ce nom'} dans vos clients. C'est cette personne ? Sinon, redites « Nouveau client » avec son nom et son numéro.", ask=old), "context": {"intent": "qui", "said": _hole(bare, w.names)[:200], "choices": [x[:80] for x in old[:6]]}}
        if unknown and w.implied and not NEW.search(plain(raw)):   # « Fermeture demain 14h » : ce n'était pas un nom
            return await _day(auth, t, tools, w.day, w.label)
        if unknown and w.kind == "rdv":
            new = _new_person(raw, w.names)
            if new and (NEW.search(plain(raw)) or new["phone"] or new["email"]):
                return await _book_new(auth, t, tools, raw, w, known, staff, new, today, plus)
            who = " ".join(n[0].upper() + n[1:] for n in w.names)
            problem = _reply(f"Je n'ai pas de client « {who} ». C'est une nouvelle personne ?", ask=[f"Nouveau client {who} {_rest(raw, w.names)}".strip()])
        if unknown and w.kind in ("rdv", "deplacer", "annuler", "ecrire") and (near := await _close(auth, w.names)):   # « Carime » : la dictée a mal entendu, on demande au lieu de deviner
            problem = {**_reply(f"Je n'ai pas de client « {' '.join(w.names)} ». Vous voulez dire {' ou '.join(near)} ?", ask=[*near, *problem["suggestions"][:1]]), "context": {"intent": "qui", "said": _hole(raw, w.names)[:200], "choices": [x[:80] for x in near]}}
        if problem and w.kind != "libres":
            if w.kind == "client":
                problem["suggestions"] = [x for x, _ in EXAMPLES]
            return problem
    if w.kind == "rdv" and w.instead and c and not plus.get("fresh") and (b := await _next_booking(auth, c["key"])):   # « Yvonne lundi, plutôt à 11h » : son rendez-vous change, il ne se dédouble pas
        if not re.search(r"\bpasse (?:a|au|de)\b", plain(raw)) or not w.day or datetime.fromisoformat(b["starts_at"]).astimezone(ZoneInfo(t["timezone"])).date() == w.day:   # « Karim passe à 11h samedi » : le même jour seulement
            w.kind = "deplacer"
    if w.kind == "rdv" and c and w.from_at and not plus.get("fresh"):   # « mets Nora à 18h demain plutôt que 7h » : celui de 7 h change d'heure
        tz_ = ZoneInfo(t["timezone"])
        if any((b.get("client") or {}).get("key") == c["key"] and b["starts_at"].astimezone(tz_).time() == w.from_at for b in await _coming(auth, t, w.day or today, w.until or today + timedelta(days=44))):
            w.kind = "deplacer"
    if w.kind == "client":
        if w.asks == "numero":
            tel = phone.normalize(c["phone"]) if c.get("phone") else None
            return {**_reply(f"{clients.fullname(c)} : {phone.display(tel)}." if tel else f"Aucun numéro sur la fiche de {clients.fullname(c)}.", [{"title": f"Appeler {c['first_name']}", "sub": phone.display(tel), "href": f"tel:{tel}"}] if tel else None), "context": {"client_id": c["key"]}}
        return {**await client_card(auth, c["key"], ZoneInfo(t["timezone"]), w.asks == "quand"), "context": {"client_id": c["key"]}}
    if w.kind == "ecrire":
        return {**await write_to(auth, t, tools, c, w.text, w.channel), "context": {"client_id": c["key"]}}
    if w.kind == "libres" and w.at and w.day and w.day == w.until and not w.names and not staff:   # « suis-je libre jeudi à 15h ? » : oui ou non
        tz = ZoneInfo(t["timezone"])
        at = datetime.combine(w.day, w.at, tz)
        busy = [b for b in await _coming(auth, t, w.day, w.day) if b["starts_at"] <= at < b["ends_at"]]
        after = next((b for b in await _coming(auth, t, w.day, w.day) if b["starts_at"] > at), None)
        when = f"{day_name(w.day)} à {_h(f'{at:%H:%M}')}"
        if busy:
            return _reply(f"Non, {when} vous êtes pris jusqu'à {_h(f'{max(b['ends_at'] for b in busy).astimezone(tz):%H:%M}')}.", [_booking_row(b, tz) for b in busy], ask=[f"Mes créneaux libres {day_name(w.day)}"])
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            why = await agenda._outside(conn, await agenda._tenant(conn, auth), UUID(known["equipe"][0]["id"]), at, at + timedelta(minutes=15)) if known["equipe"] else None
        if why:
            return _reply(f"Aucun rendez-vous {when}, mais les clients ne peuvent pas réserver : {why.message[0].lower()}{why.message[1:]}", ask=["Mes horaires"])
        return _reply(f"Oui, aucun rendez-vous {when}." + (f" Le suivant est à {_h(f'{after['starts_at'].astimezone(tz):%H:%M}')}." if after else ""), [_booking_row(after, tz)] if after else None)
    if w.kind == "libres":
        first_, last_ = (max(w.day, today), w.until) if w.day and w.until and w.until >= today else (None, None)
        out = await propose_slots(auth, t, tools, c, raw, first_, staff[0] if len(staff) == 1 else None, last_, w.part)
        here_ = {"day": w.day.isoformat()} if w.day and w.day == w.until else {}
        return {**out, "context": {"intent": "rdv", "client_id": c["key"], **here_}} if c else {**out, "context": {**(out.get("context") or {}), **here_}}
    if w.kind in ("annuler", "deplacer"):
        b, problem = await _that_one(auth, t, tools, w, c, ctx, today)
        if problem:
            return problem
        if c and not ctx.get("booking_id") and not w.said_at:
            b, problem = await _which_booking(auth, t, w, c, b, raw, today)
            if problem:
                return problem
        elif c and w.source and b["starts_at"].astimezone(ZoneInfo(t["timezone"])).date() != w.source:   # « annule Nora jeudi » : celui de jeudi, pas le prochain
            mine = [x for x in await _coming(auth, t, w.source, w.source) if (x.get("client") or {}).get("key") == c["key"]]
            if not mine:
                at = b["starts_at"].astimezone(ZoneInfo(t["timezone"]))
                return {**_reply(f"{c['first_name']} n'a pas de rendez-vous {day_name(w.source)}. Son prochain est {day_name(at.date())} à {_h(f'{at:%H:%M}')}.", ask=[f"Annule {c['first_name']}" if w.kind == "annuler" else f"Déplace {c['first_name']}"]), "context": {"client_id": c["key"]}}
            b = await tools._booking(auth, mine[0]["id"])
        elif c and not w.source and not ctx.get("booking_id") and not w.said_at:   # plusieurs rendez-vous à venir : lequel ?
            mine = [x for x in await _coming(auth, t, today, today + timedelta(days=44)) if (x.get("client") or {}).get("key") == c["key"] and x["starts_at"] > datetime.now(timezone.utc)]
            if len(mine) > 1:
                tz = ZoneInfo(t["timezone"])
                when = [day_name(x["starts_at"].astimezone(tz).date()) for x in mine[:4]]
                if len(set(when)) == len(when):
                    who = clients.fullname(c)
                    again = f"Annule {who} …" if w.kind == "annuler" else f"{_hole(raw, w.names).replace('…', who + ' de …', 1)}" if w.names else f"Déplace {who} de …"
                    return {**_reply(f"{c['first_name']} a {len(mine)} rendez-vous à venir. Lequel ?", [_booking_row(x, tz, True) for x in mine[:4]], ask=when), "context": {"intent": "qui", "said": again[:200], "choices": when, "client_id": c["key"]}}
        here = {**({"said": _hole(raw, w.names)[:200]} if w.names else {}), "booking_id": str(b["id"]), "client_id": (b.get("client") or {}).get("key") or (c["key"] if c else None)}
        if w.kind == "annuler":
            return _card(await tools.prepare_cancel(auth, t, str(b["id"]), notify=not quiet), "Voici ce que je propose. Rien n'est annulé tant que vous ne confirmez pas.", **here)
        name, tz = b["first_name"] or "ce client", ZoneInfo(t["timezone"])
        if w.delay:   # « avance Rose de 30 minutes »
            to = (b["starts_at"].astimezone(tz).replace(tzinfo=None) + timedelta(minutes=w.delay)).replace(tzinfo=tz)
            w.day, w.until, w.at = to.date(), to.date(), to.time()
        if w.day and w.day == w.until and (m := re.search(rf"\b({DAYS[w.day.weekday()]})(?! prochain)(?! \d{{1,2}}(?! ?h))(?:.*? ({'|'.join(DAYS)})\b)?", plain(raw)[(w.source and plain(raw).rfind(DAYS[w.day.weekday()])) or 0:])) and not m[2] and not re.search(r"\bprochain", plain(raw)):
            src = b["starts_at"].astimezone(tz).date()   # « reporter mardi 5 à jeudi » : le jeudi qui suit ce mardi-là, pas celui de cette semaine
            near = src + timedelta(days=(w.day.weekday() - src.weekday()) % 7 or 7)
            if re.search(r"\bavance|\bplus tot\b", plain(raw)):
                near -= timedelta(days=7)
            if near >= today and w.day < near:
                w.day = w.until = near
        if w.day and not w.at and re.search(r"\bmeme heure\b", plain(raw)):
            w.at = b["starts_at"].astimezone(tz).time()
        if (w.at or w.part) and not w.day:   # « décale Nora à 15h » : le même jour
            w.day = w.until = b["starts_at"].astimezone(tz).date()
        if not w.day or w.day != w.until:
            free, near = [], b["starts_at"].astimezone(tz)
            for x in await _slots(auth, str(b["service_id"]), today + timedelta(days=1), 10, str(b["resource_id"])):   # trois places réelles, à la même heure si possible
                h = min(x["slots"], key=lambda s: abs(int(s["time"][:2]) * 60 + int(s["time"][3:]) - near.hour * 60 - near.minute))["time"]
                if date.fromisoformat(x["date"]) != near.date() and len(free) < 3:
                    free.append(f"{day_name(date.fromisoformat(x['date']))} à {_h(h)}")
            return {**_reply(f"À quel jour et quelle heure déplacer {name} ?" + (f" Il reste par exemple {', '.join(free)}." if free else ""), ask=free or ["Demain"]), "context": {**here, "intent": "deplacer"}}
        if not w.at and not w.part and w.from_at:   # « décale Nora mercredi 16h à jeudi » : la même heure, si elle est libre
            same = datetime.combine(w.day, b["starts_at"].astimezone(tz).time(), tz)
            if await _fits(auth, t, str(b["resource_id"]), same, same + (b["ends_at"] - b["starts_at"])):
                w.at = same.time()
        if not w.at:
            return await _offer_times(auth, t, {"id": str(b["service_id"])}, w.day, b["starts_at"].astimezone(tz).time(), str(b["resource_id"]), {**here, "intent": "deplacer"}, name, w.part)
        start = datetime.combine(w.day, w.at, tz)
        taken = next((x for x in await _coming(auth, t, w.day, w.day) if str(x["id"]) != str(b["id"]) and str(x["resource_id"]) == str(b["resource_id"]) and x["starts_at"] < start + (b["ends_at"] - b["starts_at"]) and x["ends_at"] > start), None)
        if taken:   # dit avant l'accord, pas après
            out = await _offer_times(auth, t, {"id": str(b["service_id"])}, w.day, w.at, str(b["resource_id"]), {**here, "intent": "deplacer"}, name)
            return {**out, "text": f"À {_h(f'{w.at:%H:%M}')}, vous avez déjà {taken['first_name'] or 'un client'}. {out['text']}"}
        gone = await tools.supersede(auth, "move", "booking_id", str(b["id"]))
        return {**_card(await tools.prepare_move(auth, t, str(b["id"]), start.isoformat(), notify=not quiet), "Voici ce que je propose. La place sera vérifiée quand vous confirmerez.", **here, intent="deplacer", day=w.day.isoformat(), times=[f"{w.at:%H:%M}"], card=True), "dropped": gone}
    if w.kind == "rdv":
        s, problem = next((x for x in known["prestations"] if x["id"] == ctx.get("service_id")), None), None
        named, _, several = _named_services(raw, [*w.names, c["first_name"] or "", c["last_name"] or ""], known)
        if not s and several:   # « couleur puis brushing », « coupe avec la couleur en plus » : un seul rendez-vous, la durée et le prix des deux
            both, doubt = _together(raw, [*w.names, c["first_name"] or "", c["last_name"] or ""], known)
            if doubt:
                word, rows = doubt
                return {**_reply(f"Quelle prestation pour « {word} » ?", [{"title": x["nom"], "sub": f"{x['duree_min']} minutes", "href": None} for x in rows[:8]], ask=[x["nom"] for x in rows[:4]]),
                        "context": {"intent": "qui", "said": re.sub(rf"(?i)\b{re.escape(word)}\b", "…", raw, count=1)[:200], "first": raw[:200], "choices": [x["nom"][:80] for x in rows[:6]], "client_id": c["key"]}}
            if len(both) > 1:
                s, w.lasting = both[0], w.lasting or sum(x["duree_min"] for x in both)
                plus = {**plus, "note": ", puis ".join(x["nom"] for x in both)}
                async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
                    cost = await fetch_all(conn, "SELECT price_cents FROM service WHERE id = ANY(CAST(:i AS uuid[]))", i=[x["id"] for x in both])
                if "price" not in plus and all(x["price_cents"] is not None for x in cost):
                    plus["price"] = sum(x["price_cents"] for x in cost)
        if not s:
            s, problem = await _which_service(auth, raw, [*w.names, c["first_name"] or "", c["last_name"] or ""], None if FAMILY.search(plain(raw)) else c["key"], known)
        if problem:
            return problem
        if not s:
            return _reply("Ajoutez d'abord une prestation dans Paramètres.")
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:   # « pose gel avec nail art » : le supplément compte dans la durée et le prix
            offered = (await extras.by_service(conn, [UUID(s["id"])])).get(s["id"], [])
        if more := assistant_carnet.said_extras(raw, offered) or [x for x in offered if x["id"] in (ctx.get("extras") or [])]:
            plus, w.lasting = {**plus, "plus": more}, w.lasting or s["duree_min"] + sum(x["minutes"] for x in more)
        here = {"intent": "rdv", "client_id": c["key"], "service_id": s["id"], **({"extras": [x["id"] for x in more]} if more else {}), **({"said": _hole(raw, w.names)[:200]} if w.names else {}), **({"minutes": w.lasting} if w.lasting else {})}
        if w.day and w.day == w.until and w.day >= today and not w.at:
            return await _offer_times(auth, t, s, w.day, time(10), staff[0]["id"] if staff else None, here, f"{c['first_name']}, « {s['nom']} »", w.part)
        if not w.day or w.day != w.until or not w.at:
            out = await propose_slots(auth, t, tools, c, raw)
            return {**out, "text": f"Il me manque {'l’heure' if w.day and w.day == w.until else 'le jour et l’heure'}. {out['text']}", "context": here}
        if not w.lasting and (m := FROM_TO.search(digits(plain(raw)))):   # « de 19h à 1h du matin » : jusqu'au lendemain, et c'est dit
            a_, b_ = int(m[1]) * 60 + int(m[2] or 0), 1440 if m[5] else int(m[3]) * 60 + int(m[4] or 0)
            if a_ == w.at.hour * 60 + w.at.minute and 15 <= (b_ - a_) % 1440 <= 720:
                w.lasting = here["minutes"] = (b_ - a_) % 1440
        again = EACH_WEEK.search(plain(raw)) if "weekly" not in plus else None
        if again:   # « toutes les semaines pendant 6 semaines »
            every = 2 if again["two"] else 1
            n = int(again["n"]) if again["n"] else 0
            plus = {**plus, "weekly": (every, max(2, min(26, n if (again["unit"] or "").startswith("fois") else round(n * (52 / 12 if again["unit"] == "mois" else 1) / every))) if n else 6)}
        start, person, near = await _find_start(auth, t, s, w.day, w.at, staff or known["equipe"], w.lasting)
        late = ""
        if not start and (free := await _after_hours(auth, t, w, s, staff or known["equipe"])):   # la porte est ouverte ce jour-là, l'heure dépasse : c'est au professionnel de décider
            start, person, late = *free[:2], f" C'est en dehors de {free[2]} : vos clients ne pourraient pas réserver cette heure, vous si."
            plus = {**plus, "force": True}
        if not start and w.lasting and w.lasting != s["duree_min"]:   # la durée demandée ne tient pas : on le dit, et on cherche où elle tient
            tz, who_ = ZoneInfo(t["timezone"]), (staff or known["equipe"])[0]["id"]
            fit = [h for h in (time(x // 60, x % 60) for x in range(7 * 60, 21 * 60, 30)) if await _fits(auth, t, who_, datetime.combine(w.day, h, tz), datetime.combine(w.day, h, tz) + timedelta(minutes=w.lasting))]
            near = [f"{h:%H:%M}" for h in sorted(fit, key=lambda h: abs((h.hour - w.at.hour) * 60 + h.minute - w.at.minute))[:3]]
            long = f"{w.lasting // 60} h{f' {w.lasting % 60:02d}' if w.lasting % 60 else ''}" if w.lasting >= 60 else f"{w.lasting} minutes"
            return {**_reply(f"{day_name(w.day).capitalize()} à {_h(f'{w.at:%H:%M}')}, {f'{long} de suite ne tiennent pas : pause, fermeture ou autre rendez-vous.' if near else NO_ROOM}" + (f" Ça tient à {', '.join(_h(h) for h in near)}." if near else (await _why(auth, t, known, w.day, [])).replace("Aucune heure libre", "Aucune place assez longue")), ask=[_h(h) for h in near]),
                    "context": {**here, "day": w.day.isoformat(), "times": near, "asked": f"{w.at:%H:%M}"}}
        if not start:
            return {**_reply(f"{day_name(w.day).capitalize()} à {w.at:%H:%M}, « {s['nom']} » n'est pas possible." + await _why(auth, t, known, w.day, near), ask=[_h(h) for h in near[:3]]),
                    "context": {**here, "day": w.day.isoformat(), "times": near[:3], "asked": f"{w.at:%H:%M}"}}
        gone = await tools.supersede(auth, "booking", "client_key", c["key"]) if ctx.get("intent") == "rdv" else []   # « non, plutôt 15h »
        twice = [b for b in await _coming(auth, t, w.day, w.day) if (b.get("client") or {}).get("key") == c["key"]]
        warn = late + (f" Attention : {c['first_name']} a déjà un rendez-vous ce jour-là, à {_h(f'{twice[0]['starts_at'].astimezone(ZoneInfo(t['timezone'])):%H:%M}')}." if twice else "")
        if "note" not in plus and (more_said := leftover(raw, [*w.names, c["first_name"] or "", c["last_name"] or "", *(x["name"] for x in more)], known)):   # « vidange et plaquettes » : rien ne se perd
            plus = {**plus, "note": more_said[0].upper() + more_said[1:]}
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            known_note = " ".join(((await clients._load(conn, c["key"]))["note"] or "").split())
        if known_note:   # une allergie, une formule, une préférence : dite au moment où elle sert
            warn += f" À savoir sur sa fiche : « {known_note if len(known_note) <= 160 else '…' + known_note[-158:]} »."
        warn += await assistant_carnet.told(auth, c["key"], c["first_name"], s["id"])
        if m := FAMILY.search(plain(raw)):
            warn += f" Une seule fiche, une seule personne : c'est au nom de {clients.fullname(c)}. Pour l'autre personne ({m[1]}), dites « Nouveau client » avec son nom."
        return {**_card(await tools.prepare_booking(auth, t, s["id"], person, start, c["key"], minutes=w.lasting, notify=not quiet, **{k: v for k, v in plus.items() if k != "fresh"}), f"Voici ce que je propose. Rien n'est réservé tant que vous ne confirmez pas.{warn}", **here, day=w.day.isoformat(), times=[f"{w.at:%H:%M}"], card=True), "dropped": gone}
    page = assistant_site.nearest(raw)
    return _reply("Je ne sais pas encore faire cela en parlant. Vous le trouverez ici." if page else "Je n'ai pas compris cette demande. Dites-la autrement, ou demandez-moi « Que sais-tu faire ? ».", [page] if page else None, ask=["Que sais-tu faire ?", *[x for x, _ in EXAMPLES[:3]]])
