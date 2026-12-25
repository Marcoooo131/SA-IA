"""Boîte mail de prospection (Gmail) : envoi par SMTP, lecture des réponses par IMAP.

La boîte est ouverte en lecture seule : rien n'y est marqué lu, déplacé ou effacé. Seuls les en-têtes des nouveaux
messages sont regardés ; le contenu n'est lu que s'il s'agit d'une réponse à un mail envoyé d'ici. Les autres
messages de la boîte ne sont ni lus, ni enregistrés.
"""
from __future__ import annotations

import email
import imaplib
import re
import smtplib
from dataclasses import dataclass, field
from datetime import datetime, timezone
from email.message import EmailMessage
from email.policy import default as POLICY
from email.utils import formataddr, getaddresses, make_msgid, parseaddr, parsedate_to_datetime
from uuid import UUID

from ..config import get_settings
from . import mail_parse

HEADERS = "FROM TO CC DELIVERED-TO SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES AUTO-SUBMITTED X-AUTOREPLY PRECEDENCE X-FAILED-RECIPIENTS"
BATCH = 200


class BoxError(Exception):
    """Boîte injoignable ou mot de passe refusé : message prêt à afficher, le mail reste en file."""


class BadAddress(Exception):
    """Adresse refusée par le serveur : inutile de réessayer."""


def configured() -> bool:
    s = get_settings()
    return bool(s.prospect_mailbox and s.prospect_mailbox_password)


def token(prospect_id: UUID | str) -> str:
    return "r" + str(prospect_id).replace("-", "")[:12]


def reply_address(prospect_id: UUID | str) -> str:
    """contact+r1a2b3…@gmail.com : arrive dans la même boîte et dit à quelle entreprise appartient la réponse."""
    name, _, domain = get_settings().prospect_mailbox.partition("@")
    return f"{name}+{token(prospect_id)}@{domain}"


def _connect() -> smtplib.SMTP_SSL:
    s = get_settings()
    smtp = smtplib.SMTP_SSL(s.prospect_smtp_host, 465, timeout=30)
    try:
        smtp.login(s.prospect_mailbox, s.prospect_mailbox_password.replace(" ", ""))
    except Exception:
        smtp.close()
        raise
    return smtp


def send(prospect_id: UUID | str, to: str, subject: str, text: str, html: str, *, sender: str, answer_to: list[str] | None = None,
         unsubscribe: str | None = None) -> str:
    """Envoie un message et rend son identifiant."""
    msg = EmailMessage()
    msg["From"] = formataddr((sender, get_settings().prospect_mailbox))
    msg["To"], msg["Subject"], msg["Reply-To"] = to, re.sub(r"\s+", " ", subject), reply_address(prospect_id)
    msg["Message-ID"] = make_msgid(domain="veanio.fr")
    if answer_to:
        msg["In-Reply-To"], msg["References"] = answer_to[-1], " ".join(answer_to[-10:])
    if unsubscribe:
        msg["List-Unsubscribe"] = f"<{unsubscribe}>"
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    try:
        with _connect() as smtp:
            smtp.send_message(msg)
    except smtplib.SMTPAuthenticationError as e:
        raise BoxError("Gmail refuse le mot de passe d'application. Créez-en un nouveau et mettez-le à jour sur Render.") from e
    except smtplib.SMTPRecipientsRefused as e:
        raise BadAddress("Adresse refusée par le serveur de messagerie.") from e
    except (smtplib.SMTPException, OSError) as e:
        raise BoxError(f"Gmail n'a pas accepté l'envoi ({type(e).__name__}).") from e
    return str(msg["Message-ID"])


# ----------------------------------------------------------------------------- réponses

@dataclass
class Known:
    """Ce qui permet de reconnaître une réponse : jeton de l'adresse, identifiant du mail envoyé, adresse de l'entreprise."""
    tokens: dict[str, UUID] = field(default_factory=dict)
    ids: dict[str, UUID] = field(default_factory=dict)
    emails: dict[str, UUID] = field(default_factory=dict)


@dataclass
class Incoming:
    prospect_id: UUID
    kind: str            # "reponse" | "auto" | "retour" (adresse inexistante)
    message_id: str
    subject: str
    body: str
    at: datetime


@dataclass
class Poll:
    uidvalidity: int
    last_uid: int
    items: list[Incoming] = field(default_factory=list)


def recognize(head: email.message.Message, known: Known) -> tuple[UUID, str] | None:
    sender = parseaddr(str(head.get("From", "")))[1].lower()
    if sender.split("@")[0] in ("mailer-daemon", "postmaster"):
        if re.search(r"delay|incomplete|retard", str(head.get("Subject", "")), re.I):
            return None
        failed = str(head.get("X-Failed-Recipients", "")).lower()
        return next(((pid, "retour") for e, pid in known.emails.items() if e in failed), None)
    if sender == get_settings().prospect_mailbox.lower():
        return None
    pid = None
    for _, a in getaddresses([str(v) for h in ("To", "Cc", "Delivered-To") for v in head.get_all(h, [])]):
        if (m := re.search(r"\+(r[0-9a-f]{12})@", a.lower())) and m.group(1) in known.tokens:
            pid = known.tokens[m.group(1)]
    if not pid:
        refs = re.findall(r"<[^>]+>", f"{head.get('In-Reply-To', '')} {head.get('References', '')}")
        pid = next((known.ids[r] for r in refs if r in known.ids), None) or known.emails.get(sender)
    if not pid:
        return None
    auto = str(head.get("Auto-Submitted", "no")).lower() != "no" or head.get("X-Autoreply") or str(head.get("Precedence", "")).lower() in ("auto_reply", "bulk", "junk")
    return pid, "auto" if auto else "reponse"


QUOTE_START = re.compile(r"^\s*(?:>|le\s.{5,200}a\s+écrit\s*:|on\s.{5,200}wrote\s*:|-{2,}\s*(?:message|original|transf)|_{10,}|(?:de|from)\s*:\s.+@)", re.I)


def strip_quote(text: str) -> str:
    lines = text.replace("\r", "").split("\n")
    for i, line in enumerate(lines):
        # « Le lun. 4 janv. … <adresse> » et « a écrit : » sont souvent coupés sur deux ou trois lignes.
        if QUOTE_START.match(line) or (re.match(r"^\s*le\s", line, re.I) and re.match(r"^\s*le\s.{5,300}a\s+écrit\s*:", " ".join(lines[i:i + 3]), re.I)):
            if (kept := "\n".join(lines[:i]).strip()):
                return kept
            break
    return text.strip()


def _body(raw: bytes) -> str:
    msg = email.message_from_bytes(raw, policy=POLICY)
    part = msg.get_body(preferencelist=("plain", "html"))
    if part is None:
        return "(message sans texte)"
    try:
        text = part.get_content()
    except (LookupError, UnicodeError):
        text = (part.get_payload(decode=True) or b"").decode("utf-8", errors="replace")
    if part.get_content_subtype() == "html":
        text = mail_parse.html_to_text(text)
    return re.sub(r"\n{3,}", "\n\n", strip_quote(text)).replace("\x00", "")[:10_000] or "(message sans texte)"


def _date(value: str | None) -> datetime:
    try:
        d = parsedate_to_datetime(value or "")
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return datetime.now(timezone.utc)


def poll(uidvalidity: int | None, last_uid: int | None, known: Known) -> Poll:
    """Nouveaux messages depuis la dernière lecture. Au premier passage, on part de maintenant : l'historique n'est pas lu."""
    s = get_settings()
    try:
        with imaplib.IMAP4_SSL(s.prospect_imap_host, timeout=30) as box:
            box.login(s.prospect_mailbox, s.prospect_mailbox_password.replace(" ", ""))
            box.select("INBOX", readonly=True)
            validity = int(box.response("UIDVALIDITY")[1][0])
            if last_uid is None or validity != uidvalidity:
                _, data = box.status("INBOX", "(UIDNEXT)")
                return Poll(validity, int(re.search(rb"UIDNEXT (\d+)", data[0]).group(1)) - 1)
            _, data = box.uid("SEARCH", None, f"UID {last_uid + 1}:*")
            uids = sorted(u for u in map(int, (data[0] or b"").split()) if u > last_uid)[:BATCH]
            out = Poll(validity, uids[-1] if uids else last_uid)
            for uid in uids:
                _, data = box.uid("FETCH", str(uid), f"(BODY.PEEK[HEADER.FIELDS ({HEADERS})])")
                head = email.message_from_bytes(next((d[1] for d in data if isinstance(d, tuple)), b""), policy=POLICY)
                who = recognize(head, known)
                if not who:
                    continue
                body = ""
                if who[1] != "retour":
                    _, data = box.uid("FETCH", str(uid), "(BODY.PEEK[]<0.400000>)")
                    body = _body(next((d[1] for d in data if isinstance(d, tuple)), b""))
                out.items.append(Incoming(who[0], who[1], str(head.get("Message-ID") or f"<uid-{validity}-{uid}@{s.prospect_imap_host}>").strip()[:500],
                                          str(head.get("Subject") or "")[:300], body, _date(head.get("Date"))))
            return out
    except imaplib.IMAP4.error as e:
        refused = "AUTHENTICATIONFAILED" in str(e).upper() or "INVALID CREDENTIALS" in str(e).upper()
        raise BoxError("Gmail refuse le mot de passe d'application. Créez-en un nouveau et mettez-le à jour sur Render." if refused
                       else "Gmail n'a pas permis de lire les réponses.") from e
    except OSError as e:
        raise BoxError("Gmail ne répond pas. Nouvel essai dans quelques minutes.") from e
