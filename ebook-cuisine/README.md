# Kitchen Ebook Studio — Pack Claude Code

Ce pack équipe Claude Code pour produire un ebook pédagogique et techniquement prudent sur la conception, le choix des matériaux, l'implantation, la préparation des réseaux, le montage et l'entretien d'une cuisine.

## Installation recommandée (Claude Code)

1. Installe Claude Code et ouvre un terminal dans le dossier où tu veux travailler.
2. Crée un dossier de projet, par exemple `kitchen-ebook`.
3. Dézippe **tout le contenu** de ce pack dans ce dossier. Le dossier `.claude` doit être à la racine.
4. Ouvre Claude Code depuis ce dossier (`claude`).
5. Au premier lancement, vérifie les permissions proposées. Ne valide pas aveuglément les commandes qui modifient/suppriment des fichiers ou installent des packages.
6. Lance `/kitchen-ebook-master` pour démarrer le projet, ou `/kitchen-ebook-master créer le plan détaillé`.
7. Utilise Git pour sauvegarder les étapes (Claude peut préparer les commandes; demande confirmation avant commit/push).

Structure:
- `CLAUDE.md`: règles globales du projet
- `.claude/skills/`: compétences spécialisées
- `PROMPT_DE_LANCEMENT.md`: brief initial
- `SOURCES_ET_VERIFICATION.md`: politique documentaire
- `MCP_OPTIONNEL.md`: intégrations externes facultatives

Les skills sont invoqués par leur slash-command dans Claude Code. Les skills de projet sont chargés depuis `.claude/skills/<nom>/SKILL.md`. Consulte la documentation officielle Claude Code pour les changements d'interface/version.

## Étapes de production
1. Créer le plan du livre et une liste des besoins de recherche.
2. Recherche sourcée et tableau de vérification des faits.
3. Rédiger un chapitre à la fois, avec illustrations prévues.
4. Relecture indépendante technique, sécurité et pédagogie.
5. Maquette HTML/CSS ou PDF, contrôle page par page, correction.
6. Export final PDF (et éventuellement EPUB) + fichiers sources.

## Prudence
Ce guide ne remplace pas les normes, les notices fabricant ni un professionnel qualifié. Les règles obligatoires doivent être vérifiées dans leur édition applicable et citées. Électricité, gaz, structure, étanchéité et toute opération à risque doivent avoir des consignes de sécurité et des limites explicites.
