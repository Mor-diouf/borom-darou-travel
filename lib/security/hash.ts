/**
 * Empreinte salée (SHA-256) : adresses IP et numéros dans les compteurs de
 * limitation de débit, jetons de vote. La valeur d'origine n'est jamais stockée.
 */
import { createHash } from "node:crypto";

export function saltedHash(value: string, salt: string): string {
  return createHash("sha256").update(`${salt}\u0000${value}`).digest("base64url").slice(0, 32);
}
