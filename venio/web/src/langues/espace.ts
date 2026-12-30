"use client";
// Langue de l'espace professionnel. Les adresses restent les mêmes (/app/…) : le site affiche la version portugaise
// quand le témoin « veanio_langue » vaut pt (voir src/middleware.ts). Il suit la langue de l'entreprise, sauf si la
// personne en a choisi une autre dans son profil : la valeur se termine alors par « ! ».
import { useEffect } from "react";
import { DEMO } from "@/lib/routes";
import { LANGUE, type Langue } from "./langue";

const NOM = "veanio_langue";
const lire = () => (typeof document === "undefined" ? "" : /(?:^|; )veanio_langue=([^;]*)/.exec(document.cookie)?.[1] ?? "");
const ecrire = (v: string) => { document.cookie = `${NOM}=${v}; path=/; max-age=31536000; samesite=lax${window.location.protocol === "https:" ? "; secure" : ""}`; };

/** Après une connexion ou une inscription : l'espace s'ouvre dans la langue de la page où l'on se trouvait. */
export const suivreLaPage = () => { if (!DEMO) ecrire(LANGUE); };
/** Choix fait dans le profil, gardé sur cet appareil. */
export function choisirLangue(l: Langue) { ecrire(`${l}!`); window.location.reload(); }

/** L'espace s'affiche dans la langue de l'entreprise : recharge une seule fois si ce n'est pas le cas. */
export function useLangueDeLEspace(langue: string | undefined) {
  useEffect(() => {
    if (DEMO || !langue) return;
    const v = lire(), voulue = v.endsWith("!") ? v.slice(0, 2) : langue === "pt" ? "pt" : "fr";
    if (voulue === LANGUE) { if (!v) ecrire(voulue); return; }
    try { if (sessionStorage.getItem(NOM) === voulue) return; sessionStorage.setItem(NOM, voulue); } catch { return; }   // jamais deux rechargements de suite
    if (!v.endsWith("!")) ecrire(voulue);
    window.location.reload();
  }, [langue]);
  useEffect(() => { try { if (langue && (lire().slice(0, 2) || "fr") === LANGUE) sessionStorage.removeItem(NOM); } catch { /* rien */ } }, [langue]);
}
