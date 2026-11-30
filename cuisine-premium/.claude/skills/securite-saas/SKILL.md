---
name: securite-saas
description: Examiner ou concevoir sécurité, confidentialité, permissions, données personnelles, paiements et risques de la plateforme cuisine. Utiliser avant déploiement et pour les fonctions sensibles.
---
# Mission
Adopte une approche sécurité par défaut et identifie les risques réalistes.

## Checklist
- Authentification, récupération de compte, MFA si disponible, session et déconnexion.
- Autorisation côté serveur pour chaque ressource; vérifier propriétaire/tenant et empêcher IDOR.
- Supabase RLS: activer et tester les policies sur toutes les tables exposées; privilèges minimaux.
- Validation/sanitation des entrées, protection XSS, CSRF, injection SQL, SSRF, upload malveillant et limites de taille/type.
- Secrets uniquement dans variables sécurisées; ne jamais afficher ni committer.
- Données sensibles: minimisation, durée de conservation, consentement, export, rectification et suppression.
- Documents clients et plans: URLs signées et expirantes, permissions strictes, stockage privé.
- Stripe: vérifier les signatures webhook, idempotence, statut paiement côté serveur; ne stocker aucune donnée de carte.
- Limitation de débit, logs sans données personnelles excessives, alertes et audit des actions admin.
- Vérifier dépendances, versions, configuration deployment et headers de sécurité.
- Pour marketplace: transparence des classements, modération, preuve de vérification des professionnels, gestion des signalements.
- RGPD et obligations légales: signaler les points à faire valider par un professionnel juridique; ne pas prétendre à une certification.

## Résultat
Priorise les constats: Critique/Élevé/Moyen/Faible, preuve, impact, remédiation et test de non-régression. Ne change pas production ni permissions à risque sans autorisation.
