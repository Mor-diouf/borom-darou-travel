const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/** 8000 → « 8 000 F CFA » (espaces insécables, jamais de retour à la ligne au milieu). */
export function formatMoney(montant: number): string {
  return `${nombre.format(montant)}\u00a0F\u00a0CFA`;
}

/** 8000 → « 8 000 F » (version courte, badges de tarif). */
export function formatMoneyShort(montant: number): string {
  return `${nombre.format(montant)}\u00a0F`;
}
