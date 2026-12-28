"""Réponses de l'assistant sans intelligence artificielle : gratuites, à partir des mêmes outils et des mêmes droits.

`understand` lit la demande, ce module choisit l'outil et met en forme. Une action reste une carte à confirmer.
"""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from statistics import median
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from ..config import get_settings
from ..db import fetch_all, tx
from ..deps import Auth
from ..telephony import phone
from . import agenda, assistant_pilot, assistant_site, automations, clients, connect, missions, promotions
from .understand import DAYS, Wish, day_name, plain, understand

EXAMPLES = [("Fais-moi mon brief", "brief"), ("Mes rendez-vous de demain", "demain"), ("Qui attend une réponse ?", "a_traiter"), ("Qui n'est pas revenu ?", "relances"), ("Mes créneaux libres", "creneaux")]


def _h(hhmm: str) -> str:
    return f"{int(hhmm[:2])}h{hhmm[3:] if hhmm[3:] != '00' else ''}"


def _reply(text: str, rows: list[dict] | None = None, actions: list[dict] | None = None, ask: list[str] | None = None) -> dict:
    return {"text": text, "rows": rows or [], "actions": actions or [], "suggestions": ask or []}


def _client_row(c: dict) -> dict:
    last = datetime.fromisoformat(c["last_visit"]) if c.get("last_visit") else None
    return {"title": clients.fullname(c), "sub": f"Dernière visite le {last:%d/%m/%Y}" if last else "Pas encore venu", "href": f"/app/clients?fiche={c['key']}"}


async def _who(auth: Auth, names: list[str], client_id: str | None) -> tuple[dict | None, dict | None]:
    """Le client désigné, ou la réponse à donner s'il n'est pas identifié avec certitude."""
    if names:
        found: dict[str, dict] | None = None
        for w in names[:3]:
            hits = {c["key"]: c for c in (await clients.list_clients(w, "tous", 60, 0, False, auth))["clients"]}
            found = hits if found is None else {k: c for k, c in found.items() if k in hits}
        found = found or {}
        if client_id in found:
            return found[client_id], None
        if len(found) == 1:
            return next(iter(found.values())), None
        who = " ".join(names)
        if found:
            return None, _reply(f"J'ai {len(found)} clients pour « {who} ». Ouvrez la bonne fiche, puis redemandez-le-moi depuis cette fiche.", [_client_row(c) for c in list(found.values())[:8]])
        return None, _reply(f"Je n'ai pas trouvé de client « {who} ». Vérifiez l'orthographe, ou ajoutez-le dans Clients.")
    if client_id:
        d = await clients.client_detail(client_id, auth)
        return {**{k: d[k] for k in ("key", "first_name", "last_name", "email", "phone", "last_visit", "next_visit", "visits")}}, None
    return None, _reply("Pour quel client ? Écrivez son nom, ou ouvrez sa fiche et demandez-le-moi de là.")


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
        for day in (today, today + timedelta(days=1)):
            hits = [b for b in (await tools.day_bookings(auth, t, day.isoformat()))["rendez_vous"] if b["heure"] == f"{w.said_at:%H:%M}" and b["statut"] == "confirmed"]
            if len(hits) > 1:
                return None, _reply(f"Il y a {len(hits)} rendez-vous à {w.said_at:%H:%M}. Lequel ? Dites son prénom.", [{"title": f"{b['heure']} {b['client']}", "sub": f"{b['prestation']}, avec {b['avec']}", "href": f"/app/agenda?rdv={b['id']}"} for b in hits])
            if hits:
                return await tools._booking(auth, hits[0]["id"]), None
        return None, _reply(f"Je ne vois pas de rendez-vous à {w.said_at:%H:%M}, ni aujourd'hui ni demain.")
    if ctx.get("booking_id"):
        return await tools._booking(auth, ctx["booking_id"]), None
    b = await _next_booking(auth, c["key"]) if c else None
    return (await tools._booking(auth, b["id"]), None) if b else (None, _reply(f"{c['first_name']} n'a pas de rendez-vous à venir." if c else "Quel rendez-vous ? Dites le prénom, ou par exemple « celui de 15h »."))


async def _offer_times(auth: Auth, t: dict, service: dict, day: date, near: time, person: str | None, ctx: dict, what: str) -> dict:
    """Deux ou trois heures libres ce jour-là, pour choisir de vive voix."""
    found = await _slots(auth, service["id"], day, 1, person)
    hours = [h["time"] for h in found[0]["slots"]] if found else []
    if not hours:
        return {**_reply(f"Rien de libre {day_name(day)}. Un autre jour ?", ask=["Mes créneaux libres"]), "context": {**ctx, "day": None, "times": []}}
    close = sorted(hours, key=lambda h: abs(int(h[:2]) * 60 + int(h[3:]) - near.hour * 60 - near.minute))
    pick = [close[0]]
    for h in close:
        if len(pick) < 3 and all(abs((int(h[:2]) - int(p[:2])) * 60 + int(h[3:]) - int(p[3:])) >= 90 for p in pick):
            pick.append(h)
    pick.sort()
    said = " ou ".join([", ".join(pick[:-1]), pick[-1]]) if len(pick) > 1 else pick[0]
    return {**_reply(f"{day_name(day).capitalize()}, je vous propose {said} pour {what}.", ask=[_h(h) for h in pick]), "context": {**ctx, "day": day.isoformat(), "times": pick}}


async def _pick_service(auth: Auth, t: dict, raw: str, key: str | None, known: dict) -> dict | None:
    words = set(plain(raw).split())
    scored = [(len([w for w in plain(s["nom"]).replace("(", " ").replace(")", " ").replace(",", " ").split() if len(w) > 2 and w in words]), s) for s in known["prestations"]]
    best = max(scored, key=lambda x: x[0], default=(0, None))
    if best[0]:
        return best[1]
    if key:   # à défaut, ce que ce client prend d'habitude
        last = next((b["service"] for b in (await clients.client_detail(key, auth))["bookings"] if b["status"] in ("confirmed", "completed")), None)
        if s := next((s for s in known["prestations"] if s["nom"] == last), None):
            return s
    return known["prestations"][0] if known["prestations"] else None


async def _slots(auth: Auth, service_id: str, start: date, days: int, person: str | None = None) -> list[dict]:
    d = await agenda.slots(UUID(service_id), start, days, UUID(person) if person else None, False, None, auth)
    return [x for x in d["days"] if x["slots"]]


async def _find_start(auth: Auth, t: dict, service: dict, day: date, at: time, people: list[dict]) -> tuple[str | None, str | None, list[str]]:
    """Début exact et personne disponible ; sinon les heures libres ce jour-là."""
    hours: set[str] = set()
    for p in people:
        for x in await _slots(auth, service["id"], day, 1, p["id"]):
            for s in x["slots"]:
                if s["time"] == f"{at:%H:%M}":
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


async def _day(auth: Auth, t: dict, tools, d: date, label: str) -> dict:
    rows = (await tools.day_bookings(auth, t, d.isoformat()))["rendez_vous"]
    word = label or day_name(d)
    return _reply(f"{len(rows)} rendez-vous {word}." if rows else f"Aucun rendez-vous {word}.",
                  [{"title": f"{r['heure']} {r['client']}", "sub": f"{r['prestation']}, avec {r['avec']}", "href": f"/app/agenda?rdv={r['id']}"} for r in rows])


async def client_card(auth: Auth, key: str) -> dict:
    """Ce qu'il faut savoir avant d'accueillir ou d'appeler ce client."""
    d = await clients.client_detail(key, auth)
    done = sorted(datetime.fromisoformat(b["starts_at"]) for b in d["bookings"] if b["status"] in ("confirmed", "completed") and datetime.fromisoformat(b["starts_at"]) < datetime.now(timezone.utc))
    name = d["first_name"]
    if not done:
        text = f"{clients.fullname(d)} n'est pas encore venu."
    else:
        last = next((b for b in d["bookings"] if datetime.fromisoformat(b["starts_at"]) == done[-1]), None)
        text = f"{clients.fullname(d)} : {len(done)} visite{'s' if len(done) > 1 else ''}, la dernière le {done[-1]:%d/%m/%Y}" + (f" ({last['service']})." if last else ".")
    rows = []
    if d["next_visit"]:
        rows.append({"title": f"Prochain rendez-vous le {datetime.fromisoformat(d['next_visit']):%d/%m/%Y}", "sub": "", "href": None})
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
    text = body or (f"Bonjour {c['first_name']}, cela fait un moment ! Un créneau vous attend chez {t['name']} : {get_settings().public_base_url}/r/{t['slug']}" if not c.get("next_visit")
                    else f"Bonjour {c['first_name']}, un petit mot de {t['name']} avant votre prochain rendez-vous. À bientôt !")
    return _card(await tools.prepare_message(auth, t, c["key"], channel, text), "Voici ce que je propose. Relisez, puis confirmez. Pour changer le texte, écrivez par exemple « Écris à "
                 f"{c['first_name']} : votre texte ».")


async def propose_slots(auth: Auth, t: dict, tools, c: dict | None, raw: str = "", start: date | None = None) -> dict:
    known = await tools.services(auth, t)
    s = await _pick_service(auth, t, raw, c["key"] if c else None, known)
    if not s:
        return _reply("Ajoutez une prestation pour voir vos créneaux libres.")
    first = start or datetime.now(ZoneInfo(t["timezone"])).date()
    days = await _slots(auth, s["id"], first, 1 if start else 7)
    if not days:
        return _reply(f"Aucun créneau libre pour « {s['nom']} » {'ce jour-là' if start else 'sur les 7 prochains jours'}.")
    link = f"&client={c['key']}" if c else ""
    tip = f" Pour réserver, écrivez « Mets {c['first_name']} {DAYS[date.fromisoformat(days[0]['date']).weekday()]} {days[0]['slots'][0]['time'].replace(':', 'h')} »." if c else ""
    return _reply(f"Créneaux libres pour « {s['nom']} » {day_name(first) if start else 'sur 7 jours'}.{tip}",
                  [{"title": day_name(date.fromisoformat(x["date"])).capitalize(), "sub": f"{len(x['slots'])} créneaux, dont {', '.join(h['time'] for h in x['slots'][:5])}",
                    "href": f"/app/agenda?nouveau=1{link}" if c else f"/app/agenda?jour={x['date']}"} for x in days])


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


def _follow(w: Wish, ctx: dict) -> bool:
    """« 10 h », « plutôt jeudi », « le premier » : la suite de la question que Veanio vient de poser."""
    return bool(ctx.get("intent")) and w.kind in ("jour", "inconnu", "libres") and not w.names and bool(w.at or w.rank is not None or (w.day and w.day == w.until))


async def answer(auth: Auth, t: dict, tools, raw: str, client_id: str | None = None, ctx: dict | None = None, solo: bool = False) -> dict:
    """`solo` : un morceau d'une demande plus grande, ni mission ni automatisation. `ctx` : de quoi on parlait (client, rendez-vous, question posée). Il ne donne aucun droit : tout est relu dans l'entreprise courante."""
    today, ctx = datetime.now(ZoneInfo(t["timezone"])).date(), ctx or {}
    known = await tools.services(auth, t)
    w = understand(raw, today, [s["nom"] for s in known["prestations"]])
    if ctx.get("intent") == "idees":   # « On regarde ? »
        if re.match(r"(oui|ouais|ok|d'accord|vas[- ]y|montre|allez|volontiers|dis[- ]moi)\b", plain(raw)):
            w.kind = "idees"
        elif re.match(r"(non|pas maintenant|plus tard)\b", plain(raw)):
            return _reply("Très bien, je les garde pour plus tard.")
        ctx = {}
    site = assistant_site.recognise(raw)
    if ctx.get("intent") == "site":   # il manquait une date, un prix, une heure : la réponse complète la phrase
        if not site and ctx.get("said") and w.kind in ("jour", "inconnu", "libres", "client", "chiffres"):
            site, w.kind = assistant_site.recognise(assistant_site.complete(ctx["said"], raw)), "inconnu"
        ctx = {k: v for k, v in ctx.items() if k == "client_id"}
    if not solo and not ctx.get("intent") and (more := await larger(auth, t, tools, raw, client_id)):
        return more
    if site and (w.kind not in assistant_pilot.KINDS or site[0] == "aide"):
        return await assistant_site.answer(auth, t, tools, site, today, client_id or ctx.get("client_id"))
    if _follow(w, ctx):
        times = [time.fromisoformat(x) for x in ctx.get("times") or []]
        if w.at is None and w.rank is not None and times:
            w.at = times[w.rank if w.rank < len(times) else -1]
        w.kind, w.day = ctx["intent"], w.day if w.day and w.day == w.until else date.fromisoformat(ctx["day"]) if ctx.get("day") else None
        w.until = w.day
        client_id = client_id or ctx.get("client_id")
    elif not w.names and w.kind in ("rdv", "deplacer", "annuler", "ecrire", "client") and not w.said_at:
        client_id = client_id or ctx.get("client_id")   # « annule-le », « écris-lui » : la personne dont on vient de parler
        ctx = {k: v for k, v in ctx.items() if k == "booking_id" and w.kind in ("deplacer", "annuler")}
    else:
        ctx = {}
    staff = [p for p in known["equipe"] if plain(p["nom"].split()[0]) in {plain(n) for n in w.names}] if w.kind in ("rdv", "libres", "deplacer") else []
    if staff and (len(w.names) > 1 or client_id or w.kind == "libres"):   # « avec Sarah » désigne la personne, pas le client
        w.names = [n for n in w.names if plain(n) not in {plain(x) for p in staff for x in p["nom"].split()}]
    else:
        staff = []
    try:
        if w.kind in assistant_pilot.KINDS:
            return await assistant_pilot.answer(auth, t, tools, w, today)
        return await _answer(auth, t, tools, raw, client_id, w, known, staff, today, ctx)
    except HTTPException as exc:
        return _reply(exc.detail.get("message", "Action impossible.") if isinstance(exc.detail, dict) else "Action impossible.")


async def _answer(auth: Auth, t: dict, tools, raw: str, client_id: str | None, w: Wish, known: dict, staff: list[dict], today: date, ctx: dict) -> dict:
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
            return _reply(f"{p['rendez_vous']} rendez-vous {w.label}.", [{"title": day_name(k).capitalize(), "sub": f"{n} rendez-vous", "href": f"/app/agenda?jour={k}"} for k, n in sorted(by.items())])
        return await _day(auth, t, tools, d, w.label or "aujourd'hui")
    if w.kind == "repondre":
        return {**_reply(""), **await tools.quick_answer(auth, t, "a_traiter")}
    if w.kind == "relances":
        return {**_reply("", ask=["Prépare un message pour ces clients"]), **await tools.quick_answer(auth, t, "relances", w.away)}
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
        p, size = await _period(auth, t, a, b), (b - a).days + 1
        if w.kind == "annulations":
            rows = [r for r in p["rows"] if r["status"] == "cancelled"]
            return _reply(f"{len(rows)} rendez-vous annulé{'s' if len(rows) > 1 else ''} {label}." if rows else f"Aucune annulation {label}.",
                          [{"title": f"{r['starts_at'].astimezone(ZoneInfo(t['timezone'])):%d/%m à %H:%M}, {tools._short(r['first_name'], r['last_name'])}", "sub": r["service"], "href": f"/app/agenda?rdv={r['id']}"} for r in rows[:12]])
        before = await _period(auth, t, a - timedelta(days=size), a - timedelta(days=1))
        names = (("rendez_vous", "Rendez-vous"), ("annulations", "Annulations"), ("absences", "Absences"), ("nouveaux", "Nouveaux clients"))
        rows = [{"title": f"{lbl} : {p[k]}", "sub": f"{before[k]} sur la période d'avant", "href": None} for k, lbl in names]
        rows.append({"title": f"Prix affichés des rendez-vous honorés : {_euros(p['valeur'])}", "sub": f"{_euros(before['valeur'])} sur la période d'avant. Ce ne sont pas les encaissements", "href": None})
        return _reply(f"Vos chiffres {label}, comparés à la même durée juste avant.", rows)

    c, problem = (None, None)
    aimed = w.kind in ("deplacer", "annuler") and (w.said_at or ctx.get("booking_id"))   # le rendez-vous est déjà désigné
    if not aimed and (w.kind in ("rdv", "deplacer", "annuler", "ecrire", "client") or (w.kind == "libres" and (w.names or client_id))):
        c, problem = await _who(auth, w.names, client_id)
        if problem and w.kind != "libres":
            if w.kind == "client":
                problem["suggestions"] = [x for x, _ in EXAMPLES]
            return problem
    if w.kind == "client":
        return {**await client_card(auth, c["key"]), "context": {"client_id": c["key"]}}
    if w.kind == "ecrire":
        return {**await write_to(auth, t, tools, c, w.text, w.channel), "context": {"client_id": c["key"]}}
    if w.kind == "libres":
        out = await propose_slots(auth, t, tools, c, raw, w.day if w.day and w.day == w.until and w.day >= today else None)
        return {**out, "context": {"intent": "rdv", "client_id": c["key"], "day": w.day.isoformat() if w.day and w.day == w.until else None}} if c else out
    if w.kind in ("annuler", "deplacer"):
        b, problem = await _that_one(auth, t, tools, w, c, ctx, today)
        if problem:
            return problem
        here = {"booking_id": str(b["id"]), "client_id": (b.get("client") or {}).get("key") or (c["key"] if c else None)}
        if w.kind == "annuler":
            return _card(await tools.prepare_cancel(auth, t, str(b["id"])), "Voici ce que je propose. Rien n'est annulé tant que vous ne confirmez pas.", **here)
        name, tz = b["first_name"] or "ce client", ZoneInfo(t["timezone"])
        if not w.day or w.day != w.until:
            return {**_reply(f"À quel jour et quelle heure déplacer {name} ?", ask=["Demain"]), "context": {**here, "intent": "deplacer"}}
        if not w.at:
            return await _offer_times(auth, t, {"id": str(b["service_id"])}, w.day, b["starts_at"].astimezone(tz).time(), str(b["resource_id"]), {**here, "intent": "deplacer"}, name)
        start = datetime.combine(w.day, w.at, tz)
        return _card(await tools.prepare_move(auth, t, str(b["id"]), start.isoformat()), "Voici ce que je propose. La place sera vérifiée quand vous confirmerez.", **here)
    if w.kind == "rdv":
        s = next((x for x in known["prestations"] if x["id"] == ctx.get("service_id")), None) or await _pick_service(auth, t, raw, c["key"], known)
        if not s:
            return _reply("Ajoutez d'abord une prestation dans Paramètres.")
        here = {"intent": "rdv", "client_id": c["key"], "service_id": s["id"]}
        if w.day and w.day == w.until and w.day >= today and not w.at:
            return await _offer_times(auth, t, s, w.day, time(10), staff[0]["id"] if staff else None, here, f"{c['first_name']}, « {s['nom']} »")
        if not w.day or w.day != w.until or not w.at:
            out = await propose_slots(auth, t, tools, c, raw)
            return {**out, "text": f"Il me manque {'l’heure' if w.day and w.day == w.until else 'le jour et l’heure'}. {out['text']}", "context": here}
        start, person, near = await _find_start(auth, t, s, w.day, w.at, staff or known["equipe"])
        if not start:
            return {**_reply(f"{day_name(w.day).capitalize()} à {w.at:%H:%M}, « {s['nom']} » n'est pas possible." + (f" Heures libres les plus proches : {', '.join(near)}." if near else " Aucune heure libre ce jour-là."), ask=[_h(h) for h in near[:3]]),
                    "context": {**here, "day": w.day.isoformat(), "times": near[:3]}}
        return _card(await tools.prepare_booking(auth, t, s["id"], person, start, c["key"]), "Voici ce que je propose. Rien n'est réservé tant que vous ne confirmez pas.", client_id=c["key"])
    page = assistant_site.nearest(raw)
    return _reply("Je ne sais pas encore faire cela en parlant. Vous le trouverez ici." if page else "Je n'ai pas compris cette demande. Dites-la autrement, ou demandez-moi « Que sais-tu faire ? ».", [page] if page else None, ask=["Que sais-tu faire ?", *[x for x, _ in EXAMPLES[:3]]])
