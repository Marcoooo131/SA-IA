import type { Metadata } from "next";
import { CallToAction, PageHero } from "@/components/site/SiteChrome";
import { SectorList } from "@/components/site/SectorList";

export const metadata: Metadata = {
  title: "Prise de rendez-vous en ligne par métier : artisans, coiffeurs, ongles",
  description: "Des parcours de réservation prêts à l'emploi pour les artisans, garages, salons de coiffure, prothésistes ongulaires, agences immobilières, déménageurs et indépendants.",
};

export default function SectorsPage() {
  return (
    <>
      <PageHero title="Un modèle prêt pour votre métier."
        intro="Ouvrez le vôtre pour voir les questions posées à vos clients et les rendez-vous proposés. Tout se modifie, sans rien coder." />
      <SectorList />
      <CallToAction title="Votre métier n'est pas dans la liste ?" text="Le modèle « Autre activité » convient à tout métier qui commence par un rendez-vous. 14 jours gratuits, sans carte bancaire." href="/inscription?metier=generique" label="Partir du modèle général" />
    </>
  );
}
