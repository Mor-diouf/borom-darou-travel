/**
 * Formes des données renvoyées par les fonctions de l'étudiant
 * (supabase/migrations/20261225100018_fn_public_etudiant.sql).
 */
import type { ErrorDetails } from "./errors";
import type { PublicTrip } from "./public-types";
import type { StatusCode } from "./status";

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
  /** Tarif entier pour tout le groupe. */
  total: number;
  /** Acompte pour tout le groupe ; égal au total si les tarifs ne le dépassent pas. */
  deposit_total: number;
  /** Lien Wave, sans montant ; vide si le paiement est automatique. */
  payment_url: string | null;
}

/** passenger_get_bookings() : une réservation dans « Mes billets ». */
export interface MyBooking {
  id: string;
  booker_name: string;
  booker_phone: string;
  created_at: string;
  payer_phone: string | null;
  payment_reference: string | null;
  /** Choix de l'étudiant : payer l'acompte seulement, ou tout le tarif. */
  pay_deposit: boolean;
  /** Argent reçu par Wave, mais l'organisateur doit régler un détail : ne plus payer. */
  payment_in_review: boolean;
  passengers: MyPassenger[];
}

export interface MyPassenger {
  id: string;
  full_name: string;
  phone: string;
  status: StatusCode;
  expires_at: string;
  price: number;
  /** Acompte de ce passager, jamais plus que son tarif. */
  deposit: number;
  paid_amount: number;
  remaining: number;
  refuse_reason: string | null;
  cancel_reason: string | null;
  boarded_at: string | null;
  stop: string;
  /** Où l'on monte. */
  boarding_point: string;
  /** Au retour, lieu précis où l'on descend. */
  dropoff_point: string | null;
  trip: PublicTrip & {
    /** Voyage retiré par l'organisateur : ne plus payer. */
    deleted: boolean;
    /** Lien Wave, sans montant. Seulement en mode manuel, tant qu'il faut payer. */
    payment_url: string | null;
  };
}
