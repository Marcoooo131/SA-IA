"""Réponse automatique aux appels manqués, sur un vrai Android (émulateur) avec la vraie application et le vrai serveur.

Les appels sont produits par le modem de l'émulateur : Android sonne, écrit son journal et prévient les applications comme sur un
téléphone. Les SMS partent vers ce même modem, relié à aucun opérateur : aucun message réel ne peut être envoyé.

Usage (voir .github/workflows/veanio-appels.yml) : python venio/e2e/appels_android.py application.apk
"""
import json
import os
import re
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from http.cookiejar import CookieJar
from pathlib import Path

API = "http://127.0.0.1:8000/api"
APP = "fr.veanio.app"
SHOTS = Path(os.environ.get("CAPTURES", "captures"))
RESULTS: list[tuple[str, bool, str]] = []


def adb(*args: str, check: bool = False, timeout: int = 60) -> str:
    r = subprocess.run(["adb", *args], capture_output=True, text=True, timeout=timeout)
    if check and r.returncode:
        raise RuntimeError(f"adb {' '.join(args)} : {r.stderr or r.stdout}")
    return r.stdout


def shell(cmd: str, **kw) -> str:
    return adb("shell", cmd, **kw)


class Site:
    """Le professionnel sur veanio.fr : ce qu'il voit dans son historique."""

    def __init__(self):
        self.open = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar())).open

    def __call__(self, path: str, body=None, method: str | None = None):
        req = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method or ("GET" if body is None else "POST"),
                                     headers={"Content-Type": "application/json"})
        try:
            with self.open(req, timeout=20) as r:
                return json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"{path} : {e.code} {e.read().decode()[:300]}") from None


site = Site()


# ------------------------------------------------------------------ écran

def nodes() -> list[tuple[str, tuple[int, int], dict]]:
    for _ in range(4):
        shell("uiautomator dump /sdcard/ui.xml")
        xml = shell("cat /sdcard/ui.xml")
        if "<hierarchy" in xml:
            out = []
            for n in ET.fromstring(xml[xml.index("<?xml"):] if "<?xml" in xml else xml).iter("node"):
                a = n.attrib
                x1, y1, x2, y2 = map(int, re.findall(r"\d+", a["bounds"]))
                out.append((a.get("text") or a.get("content-desc") or "", ((x1 + x2) // 2, (y1 + y2) // 2), a))
            return out
        time.sleep(1)
    return []


def find(label: str, exact: bool = False):
    for text, pos, a in nodes():
        if (text == label if exact else label.lower() in text.lower()) and pos != (0, 0):
            return pos
    return None


def wait(label: str, seconds: int = 30, exact: bool = False):
    end = time.time() + seconds
    while time.time() < end:
        if pos := find(label, exact):
            return pos
        time.sleep(1)
    raise RuntimeError(f"« {label} » n'apparaît pas à l'écran. Visible : {[t for t, *_ in nodes() if t][:40]}")


def tap(label: str, seconds: int = 30, exact: bool = False) -> None:
    x, y = wait(label, seconds, exact)
    shell(f"input tap {x} {y}")
    time.sleep(1.2)


def steady(label: str, seconds: int = 20) -> None:
    """Le clavier se referme et la page glisse : attendre que le bouton ne bouge plus, sinon l'appui tombe à côté."""
    end, was = time.time() + seconds, None
    while time.time() < end:
        now = find(label)
        if now and now == was:
            return
        was = now
        time.sleep(0.5)


def scroll(times: int = 1) -> None:
    for _ in range(times):
        shell("input swipe 540 1700 540 700 350")
        time.sleep(0.8)


REPLY, REPLY_PT = "Réponse automatique aux appels manqués", "Resposta automática às chamadas perdidas"


def open_reply(picture: str = "", title: str = REPLY) -> None:
    """Menu, puis « Réponse automatique aux appels manqués », en faisant défiler autant qu'il faut."""
    tap("Menu", exact=True)
    for _ in range(6):
        pos = find(title)
        if pos and 300 < pos[1] < 1850:      # vraiment visible : au-dessus de la barre d'onglets
            break
        scroll()
    if picture:
        shot(picture)
    tap(title)


def shot(name: str) -> None:
    SHOTS.mkdir(parents=True, exist_ok=True)
    with open(SHOTS / f"{name}.png", "wb") as f:
        subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=f, timeout=40)


# ------------------------------------------------------------------ téléphone

def ring(number: str, seconds: float = 8) -> None:
    """Un client appelle et raccroche : personne n'a décroché."""
    adb("emu", "gsm", "call", number)
    time.sleep(seconds)
    adb("emu", "gsm", "cancel", number)


def sms_sent() -> list[str]:
    """SMS réellement confiés au réseau par Android (boîte d'envoi du système)."""
    out = shell("content query --uri content://sms --projection address:type:body")
    return re.findall(r"address=([+\d]+), type=[2456]", out)


def content(args: str) -> str:
    """Le journal d'appels n'est lisible par la console qu'à partir d'Android 11 ; avant, on passe par le compte root de l'émulateur."""
    return shell(("" if int(shell("getprop ro.build.version.sdk").strip()) >= 30 else "su 0 ") + f"content {args}")


def journal() -> str:
    return content("query --uri content://call_log/calls --projection number:type:duration:date").strip()


def allow(permission: str) -> None:
    """Autorisation rendue, et écrite pour de bon par Android (il le fait avec quelques secondes de retard)."""
    shell(f"pm grant {APP} android.permission.{permission}")
    time.sleep(12)


def calls() -> list[dict]:
    return [c for c in site("/missed-calls/calls") if not c["is_test"]]


def last(number: str | None, seconds: int = 60, until=lambda c: c["decision"] != "pending" and c["phone_status"] not in ("to_send",)) -> dict:
    end, seen = time.time() + seconds, None
    while time.time() < end:
        for c in calls():
            if c["number_tel"] == number:
                seen = c
                if until(c):
                    return c
        time.sleep(1.5)
    raise RuntimeError(f"rien pour {number} en {seconds} s (vu : {seen and {k: seen[k] for k in ('decision', 'reason', 'phone_status', 'phone_error')}})\nJournal :\n{journal()}")


def e164(number: str) -> str:
    return "+33" + number[1:]


def closed() -> None:
    """Application fermée : retour à l'accueil, puis processus arrêté comme le fait Android quand il manque de mémoire."""
    shell("input keyevent KEYCODE_HOME")
    time.sleep(2)
    shell(f"am kill {APP}")
    time.sleep(1.5)


def journal_app() -> None:
    """Ce que le téléphone dit de l'application : tourne-t-elle, a-t-elle planté, et ses dernières lignes."""
    print(f"application : pid {shell(f'pidof {APP}').strip() or 'aucun'} | {shell('dumpsys activity activities | grep -m1 -E ' + chr(39) + 'topResumedActivity|mResumedActivity' + chr(39)).strip()}")
    print("plantages :", shell("logcat -b crash -d | tail -45").strip() or "aucun")
    print(shell("logcat -d -t 3000 | grep -E 'ReactNativeJS|Veanio|fr.veanio|SpeechRecog|chromium|ANR in|lowmemorykiller' | grep -v AccessibilityNodeInfoDumper | tail -40"), flush=True)


def scenario(title: str):
    def run(fn):
        print(f"\n--- {title}", flush=True)
        t = time.time()
        try:
            note = fn() or ""
            RESULTS.append((title, True, note))
            print(f"    OK {note} ({time.time() - t:.0f} s)", flush=True)
        except Exception as e:  # noqa: BLE001
            RESULTS.append((title, False, str(e)[:500]))
            traceback.print_exc()
            shot(f"echec-{len(RESULTS):02d}")
            journal_app()
        return fn
    return run


def settings(**patch) -> None:
    s = site("/missed-calls/settings")
    site("/missed-calls/settings", {"enabled": True, "config": {**s["config"], **patch}}, "PUT")


def sql(query: str) -> None:
    subprocess.run(["psql", os.environ["VENIO_TEST_ADMIN_URL"].rsplit("/", 1)[0] + "/venio_e2e", "-qc", query], check=True)


# ------------------------------------------------------------------ préparation

def prepare(apk: str) -> None:
    mail, password = f"essai{int(time.time())}@venio-tests.fr", "motdepasse-solide"
    site("/auth/signup", {"email": mail, "password": password, "full_name": "Camille Martin", "company_name": "Salon Camille", "vertical": "coiffure", "accept_terms": True})
    # Les essais tournent à toute heure et tous les jours : l'entreprise est placée dans un fuseau où il est environ midi.
    offset = (12 - datetime.now(timezone.utc).hour + 12) % 24 - 12
    zone = "Etc/GMT" if offset == 0 else f"Etc/GMT{-offset:+d}"
    sql(f"UPDATE tenant SET timezone = '{zone}'")
    shell("settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0")
    shell("settings put secure show_ime_with_hard_keyboard 0; settings put global hide_error_dialogs 1")
    adb("install", "-r", apk, check=True, timeout=300)
    # Première demande d'autorisation : on l'accorde comme le ferait le professionnel. Les notifications sont accordées d'avance.
    shell(f"pm grant {APP} android.permission.POST_NOTIFICATIONS")
    shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1")
    # Juste après son démarrage, l'émulateur n'a pas toujours son réseau : l'application propose alors de réessayer.
    end = time.time() + 180
    while time.time() < end and not find("Se connecter"):
        if pos := find("Réessayer", exact=True) or find("Close app", exact=True):      # l'écran d'accueil de l'émulateur se bloque parfois
            shell(f"input tap {pos[0]} {pos[1]}")
        time.sleep(4)
    wait("Se connecter", 60)
    shot("01-connexion")
    tap("Email", exact=True)
    shell(f"input text {mail}")
    tap("Mot de passe", exact=True)
    shell(f"input text {password}")
    shell("input keyevent KEYCODE_ENTER")
    wait("Menu", 60)
    time.sleep(3)


def activate() -> None:
    open_reply("02-menu")
    wait("Désactivée", 30)
    shot("03-desactivee")
    x, y = switch()
    shell(f"input tap {x} {y}")
    wait("Accepter et continuer", 20)
    shot("04-consentement")
    tap("Accepter et continuer")
    for _ in range(5):       # Téléphone, Journal d'appels, SMS : une boîte de dialogue du système par groupe
        time.sleep(1.5)
        for label in ("Allow", "Autoriser", "While using the app"):
            if pos := find(label, exact=True):
                shot("05-autorisation")
                shell(f"input tap {pos[0]} {pos[1]}")
                break
    time.sleep(4)
    if find("battery") or find("batterie") or find("background"):
        shot("06-batterie")
        for label in ("Allow", "Autoriser"):
            if pos := find(label, exact=True):
                shell(f"input tap {pos[0]} {pos[1]}")
    wait("Activée", 30, exact=True)
    settings(skip_holidays=False, send_days=[1, 2, 3, 4, 5, 6, 7])
    shot("07-activee")


def switch(title: str = REPLY) -> tuple[int, int]:
    for text, pos, a in nodes():
        if text == title and (a.get("checkable") == "true" or "Switch" in a.get("class", "")):
            return pos
    raise RuntimeError("interrupteur introuvable")


def screens() -> None:
    scroll(); shot("08-message")
    scroll(); shot("09-horaires")
    scroll(); shot("10-destinataires")
    scroll(2); shot("11-limites")


FRENCH = re.compile(r"\b(vous|votre|vos|nous|notre|avec|pour|les|des|du|est|sont|dans|sur|aux|appels?|rendez-vous|demandes?|clients?|jours?|heures?|réglages|retour)\b", re.I)


def no_french(where: str) -> None:
    left = sorted({t for t, *_ in nodes() if FRENCH.search(t)})
    assert not left, f"{where} : textes restés en français : {left}"


def portuguese() -> str:
    """Une entreprise du Portugal, sur un téléphone neuf : tout l'écran, le SMS et les notifications sont en portugais."""
    global site
    site, mail, password = Site(), f"ensaio{int(time.time())}@venio-tests.fr", "palavra-passe-segura"
    site("/auth/signup", {"email": mail, "password": password, "full_name": "Inês Martins", "company_name": "Salão Inês", "vertical": "coiffure", "accept_terms": True, "language": "pt", "country": "PT"})
    offset = (12 - datetime.now(timezone.utc).hour + 12) % 24 - 12
    sql(f"UPDATE tenant SET timezone = '{'Etc/GMT' if offset == 0 else f'Etc/GMT{-offset:+d}'}'")
    shell(f"pm clear {APP}"); time.sleep(2)
    for p in ("POST_NOTIFICATIONS", "READ_CALL_LOG", "READ_PHONE_STATE", "SEND_SMS"):
        shell(f"pm grant {APP} android.permission.{p}")
    time.sleep(12)
    shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1")
    tap("Português", 90, exact=True); wait("Iniciar sessão", 20, exact=True); no_french("connexion"); shot("40-pt-connexion")
    tap("E-mail", exact=True); shell(f"input text {mail}"); tap("Palavra-passe", exact=True); shell(f"input text {password}"); shell("input keyevent KEYCODE_ENTER")
    wait("Início", 60, exact=True); time.sleep(3); no_french("accueil"); shot("41-pt-accueil")
    for i, tab in enumerate(("Agenda", "Pedidos", "Clientes", "Menu")):
        tap(tab, exact=True); time.sleep(2); no_french(tab); shot(f"{42 + i}-pt-{tab.lower()}")
    scroll(2); no_french("menu, bas"); shot("46-pt-menu-bas"); shell("input swipe 540 700 540 1900 300"); shell("input swipe 540 700 540 1900 300")
    open_reply(title=REPLY_PT); wait("Desativada", 30); no_french("réponse, désactivée")
    x, y = switch(REPLY_PT); shell(f"input tap {x} {y}"); wait("Aceitar e continuar", 20); no_french("consentement"); shot("47-pt-consentement"); tap("Aceitar e continuar"); time.sleep(5)
    for label in ("Allow", "Autoriser"):      # économie de batterie : question du système
        if pos := find(label, exact=True):
            shell(f"input tap {pos[0]} {pos[1]}")
    wait("Ativada", 40, exact=True)
    settings(skip_holidays=False, send_days=[1, 2, 3, 4, 5, 6, 7])
    for i in range(5):
        no_french(f"réglages de la réponse ({i + 1})"); shot(f"{48 + i}-pt-reglages"); scroll()
    closed(); ring("912000001")
    c = last("+351912000001")
    assert c["phone_status"] in ("sent", "delivered") and c["sms_body"].startswith("Olá, vimos a sua chamada."), c
    shell(f"pm revoke {APP} android.permission.SEND_SMS"); time.sleep(3); ring("912000002")
    c = last("+351912000002")
    assert c["phone_status"] == "prepared", c
    time.sleep(2)
    notes = shell("dumpsys notification --noredact")
    assert "Chamada perdida: resposta pronta" in notes and "912 000 002" in notes, "notification en français ou absente"
    shell("cmd statusbar expand-notifications"); time.sleep(2); shot("53-pt-notification"); shell("cmd statusbar collapse"); allow("SEND_SMS")
    shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1"); wait("Menu", 60); time.sleep(2); open_reply(title=REPLY_PT)
    tap("Histórico", exact=True); time.sleep(3); no_french("historique"); shot("54-pt-historique")
    tap("Diagnóstico", exact=True); time.sleep(2); no_french("diagnostic"); shot("55-pt-diagnostic"); scroll(); no_french("diagnostic, bas"); shot("56-pt-activite")
    return "écrans, SMS et notification en portugais"


# ------------------------------------------------------------------ scénarios

def main(apk: str) -> int:
    try:
        prepare(apk)
        activate()
        screens()
    except Exception:
        shot("echec-preparation")
        journal_app()
        raise
    phone = site("/missed-calls/phone")
    assert phone["device"]["send_mode"] in ("auto", "off"), phone

    @scenario("Appel manqué classique, application fermée")
    def _():
        closed()
        pid = shell(f"pidof {APP}").strip()
        ring("0612000001")
        c = last(e164("0612000001"))
        assert c["phone_status"] in ("sent", "delivered") and c["sms_status"] == "sent", c
        assert c["sms_body"].startswith("Bonjour, nous avons bien vu votre appel."), c["sms_body"]
        assert sms_sent().count(e164("0612000001")) == 1, sms_sent()
        delay = (datetime.now(timezone.utc) - datetime.fromisoformat(c["started_at"])).total_seconds()
        return f"processus avant l'appel : {pid or 'aucun'} ; SMS confirmé {delay:.0f} s après le début de l'appel"

    @scenario("SMS déjà envoyé pour le même appel : aucun doublon")
    def _():
        before = len(sms_sent())
        for _ in range(3):
            shell(f"am broadcast -a android.intent.action.MY_PACKAGE_REPLACED -n {APP}/fr.veanio.calls.RestartReceiver")
            shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1")
            time.sleep(5)
        assert len(sms_sent()) == before and len([c for c in calls() if c["number_tel"] == e164("0612000001")]) == 1
        return "journal relu trois fois"

    @scenario("Deux appels successifs du même numéro : un seul SMS")
    def _():
        closed()
        ring("0612000001")
        time.sleep(3)
        ring("0612000001")
        end = time.time() + 60
        while time.time() < end and len([c for c in calls() if c["number_tel"] == e164("0612000001")]) < 3:
            time.sleep(2)
        rows = [c for c in calls() if c["number_tel"] == e164("0612000001")]
        assert len(rows) == 3 and sorted(c["reason"] for c in rows) == ["burst", "burst", "sent"], [(c["reason"], c["started_at"]) for c in rows]
        assert sms_sent().count(e164("0612000001")) == 1
        return "trois appels dans l'historique, un seul SMS"

    @scenario("Appel répondu : aucun SMS")
    def _():
        adb("emu", "gsm", "call", "0612000002"); time.sleep(5)
        shell("input keyevent KEYCODE_CALL"); time.sleep(5)
        adb("emu", "gsm", "cancel", "0612000002"); time.sleep(20)
        assert re.search(r"number=0612000002, type=1, duration=[1-9]", journal()), journal()
        assert not [c for c in calls() if c["number_tel"] == e164("0612000002")] and e164("0612000002") not in sms_sent()

    @scenario("Appel refusé : aucun SMS par défaut, un SMS si l'option est activée")
    def _():
        def refuse(n):
            adb("emu", "gsm", "call", n); time.sleep(5)
            shell("input keyevent KEYCODE_ENDCALL"); time.sleep(3)
            adb("emu", "gsm", "cancel", n)
        refuse("0612000003"); time.sleep(18)
        assert re.search(r"number=0612000003, type=5", journal()), journal()
        assert not [c for c in calls() if c["number_tel"] == e164("0612000003")]
        settings(rejected_calls="send")      # changé sur le site, sans rouvrir l'application
        time.sleep(3)
        refuse("0612000004")
        c = last(e164("0612000004"))
        assert c["kind"] == "rejected" and c["phone_status"] in ("sent", "delivered"), c
        settings(rejected_calls="skip")

    @scenario("Numéro masqué : jamais de SMS")
    def _():
        before = len(sms_sent())
        content(f"insert --uri content://call_log/calls --bind number:s: --bind presentation:i:2 --bind type:i:3 --bind duration:i:0 --bind new:i:1 --bind date:l:{int(time.time() * 1000)}")
        c = last(None)
        assert c["reason"] == "masked" and c["decision"] == "not_sent" and len(sms_sent()) == before, c
        return "détecté par le seul changement du journal d'appels"

    @scenario("Numéro déjà présent dans le CRM : fiche associée, prénom dans le message, aucun doublon")
    def _():
        made = site("/clients", {"first_name": "Léa", "last_name": "Roux", "phone": "06 12 00 00 05"})
        settings(known_contacts="send", tone="personnalise", custom_text="Bonjour {prenom}, nous sommes actuellement indisponibles. {nom_entreprise} vous rappelle vite.")
        ring("0612000005")
        c = last(e164("0612000005"))
        assert c["client_key"] == made["key"] and c["sms_body"] == "Bonjour Léa, nous sommes actuellement indisponibles. Salon Camille vous rappelle vite.", c
        assert site("/clients")["total"] == 1
        events = site(f"/clients/detail?key={made['key']}")["events"]
        assert any(e["kind"] == "call" and e["text"] == "SMS envoyé" for e in events), events

    @scenario("Numéro inconnu : message sans trace de la variable, fiche créée sur demande")
    def _():
        ring("0612000006")
        c = last(e164("0612000006"))
        assert c["sms_body"].startswith("Bonjour, nous sommes") and c["client_key"] is None, c
        a = site(f"/inbox/a-{c['recovery_id']}/client", {"first_name": "Paul"})
        b = site(f"/inbox/a-{c['recovery_id']}/client", {"first_name": "Paul"})
        assert a["key"] == b["key"] and b["existing"] and site("/clients")["total"] == 2

    @scenario("Contact personnel du téléphone : aucun SMS par défaut")
    def _():
        allow("READ_CONTACTS")
        content("insert --uri content://com.android.contacts/raw_contacts --bind account_type:n: --bind account_name:n:")
        rid = re.findall(r"_id=(\d+)", content("query --uri content://com.android.contacts/raw_contacts --projection _id"))[-1]
        content(f"insert --uri content://com.android.contacts/data --bind raw_contact_id:i:{rid} --bind mimetype:s:vnd.android.cursor.item/phone_v2 --bind data1:s:0612000012")
        time.sleep(3)
        ring("0612000012")
        c = last(e164("0612000012"))
        assert c["reason"] == "phone_contact" and e164("0612000012") not in sms_sent(), c

    @scenario("Téléphone en veille profonde : le SMS part quand même")
    def _():
        closed()
        shell("dumpsys battery unplug"); shell("input keyevent KEYCODE_SLEEP"); time.sleep(2)
        state = shell("dumpsys deviceidle force-idle").strip()
        ring("0612000013")
        c = last(e164("0612000013"), 120)
        shell("dumpsys deviceidle unforce; dumpsys battery reset; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard")
        assert c["phone_status"] in ("sent", "delivered"), c
        return state

    @scenario("Absence de réseau internet : le SMS part au retour de la connexion")
    def _():
        closed()
        shell("svc wifi disable"); shell("svc data disable"); time.sleep(6)
        ring("0612000007"); time.sleep(20)
        assert not [c for c in calls() if c["number_tel"] == e164("0612000007")]
        shell("svc wifi enable"); shell("svc data enable")
        t = time.time()
        c = last(e164("0612000007"), 240)
        assert c["phone_status"] in ("sent", "delivered") and sms_sent().count(e164("0612000007")) == 1, c
        return f"{time.time() - t:.0f} s après le retour du réseau"

    @scenario("Appel hors horaires : réponse à la réouverture")
    def _():
        now = datetime.now(timezone.utc)
        local = datetime.fromisoformat(subprocess.run(["psql", os.environ["VENIO_TEST_ADMIN_URL"].rsplit("/", 1)[0] + "/venio_e2e", "-Atc",
                                                       "SELECT to_char(now() AT TIME ZONE timezone, 'YYYY-MM-DD\"T\"HH24:MI:SS') FROM tenant LIMIT 1"], capture_output=True, text=True, check=True).stdout.strip())
        opening = local + timedelta(minutes=3)
        settings(send_start=opening.strftime("%H:%M"), out_of_hours="defer")
        ring("0612000008")
        c = last(e164("0612000008"), 60, until=lambda c: bool(c["deferred_until"]))
        assert c["decision"] == "pending" and e164("0612000008") not in sms_sent(), c
        c = last(e164("0612000008"), 330)
        assert c["phone_status"] in ("sent", "delivered"), c
        settings(send_start="08:00")
        return f"envoyé {(datetime.now(timezone.utc) - now).total_seconds() / 60:.1f} min après l'appel"

    @scenario("Autorisation SMS refusée : message préparé, jamais annoncé comme envoyé")
    def _():
        shell(f"pm revoke {APP} android.permission.SEND_SMS"); time.sleep(3)
        ring("0612000009")
        c = last(e164("0612000009"))
        assert c["phone_status"] == "prepared" and c["sms_status"] == "logged" and e164("0612000009") not in sms_sent(), c
        time.sleep(2)
        shell("cmd statusbar expand-notifications"); time.sleep(2); shot("20-reponse-prete"); shell("cmd statusbar collapse")
        assert "réponse prête" in shell("dumpsys notification --noredact").lower()
        allow("SEND_SMS")

    @scenario("Autorisation du journal d'appels refusée : rien n'est envoyé, le diagnostic le dit")
    def _():
        shell(f"pm revoke {APP} android.permission.READ_CALL_LOG"); time.sleep(3)
        ring("0612000010"); time.sleep(20)
        assert not [c for c in calls() if c["number_tel"] == e164("0612000010")] and e164("0612000010") not in sms_sent()
        shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1"); wait("Menu", 60); time.sleep(2)
        open_reply(); tap("Diagnostic", exact=True); time.sleep(1)
        wait("Autorisez l'accès au téléphone")
        shot("21-diagnostic-refus")
        allow("READ_CALL_LOG")

    @scenario("Téléphone redémarré : la détection reprend sans ouvrir l'application")
    def _():
        adb("reboot"); time.sleep(20)
        adb("wait-for-device", timeout=240)
        end = time.time() + 240
        while time.time() < end and shell("getprop sys.boot_completed").strip() != "1":
            time.sleep(3)
        time.sleep(45)
        shell("input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard")
        ring("0612000011", 10)
        c = last(e164("0612000011"), 150)
        assert c["phone_status"] in ("sent", "delivered") and sms_sent().count(e164("0612000011")) == 1, c

    try:
        shell("settings put secure show_ime_with_hard_keyboard 1")      # clavier à l'écran, comme sur un vrai téléphone
        shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1"); wait("Menu", 90); time.sleep(3)
        open_reply(); tap("Historique", exact=True); time.sleep(3); shot("30-historique")
        scroll(); tap("Léa Roux"); time.sleep(1); shot("31-appel"); shell("input keyevent KEYCODE_BACK"); time.sleep(1)
        shell("input swipe 540 700 540 1900 300"); time.sleep(1)
        tap("06 12 00 00 11", exact=True); tap("Créer la fiche client"); time.sleep(2); shell("input text Nadia"); time.sleep(1); shot("31-clavier-fiche"); tap("Enregistrer le client"); time.sleep(3); shot("31-fiche-creee")
        assert not find("Nouveau client"), "la fiche n'est pas enregistrée du premier coup, clavier ouvert"
        wait("Nadia", 20)
        shell("input swipe 540 700 540 1900 300"); shell("input swipe 540 700 540 1900 300"); time.sleep(1)      # les onglets sont en haut de la liste
        tap("Diagnostic", exact=True); time.sleep(2); shot("32-diagnostic"); scroll(); shot("33-activite")
        shell("input swipe 540 700 540 1900 300"); time.sleep(1); tap("Réglages", exact=True); time.sleep(1); shot("34-reglages")

        @scenario("Bouton « Tester le SMS » : vrai résultat du réseau")
        def _():
            scroll(); tap("Tester le SMS"); tap("06 12 34 56 78", exact=True); shell("input text 0612000014"); time.sleep(2); shot("35-clavier")
            steady("Envoyer un vrai SMS"); tap("Envoyer un vrai SMS"); wait("Envoyé par votre opérateur", 60); shot("35-essai")
            assert "0612000014" in "".join(sms_sent())
    except Exception as e:  # noqa: BLE001
        # Un parcours interrompu compte comme un échec : sinon « Tester le SMS » manquerait au tableau sans que rien ne le dise.
        traceback.print_exc(); shot("echec-captures"); RESULTS.append(("Parcours des écrans jusqu'à « Tester le SMS »", False, repr(e)[:200]))

    try:
        shell("input keyevent KEYCODE_BACK"); time.sleep(1); shell("input swipe 540 700 540 1900 300"); time.sleep(1)
        x, y = next(pos for text, pos, a in nodes() if "EditText" in a.get("class", "")); shell(f"input tap {x} {y}"); time.sleep(3); shot("36-clavier-message")
        shell(f"am force-stop {APP}"); shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1"); wait("Menu", 60); time.sleep(2)
        open_reply(); time.sleep(2); shot("37-fond")
    except Exception:  # noqa: BLE001
        traceback.print_exc(); shot("echec-clavier")

    scenario("Entreprise du Portugal : application, SMS et notification en portugais")(portuguese)

    ok = all(r[1] for r in RESULTS)
    table = ["| Scénario | Résultat | Détail |", "|---|---|---|"] + [f"| {t} | {'réussi' if good else 'ÉCHEC'} | {note.splitlines()[0] if note else ''} |" for t, good, note in RESULTS]
    print("\n" + "\n".join(table))
    SHOTS.mkdir(parents=True, exist_ok=True)
    (SHOTS / "resultats.md").write_text("\n".join(table) + "\n", encoding="utf-8")
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(summary).open("a", encoding="utf-8").write("\n".join(table) + "\n")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
