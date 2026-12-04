# Vidéos TikTok — « Ma cuisine de A à Z »

5 vidéos verticales de 30 à 37 s (1080 × 1920, 30 i/s, H.264 + AAC, −14 LUFS) pour faire connaître l'ebook et
renvoyer vers le site. Chaque vidéo : **accroche (3 s) → mini-tuto animé en 3 ou 4 étapes → fin courte « l'ebook complet,
lien en bio »**, avec **voix off française** (ElevenLabs, voix « Hugo – Punchy French Creator ») et
**sous-titres incrustés mot à mot**. Un fichier `.srt` accompagne chaque vidéo.

| # | Vidéo | Source dans l'ebook |
|---|---|---|
| 1 | Mesurer comme un pro (3 points, plus petite valeur, millimètres, diagonales) | chapitre 4 |
| 2 | Le triangle d'activité (postes, plan continu, passages 90 / 120 cm) | chapitre 7 |
| 3 | La bonne hauteur de plan de travail (coudes, 85–95 cm, meubles hauts, pieds réglables) | chapitres 7 et 25 |
| 4 | Régler une porte de cuisine (profondeur → hauteur → latéral) | chapitre 31 |
| 5 | 3 erreurs qui ruinent une cuisine neuve (fileur, niveau, lave-vaisselle) | conclusion, chapitres 10, 25, 7 |
| 6 | **Pub (68 s)** : le guide, l'Atelier (plan, implantations, élévations, 3D, dossier, devis, budget, planning) et l'accompagnement | page d'accueil du site |

- **Vidéos finales** : `deliverables/*.mp4` (+ sous-titres `deliverables/*.srt`)
- **Légendes, hashtags et conseils de publication** : [`LEGENDES.md`](LEGENDES.md)

## Fabrication

Tout est dessiné par le code (Canvas 2D), au style des plans de cuisiniste (fiche blanche quadrillée, élévations,
plans cotés, cotes en millimètres, murs hachurés, arcs d'ouverture), dans la charte de l'ebook (encre, terracotta, bleu canard, sable ;
polices Bricolage Grotesque, Source Sans 3, IBM Plex Mono sous licence SIL OFL). Les visuels de l'ebook
(`assets/ebook/` : vraie couverture, 24 pages intérieures, 11 photos de cuisines) viennent de la vitrine du
site et sont libres de droits, confirmé par l'auteur. La musique et les bruitages sont synthétisés
(`scripts/audio.mjs`) : aucun son externe, aucun droit à payer.

| Fichier | Rôle |
|---|---|
| `src/config.js` | adresse du site et texte du bouton de fin |
| `src/videos.js` | les 5 scénarios : textes, durées, illustrations animées |
| `src/scenes.js` | gabarits communs : accroche, étape, ebook, appel à l'action |
| `src/engine.js` | primitives (texte animé, cotes, flèches, ✓/✕, niveau à bulle…) |
| `scripts/render.mjs` | rendu Playwright → FFmpeg, image n à t = n / 30 s (déterministe) |
| `scripts/audio.mjs` | musique 120 BPM (baissée sous la voix) + effets calés sur la timeline |
| `src/voix.js` | textes de la voix off ; `{affiché\|prononcé}` pour les nombres (« 90 cm » / « quatre-vingt-dix centimètres ») |
| `src/voice-timing.js` | allonge les scènes à la durée de la voix, cale l'accroche, prépare les sous-titres ; chaque scène reçoit le minutage de ses mots (`at(scène, "mot")`) pour que le dessin arrive quand la voix le dit |
| `scripts/importer-voix.mjs` | découpe une voix générée d'un seul tenant (`voix/brut/vN.mp3` + minutage des mots `vN.times`) en clips par scène → `voix/timings.json` |
| `scripts/voix.mjs` | variante : génère la voix directement par l'API ElevenLabs (clé API) |

## Changer la voix off

1. Modifier le texte dans `src/voix.js`.
2. Régénérer la voix avec ElevenLabs (connecteur ou API) : un fichier par vidéo, paragraphes = scènes, dans l'ordre.
   Avec le connecteur, enregistrer le mp3 dans `voix/brut/vN.mp3` et le début / la fin de chaque mot dans
   `voix/brut/vN.times`, puis `node scripts/importer-voix.mjs`. Avec une clé API : `node scripts/voix.mjs`.
3. Relancer le rendu. Sans dossier `voix/`, les vidéos sortent sans voix off (version précédente).

```bash
node scripts/render.mjs                       # les 5 vidéos → out/*.mp4 (≈ 2 min sur 4 cœurs)
node scripts/render.mjs --only 3              # une seule vidéo
node scripts/render.mjs --stills 2,8 --safe   # images fixes avec les zones masquées par TikTok
npx http-server -p 8080 .                     # puis http://localhost:8080/?v=2&preview
```

Prérequis : Node 20+, Playwright avec Chromium, FFmpeg (libx264, loudnorm).
