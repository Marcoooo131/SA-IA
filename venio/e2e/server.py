"""API de test pour les parcours navigateur : base neuve, aucun service extérieur, aucun envoi réel.

Usage : VENIO_TEST_ADMIN_URL=postgresql://…/postgres python e2e/server.py   (port 8000)
"""
import asyncio
import os
import tempfile
import threading
from urllib.parse import urlparse, urlunparse

import asyncpg

ADMIN = os.environ["VENIO_TEST_ADMIN_URL"]
DB, ROLE, PASSWORD = "venio_e2e", "venio_test_app", "venio_test_app_pw"


def url(user: str | None = None) -> str:
    p = urlparse(ADMIN)
    return urlunparse(p._replace(path=f"/{DB}", netloc=f"{ROLE}:{PASSWORD}@{p.netloc.split('@')[-1]}" if user else p.netloc))


async def prepare() -> None:
    from venio.migrate import migrate
    admin = await asyncpg.connect(ADMIN)
    await admin.execute(f"DROP DATABASE IF EXISTS {DB} WITH (FORCE)")
    await admin.execute(f"CREATE DATABASE {DB}")
    if not await admin.fetchval("SELECT 1 FROM pg_roles WHERE rolname = $1", ROLE):
        await admin.execute(f"CREATE ROLE {ROLE} LOGIN PASSWORD '{PASSWORD}' NOBYPASSRLS")
    await admin.close()
    await migrate(url())
    db = await asyncpg.connect(url())
    await db.execute(f"GRANT venio_app TO {ROLE}")
    await db.close()


if __name__ == "__main__":
    import uvicorn
    os.environ.update(VENIO_DATABASE_URL=url(ROLE).replace("postgresql://", "postgresql+asyncpg://"), VENIO_ENVIRONMENT="test", VENIO_TRIAL_DAYS="14",
                      VENIO_PUBLIC_BASE_URL="http://localhost:3000", VENIO_STORAGE_DIR=tempfile.mkdtemp(prefix="venio-e2e-"))
    asyncio.run(prepare())
    from venio import ratelimit
    from venio.main import create_app

    def forget() -> None:   # les parcours viennent tous de la même adresse : les limites anti-abus ont leurs propres tests
        ratelimit.reset()
        threading.Timer(2, forget).start()
    forget()
    uvicorn.run(create_app(), port=8000, log_level="warning")
