/**
 * Montants. Pour réserver, chaque passager paie son tarif entier ou un acompte ;
 * dans ce cas, le reste se paie à l'organisateur le jour du départ.
 */

/**
 * Reste à payer, jamais négatif : après un acompte, ou si le tarif a augmenté
 * depuis le paiement (arrêt corrigé, transfert).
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
