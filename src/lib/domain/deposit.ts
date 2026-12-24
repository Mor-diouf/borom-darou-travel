/**
 * Montants (ARCHITECTURE V1.5). L'application n'encaisse que l'acompte ; le
 * reste se paie à l'organisateur le jour du départ.
 */

export interface Fare {
  /** Tarif figé à la réservation. */
  price: number;
  /** Acompte demandé. */
  deposit: number;
  /** Déjà versé et vérifié : 0 avant validation. */
  paid: number;
}

/**
 * Reste à payer le jour du départ, jamais négatif. Avant validation, on
 * retranche l'acompte demandé ; ensuite, ce qui a vraiment été versé (un
 * passager repris de l'ancienne version peut avoir déjà tout payé).
 */
export function remainingToPay(p: Fare): number {
  return Math.max(0, p.price - (p.paid > 0 ? p.paid : p.deposit));
}
