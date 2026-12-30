"""Photographie la vraie application Android sur un émulateur, avec un salon fictif : pour le site (mobile-application, mobile-app-agenda,
mobile-app-rendez-vous) et pour relire les écrans après un changement de style. Même préparation que appels_android.py.

    python venio/e2e/captures_app.py application.apk        (images dans $CAPTURES)
"""
import sys
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from appels_android import APP, adb, find, prepare, scroll, shell, shot, site, sql, tap, wait


def relancer() -> None:
    shell(f"am force-stop {APP}")
    shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1")
    fin = time.time() + 120
    while time.time() < fin and not find("Menu", exact=True):   # l'émulateur perd parfois son lien avec le serveur : on le refait
        adb("reverse", "tcp:3000", "tcp:3000")
        if find("Réessayer", exact=True):
            tap("Réessayer", exact=True)
        time.sleep(3)
    wait("Menu", 30)
    time.sleep(5)


def main(apk: str) -> None:
    adb("reverse", "tcp:3000", "tcp:3000", check=True)
    prepare(apk)
    shell("settings put global sysui_demo_allowed 1")
    for c in ("enter", "clock -e hhmm 1230", "battery -e level 100 -e plugged false", "network -e wifi show -e level 4 -e mobile hide", "notifications -e visible false"):
        shell(f"am broadcast -a com.android.systemui.demo -e command {c}")
    services, equipe, moi = site("/settings/services"), site("/settings/resources"), site("/auth/me")
    jour = datetime.now(ZoneInfo(moi["tenant"]["timezone"])).replace(hour=0, minute=0, second=0, microsecond=0)
    for n, (prenom, nom, h, m, k) in enumerate((("Inès", "Moreau", 9, 0, 0), ("Hugo", "Bernard", 11, 0, 1), ("Manon", "Girard", 14, 30, 0), ("Karim", "Haddad", 16, 0, 3), ("Emma", "Faure", 17, 15, 4))):
        site("/agenda/bookings", {"service_id": services[k % len(services)]["id"], "resource_id": equipe[0]["id"], "start": (jour + timedelta(hours=h, minutes=m)).isoformat(), "first_name": prenom, "last_name": nom,
                                  "phone": f"06 12 34 57 {n:02d}", "email": "", "address": "", "note": "", "notify": False, "promo": False, "force": True, "repeat_weeks": 0, "repeat_count": 1})
    relancer()
    shot("mobile-application")
    scroll(); shot("accueil-suite")
    for onglet in ("Agenda", "Demandes", "Clients", "Menu"):
        tap(onglet, exact=True); time.sleep(3); shot("mobile-app-agenda" if onglet == "Agenda" else onglet.lower())
        if onglet == "Agenda":
            tap("Karim"); time.sleep(2); shot("mobile-app-rendez-vous"); shell("input keyevent KEYCODE_BACK"); time.sleep(1)
        if onglet == "Clients":
            tap("Rechercher un client"); time.sleep(1); shot("clients-recherche"); shell("input keyevent KEYCODE_BACK"); tap("Fermer la recherche"); time.sleep(1)
    scroll(); shot("menu-suite")
    if find("Réponse automatique aux appels manqués"):
        tap("Réponse automatique aux appels manqués"); time.sleep(4); shot("reponse"); scroll(); shot("reponse-suite"); shell("input keyevent KEYCODE_BACK"); time.sleep(2)
    if find("Stock", exact=True):
        tap("Stock", exact=True); time.sleep(8); shot("page-du-site")
        shell("input keyevent KEYCODE_BACK")
    # Le soir : la ville la nuit.
    ailleurs = (19 - datetime.now(ZoneInfo("UTC")).hour + 12) % 24 - 12
    sql(f"UPDATE tenant SET timezone = 'Etc/GMT{-ailleurs:+d}'")
    relancer(); shot("accueil-soir")
    shell(f"am force-stop {APP}"); shell("settings put global animator_duration_scale 1"); shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1")
    for n in range(1, 7):   # l'introduction, image par image
        shot(f"intro-{n}")


main(sys.argv[1])
