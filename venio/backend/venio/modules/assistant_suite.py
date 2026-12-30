"""Les demandes de tous les jours que les dix clients exigeants ont faites, et que les autres règles ne couvraient pas :
deux personnes dans une phrase, remettre un rendez-vous annulé, confier un rendez-vous à une collègue, une absence avec tout ce qui en découle,
couper un envoi, savoir ce qu'un client a reçu, et les questions de confiance.

Comme partout : une lecture répond, un changement devient une carte, et rien ne se fait sans l'accord de la personne."""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from ..config import get_settings
from ..db import fetch_all, fetch_one, tx
from ..deps import ROLE_LEVEL, Auth
from ..telephony import phone
from ..words import chez
from . import agenda, booking_core, clients, outbox, promotions
from .understand import COMMON, DAYS, NUMBERS, day_name, find_period, plain, understand

WEEKDAY = "|".join(DAYS)
WHEN = rf"(?:(?:le |ce |la |au )?(?:{WEEKDAY}|\d)|(?:a|vers|pour) (?:\d|midi)|midi|demain|apres[- ]demain|aujourd'hui)"
POSE = r"(?:mets|cale|place|prends|note|reserve|ajoute|pose|programme)(?:[- ]moi)?"
WHO = r"[^\W\d_]+(?:[- ](?:le |la |de |du )?[^\W\d_]+){0,2}?"
MESSAGE = r"(?:message|mail|e-?mail|sms|texto|rappel|confirmation|demande d'avis)"
LONG = r"(?:une demi[- ]heure|un quart d'heure|trois quarts d'heure|(?:une|deux|trois|\d{1,3}) ?(?:heures?|h|minutes?|min)(?: ?\d{2}| et demie)?)"
HEALTH = re.compile(r"\b(?:enceinte|grossesse|cancer|diabet\w+|depress\w+|malad\w+|medicament\w*|traitement|opere\w*|operation|handicap\w*|seropositi\w+|vih|hepatite|epilep\w+|allergi\w+|asthm\w+|psy\w*|hospitalis\w*|fausse couche|sante)\b")


def _reply(text: str, rows: list[dict] | None = None, ask: list[str] | None = None, **more: Any) -> dict:
    return {"text": text, "rows": rows or [], "actions": [], "suggestions": ask or [], **more}


def _row(title: str, sub: str = "", href: str | None = None) -> dict:
    return {"title": title, "sub": sub, "href": href}


def _h(at: time | datetime) -> str:
    return f"{at.hour}h{f'{at.minute:02d}' if at.minute else ''}"


def _s(n: int) -> str:
    return "s" if n > 1 else ""


_LONG = re.compile(r"(?P<w>une demi[- ]heure|un quart d'heure|trois quarts d'heure)|(?P<h>\d{1,2}|une|deux|trois|quatre) ?(?:heures?|h)(?: ?(?P<m>[0-5]\d)|(?P<half> et demie))?|(?P<n>\d{1,3}|cinq|dix|quinze|vingt|trente|quarante) ?(?:minutes?|min|mn)\b")


def _minutes(t: str) -> int | None:
    """La durée dite : « d'une demi-heure », « 20 minutes », « 1h30 »."""
    if not (m := _LONG.search(t)):
        return None
    if m["w"]:
        return {"une": 30, "un": 15, "trois": 45}[m["w"].split()[0]]
    n = lambda v: int(v) if v.isdigit() else NUMBERS.get(v, 1)   # noqa: E731
    return n(m["n"]) if m["n"] else n(m["h"]) * 60 + int(m["m"] or 0) + (30 if m["half"] else 0)


def _list(words: list[str]) -> str:
    return " et ".join([", ".join(words[:-1]), words[-1]]) if len(words) > 1 else "".join(words)


class Ask:
    """Ce qui a été dit, tel quel (`raw`) et sans accents (`said`), et de quoi répondre."""

    def __init__(self, auth: Auth, t: dict, tools, raw: str, ctx: dict, today: date, client_id: str | None):
        self.auth, self.t, self.tools, self.ctx, self.today, self.client_id = auth, t, tools, ctx, today, client_id
        self.raw = raw.strip().rstrip(" .!?")
        self.said, self.tz, self.m = plain(self.raw), ZoneInfo(t["timezone"]), None

    def part(self, name: str) -> str:
        """Le morceau reconnu, avec ses accents et ses majuscules."""
        if not self.m or self.m[name] is None:
            return ""
        return (self.raw[self.m.start(name):self.m.end(name)] if len(self.raw) == len(self.said) else self.m[name]).strip(" ,;:")

    @property
    def boss(self) -> bool:
        return ROLE_LEVEL[self.auth.role] >= ROLE_LEVEL["admin"]

    async def rows(self, sql: str, **params: Any) -> list[dict]:
        async with tx(tenant_id=self.auth.tenant_id, user_id=self.auth.user_id) as conn:
            return await fetch_all(conn, sql, **params)

    async def card(self, what: str, args: dict, summary: str) -> dict:
        res = await self.tools._prepare(self.auth, "site", {"do": what, **args}, summary)
        return {"id": res["action_id"], "summary": res["resume"][:500]}

    async def client(self, said: str) -> tuple[dict | None, dict | None]:
        from .assistant_local import _who
        names = [w for w in re.findall(r"[^\W\d_]+(?:-[^\W\d_]+)*", said) if len(w) > 1 and plain(w) not in COMMON][:3]
        return await _who(self.auth, names, self.client_id or self.ctx.get("client_id"), "") if names else (None, None)

    async def team(self) -> list[dict]:
        return await self.rows("SELECT id, name, is_active FROM resource ORDER BY is_active DESC, created_at")

    async def someone(self, said: str) -> dict | None:
        """La personne de l'équipe nommée : son prénom, ou son nom entier."""
        want = [w for w in plain(said).split() if w not in (*DAYS, "demain", "aujourd'hui", "matin", "soir")]   # « à Fatima demain »
        hits = [p for p in await self.team() if want and set(want) <= set(plain(p["name"]).split())]
        return hits[0] if len(hits) == 1 else next((p for p in hits if plain(p["name"]).split()[0] == want[0]), None)

    async def coming(self, a: date, b: date) -> list[dict]:
        now = datetime.now(timezone.utc)
        return sorted((x for x in (await agenda.agenda(a, b, self.auth))["bookings"] if x["status"] == "confirmed" and not x.get("external") and x["starts_at"] > now), key=lambda x: x["starts_at"])

    def name(self, b: dict) -> str:
        return " ".join(x for x in (b["first_name"], b["last_name"]) if x) or "un client"

    def at(self, b: dict, day: bool = True) -> str:
        d = b["starts_at"].astimezone(self.tz)
        return f"{day_name(d.date())} à {_h(d)}" if day else _h(d)


async def _again(q: Ask, raw: str, **ctx: Any) -> dict:
    from . import assistant_local
    return await assistant_local.answer(q.auth, q.t, q.tools, raw, q.client_id, ctx, solo=True)


# ----------------------------------------------------------------------------- deux personnes dans la même phrase

async def _two(q: Ask) -> dict | None:
    """« Mets Sophie Martin et Sophie Le Goff mardi 14h et 15h », « mets Nora lundi à 9h et Rose à 11h » : deux cartes, une par personne."""
    a, b = q.part("a"), q.part("b")
    for one in (a, b):
        if not one or all(plain(w) in COMMON for w in one.split()) or not (await q.client(one))[0]:
            return None
    verb = q.m["verb"]
    if "rest" in q.m.groupdict():
        rest = q.part("rest")
        hours = list(re.finditer(r"(?i)(?:[àa] |vers )?\b\d{1,2} ?(?:h|heures?) ?(?:[0-5]\d)?\b", rest))
        if len(hours) != 2 or not re.fullmatch(r"(?i)[ ,]*(?:et|puis|,)?[ ,]*", rest[hours[0].end():hours[1].start()]):
            return None
        first, second = (f"{rest[:hours[0].start()]} {h[0]} {rest[hours[1].end():]}" for h in hours)
    else:
        first, second = q.part("one"), q.part("two")
        if not find_period(plain(second), q.today)[0]:   # le jour dit une fois vaut pour les deux
            day = find_period(plain(first), q.today)[0]
            if not day:
                return None
            second = f"le {day.day}/{day.month:02d} {second}"
    outs = [await _again(q, " ".join(f"{verb} {who} {what}".split())) for who, what in ((a, first), (b, second))]
    cards = [c for o in outs for c in o["actions"]]
    if len(cards) == 2:
        return {**_reply("Deux rendez-vous, une carte chacun. Rien n'est réservé tant que vous ne confirmez pas."), "actions": cards, "context": outs[1].get("context")}
    if not cards:
        return outs[0]
    done, miss = (outs[0], outs[1]) if outs[0]["actions"] else (outs[1], outs[0])
    who = (b if miss is outs[1] else a).capitalize()
    return {**miss, "text": f"La carte de {(a if miss is outs[1] else b).capitalize()} est prête. Pour {who} : {miss['text']}", "actions": done["actions"]}


# ----------------------------------------------------------------------------- remettre ce qui a été annulé, ou corrigé

async def _put_back(q: Ask) -> dict | None:
    """« Ah non, remets Rose » : le rendez-vous qui vient d'être annulé, avec sa prestation et sa durée. Une autre heure peut être dite."""
    from .assistant_local import _fits, _offer_times
    from .understand import AHEAD
    c, problem = await q.client(AHEAD.sub(" ", q.part("who")))   # « remets Nora dans 3 semaines » : « semaines » n'est pas son nom
    if not c:
        return problem
    last = await q.rows("SELECT b.id, b.service_id, b.resource_id, b.starts_at, b.ends_at, s.name FROM booking b JOIN service s ON s.id = b.service_id JOIN case_file cf ON cf.id = b.case_file_id JOIN contact c ON c.id = cf.contact_id"
                        " WHERE c.client_id = CAST(:c AS uuid) AND b.status = 'cancelled' AND s.is_active AND b.starts_at > now() - interval '7 days'"
                        " ORDER BY coalesce((SELECT max(e.created_at) FROM booking_event e WHERE e.booking_id = b.id), b.created_at) DESC LIMIT 1", c=c["key"])
    if not last or AHEAD.search(q.said):   # rien d'annulé, ou une date plus loin : un nouveau rendez-vous
        return await _again(q, re.sub(r"(?i)^.*?\bremets?\b(?:[- ]moi)?", "Mets", q.raw)) if AHEAD.search(q.said) else None
    b, w = last[0], understand(q.raw, q.today)
    old, minutes = b["starts_at"].astimezone(q.tz), int((b["ends_at"] - b["starts_at"]).total_seconds() // 60)
    day, at = (w.day if w.day and w.day == w.until else old.date()), w.at or old.time()
    start = datetime.combine(day, at, q.tz)
    ctx = {"intent": "rdv", "client_id": c["key"], "service_id": str(b["service_id"]), "minutes": minutes}
    person = next((p for p in await q.team() if p["id"] == b["resource_id"] and p["is_active"]), None) or (await q.team())[0]
    if not await _fits(q.auth, q.t, str(person["id"]), start, start + timedelta(minutes=minutes)):
        out = await _offer_times(q.auth, q.t, {"id": str(b["service_id"]), "nom": b["name"]}, max(day, q.today), at, str(person["id"]), ctx, f"{c['first_name']}, « {b['name']} »")
        return {**out, "text": f"{day_name(day).capitalize()} à {_h(at)}, la place n'est plus libre. {out['text']}"}
    res = await q.tools.prepare_booking(q.auth, q.t, str(b["service_id"]), str(person["id"]), start.isoformat(), c["key"], minutes=minutes)
    if res.get("erreur"):
        return _reply(res["erreur"])
    return {**_reply("Je remets son rendez-vous annulé. Rien n'est réservé tant que vous ne confirmez pas.", context={**ctx, "day": day.isoformat(), "times": [f"{at:%H:%M}"], "card": True}), "actions": [{"id": res["action_id"], "summary": res["resume"]}]}


OLD = {"numero": ("phone", "numéro"), "telephone": ("phone", "numéro"), "tel": ("phone", "numéro"), "mail": ("email", "e-mail"), "e-mail": ("email", "e-mail"), "email": ("email", "e-mail"), "adresse": ("email", "e-mail")}


async def _old_number(q: Ask) -> dict:
    """« Remets l'ancien numéro » : celui d'avant la dernière correction."""
    key, word = OLD[q.m["what"]]
    c = (await q.client(q.part("who")))[0] if q.part("who") else None
    rows = await q.rows("SELECT target, data->'avant'->>CAST(:k AS text) AS old FROM audit_log WHERE action = 'client.update' AND data->'avant' ? :k AND (CAST(:c AS text) IS NULL OR target = :c) ORDER BY created_at DESC LIMIT 1",
                        k=key, c=c["key"] if c else q.client_id or q.ctx.get("client_id"))
    if not rows:
        return _reply(f"Je ne retrouve pas d'ancien {word}. Dites le nom de la personne et la bonne information.")
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        who = await clients._load(conn, rows[0]["target"])
    shown = phone.display(rows[0]["old"]) if key == "phone" else rows[0]["old"]
    return {**_reply("Voici ce que je propose. Rien ne change tant que vous ne confirmez pas."), "actions": [await q.card("client_modifier", {"id": rows[0]["target"], "set": {key: rows[0]["old"]}}, f"{clients.fullname(who)} : remettre l'ancien {word}, {shown}.")]}


# ----------------------------------------------------------------------------- l'équipe

async def _both_away(q: Ask) -> dict | None:
    """« Martine et Christine sont en congé le 22 » : une carte pour chacune."""
    people = [await q.someone(q.part(k)) for k in ("a", "b")]
    if not all(people):
        return None
    state = re.sub(r"^(en vacances|absent|malade|indisponible)(e?)s?\b", r"\1\2", q.part("state"))
    outs = [await _again(q, f"{p['name'].split()[0]} est {state}") for p in people]
    cards = [c for o in outs for c in o["actions"]]
    return {**_reply("Une carte pour chaque personne. Rien ne change tant que vous ne confirmez pas." if len(cards) > 1 else " ".join(o["text"] for o in outs)), "actions": cards}


async def _absences(q: Ask, person: dict, a: date) -> list[dict]:
    lo = datetime.combine(a, time(0), q.tz)
    return await q.rows("SELECT id, lower(time_range) AS starts_at, upper(time_range) AS ends_at FROM time_off WHERE resource_id = :r AND upper(time_range) > :a AND to_jsonb(time_off)->>'booking_id' IS NULL ORDER BY 2 LIMIT 3", r=person["id"], a=lo)


async def _comes_back(q: Ask) -> dict | None:
    """« Fatima reprend le 6 » : on vérifie ce qui est noté, on ne devine pas."""
    p, day = await q.someone(q.part("who")), find_period(plain(q.part("when")), q.today)[0]
    if not p:
        return None
    if not day and (m := re.search(r"\ble (\d{1,2})\b", q.said)):
        day = next((d for k in range(60) if (d := q.today + timedelta(days=k)).day == int(m[1])), None)
    if not day:
        return _reply(f"Quel jour {p['name'].split()[0]} reprend-elle ?")
    off = await _absences(q, p, q.today)
    during = [o for o in off if o["starts_at"].astimezone(q.tz).date() <= day < (o["ends_at"] - timedelta(minutes=1)).astimezone(q.tz).date() + timedelta(days=1)]
    if not during:
        return _reply(f"C'est bon : aucune absence n'est notée pour {p['name']} {day_name(day)}. Ses créneaux sont ouverts.", [_row("Son planning", "", "/app/employes?onglet=planning")])
    last = (during[0]["ends_at"] - timedelta(minutes=1)).astimezone(q.tz).date()
    return _reply(f"{p['name']} est notée absente jusqu'au {day_name(last)}. Pour qu'elle reprenne {day_name(day)}, raccourcissez son absence ici.".replace("notée absente", "en absence"), [_row("Changer son absence", "Employés, Planning", "/app/employes?onglet=planning")])


async def _hours_change(q: Ask) -> dict | None:
    """Horaires d'une collègue, heures en plus : je dis où, sans faire semblant d'avoir compris autre chose."""
    p = await q.someone(q.part("who"))
    if not p:
        return None
    if re.match(r"a fait", plain(q.part("what"))):
        return _reply(f"Les heures en plus de {p['name']} se notent dans Employés, en deux appuis. Je ne sais pas encore le faire en parlant.", [_row("Noter ses heures", "Employés, Heures du mois", "/app/employes?onglet=heures")])
    return _reply(f"La semaine de {p['name']} se change sur sa fiche, onglet Horaires : retirez ce jour, et plus aucun client ne pourra le réserver avec elle.".replace(" avec elle", " avec cette personne"), [_row(f"Les horaires de {p['name']}", "", "/app/employes")])


async def _who_replaces(q: Ask) -> dict | None:
    """« Qui la remplace ? », juste après avoir noté une absence."""
    a = await q.rows("SELECT payload FROM assistant_action WHERE user_id = :u AND kind = 'site' AND payload->>'do' = 'absence' AND created_at > now() - interval '30 minutes' ORDER BY created_at DESC LIMIT 1", u=q.auth.user_id)
    if not a:
        return None
    x = a[0]["payload"]
    person = next((p for p in await q.team() if str(p["id"]) == x["resource_id"]), None)
    rows = [b for b in await q.coming(date.fromisoformat(x["start_date"]), date.fromisoformat(x["end_date"])) if str(b["resource_id"]) == x["resource_id"]]
    if not person or not rows:
        return _reply(f"{person['name'] if person else 'Cette personne'} n'a aucun rendez-vous sur cette période : personne à remplacer.")
    free = await _free_for(q, rows, person["id"])
    if not free:
        return _reply(f"Personne n'est libre à ses heures : {_list([f'{q.name(b)}, {q.at(b)}' for b in rows[:4]])}.", [_row("Voir l'agenda", "", "/app/agenda")])
    first = person["name"].split()[0]
    return _reply(f"{first} a {len(rows)} rendez-vous. " + ". ".join(f"{p['name']} peut en prendre {n}" for n, p in free[:3]) + ".", ask=[f"{p['name'].split()[0]} remplace {first}" for _, p in free[:3]])


class _Undo(Exception):
    pass


async def _takes(q: Ask, b: dict, person: Any) -> bool:
    """Cette personne peut-elle vraiment prendre ce rendez-vous ? Le changement est essayé avec les règles de l'agenda (horaires, absences, battements), puis annulé."""
    async def write(x: datetime, y: datetime) -> dict:
        return await fetch_one(conn, "UPDATE booking SET resource_id = :r, time_range = tstzrange(:a, :b) WHERE id = :i RETURNING id", r=UUID(str(person)), a=x, b=y, i=UUID(str(b["id"])))
    try:
        async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
            service = await booking_core.service_by_id(conn, UUID(str(b["service_id"])))
            await agenda._place(conn, await agenda._tenant(conn, q.auth), service, UUID(str(person)), b["starts_at"], b["ends_at"], False, write, ignore=UUID(str(b["id"])))
            raise _Undo
    except _Undo:
        return True
    except agenda.Refused:
        return False


async def _give(q: Ask, rows: list[dict], to: dict, of: str) -> tuple[list[dict], list[str]]:
    """Une carte pour confier ces rendez-vous à une collègue, et ce qui ne tient pas dans sa journée."""
    ok = [b for b in rows if await _takes(q, b, to["id"])]
    stay = [f"{q.name(b)}, {q.at(b)}" for b in rows if b not in ok]
    if not ok:
        return [], stay
    what = _list([f"{q.name(b)}, {q.at(b)}" for b in ok[:12]])
    return [await q.card("confier", {"to": str(to["id"]), "ids": [str(b["id"]) for b in ok[:12]]}, f"Confier à {to['name']} : {what}. Les heures ne changent pas, aucun message ne part{of}.")], stay


async def _free_for(q: Ask, rows: list[dict], but: Any) -> list[tuple[int, dict]]:
    out = []
    for p in (p for p in await q.team() if p["is_active"] and p["id"] != but):
        out.append((sum([await _takes(q, b, p["id"]) for b in rows]), p))
    return sorted((x for x in out if x[0]), key=lambda x: -x[0])


async def _hand_over(q: Ask) -> dict | None:
    """« Donne le rendez-vous de Nora à Fatima », « Martine remplace Fatima lundi », « Hugo est parti, donne ses rendez-vous à Martine »."""
    to, w = await q.someone(q.part("to")), understand(q.raw, q.today)
    if not to:
        team = [p["name"] for p in await q.team() if p["is_active"]]
        return _reply(f"Je ne trouve pas « {q.part('to').capitalize()} » dans votre équipe" + (f" : {_list(team)}." if len(team) > 1 else ". Ajoutez cette personne d'abord."), [_row("Votre équipe", "", "/app/employes")])
    if not to["is_active"]:
        return _reply(f"{to['name']} ne travaille plus chez vous. Dites le nom de quelqu'un d'autre.")
    source = q.part("source")
    days = re.sub(r"\b(?:a|par) \S+$", "", q.said)
    a, b, _ = find_period(days, q.today)
    a, b = a or q.today, b or q.today + timedelta(days=44)
    person = await q.someone(source)
    if person and person["id"] != to["id"]:
        rows = [x for x in await q.coming(a, min(b, a + timedelta(days=44))) if str(x["resource_id"]) == str(person["id"])]
        if not rows:
            return _reply(f"{person['name']} n'a aucun rendez-vous {'à venir' if not w.day else day_name(a) if a == b else 'sur cette période'}.")
        whose = person["name"].split()[0]
    else:
        c, problem = await q.client(source)
        if not c:
            return problem or _reply("Quel rendez-vous ? Dites le prénom du client, ou de la personne à remplacer.")
        rows = [x for x in await q.coming(a, min(b, a + timedelta(days=44))) if (x.get("client") or {}).get("key") == c["key"]]
        if not rows:
            return _reply(f"{c['first_name']} n'a pas de rendez-vous {day_name(a) if a == b else 'à venir'}.")
        if len(rows) > 1 and a != b:
            return _reply(f"{c['first_name']} a {len(rows)} rendez-vous à venir. Lequel ?", [_row(q.at(x)[0].upper() + q.at(x)[1:], x["service_name"], f"/app/agenda?rdv={x['id']}") for x in rows[:4]],
                          ask=[f"Donne le rendez-vous de {clients.fullname(c)} {day_name(x['starts_at'].astimezone(q.tz).date())} à {to['name'].split()[0]}" for x in rows[:3]])
        whose = c["first_name"]
        if str(rows[0]["resource_id"]) == str(to["id"]):
            return _reply(f"Ce rendez-vous est déjà avec {to['name']} : {q.name(rows[0])}, {q.at(rows[0])}.")
    cards, stay = await _give(q, rows, to, "")
    first = to["name"].split()[0]
    if not cards:
        others = [p for _, p in await _free_for(q, rows, to["id"]) if str(p["id"]) != str(rows[0]["resource_id"])]
        return _reply(f"{first} n'est pas libre : {_list(stay[:4])}. Rien n'est changé." + (f" {_list([p['name'].split()[0] for p in others[:2]])} peu{'vent' if len(others) > 1 else 't'} le prendre." if others else ""),
                      ask=[f"Donne le{_s(len(rows))} rendez-vous de {whose} {day_name(rows[0]['starts_at'].astimezone(q.tz).date())} à {p['name'].split()[0]}" for p in others[:2]])
    return {**_reply("Voici ce que je propose. Rien ne change tant que vous ne confirmez pas." + (f" {first} n'est pas libre pour {_list(stay[:4])} : {'ils restent où ils sont' if len(stay) > 1 else 'ce rendez-vous reste où il est'}." if stay else "")), "actions": cards}


async def _spare(q: Ask, b: dict, but: Any) -> list[dict]:
    """Qui pourrait venir en renfort à la place, à cette heure-là."""
    from . import renforts
    there, out = {str(b["resource_id"]), str(but), *(str(p["id"]) for p in b.get("people") or [])}, []
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        for p in await fetch_all(conn, "SELECT id, name FROM resource WHERE is_active ORDER BY created_at"):
            if str(p["id"]) not in there and len(out) < 2 and not await renforts.conflict(conn, [p["id"]], b["starts_at"], b["ends_at"], b["id"]):
                out.append(p)
    return out


async def after_absence(q: Ask, person: dict, a: date, b: date) -> tuple[list[dict], str, list[str]]:
    """Une absence en une phrase : ses rendez-vous, qui est libre pour les prendre, et la carte pour les confier."""
    coming, who = await q.coming(a, min(b, a + timedelta(days=44))), person["name"].split()[0]
    rows, beside = [x for x in coming if str(x["resource_id"]) == str(person["id"])], [x for x in coming if any(str(p["id"]) == str(person["id"]) for p in x.get("people") or [])]
    also = f" {who} venait aussi en renfort : {_list([f'{q.name(x)}, {q.at(x)}, avec {x["resource_name"].split()[0]}' for x in beside[:4]])}. Prévoyez quelqu'un d'autre, ou prévenez {beside[0]['resource_name'].split()[0]}." if beside else ""
    extra = [f"Ajoute {p['name'].split()[0]} au rendez-vous de {q.name(beside[0])} {day_name(beside[0]['starts_at'].astimezone(q.tz).date())}" for p in await _spare(q, beside[0], person["id"])] if beside else []
    if not rows:
        return [], also or " Aucun rendez-vous à déplacer.", extra
    best = await _free_for(q, rows, person["id"])
    names = _list([f"{q.name(x)}, {q.at(x)}" for x in rows[:6]])
    if not best:
        return [], f" {who} avait {len(rows)} rendez-vous : {names}. Personne d'autre n'est libre à ces heures : déplacez-les ou prévenez-les.{also}", [*extra, *[f"Déplace {q.name(x)}" for x in rows[:3]]]
    cards, stay = await _give(q, rows, best[0][1], "")
    other = [f"{p['name'].split()[0]} remplace {who} {day_name(a)}" for _, p in best[1:3]]
    return cards, f" {who} avait {len(rows)} rendez-vous. {best[0][1]['name'].split()[0]} est libre : une deuxième carte {'les' if len(rows) > 1 else 'le'} lui confie." + (f" Il reste {_list(stay[:4])}, à déplacer." if stay else "") + also, [*extra, *other]


async def _everyone(q: Ask) -> dict:
    """Le planning de toute l'équipe : une ligne par personne."""
    from .assistant_precis import goes
    a, b, label = find_period(q.said, q.today)
    a, b = a or q.today, b or a or q.today
    data, rows = await agenda.agenda(a, min(b, a + timedelta(days=13)), q.auth), []
    for p in (r for r in data["resources"] if r["is_active"]):
        mine = sorted((x for x in data["bookings"] if x["status"] == "confirmed" and goes(x, p["id"])), key=lambda x: x["starts_at"])
        noon = datetime.combine(a, time(12), q.tz)
        off = a == b and any(str(o["resource_id"]) == str(p["id"]) and not o.get("booking_id") and o["starts_at"] <= noon < o["ends_at"] for o in data["time_off"])
        sub = "Absent(e)" if off else "Aucun rendez-vous" if not mine else f"{len(mine)} rendez-vous" + (f", de {_h(mine[0]['starts_at'].astimezone(q.tz))} à {_h(max(x['ends_at'] for x in mine).astimezone(q.tz))} : {_list([(x['first_name'] or 'un client') for x in mine[:5]])}" if a == b else "")
        rows.append(_row(p["name"], sub, f"/app/agenda?jour={a}"))
    n = sum(x["status"] == "confirmed" for x in data["bookings"])
    return _reply(f"{n or 'Aucun'} rendez-vous pour l'équipe, {label or 'aujourd’hui'}.", rows)


# ----------------------------------------------------------------------------- une journée entière à prévenir ou à annuler

async def _whole_day(q: Ask) -> dict | None:
    """« Je suis malade demain, préviens tout le monde » : une carte par personne. Chacune se confirme séparément, rien ne part d'un bloc."""
    a, b, label = find_period(q.said, q.today)
    a = a or q.today
    if b and b != a:
        return None
    rows, late = await q.coming(a, a), re.search(r"\ben retard\b", q.said)
    me = await q.rows("SELECT id, name FROM resource WHERE user_id = :u AND is_active", u=q.auth.user_id)
    theirs = [x for x in rows if me and str(x["resource_id"]) != str(me[0]["id"])] if len([p for p in await q.team() if p["is_active"]]) > 1 and re.search(r"\b(?:je|chuis|jsuis|chui)\b|\bj'", q.said) else []
    rows = [x for x in rows if x not in theirs]   # malade moi-même : les clients des collègues gardent leur rendez-vous
    if theirs and not rows:
        return _reply(f"Aucun rendez-vous n'est à votre nom {label or 'aujourd’hui'}. Les {len(theirs)} de votre équipe restent en place.", [_row("Voir la journée", "", f"/app/agenda?jour={a}")], ask=[])
    if not rows:
        return _reply(f"Personne n'est attendu {label or 'aujourd’hui'} : il n'y a personne à prévenir.", ask=[] if late else [f"Ferme {label or 'aujourd’hui'}"])
    cards, alone = [], []
    minutes = _minutes(q.said)
    for x in rows[:8]:
        key = (x.get("client") or {}).get("key")
        c = (await q.client(q.name(x)))[0] if not key else {"key": key}
        mail = (await q.tools._client(q.auth, c["key"]))["email"] if c else None
        if not mail:
            alone.append(f"{q.name(x)}{', ' + phone.display(phone.normalize(x['phone'])) if x['phone'] and phone.normalize(x['phone']) else ''}")
        if late:
            if mail:
                res = await q.tools.prepare_message(q.auth, q.t, c["key"], "email", f"Bonjour {x['first_name']}, j'ai {f'environ {minutes} minutes' if minutes else 'un peu'} de retard pour votre rendez-vous de {q.at(x, False)}. Merci de votre patience.")
                cards += [{"id": res["action_id"], "summary": res["resume"]}] if res.get("action_id") else []
        else:
            res = await q.tools.prepare_cancel(q.auth, q.t, str(x["id"]))
            cards += [{"id": res["action_id"], "summary": res["resume"]}] if res.get("action_id") else []
    text = f"{len(rows)} rendez-vous {label or 'aujourd’hui'}. " + (f"{'Une carte par personne : confirmez-les une par une.' if len(cards) > 1 else 'Voici la carte.'} " if cards else "")
    text += "" if late else "Chaque annulation écrit à la personne. "
    text += (f"Les {len(theirs)} rendez-vous de votre équipe ne bougent pas. " if len(theirs) > 1 else "Celui de votre équipe ne bouge pas. ") if theirs else ""
    text += f"À prévenir vous-même, sans adresse e-mail : {_list(alone)}." if alone else ""
    swap = [f"{p['name'].split()[0]} remplace {me[0]['name'].split()[0]} {day_name(a)}" for p in await q.team() if p["is_active"] and str(p["id"]) != str(me[0]["id"])][:2] if me and not late else []   # plutôt que d'annuler
    return {**_reply(text.strip(), ask=[] if late else [*swap, f"{'Bloque-moi' if swap else 'Ferme'} {day_name(a)}"]), "actions": cards}


async def _late_for(q: Ask) -> dict | None:
    """« Je suis en retard d'une demi-heure, préviens Rose »."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    minutes = _minutes(q.said)
    from .assistant_local import write_to
    return {**await write_to(q.auth, q.t, q.tools, c, f"Bonjour {c['first_name']}, j'ai {f'environ {minutes} minutes' if minutes else 'un peu'} de retard. Merci de votre patience."), "context": {"client_id": c["key"]}}


# ----------------------------------------------------------------------------- ce qui part tout seul

async def _stop_auto(q: Ask) -> dict | None:
    """« N'envoie jamais de demande d'avis », « ne préviens pas Rose de son rendez-vous de lundi » : l'envoi se coupe vraiment."""
    s, off = q.said, not re.match(r"(?:remets|reactive|relance|active|reprends)\b", q.said)
    if re.match(r"(?:annule|deplace|decale|repousse|avance|reporte|mets|cale|place)\b", s):   # « annule Nora, mais ne lui envoie rien » : c'est d'abord une annulation
        return None
    kinds = [k for k, rule in (("review", r"\bavis\b"), ("reminder", r"\brappels?\b")) if re.search(rule, s)]
    w = understand(q.raw, q.today)
    who = re.search(r"\bprevien\w* (?:pas|plus) (?!mes\b|les\b|tout|que\b|personne)([a-z-]+(?: (?:le |la )?[a-z-]+)??)(?= (?:de|du|pour|d'|quand)\b| d'|$)|\b(?:rien|avis|rappels?|messages?|sms|mails?|e-mails?)(?: juste| seulement| uniquement)? (?:a|pour|de) (?!mes\b|tou|les\b|personne)([a-z-]+(?: (?:le |la )?[a-z-]+)?)\b", s)
    c, problem = await q.client(next(g for g in who.groups() if g)) if who else (None, None)
    if problem:
        return problem
    note = "Rien ne change tant que vous ne confirmez pas."
    if c and off and kinds == ["review"]:   # « juste pour Yvonne » : jamais tous les clients
        return {**_reply(f"Voici ce que je propose. {note}", [_row("Choisir message par message", "Chaque rendez-vous montre ce qui va partir", f"/app/clients?fiche={c['key']}")], context={"client_id": c["key"]}),
                "actions": [await q.card("envois_client", {"id": c["key"], "quiet": True}, f"Ni demande d'avis ni rappel pour {clients.fullname(c)}, et seulement pour cette personne. La confirmation de ses rendez-vous part toujours.")]}
    if c and off and re.search(r"\bsms\b|\btextos?\b", s):
        if not phone.normalize(c.get("phone") or ""):
            return _reply(f"D'accord. {c['first_name']} n'a pas de numéro sur sa fiche : aucun SMS ne peut partir. Rien n'a été changé.")
        return {**_reply(f"Voici ce que je propose. {note}"), "actions": [await q.card("client_modifier", {"id": c["key"], "set": {"sms_stop": True}}, f"Ne plus envoyer de SMS à {clients.fullname(c)}. Les e-mails continuent.")]}
    if c and off:
        due = await q.rows("SELECT count(*)::int AS n FROM notification n JOIN contact k ON k.id = n.contact_id WHERE k.client_id = CAST(:c AS uuid) AND n.status = 'scheduled'", c=c["key"])
        if not due[0]["n"] and not kinds and not re.search(r"\b(?:plus|jamais)\b", s):
            return _reply(f"D'accord, je n'envoie rien. Aucun message n'est prévu pour {c['first_name']}. Rien n'a été changé.", context={"client_id": c["key"]})
        rows = [x for x in await q.coming(w.day or q.today, w.until or (w.day or q.today) + timedelta(days=44)) if (x.get("client") or {}).get("key") == c["key"]]
        if w.day and rows:
            return {**_reply(f"Voici ce que je propose. {note}"), "actions": [await q.card("envois_rdv", {"id": str(rows[0]["id"])}, f"Ne plus rien envoyer à {clients.fullname(c)} pour son rendez-vous de {q.at(rows[0])} : ni rappel, ni demande d'avis.")]}
        return {**_reply(f"Voici ce que je propose. {note}"), "actions": [await q.card("envois_client", {"id": c["key"], "quiet": True}, f"Ni rappel ni demande d'avis pour {clients.fullname(c)}, à partir de maintenant. La confirmation de ses rendez-vous part toujours.")]}
    if not kinds:
        return _reply("Je n'envoie rien de moi-même. Après chaque rendez-vous pris, trois messages partent tout seuls : la confirmation, le rappel la veille et la demande d'avis. Lequel faut-il couper ?", [_row("Voir ce qui va partir", "Chaque message se relit et se coupe", "/app/envois")],
                      ask=["Coupe les demandes d'avis", "Coupe les rappels"])
    if not q.boss:
        return _reply("Ce réglage est réservé au responsable de l'entreprise.")
    words = _list([{"review": "les demandes d'avis", "reminder": "les rappels"}[k] for k in kinds])
    text = f"Couper {words}, pour tous vos clients. Ceux qui étaient déjà prévus ne partiront pas." if off else f"Remettre {words}, pour les prochains rendez-vous."
    return {**_reply(f"Voici ce que je propose. {note}", [_row("Vos envois", "Pour revenir en arrière à tout moment", "/app/envois")]), "actions": [await q.card("envois_auto", {k: not off for k in kinds}, text)]}


async def _received(q: Ask) -> dict | None:
    """« Est-ce que Nora a reçu mon message ? » : le dernier message, son heure, et ce que l'on sait vraiment."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    kind = q.m["kind"]
    rows = await q.rows("SELECT n.id, n.template_key, n.channel, n.to_address, n.status, n.scheduled_for, n.sent_at, n.last_error FROM notification n JOIN contact k ON k.id = n.contact_id"
                        " WHERE k.client_id = CAST(:c AS uuid) AND n.template_key NOT LIKE 'business%' AND n.status <> 'cancelled' AND (CAST(:k AS text) IS NULL OR n.template_key LIKE :k) ORDER BY coalesce(n.sent_at, n.scheduled_for) DESC LIMIT 6",
                        c=c["key"], k={"rappel": "client_reminder%", "confirmation": "client_confirmation"}.get(kind) or ("client_review%" if "avis" in kind else None))
    gone = next((r for r in rows if r["status"] in ("sent", "failed", "logged", "skipped", "sending")), None)
    due = next((r for r in reversed(rows) if r["status"] == "scheduled"), None)
    first = c["first_name"]
    sheet = [_row(f"La fiche de {first}", "Tous ses messages se relisent dans l'historique", f"/app/clients?fiche={c['key']}")]

    def when(at: datetime) -> str:
        d = at.astimezone(q.tz)
        return f"{day_name(d.date())} à {_h(d)}"
    if gone:
        label, at = clients.TEMPLATES.get(gone["template_key"], "votre message").lower(), when(gone["sent_at"] or gone["scheduled_for"])
        where = phone.display(gone["to_address"]) if gone["channel"] == "sms" else gone["to_address"]
        text = {"sent": f"Oui, il est parti {at} vers {where} ({label}). Je ne peux pas savoir si {first} l'a lu.", "sending": f"Il est en train de partir ({label}).",
                "failed": f"Non : le dernier message ({label}, {at}) n'est pas parti. Appelez {first}, ou vérifiez son adresse.", "skipped": f"Non : le dernier message ({label}, {at}) n'a pas été envoyé{': ' + gone['last_error'] if gone['last_error'] else ''}.",
                "logged": f"Il a été préparé {at}, mais pas expédié : l'envoi réel n'est pas encore activé sur votre espace."}[gone["status"]]
    elif due:
        text = f"Pas encore : {clients.TEMPLATES.get(due['template_key'], 'le message').lower()}, prévu {when(due['scheduled_for'])}."
    else:
        text = f"Aucun message n'est parti vers {first}." + ("" if c.get("email") else f" {first} n'a pas d'adresse e-mail sur sa fiche.")
    return _reply(text, sheet, ask=[f"Écris à {first}"], context={"client_id": c["key"]})


# ----------------------------------------------------------------------------- questions de confiance : la réponse exacte, et où la vérifier

TRUST: tuple[tuple[str, str, tuple[tuple[str, str, str], ...]], ...] = (
    (r"\b(?:enregistr\w+|gardes?|ecoutes?|stockes?) .*\b(?:voix|parle|parole|micro|conversations?)\b|\bma voix\b",
     "Non, votre voix n'est pas enregistrée. Elle devient du texte dans le service vocal de votre navigateur ou de votre téléphone (Google ou Apple, le plus souvent), et je ne reçois que ce texte. Vos demandes écrites restent 30 jours dans votre historique, visible par vous seul.",
     (("Mes réglages", "Mémoire, journal, historique", "/app/assistant?reglages=1"),)),
    (r"\b(?:parler|discuter|joindre|avoir) (?:a |avec )?(?:un humain|une? vraie? personne|quelqu'un|un conseiller|une personne)\b|\b(?:contacter|joindre|ecrire a|appeler) (?:l'equipe|veanio|le support|l'equipe veanio|quelqu'un)\b|\b(?:numero|telephone|contact|service client)\b.*\bveanio\b|^(?:un )?humain$",
     "Oui. Écrivez à l'équipe Veanio : une personne vous répond, et sa réponse arrive ici et par e-mail.", (("Écrire à l'équipe Veanio", "", "/app/contact"),)),
    (r"\b(?:ou (?:sont|vont)|qui (?:voit|lit|a acces a)|tu (?:vends|revends|partages|donnes)|vous (?:vendez|revendez|partagez)) .*\b(?:donnees|infos?|informations|clients?|notes?|fichier)\b|\brgpd\b|\bmes donnees (?:sont|restent)\b|\bconfidentialite\b",
     "Vos clients et vos notes sont à vous. Elles sont gardées sur des serveurs à Paris, votre équipe seule les voit selon ses droits, et elles ne sont pas vendues. Vous pouvez tout télécharger ou tout effacer quand vous voulez.",
     (("Télécharger mes données", "Excel, avec les photos si vous voulez", "/app/profil"), ("Le détail, en entier", "Politique de confidentialité", "/legal/confidentialite"))),
    (r"\b(?:tu|vous|veanio) (?:envoies?|ecris|fais|faites|agis|decides?|annules?|envoyez) .*\b(?:sans (?:me |mon |ma )|tout seul|de toi[- ]meme|dans mon dos)|\bsans (?:me demander|mon accord|me prevenir)\b",
     "Non : je prépare une carte, et rien ne se fait tant que vous n'avez pas touché « Confirmer ». Ce qui part tout seul, ce sont la confirmation, le rappel la veille et la demande d'avis. Vous pouvez les relire et les couper.",
     (("Ce qui va partir", "", "/app/envois"), ("Ce que Veanio peut faire seul", "", "/app/assistant?reglages=1"))),
    (r"\b(?:vole|perdu|casse)\b.*\b(?:telephone|portable|ordinateur|tablette)\b|\b(?:telephone|portable|ordinateur|tablette)\b.*\b(?:vole|perdu)\b|\bpirat\w+",
     "Depuis un autre appareil, changez votre mot de passe dans « Mon profil » : tous les autres appareils sont déconnectés aussitôt. Vos clients et vos rendez-vous ne sont pas dans le téléphone, rien n'est perdu.", (("Changer mon mot de passe", "", "/app/profil"),)),
    (r"^(?:oublie|efface)(?:[- ]moi)? (?:tout|ta memoire|tout ce que tu sais)\b",
     "Je n'efface pas tout d'un bloc. Ce que je retiens se relit et s'efface ici, ligne par ligne. Les notes sur vos clients sont sur leurs fiches : rien n'y a changé.", (("Ma mémoire et mon journal", "", "/app/assistant?reglages=1"),)),
)


async def _trust(q: Ask) -> dict | None:
    for rule, text, rows in TRUST:
        if re.search(rule, q.said):
            return _reply(text, [_row(*r) for r in rows])
    return None


# ----------------------------------------------------------------------------- petites questions, réponses exactes

async def _next_slot(q: Ask) -> dict | None:
    """« Le prochain créneau pour une couleur ? » : un seul, le premier."""
    from .assistant_local import _pick_service, _slots
    known = await q.tools.services(q.auth, q.t)
    s = await _pick_service(q.auth, q.t, q.raw, None, known)
    if not s:
        return None
    a, _, _ = find_period(q.said, q.today)
    days = await _slots(q.auth, s["id"], a or q.today, 21)
    now, found = datetime.now(timezone.utc), []
    for d in days:
        for x in d["slots"]:
            if datetime.fromisoformat(str(x["start"])) > now:
                found.append((date.fromisoformat(d["date"]), x["time"]))
                break
    if not found:
        return _reply(f"Aucune place pour « {s['nom']} » dans les trois prochaines semaines.", ask=["Mes horaires"])
    day, at = found[0]
    then = f" Ensuite : {_list([f'{day_name(d)} à {_h(time.fromisoformat(h))}' for d, h in found[1:3]])}." if len(found) > 1 else ""
    return _reply(f"Le prochain créneau pour « {s['nom']} » : {day_name(day)} à {_h(time.fromisoformat(at))}.{then}", [_row("Ajouter ce rendez-vous", "", f"/app/agenda?nouveau=1&jour={day}")])


async def _last_seen(q: Ask) -> dict | None:
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    d, now = await clients.client_detail(c["key"], q.auth), datetime.now(timezone.utc).isoformat()
    past = [b for b in d["bookings"] if b["status"] in ("confirmed", "completed") and b["starts_at"] < now]
    if not past:
        return _reply(f"{clients.fullname(c)} n'est pas encore venu(e).", context={"client_id": c["key"]})
    last = max(past, key=lambda b: b["starts_at"])
    at = datetime.fromisoformat(last["starts_at"]).astimezone(q.tz)
    ago = (q.today - at.date()).days
    return _reply(f"{clients.fullname(c)} : la dernière fois, c'était {day_name(at.date())}{f' {at.year}' if at.year != q.today.year else ''}, il y a {ago} jour{_s(ago)}, pour « {last['service']} ».", [_row(f"La fiche de {c['first_name']}", f"{d['visits']} visite{_s(d['visits'])}", f"/app/clients?fiche={c['key']}")],
                  ask=[f"Écris à {c['first_name']}", f"Propose un créneau à {c['first_name']}"], context={"client_id": c["key"]})


async def _worth(q: Ask) -> dict | None:
    """« Combien vaut le rendez-vous de Nora ? » : le prix de ce rendez-vous-là."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        b = await fetch_one(conn, f"SELECT b.id, b.starts_at, s.name, {await promotions.revenue_sql(conn)} AS cents FROM booking b JOIN service s ON s.id = b.service_id JOIN case_file cf ON cf.id = b.case_file_id JOIN contact c ON c.id = cf.contact_id"
                                  " WHERE c.client_id = CAST(:c AS uuid) AND b.status IN ('confirmed', 'completed') ORDER BY (b.starts_at > now()) DESC, abs(extract(epoch FROM b.starts_at - now())) LIMIT 1", c=c["key"])
    if not b:
        return _reply(f"{c['first_name']} n'a pas de rendez-vous.")
    from .assistant_site import _euros
    return _reply(f"{c['first_name']}, {q.at(b)} : « {b['name']} », " + (f"{_euros(b['cents'])}." if b["cents"] is not None else "sans prix. Mettez-le dans vos prestations."), [_row("Voir ce rendez-vous", "", f"/app/agenda?rdv={b['id']}")], context={"client_id": c["key"]})


async def _planned(q: Ask) -> dict:
    """« Combien j'ai de prévu la semaine prochaine ? » : le nombre, et la valeur à vos prix."""
    from .assistant_site import _euros
    a, b, label = find_period(q.said, q.today)
    a, b = a or q.today, b or a or q.today
    rows = [x for x in (await agenda.agenda(a, min(b, a + timedelta(days=44)), q.auth))["bookings"] if x["status"] == "confirmed" and not x.get("external")]
    if not rows:
        return _reply(f"Rien de prévu {label or 'aujourd’hui'}.", ask=["Mes créneaux libres"])
    rows = [promotions.fold(dict(x)) if "promo_price_cents" in x else x for x in rows]
    free = [x for x in rows if not x.get("covered")]   # une séance de carnet est déjà vendue
    cents, bare = sum(x.get("price_cents") or 0 for x in free), sum(x.get("price_cents") is None for x in free)
    show = q.auth.role != "member" and cents
    return _reply(f"{len(rows)} rendez-vous {label or 'aujourd’hui'}" + (f", environ {_euros(cents)} à vos prix affichés" if show else "") + "." + (f" {bare} sans prix, non compté{_s(bare)}." if show and bare else ""), [_row("Voir l'agenda", "", f"/app/agenda?jour={a}")])


async def _how_long(q: Ask) -> dict:
    from .assistant_local import _named_services
    known = await q.tools.services(q.auth, q.t)
    named = _named_services(q.raw, [], known)[0] or known["prestations"]
    long = lambda n: f"{n // 60} h{f' {n % 60:02d}' if n % 60 else ''}" if n >= 60 else f"{n} minutes"   # noqa: E731
    if len(named) == 1:
        return _reply(f"« {named[0]['nom']} » dure {long(named[0]['duree_min'])}.", [_row("Changer la durée", "", "/app/parametres?onglet=prestations")])
    return _reply("Voici la durée de vos prestations.", [_row(s["nom"], long(s["duree_min"]), "/app/parametres?onglet=prestations") for s in named[:10]])


async def _stretch(q: Ask) -> dict | None:
    """« Rallonge Karim d'une heure » : la fin change, pas le début."""
    from .assistant_local import _fits, _next_booking
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    more, b = _minutes(plain(q.part("long"))), await _next_booking(q.auth, c["key"])
    if not more or not b:
        return _reply("De combien de temps ? Dites par exemple « Rallonge Nora de 30 minutes »." if b else f"{c['first_name']} n'a pas de rendez-vous à venir.")
    row = await q.tools._booking(q.auth, b["id"])
    now = int((row["ends_at"] - row["starts_at"]).total_seconds() // 60)
    new = now - more if re.match(r"(?:raccourcis|reduis)", q.said) else now + more
    if not 5 <= new <= 720:
        return _reply(f"Son rendez-vous dure {now} minutes : ce n'est pas possible.")
    end = row["starts_at"] + timedelta(minutes=new)
    if new > now and not await _fits(q.auth, q.t, str(row["resource_id"]), row["ends_at"], end):
        return _reply(f"Pas possible : juste après {c['first_name']}, il y a un autre rendez-vous, une pause ou la fermeture.", [_row("Voir la journée", "", f"/app/agenda?jour={row['starts_at'].astimezone(q.tz).date()}")])
    return {**_reply("Voici ce que je propose. Rien ne change tant que vous ne confirmez pas."), "actions": [await q.card("rallonger", {"id": str(b["id"]), "minutes": new}, f"{clients.fullname(c)}, {q.at(row)} : fin à {_h(end.astimezone(q.tz))} au lieu de {_h(row['ends_at'].astimezone(q.tz))}. Aucun message ne part.")]}


async def _soon(q: Ask) -> dict | None:
    """« Inès brushing dans une heure » : l'heure exacte se calcule, et la phrase devient un rendez-vous d'aujourd'hui."""
    from .assistant_local import _named_services
    m, c = q.m, (await q.client(q.part("who")))[0]
    if not c or not (m["verb"] or _named_services(q.raw, [q.part("who")], await q.tools.services(q.auth, q.t))[1]):
        return None
    n = int(m["n"]) if m["n"].isdigit() else NUMBERS.get(m["n"], 1)
    at = datetime.now(q.tz) + timedelta(minutes=n if m["unit"].startswith("m") else n * 60 + int(m["min"] or 0))
    at += timedelta(minutes=-at.minute % 15)
    if at.date() != q.today:
        return None
    what = q.raw[m.end("verb") if m["verb"] else 0:m.start("in")].strip() if len(q.raw) == len(q.said) else q.said[m.end("verb") if m["verb"] else 0:m.start("in")].strip()
    return await _again(q, f"Mets {what} aujourd'hui à {at:%H}h{at:%M}")


async def _unpaid(q: Ask) -> dict | None:
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    return {**_reply("Veanio ne suit pas les paiements de vos clients. Je peux l'écrire sur sa fiche, pour que vous le voyiez à sa prochaine visite."), "actions": [await q.card("client_note", {"id": c["key"], "text": f"{q.today:%d/%m/%Y} : reste à payer."}, f"Ajouter à la fiche de {clients.fullname(c)} : « {q.today:%d/%m/%Y} : reste à payer. »")], "context": {"client_id": c["key"]}}


async def _instead_of(q: Ask) -> dict | None:
    """« Mets Sophie Martin à la place de Rose demain » : la place de Rose se libère, puis Sophie la prend. Une mission en deux étapes, dans l'ordre."""
    new, problem = await q.client(q.part("a"))
    old, trouble = await q.client(q.part("b"))
    if not new or not old:
        return problem or trouble
    day = find_period(plain(q.part("rest")), q.today)[0]
    theirs = [b for b in await q.coming(day or q.today, day or q.today + timedelta(days=60)) if (b.get("client") or {}).get("key") == old["key"]]
    if not theirs:
        return _reply(f"{clients.fullname(old)} n'a pas de rendez-vous {day_name(day) if day else 'à venir'} : il n'y a pas de place à reprendre.")
    b, minutes = theirs[0], int((theirs[0]["ends_at"] - theirs[0]["starts_at"]).total_seconds() // 60)
    cards = [await q.tools.prepare_cancel(q.auth, q.t, str(b["id"])), await q.tools.prepare_booking(q.auth, q.t, str(b["service_id"]), str(b["resource_id"]), b["starts_at"].isoformat(), new["key"], minutes=minutes)]
    if any("erreur" in c for c in cards):
        return _reply(f"Ce rendez-vous de {clients.fullname(old)} ne peut plus être échangé.")
    return await _mission(q, cards, [old["key"], new["key"]], f"La place de {clients.fullname(old)} se libère, puis {clients.fullname(new)} la prend, avec la même prestation. Rien ne change tant que vous ne confirmez pas.")


async def _mission(q: Ask, cards: list[dict], people: list[str], text: str) -> dict:
    """Plusieurs changements qui dépendent l'un de l'autre : une seule carte, faits dans l'ordre, arrêt à la première difficulté."""
    from . import missions
    done = [{"key": f"e{k}", "said": c["resume"][:200], "action": {"id": c["action_id"], "summary": c["resume"][:500]}} for k, c in enumerate(cards)]
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        await missions.lots.need53(conn)
    m = await missions._create(q.auth, "enchainement", q.raw, "validation", [missions.step(p["key"], p["action"]["summary"]) for p in done], {"parts": done}, people)
    return {**_reply(text), "actions": [missions.card(m)]}


async def _shift_day(q: Ask) -> dict | None:
    """« Décale tous mes rendez-vous de demain d'une heure » : du dernier au premier, pour que chacun trouve sa place libre."""
    a, b, label = find_period(re.sub(LONG, " ", q.said), q.today)
    a, minutes = a or q.today, _minutes(plain(q.part("long")))
    if (b and b != a) or not minutes:
        return _reply("De combien, et quel jour ? Dites par exemple « Décale ma journée de demain de 30 minutes ».")
    back = bool(re.search(r"\bavance|\bplus tot\b", q.said))
    rows = await q.coming(a, a)
    if not rows:
        return _reply(f"Aucun rendez-vous à décaler {label or 'aujourd’hui'}.")
    if len(rows) > 12:
        return _reply(f"{len(rows)} rendez-vous d'un coup, c'est trop pour une seule carte. Dites le nom d'une personne à la fois.", [_row("Voir la journée", "", f"/app/agenda?jour={a}")])
    cards, stuck = [], []
    for x in rows if back else rows[::-1]:
        res = await q.tools.prepare_move(q.auth, q.t, str(x["id"]), (x["starts_at"] + timedelta(minutes=-minutes if back else minutes)).isoformat())
        cards.append(res) if res.get("action_id") else stuck.append(f"{q.name(x)} ({_h(x['starts_at'].astimezone(q.tz))})")
    if stuck:   # une journée décalée à moitié serait pire que rien
        return _reply(f"Je ne peux pas tout décaler {label or 'aujourd’hui'} : hors de vos horaires pour {_list(stuck)}. Changez ce rendez-vous d'abord, ou prévenez d'un retard.", [_row("Voir la journée", "", f"/app/agenda?jour={a}")], ask=[f"Je suis en retard de {minutes} minutes, préviens tout le monde"] if a == q.today else [])
    if len(cards) == 1:
        return {**_reply("Voici ce que je propose. La place sera vérifiée quand vous confirmerez."), "actions": [{"id": cards[0]["action_id"], "summary": cards[0]["resume"]}]}
    return await _mission(q, cards, [], f"{len(cards)} rendez-vous {label or 'aujourd’hui'}, décalés l'un après l'autre. Rien ne change tant que vous ne confirmez pas.")


async def _gap(q: Ask) -> dict | None:
    """« Garde 30 minutes de trajet avant Nora » : un temps bloqué, collé à son rendez-vous."""
    from .assistant_local import _next_booking
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    minutes, b = _minutes(plain(q.part("long"))), await _next_booking(q.auth, c["key"])
    if not b or not minutes:
        return _reply(f"{c['first_name']} n'a pas de rendez-vous à venir." if not b else "Combien de minutes ?")
    row = await q.tools._booking(q.auth, b["id"])
    before = q.m["side"].startswith("avant")
    x, y = (row["starts_at"] - timedelta(minutes=minutes), row["starts_at"]) if before else (row["ends_at"], row["ends_at"] + timedelta(minutes=minutes))
    busy = [o for o in await q.coming(x.astimezone(q.tz).date(), x.astimezone(q.tz).date()) if o["resource_id"] == row["resource_id"] and o["starts_at"] < y and o["ends_at"] > x and str(o["id"]) != str(b["id"])]
    if busy:
        return _reply(f"Pas possible : {q.name(busy[0])} est à {_h(busy[0]['starts_at'].astimezone(q.tz))}, trop près de {c['first_name']}.", [_row("Voir la journée", "", f"/app/agenda?jour={x.astimezone(q.tz).date()}")])
    return {**_reply("Voici ce que je propose. Rien ne change tant que vous ne confirmez pas."), "context": {"client_id": c["key"]},
            "actions": [await q.card("fermer", {"resource_id": str(row["resource_id"]), "a": x.isoformat(), "b": y.isoformat()}, f"Garder {day_name(x.astimezone(q.tz).date())} de {_h(x.astimezone(q.tz))} à {_h(y.astimezone(q.tz))}, juste {'avant' if before else 'après'} {clients.fullname(c)}. Aucun client ne pourra réserver sur ce temps.")]}


async def _they_are_late(q: Ask) -> dict | None:
    """« Nora aura 20 minutes de retard » : son heure, et de quoi la décaler."""
    from .assistant_local import _next_booking
    c, _ = await q.client(q.part("who"))
    b = await _next_booking(q.auth, c["key"]) if c else None
    if not c or not b:
        return None
    row, n = await q.tools._booking(q.auth, b["id"]), _minutes(q.said)
    near = [x for x in await q.coming(row["starts_at"].astimezone(q.tz).date(), row["starts_at"].astimezone(q.tz).date()) if x["resource_id"] == row["resource_id"] and x["starts_at"] >= row["ends_at"]]
    after = f" Ensuite, {q.name(near[0])} est à {_h(near[0]['starts_at'].astimezone(q.tz))}." if near else ""
    return {**_reply(f"Le rendez-vous de {c['first_name']} est {q.at(row)}, jusqu'à {_h(row['ends_at'].astimezone(q.tz))}.{after} Voulez-vous le décaler ?", [_row(clients.fullname(c), "Sa fiche", f"/app/clients?fiche={c['key']}")],
                     ask=[f"Décale {c['first_name']} de {n or 15} minutes"]), "context": {"client_id": c["key"], "booking_id": str(b["id"])}}


async def _erase(q: Ask) -> dict | None:
    """« Supprime Karim » : annuler son rendez-vous et effacer sa fiche sont deux choses. On demande, on n'efface jamais ici."""
    from .assistant_local import _next_booking
    c, _ = await q.client(q.part("who"))
    if not c:
        return None
    b = await _next_booking(q.auth, c["key"])
    row = [_row(f"Effacer la fiche de {clients.fullname(c)}", "Sur sa fiche, tout en bas : c'est définitif", f"/app/clients?fiche={c['key']}")]
    return {**_reply("Annuler son rendez-vous, ou effacer sa fiche ? Une fiche s'efface à la main, jamais par moi." if b else "Une fiche s'efface à la main, jamais par moi : c'est définitif.", row, ask=[f"Annule {clients.fullname(c)}"] if b else []), "context": {"client_id": c["key"]}}


async def _remember(q: Ask) -> dict | None:
    """« La formule de Rose, c'est 7.3 + 20 vol » : sur sa fiche."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    text = f"{q.part('what')[0].upper()}{q.part('what')[1:]}{f' du {q.today:%d/%m/%Y}' if plain(q.part('what')) in ('formule', 'couleur', 'teinte') else ''} : {q.part('value')}"   # une formule change : la date dit laquelle est la dernière
    return {**_reply("Voici ce que je propose. Vous le retrouverez sur sa fiche et sur ses rendez-vous."), "actions": [await q.card("client_note", {"id": c["key"], "text": text}, f"Ajouter à la fiche de {clients.fullname(c)} : « {text} »")], "context": {"client_id": c["key"]}}


async def _bring(q: Ask) -> dict:
    return _reply("Oui : un fichier Excel ou CSV. Je vous montre le résultat avant d'ajouter qui que ce soit, et personne ne reçoit de message.", [_row("Choisir mon fichier", "Prénom, nom, téléphone, e-mail, note", "/app/clients?importer=1")]) if q.boss else _reply("L'import de clients est réservé au responsable de l'entreprise.")


async def _take_away(q: Ask) -> dict:
    return _reply("Votre classeur Excel contient vos clients, vos rendez-vous et vos prestations. Vous pouvez y joindre les photos et documents.", [_row("Télécharger mon classeur", "", "/app/profil")]) if q.auth.role == "owner" else _reply("Le téléchargement des données est réservé au propriétaire du compte.")


async def _send_page(q: Ask) -> dict | None:
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    from .assistant_local import write_to
    return {**await write_to(q.auth, q.t, q.tools, c, f"Bonjour {c['first_name']}, voici ma page pour prendre rendez-vous {chez(q.t['name'])} : {get_settings().public_base_url}/r/{q.t['slug']}"), "context": {"client_id": c["key"]}}


# Lues dans l'ordre, sur la demande sans accents. `None` en retour : la phrase continue son chemin vers les autres règles.
RULES: tuple[tuple[str, Any], ...] = (
    (rf"^(?P<verb>{POSE} )?(?P<who>{WHO}) (?!vient|veut|peut|sera|est |a |arrive|elle|il ).*?(?P<in>dans (?P<n>\d{{1,2}}|une|deux|trois|quatre) ?(?P<unit>h|heures?|min|minutes?) ?(?P<min>[0-5]\d)?)$", _soon),
    (rf"^(?P<verb>{POSE}) (?P<a>{WHO}) et (?P<b>{WHO}) (?={WHEN})(?P<rest>.+)$", _two),
    (rf"^(?P<verb>{POSE}) (?P<a>{WHO}) (?={WHEN})(?P<one>.*?\d ?h ?\d{{0,2}})(?:,| et| puis)+ (?:{POSE} )?(?P<b>{WHO}) (?={WHEN})(?P<two>.*?\d ?h ?\d{{0,2}})$", _two),
    (rf"\bremets? (?:lui |moi )?l'ancien(?:ne)? (?P<what>{'|'.join(OLD)})\b(?: (?:de |d')(?P<who>.+))?", _old_number),
    (r"^(?:(?:ah|oh|mince|zut|non|en fait|finalement|pardon)[ ,]+)*(?:remets?|remettre|retablis|recree)(?:[- ]moi)? (?:le (?:rendez[- ]?vous|rdv) (?:de |d'))?(?!la |le |les |l'|une? |ma |mon |mes )(?P<who>[a-z].*)$", _put_back),
    (r"^(?P<source>[a-z-]+) (?:est|a) (?:parti|quitte|demissionne|vire|licencie)\w*\b.*\b(?:donne|confie|transfere|passe|attribue) (?:tous )?(?:ses|les) (?:rendez[- ]?vous|rdvs?|clients?) a (?P<to>[a-z-]+(?: [a-z-]+)?)$", _hand_over),
    (r"^(?:donne|confie|transfere|passe|attribue|file) (?:le |la |les |tous les |son |ses )?(?:rendez[- ]?vous|rdvs?|clients?|cliente?s?) (?:de |d')(?P<source>.+) a (?P<to>[a-z-]+(?: [a-z-]+)?)$", _hand_over),
    (rf"^(?P<to>[a-z-]+) (?:remplace|remplacera|prend la place de|prend les (?:rendez[- ]?vous|rdvs?|clients?) (?:de|d')) ?(?P<source>[a-z-]+)(?: (?={WHEN}|cette|la semaine).*)?$", _hand_over),
    (r"\b(?:planning|agenda|programme|journee) (?:de |d')?(?:toute )?(?:l'|mon |notre )equipe\b|\bplanning de tout le monde\b|\bqui (?:fait quoi|travaille)\b", _everyone),
    (r"^(?:annule|annuler|supprime) (?:tous |toutes )?(?:mes |les )?(?:rendez[- ]?vous|rdvs?|clients?|clientes?) (?:de |du |d')(?:demain|aujourd'hui|apres[- ]demain|(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?: \d{1,2})?)$|^annule (?:tout|toute la journee) (?:demain|aujourd'hui|de demain|d'aujourd'hui)$", _whole_day),
    (r"^(?:je (?:suis|sui|serai|vais etre)|chuis) (?:trop |tres )?(?:malade|empeche\w*|coince\w*|clou\w* au lit)(?: (?:demain|aujourd'hui|ce matin|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche).*)?$", _whole_day),
    (r"^(?P<a>[a-z-]+) et (?P<b>[a-z-]+) (?:sont|seront|partent) (?P<state>(?:en conges?|en vacances|absente?s?|malades?|indisponibles?)\b.*)$", _both_away),
    (r"^(?P<who>[a-z-]+) (?:reprend(?:ra)?|revient|reviendra|est de retour|sera de retour)(?: le travail)? (?P<when>.+)$", _comes_back),
    (r"^(?P<who>[a-z-]+) (?:ne )?(?P<what>(?:travaille|bosse|vient) (?:plus|pas) (?:le|les) .+|a fait .*(?:\bheures?|\d ?h) ?(?:\d\d )?(?:de plus|en plus|sup\w*|de moins).*)$", _hours_change),
    (r"^(?:et )?qui (?:peut |pourrait |va )?(?:la|le) remplacer?$|^(?:et )?par qui (?:la|le) remplacer$", _who_replaces),
    (r"\b(?:je (?:suis|serai|vais etre)|j'ai|je sui)\b.*\b(?:malade|absente?|empeche\w*|en retard|du retard)\b.*\b(?:previens?|prevenir|avertis?|dis[- ]le)\b.*\b(?:tout le monde|tous|toutes|(?:mes|les) client\w*)\b|\b(?:previens|avertis|ecris a|dis a) (?:toutes? |tous )?(?:mes |les )client\w* .*\bque je (?:suis|serai) (?:malade|absente?|empeche\w*|en retard)", _whole_day),
    (r"\b(?:je (?:suis|serai|vais etre)|j'ai|j'aurai)\b.*\b(?:en retard|du retard|de retard)\b.*\b(?:previens?|avertis?|dis[- ]le a)[- ](?P<who>(?!la\b|le\b|les\b|lui\b|moi\b)[a-z-]+(?: [a-z-]+)?)$", _late_for),
    (rf"\b(?:n'|ne |arrete d'|arrete de |plus (?:de|d')|coupe|stoppe|supprime|desactive|remets|reactive|active)\b.*\b(?:demandes? d'avis|demander (?:un |des |d')?avis|rappels?(?: automatiques?| la veille)?)\b(?!.*\bappels?\b)|\b(?:n'envoie|n'envoies|ne lui envoie|arrete d'envoyer)\b.*\b(?:rien|{MESSAGE}s?)\b|^(?:ne )?(?:previens|previens) pas (?!que\b).+|^ne (?:la |le )?previens (?:pas|plus) .+", _stop_auto),
    (rf"\b(?:est[- ]ce que |il a |elle a )?(?P<who>[a-z-]+(?: (?:le |la )?[a-z-]+)?) (?:a|as)(?:[- ]t[- ](?:il|elle))? (?:bien |deja )?(?:recu|eu|lu|vu) (?:mon |le |son |ma |sa |un |notre )?(?P<kind>{MESSAGE})s?\b", _received),
    (r"^(?:envoie|demande)(?:[- ](?:lui|moi))? (?:une |un |sa )?(?P<kind>demande d'avis|avis) a (?P<who>.+)$", _received),
    (r"", _trust),
    (r"\b(?:prochain|premier|1er) (?:creneau|trou|moment libre)\b|\b(?:prochaine|premiere) (?:place|heure libre|dispo\w*)\b|\ble plus tot possible\b(?=.*\bpour une?\b)", _next_slot),
    (r"^(?:quand|c'(?:est|etait) quand|a quand remonte|depuis quand).*\b(?:vu|recu|venue?|passee?|visite)\b.*?(?P<who>[a-z-]+(?: [a-z-]+)?)?,? (?:la |pour la )?derniere (?:fois|visite)(?: (?:de |d')(?P<x>.+))?$", _last_seen),
    (r"^combien (?:vaut|coute|fait|rapporte|me rapporte) (?:le |son )?(?:rendez[- ]?vous|rdv|visite|passage) (?:de |d')(?P<who>.+)$", _worth),
    (r"^combien (?:vaut|vaudra|fait|fera|rapporte|va rapporter|me rapporte) (?:la |ma )?(?:journee|semaine)\b.*$|^combien (?:je (?:fais|vais faire|ferai)|ca (?:fait|fera)) (?:demain|cette semaine|la semaine prochaine|aujourd'hui)$", _planned),
    (r"^(?:c'est |il y a |j'ai )?(?:combien|quoi)\b.*\b(?:de prevu|prevus?)\b|^qu'est[- ]ce (?:que j'ai|qui est) (?:de )?prevu\b", _planned),
    (r"\bcombien de temps (?:dure|dur|prend|faut[- ]il pour|il faut pour|pour)\b(?! .*\b(?:entre|reste)\b)|\bquelle (?:est la )?duree (?:de |d'|du |a |pour )", _how_long),
    (rf"^(?:r?ajoute|mets|compte|prevois)(?:[- ]moi)? (?P<long>{LONG}) (?:de plus |en plus )?(?:a|au|sur|pour)(?: l[ae'])? ?(?:rendez[- ]?vous |rdv |menage |visite |seance |chantier |cours |soin )?(?:de |d'|du )?(?P<who>[a-z-]+(?: [a-z-]+)?)(?: (?:samedi|dimanche|lundi|mardi|mercredi|jeudi|vendredi|demain).*)?$", _stretch),
    (rf"^(?:r?allonge|prolonge|raccourcis|reduis) (?:le (?:rendez[- ]?vous|rdv) (?:de |d'))?(?P<who>[a-z-]+(?: [a-z-]+)?) (?:de |d')(?P<long>{LONG})$", _stretch),
    (rf"^(?P<verb>{POSE}) (?P<a>{WHO}) (?:a|en) (?:la )?place de (?P<b>{WHO})(?: (?P<rest>(?={WHEN}).*))?$", _instead_of),
    (rf"^(?:decale|repousse|recule|avance|deplace) (?:tous (?:mes|les) (?:rendez[- ]?vous|rdvs?)|toute? (?:ma |la )?journee|ma journee|mes rendez[- ]?vous|tout)\b.*?\b(?:de |d')(?P<long>{LONG})(?: plus (?:tard|tot))?(?:[ ,]+(?:j'ai|je suis|car|parce|suis|c'est|on a)\b.*)?$", _shift_day),
    (rf"^(?:ajoute|garde|bloque|mets|prevois|laisse|reserve)(?:[- ]moi)? (?P<long>{LONG}) (?:de (?:trajet|route|pause|battement|preparation|menage|marge)|libres?)? ?(?P<side>avant|apres) (?:le (?:rendez[- ]?vous|rdv) (?:de |d'))?(?P<who>[a-z-]+(?: [a-z-]+)?)$", _gap),
    (r"^(?P<who>(?!je\b|j')[a-z-]+(?: [a-z-]+)?) (?:arrive(?:ra)?|sera|aura|a|est|va (?:arriver|etre|avoir))\b.*\bretard\b(?!.*\b(?:pay\w*|pai\w*|regle\w*|facture))", _they_are_late),
    (r"^(?:supprime|efface|vire|enleve)(?:[- ]moi)? (?:la fiche (?:de |d'))?(?P<who>(?!la\b|le\b|les\b|l'|mon\b|ma\b|mes\b|tout|ca\b)[a-z-]+(?: [a-z-]+)?)$", _erase),
    (r"^(?:la |le |sa |son )(?P<what>formule|couleur|teinte|taille|pointure|code|digicode|marque|modele|plaque|preference)(?: (?:de |d')(?P<who>[a-z-]+(?: [a-z-]+)?)),? (?:c'est|est|:) (?P<value>.+)$", _remember),
    (r"^(?:importe|importer|recupere|recuperer|charge|je veux importer|comment importer|(?:est[- ]ce que )?(?:je peux|tu peux|on peut) importer)\b.*\b(?:clients?|clientes?|contacts?|fichier|liste|repertoire|excel|csv)\b", _bring),
    (r"^(?:exporte|exporter|telecharge|telecharger|sors|sauvegarde|je veux (?:exporter|telecharger|recuperer)|donne(?:[- ]moi)?)\b.*\b(?:clients?|clientes?|donnees|rendez[- ]?vous|tout|classeur)\b.*\b(?:excel|fichier|tableau|csv|classeur|ordinateur)\b|^(?:exporte|exporter|telecharge|telecharger) (?:tout|mes |mon |toutes )", _take_away),
    (r"^(?:envoie|envoyer|partage|donne)(?:[- ]lui)? (?:le |mon |ma |l'adresse de ma )?(?:page|site|lien)(?: (?:de |d')(?:resa|reservation|ma page|rendez[- ]?vous|rdv))? a (?P<who>.+)$", _send_page),
)
_COMPILED = [(re.compile(rule) if rule else None, fn) for rule, fn in RULES]
_NEW_SERVICE = re.compile(r"(?i)^(?:r?ajoute[rz]?|cr[ée]e[rz]?|mets)(?:[- ]moi)? (.+?) (?:dans|[àa]|parmi) (?:mes|la liste (?:de|des)(?: mes)?|les) prestations?$")
_NOT_HER = re.compile(r"(?i)^(.*?)\b([A-ZÀ-Ý][\w'-]+) ([A-ZÀ-Ý][\w'-]+)\b(.*?)[, ]+(?:non|nan|euh|pardon)[, ]+(?:pas )?\3[, ]+(?:mais |c'est |plut[ôo]t )?([A-ZÀ-Ý][\w'-]+(?: [A-ZÀ-Ý][\w'-]+)?)$")
_ONLY = re.compile(r"(?i)^(.*?)\bje (?:ne )?(?:bosse|travaille|suis (?:l[àa]|dispo\w*)|serai (?:l[àa]|dispo\w*)) que (?:l['’ ]?(apr[èe]s[- ]midi|matin(?:[ée]e)?)|le (matin|soir)|la (matin[ée]e))\b(.*)$")
_CANNOT_FIND = re.compile(r"(?i)^(.+? (?:peut|pourra|vient|viendra) (?:plus|pas)(?: (?:venir|l[àa]))?(?: .+?)?)[, ]+(?:et )?(?:trouve|cherche|propose)[- ](?:lui|la|le)(?: une?| un autre| une autre| autre).*$")
_PERSON = re.compile(r"(?i)^(?:un[e]? )?nouve(?:l|au|lle) (?:acqu[ée]reur|acheteu[rs]e?|vendeu[rs]e?|locataire|propri[ée]taire|patiente?|[ée]l[èe]ve|adh[ée]rente?|prospect|famille|maman|papa|parent|h[ôo]te|invit[ée]e?)\b")
_LATER = re.compile(rf"^(?:(?:non|plutot|finalement|ou|et si|mets|mets[- ](?:la|le)|disons)[ ,]+)*(?:(?P<n>une demi|un quart d'|{'|'.join(NUMBERS)}|\d{{1,2}})[- ]?(?P<unit>heures?|h|minutes?|min)?(?P<half> et demie)? )?plus (?P<way>tard|tot)$")


def rewrite(raw: str, today: date, ctx: dict) -> str:
    """Les tournures qui veulent dire la même chose qu'une demande déjà comprise."""
    said = plain(raw.strip(" .!?"))
    base = ctx.get("asked") or (ctx["times"][0] if len(ctx.get("times") or []) == 1 else None)
    if (m := _LATER.match(said)) and ctx.get("intent") in ("rdv", "deplacer") and ctx.get("day") and base:   # « une heure plus tard », juste après une carte ou une heure refusée
        n, unit = m["n"], m["unit"] or ""
        minutes = 30 if n == "une demi" or not n else 15 if n and n.startswith("un quart") else (int(n) if n.isdigit() else NUMBERS[n]) * (1 if unit.startswith("min") else 60)
        minutes += 30 if m["half"] else 0
        at = datetime.combine(today, time.fromisoformat(base)) + timedelta(minutes=minutes if m["way"] == "tard" else -minutes)
        return f"plutôt à {at:%H}h{at:%M}" if at.date() == today else raw
    raw = _PERSON.sub("Nouveau client", raw)
    raw = re.sub(r"(?i)\b(?:non|nan|euh non)[ ,]+(?:attends?|attendez|en fait|finalement|pardon)[ ,]+(?=plut[ôo]t\b)", "ah non ", raw)   # « non attends plutôt vendredi 8 à 11h » : seule la correction compte
    if m := re.match(r"(?i)^annule(?:r|z)? (?:le (?:rendez[- ]?vous|rdv) (?:de |d['’]))?(.+?) et (?:re)?(?:mets|met|place|cale)[- ](?:la|le|l['’])[ -]?(.+)$", raw.strip(" .!?")):   # « annule Nora lundi et mets-la jeudi 14 à la même heure » : un déplacement, pas un second rendez-vous
        w = understand(m[1], today)
        if w.names and find_period(plain(m[2]), today)[0]:
            old = f" de {day_name(w.day)}" if w.day and w.day == w.until else ""
            to = re.sub(r"(?i)[ ,]*(?:[àa] (?:la )?|au )?m[êe]me heure", "", m[2])
            new = find_period(plain(to), today)[0]
            at = re.search(r"(?i)\b\d{1,2} ?h ?(?:[0-5]\d)?\b", to)
            return f"Déplace {' '.join(w.names)}{old} à {day_name(new)}" + (f" à {at[0]}" if at else " à la même heure" if re.search(r"(?i)m[êe]me heure", m[2]) else "")
    if m := re.match(rf"(?i)^((?:d[ée]cale|d[ée]place|repousse|avance|reporte|bouge)\b.*?)[ ,]+(?:(?:ah |euh )?non|en fait|enfin|pardon)[ ,]+plut[ôo]t (?:au |[àa] |le )?((?:{'|'.join(DAYS)}|demain|le \d|\d{{1,2}}[/ ]).*)$", raw.strip(" .!?")):   # « déplace Nora de mardi à jeudi, ah non plutôt vendredi à 11h »
        head = re.sub(rf"(?i)[ ,]+(?:[àa]|au|pour)(?: le)? (?:{'|'.join(DAYS)}|demain|\d{{1,2}}(?:/| [a-z])).*$", "", m[1])
        return f"{head} à {m[2]}"
    if m := re.match(r"(?i)^((?:annule|supprime|enl[èe]ve|retire|d[ée]cale|d[ée]place|repousse|avance|reporte)\b[^,]{4,}?)(?:[ ,]+(?:car|parce qu|vu qu|puisqu)|,? *,[ ]*(?:elle|il|ils|elles|on|c['’]est|sa|son|leur) )(.*)$", raw.strip(" .!?")):   # « annule Rose demain, elle a vendu avec quelqu'un d'autre » : la raison n'est pas un nom
        if not re.search(r"(?i)\b(?:mets|met|dis|pr[ée]viens|[ée]cris|note|rappelle|envoie|place|plut[ôo]t|veut|pr[ée]f[èe]re|\d{1,2} ?h)\b", m[2]):
            raw = m[1]
    raw = re.sub(r"(?i)(\b\d{1,2} ?h ?(?:[0-5]\d)?)[ ,]+([1-5] ?h ?[0-5]\d|\d{2,3} ?min(?:utes)?)$", r"\1 pendant \2", raw.strip()) if re.search(r"(?i)\b(?:mets|rdv|rendez|cale|place|prends|note|r[ée]serve|visite|avec|pour|chez)\b", raw) else raw   # « à 11h, 1h30 » : la durée
    if m := re.match(r"(?i)^(?:annule )?(.+?) (?:annule )?(?:non|ah non|euh non)[ ,]+(?:attends?[ ,]+|finalement[ ,]+)*(?:d[ée]cale|d[ée]place|mets|remets)[- ]l[ae] (?:plut[ôo]t )?(.+)$", raw.strip(" .!?")):   # « Sophie annule, non attends, décale-la plutôt à mardi »
        if "annule" in said:
            return f"Décale {re.sub(r'(?i) annule$', '', m[1])} {m[2]}"
    if m := re.match(r"(?i)^(.+?) (?:a chang[ée] de (?:num[ée]ro|t[ée]l[ée]phone|portable)|a un nouveau (?:num[ée]ro|t[ée]l[ée]phone|portable))[ ,:]+(?:c['’ ]?est |le |maintenant )*(0\d[\d .]+)$", raw.strip(" .!?")):
        return f"Le numéro de {m[1]} est {m[2]}"
    if m := re.match(r"(?i)^(.+?) (?:a chang[ée] d['’ ](?:adresse )?(?:e-?)?mail|a un nouveau mail)[ ,:]+(?:c['’ ]?est )?(\S+@\S+)$", raw.strip(" .!?")):
        return f"Le mail de {m[1]} est {m[2]}"
    if m := re.match(r"(?i)^rappelle[- ]?moi (?!(?:de |d['’]|dans ))(?=[^,]*$)(.{2,34}?) (?:de |d['’])(.{4,})$", raw.strip(" .!?")):   # « rappelle-moi demain 8h de commander les disques »
        when = re.sub(r"(?i)(?<![àa] )\b(\d{1,2} ?h(?:[0-5]\d)?)\b", r"à \1", re.sub(r"(?i)\b[àa] (?=\d{1,2} ?h)", "", m[1]))
        if re.search(r"\d ?h|midi", when):
            return f"Rappelle-moi de {m[2]} {when}"
    if m := re.match(r"(?i)^(?:j['’ ]ai|on a) (?:utilis[ée]|consomm[ée]|fini|vid[ée]|sorti) (\d+|une?|deux|trois|quatre|cinq|six|dix) (.+)$", raw.strip(" .!?")):
        return f"Retire {m[1]} {re.sub(r'(?i) (?:du|au|en) stock$', '', m[2])} du stock"
    if re.search(r"\b(?:il (?:me |nous )?reste|j'ai|il y a) (?:quoi|encore quoi|des?) (?:comme )?(?:trous?|creneaux?|places?|dispos?)\b|\bqu'est[- ]ce qu'il (?:me )?reste comme (?:trous?|creneaux?|places?)\b", said):
        return "Mes créneaux libres" + (f" {day_name(d)}" if (d := find_period(said, today)[0]) else "")
    if re.match(r"(?:ferme|bloque)\b", said) and (m := re.search(r"\b(?:cet apres[- ]midi|ce matin|ce soir)\b", said)) and len(said) == len(raw.strip(" .!?")):
        raw = f"{raw[:m.start()]}aujourd'hui {m[0].split(' ', 1)[1].replace('apres', 'après')}{raw[m.end():]}"
    if re.match(r"(?:j'ai |on a |c'est |il y a )?combien (?:de |j'ai de |on a de )?(?:client\w*|personnes?|monde|passages?)\b", said) and find_period(said, today)[0]:
        raw = re.sub(r"(?i)\b(?:de |d')?(?:client\w*|personnes?|monde|passages?)\b", "de rendez-vous", raw, count=1)
    raw = re.sub(r"(?i)^(?:finalement|en fait|bon|ah|du coup)[ ,]+(?=je (?:ne )?(?:vais|passe|viens|irai)\b.*\b(?:pas|plus)\b)", "", raw)
    if m := re.match(r"^(.+?) c'est quoi (?:son|sa) (tel\w*|num\w*|mail|e-?mail|adresse)$", said):
        return f"numéro de {raw.strip(' .!?')[:len(m[1])]}" if m[2][0] in "tn" else f"fiche de {raw.strip(' .!?')[:len(m[1])]}"
    if m := _NEW_SERVICE.match(raw.strip(" .!?")):
        return f"Ajoute une prestation {m[1]}"
    if m := _NOT_HER.match(raw.strip(" .!?")):   # « mets Sophie Martin mercredi, non pas Martin, Le Goff »
        return f"{m[1]}{m[2]} {m[5]}{m[4]}"
    if (m := _ONLY.match(raw.strip(" .!?"))) and (day := next((x.strip(" ,") for x in (m[1], m[5]) if find_period(plain(x), today)[0]), None)):   # « mardi je bosse que l'après-midi » : le matin est fermé
        part = plain(m[2] or m[3] or m[4])
        return f"Ferme {day} {'le matin' if part.startswith('apres') else 'l’après-midi'}".replace("’", "'")
    if m := _CANNOT_FIND.match(raw.strip(" .!?")):
        w = understand(m[1], today)
        if w.names:
            return f"Déplace {' '.join(w.names)}" + (f" du {day_name(w.day)}" if w.day and w.day == w.until and w.day != today else "")
    return raw


def _all_rules() -> list[tuple[Any, Any]]:
    """Revenir en arrière d'abord, puis les carnets et ce qui reste à régler, les fiches et les chiffres, puis le reste."""
    global _EVERY
    if not _EVERY:
        from . import assistant_carnet, assistant_fiche, assistant_jour, assistant_precis, assistant_reprise
        _EVERY = [*((re.compile(r) if r else None, f) for r, f in (*assistant_reprise.RULES, *assistant_precis.RULES, *assistant_carnet.RULES, *assistant_jour.RULES, *assistant_fiche.RULES)), *_COMPILED, *((re.compile(r), f) for r, f in assistant_jour.LAST)]
    return _EVERY


_EVERY: list[tuple[Any, Any]] = []


async def answer(auth: Auth, t: dict, tools, raw: str, ctx: dict, today: date, client_id: str | None, told: bool = False) -> dict | None:
    """`told` : la phrase porte un message à transmettre ; seules les règles qui préviennent toute une journée la lisent."""
    q = Ask(auth, t, tools, raw, ctx, today, client_id)
    for rule, fn in _all_rules():
        if told and fn is not _whole_day and fn.__name__ != "_tell_day":
            continue
        q.m = rule.search(q.said) if rule else None
        if rule and not q.m:
            continue
        if out := await fn(q):
            return out
    return None


def warn_health(text: str) -> str:
    return " Attention : évitez les informations de santé dans les notes. La loi les protège davantage, et la personne peut demander à les lire." if HEALTH.search(plain(text)) else ""


async def run_messages(auth: Auth, p: dict) -> str:
    """Les cartes « couper un envoi », après l'accord."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if p["do"] == "envois_auto":
            await outbox.set_auto(conn, auth.tenant_id, reminder=p.get("reminder"), review=p.get("review"))
        elif p["do"] == "envois_client":
            await outbox.set_quiet(conn, auth.tenant_id, UUID(p["id"]), p["quiet"])
            return f"/app/clients?fiche={p['id']}"
        else:
            await outbox.stop_booking(conn, UUID(p["id"]))
            return f"/app/agenda?rdv={p['id']}"
    return "/app/envois"
