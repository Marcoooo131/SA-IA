import type { Metadata } from "next";
import Link from "next/link";
import { BadgeEuro, Handshake, Presentation, UserCheck } from "lucide-react";
import { ResellerForm } from "@/components/site/LeadForms";
import { PageHero, Section } from "@/components/site/SiteChrome";

export const metadata: Metadata = {
  title: "Devenir vendeur indépendant pour Veanio",
  description: "Vendez Veanio aux artisans, salons de coiffure et prothésistes ongulaires de votre secteur : 80 € par client, 120 € avec engagement d'un an.",
  alternates: { canonical: "/devenir-vendeur" },
};

const STEPS = [
  { Icon: UserCheck, title: "Candidatez", text: "Envoyez le formulaire. Nous vous appelons pour faire connaissance et signer un contrat d'apporteur indépendant." },
  { Icon: Presentation, title: "Présentez Veanio", text: "Démonstration, vidéos et argumentaire fournis. Vous créez l'espace du professionnel avec lui, en quelques minutes." },
  { Icon: Handshake, title: "Le client s'abonne", text: "Vous nous signalez chaque professionnel inscrit grâce à vous : il vous est attribué dans notre suivi des commissions." },
  { Icon: BadgeEuro, title: "Vous êtes payé", text: "Votre commission est versée sur ses deux premiers mois d'abonnement payés." },
];

export default function ResellerPage() {
  return (
    <>
      <PageHero eyebrow="Vendeurs indépendants" title="Vendez Veanio près de chez vous."
        intro="Artisans, salons de coiffure, prothésistes ongulaires : tous perdent des clients sur appel manqué. Vous leur apportez la solution, nous vous rémunérons pour chaque abonnement." />

      <Section eyebrow="Rémunération" title="Le prix de l'abonnement, reversé sur deux mois." tone="surface">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-frame border border-line bg-paper p-6">
            <p className="text-sm font-semibold text-ink-muted">Client sans engagement</p>
            <p className="mt-2 font-display text-5xl font-semibold text-ink">80 €</p>
            <p className="mt-3 text-ink-muted"><strong className="text-ink">40 €</strong> le 1<sup>er</sup> mois, puis <strong className="text-ink">40 €</strong> le 2<sup>e</sup> mois.</p>
          </div>
          <div className="rounded-frame border border-signal bg-paper p-6 ring-1 ring-signal">
            <p className="text-sm font-semibold text-signal-strong">Client engagé 1 an</p>
            <p className="mt-2 font-display text-5xl font-semibold text-ink">120 €</p>
            <p className="mt-3 text-ink-muted"><strong className="text-ink">60 €</strong> le 1<sup>er</sup> mois, puis <strong className="text-ink">60 €</strong> le 2<sup>e</sup> mois.</p>
          </div>
        </div>
        <p className="mt-6 max-w-3xl text-sm text-ink-muted">
          Montants hors taxes, par client. Chaque versement correspond à un mois d&apos;abonnement réellement payé par le client
          (l&apos;essai gratuit de 14 jours n&apos;est pas commissionné). Aucun plafond : vous êtes rémunéré pour chaque client apporté.
          Activité exercée en indépendant (micro-entreprise, société ou agent commercial), sans lien de subordination ni objectif imposé.
        </p>
      </Section>

      <Section eyebrow="Comment ça marche" title="Quatre étapes, aucun stock, aucun investissement.">
        <ol className="grid gap-6 md:grid-cols-4">
          {STEPS.map(({ Icon, title, text }, i) => (
            <li key={title} className="rounded-frame border border-line bg-surface p-5">
              <span className="flex items-center gap-2 text-sm font-semibold text-signal-strong"><Icon aria-hidden className="h-5 w-5" />Étape {i + 1}</span>
              <span className="mt-3 block font-semibold text-ink">{title}</span>
              <span className="mt-1 block text-ink-muted">{text}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="candidature" eyebrow="Candidature" title="Rejoignez le réseau Veanio." tone="surface"
        intro="Expérience de la vente terrain appréciée, mais pas obligatoire : ce qui compte, c'est votre réseau local et l'envie d'aider les indépendants.">
        <div className="max-w-3xl"><ResellerForm /></div>
        <p className="mt-6 text-sm text-ink-muted">Déjà vendeur ? <Link className="underline underline-offset-2" href="/guide-vendeur">Ouvrir le guide du vendeur illustré</Link>.</p>
      </Section>
    </>
  );
}
