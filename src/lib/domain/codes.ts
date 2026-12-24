/**
 * Code confidentiel d'une réservation (ARCHITECTURE §8.2).
 * Format « XXXX-XXXX », alphabet Crockford base 32 (sans I, L, O, U) : 40 bits
 * aléatoires, facile à recopier ou à dicter. Même normalisation qu'en SQL
 * (private.normalize_code) : majuscules, tirets et espaces ignorés, O→0, I/L→1.
 * Les anciens codes (UUID) restent valables : ils passent par la même normalisation.
 */

export const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function normalizeCode(saisie: string): string {
  return saisie.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

/** Code au format affiché, à partir de 5 octets aléatoires. */
export function formatCodeFromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 5) throw new Error("5 octets attendus.");
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let s = "";
  for (let i = 0; i < 8; i++) {
    s = CROCKFORD.charAt(Number(n & 31n)) + s;
    n >>= 5n;
  }
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export function generateCode(random: (n: number) => Uint8Array = defaultRandom): string {
  return formatCodeFromBytes(random(5));
}

function defaultRandom(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** Saisie plausible : nouveau code (8 caractères) ou ancien code UUID (32 hexadécimaux). */
export function looksLikeCode(saisie: string): boolean {
  const n = normalizeCode(saisie);
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(n) || /^[0-9A-F]{32}$/.test(n);
}

/** Jeton contenu dans le QR du billet. */
export function ticketToken(passengerId: string): string {
  return `BDT:${passengerId}`;
}

export function parseTicketToken(token: string): string | null {
  const m = /^BDT:([A-Za-z0-9-]{1,64})$/.exec(token.trim());
  return m ? (m[1] ?? null) : null;
}
