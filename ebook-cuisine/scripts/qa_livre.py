"""Contrôles automatiques du PDF du livre : pages presque vides, balises restées, liens internes.
Usage : python3 scripts/qa_livre.py export/pdf/ma-cuisine-de-a-a-z.pdf"""
import re
import subprocess
import sys
from pathlib import Path

pdf = sys.argv[1]
texte = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout
pages = texte.split("\f")
print("Pages presque vides (≤ 8 lignes de texte, hors en-têtes) :")
for i, t in enumerate(pages, 1):
    lignes = [l for l in t.splitlines() if l.strip()]
    if 0 < len(lignes) <= 10 and "Imprimer en A4" not in t and not re.search(r"DANS CETTE PARTIE|DANS CE CHAPITRE", t, re.I):
        print(f"  p.{i} : {len(lignes)} lignes | " + " / ".join(l.strip()[:40] for l in lignes[1:4]))
print("Balises restées :", re.findall(r"\[\[[^\]]*\]\]|\{\{[^}]*\}\}|^:::.*$|\*\*", texte, re.M)[:10] or "aucune")
html = Path(pdf).with_suffix(".html")
html = Path(str(html).replace("/pdf/", "/"))
if html.exists():
    h = html.read_text(encoding="utf-8")
    ids = set(re.findall(r'id="([^"]+)"', h))
    liens = set(re.findall(r'href="#([^"]+)"', h))
    print(f"Liens internes : {len(liens)}, cassés : {sorted(liens - ids) or 'aucun'}")
    print("Liens externes :", len(set(re.findall(r'href="(https?://[^"]+)"', h))))
