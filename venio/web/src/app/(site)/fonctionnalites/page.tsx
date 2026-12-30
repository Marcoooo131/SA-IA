import { Cta } from "@/components/site/Cta";
import type { Metadata } from "next";
import { CalendarCheck } from "lucide-react";
import Link from "next/link";
import { Capture, PageHero, Section } from "@/components/site/SiteChrome";
import { Scenes } from "@/components/site/home/Scenes";
import { Badge, BrowserFrame, PhoneFrame, buttonClass, cx } from "@/components/ui";

export const metadata: Metadata = {
  title: "Fonctionnalités : réservation, SMS, agenda, clients",
  description: "Tout ce que fait Veanio : appels manqués, réservation en ligne, rappels, fiches clients, avis vérifiés, acomptes, assistant et application Android.",
};

type Feature = {
  id: string; title: string; what: string; benefit: string; example: string; tag?: string;
  capture: { src: string; alt: string; mobile?: boolean };
};

const FEATURES: Feature[] = [
  {
    id: "appels-manques", title: "Récupération des appels manqués",
    what: "L'application Veanio, sur votre téléphone Android, repère l'appel sans réponse et envoie le SMS depuis votre numéro, même fermée. Sur iPhone ou ligne fixe, vos appels sont renvoyés vers un numéro Veanio, qui s'en charge. Le SMS invite l'appelant à décrire son besoin et à réserver. Des règles évitent les envois inutiles : numéro masqué, fixe ou étranger, appels rapprochés, horaires de nuit, numéro exclu ou en opposition, prospect déjà rappelé.",
    benefit: "Un appel manqué n'est plus un prospect perdu : il devient une demande, que vous retrouvez rattachée à l'appel.",
    example: "Un artisan sur un chantier ne décroche pas à 10 h 42. À 10 h 44, l'appelant reçoit le SMS ; à 10 h 50, il a réservé une visite technique pour jeudi.",
    capture: { src: "app-appels.jpg", alt: "Suivi des appels manqués : SMS, lien ouvert, parcours et rendez-vous (données de démonstration)" },
  },
  {
    id: "parcours", title: "Parcours de réservation par métier",
    what: "Une question à la fois, des choix visuels, des photos, des conditions : la suite du parcours et la prestation proposée dépendent des réponses. Le client peut revenir en arrière, s'interrompre et reprendre plus tard.",
    benefit: "Vous recevez des demandes complètes, et les rendez-vous inutiles sont orientés vers un simple appel.",
    example: "Pour un garage, « véhicule non roulant » oriente vers un appel conseil plutôt qu'un rendez-vous atelier.",
    capture: { src: "mobile-parcours.jpg", alt: "Parcours de réservation sur mobile (données de démonstration)", mobile: true },
  },
  {
    id: "creneaux", title: "Créneaux réellement libres",
    what: "Les créneaux tiennent compte des horaires de chaque collaborateur, de vos ouvertures exceptionnelles, des pauses, des jours fériés, des absences, du délai minimum et du temps de trajet entre deux rendez-vous. Deux clients ne peuvent jamais réserver le même créneau.",
    benefit: "Plus d'allers-retours pour trouver une date, plus de double réservation.",
    example: "Une visite de 1 h suivie de 30 min de trajet bloque 1 h 30 dans l'agenda du technicien.",
    capture: { src: "mobile-creneaux.jpg", alt: "Choix d'un créneau sur mobile (données de démonstration)", mobile: true },
  },
  {
    id: "dossier", title: "Dossier client complet",
    what: "Chaque demande arrive avec les réponses, un résumé, les photos sans métadonnées de localisation, l'adresse et les coordonnées. Notes internes, statuts, historique des envois.",
    benefit: "Vous arrivez préparé, et toute l'équipe a la même information.",
    example: "Avant une visite de salle de bain, vous connaissez la surface, les travaux envisagés, le délai et vous avez vu les photos.",
    capture: { src: "app-dossier.jpg", alt: "Dossier d'une demande (données de démonstration)" },
  },
  {
    id: "rappels", title: "Confirmations et rappels automatiques",
    what: "Email de confirmation avec fichier agenda, rappel la veille, lien personnel pour reporter ou annuler dans le délai que vous fixez.",
    benefit: "Moins d'oublis et d'absences, sans relance manuelle.",
    example: "Le client reporte lui-même son rendez-vous de mardi à jeudi : l'agenda et vos notifications sont mis à jour.",
    capture: { src: "app-tableau.jpg", alt: "Tableau de bord de l'espace entreprise (données de démonstration)" },
  },
  {
    id: "avis", tag: "Nouveau", title: "Avis clients vérifiés",
    what: "Après chaque rendez-vous honoré, le client reçoit un email pour vous noter. Seuls de vrais clients peuvent laisser un avis. Votre note moyenne s'affiche sur votre page de réservation et dans l'annuaire ; vous répondez publiquement et signalez un avis abusif.",
    benefit: "Une réputation qui se construit toute seule, et qui rassure les nouveaux clients au moment de réserver.",
    example: "Lundi, Camille marque le rendez-vous de Léa comme terminé. Le soir même, Léa laisse 5 étoiles ; la note du salon passe à 4,7 dans l'annuaire.",
    capture: { src: "mobile-avis.jpg", alt: "Note moyenne et avis vérifiés sur la page de réservation (données de démonstration)", mobile: true },
  },
  {
    id: "clients", tag: "Nouveau", title: "Fiches clients et liste d'attente",
    what: "Une fiche par client, avec tout ce qui s'est passé : rendez-vous, appels manqués, SMS, e-mails, messages, avis et vos notes privées. Vous y rangez des photos et des documents, vous corrigez ses coordonnées, vous réunissez deux fiches en double et vous retrouvez d'un geste les clients à rappeler ou qui ne sont pas revenus. Quand aucun créneau ne convient, le client s'inscrit sur la liste d'attente et il est prévenu automatiquement dès qu'une place se libère.",
    benefit: "Vous personnalisez l'accueil et vous remplissez les créneaux annulés sans passer un coup de fil.",
    example: "Un rendez-vous du samedi est annulé : Inès, inscrite pour « le samedi matin », reçoit l'alerte et réserve la place en cinq minutes.",
    capture: { src: "app-clients.jpg", alt: "Fiches clients avec notes privées et historique (données de démonstration)" },
  },
  {
    id: "messages", tag: "Nouveau", title: "Une seule boîte pour tout ce qui attend",
    what: "Appels manqués et messages envoyés depuis votre page arrivent au même endroit, classés par « À traiter », « Pour moi » et « Terminées ». Vous répondez sur place, vous appelez d'un geste, vous laissez une note à l'équipe ou vous confiez la conversation à un collègue. Vos textes habituels sont enregistrés en modèles.",
    benefit: "Plus personne n'est oublié parce que son message était ailleurs.",
    example: "Nora pose une question depuis votre page, Mathilde appelle pendant un rendez-vous et répond « plutôt après 18 h » : les deux vous attendent dans la même liste, avec leur historique.",
    capture: { src: "app-messages.jpg", alt: "Conversation avec une cliente après un appel manqué (données de démonstration)" },
  },
  {
    id: "assistant", tag: "Nouveau", title: "L'assistant, compris dans l'abonnement",
    what: "Parlez-lui ou écrivez-lui comme à quelqu'un : « Qui n'est pas revenu depuis deux mois ? », « Mets Nora jeudi à 14 h ». Il répond à partir de votre agenda et de vos fiches, ou prépare le rendez-vous et le message. Il s'ouvre depuis n'importe quel écran et sait quelle fiche vous regardez.",
    benefit: "Il prépare, vous décidez : rien n'est réservé, déplacé ni envoyé sans votre confirmation.",
    example: "Depuis la fiche de Nora, « Quel créneau lui proposer ? » affiche les prochaines places libres pour sa prestation habituelle. Il reconnaît les demandes courantes de votre métier, ce n'est pas un robot de discussion générale.",
    capture: { src: "app-assistant.jpg", alt: "L'assistant en plein écran : la journée, le cerveau et ses modules, ce qu'il propose (données de démonstration)" },
  },
  {
    id: "stock", tag: "Nouveau", title: "Stock et produits à racheter",
    what: "Vous indiquez ce que chaque prestation consomme. Quand un rendez-vous est terminé, Veanio le retire du stock ; s'il est annulé, la quantité revient. Un produit passe sous votre seuil ? Vous êtes prévenu, et la liste à commander se prépare avec les fournisseurs que vous avez notés. Veanio ne commande et ne paie rien à votre place.",
    benefit: "Vous savez quoi racheter avant d'en manquer.",
    example: "Une couleur utilise 60 ml de coloration. Après la visite, il reste deux tubes : Veanio le signale et l'ajoute à la liste.",
    capture: { src: "app-stock.jpg", alt: "Stock d'un salon : produits, niveaux et alerte de stock bas (données de démonstration)" },
  },
  {
    id: "campagnes", tag: "Bientôt", title: "Campagnes pour faire revenir vos clients",
    what: "Veanio repère les clients qui ne sont pas revenus, ceux venus une seule fois et vos fidèles. Vous relisez le texte, vous voyez combien de personnes le recevront et ce que cela coûte, et vous choisissez le jour et l'heure. Seuls les clients qui ont accepté sont contactés, et chacun peut dire stop.",
    benefit: "Vous saurez combien de rendez-vous chaque campagne a ramenés.",
    example: "Les groupes et les textes se préparent dès maintenant. L'envoi ouvrira une fois nos conditions relues par un avocat, pour que vos messages respectent la loi.",
    capture: { src: "app-campagnes.jpg", alt: "Groupes de clients proposés pour une campagne (données de démonstration)" },
  },
  {
    id: "etablissements", tag: "Nouveau", title: "Plusieurs lieux, une seule connexion",
    what: "Ajoutez un deuxième salon ou un autre atelier : chacun garde sa page, son équipe, ses horaires et ses clients. Vous passez de l'un à l'autre sans vous reconnecter, et vous comparez leur activité. Les droits se règlent par personne : accueil, responsable ou propriétaire.",
    benefit: "Vous suivez chaque lieu sans mélanger les agendas ni les fichiers clients.",
    example: "Camille ouvre à Saint-Malo : les prestations du métier sont déjà prêtes, elle invite Yasmine comme responsable et voit les deux salons côte à côte. Chaque lieu a son propre abonnement.",
    capture: { src: "app-etablissements.jpg", alt: "Deux établissements comparés dans le même espace (données de démonstration)" },
  },
  {
    id: "acomptes", tag: "Nouveau", title: "Acomptes en ligne",
    what: "Demandez un acompte (pourcentage ou montant fixe) pour confirmer chaque rendez-vous. Le paiement par carte arrive directement sur votre compte bancaire via Stripe. Remboursement automatique en cas d'annulation dans les délais, acompte conservé en cas d'absence.",
    benefit: "Les absences coûtent enfin quelque chose, sans aucune commission prélevée par Veanio.",
    example: "Une coloration de 2 h à 90 € : la cliente règle 27 € d'acompte en réservant. Elle ne vient pas : le créneau perdu est en partie compensé.",
    capture: { src: "app-acomptes.jpg", alt: "Réglage de l'acompte à la réservation (données de démonstration)" },
  },
  {
    id: "application", tag: "Nouveau", title: "Application, notifications et bilan mensuel",
    what: "Application Android à installer en un geste, notification à chaque nouveau rendez-vous, rappel SMS la veille, kit de partage (QR code, affiche A4, messages prêts à copier) et bilan de votre activité chaque mois par email.",
    benefit: "Vous suivez tout depuis votre téléphone, entre deux clients.",
    example: "Pendant une prestation, le téléphone vibre : « Nouveau rendez-vous — Coupe femme, samedi 10 h ».",
    capture: { src: "mobile-application.jpg", alt: "Accueil de l'application Android : la journée sur un fil (données d'exemple)", mobile: true },
  },
];

export default function FeaturesPage() {
  return (
    <>
      <PageHero eyebrow="Fonctionnalités de Veanio" title="Du premier contact au rendez-vous confirmé."
        intro="Chaque fonctionnalité répond à une perte concrète : un appel sans réponse, un formulaire incomplet, un aller-retour pour trouver une date, un rendez-vous oublié.">
        <nav aria-label="Sur cette page" className="flex flex-wrap gap-2 text-sm">
          {FEATURES.map((f) => <a key={f.id} href={`#${f.id}`} className="rounded-full border border-line bg-surface px-3 py-1.5 text-ink-muted hover:text-ink">{f.title}</a>)}
        </nav>
      </PageHero>
      <Section eyebrow="Une journée avec Veanio" title="Ce qui se passe pendant que vous travaillez.">
        <Scenes />
      </Section>

      {FEATURES.map((f, i) => (
        <section key={f.id} id={f.id} className={cx("scroll-mt-20", i % 2 === 0 && "border-y border-line bg-surface")}>
          <div className={cx("mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-12 px-5 py-20 lg:grid-cols-2", i % 2 === 1 && "lg:[&>*:first-child]:order-2")}>
            <div>
              {f.tag && <p className="mb-3"><Badge tone={f.tag === "Bientôt" ? "neutral" : "accent"}>{f.tag}</Badge></p>}
              <h2 className="font-display text-4xl font-semibold text-ink">{f.title}</h2>
              <p className="mt-5 text-ink-muted">{f.what}</p>
              <p className="mt-5 border-l-2 border-signal pl-4 font-medium text-ink">{f.benefit}</p>
              <p className="mt-5 text-sm text-ink-muted"><span className="font-semibold text-ink">Exemple : </span>{f.example}</p>
              {f.id === "assistant" && <p className="mt-5"><Link href="/assistant" className="font-medium text-ink underline underline-offset-2">Essayer l&apos;assistant sur le site</Link></p>}
            </div>
            {f.capture.mobile
              ? <PhoneFrame label={f.capture.alt} className="w-[280px]"><Capture src={f.capture.src} alt={f.capture.alt} width={390} height={844} /></PhoneFrame>
              : <BrowserFrame url={`veanio — ${f.title.toLowerCase()}`}><Capture src={f.capture.src} alt={f.capture.alt} width={1280} height={800} /></BrowserFrame>}
          </div>
        </section>
      ))}
      <Section tone="surface" eyebrow="Pour être clair" title="Ce qu'une secrétaire ferait pour vos rendez-vous, Veanio le fait seul.">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-card border border-line bg-paper p-6">
            <p className="font-semibold text-ink">Ce que Veanio fait à votre place</p>
            <ul className="mt-4 space-y-3 text-ink-muted">
              {[
                "Recontacter par SMS l'appelant que vous n'avez pas pu prendre",
                "Poser les questions du métier et récupérer photos et adresse",
                "Proposer uniquement des créneaux libres dans votre agenda",
                "Confirmer le rendez-vous et le rappeler la veille",
                "Gérer les reports et les annulations sans vous déranger",
              ].map((t) => <li key={t} className="flex gap-3"><CalendarCheck aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-signal-strong" strokeWidth={1.75} />{t}</li>)}
            </ul>
          </div>
          <div className="rounded-card border border-line p-6">
            <p className="font-semibold text-ink">Ce qu&apos;il ne fait pas</p>
            <ul className="mt-4 space-y-3 text-ink-muted">
              {[
                "Il ne répond pas au téléphone de vive voix : il recontacte par SMS",
                "Il ne rédige ni vos devis ni vos factures",
                "Il ne remplace pas votre relation avec le client : vous décidez de tout",
              ].map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-subtle" />{t}</li>)}
            </ul>
            <p className="mt-6 text-sm text-ink-subtle">
              À titre de repère, une secrétaire à mi-temps payée au SMIC coûte près de 1 000 € par mois à l&apos;employeur.
            </p>
          </div>
        </div>
      </Section>

      <div className="mx-auto max-w-6xl px-5 py-20 text-center">
        <h2 className="font-display text-4xl font-semibold text-ink">Le plus simple, c&apos;est d&apos;essayer.</h2>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Cta href="/demo" tone="ink">Lancer la démonstration</Cta>
          <Link href="/inscription" className={buttonClass("secondary", "lg")}>Essai gratuit</Link>
        </div>
      </div>
    </>
  );
}
