"""Ce que Veanio a amené : les rendez-vous venus de la page en ligne ou d'un appel manqué, et rien d'autre.
Un rendez-vous posé par le professionnel n'est jamais compté : le chiffre se vérifie, nom par nom."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from ..db import fetch_all, fetch_one
from . import promotions


async def brought(conn, tz: ZoneInfo, a: date, b: date) -> tuple[list[dict], list[dict]]:
    """Les rendez-vous pris entre deux jours, b compris : (après un appel manqué, par la page en ligne)."""
    lo, hi = datetime.combine(a, time(0), tz), datetime.combine(b + timedelta(days=1), time(0), tz)
    rows = await fetch_all(conn, f"SELECT b.id, b.starts_at, {await promotions.revenue_sql(conn)} AS cents, EXISTS (SELECT 1 FROM missed_call_recovery r WHERE r.booking_id = b.id) AS call,"
                                 " b.intake_session_id IS NOT NULL AS page, c.first_name, c.last_name, s.name AS service_name"
                                 " FROM booking b JOIN service s ON s.id = b.service_id LEFT JOIN case_file cf ON cf.id = b.case_file_id LEFT JOIN contact c ON c.id = cf.contact_id"
                                 " WHERE b.created_at >= :a AND b.created_at < :b AND b.status IN ('confirmed', 'completed') ORDER BY b.created_at DESC", a=lo, b=hi)
    return [r for r in rows if r["call"]], [r for r in rows if r["page"] and not r["call"]]


async def cost(conn) -> int:
    """Ce que Veanio coûte par mois, en centimes : le prix de la formule, ramené au mois si elle est payée à l'année."""
    p = await fetch_one(conn, "SELECT p.monthly_cents, p.yearly_cents, s.billing_interval FROM subscription s JOIN plan p ON p.id = s.plan_id")
    if not p:
        return 3900
    return round(p["yearly_cents"] / 12) if p["billing_interval"] == "year" and p["yearly_cents"] else int(p["monthly_cents"])


async def card(conn, tz: ZoneInfo, today: date) -> dict:
    """La carte de l'accueil, sur 30 jours. Zéro s'écrit zéro."""
    calls, page = await brought(conn, tz, today - timedelta(days=29), today)
    rows = sorted([*calls, *page], key=lambda r: r["starts_at"], reverse=True)
    return {"count": len(rows), "calls": len(calls), "page": len(page), "cents": sum(r["cents"] or 0 for r in rows), "priced": sum(1 for r in rows if r["cents"] is not None), "cost_cents": await cost(conn),
            "bookings": [{"id": str(r["id"]), "name": " ".join(x for x in (r["first_name"], r["last_name"]) if x) or "Client", "service": r["service_name"], "starts_at": r["starts_at"], "cents": r["cents"], "call": r["call"]} for r in rows[:20]]}
