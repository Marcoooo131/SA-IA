# Journal des décisions

Format : `D-NNN | date | décision | raison | statut (proposée / validée / remplacée)`

| ID | Date | Décision | Raison | Statut |
|---|---|---|---|---|
| D-001 | 2026-11-30 | Titre : « Ma cuisine de A à Z », sous-titre « Concevoir sa cuisine comme un cuisiniste » | Titre et brief V2 validés dans la conversation | validée |
| D-002 | 2026-11-30 | Format A4, lecture à l'écran (pas d'impression professionnelle) | Usage prévu | validée |
| D-003 | 2026-11-30 | Périmètre : France, logement existant, cuisine domestique | CLAUDE.md | validée |
| D-004 | 2026-11-30 | Chaîne de production : Markdown → HTML/CSS (gabarit Jinja2) → PDF avec Chrome sans fenêtre ; aperçus PNG avec pdftoppm | Tous les outils sont déjà présents dans l'environnement cloud, rien à installer, sources éditables | proposée |
| D-005 | 2026-11-30 | Schémas en SVG écrits à la main (Python), export PNG avec rsvg-convert | Aucun package supplémentaire ; vectoriel et éditable | proposée |
| D-006 | 2026-11-30 | Police : Inter (licence SIL Open Font License), déjà installée | Lisible à l'écran, licence libre | remplacée par D-013 |
| D-007 | 2026-11-30 | Photos en bord de page : uniquement des photos sous licence libre vérifiée (ex. CC0 / licence Unsplash ou Pexels), licence consignée dans SOURCES.csv | Exigence droits d'auteur | proposée |
| D-008 | 2026-11-30 | Aucun connecteur MCP installé pour cette phase | MCP_OPTIONNEL.md : pas requis pour démarrer | validée |
| D-009 | 2026-11-30 | Rédaction chapitre par chapitre, avec validation après chaque chapitre | CLAUDE.md, skill kitchen-ebook-master | validée |
| D-010 | 2026-11-30 | Plan fusionné : structure V2 (11 parties, 35 chapitres, 4 cas pratiques P1–P4, 21 fiches) enrichie des sujets du plan v0.1 absents de la V2 (location et copropriété, amiante et plomb, quantités et marges de coupe, calendrier de commande, ventilation du logement, poussières de découpe, index des limites pro, liste d'outils) | Le brief V2 de Marco est plus détaillé ; le plan v0.1 apporte des sujets de sécurité | proposée |
| D-011 | 2026-11-30 | 7 encadrés du brief V2 conservés ; « Astuce » devient « Conseil de cuisiniste », « Stop — professionnel » devient « Faites appel à un professionnel si… » | Brief V2 | validée |
| D-012 | 2026-11-30 | 6 étiquettes de fiabilité : Obligatoire, Recommandé, Usage courant, Selon notice, Exemple, À vérifier | Réunit les 4 étiquettes de la V2 et les catégories de SOURCES_ET_VERIFICATION.md | proposée |
| D-013 | 2026-11-30 | Direction artistique de la V2 conservée : Bricolage Grotesque (titres), Source Sans 3 (texte), IBM Plex Mono (cotes, étiquettes), toutes sous licence SIL OFL, fournies comme fichiers dans `maquette/fonts/` (rien d'installé) ; palette encre, terracotta, bleu canard, sable | « Garde la même DA » (Marco) | validée |
| D-014 | 2026-11-30 | Photos en bord de page : une photo par partie (11), cadre photo avec une fenêtre blanche pour le texte ; chaque partie reprend deux couleurs tirées de sa photo | Demande de Marco (bordures photo « avec un trou pour le texte ») | validée |
| D-015 | 2026-11-30 | Les 11 photos fournies par Marco sont consignées dans SOURCES.csv au statut « à vérifier » tant que l'origine et la licence de chacune ne sont pas confirmées ; images avec filigrane « Unsplash+ » exclues | Exigence droits (D-007) | proposée |
| D-016 | 2026-11-30 | La V2 (220 pages) sert de brouillon de départ ; chaque chapitre repasse par recherche, sources dans SOURCES.csv, QA et validation avant d'être terminé | Processus de CLAUDE.md et D-009 | proposée |
| D-017 | 2026-11-30 | Pages du livre en mise en page fixe A4 (une section = une page) pour le prototype ; le cadre photo est un fond de page | Chrome n'imprime pas les fonds d'@page | proposée |
| D-018 | 2026-11-30 | Livre complet généré sur demande de Marco (« génère l'ebook complet ») à partir du brouillon V2, avec le nouveau pipeline Chrome | Validation explicite | validée |
| D-019 | 2026-11-30 | Cadre photo des pages courantes : Chrome imprime le texte sur fond transparent, qpdf pose dessous un cadre (photo + fenêtre blanche) par partie ; pages pleines (couverture, intercalaires, ouvertures de chapitre) en fond CSS | Chrome n'imprime pas les fonds d'@page ; en-têtes en boîtes de marge @page, supportées par Chrome 153 | validée |
| D-020 | 2026-11-30 | Les 90 dessins de la V2 (scripts/livre/dessins.py, originaux, même palette) sont réutilisés ; les nouveaux schémas se font avec svg_lib.py | Évite de redessiner des schémas déjà validés visuellement | proposée |
| D-021 | 2026-11-30 | Fiches imprimables sans cadre photo, marges 14 mm, pour l'impression à 100 % | Une fiche se remplit au stylo | validée |
| D-022 | 2026-11-30 | NF C 15-100 revérifiée (prises, interdictions au-dessus de l'évier et de la plaque, circuits spécialisés) ; phrase « un circuit dédié par gros appareil » corrigée | Formulation trop large dans la V2 | validée |
