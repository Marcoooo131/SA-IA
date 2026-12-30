"""Authentification des utilisateurs entreprise (cookie de session HttpOnly)."""
from dataclasses import dataclass
from uuid import UUID

from fastapi import Depends, Request

from .config import get_settings
from .db import execute, fetch_one, tx
from .errors import api_error
from .security import token_hash
from .telephony.phone import use_country

COOKIE = "venio_session"
ROLE_LEVEL = {"employee": 0, "member": 1, "admin": 2, "owner": 3}

# Salariés (accès réduit) : uniquement leur compte, leur agenda et les notifications.
EMPLOYEE_PATHS = ("/api/activity", "/api/auth/", "/api/dashboard", "/api/bookings", "/api/agenda", "/api/push/", "/api/hr/me")


@dataclass(frozen=True)
class Auth:
    user_id: UUID
    tenant_id: UUID
    role: str
    email: str
    full_name: str
    token_hash: bytes


# Toujours accessibles sans abonnement payé : connexion et compte, paiement, export des données (RGPD).
OPEN_WITHOUT_SUBSCRIPTION = ("/api/auth/", "/api/billing", "/api/onboarding", "/api/export", "/api/support")


def _always_open(path: str) -> bool:
    return path.startswith(OPEN_WITHOUT_SUBSCRIPTION)


async def _unpaid(conn, tenant_id) -> bool:
    """Espace bloqué tant que l'abonnement n'est pas payé (sauf l'espace de démonstration)."""
    from .billing.service import public_blocked
    demo = await fetch_one(conn, "SELECT is_demo FROM tenant WHERE id = :t", t=tenant_id)
    return not (demo and demo["is_demo"]) and await public_blocked(conn)


async def current_auth(request: Request) -> Auth:
    token = request.cookies.get(COOKIE)
    if not token:
        raise api_error(401, "unauthenticated", "Connexion requise.")
    th = token_hash(token)
    async with tx() as conn:
        sess = await fetch_one(
            conn,
            "SELECT s.user_id, s.tenant_id, u.email, u.full_name FROM user_session s"
            " JOIN app_user u ON u.id = s.user_id WHERE s.token_hash = :h AND s.expires_at > now()",
            h=th,
        )
    if not sess or not sess["tenant_id"]:
        raise api_error(401, "unauthenticated", "Session expirée, reconnectez-vous.")
    async with tx(tenant_id=sess["tenant_id"], user_id=sess["user_id"]) as conn:
        member = await fetch_one(
            conn, "SELECT m.role, t.status, t.settings->>'country' AS country FROM membership m JOIN tenant t ON t.id = m.tenant_id"
            " WHERE m.tenant_id = :t AND m.user_id = :u",
            t=sess["tenant_id"], u=sess["user_id"],
        )
        blocked = not _always_open(request.url.path) and await _unpaid(conn, sess["tenant_id"])
    if not member:
        raise api_error(403, "forbidden", "Vous n'avez plus accès à cet espace.")
    use_country(member["country"])
    if member["status"] == "suspended":
        raise api_error(403, "workspace_suspended", "Cet espace est suspendu. Contactez le support Veanio.")
    if member["role"] == "employee" and not request.url.path.startswith(EMPLOYEE_PATHS):
        raise api_error(403, "employee_forbidden", "Cette rubrique est réservée au responsable de l'entreprise.")
    if blocked:
        raise api_error(402, "subscription_required",
                        "Votre abonnement n'est pas actif : choisissez une offre dans Abonnement pour accéder à votre espace.")
    return Auth(sess["user_id"], sess["tenant_id"], member["role"], sess["email"], sess["full_name"], th)


def require_role(minimum: str):
    async def dependency(auth: Auth = Depends(current_auth)) -> Auth:
        if ROLE_LEVEL[auth.role] < ROLE_LEVEL[minimum]:
            raise api_error(403, "forbidden", "Action réservée au responsable de l'entreprise.")
        return auth

    return dependency


# ----------------------------------------------------------------------------- équipe Veanio (back-office)
STAFF_LEVEL = {"viewer": 1, "support": 2, "admin": 3, "owner": 4}


@dataclass(frozen=True)
class Staff:
    user_id: UUID
    role: str
    email: str
    full_name: str


async def staff_role_for(conn, user_id: UUID, email: str) -> str | None:
    """Rôle d'un utilisateur dans l'équipe Veanio. Les adresses de VENIO_STAFF_OWNER_EMAILS sont toujours
    propriétaires (premier accès, avant que quiconque ait été ajouté depuis le back-office)."""
    owners = {e.strip().lower() for e in get_settings().staff_owner_emails.split(",") if e.strip()}
    if email.lower() in owners:
        # Inscrit aussi en base : les fonctions SQL du back-office vérifient l'appartenance à l'équipe elles-mêmes.
        await execute(conn, "INSERT INTO staff_member (user_id, role) VALUES (:u, 'owner')"
                            " ON CONFLICT (user_id) DO UPDATE SET role = 'owner', active = true, updated_at = now()"
                            " WHERE staff_member.role <> 'owner' OR NOT staff_member.active", u=user_id)
        return "owner"
    row = await fetch_one(conn, "SELECT role FROM staff_member WHERE user_id = :u AND active", u=user_id)
    return row["role"] if row else None


async def current_staff(request: Request) -> Staff:
    """Membre de l'équipe Veanio connecté (indépendant de l'espace entreprise ouvert dans la session)."""
    token = request.cookies.get(COOKIE)
    if not token:
        raise api_error(401, "unauthenticated", "Connexion requise.")
    async with tx() as conn:
        sess = await fetch_one(
            conn,
            "SELECT s.user_id, u.email, u.full_name FROM user_session s JOIN app_user u ON u.id = s.user_id"
            " WHERE s.token_hash = :h AND s.expires_at > now()",
            h=token_hash(token),
        )
        role = await staff_role_for(conn, sess["user_id"], sess["email"]) if sess else None
    if not sess:
        raise api_error(401, "unauthenticated", "Session expirée, reconnectez-vous.")
    if not role:
        raise api_error(403, "not_staff", "Le back-office est réservé à l'équipe Veanio.")
    return Staff(sess["user_id"], role, sess["email"], sess["full_name"])


def require_staff(minimum: str = "viewer"):
    async def dependency(staff: Staff = Depends(current_staff)) -> Staff:
        if STAFF_LEVEL[staff.role] < STAFF_LEVEL[minimum]:
            raise api_error(403, "forbidden", "Votre rôle ne permet pas cette action.")
        return staff

    return dependency
