// Application Veanio (React Native / Expo) : version simplifiée de l'espace pro, native.
// Même identifiant et même clé de signature que l'ancienne application (lien vers le site) : elle se met à jour par-dessus.
const versionCode = Number(process.env.VERSION_CODE || 100);

module.exports = {
  expo: {
    name: "Veanio",
    slug: "veanio",
    scheme: "veanio",
    version: process.env.VERSION_NAME || "2.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    backgroundColor: "#ffffff",
    splash: { image: "./assets/splash-icon.png", resizeMode: "contain", backgroundColor: "#ffffff" },
    android: {
      package: "fr.veanio.app",
      versionCode,
      adaptiveIcon: {
        backgroundColor: "#ffffff",
        foregroundImage: "./assets/android-icon-foreground.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      permissions: ["android.permission.CAMERA"],
      predictiveBackGestureEnabled: false,
    },
    ios: { bundleIdentifier: "fr.veanio.app", supportsTablet: false },
    plugins: [
      ["expo-camera", { cameraPermission: "Veanio utilise l'appareil photo pour scanner les cartes de fidélité de vos clients.", microphonePermission: false, recordAudioAndroid: false }],
    ],
  },
};
