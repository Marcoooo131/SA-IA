"use client";
import { useEffect, useState } from "react";

const KEY = "veanio-recharge";

/** Un onglet ouvert avant une mise à jour du site cherche des fichiers qui n'existent plus : on recharge la page,
 *  une seule fois par minute pour ne jamais tourner en boucle. Sinon, un message clair avec un bouton. */
export function PageError({ error }: { error: Error }) {
  const [reloading, setReloading] = useState(true);
  useEffect(() => {
    const outdated = error.name === "ChunkLoadError" || /loading (css )?chunk|dynamically imported module|importing a module script/i.test(error.message);
    let recent = true;
    try { recent = Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60000; if (outdated && !recent) sessionStorage.setItem(KEY, String(Date.now())); } catch { /* sans mémoire : pas de rechargement automatique */ }
    if (outdated && !recent) window.location.reload(); else setReloading(false);
  }, [error]);
  if (reloading) return <p role="status" style={{ padding: "6rem 1.25rem", textAlign: "center" }}>Chargement…</p>;
  return (
    <div role="alert" style={{ maxWidth: "28rem", margin: "0 auto", padding: "6rem 1.25rem", textAlign: "center" }}>
      <h1 style={{ fontSize: "1.5rem", fontWeight: 600 }}>La page ne s&apos;est pas affichée</h1>
      <p style={{ marginTop: "0.75rem" }}>Rechargez-la. Si cela continue, vérifiez votre connexion internet.</p>
      <button type="button" onClick={() => window.location.reload()} style={{ marginTop: "1.5rem", padding: "0.75rem 1.25rem", borderRadius: "0.5rem", background: "#14213d", color: "#fff", fontWeight: 500 }}>Recharger la page</button>
    </div>
  );
}
