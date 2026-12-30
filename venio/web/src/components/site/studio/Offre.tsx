// L'offre, telle qu'elle est vendue aujourd'hui (lib/pricing). Aucun avis ni chiffre de clientèle : il n'y en a pas encore à montrer.
import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PRICE, VAT_REGISTERED } from "@/lib/pricing";
import { Cta, LineButton } from "../Cta";
import { MissedCallsSimulator } from "../home/MissedCallsSimulator";

const INCLUS = [
  ["Votre page de réservation, à votre nom et à vos couleurs", "/logiciel-prise-de-rendez-vous"],
  ["Le SMS après chaque appel manqué, et 100 SMS inclus par mois", "/sms-appel-manque"],
  ["L'agenda, les confirmations et les rappels", "/fonctionnalites#rappels"],
  ["Les fiches clients, les avis et la carte de fidélité", "/logiciel-gestion-clients"],
  ["L'assistant, à la voix ou au clavier", "/assistant"],
  ["Votre équipe entière, sans supplément par personne", "/logiciel-planning-equipe"],
] as const;

export function Offre() {
  return (
    <section id="offre" className="cadre py-20 md:py-28" aria-labelledby="titre-offre">
      <h2 id="titre-offre" className="titre max-w-3xl text-[2.3rem] md:text-6xl">Une seule offre. Tout est dedans.</h2>
      <div className="offre mt-12 lg:grid-cols-[minmax(0,21fr)_minmax(0,16fr)]">
        <div className="verre offre-carte flex flex-col justify-between gap-12">
          <Link href="/tarifs" prefetch={false} data-zoom="" className="block rounded-xl">
            <p className="prix tabular">39<small>&nbsp;€ par mois</small></p>
            <p className="mt-6 max-w-md text-ink-muted">Par entreprise, sans engagement ni commission. Ou {PRICE.annual}. {VAT_REGISTERED ? "" : "TVA non applicable."}</p>
          </Link>
          <div>
            <div className="actions !mt-0"><Cta href="/inscription">Essayer gratuitement</Cta><LineButton href="/tarifs" night>Voir le détail</LineButton></div>
            <p className="mt-5 text-ink-muted">14 jours d&apos;essai, sans carte bancaire. À la fin, rien n&apos;est prélevé si vous ne vous abonnez pas.</p>
          </div>
        </div>
        <ul className="flex flex-col justify-center divide-y divide-line rounded-[20px] px-1 lg:px-8">
          {INCLUS.map(([t, href]) => <li key={t}><Link href={href} prefetch={false} data-zoom="" className="group flex gap-4 py-4 text-[1.06rem] text-ink"><Check aria-hidden className="mt-1 h-[18px] w-[18px] shrink-0 text-signal" strokeWidth={2.25} /><span className="flex-1">{t}</span><ArrowRight aria-hidden className="mt-1.5 h-4 w-4 shrink-0 text-ink-subtle transition-[translate,color] group-hover:translate-x-1 group-hover:text-signal-strong" /></Link></li>)}
        </ul>
      </div>
      <div className="mt-20">
        <h3 className="titre max-w-2xl text-[1.75rem] md:text-4xl">Est-ce rentable pour vous ? Faites le calcul.</h3>
        <p className="mt-4 max-w-xl text-ink-muted">Avec vos chiffres, pas les nôtres.</p>
        <div className="mt-8"><Suspense><MissedCallsSimulator /></Suspense></div>
        <p className="mt-6 text-ink-muted">Vous préférez voir avant de vous inscrire ? <Link href="/demo" className="font-medium text-ink underline decoration-signal underline-offset-4">Lancez la démonstration</Link>, elle rejoue tout le parcours.</p>
      </div>
    </section>
  );
}
