# Charte graphique — « Ma cuisine de A à Z » (v1.0, 30/11/2026)

Reprend la direction artistique de la V2 (décision D-013). Prototype : `export/pdf/prototype-phase1.pdf`.

## Principe
Chaque page est encadrée par une **photo de cuisine** (la photo de la partie). Le texte vit dans une **fenêtre blanche** aux coins arrondis, avec un filet fin de la couleur de la partie. Le livre ressemble à un carnet de cuisiniste : sobre, technique, aéré. Aucune imitation de catalogue ni de marque.

## Format
- A4 portrait, lecture à l'écran. Cadre photo de 10 mm ; fenêtre intérieure avec 15 mm de marge.
- Couverture : la fenêtre commence à 100 mm du haut, pour que la photo occupe le tiers supérieur.
- En-tête (partie · chapitre) et pied (titre · folio) en IBM Plex Mono 7 pt, dans la fenêtre.

## Typographie (licence SIL OFL, fichiers dans `maquette/fonts/`)
| Usage | Police | Taille |
|---|---|---|
| Titre de couverture | Bricolage Grotesque 800 | 46 pt |
| Titre de chapitre | Bricolage Grotesque 800 | 30 pt |
| Titre de section | Bricolage Grotesque 700 | 16 pt, numéro en Plex Mono au-dessus |
| Texte courant | Source Sans 3 400 | 10,5 pt, interligne 1,5 |
| Chapeau | Source Sans 3 400 | 12 pt |
| Cotes, étiquettes, en-têtes, légendes de vue | IBM Plex Mono 600 | 6,8 à 8,5 pt |

## Couleurs
| Nom | Valeur | Rôle |
|---|---|---|
| Encre | `#1E2528` | Texte, traits des schémas |
| Terracotta | `#D2603A` | Cotes, ce qu'il faut retenir, numéros de figure |
| Bleu canard | `#2E6E7E` | Repères secondaires, conseils |
| Sable | `#F3EEE6` | Surfaces des schémas, exemples |
| Gris | `#6B7477` | Légendes, informations secondaires |
| Couleur de partie | 2 teintes tirées de la photo | Filet du cadre, numéros de section, folio |

Couleurs de partie : P1 `#7A5A3C` · P2 `#A88B4E` · P3 `#6E7F5C` · P4 `#6F665B` · P5 `#7A4A2A` · P6 `#1F6B5C` · P7 `#4E3324` · P8 `#3A3532` · P9 `#9A7B45` · P10 `#8A5A36` · P11 `#3E4448`.

## Photos par partie
| Partie | Photo | Ambiance |
|---|---|---|
| 1 | photo-01 | Classique chic |
| 2 | photo-02 | Blanche et dorée |
| 3 | photo-05 | Lumineuse et épurée |
| 4 | photo-07 | Minérale taupe |
| 5 | photo-08 | Bois sombre et marbre noir |
| 6 | photo-06 | Noyer et noir cannelé |
| 7 | photo-03 | Bois foncé traditionnel |
| 8 | photo-04 | Chêne fumé contemporain (résolution faible, à remplacer) |
| 9 | photo-09 | Blanc et marbre veiné |
| 10 | photo-10 | Noyer et quartz blanc |
| 11 | photo-11 | Anthracite et pierre |

Licences : voir SOURCES.csv (statut « à vérifier » tant que l'origine n'est pas confirmée).

## Encadrés
Bord gauche épais, fond clair, titre en Plex Mono capitales précédé d'une pastille.
Conseil de cuisiniste (bleu canard) · Attention à cette erreur (terracotta) · Exemple concret (couleur de partie sur sable) · À retenir (filet encre) · À faire avant de continuer (vert `#4F7A3A`) · Ce que dit la technique (bleu `#1F4E79`) · Faites appel à un professionnel si… (rouge `#B3261E`).

## Étiquettes de fiabilité
Petites capsules Plex Mono, placées juste après la valeur ou la règle :
`OBLIGATOIRE` bleu · `RECOMMANDÉ` canard · `USAGE COURANT` encre sur sable · `SELON NOTICE` violet · `EXEMPLE` terracotta · `À VÉRIFIER` ocre.

## Schémas (`scripts/svg_lib.py`)
- Traits de 5 à 7 px, coins légèrement arrondis, fond sable, aucune perspective décorative.
- En haut à gauche de chaque schéma : la vue, l'échelle (« non à l'échelle »), l'unité, et « valeurs d'exemple » si besoin.
- Cotes terracotta avec flèches et pastille blanche ; repères en bleu canard ; murs coupés hachurés.
- Un schéma = une idée. Légende « FIG. n.n » sous le schéma, filet terracotta.
- Les SVG sont insérés directement dans la page par `build_pdf.py`, ce qui leur donne les polices du livre. Export PNG : `FONTCONFIG_FILE=maquette/fonts/fonts.conf rsvg-convert …`.
