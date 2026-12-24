/**
 * Types métier partagés. Ils reprennent les types énumérés de la base
 * (supabase/migrations/20261224000001_extensions_types.sql).
 */

export type Origin = "Ziguinchor" | "Dakar";
export const ORIGINS: readonly Origin[] = ["Ziguinchor", "Dakar"];

export type PaymentMethod = "wave" | "orange_money" | "mixx";
export const PAYMENT_METHODS = [
  "wave",
  "orange_money",
  "mixx",
] as const satisfies readonly PaymentMethod[];

export type PaymentPlan = "full" | "deposit";

/** États STOCKÉS d'un passager. Les autres statuts sont dérivés (status.ts). */
export type PassengerState =
  "awaiting_payment" | "waitlisted" | "seated" | "paid_no_seat" | "cancelled";

export type AllocationKind = "deposit" | "balance" | "full";

export type AttendanceStatus = "present" | "absent" | "late" | "boarded" | "not_boarded";

export type AdminRole = "owner" | "agent";

/** État d'un siège sur le plan du bus. */
export type SeatState = "free" | "deposit" | "paid" | "blocked" | "requested";
