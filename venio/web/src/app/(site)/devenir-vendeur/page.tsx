import type { Metadata } from "next";
import Link from "next/link";
import { ResellerForm } from "@/components/site/LeadForms";
import { PageHero, Section } from "@/components/site/SiteChrome";
import { buttonClass } from "@/components/ui";

export const metadata: Metadata = {
  title: "Devenir vendeur indépendant Veanio",
  description: "Vendez Veanio aux artisans, salons de coiffure et prothésistes ongulaires de votre secteur : 80 € par client, 120 € avec engagement d'un an.",
  alternates: { canonical: "/devenir-vendeur" },
};

const STEPS = [
  { title: "Candidatez", text: "Envoyez le formulaire. Nous vous appelons pour faire connaissance et signer un contrat d'apporteur indépendant." },
  { title: "Présentez Veanio", text: "Démonstration, vidéos et argumentaire fournis. Vous créez l'espace du professionnel avec lui, en quelques minutes." },
  { title: "Le client s'abonne", text: "Vous nous signalez chaque professionnel inscrit grâce à vous : il vous est attribué dans notre suivi des commissions." },
  { title: "Vous êtes payé", text: "Votre commission est versée sur ses deux premiers mois d'abonnement payés." },
];

export default function ResellerPage() {
  return (
    <>
      <PageHero title="Vendez Veanio près de chez vous."
        intro="Artisans, salons, prothésistes ongulaires : tous perdent des clients sur appel manqué. Vous leur apportez la solution, nous vous payons pour chaque abonnement.">
        <a href="#candidature" className={buttonClass("primary", "lg")}>Envoyer ma candidature</a>
      </PageHero>

      <Section title="Deux mois d'abonnement pour vous." side
        intro="Chaque versement correspond à un mois réellement payé par le client. L'essai gratuit de 14 jours n'est pas commissionné.">
        <dl className="border-t-[2.5px] border-ink">
          {[["Client sans engagement", "80 €", "40 € le 1er mois, puis 40 € le 2e mois"], ["Client engagé un an", "120 €", "60 € le 1er mois, puis 60 € le 2e mois"]].map(([t, n, d]) => (
            <div key={t} className="grid items-end gap-x-8 gap-y-1 border-b border-line py-6 sm:grid-cols-[1fr_auto]"><dt><span className="t-h3 block">{t}</span><span className="mt-1 block text-ink-muted">{d}</span></dt><dd className="tabular font-display text-6xl font-bold tracking-[-0.04em] text-ink">{n}</dd></div>
          ))}
        </dl>
        <p className="mt-5 text-sm text-ink-muted">Montants hors taxes, par client, sans plafond. Activité exercée en indépendant (micro-entreprise, société ou agent commercial), sans lien de subordination ni objectif imposé.</p>
      </Section>

      <Section title="Quatre étapes, aucun stock, aucun investissement." tone="mist">
        <ol className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} className="border-t-[2.5px] border-ink pt-4"><span className="tabular font-display text-3xl font-bold text-ink">{i + 1}</span><span className="t-h3 mt-2 block">{title}</span><span className="mt-1.5 block text-ink-muted">{text}</span></li>
          ))}
        </ol>
      </Section>

      <Section id="candidature" title="Rejoignez le réseau Veanio." side
        intro={<>L&apos;expérience de la vente terrain est appréciée, pas obligatoire. Ce qui compte, c&apos;est votre réseau local.<span className="mt-4 block text-base">Déjà vendeur ? <Link className="link" href="/guide-vendeur">Ouvrir le guide du vendeur</Link></span></>}>
        <ResellerForm />
      </Section>
    </>
  );
}
