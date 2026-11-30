"""Petite bibliothèque SVG maison pour les schémas du livre (aucune dépendance externe).

Style (charte, maquette/CHARTE.md) : traits épais, formes simples, palette limitée,
labels en français, cotes en IBM Plex Mono, textes en Source Sans 3.
Les polices sont dans maquette/fonts/ ; le PDF les applique car build_pdf.py insère
les SVG directement dans la page.
"""
from pathlib import Path

PALETTE = {
    "trait": "#1E2528",      # encre
    "accent": "#D2603A",     # terracotta : cotes, flèches importantes
    "aide": "#2E6E7E",       # bleu canard : repères secondaires
    "aide_clair": "#D5E6EA",
    "accent_clair": "#F4D3C6",
    "fond": "#F3EEE6",       # sable : surfaces
    "gris": "#6B7477",
    "blanc": "#FFFFFF",
}
FONT = "'Source Sans 3', 'DejaVu Sans', sans-serif"
MONO = "'IBM Plex Mono', 'DejaVu Sans Mono', monospace"
TITRE = "'Bricolage Grotesque', 'DejaVu Sans', sans-serif"


class Schema:
    def __init__(self, largeur, hauteur, nom="s"):
        """`nom` préfixe les identifiants internes : obligatoire et unique quand
        plusieurs schémas sont insérés dans la même page HTML."""
        self.w, self.h = largeur, hauteur
        self.nom = nom
        self.el = []

    # --- formes -------------------------------------------------------------
    def rect(self, x, y, w, h, fill=PALETTE["fond"], stroke=PALETTE["trait"], sw=6, rx=4, tirets=False):
        d = ' stroke-dasharray="14 10"' if tirets else ""
        self.el.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" '
                       f'fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def ligne(self, x1, y1, x2, y2, stroke=PALETTE["trait"], sw=6, tirets=False, fleche=False):
        d = ' stroke-dasharray="14 10"' if tirets else ""
        m = f' marker-end="url(#{self.nom}-fleche-aide)"' if fleche else ""
        self.el.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" '
                       f'stroke-width="{sw}" stroke-linecap="round"{d}{m}/>')

    def chemin(self, d, fill="none", stroke=PALETTE["trait"], sw=6):
        self.el.append(f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" '
                       f'stroke-linejoin="round" stroke-linecap="round"/>')

    def cercle(self, x, y, r, fill=PALETTE["blanc"], stroke=PALETTE["trait"], sw=5):
        self.el.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')

    def hachures(self, x, y, w, h, pas=22, stroke=PALETTE["gris"], sw=2):
        """Hachures diagonales (mur coupé, maçonnerie), découpées au rectangle."""
        cid = f"{self.nom}-clip{len(self.el)}"
        traits = "".join(f'<line x1="{x + i}" y1="{y + h}" x2="{x + i + h}" y2="{y}"/>'
                         for i in range(-h, w + pas, pas))
        self.el.append(f'<clipPath id="{cid}"><rect x="{x}" y="{y}" width="{w}" height="{h}"/></clipPath>'
                       f'<g clip-path="url(#{cid})" stroke="{stroke}" stroke-width="{sw}">{traits}</g>')

    # --- textes -------------------------------------------------------------
    def texte(self, x, y, t, taille=26, poids=600, couleur=PALETTE["trait"], ancre="middle", police=FONT):
        self.el.append(f'<text x="{x}" y="{y}" font-family="{police}" font-size="{taille}" '
                       f'font-weight="{poids}" fill="{couleur}" text-anchor="{ancre}">{t}</text>')

    def cote(self, x1, y1, x2, y2, label, couleur=PALETTE["accent"], taille=24):
        """Ligne de cote avec flèches aux deux bouts et label centré dans une pastille."""
        self.el.append(
            f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{couleur}" stroke-width="5" '
            f'marker-start="url(#{self.nom}-fleche)" marker-end="url(#{self.nom}-fleche)"/>')
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        lw = max(110, len(label) * taille * 0.62 + 30)
        self.el.append(f'<rect x="{mx - lw / 2}" y="{my - 21}" width="{lw}" height="40" rx="20" '
                       f'fill="{PALETTE["blanc"]}" stroke="{couleur}" stroke-width="3"/>')
        self.texte(mx, my + 8, label, taille=taille, poids=600, couleur=couleur, police=MONO)

    def pastille(self, x, y, n, fond=PALETTE["trait"]):
        self.el.append(f'<circle cx="{x}" cy="{y}" r="22" fill="{fond}"/>')
        self.texte(x, y + 9, str(n), taille=24, poids=700, couleur=PALETTE["blanc"])

    def etiquette(self, x, y, t, couleur=PALETTE["aide"], ancre="start", taille=17):
        """Petit texte de repère en capitales (vue, orientation, échelle)."""
        self.texte(x, y, t.upper(), taille=taille, poids=600, couleur=couleur, ancre=ancre, police=MONO)

    # --- sortie -------------------------------------------------------------
    def svg(self):
        defs = ('<defs>'
                f'<marker id="{self.nom}-fleche" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" '
                f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{PALETTE["accent"]}"/></marker>'
                f'<marker id="{self.nom}-fleche-aide" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" '
                f'orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{PALETTE["aide"]}"/></marker>'
                '</defs>')
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" '
                f'width="{self.w}" height="{self.h}">{defs}' + "".join(self.el) + "</svg>")

    def enregistrer(self, chemin):
        Path(chemin).parent.mkdir(parents=True, exist_ok=True)
        Path(chemin).write_text(self.svg(), encoding="utf-8")
        return chemin
