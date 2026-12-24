/**
 * Formes des données de l'administration
 * (supabase/migrations/20261224100012_fn_admin.sql et …100014_admin_listes.sql).
 */
import type { StatusCode } from "./status";
import type { AdminRole, Origin, PaymentMethod } from "./types";

/** Le compte connecté (table admins). */
export interface AdminProfile {
  user_id: string;
  display_name: string;
  role: AdminRole;
  is_active: boolean;
}

/** Vue admin_trips : un voyage, avec ses places et ses montants. */
export interface AdminTrip {
  id: string;
  bus_label: string;
  bus_number: number | null;
  origin: Origin;
  departure_at: string;
  boarding_time: string;
  registration_closes_at: string;
  capacity: number;
  payment_url: string | null;
  is_published: boolean;
  /** Rempli : dans la corbeille. */
  deleted_at: string | null;
  /** À renvoyer en modifiant, pour ne pas écraser le travail d'un autre admin. */
  version: number;
  created_at: string;
  pending: number;
  /** Validés, embarqués compris. */
  confirmed: number;
  boarded: number;
  expired: number;
  free_seats: number;
  /** Acomptes reçus, moins les remboursements. */
  received: number;
  /** Reste à encaisser le jour du départ. */
  to_collect: number;
}

/** Vue admin_passengers : une ligne par passager, statut et reste à payer calculés. */
export interface AdminPassenger {
  id: string;
  booking_id: string;
  trip_id: string;
  full_name: string;
  phone: string;
  status: StatusCode;
  expires_at: string;
  price: number;
  deposit_amount: number;
  paid_amount: number;
  remaining: number;
  refunded: number;
  stop_id: string;
  stop: string;
  stop_position: number;
  boarding_point_id: string;
  boarding_point: string;
  seat_no: number | null;
  confirmed_at: string | null;
  refuse_reason: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  boarded_at: string | null;
  created_at: string;
  bus_label: string;
  bus_number: number | null;
  origin: Origin;
  departure_at: string;
  booker_name: string;
  booker_phone: string;
  payment_method: PaymentMethod | null;
  payer_phone: string | null;
  payment_reference: string | null;
  /** La référence figure aussi sur une autre réservation : simple avertissement. */
  reference_reused: boolean;
  /** Nom, numéros et référence, sans accents ni majuscules (recherche). */
  search: string;
}

/** Vue admin_journal : une action, et toutes les lignes qu'elle a modifiées. */
export interface JournalEntry {
  txid: number;
  at: string;
  action: string;
  actor_kind: "admin" | "passenger" | "system";
  /** Nom du membre de l'équipe ; vide pour un étudiant ou une tâche automatique. */
  actor: string | null;
  changes: {
    table: string;
    op: "INSERT" | "UPDATE" | "DELETE";
    name: string | null;
    bus: string | null;
    /** Champ modifié → [avant, après]. */
    fields: Record<string, [unknown, unknown]>;
  }[];
}

/** admin_check_ticket() : lecture d'un QR à l'embarquement. */
export type TicketCheck =
  | { result: "unknown" }
  | {
      result: "valid" | "already_boarded" | "other_bus" | "not_confirmed" | "cancelled";
      passenger_id: string;
      full_name: string;
      phone: string;
      seat_no: number | null;
      boarded_at: string | null;
      remaining: number;
      stop: string;
      boarding_point: string;
      trip_id: string;
      bus_label: string;
      origin: Origin;
      departure_at: string;
    };
