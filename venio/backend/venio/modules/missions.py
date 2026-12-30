"""Missions : une demande en plusieurs étapes, suivie du début à la fin, et qui survit à un redémarrage.

Trois sortes, parce que trois besoins réels :
- `enchainement` : « Ferme le 2 janvier, puis passe la coupe à 30 €, puis écris à Nora : … ». Chaque morceau est compris par les règles habituelles ;
- `appels` : « Gère mes appels manqués ». Regarder qui attend, retrouver les fiches, préparer, demander, envoyer, vérifier ;
- `fichier` : « Retrouve le dernier devis sur mon ordinateur ». La réponse vient de Veanio Local, parfois plus tard.
Principes : un seul accord pour toute la mission, donné sur le détail exact ; une étape n'est jamais faite deux fois ; la première qui échoue arrête la suite ;
« terminé » n'est écrit qu'après vérification de ce qui est vraiment parti.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import ROLE_LEVEL, Auth, require_role
from ..errors import api_error
from ..telephony import phone
from . import assistant_site, autonomy, clients, computers, inbox, lots
from .notifications import sms_stopped
from .understand import SPAN, plain, understand

router = APIRouter(prefix="/api/assistant/missions", tags=["missions"])
member = require_role("member")
log = logging.getLogger("venio.missions")
STATES = {"attente": "En attente", "analyse": "Analyse", "planification": "Préparation", "validation": "Attend votre accord", "execution": "En cours", "verification": "Vérification", "termine": "Terminée", "echec": "Pas aboutie", "annule": "Annulée"}
OVER = ("termine", "echec", "annule")
MAX_PARTS, MAX_PEOPLE, VALID = 6, 8, timedelta(hours=24)


def _reply(text: str, rows: list[dict] | None = None, actions: list[dict] | None = None, ask: list[str] | None = None, **more) -> dict:
    return {"text": text, "rows": rows or [], "actions": actions or [], "suggestions": ask or [], **more}


def _row(title: str, sub: str = "", href: str | None = None) -> dict:
    return {"title": title, "sub": sub, "href": href}


def _s(n: int) -> str:
    return "s" if n > 1 else ""


def _now() -> datetime:
    return datetime.now(timezone.utc)


def step(key: str, label: str, state: str = "attente", detail: str = "") -> dict:
    """attente, cours, fait, echec, passe."""
    return {"key": key, "label": label[:200], "state": state, "detail": detail[:400], "at": _now().isoformat() if state in ("fait", "echec") else None}


def mark(m: dict, key: str, state: str, detail: str | None = None) -> None:
    for s in m["steps"]:
        if s["key"] == key:
            s["state"], s["at"] = state, _now().isoformat() if state in ("fait", "echec") else s["at"]
            if detail is not None:
                s["detail"] = detail[:400]


async def _create(auth: Auth, kind: str, goal: str, status: str, steps: list[dict], data: dict, client_ids: list[str] = (), wake: datetime | None = None) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        return await fetch_one(conn, "INSERT INTO veanio_mission (tenant_id, user_id, kind, goal, status, steps, data, client_ids, wake_at) VALUES (:t, :u, :k, :g, :s, CAST(:st AS jsonb), CAST(:d AS jsonb), CAST(:c AS uuid[]), :w) RETURNING *",
                               t=auth.tenant_id, u=auth.user_id, k=kind, g=goal[:500], s=status, st=j(steps), d=j(data), c=[c for c in dict.fromkeys(client_ids) if c], w=wake)


async def _save(conn, m: dict, status: str | None = None, result: str | None = None, wake: datetime | None = None) -> None:
    m["status"] = status or m["status"]
    if result is not None:
        m["result"] = result[:800]
    await execute(conn, "UPDATE veanio_mission SET status = :s, steps = CAST(:st AS jsonb), data = CAST(:d AS jsonb), result = :r, wake_at = :w, updated_at = now(), ended_at = CASE WHEN :o THEN now() END WHERE id = :i",
                  s=m["status"], st=j(m["steps"]), d=j(m["data"]), r=m.get("result"), w=wake, o=m["status"] in OVER, i=m["id"])


def card(m: dict) -> dict:
    return {"id": str(m["id"]), "path": f"missions/{m['id']}", "summary": summary(m)}


def summary(m: dict) -> str:
    """Tout ce qui sera fait, avant l'accord."""
    if m["kind"] == "enchainement":
        todo = [p["action"]["summary"] for p in m["data"]["parts"] if p.get("action")]
        return "\n".join(f"{k}. {x}" for k, x in enumerate(todo, 1))
    lines = [f"{'SMS' if p['channel'] == 'sms' else 'E-mail'} à {p['name']} : « {p['text']} »" for p in m["data"].get("people", [])]
    lines += [f"Tâche pour vous : {x['title']}" for x in m["data"].get("tasks", [])]
    return "\n".join(lines)


# ----------------------------------------------------------------------------- reconnaître

VERBS = r"(?:ajoute|annule|accepte|accorde|affiche|appelle|arrete|baisse|bloque|change|cree|debloque|decale|deplace|donne|ecris|enleve|enregistre|envoie|fais|ferme|lance|marque|masque|mets|montre|note|ouvre|passe|prepare|previens|programme|rappelle|refuse|remercie|reponds|reserve|retire|retiens|rouvre|valide|cale)(?:[- ](?:moi|lui|le|la|les))?"
STRONG = re.compile(r"\s*(?:,|;|\.)?\s*(?:\bet\s+)?\b(?:puis|ensuite|apres ca|apres cela|et apres(?![- ]demain))\b\s*,?\s*(?:ensuite\s+)?|\s*;\s*")
SOFT = re.compile(rf"\s*(?:,\s*(?:et\s+)?|\s+et\s+(?:aussi\s+)?|\.\s+)(?={VERBS}\b)")
LEAD = re.compile(rf"(?i)^\s*{SPAN}\s*$")
CALLS = re.compile(r"^(?:gere|traite|occupe[- ]toi|regle|rattrape|reponds? (?:a|aux)|rappelle)\b.*\b(?:mes|les|aux|des) (?:appels?(?: manques?)?|personnes? qui (?:attendent|ont appele)|messages? (?:en attente|sans reponse))\b")
MINE = re.compile(r"\b(?:mes|les) missions?\b|\bou en (?:est|es[- ]tu|sont)\b.*\bmissions?\b")
HERE = r"(?:(?:sur|dans|de|depuis) )?(?:mon|l'|le|cet) ?(?:ordinateur|ordi|pc|mac)\b"
FIND = re.compile(rf"^(?:retrouve|trouve|cherche|recherche|montre|ou est|ou sont|donne)(?:[- ]moi)?\b(.*?)\b{HERE}")
SAVE = re.compile(rf"^(?:enregistre|mets|copie|ecris|exporte|sauvegarde)\b(.*?)\b{HERE}")
LAST = re.compile(r"\b(?:derniere?s?|plus recente?s?|recents?)\b")
UNSURE = re.compile(r"\?$|^(?:Je n'ai pas|Je ne |Il me manque|Quel|Ce client n'a pas|Aucun client|Le message)")
STOP = {"le", "la", "les", "un", "une", "des", "de", "du", "mon", "ma", "mes", "dernier", "derniere", "derniers", "dernieres", "plus", "recent", "recente", "recents", "fichier", "fichiers", "document", "documents", "enregistre", "enregistree", "qui", "que", "est",
        "se", "trouve", "sur", "dans", "pour", "avec", "et", "a", "au", "aux", "en", "moi", "tous", "toutes", "sont", "nomme", "appele", "appelle", "parle", "l", "d"}


def split(raw: str) -> list[str]:
    """Les morceaux d'une demande enchaînée. Un message dicté après « : » n'est jamais coupé."""
    head, sep, told = raw, "", ""
    if m := re.search(r"\s?:\s(?=.{2,})", raw):
        head, sep, told = raw[:m.start()], raw[m.start():m.end()], raw[m.end():]
    low = plain(head)
    if len(low) != len(head):   # accents composés ou espaces doubles : on coupe le texte simplifié
        head = low
    cuts = [(m.start(), m.end()) for m in STRONG.finditer(low)]
    if not cuts and not re.match(rf"(?:{SPAN}(?:\s*,\s*|\s+))?{VERBS}\b", low):
        return [raw.strip()]
    cuts += [(m.start(), m.end()) for m in SOFT.finditer(low) if not any(a <= m.start() < b or a < m.end() <= b for a, b in cuts)
             and not LEAD.search(low[max([0, *[b for _, b in cuts if b <= m.start()]]):m.start()])]   # « Demain, rappelle-moi de… » reste entier
    parts, at = [], 0
    for a, b in sorted(cuts):
        parts.append(head[at:a])
        at = b
    if told and re.search(r"\btache\b", low[at:]):   # une tâche est une note pour soi : la suite « …, puis écris à Nora : » en est bien une autre
        if m := re.search(rf"{STRONG.pattern}(?={VERBS}\b)", t2 := plain(told)):
            rest = told if len(t2) == len(told) else t2
            return [p.strip(" ,;.") for p in parts if p.strip(" ,;.")] + [(head[at:] + sep + rest[:m.start()]).strip(" ,;")] + split(rest[m.end():])
    parts.append(head[at:] + sep + told)
    return [p.strip(" ,;.") if k < len(parts) - 1 else p.strip(" ,;") for k, p in enumerate(parts) if p.strip(" ,;.")]


def _known(raw: str) -> bool:
    return bool(assistant_site.recognise(raw)) or understand(raw, _now().date()).kind not in ("inconnu", "jour", "client")


def recognise(raw: str) -> tuple[str, Any] | None:
    ask = assistant_site.CALLED.sub("", raw).strip().rstrip(" .!?")
    t = plain(ask)
    if m := FIND.search(t):
        return "fichier", (m[1] + t[m.end():], bool(LAST.search(t)))
    if SAVE.search(t) and ":" not in ask:
        return "copie", t
    parts = split(ask)
    if len(parts) > 1 and sum(_known(p) for p in parts) > 1 and all(_known(p) for p in parts[:1]):
        return "enchainement", parts[:MAX_PARTS]
    if CALLS.search(t):
        return "appels", None
    return ("missions", None) if MINE.search(t) else None


async def answer(auth: Auth, t: dict, tools, found: tuple[str, Any], raw: str, client_id: str | None = None) -> dict:
    kind, x = found
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
    if kind == "enchainement":
        return await chain(auth, t, tools, x, raw, client_id)
    if kind == "appels":
        return await calls(auth, t, raw)
    if kind == "fichier":
        return await find_file(auth, raw, *x)
    if kind == "copie":
        return await copy_out(auth, t, tools, x)
    rows = [out(m) for m in await _list(auth, 8)]
    return _reply(f"{len(rows)} mission{_s(len(rows))} récente{_s(len(rows))}." if rows else "Aucune mission pour l'instant. Donnez-moi plusieurs choses à la suite, par exemple « Ferme le 2 janvier, puis passe la coupe à 30 € ».",
                  [_row(m["goal"], f"{m['label']}{' : ' + m['result'] if m['result'] else ''}", f"/app/assistant?vue=missions&mission={m['id']}") for m in rows])


# ----------------------------------------------------------------------------- enchaînement

async def chain(auth: Auth, t: dict, tools, parts: list[str], raw: str, client_id: str | None) -> dict:
    from . import assistant_local
    done, steps, rows, ctx, people, noted = [], [], [], None, [], []
    for k, said in enumerate(parts):
        a = await assistant_local.answer(auth, t, tools, said[0].upper() + said[1:], client_id, ctx, solo=True)
        ctx, acts = a.get("context"), a.get("actions") or []
        people.append((ctx or {}).get("client_id"))
        key = f"e{k}"
        if acts:
            done.append({"key": key, "said": said, "action": {**acts[0]}})
            steps.append(step(key, acts[0]["summary"]))
        elif a.get("rows") or (a["text"] and not UNSURE.search(a["text"])):   # une lecture, ou une note prise tout de suite
            done.append({"key": key, "said": said, "action": None})
            steps.append(step(key, a["text"] or said, "fait"))
            rows += a["rows"][:4]
            noted += [a["text"]] if a["text"].startswith("C'est noté") else []   # écrit tout de suite, sans accord : c'est dit
        else:   # une information manque, ou ce n'est pas compris : dit franchement, sans bloquer le reste
            done.append({"key": key, "said": said, "action": None, "missing": True})
            steps.append(step(key, said, "passe", a["text"]))
    ready, missing = [p for p in done if p["action"]], [(p, s) for p, s in zip(done, steps) if p.get("missing")]
    first = " ".join(noted) + " Pour le reste, rien ne change tant que vous ne confirmez pas." if noted else "Voici ce que je propose. Rien ne change tant que vous ne confirmez pas."
    told = "".join(f"\n« {p['said']} » n'en fait pas partie : {s['detail']}" for p, s in missing)
    if not ready:
        return _reply((f"{len(parts) - len(missing)} réponse{_s(len(parts) - len(missing))} ci-dessous." if rows else "Il me manque des informations.") + told, rows)
    if len(ready) == 1:
        return _reply(first + told, rows, [ready[0]["action"]])
    m = await _create(auth, "enchainement", raw, "validation", steps, {"parts": done}, [c for c in people if _uuid(c)])
    return _reply(f"{' '.join([*noted, ''])}Mission prête : {len(ready)} étapes, faites dans l'ordre après votre accord. Si l'une échoue, je m'arrête là." + told, rows, [card(m)])


def _uuid(v: Any) -> bool:
    try:
        return bool(v) and bool(UUID(str(v)))
    except ValueError:
        return False


async def _do(auth: Auth, action: dict, background: BackgroundTasks) -> tuple[bool, str]:
    """Une étape de l'enchaînement, par la confirmation habituelle : mêmes droits, mêmes vérifications."""
    from . import assistant
    try:
        path = action.get("path") or ""
        if path.startswith("pilot/initiatives/"):
            r = await autonomy.confirm(UUID(path.rpartition("/")[2]), auth)
            return True, r.get("result") or "Fait."
        await assistant.confirm(UUID(action["id"]), background, auth)
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:   # « annule ça » défait toute la mission, pas sa dernière étape
            await execute(conn, "UPDATE assistant_action SET payload = payload || '{\"mission\": true}'::jsonb WHERE id = :i", i=UUID(action["id"]))
        return True, ""
    except HTTPException as exc:
        return False, exc.detail.get("message", "Action impossible.") if isinstance(exc.detail, dict) else "Action impossible."


async def _refresh(auth: Auth, p: dict) -> dict | None:
    """La carte a plus de quinze minutes : la demande est relue. Si le résultat diffère, il faudra un nouvel accord."""
    from . import assistant, assistant_local
    t = await assistant._tenant(auth)
    a = await assistant_local.answer(auth, t, assistant, p["said"][0].upper() + p["said"][1:], None, None, solo=True)
    return a["actions"][0] if a.get("actions") and a["actions"][0]["summary"] == p["action"]["summary"] else None


async def _run_chain(auth: Auth, m: dict) -> None:
    ok, note, later = True, "", BackgroundTasks()
    for p in m["data"]["parts"]:
        s = next(x for x in m["steps"] if x["key"] == p["key"])
        if not p["action"] or s["state"] == "fait":
            continue
        if not ok:
            mark(m, p["key"], "passe", "Pas tentée : l'étape d'avant n'a pas abouti.")
            continue
        mark(m, p["key"], "cours")
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:   # écrit avant d'agir : après une coupure, on saura où c'en était
            await _save(conn, m, "execution", wake=_now() + timedelta(minutes=3))
        ok, note = await _do(auth, p["action"], later)
        if not ok and "expiré" in note and (fresh := await _refresh(auth, p)):
            p["action"] = fresh
            ok, note = await _do(auth, fresh, later)
        mark(m, p["key"], "fait" if ok else "echec", note)
    await later()
    n, total = sum(s["state"] == "fait" for s in m["steps"]), sum(1 for p in m["data"]["parts"] if p["action"] or not p.get("missing"))
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        ids = [p["action"]["id"] for p in m["data"]["parts"] if p["action"] and not p["action"].get("path")]
        m["data"]["sent"] = [{"id": r["n"], "key": next(p["key"] for p in m["data"]["parts"] if p["action"] and p["action"]["id"] == str(r["id"]))}
                             for r in await fetch_all(conn, "SELECT id, payload->>'sent' AS n FROM assistant_action WHERE id = ANY(CAST(:i AS uuid[])) AND payload ? 'sent' AND status = 'done'", i=ids)]
        if m["data"]["sent"]:
            m["data"]["then"] = {"ok": ok, "text": f"{n} étape{_s(n)} sur {total}."}
            await _save(conn, m, "verification", wake=_now() + timedelta(seconds=20))
        else:
            await _save(conn, m, "termine" if ok else "echec", f"{n} étape{_s(n)} faite{_s(n)} sur {total}." + ("" if ok else f" Arrêtée : {note}"))


# ----------------------------------------------------------------------------- appels et messages en attente

async def calls(auth: Auth, t: dict, raw: str) -> dict:
    """Qui attend, ce que l'on sait de chacun, et ce que je propose pour chacun."""
    items = (await inbox.list_items("a_traiter", None, auth))["items"]
    calls_, notes_ = [i for i in items if i["source"] == "appel"], [i for i in items if i["source"] != "appel"]
    looked = f"{len(calls_)} appel{_s(len(calls_))} et {len(notes_)} message{_s(len(notes_))} en attente"
    if not items:
        return _reply("Rien à traiter : personne n'attend de réponse.")
    people, tasks, link = [], [], f"{get_settings().public_base_url.rstrip('/')}/r/{t['slug']}"
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        known = 0
        for i in items[:MAX_PEOPLE]:
            row = await inbox._load(conn, i["id"])
            k = await inbox._card(conn, row)
            known += bool(k)
            c = await clients._load(conn, k["key"]) if k else {}
            name = clients.fullname(c) if c else i["name"]
            number, email = phone.normalize(row["phone"]) if row["phone"] else None, row["email"] or c.get("email")
            first = (c.get("first_name") or ("" if i["name"][:1] in "+0123456789" else i["name"].split(" ")[0])) if i["name"] else ""
            wants, told = i["wants_callback"] and i["source"] == "appel", i["decision"] == "sent"
            text = f"Bonjour{' ' + first if first else ''}, " + (f"j'ai vu votre appel et je n'ai pas pu répondre. Choisissez votre créneau ici : {link}, ou dites-moi quand vous rappeler." if i["source"] == "appel"
                                                                 else f"merci pour votre message, je l'ai bien reçu. Si vous souhaitez un rendez-vous, choisissez votre créneau ici : {link}")
            mobile = bool(number) and phone.is_fr_mobile(number) and get_settings().paid_sending_enabled and not await sms_stopped(conn, number)
            way = "email" if email else "sms" if mobile else None
            if way and not wants and not told:
                people.append({"item": i["id"], "name": name, "channel": way, "to": email if way == "email" else number, "text": text, "client_id": k["key"] if k else None})
            else:   # il a demandé une voix, un SMS automatique est déjà parti, ou aucune adresse : c'est à la personne d'appeler
                tasks.append({"item": i["id"], "title": f"Rappeler {name}{' au ' + phone.display(number) if number and name != phone.display(number) else ''}"[:200],
                              "why": "a demandé à être rappelé" if wants else "a déjà reçu un SMS automatique" if told else "ni e-mail ni SMS possible", "client_id": k["key"] if k else None})
        have = {r["title"] for r in await fetch_all(conn, "SELECT title FROM veanio_task WHERE user_id = :u AND done_at IS NULL", u=auth.user_id)}
    tasks = [x for x in tasks if x["title"] not in have]
    why = [_row(x["title"], x["why"][0].upper() + x["why"][1:], f"/app/messages?id={x['item']}") for x in tasks]
    if not people and not tasks:
        return _reply(f"{looked}. Les rappels sont déjà dans vos tâches : je n'ai rien de plus à préparer.")
    steps = [step("voir", "Regarder qui attend", "fait", looked), step("fiches", "Retrouver les fiches clients", "fait", f"{known} connu{_s(known)} sur {min(len(items), MAX_PEOPLE)}"),
             step("preparer", "Préparer une suite pour chacun", "fait", f"{len(people)} message{_s(len(people))}, {len(tasks)} rappel{_s(len(tasks))} à faire vous-même"), step("accord", "Votre accord"),
             step("envoyer", "Envoyer et noter"), step("verifier", "Vérifier ce qui est parti")]
    m = await _create(auth, "appels", raw, "validation", steps, {"people": people, "tasks": tasks}, [x["client_id"] for x in [*people, *tasks] if x["client_id"]])
    more = f" Je m'occupe des {MAX_PEOPLE} plus récents d'abord." if len(items) > MAX_PEOPLE else ""
    return _reply(f"{looked[0].upper() + looked[1:]}. Voici ce que je propose.{more}", why, [card(m)])


async def _run_calls(auth: Auth, m: dict) -> None:
    mark(m, "accord", "fait", "Donné")
    mark(m, "envoyer", "cours")
    missed: list[str] = []
    for p in m["data"]["people"]:
        if p.get("sent") or p.get("skip"):
            continue
        try:   # l'envoi et sa trace dans la mission sont écrits ensemble : jamais deux fois le même message
            async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
                row = await inbox._load(conn, p["item"])
                if row["stage"] not in inbox.OPEN:
                    p["skip"] = "déjà traité entre-temps"
                else:
                    t = await fetch_one(conn, "SELECT name FROM tenant WHERE id = :t", t=auth.tenant_id)
                    n = await inbox.send_message(conn, auth.tenant_id, channel=p["channel"], to=p["to"], body=p["text"] if p["channel"] == "sms" else f"{p['text']}\n\n— {t['name']}",
                                                 subject=f"Réponse de {t['name']}" if p["channel"] == "email" else None, key="reply")
                    await execute(conn, f"INSERT INTO exchange (tenant_id, {'recovery_id' if row['kind'] == 'a' else 'request_id'}, kind, body, author_id, notification_id) VALUES (:t, :r, :k, :b, :u, :n)",
                                  t=auth.tenant_id, r=row["id"], k=p["channel"], b=p["text"], u=auth.user_id, n=n)
                    await inbox._set(conn, row, stage="contacte", **({} if row["assignee_id"] else {"assignee_id": auth.user_id}))
                    p["sent"] = str(n)
                await _save(conn, m, "execution", wake=_now() + timedelta(minutes=3))
        except HTTPException as exc:
            p.pop("sent", None)
            p["skip"] = (exc.detail.get("message") if isinstance(exc.detail, dict) else None) or "refusé"
            missed.append(f"{p['name']} ({p['skip'].rstrip('.')})")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        for x in m["data"]["tasks"]:
            if not x.get("done") and not x.get("skip"):
                await autonomy.add_task(conn, auth, x["title"], _now().date())
                x["done"] = True
        sent, tasks = sum(1 for p in m["data"]["people"] if p.get("sent")), sum(1 for x in m["data"]["tasks"] if x.get("done"))
        text = f"{sent} message{_s(sent)}, {tasks} rappel{_s(tasks)} dans vos tâches" + (f". Pas envoyé : {', '.join(missed)}" if missed else "")
        mark(m, "envoyer", "echec" if missed and not sent else "fait", text)
        m["data"]["sent"] = [{"id": p["sent"], "key": "verifier"} for p in m["data"]["people"] if p.get("sent")]
        m["data"]["then"] = {"ok": not (missed and not sent), "text": text + "."}
        if m["data"]["sent"]:
            mark(m, "verifier", "cours")
            await _save(conn, m, "verification", wake=_now() + timedelta(seconds=20))
        else:
            mark(m, "verifier", "passe", "Rien à vérifier")
            await _save(conn, m, "termine" if m["data"]["then"]["ok"] else "echec", text + ".")


async def _verify(conn, m: dict) -> None:
    """Relit l'état réel de chaque envoi. « logged » : le serveur est en mode d'essai, rien n'est vraiment parti."""
    sent = m["data"].get("sent") or []
    rows = {str(r["id"]): r for r in await fetch_all(conn, "SELECT id, status, last_error, scheduled_for FROM notification WHERE id = ANY(CAST(:i AS uuid[]))", i=[x["id"] for x in sent])}
    waiting = [x for x in sent if rows.get(x["id"], {}).get("status") in ("scheduled", "sending")]
    late = _now() - m["updated_at"] > timedelta(minutes=30)
    if waiting and not late:
        await execute(conn, "UPDATE veanio_mission SET wake_at = now() + interval '30 seconds' WHERE id = :i", i=m["id"])
        return
    good, bad = sum(rows.get(x["id"], {}).get("status") == "sent" for x in sent), sum(rows.get(x["id"], {}).get("status") in ("failed", "cancelled", "skipped") for x in sent)
    test = sum(rows.get(x["id"], {}).get("status") == "logged" for x in sent)
    said = ", ".join(x for x in (f"{good} parti{_s(good)}" if good else "", f"{bad} refusé{_s(bad)} par le service d'envoi" if bad else "", f"{len(waiting)} encore en file" if waiting else "",
                                 f"{test} noté{_s(test)} sans envoi (serveur d'essai)" if test else "") if x) or "envoi introuvable"
    then = m["data"].get("then") or {"ok": True, "text": ""}
    if m["kind"] == "appels":
        mark(m, "verifier", "echec" if bad else "fait", said)
    else:
        for x in sent:
            st = rows.get(x["id"], {}).get("status")
            mark(m, x["key"], "echec" if st in ("failed", "cancelled", "skipped") else "fait", {"sent": "Parti", "logged": "Noté sans envoi (serveur d'essai)", "failed": "Refusé par le service d'envoi"}.get(st, "Pas encore confirmé"))
    await _save(conn, m, "termine" if then["ok"] and not bad else "echec", f"{then['text']} Vérifié : {said}.".strip())


# ----------------------------------------------------------------------------- l'ordinateur relié

def _when(iso: str) -> str:
    try:
        return f"modifié le {datetime.fromisoformat(iso):%d/%m/%Y à %H:%M}"
    except ValueError:
        return ""


def _files(m: dict) -> list[dict]:
    return [_row(f["nom"], ", ".join(x for x in (f["dossier"], _when(f["modifie"]), f"« {f['extrait']} »" if f.get("extrait") else "") if x)) for f in m["data"].get("found", [])]


async def _open_card(auth: Auth, f: dict) -> dict:
    from . import assistant
    got = await assistant._prepare(auth, "site", {"do": "ouvrir_fichier", "ref": f["ref"], "name": f["nom"]}, f"Ouvrir « {f['nom']} » à l'écran de votre ordinateur.")
    return {"id": got["action_id"], "summary": got["resume"]}


async def find_file(auth: Auth, raw: str, text: str, last: bool) -> dict:
    words = [w for w in re.findall(r"[a-z0-9]+", text) if w not in STOP and len(w) > 1][:6]
    if not words and not last:
        return _reply("Quel document ? Donnez-moi un mot de son nom, par exemple « Retrouve le devis Morel sur mon ordinateur ».")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        pc = await computers.ready_one(conn, auth)
        if not pc:
            known = await computers.mine(conn, auth)
            return _reply(f"« {known[0]['label']} » ne répond pas. Allumez-le et ouvrez Veanio Local, puis redemandez-moi." if known else "Aucun ordinateur n'est relié. Cela prend deux minutes, et vous choisissez les dossiers que je peux regarder.",
                          [_row("Relier un ordinateur", "Connexions, Veanio Local", "/app/assistant?vue=connexions")])
        if not pc["folders"]:
            return _reply(f"« {pc['label']} » est relié, mais aucun dossier ne m'est ouvert. Ajoutez-en un dans Veanio Local, sur l'ordinateur.")
    m = await _create(auth, "fichier", raw, "execution", [step("demander", f"Demander à « {pc['label']} »", "fait", f"Dossiers ouverts : {', '.join(pc['folders'])}"), step("chercher", f"Chercher {'« ' + ' '.join(words) + ' »' if words else 'les derniers documents'}", "cours"),
                                                          step("presenter", "Vous montrer le résultat")], {"words": words, "last": last}, wake=_now() + timedelta(minutes=5))
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        job = await computers.give(conn, auth, "chercher", {"mots": words, "dernier": last}, mission_id=m["id"], seconds=240)
    r = await computers.result(auth.tenant_id, job["id"], 12)
    if r is None:
        return _reply(f"« {pc['label']} » cherche encore. Le résultat arrivera dans vos missions.", [_row("Suivre la mission", raw[:80], f"/app/assistant?vue=missions&mission={m['id']}")])
    m = await _take_files(auth, m["id"])
    found = m["data"].get("found", [])
    return _reply(m["result"] or "", _files(m), [await _open_card(auth, found[0])] if found else None)


async def _take_files(auth: Auth, mission_id) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        m = await fetch_one(conn, "SELECT * FROM veanio_mission WHERE id = :i FOR UPDATE", i=mission_id)
        if m["status"] in OVER:
            return m
        job = await fetch_one(conn, "SELECT status, result, expires_at FROM veanio_job WHERE mission_id = :i ORDER BY created_at DESC LIMIT 1", i=mission_id)
        if job and job["status"] == "fait":
            d = job["result"] or {}
            m["data"]["found"] = [{k: str(f.get(k) or "")[:300] for k in ("ref", "nom", "dossier", "modifie", "extrait")} for f in (d.get("trouves") or [])[:8] if isinstance(f, dict)]
            n = int(d.get("total") or 0)
            mark(m, "chercher", "fait", f"{int(d.get('regardes') or 0)} documents regardés, {n} trouvé{_s(n)}")
            mark(m, "presenter", "fait" if n else "passe")
            await _save(conn, m, "termine", (f"{'Le plus récent' if m['data']['last'] else 'Le plus proche'} : « {m['data']['found'][0]['nom']} »." + (f" {n} documents correspondent." if n > 1 else "")) if n else "Aucun document ne correspond dans les dossiers ouverts à Veanio.")
        elif not job or job["status"] in ("echec", "expire") or job["expires_at"] < _now():
            why = (job or {}).get("result") or {}
            mark(m, "chercher", "echec", str(why.get("message") or "L'ordinateur n'a pas répondu."))
            mark(m, "presenter", "passe")
            await _save(conn, m, "echec", str(why.get("message") or "L'ordinateur n'a pas répondu à temps."))
        else:
            await _save(conn, m, wake=_now() + timedelta(minutes=1))
        return m


async def copy_out(auth: Auth, t: dict, tools, said: str) -> dict:
    """« Mets mes rendez-vous de la semaine sur mon ordinateur » : une carte, puis un fichier créé dans le dossier Veanio."""
    from . import assistant, assistant_local
    inner = re.sub(rf"\b{HERE}", " ", re.sub(r"^(?:enregistre|mets|copie|ecris|exporte|sauvegarde)(?:[- ]moi)?", "", said)).strip()
    a = await assistant_local.answer(auth, t, tools, inner, solo=True) if inner else {}
    if not a.get("rows") or a.get("actions"):
        return _reply("Je peux y copier une liste que je sais lire, par exemple « Mets mes rendez-vous de demain sur mon ordinateur ».")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        pc = await computers.ready_one(conn, auth)
    if not pc:
        return _reply("Aucun ordinateur allumé n'est relié à Veanio.", [_row("Relier un ordinateur", "Connexions, Veanio Local", "/app/assistant?vue=connexions")])
    name = f"{inner[0].upper() + inner[1:]} {_now():%Y-%m-%d}.txt"
    text = a["text"] + "\r\n\r\n" + "\r\n".join(f"{r['title']}{' : ' + r['sub'] if r['sub'] else ''}" for r in a["rows"]) + "\r\n"
    got = await assistant._prepare(auth, "site", {"do": "ecrire_fichier", "name": name, "text": text[:20000]}, f"Créer « {name} » sur « {pc['label']} », dans le dossier Veanio ({len(a['rows'])} ligne{_s(len(a['rows']))}).")
    return _reply("Voici ce que je propose. Aucun fichier existant n'est remplacé.", actions=[{"id": got["action_id"], "summary": got["resume"]}])


async def on_computer(auth: Auth, p: dict) -> str:
    """Après l'accord : ouvrir un document trouvé, ou en créer un. Le résultat est attendu, pas supposé."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        job = await computers.give(conn, auth, "ouvrir" if p["do"] == "ouvrir_fichier" else "ecrire", {"ref": p["ref"]} if p["do"] == "ouvrir_fichier" else {"nom": p["name"], "texte": p["text"]}, seconds=60)
    r = await computers.result(auth.tenant_id, job["id"], 25)
    if not r or r["status"] != "fait":
        raise api_error(409, "computer_failed", str(((r or {}).get("result") or {}).get("message") or "L'ordinateur n'a pas répondu : je ne peux pas dire si c'est fait."))
    return "/app/assistant"


# ----------------------------------------------------------------------------- suivre, valider, reprendre

def out(m: dict) -> dict:
    d = m["data"]
    return {"id": str(m["id"]), "kind": m["kind"], "goal": m["goal"], "status": m["status"], "label": STATES[m["status"]], "steps": [{k: s[k] for k in ("key", "label", "state", "detail", "at")} for s in m["steps"]], "result": m["result"],
            "at": m["created_at"].isoformat(), "ended_at": m["ended_at"].isoformat() if m["ended_at"] else None, "summary": summary(m) if m["status"] == "validation" else None,
            "people": [{"name": p["name"], "channel": p["channel"], "text": p["text"]} for p in d.get("people", [])] if m["status"] == "validation" else [],
            "tasks": [{"title": x["title"], "why": x["why"]} for x in d.get("tasks", [])] if m["status"] == "validation" else [], "files": _files(m),
            "can_retry": m["status"] == "echec" and m["kind"] == "enchainement"}


async def _list(auth: Auth, n: int) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        return await fetch_all(conn, "SELECT * FROM veanio_mission WHERE user_id = :u ORDER BY (status = 'validation') DESC, created_at DESC LIMIT :n", u=auth.user_id, n=n)


@router.get("")
async def read(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready53(conn):
            return {"ready": False, "missions": []}
        await _expire(conn)
    for m in await _list(auth, 30):   # un envoi vient de partir, un ordinateur vient de répondre : l'écran ouvert le voit sans attendre
        if m["status"] == "verification":
            async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
                if m2 := await fetch_one(conn, "SELECT * FROM veanio_mission WHERE id = :i AND status = 'verification' FOR UPDATE SKIP LOCKED", i=m["id"]):
                    await _verify(conn, m2)
    return {"ready": True, "missions": [out(m) for m in await _list(auth, 30)]}


async def _expire(conn) -> None:
    await execute(conn, "UPDATE veanio_mission SET status = 'annule', result = 'Sans réponse de votre part pendant 24 heures : rien n''a été fait.', ended_at = now(), wake_at = NULL WHERE status = 'validation' AND created_at < now() - interval '24 hours'")


class ConfirmIn(BaseModel):
    skip: list[int] = Field(default_factory=list, max_length=20)   # personnes retirées avant l'accord (rang dans la liste)


@router.post("/{mission_id}/confirm")
async def confirm(mission_id: UUID, body: ConfirmIn | None = None, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        m = await fetch_one(conn, "UPDATE veanio_mission SET status = 'execution', updated_at = now(), wake_at = now() + interval '3 minutes' WHERE id = :i AND user_id = :u AND status = 'validation'"
                                  " AND created_at > now() - interval '24 hours' RETURNING *", i=mission_id, u=auth.user_id)
        if not m:
            raise api_error(409, "action_expired", "Cette mission a expiré ou a déjà été traitée.")
        for k in (body.skip if body else []):
            if m["kind"] == "appels" and 0 <= k < len(m["data"]["people"]):
                m["data"]["people"][k]["skip"] = "retiré par vous"
        await clients._audit(conn, auth, "mission.validee", mission_id, {"sorte": m["kind"]})
    return await _finish(auth, m)


async def _finish(auth: Auth, m: dict) -> dict:
    await (_run_chain if m["kind"] == "enchainement" else _run_calls)(auth, m)
    if m["status"] == "echec":
        raise api_error(409, "not_done", m["result"])
    return {"ok": True, "href": f"/app/assistant?vue=missions&mission={m['id']}", "result": m.get("result") or (m["data"].get("then") or {}).get("text")}


@router.post("/{mission_id}/cancel")
async def cancel(mission_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Rien de ce qui était préparé ne partira. Ce qui est déjà fait reste fait."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        m = await fetch_one(conn, "UPDATE veanio_mission SET status = 'annule', result = 'Abandonnée : rien n''a été fait.', ended_at = now(), wake_at = NULL WHERE id = :i AND user_id = :u AND (status = 'validation' OR (kind = 'fichier' AND ended_at IS NULL)) RETURNING data", i=mission_id, u=auth.user_id)
        if m:
            ids = [p["action"]["id"] for p in m["data"].get("parts", []) if p.get("action") and not p["action"].get("path")]
            await execute(conn, "UPDATE assistant_action SET status = 'cancelled', decided_at = now() WHERE id = ANY(CAST(:i AS uuid[])) AND status = 'pending'", i=ids)
    return {"ok": True}


@router.post("/{mission_id}/retry")
async def retry(mission_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Prépare de nouveau les seules étapes qui n'ont pas été faites. Il faut un nouvel accord."""
    from . import assistant
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        m = await fetch_one(conn, "SELECT * FROM veanio_mission WHERE id = :i AND user_id = :u AND status = 'echec' AND kind = 'enchainement'", i=mission_id, u=auth.user_id)
    if not m:
        raise api_error(409, "not_possible", "Cette mission ne peut pas être reprise.")
    left = [p["said"] for p in m["data"]["parts"] if p["action"] and next(s for s in m["steps"] if s["key"] == p["key"])["state"] != "fait"]
    a = await chain(auth, await assistant._tenant(auth), assistant, left, f"Reprise : {m['goal']}", None)
    if not a["actions"]:
        raise api_error(409, "not_possible", a["text"][:400])
    return a


async def owner_of(conn, m: dict) -> Auth | None:
    """Les droits de la personne, relus maintenant : une mission ne survit pas au départ de celui qui l'a validée."""
    r = await fetch_one(conn, "SELECT m.role, u.email, u.full_name FROM membership m JOIN app_user u ON u.id = m.user_id WHERE m.tenant_id = :t AND m.user_id = :u", t=m["tenant_id"], u=m["user_id"])
    return Auth(m["user_id"], m["tenant_id"], r["role"], r["email"], r["full_name"], b"") if r and ROLE_LEVEL[r["role"]] >= ROLE_LEVEL["member"] else None


async def wake(tenant_id) -> int:
    """Reprise par la tâche de fond : vérifier un envoi, recevoir la réponse d'un ordinateur, finir ce qu'un redémarrage a coupé."""
    async with tx(tenant_id=tenant_id) as conn:
        await _expire(conn)
        due = await fetch_all(conn, "SELECT id FROM veanio_mission WHERE wake_at <= now() ORDER BY wake_at LIMIT 20")
    for d in due:
        async with tx(tenant_id=tenant_id) as conn:
            m = await fetch_one(conn, "SELECT * FROM veanio_mission WHERE id = :i AND wake_at <= now() FOR UPDATE SKIP LOCKED", i=d["id"])
            if not m:
                continue
            who = await owner_of(conn, m)
            if not who:
                await _save(conn, m, "annule", "La personne qui l'avait confiée n'est plus dans l'équipe.")
                continue
            if m["status"] == "verification":
                await _verify(conn, m)
                continue
            if m["status"] == "execution" and m["kind"] == "enchainement":   # coupée en plein milieu : on ne refait jamais une étape dont on ne connaît pas l'issue
                for s in m["steps"]:
                    if s["state"] == "cours":
                        mark(m, s["key"], "echec", "Interrompue par un redémarrage : vérifiez si c'est fait.")
                n = sum(s["state"] == "fait" for s in m["steps"])
                await _save(conn, m, "echec", f"Interrompue. {n} étape{_s(n)} faite{_s(n)} ; vérifiez celle qui était en cours avant de reprendre.")
                continue
            await _save(conn, m, wake=_now() + timedelta(minutes=3))
        if m["kind"] == "fichier":
            await _take_files(who, m["id"])
        elif m["kind"] == "appels" and m["status"] == "execution":   # chaque envoi est noté avec sa trace : on peut finir sans doublon
            await _run_calls(who, m)
    return len(due)
