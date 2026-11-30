# MCP et intégrations — configuration facultative

Les MCP ne sont pas requis pour démarrer. Les Skills + Claude Code + navigateur/recherche et fichiers locaux suffisent à la première phase.

## Context7
Utile pour consulter la documentation à jour des librairies de génération PDF, SVG, HTML, etc. Utiliser la procédure d'installation officielle Context7 et vérifier les commandes actuelles avant configuration.

## GitHub MCP
Utile si Claude doit lire/écrire dans des dépôts GitHub. Connecter avec un accès minimal, idéalement limité au dépôt du projet. Ne jamais coller un token secret dans un chat ou un fichier versionné.

## Playwright MCP
Pour ouvrir et inspecter localement les pages HTML/maquettes générées et automatiser les captures d'écran de validation. Installer seulement après avoir vérifié le package et sa documentation officielle.

## Canva
Peut servir à la couverture et aux assets marketing. Ne pas en faire la source unique des pages de livre: conserver le manuscrit, les SVG et la génération PDF dans le projet pour garantir éditabilité.

## Exemple de démarche MCP
1. Lire la documentation officielle de l'intégration.
2. Vérifier package, mainteneur, permissions et exigences.
3. Configurer au niveau projet si possible.
4. Utiliser des secrets via variables d'environnement/gestionnaire de secrets, jamais dans le repo.
5. Redémarrer Claude Code; vérifier les serveurs avec `/mcp`.
6. Tester une action de lecture inoffensive avant de permettre l'écriture.

Ne pas installer automatiquement des serveurs MCP non vérifiés, ni accorder des permissions générales.
