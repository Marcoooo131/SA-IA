"""Ce qu'un professionnel sait de ses clients et de sa journée, dit comme il le dit : une adresse, une allergie, « elle a payé »,
« c'est quoi la voiture de Benoît », « combien j'ai fait en octobre », « tous les mardis », « la fille de Rose », « qui est libre à 8h »."""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone

from ..db import fetch_all, tx
from ..words import chez
from . import agenda, clients, promotions
from .assistant_suite import POSE, WHEN, WHO, Ask, _again, _h, _list, _reply, _row, _s
from .understand import DAYS, MONTHS, day_name, find_period, find_time, plain

NAME = r"[a-z-]+(?: (?:le |la |de |du )?[a-z-]+)?"
KIN = r"(?:petite?s?[- ])?(?:fille|fils|mere|maman|pere|papa|mari|femme|niece|neveu|petite?|soeur|frere|copine|copain|amie?|voisine?|cousine?|grand[- ]?mere|grand[- ]?pere|enfant|bebe|conjointe?|compagne|compagnon|collegue|belle[- ]?mere|belle[- ]?fille|belle[- ]?soeur)"
STREET = r"\d{1,4} ?(?:bis |ter |b |t )?,? ?(?:rue|avenue|av|boulevard|bd|allees?|impasse|chemin|route|place|quai|cours|square|passage|sentier|residence|lotissement|hameau|zone|za|zi|lieu[- ]dit)\b"
READY = "Voici ce que je propose. Rien ne change tant que vous ne confirmez pas."


def _cap(x: str) -> str:
    return x[:1].upper() + x[1:]


async def _write(q: Ask, c: dict, text: str, lead: str = READY) -> dict:
    return {**_reply(lead, context={"client_id": c["key"]}), "actions": [await q.card("client_note", {"id": c["key"], "text": text}, f"Ajouter à la fiche de {clients.fullname(c)} : « {text} »")]}


# ----------------------------------------------------------------------------- adresses

async def _lives(q: Ask) -> dict | None:
    """« Yvonne habite 12 rue des Lilas à Nantes », « adresse de Nora : … »."""
    c, problem = await q.client(q.part("who")) if q.m["who"] else ((await _spoken_of(q)), None)
    if not c:
        return problem
    where = _cap(re.sub(r"(?i)^(?:au|à|a|c'est|est) (?=\d)", "", re.sub(r"(?i)[ ,]+(?:pour|lors de) (?:la|le|les|sa|son|ses|notre|chaque|tous) .*$", "", q.part("where"))))
    if len(where) < 4:
        return None
    return {**_reply("Voici ce que je propose. Elle servira à chaque rendez-vous chez cette personne.", context={"client_id": c["key"]}), "actions": [await q.card("client_modifier", {"id": c["key"], "set": {"address": where[:300]}}, f"{clients.fullname(c)} : adresse « {where[:300]} »")]}


async def _spoken_of(q: Ask) -> dict | None:
    key = q.client_id or q.ctx.get("client_id")
    if not key:
        return None
    from .assistant_local import _who
    return (await _who(q.auth, [], key))[0]


async def _at_address(q: Ask) -> dict | None:
    """« Mets Karim lundi à onze heures, adresse 3 rue du port » : l'adresse ne se perd pas."""
    if re.match(r"(?:note|retiens)\b.*:", q.said):   # une note qui contient une adresse reste une note, en entier
        return None
    out = await _again(q, q.part("ask"), address=_cap(q.part("where"))[:300])
    return None if out["text"].startswith("Je n'ai pas") else out


async def _tell(q: Ask) -> dict | None:
    """« C'est où chez Paul ? », « c'est quoi la voiture de Benoît ? » : ce que la personne a donné, tel quel."""
    c, problem = await q.client(q.part("who") or q.part("w2"))
    if not c:
        return problem
    what = (q.m["what"] or "adresse") if "what" in q.m.groupdict() else "adresse"
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        where, told = clients.place(await clients.address_of(conn, c["key"])), await clients.told(conn, c["key"])
        kept = (await clients._load(conn, c["key"]))["note"] or ""
    ctx, page = {"client_id": c["key"]}, f"/app/clients?fiche={c['key']}"
    if what == "adresse":
        if not where:
            return _reply(f"Je n'ai pas d'adresse pour {clients.fullname(c)}. Dites « {c['first_name']} habite 12 rue… » et je la garde.", [_row("Ouvrir sa fiche", "", page)], context=ctx)
        from urllib.parse import quote
        return _reply(f"{clients.fullname(c)} : {where}.", [_row("Y aller", where, f"https://www.google.com/maps/dir/?api=1&destination={quote(where)}"), _row("Ouvrir sa fiche", "", page)], context=ctx)
    said = told["answers"] if told else []
    stem = {"voiture": "vehicul", "vehicule": "vehicul", "auto": "vehicul", "kilometrage": "kilom", "panne": "constat|besoin|panne", "budget": "budg", "surface": "surface", "plaque": "plaque|immatric"}.get(what, what[:6])
    hit = [a for a in said if re.search(stem, plain(a["question"]))]
    note = [x for x in kept.split("\n") if re.search(stem[:7], plain(x))]
    if hit or note:
        return _reply(f"{clients.fullname(c)} : {_list([*[a['display'] for a in hit], *note])}.", [_row(a["display"], a["question"], None) for a in said if a not in hit][:6] + [_row("Ouvrir sa fiche", "", page)], context=ctx)
    if said:
        return _reply(f"{c['first_name']} n'a rien indiqué là-dessus. Voici sa dernière demande.", [_row(a["display"], a["question"], None) for a in said[:8]], context=ctx)
    return _reply(f"Rien n'est noté là-dessus pour {clients.fullname(c)}. Dites « Note pour {c['first_name']} : … » et je le garde.", [_row("Ouvrir sa fiche", "", page)], context=ctx)


# ----------------------------------------------------------------------------- payé, allergique, prêt

async def _paid(q: Ask) -> dict | None:
    """« Rose a payé l'acompte de 600 euros » : payé, surtout pas « reste à payer »."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    m = re.search(r"(\d+(?:[.,]\d{1,2})?) ?(?:€|euros?)", q.said)
    owes = bool(re.search(r"\bdoit\b|\bpas (?:encore )?(?:paye|regle)|\bjamais (?:paye|regle)|\bme doit\b|\b(?:paye|paie|regle)(?:ra)? (?:pas|jamais)\b", q.said))
    part = next((x for x in ("l'acompte", "le solde", "la moitie", "les arrhes", "sa seance", "la facture") if x in q.said), "").replace("moitie", "moitié").replace("seance", "séance")
    text = f"{q.today:%d/%m/%Y} : {'reste à payer' if owes else 'a payé'}{' ' + part if part else ''}{f' {m[1]} €' if m else ''}"
    return await _write(q, c, text, "Veanio ne suit pas les paiements de vos clients, mais je peux l'écrire sur sa fiche : vous le verrez à sa prochaine visite.")


async def _likes(q: Ask) -> dict | None:
    """« Nora est allergique à l'ammoniaque », « Rose préfère le matin » : sur sa fiche, et rappelé à chaque réservation."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem if problem and not problem.get("unknown") else None
    what = q.part("what")
    if re.match(r"allergi", plain(what)):
        return await _write(q, c, _cap(what), "Je le note sur sa fiche, et je vous le rappelle à chaque réservation. Gardez l'essentiel, sans détail médical. Rien ne change tant que vous ne confirmez pas.")
    return await _write(q, c, _cap(what), "Je peux le noter sur sa fiche : je vous le rappelle à chaque réservation. Rien ne change tant que vous ne confirmez pas.")


async def _kid(q: Ask) -> dict | None:
    """« Tom, le fils de Rose, est allergique aux arachides, note-le » : sur la fiche de Rose, avec le nom de Tom."""
    c, _ = await q.client(q.part("who"))
    if not c or find_time(q.said):
        return None
    kid = re.sub(r"(?i)(?:\s+de|\s*d['’])$", "", q.part("kid")).strip(" ,")
    return await _write(q, c, _cap(f"{kid} {q.part('what')}"), "Je le note sur sa fiche, et je vous le rappelle à chaque réservation. Gardez l'essentiel, sans détail médical. Rien ne change tant que vous ne confirmez pas.")


async def _ready(q: Ask) -> dict | None:
    """« La Clio de Nora sera prête à 17h, préviens-la »."""
    from .assistant_local import write_to
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    thing, when = q.part("thing"), re.sub(r"(?i)^a (?=\d|midi)", "à ", q.part("when"))
    state = q.part("state").lower().replace("prete", "prête").replace("reparee", "réparée").replace("repare", "réparé").replace("terminee", "terminée").replace("arrivee", "arrivée").replace("pret", "prêt")
    verb = "sera" if "sera" in q.said else "est"
    lead = "votre" if not thing.endswith("s") else "vos"
    return {**await write_to(q.auth, q.t, q.tools, c, f"Bonjour {c['first_name']}, {lead} {thing} {verb} {state}{' ' + when if when else ''}. À bientôt {chez(q.t['name'])}."), "context": {"client_id": c["key"]}}


# ----------------------------------------------------------------------------- pour quelqu'un de la famille, toutes les semaines, deux prestations

async def _for_kin(q: Ask) -> dict | None:
    """« Mets la fille de Rose samedi 14h » : un rendez-vous de plus, jamais celui de Rose qu'on déplace."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    kin = f"{'sa' if q.m['det'] in ('la', 'sa', 'une') or (q.m['det'] == 'l' and q.m['kin'].endswith('e')) else 'son'} {q.part('kin')}"
    start, end = q.m.start("det"), q.m.end("who")
    raw = f"{q.raw[:start]}{clients.fullname(c)}{q.raw[end:]}" if len(q.raw) == len(q.said) else f"{q.said[:start]}{clients.fullname(c)}{q.said[end:]}"
    out = await _again(q, raw, note=f"Pour {kin}", fresh=True)
    if not out["actions"]:
        return out
    return {**out, "text": f"Un rendez-vous de plus, pour {kin}, au nom de {clients.fullname(c)}. Celui de {c['first_name']} ne bouge pas. Pour une fiche à part, dites « Nouveau client » avec son nom."}


async def _another(q: Ask) -> dict:
    """« Rose, mais pas Rose Petit, une autre Rose »."""
    first = _cap(q.part("first"))
    return {**_reply(f"Une autre {first} : quel est son nom, et son numéro si vous l'avez ?"), "context": {"intent": "qui", "said": f"Nouveau client {first} … {q.part('rest')} {q.part('when')}".strip()[:200]}}


async def _weekly(q: Ask) -> dict | None:
    """« Nora tous les mardis à 10h » : une carte, plusieurs rendez-vous."""
    if not (await q.client(q.part("who")))[0]:
        return None
    every = 2 if re.search(r"sur deux|deux semaines|quinze jours|15 jours", q.said) else 1
    n = q.m["n"] and (int(q.m["n"]) if q.m["n"].isdigit() else {"un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6}.get(q.m["n"], 0))
    unit = q.m["unit"] or ""
    count = 6 if not n else n if unit.startswith("fois") else max(1, round(n * (52 / 12 if unit.startswith("mois") else 1) / every))
    count = max(2, min(26, count))
    day = DAYS.index(q.m["day"] or q.m["day2"])
    first = q.today + timedelta(days=(day - q.today.weekday()) % 7 or 7)
    rest = re.sub(r"\s+", " ", q.part("rest") or "")
    out = await _again(q, f"Mets {q.part('who')} le {first.day}/{first.month:02d} à {q.part('at')} {rest}".strip(), weekly=(every, count), fresh=True)
    if out["actions"] and not n:
        out["text"] = f"{count} rendez-vous d'un coup. Pour un autre nombre, dites par exemple « pendant 3 mois ». Rien n'est réservé tant que vous ne confirmez pas."
    return out


# ----------------------------------------------------------------------------- chiffres et heures, sur la bonne période

def past_period(t: str, today: date) -> tuple[date, date, str] | None:
    """La période passée dont on demande le chiffre : « en octobre », « cette année », « en 2025 »."""
    end = lambda y, m: (date(y, m, 28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)   # noqa: E731
    if m := re.search(rf"\b(?:en |au mois d(?:e |')|mois d(?:e |')|de |d')?({'|'.join(MONTHS)})(?: (20\d\d))?\b", t):
        k = MONTHS.index(m[1]) + 1
        y = int(m[2]) if m[2] else today.year - (k > today.month)
        return date(y, k, 1), end(y, k), f"en {['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][k - 1]} {y}"
    if re.search(r"\b(?:cette annee|depuis (?:janvier|le debut de l'annee))\b", t):
        return date(today.year, 1, 1), today, "depuis le 1er janvier"
    if re.search(r"\bl'(?:annee|an) (?:derniere?|passee?)\b", t):
        return date(today.year - 1, 1, 1), date(today.year - 1, 12, 31), f"en {today.year - 1}"
    if m := re.search(r"\ben (20\d\d)\b", t):
        return date(int(m[1]), 1, 1), date(int(m[1]), 12, 31), f"en {m[1]}"
    if re.search(r"\b(?:ce|dernier) trimestre\b", t):
        q0 = date(today.year, 3 * ((today.month - 1) // 3) + 1, 1)
        return (q0, today, "ce trimestre") if "ce trim" in t else ((q0 - timedelta(days=1)).replace(day=1) - timedelta(days=62)).replace(day=1) and _quarter_before(q0)
    a, b, label = find_period(t, today)
    return (a, b or a, label) if a else None


def _quarter_before(q0: date) -> tuple[date, date, str]:
    last = q0 - timedelta(days=1)
    return date(last.year, last.month - 2, 1), last, "le trimestre dernier"


async def _worked(q: Ask, a: date, b: date) -> list[dict]:
    lo, hi = datetime.combine(a, time(0), q.tz), min(datetime.combine(b + timedelta(days=1), time(0), q.tz), datetime.now(timezone.utc))
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        return await fetch_all(conn, f"SELECT b.starts_at, b.ends_at, b.resource_id, r.name AS who, {await promotions.revenue_sql(conn)} AS cents FROM booking b JOIN service s ON s.id = b.service_id JOIN resource r ON r.id = b.resource_id"
                                     " WHERE b.status IN ('confirmed', 'completed') AND b.starts_at >= :a AND b.starts_at < :b", a=lo, b=hi)


async def _earned(q: Ask) -> dict | None:
    """« Combien j'ai fait en octobre ? » : le chiffre de ce mois-là, pas celui des 30 derniers jours."""
    from .assistant_site import _euros
    p = past_period(q.said, q.today)
    if not p:
        return None
    if not q.boss:
        return _reply("Les chiffres sont réservés au responsable.")
    a, b, label = p
    if a > q.today:
        return None
    rows = await _worked(q, a, b)
    if not rows:
        return _reply(f"Aucun rendez-vous honoré {label} dans Veanio.", [_row("Voir l'agenda", "", f"/app/agenda?jour={a}")])
    bare = sum(r["cents"] is None for r in rows)
    if bare == len(rows):
        return _reply(f"{len(rows)} rendez-vous honoré{_s(len(rows))} {label}, sans prix : je ne peux pas dire combien.", [_row("Mettre vos prix", "", "/app/parametres?onglet=prestations")])
    return _reply(f"Environ {_euros(sum(r['cents'] or 0 for r in rows))} {label}, d'après vos prix, pour {len(rows)} rendez-vous honoré{_s(len(rows))}. Ce n'est pas votre caisse." + (f" {bare} sans prix, non compté{_s(bare)}." if bare else ""),
                  [_row("Tout en tableau", "Vos rendez-vous et leurs prix, dans Excel", "/app/profil")])


async def _hours_of(q: Ask) -> dict | None:
    """« Combien d'heures a fait Martine ce mois-ci ? » : la durée de ses rendez-vous honorés."""
    who = await q.someone(q.part("who"))
    if not who:
        return None
    if not q.boss:
        return _reply("Les heures de l'équipe sont réservées au responsable.")
    a, b, label = past_period(q.said, q.today) or (q.today.replace(day=1), q.today, "ce mois-ci")
    rows = [r for r in await _worked(q, a, b) if r["resource_id"] == who["id"]]
    total = int(sum((r["ends_at"] - r["starts_at"]).total_seconds() for r in rows) // 60)
    text = f"{who['name']}, {label} : {total // 60} h{f' {total % 60:02d}' if total % 60 else ''} de rendez-vous honorés, {len(rows)} en tout." if rows else f"{who['name']} n'a aucun rendez-vous honoré {label}."
    return _reply(f"{text} Ses heures de présence se tiennent dans Employés.", [_row("Heures du mois", "Présence, heures en plus, export", "/app/employes?onglet=heures")])


# ----------------------------------------------------------------------------- qui, à quelle heure

async def _who_is_at(q: Ask) -> dict | None:
    """« C'est qui à 11h15 demain ? »."""
    at = find_time(q.said)
    if not at:
        return None
    a = find_period(q.said, q.today)[0] or q.today
    rows = [b for b in (await agenda.agenda(a, a, q.auth))["bookings"] if b["status"] in ("confirmed", "completed")]
    moment = datetime.combine(a, at, q.tz)
    hit = [b for b in rows if b["starts_at"] <= moment < b["ends_at"]]
    day = "aujourd'hui" if a == q.today else "demain" if a == q.today + timedelta(days=1) else day_name(a)
    if not hit:
        near = min(rows, key=lambda b: abs(b["starts_at"] - moment), default=None)
        return _reply(f"Personne {day} à {_h(at)}." + (f" Le plus proche : {q.name(near)}, à {_h(near['starts_at'].astimezone(q.tz))}." if near else ""), [_row("Voir la journée", "", f"/app/agenda?jour={a}")])
    return _reply(f"{_list([f'{q.name(b)}, {_h(b['starts_at'].astimezone(q.tz))}, « {b['service_name']} »' for b in hit])}.", [_row(q.name(b), b["service_name"], f"/app/agenda?rdv={b['id']}") for b in hit],
                  context={"client_id": (hit[0].get("client") or {}).get("key"), "booking_id": str(hit[0]["id"])} if (hit[0].get("client") or {}).get("key") else {})


async def _who_is_free(q: Ask) -> dict | None:
    """« Qui est libre demain à 8h ? » : l'équipe, personne par personne."""
    from .assistant_local import _fits
    at, team = find_time(q.said), [p for p in await q.team() if p["is_active"]]
    a = find_period(q.said, q.today)[0] or q.today
    if not at or len(team) < 2:
        return None
    start = datetime.combine(a, at, q.tz)
    known = await q.tools.services(q.auth, q.t)
    long = min((s["duree_min"] for s in known["prestations"]), default=30)
    free = [p for p in team if await _fits(q.auth, q.t, str(p["id"]), start, start + timedelta(minutes=long))]
    day = "aujourd'hui" if a == q.today else "demain" if a == q.today + timedelta(days=1) else day_name(a)
    return _reply(f"{_list([p['name'] for p in free])} : libre{_s(len(free))} {day} à {_h(at)}." if free else f"Personne n'est libre {day} à {_h(at)}.", [_row("Voir la journée", "", f"/app/agenda?jour={a}")])


async def _all_day_at(q: Ask) -> dict | None:
    """« Mets une journée entière chez Rose le 12 pour le carrelage », « je serai chez Rose du 11 au 15 » : le temps est pris, avec son nom dessus."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    from .assistant_site import span
    a, b = span(q.said, q.today) or (None, None)
    if not a or a < q.today:
        return None
    hours = re.search(r"\d ?h", q.said)
    if hours:
        return None
    lo, hi = datetime.combine(a, time(0), q.tz), datetime.combine(b + timedelta(days=1), time(0), q.tz)
    when = day_name(a) if a == b else f"du {day_name(a)} au {day_name(b)}"
    what = f"Chantier chez {clients.fullname(c)}" if "chantier" in q.said else f"Chez {clients.fullname(c)}"
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        where = clients.place(await clients.address_of(conn, c["key"]))
        n = len(await fetch_all(conn, "SELECT 1 FROM booking WHERE status = 'confirmed' AND starts_at < :b AND ends_at > :a", a=lo, b=hi))
    me = await q.rows("SELECT id FROM resource WHERE user_id = :u AND is_active", u=q.auth.user_id)
    return {**_reply(READY + (f" Son adresse : {where}." if where else ""), context={"client_id": c["key"]}),
            "actions": [await q.card("fermer", {"resource_id": str(me[0]["id"]) if me else None, "a": lo.isoformat(), "b": hi.isoformat(), "reason": what[:100]},
                                     f"{what}, {when}, toute la journée. Aucun autre client ne pourra réserver sur ce temps." + (f" {n} rendez-vous déjà pris reste{'nt' if n > 1 else ''} en place." if n else ""))]}


async def _how_much(q: Ask) -> dict | None:
    """« C'est combien la couleur ? » : son prix et sa durée."""
    from .assistant_local import _named_services
    from .assistant_site import _euros
    named = _named_services(q.part("what") or q.part("w2"), [], await q.tools.services(q.auth, q.t))[0]
    if not named or len(named) > 4:
        return None
    from . import settings_api
    full = {str(s["id"]): s for s in await settings_api.list_services(q.auth)}
    long = lambda n: f"{n // 60} h{f' {n % 60:02d}' if n % 60 else ''}" if n >= 60 else f"{n} min"   # noqa: E731
    show = lambda s: (("à partir de " if s.get("price_from") else "") + _euros(s["price_cents"])) if s.get("price_cents") is not None else s.get("price_display") or "sans prix affiché"   # noqa: E731
    rows = [_row(s["nom"], f"{show(full[s['id']])}, {long(s['duree_min'])}", "/app/parametres?onglet=prestations") for s in named]
    return _reply(f"« {named[0]['nom']} » : {rows[0]['sub']}." if len(rows) == 1 else "Voici vos prix.", [] if len(rows) == 1 else rows)


async def _best(q: Ask) -> dict | None:
    """« Qui sont mes meilleurs clients ? » : les plus fidèles, d'après leurs visites."""
    if not q.boss:
        return _reply("Les chiffres sont réservés au responsable.")
    from .assistant_site import _euros
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        rows = await fetch_all(conn, f"SELECT c.client_id, max(c.first_name) AS first_name, max(c.last_name) AS last_name, count(*)::int AS n, coalesce(sum({await promotions.revenue_sql(conn)}), 0)::bigint AS cents FROM booking b"
                                     " JOIN service s ON s.id = b.service_id JOIN case_file f ON f.id = b.case_file_id JOIN contact c ON c.id = f.contact_id WHERE b.status IN ('confirmed', 'completed') AND b.starts_at < now() AND c.client_id IS NOT NULL"
                                     " GROUP BY c.client_id ORDER BY 5 DESC, 4 DESC LIMIT 5")
    if not rows:
        return _reply("Aucune visite pour l'instant.")
    name = lambda r: " ".join(x for x in (r["first_name"], r["last_name"]) if x)   # noqa: E731
    what = lambda r: f"{r['n']} visite{_s(r['n'])}" + (f", environ {_euros(int(r['cents']))}" if r["cents"] else "")   # noqa: E731
    return _reply(f"{name(rows[0])} : {what(rows[0])}.", [_row(name(r), what(r), f"/app/clients?fiche={r['client_id']}") for r in rows])


async def _how_many(q: Ask) -> dict | None:
    """« Combien de clientes j'ai eu en décembre ? »."""
    p = past_period(q.said, q.today)
    if not p or p[0] > q.today:
        return None
    a, b, label = p
    lo, hi = datetime.combine(a, time(0), q.tz), min(datetime.combine(b + timedelta(days=1), time(0), q.tz), datetime.now(timezone.utc))
    r = (await q.rows("SELECT count(*)::int AS n, count(DISTINCT c.client_id)::int AS people FROM booking b LEFT JOIN case_file f ON f.id = b.case_file_id LEFT JOIN contact c ON c.id = f.contact_id"
                      " WHERE b.status IN ('confirmed', 'completed') AND b.starts_at >= :a AND b.starts_at < :b", a=lo, b=hi))[0]
    return _reply(f"{r['people'] or 'Aucun'} client{_s(r['people'])} {label}, pour {r['n']} rendez-vous." if r["n"] else f"Aucun rendez-vous honoré {label}.", [_row("Voir l'agenda", "", f"/app/agenda?jour={a}")])


WISHES = {"bonne annee": "une très bonne année", "une bonne annee": "une très bonne année", "la bonne annee": "une très bonne année", "bon anniversaire": "un bon anniversaire", "un bon anniversaire": "un bon anniversaire", "joyeux anniversaire": "un joyeux anniversaire",
          "son anniversaire": "un bon anniversaire", "bonnes fetes": "de bonnes fêtes", "de bonnes fetes": "de bonnes fêtes", "joyeux noel": "un joyeux Noël", "un joyeux noel": "un joyeux Noël", "bon retablissement": "un bon rétablissement", "un bon retablissement": "un bon rétablissement"}


async def _wish(q: Ask) -> dict | None:
    """« Un mot à Karim pour lui souhaiter bonne année » : c'est ce qu'il dit, pas une relance."""
    from .assistant_local import write_to
    c, problem = await q.client(q.part("who"))
    if not c or plain(q.part("what")) not in WISHES:
        return problem if not c else None
    return {**await write_to(q.auth, q.t, q.tools, c, f"Bonjour {c['first_name']}, je vous souhaite {WISHES[plain(q.part('what'))]}. À bientôt {chez(q.t['name'])}."), "context": {"client_id": c["key"]}}


async def _remind_them(q: Ask) -> dict | None:
    """« Rappelle à Nora son rendez-vous » : un message, pas un appel."""
    from .assistant_local import _next_booking, write_to
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    b = await _next_booking(q.auth, c["key"])
    if not b:
        return _reply(f"{c['first_name']} n'a pas de rendez-vous à venir.")
    d = datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)
    return {**await write_to(q.auth, q.t, q.tools, c, f"Bonjour {c['first_name']}, je vous rappelle votre rendez-vous {day_name(d.date())} à {_h(d)}, {chez(q.t['name'])}. À bientôt !"), "context": {"client_id": c["key"]}}


async def _also(q: Ask) -> dict | None:
    """« Rose veut aussi une couleur demain » : son rendez-vous s'allonge, avec la seconde prestation écrite dessus."""
    from .assistant_carnet import add_extra
    from .assistant_local import _fits, _named_services, _next_booking
    if out := await add_extra(q):
        return out
    named = _named_services(q.part("what"), [], await q.tools.services(q.auth, q.t))[0]
    if len(named) != 1 or find_time(q.said):   # une heure est dite : c'est un rendez-vous à part
        return None
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    b = await _next_booking(q.auth, c["key"])
    if not b:
        return _reply(f"{c['first_name']} n'a pas de rendez-vous à venir. Dites le jour et l'heure pour le créer.")
    day = find_period(q.said, q.today)[0]
    if day and datetime.fromisoformat(b["starts_at"]).astimezone(q.tz).date() != day:
        return None
    row, s = await q.tools._booking(q.auth, b["id"]), named[0]
    end, now = row["ends_at"] + timedelta(minutes=s["duree_min"]), int((row["ends_at"] - row["starts_at"]).total_seconds() // 60)
    if not await _fits(q.auth, q.t, str(row["resource_id"]), row["ends_at"], end):
        return _reply(f"« {s['nom']} » prend {s['duree_min']} minutes de plus, et la place juste après {c['first_name']} n'est pas libre. Déplacez son rendez-vous, puis redemandez-moi.", ask=[f"Déplace {c['first_name']}"], context={"client_id": c["key"]})
    return {**_reply(READY, context={"client_id": c["key"]}), "actions": [await q.card("rallonger", {"id": str(b["id"]), "minutes": now + s["duree_min"], "note": f"Puis {s['nom']}"},
                                                                                     f"{clients.fullname(c)}, {q.at(row)} : ajouter « {s['nom']} », fin à {_h(end.astimezone(q.tz))}. Aucun message ne part.")]}


async def _until_noon(q: Ask) -> dict | None:
    """« Demain je finis à midi » : la suite de la journée est fermée."""
    at = find_time(q.said)
    a = find_period(q.said, q.today)[0] or q.today
    return await _again(q, f"Ferme le {a.day}/{a.month:02d} à partir de {_h(at)}") if at else None


OWN = r"(?!qui\b|quand\b|combien\b|je\b|j'|tu\b|il\b|elle\b|on\b|vous\b|nous\b|c'est\b)"
SAME = "|".join(DAYS)
RULES = (
    (rf"^(?P<ask>(?:{POSE} |(?=.*\d ?h)(?:[a-z' -]+ )?(?:chez|pour|avec) ).+?)[ ,;:]+(?:(?:a |c'est )?(?:l'|son )?adresse(?: c'est)? ?:? ?|c'est (?:au )?|au )?(?P<where>{STREET}.*)$", _at_address),
    (rf"^{OWN}(?P<who>{NAME}) (?:habite|a demenage|demenage|loge|est domiciliee?)(?: maintenant| desormais)? (?:au |a |c'est )?(?P<where>.{{4,}})$", _lives),
    (rf"^(?:change |modifie |note |ajoute |mets )?(?:l'|la nouvelle |son |sa )?adresse (?:de |d'|chez )(?P<who>{NAME}?) ?(?:,|:|c'est|est|par|en) ?(?:au )?(?P<where>(?!mail\b|e-?mail\b).{{4,}})$", _lives),
    (rf"^(?:mets |note |ajoute |c'est )?(?:son |l')?adresse(?: c'est| est)? ?:? ?(?:au )?(?P<where>{STREET}.*)(?P<who>)$", _lives),
    (rf"^(?:c'est ou|ou (?:est[- ]ce|habite|c'est)|c'est (?:a )?quelle adresse)(?: chez| pour)? (?P<who>{NAME})$", _tell),
    (rf"^(?:c'est quoi |quelle? (?:est |etait )?|rappelle[- ]moi |donne[- ]moi |dis[- ]moi |il a quoi comme |elle a quoi comme )?(?:la |le |l'|les |son |sa |ses )?(?P<what>voiture|vehicule|auto|plaque|kilometrage|panne|projet|surface|budget|demande|reponses?|adresse|digicode|code|formule|teinte|couleur|taille|pointure)s? (?:de |d'|du |a |chez )(?P<who>{NAME})$", _tell),
    (rf"^(?P<who>{NAME}) (?:elle |il )?(?:m'|nous |vient de |m'a |a |n'a |me |nous a |ne m'a |ne nous a |n'a toujours )*(?:deja |bien |toujours |encore |tout |pas |jamais )*(?:paye|regle|doit|doit encore)\b(?! par)(?: .*)?$", _paid),
    (rf"^(?:note (?:bien )?que |retiens que |attention |sache que )?(?P<kid>(?:[a-z-]+[ ,]+)?(?:le |la |les |son |sa )?(?:fils|fille|petite?|bebe|enfants?|mari|femme|mere|pere|jumeaux|jumelles) (?:de |d'))(?P<who>{NAME}?) (?P<what>(?:est|a|ne|n'|sont|fait|mange|prend|dort)\b.+?)(?:[ ,]+(?:note|retiens|marque|garde)(?:[- ]?(?:le|ca|la))?)?$", _kid),
    (rf"^(?:note (?:bien )?que |retiens que |attention |sache que )?{OWN}(?P<who>{NAME}?) (?:elle |il )?(?:est |a une )(?P<what>allergi.+?)(?:[ ,]+(?:note|retiens|marque)(?:[- ]?(?:le|ca))?)?$", _likes),
    (rf"^(?:note (?:bien )?que |retiens que )?{OWN}(?P<who>{NAME}) (?:elle |il )?(?P<what>(?:n'aime pas|aime|adore|deteste|prefere (?:le|la|les|l'|qu)|ne supporte pas|ne veut (?:jamais|que)|veut toujours|vient toujours)(?! (?:.* )?(?:{SAME}|demain|aujourd'hui)\b)\b.+)$", _likes),
    (rf"^(?:la |le |l'|les |sa |son )(?P<thing>[a-z0-9-]+(?: [a-z0-9-]+)?) (?:de |d')(?P<who>{NAME}) (?:est |sera |sont |seront )(?P<state>pret(?:e|s|es)?|repare(?:e|s|es)?|fini(?:e|s|es)?|termine(?:e|s|es)?|arrive(?:e|s|es)?)(?: (?P<when>(?:a |vers |demain|ce |cet |{SAME}).*?))?(?:[ ,]+(?:et )?(?:tu peux )?(?:la |le |lui )?(?:previens|dis|avertis|prevenir|ecris)(?:[- ](?:la|le|lui|les))?)?$", _ready),
    (rf"^(?:{POSE}|cale) (?:un (?:rendez[- ]?vous|rdv) (?:pour |a ))?(?P<det>la|le|l|sa|son|une?)(?:'| )(?P<kin>{KIN}) (?:de |d'|a )(?P<who>{WHO}) (?={WHEN}).*$", _for_kin),
    (rf"^(?:{POSE} )?(?P<first>[a-z-]+)(?: (?P<rest>.*?))?[ ,]+(?:mais )?(?:pas (?:la |celle de d'habitude|(?P=first) [a-z-]+)[ ,]+)?(?:une? autre|une? nouve(?:lle|au)|pas la meme) (?P=first)(?: (?P<when>.+))?$", _another),
    (rf"^(?:{POSE} )?(?P<who>{WHO}) (?:tous les (?P<day>{SAME})s?|(?:un|1) (?P<day2>{SAME}) sur deux)(?: (?:sur deux|toutes les deux semaines))?(?: (?:a|vers))? (?P<at>\d{{1,2}} ?h(?: ?[0-5]\d)?)(?:(?: pendant| sur| pour)? (?P<n>\d{{1,2}}|une?|deux|trois|quatre|cinq|six) (?P<unit>semaines?|mois|fois))?(?P<rest>.*)$", _weekly),
    (rf"^(?=.*\b(?:chez|chantier)\b)(?:mets |bloque |reserve |note |prevois |je (?:serai|suis|vais etre) |on sera )?(?:(?:une |la |toute la |les )?journees? (?:entieres?|completes?)? ?|du .+? )?(?:chez |chantier (?:chez |de |d')?)(?P<who>{NAME}) (?:(?:le |du |de |tout|demain|toute|pendant|{SAME}).*)$", _all_day_at),
    (rf"^bloque (?:du |de |le ).*\bchantier (?:chez |de |d')?(?P<who>{NAME})$", _all_day_at),
    (rf"^(?:ecris|envoie|prepare|fais)(?:[- ]moi)? (?:un |une )?(?:petit |gentil )*(?:mot|message|sms|mail|e-?mail|texto|carte) (?:a |pour )(?P<who>{NAME}) pour (?:lui )?souhaiter (?P<what>.+)$", _wish),
    (rf"^souhaite (?P<what>.+?) a (?P<who>{NAME})$", _wish),
    (rf"^rappelle(?:r)? a (?P<who>{NAME}) (?:son|qu'(?:elle|il) a) (?:un )?(?:rendez[- ]?vous|rdv)\b.*$", _remind_them),
    (rf"^(?P<who>{NAME}) (?:elle |il )?(?:veut|voudrait|fait|fera|prend|prendra|demande) (?:aussi|en plus) (?:une? |la |le )?(?P<what>[a-z' -]+?)(?: (?:demain|aujourd'hui|{SAME}).*)?$", _also),
    (rf"^(?:r?ajoute|mets) (?:une? |la |le )?(?P<what>[a-z' -]+?) (?:en plus )?(?:a|au rendez[- ]?vous de|sur le rendez[- ]?vous de|sur le rdv de) (?P<who>{NAME})(?: en plus)?(?: (?:demain|aujourd'hui|{SAME}).*)?$", _also),
    (r"^(?:c'est |ca fait |ca coute |on prend |je prends |ca vaut )?combien (?:c'est |ca coute |coute |vaut |fait |pour )?(?:la |le |les |une? |pour une? |l'|mon |ma )(?P<what>(?!journee|semaine|abonnement|sms|rendez|rdv|temps)[a-z0-9' -]+)$|^(?:quel est |c'est quoi |donne[- ]moi )?(?:le |mon )?(?:prix|tarif) (?:de |d'|du |pour )(?:la |le |l'|une? |ma |mon )?(?P<w2>[a-z0-9' -]+)$", _how_much),
    (r"^(?:qui (?:est|sont) )?(?:ma|mon|mes|la|le|les) (?:meilleure?s?|plus fideles?) (?:cliente?s?)$|^(?:qui (?:est|sont) )?(?:ma|mon|mes|la|le|les) cliente?s? (?:la |le |les )?(?:plus fideles?|meilleure?s?|plus reguliere?s?)$|^qui (?:vient|depense) le plus\b.*$", _best),
    (r"^combien (?:de |d')(?:cliente?s?|personnes?|rendez[- ]?vous|rdvs?|visites?) (?:est[- ]ce que )?(?:j'ai|on a|ai[- ]je)? ?(?:eue?s?|vue?s?|faite?s?|recue?s?|accueillie?s?|honore\w*)\b.*$", _how_many),
    (r"^(?:et )?(?:combien (?:est[- ]ce que )?(?:j'ai|on a|ai[- ]je|a[- ]t[- ]on|je (?:fais|faisais)|ca a) (?:fait|gagne|encaisse|rentre|facture|rapporte)|combien (?:de )?(?:chiffre|ca)\b|(?:mon |le |quel est (?:mon|le) )?(?:chiffre d'affaires?|chiffre|ca|recettes?|total))\b.*$", _earned),
    (r"^combien d'heures? (?:a |est[- ]ce que )?(?:fait |travaille )?(?P<who>[a-z-]+)(?: a)?(?: (?:fait|travaille|bosse)\w*)?(?: .*)?$", _hours_of),
    (r"^(?:c'est qui|qui (?:c'est|est[- ]ce)|j'ai qui|qui (?:j'ai|est la|vient))\b.*\d ?h.*$", _who_is_at),
    (r"^qui (?:est|sera|serait|peut etre) (?:libre|dispo\w*)\b.*\d ?h.*$", _who_is_free),
    (rf"^(?:(?:{SAME}|demain|aujourd'hui|ce soir)(?: \d{{1,2}})? )?(?:je|on) (?:finis|finit|termine|m'arrete|s'arrete|arrete|debauche|pars) (?:a|vers) (?:midi|\d{{1,2}} ?h(?: ?[0-5]\d)?)(?: (?:{SAME}|demain|aujourd'hui|ce soir))?$", _until_noon),
)
