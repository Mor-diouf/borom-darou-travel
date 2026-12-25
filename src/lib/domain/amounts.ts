/**
 * Montants. Chaque passager paie son tarif en entier avant le voyage.
 *
 * Reste à payer, jamais négatif : zéro une fois la réservation validée, sauf si
 * le tarif a augmenté depuis (arrêt corrigé, transfert), ou pour un passager de
 * l'ancienne version qui n'avait versé qu'un acompte.
 */
export function remainingToPay(p: { price: number; paid: number }): number {
  return Math.max(0, p.price - p.paid);
}
