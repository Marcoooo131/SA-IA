"""E-mails pendant l'essai gratuit : trois conseils (jours 1, 3, 7), la fin qui approche (jour 12), la fin (jour 14).

Chaque conseil parle de la première étape que l'entreprise n'a pas encore faite ; si tout est fait, il n'y a pas de conseil.
Un e-mail de chaque sorte au plus, en journée. Le lien d'arrêt coupe les conseils ; les deux messages de fin d'essai
restent, car ils annoncent un changement de l'accès au service. Rien ne part vers un abonné ou un espace de démonstration.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Query, Response

from ..config import get_settings
from ..db import execute, fetch_all, fetch_one, tx
from ..langues import TIMEZONES, day_month, lang_of, site_url
from ..security import signed_token, unsign_token
from . import account_mail, lots
from .billing import onboarding_steps
from .prospection import UNSUB_PAGE

log = logging.getLogger("venio.trial_mail")
public_router = APIRouter(prefix="/api/public/essai", tags=["public"])
PURPOSE = "trial-tips-stop"
PARIS = ZoneInfo("Europe/Paris")

# Étape à faire → (objet, texte, bouton, adresse dans l'espace)
TIPS: dict[str, tuple[str, str, str]] = {
    "prestations": ("Vos prestations sont prêtes, il reste à les vérifier",
                    "Veanio a préparé des prestations courantes pour votre métier. Gardez celles que vous proposez, retirez les autres et corrigez les durées et les prix : "
                    "ce sont elles que vos clients voient.", "/app/demarrage?etape=prestations"),
    "horaires": ("Quand vos clients peuvent-ils réserver ?",
                 "Votre page propose des horaires d'exemple. Choisissez les vôtres pour que chaque réservation tombe au bon moment.", "/app/demarrage?etape=horaires"),
    "page": ("Votre page à votre image",
             "Ajoutez une phrase d'accueil, votre téléphone et votre logo : vos clients savent tout de suite qu'ils sont au bon endroit.", "/app/ma-page"),
    "publier": ("Envoyez votre lien à un premier client",
                "Votre page est prête. Envoyez son lien à un client que vous connaissez bien, par SMS ou WhatsApp : vous verrez une vraie réservation arriver dans votre agenda.",
                "/app/demarrage?etape=partage"),
}


TIPS_PT: dict[str, tuple[str, str, str]] = {
    "prestations": ("Os seus serviços estão prontos, falta só verificá-los",
                    "O Veanio preparou os serviços habituais da sua atividade. Mantenha os que faz, retire os outros e corrija as durações e os preços: "
                    "são eles que os seus clientes veem.", "/app/demarrage?etape=prestations"),
    "horaires": ("Quando é que os seus clientes podem marcar?",
                 "A sua página propõe horários de exemplo. Escolha os seus, para que cada marcação caia no momento certo.", "/app/demarrage?etape=horaires"),
    "page": ("A sua página à sua imagem",
             "Acrescente uma frase de boas-vindas, o seu telefone e o seu logótipo: os seus clientes percebem logo que estão no sítio certo.", "/app/ma-page"),
    "publier": ("Envie o seu link a um primeiro cliente",
                "A sua página está pronta. Envie o link a um cliente que conheça bem, por SMS ou WhatsApp: vai ver uma marcação a sério chegar à sua agenda.",
                "/app/demarrage?etape=partage"),
}


def _url(path: str) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}{path}"


def _stop_link(tenant_id: UUID | str) -> str:
    return _url(f"/api/public/essai/stop?t={signed_token(get_settings().secret_key, PURPOSE, str(tenant_id))}")


def _day(d: datetime) -> str:
    months = "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split()
    x = d.astimezone(PARIS)
    return f"{'1er' if x.day == 1 else x.day} {months[x.month - 1]}"


def _sign(tenant_id, tips: bool) -> str:
    stop = f"\n\nNe plus recevoir ces conseils : {_stop_link(tenant_id)}" if tips else ""
    return f"\n\nUne question ? Répondez simplement à cet email.\n\n— L'équipe Veanio{stop}"


def _compose_pt(kind: str, tenant_id, first: str, company: str, page_link: str, todo: list[str], bookings: int,
                trial_end: datetime, price: str) -> tuple[str, str] | None:
    hello, end = f"Olá {first},\n\n", day_month(trial_end.astimezone(ZoneInfo(TIMEZONES["PT"])), "pt")
    sign = "\n\nAlguma dúvida? Basta responder a este e-mail.\n\n— A equipa Veanio"
    if kind in ("j1", "j3", "j7"):
        step = next((k for k in TIPS_PT if k in todo), None)
        if step is None:
            return None
        subject, text, path = TIPS_PT[step]
        lead = f"Vai a meio do seu teste, que termina a {end}.\n\n" if kind == "j7" else ""
        return subject, f"{hello}{lead}{text}\n\n{_url(path)}{sign}\n\nDeixar de receber estes conselhos: {_stop_link(tenant_id)}"
    count = f"{bookings} {'marcações feitas' if bookings > 1 else 'marcação feita'} online desde a sua inscrição. " if bookings else ""
    kept = "As marcações já confirmadas mantêm-se e os seus dados são conservados. Pode exportá-los a qualquer momento no seu perfil."
    if kind == "j12":
        return (f"O seu teste termina a {end}",
                f"{hello}O teste gratuito de {company} termina a {end}. {count}\n\nNada será cobrado: não temos o seu cartão.\n\n"
                f"Sem subscrição, a sua página deixa de aceitar novas marcações e o seu espaço fica em pausa. {kept}\n\n"
                f"Para continuar sem interrupção: {price} por mês, sem fidelização.\n\n{_url('/app/abonnement')}{sign}")
    return ("O seu teste terminou, o seu espaço está à sua espera",
            f"{hello}O teste gratuito de {company} terminou. {count}A sua página {page_link} já não aceita novas marcações.\n\n{kept}\n\n"
            f"Volta tudo assim que subscrever, com as mesmas definições e o mesmo link: {price} por mês, sem fidelização."
            f"\n\n{_url('/app/abonnement')}\n\nO Veanio não lhe convém? Responda-nos numa frase: a sua opinião ajuda-nos.{sign}")


def compose(kind: str, *, tenant_id, first: str, company: str, page_link: str, todo: list[str], bookings: int,
            trial_end: datetime, price: str, lang: str = "fr") -> tuple[str, str] | None:
    """Objet et texte, ou None s'il n'y a rien d'utile à dire."""
    if lang == "pt":
        return _compose_pt(kind, tenant_id, first, company, page_link, todo, bookings, trial_end, price)
    hello = f"Bonjour {first},\n\n"
    if kind in ("j1", "j3", "j7"):
        step = next((k for k in TIPS if k in todo), None)
        if step is None:
            return None
        subject, text, path = TIPS[step]
        lead = ""
        if kind == "j7":
            lead = f"Vous êtes à la moitié de votre essai, qui se termine le {_day(trial_end)}.\n\n"
        return subject, f"{hello}{lead}{text}\n\n{_url(path)}{_sign(tenant_id, True)}"
    count = (f"{bookings} rendez-vous pris en ligne depuis votre inscription. " if bookings else "")
    kept = "Les rendez-vous déjà confirmés sont maintenus et vos données sont conservées. Vous pouvez les exporter à tout moment depuis votre profil."
    if kind == "j12":
        return (f"Votre essai se termine le {_day(trial_end)}",
                f"{hello}L'essai gratuit de {company} se termine le {_day(trial_end)}. {count}\n\n"
                f"Rien ne sera prélevé : nous n'avons pas votre carte.\n\nSans abonnement, votre page n'acceptera plus de nouvelles réservations "
                f"et votre espace sera en pause. {kept}\n\nPour continuer sans coupure : {price} par mois, sans engagement, "
                f"avec 100 SMS par mois et un numéro Veanio pour vos appels manqués.\n\n{_url('/app/abonnement')}{_sign(tenant_id, False)}")
    return ("Votre essai est terminé, votre espace vous attend",
            f"{hello}L'essai gratuit de {company} est terminé. {count}Votre page {page_link} n'accepte plus de nouvelles réservations.\n\n"
            f"{kept}\n\nTout revient dès que vous vous abonnez, avec les mêmes réglages et le même lien : {price} par mois, sans engagement."
            f"\n\n{_url('/app/abonnement')}\n\nVeanio ne vous convient pas ? Répondez-nous en une phrase : votre avis nous aide.{_sign(tenant_id, False)}")


async def run(now: datetime | None = None) -> int:
    """Envoie les e-mails dus (appelé environ toutes les demi-heures par le worker, de 9 h à 19 h)."""
    now = now or datetime.now(timezone.utc)
    if not 9 <= now.astimezone(PARIS).hour < 19:
        return 0
    async with tx() as conn:
        if not await lots.ready41(conn):
            return 0
        due = await fetch_all(conn, "SELECT * FROM trial_mail_due(:n)", n=now)
    sent = 0
    for d in due:
        try:
            sent += await _one(d)
        except Exception:  # noqa: BLE001
            log.exception("e-mail d'essai %s pour %s", d["kind"], d["tenant_id"])
    return sent


async def _one(d: dict) -> int:
    async with tx(tenant_id=d["tenant_id"]) as conn:
        t = await fetch_one(conn, "SELECT name, slug, settings FROM tenant WHERE id = :t", t=d["tenant_id"])
        sub = await fetch_one(conn, "SELECT s.trial_ends_at, p.monthly_cents FROM subscription s JOIN plan p ON p.id = s.plan_id")
        steps = await onboarding_steps(conn)
        n = (await fetch_one(conn, "SELECT count(*) AS n FROM booking WHERE intake_session_id IS NOT NULL AND status IN ('confirmed','completed','no_show')"))["n"]
        # Réservé avant l'envoi : deux serveurs ne peuvent pas envoyer le même message.
        if not await fetch_one(conn, "INSERT INTO trial_mail (tenant_id, kind) VALUES (:t, :k) ON CONFLICT DO NOTHING RETURNING kind", t=d["tenant_id"], k=d["kind"]):
            return 0
    cents, lang = sub["monthly_cents"] or 0, lang_of(t)
    message = compose(d["kind"], tenant_id=d["tenant_id"], first=(d["full_name"] or "").split(" ")[0] or ("" if lang == "pt" else "à vous"), company=t["name"], page_link=site_url(f"/r/{t['slug']}", lang),
                      todo=[s["key"] for s in steps if not s["done"]], bookings=n, trial_end=sub["trial_ends_at"],
                      price=f"{cents // 100} €" if cents % 100 == 0 else f"{cents / 100:.2f} €".replace(".", ","), lang=lang)
    if message is None:
        return 0
    if await account_mail.send(d["email"], *message, reply_to=get_settings().sales_inbox or None):
        return 1
    async with tx(tenant_id=d["tenant_id"]) as conn:   # panne du fournisseur : on réessaiera au prochain passage
        await execute(conn, "DELETE FROM trial_mail WHERE kind = :k", k=d["kind"])
    return 0


@public_router.get("/stop")
async def stop(t: str = Query(max_length=200)) -> Response:
    value = unsign_token(get_settings().secret_key, PURPOSE, t)
    if value:
        tenant_id = UUID(value)
        async with tx(tenant_id=tenant_id) as conn:
            if await fetch_one(conn, "SELECT 1 FROM tenant WHERE id = :t", t=tenant_id):
                await execute(conn, "INSERT INTO trial_mail (tenant_id, kind) VALUES (:t, 'stop') ON CONFLICT DO NOTHING", t=tenant_id)
        html = UNSUB_PAGE.format(title="C'est noté.", text="Vous ne recevrez plus de conseils pendant votre essai. Nous vous préviendrons seulement de sa fin.")
    else:
        html = UNSUB_PAGE.format(title="Lien invalide", text="Ce lien n'est pas valide. Écrivez-nous à veniopro.contact@gmail.com et nous arrêterons les messages.")
    return Response(html, media_type="text/html; charset=utf-8", status_code=200 if value else 400)
