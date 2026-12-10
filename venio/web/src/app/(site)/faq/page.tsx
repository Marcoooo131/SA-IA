import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHero } from "@/components/site/SiteChrome";

export const metadata: Metadata = { title: "Questions fréquentes", description: "Fonctionnement, appels manqués, SMS, données personnelles, abonnement : les réponses aux questions fréquentes sur Veanio." };

const FAQ: { group: string; items: [string, string][] }[] = [
  { group: "Fonctionnement", items: [
    ["Mes clients doivent-ils créer un compte ?", "Non. Ils répondent aux questions, choisissent un créneau et laissent leurs coordonnées. Un lien personnel leur permet ensuite de reporter ou d'annuler."],
    ["Puis-je modifier les questions du parcours ?", "Oui : textes, icônes et caractère obligatoire depuis votre espace, avec un brouillon et une publication versionnée. Les demandes en cours restent sur la version qu'elles ont commencée."],
    ["Comment sont calculés les créneaux ?", "À partir des horaires de chaque collaborateur, de vos pauses, absences et jours fériés, du délai minimum et du temps de trajet entre deux rendez-vous. Un créneau réservé n'est plus proposé à personne d'autre."],
  ] },
  { group: "Appels manqués et SMS", items: [
    ["Comment Veanio sait-il qu'un appel n'a pas été pris ?", "Votre ligne renvoie les appels sans réponse vers un numéro Veanio : si l'appel arrive chez nous, c'est que vous n'avez pas décroché. Vous gardez votre numéro et vous n'installez aucune application."],
    ["La fonction est-elle disponible ?", "Oui. Votre conseiller vous attribue un numéro Veanio vers lequel renvoyer vos appels non répondus ; sur Android, une option gratuite envoie le SMS depuis votre propre téléphone. Une ligne de test permet d'essayer sans envoyer de SMS."],
    ["Un prospect peut-il recevoir plusieurs SMS ?", "Non : un seul SMS pour des appels rapprochés, un plafond par numéro sur 30 jours, jamais la nuit, jamais vers un numéro masqué, exclu, de démarchage, ni vers un client qui a déjà un rendez-vous ou qui a demandé à ne plus en recevoir. Depuis le SMS, l'appelant peut aussi simplement demander à être rappelé."],
    ["Combien coûtent les SMS ?", "L'abonnement inclut 100 SMS par mois ; au-delà, des packs prépayés (100 SMS pour 10 € HT, 500 pour 40 € HT). Un SMS simulé ou qui ne part pas ne consomme aucun crédit."],
  ] },
  { group: "Données et sécurité", items: [
    ["Où sont hébergées les données ?", "Dans l'Union européenne. Les données de chaque entreprise sont isolées au niveau de la base de données elle-même."],
    ["Qui est responsable des données de mes clients ?", "Vous êtes responsable du traitement des données de vos clients ; Veanio agit comme sous-traitant, pour votre compte uniquement. Vos clients ne sont jamais contactés par Veanio pour autre chose que leur rendez-vous avec vous."],
    ["Les photos envoyées par les clients sont-elles protégées ?", "Elles sont accessibles uniquement à votre entreprise, et les images sont ré-encodées pour supprimer les métadonnées, dont la position GPS."],
  ] },
  { group: "Abonnement", items: [
    ["Y a-t-il un engagement ?", "Pas avec la formule mensuelle : vous résiliez à tout moment, avec effet à la fin du mois payé. La formule annuelle vous engage 12 mois, en échange d'une remise de 15 % (397,80 € HT par an au lieu de 468 €)."],
    ["Que deviennent mes rendez-vous si mon abonnement s'arrête ?", "Les rendez-vous déjà confirmés sont maintenus, avec leurs rappels. Seules les nouvelles réservations sont suspendues."],
  ] },
];

export default function FaqPage() {
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage",
        mainEntity: FAQ.flatMap((g) => g.items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } }))) }} />
      <PageHero eyebrow="FAQ" title="Questions fréquentes" />
      <div className="mx-auto max-w-3xl px-5 pb-24">
        {FAQ.map((g) => (
          <section key={g.group} className="mb-12">
            <h2 className="text-xl font-semibold text-ink">{g.group}</h2>
            <div className="mt-4 divide-y divide-line rounded-frame border border-line bg-surface">
              {g.items.map(([q, a]) => (
                <details key={q} className="group px-5 py-4">
                  <summary className="cursor-pointer list-none font-medium text-ink [&::-webkit-details-marker]:hidden">
                    <span className="flex items-start justify-between gap-4">{q}<span aria-hidden className="text-ink-subtle transition-transform group-open:rotate-45">+</span></span>
                  </summary>
                  <p className="mt-3 text-ink-muted">{a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
        <p className="text-ink-muted">Une autre question ? <Link className="font-medium text-signal-strong underline" href="/demo">Essayez la démonstration</Link> ou <Link className="font-medium text-signal-strong underline" href="/inscription">créez un espace d&apos;essai</Link>.</p>
      </div>
    </>
  );
}
