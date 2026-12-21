"""Vendeurs indépendants : code vendeur, attribution des comptes, commissions, espace vendeur.

- Chaque vendeur a un code unique (ex. KADER35) et un lien d'inscription (/inscription?code=KADER35).
  Le code saisi à l'inscription rattache définitivement le nouveau compte au vendeur.
- Les commissions sont créées automatiquement à partir des factures d'abonnement payées (webhook Stripe) :
  sans engagement (mensuel) 40 € au 1er mois payé + 40 € au 2e ; engagé un an (annuel) 60 € + 60 €,
  le second versement étant acquis un mois après le premier. L'essai gratuit n'est jamais commissionné.
- Le vendeur se connecte avec son email (sans espace entreprise) et voit ses clients, ses commissions
  et les prospects qui lui sont attribués. L'équipe Veanio gère les vendeurs et marque les versements.
"""
from __future__ import annotations

import re
import secrets
import unicodedata
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from pydantic import BaseModel, EmailStr, Field

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..deps import Staff, require_staff
from ..errors import api_error
from ..ratelimit import limit
from ..security import token_hash
from . import account_mail

router = APIRouter(prefix="/api/vendeur", tags=["espace vendeur"])
crm_router = APIRouter(prefix="/api/crm/vendeurs", tags=["back-office — vendeurs"])
public_router = APIRouter(tags=["vendeurs — public"])
viewer, admin = require_staff("viewer"), require_staff("admin")

# (type d'engagement, montants des deux versements en centimes HT, délai du 2e versement pour l'annuel)
RULES = {"month": ("sans_engagement", (4000, 4000)), "year": ("engagement_12m", (6000, 6000))}
INVITE_TTL = timedelta(days=7)
CODE_RE = re.compile(r"^[A-Z0-9]{4,16}$")


def normalize_code(raw: str | None) -> str | None:
    if raw is None:
        return None
    code = re.sub(r"[\s\-_.]", "", raw).upper()
    return code or None


def _iso(v: Any) -> Any:
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, UUID):
        return str(v)
    return v


def _row(r: dict[str, Any]) -> dict[str, Any]:
    return {k: _iso(v) for k, v in r.items()}


def signup_link(code: str) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}/inscription?code={code}"


# ----------------------------------------------------------------------------- inscription

async def find_active(conn, code: str | None) -> dict[str, Any] | None:
    code = normalize_code(code)
    if not code or not CODE_RE.match(code):
        return None
    return await fetch_one(conn, "SELECT r.id, r.code, u.full_name, u.email FROM reseller r JOIN app_user u ON u.id = r.user_id"
                                 " WHERE r.code = :c AND r.active", c=code)


async def attribute(conn, tenant_id: UUID, reseller_id: UUID, source: str = "code") -> None:
    await execute(conn, "INSERT INTO reseller_client (tenant_id, reseller_id, source) VALUES (:t, :r, :s)"
                        " ON CONFLICT (tenant_id) DO NOTHING", t=tenant_id, r=reseller_id, s=source)


def new_client_message(seller_name: str, company: str, trial_days: int) -> tuple[str, str]:
    first = seller_name.split()[0] if seller_name else ""
    return (f"Nouveau client Veanio avec ton code : {company}",
            f"Bonjour {first},\n\n{company} vient de créer son espace Veanio avec ton code vendeur. "
            f"Le compte est en essai gratuit pendant {trial_days} jours : ta commission sera créée automatiquement "
            f"dès son premier mois d'abonnement payé.\n\nSuis tes clients et tes commissions dans ton espace vendeur : "
            f"{get_settings().public_base_url.rstrip('/')}/vendeur{account_mail.SIGNATURE}")


@public_router.get("/api/public/code-vendeur/{code}", dependencies=[Depends(limit("reseller_code", 30, 600))])
async def check_code(code: str) -> dict:
    """Vérifie un code vendeur à l'inscription (affiche le prénom du vendeur pour rassurer le client)."""
    from .referrals import find_referrer
    async with tx() as conn:
        r = await find_active(conn, code)
        sponsor = None if r else await find_referrer(conn, code)
    return {"valid": bool(r or sponsor), "seller": (r["full_name"].split()[0] if r else None),
            "sponsor": sponsor["name"] if sponsor else None}


# ----------------------------------------------------------------------------- commissions

async def on_invoice_paid(tenant_id: UUID | str, invoice: dict[str, Any]) -> int:
    """Crée les commissions dues pour une facture d'abonnement payée. Idempotent. Renvoie le nombre créé."""
    if int(invoice.get("amount_paid") or 0) <= 0:
        return 0                                  # facture à 0 € (essai) : rien à commissionner
    async with tx() as conn:
        link = await fetch_one(conn, "SELECT rc.reseller_id FROM reseller_client rc JOIN reseller r ON r.id = rc.reseller_id"
                                     " WHERE rc.tenant_id = :t", t=tenant_id)
        if not link:
            return 0
        existing = await fetch_all(conn, "SELECT installment, plan_kind FROM reseller_commission WHERE tenant_id = :t", t=tenant_id)
    async with tx(tenant_id=tenant_id) as conn:
        t = await fetch_one(conn, "SELECT name FROM tenant WHERE id = :t", t=tenant_id)
        sub = await fetch_one(conn, "SELECT billing_interval FROM subscription WHERE tenant_id = :t", t=tenant_id)
        paid = await fetch_one(conn, "SELECT count(*) AS n FROM billing_payment WHERE tenant_id = :t AND kind = 'subscription'"
                                     " AND amount_cents > 0", t=tenant_id)
    done = {e["installment"] for e in existing}
    if {1, 2} <= done:
        return 0
    paid_at = datetime.fromtimestamp((invoice.get("status_transitions") or {}).get("paid_at") or datetime.now(timezone.utc).timestamp(),
                                     tz=timezone.utc).date()
    # Le type d'engagement est fixé au premier paiement (un changement d'offre ensuite ne le modifie pas).
    interval = (sub or {}).get("billing_interval") or "month"
    kind, amounts = RULES[interval]
    if existing:
        kind = existing[0]["plan_kind"]
        amounts = RULES["year" if kind == "engagement_12m" else "month"][1]
    todo: list[tuple[int, date]] = []
    if kind == "engagement_12m" and 1 not in done:
        todo = [(1, paid_at), (2, paid_at + timedelta(days=30))]
    elif 1 not in done:
        todo = [(1, paid_at)]
    elif 2 not in done and int(paid["n"]) >= 2:
        todo = [(2, paid_at)]
    created = 0
    async with tx() as conn:
        for installment, earned in todo:
            row = await fetch_one(
                conn, "INSERT INTO reseller_commission (reseller_id, tenant_id, tenant_name, installment, plan_kind, amount_cents,"
                      " invoice_ref, earned_on) VALUES (:r, :t, :n, :i, :k, :a, :ref, :d)"
                      " ON CONFLICT (tenant_id, installment) DO NOTHING RETURNING id",
                r=link["reseller_id"], t=tenant_id, n=t["name"], i=installment, k=kind, a=amounts[installment - 1],
                ref=invoice.get("id") or "", d=earned)
            created += bool(row)
    return created


# ----------------------------------------------------------------------------- espace vendeur

class Seller:
    def __init__(self, user_id: UUID, reseller_id: UUID, code: str, email: str, full_name: str):
        self.user_id, self.reseller_id, self.code, self.email, self.full_name = user_id, reseller_id, code, email, full_name


async def current_seller(request: Request) -> Seller:
    from ..deps import COOKIE
    token = request.cookies.get(COOKIE)
    if not token:
        raise api_error(401, "unauthenticated", "Connexion requise.")
    async with tx() as conn:
        row = await fetch_one(conn, "SELECT s.user_id, u.email, u.full_name, r.id AS rid, r.code, r.active FROM user_session s"
                                    " JOIN app_user u ON u.id = s.user_id LEFT JOIN reseller r ON r.user_id = s.user_id"
                                    " WHERE s.token_hash = :h AND s.expires_at > now()", h=token_hash(token))
    if not row:
        raise api_error(401, "unauthenticated", "Session expirée, reconnectez-vous.")
    if not row["rid"] or not row["active"]:
        raise api_error(403, "not_seller", "L'espace vendeur est réservé aux vendeurs Veanio.")
    return Seller(row["user_id"], row["rid"], row["code"], row["email"], row["full_name"])


def _client_state(c: dict[str, Any]) -> str:
    st = c.get("sub_status")
    if st in ("active", "past_due"):
        return "abonne"
    if st == "canceled" or c.get("canceled_at"):
        return "resilie"
    return "essai"


def _periods(today: date) -> dict[str, tuple[date, date]]:
    monday = today - timedelta(days=today.weekday())
    first = today.replace(day=1)
    nxt = (first + timedelta(days=32)).replace(day=1)
    return {"today": (today, today + timedelta(days=1)), "week": (monday, monday + timedelta(days=7)), "month": (first, nxt)}


async def seller_data(reseller_id: UUID, user_id: UUID | None) -> dict[str, Any]:
    async with tx(user_id=user_id) as conn:
        clients = await fetch_all(conn, "SELECT * FROM reseller_clients(:r)", r=reseller_id)
        coms = await fetch_all(conn, "SELECT id, tenant_id, tenant_name, installment, plan_kind, amount_cents, earned_on, status, paid_at"
                                     " FROM reseller_commission WHERE reseller_id = :r ORDER BY earned_on DESC, installment DESC", r=reseller_id)
    today = datetime.now(timezone.utc).date()
    by_tenant: dict[Any, list[dict]] = {}
    for c in coms:
        by_tenant.setdefault(c["tenant_id"], []).append(c)
    live = [c for c in coms if c["status"] != "annulee"]
    earned = [c for c in live if c["earned_on"] <= today]
    totals = {
        "clients": len(clients), "trials": sum(_client_state(c) == "essai" for c in clients),
        "paying": sum(_client_state(c) == "abonne" for c in clients), "canceled": sum(_client_state(c) == "resilie" for c in clients),
        "earned_cents": sum(c["amount_cents"] for c in earned),
        "upcoming_cents": sum(c["amount_cents"] for c in live if c["earned_on"] > today),
        "to_pay_cents": sum(c["amount_cents"] for c in earned if c["status"] == "a_payer"),
        "paid_cents": sum(c["amount_cents"] for c in live if c["status"] == "versee"),
    }
    periods: dict[str, Any] = {}
    for key, (a, b) in _periods(today).items():
        signups = [c for c in clients if a <= c["attributed_at"].date() < b]
        period_coms = [c for c in earned if a <= c["earned_on"] < b]
        if key == "today":
            series = []
        elif key == "week":
            labels = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
            series = [{"label": labels[i], "signups": sum(c["attributed_at"].date() == a + timedelta(days=i) for c in clients),
                       "conversions": sum(1 for c in period_coms if c["installment"] == 1 and c["earned_on"] == a + timedelta(days=i)),
                       "commission_cents": sum(c["amount_cents"] for c in period_coms if c["earned_on"] == a + timedelta(days=i))}
                      for i in range(7)]
        else:
            series = []
            start = a
            n = 1
            while start < b:
                end = min(start + timedelta(days=7 - start.weekday()), b)
                series.append({"label": f"Sem {n}", "signups": sum(start <= c["attributed_at"].date() < end for c in clients),
                               "conversions": sum(1 for c in period_coms if c["installment"] == 1 and start <= c["earned_on"] < end),
                               "commission_cents": sum(c["amount_cents"] for c in period_coms if start <= c["earned_on"] < end)})
                start, n = end, n + 1
        periods[key] = {"signups": len(signups), "conversions": sum(1 for c in period_coms if c["installment"] == 1),
                        "commission_cents": sum(c["amount_cents"] for c in period_coms), "series": series}
    out_clients = []
    for c in clients:
        cs = by_tenant.get(c["tenant_id"], [])
        kind = cs[0]["plan_kind"] if cs else ("engagement_12m" if c["billing_interval"] == "year" and c["sub_status"] in ("active", "past_due") else None)
        expected = 12000 if kind == "engagement_12m" else 8000
        out_clients.append({"tenant_id": str(c["tenant_id"]), "name": c["name"], "vertical": c["vertical"], "city": c["city"],
                            "attributed_at": _iso(c["attributed_at"]), "source": c["source"], "state": _client_state(c),
                            "trial_ends_at": _iso(c["trial_ends_at"]), "plan_kind": kind,
                            "earned_cents": sum(x["amount_cents"] for x in cs if x["status"] != "annulee" and x["earned_on"] <= today),
                            "expected_cents": expected if _client_state(c) != "resilie" or cs else 0})
    return {"totals": totals, "periods": periods, "clients": out_clients, "commissions": [_row(c) for c in coms]}


@router.get("")
async def seller_home(seller: Seller = Depends(current_seller)) -> dict:
    data = await seller_data(seller.reseller_id, seller.user_id)
    async with tx(user_id=seller.user_id) as conn:
        r = await fetch_one(conn, "SELECT phone, sector FROM reseller WHERE id = :r", r=seller.reseller_id)
        prospects = await fetch_all(conn, "SELECT id, name, trade, city, postal_code, phone, email, status, notes, next_action_at, updated_at"
                                          " FROM prospect WHERE assigned_to = :u AND status <> 'opposition'"
                                          " ORDER BY next_action_at NULLS LAST, updated_at DESC LIMIT 500", u=seller.user_id)
    return {"seller": {"name": seller.full_name, "first_name": seller.full_name.split()[0], "email": seller.email,
                       "code": seller.code, "link": signup_link(seller.code), "phone": r["phone"], "sector": r["sector"]},
            "rules": {"sans_engagement": [40, 40], "engagement_12m": [60, 60]},
            **data, "prospects": [_row(p) for p in prospects]}


class ProspectPatch(BaseModel):
    status: Literal["a_visiter", "visite", "rappeler", "interesse", "signe", "refus"] | None = None
    notes: str | None = Field(default=None, max_length=5000)
    next_action_at: date | None = None
    phone: str | None = Field(default=None, max_length=30)   # numéro trouvé par le vendeur (fiche Google, site…)


@router.patch("/prospects/{prospect_id}")
async def seller_prospect(prospect_id: UUID, body: ProspectPatch, seller: Seller = Depends(current_seller)) -> dict:
    fields = body.model_dump(exclude_unset=True)
    if not fields:
        return {"ok": True}
    if "phone" in fields:
        from ..telephony import phone as ph
        n = ph.normalize(fields["phone"] or "") or ""
        if fields["phone"] and not (n.startswith("+33") and len(n) == 12):
            raise api_error(422, "phone", "Saisissez un numéro français à 10 chiffres.")
        fields["phone"] = n or None
    sets = ", ".join(f"{k} = :{k}" for k in fields)
    async with tx(user_id=seller.user_id) as conn:
        row = await fetch_one(conn, f"UPDATE prospect SET {sets}, updated_at = now() WHERE id = :id AND assigned_to = :u RETURNING id",
                              id=prospect_id, u=seller.user_id, **fields)
    if not row:
        raise api_error(404, "not_found", "Prospect introuvable ou non attribué.")
    return {"ok": True}


# ----------------------------------------------------------------------------- back-office (équipe Veanio)

def _slug_code(name: str) -> str:
    base = unicodedata.normalize("NFKD", name.split()[0] if name.split() else "VENDEUR").encode("ascii", "ignore").decode()
    base = re.sub(r"[^A-Za-z]", "", base).upper()[:8] or "VENDEUR"
    return (base + "XX")[:max(4, len(base))]


class SellerIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=30)
    sector: str | None = Field(default=None, max_length=80)
    code: str | None = Field(default=None, max_length=20)


class SellerPatch(BaseModel):
    active: bool | None = None
    phone: str | None = Field(default=None, max_length=30)
    sector: str | None = Field(default=None, max_length=80)
    code: str | None = Field(default=None, max_length=20)


class AttachIn(BaseModel):
    account: str = Field(min_length=2, max_length=200)    # adresse de la page (slug) ou email du propriétaire


async def _audit(staff: Staff, action: str, data: dict) -> None:
    from .crm import _audit as crm_audit
    await crm_audit(staff, action, data=data)


@crm_router.get("")
async def sellers(staff: Staff = Depends(viewer)) -> dict:
    today = datetime.now(timezone.utc).date()
    async with tx(user_id=staff.user_id) as conn:
        rows = await fetch_all(conn, "SELECT r.id, r.code, r.phone, r.sector, r.active, r.created_at, u.full_name, u.email, u.last_login_at,"
                                     " (SELECT count(*) FROM reseller_client c WHERE c.reseller_id = r.id) AS clients"
                                     " FROM reseller r JOIN app_user u ON u.id = r.user_id ORDER BY r.active DESC, u.full_name")
        coms = await fetch_all(conn, "SELECT reseller_id, amount_cents, status, earned_on FROM reseller_commission WHERE status <> 'annulee'")
    out = []
    for r in rows:
        cs = [c for c in coms if c["reseller_id"] == r["id"]]
        out.append({**_row(r), "link": signup_link(r["code"]),
                    "to_pay_cents": sum(c["amount_cents"] for c in cs if c["status"] == "a_payer" and c["earned_on"] <= today),
                    "upcoming_cents": sum(c["amount_cents"] for c in cs if c["earned_on"] > today),
                    "paid_cents": sum(c["amount_cents"] for c in cs if c["status"] == "versee"),
                    "conversions": sum(1 for c in cs)})
    return {"sellers": out}


@crm_router.post("", status_code=201)
async def seller_create(body: SellerIn, background: BackgroundTasks, staff: Staff = Depends(admin)) -> dict:
    code = normalize_code(body.code) or None
    if code and not CODE_RE.match(code):
        raise api_error(422, "invalid_code", "Le code vendeur doit faire 4 à 16 lettres ou chiffres, sans espace.")
    from .identity import _new_account_token
    async with tx(user_id=staff.user_id) as conn:
        user = await fetch_one(conn, "SELECT id, full_name FROM app_user WHERE email = :e", e=body.email)
        new_user = not user
        if new_user:
            user = await fetch_one(conn, "INSERT INTO app_user (email, full_name) VALUES (:e, :n) RETURNING id, full_name",
                                   e=body.email, n=body.full_name.strip())
        if await fetch_one(conn, "SELECT 1 FROM reseller WHERE user_id = :u", u=user["id"]):
            raise api_error(409, "already_seller", "Cette personne est déjà vendeur.")
        if code and await fetch_one(conn, "SELECT 1 FROM reseller WHERE code = :c", c=code):
            raise api_error(409, "code_taken", "Ce code vendeur est déjà utilisé.")
        if not code:
            base = _slug_code(body.full_name)
            for _ in range(50):
                cand = f"{base}{secrets.randbelow(90) + 10}"
                if not await fetch_one(conn, "SELECT 1 FROM reseller WHERE code = :c", c=cand):
                    code = cand
                    break
        row = await fetch_one(conn, "INSERT INTO reseller (user_id, code, phone, sector, created_by) VALUES (:u, :c, :p, :s, :b) RETURNING id",
                              u=user["id"], c=code, p=body.phone, s=body.sector, b=staff.user_id)
        token = await _new_account_token(conn, user["id"], "password_reset", INVITE_TTL) if new_user else None
    base_url = get_settings().public_base_url.rstrip("/")
    first = body.full_name.split()[0]
    access = (f"Créez votre mot de passe (lien valable 7 jours) : {base_url}/mot-de-passe/nouveau?jeton={token}" if token
              else f"Connectez-vous avec votre compte Veanio habituel : {base_url}/connexion")
    background.add_task(account_mail.send, body.email, "Votre espace vendeur Veanio",
                        f"Bonjour {first},\n\nBienvenue dans l'équipe des vendeurs Veanio !\n\n{access}\n\n"
                        f"Votre code vendeur : {code}\nVotre lien d'inscription à partager : {signup_link(code)}\n\n"
                        f"Chaque professionnel qui s'inscrit avec votre code vous est rattaché automatiquement. "
                        f"Suivez vos clients et vos commissions sur {base_url}/vendeur{account_mail.SIGNATURE}")
    await _audit(staff, "seller_create", {"email": body.email, "code": code})
    return {"id": str(row["id"]), "code": code, "link": signup_link(code), "invited": new_user}


@crm_router.patch("/{seller_id}")
async def seller_update(seller_id: UUID, body: SellerPatch, staff: Staff = Depends(admin)) -> dict:
    fields = body.model_dump(exclude_unset=True)
    if "code" in fields:
        fields["code"] = normalize_code(fields["code"])
        if not fields["code"] or not CODE_RE.match(fields["code"]):
            raise api_error(422, "invalid_code", "Le code vendeur doit faire 4 à 16 lettres ou chiffres, sans espace.")
    if not fields:
        return {"ok": True}
    sets = ", ".join(f"{k} = :{k}" for k in fields)
    async with tx(user_id=staff.user_id) as conn:
        if "code" in fields and await fetch_one(conn, "SELECT 1 FROM reseller WHERE code = :c AND id <> :i", c=fields["code"], i=seller_id):
            raise api_error(409, "code_taken", "Ce code vendeur est déjà utilisé.")
        row = await fetch_one(conn, f"UPDATE reseller SET {sets} WHERE id = :id RETURNING id", id=seller_id, **fields)
    if not row:
        raise api_error(404, "not_found", "Vendeur introuvable.")
    await _audit(staff, "seller_update", {"seller_id": str(seller_id), **{k: _iso(v) for k, v in fields.items()}})
    return {"ok": True}


@crm_router.get("/commissions")
async def commissions(status: Literal["a_payer", "versee", "annulee", "all"] = Query(default="a_payer"),
                      staff: Staff = Depends(viewer)) -> dict:
    today = datetime.now(timezone.utc).date()
    async with tx(user_id=staff.user_id) as conn:
        rows = await fetch_all(conn, "SELECT c.id, c.tenant_name, c.installment, c.plan_kind, c.amount_cents, c.earned_on, c.status, c.paid_at,"
                                     " COALESCE(r.code, '—') AS code, COALESCE(u.full_name, c.seller_name || ' (supprimé)', 'Vendeur supprimé') AS seller"
                                     " FROM reseller_commission c LEFT JOIN reseller r ON r.id = c.reseller_id"
                                     " LEFT JOIN app_user u ON u.id = r.user_id"
                                     " WHERE (:s = 'all' OR c.status = :s) ORDER BY c.earned_on DESC", s=status)
    return {"commissions": [{**_row(r), "earned": r["earned_on"] <= today} for r in rows]}


@crm_router.post("/commissions/{commission_id}/{action}")
async def commission_action(commission_id: UUID, action: Literal["versee", "annulee", "a_payer"], staff: Staff = Depends(admin)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        row = await fetch_one(conn, "UPDATE reseller_commission SET status = :s,"
                                    " paid_at = CASE WHEN :s = 'versee' THEN now() ELSE NULL END,"
                                    " paid_by = CASE WHEN :s = 'versee' THEN CAST(:u AS uuid) ELSE NULL END"
                                    " WHERE id = :i RETURNING amount_cents", s=action, u=str(staff.user_id), i=commission_id)
    if not row:
        raise api_error(404, "not_found", "Commission introuvable.")
    await _audit(staff, "commission_" + action, {"commission_id": str(commission_id)})
    return {"ok": True}


@crm_router.delete("/{seller_id}")
async def seller_delete(seller_id: UUID, staff: Staff = Depends(admin)) -> dict:
    """Supprime un vendeur désactivé. Refusé s'il lui reste des commissions à verser ou à venir (à verser ou annuler d'abord)."""
    async with tx(user_id=staff.user_id) as conn:
        r = await fetch_one(conn, "SELECT r.id, r.user_id, r.code, r.active, u.full_name, u.email FROM reseller r"
                                  " JOIN app_user u ON u.id = r.user_id WHERE r.id = :i", i=seller_id)
        if not r:
            raise api_error(404, "not_found", "Vendeur introuvable.")
        if r["active"]:
            raise api_error(409, "seller_active", "Désactivez d'abord ce vendeur avant de le supprimer.")
        due = await fetch_one(conn, "SELECT count(*) AS n, COALESCE(sum(amount_cents), 0) AS cents FROM reseller_commission"
                                    " WHERE reseller_id = :i AND status = 'a_payer'", i=seller_id)
        if due["n"]:
            raise api_error(409, "commissions_pending",
                            f"Il reste {due['cents'] / 100:.0f} € de commissions à verser ou à venir pour ce vendeur : "
                            "marquez-les versées ou annulées avant de le supprimer.")
        await execute(conn, "UPDATE reseller_commission SET seller_name = :n WHERE reseller_id = :i", n=r["full_name"], i=seller_id)
        clients = await fetch_one(conn, "SELECT count(*) AS n FROM reseller_client WHERE reseller_id = :i", i=seller_id)
        await execute(conn, "UPDATE prospect SET assigned_to = NULL WHERE assigned_to = :u", u=r["user_id"])
        await execute(conn, "DELETE FROM reseller WHERE id = :i", i=seller_id)
        in_use = (await fetch_one(conn, "SELECT app_user_in_use(:u) AS v", u=r["user_id"]))["v"]
        if not in_use:
            await execute(conn, "DELETE FROM app_user WHERE id = :u", u=r["user_id"])
    await _audit(staff, "seller_delete", {"seller_id": str(seller_id), "code": r["code"], "email": r["email"],
                                          "clients_detached": clients["n"], "account_deleted": not in_use})
    return {"ok": True, "clients_detached": clients["n"], "account_deleted": not in_use}


@crm_router.get("/{seller_id}")
async def seller_detail(seller_id: UUID, staff: Staff = Depends(viewer)) -> dict:
    async with tx(user_id=staff.user_id) as conn:
        r = await fetch_one(conn, "SELECT r.id, r.code, r.phone, r.sector, r.active, r.created_at, u.full_name, u.email, u.last_login_at"
                                  " FROM reseller r JOIN app_user u ON u.id = r.user_id WHERE r.id = :i", i=seller_id)
    if not r:
        raise api_error(404, "not_found", "Vendeur introuvable.")
    return {"seller": {**_row(r), "link": signup_link(r["code"])}, **await seller_data(seller_id, staff.user_id)}


@crm_router.post("/{seller_id}/clients", status_code=201)
async def seller_attach(seller_id: UUID, body: AttachIn, staff: Staff = Depends(admin)) -> dict:
    """Rattache à la main un compte existant (client inscrit sans code). Les commissions suivront ses prochains paiements."""
    key = body.account.strip().lower()
    async with tx(user_id=staff.user_id) as conn:
        acc = next((a for a in await fetch_all(conn, "SELECT id, slug, owner_email, name FROM crm_accounts()")
                    if (a["slug"] or "").lower() == key or (a["owner_email"] or "").lower() == key), None)
        if not acc:
            raise api_error(404, "account_not_found", "Aucun compte avec cette adresse de page ou cet email.")
        if not await fetch_one(conn, "SELECT 1 FROM reseller WHERE id = :r", r=seller_id):
            raise api_error(404, "not_found", "Vendeur introuvable.")
        cur = await fetch_one(conn, "SELECT reseller_id FROM reseller_client WHERE tenant_id = :t", t=acc["id"])
        if cur and cur["reseller_id"] != seller_id:
            raise api_error(409, "already_attributed", "Ce compte est déjà rattaché à un autre vendeur.")
        await attribute(conn, acc["id"], seller_id, "crm")
    await _audit(staff, "seller_attach", {"seller_id": str(seller_id), "tenant": acc["name"]})
    return {"tenant_id": str(acc["id"]), "name": acc["name"]}
