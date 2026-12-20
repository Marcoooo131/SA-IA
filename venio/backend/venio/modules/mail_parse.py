"""Lecture des emails de réservation (Planity ou autre outil) transférés par le professionnel.

Le format exact des emails peut changer : la lecture est volontairement tolérante (dates en français,
« 14h30 » ou « 14:30 », client et prestation sur des lignes « Client : … », « Prestation : … », etc.).
Un email sans date lisible est signalé au pro comme « illisible » plutôt que deviné.
"""
from __future__ import annotations

import html as html_lib
import re
import unicodedata
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

MONTHS = {
    "janvier": 1, "janv": 1, "jan": 1, "fevrier": 2, "fevr": 2, "fev": 2, "mars": 3, "mar": 3, "avril": 4, "avr": 4,
    "mai": 5, "juin": 6, "juillet": 7, "juil": 7, "aout": 8, "septembre": 9, "sept": 9, "sep": 9,
    "octobre": 10, "oct": 10, "novembre": 11, "nov": 11, "decembre": 12, "dec": 12,
}
_MONTH_RE = "|".join(sorted(MONTHS, key=len, reverse=True))
DATE_WORD = re.compile(rf"\b(\d{{1,2}})(?:er)?\s+({_MONTH_RE})\.?(?:\s+(\d{{4}}))?\b")
DATE_NUM = re.compile(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2}|\d{4}))?\b")
TIME = re.compile(r"\b([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)?(?![\d/])")
PHONE = re.compile(r"(?<!\d)(?:\+33\s?|0033\s?|0)([1-9](?:[\s.-]?\d{2}){4})(?!\d)")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
LABEL_NAME = re.compile(r"^\W*(?:client(?:e)?|nom(?: du client)?|cliente?\s+concern[ée]e?)\s*:\s*(.+)$", re.I | re.M)
LABEL_SERVICE = re.compile(r"^\W*(?:prestations?|services?|soins?|motif)\s*:\s*(.+)$", re.I | re.M)
NAME_WORD = r"[A-ZÀ-ÖØ-Þ][\wÀ-ÿ'’-]+"
NAME_PHRASE = re.compile(rf"(?:rendez-vous|réservation|rdv)\s+(?:de|pour|avec)\s+({NAME_WORD}(?:\s+{NAME_WORD}\.?){{0,2}})")
NAME_ACTION = re.compile(rf"({NAME_WORD}(?:\s+{NAME_WORD}\.?){{0,2}})\s+a\s+(?:réservé|pris (?:un )?rendez-vous|annulé|modifié)")
# Lignes d'en-tête d'un transfert manuel : leur date est celle de l'email, pas celle du rendez-vous.
FORWARD_HEADER = re.compile(r"^\W*(?:date|envoy[ée]|sent|de|from|à|to|objet|subject)\s*:.*$|^le .{5,80} a écrit\s*:?\s*$", re.I | re.M)
SKIP_EMAIL = re.compile(r"planity|noreply|no-reply|ne-pas-repondre|google\.com|veanio", re.I)


@dataclass
class Parsed:
    kind: str  # "new" | "cancel"
    starts_at: datetime | None
    first_name: str
    last_name: str | None
    phone: str | None
    email: str | None
    service: str | None


def html_to_text(raw: str) -> str:
    s = re.sub(r"(?is)<(script|style|head).*?</\1>", " ", raw)
    s = re.sub(r"(?i)<br\s*/?>|</(p|div|tr|li|h\d|table)>", "\n", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    s = html_lib.unescape(s)
    return "\n".join(re.sub(r"[ \t\u00a0]+", " ", line).strip() for line in s.splitlines())


def _fold(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def format_phone(raw: str) -> str:
    digits = "0" + re.sub(r"\D", "", raw)[-9:]
    return " ".join(digits[i:i + 2] for i in range(0, 10, 2))


def _year_for(day: int, month: int, today: date) -> int:
    try:
        candidate = date(today.year, month, day)
    except ValueError:
        return today.year
    return today.year + 1 if candidate < today - timedelta(days=60) else today.year


def find_start(text: str, tz: ZoneInfo, now: datetime) -> datetime | None:
    """Première date suivie (ou précédée de près) d'une heure : c'est le rendez-vous."""
    folded = _fold(text)
    today = now.astimezone(tz).date()
    candidates: list[tuple[int, int, int, int | None]] = []  # position, jour, mois, année
    for m in DATE_WORD.finditer(folded):
        candidates.append((m.start(), int(m.group(1)), MONTHS[m.group(2)], int(m.group(3)) if m.group(3) else None))
    for m in DATE_NUM.finditer(folded):
        y = m.group(3)
        candidates.append((m.start(), int(m.group(1)), int(m.group(2)), (2000 + int(y)) if y and len(y) == 2 else (int(y) if y else None)))
    candidates.sort()
    for pos, d, mo, y in candidates:
        if not (1 <= mo <= 12 and 1 <= d <= 31):
            continue
        window = folded[pos:pos + 70]
        t = TIME.search(window, pos=len(str(d)) + 2) or TIME.search(folded[max(0, pos - 40):pos])
        if not t:
            continue
        try:
            day = date(y or _year_for(d, mo, today), mo, d)
        except ValueError:
            continue
        return datetime.combine(day, time(int(t.group(1)), int(t.group(2) or 0)), tz)
    return None


def _split_name(raw: str) -> tuple[str, str | None]:
    raw = re.split(r"[,;|(\n]|\s{2,}|\s[-–]\s", raw.strip())[0].strip(" .:")
    words = [w for w in raw.split() if not EMAIL.fullmatch(w)][:3]
    if not words:
        return "Client", None
    first = words[0][:80]
    last = " ".join(words[1:])[:80] or None
    return first, last


def parse_booking(subject: str, body: str, tz: ZoneInfo, now: datetime) -> Parsed:
    text = FORWARD_HEADER.sub("", body or "")
    full = f"{subject or ''}\n{text}"
    folded = _fold(full)
    kind = "cancel" if re.search(r"\bannul", folded) else "new"

    name = None
    for pattern in (LABEL_NAME, NAME_ACTION, NAME_PHRASE):
        m = pattern.search(full)
        if m and m.group(1).strip():
            name = m.group(1)
            break
    first, last = _split_name(name) if name else ("Client", None)

    service = None
    m = LABEL_SERVICE.search(text)
    if m:
        service = m.group(1).strip()[:160] or None

    phone = None
    m = PHONE.search(text)
    if m:
        phone = format_phone(m.group(0))

    email = next((e for e in EMAIL.findall(text) if not SKIP_EMAIL.search(e)), None)

    return Parsed(kind=kind, starts_at=find_start(full, tz, now), first_name=first, last_name=last,
                  phone=phone, email=email.lower()[:200] if email else None, service=service)


GMAIL_CODE = re.compile(r"(?<!\d)(\d{9})(?!\d)")
GMAIL_LINK = re.compile(r"https://(?:mail-settings|mail|isolated)\.google\.com/\S+")


def gmail_confirmation(sender: str, subject: str, body: str) -> str | None:
    """Gmail envoie un code à l'adresse de transfert avant d'activer le transfert automatique."""
    if "forwarding-noreply@google.com" not in (sender or "").lower() and not re.search(
            r"confirmation de transfert|forwarding confirmation", subject or "", re.I):
        return None
    code = GMAIL_CODE.search(body or "")
    link = GMAIL_LINK.search(body or "")
    parts = []
    if code:
        parts.append(f"Code de confirmation : {code.group(1)}")
    if link:
        parts.append(link.group(0).rstrip(").,>\"'")[:400])
    return " — ".join(parts) or "Demande de confirmation Gmail reçue."
