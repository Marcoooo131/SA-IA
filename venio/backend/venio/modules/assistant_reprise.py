"""Revenir sur ce qui vient d'être fait : « annule ça », « je me suis trompée, c'était Sophie », « c'est bien noté ? ».

Une fois la carte acceptée, dire « rien n'a changé » serait faux. Veanio relit ce qui a vraiment été fait, le dit, et prépare le retour en arrière."""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID

from ..db import fetch_all, fetch_one, tx
from ..deps import Auth
from . import clients
from .assistant_suite import Ask, _again, _h, _list, _mission, _reply, _row, _s
from .understand import day_name, plain

RECENT = "15 minutes"


async def _done(auth: Auth, since: str = RECENT, limit: int = 8) -> list[dict]:
    """Ce que cette personne a accepté, le plus récent d'abord."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return await fetch_all(conn, "SELECT id, kind, payload, summary, decided_at FROM assistant_action WHERE user_id = :u AND status = 'done' AND decided_at > now() - CAST(CAST(:s AS text) AS interval)"
                                     " ORDER BY decided_at DESC LIMIT :n", u=auth.user_id, s=since, n=limit)


async def _waiting(auth: Auth, after: datetime) -> bool:
    """Une carte plus récente attend encore : c'est d'elle qu'on parle."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return bool(await fetch_one(conn, "SELECT 1 FROM assistant_action WHERE user_id = :u AND status = 'pending' AND created_at > :a LIMIT 1", u=auth.user_id, a=after))


async def _made(auth: Auth, p: dict) -> dict | None:
    """Le rendez-vous né d'une carte acceptée, s'il est toujours là."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return await fetch_one(conn, "SELECT b.id, b.service_id, b.resource_id, b.starts_at, b.ends_at, c.client_id, c.first_name FROM booking b JOIN case_file f ON f.id = b.case_file_id JOIN contact c ON c.id = f.contact_id"
                                     " WHERE b.status = 'confirmed' AND b.resource_id = :r AND b.starts_at = :s AND (CAST(:k AS text) IS NULL OR c.client_id::text = :k) ORDER BY b.created_at DESC LIMIT 1",
                               r=UUID(p["resource_id"]), s=datetime.fromisoformat(p["start"]), k=p.get("client_key"))


async def just_booked(auth: Auth, ctx: dict) -> dict | None:
    """La carte dont on parle a déjà été acceptée : « finalement mercredi » change ce rendez-vous, il n'en ajoute pas un."""
    for a in await _done(auth, limit=1):
        if a["kind"] == "booking" and (not a["payload"].get("client_key") or a["payload"]["client_key"] == ctx.get("client_id")):
            return await _made(auth, a["payload"])
    return None


async def _back(q: Ask, a: dict) -> dict | None:
    """La carte qui défait celle-ci, ou rien quand cela ne se défait pas d'ici."""
    p, card = a["payload"], lambda r: {"id": r["action_id"], "summary": r["resume"]} if r.get("action_id") else None   # noqa: E731
    if a["kind"] == "booking" and (b := await _made(q.auth, p)):
        return card(await q.tools.prepare_cancel(q.auth, q.t, str(b["id"]), notify=p.get("notify", True)))
    if a["kind"] == "move":
        e = await q.rows("SELECT data->>'from' AS was FROM booking_event WHERE booking_id = CAST(:b AS uuid) AND action = 'rescheduled' ORDER BY created_at DESC LIMIT 1", b=p["booking_id"])
        if e and e[0]["was"] and datetime.fromisoformat(e[0]["was"]) > datetime.now(timezone.utc):
            return card(await q.tools.prepare_move(q.auth, q.t, p["booking_id"], e[0]["was"], notify=p.get("notify", True)))
    if a["kind"] == "cancel":
        b = await q.rows("SELECT b.id, b.service_id, b.resource_id, b.starts_at, b.ends_at, c.client_id FROM booking b JOIN case_file f ON f.id = b.case_file_id JOIN contact c ON c.id = f.contact_id WHERE b.id = CAST(:b AS uuid) AND b.starts_at > now()", b=p["booking_id"])
        if b and b[0]["client_id"]:
            b = b[0]
            return card(await q.tools.prepare_booking(q.auth, q.t, str(b["service_id"]), str(b["resource_id"]), b["starts_at"].isoformat(), str(b["client_id"]), minutes=int((b["ends_at"] - b["starts_at"]).total_seconds() // 60)))
    if a["kind"] == "site" and p.get("do") in ("fermer", "absence"):
        first = datetime.fromisoformat(p["a"]) if p["do"] == "fermer" else datetime.combine(date.fromisoformat(p["start_date"]), time(0), q.tz)
        off = await q.rows("SELECT id FROM time_off WHERE lower(time_range) >= :a AND lower(time_range) < CAST(:a AS timestamptz) + interval '1 day' AND resource_id IS NOT DISTINCT FROM CAST(:r AS uuid) AND to_jsonb(time_off)->>'booking_id' IS NULL ORDER BY lower(time_range) LIMIT 1", a=first, r=p.get("resource_id"))
        if off:
            return await q.card("rouvrir", {"id": str(off[0]["id"])}, f"Revenir en arrière : {a['summary'].split('.')[0]}, c'est annulé. Les clients pourront de nouveau réserver.")
    return None


def _short(a: dict) -> str:
    return re.sub(r", jusqu'à \d\d:\d\d", "", re.split(r"\. (?=[A-ZÀ-Ý])", a["summary"].split("\n")[0], maxsplit=1)[0]).rstrip(". ")


async def _undo(q: Ask) -> dict | None:
    """« Annule ça », juste après avoir accepté : ce n'est pas « rien n'a changé »."""
    rows = await _done(q.auth)
    if not rows and "vien" in q.said:
        return _reply("Je n'ai rien fait à votre demande depuis un quart d'heure : rien à annuler. Dites ce qu'il faut corriger, avec le nom.")
    if not rows or await _waiting(q.auth, rows[0]["decided_at"]):
        return None
    batch = rows[:1]   # une mission fait plusieurs choses d'un coup : elles se défont ensemble
    for a in rows[1:]:
        if batch[-1]["decided_at"] - a["decided_at"] > timedelta(milliseconds=700) or not a["payload"].get("mission"):
            break
        batch.append(a)
    cards = [c for a in batch if (c := await _back(q, a))]
    said = _list([_short(a) for a in batch[:4]])
    if cards:
        return {**_reply(f"C'était déjà fait : {said}. Voici de quoi revenir en arrière. Rien ne change tant que vous ne confirmez pas."), "actions": cards}
    if batch[0]["kind"] == "message":
        return _reply(f"C'est déjà parti : {said}. Un message envoyé ne se rattrape pas. Vous pouvez en écrire un autre.")
    return _reply(f"C'est déjà fait : {said}. Je ne sais pas défaire cela d'ici : dites-moi la bonne valeur, ou changez-la à l'écran.", [_row("Tout ce que j'ai fait", "", "/app/assistant?reglages=journal")])


async def _it_was(q: Ask) -> dict | None:
    """« Je me suis trompée, c'était Sophie Martin », après avoir accepté : le rendez-vous change de personne."""
    rows = await _done(q.auth, limit=1)
    if not rows or rows[0]["kind"] != "booking" or await _waiting(q.auth, rows[0]["decided_at"]):
        return None
    b = await _made(q.auth, rows[0]["payload"])
    new, problem = await q.client(q.part("who"))
    if not b or not new:
        return problem if b else None
    if str(b["client_id"]) == new["key"]:
        return _reply(f"C'est bien au nom de {clients.fullname(new)}, {day_name(b['starts_at'].astimezone(q.tz).date())} à {_h(b['starts_at'].astimezone(q.tz))}.")
    cards = [await q.tools.prepare_cancel(q.auth, q.t, str(b["id"])),
             await q.tools.prepare_booking(q.auth, q.t, str(b["service_id"]), str(b["resource_id"]), b["starts_at"].isoformat(), new["key"], minutes=int((b["ends_at"] - b["starts_at"]).total_seconds() // 60))]
    return await _mission(q, cards, [new["key"]], f"Je retire {b['first_name']} et je mets {clients.fullname(new)} à la même place. Rien ne change tant que vous ne confirmez pas.")


async def _is_it_done(q: Ask) -> dict | None:
    """« C'est fait ? », « c'est bien noté pour Martine ? » : la dernière chose vraiment faite, avec son heure."""
    who = plain(q.part("who")) if "who" in q.m.groupdict() and q.m["who"] else ""
    rows = [a for a in await _done(q.auth, "24 hours", 20) if not who or who in plain(a["summary"])]
    if not rows:
        return _reply(f"Je n'ai rien fait pour {q.part('who').capitalize()} depuis hier. Redites-moi ce qu'il faut noter." if who else "Vous ne m'avez rien fait faire depuis hier. Redites-moi ce qu'il faut noter.", [_row("Voir l'agenda", "", "/app/agenda")])
    last = rows[0]["decided_at"].astimezone(q.tz)
    return _reply(f"Oui, c'est fait : {_short(rows[0])}. C'était à {_h(last)}." + (f" Et {len(rows) - 1} autre{_s(len(rows) - 1)} chose{_s(len(rows) - 1)} avant." if len(rows) > 1 else ""),
                  [_row(_short(a), f"Fait à {_h(a['decided_at'].astimezone(q.tz))}", None) for a in rows[1:4]], ask=["Annule ce que je viens de faire"] if datetime.now(timezone.utc) - rows[0]["decided_at"] < timedelta(minutes=15) else [])


async def _all_good(q: Ask) -> dict:
    return await _again(q, f"Mes rendez-vous {'de ' if q.m['day'] == 'demain' else 'du ' if q.m['day'][0] in 'lmjvsd' else 'd’'}{q.m['day']}".replace("’", "'"))


SORRY = r"(?:(?:non|ah|oh|mince|zut|euh|oups|pardon|attends?|en fait|finalement|bon|ok|desolee?)[ ,!]+)*"
RULES = (
    (rf"^{SORRY}(?:annule|enleve|retire|defais|efface|supprime)(?:[- ]?(?:ca|le|la|tout ca))?(?: (?:ce que (?:je viens|tu viens|on vient) de faire|la derniere (?:chose|action)|le dernier (?:changement|truc)))?$"
     rf"|^{SORRY}(?:je me suis tromp\w+|c'(?:est|etait) (?:une erreur|pas ca))(?:[ ,]+(?:annule|enleve|retire|defais)(?:[- ]?(?:ca|le|la))?(?: ce que (?:je viens|tu viens) de faire)?)?$"
     r"|^(?:non[ ,]+)?(?:reviens|revenir|retour) en arriere$|^(?:non|en fait|finalement)[ ,]+(?:finalement |en fait )?(?:non|annule)(?:[ ,]+annule)?$", _undo),
    (rf"^{SORRY}(?:je me suis tromp\w+[ ,]+)?(?:c'etait|c'est|je voulais dire|je parlais de) (?:pour )?(?P<who>(?!fait|bon|bien|deja|note|ca\b|pas\b|quoi|qui|quand|combien|ou\b|la\b|le\b|une?\b)[a-z-]+(?: (?:le |la |de )?[a-z-]+)?)(?: pas .+)?$", _it_was),
    (r"^(?:est[- ]ce que )?(?:c'est|tu l'as|ca a ete|vous l'avez) (?:bien |deja )*(?:fait|note|enregistre|pris en compte|bon|parti)e?(?: (?:pour|chez) (?P<who>[a-z-]+)(?: .*)?)?(?: ou (?:pas|non))?$|^tu as bien (?:fait|note|enregistre)\b.*$", _is_it_done),
    (r"^(?:est[- ]ce que )?tout est (?:bon|pret|ok|en ordre|cale) pour (?P<day>demain|aujourd'hui|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$", _all_good),
)
