# 17 — Test d'intrusion interne (palier 0) — 07/12/2026

> Attaque menée sur une instance locale identique à la production (même code, base PostgreSQL avec RLS forcée),
> avec deux comptes d'entreprise et un visiteur anonyme. Script rejouable : 45 contrôles. Ne remplace pas un test
> par un prestataire indépendant (prévu au palier 2), mais couvre le Top 10 OWASP sur les fonctions ajoutées
> (page de réservation, annuaire, demandes SAV, « Retrouver mon rendez-vous »).

## Failles trouvées et corrigées

| # | Gravité | Faille | Scénario d'attaque | Correction |
|---|---|---|---|---|
| 1 | **Élevée** | Limites anti-brute-force contournables | L'API faisait confiance au premier élément de `X-Forwarded-For` (uvicorn `--forwarded-allow-ips '*'`) : en changeant cet en-tête à chaque essai, un attaquant obtenait un compteur neuf et pouvait tester des mots de passe sans limite. À l'inverse, sans cet en-tête, tous les visiteurs passant par le site partageaient le même compteur (blocage de tous par un seul). | Le site (middleware Next.js) transmet l'adresse réelle avec une clé partagée `VENIO_PROXY_KEY` ; l'API ne la retient que si la clé est bonne. Limite supplémentaire **par compte visé** (20 essais / 15 min) et **globale** (600 / min). Tests `test_security_hardening.py`. |
| 2 | Moyenne | Pas de vérification d'origine (CSRF) | Une page malveillante pouvait tenter des écritures avec le cookie de session ; seul `SameSite=Lax` protégeait (contournable par d'anciens navigateurs et certains sous-domaines). | Toute écriture dont l'`Origin` est étrangère, `null`, ou marquée `Sec-Fetch-Site: cross-site` est refusée (403). Webhooks non concernés (pas d'en-tête Origin). |
| 3 | Moyenne | Documentation de l'API exposée | `/api/docs` et `/api/openapi.json` publiques en production : carte complète des routes pour un attaquant. | Désactivées quand `VENIO_ENVIRONMENT=production`. |
| 4 | Faible | Jokers SQL dans la recherche de l'annuaire | `nom=%` ou `_` étaient interprétés comme des motifs `LIKE` (pas d'injection, mais filtre contourné et requêtes coûteuses possibles). | Caractères `%`, `_` et `\` retirés des critères. |
| 5 | Faible | En-têtes de sécurité incomplets sur le site | Pas de CSP, HSTS ni protection contre l'intégration dans un cadre (clickjacking). | CSP stricte (aucune ressource tierce), HSTS 1 an, `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'`, COOP. |
| 6 | Faible | Fichiers déposés affichés en ligne | Un PDF piégé déposé par un visiteur s'ouvrait sur le domaine de l'application. | En-tête `Content-Security-Policy: sandbox` sur les téléchargements (aucun script, aucun accès à la session). |
| 7 | Info | Bannière serveur | `server: uvicorn` révélait la technologie. | `--no-server-header`. |

## Contrôles passés sans faille

Cloisonnement entre entreprises (IDOR sur prestations, disponibilités, demandes SAV, dossiers, contacts, changement
d'espace) · accès sans session (401) · réponse identique à la connexion et au mot de passe oublié que le compte existe
ou non · cookie HttpOnly + SameSite (+ Secure en production) · corps `text/plain` refusé · XSS dans le nom, la
description, la ville (échappement React, JSON-LD échappé) · URL `javascript:`, SVG et couleurs CSS refusés dans
l'habillage · champs non prévus ignorés (`is_demo`, `status`) · injection SQL dans l'annuaire (paramètres liés) ·
slugs et jetons de gestion forgés (404) · dépôt de fichiers HTML, SVG, faux PNG, faux PDF refusés · CORS fermé.

## Risques résiduels connus

- Si Render ne place pas l'en-tête `cf-connecting-ip`, le site retient le premier `X-Forwarded-For` : un attaquant
  passant par le site pourrait encore varier son adresse, mais la limite **par compte** et la limite **globale**
  s'appliquent quoi qu'il arrive.
- Appels directs à l'adresse de l'API (sans passer par le site) : adresse prise dans `X-Forwarded-For` ; mêmes
  limites par compte et globale.
- Compteurs en mémoire (une seule instance d'API) : à passer sur Redis avant d'en lancer plusieurs.
- `script-src 'unsafe-inline'` nécessaire à Next.js sans nonce : à durcir (nonces) dans une version ultérieure.

## À refaire

À chaque fonctionnalité exposée au public : rejouer le script (`attack.py`, 45 contrôles) et compléter ce document.
