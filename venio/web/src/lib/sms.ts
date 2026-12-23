// Nombre de SMS facturés pour un texte (même règle que backend/venio/telephony/sms.py).
const BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const EXTENDED = "^{}\\[~]|€";
// Le serveur simplifie ces caractères avant l'envoi : ils doublent le prix d'un SMS.
const SIMPLE: Record<string, string> = { "ç": "c", "ê": "e", "ë": "e", "â": "a", "î": "i", "ï": "i", "ô": "o", "û": "u", "Ê": "E", "È": "E", "À": "A", "Â": "A", "Î": "I", "Ô": "O", "Û": "U", "Ù": "U", "œ": "oe", "Œ": "OE", "’": "'", "‘": "'", "“": '"', "”": '"', "«": '"', "»": '"', "–": "-", "—": "-", "…": "...", "\u00a0": " ", "\u202f": " " };
export function smsCount(raw: string): number {
  const text = [...raw.replace(/«[ \u00a0]/g, '"').replace(/[ \u00a0]»/g, '"')].map((c) => SIMPLE[c] ?? c).join("");
  if ([...text].every((c) => BASIC.includes(c) || EXTENDED.includes(c))) {
    const n = [...text].reduce((s, c) => s + (EXTENDED.includes(c) ? 2 : 1), 0);
    return n <= 160 ? 1 : Math.ceil(n / 153);
  }
  return text.length <= 70 ? 1 : Math.ceil(text.length / 67);
}
