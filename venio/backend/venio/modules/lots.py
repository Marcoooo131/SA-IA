"""Les migrations 0039 (lots 2 à 7), 0040, 0041, 0042, 0043, 0044, 0045, 0046, 0047, 0048, 0049, 0050, 0051, 0052, 0053, 0054 et 0055 sont-elles passées ? Le code peut être déployé avant elles."""
from __future__ import annotations

import time

from ..db import fetch_one
from ..errors import api_error

CHECKS = {
    "0044": "to_regclass('phone_device') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'missed_call_recovery'::regclass AND attname = 'deferred_until' AND NOT attisdropped)",   # téléphone relié
    "0039": "to_regclass('user_totp') IS NOT NULL AND to_regclass('client_merge') IS NOT NULL",
    "0040": "to_regclass('special_hours') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'membership'::regclass AND attname = 'home' AND NOT attisdropped)",
    "0041": "to_regclass('trial_mail') IS NOT NULL AND to_regprocedure('signup_funnel(timestamptz)') IS NOT NULL AND to_regprocedure('trial_call_number()') IS NOT NULL",
    "0042": "to_regclass('trial_sms') IS NOT NULL AND to_regprocedure('trial_sms_claim(text,integer)') IS NOT NULL AND to_regprocedure('trial_sms_accounts(timestamptz)') IS NOT NULL",
    "0043": "to_regclass('prospect_stop') IS NOT NULL AND to_regprocedure('prospect_mail_actor()') IS NOT NULL",
    "0045": "to_regclass('site_contact') IS NOT NULL AND to_regprocedure('crm_internal_accounts()') IS NOT NULL",   # contacts du site
    "0046": "to_regclass('social_target') IS NOT NULL AND to_regclass('social_file') IS NOT NULL",   # publications Instagram et TikTok
    "0047": "to_regclass('social_trend') IS NOT NULL",   # vidéos repérées
    "0048": "to_regclass('insta_post') IS NOT NULL AND to_regprocedure('insta_forget(text)') IS NOT NULL",   # Instagram des entreprises
    "0049": "EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('prospect_mailbox') AND attname = 'template' AND NOT attisdropped)",   # modèle des mails
    "0050": "to_regclass('linkedin_contact') IS NOT NULL AND to_regprocedure('linkedin_on_prospect_stop()') IS NOT NULL",   # prospection LinkedIn
    "0051": "to_regclass('veanio_memory') IS NOT NULL AND to_regprocedure('veanio_watch_due(integer)') IS NOT NULL AND to_regprocedure('purge_autonomie()') IS NOT NULL",   # Veanio Autonome
    "0052": "to_regclass('stock_move') IS NOT NULL AND to_regprocedure('stock_offers_due()') IS NOT NULL",   # stock
    "0053": "to_regclass('veanio_job') IS NOT NULL AND to_regprocedure('veanio_work_due()') IS NOT NULL AND to_regprocedure('purge_cerveau()') IS NOT NULL",   # missions, automatisations, connexions
    "0054": "to_regclass('ai_spend') IS NOT NULL AND to_regprocedure('ai_spend_count()') IS NOT NULL",   # coût de l'IA
    "0055": "to_regclass('client_due') IS NOT NULL AND to_regprocedure('client_merge_follow()') IS NOT NULL",   # carnets, suppléments, à régler
}
_state: dict[str, dict] = {k: {"ok": False, "checked": float("-inf")} for k in CHECKS}


async def _passed(conn, name: str) -> bool:
    s = _state[name]
    if not s["ok"] and time.monotonic() - s["checked"] > 60:
        row = await fetch_one(conn, f"SELECT {CHECKS[name]} AS ok")
        s.update(ok=bool(row["ok"]), checked=time.monotonic())
    return s["ok"]


async def ready44(conn) -> bool:
    return await _passed(conn, "0044")


async def ready45(conn) -> bool:
    return await _passed(conn, "0045")


async def ready46(conn) -> bool:
    return await _passed(conn, "0046")


async def ready47(conn) -> bool:
    return await _passed(conn, "0047")


async def ready48(conn) -> bool:
    return await _passed(conn, "0048")


async def ready49(conn) -> bool:
    return await _passed(conn, "0049")


async def ready50(conn) -> bool:
    return await _passed(conn, "0050")


async def ready52(conn) -> bool:
    return await _passed(conn, "0052")


async def ready53(conn) -> bool:
    return await _passed(conn, "0053")


async def need53(conn) -> None:
    if not await ready53(conn):
        raise _late()


async def ready(conn) -> bool:
    return await _passed(conn, "0039")


async def ready40(conn) -> bool:
    return await _passed(conn, "0040")


async def ready41(conn) -> bool:
    return await _passed(conn, "0041")


async def ready42(conn) -> bool:
    return await _passed(conn, "0042")


async def ready43(conn) -> bool:
    return await _passed(conn, "0043")


def _late():
    return api_error(503, "migration_missing", "Cette fonction sera disponible dans quelques minutes (mise à jour en cours).")


async def need44(conn) -> None:
    if not await ready44(conn):
        raise _late()


async def need45(conn) -> None:
    if not await ready45(conn):
        raise _late()


async def need46(conn) -> None:
    if not await ready46(conn):
        raise _late()


async def need47(conn) -> None:
    if not await ready47(conn):
        raise _late()


async def need48(conn) -> None:
    if not await ready48(conn):
        raise _late()


async def need(conn) -> None:
    if not await ready(conn):
        raise _late()


async def need40(conn) -> None:
    if not await ready40(conn):
        raise _late()


async def need43(conn) -> None:
    if not await ready43(conn):
        raise _late()


async def need49(conn) -> None:
    if not await ready49(conn):
        raise _late()


async def need50(conn) -> None:
    if not await ready50(conn):
        raise _late()


async def ready51(conn) -> bool:
    return await _passed(conn, "0051")


async def need51(conn) -> None:
    if not await ready51(conn):
        raise _late()


async def need52(conn) -> None:
    if not await ready52(conn):
        raise _late()


async def ready54(conn) -> bool:
    return await _passed(conn, "0054")


async def need54(conn) -> None:
    if not await ready54(conn):
        raise _late()


async def ready55(conn) -> bool:
    return await _passed(conn, "0055")


async def need55(conn) -> None:
    if not await ready55(conn):
        raise _late()
