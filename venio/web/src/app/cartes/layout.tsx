import type { Metadata } from "next";
// L'icône ajoutée à l'écran d'accueil ouvre les cartes du client (et non l'espace professionnel).
export const metadata: Metadata = { title: "Mes cartes de fidélité", manifest: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/cartes.webmanifest`, robots: { index: false }, referrer: "no-referrer", appleWebApp: { capable: true, title: "Mes cartes" } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
