import type { Metadata } from "next";
import Link from "next/link";
import { PageHero, Section } from "@/components/site/SiteChrome";
import { Alert } from "@/components/ui";

export const metadata: Metadata = {
  title: "Aide : bien démarrer avec Veanio",
  description: "Préparer votre espace en 10 minutes, partager votre lien de réservation, renvoyer vos appels sans réponse : l'aide officielle de Veanio, pas à pas.",
};

const Steps = ({ items }: { items: React.ReactNode[] }) => (
  <ol className="mt-4 space-y-3">
    {items.map((t, i) => (
      <li key={i} className="flex gap-3">
        <span className="tabular grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-white">{i + 1}</span>
        <span className="pt-0.5 text-ink">{t}</span>
      </li>
    ))}
  </ol>
);

const Code = ({ children }: { children: React.ReactNode }) => <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-[0.95em] text-ink">{children}</code>;

export default function HelpPage() {
  return (
    <>
      <PageHero eyebrow="Aide" title="Bien démarrer avec Veanio." intro="Trois étapes, une dizaine de minutes, puis votre page de réservation travaille pour vous.">
        <Link href="/guide" className="inline-flex items-center rounded-lg bg-ink px-5 py-3 font-semibold text-white hover:bg-ink/90">Ouvrir le guide complet illustré, écran par écran</Link>
      </PageHero>

      <Section eyebrow="1" title="Préparer votre espace (5 minutes)">
        <Steps items={[
          <>Dans <strong>Paramètres → Page publique</strong> : votre accroche, vos coordonnées, votre zone d&apos;intervention (codes postaux) et vos couleurs.</>,
          <>Dans <strong>Paramètres → Horaires</strong> : vos jours et heures de rendez-vous. Ajoutez vos congés et chantiers bloquants dans <strong>Absences</strong>.</>,
          <>Dans <strong>Paramètres → Prestations</strong> : durée de la visite technique, temps de trajet entre deux rendez-vous, délai minimum avant un rendez-vous.</>,
          <>Dans <strong>Parcours</strong> : relisez les questions posées à vos clients ; modifiez les textes si besoin, puis <strong>Publier</strong>.</>,
          <>Testez votre page vous-même avec le lien <strong>Ma page de réservation</strong>, en bas du menu.</>,
        ]} />
      </Section>

      <Section tone="surface" eyebrow="2" title="Partager votre lien de réservation">
        <p className="max-w-2xl text-ink-muted">Le lien est affiché sur votre tableau de bord (bouton « Mon lien »). Plus il est visible, plus vos clients réservent seuls.</p>
        <ul className="mt-5 grid gap-3 md:grid-cols-2">
          {[
            ["Fiche Google de votre entreprise", "Ma page › Partager › « Ajouter à ma fiche Google » : le lien est copié, vous suivez les étapes."],
            ["Signature de vos emails et devis", "« Prenez rendez-vous en ligne : » suivi du lien."],
            ["Message de votre répondeur", "« Décrivez votre projet et réservez sur … » (le lien court est plus facile à dicter)."],
            ["Réseaux sociaux, site, panneau de chantier", "Le lien, ou un QR code qui pointe vers lui."],
          ].map(([t, d]) => <li key={t} className="rounded-card border border-line bg-paper p-4"><p className="font-semibold text-ink">{t}</p><p className="mt-1 text-sm text-ink-muted">{d}</p></li>)}
        </ul>
      </Section>

      <Section eyebrow="3" title="Récupérer vos appels manqués">
        <Alert kind="info" title="Votre numéro Veanio">Le numéro vers lequel renvoyer vos appels vous est communiqué par votre conseiller (il apparaît dans Paramètres → Appels manqués). Vous avez un téléphone Android ? L&apos;<a href="#macrodroid">option gratuite avec MacroDroid</a> fonctionne dès maintenant, sans renvoi d&apos;appel. Pour un simple essai, la ligne de test de <strong>Appels manqués</strong> n&apos;envoie aucun SMS.</Alert>
        <h3 className="mt-8 text-lg font-semibold text-ink">Sur un téléphone mobile</h3>
        <p className="mt-2 max-w-2xl text-ink-muted">Le « renvoi d&apos;appel sur non-réponse » se programme avec un code tapé comme un numéro de téléphone. Ces codes sont communs aux opérateurs mobiles (Orange, SFR, Bouygues Telecom, Free Mobile et la plupart des opérateurs virtuels).</p>
        <Steps items={[
          <>Activer : composez <Code>**61*NUMÉRO#</Code> puis appel (remplacez NUMÉRO par le numéro reçu à l&apos;activation, sans espaces).</>,
          <>Choisir le délai avant renvoi (ici 20 secondes, de 5 à 30) : <Code>**61*NUMÉRO**20#</Code>.</>,
          <>Vérifier : <Code>*#61#</Code> affiche le renvoi en place.</>,
          <>Désactiver à tout moment : <Code>##61#</Code>.</>,
        ]} />
        <p className="mt-4 text-sm text-ink-muted">Vous pouvez aussi passer par les réglages de votre téléphone (Téléphone → Renvoi d&apos;appel, parfois appelé « Transfert d&apos;appel » → « Si pas de réponse ») ou par l&apos;espace client de votre opérateur.</p>
        <h3 className="mt-8 text-lg font-semibold text-ink">Sur une ligne fixe ou une box</h3>
        <p className="mt-2 max-w-2xl text-ink-muted">Le renvoi sur non-réponse se règle dans l&apos;espace client de votre opérateur (rubrique téléphonie de la box) ou dans votre standard téléphonique. Votre conseiller le fait avec vous lors de l&apos;activation.</p>
        <h3 className="mt-8 text-lg font-semibold text-ink">Ce que reçoit votre client</h3>
        <p className="mt-2 max-w-2xl text-ink-muted">Un seul SMS, à votre nom, en journée : il peut décrire son projet et réserver, signaler qu&apos;il a déjà un rendez-vous, ou demander à être rappelé. Les demandes de rappel apparaissent dans <strong>Appels manqués</strong> et vous sont envoyées par email.</p>
      </Section>

      <Section id="application-android" eyebrow="Avec votre forfait" title="Répondre depuis votre téléphone Android">
        <p className="max-w-2xl text-ink-muted">L&apos;<Link href="/application" className="font-medium text-signal-strong underline underline-offset-2">application Veanio</Link> repère vos appels manqués et envoie votre SMS depuis votre propre numéro, même quand elle est fermée. Aucun crédit SMS n&apos;est utilisé.</p>
        <Steps items={[
          <>Dans l&apos;application, ouvrez <strong>Menu</strong>, puis <strong>Réponse automatique aux appels manqués</strong>, et touchez l&apos;interrupteur.</>,
          <>Acceptez l&apos;accès au téléphone, au journal d&apos;appels et aux SMS, puis le travail en arrière-plan.</>,
          <>Relisez votre message, vos horaires et les personnes à qui répondre, puis touchez <strong>Tester le SMS</strong>.</>,
        ]} />
        <Alert kind="info" title="L'autorisation SMS est grisée ?" className="mt-6 max-w-2xl">Depuis Android 15, une application installée hors du Play Store demande une étape de plus : Paramètres du téléphone, Applications, Veanio, menu ⋮ en haut à droite, <strong>Autoriser les paramètres restreints</strong>. Revenez ensuite dans Autorisations, SMS, Autoriser.</Alert>
        <p className="mt-4 max-w-2xl text-sm text-ink-muted">Un SMS ne part pas ? L&apos;onglet <strong>Diagnostic</strong> du même écran dit ce qui manque et comment le régler. Sur iPhone, l&apos;envoi automatique depuis le téléphone est impossible : passez par votre numéro Veanio.</p>
      </Section>

      <Section id="macrodroid" tone="surface" eyebrow="Ancienne méthode" title="Envoyer le SMS avec MacroDroid">
        <p className="max-w-2xl text-ink-muted">Sans renvoi d&apos;appel ni abonnement : l&apos;application gratuite <strong>MacroDroid</strong> prévient Veanio de chaque appel manqué. Veanio applique vos réglages (horaires, numéros exclus, démarchage, clients déjà connus…) et renvoie le texte du SMS ; votre téléphone l&apos;envoie avec votre forfait. Aucun crédit SMS n&apos;est utilisé.</p>
        <Alert kind="warning" title="À savoir" className="mt-6 max-w-2xl">Android uniquement (un iPhone ne permet pas l&apos;envoi automatique de SMS). Le téléphone doit être allumé et connecté. Les forfaits « SMS illimités » excluent en principe les envois massifs : cette solution convient à quelques appels manqués par jour.</Alert>
        <h3 className="mt-8 text-lg font-semibold text-ink">1. Dans Veanio (1 minute)</h3>
        <Steps items={[
          <>Ouvrez <strong>Paramètres → Appels manqués</strong>, activez le module et vérifiez vos horaires d&apos;envoi.</>,
          <>Dans <strong>Lignes suivies</strong>, saisissez votre numéro de mobile puis <strong>Connecter MacroDroid</strong>.</>,
          <>Copiez l&apos;adresse affichée (bouton <strong>Copier</strong>) et envoyez-la sur votre téléphone, par exemple par email à vous-même. Elle est secrète : ne la partagez pas. Perdue ? Bouton <strong>Adresse MacroDroid</strong> pour en créer une nouvelle.</>,
        ]} />
        <h3 className="mt-8 text-lg font-semibold text-ink">2. Dans MacroDroid (5 minutes)</h3>
        <p className="mt-2 max-w-2xl text-ink-muted">Les noms peuvent varier légèrement selon la version : utilisez la loupe de recherche dans les listes de déclencheurs et d&apos;actions.</p>
        <Steps items={[
          <><strong>Ajouter une macro</strong> (bouton +). Nommez-la « Veanio ».</>,
          <><strong>Déclencheur</strong> : catégorie Appels → <strong>Appel manqué</strong> → <em>Tous les numéros</em>.</>,
          <><strong>Action</strong> : <strong>Requête HTTP</strong> (catégorie Web / Connectivité). Méthode <Code>GET</Code>. Dans l&apos;adresse (URL), collez l&apos;adresse copiée depuis Veanio, qui se termine par <Code>?from=</Code>, puis ajoutez juste derrière, avec le bouton <strong>…</strong> (texte magique), <strong>Numéro de l&apos;appel</strong>, qui s&apos;écrit <Code>[call_number]</Code>.</>,
          <>Toujours dans la requête HTTP, onglet <strong>Réponse</strong> : cochez l&apos;enregistrement de la réponse dans une <strong>variable texte</strong> ; créez une variable locale nommée <Code>sms</Code>. Laissez cochée l&apos;option qui attend la fin de la requête avant l&apos;action suivante.</>,
          <><strong>Action</strong> : <strong>Si (condition)</strong> (catégorie Conditions / Boucles) → <strong>Valeur de variable</strong> → <Code>sms</Code> <strong>contient</strong> <Code>http</Code>. Veanio ne renvoie un lien que lorsqu&apos;un SMS doit partir.</>,
          <>À l&apos;intérieur du « Si » : action <strong>Envoyer un SMS</strong> → destinataire : texte magique <strong>Numéro de l&apos;appel</strong> <Code>[call_number]</Code> ; message : la variable <Code>sms</Code> (texte magique, variables locales, qui s&apos;écrit <Code>[lv=sms]</Code>). Fermez avec <strong>Fin du Si</strong>.</>,
          <>Enregistrez la macro. Acceptez les autorisations demandées (téléphone, journal d&apos;appels, SMS) et, dans les réglages Android, retirez MacroDroid de l&apos;<strong>optimisation de la batterie</strong>, sinon le téléphone peut la mettre en veille.</>,
        ]} />
        <h3 className="mt-8 text-lg font-semibold text-ink">3. Tester</h3>
        <Steps items={[
          <>Dans l&apos;action Requête HTTP, <strong>Tester l&apos;action</strong> : Veanio répond « Connexion Veanio OK » et la ligne affiche un « Dernier signal » dans Veanio.</>,
          <>Appelez votre mobile depuis un autre téléphone mobile, en journée, et raccrochez après quelques sonneries sans décrocher : le SMS arrive sur l&apos;autre téléphone en quelques secondes et l&apos;appel apparaît dans <strong>Appels manqués</strong>.</>,
          <>Un même numéro ne reçoit qu&apos;un SMS par 24 heures : pour refaire l&apos;essai, utilisez un autre téléphone.</>,
        ]} />
      </Section>

      <Section eyebrow="Besoin d'aide ?" title="Une question, un blocage ?">
        <p className="max-w-2xl text-ink-muted">Vous avez un contact direct avec l&apos;équipe Veanio. Consultez aussi les <Link href="/faq" className="font-medium text-signal-strong underline underline-offset-2">questions fréquentes</Link>.</p>
      </Section>
    </>
  );
}
