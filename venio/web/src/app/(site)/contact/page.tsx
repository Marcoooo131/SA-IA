import type { Metadata } from "next";
import { MeetingForm } from "@/components/site/LeadForms";
import { PageHero } from "@/components/site/SiteChrome";
import { CONTACT_EMAIL } from "@/content/nav";

export const metadata: Metadata = {
  title: "Prendre rendez-vous avec Veanio",
  description: "Un conseiller Veanio vous appelle ou vous rencontre dans votre entreprise pour vous montrer comment ne plus perdre de clients sur appel manqué.",
  alternates: { canonical: "/contact" },
};

const NEXT = [
  ["Nous vous recontactons sous 24 h ouvrées", "Pour fixer l'heure de l'appel ou de la visite qui vous arrange."],
  ["Nous regardons votre activité avec vous", "Vos appels manqués, votre agenda, vos prestations. Comptez une vingtaine de minutes."],
  ["Vous repartez avec votre page", "Si vous le souhaitez, nous la créons pendant l'échange. L'essai dure 14 jours, sans engagement."],
];

export default function ContactPage() {
  return (
    <>
      <PageHero title="Parlons de votre entreprise."
        intro="Par téléphone ou en personne, un conseiller vous montre Veanio sur votre propre activité." />
      <div className="wrap grid gap-x-16 gap-y-14 py-10 md:py-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <MeetingForm />
        <div className="lg:pt-2">
          <h2 className="t-h3">Et ensuite ?</h2>
          <ol className="mt-5">
            {NEXT.map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[2rem_1fr] gap-3 border-t border-line py-5"><span className="tabular font-display text-xl font-bold text-ink">{i + 1}</span><div><p className="font-medium text-ink">{t}</p><p className="mt-1 text-ink-muted">{d}</p></div></li>
            ))}
          </ol>
          <p className="border-t border-line pt-5 text-ink-muted">Vous préférez écrire ? <a href={`mailto:${CONTACT_EMAIL}`} className="link [overflow-wrap:anywhere]">{CONTACT_EMAIL}</a></p>
        </div>
      </div>
    </>
  );
}
