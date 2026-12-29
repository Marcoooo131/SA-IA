import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  // Les pages /r/<entreprise> sont autorisées : chacune décide elle-même (balise robots) si elle est indexable,
  // selon que l'entreprise a choisi d'apparaître dans l'annuaire.
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/app/", "/m/", "/api/", "/c/", "/rdv/", "/design-system", "/vendeur", "/mot-de-passe", "/mot-de-passe-oublie", "/verifier-email", "/r/*/rdv/", "/r/*/avis/", "/r/*/attente/", "/affiche",
      "/pt/c/", "/pt/s/", "/pt/rdv/", "/pt/nova-palavra-passe", "/pt/palavra-passe-esquecida", "/pt/confirmar-email", "/pt/app", "/pt/m/", "/pt/affiche", "/pt/apercu", "/pt/fidelite", "/pt/cartes", "/pt/r/*/rdv/", "/pt/r/*/avis/", "/pt/r/*/attente/"] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
