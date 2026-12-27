"""Stockage des fichiers déposés.

VENIO_STORAGE_BACKEND=local (défaut) : disque (VENIO_STORAGE_DIR).
VENIO_STORAGE_BACKEND=supabase : bucket privé Supabase Storage (VENIO_SUPABASE_URL,
VENIO_SUPABASE_SERVICE_KEY, VENIO_SUPABASE_BUCKET). Obligatoire chez les hébergeurs dont le disque
est effacé à chaque redémarrage (offres gratuites).
"""
import io
import os
from pathlib import Path
from uuid import uuid4

import httpx
from PIL import Image, ImageOps

ALLOWED = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf"}
MAX_BYTES = 10 * 1024 * 1024


class StorageError(ValueError):
    pass


def storage_root() -> Path:
    root = Path(os.environ.get("VENIO_STORAGE_DIR", "./var/uploads"))
    root.mkdir(parents=True, exist_ok=True)
    return root


FORMATS = ("JPEG", "PNG", "WEBP")
MAX_PIXELS = 50_000_000   # au-delà, un petit fichier piégé remplirait la mémoire du serveur une fois décompressé


def open_image(data: bytes) -> Image.Image:
    """Ouvre une photo sans la décompresser : seuls trois formats sont lus, et la taille est contrôlée avant."""
    img = Image.open(io.BytesIO(data), formats=FORMATS)
    if img.width * img.height > MAX_PIXELS:
        raise StorageError("Photo trop grande : réduisez-la avant de l'envoyer.")
    return img


def sanitize(data: bytes, mime: str) -> bytes:
    """Ré-encode les images pour supprimer les métadonnées (EXIF, position GPS)."""
    if mime == "application/pdf":
        if not data.startswith(b"%PDF-"):
            raise StorageError("Fichier PDF invalide.")
        return data
    try:
        img = open_image(data)
        img = ImageOps.exif_transpose(img)
        img.thumbnail((2560, 2560))
        out = io.BytesIO()
        fmt = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}[mime]
        if fmt == "JPEG" and img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        img.save(out, format=fmt, quality=85)
        return out.getvalue()
    except StorageError:
        raise
    except Exception as exc:  # image corrompue ou format menteur
        raise StorageError("Image illisible.") from exc


def _backend() -> str:
    return os.environ.get("VENIO_STORAGE_BACKEND", "local")


def _supabase(bucket: str | None = None) -> tuple[str, dict[str, str]]:
    url = os.environ["VENIO_SUPABASE_URL"].rstrip("/")
    bucket = bucket or os.environ.get("VENIO_SUPABASE_BUCKET", "venio-files")
    key = os.environ["VENIO_SUPABASE_SERVICE_KEY"]
    return f"{url}/storage/v1/object/{bucket}", {"Authorization": f"Bearer {key}", "apikey": key}


def put(key: str, data: bytes, mime: str) -> None:
    """Écrit un fichier déjà nettoyé sous un nom choisi. Fonction bloquante : l'appeler via asyncio.to_thread."""
    if ".." in key or key.startswith("/"):
        raise StorageError("Chemin invalide.")
    if _backend() == "supabase":
        base, headers = _supabase()
        r = httpx.post(f"{base}/{key}", content=data, headers={**headers, "Content-Type": mime, "x-upsert": "false"}, timeout=30)
        if r.status_code >= 300:
            raise RuntimeError(f"Supabase Storage {r.status_code}: {r.text[:200]}")
        return
    path = storage_root() / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def save(tenant_id: str, data: bytes, mime: str) -> str:
    """Valide, nettoie et enregistre un fichier. Fonction bloquante : l'appeler via asyncio.to_thread."""
    if mime not in ALLOWED:
        raise StorageError("Format accepté : JPEG, PNG, WebP ou PDF.")
    if len(data) > MAX_BYTES:
        raise StorageError("Fichier trop volumineux (10 Mo maximum).")
    clean = sanitize(data, mime)
    key = f"{tenant_id}/{uuid4()}{ALLOWED[mime]}"
    put(key, clean, mime)
    return key


def read(key: str) -> bytes:
    """Lit un fichier. Fonction bloquante : l'appeler via asyncio.to_thread."""
    if ".." in key or key.startswith("/"):
        raise StorageError("Chemin invalide.")
    if _backend() == "supabase":
        base, headers = _supabase()
        r = httpx.get(f"{base}/{key}", headers=headers, timeout=30)
        if r.status_code >= 300:
            raise RuntimeError(f"Supabase Storage {r.status_code}")
        return r.content
    path = (storage_root() / key).resolve()
    if storage_root().resolve() not in path.parents:
        raise StorageError("Chemin invalide.")
    return path.read_bytes()


def delete(key: str) -> None:
    """Supprime un fichier (absent : rien à faire). Fonction bloquante : l'appeler via asyncio.to_thread."""
    if ".." in key or key.startswith("/"):
        raise StorageError("Chemin invalide.")
    if _backend() == "supabase":
        base, headers = _supabase()
        r = httpx.delete(f"{base}/{key}", headers=headers, timeout=30)
        if r.status_code >= 300 and r.status_code != 404:
            raise RuntimeError(f"Supabase Storage {r.status_code}")
        return
    path = (storage_root() / key).resolve()
    if storage_root().resolve() not in path.parents:
        raise StorageError("Chemin invalide.")
    path.unlink(missing_ok=True)


# ----------------------------------------------------------------------------- vidéos et photos des réseaux sociaux
# Bucket privé à part. Le navigateur dépose le fichier directement dans le stockage, avec une adresse signée valable pour
# ce seul fichier : une vidéo ne traverse jamais notre serveur, dont la mémoire est limitée. Instagram la relit par une
# adresse signée de courte durée. En local, le fichier passe par l'API. Fonctions bloquantes : asyncio.to_thread.

SOCIAL_BUCKET = "venio-social"
SOCIAL_MIMES = {"video/mp4": ".mp4", "video/quicktime": ".mov", "image/jpeg": ".jpg"}
SOCIAL_MAX_BYTES = 50 * 1024 * 1024


def is_local() -> bool:
    return _backend() != "supabase"


def _social(kind: str, key: str = "") -> tuple[str, dict[str, str], str]:
    base, headers = _supabase(SOCIAL_BUCKET)
    root = base.split("/object/")[0]
    return f"{root}/object/{kind}/{SOCIAL_BUCKET}{'/' + key if key else ''}", headers, root


def social_upload_url(key: str) -> str:
    """Adresse où le navigateur dépose ce fichier (méthode PUT)."""
    url, headers, root = _social("upload/sign", key)
    r = httpx.post(url, headers=headers, timeout=20)
    if r.status_code >= 300:
        raise RuntimeError(f"Supabase Storage {r.status_code}")
    return root + r.json()["url"]


def social_size(key: str) -> int | None:
    """Taille du fichier réellement reçu ; None s'il n'est pas arrivé."""
    if is_local():
        path = storage_root() / key
        return path.stat().st_size if path.is_file() else None
    url, headers, _ = _social("authenticated", key)
    r = httpx.head(url, headers=headers, timeout=20)
    return int(r.headers.get("content-length") or 0) or None if r.status_code == 200 else None


def social_read_urls(keys: list[str], seconds: int) -> dict[str, str]:
    """Adresses de lecture temporaires (Supabase), en un seul appel."""
    if not keys:
        return {}
    url, headers, root = _social("sign")
    r = httpx.post(url, headers=headers, json={"expiresIn": seconds, "paths": keys}, timeout=20)
    if r.status_code >= 300:
        raise RuntimeError(f"Supabase Storage {r.status_code}")
    return {x["path"]: root + x["signedURL"] for x in r.json() if x.get("signedURL")}


def social_delete(keys: list[str]) -> None:
    if is_local():
        for key in keys:
            delete(key)
        return
    base, headers = _supabase(SOCIAL_BUCKET)
    for key in keys:
        r = httpx.delete(f"{base}/{key}", headers=headers, timeout=20)
        if r.status_code >= 300 and r.status_code not in (400, 404):   # déjà absent : rien à faire
            raise RuntimeError(f"Supabase Storage {r.status_code}")
