"""Emails de compte (mot de passe oublié, vérification de l'adresse), hors entreprise.

Ils passent par le même fournisseur que les notifications (log, smtp ou brevo) mais ne sont pas liés à une
entreprise : ils ne sont donc pas stockés dans la table notification (protégée par entreprise). Avec le
fournisseur « log », rien n'est envoyé : le message est écrit dans le journal et gardé en mémoire (outbox),
ce qui sert au développement et aux tests.
"""
from __future__ import annotations

import asyncio
import logging
from collections import deque

from ..config import get_settings
from . import notifications

log = logging.getLogger("venio.account_mail")
outbox: deque[dict[str, str]] = deque(maxlen=50)

SIGNATURE = "\n\n— L'équipe Veanio\nCet email est envoyé automatiquement, merci de ne pas y répondre."


SIGNATURE_PT = "\n\n— A equipa Veanio\nEste e-mail é enviado automaticamente, por favor não responda."


def reset_message(full_name: str, link: str, lang: str = "fr") -> tuple[str, str]:
    if lang == "pt":
        return ("Definir uma nova palavra-passe Veanio",
                f"Olá {full_name},\n\nPediu para definir uma nova palavra-passe. Este link é válido durante 30 minutos "
                f"e só funciona uma vez:\n\n{link}\n\nSe não foi você que fez este pedido, ignore este e-mail: "
                f"a sua palavra-passe atual continua válida.{SIGNATURE_PT}")
    return ("Réinitialisation de votre mot de passe Veanio",
            f"Bonjour {full_name},\n\nVous avez demandé à réinitialiser votre mot de passe. Ce lien est valable 30 minutes "
            f"et ne fonctionne qu'une fois :\n\n{link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet email : "
            f"votre mot de passe actuel reste valable.{SIGNATURE}")


def verify_message(full_name: str, link: str, lang: str = "fr") -> tuple[str, str]:
    if lang == "pt":
        return ("Confirme o seu e-mail",
                f"Olá {full_name},\n\nPara confirmar o e-mail da sua conta Veanio, abra este link (válido durante 48 horas):"
                f"\n\n{link}\n\nEsta confirmação permite-nos contactá-lo em caso de necessidade e proteger a sua conta.{SIGNATURE_PT}")
    return ("Confirmez votre adresse email",
            f"Bonjour {full_name},\n\nPour confirmer l'adresse email de votre compte Veanio, ouvrez ce lien (valable 48 heures) :"
            f"\n\n{link}\n\nCette confirmation nous permet de vous joindre en cas de besoin et de sécuriser votre compte.{SIGNATURE}")


def welcome_message(full_name: str, company: str, app_link: str, page_link: str, verify_link: str,
                    trial_days: int, lang: str = "fr") -> tuple[str, str]:
    if lang == "pt":
        trial = (f"O seu teste gratuito de {trial_days} dias começa agora, sem cartão bancário." if trial_days
                 else "Escolha um plano no separador Subscrição para ativar o seu espaço.")
        return (f"Bem-vindo ao Veanio: o seu espaço {company} está pronto",
                f"Olá {full_name},\n\nO seu espaço Veanio foi criado. {trial}\n\nO seu espaço (agenda, pedidos, definições):\n"
                f"{app_link}\n\nA sua página de marcações, para partilhar com os seus clientes:\n{page_link}\n\n"
                f"Para proteger a sua conta, confirme o seu e-mail (link válido durante 48 horas):\n{verify_link}{SIGNATURE_PT}")
    trial = (f"Votre essai gratuit de {trial_days} jours commence maintenant, sans carte bancaire. Seul le numéro "
             f"Veanio pour vos appels manqués est réservé à l'abonnement.") if trial_days else "Choisissez une offre dans l'onglet Abonnement pour activer votre espace."
    return (f"Bienvenue sur Veanio : votre espace {company} est prêt",
            f"Bonjour {full_name},\n\nVotre espace Veanio est créé. {trial}\n\nVotre espace (agenda, demandes, réglages) :\n"
            f"{app_link}\n\nVotre page de réservation, à partager avec vos clients :\n{page_link}\n\n"
            f"Pour sécuriser votre compte, confirmez votre adresse email (lien valable 48 heures) :\n{verify_link}{SIGNATURE}")


def signup_alert(full_name: str, email: str, company: str, vertical: str, page_link: str, trial_days: int, phone: str = "") -> tuple[str, str]:
    """Prévient l'équipe Veanio (boîte commerciale) de chaque nouvelle inscription."""
    return (f"Nouvelle inscription : {company}",
            f"Un nouveau professionnel vient de s'inscrire sur Veanio.\n\nEntreprise : {company}\nMétier : {vertical}\n"
            f"Nom : {full_name}\nEmail : {email}\nTéléphone : {phone or 'non indiqué'}\nPage de réservation : {page_link}\n"
            f"Essai gratuit : {trial_days} jours\n\nRépondez à cet email pour écrire directement à la personne.")


def password_changed_message(full_name: str, lang: str = "fr") -> tuple[str, str]:
    if lang == "pt":
        return ("A sua palavra-passe foi alterada",
                f"Olá {full_name},\n\nA palavra-passe da sua conta Veanio acabou de ser alterada. Por segurança, as sessões "
                f"abertas noutros aparelhos foram terminadas. Se não foi você, defina imediatamente uma nova palavra-passe e "
                f"avise o seu contacto Veanio.{SIGNATURE_PT}")
    return ("Votre mot de passe a été modifié",
            f"Bonjour {full_name},\n\nLe mot de passe de votre compte Veanio vient d'être modifié. Par sécurité, vos sessions "
            f"ouvertes sur d'autres appareils ont été fermées. Si vous n'êtes pas à l'origine de ce changement, répondez à votre contact Veanio ou réinitialisez "
            f"immédiatement votre mot de passe.{SIGNATURE}")


async def send(to: str, subject: str, body: str, reply_to: str | None = None) -> bool:
    """Envoi best effort : une erreur du fournisseur est journalisée, jamais renvoyée à l'utilisateur. Rend faux en cas d'échec."""
    provider = get_settings().email_provider
    try:
        if provider == "smtp":
            await asyncio.to_thread(notifications._send_smtp, to, subject, body, reply_to)
        elif provider == "brevo":
            await asyncio.to_thread(notifications._send_brevo, to, subject, body, reply_to)
        else:
            outbox.append({"to": to, "subject": subject, "body": body, "reply_to": reply_to or ""})
            log.info("[email de compte non envoyé — fournisseur log] à %s : %s", to, subject)
            if get_settings().environment in ("development", "test"):   # jamais en production : le lien donne accès au compte
                log.info("Contenu (développement uniquement) :\n%s", body)
    except Exception:
        log.exception("Échec de l'envoi de l'email de compte « %s »", subject)
        return False
    return True
