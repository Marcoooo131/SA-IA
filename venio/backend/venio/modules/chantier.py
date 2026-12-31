"""Parler à Veanio de ses tarifs, d'un devis, d'un plan : il fait le travail et rend le document dans la conversation.

Deux chemins, un seul moteur :
- avec une IA acceptée par le propriétaire, elle comprend la phrase et la photo, puis remplit les outils d'ici ;
- sans IA, des règles lisent les phrases courantes.
Dans les deux cas, quantités, montants et cotes sortent de `metre`, `devis` et `plan`. Un brouillon se crée tout de suite ; l'envoi au client attend un accord.
"""
from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from typing import Any
from uuid import UUID

from pydantic import ValidationError

from ..db import fetch_all, fetch_one, tx
from ..deps import Auth
from ..metre import AREA, BY, LEN, NAMED, NUM, OPEN, ROOM, TALL, UNITS, au_millimetre, chiffres, dimensions, fr, lire
from ..plan import FORMES, MURS, NOMS, POINTS, Impossible, Objet, Plan, forme
from . import clients, devis, lots, plans
from .devis import Incomplete, ItemIn, LineIn, QuoteIn, RoomIn, euros
from .understand import plain

PER = rf"({NUM})\s*(?:€|euros?|e\b)\s*(?:ht\b|ttc\b)?\s*(?:/|du|le|la|par|au|a|de l'|l'|en)?\s*(m2|metres? carres?|ml|metres? lineaires?|metres?|heures?|h\b|jours?|unites?|pieces?|pose|forfait)"
RATE = re.compile(PER)
UNIT_WORDS = (("m2", r"m2|metres? carres?"), ("ml", r"ml|metres?(?: lineaires?)?"), ("h", r"h|heures?"), ("jour", r"jours?"), ("forfait", r"forfait"), ("u", r"unites?|pieces?|pose"))
DEVIS = re.compile(r"\bdevis\b|\bchiffr(?:e|er|age)\b(?! d'affaires?)|\bestimation (?:des )?travaux\b")
PLAN = re.compile(r"\bplans? (?:techniques?|2d|cotes?|de (?:la|ma|mon|cette|ce|pose|dessus|face|masse|cuisine|salle|chambre|salon|mur)|d'implantation|d'execution|du?|(?:d'une? )?(?:cuisine|salle (?:de bains?|d'eau)|wc|chambre|salon))\b|\bdessine\w*[- ](?:moi )?(?:la|ma|une|cette|sa) (?:cuisine|salle (?:de bains?|d'eau)|piece|chambre)\b|\b(?:dessine\w*|trace\w*|genere\w*|fais|faire|cree\w*|prepare\w*|refais)\b.{0,30}\bplans?\b(?! (?:d'action|pour (?:relancer|attirer|gagner|fideliser|augmenter|remplir|trouver|que|mes|mon ete)|de (?:relance|communication|com|bataille|travail|la semaine|la journee)|marketing|commercial|media))|\bvues? (?:de face|verticales?|de dessus|2d)|\belevation\b|\bcroquis\b|\bschema\b")
TARIF = re.compile(r"\b(?:mes|nos|liste des?|grille de) tarifs?\b|\btarifs? (?:de|du|pour|:)|\b(?:ajoute|note|enregistre|mets|change|modifie)\w*\b.{0,40}\b(?:tarifs?|bareme)\b")
ELSEWHERE = re.compile(r"\b(?:sur|dans) (?:mon|l') ?ordinateur\b|\b(?:retrouve|cherche|ouvre)\w*\b.{0,20}\bfichiers?\b|\bplan d'action\b|\bdemande[sz]? de devis\b|\battend\w* (?:un|leur|son|mon)? ?devis\b"
                       r"|\bdemand\w+ (?:un|leur|son|des)? ?devis\b|\brappel\w*\b|\bappelle\b|\btaches?\b|^(?:mets|cale|prends|note|programme|reserve)\b.*\b\d{1,2} ?h\b|\b(?:sms|message|mail) (?:a|pour)\b|\bfactures?\b")


def concerns(raw: str, ctx: dict | None, photos: list | None = None) -> str | None:
    """« devis », « plan », « tarif », ou rien : le reste de l'assistant garde la main."""
    t = plain(raw).replace("m²", "m2")
    if photos:
        return "devis" if DEVIS.search(t) and not PLAN.search(t) else "plan"
    if ELSEWHERE.search(t):
        return None
    if PLAN.search(t):
        return "plan"
    if DEVIS.search(t):
        return "devis"
    if TARIF.search(t) or (RATE.search(t) and not re.search(r"\b(?:passe|mets|change)\b.{0,40}\b(?:coupe|couleur|soin|pose|seance)\b", t)):
        return "tarif"
    if (ctx or {}).get("intent") in ("devis", "plan") and not re.match(r"(?:mes |mon |quel|qui |combien de rendez|annule|deplace|mets .* a \d{1,2} ?h)", t):
        return ctx["intent"]
    return None


def _reply(text: str, *, documents: list[dict] | None = None, context: dict | None = None, ask: list[str] | None = None, rows: list[dict] | None = None, steps: list[str] | None = None) -> dict:
    return {"text": text, "rows": rows or [], "actions": [], "documents": documents or [], "steps": steps or [], **({"context": context} if context else {}), **({"suggestions": ask} if ask else {})}


# ----------------------------------------------------------------------------- les documents rendus dans la conversation

def quote_doc(q: dict) -> dict:
    t = q["totals"]
    return {"type": "devis", "id": q["id"], "title": f"Devis {q['number']}", "sub": " · ".join(x for x in (q["client_name"] or "Sans client", q["title"]) if x), "href": f"/app/devis?devis={q['id']}", "pdf": q["pdf"], "total": t["ttc"],
            "lines": [{"label": x["label"], "qty": f"{fr(Decimal(x['qty']), 0 if Decimal(x['qty']) % 1 == 0 else 2)} {UNITS[x['unit']]}", "calc": x["calc"], "total": x["total_cents"]} for x in q["lines"]][:12], "missing": q["missing"]}


def plan_doc(p: dict) -> dict:
    return {"type": "plan", "id": p["id"], "title": p["title"], "sub": p["client_name"], "href": f"/app/devis?plan={p['id']}", "pdf": p["pdf"], "views": p["views"], "alerts": p["alerts"]}


def _said_quote(q: dict) -> str:
    t, holes = q["totals"], [s for r in q["rooms"] for s in r.get("suppositions", [])]
    text = f"Devis {q['number']} prêt{' pour ' + q['client_name'] if q['client_name'] else ''} : {euros(t['ttc'])}{' TTC' if t['vat'] else ''}, en brouillon."
    if holes:
        text += f" {' ; '.join(holes)}."
    return text   # ce qui manque avant l'envoi est écrit sur la carte


# ----------------------------------------------------------------------------- outils confiés à l'IA

async def _find_client(conn, name: str) -> dict | None:
    """Une seule fiche correspond : c'est elle. Sinon, le nom reste écrit sur le devis, sans fiche."""
    words = [w for w in plain(name).split() if len(w) > 1]
    if not words:
        return None
    rows = await fetch_all(conn, "SELECT id, first_name, last_name FROM client LIMIT 5000")
    hit = [r for r in rows if set(words) <= set(plain(f"{r['first_name'] or ''} {r['last_name'] or ''}").split())]
    return hit[0] if len(hit) == 1 else None


async def tool_read(auth: Auth, t: dict, **_: Any) -> dict:
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        c = await devis.company(conn, auth.tenant_id)
        known = await devis.items(conn)
        last = await fetch_all(conn, "SELECT * FROM quote ORDER BY created_at DESC LIMIT 5")
        drawn = await fetch_all(conn, "SELECT id, title, spec FROM plan_doc ORDER BY created_at DESC LIMIT 3")
    return {"tarifs": [{"id": x["id"], "nom": x["name"], "unite": UNITS[x["unit"]], "se_mesure": devis.BASES_FR[x["basis"]], "prix_ht": fr(Decimal(x["price_cents"]) / 100)} for x in known],
            "derniers_devis": [{"id": str(r["id"]), "numero": devis.number(r), "titre": r["title"], "statut": r["status"], "total": euros(r["total_ttc"]), "pieces": r["rooms"], "remise_pct": float(r["discount_pct"]),
                                "lignes": [{"tarif_id": x["item_id"], "libelle": x["label"], "quantite": x["qty"], "unite": x["unit"], "prix_ht": x["price_cents"] / 100} for x in r["lines"]]} for r in last],
            "derniers_plans": [{"id": str(r["id"]), "titre": r["title"], "description": r["spec"]} for r in drawn], "a_completer_avant_envoi": devis.missing(c)}


async def tool_rates(auth: Auth, t: dict, tarifs: list[dict] | None = None, **_: Any) -> dict:
    if auth.role == "member":
        return {"refus": "Les tarifs sont réservés au responsable."}
    done, bad = [], []
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        for x in (tarifs or [])[:40]:
            try:
                body = ItemIn(name=str(x.get("nom", ""))[:160], unit=x.get("unite"), basis=x.get("se_mesure") or None, price_cents=devis.cents(Decimal(str(x.get("prix_ht"))) * 100))
            except (ValidationError, InvalidOperation, TypeError):
                bad.append(str(x.get("nom", "?"))[:60])
                continue
            done.append(await devis.put_item(conn, auth, body))
    return {"enregistres": [{"id": x["id"], "nom": x["name"], "prix_ht": euros(x["price_cents"]), "unite": UNITS[x["unit"]], "mis_a_jour": x["changed"]} for x in done], **({"refuses": bad} if bad else {}),
            "ecran": [rate_row(x) for x in done], "etape": f"{len(done)} tarif{'s' if len(done) > 1 else ''} enregistré{'s' if len(done) > 1 else ''}"}


def rate_row(x: dict) -> dict:
    return {"title": x["name"], "sub": f"{euros(x['price_cents'])} HT / {UNITS[x['unit']]}{', ' + devis.BASES_FR[x['basis']] if x['basis'] != 'libre' else ''}", "href": "/app/devis?vue=tarifs"}


def _m(v: Any) -> int | None:
    """Une longueur donnée en mètres par le modèle, en centimètres."""
    return round(float(v) * 100) if v not in (None, "", 0) else None


async def tool_quote(auth: Auth, t: dict, titre: str = "", pieces: list[dict] | None = None, lignes: list[dict] | None = None, client_id: str | None = None, client_nom: str = "", adresse_chantier: str = "", remise_pct: float = 0, note: str = "", devis_id: str | None = None, **_: Any) -> dict:
    try:
        rooms = [RoomIn(nom=str(p.get("nom", ""))[:60], longueur=_m(p.get("longueur_m")), largeur=_m(p.get("largeur_m")), hauteur=_m(p.get("hauteur_m")), surface=round(float(p["surface_m2"]) * 10_000) if p.get("surface_m2") else None, seul=bool(p.get("mur_seul")),
                        ouvertures=[{"genre": o.get("genre", "porte"), "largeur": o.get("largeur_cm"), "hauteur": o.get("hauteur_cm"), "nombre": o.get("nombre") or 1} for o in p.get("ouvertures") or []]) for p in pieces or []]
        lines = [LineIn(item_id=x.get("tarif_id") or None, label=x.get("libelle") or None, unit=x.get("unite") or None, qty=Decimal(str(x["quantite"])) if x.get("quantite") is not None else None,
                        price_cents=devis.cents(Decimal(str(x["prix_ht"])) * 100) if x.get("prix_ht") is not None else None, room=x.get("piece") or 0) for x in lignes or []]
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            await lots.need56(conn)
            old = await devis.load(conn, UUID(devis_id)) if devis_id else None
            cid = client_id or (str(old["client_id"]) if old and old["client_id"] and not client_nom else None)
            if not cid and client_nom and (c := await _find_client(conn, client_nom)):
                cid = str(c["id"])
            body = QuoteIn(client_id=cid, client_name=client_nom or (old["client_name"] if old else ""), client_address=old["client_address"] if old else "", site_address=adresse_chantier or (old["site_address"] if old else ""),
                           title=titre or (old["title"] if old else "Travaux"), rooms=rooms, lines=lines, discount_pct=Decimal(str(round(remise_pct or 0, 1))), notes=note or (old["notes"] if old else ""))
            q = await devis.write(conn, auth, body, UUID(devis_id) if devis_id else None)
    except Incomplete as exc:
        return {"erreur": "Rien n'est créé : il manque une information. Demande-la à la personne, n'invente pas.", "il_manque": exc.needs}
    except (ValidationError, InvalidOperation, ValueError, TypeError):
        return {"erreur": "Valeur invalide : longueurs en mètres, ouvertures en centimètres, unité parmi m2, ml, u, h, jour, forfait."}
    tt = q["totals"]
    return {"devis_id": q["id"], "numero": q["number"], "statut": "brouillon créé, affiché à la personne, rien n'est envoyé au client", "total": euros(tt["ttc"]), "tva": euros(tt["vat"]),
            "lignes": [{"libelle": x["label"], "quantite": x["qty"], "calcul": x["calc"], "total_ht": euros(x["total_cents"])} for x in q["lines"]], **({"a_completer_avant_envoi": q["missing"]} if q["missing"] else {}),
            "documents": [quote_doc(q)], "etape": f"surfaces et totaux calculés, devis {q['number']} créé" if not devis_id else f"devis {q['number']} mis à jour"}


async def tool_plan(auth: Auth, t: dict, titre: str = "", piece: str = "", mur_du_fond_m: float | None = None, profondeur_m: float | None = None, hauteur_m: float | None = None, objets: list[dict] | None = None, alimentations: bool = False, note: str = "", client_id: str | None = None,
                    client_nom: str = "", plan_id: str | None = None, photos: list[UUID] | None = None, **_: Any) -> dict:
    if not mur_du_fond_m:
        return {"erreur": "Rien n'est dessiné : demande la longueur du mur concerné."}
    keys = ("nom", "mur", "forme", "depuis", "repere", "charnieres", "ouvre")
    metres = lambda v: round(float(v) * 100, 1) if v else None   # noqa: E731
    cm = {"largeur_cm": "largeur", "hauteur_cm": "hauteur", "profondeur_cm": "profondeur", "bas_cm": "bas", "distance_cm": "distance", "recul_cm": "recul"}
    try:
        plan = Plan(titre=titre or f"Plan {piece.lower() if piece else 'technique'}", piece=piece, longueur=metres(mur_du_fond_m), largeur=metres(profondeur_m), hauteur=metres(hauteur_m), alimentations=bool(alimentations), note=note,
                    objets=[Objet(**{k: o[k] for k in keys if o.get(k)}, **{b: round(float(o[a]), 1) for a, b in cm.items() if o.get(a) is not None}) for o in objets or []])
        plans.dessiner(plan)
    except Impossible as exc:
        return {"erreur": f"Rien n'est dessiné. {exc}"}
    except (ValidationError, ValueError, TypeError):
        return {"erreur": "Valeur invalide : pièce en mètres, objets en centimètres, mur parmi fond, droite, face, gauche, sol."}
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        cid = client_id
        if not cid and client_nom and (c := await _find_client(conn, client_nom)):
            cid = str(c["id"])
        p = await plans.write(conn, auth, plans.PlanIn(plan=plan, client_id=cid, client_name=client_nom, photo_ids=photos or []), UUID(plan_id) if plan_id else None)
    return {"plan_id": p["id"], "statut": "plan dessiné et affiché à la personne", "vues": [v["name"] for v in p["views"]], "a_signaler": p["alerts"], "documents": [plan_doc(p)], "etape": f"plan coté dessiné, {len(p['views'])} vues"}


async def tool_send(auth: Auth, t: dict, devis_id: str = "", **_: Any) -> dict:
    from .assistant import _prepare
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        r, c = await devis.load(conn, UUID(devis_id)), await devis.company(conn, auth.tenant_id)
        who = await clients._load(conn, str(r["client_id"])) if r["client_id"] else None
    if gaps := devis.missing(c):
        return {"erreur": f"Un devis ne peut pas partir sans : {', '.join(gaps)}. La personne les complète dans Devis, Mon entreprise."}
    if not who or not who["email"]:
        return {"erreur": "Ce devis n'est pas relié à une fiche client avec une adresse e-mail. La personne peut partager le PDF depuis son téléphone."}
    return await _prepare(auth, "site", {"do": "devis", "devis_id": devis_id}, f"Envoyer le devis {devis.number(r)} ({euros(r['total_ttc'])}) à {clients.fullname(who)}, par e-mail à {who['email']}.")


S, N, B = {"type": "string"}, {"type": "number"}, {"type": "integer"}
_UNITS = {"type": "string", "enum": ["m2", "ml", "u", "h", "jour", "forfait"]}
_ROOM = {"type": "object", "properties": {"nom": S, "longueur_m": N, "largeur_m": N, "hauteur_m": N, "surface_m2": {**N, "description": "seulement si la personne donne une surface sans dimensions"}, "mur_seul": {"type": "boolean", "description": "un seul mur : longueur_m et hauteur_m"},
                                          "ouvertures": {"type": "array", "items": {"type": "object", "properties": {"genre": {"type": "string", "enum": ["porte", "fenetre"]}, "largeur_cm": B, "hauteur_cm": B, "nombre": B}, "required": ["genre", "largeur_cm", "hauteur_cm"]}}}}
TOOLS = {
    "tarifs_et_devis": (tool_read, "Tarifs du professionnel, ses cinq derniers devis et trois derniers plans. À lire avant de créer ou de modifier un devis.", {}, []),
    "enregistrer_tarifs": (tool_rates, "Ajoute des tarifs à la liste du professionnel, ou met à jour ceux du même nom. Prix hors taxes, dictés par la personne : n'en propose jamais.",
                           {"tarifs": {"type": "array", "items": {"type": "object", "properties": {"nom": S, "unite": _UNITS, "se_mesure": {"type": "string", "enum": ["sol", "murs", "plafond", "plinthes", "libre"], "description": "ce qui se mesure dans la pièce, pour un prix au m2 ou au ml"}, "prix_ht": N}, "required": ["nom", "unite", "prix_ht"]}}}, ["tarifs"]),
    "faire_devis": (tool_quote, ("Crée un devis en brouillon et l'affiche. Donne les dimensions des pièces et les lignes : Veanio calcule surfaces, quantités et totaux, ne les calcule pas. Pour une ligne au m2 ou au ml d'un tarif mesuré, laisse « quantite » vide. "
                                 "Pour modifier un devis en brouillon, donne devis_id et TOUTES les lignes voulues."),
                    {"titre": {**S, "description": "ex. Rénovation de la salle de bain"}, "client_id": {**S, "description": "rendu par chercher_client"}, "client_nom": {**S, "description": "tel que la personne l'a dit, si tu n'as pas de client_id"}, "adresse_chantier": S, "pieces": {"type": "array", "items": _ROOM},
                     "lignes": {"type": "array", "items": {"type": "object", "properties": {"tarif_id": S, "libelle": {**S, "description": "sans tarif_id seulement"}, "quantite": N, "unite": _UNITS, "prix_ht": {**N, "description": "seulement si la personne a dit ce prix"}, "piece": {**B, "description": "rang de la pièce, 0 pour la première"}}}},
                     "remise_pct": N, "note": S, "devis_id": S}, ["titre", "lignes"]),
    "dessiner_plan": (tool_plan, ("Dessine un plan technique : vue de face de chaque mur équipé et vue de dessus, cotées en millimètres, avec les façades, les meubles numérotés et les repères d'électricité et d'eau. Plan de travail, plinthe et façades se dessinent seuls : ne les place pas. Chaque mur se regarde depuis l'intérieur. « fond » est le mur principal, celui de la photo. Laisse vide toute dimension que la personne n'a pas donnée : Veanio met une dimension courante et la marque « à vérifier ». "
                                 "Pour corriger un plan, donne plan_id et la description complète."),
                      {"titre": S, "piece": S, "mur_du_fond_m": {**N, "description": "longueur du mur principal"}, "profondeur_m": {**N, "description": "du mur du fond à l'entrée, si elle est connue"}, "hauteur_m": N, "client_id": S, "client_nom": S, "note": S, "plan_id": S,
                       "alimentations": {"type": "boolean", "description": "vrai si la personne veut les prises, l'électricité, l'eau ou un plan technique complet d'une cuisine : Veanio place les sorties courantes, à valider"},
                       "objets": {"type": "array", "items": {"type": "object", "properties": {"nom": S, "mur": {"type": "string", "enum": ["fond", "droite", "face", "gauche", "sol"]}, "largeur_cm": N, "hauteur_cm": N, "profondeur_cm": N, "bas_cm": {**N, "description": "du sol au bas de l'objet ; pour une prise ou une arrivée d'eau, du sol à son axe"},
                                  "depuis": {"type": "string", "enum": ["gauche", "droite", "centre", "apres", "avant", "au_dessus", "sous", "derriere"], "description": "gauche ou droite : distance depuis ce côté du mur ; les autres, sauf centre : par rapport à repere"}, "distance_cm": N, "repere": {**S, "description": "nom d'un objet déjà placé"},
                                  "recul_cm": {**N, "description": "au sol seulement, un îlot par exemple : distance depuis le mur du fond"}, "charnieres": {"type": "string", "enum": ["gauche", "droite"], "description": "porte, vue de l'intérieur"}, "ouvre": {"type": "string", "enum": ["interieur", "exterieur"]}}, "required": ["nom", "mur", "depuis"]}}},
                      ["titre", "mur_du_fond_m", "objets"]),
    "preparer_envoi_devis": (tool_send, "Prépare l'envoi d'un devis par e-mail à son client. La personne devra confirmer.", {"devis_id": S}, ["devis_id"]),
}
RULES = """
Devis et plans :
- Quand la personne demande un devis ou un plan, fais-le tout de suite avec l'outil dès que tu as l'essentiel, sans demander la permission : c'est un brouillon, elle le relit à l'écran.
- Essentiel pour un devis : les prestations, et les dimensions si un tarif se mesure. Pour un plan : la longueur du mur principal et ce qu'il faut y placer. S'il manque quelque chose, pose une seule question courte.
- Des meubles qui se suivent : place le premier, puis chacun avec depuis « apres » et le précédent en repere. Noms utiles : meuble bas, tiroirs, casserolier, évier, plaque, four, lave-vaisselle, réfrigérateur, colonne four, colonne frigo, meuble d'angle, meuble haut, hotte, îlot, fileur, prise, sortie de câble, arrivée d'eau, évacuation.
- Ne calcule ni surface, ni total, ni place restante : les outils le font. N'annonce que les montants et les cotes qu'ils te rendent.
- Un prix vient toujours des tarifs ou de la personne. Prestation sans tarif : demande son prix, et propose de l'enregistrer.
- Sur une photo, décris seulement ce que tu vois. Une photo ne donne pas de mesure sûre : demande la longueur du mur. Si la personne te donne une dimension de référence sur la photo, tu peux estimer le reste, en écrivant « estimé d'après la photo » dans la note.
- Après l'outil, réponds en une ou deux phrases : ce qui est prêt, et ce qui reste à vérifier. Le document est déjà affiché, ne le recopie pas."""


# ----------------------------------------------------------------------------- sans IA : des règles

STOP = {"pose", "poser", "fourniture", "fournitures", "de", "du", "des", "la", "le", "les", "l", "d", "un", "une", "et", "en", "au", "aux", "a", "avec", "sans", "pour", "sur", "par", "dans", "ma", "mon", "mes", "faire", "refaire", "devis", "plan", "il", "me", "faut", "veux", "voudrais", "genere", "moi",
        "prepare", "fais", "cree", "chez", "client", "cliente", "monsieur", "madame", "m", "mme", "deux", "couches", "neuf", "neuve", "ancien", "ancienne", "complete", "travaux", "stp", "svp", "s'il", "vous", "plait", "ajoute", "enleve", "retire", "met", "mets", "aussi", "tout", "toute", "piece"}
stem = lambda w: re.sub(r"(?:es|s|e|x|ment|age|er)$", "", w) if len(w) > 4 else w


def words(s: str) -> set[str]:
    return {stem(w) for w in re.findall(r"[a-z]{2,}", plain(s)) if w not in STOP}


def pick(chunk: str, known: list[dict]) -> tuple[dict | None, list[dict]]:
    """Le tarif dont parle ce morceau de phrase. Deux tarifs aussi proches : on ne choisit pas à la place de la personne."""
    said = words(chunk)
    if not said:
        return None, []
    scored = sorted(((len(said & words(x["name"])), -len(words(x["name"]) - said), x) for x in known), key=lambda s: (s[0], s[1]), reverse=True)
    if not scored or scored[0][0] == 0:
        return None, []
    best = [x for a, b, x in scored if (a, b) == scored[0][:2]]
    return (best[0], []) if len(best) == 1 else (None, best[:4])


CUT = re.compile(r"\s*[;\n]\s*|\s*,\s*(?!\d)|\.\s+|\s+(?:et|puis|plus|ainsi que)\s+(?!demie?\b)")
FOR = re.compile(r"\b(?i:devis|plans?|chiffrage|chiffre)\b.{0,40}?\b(?i:pour|chez|de|à)\s+((?i:m\.|mme|mr|monsieur|madame)?\s*[A-ZÉÈÀÂÎÔÇ][\w'’-]+(?:\s+[A-ZÉÈÀÂÎÔÇ][\w'’-]+){0,3})")


def _blank(raw: str, holes: bool = True) -> str:
    """La phrase sans ses dimensions de pièce ni ses ouvertures (`holes`) : restent les prestations, ou les objets d'un plan."""
    t = plain(raw).replace("m²", "m2")
    for rx in ((OPEN,) if holes else ()) + (TALL, ROOM, AREA):
        for m in filter(None, [dimensions(t)] if rx is ROOM else list(rx.finditer(t))):
            if rx is OPEN and not m[3] and (re.search(r"\b(?:pose|fourniture|changer|remplace\w*|peindre|peinture)\b[^,.;]{0,18}$", t[:m.start()]) or not re.search(r"\b(?:avec|une|un|et|deux|\d)\s*$", t[max(0, m.start() - 6):m.start(2)])):
                continue
            t = t[:m.start()] + " " * (m.end() - m.start()) + t[m.end():]
            raw = raw[:m.start()] + " " * (m.end() - m.start()) + raw[m.end():] if len(raw) == len(t) else t
    return raw


def rates(raw: str) -> list[dict]:
    """« Carrelage au sol 45 € du m², dépose 380 € au forfait » : deux tarifs."""
    text, out, last = plain(raw).replace("m²", "m2"), [], 0
    same = raw.replace("m²", "m2")
    for m in RATE.finditer(text):
        name = (same if len(same) == len(text) else text)[last:m.start()]
        last = m.end()
        name = re.sub(r"(?i)^[\s,;.:]*(?:et\s+)?(?:(?:ajoute|note|enregistre|mets|voici|change|modifie)\w*\s*(?:-moi)?\s*)?(?:(?:à|a|dans)?\s*(?:mes|nos|les|un|le|mon)\s+tarifs?\s*(?:de|du|pour|:|,)?\s*)?(?:tarifs?\s*(?:de|du|pour|:)?\s*)?(?:je (?:facture|prends|fais)\s+)?(?:(?:la|le|les|une?)\s+|l['’])?", "", name)
        name = re.sub(r"(?i)[\s,:=]*(?:(?:à|a|c'est|est|=|coûte|je (?:facture|prends)|passe)\s*)*$", "", name).strip(" ,;:.-")
        unit = next(u for u, rx in UNIT_WORDS if re.fullmatch(rx, m[2]))
        if 1 < len(name) <= 160:
            out.append({"nom": name, "unite": unit, "prix_ht": m[1].replace(",", ".")})
    return out


async def answer(auth: Auth, t: dict, raw: str, kind: str, ctx: dict | None = None, photos: list[UUID] | None = None) -> dict:
    """Sans IA. Même résultat pour les phrases courantes, et une question claire quand il manque quelque chose."""
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        await lots.need56(conn)
        known = await devis.items(conn)
    ctx = ctx or {}
    raw = chiffres(raw)   # « trois mètres vingt », écrit en lettres par le micro
    if kind == "tarif":
        found = rates(raw)
        if not found:
            if not known:
                return _reply("Votre liste de tarifs est vide. Dictez-les comme ça : « Carrelage au sol 45 € du m², dépose 380 € au forfait ».", ask=["Peinture des murs 18 € du m²"])
            return _reply(f"Voici vos {len(known)} tarif{'s' if len(known) > 1 else ''}." if len(known) > 1 else "Voici votre tarif.", rows=[rate_row(x) for x in known[:20]])
        out = await tool_rates(auth, t, tarifs=found)
        if "refus" in out:
            return _reply(out["refus"])
        n = len(out["enregistres"])
        return _reply(f"C'est noté : {n} tarif{'s' if n > 1 else ''} dans votre liste. Dites « Devis pour… » avec les dimensions de la pièce, je m'occupe du calcul." if n else "Je n'ai pas compris ce tarif. Dites par exemple « Carrelage au sol 45 € du m² ».", rows=out["ecran"], steps=[out["etape"]] if n else None)
    brief = ctx.get("brief") if ctx.get("intent") == kind else None
    if brief and ctx.get("said"):
        brief, raw = _complete(brief, raw, ctx["said"])
    said = " ; ".join(x for x in (brief, raw) if x)
    return await (_plan if kind == "plan" else _quote)(auth, t, said[:1500], raw, known, ctx, photos or [])


def _complete(brief: str, raw: str, asked: str) -> tuple[str, str]:
    """La réponse la plus courte suffit : « 2 m 50 » après la question sur la hauteur, « 150 € » après celle sur un prix, « 4 » après celle sur un nombre."""
    what, _, of = asked.partition(":")
    bare = plain(raw).strip(" .!")
    if what == "hauteur" and re.fullmatch(rf"(?:c'est |environ |elle fait )?{LEN}", bare):
        return brief, f"hauteur {bare}"
    number = re.fullmatch(rf"(?:c'est |environ |il y en a |mets |compte )?({NUM})\s*(?:€|euros?|e|u|m2|ml|h|unites?|heures?)?(?: ht)?", bare)
    if number and what == "prix" and of in brief:
        return brief.replace(of, f"{of} {number[1]} €", 1), ""
    if number and what == "nombre":
        return brief, f"{number[1]} {of}"
    return brief, raw


async def _name(auth: Auth, said: str) -> str:
    """Le client nommé dans la phrase. Écrit sans majuscule (« devis pour morel »), il n'est retenu que s'il a une fiche."""
    if (m := FOR.search(said)) and not NAMED.match(plain(m[1])):
        return m[1].strip()
    if m := re.search(r"\b(?:devis|plan)\b.{0,25}?\b(?:pour|chez)\s+((?:[a-z'-]{3,}\s?){1,2}?)\s*(?:[,;:]|$)", plain(said)):
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            if c := await _find_client(conn, m[1]):
                return clients.fullname(c)
    return ""


async def _quote(auth: Auth, t: dict, said: str, raw: str, known: list[dict], ctx: dict, photos: list[UUID]) -> dict:
    keep = lambda **k: {"intent": "devis", "brief": said, **k}
    if re.match(r"(?:envoie|envoyer|transmets|partage)\b", plain(raw)):
        return await _send(auth, t, raw, ctx.get("doc_id"))
    p, name = lire(said), await _name(auth, said)
    if ctx.get("doc_id"):   # le devis existe : « ajoute la dépose à 150 € », « remise de 5 % », « enlève la peinture »
        if (changed := await _amend(auth, raw, known, ctx["doc_id"])) is not None:
            return changed
        return _reply("Dites ce qu'il faut changer : « ajoute… », « enlève… », « remise de 5 % ». Ou « Nouveau devis pour… ».", context={"intent": "devis", "doc_id": ctx["doc_id"]})
    rest = _blank(said.replace(name, " ") if name else said)
    lines, asks, seen, wanted = [], [], set(), ""
    for chunk in filter(None, (c.strip() for c in CUT.split(rest))):
        price = re.search(rf"({NUM})\s*(?:€|euros?)", plain(chunk))
        left = words(NAMED.sub(" ", plain(re.sub(rf"{NUM}\s*(?:€|euros?)", " ", chunk))))
        if not left:
            continue
        it, several = pick(NAMED.sub(" ", plain(chunk)), known)
        count = re.search(r"\b(\d{1,4}(?:[.,]\d+)?)\s*(m2|ml|metres?|heures?|h|jours?)?\b", plain(chunk)) if not price else None
        qty = Decimal(count[1].replace(",", ".")) if count else None
        if several:
            asks.append(f"« {chunk} » : {' ou '.join(x['name'] for x in several)} ?")
        elif it and it["id"] in seen and qty is not None:   # « 4 prises », dit après coup
            lines = [x.model_copy(update={"qty": qty}) if str(x.item_id) == it["id"] else x for x in lines]
        elif it and it["id"] not in seen:
            seen.add(it["id"])
            lines.append(LineIn(item_id=it["id"], qty=qty, price_cents=devis.cents(Decimal(price[1].replace(",", ".")) * 100) if price else None))
        elif not it and price:
            label = re.sub(rf"(?i)\s*(?:à|a|pour)?\s*{NUM}\s*(?:€|euros?).*$", "", chunk).strip(" :,-")
            lines.append(LineIn(label=label[0].upper() + label[1:], unit="forfait", qty=1, price_cents=devis.cents(Decimal(price[1].replace(",", ".")) * 100)))
        elif not it:
            asks.append(f"Je n'ai pas de tarif pour « {chunk} ». Quel est votre prix ?")
            wanted = wanted or f"prix:{chunk}"
    if not known and not lines:
        return _reply("Commençons par vos tarifs : dictez-les, par exemple « Carrelage au sol 45 € du m², peinture des murs 18 € du m² ». Ensuite, je calcule vos devis.", context=keep())
    if asks:
        return _reply(asks[0], context=keep(said=wanted[:200]) if wanted and "Je n'ai pas de tarif" in asks[0] else keep())
    if not lines:
        return _reply("Quelles prestations dans ce devis ?", context=keep(), ask=[x["name"] for x in known[:4]])
    try:
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            c = await _find_client(conn, name) if name else None
            q = await devis.write(conn, auth, QuoteIn(client_id=c["id"] if c else None, client_name=name, title=f"Travaux, {p.nom[0].lower() + p.nom[1:]}" if p.nom and p.nom != "WC" else f"Travaux{', WC' if p.nom else ''}",
                                                      rooms=[RoomIn(**p.data())] if p.longueur or p.surface else [], lines=lines))
    except Incomplete as exc:
        first, of = exc.needs[0], re.search(r"« (.+) »", exc.needs[0])
        hint = "hauteur" if "hauteur" in first else f"nombre:{of[1]}" if of and first.startswith(("le nombre", "la quantité")) else ""
        return _reply(first if first.endswith("?") else f"Il me manque {first}.", context=keep(**({"said": hint} if hint else {})))
    except ValidationError:
        return _reply("Une des dimensions me paraît impossible. Redites-les, par exemple « 3 m sur 2,40, hauteur 2,50 ».", context={"intent": "devis"})
    return _reply(_said_quote(q), documents=[quote_doc(q)], context={"intent": "devis", "doc_id": q["id"]}, ask=["Remise de 5 %"] if not q["discount_pct"] else None, steps=["tarifs retrouvés", "surfaces calculées", f"devis {q['number']} créé"])


async def _send(auth: Auth, t: dict, raw: str, doc_id: str | None) -> dict:
    """« Envoie-le », « Envoie le devis à Morel » : une carte à confirmer, ou ce qui empêche l'envoi."""
    if not doc_id:
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            rows = await fetch_all(conn, "SELECT id, client_name FROM quote WHERE status IN ('brouillon', 'envoye') ORDER BY created_at DESC LIMIT 100")
        asked = set(re.findall(r"[a-z-]{3,}", plain(raw)))
        named = [r for r in rows if set(re.findall(r"[a-z-]{3,}", plain(r["client_name"]))) & asked]
        if not rows:
            return _reply("Vous n'avez pas encore de devis. Dites « Devis pour… » avec les dimensions et les prestations.")
        doc_id = str((named or rows)[0]["id"])
    out = await tool_send(auth, t, devis_id=doc_id)
    context = {"intent": "devis", "doc_id": doc_id}
    if "erreur" in out:
        return _reply(out["erreur"], context=context, rows=[{"title": "Ouvrir le devis", "sub": "PDF, partage, réglages de l'entreprise", "href": f"/app/devis?devis={doc_id}"}])
    return {**_reply("Je prépare l'envoi. Je le fais partir ?", context=context), "actions": [{"id": out["action_id"], "summary": out["resume"]}]}


async def _amend(auth: Auth, raw: str, known: list[dict], doc_id: str) -> dict | None:
    low = plain(raw).replace("m²", "m2")
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        r = await fetch_one(conn, "SELECT * FROM quote WHERE id = :i", i=UUID(doc_id))
    if not r or r["status"] != "brouillon":
        return None
    body, done = devis.again(r), ""
    if m := re.search(rf"\bremise (?:de )?({NUM})\s*(?:%|pour ?cents?)|({NUM})\s*(?:%|pour ?cents?) de remise", low):
        body.discount_pct, done = Decimal((m[1] or m[2]).replace(",", ".")), "remise appliquée"
        if body.discount_pct > 100:
            return _reply("Une remise ne peut pas dépasser 100 %.", context={"intent": "devis", "doc_id": doc_id})
    elif re.search(r"\b(?:sans|enleve|retire|supprime|annule) (?:la )?remise\b", low):
        body.discount_pct, done = Decimal(0), "remise retirée"
    elif m := re.match(r"(?:non,? )?(?:enleve|retire|supprime|sans)\w*\s+(.+)", low):
        kept = [x for x in body.lines if not (words(m[1]) & words(x.label or ""))]
        if len(kept) in (0, len(body.lines)):
            return _reply("Je ne trouve pas cette ligne dans le devis." if kept else "Il ne resterait rien dans ce devis : supprimez-le plutôt depuis la page Devis.", context={"intent": "devis", "doc_id": doc_id})
        body.lines, done = kept, "ligne retirée"
    elif m := re.match(r"(?:ajoute|rajoute|mets|plus)\w*\s+(?:aussi\s+)?(.+)", low):
        price, wish = re.search(rf"({NUM})\s*(?:€|euros?)", m[1]), raw[m.start(1):] if len(raw) == len(low) else m[1]   # avec ses accents
        chunk = re.sub(rf"(?i)\s*(?:à|a|pour)?\s*{NUM}\s*(?:€|euros?).*$", "", wish).strip(" .!")
        it, several = pick(chunk, known)
        count = re.search(r"\b(\d{1,4}(?:[.,]\d+)?)\b", chunk)
        if several:
            return _reply(f"Laquelle ? {' ou '.join(x['name'] for x in several)}", context={"intent": "devis", "doc_id": doc_id}, ask=[f"Ajoute {x['name']}" for x in several])
        cts = devis.cents(Decimal(price[1].replace(",", ".")) * 100) if price else None
        if not it and cts is None:
            return _reply(f"Je n'ai pas de tarif pour « {chunk} ». Dites-le avec son prix : « ajoute {chunk} à 150 € ».", context={"intent": "devis", "doc_id": doc_id})
        qty = Decimal(count[1].replace(",", ".")) if count else None
        body.lines.append(LineIn(item_id=it["id"], qty=qty, price_cents=cts) if it else LineIn(label=chunk[0].upper() + chunk[1:], unit="forfait", qty=1, price_cents=cts))
        done = "ligne ajoutée"
    else:
        return None
    try:
        async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
            q = await devis.write(conn, auth, body, UUID(doc_id))
    except Incomplete as exc:
        return _reply(f"Il me manque {exc.needs[0]}.", context={"intent": "devis", "doc_id": doc_id})
    return _reply(_said_quote(q), documents=[quote_doc(q)], context={"intent": "devis", "doc_id": doc_id}, steps=[done, "totaux recalculés"])


WALL = re.compile(r"\b(?:sur|contre|au)\s+(?:le\s+)?mur\s+(?:de\s+l'|de\s+|du\s+|d')?(droite|gauche|fond|entree|en face)\b|\bau (sol|centre de la piece)\b")
SIDE = re.compile(rf"(?:a\s+)?{LEN}\s+(?:du|de la|depuis (?:le|la)|a partir (?:du|de la))\s*(?:mur|cote|bord|angle|coin)?\s*(?:de\s+)?(gauche|droite?)\b")
NEXT = re.compile(rf"(?:a\s+{LEN}\s+)?(apres|a cote|a droite|avant|a gauche|au[- ]dessus|sous|en dessous|derriere)\s+(?:du|de la|de l'|des|de|le|la|l')\s*(.+)$")
HIGH = re.compile(rf"(?:a\s+)?{LEN}\s*(?:du sol|de haut\b|du bas|de hauteur\b)")
LEFT = re.compile(r"\b(?:a|tout a|cote|angle|coin)(?: de)?(?: la)? gauche\b|\bcontre le mur (?:de )?gauche\b")
SIZE3 = re.compile(rf"{LEN}{BY}{LEN}(?:{BY}{LEN})?")


SIDES = {"droite": "droite", "gauche": "gauche", "fond": "fond", "entree": "face", "en face": "face"}
BACK = re.compile(rf"(?:a\s+)?{LEN}\s+(du mur du fond|du fond|depuis le (?:mur du )?fond|des meubles)\b")
ROW = re.compile(r"\b(?:tous? |toutes? )?(?:de (gauche|droite) a (?:gauche|droite)|dans (?:cet |l')ordre|cote a cote|a la suite|alignee?s)\b")
FEEDS = re.compile(r"\balimentations?\b|\breseaux\b|\b(?:les|des) (?:prises|arrivees)\b|\bplomberie\b|\belectricite\b|\bplan technique complet\b")


def objects(said: str, lost: list[str] | None = None, feeds: bool = False) -> list[Objet]:
    """« meuble vasque de 120 à 40 cm du mur de gauche, miroir au-dessus de la vasque, WC à 30 cm de la droite », ou « de gauche à droite : frigo 60, évier 80, tiroirs 40 ».
    `lost` reçoit les objets dont la place n'est pas dite. `feeds` : Veanio place les alimentations, « les prises » sans place n'est donc pas une question."""
    out: list[Objet] = []
    said = " ".join(said.split())
    row = ROW.search(plain(said)) if len(plain(said)) == len(said) else None
    if row:   # un linéaire dicté dans l'ordre : chaque meuble suit le précédent
        said = f"{said[:row.start()]}, {said[row.end():].lstrip(' :,')}"
    back, last, here = bool(row and row[1] == "droite"), "", "fond"
    for chunk in filter(None, (c.strip() for c in CUT.split(said))):
        low = plain(chunk).replace("m²", "m2")
        if re.match(r"(?:la |le |une |un |ma |mon )?(?:piece|mur|hauteur|plafond)\b", low) and not WALL.search(low):
            continue
        if NAMED.fullmatch(re.sub(r"^(?:la|le|les|un|une|ma|mon)\s+|^plan (?:de (?:la )?|du )?", "", low).strip()):   # « toilettes 1 m 20 par 1 m 60 » : la pièce, pas la cuvette
            continue
        high = HIGH.search(low)
        if high:
            low = low.replace(high[0], " ")
        behind = BACK.search(low) if re.search(r"\bilots?\b|\bau (?:sol|centre de la piece)\b", low) else None   # « à 1 m 20 des meubles », « à 180 cm du mur du fond »
        if behind:
            low = low.replace(behind[0], " ")
        near = NEXT.search(low)
        head = low[:near.start()] if near else low
        names = [k for k in NOMS if re.search(rf"\b{re.escape(k.rstrip('s'))}", head)]
        if not names:
            if row and (w := WALL.search(low)) and w[1]:   # « sur le mur de gauche, dans l'ordre : … »
                here, last = SIDES[w[1]], ""
            elif out and (high or SIDE.search(low)):   # « … et à 1 m de la gauche » : la suite de l'objet précédent
                s = SIDE.search(low)
                out[-1] = out[-1].model_copy(update=({"bas": au_millimetre(high, 1)} if high else {}) | ({"depuis": "droite" if s[6].startswith("droit") else "gauche", "distance": au_millimetre(s, 1), "repere": ""} if s else {}))
                if s and lost and lost[-1] == out[-1].nom:
                    lost.pop()
            continue
        key = max(names, key=lambda k: (len(k), -head.find(k.rstrip("s"))))
        shown = re.search(rf"\b{re.escape(key.rstrip('s'))}\w*", plain(chunk))
        name = chunk[shown.start():shown.end()] if shown and len(chunk) == len(plain(chunk)) else key   # avec ses accents, comme il a été dit
        o: dict[str, Any] = {"nom": "WC" if key == "wc" else name, "mur": here, "forme": forme(key)}
        if w := WALL.search(low):
            o["mur"] = SIDES.get(w[1] or "", "sol")
        if o["forme"] == "ilot":
            o["mur"] = "sol"
        if behind and o["mur"] == "sol":
            o["recul"] = au_millimetre(behind, 1) + (60 if behind[6] == "des meubles" else 0)
        body = head
        if (s := SIDE.search(low)) and not near:
            o["depuis"], o["distance"], body = s[6][:6].replace("droit", "droite").replace("droitee", "droite"), au_millimetre(s, 1), body.replace(s[0], " ")
        elif near:
            o["depuis"] = "au_dessus" if near[6].startswith("au") else "derriere" if near[6] == "derriere" else "sous" if near[6] in ("sous", "en dessous") else "avant" if near[6] in ("avant", "a gauche") else "apres"
            o["repere"] = re.sub(r"[,;.].*$", "", near[7]).strip()
            if far := re.search(rf"\s+a\s+{LEN}\s*$", o["repere"]):   # « à droite de l'évier à 60 cm »
                o["repere"], o["distance"] = o["repere"][:far.start()], au_millimetre(far, 1)
            o["repere"] = o["repere"][:60]
            if near[1]:
                o["distance"] = au_millimetre(near, 1)
        elif re.search(r"\b(?:centre\w*|au milieu)\b", low):
            o["depuis"] = "centre"
        elif re.search(r"\b(?:a|tout a|cote) droite\b|\bdans l'angle droit\b", low):
            o["depuis"] = "droite"
        elif feeds and o["forme"] in POINTS:
            continue
        elif row and not LEFT.search(low) and o["forme"] in FORMES and FORMES[o["forme"]].y < 60 and o["forme"] not in ("porte", "ilot"):
            o |= {"depuis": "avant" if back else "apres", "repere": last} if last and not w else {"depuis": "droite" if back else "gauche"}
        elif not LEFT.search(low) and not o.get("recul") and lost is not None:
            lost.append(o["nom"])
        if row and o["forme"] in FORMES and FORMES[o["forme"]].y < 60 and o["mur"] != "sol" and o["forme"] != "porte":
            last = o["nom"]
        if o["forme"] == "porte":
            if h := re.search(r"\bcharnieres? (?:a |de )?(?:la )?(gauche|droite)\b", low):
                o["charnieres"] = h[1]
            if re.search(r"\bvers l'exterieur\b", low):
                o["ouvre"] = "exterieur"
        if high:
            o["bas"] = au_millimetre(high, 1)
        if m := SIZE3.search(body):
            o["largeur"], o["hauteur"] = au_millimetre(m, 1), au_millimetre(m, 6)
            if m[11]:
                o["profondeur"] = au_millimetre(m, 11)
            elif o["forme"] == "ilot":   # un îlot se dit vu de dessus : longueur × profondeur
                o["profondeur"] = o.pop("hauteur")
        elif m := re.search(rf"\b(?:de|en|fait|largeur|{re.escape(key)}s?)\s+{LEN}", body):
            o["largeur"] = au_millimetre(m, 1)
        waiting = next((x for x in lost or [] if plain(x) == plain(o["nom"])), None) if o.get("depuis") or LEFT.search(low) else None
        if waiting and lost:   # la place arrive dans la réponse suivante : elle complète l'objet déjà nommé
            old = next(k for k, x in enumerate(out) if x.nom == waiting)
            out[old] = out[old].model_copy(update={k: v for k, v in Objet(**o).model_dump().items() if k in o and k != "nom"})
            lost.remove(waiting)
            continue
        out.append(Objet(**o))
    return out


async def _plan(auth: Auth, t: dict, said: str, raw: str, known: list[dict], ctx: dict, photos: list[UUID]) -> dict:
    ids = [str(x) for x in photos] or ctx.get("photos") or []
    keep = {"intent": "plan", "brief": said, **({"photos": ids} if ids else {})}
    p, name = lire(said, au_millimetre), await _name(auth, said)
    if not p.longueur and (m := re.search(rf"\bmur\b[^\d]{{0,20}}{LEN}|{LEN}\s+de (?:mur|long|large)", plain(said))):
        p.longueur = au_millimetre(m, 1 if m[1] else 6)
    rest, feeds = _blank(said, holes=False), bool(FEEDS.search(plain(said)))
    lost: list[str] = []
    things = objects(rest, lost, feeds)
    if not p.longueur:
        return _reply(f"{'Photo bien reçue. ' if photos else ''}Quelles sont les dimensions ? Par exemple « mur de 3 m, hauteur 2,50 », ou la pièce entière : « 3 m sur 2,40, hauteur 2,50 ».", context=keep)
    if not things:
        return _reply("Que faut-il placer, et où ? Par exemple « meuble vasque de 120 à 40 cm du mur de gauche, miroir au-dessus, WC à 30 cm de la droite ».", context=keep)
    if lost:   # une place non dite se demande : la mettre à gauche en silence donnerait un plan faux
        return _reply(f"Où placer {' et '.join(lost[:3])} ? Par exemple « {lost[0]} à 40 cm du mur de gauche », « {lost[0]} centré » ou « à droite de… ».", context=keep)
    try:
        plan = Plan(titre=" ".join(x for x in (p.nom or "Plan", name) if x), piece=p.nom, longueur=p.longueur, largeur=None if p.seul else p.largeur, hauteur=p.hauteur, objets=things, alimentations=feeds)
        plans.dessiner(plan)
    except Impossible as exc:
        return _reply(str(exc), context=keep)
    except ValidationError:
        return _reply("Une des dimensions me paraît impossible. Redites-les en centimètres ou en mètres.", context={"intent": "plan"})
    async with tx(tenant_id=auth.tenant_id, user_id=auth.user_id) as conn:
        c = await _find_client(conn, name) if name else None
        d = await plans.write(conn, auth, plans.PlanIn(plan=plan, client_id=c["id"] if c else None, client_name=name, photo_ids=ids))
    walls = len(d["views"]) - 1
    return _reply(f"Plan prêt : {'la vue de face' if walls == 1 else f'{walls} vues de face'} et la vue de dessus, cotées en millimètres." + (" Relisez les points signalés sous le dessin." if d["alerts"] else ""), documents=[plan_doc(d)], context=keep, steps=["mesures lues", f"{len(things)} élément{'s' if len(things) > 1 else ''} placé{'s' if len(things) > 1 else ''}", "plan dessiné"])


__all__ = ["MURS", "RULES", "TOOLS", "answer", "concerns"]
