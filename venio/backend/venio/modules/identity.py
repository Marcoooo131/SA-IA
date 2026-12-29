from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
from pydantic import BaseModel, EmailStr, Field, field_validator

from ..billing.service import access_state
from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import COOKIE, Auth, current_auth, staff_role_for
from ..errors import api_error
from ..flows.templates import TEMPLATES
from ..langues import Country, Lang, country_of, lang_of, site_url
from ..ratelimit import hit, limit
from ..security import hash_password, new_token, token_hash, verify_password
from . import account_mail, referrals, resellers, site_contacts, support
from .complement import complement_of
from .provisioning import create_tenant
from .public import PHONE_RE

router = APIRouter(prefix="/api/auth", tags=["auth"])

Vertical = Literal["renovation", "demenagement", "garage", "immobilier", "coiffure", "ongles", "menage", "garde_enfants", "creche", "pet_sitting", "bien_etre", "coaching", "sport", "generique"]


class SignupIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=200)
    full_name: str = Field(min_length=2, max_length=120)
    company_name: str = Field(min_length=2, max_length=120)
    vertical: Vertical
    # Acceptation des CGV, CGU et du contrat de sous-traitance (case à cocher obligatoire à l'inscription).
    accept_terms: bool = False
    # Code du vendeur Veanio qui a accompagné l'inscription (facultatif) : le compte lui est rattaché.
    reseller_code: str | None = Field(default=None, max_length=24)
    # « Comment avez-vous connu Veanio ? » (facultatif) : seule mesure de l'origine des inscriptions, sans traceur.
    source: Literal["instagram", "tiktok", "facebook", "google", "bouche_a_oreille", "terrain", "autre"] | None = None
    # Téléphone (facultatif) : pour aider à démarrer. Visible de l'équipe Veanio seulement, jamais sur la page publique.
    phone: str = Field(default="", max_length=30)
    # Page d'inscription utilisée : la version portugaise crée un espace en portugais, au Portugal.
    language: Lang = "fr"
    country: Country = "FR"


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)
    code: str | None = Field(default=None, max_length=20)   # double vérification, si elle est active


class SwitchIn(BaseModel):
    tenant_id: UUID


class ForgotIn(BaseModel):
    email: EmailStr
    language: Lang = "fr"   # langue de la page : celle de l'email et du lien


class ResetIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    password: str = Field(min_length=10, max_length=200)
    language: Lang = "fr"


class TokenIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class NameIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)

    @field_validator("full_name")
    @classmethod
    def _trim(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Indiquez votre nom.")
        return v


class PasswordChangeIn(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(min_length=10, max_length=200)


TERMS_VERSION = "2026-12-26"   # à changer à chaque nouvelle version des conditions
RESET_TTL = timedelta(minutes=30)
VERIFY_TTL = timedelta(hours=48)
INVALID_LINK = "Ce lien n'est plus valable (déjà utilisé ou expiré). Demandez-en un nouveau."


async def _new_account_token(conn, user_id: UUID, kind: str, ttl: timedelta) -> str:
    """Crée un jeton à usage unique ; les jetons précédents du même type deviennent inutilisables."""
    await execute(conn, "UPDATE account_token SET used_at = now() WHERE user_id = :u AND kind = :k AND used_at IS NULL",
                  u=user_id, k=kind)
    token = new_token()
    await execute(conn, "INSERT INTO account_token (user_id, kind, token_hash, expires_at) VALUES (:u, :k, :h, :e)",
                  u=user_id, k=kind, h=token_hash(token), e=datetime.now(timezone.utc) + ttl)
    return token


async def _consume_token(conn, token: str, kind: str) -> dict | None:
    return await fetch_one(
        conn,
        "UPDATE account_token SET used_at = now() WHERE token_hash = :h AND kind = :k AND used_at IS NULL"
        " AND expires_at > now() RETURNING user_id",
        h=token_hash(token), k=kind,
    )


def _verify_link(token: str, lang: Lang = "fr") -> str:
    return site_url(f"/{'confirmar-email' if lang == 'pt' else 'verifier-email'}?jeton={token}", lang)


async def _open_session(response: Response, user_id: UUID, tenant_id: UUID | None) -> None:
    settings = get_settings()
    token = new_token()
    expires = datetime.now(timezone.utc) + timedelta(days=settings.session_days)
    async with tx() as conn:
        await execute(
            conn,
            "INSERT INTO user_session (token_hash, user_id, tenant_id, expires_at) VALUES (:h, :u, :t, :e)",
            h=token_hash(token), u=user_id, t=tenant_id, e=expires,
        )
        await execute(conn, "UPDATE app_user SET last_login_at = now() WHERE id = :u", u=user_id)
    response.set_cookie(
        COOKIE, token, max_age=settings.session_days * 86400, httponly=True,
        secure=settings.cookie_secure, samesite="lax", path="/",
    )


@router.get("/templates")
async def templates() -> list[dict]:
    return [{"code": t["code"], "label": t["label"]} for t in TEMPLATES.values()]


@router.post("/signup", status_code=201, dependencies=[Depends(limit("signup", 10, 3600))])
async def signup(body: SignupIn, response: Response, background: BackgroundTasks) -> dict:
    if not body.accept_terms:
        raise api_error(422, "terms_required", "Vous devez accepter les conditions générales pour créer votre espace.")
    phone = body.phone.strip()
    if phone and not PHONE_RE.match(phone):
        raise api_error(422, "invalid_phone", "Numéro de téléphone invalide.")
    async with tx() as conn:
        seller = sponsor = None
        if resellers.normalize_code(body.reseller_code):
            # Un seul champ « code vendeur ou de parrainage » : vendeur d'abord, puis entreprise marraine.
            seller = await resellers.find_active(conn, body.reseller_code)
            if not seller:
                sponsor = await referrals.find_referrer(conn, body.reseller_code)
            if not seller and not sponsor:
                raise api_error(422, "reseller_code_invalid", "Code inconnu : vérifiez-le ou laissez le champ vide.")
        if await fetch_one(conn, "SELECT 1 FROM app_user WHERE email = :e", e=body.email):
            raise api_error(409, "email_taken", "Un compte existe déjà avec cet email.")
        user = await fetch_one(
            conn,
            "INSERT INTO app_user (email, full_name, password_hash, terms_accepted_at, terms_version)"
            " VALUES (:e, :n, :p, now(), :v) RETURNING id",
            e=body.email, n=body.full_name.strip(), p=hash_password(body.password), v=TERMS_VERSION,
        )
        tenant_id, slug = await create_tenant(
            conn, name=body.company_name.strip(), vertical=body.vertical, owner_id=user["id"],
            owner_name=body.full_name.strip(), owner_email=body.email, language=body.language, country=body.country,
        )
        token = await _new_account_token(conn, user["id"], "email_verify", VERIFY_TTL)
        if seller:
            await resellers.attribute(conn, tenant_id, seller["id"])
        if sponsor:
            await referrals.attach(conn, tenant_id, body.company_name.strip(), sponsor)
        # Parcours guidé après l'inscription : repris là où il a été laissé, jusqu'à la dernière étape.
        await execute(conn, "UPDATE tenant SET settings = settings || '{\"onboarding_flow\": \"en_cours\"}'::jsonb WHERE id = :t", t=tenant_id)
        source = body.source or ("vendeur" if seller else "parrainage" if sponsor else None)
        if source:
            await execute(conn, "UPDATE tenant SET settings = settings || jsonb_build_object('signup_source', CAST(:s AS text)) WHERE id = :t", s=source, t=tenant_id)
    await _open_session(response, user["id"], tenant_id)
    s, name = get_settings(), body.full_name.strip()
    page_link = site_url(f"/r/{slug}", body.language)
    background.add_task(account_mail.send, body.email, *account_mail.welcome_message(
        name, body.company_name.strip(), f"{s.public_base_url}/app", page_link, _verify_link(token, body.language), s.trial_days, body.language))
    label = TEMPLATES.get(body.vertical, {}).get("label", body.vertical) + (" (Portugal)" if body.country == "PT" else "")
    await site_contacts.add("inscription", name=name, company=body.company_name, trade=label, email=body.email, phone=phone, source=source,
                            tenant_id=tenant_id, consent="Inscription : coordonnées du compte, utilisées pour aider à démarrer.")
    if s.sales_inbox:
        background.add_task(account_mail.send, s.sales_inbox, *account_mail.signup_alert(
            name, body.email, body.company_name.strip(), label, page_link, s.trial_days, phone), reply_to=body.email)
    if seller:
        background.add_task(account_mail.send, seller["email"], *resellers.new_client_message(
            seller["full_name"], body.company_name.strip(), s.trial_days))
    return {"user_id": str(user["id"]), "tenant_id": str(tenant_id), "slug": slug}


@router.post("/login", dependencies=[Depends(limit("login", 10, 300))])
async def login(body: LoginIn, request: Request, response: Response) -> dict:
    # En plus de la limite par adresse : par compte visé (essais répartis sur de nombreuses adresses) et globale.
    hit(f"login_account:{body.email.lower()}", 20, 900)
    hit("login_all", 600, 60)
    async with tx() as conn:
        user = await fetch_one(conn, "SELECT id, password_hash FROM app_user WHERE email = :e", e=body.email)
    # Vérification systématique (même sans compte) pour ne pas révéler l'existence d'un email par le temps de réponse.
    ok = verify_password(user["password_hash"] if user else hash_password("x" * 12), body.password)
    if not user or not ok:
        raise api_error(401, "invalid_credentials", "Email ou mot de passe incorrect.")
    from . import second_factor
    if await second_factor.enabled(user["id"]):
        if not body.code:
            raise api_error(401, "second_factor_required", "Entrez le code à 6 chiffres de votre application de vérification.")
        if not await second_factor.verify(user["id"], body.code):
            raise api_error(401, "second_factor_invalid", "Code incorrect ou déjà utilisé.")
    async with tx(user_id=user["id"]) as conn:
        first = await fetch_one(
            conn, "SELECT tenant_id FROM membership WHERE user_id = :u ORDER BY created_at LIMIT 1", u=user["id"]
        )
    if not first:
        # Membre de l'équipe Veanio sans espace entreprise : session ouverte pour le back-office uniquement.
        async with tx() as conn:
            row = await fetch_one(conn, "SELECT email FROM app_user WHERE id = :u", u=user["id"])
            role = await staff_role_for(conn, user["id"], row["email"])
            seller = await fetch_one(conn, "SELECT 1 FROM reseller WHERE user_id = :u AND active", u=user["id"])
        if not role and not seller:
            raise api_error(403, "no_workspace", "Ce compte n'est rattaché à aucun espace.")
        await _open_session(response, user["id"], None)
        return {"ok": True, "staff": bool(role), "seller": bool(seller), "workspace": False}
    async with tx() as conn:
        row = await fetch_one(conn, "SELECT email FROM app_user WHERE id = :u", u=user["id"])
        staff = await staff_role_for(conn, user["id"], row["email"])
        seller = await fetch_one(conn, "SELECT 1 FROM reseller WHERE user_id = :u AND active", u=user["id"])
    await _open_session(response, user["id"], first["tenant_id"])
    # Les pages ouvertes depuis l'application Android s'affichent tout de suite dans la langue de l'entreprise (voir web/src/langues/espace.ts).
    async with tx(tenant_id=first["tenant_id"]) as conn:
        lang = lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=first["tenant_id"]))
    if not _chosen_screen(request) and (lang == "pt" or request.cookies.get(SCREEN_COOKIE)):
        response.set_cookie(SCREEN_COOKIE, lang, max_age=365 * 86400, path="/", secure=get_settings().cookie_secure, samesite="lax")
    return {"ok": True, "staff": bool(staff), "seller": bool(seller), "workspace": True}


@router.post("/password/forgot", status_code=202, dependencies=[Depends(limit("pwd_forgot", 5, 3600))])
async def password_forgot(body: ForgotIn, background: BackgroundTasks) -> dict:
    """Toujours la même réponse, que le compte existe ou non : on ne révèle pas quels emails sont inscrits."""
    async with tx() as conn:
        user = await fetch_one(conn, "SELECT id, email, full_name FROM app_user WHERE email = :e", e=body.email)
        if user and not user["email"].endswith("@demo.venio.invalid"):
            recent = await fetch_one(
                conn, "SELECT 1 FROM account_token WHERE user_id = :u AND kind = 'password_reset'"
                " AND created_at > now() - interval '2 minutes'", u=user["id"])
            if not recent:   # un seul email toutes les 2 minutes, même si le formulaire est renvoyé
                token = await _new_account_token(conn, user["id"], "password_reset", RESET_TTL)
                link = site_url(f"/{'nova-palavra-passe' if body.language == 'pt' else 'mot-de-passe/nouveau'}?jeton={token}", body.language)
                background.add_task(account_mail.send, user["email"], *account_mail.reset_message(user["full_name"], link, body.language))
    return {"ok": True}


@router.post("/password/reset", dependencies=[Depends(limit("pwd_reset", 10, 600))])
async def password_reset(body: ResetIn, background: BackgroundTasks) -> dict:
    async with tx() as conn:
        row = await _consume_token(conn, body.token, "password_reset")
        if not row:
            raise api_error(400, "invalid_token", INVALID_LINK)
        user = await fetch_one(
            conn,
            "UPDATE app_user SET password_hash = :p, email_verified_at = COALESCE(email_verified_at, now())"
            " WHERE id = :u RETURNING email, full_name",
            p=hash_password(body.password), u=row["user_id"],
        )
        # Un mot de passe changé ferme toutes les sessions ouvertes, y compris celle d'un éventuel intrus.
        await execute(conn, "DELETE FROM user_session WHERE user_id = :u", u=row["user_id"])
    background.add_task(account_mail.send, user["email"], *account_mail.password_changed_message(user["full_name"], body.language))
    return {"ok": True}


@router.post("/email/verify", dependencies=[Depends(limit("email_verify", 20, 600))])
async def email_verify(body: TokenIn) -> dict:
    async with tx() as conn:
        row = await _consume_token(conn, body.token, "email_verify")
        if not row:
            raise api_error(400, "invalid_token", INVALID_LINK)
        await execute(conn, "UPDATE app_user SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = :u",
                      u=row["user_id"])
    return {"ok": True}


@router.post("/email/resend", dependencies=[Depends(limit("email_resend", 3, 3600))])
async def email_resend(background: BackgroundTasks, auth: Auth = Depends(current_auth)) -> dict:
    async with tx() as conn:
        user = await fetch_one(conn, "SELECT email, full_name, email_verified_at FROM app_user WHERE id = :u", u=auth.user_id)
        if user["email_verified_at"] or user["email"].endswith("@demo.venio.invalid"):
            return {"ok": True, "already_verified": bool(user["email_verified_at"])}
        token = await _new_account_token(conn, auth.user_id, "email_verify", VERIFY_TTL)
    async with tx(tenant_id=auth.tenant_id) as conn:
        lang = lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=auth.tenant_id))
    background.add_task(account_mail.send, user["email"], *account_mail.verify_message(user["full_name"], _verify_link(token, lang), lang))
    return {"ok": True, "already_verified": False}


@router.put("/me", dependencies=[Depends(limit("me_update", 30, 600))])
async def update_me(body: NameIn, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await execute(conn, "UPDATE app_user SET full_name = :n WHERE id = :u", n=body.full_name, u=auth.user_id)
    return {"full_name": body.full_name}


@router.post("/password/change", dependencies=[Depends(limit("pwd_change", 10, 600))])
async def password_change(body: PasswordChangeIn, background: BackgroundTasks, auth: Auth = Depends(current_auth)) -> dict:
    async with tx() as conn:
        user = await fetch_one(conn, "SELECT email, full_name, password_hash FROM app_user WHERE id = :u", u=auth.user_id)
        if not verify_password(user["password_hash"], body.current_password):
            raise api_error(400, "wrong_password", "Le mot de passe actuel est incorrect.")
        await execute(conn, "UPDATE app_user SET password_hash = :p WHERE id = :u", p=hash_password(body.new_password), u=auth.user_id)
        # Les autres appareils sont déconnectés ; la session en cours reste ouverte.
        await execute(conn, "DELETE FROM user_session WHERE user_id = :u AND token_hash <> :h", u=auth.user_id, h=auth.token_hash)
        await execute(conn, "UPDATE account_token SET used_at = now() WHERE user_id = :u AND kind = 'password_reset' AND used_at IS NULL",
                      u=auth.user_id)
    async with tx(tenant_id=auth.tenant_id) as conn:
        lang = lang_of(await fetch_one(conn, "SELECT settings FROM tenant WHERE id = :t", t=auth.tenant_id))
    background.add_task(account_mail.send, user["email"], *account_mail.password_changed_message(user["full_name"], lang))
    return {"ok": True}


@router.get("/sessions")
async def sessions(auth: Auth = Depends(current_auth)) -> dict:
    async with tx() as conn:
        rows = await fetch_all(
            conn, "SELECT created_at, token_hash = :h AS current FROM user_session WHERE user_id = :u AND expires_at > now()"
            " ORDER BY created_at DESC", u=auth.user_id, h=auth.token_hash)
    return {"sessions": [{"created_at": r["created_at"].isoformat(), "current": r["current"]} for r in rows]}


@router.post("/sessions/revoke-others")
async def revoke_other_sessions(auth: Auth = Depends(current_auth)) -> dict:
    async with tx() as conn:
        n = await fetch_one(
            conn, "WITH d AS (DELETE FROM user_session WHERE user_id = :u AND token_hash <> :h RETURNING 1) SELECT count(*) AS n FROM d",
            u=auth.user_id, h=auth.token_hash)
    return {"revoked": n["n"]}


@router.post("/logout")
async def logout(request: Request, response: Response) -> dict:
    # Toujours possible, même avec une session expirée ou invalide : on efface ce qui existe.
    token = request.cookies.get(COOKIE)
    if token:
        async with tx() as conn:
            await execute(conn, "DELETE FROM user_session WHERE token_hash = :h", h=token_hash(token))
    response.delete_cookie(COOKIE, path="/", httponly=True, secure=get_settings().cookie_secure, samesite="lax")
    return {"ok": True}


SCREEN_COOKIE = "veanio_langue"


def _chosen_screen(request: Request) -> str | None:
    """Langue des écrans choisie dans le profil, sur cet appareil : la valeur se termine alors par « ! »."""
    value = request.cookies.get(SCREEN_COOKIE, "")
    return value[:2] if value in ("fr!", "pt!") else None


@router.get("/me")
async def me(request: Request, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        tenant = await fetch_one(conn, "SELECT id, slug, name, vertical, timezone, is_demo, settings FROM tenant WHERE id = :t", t=auth.tenant_id)
        sub = await fetch_one(
            conn,
            "SELECT s.status, s.trial_ends_at, s.current_period_end, s.past_due_since, s.stripe_subscription_id,"
            " s.cancel_at_period_end, p.code AS plan_code, p.name AS plan_name"
            " FROM subscription s JOIN plan p ON p.id = s.plan_id WHERE s.tenant_id = :t",
            t=auth.tenant_id,
        )
        verified = await fetch_one(conn, "SELECT email_verified_at FROM app_user WHERE id = :u", u=auth.user_id)
        staff_role = await staff_role_for(conn, auth.user_id, auth.email)
        workspaces = await fetch_all(
            conn,
            "SELECT t.id, t.name, t.slug, m.role FROM membership m JOIN tenant t ON t.id = m.tenant_id"
            " WHERE m.user_id = :u ORDER BY t.name",
            u=auth.user_id,
        )
        unread = await fetch_one(conn, "SELECT count(*)::int AS n FROM support_ticket WHERE unread_by_client") if await support.ready(conn) else None
    return {
        "support_unread": unread["n"] if unread else 0,   # réponses de Veanio pas encore lues
        "user": {"id": str(auth.user_id), "email": auth.email, "full_name": auth.full_name,
                 "email_verified": bool(verified and verified["email_verified_at"])},
        "language": _chosen_screen(request) or lang_of(tenant),   # langue des écrans
        "role": auth.role,
        "staff_role": staff_role,
        "tenant": {**{k: v for k, v in tenant.items() if k != "settings"}, "id": str(tenant["id"]),
                   "language": lang_of(tenant), "country": country_of(tenant), "complement": complement_of(tenant["settings"])},
        "subscription": {k: v for k, v in sub.items() if k != "stripe_subscription_id"} if sub else None,
        "access": access_state(sub),
        "workspaces": [{**w, "id": str(w["id"])} for w in workspaces],
        "public_url": f"{get_settings().public_base_url}/r/{tenant['slug']}",
    }


@router.post("/switch")
async def switch(body: SwitchIn, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(tenant_id=body.tenant_id, user_id=auth.user_id) as conn:
        member = await fetch_one(
            conn, "SELECT 1 FROM membership WHERE tenant_id = :t AND user_id = :u", t=body.tenant_id, u=auth.user_id
        )
        if not member:
            raise api_error(404, "not_found", "Espace introuvable.")
        await execute(conn, "UPDATE user_session SET tenant_id = :t WHERE token_hash = :h", t=body.tenant_id, h=auth.token_hash)
    return {"ok": True}
