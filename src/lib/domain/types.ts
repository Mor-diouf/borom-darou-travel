/**
 * Types métier partagés. Ils reprennent les types de la base
 * (supabase/migrations/20261224100001_types.sql et 20261225100016_universites_lignes.sql).
 */

/** Aller : vers l'université. Retour : depuis l'université. */
export type Direction = "to_campus" | "from_campus";

/**
 * États ENREGISTRÉS d'un passager. « Expirée » et « Embarqué » n'en font pas
 * partie : ils sont calculés (voir status.ts).
 */
export type PassengerState = "pending" | "confirmed" | "refused" | "cancelled";

export type AdminRole = "owner" | "agent";
