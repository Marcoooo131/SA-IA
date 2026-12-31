"""Chaque route de l'API, y compris les futures, est essayée sans session, avec un salarié, avec l'accueil et par une autre entreprise.

Une route oubliée fait échouer le test : une adresse publique doit être inscrite ici, volontairement.
"""
import re
import uuid

from venio.main import create_app
from venio.security import hash_password

from conftest import signup

# Ouvertes sans session, volontairement : sans donnée privée, ou protégées par un jeton personnel, une signature et des limites de débit.
PUBLIC_PREFIX = ("/api/public/", "/api/directory/", "/api/telephony/", "/api/local/")   # Veanio Local : jeton de l'ordinateur (test_missions.py)
PUBLIC = {"/api/health", "/api/health/ready", "/api/plans", "/api/push/key", "/api/billing/webhook", "/api/leads/meeting", "/api/leads/reseller", "/api/leads/demo", "/api/leads/demo/done", "/api/demo/start",
          "/api/mcp",   # Muse : la clé de l'entreprise remplace la session (test_muse.py)
          "/api/auth/templates", "/api/auth/login", "/api/auth/logout", "/api/auth/signup", "/api/auth/email/verify", "/api/auth/password/forgot", "/api/auth/password/reset"}
# Ce que l'accueil peut modifier : le quotidien (agenda, clients, messages, fidélité), jamais les réglages, l'équipe, l'argent ni les campagnes.
MEMBER_WRITES = ("/api/agenda/", "/api/bookings/", "/api/case-files/", "/api/clients", "/api/inbox/", "/api/requests/", "/api/waitlist/", "/api/loyalty/cards", "/api/assistant/", "/api/push/",
                 "/api/support", "/api/auth/", "/api/hr/me/", "/api/missed-calls/exclusions", "/api/missed-calls/preview", "/api/missed-calls/recoveries/", "/api/missed-calls/simulate",
                 "/api/templates/replies", "/api/templates/{key}/preview", "/api/settings/time-off", "/api/stock/items/{item_id}/move", "/api/stock/orders/{order_id}/receive", "/api/onboarding", "/api/devis/{quote_id}", "/api/plans-cotes", "/api/dashboard/home", "/api/connect/computers")   # relier son propre ordinateur est personnel

MEMBER_EXACT = {"/api/devis"}   # faire un devis ; les tarifs et la fiche de l'entreprise restent au responsable


def is_public(path: str) -> bool:
    return path in PUBLIC or path.startswith(PUBLIC_PREFIX)


def routes() -> list[tuple[str, str]]:
    app = create_app()
    return sorted((m.upper(), p) for p, methods in app.openapi()["paths"].items() for m in methods if m != "head")


def fill(path: str) -> str:
    return re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path)


async def _member(boss, factory, database, role: str):
    import asyncpg
    mail = f"{role}-{uuid.uuid4().hex[:6]}@venio-tests.fr"
    if role == "employee":
        r = await boss.post("/api/team", json={"name": "Sarah Salariée", "job_title": "Coiffeuse", "email": mail})
    else:
        r = await boss.post("/api/team/access", json={"full_name": "Lisa Accueil", "email": mail, "role": role})
    assert r.status_code == 201, r.text
    db = await asyncpg.connect(database["admin_url"])
    await db.execute("UPDATE app_user SET password_hash = $1 WHERE email = $2", hash_password("motdepasse-solide"), mail)
    await db.close()
    c = factory()
    assert (await c.post("/api/auth/login", json={"email": mail, "password": "motdepasse-solide"})).status_code == 200
    return c


async def test_every_route_needs_a_session(client_factory):
    anyone, bad = client_factory(), []
    all_routes = routes()
    assert len(all_routes) > 200 and all(p.startswith("/api/") for _, p in all_routes)
    for method, path in all_routes:
        if not is_public(path):
            r = await anyone.request(method, fill(path))
            if r.status_code != 401:
                bad.append((method, path, r.status_code))
    assert not bad, "\n".join(map(str, bad))


async def test_employee_reaches_only_his_pages(client_factory, database):
    from venio.deps import EMPLOYEE_PATHS
    boss = client_factory()
    await signup(boss, "coiffure")
    sarah, bad = await _member(boss, client_factory, database, "employee"), []
    for method, path in routes():
        if not is_public(path) and not path.startswith(EMPLOYEE_PATHS):
            r = await sarah.request(method, fill(path))
            if r.status_code != 403:
                bad.append((method, path, r.status_code))
    assert not bad, "\n".join(map(str, bad))


async def test_reception_never_changes_settings_team_or_money(client_factory, database):
    boss = client_factory()
    await signup(boss, "coiffure")
    lisa, bad = await _member(boss, client_factory, database, "member"), []
    for method, path in routes():
        if method != "GET" and not is_public(path) and not path.startswith(MEMBER_WRITES) and path not in MEMBER_EXACT:
            r = await lisa.request(method, fill(path), json={})
            if r.status_code != 403:
                bad.append((method, path, r.status_code))
    assert not bad, "\n".join(map(str, bad))


async def test_back_office_is_closed_to_companies(client_factory):
    boss, bad = client_factory(), []
    await signup(boss, "coiffure")
    back = [(m, p) for m, p in routes() if p.startswith(("/api/crm", "/api/vendeur"))]
    assert len(back) > 30
    for method, path in back:
        r = await boss.request(method, fill(path))
        if r.status_code != 403:
            bad.append((method, path, r.status_code))
    assert not bad, "\n".join(map(str, bad))
