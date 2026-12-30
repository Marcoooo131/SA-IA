"""Le banc du client exigeant : un vrai Veanio de test, une entreprise déjà remplie, et une conversation à tenir.

Rien ne touche la production : base jetable, aucun envoi réel. Mode d'emploi dans README.md.

    python e2e/server.py &                                    # l'API de test, port 8000 (VENIO_TEST_ADMIN_URL requis)
    python exigeant/salon.py ouvrir coiffure                  # une entreprise neuve, avec clients, rendez-vous et appels manqués
    python exigeant/salon.py dire "Mets Nora jeudi à 14h"     # la conversation garde son fil d'une phrase à l'autre
    python exigeant/salon.py oui | non                        # accepter ou refuser la dernière carte
    python exigeant/salon.py agenda | clients                 # ce qui a vraiment changé, lu par les écrans
"""
import json
import os
import secrets
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import httpx
import psycopg

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "e2e"))
from server import url  # noqa: E402

API = os.environ.get("VENIO_API", "http://localhost:8000")
STATE = Path(os.environ.get("VENIO_EXIGEANT_ETAT", "/tmp/client-exigeant.json"))   # un fichier par client : plusieurs peuvent parler en même temps
PASSWORD = "motdepasse-solide"
# Prénom, nom, dernière visite (jours), e-mail, téléphone. Deux Sophie, un nom composé, une cliente sans e-mail : comme dans la vraie vie.
PEOPLE = [("Nora", "Benali", -30, True, True), ("Sophie", "Martin", -20, True, True), ("Sophie", "Le Goff", -45, True, True), ("Jean-Pierre", "Morvan", -120, True, True),
          ("Inès", "Faure", -150, True, False), ("Yvonne", "Kerbrat", -14, False, True), ("Karim", "Haddad", -200, True, True), ("Rose", "Petit", -7, True, True)]


def client(state: dict | None = None) -> httpx.Client:
    c = httpx.Client(base_url=API, timeout=30)
    if state:
        r = c.post("/api/auth/login", json={"email": state["email"], "password": PASSWORD})
        r.raise_for_status()
    return c


def open_shop(trade: str) -> None:
    c, mail = httpx.Client(base_url=API, timeout=30), f"{secrets.token_hex(5)}@venio-tests.fr"
    r = c.post("/api/auth/signup", json={"email": mail, "password": PASSWORD, "full_name": "Maëlle Kerbrat", "company_name": f"Chez Maëlle {secrets.token_hex(2)}", "vertical": trade, "accept_terms": True})
    r.raise_for_status()
    slug = c.get("/api/settings/profile").json()["slug"]
    with psycopg.connect(url(), autocommit=True) as db:
        t = db.execute("SELECT id FROM tenant WHERE slug = %s", (slug,)).fetchone()[0]
        svc = [x[0] for x in db.execute("SELECT id FROM service WHERE tenant_id = %s ORDER BY created_at", (t,)).fetchall()]
        res = db.execute("SELECT id FROM resource WHERE tenant_id = %s LIMIT 1", (t,)).fetchone()[0]
        for i, (first, last, days, email, tel) in enumerate(PEOPLE):
            start = datetime.now(timezone.utc).replace(hour=8 + i, minute=0, second=0, microsecond=0) + timedelta(days=days)
            contact = db.execute("INSERT INTO contact (tenant_id, first_name, last_name, email, phone) VALUES (%s, %s, %s, %s, %s) RETURNING id",
                                 (t, first, last, f"{first.lower()}.{secrets.token_hex(2)}@exemple.fr" if email else None, f"+3363998{i:04d}" if tel else None)).fetchone()[0]
            case = db.execute("INSERT INTO case_file (tenant_id, contact_id, service_id, status) VALUES (%s, %s, %s, 'done') RETURNING id", (t, contact, svc[i % len(svc)])).fetchone()[0]
            end = start + timedelta(minutes=45)
            db.execute("INSERT INTO booking (tenant_id, case_file_id, service_id, resource_id, starts_at, ends_at, time_range, status) VALUES (%s, %s, %s, %s, %s, %s, tstzrange(%s, %s), 'completed')",
                       (t, case, svc[i % len(svc)], res, start, end, start, end))
        line = db.execute("INSERT INTO telephony_line (tenant_id, label, mode, provider) VALUES (%s, 'Test', 'simulator', 'simulator') RETURNING id", (t,)).fetchone()[0]
        for n, minutes in (("+33611000001", 12), ("+33639980000", 95)):   # un inconnu, puis Nora
            call = db.execute("INSERT INTO call (tenant_id, line_id, provider, provider_call_id, from_number, outcome, started_at) VALUES (%s, %s, 'simulator', gen_random_uuid()::text, %s, 'missed',"
                              " now() - make_interval(mins => %s)) RETURNING id", (t, line, n, minutes)).fetchone()[0]
            db.execute("INSERT INTO missed_call_recovery (tenant_id, call_id, from_number, decision, created_at) VALUES (%s, %s, %s, 'not_sent', now() - make_interval(mins => %s))", (t, call, n, minutes))
    # Des rendez-vous à venir, posés par l'agenda comme le ferait un professionnel.
    known, booked = {p["first_name"] + " " + p["last_name"]: p["key"] for p in c.get("/api/clients").json()["clients"]}, 0
    for who, after, which in (("Nora Benali", 1, 0), ("Rose Petit", 1, 3), ("Sophie Martin", 2, 1), ("Yvonne Kerbrat", 4, 2)):
        days = c.get("/api/agenda/slots", params={"service_id": str(svc[0]), "from": str(date.today() + timedelta(days=after)), "days": 7}).json()["days"]
        slot = next((d["slots"][min(which * 2, len(d["slots"]) - 1)] for d in days if d["slots"]), None)
        if slot:
            booked += c.post("/api/agenda/bookings", json={"service_id": str(svc[0]), "resource_id": str(res), "start": slot["start"], "client_key": known[who]}).status_code == 201
    STATE.write_text(json.dumps({"email": mail, "context": None, "cards": []}))
    print(f"Entreprise ouverte : {trade}, {len(PEOPLE)} clients, {booked} rendez-vous à venir, 2 appels manqués.")
    print("Prestations : " + ", ".join(f"{s['name']} ({s['duration_min']} min)" for s in c.get("/api/settings/services").json()))
    print(f"Connexion au site (http://localhost:3000/connexion) : {mail} / {PASSWORD}")


def show(out: dict) -> None:
    print(f"VEANIO : {out['text']}")
    for r in out.get("rows", []):
        print(f"   · {r['title']}" + (f" : {r['sub']}" if r.get("sub") else ""))
    for a in out.get("actions", []):
        print(f"   [carte à confirmer] {a['summary']}")
    if out.get("suggestions"):
        print(f"   (boutons : {' | '.join(out['suggestions'])})")


def main(what: str, *words: str) -> None:
    if what == "ouvrir":
        return open_shop(words[0] if words else "coiffure")
    state = json.loads(STATE.read_text())
    c = client(state)
    if what == "dire":
        r = c.post("/api/assistant/ask", json={"turns": [{"role": "user", "text": " ".join(words)}], "context": state["context"]})
        if r.status_code != 200:
            return print(f"ERREUR {r.status_code} : {r.text[:400]}")
        out = r.json()
        show(out)
        state |= {"context": out.get("context"), "cards": out.get("actions", [])}
    elif what in ("oui", "non"):
        for a in state["cards"]:
            r = c.post(f"/api/assistant/{a.get('path') or 'actions/' + a['id']}/{'confirm' if what == 'oui' else 'cancel'}")
            print(f"{'FAIT' if r.status_code == 200 else 'REFUSÉ'} : {r.text[:300]}")
        if not state["cards"]:
            print("Aucune carte en attente.")
        state["cards"] = []
    elif what == "agenda":
        d = c.get("/api/agenda", params={"from": str(date.today()), "to": str(date.today() + timedelta(days=21))}).json()
        for b in sorted(d["bookings"], key=lambda b: b["starts_at"]):
            print(f"{b['starts_at']} {b['first_name']} {b['last_name']}, {b['service_name']}, {b['status']}")
    elif what == "clients":
        for p in c.get("/api/clients").json()["clients"]:
            print(f"{p['first_name']} {p['last_name']}, {p['email'] or 'sans e-mail'}, {p['phone'] or 'sans téléphone'}, {p['visits']} visite(s)")
    else:
        return print(__doc__)
    STATE.write_text(json.dumps(state))


if __name__ == "__main__":
    main(*(sys.argv[1:] or ["aide"]))
