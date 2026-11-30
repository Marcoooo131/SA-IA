"""Assemble des chapitres Markdown en un PDF A4.

Usage :
    python3 scripts/build_pdf.py <sortie.pdf> <chapitre1.md> [chapitre2.md ...]

Chaîne : Markdown -> HTML (gabarit Jinja2 + CSS) -> PDF (Chrome sans fenêtre)
         -> aperçus PNG de chaque page (pdftoppm) pour le contrôle visuel.
Aucun package à installer : markdown, jinja2, Chrome et pdftoppm sont déjà présents.
"""
import re
import shutil
import subprocess
import sys
from pathlib import Path

import markdown
from jinja2 import Template

RACINE = Path(__file__).resolve().parents[1]
CHROME = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")


def inserer_svg(html):
    """Insère les schémas SVG dans la page (au lieu de <img>) pour qu'ils utilisent les polices du livre."""
    def rempl(m):
        f = RACINE / m.group(1)
        return f.read_text(encoding="utf-8") if f.exists() else m.group(0)
    return re.sub(r'<img[^>]*src="\.\./(illustrations/svg/[^"]+\.svg)"[^>]*/?>', rempl, html)


def construire(sortie: Path, chapitres: list[Path], titre="Ma cuisine de A à Z"):
    md = markdown.Markdown(extensions=["tables", "attr_list", "md_in_html", "toc"])
    contenu = "\n".join(md.reset().convert(c.read_text(encoding="utf-8")) for c in chapitres)
    css = (RACINE / "maquette/styles/livre.css").read_text(encoding="utf-8")
    gabarit = Template((RACINE / "maquette/gabarits/livre.html.j2").read_text(encoding="utf-8"))
    html = gabarit.render(titre=titre, css=css, contenu=contenu)
    html = inserer_svg(html)

    # le HTML est écrit à la racine pour que les chemins d'images relatifs fonctionnent
    html_path = RACINE / "export" / (sortie.stem + ".html")
    html_path.write_text(html.replace('src="../', f'src="{RACINE.as_uri()}/'), encoding="utf-8")

    sortie.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([CHROME, "--headless", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={sortie}", html_path.as_uri()],
                   check=True, capture_output=True)

    apercus = RACINE / "export/apercus" / sortie.stem
    apercus.mkdir(parents=True, exist_ok=True)
    subprocess.run(["pdftoppm", "-png", "-r", "70", str(sortie), str(apercus / "page")], check=True)
    print(f"PDF : {sortie}\nAperçus : {apercus}")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    construire(Path(sys.argv[1]).resolve(), [Path(p).resolve() for p in sys.argv[2:]])
