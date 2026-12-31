"""Plans : une photo, une description, et la vue de face et la vue de dessus se dessinent, cotées.

La photo sert à comprendre le lieu ; aucune mesure n'en est tirée en silence. Les places viennent de `plan.py` et les traits de `dessin.py`, jamais d'une IA.
"""
from __future__ import annotations

import asyncio
import base64
import io
from uuid import UUID

from fastapi import APIRouter, Depends, File, Response, UploadFile
from PIL import Image
from pydantic import BaseModel, Field

from .. import storage
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..dessin import ECRAN, dessiner, dessus
from ..plan import Impossible, Plan, legende
from ..ratelimit import limit
from . import clients, devis, lots
from .privacy import audit

router = APIRouter(prefix="/api/plans-cotes", tags=["plans"])
member = require_role("member")
MAX_PHOTOS = 200          # photos en attente d'un plan, par entreprise
AI_SIDE = 1400            # assez pour lire une pièce, sans envoyer la photo entière


class PlanIn(BaseModel):
    plan: Plan
    client_id: UUID | None = None
    client_name: str = Field(default="", max_length=160)
    photo_ids: list[UUID] = Field(default_factory=list, max_length=4)


def check(plan: Plan):
    try:
        return dessiner(plan)
    except Impossible as exc:
        raise api_error(422, "plan_impossible", str(exc)) from None


async def load(conn, plan_id: UUID) -> dict:
    r = await fetch_one(conn, "SELECT * FROM plan_doc WHERE id = :i", i=plan_id)
    if not r:
        raise api_error(404, "not_found", "Plan introuvable.")
    return r


def view(r: dict, photos: list[str]) -> dict:
    plan = Plan(**r["spec"])
    res = dessiner(plan)
    top = dessus(plan, res.poses, ECRAN)
    x0, x1 = top.cadre()
    codes = {s.i: s.code for s in res.poses if s.i is not None}
    return {"id": str(r["id"]), "title": r["title"], "client_id": str(r["client_id"]) if r["client_id"] else None, "client_name": r["client_name"], "plan": plan.model_dump(), "created_at": r["created_at"].isoformat(),
            "views": [{"name": d.nom, "scale": d.echelle, "svg": f"/api/plans-cotes/{r['id']}/vues/{i}?v={int(r['updated_at'].timestamp() * 1000)}"} for i, d in enumerate(res.vues)], "legend": legende(res.poses), "alerts": res.alertes, "codes": [codes[i] for i in range(len(plan.objets))],
            "geo": {**top.geo, "box": [round(x0, 1), 0, round(x1 - x0, 1), round(top.h, 1)], "long": plan.longueur, "wide": plan.largeur},
            "photos": [f"/api/plans-cotes/photos/{p}" for p in photos], "pdf": f"/api/plans-cotes/{r['id']}/pdf"}


async def write(conn, auth: Auth, body: PlanIn, plan_id: UUID | None = None) -> dict:
    check(body.plan)
    name = clients.fullname(await clients._load(conn, str(body.client_id))) if body.client_id else " ".join(body.client_name.split())
    v = {"c": body.client_id, "n": name[:160], "t": body.plan.titre, "s": j(body.plan.model_dump())}
    if plan_id:
        await load(conn, plan_id)
        r = await fetch_one(conn, "UPDATE plan_doc SET client_id = coalesce(:c, client_id), client_name = CASE WHEN :n = '' THEN client_name ELSE :n END, title = :t, spec = CAST(:s AS jsonb), updated_at = now() WHERE id = :i RETURNING *", i=plan_id, **v)
    else:
        r = await fetch_one(conn, "INSERT INTO plan_doc (tenant_id, client_id, client_name, title, spec, created_by) VALUES (:te, :c, :n, :t, CAST(:s AS jsonb), :u) RETURNING *", te=auth.tenant_id, u=auth.user_id, **v)
    if body.photo_ids:
        await execute(conn, "UPDATE site_photo SET plan_id = :p WHERE id = ANY(CAST(:i AS uuid[])) AND plan_id IS NULL", p=r["id"], i=[str(x) for x in body.photo_ids])
    return view(r, await photos_of(conn, r["id"]))


async def photos_of(conn, plan_id: UUID) -> list[str]:
    return [str(x["id"]) for x in await fetch_all(conn, "SELECT id FROM site_photo WHERE plan_id = :p ORDER BY created_at", p=plan_id)]


async def for_ai(auth: Auth, ids: list[UUID]) -> list[dict]:
    """Les photos jointes à la question, réduites, pour le modèle que le propriétaire a accepté. Sans position GPS : elle est retirée à l'envoi."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = await fetch_all(conn, "SELECT id, storage_key FROM site_photo WHERE id = ANY(CAST(:i AS uuid[]))", i=[str(x) for x in ids]) if await lots.ready56(conn) else []

    def small(key: str) -> str:
        img = Image.open(io.BytesIO(storage.read(key))).convert("RGB")
        img.thumbnail((AI_SIDE, AI_SIDE))
        out = io.BytesIO()
        img.save(out, "JPEG", quality=80)
        return base64.b64encode(out.getvalue()).decode()
    return [{"mime": "image/jpeg", "data": await asyncio.to_thread(small, r["storage_key"])} for r in rows]


# ----------------------------------------------------------------------------- écrans

@router.post("/photos", status_code=201, dependencies=[Depends(limit("site_photo", 40, 600))])
async def add_photo(file: UploadFile = File(...), auth: Auth = Depends(member)) -> dict:
    data = await file.read(storage.MAX_BYTES + 1)
    if not (file.content_type or "").startswith("image/"):
        raise api_error(422, "invalid_file", "Envoyez une photo (JPEG, PNG ou WebP).")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        n = await fetch_one(conn, "SELECT count(*)::int AS n FROM site_photo WHERE plan_id IS NULL")
        if n["n"] >= MAX_PHOTOS:
            raise api_error(409, "limit_reached", "Trop de photos en attente. Celles sans plan s'effacent après 7 jours.")
        try:
            key = await asyncio.to_thread(storage.save, str(auth.tenant_id), data, file.content_type or "")
        except storage.StorageError as exc:
            raise api_error(422, "invalid_file", str(exc)) from None
        r = await fetch_one(conn, "INSERT INTO site_photo (tenant_id, user_id, storage_key, mime_type, size_bytes) VALUES (:t, :u, :k, :m, :z) RETURNING id", t=auth.tenant_id, u=auth.user_id, k=key, m=file.content_type, z=len(data))
    return {"id": str(r["id"]), "url": f"/api/plans-cotes/photos/{r['id']}"}


@router.get("/photos/{photo_id}")
async def photo(photo_id: UUID, auth: Auth = Depends(member)) -> Response:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        r = await fetch_one(conn, "SELECT storage_key, mime_type FROM site_photo WHERE id = :i", i=photo_id)
    if not r:
        raise api_error(404, "not_found", "Photo introuvable.")
    return Response(content=await asyncio.to_thread(storage.read, r["storage_key"]), media_type=r["mime_type"], headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"})


@router.get("")
async def everything(auth: Auth = Depends(member)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready56(conn):
            return []
        rows = await fetch_all(conn, "SELECT id, title, client_name, created_at, updated_at FROM plan_doc ORDER BY created_at DESC LIMIT 200")
    return [{"id": str(r["id"]), "title": r["title"], "client_name": r["client_name"], "created_at": r["created_at"].isoformat(), "svg": f"/api/plans-cotes/{r['id']}/vues/0?v={int(r['updated_at'].timestamp() * 1000)}"} for r in rows]


@router.post("", status_code=201, dependencies=[Depends(limit("plan_write", 120, 600))])
async def create(body: PlanIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        return await write(conn, auth, body)


@router.get("/{plan_id}")
async def read(plan_id: UUID, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        return view(await load(conn, plan_id), await photos_of(conn, plan_id))


@router.put("/{plan_id}", dependencies=[Depends(limit("plan_write", 120, 600))])
async def replace(plan_id: UUID, body: PlanIn, auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        return await write(conn, auth, body, plan_id)


@router.delete("/{plan_id}")
async def remove(plan_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Le plan et ses photos, tout de suite."""
    from .privacy import _delete_files
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        await load(conn, plan_id)
        keys = [r["storage_key"] for r in await fetch_all(conn, "DELETE FROM site_photo WHERE plan_id = :p RETURNING storage_key", p=plan_id)]
        await execute(conn, "DELETE FROM plan_doc WHERE id = :p", p=plan_id)
        await audit(conn, auth, "plan.supprime", str(plan_id))
    await asyncio.to_thread(_delete_files, keys)
    return {"ok": True}


@router.get("/{plan_id}/vues/{n}")
async def drawing(plan_id: UUID, n: int, auth: Auth = Depends(member)) -> Response:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        r = await load(conn, plan_id)
    views = dessiner(Plan(**r["spec"]), ECRAN).vues
    if not 0 <= n < len(views):
        raise api_error(404, "not_found", "Vue introuvable.")
    return Response(content=views[n].svg(), media_type="image/svg+xml", headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "Cache-Control": "private, max-age=3600"})


@router.get("/{plan_id}/pdf")
async def pdf(plan_id: UUID, auth: Auth = Depends(member)) -> Response:
    from ..plan_pdf import render
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        r, c = await load(conn, plan_id), await devis.company(conn, auth.tenant_id)
        shot = await fetch_one(conn, "SELECT storage_key FROM site_photo WHERE plan_id = :p ORDER BY created_at LIMIT 1", p=plan_id)
    plan = Plan(**r["spec"])

    def make() -> bytes:
        return render(dessiner(plan), titre=r["title"], client=r["client_name"], societe=c.nom, jour=devis.when(r["created_at"].date()), note=plan.note, photo=storage.read(shot["storage_key"]) if shot else None)
    return devis._file(await asyncio.to_thread(make), "Plan-" + ("".join(ch if ch.isalnum() else "-" for ch in r["title"])[:60].strip("-") or "Veanio"))
