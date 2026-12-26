// Application Veanio (React Native / Expo) : version simplifiée de l'espace pro, native.
// Même identifiant et même clé de signature que l'ancienne application (lien vers le site) : elle se met à jour par-dessus.
const fs = require("fs");
const { withAndroidManifest } = require("expo/config-plugins");
const versionCode = Number(process.env.VERSION_CODE || 100);
// Fichier Firebase (identifiants publics) : active les notifications « Nouveau rendez-vous ».
const googleServicesFile = fs.existsSync("./google-services.json") ? "./google-services.json" : undefined;

// Réponse automatique aux appels manqués (modules/veanio-calls) : ses autorisations viennent du manifeste du module.
// Google Play les réserve à quelques usages dont Veanio ne fait pas partie d'office : VEANIO_PLAY=1 construit une version sans
// elles. L'écran propose alors le numéro Veanio (renvoi d'appel). Voir venio/docs/appels-manques-android.md.
const SENSITIVE = ["READ_CALL_LOG", "SEND_SMS", "READ_CONTACTS", "READ_PHONE_STATE", "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS"].map((p) => `android.permission.${p}`);

// Tests sur émulateur uniquement : autorise un serveur local sans https. L'application publiée n'accepte que https.
const testSite = process.env.EXPO_PUBLIC_VEANIO_SITE || "";
const withLocalServer = (config) => withAndroidManifest(config, (c) => {
  c.modResults.manifest.application[0].$["android:usesCleartextTraffic"] = "true";
  return c;
});

module.exports = {
  expo: {
    name: "Veanio",
    slug: "veanio",
    scheme: "veanio",
    version: process.env.VERSION_NAME || "2.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    backgroundColor: "#17326b",
    android: {
      package: "fr.veanio.app",
      versionCode,
      adaptiveIcon: {
        backgroundColor: "#17326b",
        backgroundImage: "./assets/android-icon-background.png",
        foregroundImage: "./assets/android-icon-foreground.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      permissions: ["android.permission.CAMERA", "android.permission.VIBRATE", "android.permission.POST_NOTIFICATIONS"],
      ...(googleServicesFile ? { googleServicesFile } : {}),
      ...(process.env.VEANIO_PLAY === "1" ? { blockedPermissions: SENSITIVE } : {}),
      predictiveBackGestureEnabled: false,
    },
    ios: { bundleIdentifier: "fr.veanio.app", supportsTablet: false },
    plugins: [
      ["expo-splash-screen", { image: "./assets/splash-icon.png", imageWidth: 132, backgroundColor: "#17326b" }],
      ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#f28c28" }],
      ["expo-camera", { cameraPermission: "Veanio utilise l'appareil photo pour scanner les cartes de fidélité de vos clients.", microphonePermission: false, recordAudioAndroid: false }],
      ...(testSite.startsWith("http://") ? [withLocalServer] : []),
    ],
  },
};
