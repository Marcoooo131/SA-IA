"""Cartes Wallet : lien Google Wallet signé et fichier Apple .pkpass signé (certificats de test)."""
import base64
import datetime as dt
import io
import json
import zipfile

import jwt
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

from venio.config import get_settings
from venio.modules import wallet

TENANT = {"id": "11111111-1111-1111-1111-111111111111", "name": "Salon Camille", "slug": "salon-camille", "branding": {"primary_color": "#123456"}}
CARD = {"id": "22222222-2222-2222-2222-222222222222", "number": "12345678", "first_name": "Léa", "last_name": "Moreau",
        "balance_cents": 1250, "stamps": 0, "visits": 3, "url": "https://veanio.fr/fidelite?c=abcdefghijklmnopqrstuvwx"}
PROGRAM = {"mode": "cagnotte", "percent": 5, "stamps_goal": 10, "reward_label": "Une coupe offerte"}


def _cert(key, cn):
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, cn)])
    now = dt.datetime.now(dt.timezone.utc)
    return (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now).not_valid_after(now + dt.timedelta(days=1))
            .sign(key, hashes.SHA256()))


def test_google_save_url(monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    s = get_settings()
    monkeypatch.setattr(s, "google_wallet_issuer_id", "3388000000012345678")
    monkeypatch.setattr(s, "google_wallet_service_account", json.dumps({"client_email": "wallet@test.iam.gserviceaccount.com", "private_key": pem}))
    wallet._service_account.cache_clear()
    assert wallet.google_configured()
    url = wallet.google_save_url(TENANT, PROGRAM, CARD)
    claims = jwt.decode(url.rsplit("/", 1)[1], key.public_key(), algorithms=["RS256"], audience="google")
    obj = claims["payload"]["loyaltyObjects"][0]
    assert obj["loyaltyPoints"]["balance"]["money"]["micros"] == 12_500_000 and obj["barcode"]["value"] == CARD["url"]
    assert claims["payload"]["loyaltyClasses"][0]["hexBackgroundColor"] == "#123456"
    wallet._service_account.cache_clear()


def test_apple_pkpass(monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    cert = _cert(key, "Pass Type ID: pass.fr.veanio.test")
    wwdr_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    p12 = pkcs12.serialize_key_and_certificates(b"pass", key, cert, None, serialization.BestAvailableEncryption(b"secret"))
    s = get_settings()
    for k, v in {"apple_pass_type_id": "pass.fr.veanio.test", "apple_team_id": "ABCDE12345", "apple_pass_p12": base64.b64encode(p12).decode(),
                 "apple_pass_p12_password": "secret",
                 "apple_wwdr_pem": base64.b64encode(_cert(wwdr_key, "WWDR").public_bytes(serialization.Encoding.PEM)).decode()}.items():
        monkeypatch.setattr(s, k, v)
    data = wallet.apple_pkpass(TENANT, {**PROGRAM, "mode": "tampons"}, {**CARD, "stamps": 7})
    z = zipfile.ZipFile(io.BytesIO(data))
    assert {"pass.json", "manifest.json", "signature", "icon.png", "logo.png"} <= set(z.namelist())
    p = json.loads(z.read("pass.json"))
    assert p["storeCard"]["primaryFields"][0]["value"] == "7 / 10" and p["barcodes"][0]["message"] == CARD["url"]
    assert set(json.loads(z.read("manifest.json"))) >= {"pass.json", "icon.png"}
