"""Images de la page publique (logo, photo de couverture) stockées en data URL dans tenant.branding.

L'image est toujours décodée puis ré-encodée côté serveur : seuls des pixels sont conservés (pas de
métadonnées, pas de SVG ni de script), à une taille bornée pour garder la page publique légère.
"""
from __future__ import annotations

import base64
import io
import re

from PIL import ImageOps

from .storage import open_image

DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$")
MAX_INPUT_CHARS = 4_000_000  # ~3 Mo d'image avant réduction


class ImageError(ValueError):
    pass


def normalize_data_url(value: str, max_w: int, max_h: int) -> str:
    m = DATA_URL_RE.match(value)
    if not m or len(value) > MAX_INPUT_CHARS:
        raise ImageError("image attendue (PNG, JPEG ou WebP)")
    try:
        img = open_image(base64.b64decode(m.group(2), validate=True))
        img = ImageOps.exif_transpose(img)
        img.thumbnail((max_w, max_h))
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA")
        out = io.BytesIO()
        img.save(out, format="WEBP", quality=82, method=4)
    except Exception as exc:  # image corrompue ou format menteur
        raise ImageError("image illisible") from exc
    return "data:image/webp;base64," + base64.b64encode(out.getvalue()).decode()
