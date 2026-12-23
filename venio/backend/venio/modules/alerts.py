"""Être prévenu d'une panne avant les clients : erreurs du serveur, tâches de fond, base en retard sur le code.

Chaque type d'erreur est compté une seule fois en base (table app_error, visible dans le back-office) et signalé par
e-mail à l'équipe, au plus toutes les 6 heures. Aucune donnée de client n'est gardée : ni les paramètres des requêtes,
ni le contenu des formulaires, ni l'adresse complète appelée.
"""
from __future__ import annotations

import hashlib
import logging
import re
import time
import traceback
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from ..errors import api_error

router = APIRouter(prefix="/api/crm/pannes", tags=["back-office"])
viewer, support = require_staff("viewer"), require_staff("support")
log = logging.getLogger("venio.alerts")
MIGRATIONS = Path(__file__).parent.parent / "migrations"
_last_mail: dict[str, float] = {}   # secours quand la base est injoignable


def describe(exc: BaseException) -> tuple[str, str]:
    """(message sans donnée personnelle, endroit du code)."""
    orig = getattr(exc, "orig", None) or exc
    text = str(orig).strip().split("\n")[0] if orig is not exc or type(exc).__module__ == "builtins" else ""
    text = re.sub(r"<class '[\w.]+'>:\s*", "", text)
    text = re.sub(r"'[^']*'|«[^»]*»", "'…'", text)                       # valeurs citées
    text = re.sub(r"\S+@\S+", "…", text)
    text = re.sub(r"\+?\d[\d .-]{6,}\d", "…", text)                       # numéros
    text = re.sub(r"\([^)]*\)=\([^)]*\)", "(…)", text)                     # « Key (email)=(…) »
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if "/venio/" in f.filename]
    where = f"{Path(frames[-1].filename).name}:{frames[-1].name}" if frames else ""
    cause = getattr(orig, "__cause__", None)
    return f"{type(cause or orig).__name__}: {text}"[:400].rstrip(": "), where


async def _mail(subject: str, body: str) -> None:
    from .account_mail import send
    to = get_settings().alert_email or get_settings().sales_inbox
    if to:
        await send(to, subject, body)


async def record(exc: BaseException, place: str) -> None:
    """Compte l'erreur et prévient l'équipe si besoin. Ne lève jamais : une alerte ne doit pas aggraver une panne."""
    try:
        message, where = describe(exc)
        await raise_alert(place, message, where)
    except Exception:  # noqa: BLE001
        log.exception("alerte non enregistrée")


async def raise_alert(place: str, message: str, where: str = "") -> None:
    signature = hashlib.sha256(f"{place}|{where}|{message.split(':')[0]}".encode()).hexdigest()[:32]
    try:
        async with tx() as conn:
            row = await fetch_one(conn, "SELECT app_error_record(:s, :p, :m) AS notify", s=signature, p=f"{place} · {where}".strip(" ·"), m=message)
        notify = row["notify"]
    except Exception:  # noqa: BLE001 — base injoignable ou migration absente : limite gardée en mémoire
        notify = time.monotonic() - _last_mail.get(signature, float("-inf")) > 6 * 3600
        if notify:
            _last_mail[signature] = time.monotonic()
    if notify:
        s = get_settings()
        await _mail(f"Veanio, erreur à regarder : {place}"[:150],
                    f"Une erreur vient de se produire sur Veanio.\n\nOù : {place}\nCode : {where or 'non précisé'}\nErreur : {message}\n\n"
                    f"Détail et nombre de fois : {s.public_base_url}/crm/pannes\n\n"
                    "Tu ne recevras pas d'autre e-mail pour cette même erreur avant 6 heures.")


# ----------------------------------------------------------------------------- la base est-elle à jour ?

def _expected() -> dict[str, tuple[set[str], set[tuple[str, str]]]]:
    """Tables et colonnes créées par chaque fichier de migration."""
    out = {}
    for path in sorted(MIGRATIONS.glob("*.sql")):
        sql = re.sub(r"--[^\n]*", "", path.read_text(encoding="utf-8"))
        tables = {t.lower() for t in re.findall(r"^\s*CREATE TABLE (?:IF NOT EXISTS )?(\w+)\s*\(", sql, re.M | re.I)}
        columns = set()
        for table, body in re.findall(r"^\s*ALTER TABLE (?:ONLY )?(?:IF EXISTS )?(\w+)\s([^;]*);", sql, re.M | re.I):
            columns |= {(table.lower(), c.lower()) for c in re.findall(r"ADD COLUMN (?:IF NOT EXISTS )?(\w+)", body, re.I)}
        out[path.name] = (tables, columns)
    return out


async def pending_migrations(conn) -> list[str]:
    """Migrations dont les tables ou colonnes manquent en base (le journal n'est pas tenu quand le SQL est collé à la main)."""
    rows = await fetch_all(conn, "SELECT c.relname AS t, a.attname AS c FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid"
                                 " JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')"
                                 " AND a.attnum > 0 AND NOT a.attisdropped")
    have = {(r["t"], r["c"]) for r in rows}
    tables = {t for t, _ in have}
    return [name for name, (t, c) in _expected().items() if t - tables or c - have]


async def check_schema() -> list[str]:
    """Au démarrage : signale tout de suite une base en retard, au lieu d'attendre qu'un client tombe sur l'erreur."""
    try:
        async with tx() as conn:
            missing = await pending_migrations(conn)
    except Exception as exc:  # noqa: BLE001
        log.exception("base injoignable au démarrage")
        await record(exc, "démarrage du serveur")
        return []
    if missing:
        log.error("base en retard, SQL à passer : %s", ", ".join(missing))
        await raise_alert("base de données en retard", "SQL à passer dans Supabase : " + ", ".join(missing))
    return missing


# ----------------------------------------------------------------------------- back-office

@router.get("")
async def list_errors(staff: Staff = Depends(viewer)) -> dict[str, Any]:
    async with tx(user_id=staff.user_id) as conn:
        missing = await pending_migrations(conn)
        ok = await fetch_one(conn, "SELECT to_regclass('app_error') IS NOT NULL AS ok")
        rows = await fetch_all(conn, "SELECT signature, place, message, count, first_at, last_at, resolved_at FROM app_error"
                                     " WHERE last_at > now() - interval '60 days' ORDER BY resolved_at IS NOT NULL, last_at DESC LIMIT 100") if ok["ok"] else []
    s = get_settings()
    return {"errors": rows, "missing_migrations": missing, "alert_email": s.alert_email or s.sales_inbox, "mail_ready": s.email_provider != "log"}


@router.post("/{signature}/resolue")
async def resolve(signature: str, staff: Staff = Depends(support)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        if not await fetch_one(conn, "SELECT 1 FROM app_error WHERE signature = :s", s=signature):
            raise api_error(404, "not_found", "Erreur introuvable.")
        await execute(conn, "UPDATE app_error SET resolved_at = now() WHERE signature = :s", s=signature)
    return {"ok": True}
