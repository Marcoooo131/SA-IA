"""Le plan sur papier : A4 couché, à une échelle normale, avec légende et cartouche. À imprimer sans réduction pour mesurer dessus."""
from __future__ import annotations

import io

from .feuille import INK, LINE, MUTED, SIGNAL, SOFT, Feuille
from .plan import Dessin, Resultat, legende


def _rgb(c: str) -> tuple[int, int, int]:
    return int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)


def _draw(p: Feuille, d: Dessin, ox: float, oy: float) -> None:
    for op in d.ops:
        if op[0] == "text":
            _, x, y, s, size, c, anchor, bold, turn = op
            p.set_font("Inter", "B" if bold else "", size / 0.3528)
            p.set_text_color(*_rgb(c))
            w = p.get_string_width(s)
            dx = {"middle": -w / 2, "end": -w, "start": 0}[anchor]
            if turn:
                with p.rotation(90, ox + x, oy + y):
                    p.text(ox + x + dx, oy + y + size * 0.36, s)
            else:
                p.text(ox + x + dx, oy + y + size * 0.36, s)
            continue
        dash = op[7] if op[0] == "line" else op[5]
        p.set_dash_pattern(*((1.4, 1) if dash else (0, 0)))
        if op[0] == "line":
            _, x1, y1, x2, y2, w, c, _ = op
            p.set_draw_color(*_rgb(c))
            p.set_line_width(w)
            p.line(ox + x1, oy + y1, ox + x2, oy + y2)
        else:
            _, pts, w, c, fill, _, close = op
            p.set_draw_color(*_rgb(c))
            p.set_line_width(w)
            if fill:
                p.set_fill_color(*_rgb(fill))
            p.polyline([(ox + x, oy + y) for x, y in pts], style="DF" if fill else "D", polygon=close)
    p.set_dash_pattern()


def render(res: Resultat, *, titre: str, client: str, societe: str, jour: str, note: str = "", photo: bytes | None = None) -> bytes:
    p = Feuille("L", foot=f"{societe} · {titre}")
    p.set_title(titre)
    p.set_author(societe)
    p.set_auto_page_break(False)
    side = 72.0   # colonne de légende
    rows = [legende(s) for s in res.poses]
    for i, d in enumerate(res.vues):
        p.add_page()
        p.set_xy(p.l_margin, 11)
        p.style(13, True)
        p.cell(150, 6, titre[:70])
        p.set_xy(p.l_margin, 17.5)
        p.style(8.5, color=MUTED)
        p.cell(150, 4.5, f"{d.nom} · Échelle 1:{d.echelle} sur A4 · Cotes en centimètres")
        area_w, area_h = p.epw - side - 6, p.h - 26 - 20
        _draw(p, d, p.l_margin + (area_w - d.w) / 2, 26 + max(0, (area_h - d.h) / 2))
        x = p.w - p.r_margin - side
        p.set_fill_color(*SOFT)
        p.rect(x, 11, side, p.h - 31, style="F", round_corners=True, corner_radius=2)
        p.set_xy(x + 4, 14)
        for name, v in (("Client", client or "Non précisé"), ("Entreprise", societe), ("Date", jour)):
            p.set_x(x + 4)
            p.style(7, color=MUTED)
            p.cell(18, 4.4, name)
            p.style(8, True)
            p.cell(side - 26, 4.4, v[:32], new_x="LMARGIN", new_y="NEXT")
        p.ln(2)
        here = {s.n for s in res.poses if d.nom == "Plan de dessus" or d.nom.lower().endswith(_wall(s.mur))}
        for r in rows:
            if r["n"] not in here or p.get_y() > p.h - 48:
                continue
            y = p.get_y()
            p.set_xy(x + 4, y)
            p.style(8.5, True, SIGNAL)
            p.cell(6, 4.2, str(r["n"]))
            p.style(8.5, True, INK)
            p.cell(side - 14, 4.2, r["nom"][:34])
            p.set_xy(x + 10, y + 4.2)
            p.style(7.3, color=MUTED)
            p.multi_cell(side - 13, 3.5, f"{r['taille']}\n{r['place']}", align="L", new_x="LEFT", new_y="NEXT")
            p.ln(1.4)
        said = [*(["≈ : dimension courante, à vérifier sur place."] if any(r["a_verifier"] and r["n"] in here for r in rows) else []), *([note] if note and i == 0 else [])]
        if said:
            p.set_draw_color(*LINE)
            p.line(x + 4, p.get_y() + 0.5, x + side - 4, p.get_y() + 0.5)
            p.set_xy(x + 4, p.get_y() + 2.5)
            p.style(7.3, color=MUTED)
            p.multi_cell(side - 8, 3.5, "\n".join(said)[:420], align="L")
    if photo:
        p.add_page()
        p.set_xy(p.l_margin, 11)
        p.style(13, True)
        p.cell(150, 6, "Photo du lieu")
        p.image(io.BytesIO(photo), x=p.l_margin, y=22, w=p.epw, h=p.h - 44, keep_aspect_ratio=True)
    return bytes(p.output())


def _wall(mur: str) -> str:
    from .plan import MURS
    return MURS[mur].lower()
