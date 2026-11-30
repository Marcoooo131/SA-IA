"""Petite bibliothèque SVG maison pour les schémas du livre (aucune dépendance externe).

Style : traits épais, formes simples, palette limitée, labels en français.
"""
from pathlib import Path

PALETTE = {
    "trait": "#1F2A30",      # encre
    "accent": "#D9692B",     # terracotta : cotes, flèches importantes
    "aide": "#3E7C74",       # vert sauge : repères secondaires
    "fond": "#F6F1EA",       # crème : surfaces
    "blanc": "#FFFFFF",
}
FONT = "Inter, DejaVu Sans, sans-serif"


class Schema:
    def __init__(self, largeur, hauteur):
        self.w, self.h = largeur, hauteur
        self.el = []

    def rect(self, x, y, w, h, fill=PALETTE["fond"], stroke=PALETTE["trait"], sw=6, rx=4):
        self.el.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" '
                       f'fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')

    def ligne(self, x1, y1, x2, y2, stroke=PALETTE["trait"], sw=6, tirets=False):
        d = ' stroke-dasharray="14 10"' if tirets else ""
        self.el.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" '
                       f'stroke-width="{sw}" stroke-linecap="round"{d}/>')

    def texte(self, x, y, t, taille=26, poids=600, couleur=PALETTE["trait"], ancre="middle"):
        self.el.append(f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{taille}" '
                       f'font-weight="{poids}" fill="{couleur}" text-anchor="{ancre}">{t}</text>')

    def cote(self, x1, y1, x2, y2, label, couleur=PALETTE["accent"]):
        """Ligne de cote avec flèches aux deux bouts et label centré."""
        self.el.append(
            f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{couleur}" stroke-width="5" '
            f'marker-start="url(#fleche)" marker-end="url(#fleche)"/>')
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        self.el.append(f'<rect x="{mx-70}" y="{my-22}" width="140" height="40" rx="20" fill="{PALETTE["blanc"]}" '
                       f'stroke="{couleur}" stroke-width="3"/>')
        self.texte(mx, my + 9, label, taille=24, poids=700, couleur=couleur)

    def pastille(self, x, y, n):
        self.el.append(f'<circle cx="{x}" cy="{y}" r="22" fill="{PALETTE["trait"]}"/>')
        self.texte(x, y + 9, str(n), taille=24, poids=800, couleur=PALETTE["blanc"])

    def svg(self):
        defs = (f'<defs><marker id="fleche" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" '
                f'markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" '
                f'fill="{PALETTE["accent"]}"/></marker></defs>')
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" '
                f'width="{self.w}" height="{self.h}">{defs}' + "".join(self.el) + "</svg>")

    def enregistrer(self, chemin):
        Path(chemin).parent.mkdir(parents=True, exist_ok=True)
        Path(chemin).write_text(self.svg(), encoding="utf-8")
        return chemin
