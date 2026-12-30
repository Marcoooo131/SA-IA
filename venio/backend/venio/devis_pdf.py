"""Le devis en PDF : ce que le client reçoit. Aucun calcul ici, seulement ce que `modules.devis` a compté."""
from __future__ import annotations

from datetime import date
from decimal import Decimal

from .feuille import INK, LINE, MUTED, SIGNAL, SOFT, Feuille
from .metre import UNITS, fr

# Travaux dans un logement ancien : le client certifie par écrit qu'il a droit au taux réduit (mention portée sur le devis depuis février 2025, à la place des attestations).
REDUCED = ("TVA à taux réduit : en signant ce devis, le client certifie que les travaux concernent un logement achevé depuis plus de deux ans, affecté à l'habitation, "
           "et qu'ils ne reviennent pas, sur deux ans, à produire un immeuble neuf ni à agrandir la surface de plancher de plus de 10 %.")
ENERGY = " Pour les lignes à 5,5 %, il certifie aussi qu'il s'agit de travaux de rénovation énergétique qui y ouvrent droit."


def _eur(c: int) -> str:
    return f"{fr(Decimal(c) / 100)} €"


def _day(v: str | None) -> str:
    return date.fromisoformat(v[:10]).strftime("%d/%m/%Y") if v else ""


def _qty(v: str) -> str:
    d = Decimal(v)
    return fr(d, 0) if d == d.to_integral_value() else fr(d)


def _rate(v: str) -> str:
    return f"{fr(Decimal(v), 1 if Decimal(v) % 1 else 0)} %"


def render(q: dict, c) -> bytes:
    free = c.regime == "franchise"
    who = " · ".join(x for x in (c.nom, c.statut, f"SIRET {c.siret}" if c.siret else "", f"TVA {c.tva}" if c.tva and not free else "") if x)
    p = Feuille(foot=who)
    p.set_title(f"Devis {q['number']}")
    p.set_author(c.nom)
    p.add_page()
    draft, half = q["status"] == "brouillon", p.epw / 2

    # ---- entreprise à gauche, numéro à droite
    top = p.get_y()
    p.para(c.nom, 15, bold=True, w=half + 14, gap=1)
    for x in (c.statut, c.adresse, " · ".join(v for v in (c.telephone, c.email) if v), f"SIRET {c.siret}" if c.siret else "", f"N° de TVA {c.tva}" if c.tva and not free else ""):
        if x:
            p.para(x, 8.5, color=MUTED, w=half + 6, gap=0.3)
    left = p.get_y()
    p.set_xy(p.w - p.r_margin - 64, top)
    p.style(9, True, SIGNAL)
    p.cell(64, 5, "DEVIS · BROUILLON" if draft else "DEVIS", align="R")
    p.set_xy(p.w - p.r_margin - 64, top + 5)
    p.style(15, True)
    p.cell(64, 7, q["number"], align="R")
    for i, x in enumerate((f"Établi le {_day(q['created_at'])}", f"Valable jusqu'au {_day(q['valid_until'])}")):
        p.set_xy(p.w - p.r_margin - 64, top + 13 + i * 4.4)
        p.style(8.5, color=MUTED)
        p.cell(64, 4.4, x, align="R")
    p.set_y(max(left, top + 24) + 4)

    # ---- client et chantier
    y = p.get_y()
    blocks = [("Client", [q["client_name"] or "À compléter", q["client_address"]]), ("Lieu des travaux", [q["site_address"] or q["client_address"] or "À compléter"])]
    ends = []
    for i, (name, rows) in enumerate(blocks):
        x = p.l_margin + i * (half + 2)
        p.set_xy(x, y)
        p.style(7.5, True, MUTED)
        p.cell(half - 2, 4, name)
        p.set_xy(x, y + 4.6)
        for k, r in enumerate(v for v in rows if v):
            p.set_x(x)
            p.style(9.5 if k == 0 else 8.5, k == 0 and i == 0)
            p.multi_cell(half - 4, 4.5, r, align="L", new_x="LEFT", new_y="NEXT")
        ends.append(p.get_y())
    p.set_y(max(ends) + 6)
    p.para(q["title"], 12.5, bold=True, gap=1.5)
    for r in q["rooms"]:
        if r.get("longueur") or r.get("surface"):
            size = " × ".join(fr(Decimal(v) / 100) for v in (r.get("longueur"), r.get("largeur"), r.get("hauteur")) if v)
            size = f"{size} m" if size else f"{fr(Decimal(r['surface']) / 10_000)} m²"
            holes = ", ".join(f"{o['nombre']} {'porte' if o['genre'] == 'porte' else 'fenêtre'}{'s' if o['nombre'] > 1 else ''} {o['largeur']} × {o['hauteur']} cm" for o in r.get("ouvertures", []))
            p.para(f"{r.get('nom') or ('Mur' if r.get('seul') else 'Pièce')} : {size}{f' ; {holes}' if holes else ''}", 8.5, color=MUTED, gap=0.3)
    p.ln(2.5)

    # ---- lignes
    cols = [(0.0, "Désignation", "L"), (18, "Quantité", "R"), (15, "Unité", "L"), (24, "Prix unit. HT", "R"), *([] if free else [(14, "TVA", "R")]), (26, "Total" if free else "Total HT", "R")]
    if free:
        cols[3] = (24, "Prix unitaire", "R")
    first = p.epw - sum(w for w, _, _ in cols)
    cols[0] = (first, *cols[0][1:])

    def head() -> None:
        p.set_fill_color(*INK)
        p.style(7.5, True, (255, 255, 255))
        for w, name, al in cols:
            p.cell(w, 7, f" {name} ", align=al, fill=True)
        p.ln(8)

    head()
    for x in q["lines"]:
        p.style(9)
        rows = p.multi_cell(first - 2, 4.4, x["label"], dry_run=True, output="LINES")
        tall = len(rows) * 4.4 + (3.6 if x["calc"] else 0) + 2.4
        if p.get_y() + tall > p.h - 22:
            p.add_page()
            head()
        y = p.get_y()
        p.multi_cell(first - 2, 4.4, x["label"], align="L", new_x="LMARGIN", new_y="NEXT")
        if x["calc"]:
            p.style(7, color=MUTED)
            p.cell(first - 2, 3.4, x["calc"][:95])
        p.set_xy(p.l_margin + first, y)
        p.style(9)
        for (w, _, al), v in zip(cols[1:], [_qty(x["qty"]), " " + UNITS[x["unit"]], _eur(x["price_cents"]), *([] if free else [_rate(x["vat"])]), _eur(x["total_cents"])], strict=True):
            p.cell(w, 4.4, v, align=al)
        p.set_y(y + tall)
        p.set_draw_color(*LINE)
        p.set_line_width(0.2)
        p.line(p.l_margin, p.get_y() - 1, p.w - p.r_margin, p.get_y() - 1)
        p.ln(0.8)

    # ---- totaux
    t, rows = q["totals"], []
    if t["discount"]:
        rows += [("Total avant remise", _eur(t["gross"])), (f"Remise de {_rate(str(q['discount_pct']))}", f"− {_eur(t['discount'])}")]
    if not free:
        rows += [("Total HT", _eur(t["ht"])), *((f"TVA {_rate(r['rate'])} sur {_eur(r['base'])}", _eur(r["vat"])) for r in t["rates"])]
    if p.get_y() + len(rows) * 5.4 + 64 > p.h - 20:
        p.add_page()
    p.ln(2)
    x0, w = p.w - p.r_margin - 84, 84
    for name, v in rows:
        p.set_x(x0)
        p.style(9, color=MUTED)
        p.cell(w - 32, 5.4, name)
        p.style(9)
        p.cell(32, 5.4, v, align="R", new_x="LMARGIN", new_y="NEXT")
    p.set_xy(x0, p.get_y() + 1)
    p.set_fill_color(*SOFT)
    p.style(11.5, True)
    p.cell(w - 36, 10, "  Total à payer" if free else "  Total TTC", fill=True)
    p.cell(36, 10, f"{_eur(t['ttc'])} ", align="R", fill=True, new_x="LMARGIN", new_y="NEXT")
    p.ln(5)

    # ---- mentions
    rates = {r["rate"] for r in t["rates"]}
    says = ["TVA non applicable, article 293 B du Code général des impôts." if free else "",
            REDUCED + (ENERGY if "5.5" in rates else "") if not free and rates & {"10", "5.5"} else "",
            f"{'Devis gratuit. ' if c.gratuit else ''}Offre valable jusqu'au {_day(q['valid_until'])}.",
            f"Acompte de {c.acompte} % à la signature, soit {_eur(int((Decimal(t['ttc']) * c.acompte / 100).to_integral_value()))}." if c.acompte else "",
            f"Assurance professionnelle : {c.assurance}" if c.assurance else "", c.conditions, q["notes"]]
    for s in filter(None, says):
        p.para(s, 8, color=MUTED, gap=1)
    if draft and q["missing"]:
        p.para(f"Brouillon. Avant de le donner au client, il manque : {', '.join(q['missing'])}.", 8.5, bold=True, color=SIGNAL, gap=1)

    # ---- signature
    if p.get_y() + 34 > p.h - 20:
        p.add_page()
    p.ln(2)
    y = p.get_y()
    p.set_draw_color(*LINE)
    p.set_line_width(0.3)
    for i, name in enumerate((c.nom, "Le client : date, « Bon pour accord » et signature")):
        x = p.l_margin + i * (half + 2)
        p.rect(x, y, half - 2, 30, round_corners=True, corner_radius=2)
        p.set_xy(x + 3, y + 2.5)
        p.style(8, True)
        p.cell(half - 8, 4, name[:60])
    return bytes(p.output())
