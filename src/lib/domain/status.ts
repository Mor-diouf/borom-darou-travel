/**
 * Statut affiché d'un passager (ARCHITECTURE V1.5).
 * Le statut n'est jamais enregistré : il se déduit de l'état et de l'heure.
 */
import type { PassengerState } from "./types";

export type StatusCode = "cancelled" | "refused" | "boarded" | "confirmed" | "expired" | "pending";

export type StatusTone = "success" | "info" | "warning" | "error" | "neutral";

export const STATUS_LABELS: Record<StatusCode, string> = {
  cancelled: "Annulée",
  refused: "Refusée",
  boarded: "Embarqué",
  confirmed: "Acompte validé · billet émis",
  expired: "Expirée",
  pending: "En attente de validation",
};

/** Libellés courts, pour les listes de l'administration. */
export const STATUS_SHORT: Record<StatusCode, string> = {
  ...STATUS_LABELS,
  confirmed: "Validé",
  pending: "En attente",
};

export const STATUS_TONES: Record<StatusCode, StatusTone> = {
  cancelled: "neutral",
  refused: "error",
  boarded: "info",
  confirmed: "success",
  expired: "error",
  pending: "warning",
};

export interface StatusInput {
  state: PassengerState;
  /** Heure limite de validation. */
  expiresAt: Date;
  boardedAt: Date | null;
}

export function passengerStatus(p: StatusInput, now: Date): StatusCode {
  if (p.state === "cancelled" || p.state === "refused") return p.state;
  if (p.state === "confirmed") return p.boardedAt ? "boarded" : "confirmed";
  // À l'heure limite exacte, la place est déjà libre (même règle dans private.free_seats).
  return p.expiresAt.getTime() <= now.getTime() ? "expired" : "pending";
}

/** Occupe-t-il une place ? Sert aussi au quota de 5 et aux doublons. */
export function isActive(p: StatusInput, now: Date): boolean {
  return ["pending", "confirmed", "boarded"].includes(passengerStatus(p, now));
}
