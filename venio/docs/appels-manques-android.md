# Réponse automatique aux appels manqués (application Android)

Un client appelle, le professionnel ne répond pas : son téléphone envoie aussitôt un SMS, même application fermée.

## Qui fait quoi

| | Rôle | Code |
|---|---|---|
| Téléphone | Détecte l'appel, envoie le SMS avec le forfait du professionnel, rend compte | `mobile/modules/veanio-calls/android` |
| Serveur | Décide (horaires, STOP, doublons, plafonds, fiche client), écrit le texte, garde l'historique | `backend/venio/modules/phone_app.py`, `telephony/rules.py`, `telephony/service.py` |
| Application | Réglages, historique, diagnostic | `mobile/src/screens/AutoReply.tsx`, `components/AutoReply.tsx`, `calls.ts` |

La décision reste sur le serveur pour qu'un refus « STOP » ou un réglage changé sur le site s'applique aussitôt. Sans internet, l'appel
attend sur le téléphone : aucun SMS ne part sans que les oppositions aient été vérifiées. Au-delà de 2 heures, il est abandonné.

## Le chemin d'un appel

1. **Réveil** : fin de sonnerie (`PHONE_STATE`), changement du journal d'appels, ou contrôle toutes les 15 minutes (WorkManager).
2. **Journal d'appels** : seule source de vérité. Type 3 = manqué, 5 = refusé. Tout le reste est ignoré.
3. `POST /api/telephony/app/calls` : la réponse est `send` (texte), `wait` (réouverture) ou `skip` (raison).
4. **SmsManager**, depuis la carte SIM qui a reçu l'appel.
5. `POST /api/telephony/app/status` : `sent`, `delivered`, `failed`, `prepared` (à envoyer soi-même) ou `unknown`.

Un SMS n'est dit « envoyé » que si Android l'a confirmé. Un appel passe une seule fois de `READY` à `SENDING` (SQLite) ; il n'est renvoyé que
si aucun morceau n'est parti et que le réseau mobile manquait (5 essais au plus). Le serveur identifie l'appel par son heure et son
numéro : une réinstallation ne crée pas de doublon.

## Autorisations

| Autorisation | Pourquoi | Si elle est refusée |
|---|---|---|
| `READ_CALL_LOG`, `READ_PHONE_STATE` | Reconnaître un appel manqué | Rien n'est détecté |
| `SEND_SMS` | Envoyer la réponse | Message préparé, notification pour l'envoyer |
| `READ_CONTACTS` (facultatif) | Distinguer contacts et inconnus | Un contact peut être pris pour un inconnu |
| `POST_NOTIFICATIONS` | Prévenir si un SMS ne part pas | Visible seulement dans l'application |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Éviter la mise en veille | Envois parfois retardés |

Ne jamais ajouter `READ_SMS` ni `RECEIVE_SMS` : Google Play Protect bloque l'installation des APK qui les demandent. Une réponse « STOP »
reçue par le professionnel se note donc à la main (Historique, « Ne plus lui envoyer de SMS »).

## Limites Android et Google Play

- **Play Store** : `SEND_SMS` avec `READ_CALL_LOG` y est réservé à quelques usages. L'exception « CRM » ne couvre pas `SEND_SMS`. L'application est
  donc distribuée par APK. `VEANIO_PLAY=1` construit une version sans ces autorisations, qui propose le numéro Veanio (renvoi d'appel).
- **Android 15 et plus, APK** : « Autoriser les paramètres restreints » est nécessaire avant d'accorder les SMS. L'application guide pas à pas.
- **Vérification des développeurs** : déploiement mondial à partir de janvier 2027, APK compris. Enregistrer `fr.veanio.app` et la clé de
  signature dans l'Android Developer Console : https://developer.android.com/developer-verification
- **« Forcer l'arrêt »** coupe tout jusqu'à la prochaine ouverture. Certaines marques (Xiaomi, Huawei, Oppo, Samsung) ferment aussi les
  applications : régler la batterie sur « Sans restriction ».
- **Envois** : Android demande une confirmation au-delà d'une trentaine de SMS en 30 minutes.
- **iPhone** : impossible depuis le téléphone, passer par le numéro Veanio.

## Tests

- `backend/tests/test_phone_app.py`, `test_missed_calls_rules.py` : décisions, sur PostgreSQL.
- `CallRulesTest.kt` : tri des appels, morceaux de SMS, reprises.
- `e2e/appels_android.py` (workflow « Veanio — appels manqués sur Android ») : application et serveur réels, appels et SMS du modem simulé de
  l'émulateur. Aucun SMS réel ne peut partir.

## Mise en production

1. Migration `0043_telephone_veanio.sql` (sans elle, l'écran affiche « Bientôt disponible » et le reste fonctionne).
2. Serveur, puis site.
3. APK : construit, signé et publié tout seul à la fusion (`veanio-android.yml`).
