"""Partir et arriver sans rien perdre : « Mon classeur » (Excel, avec ou sans les photos et documents) et l'import d'une liste de clients."""
from __future__ import annotations

import asyncio
import json
import logging
import re
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import FileResponse, Response
from starlette.background import BackgroundTask

from .. import classeur, storage
from ..classeur import Euros
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..ratelimit import limit
from ..telephony.phone import normalize
from . import carnets, clients, extras, lots, promotions
from .privacy import audit
from .understand import plain

router = APIRouter(prefix="/api", tags=["classeur"])
admin, owner = require_role("admin"), require_role("owner")
log = logging.getLogger("venio.transfer")
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
STATE = {"confirmed": "confirmé", "completed": "terminé", "cancelled": "annulé", "no_show": "absent"}
MAX_FILE, MAX_ROWS = 5 * 1024 * 1024, 5000


async def _sheets(conn, tz: ZoneInfo) -> list[tuple[str, list[str], list[list]]]:
    day = lambda v: v.astimezone(tz).date() if v else None   # noqa: E731
    people = await fetch_all(conn, clients.STATS + " SELECT f.*, k.note, (SELECT x.address FROM contact x WHERE x.client_id = f.id AND x.deleted_at IS NULL AND x.address IS NOT NULL ORDER BY x.created_at DESC LIMIT 1) AS address FROM fiche f JOIN client k ON k.id = f.id ORDER BY lower(coalesce(f.last_name, f.first_name)), lower(f.first_name)")
    visits = await fetch_all(conn, f"SELECT b.id, b.starts_at, b.ends_at, b.status, {await promotions.revenue_sql(conn)} AS cents, s.name AS service, r.name AS who, c.first_name, c.last_name, c.phone, c.email::text AS email, b.location, cf.answers,"
                                   " (SELECT string_agg(n.body, ' / ' ORDER BY n.created_at) FROM note n WHERE n.case_file_id = b.case_file_id) AS note FROM booking b JOIN service s ON s.id = b.service_id"
                                   " JOIN resource r ON r.id = b.resource_id LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id"
                                   " WHERE b.status NOT IN ('held', 'expired') ORDER BY b.starts_at DESC")
    services = await fetch_all(conn, "SELECT name, category, duration_min, price_cents, is_active FROM service ORDER BY created_at")
    more = await extras.of_bookings(conn, [b["id"] for b in visits])
    packs, dues, by = await carnets.packs_of(conn), await carnets.dues_of(conn), {str(p["id"]): p for p in people}
    who = lambda k: [by[k]["first_name"], by[k]["last_name"]] if k in by else ["", ""]   # noqa: E731
    follow = [*([("Carnets", ["Prénom", "Nom", "Carnet", "Séances", "Faites", "Restantes"], [[*who(k), p["name"], p["total"], p["used"], p["left"]] for k, l in packs.items() for p in map(carnets.show, l)])] if packs else []),
              *([("À régler", ["Prénom", "Nom", "Somme", "Pour", "Noté le"], [[*who(k), Euros(d["cents"] / 100) if d["cents"] else None, d["what"], day(datetime.fromisoformat(d["created_at"]))] for k, l in dues.items() for d in l])] if dues else [])]
    return [
        ("Clients", ["Prénom", "Nom", "Téléphone", "E-mail", "Adresse", "Étiquettes", "Note", "Visites", "Absences", "Annulations", "Dernière visite", "Prochain rendez-vous", "Fiche créée le"],
         [[p["first_name"], p["last_name"], p["phone"], p["email"], clients.place(p["address"]), ", ".join(p["tags"] or []), p["note"], p["visits"], p["no_shows"], p["cancelled"], day(p["last_visit"]), day(p["next_visit"]), day(p["created_at"])] for p in people]),
        ("Rendez-vous", ["Jour", "Début", "Fin", "Prénom", "Nom", "Téléphone", "E-mail", "Prestation", "Prix", "Avec", "État", "Adresse", "Ses réponses", "Notes"],
         [[day(b["starts_at"]), b["starts_at"].astimezone(tz).time(), b["ends_at"].astimezone(tz).time(), b["first_name"], b["last_name"], b["phone"], b["email"], b["service"] + (f" avec {', '.join(x['name'] for x in more[str(b['id'])])}" if str(b["id"]) in more else ""),
           Euros(b["cents"] / 100) if b["cents"] is not None else None, b["who"], STATE.get(b["status"], b["status"]), clients.place(b["location"]), " / ".join(f"{a.get('question', '').rstrip(' ?…')} : {a['display']}" for a in b["answers"] or [] if a.get("display") and a["display"] != "—"), b["note"]] for b in visits]),
        ("Prestations", ["Nom", "Rubrique", "Durée (min)", "Prix", "Proposée en ligne"],
         [[s["name"], s["category"], s["duration_min"], Euros(s["price_cents"] / 100) if s["price_cents"] is not None else None, s["is_active"]] for s in services]),
        *follow,
    ]


def _safe_name(v: str) -> str:
    return re.sub(r"[^\w .()-]", "_", v).strip(" .")[:80] or "sans nom"


@router.get("/export/classeur", dependencies=[Depends(limit("classeur", 20, 3600))])
async def export_classeur(photos: bool = False, auth: Auth = Depends(owner)) -> Response:
    """Un tableau que tout le monde ouvre : clients, rendez-vous et prestations. Avec `photos`, un dossier par client à côté."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await clients.ready(conn):
            raise api_error(503, "migration_missing", "Cette fonction sera disponible dans quelques minutes (mise à jour en cours).")
        tenant = await fetch_one(conn, "SELECT name, timezone FROM tenant WHERE id = :t", t=auth.tenant_id)
        sheets = await _sheets(conn, ZoneInfo(tenant["timezone"]))
        own = await lots.ready40(conn)
        files = await fetch_all(conn, "SELECT f.storage_key, f.original_name, f.created_at, c.first_name, c.last_name FROM file_object f LEFT JOIN case_file cf ON cf.id = f.case_file_id"
                                      f" JOIN contact c ON c.id = {'coalesce(f.contact_id, cf.contact_id)' if own else 'cf.contact_id'} ORDER BY f.created_at") if photos else []
        await audit(conn, auth, "data.classeur", None, {"clients": len(sheets[0][2]), "rendez_vous": len(sheets[1][2]), "fichiers": len(files)})
    book = await asyncio.to_thread(classeur.write, sheets)
    name = f"{_safe_name(tenant['name'])} {datetime.now():%Y-%m-%d}".encode("ascii", "ignore").decode().strip() or "classeur"
    if not photos:
        return Response(book, media_type=XLSX, headers={"Content-Disposition": f'attachment; filename="{name}.xlsx"'})
    path = Path(tempfile.mkstemp(suffix=".zip")[1])

    def pack() -> None:
        missing, used = [], set()
        with zipfile.ZipFile(path, "w", zipfile.ZIP_STORED) as z:
            z.writestr("Classeur.xlsx", book)
            for f in files:
                folder = _safe_name(" ".join(x for x in (f["first_name"], f["last_name"]) if x))
                at = f"Photos et documents/{folder}/{f['created_at']:%Y-%m-%d} {_safe_name(f['original_name'] or 'fichier')}"
                stem, dot, ext = at.rpartition(".")
                n = 2
                while at in used:
                    at, n = (f"{stem} ({n}){dot}{ext}" if stem else f"{at} ({n})"), n + 1
                used.add(at)
                try:
                    z.writestr(at, storage.read(f["storage_key"]))
                except Exception:
                    log.exception("Fichier absent du stockage")
                    missing.append(at)
            if missing:
                z.writestr("Fichiers introuvables.txt", "Ces fichiers n'ont pas pu être lus :\n" + "\n".join(missing))
    await asyncio.to_thread(pack)
    return FileResponse(path, media_type="application/zip", filename=f"{name}.zip", background=BackgroundTask(path.unlink, missing_ok=True))


# ----------------------------------------------------------------------------- import

COLUMNS = {
    "first_name": ("prenom", "nome proprio", "primeiro nome", "first name", "firstname", "given name"),
    "last_name": ("nom", "apelido", "sobrenome", "nom de famille", "last name", "lastname", "family name", "surname"),
    "full_name": ("nom complet", "nome", "nome completo", "nom et prenom", "prenom et nom", "nom prenom", "prenom nom", "client", "cliente", "contact", "name", "full name"),
    "phone": ("telephone", "telefone", "telemovel", "tel", "mobile", "portable", "telephone mobile", "telephone portable", "numero", "numero de telephone", "phone", "phone number", "gsm", "phone 1 - value"),
    "email": ("e-mail", "email", "mail", "courriel", "adresse e-mail", "adresse email", "adresse mail", "e-mail 1 - value"),
    "note": ("note", "nota", "observacoes", "notes", "commentaire", "commentaires", "remarque", "remarques", "observations"),
    "tags": ("etiquettes", "etiquette", "tags"),
    "address": ("adresse", "adresse postale", "rue", "morada", "endereco", "address", "street", "adresse complete", "address 1 - formatted"),
    "postal": ("code postal", "cp", "codigo postal", "zip", "postal code"),
    "city": ("ville", "commune", "localite", "cidade", "localidade", "city"),
}


def _columns(titles: list[str]) -> dict[str, int]:
    names = [re.sub(r"\s+", " ", re.sub(r"[*:.°_]", " ", plain(t))).strip() for t in titles]
    return {field: names.index(hit) for field, words in COLUMNS.items() if (hit := next((w for w in words if w in names), None))}


def _people(rows: list[list[str]]) -> tuple[list[dict], list[dict]]:
    """Les personnes lues, et les lignes qui posent problème avec leur raison."""
    at = next((i for i, r in enumerate(rows[:10]) if {"first_name", "last_name", "full_name"} & _columns(r).keys()), None)
    if at is None:
        raise api_error(422, "no_header", "La première ligne doit donner le nom des colonnes : Prénom, Nom, Téléphone, E-mail, Note.")
    cols, out, wrong = _columns(rows[at]), [], []
    for n, row in enumerate(rows[at + 1:], at + 2):
        v = {k: row[i].strip() if i < len(row) else "" for k, i in cols.items()}
        if not any(v.values()):
            continue
        first, last = v.get("first_name", ""), v.get("last_name", "")
        if not first:   # une seule colonne de nom : le premier mot, puis le reste
            first, _, last = (v.get("full_name") or last).partition(" ")
        if not first:
            wrong.append({"line": n, "why": "aucun nom"})
            continue
        phone, email = normalize(v.get("phone") or ""), (v.get("email") or "").lower()
        if v.get("phone") and not phone:
            wrong.append({"line": n, "name": f"{first} {last}".strip(), "why": f"numéro non lu : {v['phone'][:30]}", "kept": True})
        if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s.]+", email):
            wrong.append({"line": n, "name": f"{first} {last}".strip(), "why": f"e-mail non lu : {email[:60]}", "kept": True})
            email = ""
        out.append({"first_name": first[:80], "last_name": last[:80] or None, "phone": phone, "email": email[:200] or None, "note": v.get("note", "")[:4000], "address": _where(v),
                    "tags": [t.strip()[:30] for t in v.get("tags", "").split(",") if t.strip()][:20]})
    return out, wrong


def _where(v: dict[str, str]) -> str | None:
    """« 12 rue des Lilas, 29200 Brest » : la rue, puis la ville si elle est à part et pas déjà écrite."""
    line = " ".join(v.get("address", "").split())
    town = " ".join(x for x in (v.get("postal", ""), v.get("city", "")) if x and plain(x) not in plain(line))
    return ", ".join(x for x in (line, town) if x)[:300] or None if line else None


class _Preview(Exception):
    pass


@router.post("/clients/import", dependencies=[Depends(limit("client_import", 30, 3600))])
async def import_clients(file: UploadFile = File(...), confirm: bool = Form(False), auth: Auth = Depends(admin)) -> dict:
    """Une liste de clients venue d'ailleurs. Sans `confirm`, tout est essayé puis annulé : la personne voit le résultat exact avant de dire oui.
    Un client déjà connu n'est ni doublé ni modifié, et personne ne reçoit de message."""
    data = await file.read(MAX_FILE + 1)
    if len(data) > MAX_FILE:
        raise api_error(413, "too_big", "Ce fichier dépasse 5 Mo. Gardez seulement la liste des clients.")
    try:
        rows = await asyncio.to_thread(classeur.read, file.filename or "", data)
    except ValueError as exc:
        raise api_error(422, "unreadable", str(exc)) from None
    people, wrong = _people(rows)
    if len(people) > MAX_ROWS:
        raise api_error(413, "too_many", "Ce fichier dépasse 5 000 clients. Coupez-le en plusieurs morceaux.")
    out = {"added": 0, "known": 0, "problems": wrong[:50], "problem_count": len(wrong), "sample": [], "done": confirm}
    try:
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            await clients._need_ready(conn)
            for p in people:
                who = {"t": auth.tenant_id, "f": p["first_name"], "l": p["last_name"], "e": p["email"], "p": p["phone"]}
                known = await fetch_one(conn, "SELECT client_match(:t, :f, :l, :e, :p) AS id", **who)
                if not (known["id"] or p["phone"] or p["email"]):   # sans coordonnées, le même nom suffit : importer deux fois la même liste n'ajoute personne
                    known = await fetch_one(conn, "SELECT id FROM client WHERE name_key(concat(first_name, last_name)) = name_key(:n) LIMIT 1", n=f"{p['first_name']}{p['last_name'] or ''}") or known
                if known["id"]:
                    out["known"] += 1
                    continue
                row = await fetch_one(conn, "INSERT INTO contact (tenant_id, first_name, last_name, email, phone, address) VALUES (:t, :f, :l, :e, :p, CAST(:a AS jsonb)) RETURNING client_id", **who, a=json.dumps({"line": p["address"]}) if p["address"] else None)
                if p["note"] or p["tags"]:
                    await execute(conn, "UPDATE client SET note = :n, tags = :g WHERE id = :c", n=p["note"], g=p["tags"], c=row["client_id"])
                out["added"] += 1
                if len(out["sample"]) < 5:
                    out["sample"].append({k: p[k] for k in ("first_name", "last_name", "phone", "email", "address")})
            if not confirm:
                raise _Preview
            await audit(conn, auth, "client.import", None, {"ajoutes": out["added"], "deja_connus": out["known"]})
    except _Preview:
        pass
    return out
