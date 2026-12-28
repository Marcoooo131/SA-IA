"""Veanio Local, côté serveur : relier un ordinateur, lui confier une tâche précise, recevoir le résultat.

Le partage des rôles :
- l'ordinateur décide de ce qu'il accepte : la liste des dossiers est chez lui, et le serveur ne peut ni la lire en entier ni l'élargir ;
- le serveur ne sait demander que quatre choses (`KINDS`) : chercher un document, l'ouvrir à l'écran, écrire un nouveau fichier, interroger un modèle local ;
- aucune commande, aucun script : ce canal ne transporte pas de code.
L'ordinateur s'identifie avec un jeton remis une seule fois. Il est à la personne qui l'a relié : personne d'autre ne peut s'en servir.
Ce qu'il répond s'efface au bout de 24 heures.
"""
from __future__ import annotations

import asyncio
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from ..brain.adapters import Down, Model
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, j, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..ratelimit import hit, limit
from ..security import new_token, token_hash
from . import lots
from .privacy import audit

router = APIRouter(prefix="/api/connect/computers", tags=["Veanio Local"])
device_router = APIRouter(prefix="/api/local", tags=["Veanio Local"], dependencies=[Depends(limit("veanio_local", 900, 600))])
member = require_role("member")
KINDS = ("chercher", "ouvrir", "ecrire", "modele")
CODE_MIN, ALIVE, WAIT = 10, timedelta(seconds=75), 20     # durée du code (minutes) ; vu il y a moins de 75 s = allumé ; attente d'une demande (secondes)
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"             # sans I, O, 0, 1 : le code se recopie à la main


_bells: dict[str, asyncio.Event] = {}


def _ring(key: Any) -> None:
    if bell := _bells.get(str(key)):
        bell.set()


async def _nap(key: Any, seconds: float) -> None:
    """Attend que quelque chose arrive, ou un moment. Une seule instance de l'API : la sonnerie suffit, la relecture couvre le reste."""
    bell = _bells.setdefault(str(key), asyncio.Event())
    try:
        await asyncio.wait_for(bell.wait(), seconds)
        await asyncio.sleep(0.1)   # laisse la transaction d'en face se terminer
    except TimeoutError:
        pass
    finally:
        bell.clear()


def _hash(code: str) -> bytes:
    return token_hash("code:" + "".join(c for c in code.upper() if c.isalnum()))


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _out(c: dict) -> dict:
    return {"id": str(c["id"]), "label": c["label"], "system": c["system"], "version": c["version"], "folders": c["folders"], "models": c["models"], "online": bool(c["last_seen_at"] and _now() - c["last_seen_at"] < ALIVE),
            "last_seen_at": c["last_seen_at"].isoformat() if c["last_seen_at"] else None, "waiting": c["token_hash"] is None}


async def mine(conn, auth: Auth) -> list[dict]:
    return await fetch_all(conn, "SELECT * FROM veanio_computer WHERE user_id = :u AND token_hash IS NOT NULL ORDER BY last_seen_at DESC NULLS LAST", u=auth.user_id)


async def ready_one(conn, auth: Auth) -> dict | None:
    """L'ordinateur allumé de cette personne, s'il y en a un."""
    return next((c for c in await mine(conn, auth) if c["last_seen_at"] and _now() - c["last_seen_at"] < ALIVE), None)


# ----------------------------------------------------------------------------- côté professionnel (session)

@router.get("")
async def read(auth: Auth = Depends(member)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        if not await lots.ready53(conn):
            return {"ready": False, "computers": []}
        return {"ready": True, "computers": [_out(c) for c in await mine(conn, auth)]}


@router.post("", status_code=201, dependencies=[Depends(limit("computer_code", 20, 3600))])
async def start(auth: Auth = Depends(member)) -> dict:
    """Un code à usage unique, à recopier dans le programme Veanio Local. Il ne sert à rien une fois utilisé ou après dix minutes."""
    code = "".join(secrets.choice(ALPHABET) for _ in range(8))
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        if (await fetch_one(conn, "SELECT is_demo FROM tenant WHERE id = :t", t=auth.tenant_id))["is_demo"]:
            raise api_error(409, "demo", "On ne relie pas d'ordinateur à l'espace d'essai. Créez votre compte pour l'utiliser.")
        await execute(conn, "DELETE FROM veanio_computer WHERE user_id = :u AND token_hash IS NULL", u=auth.user_id)
        if len(await mine(conn, auth)) >= 3:
            raise api_error(409, "limit_reached", "Trois ordinateurs sont déjà reliés. Retirez-en un d'abord.")
        await execute(conn, "INSERT INTO veanio_computer (tenant_id, user_id, code_hash, code_until) VALUES (:t, :u, :h, now() + make_interval(mins => :m))", t=auth.tenant_id, u=auth.user_id, h=_hash(code), m=CODE_MIN)
    return {"code": f"{code[:4]}-{code[4:]}", "minutes": CODE_MIN, "site": get_settings().public_base_url.rstrip("/")}


@router.delete("/{computer_id}")
async def remove(computer_id: UUID, auth: Auth = Depends(member)) -> dict:
    """Son jeton ne vaut plus rien aussitôt, et ses réponses gardées sont effacées."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need53(conn)
        c = await fetch_one(conn, "DELETE FROM veanio_computer WHERE id = :i AND user_id = :u RETURNING label", i=computer_id, u=auth.user_id)
        if not c:
            raise api_error(404, "not_found", "Ordinateur introuvable.")
        await audit(conn, auth, "ordinateur.retire", str(computer_id), {"nom": c["label"]})
    return {"ok": True}


# ----------------------------------------------------------------------------- confier une tâche

async def give(conn, auth: Auth, kind: str, args: dict, *, mission_id=None, seconds: int = 600) -> dict:
    """Met une tâche en attente pour l'ordinateur allumé de la personne."""
    if kind not in KINDS:
        raise ValueError(kind)
    c = await ready_one(conn, auth)
    if not c:
        known = await mine(conn, auth)
        raise api_error(409, "computer_off", f"« {known[0]['label']} » ne répond pas. Vérifiez qu'il est allumé et que Veanio Local est ouvert." if known
                        else "Aucun ordinateur n'est relié. Cela se fait dans Veanio, onglet Connexions.")
    job = await fetch_one(conn, "INSERT INTO veanio_job (tenant_id, computer_id, mission_id, kind, args, expires_at) VALUES (:t, :c, :m, :k, CAST(:a AS jsonb), now() + make_interval(secs => :s)) RETURNING id",
                          t=auth.tenant_id, c=c["id"], m=mission_id, k=kind, a=j(args), s=seconds)
    _ring(c["id"])
    return {"id": job["id"], "computer": c["label"]}


async def result(tenant_id, job_id, seconds: float) -> dict | None:
    """Attend la réponse un moment. Rien : l'ordinateur n'a pas encore fini."""
    try:
        return await _result(tenant_id, job_id, seconds)
    finally:
        _bells.pop(str(job_id), None)


async def _result(tenant_id, job_id, seconds: float) -> dict | None:
    end = asyncio.get_running_loop().time() + seconds
    while True:
        async with tx(tenant_id=tenant_id) as conn:
            r = await fetch_one(conn, "SELECT status, result FROM veanio_job WHERE id = :i", i=job_id)
        if not r or r["status"] in ("fait", "echec", "expire"):
            return r or {"status": "expire", "result": None}
        if asyncio.get_running_loop().time() >= end:
            return None
        await _nap(job_id, min(2.0, max(0.05, end - asyncio.get_running_loop().time())))


# ----------------------------------------------------------------------------- modèles locaux

async def models(conn, auth: Auth) -> list[Model]:
    """Les modèles que l'ordinateur allumé a vraiment, d'après son propre inventaire."""
    c = await ready_one(conn, auth)
    return [Model(f"local:{n}", "local", n, n, f"votre ordinateur ({c['label']})", usd_in=0, usd_out=0, computer=(auth, n)) for n in c["models"][:5]] if c else []


async def think(ref: tuple[Auth, str], body: dict) -> dict:
    """La question part vers l'ordinateur de la personne, et nulle part ailleurs."""
    auth, _ = ref
    try:
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            job = await give(conn, auth, "modele", body, seconds=120)
    except Exception as exc:  # noqa: BLE001 — ordinateur éteint entre-temps
        raise Down("ordinateur éteint") from exc
    r = await result(auth.tenant_id, job["id"], 110)
    async with tx(tenant_id=auth.tenant_id) as conn:   # la conversation n'est pas gardée ici
        await execute(conn, "DELETE FROM veanio_job WHERE id = :i", i=job["id"])
    if not r or r["status"] != "fait" or not isinstance(r["result"], dict):
        raise Down("le modèle local n'a pas répondu")
    return r["result"]


# ----------------------------------------------------------------------------- côté ordinateur (jeton)

class PairIn(BaseModel):
    code: str = Field(min_length=8, max_length=12)
    label: str = Field(min_length=1, max_length=60)
    system: str = Field(default="", max_length=60)
    version: str = Field(default="", max_length=20)


@device_router.post("/pair", status_code=201, dependencies=[Depends(limit("computer_pair", 10, 600))])
async def pair(body: PairIn) -> dict:
    hit("computer_pair_all", 300, 600)   # le code est court : les essais sont comptés, toutes adresses confondues
    token = new_token()
    async with tx() as conn:
        row = await fetch_one(conn, "SELECT id FROM veanio_computer_pair(:c, :k, :l, :s, :v)", c=_hash(body.code), k=token_hash(token), l=body.label.strip() or "Ordinateur", s=body.system, v=body.version) if await lots.ready53(conn) else None
        me = await fetch_one(conn, "SELECT id, tenant_id, user_id FROM veanio_computer_find(:h)", h=token_hash(token)) if row else None
    if not me:
        raise api_error(404, "code_unknown", "Ce code n'est pas valable, ou il a plus de dix minutes. Demandez-en un autre dans Veanio.")
    async with tx(tenant_id=me["tenant_id"], user_id=me["user_id"]) as conn:
        await execute(conn, "INSERT INTO audit_log (tenant_id, actor_user_id, actor_kind, action, target, data) VALUES (:t, :u, 'user', 'ordinateur.relie', :i, CAST(:d AS jsonb))", t=me["tenant_id"], u=me["user_id"], i=str(me["id"]), d=j({"nom": body.label}))
        t = await fetch_one(conn, "SELECT name FROM tenant WHERE id = :t", t=me["tenant_id"])
    return {"token": token, "company": t["name"]}


async def current_computer(request: Request) -> dict[str, Any]:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    me = None
    if scheme.lower() == "bearer" and token:
        async with tx() as conn:
            me = await fetch_one(conn, "SELECT id, tenant_id, user_id FROM veanio_computer_find(:h)", h=token_hash(token.strip())) if await lots.ready53(conn) else None
    if not me:
        raise api_error(401, "computer_unknown", "Cet ordinateur n'est plus relié à Veanio.")
    return me


class HelloIn(BaseModel):
    folders: list[str] = Field(default_factory=list, max_length=20)
    models: list[str] = Field(default_factory=list, max_length=40)
    version: str = Field(default="", max_length=20)


@device_router.post("/hello")
async def hello(body: HelloIn, me: dict = Depends(current_computer)) -> dict:
    """Ce que l'ordinateur accepte de dire de lui : le nom des dossiers ouverts à Veanio et ses modèles d'IA."""
    async with tx(tenant_id=me["tenant_id"], user_id=me["user_id"]) as conn:
        await execute(conn, "UPDATE veanio_computer SET folders = :f, models = :m, version = :v, last_seen_at = now() WHERE id = :i",
                      f=[x[:80] for x in body.folders], m=[x[:80] for x in body.models], v=body.version, i=me["id"])
        await execute(conn, "UPDATE veanio_job SET status = 'expire', done_at = now() WHERE computer_id = :i AND status = 'envoye'", i=me["id"])   # interrompue par un arrêt : jamais refaite toute seule
    return {"ok": True}


@device_router.get("/next")
async def next_job(me: dict = Depends(current_computer)) -> dict:
    """La prochaine tâche, attendue jusqu'à vingt secondes. Une tâche n'est donnée qu'une fois."""
    end, first = asyncio.get_running_loop().time() + WAIT, True
    while True:
        async with tx(tenant_id=me["tenant_id"], user_id=me["user_id"]) as conn:
            if first:
                seen = await fetch_one(conn, "UPDATE veanio_computer SET last_seen_at = now() WHERE id = :i RETURNING id", i=me["id"])
                if not seen:
                    raise api_error(401, "computer_unknown", "Cet ordinateur n'est plus relié à Veanio.")
            job = await fetch_one(conn, "UPDATE veanio_job SET status = 'envoye' WHERE id = (SELECT id FROM veanio_job WHERE computer_id = :i AND status = 'attente' AND expires_at > now()"
                                        " ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id, kind, args", i=me["id"])
        if job:
            return {"job": {"id": str(job["id"]), "kind": job["kind"], "args": job["args"]}}
        first, left = False, end - asyncio.get_running_loop().time()
        if left <= 0:
            return {"job": None}
        await _nap(me["id"], min(3.0, left))


class DoneIn(BaseModel):
    ok: bool
    result: dict[str, Any] = Field(default_factory=dict)


@device_router.post("/jobs/{job_id}")
async def done(job_id: UUID, body: DoneIn, me: dict = Depends(current_computer)) -> dict:
    text = j(body.result)
    if len(text) > 200_000:
        raise api_error(413, "too_big", "Réponse trop longue.")
    async with tx(tenant_id=me["tenant_id"], user_id=me["user_id"]) as conn:
        row = await fetch_one(conn, "UPDATE veanio_job SET status = :s, result = CAST(:r AS jsonb), done_at = now() WHERE id = :i AND computer_id = :c AND status = 'envoye' RETURNING mission_id",
                              s="fait" if body.ok else "echec", r=text, i=job_id, c=me["id"])
        if row and row["mission_id"]:
            await execute(conn, "UPDATE veanio_mission SET wake_at = now() WHERE id = :m AND ended_at IS NULL", m=row["mission_id"])
        await execute(conn, "UPDATE veanio_computer SET last_seen_at = now() WHERE id = :c", c=me["id"])
    _ring(job_id)
    return {"ok": bool(row)}
