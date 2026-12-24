/**
 * Formes des données de l'administration
 * (supabase/migrations/20261224100012_fn_admin.sql).
 */
import type { StatusCode } from "./status";
import type { Origin, PaymentMethod } from "./types";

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
