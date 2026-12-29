"""Création d'un espace entreprise complet à partir d'un modèle métier."""
import re
import secrets
import unicodedata
from datetime import time
from uuid import UUID, uuid4

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from ..db import execute, fetch_one, is_sqlstate, j, set_tenant
from ..flows.schema import FlowDefinition
from ..flows.templates import DEFAULT_HOURS, get_template
from ..langues import TIMEZONES, Country, Lang, localized_template


def slugify(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")
    slug = slug[:50].strip("-")
    return slug if len(slug) >= 3 else f"{slug or 'entreprise'}-rdv"


async def _insert_tenant(conn: AsyncConnection, tid: UUID, name: str, vertical: str, email: str) -> str:
    base = slugify(name)
    for attempt in range(12):
        # Quelques numéros lisibles, puis un tirage : un nom très porté (ou la démo un jour d'affluence) ne bloque personne.
        slug = base if attempt == 0 else f"{base}-{attempt + 1}" if attempt < 6 else f"{base}-{secrets.token_hex(3)}"
        try:
            async with conn.begin_nested():
                await execute(
                    conn,
                    "INSERT INTO tenant (id, slug, name, vertical, notification_email, public_profile)"
                    " VALUES (:id, :slug, :name, :vertical, :email, CAST(:profile AS jsonb))",
                    id=tid, slug=slug, name=name, vertical=vertical, email=email,
                    profile=j({"tagline": "", "description": "", "phone": "", "email": "",
                               "address": "", "service_area": "", "reassurance": []}),
                )
            return slug
        except IntegrityError as exc:
            if not is_sqlstate(exc, "23505"):
                raise
    raise RuntimeError("impossible de générer un identifiant d'URL unique")


async def create_tenant(
    conn: AsyncConnection, *, name: str, vertical: str, owner_id: UUID, owner_name: str, owner_email: str,
    language: Lang = "fr", country: Country = "FR",
) -> tuple[UUID, str]:
    template = localized_template(get_template(vertical), language)
    vertical = template["code"]
    tid = uuid4()
    await set_tenant(conn, tid)
    slug = await _insert_tenant(conn, tid, name, vertical, owner_email)
    # Chaque nouvelle page naît avec sa propre composition (modèle, couleurs, police) tirée de ce nombre.
    await execute(conn, "UPDATE tenant SET branding = CAST(:b AS jsonb) WHERE id = :t",
                  b=j({"page": {"auto": True, "seed": secrets.randbelow(2_000_000_000) + 1}}), t=tid)
    if language != "fr" or country != "FR":
        await execute(conn, "UPDATE tenant SET timezone = :tz, holidays_country = :c, settings = settings || CAST(:s AS jsonb) WHERE id = :t",
                      tz=TIMEZONES[country], c=country, s=j({"language": language, "country": country}), t=tid)
    await execute(conn, "INSERT INTO membership (tenant_id, user_id, role) VALUES (:t, :u, 'owner')", t=tid, u=owner_id)

    plan = await fetch_one(conn, "SELECT id FROM plan WHERE code = 'unique'")
    await execute(
        conn,
        "INSERT INTO subscription (tenant_id, plan_id, status, trial_ends_at)"
        " VALUES (:t, :p, 'trialing', now() + make_interval(days => :d))",
        t=tid, p=plan["id"], d=get_settings().trial_days,
    )
    from .reports import schedule_next
    await schedule_next(conn, tid)

    res = await fetch_one(
        conn, "INSERT INTO resource (tenant_id, user_id, name) VALUES (:t, :u, :n) RETURNING id",
        t=tid, u=owner_id, n=owner_name,
    )
    for weekday, start, end in template.get("hours", DEFAULT_HOURS):
        await execute(
            conn,
            "INSERT INTO availability_rule (tenant_id, resource_id, weekday, start_time, end_time)"
            " VALUES (:t, :r, :w, :s, :e)",
            t=tid, r=res["id"], w=weekday, s=time.fromisoformat(start), e=time.fromisoformat(end),
        )

    for svc in template["services"]:
        row = await fetch_one(
            conn,
            "INSERT INTO service (tenant_id, key, name, description, meeting_type, duration_min,"
            " buffer_before_min, buffer_after_min, slot_interval_min, min_notice_min, max_horizon_days, created_at)"
            # clock_timestamp() : garde l'ordre du modèle (now() est identique pour toute la transaction).
            " VALUES (:t, :key, :name, :description, :meeting_type, :duration_min, :bb, :ba, :si, :mn, :mh,"
            " clock_timestamp()) RETURNING id",
            t=tid, key=svc["key"], name=svc["name"], description=svc.get("description"),
            meeting_type=svc["meeting_type"], duration_min=svc["duration_min"],
            bb=svc.get("buffer_before_min", 0), ba=svc.get("buffer_after_min", 0), si=svc.get("slot_interval_min", 30),
            mn=svc.get("min_notice_min", 120), mh=svc.get("max_horizon_days", 60),
        )
        await execute(
            conn, "INSERT INTO service_resource (tenant_id, service_id, resource_id) VALUES (:t, :s, :r)",
            t=tid, s=row["id"], r=res["id"],
        )

    definition = FlowDefinition.model_validate(template["flow"])
    flow = await fetch_one(
        conn,
        "INSERT INTO flow (tenant_id, name, template_code, is_default) VALUES (:t, :n, :c, true) RETURNING id",
        t=tid, n=f"{'Percurso' if language == 'pt' else 'Parcours'} {template['label'].lower()}", c=vertical,
    )
    version = await fetch_one(
        conn,
        "INSERT INTO flow_version (tenant_id, flow_id, version, definition, published_at, created_by)"
        " VALUES (:t, :f, 1, CAST(:d AS jsonb), now(), :u) RETURNING id",
        t=tid, f=flow["id"], d=definition.model_dump_json(by_alias=True, exclude_none=True), u=owner_id,
    )
    await execute(conn, "UPDATE flow SET published_version_id = :v WHERE id = :f", v=version["id"], f=flow["id"])
    return tid, slug
