#!/usr/bin/env bash
# Sur l'émulateur : l'app s'ouvre, demande le code et ne plante pas.
set -euo pipefail
P=fr.monplanning.equipe
adb install -r MonPlanning.apk
adb logcat -c
adb shell monkey -p "$P" -c android.intent.category.LAUNCHER 1 >/dev/null
ok=0
for _ in $(seq 1 30); do
  sleep 3
  adb shell uiautomator dump /sdcard/v.xml >/dev/null 2>&1 || continue
  if adb shell cat /sdcard/v.xml | grep -q "Entre le code"; then ok=1; break; fi
done
adb exec-out screencap -p > accueil.png
if adb logcat -d | grep -E "FATAL EXCEPTION|ReactNativeJS.*Error"; then echo "Erreur au démarrage"; exit 1; fi
[ "$ok" = 1 ] || { echo "Écran d'accueil introuvable"; exit 1; }
echo "Démarrage OK"
