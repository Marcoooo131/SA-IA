"""Un classeur Excel, sans bibliothèque : écrire des feuilles, relire la première feuille d'un .xlsx ou un .csv.
Les textes sont écrits comme des textes : une cellule qui commence par « = » n'est jamais une formule."""
from __future__ import annotations

import csv
import io
import re
import zipfile
from datetime import date, datetime, time
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
MAX_XML = 60_000_000   # au-delà, un petit fichier piégé remplirait la mémoire du serveur une fois décompressé
STYLES = (f'<styleSheet xmlns="{NS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts>'
          '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
          '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders>'
          '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="20" applyNumberFormat="1"/>'
          '<xf numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>')


class Euros(float):
    """Un montant, montré avec son symbole."""


def _col(n: int) -> str:
    out = ""
    while n >= 0:
        out, n = chr(65 + n % 26) + out, n // 26 - 1
    return out


def _cell(ref: str, v, style: int = 0) -> str:
    if v is None or v == "":
        return ""
    if isinstance(v, bool):
        v = "oui" if v else "non"
    if isinstance(v, datetime):
        v = v.date()
    if isinstance(v, date):
        return f'<c r="{ref}" s="2"><v>{(v - date(1899, 12, 30)).days}</v></c>'
    if isinstance(v, time):
        return f'<c r="{ref}" s="3"><v>{(v.hour * 60 + v.minute) / 1440}</v></c>'
    if isinstance(v, Euros):
        return f'<c r="{ref}" s="4"><v>{float(v)}</v></c>'
    if isinstance(v, (int, float)):
        return f'<c r="{ref}"><v>{v}</v></c>'
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(v))[:32000]
    return f'<c r="{ref}" s="{style}" t="inlineStr"><is><t xml:space="preserve">{escape(text)}</t></is></c>'


def write(sheets: list[tuple[str, list[str], list[list]]]) -> bytes:
    """[(nom de la feuille, titres des colonnes, lignes)] vers les octets d'un .xlsx. La première ligne reste visible et filtre la feuille."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        n = range(1, len(sheets) + 1)
        z.writestr("[Content_Types].xml", HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                   '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                   + "".join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in n) + "</Types>")
        pack = "http://schemas.openxmlformats.org/package/2006/relationships"
        z.writestr("_rels/.rels", HEAD + f'<Relationships xmlns="{pack}"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("xl/workbook.xml", HEAD + f'<workbook xmlns="{NS}" xmlns:r="{REL}"><sheets>' + "".join(f'<sheet name="{escape(s[0])[:31]}" sheetId="{i}" r:id="rId{i}"/>' for i, s in zip(n, sheets)) + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", HEAD + f'<Relationships xmlns="{pack}">' + "".join(f'<Relationship Id="rId{i}" Type="{REL}/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in n)
                   + f'<Relationship Id="rId{len(sheets) + 1}" Type="{REL}/styles" Target="styles.xml"/></Relationships>')
        z.writestr("xl/styles.xml", HEAD + STYLES)
        for i, (_, titles, rows) in zip(n, sheets):
            wide = [min(48, max([len(t), *(len(str(r[k])) for r in rows[:200] if r[k] is not None)]) + 2) for k, t in enumerate(titles)]
            with z.open(f"xl/worksheets/sheet{i}.xml", "w") as f:
                f.write((HEAD + f'<worksheet xmlns="{NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'
                         + "".join(f'<col min="{k}" max="{k}" width="{w}" customWidth="1"/>' for k, w in enumerate(wide, 1)) + "</cols><sheetData>").encode())
                for y, row in enumerate([titles, *rows], 1):
                    f.write((f'<row r="{y}">' + "".join(_cell(f"{_col(x)}{y}", v, 1 if y == 1 else 0) for x, v in enumerate(row)) + "</row>").encode())
                f.write(f'</sheetData><autoFilter ref="A1:{_col(len(titles) - 1)}{len(rows) + 1}"/></worksheet>'.encode())
    return out.getvalue()


def _xml(z: zipfile.ZipFile, name: str) -> ET.Element | None:
    try:
        info = z.getinfo(name)
    except KeyError:
        return None
    if info.file_size > MAX_XML:
        raise ValueError("Ce fichier est trop grand. Coupez-le en plusieurs morceaux.")
    data = z.read(info)
    if b"<!DOCTYPE" in data[:2000] or b"<!ENTITY" in data[:2000]:
        raise ValueError("Ce fichier Excel n'est pas lisible.")
    return ET.fromstring(data)


def _read_xlsx(data: bytes) -> list[list[str]]:
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        q = f"{{{NS}}}"
        shared = _xml(z, "xl/sharedStrings.xml")
        words = ["".join(t.text or "" for t in si.iter(f"{q}t")) for si in shared.iter(f"{q}si")] if shared is not None else []
        book, links = _xml(z, "xl/workbook.xml"), _xml(z, "xl/_rels/workbook.xml.rels")
        first = book.find(f".//{q}sheet") if book is not None else None
        target = next((r.get("Target") for r in (links if links is not None else []) if first is not None and r.get("Id") == first.get(f"{{{REL}}}id")), "worksheets/sheet1.xml")
        sheet = _xml(z, target.lstrip("/") if target.startswith("/") else f"xl/{target}")
        if sheet is None:
            raise ValueError("Ce fichier Excel n'est pas lisible.")
        rows = []
        for row in sheet.iter(f"{q}row"):
            line: list[str] = []
            for c in row.iter(f"{q}c"):
                at = re.match(r"[A-Z]+", c.get("r") or "")
                x = 0
                for ch in at[0] if at else "":
                    x = x * 26 + ord(ch) - 64
                x = x - 1 if at else len(line)
                v, kind = c.find(f"{q}v"), c.get("t")
                text = "".join(t.text or "" for t in c.iter(f"{q}t")) if kind == "inlineStr" else (v.text or "") if v is not None else ""
                if kind == "s" and text:
                    text = words[int(text)] if int(text) < len(words) else ""
                elif kind is None and re.fullmatch(r"-?\d+\.0+|-?\d(?:\.\d+)?E\+?\d+", text):   # un numéro de téléphone gardé comme un nombre
                    text = str(int(float(text)))
                if x < 200:
                    line += [""] * (x + 1 - len(line))
                    line[x] = text.strip()
            rows.append(line)
        return rows


def read(name: str, data: bytes) -> list[list[str]]:
    """Les lignes d'un tableau envoyé par la personne : Excel (.xlsx) ou texte séparé par des points-virgules, des virgules ou des tabulations."""
    if data[:4] == b"PK\x03\x04":
        try:
            return _read_xlsx(data)
        except (zipfile.BadZipFile, ET.ParseError, KeyError) as exc:
            raise ValueError("Ce fichier Excel n'est pas lisible. Enregistrez-le de nouveau, ou choisissez le format CSV.") from exc
    if data[:4] == b"\xd0\xcf\x11\xe0" or name.lower().endswith((".xls", ".ods", ".numbers", ".pdf")):
        raise ValueError("Ce format n'est pas lu. Ouvrez votre tableau et enregistrez-le en .xlsx ou en .csv.")
    try:
        text = data.decode("utf-16") if data[:2] in (b"\xff\xfe", b"\xfe\xff") else data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1252", errors="replace")
    head = text.split("\n", 1)[0]
    sep = max(";,\t|", key=head.count)
    return [[c.strip() for c in row] for row in csv.reader(io.StringIO(text), delimiter=sep if head.count(sep) else ";")]
