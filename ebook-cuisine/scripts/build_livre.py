"""Construit le livre complet « Ma cuisine de A à Z » en PDF (Chrome), avec cadre photo sur chaque page.

Usage :
    python3 scripts/build_livre.py            # PDF écran (export/pdf/ma-cuisine-de-a-a-z.pdf)
    python3 scripts/build_livre.py --fiches   # PDF des 21 fiches seules

Chaîne (aucune installation) :
  1. manuscrit/partie-XX/chNN-*.md (+ sources recherche/sources-chapitres/) -> HTML
  2. Chrome imprime le texte : pages pleines (couverture, intercalaires, ouvertures) avec
     photo en fond CSS ; pages courantes sur fond transparent, en-têtes en marges @page.
  3. Chrome imprime un « cadre » par photo (photo + fenêtre blanche) ;
     qpdf --underlay le glisse sous chaque page courante de la partie.
  4. Deuxième passe : les numéros de page trouvés (pdftotext) sont écrits dans le sommaire.
  5. Aperçus PNG dans export/apercus/.
"""
import argparse
import datetime
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import markdown
import yaml

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE / "scripts"))
sys.path.insert(0, str(RACINE / "scripts" / "livre"))
import annexes_v2 as X  # noqa: E402
import composants as C  # noqa: E402
import dessins as D  # noqa: E402
from build_pdf import CHROME, inserer_svg  # noqa: E402

TITRE, SOUS_TITRE, VERSION = "Ma cuisine de A à Z", "Concevoir sa cuisine comme un cuisiniste", "3.0"

# partie : (titre, objectif, chapitres, photo, couleur foncée, couleur claire)
PARTIES = {
    1: ("Comprendre son projet", "Poser le cadre : comment travaille un cuisiniste, ce dont vous avez besoin, ce que vous pouvez dépenser.", range(1, 4), 1, "#7A5A3C", "#E9E4DC"),
    2: ("Mesurer et analyser sa pièce", "Relever la pièce au millimètre et repérer tout ce qui ne bougera pas.", range(4, 6), 2, "#A88B4E", "#F4F2EE"),
    3: ("Concevoir l'implantation", "Choisir la forme de la cuisine et organiser les zones autour de vos gestes.", range(6, 9), 5, "#6E7F5C", "#EFEBE3"),
    4: ("Les meubles et les dimensions", "Parler le langage des modules et remplir un mur sans perdre un centimètre.", range(9, 12), 7, "#6F665B", "#E7E3DC"),
    5: ("Électroménager et équipements", "Placer chaque appareil là où il fonctionne bien et se raccorde facilement.", range(12, 14), 8, "#7A4A2A", "#E6DDD2"),
    6: ("Matériaux et finitions", "Choisir caissons, façades, plans et crédence selon l'usage, le budget et l'entretien.", range(14, 19), 6, "#1F6B5C", "#E8DCCB"),
    7: ("Plans techniques et chantier", "Dessiner les plans, préparer les réseaux et organiser le chantier.", range(19, 23), 3, "#4E3324", "#E2D3B8"),
    8: ("Tutoriel de montage", "Monter et poser la cuisine, du carton aux réglages finaux.", range(23, 33), 4, "#3A3532", "#E6E1DA"),
    9: ("Entretien, réparation et durabilité", "Garder une cuisine belle et fonctionnelle pendant des années.", range(33, 36), 9, "#9A7B45", "#F2EFEA"),
    10: ("Cas pratiques", "Quatre projets complets, de la pièce vide à la cuisine finie.", range(36, 40), 10, "#8A5A36", "#EFE7DD"),
    11: ("Outils du lecteur", "Les fiches à remplir, le glossaire, les dimensions de référence et les sources.", [], 11, "#3E4448", "#E4E2DE"),
}
OUVERTURE = (1, "#7A5A3C", "#E9E4DC")  # photo et couleurs des pages d'ouverture
PARTIE_DE = {c: p for p, v in PARTIES.items() for c in v[2]}

ENCADRES = {  # type V2 -> (classe de la charte, pastille, titre)
    "conseil": ("conseil", "✓", "Conseil de cuisiniste"), "astuce": ("conseil", "✓", "Conseil de cuisiniste"),
    "erreur": ("erreur", "!", "Attention à cette erreur"), "attention": ("erreur", "!", "Attention"),
    "exemple": ("exemple", "€", "Exemple concret"), "retenir": ("retenir", "★", "À retenir"),
    "faire": ("faire", "✓", "À faire avant de continuer"), "savoir": ("technique", "§", "Ce que dit la technique"),
    "pro": ("pro", "⚠", "Faites appel à un professionnel si…"), "exercice": ("exercice", "✎", "Exercice pratique"),
}
ETIQUETTES = {"obligatoire": ("obligatoire", "Obligatoire"), "recommandé": ("recommande", "Recommandé"),
              "usage": ("usage", "Usage courant"), "notice": ("notice", "Selon notice"),
              "exemple": ("exemple", "Exemple"), "à vérifier": ("verifier", "À vérifier")}
TAILLES_FIG = {"implantation": 95, "implantation_mini": 72, "charniere_reglage": 85, "mise_a_niveau": 80, "rail_mural": 90,
               "decoupe_evier": 120, "joint_silicone": 90, "etape_caisson_mini": 62, "mesure_mur": 120, "familles": 150,
               "anatomie": 118, "facades": 140, "finitions_dessus": 150, "coupe_cotee": 125}


def label(n):
    return f"P{n - 35}" if n >= 36 else str(n)


def photo_uri(i):
    return (RACINE / f"illustrations/photos/photo-{i:02d}.jpg").as_uri()


# ---------------------------------------------------------------- Markdown -> HTML
def md(texte):
    return markdown.markdown(texte, extensions=["tables", "attr_list", "md_in_html"])


def encadre(kind, html):
    cls, ico, nom = ENCADRES[kind]
    return f'<div class="encadre e-{cls}"><span class="titre"><span class="pastille">{ico}</span>{nom}</span>{html}</div>'


def points(n, total=3):
    return '<span class="points">' + "●" * n + f'<span class="vide">{"●" * (total - n)}</span></span>'


def lire_chapitre(n):
    f = next((RACINE / "manuscrit").glob(f"partie-*/ch{n:02d}-*.md"))
    _, entete, corps = f.read_text(encoding="utf-8").split("---", 2)
    return yaml.safe_load(entete), corps


def sources_html(n):
    f = RACINE / "recherche/sources-chapitres" / f"ch{n:02d}.yaml"
    if not f.exists():
        return ""
    items = yaml.safe_load(f.read_text(encoding="utf-8")) or []
    lis = "".join(f'<li><a href="{s["url"]}">{s["titre"]}</a> — {s["pour"]}</li>' for s in items)
    return (f'<h2 class="h2-sources">Sources <span>· consultées en novembre 2026, registre complet : SOURCES.csv</span></h2>'
            f'<ol class="sources">{lis}</ol>')


def transformer(corps, n):
    def duo(m):
        nom, legende = (m.group(1).split("|") + [""])[:2]
        svg = getattr(D, nom)(largeur_mm=68)
        return (f'\n\n<div class="duo"><figure class="f-duo">{svg}<figcaption>{legende}</figcaption></figure>'
                f'<div class="duo-texte">{md(m.group(2).strip())}</div></div>\n\n')
    corps = re.sub(r"^::: duo (.+?)\n(.*?)\n:::\s*$", duo, corps, flags=re.S | re.M)
    corps = re.sub(r"^::: (\w+)\n(.*?)\n:::\s*$", lambda m: "\n\n" + encadre(m.group(1), md(m.group(2).strip())) + "\n\n",
                   corps, flags=re.S | re.M)

    def figure(m):
        nom, arg, legende = m.group(1), m.group(2), m.group(3) or ""
        f, larg = getattr(D, nom), TAILLES_FIG.get(nom, 140)
        svg = f(largeur_mm=larg) if arg is None else f(int(arg) if arg.isdigit() else arg, largeur_mm=larg)
        return f'\n\n<figure class="f-{nom}">{svg}<figcaption>{legende}</figcaption></figure>\n\n'
    corps = re.sub(r"\{\{fig:(\w+)(?::(\w+))?(?:\|(.*?))?\}\}", figure, corps)

    def galerie(m):
        cases = []
        for item in m.group(1).split(";"):
            nom, arg, leg = (item.strip().split("|") + ["", ""])[:3]
            f, larg = getattr(D, nom), TAILLES_FIG.get(nom + "_mini", 70)
            svg = f(int(arg) if arg.isdigit() else arg, largeur_mm=larg) if arg else f(largeur_mm=larg)
            cases.append(f'<td><figure class="mini">{svg}<figcaption>{leg}</figcaption></figure></td>')
        lignes = "".join("<tr>" + "".join(cases[i:i + 2]) + "</tr>" for i in range(0, len(cases), 2))
        return f'\n\n<table class="galerie">{lignes}</table>\n\n'
    corps = re.sub(r"\{\{galerie:(.*?)\}\}", galerie, corps)

    def bandeau(m):
        diff, duree, pers, outils = (m.group(1).split("|") + ["", "", "", ""])[:4]
        return (f'\n\n<div class="bandeau"><div><b>Difficulté</b>{points(int(diff))}</div><div><b>Durée</b>{duree}</div>'
                f'<div><b>Personnes</b>{pers}</div><div><b>Outils</b>{outils}</div></div>\n\n')
    corps = re.sub(r"\{\{bandeau:(.*?)\}\}", bandeau, corps)
    corps = re.sub(r"\{\{legende:(\w+)\}\}", lambda m: "\n\n" + C.legende_html(m.group(1)) + "\n\n", corps)
    corps = corps.replace("{{sources}}", "")
    corps = re.sub(r"\[\[(obligatoire|recommandé|usage|notice|exemple|à vérifier)\]\]",
                   lambda m: f'<span class="et et-{ETIQUETTES[m.group(1)][0]}">{ETIQUETTES[m.group(1)][1]}</span>', corps)
    html = md(corps)
    html = re.sub(r"<h2>(\d+\.\d+) (.*?)</h2>", r'<h2><span class="num">\1</span>\2</h2>', html)
    html = re.sub(r"<h2>((?:En résumé|Corrigé).*?)</h2>", r'<h2 class="h2-libre">\1</h2>', html)
    html = re.sub(r"<td>(●{1,3})</td>", lambda m: f"<td>{points(len(m.group(1)))}</td>", html)
    html = html.replace("<li>[ ] ", '<li class="case">☐ ')
    if n >= 36:
        html = re.sub(rf"(>){n}\.(\d+)", lambda m: f">P{n - 35}.{m.group(2)}", html)
    # le résumé, l'action de fin et la transition restent ensemble (pas de page presque vide)
    k = html.find('<h2 class="h2-libre">En résumé')
    if k >= 0:
        html = html[:k] + '<div class="fin-chapitre">' + html[k:] + "</div>"
    return html + sources_html(n)


# ---------------------------------------------------------------- pages pleines
def style_partie(p):
    _, _, _, ph, f, c = PARTIES[p]
    return f"--photo: url({photo_uri(ph)}); --p-fonce: {f}; --p-clair: {c};"


def ouverture_chapitre(meta):
    n, p = meta["numero"], PARTIE_DE[meta["numero"]]
    items = [x.split("|", 1) for x in meta["dans_ce_chapitre"]]
    if n >= 36:
        items = [(f"P{n - 35}." + a.split(".", 1)[1], b) for a, b in items]
    moitie = (len(items) + 1) // 2 if len(items) > 6 else len(items)
    cols = [items[:moitie], items[moitie:]]
    liste = "".join('<div class="col">' + "".join(f'<div><b>{a}</b>{b}</div>' for a, b in col) + "</div>" for col in cols if col)
    kicker = f"PARTIE {p} · " + (f"CAS PRATIQUE {label(n)}" if n >= 36 else f"CHAPITRE {n}")
    return f'''<section class="pleine ouv-chapitre" id="ch{n}" style="{style_partie(p)}">
<div class="fenetre">
<div class="kicker">{kicker}</div>
<div class="grand-num">{label(n) if n >= 36 else f"{n:02d}"}</div>
<h1>{meta["titre"]}</h1>
<div class="cote-deco"></div>
<p class="chapeau">{meta["chapeau"]}</p>
<div class="dans-ce-chapitre"><div class="t">Dans ce chapitre</div><div class="cols">{liste}</div></div>
<div class="infos"><div><b>Difficulté</b>{points(meta["difficulte"])}</div><div><b>Lecture</b>{meta["lecture"]}</div><div><b>Sur le chantier</b>{meta["chantier"]}</div></div>
</div></section>'''


def intercalaire(p, metas):
    titre, objectif, chs, *_ = PARTIES[p]
    if chs:
        lis = "".join(f"<div><b>{label(c) if c >= 36 else f'{c:02d}'}</b>{metas[c]['titre']}</div>" for c in chs)
    else:
        lis = ("<div><b>F1–F21</b>Fiches à remplir</div><div><b>—</b>Glossaire</div><div><b>—</b>Dimensions de référence</div>"
               "<div><b>—</b>Bibliographie et sources</div><div><b>—</b>Conclusion</div>")
    return (f'<section class="pleine intercalaire" id="partie{p}" style="{style_partie(p)}"><div class="inter-boite">'
            f'<div class="kicker">PARTIE {p} · DANS CETTE PARTIE</div><div class="grand-num">{p:02d}</div><h1>{titre}</h1>'
            f'<p>{objectif}</p><div class="inter-liste">{lis}</div></div></section>')


def couverture():
    svg = (RACINE / "illustrations/svg/couverture-elevation.svg").read_text(encoding="utf-8")
    return f'''<section class="pleine couverture" style="--photo: url({photo_uri(1)}); --p-fonce: #7A5A3C; --p-clair: #E9E4DC;">
<div class="badge">GUIDE PRATIQUE · ÉDITION 2026<b>Indépendant de toute marque</b></div>
<div class="fenetre"><div class="kicker">Concevoir · choisir · installer · entretenir</div>
<h1>Ma cuisine<br>de A à Z</h1><div class="az"><span class="a">A</span><span class="l"></span><span class="z">Z</span></div>
<div class="sous-titre">{SOUS_TITRE}</div>
<p class="resume">Mesurer, analyser, dessiner, chiffrer, puis monter et entretenir sa cuisine, avec la méthode d'un professionnel et des schémas simples.</p>
<div class="dessin">{svg}</div>
<div class="bas"><span>35 chapitres · 4 projets complets · 21 fiches à remplir</span><span class="mono">Version {VERSION} · {datetime.date.today():%m/%Y}</span></div>
</div></section>'''


# ---------------------------------------------------------------- pages d'ouverture (texte courant)
def presentation():
    e = encadre
    return f'''<section class="flux avant" id="presentation"><div class="kicker">OUVERTURE</div><h1>Présentation</h1><div class="cote-deco"></div>
<p class="chapeau">Un cuisiniste ne commence jamais par choisir des façades. Il écoute, il mesure, il repère ce qui ne bougera pas, puis il dessine. Ce livre vous apprend à faire de même, dans le même ordre.</p>
<h3>À qui s'adresse ce livre</h3>
<p>À toute personne qui refait sa cuisine et veut garder la main sur son projet : que vous posiez tout vous-même, que vous achetiez en kit ou que vous fassiez appel à un cuisiniste. Dans ce dernier cas, il vous donne le vocabulaire et les repères pour lire un plan, comparer des devis et poser les bonnes questions.</p>
<h3>Ce que vous saurez faire</h3>
<table><tr><th>Étape</th><th>Ce que vous produirez</th><th>Parties</th></tr>
<tr><td class="nom">Comprendre</td><td>Un cahier des charges et un budget réaliste</td><td class="cote">1</td></tr>
<tr><td class="nom">Mesurer</td><td>Un relevé coté de la pièce et de ses contraintes</td><td class="cote">2</td></tr>
<tr><td class="nom">Concevoir</td><td>Une implantation, une liste de modules et d'appareils</td><td class="cote">3 à 6</td></tr>
<tr><td class="nom">Dessiner</td><td>Un plan, des élévations, un plan des réseaux</td><td class="cote">7</td></tr>
<tr><td class="nom">Installer</td><td>Une cuisine montée, réglée et finie</td><td class="cote">8</td></tr>
<tr><td class="nom">Durer</td><td>Une routine d'entretien et un dossier SAV</td><td class="cote">9</td></tr></table>
<h3>Avertissement et limites</h3>
<p>Ce livre ne remplace ni les notices des fabricants, ni les normes, ni un professionnel qualifié. <b>L'électricité, le gaz, la structure (murs porteurs) et les matériaux dangereux (amiante, plomb) relèvent de professionnels</b> : le livre vous aide à préparer ces travaux, pas à les réaliser. Quand une règle est obligatoire, nous le disons et nous citons la source. Quand c'est une habitude du métier, nous le disons aussi. Prix et valeurs relevés en novembre 2026 : vérifiez-les au moment de votre projet. Ce guide est indépendant : il ne cite aucune marque de cuisine et n'imite aucun catalogue.</p>
{e("exemple", "<p>Le <b>projet fil rouge</b> est une cuisine familiale en L d'environ 3,20 × 2,40 m. On le retrouve d'un chapitre à l'autre, puis en entier au cas pratique P2.</p>")}
</section>'''


def mode_emploi():
    e = encadre
    et = lambda k, t: f'<span class="et et-{k}">{t}</span>'  # noqa: E731
    return f'''<section class="flux avant" id="mode-emploi"><div class="kicker">OUVERTURE</div><h1>Comment utiliser ce livre</h1><div class="cote-deco"></div>
<p class="chapeau">Chaque chapitre suit le même déroulé : objectifs, notions clés, méthode, exemples, erreurs à éviter, résumé, puis une action à faire avant de continuer.</p>
<h3>Trois parcours</h3>
<table><tr><th>Vous êtes…</th><th>Lisez en priorité</th></tr>
<tr><td class="nom">Débutant complet</td><td>Tout, dans l'ordre, en remplissant les fiches.</td></tr>
<tr><td class="nom">Cuisine déjà choisie</td><td>Chapitres 4, 10, 19 à 22, puis toute la partie 8.</td></tr>
<tr><td class="nom">Avec un cuisiniste</td><td>Parties 1 à 3, chapitres 9, 10 et 19, puis les cas pratiques.</td></tr></table>
<h3>Les sept encadrés</h3>
<div class="deux-col"><div>{e("conseil", "<p>Le réflexe d'un professionnel.</p>")}{e("erreur", "<p>Ce qui arrive souvent, et comment l'éviter.</p>")}{e("exemple", "<p>Un cas chiffré, souvent le projet fil rouge.</p>")}{e("retenir", "<p>L'essentiel du passage.</p>")}</div>
<div>{e("faire", "<p>L'action concrète qui clôt le chapitre.</p>")}{e("savoir", "<p>La norme, le DTU ou la règle de l'art, avec sa source.</p>")}{e("pro", "<p>Les situations à confier à un professionnel qualifié.</p>")}</div></div>
<h3>Six étiquettes de fiabilité</h3>
<table class="legende-et"><tr><td>{et("obligatoire", "Obligatoire")}</td><td>Exigée par une norme ou un texte (NF C 15-100, DTU…). Source citée.</td></tr>
<tr><td>{et("recommande", "Recommandé")}</td><td>Règle de l'art, recommandation d'un organisme ou d'un guide technique.</td></tr>
<tr><td>{et("usage", "Usage courant")}</td><td>Habitude du métier : bon point de départ, à adapter à votre cas.</td></tr>
<tr><td>{et("notice", "Selon notice")}</td><td>La valeur dépend du fabricant : la notice de votre appareil prime.</td></tr>
<tr><td>{et("exemple", "Exemple")}</td><td>Valeur illustrative, jamais universelle.</td></tr>
<tr><td>{et("verifier", "À vérifier")}</td><td>À contrôler sur place ou auprès d'un professionnel.</td></tr></table>
<p class="petit">Chapitres numérotés de 1 à 35, cas pratiques P1 à P4, fiches F1 à F21. Cotes en millimètres sauf mention contraire. Le sommaire et les renvois sont cliquables.</p>
</section>'''


def sommaire(metas, pages):
    def ligne(ident, n, t):
        pg = pages.get(ident, "")
        return f'<a href="#{ident}"><span class="n">{n}</span><span class="t">{t}</span><span class="pg">{pg}</span></a>'
    h = '<section class="flux avant sommaire" id="sommaire"><div class="kicker">OUVERTURE</div><h1>Sommaire</h1><div class="cote-deco"></div><div class="col2">'
    h += '<div class="bloc"><div class="partie">Ouverture</div>' + ligne("presentation", "—", "Présentation") + ligne("mode-emploi", "—", "Comment utiliser ce livre") + "</div>"
    for p, (titre, _, chs, *_r) in PARTIES.items():
        h += f'<div class="bloc"><div class="partie"><a href="#partie{p}">{p} · {titre}</a></div>'
        if chs:
            for c in chs:
                h += ligne(f"ch{c}", label(c) if c >= 36 else f"{c:02d}", metas[c]["titre"])
        else:
            for n in range(1, 22):
                h += ligne(f"fiche{n}", f"F{n}", X.NOMS[n])
            for ident, t in (("glossaire", "Glossaire"), ("dimensions", "Dimensions de référence"),
                             ("bibliographie", "Bibliographie et sources"), ("conclusion", "Conclusion")):
                h += ligne(ident, "—", t)
        h += "</div>"
    return h + "</div></section>"


def conclusion():
    f = RACINE / "recherche" / "neuf-erreurs.yaml"
    lignes = yaml.safe_load(f.read_text(encoding="utf-8"))
    trs = "".join(f"<tr><td class='cote'>{i}</td><td class='nom'>{l['erreur']}</td><td>{l['consequence']}</td>"
                  f"<td>{l['eviter']}</td><td class='cote'>{l['ch']}</td></tr>" for i, l in enumerate(lignes, 1))
    return f'''<section class="flux outils" id="conclusion"><div class="kicker">CONCLUSION</div><h1>Votre cuisine, votre méthode</h1><div class="cote-deco"></div>
<p class="chapeau">Si vous êtes arrivé ici, vous avez fait ce que fait un cuisiniste : écouter les besoins, mesurer, analyser, dessiner, chiffrer, puis construire. La cuisine qui en sort vous ressemble parce que chaque décision a une raison.</p>
<h3>Les neuf erreurs à garder en tête</h3>
<table class="erreurs9"><tr><th>N°</th><th>Erreur</th><th>Conséquence</th><th>Comment l'éviter</th><th>Ch.</th></tr>{trs}</table>
<h3>Et maintenant ?</h3>
<p>Gardez votre dossier projet : plans, notices, factures, références des façades et de la quincaillerie (fiche F20). Dans dix ans, c'est lui qui vous permettra de remplacer une charnière, une façade ou un plan sans tout changer. Notez la date de pose et suivez le calendrier d'entretien de la fiche F19.</p>
{encadre("retenir", "<p>Une bonne cuisine ne se voit pas : on y circule sans y penser, chaque chose est à portée de main, et rien ne force. C'est le résultat d'un plan, pas d'un catalogue.</p>")}
<p class="petit">Version {VERSION} · {datetime.date.today():%d/%m/%Y}. Corrections suivies dans PROJECT_STATUS.md et DECISIONS.md.</p>
</section>'''


def annexes():
    def adapte(h, page):
        h = h.replace('class="page fiche"', 'class="fiche"').replace('class="page annexe"', f'class="annexe flux {page}"')
        h = re.sub(r'style="page: \w+;"', "", h)
        if page == "outils" and "annexe" in h:
            h = re.sub(r'<div class="f-projet">.*?</div>', "", h)
        return re.sub(r'<span class="repere-partie">.*?</span>', "", h)
    return (adapte(X.fiches(), "outils"), adapte(X.glossaire() + X.dimensions() + X.bibliographie(), "outils"))


# ---------------------------------------------------------------- CSS propre au livre complet
def css_pages(metas):
    def boites(gauche, droite):
        return (f'@top-left {{ content: "{gauche}"; }} @top-right {{ content: "{droite}"; }} '
                '@bottom-left { content: "Ma cuisine de A à Z"; } @bottom-right { content: counter(page); }')
    regles = [f'@page avant {{ {boites("Ouverture", "")} }}', f'@page outils {{ {boites("Partie 11 · Outils du lecteur", "")} }}']
    for n, m in metas.items():
        p = PARTIE_DE[n]
        titre_ch = f'{label(n)} · {m["titre"]}'.replace('"', "'")
        regles.append(f'@page c{n} {{ {boites(f"Partie {p} · {PARTIES[p][0]}", titre_ch)} }}')
        regles.append(f'.c{n} {{ page: c{n}; {style_partie(p).replace("--photo: url(" + photo_uri(PARTIES[p][3]) + ");", "")} }}')
    return "\n".join(regles)


CSS_LIVRE = (RACINE / "maquette/styles/livre-complet.css")


# ---------------------------------------------------------------- impression
def chrome(html, sortie):
    # le HTML doit être dans export/ pour que les chemins relatifs des polices (../maquette/fonts) fonctionnent
    tmp = RACINE / "export" / f"_{sortie.stem}.html"
    tmp.write_text(html, encoding="utf-8")
    subprocess.run([CHROME, "--headless", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer",
                    "--virtual-time-budget=20000", f"--print-to-pdf={sortie}", tmp.as_uri()], check=True, capture_output=True)
    return sortie


def page_html(corps, css_extra=""):
    css = (RACINE / "maquette/styles/livre.css").read_text(encoding="utf-8") + CSS_LIVRE.read_text(encoding="utf-8")
    return (f'<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>{TITRE} — {SOUS_TITRE}</title>'
            f'<style>{css}\n{X.CSS}\n{css_extra}</style></head><body>{corps}</body></html>')


def cadres(dossier):
    """Un PDF d'une page par photo : la photo en plein cadre et la fenêtre blanche."""
    out = {}
    for ph in sorted({v[3] for v in PARTIES.values()} | {OUVERTURE[0]}):
        coul = next((v[4] for v in PARTIES.values() if v[3] == ph), OUVERTURE[1])
        html = page_html(f'<section class="pleine" style="--photo: url({photo_uri(ph)}); --p-fonce: {coul};"><div class="fenetre"></div></section>')
        out[ph] = chrome(html, dossier / f"cadre-{ph:02d}.pdf")
    return out


def textes_pages(pdf):
    t = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True).stdout
    return t.split("\f")[:-1] if t.endswith("\f") else t.split("\f")


def reperer(pdf):
    """Pour chaque page : sa photo de cadre (ou None), et la page de chaque cible du sommaire."""
    pages, cibles = [], {}
    for i, t in enumerate(textes_pages(pdf), 1):
        tete = "\n".join(t.splitlines()[:4])
        m = re.search(r"^\s*Partie (\d+) · (?!CHAPITRE|CAS PRATIQUE|DANS CETTE)", tete, re.I | re.M)
        if m:
            pages.append(PARTIES[int(m.group(1))][3])
        elif re.search(r"^\s*Ouverture\s*$", tete, re.I | re.M):
            pages.append(OUVERTURE[0])
        else:
            pages.append(None)
        for mm in re.finditer(r"PARTIE (\d+) · (?:CHAPITRE (\d+)|CAS PRATIQUE P(\d)|DANS CETTE PARTIE)", t):
            if mm.group(2):
                cibles.setdefault(f"ch{int(mm.group(2))}", i)
            elif mm.group(3):
                cibles.setdefault(f"ch{35 + int(mm.group(3))}", i)
            else:
                cibles.setdefault(f"partie{mm.group(1)}", i)
        mf = re.search(r"FICHE (\d+)\b", t)
        if mf and "Imprimer en A4" in t:
            cibles.setdefault(f"fiche{int(mf.group(1))}", i)
        debut = "\n".join(t.splitlines()[:8])
        for ident, motif in (("presentation", r"^\s*Présentation\s*$"), ("mode-emploi", r"^\s*Comment utiliser ce livre\s*$"),
                             ("sommaire", r"^\s*Sommaire\s*$"), ("glossaire", r"^\s*Glossaire"),
                             ("dimensions", r"^\s*Dimensions"), ("bibliographie", r"^\s*Bibliographie"),
                             ("conclusion", r"^\s*Votre cuisine, votre méthode")):
            annexe = ident in ("glossaire", "dimensions", "bibliographie", "conclusion")
            if ident not in cibles and (not annexe or "partie11" in cibles) and re.search(motif, debut, re.M):
                cibles[ident] = i
    return pages, cibles


def plages(liste):
    """[1,2,3,7] -> '1-3,7'"""
    out, debut = [], None
    for k, v in enumerate(liste):
        if debut is None:
            debut = v
        if k == len(liste) - 1 or liste[k + 1] != v + 1:
            out.append(f"{debut}-{v}" if v != debut else f"{v}")
            debut = None
    return ",".join(out)


def construire(fiches_seules=False):
    metas, chapitres = {}, {}
    for n in range(1, 40):
        meta, corps = lire_chapitre(n)
        metas[n] = meta
        chapitres[n] = ouverture_chapitre(meta) + f'<section class="flux c{n}">{transformer(corps, n)}</section>'
    fiches_html, autres_annexes = annexes()
    sortie = RACINE / "export/pdf" / ("ma-cuisine-de-a-a-z-fiches.pdf" if fiches_seules else "ma-cuisine-de-a-a-z.pdf")
    sortie.parent.mkdir(parents=True, exist_ok=True)
    if fiches_seules:
        chrome(inserer_svg(page_html(fiches_html)), sortie)
        return sortie, metas, {}

    def assembler(pages_sommaire):
        corps = couverture() + presentation() + sommaire(metas, pages_sommaire) + mode_emploi()
        for p, (_, _, chs, *_r) in PARTIES.items():
            corps += intercalaire(p, metas)
            for c in chs:
                corps += chapitres[c]
        corps += fiches_html + autres_annexes + conclusion()
        return inserer_svg(page_html(corps, css_pages(metas)))

    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        brut = chrome(assembler({}), d / "passe1.pdf")
        _, cibles = reperer(brut)
        brut = chrome(assembler(cibles), d / "passe2.pdf")
        shutil.copy(RACINE / "export" / "_passe2.html", RACINE / "export" / (sortie.stem + ".html"))
        pages, cibles2 = reperer(brut)
        if cibles2 != cibles:
            print("Attention : la pagination a changé entre les deux passes", set(cibles2.items()) ^ set(cibles.items()))
        fonds = cadres(d)
        cmd = ["qpdf", str(brut)]
        for ph, f in fonds.items():
            lst = [i for i, x in enumerate(pages, 1) if x == ph]
            if lst:
                cmd += ["--underlay", str(f), f"--to={plages(lst)}", "--repeat=1", "--"]
        cmd.append(str(sortie))
        subprocess.run(cmd, check=True)
    for f in (RACINE / "export").glob("_*.html"):
        f.unlink()
    return sortie, metas, cibles2


def apercus(pdf, dpi="40"):
    dossier = RACINE / "export/apercus" / pdf.stem
    if dossier.exists():
        shutil.rmtree(dossier)
    dossier.mkdir(parents=True)
    subprocess.run(["pdftoppm", "-png", "-r", dpi, str(pdf), str(dossier / "page")], check=True)
    return dossier


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--fiches", action="store_true")
    a = ap.parse_args()
    s, _, cibles = construire(a.fiches)
    n = subprocess.run(["pdfinfo", str(s)], capture_output=True, text=True).stdout
    print(s, re.search(r"Pages:\s+(\d+)", n).group(1), "pages ;", len(cibles), "cibles du sommaire repérées")
    print("Aperçus :", apercus(s))
