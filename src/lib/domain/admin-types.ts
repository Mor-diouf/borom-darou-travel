/**
 * Formes des données de l'administration
 * (supabase/migrations/20261225100019_fn_admin_lignes.sql et …100020_wave.sql).
 */
import type { StatusCode } from "./status";
import type { AdminRole, Direction } from "./types";

/** Le compte connecté (table admins). */
export interface AdminProfile {
  user_id: string;
  display_name: string;
  role: AdminRole;
  is_active: boolean;
}

/** Table universities. */
export interface University {
  id: string;
  position: number;
  name: string;
  short_name: string;
  city: string;
  is_open: boolean;
  /** Lieux de rendez-vous au retour ; vide : le nom de l'université. */
  campus_points: string[];
}

/** Table routes : une ligne, avec ses arrêts et ses tarifs dans l'ordre de l'aller. */
export interface Route {
  id: string;
  university_id: string;
  position: number;
  /** Sans l'université : ["Dakar", "Mbour"]. */
  cities: string[];
  boarding_time_to: string;
  boarding_time_from: string;
  stops: RouteStop[];
  /** À renvoyer en modifiant, pour ne pas écraser le travail d'un autre admin. */
  version: number;
}

export interface RouteStop {
  name: string;
  /** 0 = à renseigner : l'arrêt n'est pas réservable. */
  fare: number;
  points: {
    name: string;
    /** Vide : le tarif de l'arrêt. */
    fare: number | null;
  }[];
}

/** Vue admin_wave_alerts : argent reçu, mais réservation non validée. */
export interface WaveAlert {
  id: string;
  booking_id: string;
  amount: number;
  /** Code « BDT_… » de la raison. */
  problem: string;
  paid_at: string;
  transaction_id: string | null;
  booker_name: string;
  booker_phone: string;
  trip_id: string;
  bus_label: string;
  departure_at: string;
  passenger_id: string;
}

/** Vue admin_trips : un voyage, avec ses places et ses montants. */
export interface AdminTrip {
  id: string;
  bus_label: string;
  bus_number: number | null;
  route_id: string;
  direction: Direction;
  university_id: string;
  /** Sigle : « UASZ ». */
  university: string;
  /** Villes dans l'ordre du voyage, université comprise. */
  cities: string[];
  departure_at: string;
  boarding_time: string;
  registration_closes_at: string;
  capacity: number;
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
  /** Montants reçus, moins les remboursements. */
  received: number;
  /** Reste à encaisser le jour du départ, après les acomptes. */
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
  /** Acompte de ce passager, jamais plus que son tarif. */
  deposit: number;
  paid_amount: number;
  remaining: number;
  refunded: number;
  stop_id: string;
  stop: string;
  stop_position: number;
  boarding_point_id: string;
  boarding_point: string;
  dropoff_point_id: string | null;
  dropoff_point: string | null;
  confirmed_at: string | null;
  refuse_reason: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  boarded_at: string | null;
  created_at: string;
  bus_label: string;
  bus_number: number | null;
  direction: Direction;
  departure_at: string;
  university_id: string;
  university: string;
  booker_name: string;
  booker_phone: string;
  payer_phone: string | null;
  payment_reference: string | null;
  /** L'étudiant a choisi de payer l'acompte seulement. */
  pay_deposit: boolean;
  /** Payé et confirmé par Wave : numéro de la transaction. */
  wave_transaction: string | null;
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
      boarded_at: string | null;
      remaining: number;
      stop: string;
      boarding_point: string;
      trip_id: string;
      bus_label: string;
      cities: string[];
      departure_at: string;
    };
