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

/** Appelle une fonction SQL. Lève une RpcError si la base refuse ou si le réseau manque. */
export async function rpc<T>(fonction: string, params?: Record<string, unknown>): Promise<T> {
  const { data, error, status } = await supabase.rpc(fonction, params);
  if (!error) return data as T;

  // Statut 0 : la requête n'est jamais arrivée jusqu'à Supabase.
  if (status === 0) {
    throw new RpcError("NETWORK", "Connexion impossible. Vérifiez votre réseau puis réessayez.");
  }
  const { code, details } = parseDbError(error);
  throw new RpcError(code, errorMessage(code, details), details);
}
