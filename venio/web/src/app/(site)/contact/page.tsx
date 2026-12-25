import type { Metadata } from "next";
import { CalendarCheck, Clock, PhoneCall, ShieldCheck } from "lucide-react";
import { MeetingForm } from "@/components/site/LeadForms";
import { PageHero } from "@/components/site/SiteChrome";
import { PRICE, VAT_REGISTERED, htCents } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Contacter Veanio, prendre rendez-vous",
  description: "Un conseiller Veanio vous appelle ou vous rencontre dans votre entreprise pour vous montrer comment ne plus perdre de clients sur appel manqué.",
  alternates: { canonical: "/contact" },
};

const POINTS = [
  { Icon: PhoneCall, title: "Un échange concret", text: "Nous regardons ensemble vos appels manqués, votre agenda et vos prestations." },
  { Icon: CalendarCheck, title: "Votre page prête en direct", text: "Nous pouvons créer votre espace pendant le rendez-vous et l'essayer avec vous." },
  { Icon: Clock, title: "Réponse sous 24 h ouvrées", text: "Nous vous recontactons pour fixer l'heure qui vous convient." },
  { Icon: ShieldCheck, title: "Sans engagement", text: `14 jours d'essai gratuit, puis ${PRICE.month}, résiliable à tout moment.` },
];

export default function ContactPage() {
  return (
    <>
      <PageHero eyebrow="Rendez-vous" title="Parlons de votre entreprise."
        intro="Par téléphone ou en personne : un conseiller vous montre Veanio sur votre propre activité et répond à vos questions." />
      <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-24 lg:grid-cols-[minmax(0,13fr)_minmax(0,21fr)]">
        <ul className="space-y-6">
          {POINTS.map(({ Icon, title, text }) => (
            <li key={title} className="flex gap-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-signal/15"><Icon aria-hidden className="h-5 w-5 text-signal-strong" /></span>
              <span><span className="block font-semibold text-ink">{title}</span><span className="text-ink-muted">{text}</span></span>
            </li>
          ))}
        </ul>
        <MeetingForm />
      </div>
    </>
  );
}
