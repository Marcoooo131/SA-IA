"""La feuille A4 commune aux devis et aux plans : polices, en-tête, pied de page."""
from __future__ import annotations

from pathlib import Path

from fpdf import FPDF

FONTS = Path(__file__).parent / "fonts"
INK, MUTED, LINE, SIGNAL, SOFT = (24, 24, 27), (105, 105, 112), (221, 221, 226), (214, 104, 14), (247, 246, 243)


class Feuille(FPDF):
    def __init__(self, orientation: str = "P", foot: str = ""):
        super().__init__(orientation=orientation, unit="mm", format="A4")
        self.foot = foot
        self.add_font("Inter", "", FONTS / "Inter-Regular.ttf")
        self.add_font("Inter", "B", FONTS / "Inter-SemiBold.ttf")
        self.add_font("Mono", "", FONTS / "IBMPlexMono-Regular.ttf")
        self.add_font("Mono", "B", FONTS / "IBMPlexMono-SemiBold.ttf")
        self.set_margins(16, 16, 16)
        self.set_auto_page_break(True, 20)
        self.set_creator("Veanio")

    def style(self, size: float = 9, bold: bool = False, color: tuple = INK) -> None:
        self.set_font("Inter", "B" if bold else "", size)
        self.set_text_color(*color)

    def footer(self) -> None:
        self.set_y(-14)
        self.set_draw_color(*LINE)
        self.set_line_width(0.2)
        self.line(self.l_margin, self.get_y(), self.w - self.r_margin, self.get_y())
        self.style(7, color=MUTED)
        self.set_y(-12)
        self.cell(self.epw - 24, 4, self.foot[:170])
        self.cell(24, 4, f"Page {self.page_no()} sur {{nb}}", align="R")

    def para(self, text: str, size: float = 8.5, *, bold: bool = False, color: tuple = INK, w: float = 0, gap: float = 1, align: str = "L", lead: float = 0.47) -> None:
        self.style(size, bold, color)
        self.multi_cell(w or self.epw, size * lead, text, align=align, new_x="LMARGIN", new_y="NEXT")
        self.ln(gap)
