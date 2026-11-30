# Sécurité et conformité

## État actuel (phase 1a)
- Aucune donnée ne quitte l'appareil : stockage local du navigateur, aucun serveur, aucun traceur, aucun cookie.
- Aucun secret dans le dépôt (dépôt public).

## Règles pour la suite
| Sujet | Règle |
|---|---|
| Autorisation | RLS activée sur **toutes** les tables exposées ; politiques testées en CI (accès croisé A/B interdit) |
| Rôles | `profiles.role` modifiable uniquement par un admin via fonction serveur ; admin ≠ client ≠ artisan |
| Fichiers | Buckets privés, URLs signées et expirantes, contrôle type/taille, chemins préfixés par `owner_id` |
| Paiement | Stripe Checkout ; signature des webhooks vérifiée, idempotence, statut d'abonnement lu côté serveur ; aucune donnée de carte stockée |
| Secrets | Variables d'environnement Supabase / GitHub uniquement ; seule la clé publique `anon` peut être dans le front |
| RGPD | Minimisation, export JSON, suppression du compte, durée de conservation documentée, registre des traitements |
| Journal | Actions admin et sensibles tracées (`audit_log`), sans données personnelles excessives |
| Marketplace | Classement expliqué, avis modérés et vérifiés, partenariats rémunérés signalés |

## À faire valider par un professionnel du droit
CGV/CGU (client et pro), politique de confidentialité, mentions légales, droit de rétractation sur contenu numérique, TVA, statut d'intermédiaire de la marketplace, règles sur les avis en ligne.

Aucune conformité n'est revendiquée tant que ces validations ne sont pas faites.
