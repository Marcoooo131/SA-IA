// Préparation et envoi des photos : réduites dans le navigateur (une photo de téléphone pèse plusieurs Mo), puis nettoyées par le serveur.
import { api } from "@/lib/api";
import { type Colors, paletteFromPixels } from "@/lib/page-design";
import { DEMO } from "@/lib/routes";

const open = (src: string) => new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("illisible")); i.src = src; });

export async function uploadPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await open(url), max = DEMO ? 900 : 2000, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    if (DEMO) return c.toDataURL("image/jpeg", 0.72);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.9));
    const form = new FormData(); form.append("file", blob ?? file, "photo.jpg");
    return (await api<{ id: string }>("/settings/page/photos", { method: "POST", form })).id;
  } finally { URL.revokeObjectURL(url); }
}

/** Couleurs dominantes d'une photo de la page. */
export async function colorsFromPhoto(src: string, dark: boolean): Promise<Colors> {
  const img = await open(src), c = document.createElement("canvas"); c.width = 90; c.height = 90;
  const ctx = c.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(img, 0, 0, 90, 90);
  return paletteFromPixels(ctx.getImageData(0, 0, 90, 90).data, dark);
}

/** Idées de prises de vue, par métier. */
export const IDEAS: Record<string, string[]> = {
  coiffure: ["La devanture depuis le trottoir", "Le fauteuil et le miroir, salon rangé", "Vos mains au travail", "Une couleur réussie, de dos, à la lumière du jour"],
  ongles: ["Vos réalisations sur fond uni", "Le poste de travail", "Le nuancier de vernis", "L'entrée ou la salle d'attente"],
  renovation: ["Un chantier terminé, en grand angle", "Un détail de finition", "Vous et votre véhicule", "L'avant, puis l'après, au même endroit"],
  menage: ["Une pièce après votre passage", "Vos produits et votre matériel", "Vous, souriant, en tenue"],
  garde_enfants: ["Le coin jeux", "Une activité manuelle (sans visage d'enfant)", "Vous, en photo simple et claire"],
  creche: ["La salle de jeux", "Le jardin", "Le coin sieste", "L'équipe devant l'entrée"],
  pet_sitting: ["Vous avec un animal", "Le jardin ou le parc", "Un compagnon heureux après la balade"],
  bien_etre: ["La pièce de soin, lumière douce", "Un détail : serviettes, huiles, plante", "L'entrée ou le salon d'attente"],
  coaching: ["Vous, en photo simple et claire", "Votre bureau ou votre cabinet", "Une séance, vue de dos"],
  sport: ["Vous en train de montrer un mouvement", "La salle ou le matériel", "Une séance en extérieur"],
  garage: ["L'atelier", "L'accueil", "Une réparation en cours", "La façade avec l'enseigne"],
};
export const ANY_IDEAS = ["Votre local depuis l'extérieur", "L'intérieur, bien rangé et à la lumière du jour", "Vous ou votre équipe au travail", "Une réalisation dont vous êtes fier"];
