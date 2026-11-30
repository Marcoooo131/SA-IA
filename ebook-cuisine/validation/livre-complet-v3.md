# Contrôle — Livre complet v3.0 (30/11/2026)

Fichiers : `export/pdf/ma-cuisine-de-a-a-z.pdf` (216 pages) · `export/pdf/ma-cuisine-de-a-a-z-fiches.pdf` (21 fiches).
Construction : `python3 scripts/build_livre.py` puis `python3 scripts/build_livre.py --fiches`.
Contrôle : `python3 scripts/qa_livre.py export/pdf/ma-cuisine-de-a-a-z.pdf` et planches dans `validation/planches/`.

| Contrôle | Résultat |
|---|---|
| Relecture visuelle | Toutes les pages sur planches contact, avec des agrandissements sur les ouvertures, tableaux, figures, fiches et le sommaire |
| Polices | Bricolage Grotesque, Source Sans 3, IBM Plex Mono incorporées (symboles ✓ ☐ ★ en DejaVu) |
| Sommaire | 78 entrées, numéros de page calculés en deux passes, tous cliquables |
| Liens internes | 77, aucun cassé |
| Balises restées dans le texte | Aucune |
| Titres isolés en bas de page | Aucun |
| Pages courtes | Fins de chapitre (résumé et action groupés, 9-10 lignes) ; p. 19 : fin de la liste des sources du chapitre 3 |
| Sécurité | NF C 15-100 revérifiée le 30/11/2026 (prises, interdictions, circuits spécialisés), chapitre 20 corrigé |
| Sources | 54 lignes dans SOURCES.csv ; 2 « vérifié », 11 photos « à vérifier », le reste « consulté (V2, 11/2026) » |

## Limites
- Les sources « consulté (V2) » ont été lues lors de la rédaction V2 mais pas revérifiées une à une : c'est la prochaine étape (phase 2 détaillée).
- 42 liens externes non testés automatiquement (pas d'accès réseau depuis l'outil de contrôle).
- Licence des photos à confirmer ; photo 04 (partie 8) en basse résolution.
