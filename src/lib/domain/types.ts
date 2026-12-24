/**
 * Types métier partagés. Ils reprennent les types de la base
 * (supabase/migrations/20261224100001_types.sql).
 */

export type Origin = "Ziguinchor" | "Dakar";

export type PaymentMethod = "wave" | "orange_money" | "mixx";

/**
 * États ENREGISTRÉS d'un passager. « Expirée » et « Embarqué » n'en font pas
 * partie : ils sont calculés (voir status.ts).
 */
export type PassengerState = "pending" | "confirmed" | "refused" | "cancelled";

export type AdminRole = "owner" | "agent";
