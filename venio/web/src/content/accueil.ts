// Textes de l'accueil. Chaque affirmation correspond à une fonction livrée (voir content/veanio.ts, DOES et DOES_NOT) :
// Veanio ne décroche pas à la place du professionnel, il écrit à la personne qui vient d'appeler. Noms et montants fictifs.
import { typo } from "@/lib/typo";

export type Etape = { quand?: string; titre: string; texte: string };

export const APPEL: Etape[] = [
  { quand: "17:42", titre: "Le téléphone sonne. Vous avez les mains prises.", texte: "Un client dans le fauteuil, un autre qui attend, trois messages sans réponse. Cet appel-là, vous ne le prendrez pas." },
  { quand: "17:44", titre: "Veanio prend le relais.", texte: "La personne qui vient d'appeler reçoit un SMS avec votre lien de réservation. Vous n'avez rien touché." },
  { quand: "17:46", titre: "Il pose les bonnes questions.", texte: "Celles de votre métier, une par une, photos comprises. La demande arrive complète, pas à deviner." },
  { quand: "17:49", titre: "Rita choisit une heure vraiment libre.", texte: "Vos horaires, vos pauses, vos absences et vos trajets sont déjà pris en compte." },
  { quand: "17:50", titre: "Vous retrouvez tout, déjà résumé.", texte: "Qui, quoi, quand, et l'appel d'où vient la demande. Le rendez-vous est dans l'agenda, la confirmation est partie." },
];

export const PLANNING: Etape[] = [
  { titre: "Deux clients veulent jeudi, 14 h.", texte: "Ils réservent au même moment, chacun de son côté." },
  { titre: "Un seul l'obtient. L'autre voit les heures encore libres.", texte: "Deux personnes ne peuvent jamais réserver le même créneau : la place disparaît dès qu'elle est prise." },
  { titre: "Vous parlez, l'agenda bouge.", texte: "« Décale Manon à vendredi 10 h. » Vous confirmez, c'est fait." },
  { titre: "Emma annule. Sa place retrouve preneur.", texte: "Veanio cherche qui pourrait la reprendre et prépare le message. Vous dites oui, Julie prend l'heure." },
];

export const CLIENTS: Etape[] = [
  { titre: "Tout ce que vous savez d'un client est éparpillé.", texte: "Un numéro dans vos appels, une note sur un papier, une photo dans vos messages." },
  { titre: "Veanio range. Vous retrouvez.", texte: "Chaque appel, chaque message et chaque rendez-vous rejoint la fiche du client, tout seul." },
];

export type Tache = { quand: string; titre: string; texte: string; icone: "check" | "cloche" | "etoile" | "pack" | "retour" | "place"; href: string };
export const TACHES: Tache[] = [
  { quand: "À la réservation", titre: "Confirmation envoyée", texte: "Avec un lien pour reporter ou annuler sans vous appeler.", icone: "check", href: "/fonctionnalites#rappels" },
  { quand: "24 heures avant", titre: "Rappel envoyé", texte: "Moins d'oublis, sans décrocher votre téléphone.", icone: "cloche", href: "/fonctionnalites#rappels" },
  { quand: "En cas d'annulation", titre: "Liste d'attente prévenue", texte: "Ceux qui attendaient une place savent qu'elle est libre.", icone: "place", href: "/fonctionnalites#clients" },
  { quand: "2 heures après", titre: "Avis demandé", texte: "Uniquement aux clients réellement venus.", icone: "etoile", href: "/fonctionnalites#avis" },
  { quand: "Après la visite", titre: "Stock mis à jour", texte: "Le flacon utilisé est décompté. Vous êtes prévenu s'il en manque.", icone: "pack", href: "/fonctionnalites#stock" },
  { quand: "Quelques semaines plus tard", titre: "Client relancé", texte: "Un SMS à ceux qui ont votre carte de fidélité et ne reviennent plus.", icone: "retour", href: "/carte-de-fidelite-digitale" },
];

export const PREUVES = typo(["14 jours sans carte bancaire", "39 € par mois, 100 SMS inclus", "Sans engagement"]);
export const TEXTES = typo({ APPEL, PLANNING, CLIENTS, TACHES });
