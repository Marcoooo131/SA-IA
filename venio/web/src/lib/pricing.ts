// Prix affichés : une seule source pour le site, l'appli et les textes.
// 39 € TTC par mois, quel que soit le régime de TVA : en franchise (aujourd'hui) le prix est tout compris ;
// une fois assujetti (NEXT_PUBLIC_VAT_REGISTERED=1), il s'affiche « 39 € TTC (32,50 € HT) » sans changer.
export const VAT_REGISTERED = process.env.NEXT_PUBLIC_VAT_REGISTERED === "1";

export const PRICE = {
  month: VAT_REGISTERED ? "39 € TTC par mois (32,50 € HT)" : "39 € par mois (TVA non applicable)",
  monthPerCompany: VAT_REGISTERED ? "39 € TTC par mois et par entreprise (32,50 € HT)" : "39 € par mois et par entreprise (TVA non applicable)",
  annual: VAT_REGISTERED ? "397,80 € TTC par an (331,50 € HT), soit 33,15 € par mois" : "397,80 € par an, soit 33,15 € par mois",
  note: VAT_REGISTERED ? "Prix TTC, TVA 20 % incluse." : "TVA non applicable, art. 293 B du CGI : prix tout compris.",
  short: VAT_REGISTERED ? "TTC" : "TVA non applicable",
  faqTtc: VAT_REGISTERED
    ? "Oui : les prix affichés sont TTC, TVA de 20 % incluse (39 € TTC, soit 32,50 € HT par mois)."
    : "Oui : la TVA n'est pas applicable (article 293 B du CGI), le prix affiché est celui que vous payez, sans rien en plus.",
};

/** Montant HT correspondant à un prix TTC (TVA 20 %), en centimes. */
export const htCents = (ttcCents: number) => Math.round(ttcCents / 1.2);
