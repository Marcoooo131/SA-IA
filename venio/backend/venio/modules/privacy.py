"""Données personnelles : suppression d'un prospect, export des données de l'entreprise, journal d'activité,
et application quotidienne des durées de conservation (fonction SQL purge_retention, migration 0009)."""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response

from .. import storage
from . import clients, lots, staffing, support
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Auth, require_role
from ..errors import api_error
from ..telephony.phone import normalize

router = APIRouter(prefix="/api", tags=["données personnelles"])
admin = require_role("admin")
owner = require_role("owner")
log = logging.getLogger("venio.privacy")

ACTION_LABELS = {
    "case_file.view": "Consultation d'un dossier",
    "file.download": "Ouverture d'un fichier",
    "contact.delete": "Suppression d'un client et de ses données",
    "data.export": "Export des données de l'entreprise",
    "flow.publish": "Publication du parcours",
    "case_file.status": "Changement de statut d'un dossier",
    "client.update": "Fiche client corrigée",
    "client.refuse": "Client refusé en ligne",
    "client.accept": "Client de nouveau accepté en ligne",
    "client.import": "Liste de clients importée",
    "client.file.add": "Fichier ajouté à une fiche client",
    "client.file.delete": "Fichier retiré d'une fiche client",
    "stock.remove": "Produit retiré du stock",
    "data.classeur": "Classeur Excel téléchargé",
    "client.merge": "Fiches clients fusionnées",
    "client.unmerge": "Fusion de fiches annulée",
    "client.split": "Fiche client séparée",
    "campaign.send": "Campagne envoyée",
    "assistant.action": "Action confirmée depuis l'assistant",
    "autonomie.action": "Proposition de Veanio acceptée",
    "autonomie.seul": "Action faite seul par Veanio, dans la limite autorisée",
    "autonomie.retour": "Action de Veanio annulée",
    "autonomie.reglage": "Autonomie de Veanio modifiée",
    "mission.validee": "Mission validée",
    "automatisation.creee": "Automatisation créée",
    "automatisation.modifiee": "Automatisation modifiée",
    "automatisation.supprimee": "Automatisation supprimée",
    "connecteur.cree": "Connecteur personnalisé ajouté",
    "connecteur.supprime": "Connecteur personnalisé supprimé",
    "ordinateur.relie": "Ordinateur relié",
    "ordinateur.retire": "Ordinateur retiré",
    "ia.reglage": "Modèles d'IA autorisés modifiés",
    "team.role": "Droits d'une personne modifiés",
    "phone.connect": "Réponse automatique activée sur un téléphone",
    "employee.erase": "Données RH d'une personne effacées",
    "employee.export": "Export du récapitulatif des employés",
    "google.connect": "Connexion de la fiche Google",
    "google.publish": "Lien de réservation publié sur la fiche Google",
    "google.unpublish": "Lien de réservation retiré de la fiche Google",
    "google.disconnect": "Déconnexion de la fiche Google",
    "instagram.connect": "Compte Instagram relié",
    "instagram.validate": "Publication Instagram validée",
    "instagram.unvalidate": "Publication Instagram repassée en brouillon",
    "instagram.disconnect": "Compte Instagram déconnecté",
    "muse.connect": "Clé créée pour Muse",
    "muse.disconnect": "Accès de Muse retiré",
}


async def audit(conn, auth: Auth, action: str, target: str | None = None, data: dict | None = None) -> None:
    await execute(
        conn,
        "INSERT INTO audit_log (tenant_id, actor_user_id, actor_kind, action, target, data)"
        " VALUES (:t, :u, 'user', :a, :c, CAST(:d AS jsonb))",
        t=auth.tenant_id, u=auth.user_id, a=action, c=target, d=json.dumps(data or {}),
    )


def _delete_files(keys: list[str]) -> None:
    for key in keys:
        try:
            storage.delete(key)
        except Exception:
            log.exception("Fichier non supprimé du stockage : %s", key)


async def erase_contacts(conn, ids: list[UUID], phones: list[str]) -> tuple[dict[str, int], list[str]]:
    """Efface des demandes et tout ce qui en dépend. Rend les totaux et les fichiers à retirer du stockage après validation."""
    cases = "SELECT id FROM case_file WHERE contact_id = ANY(:c)"
    sessions = f"SELECT id FROM intake_session WHERE case_file_id IN ({cases})"
    keys = [r["storage_key"] for r in await fetch_all(
        conn, f"SELECT storage_key FROM file_object WHERE case_file_id IN ({cases}) OR intake_session_id IN ({sessions})", c=ids)]
    await execute(conn, f"DELETE FROM file_object WHERE case_file_id IN ({cases}) OR intake_session_id IN ({sessions})", c=ids)
    if await lots.ready40(conn):
        keys += [r["storage_key"] for r in await fetch_all(conn, "DELETE FROM file_object WHERE contact_id = ANY(:c) RETURNING storage_key", c=ids)]
    bookings = await fetch_one(conn, f"WITH d AS (DELETE FROM booking WHERE case_file_id IN ({cases}) RETURNING 1) SELECT count(*)::int AS n FROM d", c=ids)
    await execute(conn, f"DELETE FROM intake_session WHERE id IN ({sessions})", c=ids)
    await execute(conn, "DELETE FROM external_booking WHERE contact_id = ANY(:c)", c=ids)
    calls = await fetch_one(conn, "WITH d AS (DELETE FROM call WHERE from_number = ANY(:p) RETURNING 1) SELECT count(*)::int AS n FROM d", p=phones)
    await execute(conn, "DELETE FROM contact WHERE id = ANY(:c)", c=ids)   # demandes, notes, consentements, messages, carte de fidélité
    return {"bookings": bookings["n"], "calls": calls["n"]}, keys


@router.delete("/contacts/{contact_id}")
async def delete_contact(contact_id: UUID, auth: Auth = Depends(admin)) -> dict:
    """Droit à l'effacement : le client, ses demandes, réponses, photos, rendez-vous, messages et appels."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        contact = await fetch_one(conn, "SELECT id, phone FROM contact WHERE id = :c", c=contact_id)
        if not contact:
            raise api_error(404, "not_found", "Client introuvable.")
        phone = normalize(contact["phone"]) if contact["phone"] else None
        done, keys = await erase_contacts(conn, [contact_id], [phone] if phone else [])
        await audit(conn, auth, "contact.delete", str(contact_id),
                    {"rendez_vous": done["bookings"], "fichiers": len(keys), "appels": done["calls"]})
    await asyncio.to_thread(_delete_files, keys)
    return {"deleted": True, "bookings": done["bookings"], "files": len(keys), "calls": done["calls"]}


# Tables exportées (toutes celles de l'entreprise courante, la RLS limitant la lecture à celle-ci).
EXPORT_TABLES = ["tenant", "service", "resource", "availability_rule", "time_off", "flow", "flow_version", "contact",
                 "case_file", "intake_session", "booking", "booking_event", "note", "consent", "notification", "file_object",
                 "call", "missed_call_settings", "phone_exclusion", "subscription", "sms_credit_grant", "audit_log", "contact_request"]
SECRET_COLUMNS = {"resume_token_hash", "token_hash", "stripe_customer_id", "stripe_subscription_id", "access_enc"}


def _json(v: Any) -> Any:
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, (UUID, Decimal)):
        return str(v)
    if isinstance(v, (bytes, memoryview)):
        return None
    return v


@router.get("/export")
async def export(auth: Auth = Depends(owner)) -> Response:
    """Portabilité et réversibilité : toutes les données de l'entreprise, en JSON lisible."""
    out: dict[str, Any] = {"exported_at": datetime.now().isoformat(), "format": "venio-export-1"}
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        extra = ["employee_profile", "absence", "work_entry"] if await staffing.ready(conn) else []
        extra += ["promotion", "support_ticket", "support_message"] if await support.ready(conn) else []
        extra += ["client"] if await clients.ready(conn) else []
        extra += ["exchange", "message_template", "marketing_choice", "campaign", "campaign_recipient"] if await lots.ready(conn) else []
        extra += ["special_hours"] if await lots.ready40(conn) else []
        extra += ["phone_device"] if await lots.ready44(conn) else []
        extra += ["insta_account", "insta_publication", "insta_day", "insta_post"] if await lots.ready48(conn) else []
        extra += ["veanio_mission", "veanio_automation", "veanio_run"] if await lots.ready53(conn) else []
        extra += ["veanio_initiative", "veanio_task"] if await lots.ready51(conn) else []   # la mémoire est personnelle : chacun la relit dans son espace
        extra += ["stock_item", "stock_use", "stock_supplier", "stock_offer", "stock_order", "stock_order_line", "stock_move"] if await lots.ready52(conn) else []
        extra += ["service_extra", "booking_extra", "client_pack", "client_due"] if await lots.ready55(conn) else []
        for table in [*EXPORT_TABLES, *extra]:
            where = "id = :t" if table == "tenant" else "tenant_id = :t"
            rows = await fetch_all(conn, f"SELECT * FROM {table} WHERE {where}", t=auth.tenant_id)
            out[table] = [{k: _json(v) for k, v in r.items() if k not in SECRET_COLUMNS} for r in rows]
        await audit(conn, auth, "data.export", None, {k: len(v) for k, v in out.items() if isinstance(v, list)})
    body = json.dumps(out, ensure_ascii=False, indent=1, default=str)
    stamp = datetime.now().strftime("%Y-%m-%d")
    return Response(content=body, media_type="application/json", headers={
        "Content-Disposition": f'attachment; filename="venio-export-{stamp}.json"'})


@router.get("/audit")
async def audit_log(limit: int = Query(default=200, ge=1, le=500), auth: Auth = Depends(admin)) -> list[dict]:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        rows = await fetch_all(
            conn,
            "SELECT a.created_at, a.action, a.target, a.data, u.full_name AS actor, concat_ws(' ', k.first_name, k.last_name) AS person, s.summary FROM audit_log a"
            " LEFT JOIN assistant_action s ON a.action = 'assistant.action' AND s.id::text = a.target LEFT JOIN app_user u ON u.id = a.actor_user_id LEFT JOIN client k ON a.action LIKE 'client.%' AND k.id::text = a.target ORDER BY a.created_at DESC LIMIT :n", n=limit)
    return [{"created_at": r["created_at"].isoformat(), "action": r["action"],
             "label": ACTION_LABELS.get(r["action"].split(":")[0], r["action"]), "target": r["target"],
             "data": r["data"], "detail": _detail(r), "actor": r["actor"] or "Veanio"} for r in rows]


CHANGED = {"first_name": "prénom", "last_name": "nom", "phone": "téléphone", "email": "e-mail", "address": "adresse"}


def _detail(r: dict) -> str:
    """De qui il s'agit, et ce qui a changé : « Nora Benali : téléphone »."""
    if r["summary"]:   # une carte acceptée : ce qu'elle disait
        return r["summary"][:200]
    d = r["data"] or {}
    what = ", ".join(CHANGED.get(k, k) for k in d.get("champs", [])) if r["action"] == "client.update" else f"{d.get('ajoutes', 0)} ajoutés, {d.get('deja_connus', 0)} déjà connus" if r["action"] == "client.import" else ""
    return " : ".join(x for x in (r["person"], what) if x)


async def purge(conn) -> int:
    """Durées de conservation : appelé chaque jour par le worker."""
    keys = [r["purge_retention"] for r in await fetch_all(conn, "SELECT purge_retention()")]
    await fetch_all(conn, "SELECT purge_contact_requests()")
    if await lots.ready(conn):
        await fetch_all(conn, "SELECT purge_2030()")   # questions à l'assistant : 30 jours
    if await staffing.ready(conn):
        await fetch_all(conn, "SELECT purge_hr()")   # absences et heures : 5 ans
    if await lots.ready51(conn):
        await fetch_all(conn, "SELECT purge_autonomie()")   # journal de Veanio : 90 jours, tâches faites : 12 mois
    if await lots.ready53(conn):
        await fetch_all(conn, "SELECT purge_cerveau()")   # missions et automatisations : 90 jours, réponses d'un ordinateur : 24 heures
    if keys:
        await asyncio.to_thread(_delete_files, keys)
    return len(keys)
