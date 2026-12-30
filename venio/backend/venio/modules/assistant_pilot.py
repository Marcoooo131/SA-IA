"""Ce que Veanio sait faire de plus quand on lui parle : organiser la journée, remplir un créneau, appeler, tâches, mémoire, journal.

Mêmes principes que `assistant_local` : aucune intelligence artificielle, les données de l'entreprise, et une carte à confirmer avant tout envoi.
"""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from ..db import fetch_all, fetch_one, tx
from ..deps import Auth
from ..errors import api_error
from ..telephony import phone
from ..words import chez
from . import agenda, autonomy, clients, inbox, lots
from .understand import Wish, day_name, plain, understand, without_when

KINDS = ("organiser", "remplir", "appeler", "idees", "journal", "pause", "tache", "taches", "tache_faite", "retenir", "memoire", "oublier")
SMALL = {"le", "la", "les", "de", "du", "des", "un", "une", "que", "qu", "je", "j", "l", "d", "a", "au", "aux", "mon", "ma", "mes", "sur", "pour", "et", "en", "ne", "pas", "ce", "avais", "ai", "concernant", "propos", "tout", "sais", "decide", "dit", "note"}


def _reply(text: str, rows: list[dict] | None = None, actions: list[dict] | None = None, ask: list[str] | None = None, **more) -> dict:
    return {"text": text, "rows": rows or [], "actions": actions or [], "suggestions": ask or [], **more}


def _row(title: str, sub: str = "", href: str | None = None) -> dict:
    return {"title": title, "sub": sub, "href": href}


def _s(n: int) -> str:
    return "s" if n > 1 else ""


def _action(c: dict) -> dict:
    return {"id": c["id"], "summary": c["action"], "path": f"pilot/initiatives/{c['id']}"}


def words(text: str) -> set[str]:
    return {w.strip("'") for w in plain(text).replace("'", " ").replace("-", " ").split() if len(w) > 2 and w not in SMALL}


async def answer(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if w.kind not in ("organiser", "appeler") and not await lots.ready51(conn):
            raise api_error(503, "migration_missing", "Cette fonction sera disponible dans quelques minutes (mise à jour en cours).")
    return await {"organiser": organise, "remplir": fill, "appeler": call, "idees": ideas, "journal": log, "pause": pause, "tache": new_task, "taches": list_tasks, "tache_faite": finish,
                  "retenir": retain, "memoire": recall, "oublier": forget}[w.kind](auth, t, tools, w, today)


# ----------------------------------------------------------------------------- la journée

async def _free(auth: Auth, t: dict, day: date, now: datetime) -> tuple[list[dict], list[tuple[datetime, datetime]]]:
    """Rendez-vous du jour, et temps libres d'au moins 30 minutes de la personne (ou de la seule personne de l'agenda)."""
    tz = ZoneInfo(t["timezone"])
    data = await agenda.agenda(day, day, auth)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        mine = await fetch_one(conn, "SELECT id FROM resource WHERE is_active AND user_id = :u LIMIT 1", u=auth.user_id)
    active = [r for r in data["resources"] if r["is_active"]]
    me = next((r for r in active if mine and str(r["id"]) == str(mine["id"])), None) or (active[0] if len(active) == 1 else None)
    rows = [b for b in data["bookings"] if b["status"] == "confirmed"]
    if not me or day.isoformat() in data["holidays"]:
        return rows, []

    def at(hhmm: str) -> datetime:
        return datetime.combine(day, time.fromisoformat(hhmm), tz)
    open_ = [(at(x["start"]), at(x["end"])) for x in me["special"] if x["day"] == day.isoformat()] or [(at(x["start"]), at(x["end"])) for x in me["rules"] if x["weekday"] == day.isoweekday()]
    def local(v) -> datetime:
        return (datetime.fromisoformat(v) if isinstance(v, str) else v).astimezone(tz)
    busy = sorted([(local(b["starts_at"]), local(b["ends_at"])) for b in rows if b.get("external") or str(b["resource_id"]) == str(me["id"])]
                  + [(local(o["starts_at"]), local(o["ends_at"])) for o in data["time_off"] if not o["resource_id"] or str(o["resource_id"]) == str(me["id"])])
    first = now.astimezone(tz).replace(second=0, microsecond=0)
    first += timedelta(minutes=-first.minute % 15)   # on repart au quart d'heure
    gaps = []
    for a, b in sorted(open_):
        cur = max(a, first)
        for x, y in [*busy, (b, b)]:
            if y <= cur and x < b:
                continue
            if min(x, b) - cur >= timedelta(minutes=30):
                gaps.append((cur, min(x, b)))
            cur = max(cur, y)
            if cur >= b:
                break
    return rows, gaps


async def organise(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    tz, now = ZoneInfo(t["timezone"]), datetime.now(timezone.utc)
    if "semaine" in plain(w.text):
        return await _week(auth, t, tools, w, today)
    day = w.day if w.day and w.day == w.until and w.day >= today else today
    label = "aujourd'hui" if day == today else "demain" if day == today + timedelta(days=1) else day_name(day)
    booked, gaps = await _free(auth, t, day, now if day == today else datetime.combine(day, time(0), tz))
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ready, cards, todo = await lots.ready51(conn), [], []
        if ready:
            await autonomy.scan(conn, t)
            cards, todo = [c for c in await autonomy.open_cards(conn, auth, t) if c["action"] and not c["alone"]], [x for x in await autonomy.tasks(conn, auth, day) if not x["done"]]
        wait = (await inbox.list_items("a_traiter", None, auth))["counts"]["a_traiter"]
    left = [b for b in booked if b["ends_at"] > now or day > today]
    line = [(b["starts_at"].astimezone(tz), _row(f"{b['starts_at'].astimezone(tz):%H:%M} {tools._short(b['first_name'], b['last_name'])}", f"{b['service_name']}, avec {b['resource_name']}", None if b.get("external") else f"/app/agenda?rdv={b['id']}")) for b in left]
    room, placed, over = [[a, b] for a, b in gaps], 0, []
    for x in sorted(todo, key=lambda x: (x["due_at"] is None, not x["urgent"])):   # heure imposée d'abord, puis urgent
        if x["due_at"]:
            line.append((datetime.combine(day, time.fromisoformat(x["due_at"]), tz), _row(f"{x['due_at']} {x['title']}", "Tâche, à cette heure")))
            placed += 1
        elif free := next((g for g in room if g[1] - g[0] >= timedelta(minutes=30)), None):
            line.append((free[0], _row(f"{free[0]:%H:%M} {x['title']}", "Tâche placée dans un temps libre" + (", urgente" if x["urgent"] else ""))))
            free[0] += timedelta(minutes=30)
            placed += 1
        else:
            over.append(x["title"])
    rest = [g for g in room if g[1] - g[0] >= timedelta(minutes=30)]
    line += [(a, _row(f"{a:%H:%M} Libre jusqu'à {b:%H:%M}", "", f"/app/agenda?nouveau=1&jour={day}")) for a, b in rest[:3]]
    rows = [r for _, r in sorted(line, key=lambda x: x[0])]
    if wait:
        rows.append(_row(f"{wait} conversation{_s(wait)} à traiter", "Messages et appels", "/app/messages"))
    if over:
        rows.append(_row(f"Sans place : {', '.join(over[:3])}", "La journée est pleine. Voulez-vous les remettre à demain ?"))
    n = len(left)
    said = [f"{n} rendez-vous {label}" + (f", de {left[0]['starts_at'].astimezone(tz):%H:%M} à {max(b['ends_at'] for b in left).astimezone(tz):%H:%M}." if n else ".") if n else f"Aucun rendez-vous {label}."]
    if placed:
        said.append(f"{f"J'ai placé vos {placed} tâches" if placed > 1 else "J'ai placé votre tâche"} dans la journée.")
    elif rest:
        said.append(f"Vous êtes libre de {rest[0][0]:%H:%M} à {rest[0][1]:%H:%M}.")
    if cards:
        k = len(cards)
        said.append(f"J'ai aussi {'une chose' if k == 1 else f'{k} choses'} à vous proposer. On regarde ?")
    return _reply(" ".join(said), rows, ask=["Oui, montre-moi", "Mes tâches"] if cards else ["Qui attend une réponse ?", "Mes tâches"], speech=" ".join(said), context={"intent": "idees"} if cards else {})


async def _week(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    """La charge de chaque jour, le plus libre et le plus chargé. Rien n'est déplacé : c'est à la personne d'en décider."""
    tz, start = ZoneInfo(t["timezone"]), max(today, w.day or today)
    days = [start + timedelta(days=i) for i in range(7 - start.weekday() if w.day else 7)]
    booked = [b for b in (await agenda.agenda(days[0], days[-1], auth))["bookings"] if b["status"] == "confirmed"]
    load = {d: [b for b in booked if b["starts_at"].astimezone(tz).date() == d] for d in days}
    rows = [_row(f"{day_name(d).capitalize()} : {len(b)} rendez-vous", f"de {b[0]['starts_at'].astimezone(tz):%H:%M} à {max(x['ends_at'] for x in b).astimezone(tz):%H:%M}", f"/app/agenda?jour={d}") for d, b in load.items() if b]
    if not rows:
        return _reply("Aucun rendez-vous sur ces jours. Partagez votre lien de réservation, ou demandez-moi de relancer des clients.", ask=["Qui n'est pas revenu ?"])
    top = max(load, key=lambda d: len(load[d]))
    calm = [d for d in days if not load[d] and d.isoweekday() < 7]
    text = f"{len(booked)} rendez-vous. Le jour le plus chargé est {day_name(top)}, avec {len(load[top])}." + (f" Rien {day_name(calm[0])} : regroupez-y l'administratif, ou proposez ces créneaux." if calm else "")
    return _reply(text, rows, ask=[f"Organise ma journée de {day_name(top).split(' ')[0]}", "Mes créneaux libres"])


async def fill(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    """« Trouve quelqu'un pour ce créneau » : un créneau libéré, ou celui que la personne indique."""
    tz, now = ZoneInfo(t["timezone"]), datetime.now(timezone.utc)
    start = datetime.combine(w.day, w.at, tz) if w.day and w.at and w.day == w.until else None
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        for f in await autonomy._freed(conn, t, now):
            await autonomy._add(conn, t["id"], "creneau", f)
        rows = [r for r in await fetch_all(conn, "SELECT * FROM veanio_initiative WHERE kind = 'creneau' AND status IN ('open', 'dismissed') AND expires_at > now() ORDER BY (payload->'slot'->>'start')")
                if autonomy.doable(r) and (not start or datetime.fromisoformat(r["payload"]["slot"]["start"]) == start) and (not w.day or datetime.fromisoformat(r["payload"]["slot"]["start"]).astimezone(tz).date() == w.day)]
        if rows:
            await fetch_all(conn, "UPDATE veanio_initiative SET status = 'open', decided_at = NULL, decided_by = NULL WHERE id = :i RETURNING id", i=rows[0]["id"])
    if not rows and start:
        if start < now + timedelta(hours=1):
            return _reply("Ce créneau est passé, ou trop proche pour prévenir quelqu'un.")
        known = await tools.services(auth, t)
        if not known["prestations"]:
            return _reply("Ajoutez d'abord une prestation dans Paramètres.")
        from .assistant_local import _find_start
        begin, person, near = await _find_start(auth, t, known["prestations"][0], w.day, w.at, known["equipe"])
        if not begin:
            return _reply(f"{day_name(w.day).capitalize()} à {w.at:%H:%M}, ce n'est pas un créneau libre." + (f" Les plus proches : {', '.join(near)}." if near else ""))
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            found = await autonomy.candidates(conn, t, known["prestations"][0]["id"], f"une place est libre {chez(t['name'])} le {autonomy._when(start, t['timezone'])}. Si elle vous intéresse, réservez ici :")
            if found:
                end = start + timedelta(minutes=known["prestations"][0]["duree_min"])
                row = await autonomy._add(conn, t["id"], "creneau", {"subject": f"{person}:{start.isoformat()}:demande", "expires_at": start - timedelta(hours=1), "client_ids": [m["client_id"] for m in found],
                                          "title": f"Créneau à remplir {autonomy._when(start, t['timezone'])}.", "why": "À votre demande.", "payload": {"asked": True, "messages": found, "slot": {"resource_id": person, "start": start.isoformat(), "end": end.isoformat()}}})
                rows = [row] if row else []
                if not row:
                    return _reply("J'ai déjà proposé ce créneau. Demandez-moi « Qu'as-tu fait ? » pour voir le résultat.", ask=["Qu'as-tu fait ?"])
    if not rows:
        if start:
            return _reply("Je n'ai personne à qui le proposer : il me faut des clients déjà venus, sans rendez-vous prévu, avec une adresse e-mail et qui n'ont pas refusé vos messages.")
        return _reply("Je ne vois pas de créneau libéré à proposer. Dites-moi lequel, par exemple « Remplis jeudi 14h ».", ask=["Mes créneaux libres"])
    i, who = rows[0], [m["name"] for m in rows[0]["payload"]["messages"]]
    return _reply(f"J'ai trouvé {len(who)} client{_s(len(who))} pour {autonomy._when(datetime.fromisoformat(i['payload']['slot']['start']), t['timezone'])}.", actions=[{"id": str(i["id"]), "summary": autonomy.summary(i), "path": f"pilot/initiatives/{i['id']}"}])


async def call(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    """Prépare l'appel : la personne touche le numéro, son téléphone le compose. Veanio ne téléphone pas."""
    from .assistant_local import _who
    asked = plain(w.text)
    if w.names:
        c, problem = await _who(auth, w.names, None)
        if problem:
            return problem
        n = phone.normalize(c["phone"]) if c.get("phone") else None
        return _reply(f"Touchez pour appeler {clients.fullname(c)}." if n else f"Il n'y a pas de numéro sur la fiche de {clients.fullname(c)}.", [{**_row(clients.fullname(c), phone.display(n), f"tel:{n}")}] if n else [_row(clients.fullname(c), "Ajouter un numéro", f"/app/clients?fiche={c['key']}")],
                      context={"client_id": c["key"]})
    items = [i for i in (await inbox.list_items("a_traiter", None, auth))["items"] if i["phone"]]
    limit = next((n for word, n in (("trois", 3), ("3", 3), ("deux", 2), ("2", 2), ("cinq", 5), ("5", 5)) if word in asked.split()), 5)
    note = " Vos devis envoyés sont dans la page Devis. Voici les dernières personnes qui attendent une réponse." if "devis" in asked else ""
    rows = [_row(i["name"], f"{i['title']}, {i['display']}", f"tel:{phone.normalize(i['phone']) or i['phone']}") for i in items[:limit]]
    return _reply((f"{len(rows)} personne{_s(len(rows))} à rappeler. Touchez un nom pour lancer l'appel." if rows else "Personne n'attend votre appel.") + note, rows)


# ----------------------------------------------------------------------------- initiatives

async def ideas(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        t = await autonomy._tenant(conn, auth.tenant_id)
        await autonomy.scan(conn, t)
        paused, cards = autonomy.policy(t["settings"])["pause"], await autonomy.open_cards(conn, auth, t)
    if paused:
        return _reply("Je suis en pause : je n'observe rien pour le moment. Vous pouvez me relancer dans « Autonomie et mémoire ».", [_row("Autonomie et mémoire", "Relancer Veanio", "/app/assistant?reglages=1")])
    if not cards:
        return _reply("Rien à signaler pour l'instant. Tout est à jour.", ask=["Organise ma journée", "Qui n'est pas revenu ?"])
    n, ready = len(cards), [c for c in cards if c["action"] and not c["alone"]][:3]   # à décider une par une ; le reste est à savoir
    text = f"J'ai remarqué {'une chose' if n == 1 else f'{n} choses'}."
    rows = [_row(c["title"], c["why"], f"tel:{c['tel']}" if c["tel"] else c["href"]) for c in cards if c not in ready][:6]
    return _reply(text, rows, [_action(c) for c in ready], speech=text if ready else " ".join([text, *[r["title"] for r in rows[:3]]]))


async def log(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = [r for r in await autonomy.journal(conn, auth, 12) if r["at"]]
    tz = ZoneInfo(t["timezone"])
    if not rows:
        return _reply("Je n'ai encore rien fait pour vous : je prépare, et j'attends votre accord.", ask=["As-tu des idées ?"])
    alone = sum(r["auto"] for r in rows)
    return _reply(("Voici ma dernière action" if len(rows) == 1 else f"Voici mes {len(rows)} dernières actions") + (f", dont {alone} faite{_s(alone)} seul." if alone else "', avec votre accord."),
                  [_row(r["result"] or r["title"], f"{r['at'].astimezone(tz):%d/%m à %H:%M}, {'annulé ensuite' if r['status'] == 'undone' else 'pas abouti' if r['status'] == 'failed' else 'fait seul' if r['auto'] else 'avec votre accord'}") for r in rows])


async def pause(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    await autonomy._save(auth, {"pause": True})
    return _reply("C'est arrêté : je n'observe plus rien et je ne fais plus rien seul. Vos rappels et SMS d'appels manqués habituels continuent.", [_row("Autonomie et mémoire", "Me relancer quand vous voulez", "/app/assistant?reglages=1")])


# ----------------------------------------------------------------------------- tâches

def _due(x: dict, today: date) -> str:
    if not x["due_on"]:
        return "Sans date"
    d = date.fromisoformat(x["due_on"])
    word = "Aujourd'hui" if d == today else "Demain" if d == today + timedelta(days=1) else f"En retard, prévue le {d:%d/%m}" if d < today else day_name(d).capitalize()
    return word + (f" à {x['due_at']}" if x["due_at"] else "")


async def new_task(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    title, day, at = without_when(w.text), w.day if w.day and w.day >= today else today if w.at else None, w.at
    if w.delay:   # « dans 2 heures »
        due = datetime.now(ZoneInfo(t["timezone"])) + timedelta(minutes=w.delay)
        day, at = due.date(), due.time().replace(second=0, microsecond=0)
    if len(title) < 2:
        return _reply("Quelle tâche dois-je noter ? Dites par exemple « Rappelle-moi de commander du shampoing demain ».")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        x = await autonomy.add_task(conn, auth, title, day, at, w.urgent)
    inner = understand(w.text, today)
    if inner.kind == "rdv" and inner.names and inner.day:   # « N'oublie pas de mettre Nora jeudi à 14h » : une tâche ne réserve rien, il faut le dire
        return _reply("C'est noté comme une tâche pour vous. Rien n'est réservé dans l'agenda : pour le faire maintenant, touchez ci-dessous.", [_row(x["title"], _due(x, today), "/app/assistant")], ask=[re.sub(r"(?i)^mettre\b", "mets", w.text).capitalize() if w.text.islower() else "Mets" + w.text[6:] if w.text.lower().startswith("mettre") else w.text])
    return _reply(f"C'est noté : {x['title']}.", [_row(x["title"], _due(x, today) + (", urgente" if x["urgent"] else ""), "/app/assistant")], ask=["Mes tâches"], speech=f"C'est noté : {x['title']}, {_due(x, today).lower()}.")


async def list_tasks(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        found = [x for x in await autonomy.tasks(conn, auth, w.until or None) if not x["done"]]
    late = sum(bool(x["due_on"] and date.fromisoformat(x["due_on"]) < today) for x in found)
    if not found:
        return _reply("Vous n'avez aucune tâche en cours.", ask=["Organise ma journée"])
    return _reply(f"{len(found)} tâche{_s(len(found))}" + (f", dont {late} en retard." if late else "."), [_row(x["title"], _due(x, today) + (", urgente" if x["urgent"] else ""), "/app/assistant") for x in found[:12]])


async def finish(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    want = words(w.text)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        found = [x for x in await autonomy.tasks(conn, auth) if not x["done"]]
        scored = sorted(((len(want & words(x["title"])), x) for x in found), key=lambda s: -s[0])
        if not scored or not scored[0][0]:
            return _reply("Je ne retrouve pas cette tâche.", [_row(x["title"], _due(x, today)) for x in found[:6]])
        if len(scored) > 1 and scored[1][0] == scored[0][0]:
            return _reply("Laquelle ?", [_row(x["title"], _due(x, today)) for n, x in scored if n == scored[0][0]])
        x = scored[0][1]
        await fetch_all(conn, "UPDATE veanio_task SET done_at = now() WHERE id = :i RETURNING id", i=x["id"])
    return _reply(f"Bravo, c'est coché : {x['title']}.", ask=["Mes tâches"])


# ----------------------------------------------------------------------------- mémoire

async def retain(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    text = w.text[:1].upper() + w.text[1:]
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        m = await autonomy.remember(conn, auth, text)
    return _reply("Je retiens.", [_row(m["text"], "Vous seul pouvez le voir", "/app/assistant?reglages=1")], speech="C'est retenu.")


async def recall(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        notes = await autonomy.recall(conn, auth)
    want = words(w.text)
    hit = [n for n in notes if want & words(n["text"])] if want else notes
    if not notes:
        return _reply("Vous ne m'avez encore rien demandé de retenir. Dites par exemple « Retiens que je ne travaille pas le mercredi ».")
    if not hit:
        return _reply("Je n'ai rien noté là-dessus. Voici ce que je sais.", [_row(n["text"], "") for n in notes[:8]])
    return _reply(f"Voici ce que vous m'avez dit{'' if want else ' de retenir'}.", [_row(n["text"], f"Noté le {n['updated_at'].astimezone(ZoneInfo(t['timezone'])):%d/%m/%Y}") for n in hit[:8]])


async def forget(auth: Auth, t: dict, tools, w: Wish, today: date) -> dict:
    want = words(w.text)
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        scored = sorted(((len(want & words(n["text"])), n) for n in await autonomy.recall(conn, auth)), key=lambda s: -s[0])
        if not want or not scored or not scored[0][0]:
            return _reply("Je n'ai rien de tel en mémoire.", ask=["Qu'est-ce que tu sais ?"])
        if len(scored) > 1 and scored[1][0] == scored[0][0]:
            return _reply("Plusieurs notes correspondent. Effacez la bonne ici.", [_row(n["text"], "", "/app/assistant?reglages=1") for k, n in scored if k == scored[0][0]])
        n = scored[0][1]
        await fetch_all(conn, "DELETE FROM veanio_memory WHERE id = :i RETURNING id", i=n["id"])
    return _reply("C'est oublié.", [_row(n["text"], "Effacé de ma mémoire")])
