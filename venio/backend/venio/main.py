import asyncio
import logging
from contextlib import asynccontextmanager

from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import traduire
from .config import get_settings
from .db import dispose_engine, tx
from .modules import activity, ai_costs, alerts, assistant, audience, automations, autonomy, calendars, campaigns, computers, connect, hours, inbox, message_templates, organisation, second_factor, billing, business, clients, deposits, push, reviews, waitlist, contact_requests, crm, demo, missions, directory, identity, site_contacts, missed_calls, public, settings_api, privacy, leads, prospection, prospect_mail, linkedin, trial_mail, loyalty, resellers, sales_demo, complement, team, referrals, google_business, instagram, muse, devis, plans, agenda, employees, page_design, page_create, promotions, stock, support, social, pilotage, publications, trends
from .modules.notifications import worker_loop
from .modules import phone_app

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    if settings.environment == "production":
        if settings.secret_key == "dev-only-change-me" or len(settings.secret_key) < 32:
            raise RuntimeError("VENIO_SECRET_KEY doit être défini (32 caractères minimum) en production.")
        if not settings.cookie_secure:
            raise RuntimeError("VENIO_COOKIE_SECURE doit valoir true en production.")
    from .billing.stripe_api import check_key_mode
    check_key_mode(settings.stripe_secret_key, settings.stripe_live_enabled)
    schema_check = asyncio.create_task(alerts.check_schema()) if settings.environment == "production" else None
    worker = asyncio.create_task(worker_loop()) if settings.run_worker else None
    yield
    for task in (worker, schema_check):
        if task:
            task.cancel()
    await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    # Documentation interactive : jamais en production (elle cartographie toute l'API pour un attaquant).
    docs = settings.environment != "production"
    app = FastAPI(title="Veanio API", version="0.1.0", lifespan=lifespan,
                  docs_url="/api/docs" if docs else None, openapi_url="/api/openapi.json" if docs else None, redoc_url=None)
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type", "X-Resume-Token", "X-Veanio-Langue"],
    )

    trusted_hosts = {urlsplit(o).netloc for o in [*settings.cors_origins, settings.public_base_url] if o}

    @app.middleware("http")
    async def same_origin_writes(request: Request, call_next):
        """Protection CSRF en plus des cookies SameSite : une écriture envoyée depuis un autre site est refusée.
        Les webhooks (Stripe, téléphonie) n'envoient pas d'en-tête Origin et ne sont pas concernés. L'adresse de Muse non plus :
        elle ignore les cookies et n'accepte qu'une clé dans l'en-tête Authorization."""
        if request.method not in ("GET", "HEAD", "OPTIONS") and request.url.path != muse.mcp_router.prefix:
            site = request.headers.get("sec-fetch-site", "")
            origin = request.headers.get("origin")
            hosts = trusted_hosts | {request.headers.get("host", ""), request.headers.get("x-forwarded-host", "")}
            if site == "cross-site" or (origin and origin != "null" and urlsplit(origin).netloc not in hosts) or origin == "null":
                return JSONResponse({"detail": {"code": "cross_site", "message": "Requête refusée (origine étrangère)."}}, status_code=403)
        return await call_next(request)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if request.url.path.startswith("/api/") and "cache-control" not in response.headers:
            response.headers["Cache-Control"] = "no-store"
        return response

    app.add_middleware(traduire.Traduction)   # la plus extérieure : elle traduit aussi les refus des couches précédentes

    @app.exception_handler(Exception)
    async def unexpected(request: Request, exc: Exception):
        """Erreur imprévue : message clair pour l'utilisateur, alerte pour l'équipe (chemin générique, sans identifiant)."""
        route = request.scope.get("route")
        asyncio.get_running_loop().create_task(alerts.record(exc, f"{request.method} {getattr(route, 'path', 'adresse inconnue')}"))
        message = "Un problème est survenu de notre côté. L'équipe est prévenue, réessayez dans un instant."
        if request.headers.get("x-veanio-langue") == "pt":   # cette réponse part sans repasser par la couche de traduction
            message = traduire.texte(message)
        return JSONResponse({"detail": {"code": "server_error", "message": message}},
                            status_code=500)

    @app.get("/api/health")
    async def health() -> dict:
        return {"status": "ok"}

    @app.get("/api/health/ready")
    async def health_ready():
        """Contrôle complet : la base répond et elle est à jour avec le code."""
        try:
            async with asyncio.timeout(8):
                async with tx() as conn:
                    missing = await alerts.pending_migrations(conn)
        except Exception:  # noqa: BLE001
            return JSONResponse({"status": "error", "database": False}, status_code=503)
        return JSONResponse({"status": "late" if missing else "ok", "database": True, "missing_migrations": len(missing)}, status_code=503 if missing else 200)

    # Le lien court et le webhook de téléphonie passent avant /api/public/{slug} (même préfixe).
    app.include_router(complement.public_router)
    app.include_router(phone_app.device_router)   # avant le webhook générique /api/telephony/{provider}/{token}
    app.include_router(phone_app.router)
    app.include_router(missed_calls.public_router)
    app.include_router(billing.public_router)
    app.include_router(billing.onboarding_router)
    app.include_router(contact_requests.public_router)
    app.include_router(directory.public_router)
    app.include_router(page_design.public_router)
    app.include_router(reviews.public_router)
    app.include_router(instagram.public_router)
    app.include_router(waitlist.public_router)
    app.include_router(prospection.public_router)
    app.include_router(loyalty.public_router)
    app.include_router(resellers.public_router)
    # Avant le back-office vendeurs : « /demo » ne doit pas être pris pour l'identifiant d'un vendeur.
    app.include_router(sales_demo.crm_router)
    app.include_router(sales_demo.router)
    app.include_router(sales_demo.public_router)
    app.include_router(resellers.crm_router)
    app.include_router(complement.crm_router)
    app.include_router(referrals.crm_router)
    app.include_router(google_business.crm_router)
    app.include_router(instagram.crm_router)
    app.include_router(muse.mcp_router)
    app.include_router(computers.device_router)   # Veanio Local : jeton de l'ordinateur, jamais les cookies
    app.include_router(muse.router)
    app.include_router(support.crm_router)
    app.include_router(alerts.router)
    app.include_router(audience.public_router)
    app.include_router(trial_mail.public_router)
    app.include_router(campaigns.public_router)
    app.include_router(calendars.public_router)
    app.include_router(organisation.team_router)
    for module in (hours, second_factor, computers, connect, missions, automations, autonomy, inbox, message_templates, campaigns, calendars, organisation, assistant, audience, identity, public, business, deposits, reviews, waitlist, clients, push, settings_api, missed_calls, billing, demo, privacy, contact_requests, directory, leads, prospection, prospect_mail, linkedin, loyalty, complement, team, referrals, google_business, instagram, agenda, employees, page_design, page_create, promotions, stock, devis, plans, support, publications, trends, social, pilotage, ai_costs, activity, site_contacts, crm, resellers):
        app.include_router(module.router)
    app.include_router(devis.public)
    return app


app = create_app()
