const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const deux = (n: number) => String(n).padStart(2, '0');

/** Les dates circulent en texte « 2027-01-04 » : pas de décalage de fuseau, et elles se comparent directement. */
export const iso = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
export const date = (s: string) => {
  const [a, m, j] = s.split('-').map(Number);
  return new Date(a, m - 1, j, 12);
};
export const ajouter = (s: string, n: number) => {
  const d = date(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const weekend = (s: string) => [0, 6].includes(date(s).getDay());

const numero = (d: Date) => (d.getDate() === 1 ? '1er' : String(d.getDate()));
/** « lundi 4 janvier » */
export const jourLong = (s: string) => {
  const d = date(s);
  return `${JOURS[d.getDay()]} ${numero(d)} ${MOIS[d.getMonth()]}`;
};
export const jourCourt = (s: string) => {
  const d = date(s);
  return `${JOURS[d.getDay()].slice(0, 3)}. ${d.getDate()}`;
};
export const chiffres = (s: string) => s.split('-').reverse().join('/');
export const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** 570 → « 9h30 » */
export const heure = (m: number) => `${Math.floor(m / 60)}h${deux(m % 60)}`;
export const duree = (m: number) => (m < 60 ? `${m} min` : m % 60 ? heure(m) : `${m / 60} h`);
export const minuteDuJour = (d: Date) => d.getHours() * 60 + d.getMinutes();
