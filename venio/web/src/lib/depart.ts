// Première visite après l'inscription : l'espace reste calme (ni visite guidée ni rappel d'e-mail) jusqu'à la prochaine ouverture.
const KEY = "veanio-depart";
export const startCalm = () => { try { sessionStorage.setItem(KEY, "1"); } catch { /* sans effet */ } };
export const isFirstVisit = () => { try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; } };
