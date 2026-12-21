// « Une journée avec Veanio » : moments et conversations d'exemple (accueil).
import type { ChatLine } from "@/components/site/home/PhoneChat";

export type Scene = { key: string; time: string; label: string; title: string; text: string; points: string[]; href: string; contact: string; lines: ChatLine[] };

export const SCENES: Scene[] = [
  {
    key: "appel", time: "10:42", label: "Appel manqué", title: "Vous êtes en pleine coupe. Le téléphone sonne.",
    text: "Vous ne décrochez pas, Veanio s'en charge : l'appelant reçoit tout de suite un SMS avec votre lien de réservation, et choisit lui-même un créneau libre.",
    points: ["SMS envoyé moins d'une minute après l'appel", "Jamais la nuit, jamais deux fois de suite", "Vous gardez votre numéro habituel"],
    href: "/fonctionnalites#appels-manques", contact: "Salon Camille",
    lines: [
      { kind: "event", icon: "missed", text: "Appel manqué · 10:42" },
      { kind: "me", text: "Bonjour, ici le Salon Camille. Désolée, j'étais avec une cliente ! Réservez en une minute : veanio.fr/r/salon-camille" },
      { kind: "them", text: "Ah super, merci, je regarde ça" },
      { kind: "event", icon: "booked", text: "Réservé · mardi 14:00 · Coupe + brushing" },
    ],
  },
  {
    key: "rappel", time: "18:00", label: "Rappel la veille", title: "La veille, le rappel part tout seul.",
    text: "Un SMS de rappel avec un lien pour déplacer ou annuler. Si le créneau se libère, il est proposé aux clients de la liste d'attente.",
    points: ["Moins de rendez-vous oubliés", "Report ou annulation en un clic pour le client", "Créneau libéré proposé à la liste d'attente"],
    href: "/fonctionnalites#rappels", contact: "Salon Camille",
    lines: [
      { kind: "me", text: "Bonjour Léa, petit rappel : rendez-vous demain à 14:00 au Salon Camille. Besoin de déplacer ? veanio.fr/m/r7k2" },
      { kind: "them", text: "Parfait, à demain !" },
      { kind: "event", icon: "booked", text: "Rendez-vous confirmé par la cliente" },
    ],
  },
  {
    key: "fidelite", time: "15:10", label: "Fidélité", title: "Une carte de fidélité dans son téléphone.",
    text: "Tampons ou cagnotte, au choix. La carte s'ajoute à Google Wallet, vous la scannez au moment de payer, et Veanio relance les clients qui ne sont pas revenus.",
    points: ["Carte dans Google Wallet, sans application à installer", "Scan du QR code à la caisse", "Relance SMS automatique avec la cagnotte"],
    href: "/fonctionnalites", contact: "Salon Camille",
    lines: [
      { kind: "event", icon: "wallet", text: "Carte ajoutée à Google Wallet" },
      { kind: "me", text: "Merci pour votre visite Léa ! +3,50 € sur votre cagnotte, 12,00 € au total." },
      { kind: "event", icon: "booked", text: "6 semaines plus tard" },
      { kind: "me", text: "Léa, votre cagnotte de 12 € vous attend au Salon Camille. On vous réserve un créneau ? veanio.fr/r/salon-camille" },
      { kind: "them", text: "Oh oui, je réserve !" },
    ],
  },
  {
    key: "avis", time: "19:30", label: "Avis clients", title: "Le soir, les avis arrivent.",
    text: "Après chaque rendez-vous, une demande d'avis courte. Les avis vérifiés s'affichent sur votre page et dans l'annuaire Veanio.",
    points: ["Uniquement des clients venus pour de vrai", "Note affichée sur votre page de réservation", "Vous pouvez répondre à chaque avis"],
    href: "/fonctionnalites#avis", contact: "Salon Camille",
    lines: [
      { kind: "me", text: "Merci d'être venue aujourd'hui ! Un petit avis nous aiderait beaucoup : veanio.fr/avis/k8p1" },
      { kind: "them", text: "Avec plaisir, toujours au top !" },
      { kind: "event", icon: "star", text: "Avis 5/5 publié sur votre page" },
    ],
  },
];

