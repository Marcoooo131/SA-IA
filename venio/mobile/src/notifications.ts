// Notifications « Nouveau rendez-vous » : le téléphone s'enregistre auprès de Veanio après la connexion.
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let current: string | null = null;

export async function registerDevice(): Promise<void> {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("rendez-vous", {
        name: "Rendez-vous", description: "Nouveaux rendez-vous et réservations",
        importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 250, 150, 250], lightColor: "#f28c28",
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return;
    const t = await Notifications.getDevicePushTokenAsync();
    const token = typeof t.data === "string" ? t.data : null;
    if (!token) return;
    await api("/push/device", { method: "POST", body: { token, platform: Platform.OS === "ios" ? "ios" : "android" } });
    current = token;
  } catch {
    // Notifications indisponibles (Firebase non configuré dans cette version) : l'application fonctionne sans.
  }
}

export async function unregisterDevice(): Promise<void> {
  if (!current) return;
  try { await api("/push/device/remove", { method: "POST", body: { token: current } }); } catch { /* rien */ }
  current = null;
}
