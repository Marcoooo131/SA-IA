# Environnement de production (cloud)

Tout tourne dans l'environnement cloud de Claude, donc aucun ordinateur n'est nécessaire. **Aucun package n'a été installé** : tout était déjà présent (vérifié le 2026-11-30).

| Outil | Rôle |
|---|---|
| Python 3.13 + `markdown`, `jinja2` | Manuscrit Markdown → HTML |
| `scripts/svg_lib.py` (maison) | Dessin des schémas SVG, sans dépendance |
| `rsvg-convert` | Export SVG → PNG |
| Chrome sans fenêtre | HTML/CSS → PDF A4 |
| `pdftoppm`, `pdfinfo` | Aperçu PNG de chaque page, contrôle du PDF |
| Police Inter | Typographie (licence SIL OFL) |

Package optionnel, **non installé** : WeasyPrint, une alternative à Chrome pour le PDF. À envisager seulement si Chrome pose un problème de mise en page.

## Commandes (lancées par Claude)

```bash
# Générer un schéma
python3 scripts/schemas/test_mesure_3_hauteurs.py
rsvg-convert -w 1600 illustrations/svg/NOM.svg -o illustrations/png/NOM.png

# Construire un PDF + aperçus page par page
python3 scripts/build_pdf.py export/pdf/SORTIE.pdf manuscrit/CHAPITRE.md
```

## Arborescence

```
.claude/skills/        10 skills du pack
manuscrit/             un fichier Markdown par chapitre
recherche/             notes de recherche par chapitre
illustrations/svg/     schémas sources (éditables)
illustrations/png/     exports
illustrations/photos/  photos libres de droits (licence dans SOURCES.csv)
maquette/styles/       CSS du livre (charte)
maquette/gabarits/     gabarit HTML
scripts/               génération (schémas, PDF)
validation/            rapports QA par chapitre
export/pdf/            PDF générés
export/apercus/        aperçus PNG pour contrôle visuel
```

## Depuis le téléphone

- Chaque étape arrive dans une **pull request** sur GitHub : tu la lis et tu la valides depuis l'application GitHub.
- Les PDF sont envoyés directement dans la conversation Claude pour être lus sur le téléphone.
