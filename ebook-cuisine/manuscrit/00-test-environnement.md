# <span class="num">Page de test</span> Vérifier la chaîne de production

Cette page sert uniquement à prouver que l'environnement fonctionne : texte, accents (é è à ç œ « »), schéma SVG, tableau et encadrés. Elle sera supprimée avant la production.

## Un schéma original

<figure markdown="1">
![Mesurer un mur à trois hauteurs](../illustrations/svg/test-mesure-3-hauteurs.svg)
<figcaption>Fig. T-1 — Mesurer un mur à trois hauteurs (schéma de test, non à l'échelle).</figcaption>
</figure>

## Les encadrés

<div class="encadre exemple" markdown="1">
<span class="titre">Exemple</span>
Un mur mesure 3 012 mm en haut, 3 004 mm au milieu et 3 008 mm en bas : on retient **3 004 mm**. Valeurs fictives.
</div>

<div class="encadre stop" markdown="1">
<span class="titre">Stop — professionnel</span>
Tout raccordement au gaz est réservé à un professionnel qualifié.
</div>

<div class="encadre averifier" markdown="1">
<span class="titre">À vérifier</span>
Les cotes d'encastrement viennent toujours de la notice du modèle exact.
</div>

## Un tableau

| Outil | Rôle | Déjà disponible |
|---|---|---|
| Chrome sans fenêtre | HTML → PDF | oui |
| pdftoppm | Aperçu PNG de chaque page | oui |
| rsvg-convert | SVG → PNG | oui |
| Python : markdown, jinja2 | Manuscrit → HTML | oui |
