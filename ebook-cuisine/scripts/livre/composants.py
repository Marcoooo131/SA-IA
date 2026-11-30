"""Composants HTML partagés : encadrés, notations, ligne de cote, légendes."""

ICONES = {
    "retenir": '<svg viewBox="0 0 20 20"><circle cx="10" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="2.2"/><line x1="10" y1="10" x2="10" y2="19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    "conseil": '<svg viewBox="0 0 20 20"><path d="M3 2 V17 H18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M3 9 H7 M10 17 V13" stroke="currentColor" stroke-width="1.6"/></svg>',
    "attention": '<svg viewBox="0 0 20 20"><path d="M10 2 L19 18 H1 Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><line x1="10" y1="8" x2="10" y2="12.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="15.3" r="1.2" fill="currentColor"/></svg>',
    "erreur": '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M6.5 6.5 L13.5 13.5 M13.5 6.5 L6.5 13.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    "savoir": '<svg viewBox="0 0 20 20"><circle cx="10" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M7.5 15 H12.5 M8.5 18 H11.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    "exemple": '<svg viewBox="0 0 20 20"><rect x="1.5" y="6" width="17" height="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 6 V9 M8.5 6 V10.5 M12 6 V9 M15.5 6 V10.5" stroke="currentColor" stroke-width="1.6"/></svg>',
}
NOMS = {"retenir": "À retenir", "conseil": "Conseil de cuisiniste", "attention": "Attention",
        "erreur": "Attention à cette erreur", "savoir": "Ce que dit la technique", "exemple": "Exemple concret",
        "faire": "À faire avant de continuer", "pro": "Faites appel à un professionnel si…", "exercice": "Exercice pratique",
        "astuce": "Astuce"}
ICONES["faire"] = '<svg viewBox="0 0 20 20"><rect x="2.5" y="2.5" width="15" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M6 10 L9 13 L14.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
ICONES["pro"] = '<svg viewBox="0 0 20 20"><path d="M3 13 A7 7 0 0 1 17 13 Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M1.5 13.5 H18.5 M10 6 V3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
ICONES["exercice"] = '<svg viewBox="0 0 20 20"><path d="M4 16 L5 12 L14 3 L17 6 L8 15 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 5 L15 8" stroke="currentColor" stroke-width="2"/></svg>'
ICONES["astuce"] = '<svg viewBox="0 0 20 20"><path d="M10 2 L12 8 L18 10 L12 12 L10 18 L8 12 L2 10 L8 8 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'


def encadre(kind, html):
    return (f'<div class="encadre e-{kind}"><div class="titre">{ICONES[kind]}{NOMS[kind]}</div>{html}</div>')


def points(n, total=3):
    return '<span class="points">' + "●" * n + f'<span class="vide">{"●" * (total - n)}</span></span>'


def ligne_cote():
    return '<div class="ligne-cote"><div class="trait"></div><div class="b1"></div><div class="b2"></div></div>'



legende = [("1", "Côté", "Panneau vertical qui porte tout le meuble"), ("2", "Fond", "Panneau mince à l'arrière ; il garde le meuble d'équerre"),
           ("3", "Traverse", "Barre en haut qui relie les deux côtés"), ("4", "Panneau inférieur", "Le « sol » du caisson"),
           ("5", "Tablette", "Étagère réglable en hauteur"), ("6", "Porte", "La façade : la partie que l'on voit"),
           ("7", "Charnière", "Relie la porte au côté ; se règle dans 3 directions"), ("8", "Pied réglable", "Met le meuble de niveau"),
           ("9", "Plinthe", "Habille le bas, entre les pieds et le sol")]


def legende_html(nom):
    if nom != "anatomie":
        raise ValueError(nom)
    lignes = "".join(
        f'<tr><td style="width:8mm"><span class="pastille">{n}</span></td><td class="nom" style="width:34mm">{t}</td><td>{d}</td></tr>'
        for n, t, d in legende)
    return f'<table class="legende">{lignes}</table>'
