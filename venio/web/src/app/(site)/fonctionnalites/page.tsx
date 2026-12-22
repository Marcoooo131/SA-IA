import type { Metadata } from "next";
import { CallToAction, PageHero, PhoneScreen, Screen } from "@/components/site/SiteChrome";
import { fr } from "@/lib/typo";
import { cx } from "@/components/ui";

export const metadata: Metadata = {
  title: "Fonctionnalités : réservation en ligne, SMS après appel manqué, rappels",
  description: "Récupération des appels manqués, parcours de réservation par métier, créneaux réels, rappels automatiques, fidélité, avis, acomptes et accès pour l'équipe.",
};

type Feature = {
  id: string; title: string; what: string; benefit: string; example: string;
  capture?: { src: string; alt: string; mobile?: boolean };
};

const FEATURES: Feature[] = [
  {
    id: "appels-manques", title: "Récupération des appels manqués",
    what: "Les appels sans réponse sont renvoyés vers votre numéro Veanio (ou captés gratuitement par votre téléphone Android). Après un court délai de validation, un SMS d'un seul segment invite l'appelant à décrire son besoin et à réserver. Des règles évitent les envois inutiles : numéro masqué, fixe ou étranger, appels rapprochés, horaires de nuit, numéro exclu ou en opposition, prospect déjà rappelé.",
    benefit: "Un appel manqué n'est plus un prospect perdu : il devient une demande, que vous retrouvez rattachée à l'appel.",
    example: "Un artisan sur un chantier ne décroche pas à 10 h 42. À 10 h 44, l'appelant reçoit le SMS ; à 10 h 50, il a réservé une visite technique pour jeudi.",
    capture: { src: "app-appels", alt: "Historique des appels manqués avec SMS, liens ouverts et rendez-vous récupérés (données de démonstration)" },
  },
  {
    id: "parcours", title: "Parcours de réservation par métier",
    what: "Une question à la fois, des choix visuels, des photos, des conditions : la suite du parcours et la prestation proposée dépendent des réponses. Le client peut revenir en arrière, s'interrompre et reprendre plus tard.",
    benefit: "Vous recevez des demandes complètes, et les rendez-vous inutiles sont orientés vers un simple appel.",
    example: "Pour un garage, « véhicule non roulant » oriente vers un appel conseil plutôt qu'un rendez-vous atelier.",
    capture: { src: "mobile-parcours", alt: "Parcours de réservation sur mobile (données de démonstration)", mobile: true },
  },
  {
    id: "creneaux", title: "Créneaux réellement libres",
    what: "Les créneaux tiennent compte des horaires de chaque collaborateur, des pauses, des jours fériés, des absences, du délai minimum et du temps de trajet entre deux rendez-vous. Deux clients ne peuvent jamais réserver le même créneau.",
    benefit: "Plus d'allers-retours pour trouver une date, plus de double réservation.",
    example: "Une visite de 1 h suivie de 30 min de trajet bloque 1 h 30 dans l'agenda du technicien.",
    capture: { src: "mobile-creneaux", alt: "Choix d'un créneau sur mobile (données de démonstration)", mobile: true },
  },
  {
    id: "dossier", title: "Dossier client complet",
    what: "Chaque demande arrive avec les réponses, un résumé, les photos sans métadonnées de localisation, l'adresse et les coordonnées. Notes internes, statuts, historique des envois.",
    benefit: "Vous arrivez préparé, et toute l'équipe a la même information.",
    example: "Avant une visite de salle de bain, vous connaissez la surface, les travaux envisagés, le délai et vous avez vu les photos.",
    capture: { src: "app-dossier", alt: "Dossier d'une demande (données de démonstration)" },
  },
  {
    id: "rappels", title: "Confirmations et rappels automatiques",
    what: "Email de confirmation avec fichier agenda, rappel la veille, lien personnel pour reporter ou annuler dans le délai que vous fixez.",
    benefit: "Moins d'oublis et d'absences, sans relance manuelle.",
    example: "Le client reporte lui-même son rendez-vous de mardi à jeudi : l'agenda et vos notifications sont mis à jour.",
    capture: { src: "app-agenda", alt: "Agenda de l'espace entreprise (données de démonstration)" },
  },
  {
    id: "avis", title: "Avis clients vérifiés",
    what: "Après chaque rendez-vous honoré, le client reçoit un email pour vous noter. Seuls de vrais clients peuvent laisser un avis. Votre note moyenne s'affiche sur votre page de réservation et dans l'annuaire ; vous répondez publiquement et signalez un avis abusif.",
    benefit: "Une réputation qui se construit toute seule, et qui rassure les nouveaux clients au moment de réserver.",
    example: "Lundi, Camille marque le rendez-vous de Léa comme terminé. Le soir même, Léa laisse 5 étoiles ; la note du salon passe à 4,7 dans l'annuaire.",
    capture: { src: "mobile-avis", alt: "Note moyenne et avis vérifiés sur la page de réservation (données de démonstration)", mobile: true },
  },
  {
    id: "clients", title: "Fiches clients et liste d'attente",
    what: "Chaque client avec son historique, ses visites, ses absences, vos notes privées et un repère « client fidèle ». Quand aucun créneau ne convient, le client s'inscrit sur la liste d'attente et il est prévenu automatiquement dès qu'une place se libère.",
    benefit: "Vous personnalisez l'accueil et vous remplissez les créneaux annulés sans passer un coup de fil.",
    example: "Un rendez-vous du samedi est annulé : Inès, inscrite pour « le samedi matin », reçoit l'alerte et réserve la place en cinq minutes.",
    capture: { src: "app-clients", alt: "Fiches clients avec notes privées et historique (données de démonstration)" },
  },
  {
    id: "acomptes", title: "Acomptes en ligne",
    what: "Demandez un acompte (pourcentage ou montant fixe) pour confirmer chaque rendez-vous. Le paiement par carte arrive directement sur votre compte bancaire via Stripe. Remboursement automatique en cas d'annulation dans les délais, acompte conservé en cas d'absence.",
    benefit: "Les absences coûtent enfin quelque chose, sans aucune commission prélevée par Veanio.",
    example: "Une coloration de 2 h à 90 € : la cliente règle 27 € d'acompte en réservant. Elle ne vient pas : le créneau perdu est en partie compensé.",
    capture: { src: "app-acomptes", alt: "Réglage de l'acompte à la réservation (données de démonstration)" },
  },
  {
    id: "application", title: "Application, notifications et bilan mensuel",
    what: "Application Android à installer en un geste, notification à chaque nouveau rendez-vous, rappel SMS la veille, kit de partage (QR code, affiche A4, messages prêts à copier) et bilan de votre activité chaque mois par email.",
    benefit: "Vous suivez tout depuis votre téléphone, entre deux clients.",
    example: "Pendant une prestation, le téléphone vibre : « Nouveau rendez-vous — Coupe femme, samedi 10 h ».",
    capture: { src: "mobile-app", alt: "Agenda du jour dans la version mobile de Veanio (données de démonstration)", mobile: true },
  },
  {
    id: "fidelite", title: "Carte de fidélité dans le téléphone",
    what: "Tampons ou cagnotte, avec la récompense que vous choisissez. Le client ajoute sa carte à Google Wallet, sans installer d'application ; vous scannez son QR code à la caisse. Après le délai que vous fixez sans visite, Veanio lui envoie un SMS de relance s'il l'a accepté.",
    benefit: "Vos clients ont une raison de revenir, et ceux qui s'éloignent reçoivent un rappel.",
    example: "Léa a 12 € sur sa cagnotte et n'est pas venue depuis six semaines : elle reçoit un SMS avec le lien pour réserver.",
    capture: { src: "app-fidelite", alt: "Programme de fidélité dans l'espace professionnel (données de démonstration)" },
  },
  {
    id: "equipe", title: "Un accès pour chaque salarié",
    what: "Ajoutez vos salariés, donnez-leur une couleur dans l'agenda et invitez-les par email. Chacun voit ses propres rendez-vous et reçoit ses notifications ; vous gardez la vue d'ensemble et vous réattribuez un rendez-vous en un geste.",
    benefit: "Chacun sait qui fait quoi, sans supplément de prix.",
    example: "Le matin, Inès est absente : vous attribuez son rendez-vous de 11 h à Camille, qui est prévenue.",
    capture: { src: "app-equipe", alt: "Gestion de l'équipe dans l'espace professionnel (données de démonstration)" },
  },
  {
    id: "planity", title: "Déjà sur Planity ? Gardez-le.",
    what: "Activez le mode complément : votre page Veanio renvoie vers Planity pour réserver. Si vous transférez vos emails de réservation Planity vers votre adresse Veanio, les rendez-vous s'ajoutent à votre agenda et vos clients à votre fichier.",
    benefit: "Veanio ajoute ce qui manque : la fidélité, les relances SMS, le SMS après un appel manqué et les avis.",
    example: "Votre page Veanio affiche un bouton « Réserver sur Planity » et votre carte de fidélité.",
  },
];

const GROUPS: { title: string; text: string; ids: string[] }[] = [
  { title: "Quand on vous contacte", text: "L'appel que vous ne pouvez pas prendre devient une demande complète, avec un créneau qui vous convient.", ids: ["appels-manques", "parcours", "creneaux", "acomptes"] },
  { title: "Avant le rendez-vous", text: "Vous arrivez préparé, et votre client n'oublie pas.", ids: ["dossier", "rappels"] },
  { title: "Après le rendez-vous", text: "Un client content le dit, et revient.", ids: ["avis", "fidelite", "clients"] },
  { title: "Au quotidien", text: "Dans votre poche, avec votre équipe et avec les outils que vous avez déjà.", ids: ["equipe", "application", "planity"] },
];

const BY_ID = Object.fromEntries(FEATURES.map((f) => [f.id, f])) as Record<string, Feature>;
const PANEL: Record<string, "signal" | "ink"> = { parcours: "signal", avis: "ink" };

export default function FeaturesPage() {
  return (
    <>
      <PageHero title="Du premier appel au client qui revient."
        intro="Chaque fonction répond à une perte précise : un appel sans réponse, une demande incomplète, un rendez-vous oublié, un client qu'on ne revoit pas." />
      <nav aria-label="Sur cette page" className="border-b border-line bg-surface">
        <ul className="wrap grid gap-x-8 gap-y-6 py-8 sm:grid-cols-2 lg:grid-cols-4">
          {GROUPS.map((g) => (
            <li key={g.title}><p className="font-semibold text-ink">{g.title}</p>
              <ul className="mt-2 text-[15px]">{g.ids.map((id) => <li key={id}><a href={`#${id}`} className="block py-1.5 text-ink-muted underline decoration-transparent decoration-2 underline-offset-4 transition-colors hover:text-ink hover:decoration-signal">{BY_ID[id].title}</a></li>)}</ul></li>
          ))}
        </ul>
      </nav>
      {GROUPS.map((g, gi) => (
        <section key={g.title} className={cx(gi % 2 === 1 && "bg-paper")}>
          <div className="wrap py-16 md:py-24">
            <h2 className="t-h2">{g.title}</h2>
            <p className="t-lead mt-3 max-w-xl">{g.text}</p>
            <div className="mt-12 space-y-16 md:mt-16 md:space-y-24">
              {g.ids.map((id) => {
                const f = BY_ID[id];
                return (
                  <article key={id} id={id} className={cx("grid scroll-mt-24 items-center gap-8 lg:gap-16", f.capture && !f.capture.mobile && "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]", f.capture?.mobile && "lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:[&>*:first-child]:order-2")}>
                    <div className="max-w-xl">
                      <h3 className="font-display text-[1.625rem] font-semibold leading-tight tracking-tight text-ink md:text-3xl">{f.title}</h3>
                      <p className="mt-4 text-lg text-ink">{fr(f.benefit)}</p>
                      <p className="mt-4 text-ink-muted"><span className="font-medium text-ink">Par exemple. </span>{fr(f.example)}</p>
                      <details className="mt-5 border-t border-line-strong">
                        <summary className="flex items-center justify-between gap-4 py-3.5 font-medium text-ink">Comment ça marche<span aria-hidden className="plus text-ink-muted" /></summary>
                        <p className="answer pb-4 text-ink-muted">{fr(f.what)}</p>
                      </details>
                    </div>
                    {f.capture && (f.capture.mobile
                      ? <PhoneScreen src={f.capture.src} alt={f.capture.alt} tone={PANEL[id] ?? "mist"} />
                      : <Screen src={f.capture.src} alt={f.capture.alt} />)}
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      ))}
      <CallToAction title="Le plus simple est d'essayer." text="La démonstration rejoue un appel manqué, le SMS et la réservation. Données fictives, rien n'est envoyé." href="/demo" label="Lancer la démonstration" />
    </>
  );
}
