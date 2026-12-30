"""Bilan mensuel envoyé à chaque professionnel le 1er du mois : ce que Veanio lui a apporté le mois précédent."""
from __future__ import annotations

import logging
from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from ..config import get_settings
from ..langues import PT_MONTHS, lang_of
from ..db import execute, fetch_one
from . import promotions

log = logging.getLogger("venio.reports")
MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
          "novembre", "décembre"]


def _first_of_next_month(d: date) -> date:
    return (d.replace(day=1) + timedelta(days=32)).replace(day=1)


async def schedule_next(conn, tenant_id: UUID, tz: str = "Europe/Paris") -> None:
    """Programme le prochain bilan : le 1er du mois suivant à 8 h (heure de l'entreprise)."""
    today = datetime.now(ZoneInfo(tz)).date()
    run = datetime.combine(_first_of_next_month(today), time(8, 0), ZoneInfo(tz)).astimezone(timezone.utc)
    await execute(conn, "INSERT INTO job (tenant_id, kind, ref_id, run_at) VALUES (:t, 'monthly_report', :t, :r)",
                  t=tenant_id, r=run)


def _euros(cents: int) -> str:
    return f"{cents / 100:,.0f} €".replace(",", " ")


async def build(conn, tenant: dict[str, Any], month_start: date) -> dict[str, Any]:
    """Chiffres du mois civil commençant à ``month_start`` (heure de l'entreprise)."""
    tz = ZoneInfo(tenant["timezone"])
    start = datetime.combine(month_start, time(0), tz)
    end = datetime.combine(_first_of_next_month(month_start), time(0), tz)
    due = await promotions.revenue_sql(conn)   # prix réellement promis, promotions comprises
    bk = await fetch_one(
        conn, "SELECT count(*) FILTER (WHERE b.status IN ('confirmed', 'completed')) AS honored,"
              " count(*) FILTER (WHERE b.status = 'no_show') AS no_shows,"
              " count(*) FILTER (WHERE b.status = 'cancelled') AS cancelled,"
              f" coalesce(sum({due}) FILTER (WHERE b.status IN ('confirmed', 'completed')), 0) AS revenue"
              " FROM booking b JOIN service s ON s.id = b.service_id"
              " WHERE b.starts_at >= :a AND b.starts_at < :z AND b.status <> 'held'", a=start, z=end)
    rec = await fetch_one(
        conn, "SELECT count(*) FILTER (WHERE decision = 'sent') AS sms, count(*) FILTER (WHERE booking_id IS NOT NULL) AS booked,"
              f" coalesce(sum({due}) FILTER (WHERE r.booking_id IS NOT NULL), 0) AS recovered_revenue"
              " FROM missed_call_recovery r LEFT JOIN booking b ON b.id = r.booking_id LEFT JOIN service s ON s.id = b.service_id"
              " WHERE r.created_at >= :a AND r.created_at < :z", a=start, z=end)
    new = await fetch_one(conn, "SELECT count(*) AS n FROM booking WHERE created_at >= :a AND created_at < :z"
                                " AND status IN ('confirmed', 'completed', 'cancelled', 'no_show')", a=start, z=end)
    review = None
    try:
        async with conn.begin_nested():
            review = await fetch_one(conn, "SELECT count(*) AS n, round(avg(rating)::numeric, 1) AS avg FROM review"
                                           " WHERE status = 'published' AND submitted_at >= :a AND submitted_at < :z", a=start, z=end)
    except Exception:  # noqa: BLE001 — table des avis absente : bilan sans avis
        review = None
    return {
        "month": f"{MONTHS[month_start.month - 1]} {month_start.year}",
        "honored": int(bk["honored"]), "no_shows": int(bk["no_shows"]), "cancelled": int(bk["cancelled"]),
        "revenue_cents": int(bk["revenue"]), "online_bookings": int(new["n"]),
        "sms_sent": int(rec["sms"]), "recovered": int(rec["booked"]), "recovered_cents": int(rec["recovered_revenue"]),
        "reviews": int(review["n"]) if review else 0,
        "review_avg": float(review["avg"]) if review and review["avg"] is not None else None,
    }


def _render_pt(tenant_name: str, r: dict[str, Any]) -> tuple[str, str]:
    lines = [f"Olá,\n\nAqui está o seu balanço Veanio de {r['month']} para {tenant_name}.\n"]
    if r["recovered"]:
        lines.append(f"📞 {r['recovered']} cliente(s) recuperado(s) depois de uma chamada perdida"
                     + (f", cerca de {_euros(r['recovered_cents'])} de faturação" if r["recovered_cents"] else "")
                     + f" ({r['sms_sent']} SMS enviados).")
    elif r["sms_sent"]:
        lines.append(f"📞 {r['sms_sent']} SMS enviados depois de uma chamada perdida.")
    lines.append(f"📅 {r['honored']} marcações realizadas" + (f", cerca de {_euros(r['revenue_cents'])} de serviços" if r["revenue_cents"] else "")
                 + f", {r['online_bookings']} feitas online este mês.")
    if r["no_shows"] or r["cancelled"]:
        lines.append(f"↩️ {r['cancelled']} cancelamento(s), {r['no_shows']} falta(s).")
    if r["reviews"]:
        lines.append(f"⭐ {r['reviews']} nova(s) opinião(ões), nota média {str(r['review_avg']).replace('.', ',')}/5.")
    tips = []
    if not r["sms_sent"]:
        tips.append("Ative a resposta às chamadas perdidas na aplicação Android: cada chamada não atendida recebe o seu link.")
    if not r["reviews"]:
        tips.append("Partilhe o seu código QR (A minha página › Partilhar): mais marcações, mais opiniões.")
    if tips:
        lines.append("\nOs nossos conselhos:\n- " + "\n- ".join(tips))
    lines.append(f"\nO seu painel: {get_settings().public_base_url}/app\n\n— A equipa Veanio")
    return f"O seu balanço Veanio de {r['month']}", "\n".join(lines)


def render(tenant_name: str, r: dict[str, Any], lang: str = "fr") -> tuple[str, str]:
    if lang == "pt":
        return _render_pt(tenant_name, r)
    lines = [f"Bonjour,\n\nVoici votre bilan Veanio de {r['month']} pour {tenant_name}.\n"]
    if r["recovered"]:
        lines.append(f"📞 {r['recovered']} client(s) rattrapé(s) après un appel manqué"
                     + (f", soit environ {_euros(r['recovered_cents'])} de chiffre d'affaires" if r["recovered_cents"] else "")
                     + f" ({r['sms_sent']} SMS envoyés).")
    elif r["sms_sent"]:
        lines.append(f"📞 {r['sms_sent']} SMS envoyés après un appel manqué.")
    lines.append(f"📅 {r['honored']} rendez-vous honorés" + (f", environ {_euros(r['revenue_cents'])} de prestations" if r["revenue_cents"] else "")
                 + f", dont {r['online_bookings']} réservés en ligne ce mois-ci.")
    if r["no_shows"] or r["cancelled"]:
        lines.append(f"↩️ {r['cancelled']} annulation(s), {r['no_shows']} absence(s).")
    if r["reviews"]:
        lines.append(f"⭐ {r['reviews']} nouvel(s) avis, note moyenne {str(r['review_avg']).replace('.', ',')}/5.")
    tips = []
    if not r["sms_sent"]:
        tips.append("Activez la récupération des appels manqués (Paramètres › Appels manqués) : chaque appel non décroché reçoit votre lien.")
    if r["no_shows"]:
        tips.append("Des absences ce mois-ci ? Activez le rappel par SMS la veille (Paramètres › Page publique) ou un acompte.")
    if not r["reviews"]:
        tips.append("Partagez votre QR code (Ma page › Partager) : plus de réservations, plus d'avis.")
    if tips:
        lines.append("\nNos conseils :\n- " + "\n- ".join(tips))
    lines.append(f"\nVotre tableau de bord : {get_settings().public_base_url}/app\n\n— L'équipe Veanio")
    return f"Votre bilan Veanio de {r['month']}", "\n".join(lines)


async def run(conn, tenant_id: UUID) -> str:
    """Tâche « monthly_report » : envoie le bilan du mois écoulé puis programme le suivant."""
    from . import account_mail
    tenant = await fetch_one(conn, "SELECT id, name, timezone, notification_email, is_demo, settings FROM tenant WHERE id = :t", t=tenant_id)
    if not tenant:
        return "gone"
    await schedule_next(conn, tenant_id, tenant["timezone"])
    if tenant["is_demo"] or not tenant["notification_email"]:
        return "skipped"
    today = datetime.now(ZoneInfo(tenant["timezone"])).date()
    previous = (today.replace(day=1) - timedelta(days=1)).replace(day=1)
    report = await build(conn, tenant, previous)
    lang = lang_of(tenant)
    if lang == "pt":
        report["month"] = f"{PT_MONTHS[previous.month - 1]} de {previous.year}"
    subject, body = render(tenant["name"], report, lang)
    await account_mail.send(tenant["notification_email"], subject, body)
    return "sent"
