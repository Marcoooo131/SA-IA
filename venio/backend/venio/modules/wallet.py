"""Cartes de fidélité dans Google Wallet et Apple Wallet.

Google Wallet : lien « Ajouter à Google Wallet » (jeton JWT signé par le compte de service de l'émetteur, qui
contient la classe et l'objet de la carte), puis mise à jour du solde par l'API REST après chaque passage.
Réglages : VENIO_GOOGLE_WALLET_ISSUER_ID et VENIO_GOOGLE_WALLET_SERVICE_ACCOUNT (clé JSON du compte de service).

Apple Wallet : fichier .pkpass (pass.json, images, manifeste, signature PKCS#7 avec le certificat « Pass Type ID »
et le certificat intermédiaire WWDR d'Apple), régénéré avec le solde courant à chaque téléchargement.
Réglages : VENIO_APPLE_PASS_TYPE_ID, VENIO_APPLE_TEAM_ID, VENIO_APPLE_PASS_P12 (certificat .p12 en base64),
VENIO_APPLE_PASS_P12_PASSWORD, VENIO_APPLE_WWDR_PEM (certificat WWDR en base64).
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import re
import time
import zipfile
from functools import lru_cache
from typing import Any

import httpx

from ..config import get_settings
from ..langues import country_of
from ..traduire import pour

GOOGLE_SAVE = "https://pay.google.com/gp/v/save/"
GOOGLE_API = "https://walletobjects.googleapis.com/walletobjects/v1"
ORANGE, INK = "#F28C28", "#14213D"


def _hex(color: str | None, default: str) -> str:
    return color if color and re.fullmatch(r"#[0-9A-Fa-f]{6}", color) else default


def _balance_text(program: dict, card: dict) -> tuple[str, str]:
    if program["mode"] == "cagnotte":
        return "Cagnotte", f"{card['balance_cents'] / 100:.2f}".replace(".", ",") + " €"
    return "Tampons", f"{card['stamps']} / {program['stamps_goal']}"


def _reward_text(program: dict) -> str:
    if program["mode"] == "cagnotte":
        return f"{program['percent']} % de chaque achat crédité"
    return f"{program['stamps_goal']} tampons = {program['reward_label']}"


# ---------------------------------------------------------------- Google Wallet

def google_configured() -> bool:
    s = get_settings()
    return bool(s.google_wallet_issuer_id and s.google_wallet_service_account)


@lru_cache(maxsize=1)
def _service_account() -> dict[str, Any]:
    raw = get_settings().google_wallet_service_account.strip()
    if not raw.startswith("{"):
        raw = base64.b64decode(raw).decode()
    return json.loads(raw)


def _ids(tenant: dict, card: dict) -> tuple[str, str]:
    issuer = get_settings().google_wallet_issuer_id
    return f"{issuer}.veanio-{tenant['id']}", f"{issuer}.veanio-card-{card['id']}"


def _google_objects(tenant: dict, program: dict, card: dict) -> tuple[dict, dict]:
    class_id, object_id = _ids(tenant, card)
    branding = tenant.get("branding") or {}
    logo = branding.get("logo_url") or "https://marcoooo131.github.io/SA-IA/signature-veanio/logo-veanio.png"
    t = pour(tenant)
    label, value = _balance_text(program, card)
    label = t(label)
    klass = {"id": class_id, "issuerName": tenant["name"][:60], "programName": t(f"Fidélité {tenant['name']}")[:60],
             "programLogo": {"sourceUri": {"uri": logo}}, "hexBackgroundColor": _hex(program.get("card_color") or branding.get("primary_color"), INK),
             "reviewStatus": "UNDER_REVIEW", "countryCode": country_of(tenant)}
    points = ({"label": label, "balance": {"money": {"micros": card["balance_cents"] * 10_000, "currencyCode": "EUR"}}}
              if program["mode"] == "cagnotte" else {"label": label, "balance": {"string": value}})
    obj = {"id": object_id, "classId": class_id, "state": "ACTIVE", "accountId": card["number"],
           "accountName": f"{card['first_name']} {card.get('last_name') or ''}".strip(), "loyaltyPoints": points,
           "barcode": {"type": "QR_CODE", "value": card["url"], "alternateText": card["number"]},
           "textModulesData": [{"header": t("Programme"), "body": t(_reward_text(program))}],
           "linksModuleData": {"uris": [{"uri": card["url"], "description": t("Ma carte et réservation")}]}}
    return klass, obj


def google_save_url(tenant: dict, program: dict, card: dict) -> str:
    import jwt
    sa = _service_account()
    klass, obj = _google_objects(tenant, program, card)
    claims = {"iss": sa["client_email"], "aud": "google", "typ": "savetowallet", "iat": int(time.time()),
              "origins": [get_settings().public_base_url], "payload": {"loyaltyClasses": [klass], "loyaltyObjects": [obj]}}
    return GOOGLE_SAVE + jwt.encode(claims, sa["private_key"], algorithm="RS256")


async def _google_token() -> str:
    import jwt
    sa = _service_account()
    now = int(time.time())
    assertion = jwt.encode({"iss": sa["client_email"], "scope": "https://www.googleapis.com/auth/wallet_object.issuer",
                            "aud": "https://oauth2.googleapis.com/token", "iat": now, "exp": now + 3600},
                           sa["private_key"], algorithm="RS256")
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post("https://oauth2.googleapis.com/token",
                              data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion})
    r.raise_for_status()
    return r.json()["access_token"]


async def google_update(tenant: dict, program: dict, card: dict) -> None:
    """Met à jour le solde si le client a ajouté la carte (404 : carte jamais ajoutée, rien à faire)."""
    _, obj = _google_objects(tenant, program, card)
    token = await _google_token()
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.patch(f"{GOOGLE_API}/loyaltyObject/{obj['id']}", headers={"Authorization": f"Bearer {token}"},
                               json={"loyaltyPoints": obj["loyaltyPoints"], "textModulesData": obj["textModulesData"]})
    if r.status_code not in (200, 404):
        r.raise_for_status()


# ---------------------------------------------------------------- Apple Wallet

def apple_configured() -> bool:
    s = get_settings()
    return bool(s.apple_pass_type_id and s.apple_team_id and s.apple_pass_p12 and s.apple_wwdr_pem)


def _png(size: int, color: str) -> bytes:
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((0, 0, size - 1, size - 1), fill=color)
    w = max(2, size // 10)
    d.arc((size * 0.22, size * 0.22, size * 0.78, size * 0.78), 200, 520, fill="white", width=w)
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def _rgb(hex_color: str) -> str:
    h = hex_color.lstrip("#")
    return f"rgb({int(h[0:2], 16)}, {int(h[2:4], 16)}, {int(h[4:6], 16)})"


def apple_pkpass(tenant: dict, program: dict, card: dict) -> bytes:
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.serialization import pkcs7, pkcs12
    from cryptography.x509 import load_pem_x509_certificate
    s = get_settings()
    t = pour(tenant)
    label, value = _balance_text(program, card)
    label = t(label)
    bg = _hex(program.get("card_color") or (tenant.get("branding") or {}).get("primary_color"), INK)
    pass_json = {
        "formatVersion": 1, "passTypeIdentifier": s.apple_pass_type_id, "teamIdentifier": s.apple_team_id,
        "serialNumber": str(card["id"]), "organizationName": tenant["name"][:60], "description": t(f"Carte de fidélité {tenant['name']}")[:120],
        "logoText": tenant["name"][:30], "backgroundColor": _rgb(bg), "foregroundColor": "rgb(255, 255, 255)",
        "labelColor": _rgb(ORANGE),
        "storeCard": {
            "primaryFields": [{"key": "balance", "label": label, "value": value}],
            "secondaryFields": [{"key": "name", "label": t("Titulaire"), "value": card["first_name"]},
                                {"key": "visits", "label": t("Passages"), "value": str(card["visits"])}],
            "auxiliaryFields": [{"key": "program", "label": t("Programme"), "value": t(_reward_text(program))}],
            "backFields": [{"key": "number", "label": t("N° de carte"), "value": card["number"]},
                           {"key": "link", "label": t("Ma carte et réservation"), "value": card["url"]},
                           {"key": "info", "label": t("Mise à jour"), "value": t("Le solde s'actualise en rouvrant votre carte depuis le lien.")}],
        },
        "barcodes": [{"format": "PKBarcodeFormatQR", "message": card["url"], "messageEncoding": "iso-8859-1", "altText": card["number"]}],
    }
    icon = _png(87, ORANGE)
    files = {"pass.json": json.dumps(pass_json, ensure_ascii=False).encode(), "icon.png": _png(29, ORANGE),
             "icon@2x.png": _png(58, ORANGE), "icon@3x.png": icon, "logo.png": _png(50, ORANGE), "logo@2x.png": _png(100, ORANGE)}
    manifest = json.dumps({name: hashlib.sha1(data).hexdigest() for name, data in files.items()}).encode()
    key, cert, _ = pkcs12.load_key_and_certificates(base64.b64decode(s.apple_pass_p12),
                                                    (s.apple_pass_p12_password or "").encode() or None)
    wwdr_raw = base64.b64decode(s.apple_wwdr_pem)
    if b"BEGIN CERTIFICATE" in wwdr_raw:
        wwdr = load_pem_x509_certificate(wwdr_raw)
    else:
        from cryptography.x509 import load_der_x509_certificate
        wwdr = load_der_x509_certificate(wwdr_raw)
    signature = (pkcs7.PKCS7SignatureBuilder().set_data(manifest).add_signer(cert, key, hashes.SHA256())
                 .add_certificate(wwdr).sign(serialization.Encoding.DER, [pkcs7.PKCS7Options.DetachedSignature, pkcs7.PKCS7Options.Binary]))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in {**files, "manifest.json": manifest, "signature": signature}.items():
            z.writestr(name, data)
    return out.getvalue()
