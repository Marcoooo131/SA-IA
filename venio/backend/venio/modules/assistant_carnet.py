"""Carnets, suppléments, prix d'un rendez-vous et sommes à régler, dits à la voix : « Rose a pris 10 séances », « il lui en reste combien »,
« Rose me doit 40 € », « qui me doit de l'argent », « ajoute un supplément nail art à 15 € et 30 minutes », « Rose demain, c'est 60 € »."""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from uuid import UUID

from ..db import tx
from . import carnets, clients, extras, lots
from .assistant_fiche import _cap, _spoken_of
from .assistant_suite import NUMBERS, POSE, Ask, _again, _h, _minutes, _reply, _row, _s
from .understand import day_name, find_period, plain

NAME = r"[a-z-]+(?: (?:le |la |de |du )?[a-z-]+)?"
N = r"(?:\d{1,3}|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|quinze|vingt|trente)"
BOOK = r"(?:forfait|carnet|pack|abonnement|carte|cure|formule)"
SEATS = r"(?:seances?|cours|lecons?|soins?|passages?|massages?|soirees?|gardes?|remplissages?|poses?|coupes?|brushings?|menages?)"
SAME = r"(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)"
EUR = r"(?P<eur>\d{1,6}(?:[.,]\d{1,2})?) ?(?:€|euros?|balles|e\b)"
LATE = "Cette fonction arrive avec la prochaine mise à jour de Veanio."
CARD = "Voici ce que je propose. Rien ne change tant que vous ne confirmez pas."


def _count(v: str | None) -> int:
    return 0 if not v else int(v) if v.isdigit() else {**NUMBERS, "un": 1, "une": 1}.get(v, 0)


def _cents(v: str) -> int:
    return round(float(v.replace(",", ".")) * 100)


def euros(cents: int) -> str:
    whole, rest = divmod(cents, 100)
    return f"{whole:,}".replace(",", "\u00a0") + (f",{rest:02d}" if rest else "") + "\u00a0€"


async def _state(q: Ask, key: str) -> tuple[list[dict], list[dict]] | None:
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        if not await lots.ready55(conn):
            return None
        return (await carnets.packs_of(conn, [UUID(key)])).get(key, []), (await carnets.dues_of(conn, [UUID(key)])).get(key, [])


async def _who(q: Ask, group: str = "who") -> tuple[dict | None, dict | None]:
    said = q.part(group) if group in q.m.groupdict() else ""
    if not said or plain(said) in ("lui", "elle", "il", "la", "le"):
        c = await _spoken_of(q)
        return c, None if c else _reply("Pour qui ? Dites son prénom et son nom.")
    return await q.client(said)


def _says(c: dict, packs: list[dict]) -> tuple[str, list[dict]]:
    """Ce qu'il reste, en une phrase, et le détail s'il y a plusieurs carnets."""
    shown = [carnets.show(p) for p in packs]
    open_ = [p for p in shown if p["left"]] or shown[-1:]
    p, page = open_[0], f"/app/clients?fiche={c['key']}"
    text = (f"Il reste {p['left']} séance{_s(p['left'])} à {clients.fullname(c)}, sur {p['total']}." if p["left"] else f"Le carnet de {clients.fullname(c)} est terminé : {p['total']} séance{_s(p['total'])} sur {p['total']}. C'est le moment de lui en proposer un autre.")
    if p["left"] and p["planned"]:
        text += f" {p['planned']} {'sont déjà prises' if p['planned'] > 1 else 'est déjà prise'} par ses prochains rendez-vous."
    return text, [_row(x["name"], f"{x['used']} faite{_s(x['used'])}, {x['left']} restante{_s(x['left'])}", page) for x in open_] if len(open_) > 1 else [_row("Ouvrir sa fiche", p["name"], page)]


# ----------------------------------------------------------------------------- carnets

async def _new(q: Ask) -> dict | None:
    """« Rose a pris 10 séances de massage à 450 € », « ajoute un carnet de 10 à Rose, elle en a déjà fait 3 »."""
    from .assistant_local import _named_services
    c, problem = await _who(q)
    if not c:
        return problem
    if await _state(q, c["key"]) is None:
        return _reply(LATE)
    what = q.part("what")
    done = re.search(rf"\b(?:en a |a )?(?:deja )(?:fait |utilise |pris |consomme )?(?:en )?({N})\b|\b({N}) (?:deja faites?|sont faites?)", q.said)
    what = re.sub(r"(?i)[ ,]+(?:d['’]avance|en avance)", "", what)
    head = re.split(r"\b(?:elle|il)? ?(?:en )?(?:a )?deja\b", plain(what))[0]
    m = re.search(rf"\b({N}) (?:{SEATS}|heures?)\b", head) or re.search(rf"\b{BOOK} (?:de |d'|x ?)?({N})\b", head) or re.search(r"\b(\d{1,3})\b(?! ?(?:€|euro))", head)
    total = _count(m[1]) if m else 0
    if not total or total > 200:
        return _reply(f"Combien de séances dans le carnet de {c['first_name']} ?", ask=[f"{c['first_name']} a pris {n} séances" for n in (5, 10)], context={"client_id": c["key"]})
    named = _named_services(re.sub(r"\d+ ?(?:€|euros?)", "", head), [c["first_name"], c["last_name"] or ""], await q.tools.services(q.auth, q.t))[0]
    s = named[0] if len(named) == 1 else None
    used = min(total, _count(next((g for g in done.groups() if g), None))) if done else 0
    price = re.search(r"\b(\d{2,6}(?:[.,]\d{1,2})?) ?(?:€|euros?|e\b|balles)", q.said)
    name = f"{total} × {s['nom']}" if s else f"{total} séances"
    name = (name + (f", {euros(_cents(price[1]))}" if price else ""))[:60]
    owed = 0
    if price:   # « à 800 €, il a payé la moitié » : le reste est rappelé
        full, given = _cents(price[1]), re.search(r"\b(?:paye|donne|verse|regle)\w* (?:deja )?(\d+(?:[.,]\d{1,2})?) ?(?:€|euros?)|\bacompte de (\d+(?:[.,]\d{1,2})?) ?(?:€|euros?)", q.said)
        owed = full // 2 if re.search(r"\bla moitie\b", q.said) else full - _cents(given[1] or given[2]) if given else full if re.search(r"\b(?:a pas|pas encore|n'a pas) (?:encore )?(?:paye|regle)|\bpaiera (?:plus tard|apres)", q.said) else 0
        owed = owed if 0 < owed <= full else 0
    text = f"Carnet de {total} séances pour {clients.fullname(c)}" + (f", « {s['nom']} »" if s else ", toutes prestations") + (f", dont {used} déjà faite{_s(used)}" if used else "") + ". Chaque rendez-vous honoré, à partir d'aujourd'hui, compte une séance."
    return {**_reply("Je le tiens pour vous : les séances se décomptent toutes seules, et je vous préviens quand il en reste peu. Rien ne change tant que vous ne confirmez pas.", context={"client_id": c["key"]}),
            "actions": [await q.card("carnet", {"client": c["key"], "total": total, "used": used, "service_id": s["id"] if s else None, "name": name}, text),
                        *([await q.card("doit", {"client": c["key"], "cents": owed, "what": f"Carnet de {total} séances", "booking_id": None}, f"À régler, {clients.fullname(c)} : {euros(owed)} sur son carnet. Aucun message ne part.")] if owed else [])]}


async def _left(q: Ask) -> dict | None:
    c, problem = await _who(q)
    if not c:
        return problem
    state = await _state(q, c["key"])
    if state is None:
        return _reply(LATE)
    if not state[0]:
        return _reply(f"{clients.fullname(c)} n'a pas de carnet. Pour en ouvrir un, dites « {c['first_name']} a pris 10 séances ».", ask=[f"{c['first_name']} a pris 10 séances"], context={"client_id": c["key"]})
    text, rows = _says(c, state[0])
    return _reply(text, rows, context={"client_id": c["key"]})


async def _low(q: Ask) -> dict:
    o = await carnets.overview(q.auth)
    if not o["packs"]:
        return _reply("Vous n'avez pas encore de carnet de séances. Dites par exemple « Rose a pris 10 séances ».")
    if not o["low"]:
        return _reply(f"Personne n'arrive au bout : {o['packs']} carnet{_s(o['packs'])} en cours, avec plus de {carnets.LOW} séances devant.", [_row("Clients avec un carnet", "", "/app/clients?segment=carnets")])
    n = len(o["low"])
    return _reply(f"{n} client{_s(n)} arrive{'nt' if n > 1 else ''} au bout de {'leur' if n > 1 else 'son'} carnet.", [_row(x["name"], "Carnet terminé" if not x["left"] else f"{x['left']} séance{_s(x['left'])} restante{_s(x['left'])} sur {x['total']}", f"/app/clients?fiche={x['client']}") for x in o["low"][:8]])


async def _adjust(q: Ask) -> dict | None:
    """« Enlève une séance à Rose », « Rose en est à 4 séances », « rends une séance à Rose »."""
    c, problem = await _who(q)
    if not c:
        return problem
    state = await _state(q, c["key"])
    if state is None:
        return _reply(LATE)
    if not state[0]:
        return await _left(q)
    n, p = _count(q.m["n"]) or 1, next((x for x in state[0] if x["used"] < x["total"]), state[0][-1])
    now, how = carnets.show(p), q.m["how"] if "how" in q.m.groupdict() and q.m["how"] else ""
    used = n if not how else now["used"] - n if re.match(r"rend|remet|ajoute|r?ecredite|redonne", how) else now["used"] + n
    if used == now["used"]:
        return _reply(_says(c, state[0])[0], context={"client_id": c["key"]})
    if not 0 <= used <= now["total"]:
        return _reply(f"Ce n'est pas possible : {now['used']} faite{_s(now['used'])} sur {now['total']}. Dites « {c['first_name']} en est à 4 séances » avec le bon nombre.", context={"client_id": c["key"]})
    return {**_reply(CARD, context={"client_id": c["key"]}), "actions": [await q.card("carnet_faits", {"id": now["id"], "used": used, "client": c["key"]},
            f"Carnet de {clients.fullname(c)} : {used} séance{_s(used)} faite{_s(used)} sur {now['total']}, au lieu de {now['used']}. Il en restera {now['total'] - used}.")]}


async def _missed_counts(q: Ask) -> dict | None:
    """« Rose a raté sa séance, compte-la quand même » : absente, et la séance décomptée. Le même geste que sur la fiche du rendez-vous : jamais compté deux fois."""
    c, problem = await _who(q)
    if not c:
        return problem
    now = datetime.now(timezone.utc)
    rows = [b for b in (await clients.client_detail(c["key"], q.auth))["bookings"] if b["status"] in ("confirmed", "completed", "no_show") and not b.get("external") and now - timedelta(days=10) < datetime.fromisoformat(b["starts_at"]) <= now + timedelta(minutes=15)]
    state = await _state(q, c["key"])
    if not rows or not state or not state[0]:
            return await _again(q, f"Enlève une séance à {clients.fullname(c)}")
    b = rows[0]
    if b["status"] == "no_show" and carnets.seat(state[0], b["id"]):
        return _reply(f"C'est déjà fait : la séance manquée de {c['first_name']} est comptée sur son carnet.", context={"client_id": c["key"]})
    at = datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)
    return {**_reply(CARD, context={"client_id": c["key"]}), "actions": [await q.card("seance_manquee", {"id": str(b["id"]), "client": c["key"], "absent": b["status"] != "no_show"},
            f"{clients.fullname(c)}, {day_name(at.date())} à {_h(at)} : {'marquer cette personne absente et ' if b['status'] != 'no_show' else ''}compter la séance sur son carnet. Aucun message ne part.")]}


# ----------------------------------------------------------------------------- à régler

async def _last_visit(q: Ask, c: dict) -> dict | None:
    """Le rendez-vous d'aujourd'hui, ou celui des derniers jours : c'est celui qui n'a pas été payé."""
    now = datetime.now(timezone.utc)
    rows = [b for b in (await clients.client_detail(c["key"], q.auth))["bookings"] if b["status"] in ("confirmed", "completed") and not b.get("external") and now - timedelta(days=10) < datetime.fromisoformat(b["starts_at"]) <= now]
    return rows[0] if rows else None


async def _owes(q: Ask) -> dict | None:
    c, problem = await _who(q)
    if not c:
        return problem
    if await _state(q, c["key"]) is None:
        return None   # avant la mise à jour : une ligne sur sa fiche, comme avant
    m, last = re.search(EUR, q.said), await _last_visit(q, c)
    cents = _cents(m["eur"]) if m else last["price_cents"] if last else None
    part = next((x for x in ("l'acompte", "le solde", "la moitié", "les arrhes", "la facture") if plain(x) in q.said), "")
    about = q.part("what") or re.sub(r"(?i)^(?:pour|de|d'|sur) ?", "", q.part("w3") if not re.match(r"(?:la prochaine|demain|plus tard)", plain(q.part("w3"))) else "")
    what = _cap(part or about or (last["service"] if last else ""))[:120]
    if last and what == last["service"]:
        what = f"{what}, {datetime.fromisoformat(last['starts_at']).astimezone(q.tz):%d/%m}"
    if not cents:
        return _reply(f"Combien {c['first_name']} doit-{'elle' if 'elle' in q.said else 'il'} ? Dites par exemple « {c['first_name']} me doit 40 € ».", context={"client_id": c["key"]})
    return {**_reply("Je vous le rappelle à sa prochaine visite. C'est un pense-bête, pas une facture : dites « c'est réglé » et je l'efface.", context={"client_id": c["key"]}),
            "actions": [await q.card("doit", {"client": c["key"], "cents": cents, "what": what, "booking_id": str(last["id"]) if last and not m else None}, f"À régler, {clients.fullname(c)} : {euros(cents)}{f' ({what})' if what else ''}. Aucun message ne part.")]}


async def _settled(q: Ask) -> dict | None:
    """« Rose a payé », « c'est réglé pour Rose » : le pense-bête s'efface. Une partie seulement : le reste est gardé."""
    c, problem = await _who(q)
    if not c:
        return problem
    state = await _state(q, c["key"])
    if state is None:
        return None
    dues, m = state[1], re.search(EUR, q.said)
    if not dues:
        if m or re.search(r"\b(?:acompte|solde|arrhes|moitie|facture)\b", q.said):
            return None   # un acompte : écrit sur sa fiche
        return _reply(f"Rien n'était noté comme dû par {clients.fullname(c)} : il n'y a rien à faire. Je ne garde que ce qui reste à régler.", context={"client_id": c["key"]})
    owed, paid = sum(d["cents"] or 0 for d in dues), _cents(m["eur"]) if m else 0
    one = next((d for d in dues if d["cents"] == paid), None) if paid else None
    ids, rest = [one["id"]] if one else [d["id"] for d in dues], 0 if one or not paid else max(0, owed - paid)
    what = _names([one] if one else dues)
    text = f"{clients.fullname(c)} ne doit plus {euros(sum(d['cents'] or 0 for d in ([one] if one else dues)))}{what}" if not rest else f"{clients.fullname(c)} doit encore {euros(rest)}, au lieu de {euros(owed)}{what}"
    return {**_reply(CARD, context={"client_id": c["key"]}), "actions": [await q.card("regle", {"client": c["key"], "ids": ids, "rest": rest, "what": dues[0]["what"]}, f"{text}. Veanio efface le pense-bête : il ne remplace pas votre caisse.")]}


def _names(dues: list[dict]) -> str:
    said = [d["what"] for d in dues if d["what"]]
    return f" ({', '.join(said[:3])})" if said else ""


async def _all_owed(q: Ask) -> dict:
    o = await carnets.overview(q.auth)
    if not o["dues"]:
        return _reply("Personne ne vous doit rien, d'après ce que vous m'avez dit. Pour vous en souvenir, dites « Rose me doit 40 € ».")
    n = len(o["dues"])
    return _reply(f"On vous doit {euros(o['total_cents'])}, {n} client{_s(n)}.", [_row(x["name"], f"{euros(x['cents'])}{', ' + x['what'] if x['what'] else ''}", f"/app/clients?fiche={x['client']}") for x in o["dues"][:8]])


# ----------------------------------------------------------------------------- suppléments et prix

def said_extras(raw: str, offered: list[dict]) -> list[dict]:
    """Les suppléments nommés dans la phrase : « pose gel avec nail art »."""
    text = f" {plain(raw)} "
    return [x for x in offered if re.search(rf"(?<![a-z]){re.escape(plain(x['name']))}s?(?![a-z])", text)]


async def offered(q: Ask, service_id: str) -> list[dict]:
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        return (await extras.by_service(conn, [UUID(service_id)])).get(service_id, [])


async def _new_extra(q: Ask) -> dict | None:
    """« Ajoute un supplément nail art à 15 € et 30 minutes sur la pose gel »."""
    from .assistant_local import _named_services
    if not q.boss:
        return _reply("Les suppléments se règlent avec le compte du responsable.")
    known, text = await q.tools.services(q.auth, q.t), q.part("what")
    head, sep, tail = text.rpartition(" sur ") if " sur " in text else text.rpartition(" pour ") if " pour " in text else (text, "", "")
    named = _named_services(tail, [], known)[0] if sep else []
    if sep and not named:
        head, sep = text, ""
    if len(named) != 1 and not sep:   # « le supplément nail art, c'est 30 € » : celui qui existe déjà
        async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
            have = [k for k, xs in (await extras.by_service(conn)).items() if any(plain(text).startswith(plain(x["name"])) for x in xs)]
        named = [s for s in known["prestations"] if s["id"] in have]
        named = named if len(named) == 1 else []
    if len(named) != 1 and len(known["prestations"]) != 1:
        rows = (named or known["prestations"])[:5]
        return _reply("Pour quelle prestation ?", ask=[f"Ajoute un supplément {(head or text).strip(' ,')} pour {s['nom']}" for s in rows])
    s = named[0] if len(named) == 1 else known["prestations"][0]
    said = plain(head)
    eur, long = re.search(EUR, said), _minutes(re.sub(EUR, " ", said)) or 0
    cut = re.search(r"[ ,]*(?:\+|plus|(?:a|de|pour|en plus)? ?)?\d+(?:[.,]\d+)? ?(?:€|euros?|min|h\b)|[ ,]+(?:une demi|un quart)", said)
    name = _cap((head[:cut.start()] if cut and len(said) == len(head) else head).strip(" ,:«»\""))
    name = re.sub(r"(?i)[ ,]+(?:à|a|de|pour|et)$", "", name)[:60]
    if not name or not (eur or long):
        return _reply("Dites son nom, son prix et sa durée : « Ajoute un supplément nail art à 15 € et 30 minutes ».")
    cents = _cents(eur["eur"]) if eur else 0
    plus = " et ".join(x for x in (f"+{euros(cents)}" if cents else "", f"+{long} minutes" if long else "") if x)
    return {**_reply("Il sera proposé à la réservation en ligne, avec le bon prix et la bonne durée. Rien ne change tant que vous ne confirmez pas."), "actions": [await q.card("supplement", {"service_id": s["id"], "name": name, "cents": cents, "minutes": long}, f"Supplément « {name} » pour « {s['nom']} » : {plus}.")]}


async def about(q: Ask, c: dict) -> dict | None:
    """Le rendez-vous dont on parle : le jour dit, sinon celui d'aujourd'hui, le prochain, ou le dernier de la semaine."""
    now, day = datetime.now(q.tz), find_period(q.said, q.today)[0]
    rows = [b for b in (await clients.client_detail(c["key"], q.auth))["bookings"] if b["status"] in ("confirmed", "completed") and not b.get("external")]
    at = lambda b: datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)   # noqa: E731
    if day:
        there, clock = [b for b in rows if at(b).date() == day], re.search(r"\b(\d{1,2}) ?h ?([0-5]\d)?\b", q.said)
        same = [b for b in there if clock and (at(b).hour, at(b).minute) == (int(clock[1]), int(clock[2] or 0))]   # deux rendez-vous ce jour-là : l'heure dite, puis la prestation dite
        return next(iter([*[b for b in same or there if plain(b["service"] or "").split()[:1] and plain(b["service"]).split()[0] in q.said], *(same or there)]), None)
    coming, past = sorted((b for b in rows if at(b) > now), key=at), sorted((b for b in rows if now - timedelta(days=7) < at(b) <= now), key=at, reverse=True)
    today = [b for b in past if at(b).date() == q.today]
    return next(iter([*today, *coming, *past]), None)


async def _price(q: Ask) -> dict | None:
    """« Rose demain, c'est 60 € », « fais 10 € de remise à Rose », « fais 10 % à Rose » : ce rendez-vous-là, pas le tarif."""
    from .assistant_local import _named_services
    c, problem = await _who(q)
    if not c:   # « passe le remplissage à 45 € » : une prestation, pas une personne
        return None if _named_services(q.said, [], await q.tools.services(q.auth, q.t))[0] else problem
    b = await about(q, c)
    if not b:
        return _reply(f"Je ne trouve pas de rendez-vous de {clients.fullname(c)} à changer. Dites le jour.", context={"client_id": c["key"]})
    was, m, pct = b["price_cents"], re.search(EUR, q.said), re.search(r"(\d{1,2}|100) ?(?:%|pour ?cents?)", q.said)
    if "remise" in q.said or "reduction" in q.said or "rabais" in q.said or pct:
        if was is None:
            return _reply(f"Ce rendez-vous n'a pas de prix. Dites « {c['first_name']}, c'est 60 € ».", context={"client_id": c["key"]})
        cents = round(was * (int(pct[1]) if "payer" in q.said else 100 - int(pct[1])) / 100) if pct else max(0, was - _cents(m["eur"]))
    elif re.search(r"\b(?:offre|offert|gratuit|cadeau)", q.said) or not m:
        cents = 0
    else:
        cents = _cents(m["eur"])
    at = datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)
    return {**_reply("Voici ce que je propose, pour ce rendez-vous seulement : votre tarif ne change pas.", context={"client_id": c["key"]}),
            "actions": [await q.card("prix_rdv", {"id": str(b["id"]), "cents": cents}, f"{clients.fullname(c)}, {b['service']}, {day_name(at.date())} : {euros(cents) if cents else 'offert'}{f', au lieu de {euros(was)}' if was is not None and was != cents else ''}. Aucun message ne part.")]}


async def _booked_at(q: Ask) -> dict | None:
    """« Mets Nora lundi à 14h pour un soin du visage à 45 € » : un rendez-vous à ce prix, jamais un nouveau tarif."""
    out = await _again(q, q.part("ask"), price=_cents(q.m["eur"]))
    return out if out.get("actions") or (out.get("context") or {}).get("intent") else None


async def _price_if_client(q: Ask) -> dict | None:
    """« Mets la garde de Nora demain à 40 € » : le prix de ce rendez-vous. « Mets le prix de la coupe à 28 € » : ce n'est pas pour ici."""
    from .assistant_local import _named_services
    c, _ = await q.client(q.part("who"))
    if not c or (_named_services(q.part("who"), [], await q.tools.services(q.auth, q.t))[0] and plain(q.part("who")) not in plain(clients.fullname(c))):
        return None
    return await _price(q)


async def told(auth, key: str, first_name: str, service_id: str) -> str:
    """À la réservation : la séance du carnet, ou ce qui reste à régler."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        packs, dues = (await carnets.packs_of(conn, [UUID(key)])).get(key, []), (await carnets.dues_of(conn, [UUID(key)])).get(key, [])
    out = ""
    fits = [p for p in packs if str(p["service_id"] or service_id) == service_id]
    if fits:
        p = next((p for p in fits if p["used"] + p["planned"] < p["total"]), None)
        n = p["used"] + p["planned"] + 1 if p else 0
        out += f" Séance {n} sur {p['total']} de son carnet{', la dernière' if n == p['total'] else ''}." if p else " Son carnet est terminé : c'est le moment de lui en proposer un autre."
    if dues:
        owed = sum(d["cents"] or 0 for d in dues)
        out += f" {first_name} vous doit encore {euros(owed)}{_names(dues)}." if owed else ""
    return out


async def _swap(q: Ask) -> dict | None:
    """« Échange Rose et Nora » : chacune prend la place de l'autre."""
    from .assistant import _told
    pair = []
    for g in ("a", "b"):
        c, problem = await q.client(q.part(g))
        if not c:
            return problem
        b = await about(q, c)
        if not b or datetime.fromisoformat(b["starts_at"]) <= datetime.now(timezone.utc):
            from .assistant_local import _next_booking
            day, other = find_period(q.said, q.today)[0], await _next_booking(q.auth, c["key"])
            if day and other:
                at = datetime.fromisoformat(other["starts_at"]).astimezone(q.tz)
                return _reply(f"{clients.fullname(c)} n'a pas de rendez-vous {day_name(day)}. Le prochain : {day_name(at.date())} à {_h(at)}. Redites l'échange sans le jour pour prendre celui-là.", context={"client_id": c["key"]})
            return _reply(f"{clients.fullname(c)} n'a pas de rendez-vous à venir : il n'y a rien à échanger.", context={"client_id": c["key"]})
        pair.append((c, b, datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)))
    (a, ba, ta), (c, bc, tc) = pair
    if ba["id"] == bc["id"]:
        return None
    show = lambda d: f"{day_name(d.date())} à {d:%H:%M}"   # noqa: E731
    mails = [bool(x[0].get("email")) for x in pair]
    who = "Les deux seront prévenus par e-mail." if all(mails) else _told(None, "") if not any(mails) else f"Seule la fiche de {clients.fullname(pair[mails.index(True)][0])} a une adresse e-mail : prévenez l'autre personne vous-même."
    return {**_reply("Chacun garde sa prestation et sa durée. La place est vérifiée quand vous confirmez : les deux changent, ou rien."),
            "actions": [await q.card("echanger", {"a": str(ba["id"]), "b": str(bc["id"])}, f"Échanger : {clients.fullname(a)} passe {show(tc)}, {clients.fullname(c)} passe {show(ta)}. {who}")]}


async def _same_time(q: Ask) -> dict | None:
    """« Mets Nora à la même heure que Rose » : l'heure de Rose, et son jour s'il n'est pas dit."""
    c, problem = await q.client(q.part("who"))
    b = await about(q, c) if c else None
    if not b:
        return problem or _reply(f"{clients.fullname(c)} n'a pas de rendez-vous à venir. Dites le jour et l'heure.")
    at, said = datetime.fromisoformat(b["starts_at"]).astimezone(q.tz), q.part("ask")
    day = "" if find_period(plain(said), q.today)[0] else f" le {at.day}/{at.month:02d}"
    return await _again(q, f"{said}{day} à {at.hour}h{at.minute:02d}")


SAY = r"(?:note (?:bien )?que |retiens que |sache que |attention )?"
RULES = (
    (rf"^(?P<ask>{POSE} (?!le prix|la prestation|le tarif).+\b\d{{1,2}} ?h\b.*?|{POSE} (?!le prix|la prestation|le tarif).+\b\d{{1,2}} ?h ?[0-5]\d\b.*?),? (?:a|pour|au prix de|c'est) {EUR}$", _booked_at),
    (rf"^(?P<who>{NAME}?) (?:a (?:rate|manque|loupe|zappe)|etait absente? a|n'est pas venue? a|pas venue? a) (?:sa |son |la |le )?(?:seance|cours|rdv|rendez[- ]?vous|visite)\b.*(?:compte|decompte|garde)[- ]?(?:la|le)?(?: quand meme)?$", _missed_counts),
    (rf"^{SAY}(?P<who>{NAME}) (?:a|vient de|m'a|a re|vient d'|(?:me |m'|nous )?(?:re)?(?:prend|achete|commande)) ?(?:re)?(?:pris|prend(?:re)?|achet(?:e|er)|pay(?:e|er)|regl(?:e|er)|commande)? ?(?:un |une )?(?P<what>{BOOK} (?:de |d')?{N}\b.*|{BOOK}$|{N} {SEATS}\b(?! (?:demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)).*)$", _new),
    (rf"^{SAY}(?P<who>{NAME}?) (?:a|m'a|vient de|nous a) (?:paye|regle|payer|regler) (?P<what>{N} (?:[a-z]+ ){{1,3}}(?:d'avance|en avance).*)$", _new),
    (rf"^(?P<what>{BOOK} (?:de |d')?{N}\b(?: [a-z]+)?.*?) (?:a|pour|chez) (?P<who>{NAME})$", _new),
    (rf"^(?:ajoute|cree|ouvre|mets|fais|vends|enregistre|note|nouveau|nouvelle) ?(?:un |une )?(?P<what>(?:nouveau |nouvelle )?{BOOK} (?:de |d')?{N}\b(?: {SEATS})?.*?) (?:a|pour|chez|au nom de) (?P<who>{NAME})(?:[ ,]+(?:elle|il) .*)?$", _new),
    (rf"^(?:il |elle )?(?:lui en |lui |me |en )?(?:reste|restait) (?:combien|quoi)(?: (?:de |comme )?(?:{SEATS}|{BOOK}s?))?(?: (?:a|pour|chez|sur (?:le |la )?(?:carnet|forfait|carte) de) (?P<who>{NAME}))?$", _left),
    (rf"^combien (?:de |d')?(?:{SEATS} )?(?:il |elle )?(?:lui |en )?(?:reste(?:nt)?|a)(?:[- ]t[- ](?:il|elle))?(?: encore)?(?: de)?(?: {SEATS})?(?: (?:a|pour|chez) (?P<who>{NAME}))?$(?<!combien il a)", _left),
    (rf"^combien (?:de )?{SEATS} (?:reste|restantes?|a|pour|il reste)[a-z' -]*? (?:a|pour|chez) (?P<who>{NAME})$", _left),
    (rf"^(?:ou en est|c'est ou|montre(?:[- ]moi)?|ouvre|voir) (?:le |la )?{BOOK} (?:de |d')(?P<who>{NAME})$", _left),
    (rf"^(?:est[- ]ce que )?(?P<who>{NAME}) (?:a|a[- ]t[- ]elle|a[- ]t[- ]il) (?:encore |toujours )?(?:des |un |une |combien de )(?:{SEATS}|{BOOK})(?: (?:restantes?|en cours))?$", _left),
    (rf"^(?:qui (?:a|arrive|termine|finit|va finir|doit reprendre|n'a (?:bientot )?plus)|quels? (?:clients?|{BOOK}s)|quelles? (?:clientes?|{BOOK}s)|(?:montre(?:[- ]moi)? |voir )?(?:tous )?(?:mes|les)|liste(?:r)? (?:des|les|mes))\b(?=.*\b(?:{BOOK}s?|seances?)\b)(?!.*\b(?:demain|aujourd'hui|du jour|cadeau|fidelite|visite|abonnement|vitale|{SAME})\b).*$", _low),
    (rf"^(?P<how>enleve|retire|decompte|deduis|compte|coche|rends|remets|recredite|redonne) (?P<n>{N}) seances? (?:a|de|du carnet de|pour|sur le carnet de) (?P<who>{NAME})$", _adjust),
    (rf"^{SAY}(?P<who>{NAME}) (?:en est a|a (?:deja )?(?:fait|utilise|consomme)|a deja eu) (?:sa |ses )?(?P<n>{N})(?:e|eme|ieme)? seances?(?: deja| (?:sur|de) .*)?$", _adjust),
    (rf"^{SAY}(?P<who>{NAME}) (?:elle |il )?(?:me |m'|nous )?(?:doit(?: encore| toujours| me payer| payer)?|n'a (?:pas|toujours pas|pas encore|jamais) (?:encore )?(?:paye|regle)|pas (?:encore )?paye|(?:ne )?(?:paye|paie|regle)(?:ra)? (?:pas|jamais|plus)|a oublie de (?:me )?(?:payer|regler)|(?:me |nous )?(?:paiera|paye|reglera|regle)(?:ra)? (?:plus tard|la prochaine fois|apres|en fin de mois|a la fin(?: du mois)?)|part sans payer)(?: (?P<what>(?:sa |son |ses |la |le |les |l')(?!prochaine)[a-z' -]+?))?(?:[ ,:]*(?:de |d'|pour )?{EUR})?(?:[ ,]+(?P<w3>pour .+|de .+|d'.+|sur .+|la prochaine fois|demain|plus tard))?$", _owes),
    (rf"^{SAY}(?P<who>{NAME}) (?:elle |il )?(?:m'a |nous a |a |vient de |a enfin |a tout |m'a tout )(?:enfin |bien |tout )*(?:paye|payer|regle|regler|rembourse|rembourser|donne|verse)\b(?! (?:un |une )?{BOOK}| {N} {SEATS})(?: .*)?$", _settled),
    (rf"^(?P<who>(?!(?:c'est|tout|bon|oui|non|qui)\b){NAME}?)[ ,]+(?:c'est |tout est |c'est tout )(?:bon )?(?:regle|paye|bon|ok)$", _settled),
    (rf"^(?:c'est |tout est )?(?:regle|paye|bon) (?:pour|avec|par) (?P<who>{NAME})$|^(?P<w2>c'est (?:bon[ ,]+)?(?:regle|paye))$", None),
    (r"^(?:c'est )?(?:qui|combien) (?:est[- ]ce qu'?on |on |est[- ]ce que les clients |les clients |mes clients )?(?:me |nous )?(?:doi(?:t|vent)|n'a (?:pas|toujours pas|pas encore) (?:paye|regle)|reste a (?:payer|regler)).*$|^(?:montre(?:[- ]moi)? )?(?:mes |les |liste des )?(?:impayes|sommes? dues?|ardoises?|dettes|restes? a payer)(?: (?:de )?(?:mes |des )?clients?)?$|^qui (?:doit|a) (?:encore )?(?:me |nous )?(?:payer|des impayes).*$", _all_owed),
    (r"^(?:ajoute|cree|mets|propose|nouveau|nouvelle) ?(?:un |une |en )?(?:nouveau |nouvelle )?(?:supplement|option|extra)s? ?:? ?(?P<what>.+)$", _new_extra),
    (rf"^(?:change|modifie|passe|mets|fixe|note|compte) (?:le |la |l'|les )?(?:(?:prix|tarif|montant) )?(?:du |de la |de l'|de |d')?(?:[a-z-]+ ){{0,2}}?(?:de |d'|chez |pour )(?P<who>{NAME}?)(?: (?:demain|aujourd'hui|(?:le )?\d{{1,2}}(?:/\d{{1,2}})?|{SAME}))? (?:a|pour|c'est) {EUR}(?:[ ,]+(?:juste|seulement|que) .*)?$", _price_if_client),
    (rf"^(?:le (?:prix|tarif) (?:du rendez[- ]?vous )?(?:de |d'|pour )|(?:mets|note|compte) (?:le rendez[- ]?vous de )?)?(?P<who>{NAME})(?: (?:demain|aujourd'hui|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche))?[ ,]+(?:c'est|ce sera|ca fait|ca fera|sera a|est a|a|paiera|paie|paye|au prix de|pour) (?:au prix de |a )?{EUR}(?: (?:cette fois|demain|aujourd'hui|exceptionnellement|seulement))?$", _price),
    (rf"^(?:fais|fait|accorde|mets|applique) (?:une? (?:remise|reduction|rabais) (?:de )?)?(?:moins |-)?(?:{EUR}|\d{{1,3}} ?(?:%|pour ?cents?))(?: (?:de )?(?:remise|reduction|rabais|moins))?(?: (?:a|pour|sur le rendez[- ]?vous de) )(?P<who>{NAME}?)(?: (?:demain|aujourd'hui|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche))?(?: (?:pour|car|parce) .+)?$", _price),
    (rf"^(?:echange|inverse|intervertis|permute|swap)r? (?:les (?:rendez[- ]?vous|rdv|heures|places) (?:de |d')|le (?:rendez[- ]?vous|rdv) (?:de |d'))?(?P<a>{NAME}) (?:et|avec|contre) (?:celui (?:de |d')|le (?:rendez[- ]?vous|rdv) (?:de |d')|de |d')?(?P<b>{NAME}?)(?: (?:demain|aujourd'hui|{SAME}).*)?$", _swap),
    (rf"^(?P<ask>.+?),? (?:a la |a )meme (?:heure|temps) que (?:pour |celui de )?(?P<who>{NAME})$", _same_time),
    (rf"^(?:fais payer|compte|facture) (?:{EUR}|\d{{1,3}} ?(?:%|pour ?cents?)) (?:a|pour) (?P<who>{NAME}?)(?: .*)?$", _price),
    (rf"^(?:j'offre|offre|offert) (?:la |le |son |sa |ses )?(?:seance|rendez[- ]?vous|prestation|coupe|soin|visite) (?:a|de|pour) (?P<who>{NAME})(?: .*)?$", _price),
)


async def _settled_here(q: Ask) -> dict | None:
    return await _settled(q)


RULES = tuple((r, f or _settled_here) for r, f in RULES)


# ----------------------------------------------------------------------------- après l'accord

async def run(auth, p: dict) -> str:
    what = p["do"]
    if what == "supplement":
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            now = (await extras.by_service(conn, [UUID(p["service_id"])])).get(p["service_id"], [])
        same = next((x for x in now if x["name"].lower() == p["name"].lower()), None)
        new = extras.ExtraIn(id=same["id"] if same else None, name=p["name"], price_cents=p["cents"], minutes=p["minutes"])
        await extras.save(UUID(p["service_id"]), [*(extras.ExtraIn(**x) for x in now if x is not same), new], auth)
        return "/app/parametres?onglet=prestations"
    if what == "supplement_rdv":
        await extras.change(UUID(p["id"]), extras.ChosenIn(extras=p["extras"]), auth)
        return f"/app/agenda?rdv={p['id']}"
    if what == "prix_rdv":
        await extras.price(UUID(p["id"]), extras.PriceIn(cents=p["cents"]), auth)
        return f"/app/agenda?rdv={p['id']}"
    if what == "seance_manquee":
        if p["absent"]:
            from . import business
            await business.patch_booking(UUID(p["id"]), business.BookingPatch(status="no_show"), auth)
        await carnets.count_missed(UUID(p["id"]), carnets.MissedIn(count=True), auth)
        return f"/app/agenda?rdv={p['id']}"
    if what == "carnet":
        await carnets.add(UUID(p["client"]), carnets.PackIn(name=p["name"], total=p["total"], used=p["used"], service_id=p["service_id"]), auth)
    elif what == "carnet_faits":
        await carnets.correct(UUID(p["id"]), carnets.PackPatch(used=p["used"]), auth)
    elif what == "doit":
        await carnets.owe(UUID(p["client"]), carnets.DueIn(cents=p["cents"], what=p["what"], booking_id=p.get("booking_id")), auth)
    elif what == "regle":
        for i in p["ids"]:
            await carnets.settled(UUID(i), auth)
        if p["rest"]:
            await carnets.owe(UUID(p["client"]), carnets.DueIn(cents=p["rest"], what=p["what"]), auth)
    return f"/app/clients?fiche={p['client']}"


KINDS = ("seance_manquee", "supplement", "supplement_rdv", "prix_rdv", "carnet", "carnet_faits", "doit", "regle")


async def add_extra(q: Ask) -> dict | None:
    """« Rose veut aussi un nail art demain » : un supplément de sa prestation, sur son rendez-vous."""
    from .assistant_local import _fits
    c, _ = await q.client(q.part("who"))
    b = await about(q, c) if c else None
    if not b:
        return None
    row = await q.tools._booking(q.auth, str(b["id"]))
    new = said_extras(q.part("what"), await offered(q, str(row["service_id"])))
    if not new:
        return None
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        now = (await extras.of_bookings(conn, [row["id"]])).get(str(row["id"]), [])
    new = [x for x in new if x["id"] not in {y["id"] for y in now}]
    if not new:
        return _reply(f"C'est déjà noté sur son rendez-vous, {q.at(row)}.", context={"client_id": c["key"]})
    long, cents = sum(x["minutes"] for x in new), sum(x["price_cents"] for x in new)
    end = row["ends_at"] + timedelta(minutes=long)
    if long and row["ends_at"] > datetime.now(timezone.utc) and not await _fits(q.auth, q.t, str(row["resource_id"]), row["ends_at"], end):
        return _reply(f"Il faut {long} minutes de plus, et la place juste après {c['first_name']} n'est pas libre. Déplacez son rendez-vous, puis redemandez-moi.", ask=[f"Déplace {c['first_name']}"], context={"client_id": c["key"]})
    more = ", ".join(x for x in (f"+{euros(cents)}" if cents else "", f"fin à {end.astimezone(q.tz):%H:%M}" if long else "") if x)
    return {**_reply(CARD, context={"client_id": c["key"]}), "actions": [await q.card("supplement_rdv", {"id": str(row["id"]), "extras": [x["id"] for x in [*now, *new]]},
            f"{clients.fullname(c)}, {q.at(row)} : ajouter {' et '.join('« ' + x['name'] + ' »' for x in new)}{f' ({more})' if more else ''}. Aucun message ne part.")]}
