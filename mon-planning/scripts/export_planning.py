#!/usr/bin/env python3
"""Convertit le classeur « Planning Mover & Takeover » en planning.json chiffré, lu par l'application.

    CODE_EQUIPE=XXXX-XXXX-XXXX python3 -I scripts/export_planning.py planning.xlsx public/planning.json

Le dépôt est public : ni le classeur, ni le code d'équipe, ni le JSON en clair ne doivent y être ajoutés.
Le classeur doit avoir été enregistré par Excel (les valeurs calculées sont lues telles quelles).
"""
import argparse, base64, datetime as dt, hashlib, json, os, re, sys, unicodedata
from openpyxl import load_workbook
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ITER = 20000
ACTIVITES = {"IN": "Entrant", "OUT": "Sortant", "MIX": "Appels", "PAUSE": "Pause déjeuner", "COACH": "Coaching",
             "ADMIN": "Administratif", "ONBOARD": "Onboarding", "WEEK": "Weekly", "WALL": "Weekly All",
             "INTERNE": "Hors file"}
# Tout autre statut est exporté comme « Absence » : aucun motif personnel ne sort du classeur.
STATUTS = {"Présent", "Onboarding", "Congés", "RTT", "Formation", "Férié"}


def minutes(v):
    if isinstance(v, dt.time):
        return v.hour * 60 + v.minute
    h, m = str(v).split(":")[:2]
    return int(h) * 60 + int(m)


def segments(ligne, cols, col1145):
    """Fusionne les demi-heures en blocs [début, fin, activité]."""
    bruts = []
    for c, m in cols:
        code = ligne[c]
        if code in (None, ""):
            continue
        if code == "WQ":  # Weekly All jusqu'à 11 h 45, puis reprise
            bruts.append((m, m + 15, "WALL"))
            suite = ligne[col1145]
            if suite not in (None, ""):
                bruts.append((m + 15, m + 30, suite))
            continue
        bruts.append((m, m + 30, code))
    out = []
    for d, f, code in bruts:
        if code not in ACTIVITES:
            sys.exit(f"Activité inconnue dans le classeur : {code!r}")
        if out and out[-1][1] == d and out[-1][2] == code:
            out[-1][1] = f
        else:
            out.append([d, f, code])
    return out


def lire(chemin):
    wb = load_workbook(chemin, data_only=True)
    agents, jours, alertes = {}, {}, []
    for feuille, service in (("Planning MO", "Mover"), ("Planning TO", "Takeover")):
        ws = wb[feuille]
        tete = [c.value for c in ws[6]]
        col = {n: i for i, n in enumerate(tete) if n}
        cols = [(i, minutes(n)) for i, n in enumerate(tete) if isinstance(n, str) and re.fullmatch(r"\d\d:\d\d", n)]
        assert len(cols) == 22, "Grille horaire inattendue"
        for l in ws.iter_rows(min_row=7, values_only=True):
            date, ident, nom, statut = l[col["Date"]], l[col["ID"]], l[col["Agent"]], l[col["Statut effectif"]]
            if not date or not nom or statut == "Hors effectif":
                continue
            agents[ident] = {"nom": nom, "service": service}
            if statut not in STATUTS:
                statut = "Absence"
            segs = segments(l, cols, col["Activité 11 h 45"]) if statut in ("Présent", "Onboarding") else []
            cle = date.strftime("%Y-%m-%d")
            if segs:
                if (segs[0][0], segs[-1][1]) != (minutes(l[col["Début"]]), minutes(l[col["Fin"]])) and statut == "Présent":
                    alertes.append(f"{cle} {nom} : grille {segs[0][0]}-{segs[-1][1]} ≠ début/fin")
                p = [s for s in segs if s[2] == "PAUSE"]
                if len(p) != 1 or p[0][1] - p[0][0] != 60 or (statut == "Présent" and p[0][0] != minutes(l[col["Déjeuner"]])):
                    alertes.append(f"{cle} {nom} : pause {p} ≠ déjeuner {l[col['Déjeuner']]}")
                if any(a[1] != b[0] for a, b in zip(segs, segs[1:])):
                    alertes.append(f"{cle} {nom} : trou dans la journée")
            elif statut in ("Présent", "Onboarding"):
                alertes.append(f"{cle} {nom} : {statut} sans horaire")
            jours.setdefault(cle, {})[ident] = [statut, segs]
    return agents, jours, alertes


def compacter(agents, jours):
    """Les journées types se répètent : on les stocke une fois et on les désigne par leur numéro."""
    types, index, compact = [], {}, {}
    for d in sorted(jours):
        compact[d] = {}
        for a, j in jours[d].items():
            k = json.dumps(j, ensure_ascii=False)
            if k not in index:
                index[k] = len(types)
                types.append(j)
            compact[d][a] = index[k]
    return {"agents": agents, "types": types, "jours": compact}


def normaliser(code):
    return re.sub(r"[^A-Z0-9]", "", code.upper())


def main():
    p = argparse.ArgumentParser()
    p.add_argument("classeur"); p.add_argument("sortie")
    a = p.parse_args()
    code = normaliser(os.environ.get("CODE_EQUIPE", ""))
    if len(code) < 12:
        sys.exit("CODE_EQUIPE manquant (12 caractères minimum).")
    agents, jours, alertes = lire(a.classeur)
    for x in alertes:
        print("ATTENTION", x, file=sys.stderr)
    donnees = compacter(agents, jours) | {"activites": ACTIVITES}
    clair = json.dumps(donnees, ensure_ascii=False, separators=(",", ":")).encode()
    # Sel fixe : la clé déjà enregistrée sur les téléphones reste valable d'une mise à jour à l'autre.
    sel = b"mon-planning-equipe-v1"
    cle = hashlib.pbkdf2_hmac("sha256", code.encode(), sel, ITER, 32)
    iv = os.urandom(12)
    b64 = lambda b: base64.b64encode(b).decode()
    with open(a.sortie, "w") as f:
        json.dump({"v": 1, "maj": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "iter": ITER,
                   "sel": sel.decode(), "iv": b64(iv), "data": b64(AESGCM(cle).encrypt(iv, clair, None))}, f)
    print(len(agents), "agents,", len(jours), "jours,", len(donnees["types"]), "journées types,", len(clair), "octets,",
          len(alertes), "alertes", min(jours), max(jours))


if __name__ == "__main__":
    main()
