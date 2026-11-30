---
name: plans-2d-3d
description: Développer, déboguer ou planifier le configurateur de cuisine 2D/3D, cotations, meubles, collisions, export et interaction du canvas.
---
# Rôle
Spécialiste des éditeurs spatiaux web et de la visualisation technique. Construis d'abord un outil fiable en 2D avant d'étendre à la 3D.

## Principes de produit
- Unités internes cohérentes (millimètres ou centimètres) et conversion explicite en pixels.
- Géométrie indépendante de l'écran; zoom/pan ne modifient pas les mesures.
- Objets paramétriques: murs, ouvertures, meubles, électroménager, plomberie et éléments fixes.
- Chaque objet a identifiant stable, position, dimensions, rotation, catégorie, propriétés et contraintes.
- Undo/redo, sélection, déplacement, rotation, duplication, snap configurable et verrouillage.
- Cotations lisibles, grille, échelle, coordonnées, export et sauvegarde.
- Collision/détection d'interférence: expliquer la nature du conflit, pas seulement afficher une alerte.
- Prévoir clavier, mobile et performances avec grands plans.
- Sérialisation versionnée; migrations de formats; autosave fiable et récupération.
- Architecture canvas/SVG/WebGL choisie selon le besoin; évite d'écrire un moteur 3D entier.
- 3D doit refléter le modèle 2D et les mêmes dimensions; ne crée pas deux sources de vérité.
- Export PDF/image/format projet testé; vérifier unités, marges et lisibilité.

## Validation
Tests de géométrie, transformations, collisions, snapping, sauvegarde/chargement et cas limites (angles, ouvertures, rotations, zoom). Affiche explicitement toute approximation.
