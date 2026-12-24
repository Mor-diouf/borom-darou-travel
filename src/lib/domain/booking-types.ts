/**
 * Formes des données renvoyées par les fonctions de l'étudiant
 * (supabase/migrations/20261224100011_fn_passager.sql).
 */
import type { ErrorDetails } from "./errors";
import type { PublicTrip } from "./public-types";
import type { StatusCode } from "./status";
import type { PaymentMethod } from "./types";

/** Toutes les fonctions passenger_* répondent ainsi : réussite, ou refus avec un code. */
export type PassengerReply<T> =
  ({ ok: true } & T) | { ok: false; code: string; details: ErrorDetails | null };

/** passenger_reserve() */
export interface ReserveResult {
  booking_id: string;
  /** Code confidentiel, en clair : renvoyé une seule fois. */
  code: string;
  /** Jeton à garder pour « Mes billets ». */
  session: string;
  /** Heure jusqu'à laquelle les places sont gardées. */
  expires_at: string;
  /** Acompte à payer pour tout le groupe. */
  deposit_total: number;
  /** Lien de paiement de cette caravane. */
  payment_url: string | null;
}

/** passenger_get_bookings() : une réservation dans « Mes billets ». */
export interface MyBooking {
  id: string;
  booker_name: string;
  booker_phone: string;
  created_at: string;
  payment_method: PaymentMethod | null;
  payer_phone: string | null;
  payment_reference: string | null;
  passengers: MyPassenger[];
}

export interface MyPassenger {
  id: string;
  full_name: string;
  phone: string;
  status: StatusCode;
  expires_at: string;
  price: number;
  deposit_amount: number;
  paid_amount: number;
  /** Reste à payer le jour du départ. */
  remaining: number;
  seat_no: number | null;
  refuse_reason: string | null;
  cancel_reason: string | null;
  boarded_at: string | null;
  stop: string;
  boarding_point: string;
  trip: PublicTrip & {
    /** Voyage retiré par l'organisateur : ne plus payer. */
    deleted: boolean;
    /** Présent seulement tant que la réservation est en attente. */
    payment_url: string | null;
  };
}
