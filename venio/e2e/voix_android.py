"""Parler à Veanio dans l'application, sur un vrai Android (émulateur) avec la vraie application, le vrai site et le vrai serveur.

Un émulateur n'a pas de micro : seule la reconnaissance elle-même est remplacée, par un service d'essai choisi dans les réglages
d'Android (mobile/modules/veanio-voice/android/src/essai). Tout le reste est réel : autorisation, module, pont, page, réponse, voix.

Usage (voir .github/workflows/veanio-voix.yml) : python venio/e2e/voix_android.py application-voix.apk
"""
import os
import sys
import time
import traceback
from pathlib import Path

from appels_android import APP, RESULTS, SHOTS, adb, find, journal_app, nodes, prepare, scenario, shell, shot, site, tap, wait

EAR = f"{APP}/fr.veanio.voice.EssaiRecognitionService"


def will_say(script: str) -> None:
    """Ce que la personne dira, une phrase par écoute."""
    shell(f"settings put global veanio_essai_phrase '{script}'")
    choose_ear()


def choose_ear() -> None:
    """Le service d'essai plutôt que celui de Google, qu'Android remet parfois de lui-même (il marche avec l'application, mais n'entend rien ici)."""
    shell(f"settings put secure voice_recognition_service {EAR}")


def allow_dialog(*labels: str) -> None:
    """Répond à la demande d'autorisation d'Android, dont les mots changent selon la version."""
    end = time.time() + 20
    while time.time() < end:
        for label in labels:
            if pos := find(label):
                shot(f"autorisation-{labels[0].split()[0].lower()}")
                shell(f"input tap {pos[0]} {pos[1]}")
                time.sleep(1.5)
                return
        time.sleep(0.7)
    raise RuntimeError(f"Android n'a pas demandé l'autorisation du micro. Visible : {[t for t, *_ in nodes() if t][:40]}")


def open_voice(until: str = "Fais-moi mon brief") -> None:
    """De n'importe où : l'accueil, puis l'icône ronde, jusqu'à l'écran vocal du site (et non l'accueil de l'application, derrière)."""
    shell(f"am force-stop {APP}")
    shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1")
    wait("Menu", 60)
    time.sleep(2)
    tap("Parler à Veanio", 30)
    wait(until, 60)
    choose_ear()
    time.sleep(1)


def main(apk: str) -> int:
    adb("reverse", "tcp:3000", "tcp:3000", check=True)   # le site d'essai, à la même adresse que sur l'ordinateur
    try:
        prepare(apk)
        choose_ear()
        print("service vocal :", shell("settings get secure voice_recognition_service").strip(), "| WebView :", shell("dumpsys webviewupdate | grep -m1 'Current WebView'").strip())
    except Exception:
        shot("echec-preparation")
        journal_app()
        raise

    @scenario("Refuser le micro : Veanio le dit et on peut écrire")
    def _():
        will_say("Ferme_demain")
        shot("10-accueil")
        open_voice()
        shot("11-ecran-vocal")
        assert "granted=true" not in shell(f"dumpsys package {APP} | grep 'RECORD_AUDIO: granted'"), "micro déjà autorisé"
        tap("Parler", exact=True)
        allow_dialog("Don't allow", "Don’t allow", "Deny")
        wait("Sans le micro, je ne peux pas vous entendre", 20)
        shot("12-refus")

    @scenario("Autoriser, dicter une demande, dire « oui » : c'est fait")
    def _():
        will_say("Ferme_demain|oui")
        open_voice()
        tap("Parler", exact=True)
        allow_dialog("While using the app", "Only this time", "Allow")
        wait("Ferme demain", 30)
        shot("20-compris")
        end = time.time() + 60
        while time.time() < end and not site("/settings/time-off"):
            time.sleep(1)
        shot("21-fait")
        assert len(site("/settings/time-off")) == 1, "la fermeture n'est pas enregistrée"
        print(shell("logcat -d -s VeanioEssai:I | tail -5"))
        said = shell("logcat -d -s VeanioVoix:I | tail -8")
        print(said)
        assert "phrase dite" in said or "pas de voix française" in said, "la réponse n'a pas été dite"

    @scenario("Personne ne parle : il le dit, sans rester bloqué")
    def _():
        will_say("|")
        open_voice()     # déjà connu : l'écran vocal écoute dès l'ouverture
        time.sleep(4)
        tap("Parler", 30, exact=True)
        wait("Je n'ai rien entendu", 25)
        shot("30-silence")

    @scenario("Le service vocal du téléphone est en panne : expliqué, pas de blocage")
    def _():
        will_say("erreur:9|erreur:9|erreur:9|erreur:9")
        open_voice()
        time.sleep(3)
        shot("40-panne")
        seen = [t for t, *_ in nodes() if t]
        assert any("service vocal de votre téléphone" in t or "Je vous écoute" in t or "Touchez pour parler" in t for t in seen), seen[:30]

    @scenario("Fermer l'écran pendant l'écoute : le micro se referme")
    def _():
        will_say("attente")
        shell("logcat -c")
        open_voice()
        time.sleep(2)
        if not find("J'ai fini de parler"):
            tap("Parler", 20, exact=True)
        wait("J'ai fini de parler", 20)      # il écoute
        shell("input keyevent KEYCODE_HOME")
        time.sleep(4)
        # Le service de Google, quand Android l'a remis à la place de celui d'essai, l'écrit à sa façon.
        # Le module de Veanio dit aussi quand il ferme l'écoute : c'est lui qui compte, quel que soit le service du téléphone.
        ear = shell("logcat -d -s VeanioEssai:I NetworkSpeechRecognizer:I VeanioVoix:I")
        closed = ("micro refermé", "User cancelled", "micro fermé")
        assert "application quittée" in ear, f"l'application n'a pas su qu'elle quittait l'écran : {ear[-400:]}"
        before, after = ear.rsplit("application quittée", 1)
        if after.startswith(", aucune écoute"):   # le téléphone, lassé du silence, avait fini d'écouter juste avant : la fermeture est écrite plus haut, et rien n'a rouvert depuis
            last = max(before.rfind(w) for w in closed)
            assert last >= 0, f"une écoute s'est ouverte sans jamais se refermer : {ear[-400:]}"
            after = before[last:] + after.removeprefix(", aucune écoute")
        assert any(w in after for w in closed), f"le micro est resté ouvert : {ear[-400:]}"
        assert "écoute " not in after.removeprefix(", l'écoute s'arrête"), f"une écoute a repris après la fermeture : {ear[-400:]}"
        return "service de Google" if "User cancelled" in ear else "service d'essai" if "micro refermé" in ear else "fermé par Veanio"

    @scenario("La petite icône est là sur une page du site ouverte dans l'application")
    def _():
        will_say("Qui_est_absent")
        shell(f"am force-stop {APP}"); shell(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1"); wait("Menu", 60); time.sleep(2)
        tap("Menu", exact=True); shot("50-menu"); tap("Stock"); wait("Aucun produit pour le moment", 60); time.sleep(3); shot("51-stock")
        choose_ear()
        tap("Parler à Veanio", 40, exact=True)   # la page est au-dessus du menu : son icône vient en premier
        tap("Dicter", 20)
        wait("Qui est absent", 30); time.sleep(3); shot("52-icone")

    @scenario("Micro coupé pour de bon : l'application propose les réglages")
    def _():
        shell(f"pm revoke {APP} android.permission.RECORD_AUDIO"); shell(f"pm set-permission-flags {APP} android.permission.RECORD_AUDIO user-fixed"); time.sleep(2)
        will_say("Ferme_demain")
        open_voice("Ouvrir les réglages")    # déjà utilisé : il écoute à l'ouverture, donc le dit aussitôt
        shot("60-coupe")
        tap("Ouvrir les réglages")
        time.sleep(3)
        shot("61-reglages")
        assert APP not in shell("dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity'"), "les réglages ne se sont pas ouverts"

    ok = all(r[1] for r in RESULTS)
    table = ["| Scénario | Résultat | Détail |", "|---|---|---|"] + [f"| {t} | {'réussi' if good else 'ÉCHEC'} | {note.splitlines()[0] if note else ''} |" for t, good, note in RESULTS]
    print("\n" + "\n".join(table))
    SHOTS.mkdir(parents=True, exist_ok=True)
    (SHOTS / "resultats.md").write_text("\n".join(table) + "\n", encoding="utf-8")
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(summary).open("a", encoding="utf-8").write("\n".join(table) + "\n")
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1]))
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        sys.exit(1)
