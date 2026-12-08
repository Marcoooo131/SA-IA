import type { MetadataRoute } from "next";

export const dynamic = "force-static"; // requis pour la démonstration statique (output: export)

// Installation sur l'écran d'accueil (Android : Chrome → « Installer l'application » ; iPhone : Partager →
// « Sur l'écran d'accueil ») : l'espace professionnel s'ouvre comme une application, sans barre du navigateur.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Veanio — rendez-vous et appels manqués",
    short_name: "Veanio",
    description: "Vos demandes, votre agenda et vos appels manqués.",
    id: "/app",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#14213d",
    theme_color: "#14213d",
    lang: "fr",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
