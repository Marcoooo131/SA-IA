"""Le plan sur papier : A4 couché, à une échelle normale, avec légende et cartouche. À imprimer sans réduction pour mesurer dessus."""
from __future__ import annotations

import io

from .dessin import COULEURS, Dessin, Resultat
from .feuille import INK, LINE, MUTED, SOFT, Feuille
from .plan import FAMILLES, MURS, legende

SIDE = 72.0   # colonne de légende, en mm


def _rgb(c: str) -> tuple[int, int, int]:
    return int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)


def _draw(p: Feuille, d: Dessin, ox: float, oy: float) -> None:
    for op in d.ops:
        if op[0] == "text":
            _, x, y, s, size, c, anchor, bold, turn, mono = op
            p.set_font("Mono" if mono else "Inter", "B" if bold else "", size / 0.3528)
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
            if c:
                p.set_draw_color(*_rgb(c))
                p.set_line_width(w)
            if fill:
                p.set_fill_color(*_rgb(fill))
            p.polyline([(ox + x, oy + y) for x, y in pts], style="F" if c is None else "DF" if fill else "D", polygon=close)
    p.set_dash_pattern()


def _head(p: Feuille, titre: str, sub: str) -> None:
    p.add_page()
    p.set_xy(p.l_margin, 11)
    p.style(13, True)
    p.cell(150, 6, titre[:70])
    p.set_xy(p.l_margin, 17.5)
    p.style(8.5, color=MUTED)
    p.cell(150, 4.5, sub)


def _panel(p: Feuille, titre: str, who: tuple) -> float:
    """La colonne de droite, avec le cartouche. Rend son abscisse."""
    x = p.w - p.r_margin - SIDE
    p.set_fill_color(*SOFT)
    p.rect(x, 11, SIDE, p.h - 31, style="F", round_corners=True, corner_radius=2)
    p.set_xy(x + 4, 14)
    for name, v in who:
        p.set_x(x + 4)
        p.style(7, color=MUTED)
        p.cell(18, 4.2, name)
        p.style(8, True)
        p.cell(SIDE - 26, 4.2, v[:32], new_x="LMARGIN", new_y="NEXT")
    p.ln(1)
    return x


def _rows(p: Feuille, x: float, rows: list[dict], start: int) -> int:
    """Écrit la légende à partir de la ligne `start` et rend la première qui ne tient pas : elle passe à la feuille suivante, jamais à la trappe."""
    family, bottom = "", p.h - 25
    for i in range(start, len(rows)):
        r = rows[i]
        point, code = r["famille"] not in ("meuble", "ouverture"), _rgb(COULEURS[r["famille"]])
        text = f"{r['nom']} ({r['court']})" if point else ", ".join(x for x in (r["nom"], r["taille"], r["court"] if r["famille"] == "ouverture" else "") if x)   # les positions se lisent sur le dessin, comme dans le guide
        p.style(7.4)
        lines = p.multi_cell(SIDE - 16, 3.4, text, dry_run=True, output="LINES")
        if p.get_y() + (6.5 if r["famille"] != family else 0) + 3.4 * len(lines) > bottom:
            return i
        if r["famille"] != family:
            family = r["famille"]
            p.ln(1.6)
            p.set_x(x + 4)
            p.set_font("Mono", "B", 7.4)
            p.set_text_color(*code)
            p.cell(SIDE - 8, 4, FAMILLES[family].upper(), new_x="LMARGIN", new_y="NEXT")
        p.set_xy(x + 4, p.get_y())
        p.style(8, True, code if point else INK)
        p.cell(8, 3.4, r["code"])
        p.style(7.4, color=INK)
        p.multi_cell(SIDE - 16, 3.4, text, align="L", new_x="LEFT", new_y="NEXT")
        p.ln(1.1)
    return len(rows)


def render(res: Resultat, *, titre: str, client: str, societe: str, jour: str, note: str = "", photo: bytes | None = None) -> bytes:
    p = Feuille("L", foot=f"{societe} · {titre}")
    p.set_title(titre)
    p.set_author(societe)
    p.set_auto_page_break(False)
    who = (("Client", client or "Non précisé"), ("Entreprise", societe), ("Date", jour))
    for i, d in enumerate(res.vues):
        top = d.nom == "Vue de dessus"
        _head(p, titre, f"{d.nom} · Échelle 1:{d.echelle} sur A4 · Cotes en millimètres" + ("" if top else " · Hauteurs depuis le sol fini"))
        area_w, area_h = p.epw - SIDE - 6, p.h - 25 - 19
        _draw(p, d, p.l_margin + (area_w - d.w) / 2, 25 + max(0, (area_h - d.h) / 2))
        x = _panel(p, titre, who)
        rows = legende([s for s in res.poses if (s.mur == "sol" or not s.point if top else d.nom.endswith(MURS[s.mur].lower()))])
        said = [*(["≈ : dimension courante, à vérifier sur place."] if any("≈" in r["taille"] for r in rows) else []),
                *(["Emplacements indicatifs, à valider par l'électricien et le plombier."] if any(s.i is None and (s.mur == "sol" or not top) for s in res.poses if top or d.nom.endswith(MURS[s.mur].lower())) else []),
                *(["Les autres lettres renvoient aux vues de face."] if top and any(s.point and s.mur != "sol" for s in res.poses) else []), *([note] if note and i == 0 else [])]
        at = _rows(p, x, rows, 0)
        while at < len(rows):
            _head(p, titre, f"{d.nom} · Suite de la légende")
            x = _panel(p, titre, who)
            at = _rows(p, x, rows, at)
        if said:
            text = "\n".join(said)[:700]
            p.style(7.2, color=MUTED)
            tall = 3.4 * len(p.multi_cell(SIDE - 8, 3.4, text, dry_run=True, output="LINES")) + 4
            if p.get_y() + tall > p.h - 22:
                _head(p, titre, f"{d.nom} · Notes")
                x = _panel(p, titre, who)
            p.set_draw_color(*LINE)
            p.set_line_width(0.2)
            p.line(x + 4, p.get_y() + 1, x + SIDE - 4, p.get_y() + 1)
            p.set_xy(x + 4, p.get_y() + 2.6)
            p.style(7.2, color=MUTED)
            p.multi_cell(SIDE - 8, 3.4, text, align="L")
    if photo:
        _head(p, titre, "Photo du lieu")
        p.image(io.BytesIO(photo), x=p.l_margin, y=25, w=p.epw, h=p.h - 46, keep_aspect_ratio=True)
    return bytes(p.output())
