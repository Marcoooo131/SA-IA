import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Créer un compte Veanio : essai gratuit 14 jours",
  description: "Créez votre page de réservation en deux minutes : choisissez votre métier, vos prestations sont déjà prêtes. Essai gratuit de 14 jours, sans carte bancaire.",
  alternates: { canonical: "/inscription" },
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
