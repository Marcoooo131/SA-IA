"""Les phrases où se tromper coûte cher, lues avant toutes les autres : qui vient sur un rendez-vous, qui est libre, quelle heure
remplace laquelle. Règle commune : la personne nommée passe avant celle dont on parlait, et une question ne prépare jamais de carte."""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID

from ..db import fetch_all, fetch_one, tx
from . import agenda, clients, lots, renforts
from .assistant_carnet import CARD, EUR, NAME, SAME, about
from .assistant_jour import DAY, DAYS_RE, named
from .assistant_suite import POSE, Ask, _again, _h, _list, _minutes, _reply, _row, _s
from .understand import DAYS, MONTHS, NUMBERS, day_name, find_period, find_time, plain, understand

H = r"(?:\d{1,2} ?h(?:[0-5]\d)?|midi)"
NOBODY = r"(?!(?:je|j'|tu|on|il|elle|elles|ils|qui|quoi|quand|combien|tout|toute|tous|mes|mon|ma|le|la|les|un|une|des|ce|cette|personne|ferme|ouvre|bloque|demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b)"
WHO = rf"(?P<who>{NOBODY}{NAME}?)"
CREW = r"(?P<crew>[a-z-]+(?:(?:, | et |, et )[a-z-]+)*)"
RDV = r"(?:rdv|rendez[- ]?vous)"
WORK = rf"(?:{RDV}|menages?|chantier|demenagement|intervention|garde|visite|prestation|cours|seance|travaux|nettoyage|coupe|soin|vidange|reparation)"
WHENCE = rf"(?:(?:de |du |d'|le |pour )?(?P<d>{DAY}))"


async def known(q: Ask, key: str) -> dict | None:
    c = await q.tools._client(q.auth, str(key))
    return {**c, "key": str(key)} if c else None


async def on_day(q: Ask, said: str, day: date | None) -> tuple[dict | None, dict | None]:
    """Le client nommé. Deux Sophie, mais une seule ce jour-là : c'est elle."""
    c, problem = await q.client(said)
    if not c and problem and day:
        want = set(plain(said).split())
        there = {(b.get("client") or {}).get("key") for b in await q.coming(day, day) if want <= set(plain(q.name(b)).split())} - {None}
        if len(there) == 1:
            return await known(q, there.pop()), None
    return c, problem


async def _visit(q: Ask, c: dict, day: date | None) -> dict | None:
    """Son rendez-vous à venir : celui du jour dit, sinon le prochain."""
    rows = [b for b in await q.coming(day or q.today, day or q.today + timedelta(days=44)) if (b.get("client") or {}).get("key") == c["key"]]
    return rows[0] if rows else None


# ----------------------------------------------------------------------------- à plusieurs sur un rendez-vous

async def _people(q: Ask, said: str) -> list[dict] | None:
    """Des prénoms de l'équipe, et rien d'autre."""
    out = [await q.someone(x) for x in re.split(r",? et |, ", plain(said)) if x]
    return out if out and all(p and p["is_active"] for p in out) else None


async def _join(q: Ask) -> dict | None:
    """« Ajoute Sylvie au ménage de Sophie samedi », « elles y vont à deux, Christine et Martine », « enlève Hugo du rendez-vous de Paul »."""
    crew = await _people(q, q.part("crew"))
    if not crew:
        return None
    day = find_period(q.said, q.today)[0]
    whose = q.part("who") if q.m.groupdict().get("who") else ""
    c, problem = await on_day(q, whose, day) if whose else (await known(q, q.ctx["client_id"]) if q.ctx.get("client_id") else None, None)
    if not c:
        return problem or _reply("Pour quel client ? Dites son prénom et le jour.")
    b = await _visit(q, c, day)
    ctx = {"client_id": c["key"]}
    if not b:
        return _reply(f"{clients.fullname(c)} n'a pas de rendez-vous {day_name(day) if day else 'à venir'}.", context=ctx)
    lead, have = str(b["resource_id"]), {str(p["id"]): p["name"] for p in b.get("people") or []}
    said = {str(p["id"]): p["name"] for p in crew}
    if q.m.re.groupindex.get("off") and q.m["off"]:
        if lead in said:
            return _reply(f"{said[lead]} tient ce rendez-vous. Pour mettre quelqu'un d'autre à sa place, dites « Donne le rendez-vous de {clients.fullname(c)} à », puis le prénom.", [_row("Voir le rendez-vous", "", f"/app/agenda?rdv={b['id']}")], context=ctx)
        new = {k: v for k, v in have.items() if k not in said}
        if new == have:
            return _reply(f"{_list(list(said.values()))} n'est pas sur ce rendez-vous : {b['resource_name']} y va{' avec ' + _list(list(have.values())) if have else ''}.", context=ctx)
    else:
        new = {**have, **{k: v for k, v in said.items() if k != lead}}
        if new == have:
            return _reply(f"C'est déjà prévu : {_list([b['resource_name'], *have.values()])}, {q.at(b)}.", [_row("Voir le rendez-vous", "", f"/app/agenda?rdv={b['id']}")], context=ctx)
        async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
            if not await lots.ready55(conn):
                return _reply("Cette fonction arrive avec la prochaine mise à jour de Veanio.")
            why = await renforts.conflict(conn, [UUID(k) for k in new if k not in have], b["starts_at"], b["ends_at"], b["id"])
        if why:
            return _reply(f"{why} Rien n'est changé.", [_row("Voir la journée", "", f"/app/agenda?jour={b['starts_at'].astimezone(q.tz).date()}")], context=ctx)
    names = [b["resource_name"], *new.values()]
    return {**_reply(CARD, context=ctx), "actions": [await q.card("equipe_rdv", {"id": str(b["id"]), "people": sorted(new)},
            f"Rendez-vous de {clients.fullname(c)}, {q.at(b)} : {_list(names)}{'' if len(names) > 1 else ', sans renfort'}. L'agenda de chacun est pris sur ce temps. Aucun message ne part.")]}


def goes(b: dict, person: Any) -> bool:
    """Cette personne est sur ce rendez-vous, qu'elle le tienne ou qu'elle vienne en renfort."""
    return str(b["resource_id"]) == str(person) or any(str(p["id"]) == str(person) for p in b.get("people") or [])


# ----------------------------------------------------------------------------- qui est là, combien d'heures

async def _free_at(q: Ask) -> dict | None:
    """« Est-ce que Kevin est dispo demain à 14h ? » : une réponse, jamais une carte."""
    p, at = await q.someone(q.part("who")), find_time(q.said)
    if not p or not at:
        return None
    day = find_period(q.said, q.today)[0] or q.today
    a = datetime.combine(day, at, q.tz)
    z, first, when = a + timedelta(minutes=30), p["name"].split()[0], f"{day_name(day)} à {_h(at)}"
    see = [_row("Voir sa journée", "", f"/app/agenda?jour={day}")]
    held = next((b for b in (await agenda.agenda(day, day, q.auth))["bookings"] if b["status"] in ("confirmed", "held") and not b.get("external") and goes(b, p["id"]) and b["starts_at"] < z and b["ends_at"] > a), None)
    if held:
        s, e = held["starts_at"].astimezone(q.tz), held["ends_at"].astimezone(q.tz)
        return _reply(f"Non, {first} est pris{'e' if first.lower()[-1:] in 'ae' else ''} {when} : {q.name(held)}, {held['service_name']}, de {_h(s)} à {_h(e)}.", see, context={})
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        why = await agenda._outside(conn, await agenda._tenant(conn, q.auth), p["id"], a, z)
    if why:
        return _reply(f"Non, {first} ne travaille pas {when}." if why.code == "outside_hours" else f"Non, {first} n'est pas libre {when} : {why.message[:1].lower()}{why.message[1:]}", see, context={})
    later = min((b["starts_at"] for b in await q.coming(day, day) if goes(b, p["id"]) and b["starts_at"] >= z), default=None)
    return _reply(f"Oui, {first} est libre {when}{f', jusqu’à {_h(later.astimezone(q.tz))}' if later else ''}.".replace("’", "'"), see, context={})


async def _hours_of(q: Ask) -> dict | None:
    """« Les heures de Christine en janvier » : le temps de ses rendez-vous, renforts compris."""
    from .assistant_site import span
    p = await q.someone(q.part("who") if q.m["who"] else q.part("w2"))
    if not p:
        return None
    if not q.boss and not await q.rows("SELECT 1 FROM resource WHERE id = :r AND user_id = :u", r=p["id"], u=q.auth.user_id):
        return _reply("Les heures d'un collègue sont réservées au responsable.")
    a, b, *_ = find_period(q.said, q.today)
    a, b = (a, b or a) if a else (span(q.said, q.today) or (q.today - timedelta(days=q.today.weekday()), q.today + timedelta(days=6 - q.today.weekday())))
    rows, step = [], a
    while step <= b and (step - a).days < 100:   # l'agenda se lit par tranches
        rows += [x for x in (await agenda.agenda(step, min(b, step + timedelta(days=30)), q.auth))["bookings"] if x["status"] in ("confirmed", "completed") and not x.get("external") and goes(x, p["id"])]
        step += timedelta(days=31)
    rows = list({str(x["id"]): x for x in rows}.values())
    long = lambda xs: (lambda m: f"{m // 60} h{f' {m % 60:02d}' if m % 60 else ''}")(round(sum((x["ends_at"] - x["starts_at"]).total_seconds() for x in xs) / 60))   # noqa: E731
    label = f"du {a:%d/%m/%Y} au {b:%d/%m/%Y}" if a != b else day_name(a)
    if not rows:
        return _reply(f"Aucune heure pour {p['name']}, {label}.", context={})
    now = datetime.now(timezone.utc)
    done = [x for x in rows if x["ends_at"] <= now]
    weeks: dict[date, list[dict]] = {}
    for x in sorted(rows, key=lambda x: x["starts_at"]):
        d = x["starts_at"].astimezone(q.tz).date()
        weeks.setdefault(d - timedelta(days=d.weekday()), []).append(x)
    return _reply(f"{p['name']} : {long(rows)} de rendez-vous {label}, pour {len(rows)} rendez-vous." + (f" Dont {long(done)} déjà faites." if done and len(done) < len(rows) else "") + " Le trajet n'est pas compté.",
                  [_row(f"Semaine du {w:%d/%m}", f"{long(xs)}, {len(xs)} rendez-vous", f"/app/agenda?jour={w}") for w, xs in weeks.items()][:6] if len(weeks) > 1 else [_row("Voir l'agenda", "", f"/app/agenda?jour={a}")], context={})


async def _day_off(q: Ask) -> dict | None:
    """« Fatima ne travaille plus le mercredi » : ses horaires de chaque semaine, pas son départ."""
    from . import settings_api
    p = await q.someone(q.part("who"))
    if not p:
        return None
    if not q.boss:
        return _reply("Les horaires de l'équipe se règlent par le responsable.")
    days = sorted({DAYS.index(d) + 1 for d in re.findall(SAME, q.m["days"])})
    rules = next((r["rules"] for r in await settings_api.list_resources(q.auth) if str(r["id"]) == str(p["id"])), [])
    word = _list([f"le {DAYS[d - 1]}" for d in days])
    if "a" in q.m.re.groupindex:
        a, b = (time(int(x[1]) % 24, int(x[2] or 0)) for x in (re.match(r"(\d{1,2}) ?h ?([0-5]\d)?", q.m[g].replace("midi", "12h")) for g in ("a", "b")))
        if a >= b:
            return _reply("De quelle heure à quelle heure ?")
        return {**_reply(CARD), "actions": [await q.card("jour_travail", {"id": str(p["id"]), "days": days, "a": f"{a:%H:%M}", "b": f"{b:%H:%M}"}, f"{p['name']} travaille {word}, de {_h(a)} à {_h(b)}, chaque semaine.")]}
    if not any(x["weekday"] in days for x in rules):
        return _reply(f"{p['name']} ne travaille déjà pas {word}.", [_row("Ses horaires", "", "/app/employes")])
    left = [b for b in await q.coming(q.today, q.today + timedelta(days=44)) if goes(b, p["id"]) and b["starts_at"].astimezone(q.tz).isoweekday() in days]
    text = CARD + (f" {len(left)} rendez-vous déjà pris ce jour-là reste{'nt' if len(left) > 1 else ''} en place : à déplacer ou à confier." if left else "")
    return {**_reply(text, [_row(f"{q.name(b)}, {q.at(b)}", b["service_name"], f"/app/agenda?rdv={b['id']}") for b in left[:4]]), "actions": [await q.card("jour_repos", {"id": str(p["id"]), "days": days}, f"{p['name']} ne travaille plus {word}, chaque semaine. Personne ne pourra réserver avec cette personne ce jour-là.")]}


# ----------------------------------------------------------------------------- une heure, un prix, un retard

async def _instead_of(q: Ask) -> dict | None:
    """« Rose passe demain à 16h au lieu de 15h, dis-lui » : son rendez-vous de 15h change d'heure. Elle est prévenue par le déplacement."""
    day = find_period(q.m["d"] or q.m["d2"] or q.m["d3"] or "", q.today)[0]
    c, problem = await on_day(q, q.part("who"), day)
    if not c:
        return problem
    was, new = (find_time(f"a {q.m[g]}") for g in ("was", "new"))
    rows = [b for b in await q.coming(day or q.today, day or q.today + timedelta(days=44)) if (b.get("client") or {}).get("key") == c["key"]]
    b = next((b for b in rows if b["starts_at"].astimezone(q.tz).time() == was), None)
    if not b or not new:
        return _reply(f"{clients.fullname(c)} n'a pas de rendez-vous à {_h(was)}{' ' + day_name(day) if day else ''}." + (f" Le prochain : {q.at(rows[0])}." if rows else ""), context={"client_id": c["key"]})
    at = b["starts_at"].astimezone(q.tz)
    return await _move(q, c, b, datetime.combine(at.date(), new, q.tz))


async def _move(q: Ask, c: dict, b: dict, start: datetime, lead: str = "") -> dict:
    """Ce rendez-vous-là, à cette heure-là. La place est regardée avant de proposer."""
    long, quiet, ctx = b["ends_at"] - b["starts_at"], bool(re.search(r"\b(?:sans (?:la |le |lui |les )?(?:prevenir|dire|avertir|ecrire)|ne (?:la |le |lui )?(?:previens|dis|ecris) (?:pas|rien))\b", q.said)), {"client_id": c["key"]}
    if b["starts_at"] == start:
        return _reply(f"C'est déjà le cas : {clients.fullname(c)}, {q.at(b)}. Rien à changer.", [_row("Voir le rendez-vous", "", f"/app/agenda?rdv={b['id']}")], context=ctx)
    other = next((x for x in await q.coming(start.date(), start.date()) if x["id"] != b["id"] and goes(x, b["resource_id"]) and x["starts_at"] < start + long and x["ends_at"] > start), None)
    if other:
        return _reply(f"{day_name(start.date()).capitalize()} à {_h(start)}, {b['resource_name'].split()[0]} a déjà {q.name(other)}. Dites une autre heure.", context=ctx)
    res = await q.tools.prepare_move(q.auth, q.t, str(b["id"]), start.isoformat(), notify=not quiet)
    if res.get("erreur"):
        return _reply(res["erreur"], context=ctx)
    return {**_reply(lead or "Voici ce que je propose. La place sera vérifiée quand vous confirmerez.", context={**ctx, "intent": "deplacer", "booking_id": str(b["id"]), "day": start.date().isoformat(), "times": [f"{start:%H:%M}"], "card": True}),
            "actions": [{"id": res["action_id"], "summary": res["resume"]}]}


async def _tell_moved(q: Ask) -> dict | None:
    """« Dis à Nora que son brushing de mardi est décalé à 16h » : s'il n'a pas encore bougé dans l'agenda, il bouge, et elle est prévenue."""
    day = find_period(q.m["d"] or "", q.today)[0]
    c, problem = await on_day(q, q.part("who"), day)
    b = await _visit(q, c, day) if c else None
    if not b:
        return problem
    to = plain(q.part("to"))
    at, new = b["starts_at"].astimezone(q.tz), find_time(to)
    d = find_period(re.sub(rf"\b{H}\b", "", to), q.today)[0] or at.date()
    if not new and d == at.date():
        return None
    start = datetime.combine(d, new or at.time(), q.tz)
    if start == at:   # déjà déplacé : il ne reste qu'à l'écrire
        return None
    first = c["first_name"]
    return await _move(q, c, b, start, f"Dans l'agenda, {first} est encore {day_name(at.date())} à {_h(at)}. Cette carte déplace son rendez-vous{', et lui écrit la nouvelle heure' if c.get('email') else ''}.")


async def _its_price(q: Ask) -> dict | None:
    """« Mets le brushing de Nora de demain 9h à 35 € », « le prix du rendez-vous de Sophie du 4 est de 90 € » : le prix de ce rendez-vous-là, jamais une nouvelle heure."""
    from .assistant_carnet import _price
    c, _ = await on_day(q, q.part("who"), find_period(q.said, q.today)[0])
    if not c or not await about(q, c):
        return None
    q.m = re.search(rf"(?P<who>{re.escape(q.m['who'])}).*?{EUR}$", q.said)
    q.client_id, q.ctx = c["key"], {}
    return await _price(q) if q.m else None


async def _bare_prices(q: Ask) -> dict | None:
    """« Brushing 28 euros », « la couleur c'est 65 et la coupe femme 42 € » : un prix par prestation nommée, une carte chacun."""
    from .assistant_local import _named_services
    known, asks = await q.tools.services(q.auth, q.t), []
    for x in re.split(r"[ ,]*(?:,| et | puis )[ ,]*", q.said):
        m = re.fullmatch(r"(?:la |le |les |l'|mon |ma )?([a-z][a-z' ()-]+?)[ :=]+(?:(?:c'est|c|est|a|passe|coute|maintenant|vaut)[ :]+)*(\d{1,4}(?:[.,]\d{1,2})?) ?(?:€|euros?|balles|e)?", x)
        named = _named_services(m[1], [], known) if m else ([], set(), False)
        if not m or not named[0] or len(re.findall(r"[a-z]{3,}", m[1])) > len(named[1]) + 2:
            return None
        if len(named[0]) > 1:
            return _reply(f"Quelle prestation pour « {m[1]} » ?", ask=[f"{s['nom']} {m[2]} €" for s in named[0][:4]])
        asks.append(f"Passe {named[0][0]['nom']} à {m[2]} €")
    outs = [await _again(q, x) for x in asks]
    if not outs or not all(x.get("actions") for x in outs):
        return next((x for x in outs if not x.get("actions")), None)
    return {**_reply("Voici ce que je propose" + (", une carte par prix" if len(outs) > 1 else "") + ". Rien ne change tant que vous ne confirmez pas.", context={}), "actions": [a for x in outs for a in x["actions"]]}


async def _new_then_when(q: Ask) -> dict | None:
    """« Nouveau client Momo Haddad 06…, case-le demain après-midi » : il ne manque que l'heure."""
    from .assistant_local import _slots
    day, m = find_period(q.said, q.today)[0], re.search(r"\b(matin|apres[- ]midi|soir)\b", q.said)
    known = await q.tools.services(q.auth, q.t)
    if not day or find_time(re.sub(r"(?:0|\+33)[\d .]{8,}", " ", q.said)) or not known["prestations"]:
        return None
    s = known["prestations"][0]
    hours = [h["time"] for x in await _slots(q.auth, s["id"], day, 1) for h in x["slots"]]
    lo, hi = {"matin": ("00", "12"), "soir": ("17", "24")}.get(m[1] if m else "", ("12", "24") if m else ("00", "24"))
    fit = [h for h in hours if lo <= h[:2] < hi][::2][:4] or hours[:4]
    if not fit:
        return _reply(f"Rien de libre {day_name(day)}. Un autre jour ?", context={"intent": "qui", "said": f"{q.part('head')} …"[:200]})
    ask = [_h(time.fromisoformat(h)) for h in fit]
    return _reply(f"À quelle heure, {day_name(day)} ? Il reste par exemple {_list(ask)}.", ask=ask, context={"intent": "qui", "said": f"{q.part('head')} le {day.day}/{day.month:02d} à …"[:200], "choices": ask})


async def _when_back(q: Ask) -> dict | None:
    """« Je rends sa voiture à Rose quand ? » : ce qui est noté dans les tâches, et son prochain rendez-vous."""
    c, problem = await q.client(q.part("who") or q.part("w2"))
    if not c:
        return problem
    name = clients.fullname(c)
    rows = await q.rows("SELECT title, due_on, due_at FROM veanio_task WHERE user_id = :u AND done_at IS NULL AND title ILIKE :n ORDER BY due_on NULLS LAST LIMIT 4", u=q.auth.user_id, n=f"%{name}%")
    b = await _visit(q, c, None)
    if not rows and not b:
        return _reply(f"Rien n'est noté pour {name}. Dites par exemple « {c['first_name']} récupère sa voiture vendredi à 17h ».", context={"client_id": c["key"]})
    x = rows[0] if rows else None
    text = f"D'après vos tâches : {x['title']}{f', {day_name(x['due_on'])}' if x['due_on'] else ''}{f' à {_h(x['due_at'])}' if x['due_at'] else ''}." if x else f"Rien n'est noté dans vos tâches. Son prochain rendez-vous : {q.at(b)}."
    return _reply(text, [_row(r["title"], "", "/app/assistant") for r in rows[1:]], context={"client_id": c["key"]})


async def _late_client(q: Ask) -> dict | None:
    """« La cliente de 9h est en retard de 20 min, décale la suivante » : la personne d'après, de juste ce qu'il faut."""
    day, at, late = find_period(q.said, q.today)[0] or q.today, find_time(f"a {q.m['h']}") if q.m["h"] else None, _minutes(re.sub(rf"\b(?:de |d'|a ){H}(?!\w)", " ", q.said))
    rows = sorted((x for x in (await agenda.agenda(day, day, q.auth))["bookings"] if x["status"] == "confirmed" and not x.get("external")), key=lambda x: x["starts_at"])
    if q.m["who"]:
        c, problem = await on_day(q, q.part("who"), day)
        if not c:
            return problem
        b = next((x for x in rows if (x.get("client") or {}).get("key") == c["key"]), None)
    else:
        b = next((x for x in rows if x["starts_at"].astimezone(q.tz).time() == at), None)
    if not b:
        return _reply(f"Je ne trouve personne à {_h(at)} {day_name(day)}." if at else "Je ne trouve pas ce rendez-vous aujourd'hui.")
    if not late:
        return _reply("De combien de minutes ?", ask=[f"{q.raw} de {n} minutes" for n in (10, 20, 30)])
    after = next((x for x in rows if x["starts_at"] >= b["ends_at"] and x["resource_id"] == b["resource_id"]), None)
    if not after:
        return _reply(f"Personne n'attend après {q.name(b)} {day_name(day)} : rien à décaler.")
    end = b["ends_at"] + timedelta(minutes=late)
    if after["starts_at"] >= end:
        return _reply(f"Pas besoin : {q.name(after)} vient à {_h(after['starts_at'].astimezone(q.tz))}, et vous aurez fini avec {q.name(b)} vers {_h(end.astimezone(q.tz))}.")
    c = await known(q, (after.get("client") or {}).get("key")) if (after.get("client") or {}).get("key") else None
    if not c:
        return None
    start = end.astimezone(q.tz)
    start += timedelta(minutes=-start.minute % 5)
    return await _move(q, c, after, start, f"{q.name(b)} finira vers {_h(end.astimezone(q.tz))}. Voici pour {clients.fullname(c)}, qui vient après.")


async def _everyone_to(q: Ask) -> dict | None:
    """« Décale tous mes rendez-vous de lundi à mardi » : une carte par personne, à la même heure quand elle est libre."""
    from .assistant_local import _fits
    a, b = find_period(q.m["d"], q.today)[0], None
    if a:
        said = q.m["to"]
        b = find_period(said, q.today)[0]
        if b and re.fullmatch(rf"(?:le |ce )?{SAME}", said):   # « de lundi à mardi » : le mardi qui suit ce lundi-là
            b = a + timedelta(days=(DAYS.index(said.split()[-1]) - a.weekday()) % 7 or 7)
    if not a or not b or a == b:
        return None
    rows = await q.coming(a, a)
    if not rows:
        return _reply(f"Aucun rendez-vous {day_name(a)} : rien à déplacer.", context={})
    cards, stuck = [], []
    for x in rows[:12]:
        start = datetime.combine(b, x["starts_at"].astimezone(q.tz).time(), q.tz)
        res = await q.tools.prepare_move(q.auth, q.t, str(x["id"]), start.isoformat()) if await _fits(q.auth, q.t, str(x["resource_id"]), start, start + (x["ends_at"] - x["starts_at"])) else {}
        if res.get("action_id"):
            cards.append({"id": res["action_id"], "summary": res["resume"]})
        else:
            stuck.append(x)
    text = f"{len(rows)} rendez-vous {day_name(a)}. " + ("Une carte par personne, à la même heure " + day_name(b) + " : confirmez-les une par une, chacune est prévenue à ce moment-là." if cards else f"Aucun ne tient à la même heure {day_name(b)}.")
    text += f" Pas de place à la même heure pour {_list([q.name(x) for x in stuck[:6]])}." if stuck and cards else ""
    return {**_reply(text, [_row(f"{q.name(x)}, {_h(x['starts_at'].astimezone(q.tz))}", x["service_name"], f"/app/agenda?rdv={x['id']}") for x in stuck[:6]], ask=[f"Déplace {q.name(x)} à {day_name(b)}" for x in stuck[:3]], context={}), "actions": cards}


# ----------------------------------------------------------------------------- ce qui se demande, ce qui se note

async def _what_note(q: Ask) -> dict | None:
    """« Nora est allergique à quoi ? » : ce qui est écrit sur sa fiche. Une question ne s'écrit jamais sur une fiche."""
    said = q.part("who") if q.m.groupdict().get("who") else ""
    c, problem = await q.client(said) if said else (await known(q, q.ctx["client_id"]) if q.ctx.get("client_id") else None, None)
    if not c:
        return problem
    d = await clients.client_detail(c["key"], q.auth)
    lines = [x.strip() for x in (d["note"] or "").split("\n") if x.strip()]
    stem = plain(q.m["what"] or "")[:6]
    hit = [x for x in lines if stem and stem in plain(x)] or ([] if stem.startswith("aller") or stem.startswith("intol") else lines)
    sheet = [_row(f"La fiche de {c['first_name']}", "", f"/app/clients?fiche={c['key']}")]
    ctx = {"client_id": c["key"]}
    return _reply(f"Sur la fiche de {clients.fullname(c)} : {' '.join(f'« {x} »' for x in hit[:3])}." if hit else f"Rien n'est écrit là-dessus sur la fiche de {clients.fullname(c)}. Demandez-lui, puis dites-le-moi : je le note.", sheet, context=ctx)


async def _picks_up(q: Ask) -> dict | None:
    """« Rose récupère sa voiture à 18h demain, note-le » : un pense-bête pour vous. Ni un rendez-vous, ni un message."""
    c, _ = await q.client(q.part("who"))
    day, at = find_period(q.said, q.today)[0], find_time(q.said)
    if not c or not (day or at):
        return None
    what = re.sub(rf"(?i)[ ,]*\b(?:le )?(?:{DAYS_RE}|\d{{1,2}}/\d{{1,2}})\b(?: \d{{1,2}}(?! ?h))?|[ ,]*\b(?:[àa]|vers) (?:\d{{1,2}} ?h ?(?:[0-5]\d)?|midi)\b|[ ,]+(?:tu |et )?(?:note|retiens|marque)[- ](?:le|ça|ca)\b.*$", "", q.raw[q.m.start("what"):] if len(q.raw) == len(q.said) else q.m["what"]).strip(" ,")
    return await remind(q, f"{clients.fullname(c)} {what}", day or q.today, at, c)


async def remind(q: Ask, title: str, day: date, at: time | None, c: dict | None = None, more: str = "") -> dict | None:
    from . import autonomy
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        if not await lots.ready51(conn):
            return None
        await autonomy.add_task(conn, q.auth, title, day, at)
    return _reply(f"C'est noté dans vos tâches : {title}, {day_name(day)}{f' à {_h(at)}' if at else ''}. Ce n'est pas un rendez-vous, l'agenda ne change pas.{more}", [_row("Mes tâches", "", "/app/assistant")], context={"client_id": c["key"]} if c else {})


async def _stays(q: Ask) -> dict | None:
    """« La voiture de Karim reste jusqu'à mercredi » : écrit sur son rendez-vous, et rappelé ce jour-là."""
    c, problem = await q.client(q.part("who"))
    until = find_period(q.m["until"], q.today)[0]
    if not c or not until:
        return problem
    b = await about(q, c)
    out = await remind(q, f"Rendre {q.part('thing')} de {clients.fullname(c)}", until, time(9), c)
    if not out or not b:
        return out
    note = f"{q.part('thing')[:1].upper()}{q.part('thing')[1:]} gardé{'e' if q.m['thing'].split()[-1] in ('voiture', 'moto', 'clio', 'auto') else ''} jusqu'au {until:%d/%m}"
    return {**out, "text": f"Je vous rappelle {day_name(until)} de rendre {q.part('thing')} de {c['first_name']}. Je peux aussi l'écrire sur son rendez-vous. L'agenda, lui, ne bloque rien ces jours-là.",
            "actions": [await q.card("note_rdv", {"id": str(b["id"]), "note": note}, f"Noter sur le rendez-vous de {clients.fullname(c)}, {day_name(datetime.fromisoformat(str(b['starts_at'])).astimezone(q.tz).date())} : « {note} ».")]}


async def _later_for(q: Ask) -> dict | None:
    """« Rappelle à Rose son contrôle technique dans 6 mois » : le pense-bête est pour vous, ce jour-là vous décidez du message."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    what = re.sub(r"(?i)^(?:son|sa|ses|le|la|l['’]|de|d['’]) ?", "", q.part("what"))
    out = await _again(q, f"Mets un rappel {what} de {clients.fullname(c)} dans {q.m['n']} {q.m['unit']}")
    return {**out, "text": out["text"] + f" Aucun message ne part tout seul : ce jour-là, dites « Écris à {c['first_name']} ».", "context": {"client_id": c["key"]}} if out["text"].startswith("C'est noté") else None


async def _finished(q: Ask) -> dict | None:
    """« La vidange de Rose c'est fini, elle a payé » : venue, et plus rien à régler."""
    from .assistant_carnet import _settled
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    out = await _again(q, f"{clients.fullname(c)} est venue")
    if q.m["paid"]:
        p = Ask(q.auth, q.t, q.tools, clients.fullname(c), {}, q.today, None)
        p.m = re.match(r"(?P<who>.+)", p.said)
        paid = await _settled(p)
        if paid and paid.get("actions"):
            out = {**out, "text": out["text"], "actions": [*out.get("actions", []), *paid["actions"]]}
        elif paid and not out.get("actions"):
            out = paid
    return {**out, "context": {"client_id": c["key"]}}


async def _thing(q: Ask) -> dict | None:
    """« Bloque le pont 2 jeudi » : Veanio tient l'agenda des personnes. Fermer toute l'entreprise à la place serait une erreur."""
    if re.search(r"\b(?:menage|nettoyage|compta|reunion|pause|formation|pour)\b", q.said):
        return None
    what = q.part("thing")
    day = find_period(q.said, q.today)[0]
    return _reply(f"Je tiens l'agenda des personnes, pas celui {'du' if q.m['art'] in ('le', 'mon', 'notre') else 'de'} {'' if q.m['art'] in ('le', 'mon', 'notre') else 'la ' if q.m['art'] in ('la', 'ma') else ''}{what}. Rien n'est fermé. Bloquez la personne qui y travaille, ou toute la journée.".replace("de  ", "de "),
                  ask=[f"Bloque {p['name'].split()[0]} {day_name(day) if day else 'demain'}" for p in [x for x in await q.team() if x["is_active"]][:3]], context={})


async def _noted_where(q: Ask) -> dict | None:
    """« Chez qui il y a un chien ? », « qui a une Clio 4 ? », « AB-123-CD » : les fiches où c'est écrit."""
    return await search(q, q.part("what"))


async def search(q: Ask, what: str, quiet: bool = False) -> dict | None:
    """Vos notes, les notes de rendez-vous, et ce que les clients ont écrit en réservant."""
    want = re.sub(r"[^a-z0-9]+", " ", re.sub(r"\b(?:une?|des|du|de|la|le|les|l'|d'|immatriculee?s?|plaque)\b", " ", plain(what))).split()
    if not want or len("".join(want)) < 3 or find_period(q.said, q.today)[0]:
        return None
    flat = lambda s: re.sub(r"[^a-z0-9]+", " ", plain(s or ""))   # noqa: E731
    keep = lambda s: (lambda f, tight: all(re.search(rf"\b{re.escape(w.rstrip('sx') or w)}", f) for w in want) or (any(x.isdigit() for x in "".join(want)) and len("".join(want)) >= 5 and "".join(want) in tight))(flat(s), flat(s).replace(" ", ""))   # noqa: E731
    found: dict[str, tuple[dict, str]] = {}
    for x in await q.rows("SELECT id::text AS id, first_name, last_name, note AS said FROM client WHERE note <> '' ORDER BY updated_at DESC LIMIT 3000"):
        if hit := next((y.strip() for y in x["said"].split("\n") if keep(y)), None):
            found.setdefault(x["id"], (x, hit))
    base = "FROM client k JOIN contact c ON c.client_id = k.id JOIN case_file f ON f.contact_id = c.id"
    for x in await q.rows(f"SELECT k.id::text AS id, k.first_name, k.last_name, n.body AS said {base} JOIN note n ON n.case_file_id = f.id ORDER BY n.created_at DESC LIMIT 3000"):
        if x["id"] not in found and keep(x["said"]):
            found[x["id"]] = (x, x["said"].strip())
    for x in await q.rows(f"SELECT k.id::text AS id, k.first_name, k.last_name, a->>'display' AS said {base}, jsonb_array_elements(CASE WHEN jsonb_typeof(f.answers) = 'array' THEN f.answers ELSE '[]' END) a WHERE a->>'display' <> '' ORDER BY f.created_at DESC LIMIT 5000"):
        if x["id"] not in found and keep(x["said"]):
            found[x["id"]] = (x, f"En réservant : {x['said']}")
    rows = [_row(" ".join(y for y in (x["first_name"], x["last_name"]) if y), hit[:80], f"/app/clients?fiche={x['id']}") for x, hit in found.values()]
    if not rows:
        return None if quiet else _reply(f"« {what} » n'est écrit ni dans vos notes, ni dans ce que vos clients ont répondu en réservant.", [_row("Chercher moi-même", "", "/app/clients")], context={})
    return _reply(f"{len(rows)} client{_s(len(rows))}, d'après vos notes et leurs réponses.", rows[:10], context={"client_id": next(iter(found))} if len(rows) == 1 else {})


# ----------------------------------------------------------------------------- les tournures, ramenées à une demande connue

def same(raw: str, today: date) -> str:
    """Les formes qui se lisaient de travers. Rend la phrase telle quelle si rien ne correspond."""
    ask = raw.strip(" .!?")
    said = plain(ask)
    if len(said) != len(ask):
        return raw
    part = lambda m, g: ask[m.start(g):m.end(g)].strip(" ,") if m[g] else ""   # noqa: E731
    if m := re.match(rf"^(?P<head>.*\b(?:tous les|toutes les semaines|chaque)\b.*?)[ ,]+jusqu'(?:a|au|a la|en) (?P<end>(?:fin (?:de |d'|du )?)?(?:(?:le )?(?:{SAME} )?\d{{1,2}}(?:er)?(?:/\d{{1,2}}| (?:{'|'.join(MONTHS)}))|(?:mois de )?(?:{'|'.join(MONTHS)})))$", said):
        day = re.search(rf"\b(?:tous les |chaque |le )?({SAME})s?\b", m["head"])
        end = _last_day(m["end"], today)
        if day and end and re.search(rf"\b{H}\b", m["head"]) and not re.match(r"(?:ferme|bloque|je (?:ne )?(?:suis|serai|travaille))", said):   # « tous les lundis à 9h jusqu'au 1er mars » : le 1er mars est la fin, pas le début
            first = today + timedelta(days=(DAYS.index(day[1]) - today.weekday()) % 7 or 7)
            n = (end - first).days // 7 + 1
            head = re.sub(rf"(?i)[ ,]*\b(?:(?:tous|toutes) les semaines|(?:tous les |chaque |toutes les semaines,? )(?:le )?{SAME}s?)\b", "", part(m, "head"))
            if n >= 2:
                return f"{'' if re.match(rf'{POSE} ', plain(head)) else 'Mets '}{head} le {first.day}/{first.month:02d} toutes les semaines pendant {min(n, 26)} fois"
    if m := re.match(r"^(?:je|on|nous) .*?\b(?:vacances|conges?|absente?s?|partons|pars|part)\b.*?(?P<when>\b(?:du|de|la semaine|le|demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b.+?)[ ,]+(?:et |donc )?(?:on )?ferme (?:tout|le salon|la boutique|l'entreprise|le garage|l'institut|le cabinet|l'agence|tout le monde)(?: .*)?$", said):
        return f"Ferme {part(m, 'when')}"
    if m := re.match(rf"^(?:r?ajoute|compte|mets) {EUR} (?:de |d'|pour (?:la |le |les |l'|une? )?)(?P<what>[a-z' -]+?) (?:au|sur le|pour le|a la|sur la) {WORK} (?:de |d')(?P<who>{NAME})$", said):
        return f"Ajoute {part(m, 'what')} chez {part(m, 'who')} {m['eur']} €"
    if m := re.match(rf"^remets (?!la\b|le\b|les\b|moi\b|en\b|un\b|une\b|mon\b|ma\b)(?P<who>{NAME}?) (?P<when>(?:le |a )?{DAY}.*?)(?:[ ,]+(?:elle|il|car|en fait|finalement)\b.*)?$", said):
        return f"Mets {part(m, 'who')} {part(m, 'when')}"
    if m := re.match(rf"^(?:(?:mets|passe) )?(?:le |la |l'|mon )?(?:supplement|option|extra) (?P<what>[a-z' -]+?) (?:c'est|coute|est a|passe a|a|sera a) (?:a )?{EUR}(?P<rest>.*)$", said):
        return f"Ajoute un supplément {part(m, 'what')} à {m['eur']} €{ask[m.start('rest'):]}"
    if m := re.match(r"^(?P<head>nouve(?:au|lle) cliente? .{2,80}?),? (?:et |puis )?(?:case|cale|mets|place|note|prends|reserve)[- ](?:la|le|lui)(?: un (?:rdv|rendez[- ]?vous))? (?P<rest>.+)$", said):
        return f"{part(m, 'head').rstrip(' ,')} {part(m, 'rest')}"
    if m := re.match(r"^(?:change|modifie|corrige|passe) (?:la |le |sa |son )(?P<what>formule|couleur|teinte|taille|pointure|digicode|plaque|marque|modele) de (?P<who>[a-z-]+(?: [a-z-]+)?) (?:en|a|par|pour) (?P<value>.+)$", said):
        return f"La {part(m, 'what')} de {part(m, 'who')} c'est {part(m, 'value')}"
    return raw


def _last_day(said: str, today: date) -> date | None:
    """« 1er mars », « fin juin », « mars » : le dernier jour d'une série."""
    if m := re.search(rf"\b(\d{{1,2}})(?:er)?(?:/(\d{{1,2}})| ({'|'.join(MONTHS)}))", said):
        d, mo = int(m[1]), int(m[2]) if m[2] else MONTHS.index(m[3]) + 1
    elif m := re.search(rf"\b({'|'.join(MONTHS)})\b", said):
        d, mo = 31, MONTHS.index(m[1]) + 1
    else:
        return None
    for y in (today.year, today.year + 1):
        for k in range(4):
            try:
                x = date(y, mo, d - k)
            except ValueError:
                continue
            if x > today:
                return x
            break
    return None


async def someone_else(q: Ask, but: dict) -> str | None:
    """La personne nommée dans la phrase, si ce n'est pas celle dont on parlait : elle passe toujours avant."""
    words = [w for w in re.findall(r"[a-z][a-z-]+", q.said) if len(w) > 2 and w not in plain(clients.fullname(but)).split()]
    if not words:
        return None
    hit = await q.rows("SELECT first_name, last_name FROM client WHERE lower(first_name) = ANY(:w) OR lower(last_name) = ANY(:w) LIMIT 5", w=words)
    if not hit:   # les accents
        hit = [x for x in await q.rows("SELECT first_name, last_name FROM client ORDER BY updated_at DESC LIMIT 2000") if plain(x["first_name"] or "").split()[:1] and plain(x["first_name"]).split()[0] in words]
    return " ".join(y for y in (hit[0]["first_name"], hit[0]["last_name"]) if y) if len(hit) == 1 else (hit[0]["first_name"] if hit else None)


async def guess(q: Ask) -> dict | None:
    """Rien n'a été compris, mais un nom, une collègue ou un jour a été reconnu : ce qu'on peut en faire, à toucher, plutôt qu'une porte fermée."""
    from .understand import COMMON
    words = [w for w in re.findall(r"[a-z][a-z-]+", q.said) if len(w) > 2 and w not in COMMON]
    day, at = find_period(q.said, q.today)[0], find_time(q.said)
    day = day if day and day >= q.today else None
    when = day_name(day) if day else ""
    hits = [x for x in await q.rows("SELECT id::text AS key, first_name, last_name FROM client ORDER BY updated_at DESC LIMIT 5000")
            if words and plain(x["first_name"] or "").split()[:1] and plain(x["first_name"]).split()[0] in words] if words else []
    hits = [x for x in hits if x["last_name"] and plain(x["last_name"]) in q.said] or hits
    if len(hits) == 1:
        c = hits[0]
        name, b = clients.fullname(c), await _visit(q, c, None)
        ask = ([f"Mets {name} {when} à {_h(at)}"] if day and at else []) + ([f"Déplace {name}{' à ' + when if day else ''}", f"Annule {name}"] if b else [f"Propose un créneau à {name}"]) + [f"Écris à {name}", f"Note pour {name} : {q.raw}"[:120]]
        return _reply(f"Je n'ai pas compris ce qu'il faut faire pour {name}. Touchez ce que vous voulez, ou commencez par l'action : mets, déplace, annule, écris, note.",
                      [_row(f"Prochain rendez-vous : {q.at(b)}", b["service_name"], f"/app/agenda?rdv={b['id']}")] if b else [_row(f"La fiche de {name}", "", f"/app/clients?fiche={c['key']}")], ask=ask[:5], context={"client_id": c["key"]})
    mates = [p for p in await q.team() if p["is_active"] and plain(p["name"]).split()[0] in words]
    if len(mates) == 1:
        first = mates[0]["name"].split()[0]
        return _reply(f"Je n'ai pas compris ce qu'il faut faire pour {first}. Touchez ce que vous voulez, ou dites-le autrement.",
                      ask=[f"Planning de {first} {when or 'demain'}", f"{first} est absent {when or 'demain'}", f"Bloque {first} {when or 'demain'} de 14h à 16h"], context={})
    if day:
        return _reply(f"Je n'ai pas compris ce qu'il faut faire {when}. Touchez ce que vous voulez, ou dites-le autrement.", ask=[f"Mes rendez-vous de {when}", f"Créneaux libres {when}", f"Ferme {when}"], context={"day": day.isoformat()})
    return None


FIRST = (   # même quand la phrase commence par « dis à… »
    (rf"^(?:dis|ecris|annonce|previens|signale|informe|envoie)(?:[- ]moi)?(?: un (?:message|mail|sms))? (?:a )?{WHO} (?:que|pour (?:lui )?dire que) (?:son|sa|le|la) [a-z' -]+?(?: {WHENCE})? (?:est|passe|sera|a ete) (?:bien |finalement )?(?:(?:decale|deplace|reporte|avance|repousse|change|remis)e? )?(?P<to>(?:a|au|pour) (?:{H}|{DAY}).*)$", _tell_moved),
)
RULES = (
    (rf"^(?:(?:mets|passe|decale|deplace|avance|repousse|note) )?(?:le {RDV} de )?{WHO} (?:(?:passe|vient|viendra|sera|arrive|c'est|est|plutot)[ ,]+)?(?:(?P<d>{DAY}) )?(?:a )?(?P<new>{H})(?: (?P<d2>{DAY}))? (?:au lieu de|plutot que|a la place de|et pas|pas) (?:a )?(?P<was>{H})(?: (?P<d3>{DAY}))?(?:[ ,]+(?:et )?(?:dis|previens|ecris|avertis|ne |sans ).*)?$", _instead_of),
    (rf"^(?:r?ajoute|mets|envoie|note) {CREW} (?:aussi |en plus |en renfort )*(?:au|a la|a l'|sur le|sur la|dans le|pour le|pour la|chez) (?:{WORK} (?:de |d'|chez |du )?)?(?P<who>{NAME}?)(?: {WHENCE})?(?: a \d.*)?(?: (?:aussi|en plus|en renfort))?$", _join),
    (rf"^(?P<off>enleve|retire|supprime) {CREW} (?:du|de la|de chez|de l'|de) (?:{WORK} (?:de |d'|chez |du )?)?(?P<who>{NAME}?)(?: {WHENCE})?$", _join),
    (rf"^(?:elles?|ils?|on) (?:y )?(?:vont|va|iront|seront|sont|viennent) (?:y )?(?:a (?:deux|trois|quatre|\d) )?(?:{WHENCE} )?(?:(?:chez |pour |au {RDV} de |au menage de )(?P<who>{NOBODY}{NAME}?))?(?: {DAY})?[ ,:]+{CREW}$", _join),
    (rf"^{CREW} (?:y )?(?:vont|iront|seront|sont|viennent|passent) (?:toutes? les (?:deux|trois) |tous les (?:deux|trois) |a (?:deux|trois) |ensemble )?(?:chez |pour |au {RDV} de |au menage de ){WHO}(?: {WHENCE})?(?: a \d.*)?$", _join),
    (rf"^(?:est[- ]ce (?:que |qu'))?(?P<who>[a-z-]+) (?:est |sera |est[- ]elle |est[- ]il |est[- ]t[- ]elle |est[- ]t[- ]il |peut travailler |travaille |bosse )?(?:dispo\w*|libre|occupee?|prise?|la)?(?: ?(?:{DAY}))?(?: ?(?:a|vers))? ?{H}(?: {DAY})?(?: (?:dispo\w*|libre))?$", _free_at),
    (r"^(?:c'est )?(?:combien d'heures?|(?:les |le nombre d'|total des |donne[- ]moi les |montre[- ]moi les )?heures?) (?:(?:de |d'|pour |a |fait |faites? par |travaillees? (?:par |de )?)+)?(?P<who>[a-z-]+)(?: (?:a |va |aura )?(?:fait|faites?|faire|travaille|travailler|bosse))?(?: .+)?$|^(?P<w2>[a-z-]+) (?:a |va |aura )?(?:fait|faire|fera|travaille|travailler|bosse) combien d'heures?(?: .+)?$", _hours_of),
    (rf"^(?P<who>[a-z-]+) (?:elle |il )?(?:ne )?(?:travaille|bosse|vient|est (?:la|dispo\w*)) (?:plus|pas|jamais) (?:maintenant )?(?P<days>(?:le |les |tous les ){SAME}s?(?:(?: et |, )(?:le |les )?{SAME}s?)*)(?: (?:maintenant|desormais))?$", _day_off),
    (rf"^(?P<who>[a-z-]+) (?:elle |il )?(?:travaille|bosse|vient)(?: aussi| maintenant| desormais)* (?P<days>(?:le |les |tous les ){SAME}s?(?:(?: et |, )(?:le |les )?{SAME}s?)*)[ ,]+(?:de )?(?P<a>{H}) (?:a|jusqu'a) (?P<b>{H})$", _day_off),
    (rf"^(?:mets|passe|fais|compte|note|change) (?:le |la |l')(?!prix|tarif)[a-z' -]+? (?:de |d'){WHO}(?: {WHENCE})?(?: (?:a |de )?{H})? (?:a|pour) {EUR}$", _its_price),
    (rf"^(?:mets |passe |change |note )?(?:le )?(?:prix|tarif|montant) (?:du |de la |de l'|d'une? )[a-z' -]+? (?:de |d'|chez |avec ){WHO}(?: {WHENCE})?(?: (?:a |de )?{H})?[ ,]*(?:est |sera |c'est |passe )?(?:de |a |:)? ?{EUR}$", _its_price),
    (rf"^{WHO}(?: {WHENCE})?[ ,:]+{EUR}$", _its_price),
    (rf"^(?:la |le |mon |ma )?(?:(?:client|cliente|personne|dame|monsieur|{RDV}) (?:de |d')(?P<h>{H})|{WHO})(?: {DAY})? (?:est en retard|a|aura|arrive avec|est a la bourre)\b.*\b(?:retard|min(?:utes)?|heure)\b.*\b(?:decale|repousse|avance|deplace|recule|pousse) (?:donc )?(?:la |le |celle |celui |les )?(?:{RDV} )?(?:suivante?|d'apres|prochaine?|suivants?).*$", _late_client),
    (rf"^(?:.*?[ ,])?(?:decale|deplace|reporte|repousse|passe|mets|avance) (?:tou[ts]e?s? (?:mes |les |mon |le |la )?|mes |les )(?:{RDV}s?|rdvs|clients?|clientes?|planning|monde|journee|menages?|voitures?|chantiers?|cours|seances?|visites?) ?(?:de |du |d'|prevus? )(?P<d>{DAY}) (?:a|au|pour|vers) (?P<to>{DAY})$", _everyone_to),
    (rf"^.*?\b(?P<d>{DAY})[ ,]+.*?(?:decale|deplace|reporte|repousse|passe|mets) (?:tou[ts]e?s? )(?:mes |les |mon |le |la )?(?:{RDV}s?|rdvs|clients?|clientes?|planning|monde|journee)? ?(?:a|au|pour|vers) (?P<to>{DAY})$", _everyone_to),
    (r"^(?:(?P<who>(?!qui\b)[a-z-]+(?: [a-z-]+)?) )?(?:elle |il )?(?:est |a |etait )?(?:une? |des )?(?P<what>allergique|allergies?|intolerante?|allergie)(?: a)?(?: quoi| quelque chose| des choses)?$", _what_note),
    (rf"^{WHO} (?:elle |il )?(?P<what>aime|prend|boit|mange|porte|prefere|veut|utilise|deteste) (?:quoi|quelles? [a-z' -]+|quels? [a-z' -]+)$", _what_note),
    (rf"^{WHO} (?:elle |il )?(?:vient |viendra |passe |passera |repasse )?(?P<what>(?:recuper\w+|recherch\w+|cherch\w+|chercher|repren\w+|depos\w+|ramen\w+|rapport\w+|laiss\w+) (?:sa |son |ses |la |le |les |l'|une? |des |du ).+)$", _picks_up),
    (rf"^(?:je (?:garde|dois garder) |on garde )?(?P<thing>(?:la |le |l')(?:voiture|vehicule|camion|moto|clio|auto|scooter|velo|appareil|machine|chien|chat)) (?:de |d'){WHO}(?: (?:reste|restera|est immobilisee?|dort|sera la))?(?: ici| au garage| a l'atelier| chez (?:moi|nous))? jusqu'(?:a|au) (?P<until>{DAY})$", _stays),
    (rf"^rappelle(?:r)? a {WHO} (?P<what>(?:son |sa |ses |le |la |l'|de ).+?) (?:dans|d'ici) (?P<n>\d{{1,2}}|une?|deux|trois|quatre|six|dix) (?P<unit>ans?|mois|semaines?|jours?)$", _later_for),
    (rf"^(?:la |le |l'|les )?[a-z' -]+? (?:de |d'){WHO}[ ,]+(?:c'est |est )(?:finie?|terminee?|faite?|boucle)(?P<paid>[ ,]+(?:et )?(?:elle|il|c'est) (?:a |m'a )?(?:tout )?(?:paye|regle))?$", _finished),
    (r"^(?:bloque|ferme|reserve|indisponible|condamne)(?:[- ]moi)? (?P<art>le|la|les|l'|mon|ma|notre) ?(?P<thing>(?:pont|cabine|salle|fauteuil|bac|box|camion|vehicule|table|machine|fosse|piece|bureau)s?(?: (?:\d+|a|b|du haut|du bas|de soin))?)\b.*$", _thing),
    (r"^(?:chez qui|qui)(?: est[- ]ce qu'| qu')? ?(?:il )?(?:y )?a(?:[- ]t[- ]il)? (?P<what>(?:une? |des |du |de la )?(?!rdv|rendez|annul|reserv|paye|regle|pas\b|appele|un rdv|un rendez|rate|manque|laisse|ecrit|demande|deja|le plus|la plus|droit|encore|son |sa |mon |ma |mes |carnet|un carnet|un forfait|des seances|un anniv|besoin|acces|avis|un avis|place|libre)[a-z0-9][a-z0-9' -]{2,40})$", _noted_where),
    (r"^(?P<what>[a-z]{2}[- ]?\d{3}[- ]?[a-z]{2})$", _noted_where),
    (r"^(?=.*\d ?(?:€|euros?|balles|e\b))(?!(?:passe|mets|change|fixe|baisse|augmente|modifie|le prix|le tarif)\b)(?!.*\b(?:de plus|en plus|remise|moins|doit|paye|offre|supplement|option|carnet|rdv|rendez|pour|chez|avec|combien|\d ?h)\b)(?:la |le |les |l'|mon |ma )?[a-z][a-z' ()-]+?[ :=]+(?:(?:c'est|c|est|a|passe|coute|maintenant|vaut)[ :]+)*\d{1,4}(?:[.,]\d{1,2})?(?: ?(?:€|euros?|balles|e))?(?:(?:,| et| puis) .+)?$", _bare_prices),
    (rf"^(?P<head>nouve(?:au|lle) cliente? .{{2,80}}?)[ ,]+(?:le |pour )?{DAY}(?: (?:matin|apres[- ]midi|soir|dans la (?:matinee|journee|soiree)))?$", _new_then_when),
    (rf"^{WHO}[ ,]+(?:je |on )(?:lui |la |le |l')?(?:rends?|livre|redonne)\b.*\bquand$|^(?:quand|quel jour|a quelle heure) (?:est[- ]ce qu(?:e |')?)?(?:je |on )?(?:dois |doit )?(?:rends?|rendre|livre|livrer) .* (?:a|de) (?P<w2>{NAME})$", _when_back),
)
_FIRST = [(re.compile(r), f) for r, f in FIRST]


async def first(auth, t: dict, tools, raw: str, ctx: dict, today: date, client_id: str | None) -> dict | None:
    q = Ask(auth, t, tools, raw, ctx, today, client_id)
    for rule, fn in _FIRST:
        q.m = rule.search(q.said)
        if q.m and (out := await fn(q)):
            return out
    return None


async def run(auth, p: dict) -> str:
    """Les cartes d'équipe, après l'accord : par la fonction de l'écran, sur l'état du moment."""
    if p["do"] == "equipe_rdv":
        await renforts.team(UUID(p["id"]), renforts.TeamIn(people=[UUID(x) for x in p["people"]]), auth)
        return f"/app/agenda?rdv={p['id']}"
    from . import settings_api
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        now = await fetch_all(conn, "SELECT weekday, start_time, end_time FROM availability_rule WHERE resource_id = CAST(:r AS uuid) ORDER BY weekday, start_time", r=p["id"])
        if not await fetch_one(conn, "SELECT 1 FROM resource WHERE id = CAST(:r AS uuid)", r=p["id"]):
            now = []
    rules = [dict(x) for x in now if x["weekday"] not in p["days"]]
    if p["do"] == "jour_travail":
        rules += [{"weekday": d, "start_time": p["a"], "end_time": p["b"]} for d in p["days"]]
    await settings_api.put_availability(UUID(p["id"]), settings_api.AvailabilityIn(rules=rules), auth)
    return "/app/employes"


KINDS = ("equipe_rdv", "jour_repos", "jour_travail")
__all__ = ["FIRST", "KINDS", "NUMBERS", "RULES", "first", "goes", "named", "run", "same", "search", "someone_else", "understand"]
