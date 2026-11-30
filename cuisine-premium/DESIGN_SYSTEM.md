# Design system

Reprend la charte de l'ebook (`../ebook-cuisine/maquette/CHARTE.md`) : une seule marque pour tout l'écosystème, « carnet de cuisiniste » sobre et chaleureux. Aucune imitation de marque.

## Tokens (définis dans `src/index.css`, `@theme`)
| Token | Valeur | Usage |
|---|---|---|
| `ink` | `#1E2528` | Texte, boutons principaux |
| `terracotta` | `#D2603A` | Accent, alertes de dépassement, CTA secondaire |
| `canard` | `#2E6E7E` | Liens, conseils, progression |
| `sable` | `#F3EEE6` | Fond de page |
| `pierre` | `#6B7477` | Texte secondaire |
| `ok` | `#4F7A3A` | Succès, étape terminée |
| `danger` | `#B3261E` | Erreurs, suppression |

Polices (SIL OFL, auto-hébergées via @fontsource) : **Bricolage Grotesque** (titres), **Source Sans 3** (texte), **IBM Plex Mono** (chiffres, cotes, étiquettes).

## Règles
- Mobile-first ; zones tactiles ≥ 44 px ; contraste AA minimum.
- Cartes blanches aux coins arrondis (`rounded-2xl`) sur fond sable, filet fin.
- Montants et dates en Plex Mono, format français (`1 234,50 €`).
- Une action principale par écran ; états vide / erreur / succès toujours prévus.
- Étiquettes de fiabilité de l'ebook réutilisées pour les conseils : `RECOMMANDÉ`, `SELON NOTICE`, `À VÉRIFIER`, `EXEMPLE`.
- Photos : aucune tant que les licences ne sont pas confirmées ; schémas SVG maison à la place.
