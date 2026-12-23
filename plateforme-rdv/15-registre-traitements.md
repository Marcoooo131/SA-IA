# 15 — Registre des traitements (article 30 du RGPD) — version du 23/12/2026

> Tenu par Venio dans ses deux rôles. À compléter avec l'identité de l'entreprise à sa création (étape 1.5) et à
> mettre à jour à chaque nouveau traitement ou sous-traitant. Modèle inspiré du registre simplifié de la CNIL.

**Responsable / sous-traitant :** [Prénom Nom], entrepreneur individuel, nom commercial Venio, [adresse], SIREN
[numéro], contact : [email]. Pas de délégué à la protection des données désigné (non obligatoire à ce stade).

## Partie A — Venio responsable de traitement

| | A1. Gestion des comptes et abonnements | A2. Assistance | A3. Sécurité et journalisation | A4. Prospection de Venio auprès des professionnels | A5. Annuaire et pages publiques | A6. Formulaires du site (rendez-vous commercial, candidatures de vendeurs indépendants) |
|---|---|---|---|---|---|---|
| Finalité | Créer et gérer les espaces, facturer, gérer les impayés | Répondre aux demandes des clients | Protéger le service, enquêter en cas d'incident, limiter les abus | Faire connaître Venio aux artisans | Permettre aux particuliers de trouver un professionnel et de réserver | Organiser un rendez-vous commercial ; étudier une candidature et conclure un contrat d'apporteur |
| Base légale | Contrat ; obligation légale (facturation) | Contrat | Intérêt légitime | Intérêt légitime (B2B, en rapport avec l'activité) — à confirmer avec l'avocat | Contrat ; inscription facultative et réversible (« Ma page ») | Mesures précontractuelles à la demande de la personne |
| Personnes | Utilisateurs des entreprises clientes | Idem | Utilisateurs et visiteurs | Professionnels contactés | Entreprises inscrites (dont entrepreneurs individuels) | Professionnels demandeurs ; candidats vendeurs |
| Données | Nom, email, mot de passe chiffré, entreprise, abonnement, acceptation des conditions (date, version) | Échanges | Journaux d'activité, dates de connexion ; adresse IP et compte visé (compteurs anti-abus en mémoire) | Nom, entreprise, coordonnées professionnelles | Nom commercial, métier, ville, code postal, logo, photo, description, prestations, prix, prochain créneau | Nom, entreprise, métier, ville, email, téléphone, disponibilités, message ; statut professionnel et expérience (candidats). Champ piège anti-robot, rien n'est stocké en base |
| Destinataires | Venio ; Stripe (paiement) ; Brevo (emails) | Venio | Venio ; hébergeur (journaux techniques) | Venio | Public (site et moteurs de recherche, uniquement si inscrite) | Équipe Venio (boîte veniopro.contact, Google Gmail) ; Brevo ou SMTP (acheminement) |
| Transferts hors UE | Stripe, Brevo : à vérifier (garanties) | — | — | — | — (publication volontaire) | Google : à vérifier (garanties) |
| Durée | Contrat + 3 ans ; factures 10 ans | 3 ans | Journal d'activité : 1 an ; compteurs anti-abus : 5 min à 1 h, jamais écrits sur disque | 3 ans après le dernier contact | Jusqu'au retrait de l'inscription ou la fin du contrat | Rendez-vous : 3 ans après le dernier échange ; candidatures non retenues : 2 ans au plus |
| Sécurité | Voir partie C | | | | | |

## Partie B — Venio sous-traitant (pour le compte de chaque entreprise cliente)

| Rubrique | Contenu |
|---|---|
| Responsables de traitement | Les entreprises clientes (liste tenue dans la base : table `tenant`) |
| Traitements réalisés | Prise de rendez-vous (questionnaire, créneaux, confirmation, rappels, report, annulation, renvoi du lien de gestion par email) ; dossier de demande ; questions, réclamations et demandes de SAV reçues depuis la page ; récupération des appels manqués (réception de l'appel renvoyé, SMS, lien de réservation, demande de rappel) ; statistiques agrégées ; réponses et notes internes, campagnes d'offres (envoi fermé tant que les conditions ne sont pas relues par un avocat) ; assistant de gestion, traité sur les serveurs de Veanio ; relation avec un agenda extérieur (horaires occupés seulement) |
| Personnes | Prospects et clients des entreprises ; personnes ayant appelé l'entreprise ou lui ayant écrit depuis sa page |
| Données | Prénom, nom, téléphone, email, adresse du rendez-vous, réponses au questionnaire, photos facultatives, créneau ; numéro appelant, date et suite donnée à l'appel ; type de demande et message (SAV, réclamation, question) ; photos et documents ajoutés par l'équipe à une fiche client ; choix de recevoir ou non des offres ; questions posées à l'assistant et réponses |
| Sous-traitants ultérieurs | Supabase (base et fichiers, Paris), Render (application, Francfort), Netlify (site), Brevo (emails, SMS), Twilio (réception des appels renvoyés vers les numéros Venio, sans enregistrement) ; Anthropic (États-Unis) **uniquement** si une clé est installée et si le propriétaire de l'espace active l'IA — non utilisé à ce jour |
| Transferts hors UE | Sociétés américaines (Supabase, Render, Netlify, Twilio) : Supabase/Render/Netlify hébergent dans l'UE ; Twilio traite les appels aux États-Unis — garanties à vérifier (Data Privacy Framework / clauses types) |
| Durées | Selon les instructions de l'entreprise ; au plus 3 ans après le dernier contact ; appels 12 mois ; parcours abandonnés 12 mois ; demandes SAV/réclamations 3 ans (fonction `purge_contact_requests`) ; questions et réponses de l'assistant 30 jours, horaires exceptionnels 60 jours après la date (fonction `purge_2030`) — **appliquées automatiquement chaque jour** |
| Droits des personnes | L'entreprise peut effacer un client et toutes ses données depuis son espace, et exporter ses données |

## Partie C — Mesures de sécurité (article 32)

Chiffrement des communications (HTTPS) · mots de passe Argon2 · jetons stockés hachés · cloisonnement des entreprises
au niveau de la base (RLS forcée, testée automatiquement) · accès aux fichiers réservé à l'entreprise · photos sans
métadonnées · journal des consultations, exports et suppressions · sauvegardes quotidiennes 7 jours (document 12) ·
audit de sécurité automatisé (document 13) · test d'intrusion interne (document 17) · limitation des tentatives
par adresse (transmise par le site avec une clé partagée), par compte visé et globale · protection CSRF (origine
vérifiée) · CSP, HSTS, X-Frame-Options sur le site · fichiers déposés affichés dans un bac à sable (CSP sandbox) ·
documentation de l'API désactivée en production.

## Partie D — Registre des violations de données

| Date | Nature | Données et personnes concernées | Conséquences | Mesures prises | Notification CNIL (72 h) / clients |
|---|---|---|---|---|---|
| — | Aucune à ce jour | | | | |
