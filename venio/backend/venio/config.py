from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration lue dans l'environnement (préfixe VENIO_) ou un fichier .env."""

    model_config = SettingsConfigDict(env_prefix="VENIO_", env_file=".env", extra="ignore")

    # Rôle applicatif (membre de venio_app, sans BYPASSRLS).
    database_url: str = "postgresql+asyncpg://venio:venio@localhost:5432/venio"
    # Rôle propriétaire, utilisé uniquement pour les migrations.
    database_admin_url: str = "postgresql+asyncpg://postgres@localhost:5432/venio"

    environment: str = "development"  # development | test | production
    # Clé de signature des liens de gestion de rendez-vous. OBLIGATOIRE en production.
    secret_key: str = "dev-only-change-me"

    public_base_url: str = "http://localhost:3000"
    cookie_secure: bool = False
    session_days: int = 30
    cors_origins: list[str] = ["http://localhost:3000"]
    # Clé partagée avec le site (proxy Next.js) pour lui faire confiance sur l'adresse du visiteur.
    proxy_key: str = ""
    # Twilio (renvoi d'appel sur non-réponse) : jeton d'authentification du compte, pour vérifier la signature
    # de chaque webhook. Sans lui, les appels Twilio sont refusés.
    twilio_auth_token: str = ""

    # Notifications : "log" (enregistrées et visibles, non envoyées), "smtp" ou "brevo" (API web, HTTPS).
    email_provider: str = "log"
    # Boîte de l'équipe Veanio : demandes de rendez-vous commercial et candidatures de vendeurs indépendants.
    sales_inbox: str = "veniopro.contact@gmail.com"
    # Adresse prévenue en cas de panne (à défaut : sales_inbox).
    alert_email: str = ""
    email_from: str = "Veanio <no-reply@venio.local>"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = True
    brevo_api_key: str = ""
    # Réception des emails de réservation transférés (complément Planity) : sous-domaine délégué à Brevo
    # (enregistrements MX) et clé secrète ajoutée à l'adresse du webhook de réception.
    inbound_domain: str = ""
    inbound_secret: str = ""
    # Mails de prospection : boîte Gmail de l'équipe et son « mot de passe d'application » (compte Google › Sécurité).
    # Ils ne passent jamais par Brevo, qui interdit les adresses trouvées sur internet et sert aux confirmations de
    # rendez-vous. Sans ces valeurs, les messages se préparent mais rien ne part.
    prospect_mailbox: str = ""
    prospect_mailbox_password: str = ""
    prospect_smtp_host: str = "smtp.gmail.com"
    prospect_imap_host: str = "imap.gmail.com"
    # Recherche Google Places (back-office, prospection) : facultative, à la demande, facturée par Google.
    google_places_key: str = ""
    # Après l'inscription, proposer d'appeler le numéro du salon de démonstration pour recevoir le vrai SMS (appel et SMS à la charge de Veanio).
    trial_call_open: bool = False
    # SMS d'essai envoyés par Brevo après l'inscription, toutes entreprises confondues, par 24 heures (0 : fermé).
    trial_sms_daily: int = 20
    # Campagnes vers les clients des entreprises : réservées à l'équipe Veanio tant que les règles n'ont pas été relues.
    campaigns_open: bool = False
    # Assistant : sans clé, seules les questions toutes prêtes répondent (aucun appel extérieur, aucun coût).
    ai_api_key: str = ""
    ai_workspace_id: str = ""   # « wrkspc_… », seulement si la clé Claude vaut pour toute l'organisation ; ce n'est pas un secret
    ai_model: str = "claude-haiku-5-5"
    ai_monthly_questions: int = 300   # plafond par entreprise et par mois
    ai_model_strong: str = "claude-sonnet-5-6"   # demandes complexes (comparer, expliquer, enchaîner)
    ai_monthly_usd: float = 1.0       # coût maximal par entreprise et par mois ; à 80 %, seul le modèle économique répond
    # Autres fournisseurs, facultatifs : sans clé, ils n'apparaissent pas. Chaque propriétaire accepte chacun d'eux séparément.
    openai_api_key: str = ""
    openai_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-6-luna"
    openai_model_strong: str = "gpt-6-sol"
    # Tout service qui parle le format « Chat Completions » (Mistral, serveur à vous…) : adresse, clé, modèle, nom affiché, pays, tarif par million de jetons.
    other_ai_url: str = ""
    other_ai_key: str = ""
    other_ai_model: str = ""
    other_ai_place: str = ""
    other_ai_usd_in: float | None = None
    other_ai_usd_out: float | None = None
    # Bouton « Publier sur ma fiche Google » : client OAuth du projet Google Cloud autorisé par Google pour les API
    # Business Profile. Sans ces valeurs, seul le bouton guidé est proposé. Tant que google_business_open vaut False,
    # le bouton automatique n'apparaît que pour l'équipe Veanio (essais, vidéo demandée par Google).
    google_client_id: str = ""
    google_client_secret: str = ""
    google_business_open: bool = False
    # Statistiques des comptes Instagram et TikTok de Veanio, et envoi des publications Instagram validées (back-office) : identifiants des applications créées sur
    # Meta for Developers et TikTok for Developers. Sans eux, les chiffres se saisissent à la main et les publications se partagent depuis le téléphone.
    instagram_app_id: str = ""
    instagram_app_secret: str = ""
    # Instagram dans l'espace des entreprises : Meta doit d'abord valider l'application (App Review et vérification de l'entreprise).
    # En attendant, la connexion n'est proposée qu'à l'équipe Veanio et aux entreprises pilotes (adresses « /r/… » séparées par des virgules), dont le
    # compte Instagram a été ajouté comme testeur chez Meta. Les autres préparent et programment tout pareil, et partagent depuis leur téléphone.
    instagram_open: bool = False
    instagram_pilots: str = ""
    tiktok_client_key: str = ""
    tiktok_client_secret: str = ""
    # Vidéos qui marchent (back-office) : clé gratuite « YouTube Data API v3 ». Sans elle, la sélection se complète en collant des liens.
    youtube_key: str = ""
    # Cartes de fidélité Wallet (facultatives) : Google Wallet (émetteur + compte de service) et Apple Wallet (Pass Type ID).
    google_wallet_issuer_id: str = ""
    google_wallet_service_account: str = ""
    apple_pass_type_id: str = ""
    apple_team_id: str = ""
    apple_pass_p12: str = ""
    apple_pass_p12_password: str = ""
    apple_wwdr_pem: str = ""
    # Interrupteur général des envois facturés à l'unité (SMS, et plus tard appels). Désactivé par défaut :
    # tant qu'il vaut False, aucun SMS ne part, quel que soit le fournisseur configuré. Les emails ne sont
    # pas concernés (offre gratuite Brevo : 300 par jour, sans facturation au-delà, les envois sont refusés).
    paid_sending_enabled: bool = False
    # Fournisseur des SMS réels (utilisé seulement si paid_sending_enabled) et expéditeur par défaut
    # (nom alphanumérique de 11 caractères maximum, à enregistrer chez Brevo).
    sms_provider: str = "brevo"
    sms_default_sender: str = "Veanio"

    # Stripe (abonnements, packs de SMS). Mode test uniquement tant que stripe_live_enabled vaut False :
    # une clé réelle (sk_live_…) est alors refusée au démarrage et à chaque appel.
    stripe_secret_key: str = ""
    # Notifications Web Push (clés VAPID) : sans elles, pas de notification sur le téléphone du pro.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_contact: str = "veniopro.contact@gmail.com"
    # Notifications de l'application native : clé de compte de service Firebase (JSON ou base64).
    # À défaut, le compte de service Google Wallet est utilisé s'il appartient au même projet Firebase.
    fcm_service_account: str = ""
    stripe_webhook_secret: str = ""
    stripe_connect_webhook_secret: str = ""   # point de réception « comptes connectés » (acomptes)
    stripe_live_enabled: bool = False
    billing_grace_days: int = 14   # impayé : accès maintenu ce nombre de jours, puis nouvelles réservations suspendues

    # Envoi des notifications dans le processus de l'API (une seule instance, ex. offre gratuite).
    run_worker: bool = False

    # Back-office : adresses toujours propriétaires de l'équipe Veanio (premier accès). Les autres membres de
    # l'équipe sont ajoutés depuis le back-office (table staff_member).
    staff_owner_emails: str = ""   # séparées par des virgules

    hold_minutes: int = 10
    # Essai gratuit à l'inscription, accès complet ; ensuite l'espace est limité à l'onglet Abonnement jusqu'au paiement.
    trial_days: int = 14


@lru_cache
def get_settings() -> Settings:
    return Settings()
