/**
 * Résultat d'une Server Action, transmis au navigateur. Jamais d'exception
 * brute : un code (BDT_… ou interne) et un message français.
 */
import { errorMessage, parseDbError, type ErrorDetails } from "./errors";

export type ActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string; details?: ErrorDetails | null };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(code: string, message: string, details?: ErrorDetails | null) {
  return { ok: false as const, code, message, details: details ?? null };
}

/** Erreur PostgREST → résultat lisible (« BDT_… » → message français). */
export function fromDbError(e: { message?: string; details?: string | null } | null | undefined) {
  const { code, details } = parseDbError(e);
  return fail(code, errorMessage(code, details), details);
}
