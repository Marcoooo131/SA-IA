"""Démonstration interactive (05 §B.3) : un espace jetable par visiteur, sur le vrai moteur.

Garanties, appliquées côté serveur et testées :
- données fictives, entreprise clairement nommée comme exemple ;
- aucun email ni SMS réel : toute notification d'un espace de démonstration est enregistrée sans être envoyée ;
- aucun paiement possible ;
- suppression automatique après 2 heures ;
- limite de fréquence par adresse IP et nombre maximal d'espaces actifs.
"""
from __future__ import annotations

import secrets

from fastapi import APIRouter, Body, Depends, Response

from ..db import execute, fetch_one, j, tx
from ..errors import api_error
from ..ratelimit import limit
from ..security import hash_password, new_token, token_hash
from . import clients
from .identity import _open_session
from .provisioning import create_tenant

router = APIRouter(prefix="/api/demo", tags=["démonstration"])
MAX_ACTIVE = 300
DEMO_DOMAIN = "demo.venio.invalid"   # domaine réservé (RFC 2606) : aucun email ne peut y être livré
DEMO_NAME = "Rénovation Exemple"
# Démonstration par métier : nom fictif, expéditeur SMS (11 caractères max) et mention rassurante.
DEMOS = {
    "renovation": (DEMO_NAME, "RENOEXEMPLE", "Devis gratuit"),
    "coiffure": ("Salon Exemple", "SALONEXEMPL", "Au salon"),
    "ongles": ("Ongles Exemple", "ONGLEXEMPLE", "Au salon"),
}


async def purge(conn) -> int:
    return (await fetch_one(conn, "SELECT purge_demo_tenants() AS n"))["n"]


@router.post("/start", status_code=201, dependencies=[Depends(limit("demo_start", 6, 600))])
async def start(response: Response, vertical: str = Body("renovation", embed=True)) -> dict:
    vertical = vertical if vertical in DEMOS else "renovation"
    name, sender, badge = DEMOS[vertical]
    async with tx() as conn:
        await purge(conn)
        active = (await fetch_one(conn, "SELECT count(*) AS n FROM tenant WHERE is_demo"))
    if active and active["n"] >= MAX_ACTIVE:
        raise api_error(503, "demo_busy", "La démonstration est très demandée en ce moment. Réessayez dans quelques minutes.")
    email = f"visiteur-{secrets.token_hex(6)}@{DEMO_DOMAIN}"
    async with tx() as conn:
        user = await fetch_one(
            conn, "INSERT INTO app_user (email, full_name, password_hash) VALUES (:e, :n, :p) RETURNING id",
            e=email, n="Visiteur de la démo", p=hash_password(new_token()))
        tenant_id, slug = await create_tenant(
            conn, name=name, vertical=vertical, owner_id=user["id"],
            owner_name="Camille (démo)", owner_email=email)
        profile = {"tagline": "Entreprise fictive de démonstration : aucune donnée réelle, aucun envoi.",
                   "reassurance": [badge, "Données fictives"], "service_area": "Démonstration"}
        await execute(
            conn, "UPDATE tenant SET is_demo = true, public_profile = public_profile || CAST(:p AS jsonb) WHERE id = :t",
            p=j(profile), t=tenant_id)
        await execute(
            conn, "INSERT INTO missed_call_settings (tenant_id, enabled, config) VALUES (:t, true, CAST(:c AS jsonb))",
            t=tenant_id, c=j({"sender": sender}))
        line = await fetch_one(
            conn, "INSERT INTO telephony_line (tenant_id, label, business_number, mode, provider)"
                  " VALUES (:t, 'Ligne de démonstration', '+33100000000', 'simulator', 'simulator') RETURNING id", t=tenant_id)
        await execute(conn, "INSERT INTO telephony_endpoint (token_hash, tenant_id, line_id) VALUES (:h, :t, :l)",
                      h=token_hash(new_token()), t=tenant_id, l=line["id"])
    async with tx(tenant_id=tenant_id) as conn:
        await seed_showcase(conn, tenant_id)
    await _open_session(response, user["id"], tenant_id)
    return {"slug": slug, "name": name}


SHOWCASE = [  # clients fictifs : rendez-vous passés, avis, fiches clients
    ("Camille", "Roux", 5, "Réservé en deux minutes après un appel manqué, rendez-vous parfait. Je recommande !", "Merci Camille, à très vite !", 3),
    ("Nadia", "Benali", 5, "Très ponctuel et à l'écoute. Le rappel la veille est pratique.", None, 7),
    ("Julien", "Martin", 4, "Travail soigné, prix clair dès la réservation.", None, 12),
    ("Sarah", "Lemoine", 5, None, None, 18),
    ("Thomas", "Perrin", 4, "Bon accueil, un peu d'attente mais résultat au top.", "Merci Thomas, désolé pour l'attente ce jour-là.", 25),
]


async def seed_showcase(conn, tenant_id) -> None:
    """Remplit la démo pour montrer les avis, les fiches clients et la liste d'attente (tables absentes : ignoré)."""
    try:
        async with conn.begin_nested():
            svc = await fetch_one(conn, "SELECT id, name, duration_min FROM service WHERE is_active ORDER BY name LIMIT 1")
            res = await fetch_one(conn, "SELECT id FROM resource WHERE is_active LIMIT 1")
            if not svc or not res:
                return
            for i, (first, last, rating, comment, reply, days) in enumerate(SHOWCASE):
                email = f"{first.lower()}.{last.lower()}@exemple.fr"
                c = await fetch_one(conn, "INSERT INTO contact (tenant_id, first_name, last_name, email, phone) VALUES (:t, :f, :l, :e, :p) RETURNING id",
                                    t=tenant_id, f=first, l=last, e=email, p=f"+3361234567{i}")
                cf = await fetch_one(conn, "INSERT INTO case_file (tenant_id, contact_id, service_id, status, summary) VALUES (:t, :c, :s, 'done', :m) RETURNING id",
                                     t=tenant_id, c=c["id"], s=svc["id"], m=f"{svc['name']} (démonstration)")
                b = await fetch_one(
                    conn, "INSERT INTO booking (tenant_id, case_file_id, service_id, resource_id, starts_at, ends_at, time_range, status)"
                          " VALUES (:t, :cf, :s, :r, now() - make_interval(days => :d), now() - make_interval(days => :d) + make_interval(mins => :m),"
                          " tstzrange(now() - make_interval(days => :d), now() - make_interval(days => :d) + make_interval(mins => :m)), 'completed') RETURNING id, starts_at",
                    t=tenant_id, cf=cf["id"], s=svc["id"], r=res["id"], d=days + 1, m=int(svc["duration_min"] or 60))
                await execute(
                    conn, "INSERT INTO review (tenant_id, booking_id, token_hash, author_name, service_name, visit_at, rating, comment, reply, replied_at,"
                          " status, submitted_at) VALUES (:t, :b, :h, :a, :s, :v, :r, :c, :rp, CASE WHEN CAST(:rp AS text) IS NULL THEN NULL ELSE now() END,"
                          " 'published', now() - make_interval(days => :d))",
                    t=tenant_id, b=b["id"], h=token_hash(new_token()), a=f"{first} {last[0]}.", s=svc["name"], v=b["starts_at"],
                    r=rating, c=comment, rp=reply, d=days)
                if i == 0:
                    note = "Cliente fidèle. Préfère les rendez-vous du matin."
                    if await clients.ready(conn):
                        await execute(conn, "UPDATE client SET note = :n, favorite = true WHERE id = (SELECT client_id FROM contact WHERE id = :c)", n=note, c=c["id"])
                    else:
                        await execute(conn, "INSERT INTO client_note (tenant_id, client_key, note, favorite) VALUES (:t, :k, :n, true)",
                                      t=tenant_id, k=f"e:{email}", n=note)
            for first, note in (("Inès", "Le samedi matin"), ("Hugo", "Après 18 h")):
                await execute(conn, "INSERT INTO waitlist_entry (tenant_id, service_id, first_name, email, note, token_hash)"
                                    " VALUES (:t, :s, :f, :e, :n, :h)", t=tenant_id, s=svc["id"], f=first,
                              e=f"{first.lower().replace('è', 'e')}@exemple.fr", n=note, h=token_hash(new_token()))
    except Exception:  # noqa: BLE001 — migrations 0021/0022 absentes : démo sans vitrine
        return
