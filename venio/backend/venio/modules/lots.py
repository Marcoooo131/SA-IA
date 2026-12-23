"""La migration 0039 (lots 2 à 7) est-elle passée ? Le code peut être déployé avant elle."""
from __future__ import annotations

import time

from ..db import fetch_one
from ..errors import api_error

_state: dict[str, float | bool] = {"ok": False, "checked": float("-inf")}


async def ready(conn) -> bool:
    if not _state["ok"] and time.monotonic() - float(_state["checked"]) > 60:
        row = await fetch_one(conn, "SELECT to_regclass('user_totp') IS NOT NULL AND to_regclass('client_merge') IS NOT NULL AS ok")
        _state.update(ok=bool(row["ok"]), checked=time.monotonic())
    return bool(_state["ok"])


async def need(conn) -> None:
    if not await ready(conn):
        raise api_error(503, "migration_missing", "Cette fonction sera disponible dans quelques minutes (mise à jour en cours).")
