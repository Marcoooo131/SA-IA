"""Modèle « Présentation » des mails de prospection : la secrétaire digitale. Une idée à la fois, des phrases courtes, le gain en chiffre d'affaires et en temps.

Le texte reste un simple texte, que l'équipe peut modifier. La mise en page en découle :
- un paragraphe d'une seule ligne courte, terminé par un point : un titre ;
- une première ligne courte suivie d'un texte : un titre et son explication ;
- trois lignes ou plus de la forme « Mot : explication » : la liste de ce que fait Veanio ;
- « un libellé : https://… » seul : un bouton.
Les montants sont des exemples de calcul, annoncés comme tels : aucun résultat n'est promis.
"""
from __future__ import annotations

import html
import re
from typing import Any

PRICE = 39
# Montant d'exemple pour un client, par métier. Absent : le gain est dit sans chiffre.
EXAMPLE = {"plombier": 150, "electricien": 150, "menuisier": 300, "peintre": 400, "macon": 500, "platrier": 400, "carreleur": 400, "couvreur": 400, "paysagiste": 150,
           "coiffure": 40, "beaute": 45, "garage": 150, "demenagement": 400, "menage": 60}
WITHOUT_AMOUNT = {
    "immobilier": "Un vendeur qui n'arrive pas à vous joindre peut appeler une autre agence. Là, il choisit tout de suite un créneau avec vous.",
    "creche": "Une famille qui réserve sa visite tout de suite, c'est une place qui peut se remplir plus vite.",
}
# Métiers où les mêmes clients reviennent peu : la fidélité n'y parle pas, les avis si.
RARE = {"immobilier", "creche", "demenagement"}


def tasks(trade: str) -> str:
    """Ce que fait la secrétaire digitale. Uniquement des fonctions ouvertes à tous et comprises dans le prix."""
    return "\n".join(["SMS : un appel manqué, et votre client reçoit aussitôt un lien pour réserver.",
                      "Rendez-vous : confirmés, puis rappelés la veille.",
                      "Planning : l'agenda, les congés et les absences de vos employés.",
                      "Avis : demandés à vos vrais clients." if trade in RARE else "Fidélité : une carte dans le téléphone de vos clients.",
                      "Réseaux sociaux : vos publications Instagram préparées, prêtes à partager."])


def _euros(n: int) -> str:
    return f"{n:,}".replace(",", " ") + " €"


def turnover(trade: str) -> str:
    amount = EXAMPLE.get(trade)
    if not amount:
        return WITHOUT_AMOUNT.get(trade, "Un appel rattrapé, c'est un client qui n'a pas besoin d'en chercher un autre.")
    return f"Un exemple : un client à {_euros(amount)} rattrapé chaque semaine, c'est {_euros(amount * 4)} par mois. Veanio coûte {PRICE} € par mois."


def compose(p: dict[str, Any], name: str, observation: str | None, moment: str | None) -> tuple[str, str]:
    beside = "Veanio s'utilise à côté de votre outil actuel." if p.get("booking_tool") else ""
    parts = ["Bonjour,",
             "Un appel manqué.\nC'est peut-être un client qui appelle déjà quelqu'un d'autre.",
             " ".join(x for x in (moment, observation) if x),
             "Votre secrétaire digitale.\nVeanio s'occupe de tout ce qui tourne autour de vos rendez-vous :",
             tasks(p["trade"]),
             f"Plus de chiffre d'affaires.\n{turnover(p['trade'])}",
             "Plus de temps.\nUn exemple : 10 rappels de 3 minutes en moins, c'est une demi-heure de gagnée. Vos clients réservent seuls, sur les créneaux que vous laissez libres.",
             beside,
             "Une dernière chose.\nL'essai dure 14 jours. Sans carte bancaire, sans engagement.",
             "Voir la démo en 2 minutes : https://veanio.fr/demo",
             "Je peux aussi vous la montrer par téléphone : il suffit de répondre à ce mail."]
    return f"{name} : et si vous aviez une secrétaire digitale ?"[:200], "\n\n".join(x for x in parts if x)


# ----------------------------------------------------------------------------- mise en page

BUTTON = re.compile(r"^(?:(?P<label>[^\n]{3,80}?)\s*:\s*)?(?P<url>https?://\S+)$")
ITEM = re.compile(r"^([^\n:]{2,24}?)\s*:\s+(\S.*)$")
LINK = re.compile(r"(https?://[^\s<]+[^\s<.,;:!?)])")
TITLE = 46
H = "margin:0;font-size:27px;line-height:1.2;font-weight:bold;letter-spacing:-0.5px;color:#141a2e;"
P = "margin:0;font-size:16px;line-height:1.6;color:#4a5068;"


def _inline(text: str) -> str:
    return LINK.sub(r'<a href="\1" style="color:#a6470a;">\1</a>', html.escape(text, quote=False)).replace("\n", "<br />")


def _is_title(line: str) -> bool:
    return len(line) <= TITLE and line[-1:] in ".?!" and not LINK.search(line)


def to_html(text: str) -> str:
    out = []
    for block in re.split(r"\n{2,}", text.strip()):
        lines = [x.strip() for x in block.split("\n") if x.strip()]
        if not lines:
            continue
        button = BUTTON.match(block.strip())
        if button:
            inner = (f'<a href="{html.escape(button["url"])}" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#141a2e;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none;">'
                     f'{html.escape(button["label"] or "Ouvrir")}</a>')
        elif len(lines) > 2 and all(ITEM.match(x) for x in lines):
            inner = "".join('<div style="padding:0 0 14px;"><p style="margin:0;font-size:19px;line-height:1.35;font-weight:bold;color:#c2570c;">'
                            f'{html.escape(m[1], quote=False)}</p><p style="{P}">{_inline(m[2][:1].upper() + m[2][1:])}</p></div>' for m in map(ITEM.match, lines))
        elif _is_title(lines[0]):
            rest = "\n".join(lines[1:])
            inner = f'<p style="{H}">{html.escape(lines[0], quote=False)}</p>' + (f'<p style="{P}padding-top:8px;">{_inline(rest)}</p>' if rest else "")
        else:
            inner = f'<p style="{P}">{_inline(block.strip())}</p>'
        out.append(f'<div style="padding:0 0 30px;">{inner}</div>')
    return "".join(out)
