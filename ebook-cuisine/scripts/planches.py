"""Planches contact d'un PDF pour la relecture visuelle : python3 scripts/planches.py fichier.pdf dossier [dpi]"""
import glob
import pathlib
import subprocess
import sys

from PIL import Image, ImageDraw

pdf, out = sys.argv[1], pathlib.Path(sys.argv[2])
dpi = sys.argv[3] if len(sys.argv) > 3 else "22"
out.mkdir(parents=True, exist_ok=True)
for f in out.glob("*.png"):
    f.unlink()
subprocess.run(["pdftoppm", "-r", dpi, "-jpeg", pdf, str(out / "p")], check=True)
fs = sorted(glob.glob(str(out / "p-*.jpg")))
for k in range(0, len(fs), 40):
    ims = [Image.open(f) for f in fs[k:k + 40]]
    w, h = ims[0].size
    planche = Image.new("RGB", (w * 10, (h + 12) * 4), "white")
    d = ImageDraw.Draw(planche)
    for i, im in enumerate(ims):
        x, y = (i % 10) * w, (i // 10) * (h + 12)
        planche.paste(im, (x, y + 12))
        d.text((x + 2, y), str(k + i + 1), fill="black")
    planche.save(out / f"planche-{k // 40 + 1:02d}.png")
for f in fs:
    pathlib.Path(f).unlink()
print(len(fs), "pages")
