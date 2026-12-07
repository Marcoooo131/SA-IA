// Service worker minimal : rend l'application installable sur tous les Chrome Android (icône et plein écran).
// Aucune mise en cache des données : tout passe par le réseau ; hors connexion, une page d'explication.
const OFFLINE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Venio — hors connexion</title><body style="font-family:system-ui,sans-serif;background:#14213d;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px">
<div><h1 style="font-size:22px">Pas de connexion internet</h1><p>Vérifiez votre réseau, puis réessayez.</p>
<button onclick="location.reload()" style="margin-top:12px;padding:10px 18px;border-radius:8px;border:0;font-size:16px">Réessayer</button></div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;   // fichiers et API : comportement normal du navigateur
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE, { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
