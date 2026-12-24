/**
 * Jeton signé du cookie « Mes billets » (ARCHITECTURE §8.2).
 * Format : v1.<charge utile en base64url>.<HMAC-SHA256 en base64url>.
 * La charge utile ne contient que des identifiants de réservation (jamais de
 * code ni de téléphone) et une date d'expiration.
 *
 * Module pur (node:crypto, aucun accès à Next) : testé dans token.test.ts.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_TTL_SECONDS = 12 * 3600;
/** Au-delà, les plus anciennes réservations sortent de la session. */
export const MAX_SESSION_BOOKINGS = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SessionPayload {
  /** Identifiants de réservation accessibles. */
  b: string[];
  /** Expiration (secondes depuis 1970). */
  exp: number;
}

function signature(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function signSession(
  bookingIds: string[],
  secret: string,
  nowMs: number = Date.now(),
): string {
  const ids = [...new Set(bookingIds.filter((id) => UUID.test(id)))].slice(-MAX_SESSION_BOOKINGS);
  const payload: SessionPayload = { b: ids, exp: Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS };
  const body = `v1.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
  return `${body}.${signature(body, secret)}`;
}

/** Renvoie les identifiants si le jeton est intact et non expiré, sinon null. */
export function verifySession(
  token: string | undefined,
  secret: string,
  nowMs: number = Date.now(),
): string[] | null {
  if (!token || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const body = `${parts[0]}.${parts[1]}`;
  const attendu = Buffer.from(signature(body, secret));
  const recu = Buffer.from(parts[2] ?? "");
  if (attendu.length !== recu.length || !timingSafeEqual(attendu, recu)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1] ?? "", "base64url").toString("utf8")) as unknown;
    if (typeof p !== "object" || p === null) return null;
    const { b, exp } = p as Partial<SessionPayload>;
    if (typeof exp !== "number" || exp * 1000 <= nowMs) return null;
    if (!Array.isArray(b) || !b.every((id) => typeof id === "string" && UUID.test(id))) return null;
    return b;
  } catch {
    return null;
  }
}
