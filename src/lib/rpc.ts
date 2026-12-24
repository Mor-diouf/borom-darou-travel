import type { PassengerReply } from "./domain/booking-types";
import { errorMessage, parseDbError, type ErrorDetails } from "./domain/errors";
import { supabase } from "./supabase";

/** Erreur prête à afficher : `message` est toujours une phrase en français. */
export class RpcError extends Error {
  constructor(
    /** « BDT_… », « NETWORK » (pas de réseau) ou « UNKNOWN ». */
    readonly code: string,
    message: string,
    readonly details: ErrorDetails | null = null,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

/**
 * Attend une réponse de Supabase : les données, ou une RpcError si la base refuse
 * ou si le réseau manque. Exemple : `lire<AdminTrip[]>(supabase.from("admin_trips").select())`.
 */
export async function lire<T>(
  requete: PromiseLike<{
    data: unknown;
    error: { message?: string; details?: string | null } | null;
    status: number;
  }>,
): Promise<T> {
  const { data, error, status } = await requete;
  if (!error) return data as T;

  // Statut 0 : la requête n'est jamais arrivée jusqu'à Supabase.
  if (status === 0) {
    throw new RpcError("NETWORK", "Connexion impossible. Vérifiez votre réseau puis réessayez.");
  }
  const { code, details } = parseDbError(error);
  throw new RpcError(code, errorMessage(code, details), details);
}

/** Appelle une fonction SQL. */
export function rpc<T>(fonction: string, params?: Record<string, unknown>): Promise<T> {
  return lire<T>(supabase.rpc(fonction, params));
}

/** Appelle une fonction admin_*, avec un message adapté à l'équipe si besoin. */
export async function adminRpc<T>(fonction: string, params?: Record<string, unknown>): Promise<T> {
  try {
    return await rpc<T>(fonction, params);
  } catch (e) {
    if (e instanceof RpcError && e.code === "BDT_TRIP_DELETED") {
      throw new RpcError(e.code, "Ce voyage est dans la corbeille : restaurez-le d'abord.");
    }
    throw e;
  }
}

/**
 * Appelle une fonction de l'étudiant (passenger_*). Celles-ci ne lèvent pas
 * d'erreur : elles renvoient { ok: false, code, details }. Ici, un refus
 * redevient une RpcError, pour que les pages traitent tout de la même façon.
 */
export async function passengerRpc<T>(
  fonction: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const r = await rpc<PassengerReply<T>>(fonction, params);
  if (!r.ok) throw new RpcError(r.code, errorMessage(r.code, r.details), r.details);
  return r;
}
