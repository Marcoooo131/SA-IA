// Application Veanio (React Native / Expo) : version simplifiée de l'espace pro, native.
// Même identifiant et même clé de signature que l'ancienne application (lien vers le site) : elle se met à jour par-dessus.
const fs = require("fs");
const versionCode = Number(process.env.VERSION_CODE || 100);
// Fichier Firebase (identifiants publics) : active les notifications « Nouveau rendez-vous ».
const googleServicesFile = fs.existsSync("./google-services.json") ? "./google-services.json" : undefined;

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
      predictiveBackGestureEnabled: false,
    },
    ios: { bundleIdentifier: "fr.veanio.app", supportsTablet: false },
    plugins: [
      ["expo-splash-screen", { image: "./assets/splash-icon.png", imageWidth: 132, backgroundColor: "#17326b" }],
      ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#f28c28" }],
      ["expo-camera", { cameraPermission: "Veanio utilise l'appareil photo pour scanner les cartes de fidélité de vos clients.", microphonePermission: false, recordAudioAndroid: false }],
    ],
  },
};
