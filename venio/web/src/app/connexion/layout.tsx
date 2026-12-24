import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Connexion à votre espace Veanio",
  description: "Connectez-vous à Veanio pour retrouver votre agenda, vos demandes, vos clients et vos appels manqués. Mot de passe oublié ? Réinitialisez-le en une minute.",
  alternates: { canonical: "/connexion" },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
