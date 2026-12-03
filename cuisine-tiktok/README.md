# Vidéos TikTok — « Ma cuisine de A à Z »

5 vidéos verticales de ~29 s (1080 × 1920, 30 i/s, H.264 + AAC, −14 LUFS) pour faire connaître l'ebook et
renvoyer vers le site. Chaque vidéo : **accroche (3 s) → mini-tuto animé en 3 ou 4 étapes → l'ebook →
« lien dans ma bio »**.

| # | Vidéo | Source dans l'ebook |
|---|---|---|
| 1 | Mesurer comme un pro (3 points, plus petite valeur, millimètres, diagonales) | chapitre 4 |
| 2 | Le triangle d'activité (postes, plan continu, passages 90 / 120 cm) | chapitre 7 |
| 3 | La bonne hauteur de plan de travail (coudes, 85–95 cm, meubles hauts, pieds réglables) | chapitres 7 et 25 |
| 4 | Régler une porte de cuisine (profondeur → hauteur → latéral) | chapitre 31 |
| 5 | 3 erreurs qui ruinent une cuisine neuve (fileur, niveau, lave-vaisselle) | conclusion, chapitres 10, 25, 7 |

- **Vidéos finales** : `deliverables/*.mp4`
- **Légendes, hashtags et conseils de publication** : [`LEGENDES.md`](LEGENDES.md)

## Fabrication

Tout est dessiné par le code (Canvas 2D), dans la charte de l'ebook (encre, terracotta, bleu canard, sable ;
polices Bricolage Grotesque, Source Sans 3, IBM Plex Mono sous licence SIL OFL). La couverture est redessinée,
sans la photo de l'ebook (licence encore « à vérifier »). La musique et les bruitages sont synthétisés
(`scripts/audio.mjs`) : aucun son externe, aucun droit à payer.

| Fichier | Rôle |
|---|---|
| `src/config.js` | adresse du site et texte du bouton de fin |
| `src/videos.js` | les 5 scénarios : textes, durées, illustrations animées |
| `src/scenes.js` | gabarits communs : accroche, étape, ebook, appel à l'action |
| `src/engine.js` | primitives (texte animé, cotes, flèches, ✓/✕, niveau à bulle…) |
| `scripts/render.mjs` | rendu Playwright → FFmpeg, image n à t = n / 30 s (déterministe) |
| `scripts/audio.mjs` | musique 120 BPM + effets calés sur la timeline |

```bash
node scripts/render.mjs                       # les 5 vidéos → out/*.mp4 (≈ 2 min sur 4 cœurs)
node scripts/render.mjs --only 3              # une seule vidéo
node scripts/render.mjs --stills 2,8 --safe   # images fixes avec les zones masquées par TikTok
npx http-server -p 8080 .                     # puis http://localhost:8080/?v=2&preview
```

Prérequis : Node 20+, Playwright avec Chromium, FFmpeg (libx264, loudnorm).
