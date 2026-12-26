import type { Metadata } from "next";
import Link from "next/link";
import { Code, GuideChapters, GuideToc, Key, type GuideChapter } from "@/components/site/Guide";
import { PageHero } from "@/components/site/SiteChrome";
import { PRICE } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Guide du vendeur",
  description: "Le guide illustré des vendeurs Veanio : démonstration, création du compte client, numéro Veanio, suivi et rémunération.",
  robots: { index: false, follow: false },
};

const CHAPTERS: GuideChapter[] = [
  { id: "produit", title: "Ce que vous vendez", intro: "Veanio est le secrétariat des indépendants : leurs clients réservent seuls en ligne, et chaque appel manqué reçoit un SMS avec le lien de réservation.", steps: [
    { title: "Le site, votre support de présentation", img: "v01-accueil", text: <><p>Sur <strong>veanio.fr</strong>, la page d&apos;accueil résume la promesse. Le menu <Key>Démo</Key> ouvre une démonstration interactive à faire devant le client, <Key>Tarifs</Key> le prix.</p>
      <p>Les arguments clés : <strong>plus d&apos;appels perdus</strong> (SMS automatique), <strong>réservation 24 h/24</strong>, <strong>moins d&apos;absences</strong> (rappel la veille, acompte), <strong>avis vérifiés</strong> et visibilité dans l&apos;annuaire.</p></> },
    { title: "Un prix simple", img: "v03-tarifs", text: <p>{PRICE.monthPerCompany}, sans engagement, 14 jours d&apos;essai gratuit sans carte bancaire. 100 SMS inclus chaque mois, puis packs prépayés (100 SMS pour 10 €).</p> },
  ] },
  { id: "remuneration", title: "Votre rémunération", steps: [
    { title: "80 € ou 120 € par client", img: "v04-commission", text: <><p><strong>Client sans engagement : 80 €</strong> (40 € le 1<sup>er</sup> mois payé, 40 € le 2<sup>e</sup>).</p><p><strong>Client engagé 1 an : 120 €</strong> (60 € + 60 €).</p><p>Montants HT, versés pour chaque mois réellement payé par le client. L&apos;essai gratuit n&apos;est pas commissionné : votre objectif est que le client passe à l&apos;abonnement.</p></>,
      tip: "Notez chaque client signé dans votre fiche de suivi (chapitre 7) : c'est la base du calcul de vos commissions." },
  ] },
  { id: "rendez-vous", title: "Préparer et mener le rendez-vous", steps: [
    { title: "Avant le rendez-vous", text: <ul className="list-disc space-y-1 pl-5"><li>Téléphone chargé, connexion internet (partage de connexion en secours).</li><li>Le guide client ouvert : <Link className="underline" href="/guide">veanio.fr/guide</Link>.</li><li>Repérez la fiche Google du professionnel : nombre d&apos;avis, horaires, présence d&apos;un lien de réservation.</li><li>Une question d&apos;accroche : « Combien d&apos;appels ratez-vous quand vous êtes avec un client ? »</li></ul> },
    { title: "La démonstration (5 minutes)", img: "c09-page-client", mobile: true, text: <><p>Ouvrez <strong>veanio.fr/demo</strong> sur votre téléphone et donnez-le au client : il réserve lui-même comme le ferait un de ses clients (prestation, questions, créneau, coordonnées, confirmation).</p><p>Puis montrez le côté pro : la demande qui arrive, l&apos;agenda, les fiches clients, les avis.</p></>,
      tip: "Laissez le client manipuler : il comprend en 2 minutes ce qu'aucune explication ne remplace." },
    { title: "Montrez le côté professionnel", img: "c21-dossier", text: <p>La fiche d&apos;une demande : les réponses du client avant même le rendez-vous, son téléphone en un geste, le bouton <Key>Terminé</Key> qui déclenche la demande d&apos;avis. Enchaînez avec <strong>Clients</strong> et <strong>Avis</strong>.</p> },
  ] },
  { id: "creation", title: "Créer le compte avec le client", intro: "Faites-le ensemble, sur son téléphone ou le vôtre : le compte doit être à son nom et à son email.", steps: [
    { title: "Le métier", img: "c01-metier", text: <p><strong>veanio.fr</strong> → <Key>Essai gratuit</Key> → choisissez son métier. Les prestations et questions types sont préremplies.</p> },
    { title: "Ses informations", img: "c01-inscription", text: <p>Nom de l&apos;entreprise, son nom, <strong>son email</strong> et un mot de passe qu&apos;il choisit lui-même (10 caractères minimum). Il coche les conditions et touche <Key>Créer mon espace</Key>.</p>,
      tip: "Ne gardez jamais le mot de passe du client. Il doit pouvoir se reconnecter seul." },
    { title: "Sa vitrine en 10 minutes", img: "c03-ma-page", text: <p>Menu <Key>Ma page</Key> : suivez les 4 étapes avec lui (vitrine, infos pratiques, prestations et prix, partager). Prenez une photo de la boutique avec son téléphone pour la couverture.</p> },
    { title: "Ses horaires", img: "c05-horaires", text: <p><Key>Paramètres</Key> → <Key>Horaires</Key> : ses vrais jours et heures de rendez-vous, puis <Key>Enregistrer les horaires</Key>. Vérifiez ensuite <Key>Prestations</Key> (durées et prix).</p> },
    { title: "Faites un test", img: "c10-creneau", mobile: true, text: <p>Avec le lien <Key>Ma page de réservation</Key>, réservez un faux rendez-vous à votre nom : le client voit la demande arriver sur son espace. Annulez-la ensuite depuis la fiche.</p> },
  ] },
  { id: "numero", title: "Activer le SMS après un appel manqué", intro: <p><strong>Client sur Android : l&apos;application suffit, aucun numéro à attribuer.</strong> Le numéro Veanio sert aux iPhone et aux lignes fixes. Il est réservé aux vendeurs ayant un accès <strong>Administrateur</strong> au back-office. Sinon, envoyez le nom du compte et le mobile du client à veniopro.contact@gmail.com : le numéro est attribué dans la journée.</p>, steps: [
    { title: "Client sur Android : dans l'application", text: <><p>Installez avec lui l&apos;application depuis <strong>veanio.fr/application</strong>, puis <Key>Menu</Key> → <Key>Réponse automatique aux appels manqués</Key> : touchez l&apos;interrupteur et acceptez les autorisations.</p><p><strong>Test :</strong> appelez-le sans qu&apos;il décroche : vous devez recevoir le SMS, envoyé depuis son numéro.</p></>,
      tip: "Les étapes suivantes concernent seulement les clients sur iPhone ou ligne fixe." },
    { title: "Ouvrez la fiche du client", img: "v06-comptes", text: <p>Back-office (<strong>veanio.fr/crm</strong>) → <Key>Comptes clients</Key>. Filtrez par <strong>Essais</strong> pour retrouver vos nouveaux clients, puis touchez son nom.</p> },
    { title: "Onglet Numéro Veanio", img: "v07-fiche", text: <p>La fiche regroupe tout : abonnement, utilisation, accès, avis, suivi. Touchez <Key>Numéro Veanio</Key>.</p> },
    { title: "Attribuez le numéro", img: "v08-attribuer", text: <><p>Laissez <strong>Numéro Twilio</strong> vide (le premier numéro libre du stock est pris), saisissez le <strong>numéro de mobile du client</strong> (il ne recevra jamais de SMS) puis <Key>Attribuer</Key>.</p><p>Notez le numéro Veanio affiché : le client en a besoin pour l&apos;étape suivante.</p></> },
    { title: "Stock de numéros", img: "v10-stock", text: <p>Menu <Key>Numéros Veanio</Key> : les numéros libres et attribués. Un nouveau numéro acheté sur Twilio s&apos;ajoute avec <Key>Ajouter au stock</Key>, puis se règle une seule fois dans Twilio (adresse affichée à droite).</p>,
      tip: "Stock vide ? Prévenez Marco avant le rendez-vous pour qu'un numéro soit prêt." },
    { title: "Sur le téléphone du client", img: "c13-appels-reglages", text: <><p>Dans son espace : <Key>Paramètres</Key> → <Key>Appels manqués</Key> : activez l&apos;envoi et vérifiez les horaires.</p><p>Puis, depuis son portable, composez <Code>**61*NUMÉRO**20#</Code> et appelez (NUMÉRO = numéro Veanio, sans espaces). Vérifiez avec <Code>*#61#</Code>.</p><p><strong>Test :</strong> appelez-le sans qu&apos;il décroche : votre téléphone doit recevoir le SMS en moins d&apos;une minute.</p></> },
  ] },
  { id: "diffusion", title: "Faire connaître sa page", steps: [
    { title: "Le kit de partage", img: "c03-ma-page-partager", text: <p><Key>Ma page</Key> → étape <Key>Partager</Key> : copiez le lien dans sa fiche Google (« Prendre rendez-vous »), sa bio Instagram, Facebook, WhatsApp. Imprimez l&apos;affiche A4 avec QR code pour la boutique.</p> },
    { title: "L'application sur son téléphone", img: "c25-application", mobile: true, text: <p>Installez avec lui l&apos;application Android depuis <strong>veanio.fr/application</strong>, puis activez les notifications (<Key>Paramètres</Key> → <Key>Mon compte</Key>).</p> },
  ] },
  { id: "suivi", title: "Suivre vos clients", steps: [
    { title: "Notez chaque échange", img: "v09-notes", text: <p>Fiche du client → <Key>Suivi &amp; notes</Key> : rendez-vous, appel, relance prévue. Indiquez votre nom et la formule choisie (avec ou sans engagement).</p> },
    { title: "Relancez au bon moment", text: <ul className="list-disc space-y-1 pl-5"><li><strong>J+2</strong> : appel rapide, « avez-vous reçu vos premières réservations ? »</li><li><strong>J+10</strong> : avant la fin de l&apos;essai, aidez-le à passer à l&apos;abonnement (menu <Key>Abonnement</Key>).</li><li>Comptes <strong>à risque</strong> dans le back-office : une visite peut sauver l&apos;abonnement (et votre 2<sup>e</sup> versement).</li></ul> },
    { title: "Objections fréquentes", text: <ul className="list-disc space-y-1 pl-5"><li><strong>« Mes clients appellent. »</strong> — Ils continuent, mais ceux qui tombent sur le répondeur reçoivent le lien au lieu d&apos;appeler ailleurs.</li><li><strong>« C&apos;est compliqué. »</strong> — 10 minutes ensemble, maintenant, et c&apos;est fini.</li><li><strong>« J&apos;ai déjà un agenda. »</strong> — Veanio ajoute le SMS d&apos;appel manqué, les rappels, les avis et l&apos;acompte, sans commission.</li><li><strong>« Trop cher. »</strong> — Un seul rendez-vous récupéré par mois rembourse l&apos;abonnement.</li></ul> },
  ] },
];

export default function SellerGuidePage() {
  return (
    <>
      <PageHero eyebrow="Vendeurs Veanio" title="Le guide du vendeur, étape par étape."
        intro="De la démonstration à l'activation du numéro Veanio : chaque écran avec les zones à toucher entourées en rouge." />
      <div className="mx-auto max-w-6xl px-5 pb-24">
        <GuideToc chapters={CHAPTERS} />
        <div className="mt-16"><GuideChapters chapters={CHAPTERS} /></div>
      </div>
    </>
  );
}
