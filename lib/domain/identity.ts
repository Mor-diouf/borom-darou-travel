/**
 * Identité d'un passager, quota par réservataire et doublons (ARCHITECTURE §5).
 * Mêmes règles en SQL : private.normalize_name(), contrôles de passenger_reserve().
 */

/** Téléphone sénégalais à 9 chiffres (les 9 derniers chiffres saisis). */
export function normalizePhone(saisie: string): string {
  return saisie.replace(/\D/g, "").slice(-9);
}

export function isValidPhone(phone: string): boolean {
  return /^\d{9}$/.test(phone);
}

/** Nom normalisé : minuscules, espaces réduits, accents CONSERVÉS. */
export function normalizeName(nom: string): string {
  return nom.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Clé d'identité : téléphone + nom normalisé. */
export function identityKey(phone: string, name: string): string {
  return `${normalizePhone(phone)}|${normalizeName(name)}`;
}

export interface ExistingPassenger {
  phone: string;
  name: string;
  bookerPhone: string;
  /** Non annulé et non expiré. */
  active: boolean;
  /** Paiement reçu sans place : ne compte pas comme doublon. */
  noSeat: boolean;
}

export interface NewPassenger {
  phone: string;
  name: string;
}

export type LimitError = "BDT_BOOKER_QUOTA" | "BDT_DUPLICATE_PASSENGER";

/**
 * Contrôles d'une nouvelle réservation sur un même départ (même origine, même
 * date et heure, tous bus confondus) :
 *  - au plus `max` passagers actifs par numéro de réservataire ;
 *  - pas deux fois la même personne (téléphone + nom), ni dans le groupe ni
 *    parmi les passagers actifs du départ (hors « sans place »).
 */
export function checkReservationLimits(args: {
  bookerPhone: string;
  rows: NewPassenger[];
  existing: ExistingPassenger[];
  max: number;
}): LimitError | null {
  const booker = normalizePhone(args.bookerPhone);
  const already = args.existing.filter(
    (p) => p.active && normalizePhone(p.bookerPhone) === booker,
  ).length;
  if (already + args.rows.length > args.max) return "BDT_BOOKER_QUOTA";

  const seen = new Set(
    args.existing.filter((p) => p.active && !p.noSeat).map((p) => identityKey(p.phone, p.name)),
  );
  for (const r of args.rows) {
    const k = identityKey(r.phone, r.name);
    if (seen.has(k)) return "BDT_DUPLICATE_PASSENGER";
    seen.add(k);
  }
  return null;
}
