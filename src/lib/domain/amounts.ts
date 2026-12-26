/** Montants. Pour réserver, chaque passager paie son tarif entier. */

/**
 * Ce qu'un passager doit payer pour réserver : son tarif. Les réservations faites
 * avec un acompte, avant sa suppression, gardent le montant annoncé.
 */
export function amountDue(p: { price: number; deposit: number }, payDeposit: boolean): number {
  return payDeposit ? p.deposit : p.price;
}

/**
 * Reste à payer, jamais négatif : quand le tarif a augmenté depuis le paiement
 * (arrêt corrigé, transfert), ou pour un ancien acompte.
 */
export function remainingToPay(p: { price: number; paid: number }): number {
  return Math.max(0, p.price - p.paid);
}

/**
 * Le lien Wave de l'organisateur, au montant exact : Wave l'affiche déjà rempli.
 * La base garantit que le lien enregistré ne contient ni « ? » ni montant.
 */
export function wavePaymentUrl(link: string, amount: number): string {
  return `${link}?amount=${amount}`;
}
