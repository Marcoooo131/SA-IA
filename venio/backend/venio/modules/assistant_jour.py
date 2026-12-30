"""Les petites phrases d'une journée : « Rose vient demain à 10h », « ma pause à 12h30 », « ménage tous les lundis à 18h »,
« combien je vais faire demain », « quand est venu Karim », « Nora arrive avec sa fille »."""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID

from ..db import execute, fetch_all, tx
from ..telephony import phone
from . import agenda, carnets, clients, promotions
from .assistant_carnet import CARD, NAME, SAME, euros
from .assistant_suite import POSE, Ask, _again, _h, _minutes, _reply, _row, _s, warn_health
from .understand import DAYS, MONTHS, day_name, find_period, find_time, plain

DAY = rf"(?:demain|apres[- ]demain|aujourd'hui|ce (?:matin|soir)|cet apres[- ]midi|(?:le )?{SAME}|(?:le )?\d{{1,2}}(?:/\d{{1,2}}| (?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)))"
OFF = r"(?:menage|pause|compta(?:bilite)?|reunion|sport|ecole|courses?|administratif|paperasse|rangement|inventaire|livraison|formation|banque|dejeuner|kine|medecin|dentiste|enfants?|creche|stock|entretien|nettoyage|salle|coiffeur|perso)"
DAYS_RE = r"demain|apr[èe]s-demain|aujourd'hui|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|prochain|le"
WEEKS = 12   # « tous les lundis » : trois mois, puis on en reparle


async def _comes(q: Ask) -> dict | None:
    """« Rose vient demain à 10h », « Nora repasse mardi » : un rendez-vous à noter. S'il existe déjà ce jour-là, ce qui est dit en plus se note dessus."""
    c, problem = await q.client(q.part("who"))
    day = find_period(q.said, q.today)[0]
    if not c:
        return problem if problem and not problem.get("unknown") else None
    have = next((b for b in await q.coming(day or q.today, day or q.today + timedelta(days=44)) if (b.get("client") or {}).get("key") == c["key"]), None)
    rest = q.part("rest")
    if have:
        more = re.search(r"(?i)\b(avec (?:sa|son|ses|un|une|le|la) .+|en retard.*|sans .+|en (?:voiture|v[ée]lo|b[ée]quilles|fauteuil).*)$", re.sub(r"(?i)[ ,]*\b(?:demain|aujourd'hui|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b", "", rest))
        if more and not find_time(q.said):
            return {**_reply(CARD, context={"client_id": c["key"]}), "actions": [await q.card("note_rdv", {"id": str(have["id"]), "note": more[1][:1].upper() + more[1][1:]}, f"Noter sur le rendez-vous de {clients.fullname(c)}, {q.at(have)} : « {more[1][:1].upper() + more[1][1:]} ».")]}
        if (two := re.search(r"(?i)[ ,]+(?:et |donc )?((?:r?ajoute|mets|pr[ée]viens|d[ée]cale|note|enl[èe]ve|retire|dis|fais)\b.*)$", rest)):   # une deuxième demande suit : c'est elle qui compte
            out = await _again(q, named(two[1], clients.fullname(c)) or f"{two[1]} à {clients.fullname(c)}")
            return out if out.get("actions") else None
        if (plus := re.sub(rf"(?i)\b(?:{DAYS_RE}|bien|toujours|normalement|matin|soir|apr[èe]s-midi)\b|[^\w ]", " ", rest).split()) and any(len(x) > 3 for x in plus):
            return None
        if not find_time(q.said):
            return _reply(f"C'est déjà noté : {clients.fullname(c)}, {q.at(have)}, {have['service_name']}.", [_row("Voir le rendez-vous", "", f"/app/agenda?rdv={have['id']}")], context={"client_id": c["key"]})
    if not day:
        return None
    what = re.sub(r"(?i)\b(?:pour )?(?:sa|son|une|la) \d{0,3}(?:e|[èe]me|re|er)? ?(?:s[ée]ance|visite|fois)\b|\bavec (?:sa|son|ses) \w+", " ", rest)
    return await _again(q, " ".join(f"Mets {q.part('who')} {what}".split()))


async def _block(q: Ask, a: datetime, b: datetime, why: str) -> dict | None:
    """Une plage fermée : seulement la mienne si on est plusieurs."""
    team = [p for p in await q.team() if p["is_active"]]
    me = await q.rows("SELECT id FROM resource WHERE user_id = :u AND is_active LIMIT 1", u=q.auth.user_id) if len(team) > 1 else []
    for x in await q.coming(a.date(), a.date()):
        if x["starts_at"] < b and x["ends_at"] > a and (not me or str(x["resource_id"]) == str(me[0]["id"])):
            return _reply(f"Vous avez déjà {q.name(x)} {q.at(x)}. Dites une autre heure, ou déplacez ce rendez-vous.", ask=[f"Déplace {x['first_name']}"])
    return {**_reply("Voici ce que je propose. Rien ne change tant que vous ne confirmez pas."), "actions": [await q.card("fermer", {"resource_id": str(me[0]["id"]) if me else None, "a": a.isoformat(), "b": b.isoformat(), "reason": why[:100]},
            f"{why} : {day_name(a.date())} de {_h(a)} à {_h(b)}{', dans votre agenda seulement' if me else ''}. Aucun client ne pourra réserver sur ce temps.")]}


async def _pause(q: Ask) -> dict | None:
    """« Je prends ma pause à 12h30 demain », « je mange à midi »."""
    at = find_time(q.said)
    if not at:
        return None
    day = find_period(q.said, q.today)[0] or q.today
    a = datetime.combine(day, at, q.tz)
    if a < datetime.now(q.tz):
        return _reply(f"{_h(at)} est déjà passé aujourd'hui. Dites le jour, par exemple « demain ».")
    return await _block(q, a, a + timedelta(minutes=_minutes(re.sub(r"\b(?:a|vers) \d{1,2} ?h ?(?:[0-5]\d)?\b", "", q.said)) or 60), "Pause")


async def _every(q: Ask) -> dict | None:
    """« Mets une heure de ménage tous les lundis à 18h » : le même créneau fermé chaque semaine."""
    clock = re.sub(r"\b(?:une?|deux|trois|quatre|\d) ?h(?:eures?)?(?: et demie)? (?=de |d')|\bune demi[- ]heure\b", " ", q.said)   # « une heure de ménage » n'est pas « à une heure »
    at, long, wd = find_time(clock), _minutes(re.sub(r"\b(?:a|de|vers) \d{1,2} ?h ?(?:[0-5]\d)?\b", "", q.said)) or 60, DAYS.index(q.m["day"])
    if not at:
        return _reply("À quelle heure ?")
    until = re.search(r"\b(?:jusqu'?a|a) (\d{1,2}) ?h ?([0-5]\d)?\b(?!.*\b\d{1,2} ?h)", q.said) if re.search(r"\bde \d{1,2} ?h?.* a \d{1,2} ?h", q.said) else None
    first = q.today + timedelta(days=(wd - q.today.weekday()) % 7 or 7)
    why = q.part("what")
    why = why[:1].upper() + why[1:]
    team = [p for p in await q.team() if p["is_active"]]
    me = await q.rows("SELECT id FROM resource WHERE user_id = :u AND is_active LIMIT 1", u=q.auth.user_id) if len(team) > 1 else []
    end = time(int(until[1]), int(until[2] or 0)) if until else (datetime.combine(first, at) + timedelta(minutes=long)).time()
    spans, busy = [], []
    for k in range(WEEKS):
        d = first + timedelta(weeks=k)
        a, b = datetime.combine(d, at, q.tz), datetime.combine(d, end, q.tz)
        clash = next((x for x in await q.coming(d, d) if x["starts_at"] < b and x["ends_at"] > a and (not me or str(x["resource_id"]) == str(me[0]["id"]))), None)
        (busy if clash else spans).append((a, b) if not clash else q.at(clash))
    if not spans or end <= at:
        return _reply("Ces heures sont déjà prises. Dites un autre moment.")
    return {**_reply("Voici ce que je propose, pour les trois prochains mois. Rien ne change tant que vous ne confirmez pas."), "actions": [await q.card("fermer_serie", {"resource_id": str(me[0]["id"]) if me else None, "spans": [[a.isoformat(), b.isoformat()] for a, b in spans], "reason": why[:100]},
            f"{why} : tous les {q.m['day']}s de {_h(at)} à {_h(end)}, jusqu'au {spans[-1][0]:%d/%m/%Y} ({len(spans)} fois){', dans votre agenda seulement' if me else ''}. Aucun client ne pourra réserver sur ce temps." + (f" Sauf {len(busy)} jour{_s(len(busy))} déjà pris." if busy else ""))]}


async def _expected(q: Ask) -> dict | None:
    """« Combien je vais faire demain ? » : le total des prix prévus, sans rien promettre."""
    if q.auth.role == "member":
        return _reply("Les chiffres sont réservés au responsable.")
    from .assistant_site import span
    a, b, *_ = find_period(q.said, q.today)
    a, b = (a, b) if a else (span(q.said, q.today) or (None, None))   # « en janvier »
    a = a or q.today
    b = b or a
    if b < q.today:
        return None
    lo, hi = datetime.combine(a, time(0), q.tz), datetime.combine(b + timedelta(days=1), time(0), q.tz)
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        seats = await carnets.covered(conn)
        rows = await fetch_all(conn, f"SELECT b.id, {await promotions.revenue_sql(conn)} AS cents FROM booking b JOIN service s ON s.id = b.service_id WHERE b.status IN ('confirmed', 'completed') AND b.starts_at >= :a AND b.starts_at < :b", a=lo, b=hi)
    label, n = day_name(a) if a == b else f"du {a:%d/%m} au {b:%d/%m}", len(rows)
    if not n:
        return _reply(f"Rien de prévu {label} pour l'instant.", [_row("Partager votre lien", "", "/app")])
    held = sum(1 for r in rows if str(r["id"]) in seats)   # déjà vendus en carnet
    rows = [r for r in rows if str(r["id"]) not in seats]
    none = sum(1 for r in rows if r["cents"] is None)
    total = sum(r["cents"] or 0 for r in rows)
    if none == len(rows) and none:
        return _reply(f"{n} rendez-vous {label}, mais vos prestations n'ont pas de prix : je ne peux pas faire le total.", [_row("Donner un prix à mes prestations", "", "/app/parametres?onglet=prestations")])
    return _reply(f"Environ {euros(total)} {label}, d'après vos prix, si tout le monde vient : {n} rendez-vous." + (f" {none} sans prix, pas compté{_s(none)}." if none else "") + (f" {held} sur un carnet déjà vendu, pas compté{_s(held)}." if held else ""), [_row("Voir l'agenda", "", f"/app/agenda?jour={a.isoformat()}")])


async def _last_time(q: Ask) -> dict | None:
    """« Quand est-ce que Karim est venu la dernière fois ? »"""
    c, problem = await q.client(q.part("who") or q.part("w2"))
    if not c:
        return problem
    now = datetime.now(timezone.utc)
    rows = [b for b in (await clients.client_detail(c["key"], q.auth))["bookings"] if b["status"] in ("confirmed", "completed")]
    past, next_ = [b for b in rows if datetime.fromisoformat(b["starts_at"]) <= now], sorted((b for b in rows if datetime.fromisoformat(b["starts_at"]) > now), key=lambda b: b["starts_at"])
    ctx, page = {"client_id": c["key"]}, [_row("Ouvrir sa fiche", "", f"/app/clients?fiche={c['key']}")]
    if not past:
        return _reply(f"{clients.fullname(c)} n'est pas encore venu{'e' if c['first_name'].lower().endswith(('a', 'e')) else ''}.", page, context=ctx)
    at = datetime.fromisoformat(past[0]["starts_at"]).astimezone(q.tz)
    gone = (q.today - at.date()).days
    ago = "aujourd'hui" if not gone else "hier" if gone == 1 else f"il y a {gone} jours" if gone < 60 else f"il y a {gone // 30} mois"
    more = f" Prochain rendez-vous {day_name(datetime.fromisoformat(next_[0]['starts_at']).astimezone(q.tz).date())}." if next_ else " Rien de prévu ensuite."
    return _reply(f"{clients.fullname(c)} : {past[0]['service']}, le {at:%d/%m/%Y}, {ago}.{more}", page, ask=[] if next_ else [f"Propose un rendez-vous à {c['first_name']}"], context=ctx)


async def _voucher(q: Ask) -> dict | None:
    """« Fais un bon cadeau de 50 € pour Rose » : Veanio n'en émet pas. Il le dit, et le note sur la fiche si une personne est nommée."""
    c = (await q.client(q.part("who")))[0] if q.m["who"] else None
    text = "Je ne fais pas de bon cadeau : il faut un numéro et un suivi que Veanio n'a pas encore."
    if not c:
        return _reply(text + " Notez-le chez vous, puis dites « Note pour Rose : bon cadeau de 50 € » pour ne pas l'oublier.")
    m = re.search(r"(\d+(?:[.,]\d{1,2})?) ?(?:€|euros?)", q.said)
    note = f"{q.today:%d/%m/%Y} : bon cadeau{f' de {m[1]} €' if m else ''}"
    return {**_reply(text + " Je peux l'écrire sur sa fiche, et vous le rappeler à chaque réservation.", context={"client_id": c["key"]}), "actions": [await q.card("client_note", {"id": c["key"], "text": note}, f"Ajouter à la fiche de {clients.fullname(c)} : « {note} »")]}


async def _does(q: Ask) -> dict | None:
    """« Léa fait les mèches, pas Fatima », « Fatima ne fait plus les couleurs » : qui est proposé pour quelle prestation."""
    from . import settings_api
    from .assistant_local import _named_services
    who = await q.someone(q.part("who"))
    if not who:
        return None
    named = _named_services(q.part("what"), [], await q.tools.services(q.auth, q.t))[0]
    if len(named) != 1:
        return _reply("Pour quelle prestation ?", ask=[f"{q.part('who')} {'ne fait pas' if q.m['no'] else 'fait'} {s['nom']}" for s in named[:4]]) if named else None
    if not q.boss:
        return _reply("Ce réglage appartient au responsable.")
    other = await q.someone(q.part("not")) if q.m["not"] else None
    s = next(x for x in await settings_api.list_services(q.auth) if x["id"] == named[0]["id"])
    team, now = [p for p in await q.team() if p["is_active"]], set(s["resource_ids"])
    new = {str(who["id"])} if q.m["only"] else now - {str(who["id"])} if q.m["no"] else (now | {str(who["id"])}) - ({str(other["id"])} if other else set())
    if new == now:
        return _reply(f"C'est déjà le cas pour « {s['name']} ».", [_row("Vos prestations", "", "/app/parametres?onglet=prestations")])
    if not new:
        return _reply(f"Il ne resterait personne pour « {s['name']} ». Masquez plutôt la prestation.", [_row("Vos prestations", "", "/app/parametres?onglet=prestations")])
    show = " et ".join(p["name"] for p in team if str(p["id"]) in new)
    return {**_reply(CARD + " Les rendez-vous déjà pris ne bougent pas."), "actions": [await q.card("prestation", {"id": s["id"], "set": {"resource_ids": sorted(new)}}, f"« {s['name']} » sera faite par {show}. Vos clients ne pourront la réserver qu'avec {'cette personne' if len(new) == 1 else 'ces personnes'}.")]}


async def _leaves(q: Ask) -> dict | None:
    """« Léa finit à 16h jeudi », « Fatima commence à 10h demain » : le reste de sa journée est fermé."""
    who, at = await q.someone(q.part("who")), find_time(q.said)
    if not who or not at:
        return None
    day = find_period(q.said, q.today)[0] or q.today
    late = bool(re.match(r"commence|arrive|debute|embauche", q.m["how"]))
    a, b = (time(0), at) if late else (at, time(23, 59))
    lo, hi = datetime.combine(day, a, q.tz), datetime.combine(day, b, q.tz)
    hit = [x for x in await q.coming(day, day) if str(x["resource_id"]) == str(who["id"]) and x["starts_at"] < hi and x["ends_at"] > lo]
    warn = f" Attention : {', '.join(f'{q.name(x)} à {_h(x['starts_at'].astimezone(q.tz))}' for x in hit[:3])} {'sont' if len(hit) > 1 else 'est'} dans ces heures : déplacez ou confiez {'ces' if len(hit) > 1 else 'ce'} rendez-vous." if hit else ""
    return {**_reply(CARD + warn), "actions": [await q.card("fermer", {"resource_id": str(who["id"]), "a": lo.isoformat(), "b": hi.isoformat(), "reason": f"{'Commence' if late else 'Finit'} à {_h(at)}"},
            f"{who['name']}, {day_name(day)} : {'fermé jusqu’à' if late else 'fermé à partir de'} {_h(at)}. Personne ne pourra réserver avec {'elle' if who['name'].split()[0].lower().endswith(('a', 'e', 'ée')) else 'lui'} sur ce temps.".replace("’", "'"))]}


async def _busiest(q: Ask) -> dict:
    """« C'est quoi ma meilleure journée ? » : le jour de la semaine le plus rempli depuis trois mois."""
    rows = await q.rows("SELECT extract(isodow FROM b.starts_at AT TIME ZONE t.timezone)::int AS d, count(*)::int AS n FROM booking b JOIN tenant t ON t.id = b.tenant_id WHERE b.status IN ('confirmed', 'completed')"
                        " AND b.starts_at BETWEEN now() - interval '90 days' AND now() GROUP BY 1 ORDER BY 2 DESC")
    if sum(r["n"] for r in rows) < 10:
        return _reply("Pas encore assez de rendez-vous passés pour le dire : il m'en faut une dizaine sur trois mois.")
    return _reply(f"Le {DAYS[rows[0]['d'] - 1]} : {rows[0]['n']} rendez-vous en trois mois. Le plus calme : le {DAYS[rows[-1]['d'] - 1]}, avec {rows[-1]['n']}.", [_row(DAYS[r["d"] - 1].capitalize(), f"{r['n']} rendez-vous en trois mois") for r in rows])


async def _earlier(q: Ask) -> dict | None:
    """« Nora demande si elle peut venir plus tôt » : les places libres avant son rendez-vous."""
    from .assistant_local import _next_booking, _slots
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    b = await _next_booking(q.auth, c["key"])
    if not b:
        return _reply(f"{c['first_name']} n'a pas de rendez-vous à venir.", context={"client_id": c["key"]})
    row, at = await q.tools._booking(q.auth, str(b["id"])), datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)
    late = "tard" in q.said or "repousser" in q.said
    first = at.date() if late else q.today
    found = [datetime.fromisoformat(s["start"]).astimezone(q.tz) if isinstance(s["start"], str) else s["start"].astimezone(q.tz) for d in await _slots(q.auth, str(row["service_id"]), first, min(14, (at.date() - first).days + 1) if not late else 10, str(row["resource_id"])) for s in d["slots"]]
    fit = [x for x in found if (x > at if late else x < at)]
    if not late:   # le même jour d'abord, puis les jours d'avant
        fit.reverse()
    pick, days = [], set()
    for x in fit:
        if x.date() == at.date() and sum(1 for y in pick if y.date() == at.date()) < 2 or x.date() not in days:
            pick.append(x)
            days.add(x.date())
        if len(pick) == 3:
            break
    if not pick:
        return _reply(f"Rien de libre {'après' if late else 'avant'} son rendez-vous, {q.at(row)}.", context={"client_id": c["key"]})
    show = [f"{day_name(x.date())} à {_h(x)}" for x in pick]
    return _reply(f"{clients.fullname(c)} est {q.at(row)}. Libre {'après' if late else 'avant'} : {', '.join(show)}. Touchez une heure pour préparer le changement.", ask=[f"Décale {c['first_name']} {c['last_name'] or ''}".strip() + f" {x}" for x in show], context={"client_id": c["key"]})


async def _mine(q: Ask) -> dict:
    """« Change mon numéro » : le sien, pas celui d'un client."""
    if "mot de passe" in q.said:
        return _reply("Votre mot de passe se change dans votre compte.", [_row("Mon compte", "", "/app/parametres?onglet=compte")])
    return _reply("Vos coordonnées, celles que vos clients voient, se changent ici.", [_row("Ma page publique", "Téléphone, adresse, e-mail", "/app/parametres?onglet=page")])


async def _same_as(q: Ask) -> dict | None:
    """Une autre façon de dire ce que Veanio sait déjà faire."""
    if q.ctx.get("redit"):   # déjà reformulée une fois
        return None
    for rule, words in SAME_AS:
        if m := rule.search(q.said):
            q.m = m
            out = await _again(q, " ".join(words.format(**{k: q.part(k).lower() if k == "svc" else q.part(k) for k in m.groupdict()}).split()), redit=True)
            if not out["text"].startswith(LOST):
                return out
    return None


async def _who_does(q: Ask) -> dict | None:
    """« Qui fait les mèches ? »"""
    from . import settings_api
    from .assistant_local import _named_services
    named = _named_services(q.part("what"), [], await q.tools.services(q.auth, q.t))[0]
    if len(named) != 1:
        return None
    s = next(x for x in await settings_api.list_services(q.auth) if x["id"] == named[0]["id"])
    who = [p["name"] for p in await q.team() if p["is_active"] and str(p["id"]) in s["resource_ids"]]
    return _reply(f"« {s['name']} » : {' et '.join([', '.join(who[:-1]), who[-1]] if len(who) > 1 else who) or 'personne pour l’instant'}.".replace("’", "'"), [_row("Vos prestations", "", "/app/parametres?onglet=prestations")])


async def _note_that(q: Ask) -> dict | None:
    """« Rose est enceinte, note-le »."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    what = q.part("what")
    if ASKED.search(plain(what)):
        return None
    what = what[:1].upper() + what[1:]
    return {**_reply("Je peux le noter sur sa fiche : je vous le rappelle à chaque réservation." + warn_health(what), context={"client_id": c["key"]}), "actions": [await q.card("client_note", {"id": c["key"], "text": what}, f"Ajouter à la fiche de {clients.fullname(c)} : « {what} »")]}


async def _print(q: Ask) -> dict:
    return _reply("Ouvrez la journée dans l'agenda, puis imprimez-la depuis votre navigateur. Pour un tableau complet, il y a votre classeur Excel.", [_row("Ma journée", "", f"/app/agenda?jour={(find_period(q.said, q.today)[0] or q.today).isoformat()}"), _row("Mon classeur Excel", "Clients, rendez-vous, prix", "/app/clients")])


async def _after_all(q: Ask) -> dict | None:
    """« Finalement Rose vient quand même » : la carte d'annulation s'efface, ou le rendez-vous annulé revient."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    gone = await q.tools.supersede(q.auth, "cancel")
    b = next(iter([x for x in await q.coming(q.today, q.today + timedelta(days=44)) if (x.get("client") or {}).get("key") == c["key"]]), None)
    if b:
        return {**_reply(f"Très bien, rien ne change : {clients.fullname(c)}, {q.at(b)}.", context={"client_id": c["key"]}), "dropped": gone}
    return await _again(q, f"Remets {q.part('who')}")


async def _notes_of(q: Ask) -> dict | None:
    """« Tu as noté quoi pour Rose ? »"""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        note = ((await clients._load(conn, c["key"]))["note"] or "").strip()
    page = [_row("Ouvrir sa fiche", "", f"/app/clients?fiche={c['key']}")]
    if not note:
        return _reply(f"Rien n'est noté sur la fiche de {clients.fullname(c)}. Dites « Note pour {c['first_name']} : … » et je le garde.", page, context={"client_id": c["key"]})
    lines = [x.strip() for x in note.split("\n") if x.strip()]
    return _reply(f"Sur la fiche de {clients.fullname(c)} : {' ; '.join(lines)[:300]}.", page, context={"client_id": c["key"]})


async def _when_there(q: Ask) -> dict | None:
    """« Il arrive à quelle heure ? », juste après avoir parlé de quelqu'un."""
    from .assistant_fiche import _spoken_of
    from .assistant_local import _next_booking
    c = await _spoken_of(q)
    b = await _next_booking(q.auth, c["key"]) if c else None
    if not c:
        return _reply("De qui parlez-vous ? Dites son prénom.")
    if not b:
        return _reply(f"{clients.fullname(c)} n'a pas de rendez-vous à venir.", context={"client_id": c["key"]})
    at = datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)
    return _reply(f"{clients.fullname(c)} : {day_name(at.date())} à {_h(at)}, {b['service']}.", [_row("Voir le rendez-vous", "", f"/app/agenda?rdv={b['id']}")], context={"client_id": c["key"]})


async def _ranked(q: Ask) -> dict | None:
    """« Décale mon premier rdv de demain de 15 minutes », « appelle mon prochain client » : le nom remplace le rang."""
    day = find_period(q.said, q.today)[0]
    rows = await q.coming(day or q.today, day or q.today + timedelta(days=30))
    if not rows:
        return _reply(f"Aucun rendez-vous à venir{' ' + day_name(day) if day else ''}.")
    b = rows[-1] if q.m["rank"].startswith("dernier") and day else rows[0]
    if not (b.get("client") or {}).get("key"):
        return None
    out = await _again(q, " ".join(f"{q.part('verb')} {q.name(b)} {re.sub(rf'(?i)^ ?(?:de |d.)?(?:{DAY}) ?', '', q.part('rest'))}".split()))
    return out


async def _brought(q: Ask) -> dict | None:
    """« Combien m'a rapporté Nora cette année ? »"""
    if q.auth.role == "member":
        return _reply("Les chiffres sont réservés au responsable.")
    c, problem = await q.client(q.part("who") or q.part("w2"))
    if not c:
        return problem
    now = datetime.now(timezone.utc)
    done = [b for b in (await clients.client_detail(c["key"], q.auth))["bookings"] if b["status"] in ("confirmed", "completed") and datetime.fromisoformat(b["starts_at"]) <= now]
    year = [b for b in done if datetime.fromisoformat(b["starts_at"]).year == q.today.year]
    total = lambda rows: sum(b["price_cents"] or 0 for b in rows)   # noqa: E731
    page = [_row("Ouvrir sa fiche", "", f"/app/clients?fiche={c['key']}")]
    if not done:
        return _reply(f"{clients.fullname(c)} n'est pas encore venu.", page, context={"client_id": c["key"]})
    if not total(done):
        return _reply(f"{clients.fullname(c)} : {len(done)} visite{_s(len(done))}, mais sans prix : donnez un prix à vos prestations pour avoir le total.", page, context={"client_id": c["key"]})
    return _reply(f"{clients.fullname(c)} : environ {euros(total(year))} cette année en {len(year)} visite{_s(len(year))}, {euros(total(done))} depuis le début. D'après vos prix.", page, context={"client_id": c["key"]})


async def _newcomers(q: Ask) -> dict:
    """« Qui vient pour la première fois demain ? »"""
    a, b, *_ = find_period(q.said, q.today)
    a = a or q.today
    rows = [x for x in await q.coming(a, b or a) if not (x.get("client") or {}).get("visits")]
    label = day_name(a) if a == (b or a) else "sur ces jours"
    return _reply(f"{len(rows)} nouveau{'x' if len(rows) > 1 else ''} client{_s(len(rows))} {label}." if rows else f"Aucun nouveau client {label} : ce sont des habitués.", [_row(q.name(x), f"{q.at(x)}, {x['service_name']}", f"/app/agenda?rdv={x['id']}") for x in rows[:6]])


async def _wait_for(q: Ask) -> dict | None:
    """« Mets Nora sur liste d'attente pour samedi »."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    when = re.sub(r"(?i)^(?:pour|le) ", "", q.part("when"))
    if not c.get("email"):
        out = await _again(q, f"Rappelle-moi de proposer une place à {clients.fullname(c)}{' ' + when if when else ''}")
        return {**out, "text": f"{c['first_name']} n'a pas d'adresse e-mail : Veanio ne pourrait pas la prévenir. {out['text']}"}
    return {**_reply("Dès qu'un rendez-vous s'annule, un e-mail part tout seul : la première personne qui réserve a la place.", context={"client_id": c["key"]}),
            "actions": [await q.card("attente", {"client": c["key"], "note": f"Souhaite {when}" if when else ""}, f"Mettre {clients.fullname(c)} en liste d'attente{f' (souhaite {when})' if when else ''}. Aucun message ne part maintenant.")]}


async def _thank(q: Ask) -> dict | None:
    from .assistant_local import write_to
    from ..words import chez
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    return {**await write_to(q.auth, q.t, q.tools, c, f"Bonjour {c['first_name']}, merci pour votre visite {chez(q.t['name'])}. Au plaisir de vous revoir !"), "context": {"client_id": c["key"]}}


async def _favorite(q: Ask) -> dict | None:
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    on = not re.match(r"enleve|retire", q.said)
    return {**_reply(CARD, context={"client_id": c["key"]}), "actions": [await q.card("client_modifier", {"id": c["key"], "set": {"favorite": on}}, f"{clients.fullname(c)} {'passe en favori : en tête de votre liste' if on else 'n’est plus en favori'}.".replace("’", "'"))]}


async def _weather(q: Ask) -> dict:
    return _reply("Je n'ai pas la météo : regardez celle de votre téléphone. Je peux vous dire vos rendez-vous de la journée.", ask=["Ma journée"])


async def _alarm(q: Ask) -> dict | None:
    at = find_time(q.said)
    return await _again(q, f"Rappelle-moi de {q.part('what') or 'regarder ma liste'} à {_h(at)}" + (" demain" if "demain" in q.said else "")) if at else None


async def _sorry(q: Ask) -> dict:
    return _reply("Pardon. Redites-le avec le nom, le jour et l'heure, et je recommence. Si ça ne va toujours pas, écrivez-nous : une personne vous répond.", [_row("Écrire à Veanio", "", "/app/contact")])


async def _bump(q: Ask) -> dict | None:
    """« Ajoute 5 € au prix de la coupe homme »."""
    return await _again(q, f"{'Baisse' if re.match(r'enleve|retire|baisse', q.m['way']) else 'Augmente'} {q.part('what')} de {q.part('eur')} €")


async def _birthday(q: Ask) -> dict | None:
    """« C'est l'anniversaire de Nora le 12 mars » : sur sa fiche, retrouvé le moment venu."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    note = f"Anniversaire : {int(q.m['d'])} {MONTHS_FR[MONTHS.index(q.m['mo'])]}"
    return {**_reply("Je peux le noter sur sa fiche. Demandez-moi ensuite « Qui a son anniversaire cette semaine ? ».", context={"client_id": c["key"]}), "actions": [await q.card("client_note", {"id": c["key"], "text": note}, f"Ajouter à la fiche de {clients.fullname(c)} : « {note} »")]}


async def _birthdays(q: Ask) -> dict:
    a, b, *_ = find_period(q.said, q.today)
    a = a or q.today
    b = b or (a + timedelta(days=6) if not find_period(q.said, q.today)[0] else a)
    rows, known = [], 0
    for r in await q.rows("SELECT id, first_name, last_name, note FROM client WHERE note ILIKE '%nniversaire%' LIMIT 2000"):
        if m := re.search(rf"anniversaire ?:? ?(?:le )?(\d{{1,2}}|1er) ({'|'.join(MONTHS)})", plain(r["note"])):
            known += 1
            for year in {a.year, b.year}:
                try:
                    day = date(year, MONTHS.index(m[2]) + 1, int(m[1].replace("1er", "1")))
                except ValueError:
                    continue
                if a <= day <= b:
                    rows.append((day, r))
    if not known:
        return _reply("Je ne connais aucun anniversaire. Dites « C'est l'anniversaire de Nora le 12 mars » et je le garde.")
    rows.sort(key=lambda x: x[0])
    return _reply(f"{len(rows)} anniversaire{_s(len(rows))}." if rows else "Aucun anniversaire sur ces jours, parmi ceux que vous m'avez donnés.", [_row(" ".join(x for x in (r["first_name"], r["last_name"]) if x), day_name(d), f"/app/clients?fiche={r['id']}") for d, r in rows[:8]])


async def _team(q: Ask) -> dict | None:
    """« Ajoute Julie dans l'équipe », « Julie quitte l'équipe » : l'écran qui le fait."""
    who = q.part("who") or q.part("w2") or q.part("w3") or q.part("w4")
    if q.m["w2"] or q.m["w3"] or q.m["w4"]:
        p = await q.someone(who)
        if not p:
            return None
        return _reply(f"Pour le départ de {p['name']}, ouvrez sa fiche : vous confiez d'abord ses rendez-vous, puis son accès s'arrête.", [_row(p["name"], "Ses rendez-vous, ses horaires, son accès", "/app/employes")])
    return _reply("Une personne s'ajoute depuis Employés : son prénom, ses horaires, et un accès si vous voulez.", [_row(f"Ajouter {who[:1].upper() + who[1:]}" if who else "Ajouter quelqu'un", "", "/app/employes")])


async def _is_there(q: Ask) -> dict | None:
    """« Léa est là demain ? », « c'est quoi les horaires de Léa ? »"""
    from . import settings_api
    from .assistant_precis import goes
    p = await q.someone(q.part("who") or q.part("w2"))
    if not p:
        return None
    rules = next((r["rules"] for r in await settings_api.list_resources(q.auth) if str(r["id"]) == str(p["id"])), [])
    span = lambda x: f"{str(x['start_time'])[:5]} à {str(x['end_time'])[:5]}"   # noqa: E731
    day = find_period(q.said, q.today)[0] if q.m["who"] else None
    if not q.m["who"]:
        return _reply(f"Les horaires de {p['name']}." if rules else f"{p['name']} n'a pas encore d'horaires.", [_row(DAYS[d - 1].capitalize(), ", ".join(span(x) for x in rules if x["weekday"] == d)) for d in range(1, 8) if any(x["weekday"] == d for x in rules)] or [_row("Les donner", "", "/app/employes")])
    day = day or q.today
    mine = [x for x in rules if x["weekday"] == day.isoweekday()]
    lo, hi = datetime.combine(day, time(0), q.tz), datetime.combine(day + timedelta(days=1), time(0), q.tz)
    off = await q.rows("SELECT lower(time_range) AS a, upper(time_range) AS b, reason FROM time_off WHERE (resource_id IS NULL OR resource_id = :r) AND time_range && tstzrange(:a, :b) ORDER BY 1", r=p["id"], a=lo, b=hi)
    if not mine:
        return _reply(f"Non, {p['name']} ne travaille pas {day_name(day)}.")
    away = next((x for x in off if x["a"] <= datetime.combine(day, time.fromisoformat(str(mine[0]["start_time"])[:5]), q.tz) and x["b"] >= datetime.combine(day, time.fromisoformat(str(mine[-1]["end_time"])[:5]), q.tz)), None)
    if away:
        return _reply(f"Non, {p['name']} est absent{'e' if p['name'].split()[0].lower()[-1:] in 'ae' else ''} {day_name(day)}{f' ({away['reason'].lower()})' if away['reason'] else ''}.")
    mine_ = [x for x in (await agenda.agenda(day, day, q.auth))["bookings"] if x["status"] in ("confirmed", "completed") and not x.get("external") and goes(x, p["id"])]
    n = len(mine_)
    if re.search(r"\b(?:dispo|disponible|libre)\b", q.said):   # « Hugo est dispo le 14 ? » : ses horaires, moins ce qui est déjà pris
        busy = sorted([(x["starts_at"], x["ends_at"]) for x in mine_] + [(x["a"], x["b"]) for x in off])
        free = []
        for x in mine:
            a = datetime.combine(day, time.fromisoformat(str(x["start_time"])[:5]), q.tz)
            z = datetime.combine(day, time.fromisoformat(str(x["end_time"])[:5]), q.tz)
            for s_, e_ in busy:
                if s_ < z and e_ > a:
                    if s_ > a:
                        free.append((a, min(s_, z)))
                    a = max(a, e_)
            if a < z:
                free.append((a, z))
        free = [(a, z) for a, z in free if z - a >= timedelta(minutes=15)]
        when = [f"de {_h(a.astimezone(q.tz))} à {_h(z.astimezone(q.tz))}" for a, z in free]
        taken = [_row(f"{_h(x['starts_at'].astimezone(q.tz))} à {_h(x['ends_at'].astimezone(q.tz))}", f"{q.name(x)}, {x['service_name']}", f"/app/agenda?rdv={x['id']}") for x in mine_]
        return _reply(f"{p['name'].split()[0]} est libre {day_name(day)} {' et '.join(when)}." if when else f"Non, {p['name'].split()[0]} est pris toute la journée, {day_name(day)}.", taken or [_row("Voir sa journée", "", f"/app/agenda?jour={day.isoformat()}")])
    part = f" Sauf de {_h(max(off[0]['a'], lo).astimezone(q.tz))} à {_h(min(off[0]['b'], hi - timedelta(minutes=1)).astimezone(q.tz))}." if off else ""
    return _reply(f"Oui, {day_name(day)} de {', '.join(span(x) for x in mine)}, avec {n or 'aucun'} rendez-vous.{part}", [_row("Voir sa journée", "", f"/app/agenda?jour={day.isoformat()}")])


MONTHS_FR = ("janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre")
async def _note_booking(q: Ask) -> dict | None:
    """« Note sur le rdv de Nora : plaquettes à voir » : sur ce rendez-vous, pas sur sa fiche."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    day = find_period(plain(q.part("day") or ""), q.today)[0] if q.m["day"] else None
    b = next((x for x in await q.coming(day or q.today, day or q.today + timedelta(days=44)) if (x.get("client") or {}).get("key") == c["key"]), None)
    if not b:
        return _reply(f"{clients.fullname(c)} n'a pas de rendez-vous à venir. Dites « Note pour {c['first_name']} : … » pour l'écrire sur sa fiche.", context={"client_id": c["key"]})
    what = q.part("what")
    what = what[:1].upper() + what[1:]
    return {**_reply(CARD, context={"client_id": c["key"]}), "actions": [await q.card("note_rdv", {"id": str(b["id"]), "note": what[:500]}, f"Noter sur le rendez-vous de {clients.fullname(c)}, {q.at(b)} : « {what[:200]} ».")]}


async def _about_her(q: Ask) -> dict | None:
    """« J'attends une pièce pour Karim, décale-le à mardi » : la personne est nommée avant, le verbe vient après."""
    pre = q.part("pre")
    said_ = re.findall(r"[A-ZÀ-Ý][\wà-ÿ-]+(?: (?:Le |La |De )?[A-ZÀ-Ý][\wà-ÿ-]+)?", pre[1:] if plain(pre.split()[0]) in ("j'attends", "il", "elle") else pre)
    low = re.findall(r"(?i)\b(?:chez|pour|avec|de|d['’]|sur)\s+([a-zà-ÿ-]{3,}(?: [a-zà-ÿ-]{3,})?)", pre)   # dicté ou tapé sans majuscule
    for w in dict.fromkeys([*said_, *low, *(x.split()[0] for x in low)]):
        c, _ = await q.client(w)
        if c:
            verb = q.part("verb")
            said = f"{clients.fullname(c)} veut aussi {q.part('rest')}" if plain(verb) in ("ajoute", "rajoute") else f"{verb} {'à ' if plain(verb) in ('ecris', 'dis') else ''}{clients.fullname(c)} {q.part('rest')}"
            if plain(verb) == "previens" and re.search(r"\bretard\b", plain(pre)):   # « je suis en retard de 15 min chez Rose, préviens-la »
                said = f"Écris à {clients.fullname(c)} : {pre[:1].upper() + pre[1:]}".replace("suis en retard", "suis en retard") if len(pre) > 60 else f"Écris à {clients.fullname(c)} : Bonjour {c['first_name']}, j'aurai{(' ' + m[0].strip()) if (m := re.search(r'(?i)\\d+ ?min(?:utes)?|une? (?:demi-)?heure|un quart d.heure', pre)) else ' un peu'} de retard. Désolé, j'arrive."
            out = await _again(q, " ".join(said.split()))
            return out if out.get("actions") or out.get("rows") or out.get("suggestions") else None
    return None


async def _how_much_due(q: Ask) -> dict | None:
    """« Il me doit combien Karim ? »"""
    from . import carnets
    c, problem = await q.client(q.part("who") or q.part("w2") or q.part("w3"))
    if not c:
        return problem
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        dues = (await carnets.dues_of(conn, [UUID(c["key"])])).get(c["key"], [])
    if not dues:
        return _reply(f"{clients.fullname(c)} ne vous doit rien, d'après ce que vous m'avez dit.", context={"client_id": c["key"]})
    return _reply(f"{clients.fullname(c)} vous doit {euros(sum(d['cents'] or 0 for d in dues))}.", [_row(d["what"] or "À régler", f"{euros(d['cents'] or 0)}, noté le {datetime.fromisoformat(d['created_at']).astimezone(q.tz):%d/%m}", f"/app/clients?fiche={c['key']}") for d in dues[:6]], context={"client_id": c["key"]})


async def _back_at(q: Ask) -> dict | None:
    """« Je vais chercher des pièces, je reviens à 15h » : l'agenda se ferme jusque-là."""
    now = datetime.now(q.tz)
    back = re.search(r"\b(?:reviens?|rentre|retour|revenue?|la)\b (?:a |vers |pour )?(\d{1,2}) ?h ?([0-5]\d)?", q.said)
    wait = _minutes(q.said) if re.search(r"\bdans\b|\bpour\b|\bj'en ai pour\b", q.said) else None
    if back and int(back[1]) < 24:
        end = datetime.combine(q.today, time(int(back[1]), int(back[2] or 0)), q.tz)
    elif wait:
        end = now + timedelta(minutes=wait)
        end = end.replace(minute=end.minute // 5 * 5, second=0, microsecond=0)
    else:
        return None
    a = now.replace(minute=now.minute // 5 * 5, second=0, microsecond=0)
    if end <= a:
        return _reply("Cette heure est déjà passée aujourd'hui.")
    return await _block(q, a, end, "Absent")


async def _remind_in(q: Ask) -> dict | None:
    """« Mets un rappel contrôle technique pour Nora dans 1 an »."""
    from .understand import NUMBERS
    n = int(q.m["n"]) if q.m["n"].isdigit() else NUMBERS.get(q.m["n"], 1)
    unit = q.m["unit"]
    months = n * 12 if unit.startswith("an") else n if unit == "mois" else 0
    y, mo = divmod(q.today.month - 1 + months, 12)
    try:
        day = date(q.today.year + y, mo + 1, q.today.day) if months else q.today + timedelta(days=n * (7 if unit.startswith("sem") else 1))
    except ValueError:   # le 31 d'un mois qui n'en a que 30
        day = date(q.today.year + y, mo + 1, 28)
    what = re.sub(r"(?i)^(?:pour |de |d['’]|le |la )", "", q.part("what"))
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        from . import lots
        if not await lots.ready51(conn):
            return None
        await execute(conn, "INSERT INTO veanio_task (tenant_id, user_id, title, due_on, due_at) VALUES (:t, :u, :w, :d, :h)", t=q.auth.tenant_id, u=q.auth.user_id, w=(what[:1].upper() + what[1:])[:200], d=day, h=time(9))
    return _reply(f"C'est noté : {what[:1].upper() + what[1:]}. Je vous le rappelle le {day:%d/%m/%Y} à 9h.", [_row("Mes tâches", "", "/app/assistant")])


async def _cancel_series(q: Ask) -> dict | None:
    """« Annule tous les mardis de Nora » : ces rendez-vous-là, et eux seuls."""
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    now, wd = datetime.now(q.tz), DAYS.index(q.m["day"]) if q.m["day"] else None
    rows = sorted((b for b in (await clients.client_detail(c["key"], q.auth))["bookings"] if b["status"] == "confirmed" and not b.get("external") and datetime.fromisoformat(b["starts_at"]) > now
                   and (wd is None or datetime.fromisoformat(b["starts_at"]).astimezone(q.tz).weekday() == wd)), key=lambda b: b["starts_at"])
    label = f"tous les {q.m['day']}s" if q.m["day"] else "tous ses rendez-vous"
    if not rows:
        return _reply(f"{clients.fullname(c)} n'a aucun rendez-vous à venir{' un ' + q.m['day'] if q.m['day'] else ''}. Rien à annuler.", context={"client_id": c["key"]})
    show = [f"{datetime.fromisoformat(b['starts_at']).astimezone(q.tz):%d/%m à %H:%M}" for b in rows]
    return {**_reply("Voici ce que je propose. Rien n'est annulé tant que vous ne confirmez pas.", [_row(x, b["service"], f"/app/agenda?rdv={b['id']}") for x, b in list(zip(show, rows))[:8]], context={"client_id": c["key"]}),
            "actions": [await q.card("annuler_serie", {"ids": [str(b["id"]) for b in rows[:60]], "client": c["key"]}, f"Annuler {label} de {clients.fullname(c)} : {len(rows)} rendez-vous, du {show[0]} au {show[-1]}. Aucun message ne part : prévenez {c['first_name']} une seule fois, vous-même." if len(rows) > 1 else f"Annuler le rendez-vous de {clients.fullname(c)}, le {show[0]}. Aucun message ne part : prévenez cette personne vous-même.")]}


async def _goes(q: Ask) -> dict | None:
    """« Fatima va chez Nora mardi » : le rendez-vous de Nora lui est confié, ou il se crée avec elle."""
    p = await q.someone(q.part("p"))
    c = (await q.client(q.part("who")))[0] if p else None
    if not c:
        return None
    day = find_period(q.said, q.today)[0]
    have = next((b for b in await q.coming(day or q.today, day or q.today + timedelta(days=44)) if (b.get("client") or {}).get("key") == c["key"]), None)
    if have and str(have["resource_id"]) == str(p["id"]):
        return _reply(f"C'est déjà le cas : {clients.fullname(c)}, {q.at(have)}, avec {p['name']}.", context={"client_id": c["key"]})
    if have:
        at = have["starts_at"].astimezone(q.tz)
        return await _again(q, f"Donne le rendez-vous de {clients.fullname(c)} du {at.day}/{at.month:02d} à {p['name']}")
    return await _again(q, f"Mets {clients.fullname(c)} {q.part('when')} avec {p['name'].split()[0]}")


async def _day_of(q: Ask) -> dict | None:
    """« Fatima a quoi demain ? »"""
    p = await q.someone(q.part("who") or q.part("w2"))
    if not p:
        return None
    day = find_period(q.said, q.today)[0] or q.today
    from .assistant_precis import goes
    rows = [b for b in await q.coming(day, day) if goes(b, p["id"])]
    return _reply(f"{p['name']}, {day_name(day)} : {len(rows)} rendez-vous." if rows else f"{p['name']} n'a rien {day_name(day)}.", [_row(f"{_h(b['starts_at'].astimezone(q.tz))} {q.name(b)}", b["service_name"], f"/app/agenda?rdv={b['id']}") for b in rows[:10]])


async def _send_plan(q: Ask) -> dict | None:
    p = await q.someone(q.part("who"))
    if not p:
        return None
    return _reply(f"Je n'écris pas à votre équipe. {p['name']} voit son planning, à jour, dans son propre accès Veanio : donnez-lui l'accès une fois, et c'est réglé.", [_row(f"L'accès de {p['name']}", "", "/app/employes")])


async def _between(q: Ask) -> dict:
    return _reply("Je ne calcule pas les trajets. Le bouton « Y aller », sur chaque rendez-vous, ouvre l'itinéraire. Pour garder du temps entre deux clients, réglez le battement de vos prestations.", [_row("Mes prestations", "Réglages avancés, battement après", "/app/parametres?onglet=prestations")])


async def _more_work(q: Ask) -> dict | None:
    """« Rajoute les vitres chez Rose, 20 euros de plus » : écrit sur son rendez-vous, et compté dans son prix."""
    from .assistant_carnet import about
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    b = await about(q, c)
    if not b:
        return _reply(f"{clients.fullname(c)} n'a pas de rendez-vous à venir.", context={"client_id": c["key"]})
    more, what = round(float(q.m["eur"].replace(",", ".")) * 100), re.sub(r"(?i)^(?:les?|la|l['’]|des|du|une?) ?", "", q.part("what"))
    was, at = b["price_cents"], datetime.fromisoformat(b["starts_at"]).astimezone(q.tz)
    note = f"En plus : {what}, {euros(more)}"
    cards = [await q.card("note_rdv", {"id": str(b["id"]), "note": note}, f"Noter sur le rendez-vous de {clients.fullname(c)}, {day_name(at.date())} : « {note} ».")]
    if was is not None:
        cards.append(await q.card("prix_rdv", {"id": str(b["id"]), "cents": was + more}, f"{clients.fullname(c)}, {day_name(at.date())} : {euros(was + more)}, au lieu de {euros(was)}. Aucun message ne part."))
    return {**_reply("Deux cartes : la note, et le prix." if len(cards) > 1 else "Je le note sur son rendez-vous. Il n'a pas de prix : je ne peux pas l'ajouter au total.", context={"client_id": c["key"]}), "actions": cards}


async def _next_to(q: Ask) -> dict | None:
    """« Mets Rose après Karim samedi » : l'heure où Karim finit."""
    c, problem = await q.client(q.part("b"))
    a, trouble = await q.client(q.part("a"))
    if not c or not a:
        return problem or trouble
    day = find_period(q.said, q.today)[0]
    b = next((x for x in await q.coming(day or q.today, day or q.today + timedelta(days=44)) if (x.get("client") or {}).get("key") == c["key"]), None)
    if not b:
        return _reply(f"{clients.fullname(c)} n'a pas de rendez-vous {day_name(day) if day else 'à venir'}. Dites l'heure pour {a['first_name']}.", context={"client_id": a["key"]})
    at = b["ends_at"].astimezone(q.tz)
    if q.m["side"] == "avant":   # la durée habituelle, juste avant
        at = b["starts_at"].astimezone(q.tz) - (b["ends_at"] - b["starts_at"])
    return await _again(q, f"Mets {clients.fullname(a)} le {at.day}/{at.month:02d} à {at.hour}h{at.minute:02d}")


async def _who_wants(q: Ask) -> dict | None:
    """« Qui cherche un T3 ? », « qui est allergique ? » : les fiches où c'est noté."""
    what = q.part("what")
    if len(plain(what)) < 3 or find_period(q.said, q.today)[0]:
        return None
    rows, stem = [], plain(what).rstrip("sx")
    for x in await q.rows("SELECT id, first_name, last_name, note FROM client WHERE note <> '' ORDER BY updated_at DESC LIMIT 3000"):
        if hit := next((y.strip() for y in x["note"].split("\n") if stem in plain(y)), None):
            rows.append((x, hit))
    known_ = {x["id"] for x, _ in rows}
    for x in await q.rows("SELECT DISTINCT ON (k.id) k.id, k.first_name, k.last_name, a->>'question' AS ask, a->>'display' AS said FROM client k JOIN contact c ON c.client_id = k.id JOIN case_file f ON f.contact_id = c.id,"
                          " jsonb_array_elements(CASE WHEN jsonb_typeof(f.answers) = 'array' THEN f.answers ELSE '[]' END) a WHERE a->>'display' ILIKE :w ORDER BY k.id, f.created_at DESC LIMIT 200", w=f"%{what.rstrip('sx')}%"):
        if x["id"] not in known_:
            rows.append((x, f"En réservant : {x['said']}"))
    if not rows and q.said.startswith("qui est ") and "allerg" not in stem and "asthm" not in stem:   # « qui est Maelys » : une personne, pas une note
        return None
    if not rows:
        return _reply(f"Je n'ai trouvé « {what} » ni dans vos notes, ni dans ce que vos clients ont écrit en réservant. Demandez-leur en cas de doute.", [_row("Chercher moi-même", "", "/app/clients")])
    return _reply(f"{len(rows)} client{_s(len(rows))}, d'après vos notes et leurs réponses.", [_row(" ".join(y for y in (x["first_name"], x["last_name"]) if y), hit[:80], f"/app/clients?fiche={x['id']}") for x, hit in rows[:10]])


async def _no_before(q: Ask) -> dict | None:
    """« Pas de rdv avant 10h demain »."""
    day, at = find_period(q.said, q.today)[0] or q.today, find_time(q.said)
    if not at:
        return None
    if q.m["side"] == "apres":
        return await _again(q, f"Ferme le {day.day}/{day.month:02d} à partir de {_h(at)}")
    lo, hi = datetime.combine(day, time(0), q.tz), datetime.combine(day, at, q.tz)
    hit = [x for x in await q.coming(day, day) if x["starts_at"] < hi]
    warn = f" Attention : {', '.join(f'{q.name(x)} à {_h(x['starts_at'].astimezone(q.tz))}' for x in hit[:3])} {'restent' if len(hit) > 1 else 'reste'} en place." if hit else ""
    return {**_reply(CARD + warn), "actions": [await q.card("fermer", {"resource_id": None, "a": lo.isoformat(), "b": hi.isoformat(), "reason": f"Pas avant {_h(at)}"}, f"{day_name(day).capitalize()} : aucun rendez-vous avant {_h(at)}. Personne ne pourra réserver plus tôt.")]}


async def _spacing(q: Ask) -> dict | None:
    """« Je veux 15 minutes entre chaque client » : le battement de toutes les prestations."""
    if not q.boss:
        return _reply("Ce réglage appartient au responsable.")
    n = _minutes(q.said)
    if n is None or n > 240:
        return _reply("Combien de minutes entre deux clients ?", ask=[f"Je veux {x} minutes entre chaque client" for x in (5, 10, 15)])
    rows = await q.rows("SELECT id, buffer_after_min FROM service WHERE is_active")
    if all(x["buffer_after_min"] == n for x in rows):
        return _reply(f"C'est déjà le cas : {n} minutes après chaque rendez-vous.")
    return {**_reply(CARD), "actions": [await q.card("battement", {"minutes": n}, f"Garder {n} minutes libres après chaque rendez-vous, pour vos {len(rows)} prestations. Les rendez-vous déjà pris ne bougent pas.")]}


async def _tell_day(q: Ask) -> dict | None:
    """« Dis à toutes mes clientes de samedi de venir sans vernis » : un message par personne, chacun se confirme séparément. Rien ne part d'un bloc."""
    day, _, label = find_period(q.part("when").lower(), q.today)
    if not day:
        return None
    rows, seen = [], set()
    for x in await q.coming(day, day):
        if (key := (x.get("client") or {}).get("key")) and key not in seen:
            seen.add(key)
            rows.append((x, key))
    if not rows:
        return _reply(f"Personne n'est attendu {day_name(day)} : il n'y a personne à prévenir.")
    what, cards, alone = q.part("what"), [], []
    what = re.sub(r"(?i)\bleurs\b", "vos", re.sub(r"(?i)\bleur\b", "votre", re.sub(r"(?i)\bse (?=gar|pr[ée]par|pr[ée]sent|d[ée]p[êe]ch|connect)", "vous ", re.sub(r"(?i)\b(?:leurs|ses) (?=\w+s\b)", "vos ", what))))   # « avec leur pièce d'identité » : dite à la personne
    for x, key in rows[:8]:
        c = await q.tools._client(q.auth, key)
        if not c["email"]:
            alone.append(_row(q.name(x), phone.display(phone.normalize(x["phone"])) if x["phone"] and phone.normalize(x["phone"]) else "", f"/app/clients?fiche={key}"))
            continue
        ask = f"pour votre rendez-vous de {day_name(day)}, à {_h(x['starts_at'].astimezone(q.tz))}, " + (f"merci {'d’' if plain(what)[0] in 'aeiouh' else 'de '}{what}" if q.m["how"].strip() in ("de", "d'") else what)
        res = await q.tools.prepare_message(q.auth, q.t, key, "email", f"Bonjour {x['first_name']}, {ask}. À bientôt, {q.t['name']}.")
        cards += [{"id": res["action_id"], "summary": res["resume"]}] if res.get("action_id") else []
    text = f"{len(rows)} personne{_s(len(rows))} {day_name(day)}. " + ("Un message par personne : confirmez-les un par un, rien ne part tout seul." if len(cards) > 1 else "Voici le message, rien ne part sans vous." if cards else "")
    text += f" {'Sans adresse e-mail, à prévenir vous-même :' if alone else ''}"
    return {**_reply(text.strip(), alone), "actions": cards}


async def _crew(q: Ask) -> dict | None:
    """« Mets Rose jeudi à 8h avec Hugo et Karim » : le premier tient le rendez-vous, l'agenda des autres est pris aussi."""
    said = [x for x in re.split(r"[ ,]+(?:et )?|\bet ", q.part("crew")) if x]
    people = [await q.someone(x) for x in said]
    if len(people) < 2 or not all(people) or len({p["id"] for p in people}) != len(people):
        return None
    return await _again(q, f"{q.part('ask')} avec {people[0]['name'].split()[0]} {q.part('rest')}".strip(), people=[str(p["id"]) for p in people[1:]])


async def _shut_two(q: Ask) -> dict | None:
    """« Ferme samedi pour Hugo et Karim » : eux deux, jamais toute l'entreprise."""
    people = [await q.someone(x) for x in re.split(r"[ ,]+(?:et )?|\bet ", q.part("crew")) if x]
    if len(people) < 2 or not all(people):
        return None
    outs = [await _again(q, f"{p['name'].split()[0]} est absent {q.part('when')}") for p in people]
    cards = [a for o in outs for a in o["actions"]]
    return {**_reply("Une carte par personne. Le reste de l'équipe ne change pas."), "actions": cards} if cards else outs[0]


async def _refuse(q: Ask) -> dict | None:
    """« Bloque Karim Haddad », « je ne veux plus de Karim » : il ne peut plus réserver en ligne. « Débloque Karim » : si."""
    said = q.part("who") or q.part("w2") or q.part("w3")
    c, problem = await q.client(said)
    if not c:   # « bloque mardi » n'est pas une personne ; « bloque Karim Haddad » en est une
        return problem if len(said.split()) > 1 else None
    if not q.boss:
        return _reply("Ce choix appartient au responsable.")
    off = not q.part("w3")
    name, coming = clients.fullname(c), [x for x in await q.coming(q.today, q.today + timedelta(days=44)) if (x.get("client") or {}).get("key") == c["key"]] if off else []
    warn = f" Attention, un rendez-vous est déjà pris : {q.at(coming[0])}. Il reste en place, dites « Annule {c['first_name']} » pour l'enlever." if coming else ""
    text = f"Voici ce que je propose. Aucun message ne lui est envoyé.{warn}" if off else CARD
    return {**_reply(text, context={"client_id": c["key"]}), "actions": [await q.card("refuser", {"client": c["key"], "refused": off},
            f"Ne plus accepter les réservations en ligne de {name}, reconnu à son e-mail ou à son numéro. Vous pourrez toujours lui donner un rendez-vous vous-même." if off else f"Accepter de nouveau les réservations en ligne de {name}.")]}


async def _many(q: Ask) -> dict | None:
    """« Mets Inès jeudi à 10h, puis Karim à 11h et Jean-Pierre à 12h » : une carte par personne. Si l'une manque, c'est dit : personne ne disparaît."""
    parts = [x.strip(" ,") for x in re.split(rf"(?i)(?:[ ,]+(?:et |puis |ensuite |et puis )+|, *)(?:{POSE} )?(?=[^\W\d_]+(?:[- ][^\W\d_]+){{0,2}}? (?:[^\W\d_]+ (?:\d{{1,2}} )?)?(?:à |a |vers )?\d{{1,2}} ?h)", q.part("rest"))]
    if len(parts) < 3 or len(parts) > 8:
        return None
    day, outs = next((d for x in reversed(parts) if (d := find_period(plain(x), q.today)[0])), None) if not find_period(plain(parts[0]), q.today)[0] else None, []
    for x in parts:
        said = find_period(plain(x), q.today)[0]
        day = said or day
        outs.append((x, await _again(q, f"Mets {x}" + (f" le {day.day}/{day.month:02d}" if day and not said else ""))))
    cards = [a for _, o in outs for a in o["actions"]]
    miss = [(x, o) for x, o in outs if not o["actions"]]
    if not cards:
        return None
    text = f"{len(cards)} rendez-vous, une carte chacun. Rien n'est réservé tant que vous ne confirmez pas."
    if miss:
        text += " Il en manque : " + " ".join(f"« {x} » : {o['text']}" for x, o in miss[:3])
    return {**_reply(text), "actions": cards}


async def _forget_note(q: Ask) -> dict | None:
    """« Oublie la note de Nora sur sa grossesse », « efface ce que j'ai noté sur Karim » : la ligne de sa fiche."""
    from .assistant_suite import HEALTH
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    note = (await q.rows("SELECT note FROM client WHERE id = CAST(:c AS uuid)", c=c["key"]))[0]["note"] or ""
    lines, about = [x.strip() for x in note.split("\n") if x.strip()], q.part("what")
    if not lines:
        return _reply(f"Rien n'est noté sur la fiche de {clients.fullname(c)}.", context={"client_id": c["key"]})
    words = [w.rstrip("sxe") for w in re.findall(r"[a-z]{4,}", plain(about)) if w not in ("note", "sur", "cette", "elle")]
    hit = [x for x in lines if any(w in plain(x) for w in words)] if words else lines
    if words and not hit and HEALTH.search(plain(about)):   # « grossesse » : « enceinte de 3 mois »
        hit = [x for x in lines if HEALTH.search(plain(x))]
    if not hit:
        return _reply(f"Sa fiche ne dit rien de cela. Elle dit : « {' ; '.join(lines)[:300]} ».", [_row("Ouvrir sa fiche", "", f"/app/clients?fiche={c['key']}")], context={"client_id": c["key"]})
    return {**_reply(CARD, context={"client_id": c["key"]}), "actions": [await q.card("effacer_note", {"client": c["key"], "lines": hit[:20]}, f"Effacer de la fiche de {clients.fullname(c)} : « {' ; '.join(hit)[:300]} »." + (" Le reste de la note ne change pas." if len(hit) < len(lines) else ""))]}


async def _cancel_and_tell(q: Ask) -> dict | None:
    """« Annule-le et dis-lui que je ne le reçois plus » : l'annulation d'abord, le message ensuite. Deux cartes."""
    c, problem = await q.client(q.part("who")) if q.part("who") else (await q.client(clients.fullname(await q.tools._client(q.auth, str(q.ctx["client_id"])))) if q.ctx.get("client_id") else (None, None))
    if not c:
        return problem
    from .assistant_local import write_to
    first = await _again(q, f"Annule le rendez-vous de {clients.fullname(c)}")
    if not first.get("actions"):
        return first
    said = re.sub(r"(?i)^(?:que |qu['’]|: ?)", "", q.part("what"))
    said = re.sub(r"(?i)\bje ne (?:le|la|l['’]) ?re[çc]ois plus\b", "je ne peux plus vous recevoir", re.sub(r"(?i)\bje (?:le|la|l['’]) ", "je vous ", said))
    second = await write_to(q.auth, q.t, q.tools, c, f"Bonjour {c['first_name']}, {said[:1].lower() + said[1:]}. {q.t['name']}.")
    return {**first, "text": "Deux cartes : l'annulation, puis votre message. Rien ne part tant que vous ne confirmez pas.", "actions": [*first["actions"], *second.get("actions", [])]}


async def _page_text(q: Ask) -> dict:
    return _reply("Le texte de votre page s'écrit vous-même, dans Ma page, rubrique Présentation. Je ne l'ai pas changé et je n'ai écrit à personne.", [_row("Écrire sur ma page", "Ma page, présentation", "/app/ma-page")], context={})


async def _my_data(q: Ask) -> dict:
    return _reply("Oui. Vos clients, vos rendez-vous et vos prestations se téléchargent à tout moment dans un classeur Excel, et tout le reste dans un fichier complet. Faites-le avant de fermer votre compte.", [_row("Télécharger mes données", "Paramètres, Compte", "/app/parametres?onglet=compte")])


async def _who_reads(q: Ask) -> dict:
    return _reply("Vos notes sont visibles par vous et par les personnes de votre équipe à qui vous avez donné un accès. Chaque entreprise ne voit que ses propres données. Ce que Veanio fait de vos données est écrit noir sur blanc dans la politique de confidentialité.",
                  [_row("Politique de confidentialité", "", "/confidentialite"), _row("Qui a accès dans mon équipe", "", "/app/parametres?onglet=equipe")])


async def _pair(q: Ask) -> dict | None:
    """« Rendez-vous duo avec Sophie et Rose lundi à 18h » : un seul rendez-vous, au nom de l'une, avec l'autre en note."""
    (a, _), (b, _) = await q.client(q.part("who")), await q.client(q.part("b"))
    if not a or not b or a["key"] == b["key"]:
        return None
    return await _again(q, f"Mets {q.part('what')} pour {clients.fullname(a)} {q.part('when')}", note=f"Avec {clients.fullname(b)}")


async def _two_prices(q: Ask) -> dict | None:
    """« La séance d'essai c'est gratuit et la séance individuelle 50 euros » : deux prestations, deux cartes."""
    from .assistant_local import _named_services
    known, cards = await q.tools.services(q.auth, q.t), []
    for part in (q.part("one"), q.part("two")):
        m = re.match(r"(?i)^(?:la |le |les |l['’])?(.+?)[ ,:]+(?:(?:c['’]est|est|co[ûu]te|passe|à|a|sera) )*(gratuite?|offerte?|\d+(?:[.,]\d{1,2})? ?(?:€|euros?))$", part)
        if not m or not _named_services(m[1], [], known)[0]:
            return None
        cards.append(await _again(q, f"La {m[1]} est gratuite" if m[2][0].lower() in "go" else f"Passe {m[1]} à {m[2]}"))
    if not all(x.get("actions") for x in cards):
        return next(x for x in cards if not x.get("actions"))
    return {**_reply("Voici ce que je propose, une carte par prix. Rien ne change tant que vous ne confirmez pas."), "actions": [a for x in cards for a in x["actions"]]}


async def _every_day(q: Ask) -> dict:
    return _reply("Une pause de tous les jours se règle dans vos horaires : deux plages par jour, par exemple 9h à 12h30, puis 13h30 à 19h. Pour un seul jour, dites « Je mange à midi demain ».", [_row("Mes horaires", "", "/app/parametres?onglet=horaires")], ask=["Ouvre le mardi de 9h à 12h30 et de 13h30 à 19h"])


async def _count_service(q: Ask) -> dict | None:
    """« Combien de massages j'ai fait ce mois-ci »."""
    from .assistant_local import _named_services
    named = _named_services(q.part("what"), [], await q.tools.services(q.auth, q.t))[0]
    if not named or len(named) == len((await q.tools.services(q.auth, q.t))["prestations"]) > 1:
        return None
    a, b, *_ = find_period(q.said, q.today)
    a = a or q.today.replace(day=1)
    b = b or q.today
    rows = await q.rows("SELECT count(*)::int AS n FROM booking WHERE service_id = ANY(CAST(:s AS uuid[])) AND status IN ('confirmed', 'completed') AND starts_at >= :a AND starts_at < :b AND ends_at <= now()",
                        s=[x["id"] for x in named], a=datetime.combine(a, time(0), q.tz), b=datetime.combine(b + timedelta(days=1), time(0), q.tz))
    names_ = " et ".join(f"« {x['nom']} »" for x in named[:3])
    return _reply(f"{rows[0]['n']} en tout, du {a:%d/%m} au {b:%d/%m}, pour {names_}{' et les autres' if len(named) > 3 else ''}.")


async def _what_to_do(q: Ask) -> dict:
    return _reply("Vous pouvez l'annuler sans frais, ou la noter absente : c'est compté sur sa fiche. Pour l'éviter la prochaine fois, demandez un acompte à la réservation : il vous reste si la personne ne vient pas.", [_row("Demander un acompte", "", "/app/parametres?onglet=acomptes")])


async def _send_address(q: Ask) -> dict | None:
    """« Envoie l'adresse à Marc » : celle de son rendez-vous, sinon celle de l'entreprise."""
    from .assistant_local import _next_booking, write_to
    c, problem = await q.client(q.part("who"))
    if not c:
        return problem
    b = await _next_booking(q.auth, c["key"])
    async with tx(tenant_id=q.auth.tenant_id, user_id=q.auth.user_id) as conn:
        home = clients.place(await clients.address_of(conn, c["key"]))
    where = (clients.place((await q.tools._booking(q.auth, str(b["id"])))["location"]) or home) if b else ""
    own = (await q.rows("SELECT public_profile->>'address' AS a FROM tenant WHERE id = :t", t=q.auth.tenant_id))[0]["a"]
    if not where and not own:
        return _reply("Je n'ai aucune adresse à lui envoyer : ni sur son rendez-vous, ni sur votre page.", [_row("Donner mon adresse", "Ma page publique", "/app/parametres?onglet=page")], context={"client_id": c["key"]})
    at = datetime.fromisoformat(b["starts_at"]).astimezone(q.tz) if b else None
    text = f"Bonjour {c['first_name']}, " + (f"rendez-vous {day_name(at.date())} à {_h(at)}, {where or own}." if at else f"voici l'adresse : {where or own}.") + f" À bientôt, {q.t['name']}."
    return {**await write_to(q.auth, q.t, q.tools, c, text), "context": {"client_id": c["key"]}}


SAME_AS = tuple((re.compile(r), w) for r, w in (
    (rf"^(?:qu'est[- ]ce (?:que |qu')|c'est quoi (?:ce )?que |quoi )?j'ai(?: quoi)? (?P<when>{DAY})$", "Mes rendez-vous {when}"),
    (r"^(?:c'est )?(?:qui|quel(?:le)?s?)(?: (?:est|etait|c'est))? ?(?:le |la |les )?(?:clients?|clientes?|personnes?|dame|monsieur) (?:qui |a qui )?(?:avait|a|ont|avaient|voulait|veut|demandait|cherchait|cherche)(?: besoin| demande| parle)? ?(?:de la |de |du |des |d'un |d'une |d'|un |une |le |la |l')?(?P<what>[a-z0-9' -]+)$", "Qui veut {what}"),
    (rf"^(?:quels?|c'est quoi(?: comme)?|quoi comme) (?:messages?|mails?|sms) (?:est |sont |a ete |ont ete |a |qui (?:est|a ete) )?(?:parti|envoye|recu)e?s? (?:a|pour|chez) (?P<who>{NAME})$", "{who} a reçu mon message"),
    (rf"^(?:j'|on )?ouvre(?:s|z)? (?:tous )?les (?P<day>{SAME})s (?P<rest>.*\d ?h.*)$", "Ouvre tous les {day}s {rest}"),
    (rf"^combien (?:est[- ]ce que )?(?:va|vont|ca va|vais[- ]je|je vais)? ?(?:me |nous )?(?:rapporter|rapporte|faire gagner|gagner) (?:en |le mois de |au mois de |le )?(?P<when>{DAY}|(?:{'|'.join(MONTHS)})|la semaine prochaine|cette semaine|ce mois(?:-ci| ci)?|le mois prochain)$", "Combien je vais faire en {when}"),
    (rf"^(?P<who>(?!je\b|j'|tu\b|on\b|qui\b){NAME}?) (?:a (?:bien )?(?:fini|termine)|vient de (?:finir|terminer)|a fait) (?:sa |son |la |le )?(?:seance|cours|rdv|rendez[- ]?vous|visite|soin|garde|entrainement)(?: (?:d'aujourd'hui|du jour|de ce matin))?$", "{who} est venu"),
    (rf"^(?:mets )?(?:tous les |chaque |le )(?P<day>{SAME})s? (?:a )?(?P<h>\d{{1,2}} ?h(?:[0-5]\d)?) (?:avec|pour|chez|c'est|il y a) (?P<who>{NAME})$", "Mets {who} {day} à {h} toutes les semaines"),
    (rf"^(?P<who>(?!je\b|j'|tu\b|on\b|il\b|elle\b){NAME}?) (?:a (?:perdu|oublie|supprime|paume)|ne (?:retrouve|trouve|se souvient|sait)|sait|redemande) (?:.*? )?(?:rendez[- ]?vous|rdv|l'heure|confirmation)\b.*$", "Rappelle à {who} son rendez-vous"),
    (rf"^(?:renvoie|redonne|remets)(?:[- ]moi)? (?:la |sa |le |son )?(?:confirmation|rendez[- ]?vous|rdv|lien du rendez[- ]?vous)(?: de (?:son )?(?:rendez[- ]?vous|rdv))? a (?P<who>{NAME})$", "Rappelle à {who} son rendez-vous"),
    (rf"^(?P<who>(?!je\b|j'|tu\b|on\b|il\b|elle\b){NAME}?) (?:me )?(?:veut|voudrait|demande|a demande|reclame|a besoin (?:de |d')?) ?(?:une?|la|sa|le|son)? ?(?P<doc>facture|devis|recu|note)$", "Fais une facture à {who}"),
    (r"^(?:c'est )?combien (?:est[- ]ce que )?(?:je (?:dois )?(?:paie|paye|payer|debourse)|ca me coute|tu (?:me )?coutes?|coute|vaut|c'est)(?: par mois)?(?: (?:pour )?(?:veanio|l'abonnement|mon abonnement|l'appli(?:cation)?|le logiciel))(?: par mois)?$", "Combien coûte l'abonnement ?"),
    (r"^(?:il (?:me )?reste )?combien (?:il (?:me |nous )?reste )?(?:de |d')?(?:sms|textos?)(?: (?:il )?(?:me |nous )?(?:reste|restants?))?$|^combien (?:il )?(?:me |nous )?reste (?:de |d')?(?:sms|textos?)$", "Combien de SMS me reste-t-il ?"),
    (r"^(?:il )?y'?(?: ?a)? ?(?:a[- ]t[- ]il )?combien de (?:places?|creneaux?|trous?|dispos?)(?: libres?)?(?: (?P<when>.+))?$|^combien (?:de |j'ai de |il (?:me )?reste de )(?:places?|creneaux?|trous?)(?: libres?)?(?: (?P<w2>.+))?$", "Mes créneaux libres {when} {w2}"),
    (r"^(?:je suis |on est )?(?:debordee?s?|perdue?|submergee?|a la bourre)\b.*$|^aide[- ]moi$", "Fais-moi mon brief"),
    (rf"^(?:j'ai )?(?:quelqu'un|une? (?:client|cliente|dame|monsieur|personne|gars|femme))(?: qui)? (?:veut|voudrait|demande|cherche|aimerait) (?:venir )?(?:pour )?(?:une? |des |la |le )?(?P<what>[a-z' -]+?) (?P<when>{DAY})(?:[ ,]+.*)?$", "Créneaux libres {when} pour {what}"),
    (rf"^(?:j'ai |on a |il y a |c'est )?combien (?:de |d'|j'ai de |on a de )(?:voitures?|vehicules?|patiente?s?|eleves?|enfants?|chantiers?|interventions?|visites?|menages?|demenagements?)(?: (?:a faire|a voir|prevue?s?))? (?P<when>{DAY}|cette semaine|la semaine prochaine|ce mois.*)$", "Combien de rendez-vous {when}"),
    (r"^(?:une? |j'ai une? |y a[- ]t[- ]il une? )?.*\b(?:tout de suite|la maintenant|maintenant|en urgence|dans l'heure)\b.*(?:possible|dispo|place|libre|trou).*$|^(?:t'as|tu as|j'ai|on a) (?:une place|un trou|un creneau|de la place) (?:maintenant|tout de suite|la)$", "Mes créneaux libres aujourd'hui"),
    (rf"^(?:.*[ ,])?(?:je |on )(?:ne )?(?:peux|peut|pourrai|pourra) (?:rien faire|pas (?:travailler|bosser|recevoir|ouvrir|venir))(?: du tout)? (?P<when>{DAY})$", "Ferme {when}"),
    (r"^(?:c'est )?(?:le |la )?(?:client|cliente|rdv|rendez[- ]?vous|personne) (?:de |d'|a )(?P<h>\d{1,2} ?h(?:[0-5]\d)?)(?: (?P<when>demain|aujourd'hui))?(?: c'est)?(?: (?:qui|quoi|pour quoi))?$", "C'est qui à {h} {when}"),
    (rf"^(?:(?P<svc>[a-z' -]{{4,40}}?) )?(?:pour|chez) (?P<who>(?!(?:une?|la|le|les|des|mon|ma|demain|quand|qui|combien)\b)[a-z-]+ [a-z-]+?) (?P<when>{DAY}.*?\d ?h(?:[0-5]\d)?)[ ,]+(?P<tel>(?:0|\+33)\d[\d .]{{7,}})$", "Nouveau client {who} {tel} {when} pour {svc}"),
    (rf"^(?P<who>(?!(?:mets|bloque|garde|prevois|reserve|note|ajoute|ferme)\b){NAME}?) (?P<long>\d ?h(?:[0-5]\d)?|\d+ ?min(?:utes)?)(?: (?:de |d')[a-z]+)? (?P<rest>(?:tous les|chaque) {SAME}s?\b.*)$", "{who} {rest} pendant {long}"),
    (rf"^(?P<who>{NAME}?)(?: {DAY})?[ ,]+(?:elle |il )?(?:rajoute|ajoute|prend en plus|voudra aussi|fera aussi|aura aussi) (?:une? |du |de la |des |le |la |l')?(?P<what>[a-z' -]+)$", "{who} veut aussi {what}"),
    (rf"^(?:il )?(?:me |lui )?(?:reste|doit) combien (?:a (?:payer|regler)|de)? ?(?:a |pour )?(?P<who>{NAME})$|^(?:combien )?(?:il |elle )?(?:me |lui )?reste (?:combien )?a (?:payer|regler) (?:a |pour )?(?P<w2>{NAME})$", "{who}{w2} me doit combien"),
    (rf"^(?:reprends|recommence|on reprend|on recommence|reprise) (?:avec |chez |pour )?(?P<who>{NAME}?) (?P<when>(?:a partir (?:de |du )?)?{DAY}.*)$", "Mets {who} {when}"),
    (r"^(?:remplace|remplacer) (?P<a>[a-z-]+) par (?P<b>[a-z-]+)(?P<when>.*)$", "{b} remplace {a} {when}"),
    (rf"^qui (?:est[- ]ce que )?(?:je (?:peux|pourrais)|peut|pourrait|on peut) (?:envoyer|aller|passer|y aller|intervenir)(?: (?:chez|pour) [a-z -]+?)? (?P<when>{DAY}.*)$", "Qui est libre {when}"),
    (rf"^(?P<svc>visites?|rdv|rendez[- ]?vous|estimation|seance|cours|intervention|essai|devis|bilan|consultation) (?:avec|pour|chez|de) (?:les |m |mme |mr |monsieur |madame )?(?P<who>(?!(?:une?|la|le|mon|ma)\b){NAME}?) (?P<when>{DAY}.*)$", "Mets {who} {when} {svc}"),
    (r"^(?P<a>.*\b)(?:mes|toutes? (?:mes|les)|tous (?:mes|les)) (?:visites?|chantiers?|cours|seances?|interventions?|menages?|demenagements?|voitures?|patients?|eleves?)\b(?P<b>.*)$", "{a} mes rendez-vous {b}"),
    (r"^(?:ajoute|propose|mets) (?:une? |la |le |l')?(?P<what>[a-z' -]+?) en (?:option|supplement|extra)(?P<rest> .*\d.*)$", "Ajoute un supplément {what} {rest}"),
    (rf"^(?P<who>{NAME}?) (?:prend|veut|voudrait|demande|choisit) (?:aussi |en plus )?(?:l'|une |le |un )?(?:option|supplement) (?P<what>.+)$", "{who} veut aussi {what}"),
    (rf"^(?:mets|laisse|garde|prevois)(?:[- ]moi)? (?P<long>\d{{1,3}} ?min(?:utes)?|un quart d'heure|une demi[- ]heure|\d ?h) entre (?P<who>{NAME}?) et (?:la |le |celle |celui )?(?:suivante?|prochaine?|d'apres|autre)$", "Garde {long} après {who}"),
    (r"^(?:mets|passe)[- ](?:moi|nous) en pause jusqu'(?:a|au) (?P<when>.+)$", "Ferme jusqu'au {when}"),
    (r"^(?:t'?es|tu es|vous etes|c'est) qui(?: toi| vous| la)?$|^(?:tu|vous) (?:t'appelles?|vous appelez) comment$", "Que sais-tu faire ?"),
    (rf"^(?:change|modifie|passe|mets) (?:mes |les |l'|nos )?horaires? (?:du |de |le |des )?(?P<day>{SAME})s? ?(?:a |en |:|de )?(?P<a>\d{{1,2}} ?h(?:[0-5]\d)?) ?(?:-|a|/) ?(?P<b>\d{{1,2}} ?h(?:[0-5]\d)?)$", "Ouvre le {day} de {a} à {b}"),
    (rf"^(?:tous les |chaque |le )(?P<day>{SAME})s?[ ,]+(?:je |on |j')(?:ouvre|travaille|bosse|commence)(?: maintenant| desormais)? (?:de )?(?P<a>\d{{1,2}} ?h(?:[0-5]\d)?) ?(?:-|a|jusqu'a) ?(?P<b>\d{{1,2}} ?h(?:[0-5]\d)?)$", "Ouvre le {day} de {a} à {b}"),
))


PRONOUN = re.compile(r"(?i)^(?:et |mais |alors )*(?:elle|il)(?= )|-(?:lui|la|le)(?= |$)| lui(?= |$)|(?<=^ajoute)[- ]lui\b|\b(?:à|a|pour|de) (?:elle|lui)\b|\b(?:sa|son) (?=fille|fils|m[èe]re|p[èe]re|mari|femme|soeur|sœur|fr[èe]re)")
SPOKEN = re.compile(r"(?i)^(?:rap|ap)pelle[- ](?:la|le|lui)$|^(?:note|retiens|sache|rappelle[- ]toi) (?:bien )?qu['’](?:elle|il) .+")
SHEET = re.compile(r"^[^:]{2,60}(?: : \d+ visites?, la dernière| n'est pas encore venue?\b)")
WHOSE = re.compile(r" : | n'est pas encore")


def unheard(question: str, shown: str) -> bool:
    """La phrase demandait plus que « montre-moi sa fiche »."""
    said, who = plain(question), set(plain(WHOSE.split(shown)[0]).split())
    if "?" in question or re.match(r"(?:qui|quoi|fiche|ouvre|montre|voir|cherche|trouve|c'est qui|parle|tu connais|infos?|resume|donne|retrouve|affiche|et )\b", said):
        return False
    if re.match(rf"{re.escape(plain(WHOSE.split(shown)[0]).split()[0])}(?: [a-z-]+)?? (?:a|est|va|veut|part|cherche|vient|amene|prefere|demande) (?!quoi|qui|combien)\w{{3,}}", said):
        return True
    return len([w for w in re.findall(r"[a-z]+", said) if len(w) > 2 and w not in who and w not in ({"fiche", "client", "cliente", "monsieur", "madame"})]) >= 2


ASKED = re.compile(r"\b(?:quoi|combien|qui|quand|comment|pourquoi|ou|laquelle|lequel|quelles?|quels?)$|^(?:est[- ]ce|combien|quand|comment|pourquoi|quelles?|quels?)\b")   # une question ne s'écrit pas sur une fiche


def worth_keeping(question: str, name: str) -> str:
    """Une phrase qui raconte quelque chose sur la personne, sans donner d'ordre : ce qu'il faut en garder."""
    raw = re.sub(r"(?i)^(?:au fait|note que|dis|bon|alors|sache que)[ ,]+", "", question.strip(" .!"))
    first = plain(raw).split()
    if "?" in question or ASKED.search(plain(raw)):
        return ""
    if not first or first[0] not in plain(name).split() or len(raw) > 300:   # commence par un verbe : c'était un ordre
        return ""
    k = 1 + (len(first) > 1 and first[1] in plain(name).split()) + (len(first) > 2 and first[2] in plain(name).split()[2:])
    rest = " ".join(raw.split()[k:]).strip(" ,:")
    return rest[:1].upper() + rest[1:] if len(rest) >= 6 else ""


LOST = ("Je n'ai pas compris", "Je n'ai pas trouvé de client", "Je ne sais pas encore faire", "Pour quel client", "Pour qui")


def named(raw: str, name: str) -> str | None:
    """« Mets-lui 20 % de remise » : avec le nom de la personne dont on vient de parler."""
    if k := re.match(r"(?i)^(.+? )qu['’](?:elle|il) (.+)$", raw):
        return f"{k[1]}que {name} {k[2]}"
    m = PRONOUN.search(raw)
    if not m:
        return None
    word, rest = plain(m[0]).strip(" -"), raw[m.end():]
    if word in ("elle", "il") or word.startswith(("et ", "mais ", "alors ")):
        return f"{name}{rest}"
    if word in ("sa", "son"):
        return f"Mets {raw[m.start():].strip()}".replace(m[0].strip(), "la" if word == "sa" else "le", 1).replace(rest.split()[0], f"{rest.split()[0]} de {name}", 1)
    verb = raw[:m.start()]
    if not word.endswith(("lui", "elle")):
        return f"{verb} {name}{rest}"
    head, cut, tail = next(((rest[:k.start()], k[0], rest[k.end():]) for k in [re.search(r" pour | que |, | ?: ", rest)] if k), (rest, "", ""))   # « envoie-lui un mot pour… » : « envoie un mot à Rose pour… »
    return f"{verb}{head} à {name}{cut}{tail}"


async def _todo(q: Ask) -> dict:
    return await _again(q, f"Rappelle-moi de {q.part('what')}")


async def _none_left(q: Ask) -> dict | None:
    """« J'ai plus de shampoing » : à racheter."""
    what = q.part("what")
    out = await _again(q, f"Rappelle-moi de racheter {'du ' if not re.match(r'(?i)(?:du|de|des|la|le|les) ', what) else ''}{what}")
    return {**out, "rows": [*out.get("rows", []), _row("Voir mon stock", "", "/app/stock")][:4]}


RULES = (
    (rf"^(?P<ask>{POSE} .+?) avec (?P<crew>[a-z-]+(?:, [a-z-]+)* et [a-z-]+)(?P<rest>(?: .*)?)$", _crew),
    (r"^(?:ferme|bloque)(?:[- ]moi)? (?P<when>.+?) (?:pour|a) (?P<crew>[a-z-]+(?:, [a-z-]+)* et [a-z-]+)(?:[ ,].*)?$", _shut_two),
    (rf"^{POSE} (?P<rest>.+\d ?h.*(?:,| et | puis ).+\d ?h.*(?:,| et | puis ).+\d ?h.*)$", _many),
    (rf"^(?:bloque|blackliste|bannis|refuse|n'accepte plus|ne prends plus|ne recois plus|je (?:ne )?(?:veux|prends|recois|accepte) plus(?: jamais)?(?: (?:de|voir|recevoir|prendre|accepter))?) (?:le client |la cliente |monsieur |madame |mme |mr |m )?(?P<who>(?!(?:une?|le|la|les|mon|ma|mes|de|des|tout|cette|ce|cet|rendez|rdv|demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b){NAME})(?: (?:en ligne|chez moi|comme client\w*|sur (?:ma page|mon site)))?$|^(?P<w2>{NAME}?) (?:ne )?(?:doit|peut|pourra|devra) plus (?:jamais )?(?:reserver|prendre (?:de )?(?:rdv|rendez[- ]?vous)|venir)\b.*$|^(?:debloque|reaccepte|accepte (?:a nouveau|de nouveau)) (?P<w3>{NAME})$", _refuse),
    (rf"^(?:oublie|efface|supprime|enleve|retire) (?:la |les |ma |mes |cette |ce que j'ai )?(?:notes?|note) (?:de |d'|sur |pour )(?P<who>{NAME}?)(?: (?:sur|a propos de|concernant|qui dit|ou c'est (?:ecrit|note))(?: que)? (?P<what>.+))?$", _forget_note),
    (rf"^annule(?:r)?(?:[- ](?:le|la))?(?: (?:le rendez[- ]?vous de |le rdv de )?(?P<who>(?!et\b){NAME}?))? et (?:dis|ecris|envoie)[- ](?:lui|le lui)(?: (?:un )?(?:message|mail|sms))? ?(?P<what>(?:que |qu'|: ?).+)$", _cancel_and_tell),
    (r"^(?!.*\b(?:lien|adresse de ma page)\b)(?:.*\b)?(?:ecris|ecrire|l'ecrire|mets|mettre|marque|marquer|ajoute|affiche|precise|preciser|indique)\b.* sur (?:ma|la) page(?: (?:que|qu'|:).*)?$", _page_text),
    (r"^(?:est[- ]ce que )?(?:je (?:peux|pourrai|pourrais) (?:avoir|recuperer|garder|reprendre|exporter|telecharger)|comment (?:je )?(?:recupere|exporte|recuperer|exporter)|.*recuperer) (?:toutes? )?(?:mes|les) (?:donnees|clients?|fiches|fichiers?).*$|^(?:mes donnees|que deviennent mes donnees).*(?:si j|quand j|apres).*$", _my_data),
    (r"^.*\b(?:quelqu'un|qui|vous|veanio|on)\b.*\b(?:lire|voir|acceder a|regarder|lisez|voyez|voit|lit) (?:mes|les) (?:notes?|donnees|fiches?|clients?|messages?)\b.*$", _who_reads),
    (rf"^(?:rappelle|dis|demande|previens|ecris|envoie|signale)(?:r)? (?:un (?:message|mail|sms) )?(?:a )?(?:tou(?:te)?s )?(?:mes |les |aux )?(?:client\w*|personnes|rdv|rendez[- ]?vous|patient\w*|eleves|parents) (?:de |du |d'|qui viennent |prevue?s )(?P<when>{DAY}) (?P<how>de |d'|que |qu'|: ?)(?P<what>.{{4,}})$", _tell_day),
    (rf"^(?:{POSE} )?(?:une? |la |le )?(?P<what>.*?\b(?:duo|couple|binome|a deux|ensemble)\b.*?) (?:avec|pour|chez|de) (?P<who>{NAME}) et (?P<b>{NAME}?) (?P<when>{DAY}.*)$", _pair),
    (r"^(?P<one>.+? (?:gratuite?|offerte?|\d+(?:[.,]\d{1,2})? ?(?:€|euros?)))(?:,| et| puis)+ (?P<two>.+? (?:gratuite?|offerte?|\d+(?:[.,]\d{1,2})? ?(?:€|euros?)))$", _two_prices),
    (rf"^(?:finalement |en fait |bon |non |ah )*(?P<who>(?!qui\b){NAME}?) (?:elle |il )?(?:re)?(?:vient|sera la|garde son (?:rdv|rendez[- ]?vous))(?: finalement| quand meme| bien| en fait)+$", _after_all),
    (rf"^(?:tu as|j'ai|on a|vous avez|qu'est[- ]ce (?:que j'ai|que tu as|qu'on a)|c'est) (?:note |quoi |ecrit |marque )+(?:pour |sur |les notes (?:de |d'|sur )|la note (?:de |d'|sur ))+(?P<who>{NAME})$", _notes_of),
    (r"^(?:il|elle|cette personne|ce client|cette cliente) (?:arrive|vient|passe|est la|a (?:rdv|rendez[- ]?vous))(?: (?:a quelle heure|quand|quel jour|le combien))$|^(?:a quelle heure|quand) (?:est[- ]ce qu'?)?(?:il|elle) (?:arrive|vient|passe)$|^(?:a quelle heure|quand) (?:arrive|vient)[- ]t[- ](?:il|elle)$", _when_there),
    (r"^(?P<verb>decale|deplace|annule|appelle|previens|rallonge|prolonge|avance|repousse|ecris a) (?:a )?(?:mon |le |la |ma )(?P<rank>premiere?|derniere?|prochaine?) (?:rdv|rendez[- ]?vous|cliente?|personne)(?P<rest>.*)$", _ranked),
    (rf"^combien (?:m'a|nous a|me|m'|ca m'a) (?:rapportee?|rapporte|depensee?|paye) (?P<who>{NAME}?)(?: (?:cette annee|en tout|au total|depuis .*|ce mois.*))?$|^(?:combien )?(?:a |est[- ]ce que )?(?P<w2>(?!combien\b|je\b|on\b|j'){NAME}?) (?:a |m'a )?(?:depense|laisse|rapporte) combien(?: .*)?$", _brought),
    (r"^(?:qui|combien|quels? clients?|quelles? clientes?) .*(?:premiere fois|nouveaux?(?: clients?)?|nouvelles?(?: clientes?)?)\b.*(?:demain|aujourd'hui|semaine|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche).*$", _newcomers),
    (rf"^(?:mets|ajoute|inscris|note|place) (?P<who>{NAME}?) (?:sur|en|dans|a) (?:la |ma )?liste d'attente(?: (?P<when>.+))?$", _wait_for),
    (rf"^(?:annule|supprime|enleve|retire|arrete)(?:r|z)? (?:tous les (?P<day>{SAME})s?|tous (?:les |ses )?(?:rdv|rendez[- ]?vous)|toutes (?:les |ses )?seances) (?:de |d'|avec |chez )(?P<who>{NAME})$", _cancel_series),
    (r"^qui (?:est[- ]ce qui )?(?:cherche|veut|voulait|aime|deteste|adore|est|a demande|prend|boit|ne supporte pas) (?:pas )?(?:un |une |des |du |de la |le |la |les |l'|a la |au )?(?P<what>(?!libre|dispo|la\b|absent|malade|nouveau|le plus|mon |ma |mes |venu|paye|en )[a-z0-9' -]{3,40})$", _who_wants),
    (r"^(?:je (?:ne )?veux )?(?:pas|plus|aucun) (?:de |d')?(?:rdv|rendez[- ]?vous|clients?|monde|personne) (?P<side>avant|apres) .*\d ?h.*$", _no_before),
    (r"^(?:je veux|mets|laisse|garde|il me faut|j'ai besoin de|prevois|ajoute)(?:[- ]moi)? .*?(?:min(?:utes)?|quart d'heure|demi[- ]heure).* entre (?:chaque|les|deux|tous les) (?:clients?|clientes?|rdv|rendez[- ]?vous|seances?|personnes?|visites?|massages?|soins?)(?:[ ,]+(?:le temps|le tps|pour|histoire|que je|afin|comme ca) ?.*)?$", _spacing),
    (r"^(?:mets|bloque|garde|prevois|laisse)(?:[- ]moi)? .*(?:manger|dejeuner|pause|midi).*(?:tous les (?:jours|midis?)|chaque (?:jour|midi))$|^(?:tous les (?:jours|midis?)|chaque (?:jour|midi)) .*(?:manger|dejeuner|mange|pause).*$", _every_day),
    (r"^combien (?:de |d')(?P<what>[a-z' -]+?) (?:j'ai |on a |ai[- ]je |a[- ]t[- ]on )?(?:fait|faite?s?|realise\w*|vendue?s?)?(?: (?:ce mois.*|cette semaine|cette annee|aujourd'hui|en [a-z]+|le mois dernier|la semaine derniere))$", _count_service),
    (r"^.*\b(?:annule|vient pas|absente?|lapin|decommande)\b.*(?:je fais quoi|que faire|qu'est[- ]ce que je fais|on fait quoi|comment je fais)$", _what_to_do),
    (rf"^(?:mets|cale|place|pose|prends) (?P<a>{NAME}?) (?:juste )?(?P<side>apres|avant|derriere) (?P<b>{NAME}?)(?: {DAY})?$", _next_to),
    (rf"^(?P<p>[a-z-]+) (?:va|ira|passe|passera|intervient|s'occupe) (?:chez |de |d')(?P<who>{NAME}?)(?P<when>(?: {DAY})?(?: (?:a )?\d.*)?)$", _goes),
    (rf"^(?P<who>[a-z-]+) (?:a|fait|a[- ]t[- ]elle|a[- ]t[- ]il) quoi(?: de prevu)?(?: {DAY})?$|^(?:le )?planning (?:de |d')(?P<w2>[a-z-]+) {DAY}$", _day_of),
    (r"^(?:envoie|transmets|donne|partage) (?:le |son |leur )?(?:planning|programme|emploi du temps) (?:de la semaine )?a (?P<who>[a-z-]+)(?: .*)?$", _send_plan),
    (r"^(?:c'est )?combien de (?:temps|route|kilometres|km|trajet) (?:entre|de|pour aller)\b.* (?:et|a|chez)\b.*$|^(?:je mets|on met) combien de temps (?:pour aller |entre ).*$", _between),
    (rf"^(?:r?ajoute|compte|mets) (?P<what>[a-z' -]+?) (?:chez|pour|a) (?P<who>{NAME}?)[ ,]+(?:a |pour |plus )?(?P<eur>\d+(?:[.,]\d+)?) ?(?:€|euros?)(?: (?:de plus|en plus))?$", _more_work),
    (rf"^(?:note|ajoute|ecris|marque|mets)(?: une note)? (?:sur|au|dans) (?:le |son )?(?:rdv|rendez[- ]?vous) (?:de |d')(?P<who>{NAME}?)(?: (?P<day>{DAY}))? ?(?::|que|,) ?(?P<what>.{{3,}})$", _note_booking),
    (rf"^(?:il|elle|ca) (?:me |nous )?doit combien (?P<who>{NAME})$|^combien (?:me |nous )?doit (?P<w2>{NAME})$|^(?P<w3>(?!combien\b|qui\b){NAME}?) (?:me |nous )?doit combien$", _how_much_due),
    (r"^(?:je |on )(?:vais|pars|sors|m'absente|file|m'en vais|suis parti|dois partir)\b.*(?:\b(?:reviens?|rentre|retour|de retour)\b.*\d.*|\bj'en ai pour\b.*)$|^(?:je |on )(?:reviens|serai (?:la|de retour)|m'absente) (?:a|vers|dans|jusqu'a|pour) .*\d.*$|^(?:je m'absente|je pars) (?:une?|deux|\d+) (?:heures?|minutes?|min|h)\b.*$", _back_at),
    (r"^(?:mets|ajoute|programme|cree|note|fais)(?:[- ]moi)? (?:un |le )?(?:rappel|relance)s? (?P<what>.{4,}?) (?:dans|d'ici) (?P<n>\d{1,2}|une?|deux|trois|quatre|six|dix) (?P<unit>ans?|annees?|mois|semaines?|jours?)$", _remind_in),
    (rf"^(?:mets|passe|ajoute|enleve|retire) (?P<who>{NAME}?) (?:en|dans (?:mes|les)|comme|des|de mes) (?:favorie?s?|vip|preferee?s?)$", _favorite),
    (rf"^(?:envoie|donne|partage|redonne)(?:[- ]lui)? (?:l'|mon |notre |son )?adresse(?: du (?:rdv|rendez[- ]?vous))? a (?P<who>{NAME})$", _send_address),
    (rf"^(?P<who>{NAME}?) (?:veut|voudrait|aimerait|souhaite) offrir\b.*$", _voucher),
    (rf"^(?:remercie|dis merci a|envoie un merci a) (?P<who>{NAME}?)(?: (?:pour|de) .+)?$", _thank),
    (r"^(?:mais )?(?:t'?es |t |tu es |c'est |ca marche pas|vraiment |trop |t'as rien compris|tu (?:ne )?comprends (?:rien|pas))(?:trop |vraiment |tellement )?(?:nule?|naze|pourri|bete|idiot|con|nase|a chier|inutile|du tout|rien)?$", _sorry),
    (r"^(?!(?:si|quand|des|chaque|tous|le|envoie|previens)\b)(?=.*\b(?:meteo|quel temps (?:il )?(?:fait|fera|va faire)|va[- ]t[- ]il pleuvoir|il va pleuvoir)\b).{4,60}$", _weather),
    (r"^(?:mets|programme|regle)(?:[- ]moi)? (?:une? |le |mon )?(?:alarme|minuteur|reveil|rappel)\b.*?(?:pour (?P<what>(?!\d)[^\d]{4,}?))?(?: a \d.*)?$", _alarm),
    (r"^(?P<way>ajoute|rajoute|mets|enleve|retire) (?P<eur>\d+(?:[.,]\d+)?) ?(?:€|euros?) (?:de plus |en plus |de moins )?(?:au |sur le |du )?(?:prix |tarif )?(?:de |a |sur |au )?(?P<what>(?:la |le |les |l')[a-z' -]+)$", _bump),
    (None, _same_as),
    (rf"^(?:au fait |note (?:que )?|retiens (?:que )?)?(?:c'est )?(?:l'|son )?anniversaire (?:de |d')(?P<who>{NAME}?) (?:c'est |est |:)?(?:le )?(?P<d>\d{{1,2}})(?:er)? (?P<mo>{'|'.join(MONTHS)})$", _birthday),
    (r"^(?:qui|quels?|quelles?|c'est|les|y a[- ]t[- ]il).*\banniversaires?\b.*$", _birthdays),
    (r"^(?:ajoute|cree|inscris|embauche|j'ai embauche|j'embauche) (?P<who>[a-z-]+)(?: [a-z-]+)? (?:dans |a |a mon |dans mon |comme )(?:l'|mon )?(?:equipe|salariee?|employee?|planning).*$|^(?P<w2>[a-z-]+) (?:quitte|a quitte|part de|ne fait plus partie de|ne travaille plus(?= (?:ici|chez|avec|pour|dans|au))) .*$|^(?P<w4>[a-z-]+) ne travaille plus$|^(?:retire|enleve|supprime) (?P<w3>[a-z-]+) de (?:l'|mon )equipe$", _team),
    (rf"^(?:est[- ]ce que )?(?P<who>[a-z-]+) (?:est|sera|travaille|bosse|est[- ]elle|est[- ]il)(?: bien)? ?(?:la|presente?|dispo(?:nible)?|au salon|a l'atelier)? ?{DAY}$|^(?:c'est quoi |quels? sont |donne[- ]moi |montre[- ]moi )?(?:les |le )?(?:horaires?|planning) (?:de |d')(?P<w2>[a-z-]+)$", _is_there),
    (rf"^(?:note|retiens|sache|rappelle[- ]toi) (?:bien )?que (?P<who>{NAME}?) (?P<what>(?:veut|prend|boit|mange|a|est|vient|fait|porte|parle|travaille|deteste|adore|aime)\b.+)$", _note_that),
    (r"^qui (?:est[- ]ce qui )?(?:fait|sait faire|peut faire|s'occupe) (?:de |des |du |les |la |le |l'|une? )?(?P<what>[a-z' -]+)$", _who_does),
    (rf"^(?P<who>(?!je\b|on\b|il\b|elle\b){NAME}?) (?P<what>(?:est|a|fait|attend|vient de|n'a|a eu|part|prend|travaille)\b.{{3,}}?)[ ,]+(?:tu )?(?:note|retiens|garde|marque)(?:[- ](?:le|ca|moi ca))?$", _note_that),
    (r"^(?:imprime|imprimer|sors)(?:[- ]moi)? (?:.*\b)?(?:journee|planning|agenda|semaine|rendez[- ]?vous)\b.*$", _print),
    (rf"^(?:au fait |note |attention )?(?P<who>(?!qui\b|je\b|on\b|tu\b|il\b|elle\b|un\b|une\b|le\b|la\b|mon\b|ma\b|mes\b|personne\b|quelqu'un\b|quand\b|combien\b){NAME}?) (?:re)?(?:vient|passe|repasse|revient|veut venir|voudrait venir|veut (?:un (?:rdv|rendez[- ]?vous)|passer|une place)|viendra|passera|arrive|sera la)\b(?! (?:pas|plus)\b)(?P<rest>.*(?:\b{DAY}\b|\bavec (?:sa|son|ses|un|une)\b|\ben retard\b).*)$", _comes),
    (r"^(?:je (?:prends|fais|mets) (?:ma|une) pause|(?:mets|bloque|garde|note)(?:[- ]moi)? (?:ma|une|la) pause(?: dejeuner| midi)?|je (?:mange|dejeune)|pause(?: dejeuner)?)\b.*\d.*$|^je (?:mange|dejeune) a midi.*$", _pause),
    (rf"^(?:mets|bloque|garde|prevois|note|reserve|ferme)(?:[- ]moi)? (?:.*? (?:de |pour (?:le |la |les |l'|mon |ma |mes )?))?(?:le |la |l'|mon |ma |mes |une? )?(?P<what>{OFF}(?: [a-z]+)?)[ ,]+(?:tous les|chaque) (?P<day>{SAME})s?\b.*$", _every),
    (rf"^(?:tous les|chaque) (?P<day>{SAME})s? .*?(?:bloque|mets|garde|prevois|j'ai)(?:[- ]moi)? (?:.*? (?:de |pour (?:le |la |les |l'|mon |ma |mes )?))?(?:le |la |l'|mon |ma |mes |une? )?(?P<what>{OFF})\b.*$", _every),
    (r"^combien (?:est[- ]ce que )?(?:je vais|on va|je devrais|va[- ]t[- ]on) (?:faire|gagner|encaisser|rentrer|toucher)\b.*$|^(?:ca fait |c'est )?combien (?:de chiffre |d'argent |d'euros )?(?:prevus?|attendus?|a encaisser)\b.*$|^(?:quel (?:est|sera) )?(?:mon |le )?(?:chiffre|ca|total)(?: d'affaires?)? (?:prevu|attendu|de demain|de la semaine prochaine)\b.*$", _expected),
    (rf"^(?:fais|cree|prepare|note|vends|offre)?(?:[- ]moi)? ?(?:un |une |le |la )?(?:bon|carte|cheque)s?[- ]cadeaux?\b(?:.*? (?:pour|a|de la part de) (?P<who>{NAME}))?.*$", _voucher),
    (r"^(?P<only>(?:il n'y a que|y'?a que|seule?|uniquement) )?(?P<who>[a-z-]+(?: (?!ne\b|n'|sait\b|fait\b|qui\b|peut\b|s'occupe)[a-z-]+)?) (?:qui )?(?P<no>(?:ne |n')?fait (?:pas|plus)|sait pas faire|ne sait pas faire)?(?(no)|(?:fait|sait faire|peut faire|s'occupe)) (?:aussi )?(?:de |des |du |les |la |le |l')?(?P<what>[a-z' -]+?)(?:[ ,]+(?:mais )?pas (?P<not>[a-z-]+))?(?: (?:maintenant|desormais))?$", _does),
    (r"^(?P<who>[a-z-]+(?: [a-z-]+)?) (?P<how>finit|termine|part|s'en va|doit partir|debauche|commence|arrive|debute|embauche) (?:a |vers |qu'a )\d{1,2} ?h.*$", _leaves),
    (r"^(?:c'est quoi |quel(?:le)? (?:est |jour est )?|c'est quel )?(?:ma |mon |le |la )?(?:meilleure? (?:journee|jour)|jour(?:nee)? (?:le |la )?plus (?:charge|rempli|fort|calme|creux)\w*)(?: de la semaine)?$|^quel jour (?:je |on )?(?:travaille|marche|bosse|a) le (?:plus|mieux).*$", _busiest),
    (rf"^(?P<who>{NAME}?) (?:elle |il )?(?:me |m')?(?:demande|veut savoir|voudrait|aimerait|veut|peut|prefere|souhaite|a demande)(?: .*?)?\b(?:plus (?:tot|tard)|avancer|repousser)\b(?: .*)?$", _earlier),
    (r"^(?:change|modifie|corrige|mets a jour|changer) (?:mon|ma|mes) (?:numero|telephone|tel|portable|adresse|mail|e-?mail|coordonnees|mot de passe)\b.*$", _mine),
    (r"^(?:prends? (?:en )?note|fais[- ]moi penser a|pense[- ]bete|a faire|sur ma liste|ajoute a ma liste|n'oublie pas(?: de)?|il faut que je pense a|faut que je pense a|je dois penser a) ?:? ?(?:de |d'|a )?(?P<what>.{4,})$", _todo),
    (r"^(?:mince |zut )?(?:je n'ai|j'ai|on n'a|on a|il n'y a|il y a|y'?a) (?:presque )?plus (?:de |d')(?P<what>(?!place|creneau|sms|rendez|rdv|client|temps|batterie|reseau|internet)[a-z' -]{3,40})$", _none_left),
    (rf"^(?:c'etait quand|quand|quel jour) (?:est[- ]ce qu(?:e |'))?(?:est (?:venue? )?)?(?P<who>{NAME}?) (?:est |etait )?(?:venue?|passee?|la)(?: (?:pour )?la derniere fois)?$|^(?:c'est quand |c'etait quand |quand (?:est|remonte) )?(?:la )?derniere (?:fois|visite|venue) (?:de |d'|que )(?P<w2>{NAME}?)(?: est (?:venue?|passee?))?$", _last_time),
)


LAST = ((r"^(?P<pre>.{8,}?)[ ,;.]+(?:donc |alors |du coup |tu peux |et )?(?P<verb>decale|deplace|annule|appelle|rappelle|previens|avance|repousse|ajoute|rajoute|mets|dis|ecris)[- ](?:le|la|lui)\b(?P<rest>.*)$", _about_her),)


async def run(auth, p: dict) -> str:
    if p["do"] == "note_rdv":
        await agenda.add_note(UUID(p["id"]), agenda.NoteIn(body=p["note"]), auth)
        return f"/app/agenda?rdv={p['id']}"
    if p["do"] == "battement":
        from . import settings_api
        await settings_api.spacing(settings_api.SpacingIn(minutes=p["minutes"]), auth)
        return "/app/parametres?onglet=prestations"
    if p["do"] == "annuler_serie":
        from . import business
        for i in p["ids"]:
            await business.patch_booking(UUID(i), business.BookingPatch(status="cancelled", notify=False), auth)
        return f"/app/clients?fiche={p['client']}"
    if p["do"] == "refuser":
        await clients.refuse(UUID(p["client"]), clients.RefuseIn(refused=p["refused"]), auth)
        return f"/app/clients?fiche={p['client']}"
    if p["do"] == "effacer_note":
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            old = (await clients._load(conn, p["client"]))["note"] or ""
        gone = set(p["lines"])
        await clients.update(UUID(p["client"]), clients.ClientPatch(note="\n".join(x for x in old.split("\n") if x.strip() not in gone).strip()), auth)
        return f"/app/clients?fiche={p['client']}"
    if p["do"] == "attente":
        from . import waitlist
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            c = await clients._load(conn, p["client"])
        await waitlist.add_known(auth, c, p["note"])
        return "/app/clients"
    from . import settings_api
    for a, b in p["spans"]:
        await settings_api.create_time_off(settings_api.TimeOffIn(resource_id=p["resource_id"], starts_at=a, ends_at=b, reason=p["reason"]), auth)
    return "/app/agenda?jour=" + date.fromisoformat(p["spans"][0][0][:10]).isoformat()


KINDS = ("refuser", "effacer_note", "note_rdv", "fermer_serie", "attente", "annuler_serie", "battement")
