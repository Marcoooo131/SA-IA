"""Double vérification : un code à 6 chiffres donné par une application (Google Authenticator, etc.), norme TOTP (RFC 6238)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import execute, fetch_one, tx
from ..deps import Auth, current_auth
from ..errors import api_error
from ..ratelimit import hit, limit
from ..security import decrypt_secret, encrypt_secret, verify_password
from . import lots

router = APIRouter(prefix="/api/auth/second-factor", tags=["double vérification"])
PURPOSE = "totp"


def code_at(secret: str, step: int) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    mac = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    i = mac[-1] & 15
    return f"{(struct.unpack('>I', mac[i:i + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def matching_step(secret: str, code: str, now: float | None = None) -> int | None:
    """Accepte le code en cours, le précédent et le suivant (horloges un peu décalées)."""
    step = int((now or time.time()) // 30)
    return next((s for s in (step, step - 1, step + 1) if hmac.compare_digest(code_at(secret, s), code)), None)


def _digest(code: str) -> str:
    return hashlib.sha256(f"{get_settings().secret_key}:{code}".encode()).hexdigest()


async def enabled(user_id: UUID) -> bool:
    async with tx(user_id=user_id) as conn:
        return await lots.ready(conn) and bool(await fetch_one(conn, "SELECT 1 FROM user_totp WHERE user_id = :u AND enabled_at IS NOT NULL", u=user_id))


async def verify(user_id: UUID, code: str) -> bool:
    """Code de l'application (utilisable une seule fois) ou code de secours (brûlé après usage)."""
    code = "".join(c for c in code.lower() if c.isalnum())
    hit(f"second_factor:{user_id}", 10, 900)
    async with tx(user_id=user_id) as conn:
        row = await fetch_one(conn, "SELECT secret_enc, last_step, recovery FROM user_totp WHERE user_id = :u FOR UPDATE", u=user_id)
        if not row:
            return False
        if len(code) == 6 and code.isdigit():
            secret = decrypt_secret(get_settings().secret_key, PURPOSE, row["secret_enc"])
            step = matching_step(secret, code) if secret else None
            if step is None or step <= row["last_step"]:
                return False
            await execute(conn, "UPDATE user_totp SET last_step = :s WHERE user_id = :u", s=step, u=user_id)
            return True
        if _digest(code) in row["recovery"]:
            await execute(conn, "UPDATE user_totp SET recovery = array_remove(recovery, :d) WHERE user_id = :u", d=_digest(code), u=user_id)
            return True
    return False


@router.get("")
async def status(auth: Auth = Depends(current_auth)) -> dict:
    async with tx(user_id=auth.user_id) as conn:
        await lots.need(conn)
        row = await fetch_one(conn, "SELECT enabled_at, cardinality(recovery) AS left FROM user_totp WHERE user_id = :u", u=auth.user_id)
    return {"enabled": bool(row and row["enabled_at"]), "recovery_left": row["left"] if row and row["enabled_at"] else 0}


class PasswordIn(BaseModel):
    password: str = Field(max_length=200)


async def _password(auth: Auth, password: str) -> None:
    hit(f"second_factor_pwd:{auth.user_id}", 10, 900)
    async with tx() as conn:
        u = await fetch_one(conn, "SELECT password_hash FROM app_user WHERE id = :u", u=auth.user_id)
    if not verify_password(u["password_hash"], password):
        raise api_error(403, "invalid_password", "Mot de passe incorrect.")


@router.post("/start", dependencies=[Depends(limit("second_factor", 20, 600))])
async def start(body: PasswordIn, auth: Auth = Depends(current_auth)) -> dict:
    await _password(auth, body.password)
    secret = base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")
    async with tx(user_id=auth.user_id) as conn:
        await lots.need(conn)
        row = await fetch_one(conn, "SELECT enabled_at FROM user_totp WHERE user_id = :u", u=auth.user_id)
        if row and row["enabled_at"]:
            raise api_error(409, "already_enabled", "La double vérification est déjà active.")
        await execute(conn, "INSERT INTO user_totp (user_id, secret_enc) VALUES (:u, :s) ON CONFLICT (user_id) DO UPDATE SET secret_enc = :s, last_step = 0",
                      u=auth.user_id, s=encrypt_secret(get_settings().secret_key, PURPOSE, secret))
    uri = f"otpauth://totp/{quote(f'Veanio:{auth.email}')}?secret={secret}&issuer=Veanio"
    import io

    import segno
    buf = io.BytesIO()
    segno.make(uri, error="m").save(buf, kind="svg", scale=5, border=2, dark="#14213D", xmldecl=False, svgns=True)
    return {"secret": " ".join(secret[i:i + 4] for i in range(0, len(secret), 4)), "uri": uri, "qr": "data:image/svg+xml;base64," + base64.b64encode(buf.getvalue()).decode()}


class CodeIn(BaseModel):
    code: str = Field(min_length=6, max_length=20)


@router.post("/enable", dependencies=[Depends(limit("second_factor", 20, 600))])
async def enable(body: CodeIn, auth: Auth = Depends(current_auth)) -> dict:
    async with tx(user_id=auth.user_id) as conn:
        await lots.need(conn)
        row = await fetch_one(conn, "SELECT enabled_at FROM user_totp WHERE user_id = :u", u=auth.user_id)
    if not row or row["enabled_at"]:
        raise api_error(409, "not_started", "Recommencez la mise en place.")
    if not await verify(auth.user_id, body.code):
        raise api_error(422, "invalid_code", "Code incorrect. Vérifiez l'heure de votre téléphone et réessayez avec le code affiché maintenant.")
    codes = [secrets.token_hex(5) for _ in range(8)]
    async with tx(user_id=auth.user_id) as conn:
        await execute(conn, "UPDATE user_totp SET enabled_at = now(), recovery = :r WHERE user_id = :u", r=[_digest(c) for c in codes], u=auth.user_id)
        # Les autres appareils devront passer la nouvelle vérification.
        await execute(conn, "DELETE FROM user_session WHERE user_id = :u AND token_hash <> :h", u=auth.user_id, h=auth.token_hash)
    return {"recovery": [f"{c[:5]}-{c[5:]}" for c in codes]}


@router.post("/disable")
async def disable(body: PasswordIn, auth: Auth = Depends(current_auth)) -> dict:
    await _password(auth, body.password)
    async with tx(user_id=auth.user_id) as conn:
        await lots.need(conn)
        await execute(conn, "DELETE FROM user_totp WHERE user_id = :u", u=auth.user_id)
    return {"ok": True}
