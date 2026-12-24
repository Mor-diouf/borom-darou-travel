/**
 * Statut affiché d'un passager (ARCHITECTURE §5).
 * La MÊME table de décision existe en SQL : private.passenger_status().
 * Les tests de parité (tests/sql/parity.test.ts) vérifient qu'elles concordent.
 */
import type { PassengerState } from "./types";

export type StatusCode =
  | "refunded"
  | "cancelled"
  | "paid_no_seat"
  | "waitlisted"
  | "balance_suspended"
  | "expired"
  | "payment_to_verify"
  | "paid_confirmed"
  | "deposit_confirmed"
  | "awaiting_payment"
  | "unpaid";

export interface StatusInput {
  state: PassengerState;
  paid: number;
  price: number;
  payUntil: Date | null;
  balanceManualHold: boolean;
  balanceDeadlineOverride: Date | null;
  tripBalanceDeadline: Date;
  hasRefund: boolean;
  hasPendingDeclaration: boolean;
}

export type StatusTone = "success" | "info" | "warning" | "error" | "neutral";

export const STATUS_LABELS: Record<StatusCode, string> = {
  refunded: "Remboursé",
  cancelled: "Annulé",
  paid_no_seat: "Paiement reçu · sans place",
  waitlisted: "Liste d'attente",
  balance_suspended: "Paiement du solde suspendu",
  expired: "Réservation expirée",
  payment_to_verify: "Paiement à vérifier",
  paid_confirmed: "Payé · Confirmé",
  deposit_confirmed: "Acompte confirmé",
  awaiting_payment: "En attente de paiement",
  unpaid: "Non payé",
};

export const STATUS_TONES: Record<StatusCode, StatusTone> = {
  refunded: "neutral",
  cancelled: "neutral",
  paid_no_seat: "warning",
  waitlisted: "info",
  balance_suspended: "error",
  expired: "error",
  payment_to_verify: "warning",
  paid_confirmed: "success",
  deposit_confirmed: "info",
  awaiting_payment: "warning",
  unpaid: "error",
};

/** Échéance du solde applicable à ce passager (réouverture individuelle prioritaire). */
export function effectiveBalanceDeadline(i: StatusInput): Date {
  return i.balanceDeadlineOverride ?? i.tripBalanceDeadline;
}

export function passengerStatus(i: StatusInput, now: Date): StatusCode {
  const t = now.getTime();
  if (i.state === "cancelled") return i.hasRefund ? "refunded" : "cancelled";
  if (i.state === "paid_no_seat") return "paid_no_seat";
  if (i.state === "waitlisted") return "waitlisted";
  if (
    i.state === "seated" &&
    i.paid > 0 &&
    i.paid < i.price &&
    (i.balanceManualHold || t >= effectiveBalanceDeadline(i).getTime())
  ) {
    return "balance_suspended";
  }
  if (
    i.state === "awaiting_payment" &&
    i.paid === 0 &&
    !i.hasPendingDeclaration &&
    i.payUntil !== null &&
    i.payUntil.getTime() <= t
  ) {
    return "expired";
  }
  if (i.hasPendingDeclaration) return "payment_to_verify";
  if (i.state === "seated") return i.paid >= i.price ? "paid_confirmed" : "deposit_confirmed";
  if (i.state === "awaiting_payment" && i.payUntil !== null && i.payUntil.getTime() > t) {
    return "awaiting_payment";
  }
  return "unpaid";
}

/** Un passager « actif » compte pour les quotas et les doublons. */
export function isActive(i: StatusInput, now: Date): boolean {
  if (i.state === "cancelled") return false;
  return passengerStatus(i, now) !== "expired";
}
