/**
 * Téléphones et noms. « Même personne » = même téléphone ET même nom, sans
 * tenir compte des majuscules ni des espaces (même règle dans la base).
 */

/** Téléphone sénégalais à 9 chiffres (les 9 derniers chiffres saisis). */
export function normalizePhone(saisie: string): string {
  return saisie.replace(/\D/g, "").slice(-9);
}

export function isValidPhone(phone: string): boolean {
  return /^\d{9}$/.test(phone);
}

/** « 783097813 » → « 78 309 78 13 » (lecture et dictée faciles). */
export function formatPhone(phone: string): string {
  const p = normalizePhone(phone);
  return isValidPhone(p)
    ? `${p.slice(0, 2)} ${p.slice(2, 5)} ${p.slice(5, 7)} ${p.slice(7)}`
    : phone;
}

/** Lien d'appel international (+221). */
export function telUrl(phone: string): string {
  return `tel:+221${normalizePhone(phone)}`;
}

/** Lien WhatsApp vers un numéro sénégalais, message prérempli facultatif. */
export function whatsappUrl(phone: string, text?: string): string {
  const base = `https://wa.me/221${normalizePhone(phone)}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

/** Nom normalisé : minuscules, espaces réduits, accents CONSERVÉS. */
export function normalizeName(nom: string): string {
  return nom.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Clé d'identité : téléphone + nom normalisé. */
export function identityKey(phone: string, name: string): string {
  return `${normalizePhone(phone)}|${normalizeName(name)}`;
}
