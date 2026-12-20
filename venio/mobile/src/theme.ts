export const C = {
  ink: "#141a2e", muted: "#5b6275", subtle: "#8a90a0", line: "#e6e3dc", paper: "#faf8f4", surface: "#ffffff",
  sunken: "#f1eee8", signal: "#f28c28", danger: "#c8372d", good: "#1f8a4c",
};

const TZ = "Europe/Paris";
export const fmtTime = (iso: string, tz = TZ) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: tz });
export const fmtDate = (iso: string, tz = TZ) => new Date(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: tz });
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return isoDay(d); };
export const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;
