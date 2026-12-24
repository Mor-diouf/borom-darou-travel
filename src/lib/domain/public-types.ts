/**
 * Formes des données renvoyées par les fonctions SQL publiques et passager
 * (supabase/migrations/20261224000012_functions_public.sql). Aucune donnée
 * personnelle d'un autre passager n'y figure.
 */
import type { StatusCode } from "./status";
import type { Origin, PassengerState, PaymentMethod, PaymentPlan, SeatState } from "./types";

/** get_public_settings() */
export interface PublicSettings {
  brand_name: string;
  brand_suffix: string;
  tagline: string;
  manager_last_name: string | null;
  manager_first_name: string | null;
  manager_role: string | null;
  manager_place: string | null;
  manager_occupation: string | null;
  manager_field: string | null;
  manager_residence: string | null;
  manager_city: string | null;
  manager_photo_path: string | null;
  photo_focus_y: number;
  photo_zoom: number;
  contact_phone: string | null;
  whatsapp_group_url: string | null;
  meeting_point_maps_url: string | null;
  orange_money_number: string | null;
  mixx_number: string | null;
  commitments_text: string | null;
  advantages_text: string | null;
  advantages_image_url: string | null;
  advantages_video_url: string | null;
  deposit_amount: number;
  cancellation_fee: number;
  payment_window_minutes: number;
  max_seats_per_booker: number;
  gathering_hours: number;
  notice_hours: number;
  code_delivery_enabled: boolean;
}

/** Valeurs par défaut (identiques aux valeurs par défaut de la table). */
export const DEFAULT_SETTINGS: PublicSettings = {
  brand_name: "BOROM DAROU TRAVEL",
  brand_suffix: "UASZ",
  tagline: "Caravanes étudiantes",
  manager_last_name: null,
  manager_first_name: null,
  manager_role: null,
  manager_place: null,
  manager_occupation: null,
  manager_field: null,
  manager_residence: null,
  manager_city: null,
  manager_photo_path: null,
  photo_focus_y: 35,
  photo_zoom: 1,
  contact_phone: null,
  whatsapp_group_url: null,
  meeting_point_maps_url: null,
  orange_money_number: null,
  mixx_number: null,
  commitments_text: null,
  advantages_text: null,
  advantages_image_url: null,
  advantages_video_url: null,
  deposit_amount: 1500,
  cancellation_fee: 1500,
  payment_window_minutes: 5,
  max_seats_per_booker: 5,
  gathering_hours: 2,
  notice_hours: 12,
  code_delivery_enabled: false,
};

/** Nom complet affiché : « BOROM DAROU TRAVEL / UASZ ». */
export function fullBrand(s: Pick<PublicSettings, "brand_name" | "brand_suffix">): string {
  return s.brand_suffix ? `${s.brand_name} / ${s.brand_suffix}` : s.brand_name;
}

/** private.public_trip_summary() */
export interface PublicTrip {
  id: string;
  legacy_id: string | null;
  bus_label: string;
  bus_number: number | null;
  origin: Origin;
  departure_at: string;
  boarding_time: string;
  registration_closes_at: string;
  deposit_deadline: string;
  balance_deadline: string;
  capacity: number;
  deposit_amount: number;
  payment_window_minutes: number;
  free_seats: number;
  min_fare: number | null;
}

export interface PublicStop {
  id: string;
  position: number;
  name: string;
  fare: number;
}

export interface PublicBoardingPoint {
  id: string;
  stop_id: string | null;
  name: string;
  position: number;
}

export interface PublicSeat {
  seat_no: number;
  state: SeatState;
}

/** get_public_trip() */
export interface PublicTripDetail extends PublicTrip {
  is_open: boolean;
  stops: PublicStop[];
  boarding_points: PublicBoardingPoint[];
  seats: PublicSeat[];
}

/** Terminus : l'autre extrémité de la ligne. */
export function terminusOf(origin: Origin): Origin {
  return origin === "Dakar" ? "Ziguinchor" : "Dakar";
}

/** passenger_get_bookings() : une fiche passager. */
export interface BookingPassenger {
  id: string;
  legacy_id: string | null;
  full_name: string;
  phone: string;
  status: StatusCode;
  state: PassengerState;
  price: number;
  credit: number;
  paid_amount: number;
  requested_seat: number | null;
  seat_no: number | null;
  pay_until: string | null;
  balance_deadline: string;
  boarded_at: string | null;
  stop: { id: string; name: string; position: number };
  boarding_point: { id: string; name: string };
  has_pending_declaration: boolean;
  trip: PublicTrip & { deleted: boolean };
}

/** passenger_get_bookings() : une réservation. */
export interface Booking {
  booking_id: string;
  booker_name: string;
  booker_phone: string;
  payment_method: PaymentMethod;
  payment_plan: PaymentPlan;
  created_at: string;
  passengers: BookingPassenger[];
  seat_maps: Record<string, PublicSeat[]>;
}

/** passenger_reserve() */
export interface ReserveResult {
  booking_id: string;
  code: string;
  waitlisted: boolean;
  pay_until: string | null;
  passengers: { id: string; requested_seat: number | null }[];
}

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  wave: "Wave",
  orange_money: "Orange Money",
  mixx: "Mixx by Yas",
};
