// Montants : un seul endroit pour la langue et la monnaie. La monnaie de chaque entreprise est l'euro par défaut.
export function money(cents: number, currency = "EUR", locale = "fr-FR"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}
